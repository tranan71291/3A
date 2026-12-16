/**
 * v67: Định mức vật tư (BOM 1 cấp) & Lệnh chuyển đổi / tách–ghép sản phẩm.
 * Logic thuần dùng chung cho app (trình duyệt) và bộ kiểm thử: không 'use client', không React, chỉ nhập kiểu từ ../types
 * và hàm thuần trong ./stock, ./supply, ./purchase.
 *
 * Nguyên tắc kho: lệnh chưa hoàn thành thì KHÔNG cộng / trừ tồn thực tế. Xác nhận lệnh chỉ chuyển hàng từ tồn tự do sang
 * giữ chỗ (kind CONVERSION, kho tổng) như "Giữ chỗ từ tồn" sẵn có. Chỉ bước "Xác nhận hoàn thành" mới sinh phiếu xuất / nhập.
 * Phiếu kho của lệnh không gắn đơn bán (không saleId) nên kế toán v58 không sinh bút toán: không lệch định khoản.
 *
 * Máy chủ (supabase-v67.sql, trigger conversion_guard) kiểm tra lại luồng trạng thái, người xác nhận hoàn thành và lý do hủy.
 * Sửa luật ở đây phải sửa cả bên đó.
 */
import type { Action, BomLine, ConvAct, ConvGroup, ConvLine, ConversionOrder, ConvStatus, ConvSurplusClass, Role, SalesOrder, SkuItem, StockMove, StockReservation, StockVoucher, SvLine, Tone, VendorPO, WarehouseInfo } from '../types';
import { poEta } from './purchase';
import { MAIN_WH, whQty } from './stock';
import { PO_INBOUND, PO_PRE_ORDER, poStatusOf, shippedQty } from './supply';

/** Làm tròn 3 chữ số thập phân (định mức có thể lẻ: 0,5 m cáp…) */
export const r3 = (n: number) => Math.round(n * 1000) / 1000;
const fmt = (n: number) => r3(n).toLocaleString('vi-VN');

export const CONV_STATUS: Record<ConvStatus, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Nháp', tone: 'muted' },
  WAITING_MATERIAL: { label: 'Chờ vật tư', tone: 'orange' },
  IN_PROGRESS: { label: 'Đang thực hiện', tone: 'blue' },
  COMPLETED: { label: 'Hoàn thành', tone: 'teal' },
  CANCELLED: { label: 'Đã hủy', tone: 'muted' },
};

/** Nhóm chênh lệch vật tư: xanh dương = thừa (tháo ra nhập lại), xanh lá = thiếu nhưng đủ tồn, đỏ = thiếu phải mua */
export const CONV_GROUP: Record<ConvGroup, { label: string; tone: Tone }> = {
  SURPLUS: { label: 'Thừa — tháo ra nhập lại', tone: 'blue' },
  FROM_STOCK: { label: 'Thiếu — lấy từ tồn', tone: 'teal' },
  PURCHASE: { label: 'Thiếu — phải mua', tone: 'red' },
  SAME: { label: 'Không đổi', tone: 'muted' },
};

export const SURPLUS_CLASS: Record<ConvSurplusClass, { label: string; hint: string; tone: Tone }> = {
  NEW: { label: 'Hàng mới', hint: 'Nhập lại kho tổng như hàng mới', tone: 'teal' },
  USED: { label: 'Hàng tháo máy', hint: 'Nhập "Kho hàng tháo máy", tách riêng hàng mới', tone: 'blue' },
  SCRAP: { label: 'Hao hụt', hint: 'Không nhập kho, ghi chi phí hao hụt của lệnh', tone: 'red' },
};

/** Lý do trên phiếu kho sinh từ lệnh (không nằm trong danh sách lý do lập phiếu tay) */
export const CONV_REASON_OUT = 'Xuất chuyển đổi / tách–ghép';
export const CONV_REASON_IN = 'Nhập chuyển đổi / tách–ghép';
/** Tên kho tạo nhanh cho hàng tháo máy (USED) */
export const USED_WH_NAME = 'Kho hàng tháo máy';
export const USED_WH_CODE = 'KTM';

const ACTIVE: readonly ConvStatus[] = ['WAITING_MATERIAL', 'IN_PROGRESS'];
export const convActive = (o: Pick<ConversionOrder, 'status'>) => ACTIVE.includes(o.status);

