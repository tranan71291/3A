import { fmtDTVN } from '../../../../crm/lib/domain/format';
import { DESIGN_STATUS, INSTALL_VIEW, installView, JOB_STAGE, jobDetailOf, jobInScope, jobMoney, jobStageOf, WO_STAGE } from '../../../../crm/lib/domain/workshop';
import type { Customer, InstallJob, Job, Receipt, User, WorkOrder } from '../../../../crm/lib/types';
import { appViewer } from '../../core/app-perms';
import { digits, fold, listRecords, vnDate } from '../../core/records';
import type { SkillTool } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * check_production_status — v65: tiến độ đơn xưởng / lệnh sản xuất, cùng hàm với app:
 *   giai đoạn đơn = jobStageOf(), câu trạng thái = jobDetailOf() (giờ Việt Nam), tiền = jobMoney(), lắp đặt = installView()
 *   (src/crm/lib/domain/workshop.ts). % hoàn thành = Σ đã làm / Σ số lượng hạng mục của lệnh sản xuất; trễ = quá hạn giao.
 * Phạm vi giống app: xem được phân hệ Sản xuất thì thấy mọi lệnh (như màn Sản xuất); chỉ xem được Đơn hàng thì theo
 * phạm vi đơn (jobInScope, như màn Đơn hàng). Chỉ đọc.
 */
const nn = <T>(r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)) as T;
const JOB_COLS = 'id, code:data->>code, title:data->>title, customerId:data->>customerId, ownerId:data->>ownerId, createdBy:data->>createdBy, dept:data->>dept, siteAddress:data->>siteAddress, siteContact:data->>siteContact, sitePhone:data->>sitePhone, wonAt:data->>wonAt, lostAt:data->>lostAt, lostReason:data->>lostReason, contractValue:data->contractValue, warrantyMonths:data->warrantyMonths, appointmentAt:data->>appointmentAt, quotes:data->quotes, schedule:data->schedule';
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);

