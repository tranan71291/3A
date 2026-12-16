/**
 * v64: phạm vi dữ liệu theo người dùng (lead / khách hàng / đơn bán của tôi), dùng chung cho app và máy chủ (Trợ lý AI).
 * Không 'use client', chỉ nhập kiểu từ ../types. DEFAULT_SCOPE chuyển nguyên văn từ core.tsx; các biểu thức lọc chuyển
 * nguyên văn từ App.tsx v63 (myLeads, myCustomers, mySales) thành hàm thuần — App.tsx và Trợ lý AI gọi cùng hàm.
 */
import type { Action, Customer, DataScope, Job, Lead, Perms, Role, SalesOrder, User } from '../types';

export const DEFAULT_SCOPE: Record<Role, DataScope> = { BOD: 'ALL', MKT_LEAD: 'ALL', DEPT_HEAD: 'DEPT', SALES_REP: 'OWN', ACCOUNTANT: 'WON' };

/** Phạm vi dữ liệu: ngoại lệ tài khoản > cấu hình vai trò > mặc định (BOD, Marketing toàn bộ; Trưởng phòng theo phòng; Sales của mình; Kế toán đơn đã chốt) */
export function dataScopes(perms: Perms, me: User | null | undefined, role: Role, canX: (a: Action) => boolean) {
  const scope: DataScope = (me && (perms.users?.[me.id]?.scope ?? perms.scope?.[role])) || DEFAULT_SCOPE[role];
  const leadScope: DataScope = canX('lead.viewAll') ? 'ALL' : scope;
  const custScope: DataScope = canX('customer.viewAll') ? 'ALL' : scope;
  const saleScope: DataScope = canX('sale.viewAll') ? 'ALL' : scope;
  return { scope, leadScope, custScope, saleScope };
}

/** Lead trong phạm vi (chưa áp bộ lọc toàn cục của header) */
export const scopedLeads = (leadScope: DataScope, me: User, leads: Lead[]) => leadScope === 'ALL' ? leads
    : leadScope === 'DEPT' ? leads.filter((l) => l.dept === me.dept)
    : leadScope === 'OWN' ? leads.filter((l) => l.assignee === me.id)
    : leads.filter((l) => l.status === 'WON');

/** Phạm vi khách hàng: của mình = khách phụ trách (AM, đơn hàng, lead được giao); phòng ban = khách của phòng */
export const scopedCustomers = (custScope: DataScope, me: User, d: { customers: Customer[]; jobs: Job[]; leads: Lead[]; users: User[] }) => {
  const { customers, jobs, leads, users } = d;
  return custScope === 'OWN'
    ? customers.filter((c) => c.amId === me.id || jobs.some((j) => j.customerId === c.id && j.ownerId === me.id) || leads.some((l) => l.assignee === me.id && (l.customerId === c.id || (!!l.taxCode && l.taxCode === c.taxCode))))
    : custScope === 'DEPT' ? customers.filter((c) => c.dept === me.dept || users.find((u) => u.id === c.amId)?.dept === me.dept || jobs.some((j) => j.customerId === c.id && j.dept === me.dept))
    : customers;
};

/** Đơn bán trong phạm vi. v61: người được thêm vào "Người liên quan" của đơn thấy đơn đó dù ngoài phạm vi; phòng ban của đơn (nếu ghi) tính cho phạm vi phòng ban */
export const scopedSales = (saleScope: DataScope, me: User, d: { salesOrders: SalesOrder[]; users: User[] }) => {
  const { salesOrders, users } = d;
  const watching = (o: SalesOrder) => !!me && !!o.watchers?.includes(me.id);
  return saleScope === 'OWN' ? salesOrders.filter((o) => o.by === me.id || watching(o))
    : saleScope === 'DEPT' ? salesOrders.filter((o) => o.by === me.id || watching(o) || (!!me.dept && (o.dept ? o.dept === me.dept : users.find((u) => u.id === o.by)?.dept === me.dept)))
    : salesOrders;
};