/** Mã lệnh CD-<năm>-0001 (đánh số lại từ 1 mỗi năm) */
export function nextConvCode(all: Pick<ConversionOrder, 'code'>[], year: number) {
  const p = `CD-${year}-`;
  const n = all.filter((o) => o.code.startsWith(p)).reduce((m, o) => Math.max(m, Number(o.code.slice(p.length)) || 0), 0);
  return `${p}${String(n + 1).padStart(4, '0')}`;
}

// ---------------- Định mức vật tư ----------------
/** Lỗi định mức của 1 sản phẩm: không chứa chính nó, không trùng dòng, SL > 0, mã có trong danh mục */
export function bomErrors(productSku: string, bom: BomLine[], skus: Pick<SkuItem, 'sku' | 'archived'>[]): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  bom.forEach((l, i) => {
    const row = `Dòng ${i + 1}`;
    if (!l.sku) { errs.push(`${row}: chưa chọn vật tư`); return; }
    if (l.sku === productSku) errs.push(`${row}: định mức không được chứa chính sản phẩm ${productSku}`);
    if (!skus.some((k) => k.sku === l.sku)) errs.push(`${row}: mã ${l.sku} không có trong danh mục`);
    if (!(Number.isFinite(l.qty) && l.qty > 0)) errs.push(`${row}: số lượng phải lớn hơn 0`);
    else if (r3(l.qty) !== l.qty) errs.push(`${row}: số lượng tối đa 3 chữ số thập phân`);
    if (seen.has(l.sku)) errs.push(`${row}: ${l.sku} bị trùng, gộp vào 1 dòng`);
    seen.add(l.sku);
  });
  return errs;
}

/** Định mức sạch để lưu: bỏ dòng trống, ghi chú rỗng */
export const bomClean = (bom: BomLine[]): BomLine[] => bom.filter((l) => l.sku).map((l) => ({ sku: l.sku, qty: r3(Number(l.qty) || 0), ...(l.note?.trim() ? { note: l.note.trim() } : {}) }));

const bomQty = (bom: BomLine[] | undefined) => {
  const m = new Map<string, number>();
  (bom ?? []).forEach((l) => { if (l.sku && l.qty > 0) m.set(l.sku, r3((m.get(l.sku) ?? 0) + l.qty)); });
  return m;
};

// ---------------- Tồn để tính chênh lệch ----------------
export type ConvStockData = { skus: SkuItem[]; warehouses: WarehouseInfo[]; reservations: StockReservation[]; stockVouchers: StockVoucher[]; salesOrders: SalesOrder[] };

/**
 * Bản đồ tồn tại kho tổng (nơi thực hiện lệnh):
 * - stockMap = tồn thực tế (tự do + hàng đang giữ chỗ, hàng giữ chỗ luôn nằm ở kho tổng);
 * - reservationMap = đang giữ chỗ (mọi đích) + đơn bán chờ xuất đang giữ mềm (phần chưa xuất, trừ phần đã có giữ chỗ của chính khách / dự án đó)
 *   + phiếu chờ xuất / chờ chuyển đi (trừ phiếu của đơn bán đã tính ở phần giữ mềm).
 * exceptConvId: coi hàng đã giữ cho chính lệnh đó là khả dụng với nó (tính lại lệnh đã xác nhận).
 */
export function conversionStockMaps(d: ConvStockData, exceptConvId?: string) {
  const main = d.warehouses.find((w) => w.main)?.id ?? MAIN_WH;
  const stockMap: Record<string, number> = {};
  const reservationMap: Record<string, number> = {};
  const held = new Map<string, number>();
  const own = new Map<string, number>();
  for (const r of d.reservations) {
    if (r.qty <= 0 || (r.status !== 'HELD' && r.status !== 'PENDING_RELEASE')) continue;
    held.set(r.sku, (held.get(r.sku) ?? 0) + r.qty);
    if (exceptConvId && r.kind === 'CONVERSION' && r.refId === exceptConvId && r.status === 'HELD') own.set(r.sku, (own.get(r.sku) ?? 0) + r.qty);
  }
  const pendingSales = d.salesOrders.filter((o) => o.status === 'PENDING' && (o.whId || main) === main);
  const soft = new Map<string, number>();
  for (const o of pendingSales) {
    const per = new Map<string, number>();
    o.lines.forEach((l) => { if (l.kind === 'SKU' && l.ref) per.set(l.ref, (per.get(l.ref) ?? 0) + Math.max(0, l.qty - (o.issuedQ?.[l.id] ?? 0))); });
    per.forEach((q, sku) => {
      const mine = d.reservations.filter((r) => r.sku === sku && r.status === 'HELD' && r.qty > 0 && ((r.kind === 'CUSTOMER' && !!o.customerId && r.refId === o.customerId) || (r.kind === 'LEAD' && !!o.leadId && r.refId === o.leadId))).reduce((a, r) => a + r.qty, 0);
      soft.set(sku, (soft.get(sku) ?? 0) + Math.max(0, q - mine));
    });
  }
  const pendingIds = new Set(pendingSales.map((o) => o.id));
  const out = new Map<string, number>();
  d.stockVouchers.filter((v) => v.status === 'PENDING' && v.whId === main && (v.type === 'OUT' || v.type === 'TRANSFER') && !(v.saleId && pendingIds.has(v.saleId)))
    .forEach((v) => v.lines.forEach((l) => out.set(l.sku, (out.get(l.sku) ?? 0) + l.qty)));
  for (const k of d.skus) {
    const h = held.get(k.sku) ?? 0;
    stockMap[k.sku] = r3(whQty(k, main, d.warehouses) + h);
    reservationMap[k.sku] = r3(h - (own.get(k.sku) ?? 0) + (soft.get(k.sku) ?? 0) + (out.get(k.sku) ?? 0));
  }
  return { main, stockMap, reservationMap };
}

