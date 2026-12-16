/**
 * v64: tính tiền đơn bán và chọn phiên bản hợp đồng mới nhất — dùng chung cho app và máy chủ (Trợ lý AI).
 * Không 'use client', chỉ nhập kiểu từ ../types. Nội dung chuyển nguyên văn từ core.tsx / getfly.tsx / business.tsx (v63);
 * các tệp đó xuất lại đúng tên cũ nên chỗ gọi cũ không phải sửa.
 */
import type { GeneratedDoc, PriceTier, SaleLine, SalesOrder, SaleStatus, Segment, SkuItem, Tone, TxType } from '../types';

export const saleLineNet = (l: SaleLine) => Math.round(l.qty * l.price * (1 - l.discountPct / 100));

export function saleTotals(o: Pick<SalesOrder, 'lines' | 'shipFee'>) {
  const gross = o.lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
  const net = o.lines.reduce((s, l) => s + saleLineNet(l), 0);
  const rates = Array.from(new Set(o.lines.map((l) => l.vat))).sort((a, b) => a - b);
  const groups = rates.map((r) => { const base = o.lines.filter((l) => l.vat === r).reduce((s, l) => s + saleLineNet(l), 0); return { rate: r, base, vat: Math.round((base * r) / 100) }; });
  const vat = groups.reduce((s, g) => s + g.vat, 0);
  const ship = o.shipFee ?? 0;
  return { gross, discount: gross - net, net, groups, vat, ship, grand: net + vat + ship };
}

export const salePaid = (o: SalesOrder, all = false) => o.payments.filter((p) => all || p.confirmed).reduce((s, p) => s + p.amount, 0);

/** Hợp đồng: phiên bản mới nhất của mỗi nhóm (bỏ bản đã bị thay thế) */
export const docGroupOf = (d: GeneratedDoc) => d.groupId ?? d.id;

export function latestContracts(docs: GeneratedDoc[]) {
  const m = new Map<string, GeneratedDoc>();
  for (const d of docs) {
    const g = docGroupOf(d);
    const cur = m.get(g);
    if (!cur || (d.version ?? 1) > (cur.version ?? 1)) m.set(g, d);
  }
  return Array.from(m.values());
}

/** v64: nhãn trạng thái đơn bán (chuyển nguyên văn từ core.tsx v63) */
export const SALE_STATUS: Record<SaleStatus, { label: string; tone: Tone }> = { PENDING: { label: 'Chờ xuất kho', tone: 'orange' }, SHIPPING: { label: 'Đang giao', tone: 'blue' }, DONE: { label: 'Hoàn thành', tone: 'teal' }, CANCELLED: { label: 'Đã hủy', tone: 'muted' } };

/** v65: loại giao dịch, bảng giá theo loại khách, giá theo bảng giá (chuyển nguyên văn từ core.tsx v64) */
export const TX_TYPE: Record<TxType, { label: string; tier: PriceTier; credit: number; delivery: string }> = {
  DEALER: { label: 'Đại lý phân phối', tier: 'DEALER', credit: 30, delivery: 'Giao tại kho Bên A trong 3–5 ngày làm việc kể từ khi xác nhận đơn hàng' },
  PROJECT_ME: { label: 'Dự án M&E', tier: 'PROJECT', credit: 45, delivery: 'Giao theo tiến độ thi công, mỗi đợt thông báo trước 7 ngày' },
  SUPPLY_INSTALL: { label: 'Cung cấp & Lắp đặt', tier: 'PROJECT', credit: 30, delivery: 'Cung cấp vật tư và hoàn thành lắp đặt trong 30 ngày kể từ ngày nhận mặt bằng' },
  RETAIL_CASH: { label: 'Bán lẻ thanh toán ngay', tier: 'BASE', credit: 0, delivery: 'Giao ngay khi thanh toán hoặc trong 1–2 ngày làm việc' },
  FACTORY: { label: 'Nhà máy / người dùng cuối', tier: 'BASE', credit: 30, delivery: 'Giao tại kho nhà máy Bên A trong 5–7 ngày làm việc' },
  EPC_SUB: { label: 'Thầu phụ cho Tổng thầu EPC', tier: 'PROJECT', credit: 60, delivery: 'Giao theo tiến độ hợp đồng chính giữa Tổng thầu và Chủ đầu tư' },
  FRAMEWORK: { label: 'Hợp đồng nguyên tắc năm', tier: 'DEALER', credit: 30, delivery: 'Giao theo từng đơn đặt hàng cụ thể trong thời hạn hợp đồng' },
  SAMPLE: { label: 'Mẫu thử nghiệm (Field Test)', tier: 'PROJECT', credit: 15, delivery: 'Giao mẫu trong 7 ngày làm việc, kèm hướng dẫn thử nghiệm' },
  SERVICE: { label: 'Bảo trì & dịch vụ kỹ thuật', tier: 'BASE', credit: 30, delivery: 'Thực hiện theo lịch bảo trì đã thống nhất' },
  TRADING: { label: 'Bán buôn cho công ty thương mại', tier: 'DEALER', credit: 30, delivery: 'Giao tại kho Bên B, Bên A tự vận chuyển' },
};

export const PRICE_TIER: Record<PriceTier, string> = { BASE: 'Giá bán lẻ', DEALER: 'Giá đại lý', PROJECT: 'Giá dự án M&E', BOQ: 'Theo BOQ đã duyệt' };

export const tierPrice = (k: SkuItem | undefined, tier: PriceTier) => (!k ? 0 : tier === 'DEALER' ? k.dealerPrice || k.basePrice : tier === 'PROJECT' ? k.projectPrice || k.basePrice : k.basePrice);

export const guessTx = (seg?: Segment): TxType =>
  seg === 'DEALER_L1' || seg === 'DEALER_L2' ? 'DEALER' : seg === 'RETAILER' ? 'RETAIL_CASH' : seg === 'FACTORY_END_USER' || seg === 'WORKSHOP' ? 'FACTORY' : seg === 'EPC_CONTRACTOR' || seg === 'INVESTOR_OWNER' || seg === 'CONSULTANT' ? 'PROJECT_ME' : 'DEALER';
