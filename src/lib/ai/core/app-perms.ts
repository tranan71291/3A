import { withDefaults } from '../../../crm/lib/domain/colls';
import { INITIAL_PERM_ACTIONS, INITIAL_PERM_MODULES } from '../../../crm/lib/domain/perms';
import { dataScopes, scopedCustomers } from '../../../crm/lib/domain/scope';
import type { Action, Customer, Job, Lead, Module, Perms, Role, User } from '../../../crm/lib/types';
import { getRecord, getWhole, listRecords, whoAmI } from './records';
import type { UserDb } from './supabase-user';
import type { AiContext } from './types';

/**
 * v64: quyền trong app (bảng Phân quyền của doanh nghiệp) đọc ở máy chủ, tính GIỐNG App.tsx:
 *   canDo(a)     = quyền riêng của tài khoản ?? quyền theo vai trò ?? mặc định
 *   canSee(m)    = phân hệ riêng của tài khoản ?? phân hệ theo vai trò ?? mặc định
 * Cấu hình đã lưu (coll '$', id 'perms') được lấp mặc định bằng withDefaults như lúc app tải.
 * Đây là lớp kiểm soát quyền phía máy chủ cho Trợ lý AI (bên cạnh RLS tách doanh nghiệp).
 */
export const DEFAULT_PERMS: Perms = { modules: INITIAL_PERM_MODULES, actions: INITIAL_PERM_ACTIONS };

export async function loadPerms(db: UserDb, tenant: string, signal: AbortSignal): Promise<Perms> {
  const saved = await getWhole<Partial<Perms>>(db, tenant, 'perms', signal);
  return withDefaults(saved ?? undefined, DEFAULT_PERMS);
}

/**
 * Người đang hỏi nhìn từ phía app: hồ sơ nhân sự (users), vai trò, quyền đã lấp mặc định.
 * Vai trò lấy từ phiên đăng nhập (members, máy chủ xác thực); quản trị 3A coi như Giám đốc.
 */
export async function appViewer(db: UserDb, ctx: AiContext, signal: AbortSignal) {
  const [who, perms] = await Promise.all([whoAmI(db, ctx.tenant, signal), loadPerms(db, ctx.tenant, signal)]);
  const me = who.appUserId ? await getRecord<User>(db, ctx.tenant, 'users', who.appUserId, signal) : null;
  const role: Role = ctx.platformAdmin ? 'BOD' : ctx.role;
  return { me, role, perms, ...permsOf(perms, { id: me?.id, role }) };
}

/**
 * Khách `c` có nằm trong "khách của tôi" của người hỏi không — cùng hàm scopedCustomers() mà App.tsx dùng
 * (phạm vi theo bảng Phân quyền: của mình = phụ trách / có đơn xưởng / lead được giao; phòng ban; toàn bộ).
 * Chỉ đọc đơn xưởng và lead của riêng khách này (lọc ở cơ sở dữ liệu).
 */
export async function customerVisible(db: UserDb, tenant: string, v: Awaited<ReturnType<typeof appViewer>>, c: Customer, signal: AbortSignal): Promise<boolean> {
  const sc = dataScopes(v.perms, v.me, v.role, v.canDo);
  if (sc.custScope !== 'OWN' && sc.custScope !== 'DEPT') return true;
  if (!v.me) return false;
  const [jobs, byCust, byTax, users] = await Promise.all([
    listRecords<Job>(db, tenant, 'jobs', { signal, max: 5000, columns: 'id, customerId:data->>customerId, ownerId:data->>ownerId, dept:data->>dept', filter: (q) => q.eq('data->>customerId', c.id) }),
    listRecords<Lead>(db, tenant, 'leads', { signal, max: 5000, columns: 'id, customerId:data->>customerId, taxCode:data->>taxCode, assignee:data->>assignee', filter: (q) => q.eq('data->>customerId', c.id) }),
    c.taxCode ? listRecords<Lead>(db, tenant, 'leads', { signal, max: 5000, columns: 'id, customerId:data->>customerId, taxCode:data->>taxCode, assignee:data->>assignee', filter: (q) => q.eq('data->>taxCode', c.taxCode) }) : Promise.resolve([] as Lead[]),
    listRecords<User>(db, tenant, 'users', { signal, columns: 'id, dept:data->>dept' }),
  ]);
  const clean = <T extends object>(x: T) => Object.fromEntries(Object.entries(x).filter(([, val]) => val !== null)) as T;
  return scopedCustomers(sc.custScope, v.me, { customers: [c], jobs: jobs.map(clean), leads: [...byCust, ...byTax].map(clean), users: users.map(clean) }).length > 0;
}

export function permsOf(perms: Perms, user: { id?: string | null; role: Role }) {
  const mine = user.id ? perms.users?.[user.id] : undefined;
  return {
    canDo: (a: Action) => mine?.actions?.[a] ?? (perms.actions[a] ?? INITIAL_PERM_ACTIONS[a] ?? []).includes(user.role),
    canSee: (m: Module) => mine?.modules?.[m] ?? perms.modules[user.role]?.[m] ?? INITIAL_PERM_MODULES[user.role][m],
  };
}