/** Khả dụng = tồn thực tế − đang giữ chỗ (không âm) */
export const availableOf = (sku: string, stockMap: Record<string, number>, reservationMap: Record<string, number>) => Math.max(0, r3((stockMap[sku] ?? 0) - (reservationMap[sku] ?? 0)));

// ---------------- Chênh lệch định mức ----------------
/**
 * Chênh lệch vật tư khi chuyển qty SP nguồn thành SP đích: delta = SL đích × qty − SL nguồn × qty.
 * delta < 0: thừa (tháo ra nhập lại); delta > 0 và khả dụng ≥ delta: lấy từ tồn; còn lại: lấy phần khả dụng, phần thiếu phải mua.
 * Thứ tự dòng: theo định mức nguồn, rồi các vật tư chỉ có ở định mức đích.
 */
export function computeConversionDiff(sourceBom: BomLine[] | undefined, targetBom: BomLine[] | undefined, qty: number, stockMap: Record<string, number>, reservationMap: Record<string, number>, costMap: Record<string, number> = {}): ConvLine[] {
  const src = bomQty(sourceBom);
  const tgt = bomQty(targetBom);
  const order = [...src.keys(), ...[...tgt.keys()].filter((k) => !src.has(k))];
  return order.map((sku) => {
    const srcQty = src.get(sku) ?? 0;
    const tgtQty = tgt.get(sku) ?? 0;
    const delta = r3(tgtQty * qty - srcQty * qty);
    const available = availableOf(sku, stockMap, reservationMap);
    const unitCost = costMap[sku] ?? 0;
    if (delta <= 0) return { sku, srcQty, tgtQty, delta, available, qtyFromStock: 0, qtyToPurchase: 0, group: delta < 0 ? 'SURPLUS' : 'SAME', unitCost };
    if (available >= delta) return { sku, srcQty, tgtQty, delta, available, qtyFromStock: delta, qtyToPurchase: 0, group: 'FROM_STOCK', unitCost };
    const qtyFromStock = Math.max(0, available);
    return { sku, srcQty, tgtQty, delta, available, qtyFromStock, qtyToPurchase: r3(delta - qtyFromStock), group: 'PURCHASE', unitCost };
  });
}

/**
 * Giá vốn dự kiến của 1 SP đích (đ, làm tròn):
 * giá vốn nguồn − giá trị vật tư tháo ra / SP + giá trị vật tư lắp thêm / SP + nhân công / số lượng.
 * Vật tư tháo ra đi ra khỏi giá vốn đích dù sau đó nhập lại hay hao hụt; phần hao hụt ghi riêng chi phí hao hụt của lệnh.
 */
export function conversionCost(input: { sourceUnitCost: number; lines: Pick<ConvLine, 'delta' | 'unitCost'>[]; laborCost: number; qty: number }) {
  const n = Math.max(1, input.qty);
  const removed = input.lines.reduce((a, l) => a + (l.delta < 0 ? -l.delta * l.unitCost : 0), 0) / n;
  const added = input.lines.reduce((a, l) => a + (l.delta > 0 ? l.delta * l.unitCost : 0), 0) / n;
  const labor = (Number(input.laborCost) || 0) / n;
  const raw = input.sourceUnitCost - removed + added + labor;
  return { removedPerUnit: Math.round(removed), addedPerUnit: Math.round(added), laborPerUnit: Math.round(labor), targetUnitCost: Math.max(0, Math.round(raw)), negative: raw < 0 };
}

