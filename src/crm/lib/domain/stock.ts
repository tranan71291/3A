/**
 * v64: số tồn kho dùng chung cho app và máy chủ (Trợ lý AI). Không 'use client', chỉ nhập kiểu từ ../types.
 * MAIN_WH / whQty / reservedInStock chuyển nguyên văn từ core.tsx; actual / pendingOut / available chuyển nguyên văn từ
 * useWarehouseData (warehouse.tsx) thành hàm thuần nhận dữ liệu qua tham số — màn Kho và Trợ lý AI cùng một cách tính.
 */
import type { SkuItem, StockLevel, StockReservation, StockVoucher, Tone, WarehouseInfo } from '../types';

export const MAIN_WH = 'WH-MAIN';

/** Tồn tự do của SKU tại một kho (kho tổng = tổng − các kho khác, không âm) */
export const whQty = (s: SkuItem, whId: string, whs: WarehouseInfo[]) => {
  const main = whs.find((w) => w.main)?.id ?? MAIN_WH;
  if (whId !== main) return Math.max(0, s.whStock?.[whId] ?? 0);
  return Math.max(0, s.stock - Object.entries(s.whStock ?? {}).reduce((a, [k, v]) => a + (k === main ? 0 : Math.max(0, v)), 0));
};

export const reservedInStock = (sku: string, rs: StockReservation[]) =>
  rs.filter((r) => r.sku === sku && (r.status === 'HELD' || r.status === 'PENDING_RELEASE')).reduce((a, r) => a + r.qty, 0);

/** Số tồn của một SKU theo kho, cùng cách tính với màn Kho (useWarehouseData) */
export function stockFigures(data: { warehouses: WarehouseInfo[]; reservations: StockReservation[]; stockVouchers: StockVoucher[] }) {
  const { warehouses, reservations, stockVouchers } = data;
  const main = warehouses.find((w) => w.main)?.id ?? MAIN_WH;
  const reserved = (sku: string) => reservedInStock(sku, reservations);
  /** Tồn thực tế tại kho (gồm hàng giữ chỗ ở kho tổng) */
  const actual = (s: SkuItem, wh: string | 'ALL') => (wh === 'ALL' ? s.stock + reserved(s.sku) : whQty(s, wh, warehouses) + (wh === main ? reserved(s.sku) : 0));
  /** Đang chờ xuất / chờ chuyển đi khỏi kho */
  const pendingOut = (sku: string, wh: string | 'ALL') => stockVouchers.filter((v) => v.status === 'PENDING' && (v.type === 'OUT' || (v.type === 'TRANSFER' && wh !== 'ALL')) && (wh === 'ALL' || v.whId === wh)).reduce((a, v) => a + v.lines.filter((l) => l.sku === sku).reduce((b, l) => b + l.qty, 0), 0);
  /** Khả dụng = tồn tự do − đang chờ xuất */
  const available = (s: SkuItem, wh: string | 'ALL') => Math.max(0, (wh === 'ALL' ? s.stock : whQty(s, wh, warehouses)) - pendingOut(s.sku, wh));
  return { main, reserved, actual, pendingOut, available };
}

/** v64: mức tồn so với định mức Min / Max và nhãn hiển thị (chuyển nguyên văn từ core.tsx v63) */
export const stockLevel = (qty: number, s: SkuItem): StockLevel => (qty <= 0 ? 'OUT' : qty < s.minStock ? 'LOW' : s.minStock > 0 && qty <= Math.ceil(s.minStock * 1.2) ? 'NEAR' : s.maxStock && qty > s.maxStock ? 'HIGH' : 'OK');

export const STOCK_LEVEL: Record<StockLevel, { label: string; tone: Tone; dot: string }> = {
  OUT: { label: 'Hết hàng', tone: 'red', dot: 'bg-[rgb(var(--danger))]' },
  OK: { label: 'Trong định mức', tone: 'teal', dot: 'bg-[rgb(var(--success))]' },
  NEAR: { label: 'Sắp chạm Min', tone: 'orange', dot: 'bg-[rgb(var(--warn))]' },
  LOW: { label: 'Dưới Min', tone: 'red', dot: 'bg-[rgb(var(--danger))]' },
  HIGH: { label: 'Vượt Max', tone: 'blue', dot: 'bg-[rgb(var(--secondary))]' },
};

