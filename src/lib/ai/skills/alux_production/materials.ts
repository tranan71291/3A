import { jobInScope, stockOf } from '../../../../crm/lib/domain/workshop';
import type { InstallJob, InvMove, Job, MaterialIssue, StockItem, WorkOrder } from '../../../../crm/lib/types';
import { appViewer } from '../../core/app-perms';
import { fold, insertRecord, listRecords, newId, vnDate } from '../../core/records';
import type { SkillTool, ToolRuntime } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * report_material_issue — v65, GHI DỮ LIỆU (mutates: lõi bắt người dùng xác nhận bản xem trước).
 *
 * Ghi 1 bản ghi coll 'materialIssues' (KEYED_COLLS) trạng thái OPEN. KHÔNG tự trừ tồn, KHÔNG tạo phiếu kho: kho xem ở
 * Kho vật tư › Sự cố vật tư, xác nhận / bác bỏ (người báo không tự xác nhận) rồi điều chỉnh tồn bằng phiếu kiểm kê như thường
 * => sổ kho và định khoản không bị AI tác động. Giá trị ước tính = số lượng × giá bình quân lúc báo (stockOf(), cùng hàm app).
 * Quyền: xem được Kho vật tư hoặc Lắp đặt; gắn công trình thì công trình phải trong phạm vi (như màn Đơn hàng / Sản xuất).
 * Không có trigger records_cf_guard / guard kế toán cho 'materialIssues'; chính sách can_write của doanh nghiệp áp dụng.
 */
type Input = { product_id: string; issue_description: string; quantity_lost: number; job_id?: string };
type Plan = { ok: true; issue: MaterialIssue; item: StockItem; stock: { qty: number; avg: number }; job?: Job; duplicateOf?: MaterialIssue };
type Fail = { ok: false; error: string; message: string; [k: string]: unknown };