/** Giá vốn bình quân gợi ý sau khi nhập N SP đích: (tồn cũ × giá vốn cũ + N × giá vốn mới) / (tồn cũ + N) */
export function avgCostSuggest(oldQty: number, oldCost: number, n: number, newCost: number) {
  const q = Math.max(0, oldQty);
  return q + n > 0 ? Math.round((q * oldCost + n * newCost) / (q + n)) : newCost;
}

export type ConvPlan = {
  lines: ConvLine[]; sourceAvailable: number; sourceUnitCost: number; targetUnitCost: number;
  cost: ReturnType<typeof conversionCost>;
  /** Lỗi chặn lưu nháp */ errors: string[];
  /** Lỗi chặn xác nhận lệnh (tồn SP nguồn) */ blockers: string[];
  warnings: string[];
  toPurchase: ConvLine[];
};

/** Dựng bảng chênh lệch + giá vốn dự kiến cho 1 lệnh (dùng cho xem trước, lưu nháp và lúc xác nhận) */
export function planConversion(input: Pick<ConversionOrder, 'sourceSku' | 'targetSku' | 'qty' | 'laborCost'> & { id?: string }, d: ConvStockData): ConvPlan {
  const errors: string[] = [];
  const blockers: string[] = [];
  const warnings: string[] = [];
  const src = d.skus.find((k) => k.sku === input.sourceSku);
  const tgt = d.skus.find((k) => k.sku === input.targetSku);
  if (!input.sourceSku) errors.push('Chọn sản phẩm nguồn');
  else if (!src) errors.push(`Không tìm thấy sản phẩm nguồn ${input.sourceSku}`);
  if (!input.targetSku) errors.push('Chọn sản phẩm đích');
  else if (!tgt) errors.push(`Không tìm thấy sản phẩm đích ${input.targetSku}`);
  if (src && tgt && src.sku === tgt.sku) errors.push('Sản phẩm nguồn và đích phải khác nhau');
  if (!(Number.isInteger(input.qty) && input.qty >= 1)) errors.push('Số lượng chuyển đổi là số nguyên từ 1 trở lên');
  if (!(Number(input.laborCost) >= 0)) errors.push('Chi phí nhân công không âm');
  if (src && !src.bom?.length) errors.push(`${src.sku} chưa có định mức vật tư (Sản phẩm › Định mức vật tư)`);
  if (tgt && !tgt.bom?.length) errors.push(`${tgt.sku} chưa có định mức vật tư (Sản phẩm › Định mức vật tư)`);
  const { stockMap, reservationMap } = conversionStockMaps(d, input.id);
  const costMap: Record<string, number> = Object.fromEntries(d.skus.map((k) => [k.sku, k.costPrice || 0]));
  const qty = Number.isInteger(input.qty) && input.qty > 0 ? input.qty : 0;
  const lines = src && tgt && qty ? computeConversionDiff(src.bom, tgt.bom, qty, stockMap, reservationMap, costMap) : [];
  const sourceAvailable = src ? availableOf(src.sku, stockMap, reservationMap) : 0;
  if (src && qty && sourceAvailable < qty) blockers.push(`Kho tổng chỉ còn ${fmt(sourceAvailable)} ${src.sku} khả dụng, cần ${fmt(qty)}. Chuyển kho về kho tổng hoặc giảm số lượng`);
  if (lines.length && lines.every((l) => l.delta === 0)) warnings.push('Hai định mức giống hệt nhau: lệnh không tháo / lắp vật tư nào');
  for (const l of lines) if (l.group !== 'SAME' && !(costMap[l.sku] > 0)) warnings.push(`${l.sku} chưa có giá vốn: giá vốn đích tính theo 0 đ cho vật tư này`);
  const sourceUnitCost = src?.costPrice || 0;
  const cost = conversionCost({ sourceUnitCost, lines, laborCost: Number(input.laborCost) || 0, qty: qty || 1 });
  if (cost.negative) warnings.push('Giá trị vật tư tháo ra lớn hơn giá vốn SP nguồn: giá vốn đích tính 0 đ, kiểm tra lại giá vốn / định mức');
  return { lines, sourceAvailable, sourceUnitCost, targetUnitCost: cost.targetUnitCost, cost, errors, blockers, warnings, toPurchase: lines.filter((l) => l.qtyToPurchase > 0) };
}

