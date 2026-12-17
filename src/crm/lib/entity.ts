// =====================================================================
//  v73 LIÊN KẾT THEO TỪNG TRƯỜNG: mỗi liên kết mở ĐÚNG bản ghi mà nó ghi (mã phiếu -> phiếu, chứng từ gốc -> chứng từ đó,
//  khách hàng -> hồ sơ khách). Tệp này là phần thuần (không React): loại bản ghi, quyền mở, tra bản ghi theo ID / theo mã.
//  Quy tắc: chỉ tô liên kết khi (1) có bản ghi thật, (2) vai trò được cấp phân hệ đích và bản ghi nằm trong phạm vi dữ liệu
//  của người dùng, (3) bấm vào mở đúng thứ đang ghi trong ô.
// =====================================================================
import { vendorClean, vendorKey } from './domain/purchase';
import type { AppCtx, Module } from './types';

export type EntityKind =
  | 'customer' | 'supplier' | 'sku'
  | 'sale' | 'quote' | 'contract' | 'po' | 'voucher' | 'conversion' | 'cash'
  | 'lead' | 'job' | 'workorder' | 'install'
  | 'program' | 'claim';
export type EntityRef = { kind: EntityKind; id: string };

export const ENTITY_LABEL: Record<EntityKind, string> = {
  customer: 'Khách hàng', supplier: 'Nhà cung cấp', sku: 'Sản phẩm',
  sale: 'Đơn bán', quote: 'Báo giá', contract: 'Hợp đồng', po: 'Đơn mua', voucher: 'Phiếu kho', conversion: 'Lệnh chuyển đổi', cash: 'Phiếu quỹ',
  lead: 'Dự án', job: 'Đơn công trình', workorder: 'Lệnh sản xuất', install: 'Lịch lắp đặt',
  program: 'Chương trình quỹ', claim: 'Hồ sơ claim',
};

/** Phân hệ đích: vai trò phải được cấp ít nhất một phân hệ trong danh sách thì liên kết mới bấm được */
export const ENTITY_MODULES: Record<EntityKind, Module[]> = {
  customer: ['customers'], supplier: ['supply'], sku: ['products'],
  sale: ['sales'], quote: ['sales', 'projects'], contract: ['sales', 'projects'], po: ['supply'], voucher: ['warehouse'], conversion: ['warehouse'], cash: ['cashbook'],
  lead: ['projects', 'leads'], job: ['jobs'], workorder: ['production'], install: ['install'],
  program: ['claims'], claim: ['claims'],
};

export type EntitySrc = Pick<AppCtx,
  'myCustomers' | 'mySales' | 'myLeads' | 'quotes' | 'genDocs' | 'pos' | 'stockVouchers' | 'conversionOrders' | 'cashEntries'
  | 'jobs' | 'workOrders' | 'installJobs' | 'programs' | 'claims' | 'skus' | 'purchaseCfg' | 'canSee' | 'moduleOn' | 'mdfOn'>;

export const sameEntity = (a: EntityRef, b: EntityRef) => a.kind === b.kind && a.id === b.id;
const norm = (s?: string) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
/** Khóa nhà cung cấp: chưa có danh mục riêng nên gom theo tên, dùng đúng phép chuẩn hóa của Mua hàng (vendorKey, khớp po_norm ở máy chủ) */
export const supplierKey = (name?: string | null) => vendorKey(name);

/** Vai trò có được mở loại bản ghi này không (ẩn theo quyền: không được cấp thì là chữ thường) */
export function canOpenEntity(kind: EntityKind, d: Pick<EntitySrc, 'canSee' | 'moduleOn' | 'mdfOn'>): boolean {
  if ((kind === 'program' || kind === 'claim') && !d.mdfOn) return false;
  // Phân hệ đích phải vừa được cấp cho vai trò, vừa đang bật cho doanh nghiệp (gói / ngành)
  return ENTITY_MODULES[kind].some((m) => d.canSee(m) && d.moduleOn(m));
}

