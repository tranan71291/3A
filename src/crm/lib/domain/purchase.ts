/**
 * v66: Đề xuất mua hàng → Phòng Mua xử lý → (Ban Lãnh Đạo duyệt) → đặt hàng → nhập kho từng phần.
 * Logic thuần dùng chung cho app (trình duyệt), máy chủ (Trợ lý AI) và bộ kiểm thử: không 'use client', không React,
 * chỉ nhập kiểu từ ../types và hàm thuần trong ./supply.
 *
 * Máy chủ (supabase-v66.sql, trigger po_guard) kiểm tra lại các luật chính ở đây: chuẩn hóa tên NCC (vendorKey ↔ po_norm),
 * điều kiện thẩm quyền (purchaseRouting ↔ po_route_reasons), không tự duyệt (poNoSelfIds ↔ danh sách trong po_guard).
 * Sửa một bên phải sửa bên kia.
 */
import type { Action, PoAct, PoEditable, PoEtaChange, PoLine, PoRevision, PoStatus, PurchaseCfg, SkuItem, Tone, User, VendorPO } from '../types';
import { PO_INBOUND, PO_ORDERED, PO_PRE_ORDER, poLineStats, poStatusOf, shippedQty } from './supply';

export { PO_INBOUND, PO_ORDERED, PO_PRE_ORDER, poStatusOf };

export const PO_STATUS: Record<PoStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Nháp', tone: 'muted' },
  PENDING_PURCHASING: { label: 'Chờ Phòng Mua', tone: 'orange' },
  PURCHASING_REVIEW: { label: 'Phòng Mua đang xử lý', tone: 'blue' },
  PENDING_BOD: { label: 'Chờ Ban Lãnh Đạo duyệt', tone: 'orange' },
  APPROVED_ORDERED: { label: 'Đã đặt hàng', tone: 'blue' },
  PARTIAL_RECEIVED: { label: 'Về một phần', tone: 'orange' },
  COMPLETED: { label: 'Hoàn tất', tone: 'teal' },
  REJECTED: { label: 'Từ chối', tone: 'red' },
  CANCELLED: { label: 'Đã hủy', tone: 'muted' },
};

/** Mặc định thẩm quyền Phòng Mua (doanh nghiệp sửa ở Cài đặt › Quy trình & phê duyệt) */
export const PURCHASE_CFG_DEFAULT: PurchaseCfg = { limit: 20_000_000, priceUpPct: 5, advancePct: 50, checkNewVendor: true, checkCost: true, approvedVendors: [] };

// ---------------- Chuẩn hóa tên NCC ----------------
/** Chữ hoa → chữ thường: A–Z và chữ có dấu tiếng Việt (dạng dựng sẵn NFC). Máy chủ dùng đúng 2 chuỗi này (translate trong po_norm) */
export const VN_UPPER = 'AÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬBCDĐEÈÉẺẼẸÊỀẾỂỄỆFGHIÌÍỈĨỊJKLMNOÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢPQRSTUÙÚỦŨỤƯỪỨỬỮỰVWXYỲÝỶỸỴZ';
export const VN_LOWER = 'aàáảãạăằắẳẵặâầấẩẫậbcdđeèéẻẽẹêềếểễệfghiìíỉĩịjklmnoòóỏõọôồốổỗộơờớởỡợpqrstuùúủũụưừứửữựvwxyỳýỷỹỵz';

/**
 * Khóa so sánh tên NCC: dạng NFC, khoảng trắng cứng → dấu cách, chữ thường (bảng trên), gộp khoảng trắng thừa, bỏ khoảng trắng 2 đầu.
 * "  Công ty  ĐẠI PHÁT " và "công ty đại phát" cùng một khóa. Không bỏ dấu (Đại Phát ≠ Dai Phat).
 */
export function vendorKey(s: string | null | undefined): string {
  let out = '';
  for (const ch of (s ?? '').normalize('NFC')) {
    if (ch === ' ') { out += ' '; continue; }
    const i = VN_UPPER.indexOf(ch);
    out += i >= 0 ? VN_LOWER[i] : ch;
  }
  return out.replace(/[ \t\r\n]+/g, ' ').replace(/^ +| +$/g, '');
}

/** Tên NCC hiển thị: bỏ khoảng trắng thừa, giữ chữ hoa / thường người nhập */
export const vendorClean = (s: string) => s.normalize('NFC').replace(/ /g, ' ').replace(/[ \t\r\n]+/g, ' ').trim();

// ---------------- Số tiền, ngày ----------------
/** Tổng giá trị đơn (làm tròn đồng; máy chủ tính cùng cách) */
export const poTotal = (po: Pick<VendorPO, 'lines'>) => Math.round(po.lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unitPrice) || 0), 0));

