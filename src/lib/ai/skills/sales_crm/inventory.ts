import { STOCK_LEVEL, stockFigures, stockLevel } from '../../../../crm/lib/domain/stock';
import { onOrderQty } from '../../../../crm/lib/domain/supply';
import type { SkuItem, StockReservation, StockVoucher, VendorPO, WarehouseInfo } from '../../../../crm/lib/types';
import { appViewer } from '../../core/app-perms';
import { fold, listRecords, listRecordsMerged } from '../../core/records';
import type { SkillTool } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * get_product_inventory — v64: tồn kho và giá của mã hàng, ĐÚNG như thẻ sản phẩm trong Danh mục sản phẩm (catalog.tsx).
 *
 * Số tồn dùng chung hàm với màn Kho (stockFigures trong src/crm/lib/domain/stock.ts):
 *   - skus.stock là TỒN TỰ DO (hàng giữ chỗ cho dự án đã trừ ra khi giữ). Vì vậy:
 *   - Thực tế   = tồn tự do + hàng đang giữ chỗ (HELD / PENDING_RELEASE)
 *   - Khả dụng  = tồn tự do − phiếu xuất kho đang chờ duyệt (số bán được ngay)
 *   - Đang đặt Hãng = phần PO chưa nhập kho (onOrderQty, cùng hàm với màn Sản phẩm)
 * Giá: bán lẻ = basePrice; đại lý / dự án để trống thì theo giá bán lẻ (như catalog.tsx).
 * Giá vốn, % lãi gộp: chỉ trả khi người hỏi có quyền "price.viewCost" (bảng Phân quyền của doanh nghiệp).
 * Ai được tra: người xem được phân hệ Sản phẩm (canSee('products'), như menu của app). Chỉ đọc.
 */

type Light = { id: string; sku: string | null; name: string | null; brand: string | null; category: string | null; supplier: string | null; archived: boolean | null };

/** Điểm khớp: mã đúng > mã bắt đầu bằng > cả cụm (cách ô tìm kiếm của app) > đủ mọi từ > phần lớn số từ (gần đúng) */
function score(s: Light, q: string, words: string[]) {
  const code = fold(s.sku ?? s.id);
  const hay = fold(`${s.sku ?? s.id} ${s.name ?? ''} ${s.category ?? ''} ${s.brand ?? ''} ${s.supplier ?? ''}`);
  if (code === q) return 100;
  if (q.length >= 2 && code.startsWith(q)) return 80;
  if (hay.includes(q)) return 60;
  const hit = words.filter((w) => hay.includes(w)).length;
  if (words.length && hit === words.length) return 40;
  if (words.length >= 2 && hit / words.length >= 0.6) return 20;
  return 0;
}