/**
 * Nhớ kết quả gần nhất theo DANH TÍNH các mảng nguồn. Một màn có hàng chục liên kết cùng tra một bộ dữ liệu:
 * dựng bảng tra một lần cho cả lượt vẽ thay vì quét lại toàn bộ chứng từ cho từng liên kết.
 */
function memo1<K extends readonly unknown[], V>(make: (...k: K) => V): (...k: K) => V {
  let last: K | null = null;
  let val: V;
  return (...k: K): V => {
    if (!last || k.length !== last.length || k.some((x, i) => x !== last![i])) { val = make(...k); last = k; }
    return val;
  };
}

const supplierIndex = memo1((vendors: EntitySrc['purchaseCfg']['approvedVendors'], pos: EntitySrc['pos'], skus: EntitySrc['skus'], vouchers: EntitySrc['stockVouchers']) => {
  const m = new Map<string, string>();
  const add = (n?: string) => { const k = supplierKey(n); if (k && !m.has(k)) m.set(k, vendorClean(n!)); };
  vendors.forEach((v) => add(v));
  pos.forEach((p) => add(p.vendor));
  skus.forEach((s) => add(s.supplier));
  // Phiếu nhập do khách trả hàng thì đối tác là khách, không phải nhà cung cấp
  vouchers.forEach((v) => { if (v.type === 'IN' && !v.saleId && v.reason !== 'Khách trả hàng') add(v.partner); });
  return m;
});

/** Tên các nhà cung cấp đang có trong dữ liệu (đơn mua, sản phẩm, phiếu nhập) */
export function supplierNames(d: Pick<EntitySrc, 'pos' | 'skus' | 'stockVouchers' | 'purchaseCfg'>): Map<string, string> {
  return supplierIndex(d.purchaseCfg.approvedVendors, d.pos, d.skus, d.stockVouchers);
}

/** Nhãn ngắn của bản ghi (mã hoặc tên) — null khi không có bản ghi hoặc nằm ngoài phạm vi dữ liệu của người dùng */
export function entityLabel(ref: EntityRef, d: EntitySrc): string | null {
  const { kind, id } = ref;
  if (!id) return null;
  switch (kind) {
    case 'customer': return d.myCustomers.find((c) => c.id === id)?.name ?? null;
    case 'supplier': return supplierNames(d).get(id) ?? null;
    case 'sku': return d.skus.find((s) => s.sku === id)?.sku ?? null;
    case 'sale': return d.mySales.find((o) => o.id === id)?.code ?? null;
    case 'quote': return d.quotes.find((q) => q.id === id)?.code ?? null;
    case 'contract': { const g = d.genDocs.find((x) => x.id === id); return g ? g.contractCode || g.quoteCode || null : null; }
    case 'po': return d.pos.find((p) => p.id === id)?.code ?? null;
    case 'voucher': return d.stockVouchers.find((v) => v.id === id)?.code ?? null;
    case 'conversion': return d.conversionOrders.find((c) => c.id === id)?.code ?? null;
    case 'cash': return d.cashEntries.find((e) => e.id === id)?.code ?? null;
    case 'lead': return d.myLeads.find((l) => l.id === id)?.code ?? null;
    case 'job': return d.jobs.find((j) => j.id === id)?.code ?? null;
    case 'workorder': return d.workOrders.find((w) => w.id === id)?.code ?? null;
    case 'install': return d.installJobs.find((i) => i.id === id)?.code ?? null;
    case 'program': { const p = d.programs.find((x) => x.id === id); return p ? p.code || p.title : null; }
    case 'claim': return d.claims.find((c) => c.id === id)?.code ?? null;
  }
}

/** Liên kết có bấm được không: đủ quyền + có bản ghi trong phạm vi */
export const entityOpenable = (ref: EntityRef, d: EntitySrc) => canOpenEntity(ref.kind, d) && entityLabel(ref, d) !== null;

/**
 * Tra chứng từ theo MÃ (ô "Chứng từ gốc", "Tham chiếu", diễn giải có mã): khớp nguyên mã, không phân biệt hoa thường.
 * Trả về bản ghi đầu tiên khớp và người dùng mở được; không khớp -> null (ô hiện chữ thường).
 */
