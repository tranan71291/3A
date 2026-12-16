import { guessTx, PRICE_TIER, tierPrice, TX_TYPE } from '../../../../crm/lib/domain/sales';
import type { AiQuoteDraft, Customer, QuoteLine, SkuItem, StockVoucher } from '../../../../crm/lib/types';
import { stockFigures } from '../../../../crm/lib/domain/stock';
import { appViewer, customerVisible } from '../../core/app-perms';
import { fold, getRecord, insertRecord, listRecords, newId } from '../../core/records';
import type { SkillTool, ToolRuntime } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * create_quote_draft — v65, GHI DỮ LIỆU (mutates: lõi bắt người dùng xác nhận bản xem trước).
 *
 * Ghi 1 bản ghi coll 'aiQuoteDrafts' (KEYED_COLLS) — KHÔNG ghi thẳng vào 'quotes': báo giá thật cần số BG-YYYY-NNNN, phiên
 * bản, mẫu báo giá, pháp nhân và đi qua luồng duyệt giá / GM% khi bấm "Tạo báo giá". Nháp hiện ở Khách hàng › Báo giá
 * ("Nháp từ Trợ lý AI") và mở thẳng bằng link #/<dn>/customers/<mã nháp>; mở ra là Soạn báo giá điền sẵn, nhân viên
 * hoàn thiện rồi tạo báo giá như thường => quy tắc duyệt giá, không tự duyệt giữ nguyên.
 *
 * Giá: bảng giá theo loại khách giống Soạn báo giá (TX_TYPE[guessTx(phân khúc)].tier: đại lý / dự án / bán lẻ),
 * giá từng mã = tierPrice() — cùng hàm app dùng. Quyền: như nút "Tạo báo giá" ở thẻ khách (project.update hoặc customer.edit),
 * khách phải trong "khách của tôi" (scopedCustomers). Bảng records không có trigger records_cf_guard / guard kế toán cho
 * 'aiQuoteDrafts' nên chỉ chính sách can_write của doanh nghiệp áp dụng.
 */
type Input = { customer_id: string; items: { sku: string; qty: number }[]; note?: string };
type Plan = { ok: true; draft: AiQuoteDraft; customer: Customer; lines: { sku: string; name: string; unit: string; qty: number; price: number; amount: number; available: number; warning?: string }[]; gmPct?: number; duplicateOf?: AiQuoteDraft };
type Fail = { ok: false; error: string; message: string; [k: string]: unknown };

