/**
 * v64: số hàng đặt Hãng (PO) dùng chung cho app và máy chủ (Trợ lý AI). Không 'use client', chỉ nhập kiểu từ ../types.
 * shippedQty chuyển nguyên văn từ core.tsx, poLineStats từ business.tsx (v63); onOrderQty là biểu thức "Đang đặt Hãng"
 * của màn Sản phẩm (catalog.tsx) tách thành hàm để màn Sản phẩm và Trợ lý AI cùng một cách tính.
 */
import type { PoLine, PoStatus, ShipmentStatus, VendorPO } from '../types';

export const shippedQty = (po: VendorPO, sku: string, statuses: ShipmentStatus[]) =>
  po.shipments.filter((s) => statuses.includes(s.status)).reduce((a, s) => a + (s.lines.find((x) => x.sku === sku)?.qty ?? 0), 0);

export function poLineStats(po: VendorPO, line: PoLine) {
  const received = shippedQty(po, line.sku, ['RECEIVED']);
  const transit = shippedQty(po, line.sku, ['IN_TRANSIT', 'ARRIVED']);
  const planned = shippedQty(po, line.sku, ['PLANNED']);
  const allocated = line.allocations.reduce((a, x) => a + x.qty, 0);
  return { ordered: line.qty, received, transit, planned, backorder: Math.max(0, line.qty - received), unscheduled: Math.max(0, line.qty - received - transit - planned), allocated, free: Math.max(0, line.qty - allocated) };
}

// ---------------- v66: trạng thái đề xuất / PO ----------------

/** Đã đặt hàng với NCC (tính lịch sử giá, NCC đã từng mua) */
export const PO_ORDERED: readonly PoStatus[] = ['APPROVED_ORDERED', 'PARTIAL_RECEIVED', 'COMPLETED'];
/** Đã đặt, hàng chưa về đủ (đang về) */
export const PO_INBOUND: readonly PoStatus[] = ['APPROVED_ORDERED', 'PARTIAL_RECEIVED'];
/** Chưa đặt hàng (đề xuất đang xử lý) */
export const PO_PRE_ORDER: readonly PoStatus[] = ['DRAFT', 'PENDING_PURCHASING', 'PURCHASING_REVIEW', 'PENDING_BOD'];

/**
 * Trạng thái của PO. PO trước v66 không có `status` (tạo ra là đặt luôn): đã hủy → CANCELLED; về đủ → COMPLETED;
 * về một phần → PARTIAL_RECEIVED; còn lại → APPROVED_ORDERED (cùng cách tính "Đã về đủ / Về một phần" của poState cũ).
 */
export function poStatusOf(po: VendorPO): PoStatus {
  if (po.status) return po.status;
  if (po.cancelled) return 'CANCELLED';
  const ordered = po.lines.reduce((a, l) => a + l.qty, 0);
  const received = po.lines.reduce((a, l) => a + shippedQty(po, l.sku, ['RECEIVED']), 0);
  if (received >= ordered) return 'COMPLETED';
  return received > 0 ? 'PARTIAL_RECEIVED' : 'APPROVED_ORDERED';
}

/** Số đang đặt Hãng chưa về kho của một SKU (PO đã đặt, chưa về đủ: phần đặt − phần đã nhập). v66: đề xuất chưa đặt không tính */
export const onOrderQty = (pos: VendorPO[], sku: string) => pos.filter((p) => PO_INBOUND.includes(poStatusOf(p))).reduce((a, p) => a + p.lines.filter((l) => l.sku === sku).reduce((b, l) => b + poLineStats(p, l).backorder, 0), 0);