/**
 * Gợi ý SP nguồn để ra qty SP đích: có định mức, đủ tồn khả dụng ở kho tổng, dùng chung ít nhất 1 vật tư với SP đích.
 * Xếp: ít phải mua nhất → ít dòng vật tư thay đổi → cùng nhóm hàng / thương hiệu.
 */
export function suggestSources(targetSku: string, qty: number, d: ConvStockData, limit = 5) {
  const tgt = d.skus.find((k) => k.sku === targetSku);
  if (!tgt?.bom?.length || !(qty > 0)) return [];
  const tset = new Set(tgt.bom.map((l) => l.sku));
  const { stockMap, reservationMap } = conversionStockMaps(d);
  return d.skus
    .filter((k) => k.sku !== targetSku && !k.archived && k.bom?.length && k.bom.some((l) => tset.has(l.sku)))
    .map((k) => {
      const available = availableOf(k.sku, stockMap, reservationMap);
      const lines = computeConversionDiff(k.bom, tgt.bom, qty, stockMap, reservationMap);
      return {
        sku: k.sku, name: k.name, available, lines,
        toPurchase: r3(lines.reduce((a, l) => a + l.qtyToPurchase, 0)), purchaseLines: lines.filter((l) => l.qtyToPurchase > 0).length,
        changed: lines.filter((l) => l.delta !== 0).length, near: (k.category === tgt.category ? 1 : 0) + (k.brand === tgt.brand ? 1 : 0),
      };
    })
    .filter((x) => x.available >= qty)
    .sort((a, b) => a.toPurchase - b.toPurchase || a.purchaseLines - b.purchaseLines || a.changed - b.changed || b.near - a.near || a.sku.localeCompare(b.sku))
    .slice(0, limit);
}

// ---------------- Giữ chỗ & độ phủ vật tư ----------------
/** Số cần giữ cho lệnh: N SP nguồn + phần vật tư lắp thêm (delta > 0) */
export function convNeeds(o: Pick<ConversionOrder, 'sourceSku' | 'qty' | 'lines'>): Record<string, number> {
  const m: Record<string, number> = { [o.sourceSku]: o.qty };
  o.lines.forEach((l) => { if (l.delta > 0) m[l.sku] = r3((m[l.sku] ?? 0) + l.delta); });
  return m;
}

/** Hàng đang giữ cho lệnh (theo mã) */
export function convHeld(convId: string, reservations: StockReservation[]): Record<string, number> {
  const m: Record<string, number> = {};
  reservations.forEach((r) => { if (r.kind === 'CONVERSION' && r.refId === convId && r.status === 'HELD' && r.qty > 0) m[r.sku] = r3((m[r.sku] ?? 0) + r.qty); });
  return m;
}

/** Đề xuất / PO của lệnh còn hiệu lực (chưa hủy, chưa từ chối) */
export const convPos = (convId: string, pos: VendorPO[]) => pos.filter((p) => p.conversionOrderId === convId && !['CANCELLED', 'REJECTED'].includes(poStatusOf(p)));

/** Số còn chờ về từ đề xuất / PO của lệnh (chưa đặt: cả dòng; đã đặt: phần chưa nhập kho) */
export function convIncoming(convId: string, pos: VendorPO[]): Record<string, number> {
  const m: Record<string, number> = {};
  convPos(convId, pos).forEach((p) => {
    const st = poStatusOf(p);
    if (!PO_PRE_ORDER.includes(st) && !PO_INBOUND.includes(st)) return;
    p.lines.forEach((l) => { const left = Math.max(0, l.qty - shippedQty(p, l.sku, ['RECEIVED'])); if (left > 0) m[l.sku] = r3((m[l.sku] ?? 0) + left); });
  });
  return m;
}

export type ConvCoverRow = { sku: string; need: number; held: number; missing: number; incoming: number; source: boolean };