/** 20.000.000 → "20tr", 1.500.000.000 → "1,5 tỷ", 850.000 → "850.000 đ" */
export function moneyShort(n: number): string {
  const f = (x: number) => x.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  if (Math.abs(n) >= 1e9) return `${f(n / 1e9)} tỷ`;
  if (Math.abs(n) >= 1e6) return `${f(n / 1e6)}tr`;
  return `${Math.round(n).toLocaleString('vi-VN')} đ`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (s: string | undefined | null): s is string => !!s && DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
/** Số ngày từ `a` đến `b` (YYYY-MM-DD, tính theo lịch, không lệch múi giờ) */
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const fmtD = (s: string) => (isDate(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s);

// ---------------- Lịch sử mua ----------------
/** PO tính vào lịch sử mua (đã đặt với NCC; PO cũ chưa hủy) */
export const isOrderedPo = (p: VendorPO) => PO_ORDERED.includes(poStatusOf(p));

/** Thứ tự "gần nhất": ngày đặt, rồi lúc duyệt, rồi mã (giống ORDER BY của máy chủ) */
function newer(a: VendorPO, b: VendorPO): boolean {
  const da = a.orderDate ?? '', db = b.orderDate ?? '';
  if (da !== db) return da > db;
  const ta = a.approvedAt ?? 0, tb = b.approvedAt ?? 0;
  if (ta !== tb) return ta > tb;
  return a.id > b.id;
}

/** Đơn giá của lần mua gần nhất cùng SKU (PO đã đặt khác PO đang xét) */
export function lastPurchase(pos: VendorPO[], sku: string, exceptId: string): { price: number; code: string; po: VendorPO } | null {
  let best: VendorPO | null = null;
  let price = 0;
  for (const p of pos) {
    if (p.id === exceptId || !isOrderedPo(p)) continue;
    const l = p.lines.find((x) => x.sku === sku);
    if (!l) continue;
    if (!best || newer(p, best)) { best = p; price = Number(l.unitPrice) || 0; }
  }
  return best ? { price, code: best.code, po: best } : null;
}

/** NCC đã từng có PO đã đặt (không tính PO đang xét) */
export const vendorHasHistory = (pos: VendorPO[], vendor: string, exceptId: string) => {
  const k = vendorKey(vendor);
  return !!k && pos.some((p) => p.id !== exceptId && isOrderedPo(p) && vendorKey(p.vendor) === k);
};

export const vendorApproved = (cfg: PurchaseCfg, vendor: string) => { const k = vendorKey(vendor); return !!k && cfg.approvedVendors.some((v) => vendorKey(v) === k); };

// ---------------- Thẩm quyền Phòng Mua ----------------
export type PoRouteCode = 'LIMIT' | 'PRICE_UP' | 'OVER_COST' | 'NEW_VENDOR' | 'NOT_APPROVED_VENDOR' | 'ADVANCE';
export type PoRouteReason = { code: PoRouteCode; text: string; sku?: string };

/**
 * Đơn có nằm trong thẩm quyền Phòng Mua không. Vượt một điều kiện bất kỳ thì phải trình Ban Lãnh Đạo:
 *  - tổng giá trị ≥ hạn mức;
 *  - đơn giá một SKU tăng hơn X% so với lần mua gần nhất (PO đã đặt); hoặc vượt giá vốn chuẩn của SKU (costPrice > 0);
 *  - NCC mới (chưa từng có PO đã đặt, không có trong danh sách chuẩn) / ngoài danh sách chuẩn (khi danh sách có tên);
 *  - tạm ứng cho NCC hơn Y% giá trị đơn.
 * `viewCost`: người xem có quyền xem giá vốn — không có thì câu lý do không ghi số giá vốn.
 */
export function purchaseRouting(po: VendorPO, ctx: { cfg: PurchaseCfg; pos: VendorPO[]; skus: Pick<SkuItem, 'sku' | 'costPrice'>[]; viewCost: boolean }): { ok: boolean; total: number; reasons: PoRouteReason[] } {
  const { cfg } = ctx;
  const total = poTotal(po);
  const reasons: PoRouteReason[] = [];
  if (cfg.limit > 0 && total >= cfg.limit) reasons.push({ code: 'LIMIT', text: `Vượt hạn mức ${moneyShort(cfg.limit)} (tổng ${moneyShort(total)})` });
  const bp = Math.round((Number(cfg.priceUpPct) || 0) * 100);
  for (const l of po.lines) {
    const unit = Number(l.unitPrice) || 0;
    if (!l.sku || unit <= 0) continue;
    const last = lastPurchase(ctx.pos, l.sku, po.id);
    if (last && last.price > 0 && unit * 10000 > last.price * (10000 + bp)) {
      const pct = ((unit - last.price) / last.price) * 100;
      reasons.push({ code: 'PRICE_UP', sku: l.sku, text: `Đơn giá ${l.sku} tăng ${pct.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% so với lần mua gần nhất (${last.code}: ${last.price.toLocaleString('vi-VN')} đ)` });
    }
    if (cfg.checkCost) {
      const cost = Number(ctx.skus.find((k) => k.sku === l.sku)?.costPrice) || 0;
      if (cost > 0 && unit > cost) reasons.push({ code: 'OVER_COST', sku: l.sku, text: ctx.viewCost ? `Đơn giá ${l.sku} vượt giá vốn chuẩn (${cost.toLocaleString('vi-VN')} đ)` : `Đơn giá ${l.sku} vượt giá vốn chuẩn` });
    }
  }
  if (cfg.checkNewVendor && vendorKey(po.vendor)) {
    const inList = vendorApproved(cfg, po.vendor);
    if (!inList && !vendorHasHistory(ctx.pos, po.vendor, po.id)) reasons.push({ code: 'NEW_VENDOR', text: 'NCC mới (chưa từng đặt hàng, chưa có trong danh sách chuẩn)' });
    else if (!inList && cfg.approvedVendors.length > 0) reasons.push({ code: 'NOT_APPROVED_VENDOR', text: 'NCC ngoài danh sách chuẩn' });
  }
  const adv = Number(po.advancePct) || 0;
  if (adv > (Number(cfg.advancePct) || 0)) reasons.push({ code: 'ADVANCE', text: `Tạm ứng ${adv.toLocaleString('vi-VN')}% vượt mức ${Number(cfg.advancePct).toLocaleString('vi-VN')}%` });
  return { ok: reasons.length === 0, total, reasons };
}

// ---------------- Ngày hàng về ----------------
/** Ngày về đang theo dõi: ngày về hiện tại (PO v66); PO cũ: ETA sớm nhất của đợt chưa nhập, không có thì ngày dự kiến */
export function poEta(po: VendorPO): string | undefined {
  if (po.etaCurrent) return po.etaCurrent;
  if (po.status) return po.etaOriginal || po.expectedDate || undefined;
  const next = po.shipments.filter((s) => s.status !== 'RECEIVED' && s.eta).map((s) => s.eta).sort()[0];
  return next || po.expectedDate || undefined;
}

export type EtaLevel = 'UPCOMING' | 'DUE_TODAY' | 'OVERDUE';
export type EtaAlert = { level: EtaLevel; days: number; eta: string; text: string; tone: Tone };

/** Cảnh báo ngày về cho PO đã đặt / về một phần: còn ≤ 2 ngày, về hôm nay, trễ X ngày */
export function etaAlert(po: VendorPO, today: string): EtaAlert | null {
  if (!PO_INBOUND.includes(poStatusOf(po))) return null;
  const eta = poEta(po);
  if (!isDate(eta)) return null;
  const d = dayDiff(today, eta);
  if (d < 0) return { level: 'OVERDUE', days: -d, eta, text: `Trễ ${-d} ngày`, tone: 'red' };
  if (d === 0) return { level: 'DUE_TODAY', days: 0, eta, text: 'Về hôm nay', tone: 'orange' };
  if (d <= 2) return { level: 'UPCOMING', days: d, eta, text: `Còn ${d} ngày`, tone: 'blue' };
  return null;
}

export type PoQuick = 'ALL' | 'WAIT_BUY' | 'WAIT_BOD' | 'INBOUND' | 'OVERDUE';
export const PO_QUICK: { id: PoQuick; label: string }[] = [
  { id: 'ALL', label: 'Tất cả' }, { id: 'WAIT_BUY', label: 'Chờ mua hàng' }, { id: 'WAIT_BOD', label: 'Chờ BOD duyệt' }, { id: 'INBOUND', label: 'Đang về' }, { id: 'OVERDUE', label: 'Trễ hạn' },
];
export function poQuickMatch(po: VendorPO, q: PoQuick, today: string): boolean {
  const st = poStatusOf(po);
  if (q === 'WAIT_BUY') return st === 'PENDING_PURCHASING' || st === 'PURCHASING_REVIEW';
  if (q === 'WAIT_BOD') return st === 'PENDING_BOD';
  if (q === 'INBOUND') return PO_INBOUND.includes(st);
  if (q === 'OVERDUE') return etaAlert(po, today)?.level === 'OVERDUE';
  return true;
}

// ---------------- v68: tách danh sách Đề xuất (PR) / Đơn đặt hàng (PO) ----------------
/** Tab "Đề xuất mua hàng (PR)": việc của người đề xuất và Phòng Mua trước khi đặt hàng, kể cả đề xuất bị từ chối / hủy */
export const PR_TAB: readonly PoStatus[] = ['DRAFT', 'PENDING_PURCHASING', 'PURCHASING_REVIEW', 'PENDING_BOD', 'REJECTED', 'CANCELLED'];
/** Tab "Đơn đặt hàng (PO)": đơn đã duyệt mua */
export const PO_TAB: readonly PoStatus[] = ['APPROVED_ORDERED', 'PARTIAL_RECEIVED', 'COMPLETED'];
/**
 * Đơn thuộc tab nào. Riêng PO đã đặt rồi mới hủy (có người duyệt đặt hàng, hoặc PO cũ trước v66) là chứng từ của Phòng Mua:
 * nằm ở tab PO (lọc "Đã hủy"), không lẫn với đề xuất bị hủy.
 */
export function poStage(po: VendorPO): 'PR' | 'PO' {
  const st = poStatusOf(po);
  if (PO_TAB.includes(st)) return 'PO';
  if (st === 'CANCELLED' && (!po.status || !!po.approvedAt)) return 'PO';
  return 'PR';
}

export type PrQuick = 'ALL' | 'MINE' | 'DRAFT' | 'WAIT_BUY' | 'WAIT_BOD' | 'CLOSED';
export const PR_QUICK: { id: PrQuick; label: string }[] = [
  { id: 'ALL', label: 'Tất cả' }, { id: 'MINE', label: 'Của tôi' }, { id: 'DRAFT', label: 'Nháp' }, { id: 'WAIT_BUY', label: 'Chờ Phòng Mua' }, { id: 'WAIT_BOD', label: 'Chờ BOD duyệt' }, { id: 'CLOSED', label: 'Từ chối / hủy' },
];
export function prQuickMatch(po: VendorPO, q: PrQuick, meId: string | undefined): boolean {
  const st = poStatusOf(po);
  if (q === 'MINE') return !!meId && (po.requestedBy ?? po.createdBy) === meId;
  if (q === 'DRAFT') return st === 'DRAFT';
  if (q === 'WAIT_BUY') return st === 'PENDING_PURCHASING' || st === 'PURCHASING_REVIEW';
  if (q === 'WAIT_BOD') return st === 'PENDING_BOD';
  if (q === 'CLOSED') return st === 'REJECTED' || st === 'CANCELLED';
  return true;
}

// v69: thay 4 thẻ KPI bằng số đếm trên nút lọc nhanh — thêm "Sắp về 15 ngày" (PO đang về, ngày về trong 15 ngày tới)
export type PoListQuick = 'ALL' | 'INBOUND' | 'SOON' | 'OVERDUE' | 'COMPLETED' | 'CANCELLED';
export const PO_LIST_QUICK: { id: PoListQuick; label: string }[] = [
  { id: 'ALL', label: 'Tất cả' }, { id: 'INBOUND', label: 'Đang về' }, { id: 'SOON', label: 'Sắp về 15 ngày' }, { id: 'OVERDUE', label: 'Trễ hạn' }, { id: 'COMPLETED', label: 'Hoàn tất' }, { id: 'CANCELLED', label: 'Đã hủy' },
];
const addDaysIso = (d: string, n: number) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
export function poListQuickMatch(po: VendorPO, q: PoListQuick, today: string): boolean {
  const st = poStatusOf(po);
  if (q === 'INBOUND') return PO_INBOUND.includes(st);
  if (q === 'SOON') { const e = poEta(po); return PO_INBOUND.includes(st) && !!e && e >= today && e <= addDaysIso(today, 15); }
  if (q === 'OVERDUE') return etaAlert(po, today)?.level === 'OVERDUE';
  if (q === 'COMPLETED') return st === 'COMPLETED';
  if (q === 'CANCELLED') return st === 'CANCELLED';
  return true;
}

// ---------------- Nhận hàng ----------------
/** Tiến độ nhận từng dòng: đặt / đã nhận / còn thiếu / chưa lên lịch đợt */
export const poReceiveRows = (po: VendorPO) => po.lines.map((l) => { const s = poLineStats(po, l); return { sku: l.sku, ordered: s.ordered, received: s.received, remaining: s.backorder, unscheduled: s.unscheduled }; });

/** Trạng thái sau khi nhập kho (PO v66): đủ hết → COMPLETED, có nhận → PARTIAL_RECEIVED */
export function statusAfterReceive(po: VendorPO): PoStatus {
  const st = poStatusOf(po);
  if (!PO_INBOUND.includes(st)) return st;
  const all = po.lines.every((l) => shippedQty(po, l.sku, ['RECEIVED']) >= l.qty);
  if (all) return 'COMPLETED';
  return po.lines.some((l) => shippedQty(po, l.sku, ['RECEIVED']) > 0) ? 'PARTIAL_RECEIVED' : 'APPROVED_ORDERED';
}

// ---------------- Lịch sử chỉnh sửa ----------------
const lineText = (l: PoLine) => `${l.qty.toLocaleString('vi-VN')} × ${l.unitPrice.toLocaleString('vi-VN')} đ`;
const nz = (v: string | number | undefined | null) => (v === undefined || v === '' ? null : v);

/** Các thay đổi của Phòng Mua so với bản trước (mỗi trường / dòng hàng 1 dòng lịch sử) */
export function poDiff(before: VendorPO, after: PoEditable, by: string, reason: string, at: number): PoRevision[] {
  const out: PoRevision[] = [];
  const add = (field: PoRevision['field'], oldValue: string | number | null, newValue: string | number | null, sku?: string) => out.push({ at, by, field, ...(sku ? { sku } : {}), oldValue, newValue, reason });
  if (vendorClean(before.vendor ?? '') !== vendorClean(after.vendor ?? '')) add('vendor', nz(vendorClean(before.vendor ?? '')), nz(vendorClean(after.vendor ?? '')));
  for (const l of after.lines) {
    const o = before.lines.find((x) => x.sku === l.sku);
    if (!o) { add('line', null, lineText(l), l.sku); continue; }
    if (o.qty !== l.qty) add('qty', o.qty, l.qty, l.sku);
    if (o.unitPrice !== l.unitPrice) add('unitPrice', o.unitPrice || null, l.unitPrice || null, l.sku);
  }
  for (const o of before.lines) if (!after.lines.some((l) => l.sku === o.sku)) add('line', lineText(o), null, o.sku);
  if ((before.paymentTerms ?? '').trim() !== (after.paymentTerms ?? '').trim()) add('paymentTerms', nz((before.paymentTerms ?? '').trim()), nz((after.paymentTerms ?? '').trim()));
  if ((before.advancePct ?? 0) !== (after.advancePct ?? 0)) add('advancePct', before.advancePct ?? null, after.advancePct ?? null);
  if ((before.etaOriginal ?? '') !== (after.etaOriginal ?? '')) add('etaOriginal', nz(before.etaOriginal), nz(after.etaOriginal));
  return out;
}

/** Đổi NCC / giá / số lượng / bỏ dòng / dời ngày về đã có: bắt buộc lý do. Điền lần đầu (điều khoản, ngày về) thì không */
export const revNeedsReason = (revs: PoRevision[]) => revs.some((r) => ['vendor', 'unitPrice', 'qty', 'line', 'etaOriginal'].includes(r.field) && r.oldValue !== null && r.oldValue !== '');

export const REV_FIELD: Record<PoRevision['field'], string> = {
  vendor: 'Nhà cung cấp', unitPrice: 'Đơn giá', qty: 'Số lượng', line: 'Dòng hàng', paymentTerms: 'Điều khoản thanh toán', advancePct: 'Tạm ứng (%)', etaOriginal: 'Ngày về dự kiến',
};

/** Không tự duyệt khi vượt thẩm quyền: người đề xuất và người đã sửa NCC / đơn giá / thêm bớt dòng hàng */
export const poNoSelfIds = (po: VendorPO): string[] => [...new Set([po.requestedBy ?? po.createdBy, ...(po.revisions ?? []).filter((r) => r.field === 'vendor' || r.field === 'unitPrice' || r.field === 'line').map((r) => r.by)].filter((x): x is string => !!x))];

// ---------------- Kiểm tra dữ liệu ----------------
/** Lỗi của đề xuất khi gửi Phòng Mua (NCC, đơn giá có thể để Phòng Mua điền) */
export function poRequestErrors(p: Pick<VendorPO, 'lines'>): string[] {
  const errs: string[] = [];
  if (!p.lines.length) errs.push('Chọn ít nhất 1 mặt hàng');
  if (p.lines.some((l) => !l.sku)) errs.push('Dòng hàng chưa chọn SKU');
  if (p.lines.some((l) => !(l.qty > 0))) errs.push('Số lượng phải lớn hơn 0');
  if (p.lines.some((l) => l.unitPrice < 0)) errs.push('Đơn giá không âm');
  if (new Set(p.lines.map((l) => l.sku)).size !== p.lines.length) errs.push('SKU bị trùng dòng');
  return errs;
}

/** Lỗi khi đặt hàng / trình duyệt: đủ NCC, đơn giá, ngày về dự kiến */
export function poOrderErrors(p: VendorPO): string[] {
  const errs = poRequestErrors(p);
  if (vendorClean(p.vendor ?? '').length < 2) errs.push('Nhập nhà cung cấp');
  if (p.lines.some((l) => !(l.unitPrice > 0))) errs.push('Nhập đơn giá mua cho mọi dòng');
  if (!isDate(p.etaOriginal)) errs.push('Nhập ngày về dự kiến');
  const adv = p.advancePct ?? 0;
  if (adv < 0 || adv > 100) errs.push('Tạm ứng trong khoảng 0–100%');
  return errs;
}

// ---------------- Máy trạng thái ----------------
export interface PoActCtx {
  me: Pick<User, 'id' | 'name' | 'role'>;
  can: (a: Action) => boolean;
  now: number;
  today: string;
  cfg: PurchaseCfg;
  pos: VendorPO[];
  skus: Pick<SkuItem, 'sku' | 'costPrice'>[];
  /** Người thao tác được xem giá vốn (price.viewCost): câu lý do vượt giá vốn có ghi số */
  viewCost: boolean;
  /** Giám đốc duy nhất của doanh nghiệp và chính sách cho tự duyệt có ghi nhật ký (wfPolicy.soleBodSelf) */
  soleBodSelf: boolean;
  /** Người có quyền Phòng Mua (để báo đề xuất mới), người duyệt bước Ban Lãnh Đạo (để báo khi trình) */
  buyers?: string[];
  bodApprovers?: string[];
}

export type PoTell = { to: string; title: string; body: string };
export type PoActResult =
  | { ok: true; po: VendorPO; msg: string; tell: PoTell[]; audit?: { action: string; detail: string; level: 'INFO' | 'WARN' }; linked?: boolean }
  | { ok: false; error: string };

const bad = (error: string): PoActResult => ({ ok: false, error });
const reasonOk = (s: string | undefined) => (s ?? '').trim().length >= 3;

/** Ghép phần sửa được vào PO (không đụng trạng thái, người duyệt, lịch sử). v68: dùng cả ở form sửa nháp (lưu + gửi trong 1 lượt bấm) */
export function applyEdit(po: VendorPO, patch: PoEditable): VendorPO {
  const eta = patch.etaOriginal || undefined;
  return {
    ...po, vendor: vendorClean(patch.vendor ?? ''), lines: patch.lines.map((l) => ({ ...l, allocations: l.allocations.filter((a) => a.qty > 0) })), purpose: patch.purpose, note: patch.note.trim(),
    neededBy: patch.neededBy || undefined, salesOrderId: patch.salesOrderId || undefined, projectId: patch.projectId || undefined,
    paymentTerms: patch.paymentTerms?.trim() || undefined, advancePct: patch.advancePct || undefined, etaOriginal: eta,
    quotes: patch.quotes?.length ? patch.quotes : undefined, quoteNote: patch.quoteNote?.trim() || undefined,
    expectedDate: eta || patch.neededBy || po.expectedDate,
  };
}

/**
 * v69 Chế độ thử nghiệm: sửa tự do đề xuất / PO ở mọi trạng thái (giữ nguyên trạng thái, đợt hàng, người duyệt).
 * Vẫn ghi lịch sử thay đổi, lý do có tiền tố "Thử nghiệm". Trả lỗi nếu không có gì thay đổi.
 */
export function testEditPo(po: VendorPO, patch: PoEditable, by: string, reason: string, at: number): { ok: true; po: VendorPO; changes: number } | { ok: false; error: string } {
  const next = applyEdit(po, patch);
  const why = `Thử nghiệm${reason.trim() ? `: ${reason.trim()}` : ''}`;
  const revs = poDiff(po, next, by, why, at);
  const extra = JSON.stringify([po.quotes ?? [], po.quoteNote ?? '']) !== JSON.stringify([next.quotes ?? [], next.quoteNote ?? '']);
  if (!revs.length && !extra) return { ok: false, error: 'Không có thay đổi' };
  const etaMoved = revs.some((r) => r.field === 'etaOriginal');
  return { ok: true, po: { ...next, etaCurrent: etaMoved && po.etaCurrent ? next.etaOriginal : po.etaCurrent, revisions: [...(po.revisions ?? []), ...revs] }, changes: revs.length };
}

/** Đặt hàng: chốt ngày đặt, ngày về gốc (không ghi đè về sau), người duyệt */
function ordered(po: VendorPO, ctx: PoActCtx, extra: Partial<VendorPO> = {}): VendorPO {
  return { ...po, ...extra, status: 'APPROVED_ORDERED', approvedBy: ctx.me.id, approvedAt: ctx.now, decidedAt: ctx.now, orderDate: ctx.today, etaCurrent: po.etaOriginal, expectedDate: po.etaOriginal ?? po.expectedDate, returnReason: undefined, cancelled: undefined };
}

/**
 * Áp một thao tác lên đề xuất / PO: kiểm tra trạng thái, quyền, thẩm quyền, không tự duyệt; trả PO mới + thông báo cần gửi.
 * App (poAction) ghi PO, gửi thông báo, ghi nhật ký. Máy chủ (po_guard) kiểm tra lại khi lưu.
 */
export function applyPoAction(po: VendorPO, act: PoAct, ctx: PoActCtx): PoActResult {
  const st = poStatusOf(po);
  const me = ctx.me.id;
  const buyer = ctx.can('po.manage');
  const requester = po.requestedBy ?? po.createdBy;
  const isReq = requester === me;
  const tellReq = (title: string, body: string): PoTell[] => (requester && requester !== me ? [{ to: requester, title, body }] : []);
  const name = `${po.code}${po.vendor ? ` · ${po.vendor}` : ''}`;
  switch (act.type) {
    case 'SUBMIT': {
      if (st !== 'DRAFT') return bad('Đề xuất không ở trạng thái nháp');
      if (!isReq && !buyer) return bad('Chỉ người đề xuất gửi được đề xuất này');
      const errs = poRequestErrors(po);
      if (errs.length) return bad(errs.join('; '));
      // v68: mọi đề xuất (kể cả do Phòng Mua / Giám đốc tạo) vào hàng chờ Phòng Mua; Phòng Mua bấm "Nhận xử lý" mới nhập NCC, giá, điều khoản
      return {
        ok: true, po: { ...po, status: 'PENDING_PURCHASING', requestedAt: ctx.now }, msg: buyer ? `Đã gửi ${po.code}. Bấm "Nhận xử lý" để nhập NCC, đơn giá, ngày về` : `Đã gửi ${po.code} cho Phòng Mua`,
        tell: (ctx.buyers ?? []).filter((u) => u !== me).map((to) => ({ to, title: `Đề xuất mua hàng mới: ${po.code}`, body: `${ctx.me.name} đề xuất ${po.lines.length} mặt hàng${po.neededBy ? `, cần trước ${fmtD(po.neededBy)}` : ''}` })),
      };
    }
    case 'WITHDRAW': {
      if (st !== 'PENDING_PURCHASING' || po.buyerId) return bad('Phòng Mua đã nhận xử lý, không rút về được. Liên hệ Phòng Mua hoặc hủy đề xuất');
      if (!isReq) return bad('Chỉ người đề xuất rút về được');
      return { ok: true, po: { ...po, status: 'DRAFT' }, msg: `Đã rút ${po.code} về nháp`, tell: [] };
    }
    case 'TAKE': {
      if (st !== 'PENDING_PURCHASING') return bad('Đề xuất không ở trạng thái chờ Phòng Mua');
      if (!buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
      return { ok: true, po: { ...po, status: 'PURCHASING_REVIEW', buyerId: me, takenAt: ctx.now }, msg: `Đã nhận xử lý ${po.code}`, tell: tellReq(`Phòng Mua đã nhận ${po.code}`, `${ctx.me.name} đang xử lý đề xuất của bạn`) };
    }
    case 'EDIT': {
      const patch = act.patch;
      if (st === 'DRAFT') {
        if (!isReq && !buyer) return bad('Chỉ người đề xuất sửa được bản nháp');
        return { ok: true, po: applyEdit(po, patch), msg: `Đã lưu ${po.code}`, tell: [] };
      }
      if (st !== 'PENDING_PURCHASING' && st !== 'PURCHASING_REVIEW') return bad(st === 'PENDING_BOD' ? 'Đơn đang chờ Ban Lãnh Đạo duyệt: rút lại về Phòng Mua trước khi sửa' : 'Đơn đã đặt hàng / đã đóng: không sửa NCC, giá, dòng hàng (chỉ dời ngày về)');
      if (!buyer) return bad('Chỉ Phòng Mua sửa được đề xuất đã gửi');
      const next = applyEdit(po, patch);
      const revs = poDiff(po, next, me, act.reason.trim(), ctx.now);
      if (revNeedsReason(revs) && !reasonOk(act.reason)) return bad('Nhập lý do thay đổi (đổi NCC, đơn giá, số lượng, bỏ dòng hoặc dời ngày về)');
      const vendorChanged = revs.some((r) => r.field === 'vendor' && r.oldValue !== null);
      const etaRev = revs.find((r) => r.field === 'etaOriginal');
      const etaMoved = !!etaRev && ((etaRev.oldValue !== null) || (!!po.neededBy && isDate(next.etaOriginal) && next.etaOriginal > po.neededBy));
      const tell = vendorChanged || etaMoved
        ? tellReq(`Phòng Mua cập nhật ${po.code}`, [vendorChanged ? `Đổi NCC: ${po.vendor || '—'} → ${next.vendor}` : '', etaMoved ? `Ngày về dự kiến: ${next.etaOriginal ? fmtD(next.etaOriginal) : '—'}${po.neededBy ? ` (bạn cần trước ${fmtD(po.neededBy)})` : ''}` : '', act.reason.trim() ? `Lý do: ${act.reason.trim()}` : ''].filter(Boolean).join('. '))
        : [];
      return {
        ok: true, po: { ...next, status: 'PURCHASING_REVIEW', buyerId: po.buyerId ?? me, takenAt: po.takenAt ?? ctx.now, revisions: [...(po.revisions ?? []), ...revs] },
        msg: revs.length ? `Đã lưu ${po.code}, ghi ${revs.length} thay đổi vào lịch sử` : `Đã lưu ${po.code}`, tell,
      };
    }
    case 'APPROVE': {
      if (st !== 'PENDING_PURCHASING' && st !== 'PURCHASING_REVIEW') return bad('Đơn không ở bước Phòng Mua xử lý');
      if (!buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
      const errs = poOrderErrors(po);
      if (errs.length) return bad(errs.join('; '));
      const r = purchaseRouting(po, { cfg: ctx.cfg, pos: ctx.pos, skus: ctx.skus, viewCost: ctx.viewCost });
      if (!r.ok) return bad(`Vượt thẩm quyền Phòng Mua: ${r.reasons.map((x) => x.text).join('; ')}. Bấm "Trình Ban Lãnh Đạo duyệt"`);
      return {
        ok: true, po: ordered(po, ctx, { buyerId: po.buyerId ?? me, takenAt: po.takenAt ?? ctx.now }), msg: `Đã duyệt và đặt hàng ${po.code} (${moneyShort(r.total)}), ngày về dự kiến ${fmtD(po.etaOriginal!)}`,
        tell: tellReq(`Đã đặt hàng: ${name}`, `Ngày về dự kiến ${fmtD(po.etaOriginal!)}`),
      };
    }
    case 'SUBMIT_BOD': {
      if (st !== 'PENDING_PURCHASING' && st !== 'PURCHASING_REVIEW') return bad('Đơn không ở bước Phòng Mua xử lý');
      if (!buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
      const errs = poOrderErrors(po);
      if (errs.length) return bad(errs.join('; '));
      // Lý do lưu vào đơn và gửi người đề xuất: không ghi số giá vốn (người đề xuất có thể không được xem giá vốn)
      const r = purchaseRouting(po, { cfg: ctx.cfg, pos: ctx.pos, skus: ctx.skus, viewCost: false });
      if (r.ok) return bad('Đơn nằm trong thẩm quyền Phòng Mua: bấm "Duyệt & Đặt hàng ngay"');
      const texts = r.reasons.map((x) => x.text);
      return {
        ok: true, po: { ...po, status: 'PENDING_BOD', buyerId: po.buyerId ?? me, takenAt: po.takenAt ?? ctx.now, routing: { at: ctx.now, by: me, total: r.total, reasons: texts }, returnReason: undefined },
        msg: `Đã trình Ban Lãnh Đạo duyệt ${po.code}: ${texts.join('; ')}`,
        tell: [
          ...(ctx.bodApprovers ?? []).filter((u) => u !== me).map((to) => ({ to, title: `Đơn mua chờ duyệt: ${name}`, body: `${moneyShort(r.total)}. ${texts.join('; ')}` })),
          ...tellReq(`${po.code} đã trình Ban Lãnh Đạo`, texts.join('; ')),
        ],
      };
    }
    case 'RECALL': {
      if (st !== 'PENDING_BOD') return bad('Đơn không ở trạng thái chờ Ban Lãnh Đạo');
      if (!buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
      if (!reasonOk(act.reason)) return bad('Nhập lý do rút lại');
      return { ok: true, po: { ...po, status: 'PURCHASING_REVIEW', returnReason: `Phòng Mua rút lại: ${act.reason.trim()}` }, msg: `Đã rút ${po.code} về Phòng Mua`, tell: [] };
    }
    case 'BOD_APPROVE': {
      if (st !== 'PENDING_BOD') return bad('Đơn không ở trạng thái chờ Ban Lãnh Đạo');
      const self = poNoSelfIds(po).includes(me);
      if (self && !ctx.soleBodSelf) return bad('Không tự duyệt: bạn là người đề xuất hoặc đã sửa NCC / đơn giá của đơn này');
      const errs = poOrderErrors(po);
      if (errs.length) return bad(errs.join('; '));
      const selfLog = self ? `Giám đốc duy nhất tự duyệt đơn mua vượt thẩm quyền ${po.code} (${po.routing?.reasons.join('; ') ?? ''})` : undefined;
      const buyerId = po.routing?.by ?? po.buyerId;
      return {
        ok: true, po: ordered(po, ctx, selfLog ? { selfLog } : {}), msg: `Đã duyệt ${po.code}, Phòng Mua đặt hàng ngay`,
        tell: [...tellReq(`Đã duyệt và đặt hàng: ${name}`, `Ngày về dự kiến ${po.etaOriginal ? fmtD(po.etaOriginal) : '—'}`), ...(buyerId && buyerId !== me && buyerId !== requester ? [{ to: buyerId, title: `Ban Lãnh Đạo đã duyệt ${po.code}`, body: 'Đơn đã chuyển sang Đã đặt hàng' }] : [])],
      };
    }
    case 'BOD_RETURN': {
      if (st !== 'PENDING_BOD') return bad('Đơn không ở trạng thái chờ Ban Lãnh Đạo');
      if (!reasonOk(act.reason)) return bad('Nhập nội dung cần Phòng Mua bổ sung');
      const buyerId = po.routing?.by ?? po.buyerId;
      return {
        ok: true, po: { ...po, status: 'PURCHASING_REVIEW', returnReason: act.reason.trim() }, msg: `Đã trả ${po.code} về Phòng Mua`,
        tell: buyerId && buyerId !== me ? [{ to: buyerId, title: `Ban Lãnh Đạo trả lại ${po.code}`, body: act.reason.trim() }] : [],
      };
    }
    case 'BOD_REJECT':
    case 'REJECT': {
      if (act.type === 'BOD_REJECT' ? st !== 'PENDING_BOD' : st !== 'PENDING_PURCHASING' && st !== 'PURCHASING_REVIEW') return bad('Đơn không ở bước được từ chối');
      if (act.type === 'REJECT' && !buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
      if (!reasonOk(act.reason)) return bad('Nhập lý do từ chối');
      const buyerId = po.routing?.by ?? po.buyerId;
      return {
        ok: true, po: { ...po, status: 'REJECTED', cancelled: true, rejectReason: act.reason.trim(), rejectedBy: me, decidedAt: ctx.now }, msg: `Đã từ chối ${po.code}`,
        tell: [...tellReq(`Từ chối đề xuất mua: ${po.code}`, act.reason.trim()), ...(act.type === 'BOD_REJECT' && buyerId && buyerId !== me && buyerId !== requester ? [{ to: buyerId, title: `Ban Lãnh Đạo từ chối ${po.code}`, body: act.reason.trim() }] : [])],
      };
    }
    case 'CANCEL': {
      if (!reasonOk(act.reason)) return bad('Nhập lý do hủy');
      if (PO_PRE_ORDER.includes(st)) {
        if (!isReq && !buyer) return bad('Chỉ người đề xuất hoặc Phòng Mua hủy được');
      } else if (st === 'APPROVED_ORDERED') {
        if (!buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
        if (po.shipments.some((s) => s.status === 'RECEIVED')) return bad('PO đã có hàng nhập kho, không hủy được');
      } else return bad(st === 'PARTIAL_RECEIVED' ? 'PO đã nhận một phần: dùng "Chốt thiếu hàng" để đóng PO' : 'Đơn đã đóng');
      return {
        ok: true, po: { ...po, ...(po.status ? { status: 'CANCELLED' as const } : {}), cancelled: true, cancelReason: act.reason.trim(), cancelledBy: me, decidedAt: ctx.now }, msg: `Đã hủy ${po.code}`,
        tell: isReq ? (po.buyerId && po.buyerId !== me ? [{ to: po.buyerId, title: `Người đề xuất đã hủy ${po.code}`, body: act.reason.trim() }] : []) : tellReq(`Đã hủy ${po.code}`, act.reason.trim()),
        linked: st === 'APPROVED_ORDERED',
      };
    }
    case 'ETA': {
      if (!PO_INBOUND.includes(st)) return bad('Chỉ dời ngày về của PO đã đặt, chưa về đủ');
      if (!buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
      if (!isDate(act.to)) return bad('Chọn ngày về mới');
      const from = poEta(po) ?? '';
      if (act.to === from) return bad('Ngày về mới trùng ngày hiện tại');
      if (!reasonOk(act.reason)) return bad('Nhập lý do dời ngày về');
      const h: PoEtaChange = { at: ctx.now, by: me, from, to: act.to, reason: act.reason.trim() };
      return {
        ok: true, po: { ...po, etaCurrent: act.to, expectedDate: act.to, etaHistory: [...(po.etaHistory ?? []), h] }, msg: `${po.code}: ngày về ${from ? `${fmtD(from)} → ` : ''}${fmtD(act.to)}`,
        tell: tellReq(`Dời ngày về ${po.code}`, `${from ? `${fmtD(from)} → ` : ''}${fmtD(act.to)}. Lý do: ${act.reason.trim()}`), linked: true,
      };
    }
    case 'CLOSE_SHORT': {
      if (st !== 'PARTIAL_RECEIVED' || !po.status) return bad('Chỉ chốt thiếu PO đã nhận một phần');
      if (!buyer) return bad('Cần quyền Phòng Mua (Tạo / sửa PO)');
      if (!reasonOk(act.reason)) return bad('Nhập lý do chốt thiếu hàng');
      return { ok: true, po: { ...po, status: 'COMPLETED', closedShortReason: act.reason.trim(), decidedAt: ctx.now }, msg: `Đã chốt ${po.code}, phần còn thiếu không về nữa`, tell: tellReq(`${po.code} chốt thiếu hàng`, act.reason.trim()), linked: true };
    }
  }
  return bad('Thao tác không hợp lệ');
}

/** Tóm tắt dòng cho bảng / thông báo: "3 mặt hàng: SKU-1 ×10, SKU-2 ×5…" */
export const poGoods = (po: VendorPO) => `${po.lines.length} mặt hàng: ${po.lines.slice(0, 3).map((l) => `${l.sku} ×${l.qty.toLocaleString('vi-VN')}`).join(', ')}${po.lines.length > 3 ? '…' : ''}`;