async function plan(input: Input, rt: ToolRuntime): Promise<Plan | Fail> {
  const { db, ctx, signal } = rt;
  const t = ctx.tenant;
  const v = await appViewer(db, ctx, signal);
  if (!v.me) return { ok: false, error: 'no_profile', message: 'Tài khoản chưa liên kết hồ sơ nhân sự trong app nên chưa ghi được báo cáo' };
  if (!v.me.active) return { ok: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
  if (!v.canSee('inventory') && !v.canSee('install')) return { ok: false, error: 'forbidden', message: 'Tài khoản không được xem Kho vật tư / Lắp đặt (bảng Phân quyền)' };
  const qty = Math.round(input.quantity_lost * 1000) / 1000;
  if (!(qty > 0)) return { ok: false, error: 'bad_qty', message: 'Số lượng hao hụt phải lớn hơn 0' };
  const desc = input.issue_description.trim();
  if (desc.length < 5) return { ok: false, error: 'bad_description', message: 'Mô tả sự cố quá ngắn (tối thiểu 5 ký tự)' };

  // Vật tư: đúng mã / id, hoặc tên (duy nhất)
  const items = await listRecords<StockItem>(db, t, 'stockItems', { signal, max: 20_000 });
  const k = fold(input.product_id);
  let hits = items.filter((s) => s.id === input.product_id.trim() || fold(s.code ?? '') === k);
  if (!hits.length) hits = items.filter((s) => fold(s.name ?? '').includes(k));
  if (!hits.length) return { ok: false, error: 'unknown_item', message: `Không có vật tư "${input.product_id}" trong danh mục Kho vật tư` };
  if (hits.length > 1) return { ok: false, error: 'ambiguous', message: 'Nhiều vật tư khớp, hỏi lại đúng mã', candidates: hits.slice(0, 8).map((s) => ({ code: s.code, name: s.name, unit: s.unit })) };
  const item = hits[0];
  const moves = await listRecords<InvMove>(db, t, 'stockMoves', { signal, max: 50_000, filter: (q) => q.eq('data->>itemId', item.id) });
  const bal = stockOf(item.id, moves);
  const unitCost = Math.round(bal.avg || item.cost || 0);

  // Công trình (tùy chọn): mã đơn / lệnh sản xuất, trong phạm vi người báo
  let job: Job | undefined, woId: string | undefined;
  if (input.job_id?.trim()) {
    const jk = fold(input.job_id);
    const [jobs, wos] = await Promise.all([
      listRecords<Job>(db, t, 'jobs', { signal, max: 20_000, columns: 'id, code:data->>code, title:data->>title, ownerId:data->>ownerId, createdBy:data->>createdBy, customerId:data->>customerId' }),
      listRecords<WorkOrder>(db, t, 'workOrders', { signal, max: 20_000, columns: 'id, code:data->>code, jobId:data->>jobId, stage:data->>stage' }),
    ]);
    const wo = wos.find((w) => w.id === input.job_id!.trim() || fold(w.code ?? '') === jk);
    job = jobs.find((j) => j.id === input.job_id!.trim() || fold(j.code ?? '') === jk || (!!wo && j.id === wo.jobId));
    if (!job) return { ok: false, error: 'unknown_job', message: `Không tìm thấy đơn / lệnh sản xuất "${input.job_id}"` };
    if (!v.canSee('production')) {
      const installs = await listRecords<InstallJob>(db, t, 'installJobs', { signal, filter: (q) => q.eq('data->>jobId', job!.id) });
      if (!jobInScope(v.role, v.me, installs)(job)) return { ok: false, error: 'unknown_job', message: `Không tìm thấy đơn / lệnh sản xuất "${input.job_id}" trong phạm vi được xem` };
    }
    woId = wo?.id ?? wos.filter((w) => w.jobId === job!.id).sort((a, b) => (a.stage === 'DONE' ? 1 : 0) - (b.stage === 'DONE' ? 1 : 0))[0]?.id;
  }

  const now = ctx.now.getTime();
  const year = vnDate(ctx.now).slice(0, 4);
  const existing = await listRecords<MaterialIssue>(db, t, 'materialIssues', { signal, max: 20_000, columns: 'id, code:data->>code, itemId:data->>itemId, qty:data->qty, by:data->>by, at:data->at, status:data->>status, jobId:data->>jobId' });
  // Chống ghi trùng (bấm xác nhận 2 lần): cùng người, cùng vật tư, cùng số lượng, cùng công trình trong 10 phút
  const duplicateOf = existing.find((x) => x.by === v.me!.id && x.itemId === item.id && Number(x.qty) === qty && (x.jobId ?? undefined) === (job?.id ?? undefined) && x.status === 'OPEN' && now - Number(x.at) < 10 * 60_000);
  const max = existing.filter((x) => (x.code ?? '').startsWith(`SCVT-${year}-`)).reduce((m, x) => Math.max(m, Number(/(\d+)$/.exec(x.code)?.[1] ?? 0)), 0);
  const issue: MaterialIssue = {
    id: newId('mi'), code: `SCVT-${year}-${String(max + 1).padStart(4, '0')}`, itemId: item.id, itemCode: item.code, itemName: item.name, unit: item.unit,
    qty, unitCost, value: Math.round(qty * unitCost), description: desc.slice(0, 1000),
    ...(job ? { jobId: job.id, jobCode: job.code } : {}), ...(woId ? { woId } : {}),
    by: v.me.id, at: now, status: 'OPEN', source: 'AI',
  };
  return { ok: true, issue, item, stock: { qty: bal.qty, avg: Math.round(bal.avg) }, ...(job ? { job } : {}), ...(duplicateOf ? { duplicateOf } : {}) };
}

const view = (p: Plan) => ({
  item: { code: p.item.code, name: p.item.name, unit: p.item.unit }, quantity_lost: p.issue.qty, estimated_value: p.issue.value,
  stock_on_books: p.stock.qty, ...(p.issue.qty > p.stock.qty ? { warning: `Số báo hao hụt lớn hơn tồn sổ sách (${p.stock.qty.toLocaleString('vi-VN')} ${p.item.unit})` } : {}),
  ...(p.job ? { order: `${p.job.code}: ${p.job.title}` } : {}), description: p.issue.description,
});

export const reportMaterialIssue: SkillTool<Input> = {
  name: 'report_material_issue', ...TOOL_SCHEMAS.report_material_issue,
  timeoutMs: 20_000,
  async preview(input, rt) {
    const p = await plan(input, rt);
    if (!p.ok) return p;
    return { ok: true, action: 'Ghi báo cáo sự cố vật tư (chưa trừ tồn; kho kiểm tra rồi mới điều chỉnh)', ...view(p), ...(p.duplicateOf ? { note_duplicate: `Vừa có báo cáo giống hệt (${p.duplicateOf.code}): xác nhận sẽ dùng lại, không ghi thêm` } : {}) };
  },
  async handler(input, rt) {
    const p = await plan(input, rt);
    if (!p.ok) return p;
    const issue = p.duplicateOf ? { ...p.issue, id: p.duplicateOf.id, code: p.duplicateOf.code } : p.issue;
    if (!p.duplicateOf) await insertRecord(rt.db, rt.ctx.tenant, 'materialIssues', issue.id, issue as unknown as Record<string, unknown>, rt.signal);
    return {
      ok: true, created: !p.duplicateOf, id: issue.id, code: issue.code, issue, ...view(p), open_path: `/${rt.ctx.tenant}#/${rt.ctx.tenant}/inventory`,
      message: `${p.duplicateOf ? 'Báo cáo này đã có từ trước' : 'Đã ghi nhận'} sự cố vật tư ${issue.code}: hao hụt ${issue.qty.toLocaleString('vi-VN')} ${p.item.unit} ${p.item.name} (ước tính ${issue.value.toLocaleString('vi-VN')} đ)${p.job ? ` tại ${p.job.code}` : ''}. Kho sẽ kiểm tra ở Kho vật tư › Sự cố vật tư rồi mới điều chỉnh tồn.`,
    };
  },
};
