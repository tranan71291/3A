import { SALE_STATUS, salePaid, saleTotals } from '../../../../crm/lib/domain/sales';
import { dataScopes, scopedCustomers, scopedLeads, scopedSales } from '../../../../crm/lib/domain/scope';
import { JOB_STAGE, jobInScope, jobMoney, jobStageOf } from '../../../../crm/lib/domain/workshop';
import type { Customer, GetflyOrderRec, InstallJob, Job, Lead, Receipt, SalesOrder, User, WorkOrder } from '../../../../crm/lib/types';
import { appViewer } from '../../core/app-perms';
import { getRecord, listRecords, listRecordsMerged, vnDate, type Filter } from '../../core/records';
import type { SkillTool } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * get_recent_orders — v64: các đơn đã chốt gần nhất của MỘT khách hàng, gộp mọi nguồn app đang có:
 *   - Đơn bán (salesOrders, gồm dòng kiểu cũ trước v55.1 — listRecordsMerged), bỏ đơn đã hủy. Chỉ khi xem được phân hệ Bán hàng.
 *   - Dự án / lead đã chốt (leads WON: wonAt, wonAmount trước VAT) — bỏ lead đã có đơn bán hoặc đơn Getfly tương ứng.
 *   - Đơn Getfly đã đồng bộ (getflyOrders, khóa orderCode) — như tab "Lịch sử đơn hàng Getfly" của thẻ khách hàng.
 *   - Đơn xưởng đã nhận cọc (jobs có wonAt, doanh nghiệp sản xuất lắp đặt như ALUX).
 * Phạm vi GIỐNG app (src/crm/lib/domain/scope.ts, cùng hàm App.tsx dùng): khách phải nằm trong "khách của tôi";
 * đơn bán lọc theo phạm vi đơn bán, lead theo phạm vi lead, đơn xưởng theo phạm vi xem đơn (jobInScope).
 * Khách ngoài phạm vi trả "không tìm thấy" (không tiết lộ khách có tồn tại). Chỉ đọc.
 */

type Row = { type: string; code: string; date: string; amount: number; amount_basis: string; status: string; paid?: number; debt?: number; detail?: string };