/** Độ phủ vật tư của lệnh: cần / đã giữ / còn thiếu / đang chờ về từng mã; đủ hết thì sẵn sàng thực hiện */
export function convCoverage(o: Pick<ConversionOrder, 'id' | 'sourceSku' | 'qty' | 'lines'>, reservations: StockReservation[], pos: VendorPO[] = []) {
  const needs = convNeeds(o);
  const held = convHeld(o.id, reservations);
  const inc = convIncoming(o.id, pos);
  const rows: ConvCoverRow[] = Object.entries(needs).map(([sku, need]) => {
    const h = Math.min(need, held[sku] ?? 0);
    return { sku, need, held: h, missing: r3(need - h), incoming: inc[sku] ?? 0, source: sku === o.sourceSku };
  });
  const missingRows = rows.filter((r) => r.missing > 0);
  /** Phần thiếu chưa có đề xuất mua nào che (cần tạo đề xuất) */
  const uncovered = missingRows.map((r) => ({ sku: r.sku, qty: r3(Math.max(0, r.missing - r.incoming)) })).filter((x) => x.qty > 0 && x.sku !== o.sourceSku);
  return { rows, ready: missingRows.length === 0, waitingBuy: missingRows.filter((r) => !r.source).length, uncovered };
}

/** Phần hàng vừa nhập (tự do) của 1 PO lệnh nên giữ ngay cho lệnh: tối đa phần còn thiếu */
export function convReceiveTake(o: Pick<ConversionOrder, 'id' | 'sourceSku' | 'qty' | 'lines' | 'status'>, reservations: StockReservation[], sku: string, freeQty: number) {
  if (!convActive(o) || !(freeQty > 0) || sku === o.sourceSku) return 0;
  const need = convNeeds(o)[sku] ?? 0;
  const held = convHeld(o.id, reservations)[sku] ?? 0;
  return r3(Math.max(0, Math.min(freeQty, need - held)));
}

/** Trạng thái lệnh hiển thị trên đơn bán: "Đang chuyển đổi — Chờ mua 2 vật tư", "Đã chuyển đổi xong" */
export function convSaleStatus(o: ConversionOrder, reservations: StockReservation[], pos: VendorPO[] = []): { text: string; tone: Tone } {
  switch (o.status) {
    case 'DRAFT': return { text: 'Lệnh chuyển đổi đang nháp, chưa xác nhận', tone: 'muted' };
    case 'WAITING_MATERIAL': {
      const c = convCoverage(o, reservations, pos);
      if (c.ready) return { text: 'Đang chuyển đổi — Đủ vật tư, chờ bắt đầu thực hiện', tone: 'blue' };
      return { text: `Đang chuyển đổi — Chờ mua ${c.waitingBuy} vật tư`, tone: 'orange' };
    }
    case 'IN_PROGRESS': return { text: 'Đang chuyển đổi — Đang thực hiện', tone: 'blue' };
    case 'COMPLETED': return { text: 'Đã chuyển đổi xong', tone: 'teal' };
    default: return { text: 'Lệnh chuyển đổi đã hủy', tone: 'muted' };
  }
}

/** Ngày về dự kiến muộn nhất của các đề xuất / PO còn chờ của lệnh */
export function convEta(convId: string, pos: VendorPO[]) {
  const etas = convPos(convId, pos).filter((p) => PO_PRE_ORDER.includes(poStatusOf(p)) || PO_INBOUND.includes(poStatusOf(p))).map((p) => poEta(p) || p.neededBy).filter((x): x is string => !!x).sort();
  return etas[etas.length - 1];
}

// ---------------- Quyền & trạng thái ----------------
export type ConvCtx = { meId: string; role: Role; can: (a: Action) => boolean; /** Thủ kho của kho tổng */ mainKeeper: boolean };