async function plan(input: Input, rt: ToolRuntime): Promise<Plan | Fail> {
  const { db, ctx, signal } = rt;
  const t = ctx.tenant;
  const v = await appViewer(db, ctx, signal);
  if (!v.me) return { ok: false, error: 'no_profile', message: 'Tài khoản chưa liên kết hồ sơ nhân sự trong app nên chưa tạo được nháp báo giá' };
  if (!v.me.active) return { ok: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
  if (!v.canSee('customers') || !(v.canDo('project.update') || v.canDo('customer.edit'))) return { ok: false, error: 'forbidden', message: 'Tài khoản không được tạo báo giá (bảng Phân quyền: cập nhật dự án / sửa khách hàng)' };
  const c = await getRecord<Customer>(db, t, 'customers', input.customer_id.trim(), signal);
  if (!c || !(await customerVisible(db, t, v, c, signal))) return { ok: false, error: 'not_found', message: 'Không tìm thấy khách hàng này trong phạm vi được xem (lấy customer_id từ get_customer_360)' };

  // Gộp dòng trùng mã; mã hàng không phân biệt hoa thường
  const want = new Map<string, number>();
  for (const it of input.items) { const k = it.sku.trim(); if (k) want.set(k, (want.get(k) ?? 0) + it.qty); }
  if (!want.size) return { ok: false, error: 'no_items', message: 'Chưa có dòng hàng nào' };
  const codes = [...want.keys()];
  let skus = await listRecords<SkuItem>(db, t, 'skus', { signal, filter: (q) => q.in('id', codes) });
  const missing = codes.filter((k) => !skus.some((s) => s.sku === k));
  if (missing.length) {
    const light = await listRecords<{ id: string }>(db, t, 'skus', { signal, max: 50_000, columns: 'id' });
    const extra = missing.map((k) => light.find((s) => fold(s.id) === fold(k))?.id).filter((x): x is string => !!x);
    if (extra.length) skus = [...skus, ...(await listRecords<SkuItem>(db, t, 'skus', { signal, filter: (q) => q.in('id', extra) }))];
  }
  const skuOf = (k: string) => skus.find((s) => s.sku === k) ?? skus.find((s) => fold(s.sku) === fold(k));
  const unknown = codes.filter((k) => !skuOf(k));
  if (unknown.length) return { ok: false, error: 'unknown_sku', unknown, message: `Không có mã hàng: ${unknown.join(', ')}. Dùng get_product_inventory để tìm đúng mã.` };
  const archived = codes.filter((k) => skuOf(k)!.archived);
  if (archived.length) return { ok: false, error: 'archived_sku', archived, message: `Mã đã ngừng kinh doanh: ${archived.join(', ')}` };

  const tier = TX_TYPE[guessTx(c.segment)].tier;
  const vouchers = await listRecords<StockVoucher>(db, t, 'stockVouchers', { signal, max: 20_000, filter: (q) => q.eq('data->>status', 'PENDING') });
  const f = stockFigures({ warehouses: [], reservations: [], stockVouchers: vouchers });
  const lines: QuoteLine[] = [];
  const view: Plan['lines'] = [];
  let cost = 0, costKnown = true;
  for (const [k, qty] of want) {
    const s = skuOf(k)!;
    const price = tierPrice(s, tier);
    const available = f.available(s, 'ALL');
    lines.push({ sku: s.sku, name: s.name, unit: s.unit, qty, listPrice: price, discountPct: 0, ...(s.vatPct !== undefined ? { vat: s.vatPct } : {}) });
    view.push({ sku: s.sku, name: s.name, unit: s.unit, qty, price, amount: Math.round(qty * price), available, ...(price <= 0 ? { warning: 'Chưa có giá bán' } : qty > available ? { warning: `Chỉ còn ${available.toLocaleString('vi-VN')} khả dụng` } : {}) });
    if (s.costPrice > 0) cost += qty * s.costPrice; else costKnown = false;
  }
  const amount = view.reduce((a, l) => a + l.amount, 0);
  const now = ctx.now.getTime();
  const draft: AiQuoteDraft = {
    id: newId('aiq'), customerId: c.id, customerName: c.name, tier, lines, amount,
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 500) } : {}),
    createdBy: v.me.id, createdAt: now, status: 'OPEN', source: 'AI',
  };
  // Chống tạo trùng (bấm xác nhận 2 lần / gửi lại): cùng người, cùng khách, cùng dòng hàng trong 10 phút => dùng lại nháp cũ
  const recent = await listRecords<AiQuoteDraft>(db, t, 'aiQuoteDrafts', { signal, max: 200, filter: (q) => q.eq('data->>customerId', c.id).eq('data->>createdBy', v.me!.id).eq('data->>status', 'OPEN') });
  const sig = (ls: QuoteLine[]) => JSON.stringify([...ls].map((l) => [l.sku, l.qty]).sort());
  const duplicateOf = recent.find((d) => now - d.createdAt < 10 * 60_000 && sig(d.lines) === sig(lines));
  const gmPct = v.canDo('price.viewCost') && costKnown && amount > 0 ? Math.round(((amount - cost) / amount) * 1000) / 10 : undefined;
  return { ok: true, draft, customer: c, lines: view, ...(gmPct !== undefined ? { gmPct } : {}), ...(duplicateOf ? { duplicateOf } : {}) };
}

const openPath = (tenant: string, id: string) => `/${tenant}#/${tenant}/customers/${id}`;
const summary = (p: Plan) => ({
  customer: { id: p.customer.id, code: p.customer.code, name: p.customer.name }, price_list: PRICE_TIER[p.draft.tier],
  lines: p.lines, amount_before_vat: p.draft.amount, ...(p.gmPct !== undefined ? { gm_pct: p.gmPct } : {}), ...(p.draft.note ? { note: p.draft.note } : {}),
});

export const createQuoteDraft: SkillTool<Input> = {
  name: 'create_quote_draft', ...TOOL_SCHEMAS.create_quote_draft,
  timeoutMs: 20_000,
  async preview(input, rt) {
    const p = await plan(input, rt);
    if (!p.ok) return p;
    return { ok: true, action: 'Tạo NHÁP báo giá (chưa có số báo giá, chưa gửi khách, chưa duyệt giá)', ...summary(p), ...(p.duplicateOf ? { note_duplicate: 'Vừa có nháp giống hệt trong 10 phút: xác nhận sẽ dùng lại nháp đó, không tạo thêm' } : {}) };
  },
  async handler(input, rt) {
    const p = await plan(input, rt);
    if (!p.ok) return p;
    const d = p.duplicateOf ?? p.draft;
    if (!p.duplicateOf) await insertRecord(rt.db, rt.ctx.tenant, 'aiQuoteDrafts', d.id, d as unknown as Record<string, unknown>, rt.signal);
    return {
      ok: true, created: !p.duplicateOf, id: d.id, draft: d, ...summary(p), open_path: openPath(rt.ctx.tenant, d.id),
      message: `${p.duplicateOf ? 'Nháp này đã có từ trước' : 'Đã tạo nháp báo giá'} cho ${p.customer.name}: ${p.lines.length} dòng, ${d.amount.toLocaleString('vi-VN')} đ trước VAT (${PRICE_TIER[d.tier].toLowerCase()}). Mở ở Khách hàng › Báo giá › Nháp từ Trợ lý AI để hoàn thiện và tạo báo giá.`,
    };
  },
};