export const getProductInventory: SkillTool<{ product_keyword: string; limit?: number }> = {
  name: 'get_product_inventory', ...TOOL_SCHEMAS.get_product_inventory,
  timeoutMs: 15_000,
  async handler({ product_keyword, limit }, rt) {
    const { db, ctx, signal } = rt;
    const v = await appViewer(db, ctx, signal);
    if (v.me && !v.me.active) return { found: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
    if (!v.canSee('products')) return { found: false, error: 'forbidden', message: 'Tài khoản không được xem danh mục sản phẩm (bảng Phân quyền)' };
    const q = fold(product_keyword);
    const words = [...new Set(q.split(/[\s,;/]+/).filter((w) => w.length >= 2 || /\d/.test(w)))];
    if (q.length < 2) return { found: false, message: 'Từ khóa quá ngắn' };
    const n = Math.min(10, Math.max(1, limit ?? 5));

    const list = await listRecords<Light>(db, ctx.tenant, 'skus', {
      signal, max: 50_000,
      columns: 'id, sku:data->>sku, name:data->>name, brand:data->>brand, category:data->>category, supplier:data->>supplier, archived:data->archived',
    });
    // Hàng ngừng kinh doanh (lưu trữ) chỉ hiện khi gõ đúng mã — như danh mục của app ẩn hàng lưu trữ
    const scored = list.map((s) => ({ s, sc: score(s, q, words) })).filter((x) => x.sc > 0 && (!x.s.archived || x.sc === 100))
      .sort((a, b) => b.sc - a.sc || (a.s.sku ?? a.s.id).localeCompare(b.s.sku ?? b.s.id));
    if (!scored.length) return { found: false, message: `Không tìm thấy mã hàng khớp "${product_keyword}"` };
    const best = scored[0].sc;
    // Có mã khớp đủ mọi từ thì bỏ các mã chỉ khớp một phần (gần đúng chỉ dùng khi không có mã nào khớp đủ)
    if (best >= 40) scored.splice(0, scored.length, ...scored.filter((x) => x.sc >= 40));
    const top = scored.slice(0, n);
    const ids = top.map((x) => x.s.id);

    const [skus, warehouses, reservations, stockVouchers, pos] = await Promise.all([
      listRecords<SkuItem>(db, ctx.tenant, 'skus', { signal, filter: (x) => x.in('id', ids) }),
      listRecordsMerged<WarehouseInfo & Record<string, unknown>>(db, ctx.tenant, 'warehouses', { signal }),
      listRecords<StockReservation>(db, ctx.tenant, 'reservations', { signal, max: 50_000, filter: (x) => x.in('data->>sku', ids).in('data->>status', ['HELD', 'PENDING_RELEASE']) }),
      listRecords<StockVoucher>(db, ctx.tenant, 'stockVouchers', { signal, max: 20_000, filter: (x) => x.eq('data->>status', 'PENDING') }),
      listRecords<VendorPO & Record<string, unknown>>(db, ctx.tenant, 'pos', { signal, max: 20_000, columns: 'id, cancelled:data->cancelled, lines:data->lines, shipments:data->shipments' }),
    ]);
    const posList = pos.map((p) => ({ ...p, cancelled: p.cancelled === true, lines: p.lines ?? [], shipments: p.shipments ?? [] }) as VendorPO);
    const f = stockFigures({ warehouses, reservations, stockVouchers });
    const cost = v.canDo('price.viewCost');
    const gm = (pr: number, c: number) => (cost && pr > 0 && c > 0 ? Math.round(((pr - c) / pr) * 100) : undefined);
    const bySku = new Map(skus.map((s) => [s.sku, s]));

    const items = top.map(({ s: l }) => bySku.get(l.sku ?? l.id)).filter((s): s is SkuItem => !!s).map((s) => {
      const retail = s.basePrice ?? 0, dealer = s.dealerPrice || retail, project = s.projectPrice || retail;
      // Như bảng tồn của thẻ sản phẩm (kho đang dùng, hoặc kho đã ngừng mà còn hàng); bỏ dòng 0 / 0 cho gọn; kho tổng đứng đầu
      const byWh = warehouses.filter((w) => w.active || f.actual(s, w.id))
        .sort((a, b) => Number(b.id === f.main) - Number(a.id === f.main))
        .map((w) => ({ warehouse: w.name, actual: f.actual(s, w.id), available: f.available(s, w.id) }))
        .filter((w) => w.actual || w.available);
      const onOrder = onOrderQty(posList, s.sku);
      return {
        sku: s.sku, name: s.name, brand: s.brand, ...(s.category ? { category: s.category } : {}), unit: s.unit,
        ...(s.archived ? { archived: true, note: 'Ngừng kinh doanh (lưu trữ)' } : {}),
        stock: {
          level: STOCK_LEVEL[stockLevel(s.stock, s)].label,
          actual: f.actual(s, 'ALL'), reserved_for_projects: f.reserved(s.sku), available: f.available(s, 'ALL'),
          pending_out: f.pendingOut(s.sku, 'ALL'), ...(onOrder ? { on_order: onOrder } : {}),
          by_warehouse: byWh,
          min: s.minStock, max: s.maxStock, lead_time_days: s.leadTimeDays,
        },
        price: {
          currency: 'VND', retail, dealer, project, ...(s.vatPct !== undefined ? { vat_pct: s.vatPct } : {}),
          ...(cost ? { cost: s.costPrice, gm_pct: { retail: gm(retail, s.costPrice), dealer: gm(dealer, s.costPrice), project: gm(project, s.costPrice) } } : {}),
        },
      };
    });
    return {
      found: true,
      ...(best <= 20 ? { approximate: true, message: 'Không có mã khớp đủ các từ, đây là các mã gần đúng' } : {}),
      total_matches: scored.length,
      items,
      ...(scored.length > n ? { more: scored.length - n } : {}),
      explain: 'Thực tế = tồn tại kho gồm hàng giữ chỗ dự án; Khả dụng = bán được ngay (đã trừ hàng giữ chỗ và phiếu xuất chờ duyệt)',
    };
  },
};