/** Kiểm tra quyền + trạng thái cho thao tác (null = được làm). Tồn kho / độ phủ App kiểm tra thêm lúc áp. */
export function convGuard(o: ConversionOrder | undefined, act: ConvAct['type'] | 'SAVE', c: ConvCtx): string | null {
  const manage = c.can('conversion.manage');
  if (act === 'SAVE') {
    if (!manage) return 'Bạn chưa có quyền tạo lệnh chuyển đổi (Phân quyền › Kho hàng › Lệnh chuyển đổi)';
    if (o && o.status !== 'DRAFT') return 'Lệnh đã xác nhận, không sửa được. Hủy lệnh rồi tạo lệnh mới nếu cần đổi';
    return null;
  }
  if (!o) return 'Không tìm thấy lệnh chuyển đổi';
  const st = CONV_STATUS[o.status].label.toLowerCase();
  switch (act) {
    case 'CONFIRM': return o.status !== 'DRAFT' ? `Lệnh đang ${st}, không xác nhận lại được` : manage ? null : 'Cần quyền lệnh chuyển đổi để xác nhận';
    case 'CREATE_PR':
      if (o.status !== 'WAITING_MATERIAL') return 'Chỉ tạo đề xuất mua khi lệnh đang chờ vật tư';
      return manage && (c.can('po.request') || c.can('po.manage')) ? null : 'Cần quyền lệnh chuyển đổi và quyền tạo đề xuất mua hàng';
    case 'TOP_UP': return o.status !== 'WAITING_MATERIAL' ? 'Chỉ lấy thêm từ tồn khi lệnh đang chờ vật tư' : manage ? null : 'Cần quyền lệnh chuyển đổi';
    case 'START': return o.status !== 'WAITING_MATERIAL' ? 'Lệnh không ở trạng thái chờ vật tư' : manage || c.can('stock.approve') || c.mainKeeper ? null : 'Cần quyền lệnh chuyển đổi hoặc Thủ kho';
    case 'COMPLETE':
      if (o.status !== 'IN_PROGRESS') return 'Chỉ xác nhận hoàn thành lệnh đang thực hiện';
      if (!c.can('stock.approve') && !c.mainKeeper) return 'Chỉ Thủ kho (quyền duyệt phiếu kho hoặc quản lý kho tổng) xác nhận hoàn thành';
      if (o.requestedBy === c.meId && c.role !== 'BOD') return 'Người tạo lệnh không tự xác nhận hoàn thành: nhờ Thủ kho khác xác nhận';
      return null;
    case 'CANCEL': return !convActive(o) ? (o.status === 'DRAFT' ? 'Lệnh nháp: dùng "Xóa nháp"' : 'Lệnh đã đóng') : manage ? null : 'Cần quyền lệnh chuyển đổi để hủy';
    case 'DELETE': return o.status !== 'DRAFT' ? 'Chỉ xóa được lệnh nháp' : o.requestedBy === c.meId || c.role === 'BOD' ? null : 'Chỉ người tạo hoặc Giám đốc xóa được lệnh nháp';
    case 'UPDATE_COST':
      if (o.status !== 'COMPLETED' || !o.completion) return 'Lệnh chưa hoàn thành';
      if (o.completion.costUpdatedAt) return 'Đã cập nhật giá vốn theo lệnh này';
      return c.can('price.viewCost') && c.can('po.manage') ? null : 'Cần quyền xem giá vốn và sửa danh mục sản phẩm';
    default: return 'Thao tác không hợp lệ';
  }
}

/** Người tạo là Giám đốc tự xác nhận hoàn thành: ghi nhật ký (ngoại lệ không tự duyệt) */
export const convSelfComplete = (o: Pick<ConversionOrder, 'requestedBy'>, c: Pick<ConvCtx, 'meId' | 'role'>) => o.requestedBy === c.meId && c.role === 'BOD';

// ---------------- Hoàn thành: phiếu xuất / nhập, tiêu hao giữ chỗ ----------------
export type SurplusInput = { sku: string; actual: number; cls: ConvSurplusClass };

/** Kiểm tra số thực thu hồi: 0 ≤ thực thu ≤ dự kiến, hao hụt thì không nhập kho */
export function surplusErrors(o: Pick<ConversionOrder, 'lines'>, input: SurplusInput[]): string[] {
  const errs: string[] = [];
  for (const l of o.lines.filter((x) => x.delta < 0)) {
    const s = input.find((x) => x.sku === l.sku);
    const planned = -l.delta;
    if (!s) { errs.push(`${l.sku}: chưa nhập số thực thu hồi`); continue; }
    if (!(Number.isFinite(s.actual) && s.actual >= 0)) errs.push(`${l.sku}: số thực thu hồi không âm`);
    else if (s.actual > planned) errs.push(`${l.sku}: thực thu hồi ${fmt(s.actual)} vượt dự kiến ${fmt(planned)}`);
    if (!SURPLUS_CLASS[s.cls]) errs.push(`${l.sku}: chọn phân loại`);
  }
  return errs;
}

/** Lấy hàng từ giữ chỗ của lệnh (cũ trước), trả về danh sách giữ chỗ mới + bút toán xuất giao */
export function consumeConvHeld(reservations: StockReservation[], convId: string, sku: string, qty: number, at: string, by: string | undefined, note: string) {
  let need = qty;
  let next = reservations;
  const moves: Omit<StockMove, 'id'>[] = [];
  const mine = reservations.filter((r) => r.kind === 'CONVERSION' && r.refId === convId && r.sku === sku && r.status === 'HELD' && r.qty > 0).sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  for (const r of mine) {
    if (need <= 0) break;
    const q = r3(Math.min(need, r.qty));
    need = r3(need - q);
    next = next.map((y) => (y.id === r.id ? { ...y, qty: r3(y.qty - q), delivered: r3(y.delivered + q), status: r3(y.qty - q) === 0 ? 'DELIVERED' : y.status } : y));
    moves.push({ at, sku, type: 'DELIVER', qty: q, kind: 'CONVERSION', refId: convId, poId: r.poId, by, note });
  }
  return { reservations: next, moves, taken: r3(qty - need) };
}