export const checkProductionStatus: SkillTool<{ order_id?: string; customer_name?: string }> = {
  name: 'check_production_status', ...TOOL_SCHEMAS.check_production_status,
  timeoutMs: 15_000,
  async handler({ order_id, customer_name }, rt) {
    const { db, ctx, signal } = rt;
    const v = await appViewer(db, ctx, signal);
    if (v.me && !v.me.active) return { found: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
    const allWo = v.canSee('production');
    if (!allWo && !v.canSee('jobs')) return { found: false, error: 'forbidden', message: 'Tài khoản không được xem phân hệ Sản xuất / Đơn hàng (bảng Phân quyền)' };
    if (!allWo && !v.me) return { found: false, error: 'no_profile', message: 'Tài khoản chưa liên kết hồ sơ nhân sự trong app' };
    if (!order_id?.trim() && !customer_name?.trim()) return { found: false, message: 'Cần mã đơn / lệnh sản xuất hoặc tên khách' };
    const t = ctx.tenant;

    const [jobsRaw, wos, custs] = await Promise.all([
      listRecords<Record<string, unknown>>(db, t, 'jobs', { signal, max: 20_000, columns: JOB_COLS }),
      listRecords<WorkOrder>(db, t, 'workOrders', { signal, max: 20_000 }),
      listRecords<Record<string, unknown>>(db, t, 'customers', { signal, max: 50_000, columns: 'id, name:data->>name, code:data->>code, phone:data->>contactPhone' }),
    ]);
    const jobs = jobsRaw.map((r) => { const j = nn<Job>(r); return { ...j, quotes: j.quotes ?? [], schedule: j.schedule ?? [] }; });
    const customers = custs.map((c) => nn<Customer & { phone?: string }>(c));
    const custName = (j: Job) => j.siteContact || customers.find((c) => c.id === j.customerId)?.name || '—';

    // Tìm: mã đơn / mã lệnh (đúng mã), hoặc tên khách / người liên hệ / số điện thoại
    let hitJobs: Job[] = [];
    let hitWos: WorkOrder[] = [];
    if (order_id?.trim()) {
      const k = fold(order_id);
      hitJobs = jobs.filter((j) => j.id === order_id.trim() || fold(j.code ?? '') === k);
      hitWos = wos.filter((w) => w.id === order_id.trim() || fold(w.code ?? '') === k);
      hitJobs.push(...jobs.filter((j) => hitWos.some((w) => w.jobId === j.id) && !hitJobs.includes(j)));
    }
    if (!hitJobs.length && !hitWos.length && (customer_name?.trim() || order_id?.trim())) {
      const k = fold(customer_name?.trim() || order_id!.trim());
      const d = digits(customer_name ?? '');
      const cIds = new Set(customers.filter((c) => fold(c.name ?? '').includes(k) || (d.length >= 6 && digits(c.phone ?? '').endsWith(d))).map((c) => c.id));
      hitJobs = jobs.filter((j) => cIds.has(j.customerId) || fold(j.siteContact ?? '').includes(k) || fold(j.title ?? '').includes(k) || (d.length >= 6 && digits(j.sitePhone ?? '').endsWith(d)));
    }
    const jobIds = [...new Set([...hitJobs.map((j) => j.id), ...hitWos.map((w) => w.jobId).filter((x): x is string => !!x)])];
    const [installs, receipts, users] = await Promise.all([
      jobIds.length ? listRecords<InstallJob>(db, t, 'installJobs', { signal, filter: (q) => q.in('data->>jobId', jobIds.slice(0, 300)) }) : Promise.resolve([] as InstallJob[]),
      jobIds.length ? listRecords<Receipt>(db, t, 'receipts', { signal, max: 5000, filter: (q) => q.in('data->>jobId', jobIds.slice(0, 300)) }) : Promise.resolve([] as Receipt[]),
      listRecords<User>(db, t, 'users', { signal, columns: 'id, name:data->>name' }),
    ]);
    // Phạm vi: không xem được màn Sản xuất thì chỉ đơn trong phạm vi (như màn Đơn hàng)
    const ok = allWo ? () => true : jobInScope(v.role, v.me!, installs);
    hitJobs = hitJobs.filter(ok);
    hitWos = hitWos.filter((w) => allWo || (!!w.jobId && hitJobs.some((j) => j.id === w.jobId)));
    if (!hitJobs.length && !hitWos.length) return { found: false, message: `Không tìm thấy đơn / lệnh sản xuất khớp "${order_id || customer_name}" trong phạm vi được xem` };
    if (hitJobs.length > 5) {
      return { found: false, ambiguous: true, message: 'Nhiều đơn khớp, hỏi lại mã đơn', candidates: hitJobs.slice(0, 8).map((j) => ({ code: j.code, customer: custName(j), stage: JOB_STAGE[jobStageOf(j, wos, installs, receipts)].label })) };
    }
    const today = vnDate(ctx.now);
    const name = (id?: string) => users.find((u) => u.id === id)?.name ?? '';
    const woOut = (w: WorkOrder) => {
      const qty = (w.items ?? []).reduce((s, i) => s + (i.qty || 0), 0), done = (w.items ?? []).reduce((s, i) => s + Math.min(i.done || 0, i.qty || 0), 0);
      const late = w.stage !== 'DONE' && w.dueDate && w.dueDate < today ? daysBetween(w.dueDate, today) : 0;
      return {
        code: w.code, title: w.title, stage: WO_STAGE[w.stage]?.label ?? w.stage, ...(w.priority === 'URGENT' ? { priority: 'Gấp' } : {}),
        start: w.startDate, due: w.dueDate, ...(late ? { late_days: late } : {}), ...(w.doneAt ? { done_at: fmtDTVN(new Date(w.doneAt).toISOString()) } : {}),
        progress_pct: qty ? Math.round((done / qty) * 100) : null,
        items: (w.items ?? []).slice(0, 15).map((i) => ({ name: i.name, unit: i.unit, qty: i.qty, done: i.done })),
        materials: (w.materials ?? []).slice(0, 15).map((m) => ({ name: m.name, unit: m.unit, required: m.required, issued: m.issued })),
        ...(w.design ? { design: DESIGN_STATUS[w.design.status]?.label ?? w.design.status } : {}),
        ...(w.leaderId ? { leader: name(w.leaderId) } : {}),
      };
    };
    const jobsOut = hitJobs.map((j) => {
      const stage = jobStageOf(j, wos, installs, receipts);
      const m = jobMoney(j, receipts);
      const ins = installs.filter((i) => i.jobId === j.id).sort((a, b) => b.from.localeCompare(a.from))[0];
      return {
        code: j.code, title: j.title, customer: custName(j), ...(j.siteAddress ? { address: j.siteAddress } : {}),
        stage: JOB_STAGE[stage].label, detail: jobDetailOf(j, stage, wos, installs, receipts, { dt: fmtDTVN }),
        ...(j.wonAt ? { won_at: j.wonAt.slice(0, 10), contract_value: m.value, collected_confirmed: m.confirmed, receivable: m.receivable } : {}),
        work_orders: wos.filter((w) => w.jobId === j.id).map(woOut),
        ...(ins ? { installation: { code: ins.code, from: fmtDTVN(ins.from), to: fmtDTVN(ins.to), status: INSTALL_VIEW[installView(ins, j, receipts)].label, open_defects: (ins.defects ?? []).filter((d) => !d.fixed).map((d) => d.text) } } : {}),
      };
    });
    const loose = hitWos.filter((w) => !w.jobId || !hitJobs.some((j) => j.id === w.jobId)).map(woOut);
    return { found: true, today, jobs: jobsOut, ...(loose.length ? { work_orders: loose } : {}) };
  },
};