export function entityByCode(code: string | undefined, d: EntitySrc): EntityRef | null {
  const k = norm(code);
  if (k.length < 3) return null;
  const hits = codeIndex(d.mySales, d.pos, d.stockVouchers, d.cashEntries, d.quotes, d.genDocs, d.conversionOrders, d.claims, d.programs, d.myLeads, d.jobs, d.workOrders, d.installJobs).get(k);
  // cùng một mã có ở nhiều loại (hiếm): lấy loại đứng trước trong thứ tự ưu tiên mà người dùng mở được
  return hits?.find((h) => canOpenEntity(h.kind, d)) ?? null;
}

/** Bảng tra mã -> bản ghi, theo thứ tự ưu tiên: đơn bán, đơn mua, phiếu kho, phiếu quỹ, báo giá, hợp đồng, lệnh chuyển đổi, claim, chương trình, dự án, xưởng */
const codeIndex = memo1((
  sales: EntitySrc['mySales'], pos: EntitySrc['pos'], vouchers: EntitySrc['stockVouchers'], cash: EntitySrc['cashEntries'], quotes: EntitySrc['quotes'],
  docs: EntitySrc['genDocs'], convs: EntitySrc['conversionOrders'], claims: EntitySrc['claims'], programs: EntitySrc['programs'], leads: EntitySrc['myLeads'],
  jobs: EntitySrc['jobs'], wos: EntitySrc['workOrders'], installs: EntitySrc['installJobs'],
) => {
  const m = new Map<string, EntityRef[]>();
  const put = (kind: EntityKind, code: string | undefined, id: string) => {
    const k = norm(code);
    if (k.length < 3 || !id) return;
    const a = m.get(k);
    if (!a) m.set(k, [{ kind, id }]);
    else if (!a.some((x) => x.kind === kind)) a.push({ kind, id });
  };
  sales.forEach((o) => put('sale', o.code, o.id));
  pos.forEach((p) => put('po', p.code, p.id));
  vouchers.forEach((v) => put('voucher', v.code, v.id));
  cash.forEach((e) => put('cash', e.code, e.id));
  quotes.forEach((q) => put('quote', q.code, q.id));
  docs.forEach((g) => { put('contract', g.contractCode, g.id); put('contract', g.quoteCode, g.id); });
  convs.forEach((c) => put('conversion', c.code, c.id));
  claims.forEach((c) => put('claim', c.code, c.id));
  programs.forEach((p) => put('program', p.code, p.id));
  leads.forEach((l) => put('lead', l.code, l.id));
  jobs.forEach((j) => put('job', j.code, j.id));
  wos.forEach((w) => put('workorder', w.code, w.id));
  installs.forEach((i) => put('install', i.code, i.id));
  return m;
});

const customerIndex = memo1((customers: EntitySrc['myCustomers']) => {
  const ids = new Set<string>();
  const byName = new Map<string, string[]>();
  customers.forEach((c) => { ids.add(c.id); const k = norm(c.name); if (k) { const a = byName.get(k); if (a) a.push(c.id); else byName.set(k, [c.id]); } });
  return { ids, byName };
});

/** Khách hàng theo ID, hoặc theo đúng tên khi bản ghi cũ chỉ lưu tên (trùng tên từ 2 khách trở lên thì không đoán) */
export function customerRef(idOrUndefined: string | undefined, name: string | undefined, d: EntitySrc): EntityRef | null {
  if (!canOpenEntity('customer', d)) return null;
  const ix = customerIndex(d.myCustomers);
  if (idOrUndefined) return ix.ids.has(idOrUndefined) ? { kind: 'customer', id: idOrUndefined } : null;
  const k = norm(name);
  if (!k) return null;
  const hits = ix.byName.get(k) ?? [];
  return hits.length === 1 ? { kind: 'customer', id: hits[0] } : null;
}

/** Tách các mã chứng từ trong một chuỗi tự do (VD "DB-2026-0118, PO-2026-0007") để tô liên kết từng mã */
export const CODE_RE = /[A-ZĐ]{2,6}(?:-[A-Z0-9]{1,8}){1,4}/g;