/** Nhả toàn bộ giữ chỗ của lệnh về tồn tự do (hủy lệnh) */
export function releaseConvHeld(reservations: StockReservation[], convId: string, at: string, by: string | undefined, note: string) {
  const mine = reservations.filter((r) => r.kind === 'CONVERSION' && r.refId === convId && r.status === 'HELD' && r.qty > 0);
  const back: Record<string, number> = {};
  mine.forEach((r) => { back[r.sku] = r3((back[r.sku] ?? 0) + r.qty); });
  return {
    reservations: reservations.map((r) => (mine.some((m) => m.id === r.id) ? { ...r, status: 'RELEASED' as const } : r)),
    back,
    moves: mine.map((r): Omit<StockMove, 'id'> => ({ at, sku: r.sku, type: 'RELEASE', qty: r.qty, kind: 'CONVERSION', refId: convId, poId: r.poId, by, note })),
  };
}

export type CompletionPlan = {
  /** Xuất: N SP nguồn + vật tư lắp thêm (toàn bộ lấy từ giữ chỗ của lệnh) */
  out: SvLine[];
  /** Nhập kho tổng: N SP đích (giá vốn đích) + vật tư thừa hàng mới */
  inMain: SvLine[];
  /** Nhập kho hàng tháo máy */
  inUsed: SvLine[];
  surplus: { sku: string; planned: number; actual: number; cls: ConvSurplusClass }[];
  /** Giá trị hao hụt (phần không thu hồi / phân loại hao hụt × giá vốn) */
  scrapValue: number;
  targetUnitCost: number;
  lines: ConvLine[];
};

/** Dựng phiếu khi hoàn thành theo giá vốn chuẩn hiện tại; N cố định theo lệnh */
export function completionPlan(o: ConversionOrder, input: SurplusInput[], skus: Pick<SkuItem, 'sku' | 'costPrice'>[]): CompletionPlan {
  const cost = (sku: string) => skus.find((k) => k.sku === sku)?.costPrice || 0;
  const lines = o.lines.map((l) => ({ ...l, unitCost: cost(l.sku) }));
  const c = conversionCost({ sourceUnitCost: cost(o.sourceSku), lines, laborCost: o.laborCost, qty: o.qty });
  const out: SvLine[] = [{ sku: o.sourceSku, qty: o.qty, price: cost(o.sourceSku), held: o.qty }, ...lines.filter((l) => l.delta > 0).map((l) => ({ sku: l.sku, qty: l.delta, price: l.unitCost, held: l.delta }))];
  const inMain: SvLine[] = [{ sku: o.targetSku, qty: o.qty, price: c.targetUnitCost }];
  const inUsed: SvLine[] = [];
  const surplus: CompletionPlan['surplus'] = [];
  let scrapValue = 0;
  for (const l of lines.filter((x) => x.delta < 0)) {
    const planned = -l.delta;
    const s = input.find((x) => x.sku === l.sku) ?? { sku: l.sku, actual: 0, cls: 'SCRAP' as const };
    const actual = s.cls === 'SCRAP' ? 0 : r3(Math.min(planned, Math.max(0, s.actual)));
    surplus.push({ sku: l.sku, planned, actual, cls: s.cls });
    scrapValue += (planned - actual) * l.unitCost;
    if (actual > 0) (s.cls === 'USED' ? inUsed : inMain).push({ sku: l.sku, qty: actual, price: l.unitCost });
  }
  return { out, inMain, inUsed, surplus, scrapValue: Math.round(scrapValue), targetUnitCost: c.targetUnitCost, lines };
}

/** Kho hàng tháo máy có sẵn (theo mã hoặc tên), không phải kho tổng */
export const findUsedWh = (whs: WarehouseInfo[]) => whs.find((w) => !w.main && w.active && (w.code === USED_WH_CODE || w.name.trim().toLowerCase() === USED_WH_NAME.toLowerCase()));