export const getRecentOrders: SkillTool<{ customer_id: string; limit?: number }> = {
  name: 'get_recent_orders', ...TOOL_SCHEMAS.get_recent_orders,
  timeoutMs: 15_000,
  async handler({ customer_id, limit }, rt) {
    const { db, ctx, signal } = rt;
    const t = ctx.tenant;
    const v = await appViewer(db, ctx, signal);
    if (v.me && !v.me.active) return { found: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
    if (!v.canSee('customers')) return { found: false, error: 'forbidden', message: 'Tài khoản không được xem phân hệ Khách hàng (bảng Phân quyền)' };
    const sc = dataScopes(v.perms, v.me, v.role, v.canDo);
    const needMe = sc.custScope === 'OWN' || sc.custScope === 'DEPT' || sc.saleScope === 'OWN' || sc.saleScope === 'DEPT' || sc.leadScope === 'OWN' || sc.leadScope === 'DEPT';
    if (!v.me && (needMe || !ctx.platformAdmin)) return { found: false, error: 'no_profile', message: 'Tài khoản chưa liên kết hồ sơ nhân sự trong app nên chưa xác định được phạm vi' };
    // Quản trị 3A chưa có hồ sơ: phạm vi toàn doanh nghiệp (needMe = false), dùng hồ sơ rỗng chỉ để gọi hàm
    const me: User = v.me ?? ({ id: '', name: 'Quản trị 3A', email: '', role: 'BOD', active: true, approvalLimit: 0 } as User);
    const n = Math.min(20, Math.max(1, limit ?? 5));
    const notFound = { found: false, message: 'Không tìm thấy khách hàng này trong phạm vi được xem' };

    const c = await getRecord<Customer>(db, t, 'customers', customer_id, signal);
    if (!c) return notFound;

    // Dữ liệu của riêng khách này (lọc ở cơ sở dữ liệu), dùng cho cả kiểm phạm vi lẫn kết quả
    const byCust = (field: string): Filter => (q) => q.eq(`data->>${field}`, c.id);
    const [users, jobs, leadsByCust, leadsByTax] = await Promise.all([
      listRecords<User>(db, t, 'users', { signal, columns: 'id, name:data->>name, dept:data->>dept, role:data->>role' }),
      listRecords<Job>(db, t, 'jobs', { signal, max: 5000, filter: byCust('customerId') }),
      listRecords<Lead>(db, t, 'leads', { signal, max: 5000, filter: byCust('customerId') }),
      c.taxCode ? listRecords<Lead>(db, t, 'leads', { signal, max: 5000, filter: (q) => q.eq('data->>taxCode', c.taxCode) }) : Promise.resolve([] as Lead[]),
    ]);
    const leads = [...new Map([...leadsByCust, ...leadsByTax].map((l) => [l.id, l])).values()];
    const usersN = users.map((u) => ({ ...u, dept: u.dept ?? undefined }) as User);
    if (!scopedCustomers(sc.custScope, me, { customers: [c], jobs, leads, users: usersN }).length) return notFound;

    const rows: Row[] = [];
    // ---- Đơn bán ----
    let sales: SalesOrder[] = [];
    if (v.canSee('sales')) {
      const all = await listRecordsMerged<SalesOrder & Record<string, unknown>>(db, t, 'salesOrders', {
        signal, max: 5000, filter: (q) => q.eq('data->>customerId', c.id), match: (o) => o.customerId === c.id,
      });
      sales = scopedSales(sc.saleScope, me, { salesOrders: all, users: usersN }).filter((o) => o.status !== 'CANCELLED');
      for (const o of sales) {
        const tot = saleTotals(o), paid = salePaid(o);
        const ap = o.approval?.status;
        rows.push({
          type: 'Đơn bán', code: o.code, date: o.date?.slice(0, 10) || vnDate(new Date(o.createdAt)), amount: tot.grand, amount_basis: 'gồm VAT',
          status: ap === 'PENDING' ? 'Chờ duyệt' : ap === 'REJECTED' ? 'Bị từ chối duyệt' : ap === 'NEED_INFO' ? 'Cần bổ sung thông tin' : SALE_STATUS[o.status]?.label ?? o.status,
          paid, debt: Math.max(0, tot.grand - paid),
          detail: o.lines.slice(0, 5).map((l) => `${l.name} x${l.qty.toLocaleString('vi-VN')}`).join(', ') + (o.lines.length > 5 ? `, … (${o.lines.length} dòng)` : ''),
        });
      }
    }
    // ---- Đơn Getfly ----
    const gf = await listRecords<GetflyOrderRec>(db, t, 'getflyOrders', { signal, max: 5000, filter: byCust('customerId') });
    for (const o of gf) {
      rows.push({
        type: 'Đơn Getfly', code: o.orderCode, date: o.orderDate.slice(0, 10), amount: o.gross, amount_basis: 'gồm VAT',
        status: o.approved ? 'Đã duyệt' : 'Chờ duyệt', paid: o.paid, debt: Math.max(0, o.gross - o.paid),
        detail: o.products?.length ? o.products.slice(0, 5).map((p) => `${p.code} x${p.qty.toLocaleString('vi-VN')}`).join(', ') : `${o.lines} dòng`,
      });
    }
    // ---- Dự án đã chốt (chưa có đơn bán / đơn Getfly tương ứng) ----
    const gfCodes = new Set(gf.map((o) => o.orderCode)), gfLeadCodes = new Set(gf.map((o) => o.leadCode).filter(Boolean));
    const saleLeadIds = new Set(sales.map((o) => o.leadId).filter(Boolean));
    for (const l of scopedLeads(sc.leadScope, me, leads.filter((x) => x.customerId === c.id))) {
      if (l.status !== 'WON' || saleLeadIds.has(l.id) || gfLeadCodes.has(l.code) || (l.getflySync?.orderCode && gfCodes.has(l.getflySync.orderCode))) continue;
      rows.push({ type: 'Dự án đã chốt', code: l.code, date: (l.wonAt ?? '').slice(0, 10), amount: l.wonAmount ?? 0, amount_basis: 'trước VAT', status: 'Đã chốt', detail: l.boqNote || l.company });
    }
    // ---- Đơn xưởng đã nhận cọc ----
    const won = jobs.filter((j) => j.wonAt && !j.lostAt);
    if (won.length) {
      const ids = won.map((j) => j.id);
      const [installs, receipts, wos] = await Promise.all([
        listRecords<InstallJob>(db, t, 'installJobs', { signal, filter: (q) => q.in('data->>jobId', ids) }),
        listRecords<Receipt>(db, t, 'receipts', { signal, max: 5000, filter: (q) => q.in('data->>jobId', ids) }),
        listRecords<WorkOrder>(db, t, 'workOrders', { signal, filter: (q) => q.in('data->>jobId', ids) }),
      ]);
      const ok = jobInScope(v.role, me, installs);
      for (const j of won.filter(ok)) {
        const m = jobMoney(j, receipts);
        rows.push({ type: 'Đơn xưởng', code: j.code, date: (j.wonAt ?? '').slice(0, 10), amount: m.value, amount_basis: 'giá trị hợp đồng', status: JOB_STAGE[jobStageOf(j, wos, installs, receipts)].label, paid: m.confirmed, debt: m.receivable, detail: j.title });
      }
    }

    rows.sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code));
    return {
      found: true,
      customer: { id: c.id, code: c.code, name: c.name },
      total: rows.length,
      orders: rows.slice(0, n),
      ...(rows.length > n ? { more: rows.length - n } : {}),
      ...(!v.canSee('sales') ? { note: 'Không gồm đơn bán: tài khoản không xem được phân hệ Bán hàng' } : {}),
    };
  },
};
