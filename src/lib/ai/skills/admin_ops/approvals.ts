import { approvalCandidates, type ApprovalCandidate, type ApprovalData, type ApprovalEnv } from '../../../../crm/lib/domain/approvals';
import { KEYED_COLLS, withDefaults } from '../../../../crm/lib/domain/colls';
import { fmtDTVN, VN_CLOCK } from '../../../../crm/lib/domain/format';
import { INITIAL_PERM_ACTIONS } from '../../../../crm/lib/domain/perms';
import { HUB_SLA, WF_POLICY, wfMerge } from '../../../../crm/lib/domain/workflow';
import type {
  Action, Activity, ApprovalKind, Claim, Customer, Department, GeneratedDoc, Job, Lead, MktContent, Program, Quote, Receipt,
  SalesOrder, StockReservation, StockVoucher, User, VendorPO, WarehouseInfo, WfDef, WfDelegation, WfPolicy, WfRun, WorkOrder,
} from '../../../../crm/lib/types';
import { loadPerms, permsOf } from '../../core/app-perms';
import { fold, getWhole, listRecords, listRecordsMerged, whoAmI, type Filter } from '../../core/records';
import type { UserDb } from '../../core/supabase-user';
import type { SkillTool } from '../../core/types';
import { APPROVAL_KINDS, TOOL_SCHEMAS } from '../../tools/schema';

/**
 * get_pending_approvals — v64: việc đang chờ duyệt của một người, ĐÚNG như hàng "Chờ tôi duyệt" của Trung tâm phê duyệt.
 *
 * Không tự viết lại luật duyệt: gọi approvalCandidates() (src/crm/lib/domain/approvals.ts) — chính hàm useApprovalQueue của app
 * đang dùng — với cùng dữ liệu và cùng bộ máy quy trình (người duyệt theo bước, ủy quyền, nghỉ phép thì chuyển cấp trên,
 * quá hạn chuyển cấp trên, không tự duyệt, Giám đốc duyệt thay). Máy chủ chạy giờ UTC nên đọc ngày giờ theo giờ Việt Nam
 * (VN_CLOCK) cho giống trình duyệt ở Việt Nam.
 *
 * Phạm vi: mặc định là chính người hỏi. Xem hàng chờ của người khác chỉ Giám đốc / quản trị 3A được phép.
 * Mọi truy vấn chạy bằng JWT người hỏi (RLS lọc theo doanh nghiệp), chỉ đọc.
 */

type AnyRec = Record<string, unknown>;

/** Cột chọn ->> trả null khi thiếu: đổi về undefined cho giống bản ghi app (app không lưu null) */
function undefNulls<T>(row: AnyRec): T {
  const o: AnyRec = {};
  for (const [k, v] of Object.entries(row)) if (v !== null) o[k] = v;
  return o as T;
}
const uniq = (xs: (string | undefined | null)[]) => [...new Set(xs.filter((x): x is string => !!x))];

/** Đọc một nhóm dữ liệu như app thấy: nhóm lưu từng bản ghi (KEYED_COLLS) hoặc nguyên khối (coll '$') */
async function loadColl<T>(db: UserDb, tenant: string, coll: string, signal: AbortSignal, filter?: Filter): Promise<T[]> {
  if (KEYED_COLLS[coll]) return (await listRecordsMerged(db, tenant, coll, { signal, ...(filter ? { filter } : {}), max: 20_000 })) as unknown as T[];
  const whole = await getWhole<unknown>(db, tenant, coll, signal);
  return Array.isArray(whole) ? (whole as T[]) : [];
}
/** Đọc theo danh sách id (nhóm lưu từng bản ghi), chia lô 150 id */
async function byIds<T>(db: UserDb, tenant: string, coll: string, ids: string[], signal: AbortSignal, columns?: string): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    const part = ids.slice(i, i + 150);
    out.push(...(await listRecords<AnyRec>(db, tenant, coll, { signal, ...(columns ? { columns } : {}), filter: (q) => q.in('id', part) })).map((r) => (columns ? undefNulls<T>(r) : (r as T))));
  }
  return out;
}

/** Cấu hình quy trình + dữ liệu cần để dựng hàng chờ duyệt của doanh nghiệp (lọc trước ở cơ sở dữ liệu, luôn là tập bao) */
export async function loadApprovalData(db: UserDb, tenant: string, signal: AbortSignal, now: number) {
  const g = <T>(id: string) => getWhole<T>(db, tenant, id, signal);
  const yesterday = VN_CLOCK.day(now - 864e5);
  const [users, departments, warehouses, perms0, policy0, wfDefs, wfRuns, delegations, mfg,
    quotes, routedLeads, genDocs, actPending, actExpense, actLeave, programsPending, claims, reservations, contents, receipts, jobs, stockVouchers, salesOrders, workOrders, posBod] = await Promise.all([
    loadColl<User>(db, tenant, 'users', signal),
    g<Department[]>('departments'),
    loadColl<WarehouseInfo>(db, tenant, 'warehouses', signal),
    loadPerms(db, tenant, signal),
    g<Partial<WfPolicy>>('wfPolicy'),
    g<WfDef[]>('wfDefs'),
    g<WfRun[]>('wfRuns'),
    g<WfDelegation[]>('wfDelegations'),
    g<{ submitHours?: number }>('mfgConfig'),
    loadColl<Quote>(db, tenant, 'quotes', signal, (q) => q.eq('data->approval->>status', 'PENDING')),
    loadColl<Lead>(db, tenant, 'leads', signal, (q) => q.eq('data->>status', 'ROUTED')),
    // Hợp đồng: cần mọi phiên bản để biết bản mới nhất (latestContracts); chỉ lấy các trường cần, bỏ nội dung văn bản
    listRecords<AnyRec>(db, tenant, 'genDocs', { signal, max: 20_000, columns: 'id, groupId:data->>groupId, version:data->version, status:data->>status, contractCode:data->>contractCode, partyName:data->>partyName, createdBy:data->>createdBy, total:data->total, special:data->special, leadId:data->>leadId, customerId:data->>customerId, submittedAt:data->submittedAt, createdAt:data->>createdAt' }),
    loadColl<Activity>(db, tenant, 'activities', signal, (q) => q.eq('data->>status', 'PENDING_APPROVAL')),
    loadColl<Activity>(db, tenant, 'activities', signal, (q) => q.in('data->>expenseStatus', ['SUBMITTED', 'HEAD_APPROVED'])),
    // Nghỉ phép đã duyệt còn hiệu lực: người duyệt đang nghỉ thì cấp trên / Giám đốc duyệt thay
    loadColl<Activity>(db, tenant, 'activities', signal, (q) => q.eq('data->>type', 'LEAVE').eq('data->>status', 'APPROVED').gte('data->>to', yesterday)),
    loadColl<Program>(db, tenant, 'programs', signal, (q) => q.eq('data->>status', 'PENDING_INTERNAL')),
    loadColl<Claim>(db, tenant, 'claims', signal),
    loadColl<StockReservation>(db, tenant, 'reservations', signal, (q) => q.eq('data->>status', 'PENDING_RELEASE')),
    listRecords<AnyRec>(db, tenant, 'contents', { signal, columns: 'id, status:data->>status, title:data->>title, aiJob:data->aiJob, submittedBy:data->>submittedBy, ownerId:data->>ownerId, submittedAt:data->submittedAt, updatedAt:data->updatedAt, platform:data->>platform, channel:data->>channel, type:data->>type', filter: (q) => q.eq('data->>status', 'REVIEW') }),
    loadColl<Receipt>(db, tenant, 'receipts', signal, (q) => q.in('data->>status', ['SUBMITTED', 'HOLDING'])),
    listRecords<AnyRec>(db, tenant, 'jobs', { signal, max: 20_000, columns: 'id, code:data->>code, title:data->>title, dept:data->>dept, customerId:data->>customerId, siteContact:data->>siteContact, quotes:data->quotes' }),
    loadColl<StockVoucher>(db, tenant, 'stockVouchers', signal, (q) => q.eq('data->>status', 'PENDING')),
    // Đơn bán: gộp dòng kiểu cũ + mới (listRecordsMerged), lọc trong mã vì nhóm kiểu cũ không lọc được ở cơ sở dữ liệu
    listRecordsMerged<AnyRec>(db, tenant, 'salesOrders', { signal, max: 20_000, match: (o) => o.status !== 'CANCELLED' && (!!o.issueRequest || (o.approval as AnyRec | undefined)?.status === 'PENDING' || ((o.payments as AnyRec[] | undefined) ?? []).some((p) => !p.confirmed)) }),
    loadColl<WorkOrder>(db, tenant, 'workOrders', signal, (q) => q.eq('data->design->>status', 'REVIEW')),
    // v66: đơn mua vượt thẩm quyền đang chờ Ban Lãnh Đạo
    loadColl<VendorPO>(db, tenant, 'pos', signal, (q) => q.eq('data->>status', 'PENDING_BOD')),
  ]);
  const docs = genDocs.map((d) => undefNulls<GeneratedDoc & AnyRec>(d)).map((d) => ({ ...d, special: Array.isArray(d.special) ? d.special : [] }) as GeneratedDoc);
  const acts = [...new Map([...actPending, ...actExpense, ...actLeave].map((a) => [a.id, a])).values()];
  // Bản ghi tham chiếu: lead của báo giá / hợp đồng / hàng giữ chỗ, khách của báo giá / hợp đồng / đơn / công trình, chương trình của claim
  const leadIds = uniq([...quotes.map((q) => q.leadId), ...docs.map((d) => d.leadId), ...reservations.filter((r) => r.kind === 'LEAD').map((r) => r.refId)]).filter((id) => !routedLeads.some((l) => l.id === id));
  const jobList = jobs.map((j) => undefNulls<Job>(j));
  const custIds = uniq([...quotes.map((q) => q.customerId), ...docs.map((d) => d.customerId), ...(salesOrders as unknown as SalesOrder[]).map((o) => o.customerId), ...reservations.filter((r) => r.kind !== 'LEAD').map((r) => r.refId), ...jobList.map((j) => j.customerId)]);
  const progIds = uniq(claims.map((c) => c.programId)).filter((id) => !programsPending.some((p) => p.id === id));
  const [moreLeads, customers, morePrograms] = await Promise.all([
    byIds<Lead>(db, tenant, 'leads', leadIds, signal),
    byIds<Customer>(db, tenant, 'customers', custIds, signal, 'id, name:data->>name, dept:data->>dept, code:data->>code'),
    byIds<Program>(db, tenant, 'programs', progIds, signal),
  ]);
  const data: ApprovalData = {
    quotes, leads: [...routedLeads, ...moreLeads], customers, genDocs: docs, activities: acts, users, programs: [...programsPending, ...morePrograms], claims, reservations,
    contents: contents.map((c) => undefNulls<MktContent>(c)), receipts, jobs: jobList, stockVouchers, salesOrders: salesOrders as unknown as SalesOrder[], workOrders, wfRuns: wfRuns ?? [],
    pos: posBod,
  };
  // Cấu hình đã lưu lấp mặc định giống app (withDefaults): quyền (loadPerms), chính sách duyệt
  const perms = perms0;
  const policy = withDefaults(policy0 ?? undefined, WF_POLICY);
  return { data, users, departments: departments ?? [], warehouses, perms, policy, wfAll: wfMerge(wfDefs ?? []), delegations: delegations ?? [], submitHours: mfg?.submitHours ?? 24, missing: { departments: !departments } };
}

/** Bối cảnh của người duyệt `approver` — giống useApp(): canDo, canRelease, wfCtx, wfDef */
export function approverEnv(x: Awaited<ReturnType<typeof loadApprovalData>>, approver: User, now: number): ApprovalEnv {
  const role = approver.role;
  const { perms, data } = x;
  const targetDept = (kind: StockReservation['kind'], refId: string) => (kind === 'LEAD' ? data.leads.find((l) => l.id === refId)?.dept : data.customers.find((c) => c.id === refId)?.dept);
  return {
    me: approver, role,
    wctx: { users: x.users, departments: x.departments, warehouses: x.warehouses, activities: data.activities, delegations: x.delegations, policy: x.policy, perms, me: approver, now, clock: VN_CLOCK },
    wfDef: (key) => x.wfAll.find((d) => d.key === key),
    // App: canDo = quyền riêng của tài khoản ?? quyền theo vai trò (đã lấp mặc định)
    canDo: (a: Action) => permsOf(perms, approver).canDo(a),
    // App (App.tsx canRelease): có quyền giải phóng hàng giữ chỗ và là Giám đốc / Trưởng phòng của lead / khách giữ hàng
    // v67: hàng giữ cho lệnh chuyển đổi chỉ nhả khi hủy lệnh (cùng luật App)
    canRelease: (r) => r.kind !== 'CONVERSION' && (perms.actions['stock.release'] ?? INITIAL_PERM_ACTIONS['stock.release']).includes(role) && (role === 'BOD' || (role === 'DEPT_HEAD' && targetDept(r.kind, r.refId) === approver.dept)),
    dayStart: VN_CLOCK.dayStart,
    now: () => now,
  };
}

export const KIND_LABEL: Record<ApprovalKind, string> = {
  QUOTE: 'Duyệt giá báo giá', CONTRACT: 'Hợp đồng', ACTIVITY: 'Công tác / nghỉ / giải trình', EXPENSE: 'Chi phí công tác', PROGRAM: 'Đề xuất chi quỹ MDF',
  CLAIM: 'Claim quỹ Hãng', LEAD_ASSIGN: 'Phân lead cho Sales', STOCK: 'Giải phóng hàng giữ chỗ', RECEIPT: 'Xác nhận phiếu thu', CASH: 'Nộp tiền mặt về kế toán',
  CONTENT: 'Nội dung marketing', VOUCHER: 'Phiếu kho', SALE: 'Đơn bán (giảm giá / vượt hạn mức nợ)', SALE_PAY: 'Xác nhận tiền thu đơn bán',
  JOB_QUOTE: 'Báo giá xưởng lãi gộp thấp', DESIGN: 'Bản vẽ triển khai', REQUEST: 'Đề nghị (tự tạo)', PURCHASE: 'Đơn mua vượt thẩm quyền Phòng Mua',
};
const ACT_LABEL: Record<string, string> = { MEETING: 'Gặp khách hàng', SURVEY: 'Khảo sát / nghiệm thu', TRIP: 'Đi công tác', LEAVE: 'Nghỉ việc riêng', TRAINING: 'Đào tạo / hội thảo', EVENT: 'Sự kiện', OTHER: 'Khác' };
const LEAVE_LABEL: Record<string, string> = { LEAVE: 'Nghỉ việc riêng', LATE: 'Đi muộn có lý do', EARLY: 'Về sớm có lý do', NO_CHECKIN: 'Giải trình không chấm công' };
const VOUCHER_LABEL: Record<string, string> = { IN: 'Phiếu nhập kho', OUT: 'Phiếu xuất kho', TRANSFER: 'Phiếu chuyển kho', COUNT: 'Phiếu kiểm kho' };
const vnTime = (t: number) => fmtDTVN(new Date(t).toISOString());

/** Một dòng gọn cho AI: cái gì, của ai, bao nhiêu, chờ từ lúc nào, hạn, bước nào (không lộ giá vốn / GM% nếu người duyệt không có quyền xem) */
export function describe(c: ApprovalCandidate, ctx: { userName: (id?: string) => string; custName: (id?: string) => string; canSeeCost: boolean; submitHours: number; now: number }) {
  const f = 'f' in c ? c.f : undefined;
  let title = '', amount: number | undefined, requester: string | undefined, dept: string | undefined, requestedAt = ctx.now, slaMin = HUB_SLA[c.kind], gm: number | undefined, detail: string | undefined;
  /** Hạn xử lý cố định (không theo bước quy trình): đi muộn / về sớm / giải trình = 2 giờ, như Trung tâm phê duyệt */
  let fixedSla = false;
  switch (c.src) {
    case 'QUOTE': title = `${c.q.code} v${c.q.version}: ${c.q.quoteForm?.party.name ?? c.l?.company ?? ctx.custName(c.q.customerId)}`; amount = c.q.amount; requester = c.a.requestedBy; dept = c.dept; gm = c.q.gmPct; detail = c.a.reasons.join('; '); break;
    case 'CONTRACT': title = `${c.d.contractCode} v${c.d.version ?? 1}: ${c.d.partyName}`; amount = c.d.total; requester = c.d.createdBy; dept = c.dept; detail = c.d.special.join('; ') || undefined; break;
    case 'ACTIVITY': title = `${c.owner?.name ?? ''}: ${c.a.type === 'LEAVE' ? LEAVE_LABEL[c.a.leaveKind ?? 'LEAVE'] : ACT_LABEL[c.a.type] ?? c.a.type} (${fmtDTVN(c.a.from)} – ${fmtDTVN(c.a.to)})`; amount = c.a.cost || undefined; requester = c.a.userId; dept = c.owner?.dept;
      if (c.a.type === 'LEAVE' && c.a.leaveKind && c.a.leaveKind !== 'LEAVE') { slaMin = 120; fixedSla = true; } break;
    case 'EXPENSE': title = `${c.owner?.name ?? ''}: chi phí ${c.a.title}`; amount = c.total; requester = c.a.userId; dept = c.owner?.dept; detail = c.stage === 1 ? 'Kế toán xác nhận thanh toán' : 'Trưởng phòng duyệt chi'; break;
    case 'PROGRAM': title = `${c.p.code}: ${c.p.title}`; amount = c.p.held; requester = c.p.requestedBy; dept = c.p.dept; break;
    case 'CLAIM_POP': title = `${c.c.code}: ${c.c.programTitle} — thẩm định ${c.pendingProofs.length} chứng từ POP`; amount = c.c.claimed; requester = c.prog?.requestedBy; dept = c.c.dept; break;
    case 'CLAIM_VAT': title = `${c.c.code}: ${c.c.programTitle} — đối soát hóa đơn ${c.invoice.serial}-${c.invoice.number}`; amount = c.invoice.amount; requester = c.prog?.requestedBy; dept = c.c.dept; break;
    case 'LEAD_ASSIGN': title = `${c.l.code}: ${c.l.company}`; amount = c.l.boqValue; dept = c.l.dept; requestedAt = c.l.routedAt ?? ctx.now; break;
    case 'STOCK': title = `${c.r.qty.toLocaleString('vi-VN')} ${c.r.sku} đang giữ chỗ`; requester = c.r.releaseRequest?.by; requestedAt = c.r.releaseRequest?.at ? VN_CLOCK.parse(c.r.releaseRequest.at) || ctx.now : ctx.now; detail = c.r.releaseRequest?.reason; break;
    case 'CONTENT': title = `Nội dung: ${c.c.title}`; requester = c.requester; break;
    case 'RECEIPT': title = `${c.r.code}${c.job ? `, ${c.job.code} ${c.job.title}` : ''}`; amount = c.r.amount; requester = c.r.collectedBy; break;
    case 'CASH': title = `${c.r.code}: đang giữ tiền mặt${c.job ? `, ${c.job.code}` : ''}`; amount = c.r.amount; requester = c.r.collectedBy; requestedAt = c.r.collectedAt; slaMin = ctx.submitHours * 60; break;
    case 'VOUCHER': title = `${c.v.code}: ${VOUCHER_LABEL[c.v.type] ?? c.v.type}`; amount = c.amount || undefined; requester = c.v.requestedBy; detail = c.v.reason; break;
    case 'SALE': title = `${c.o.code}: ${c.o.customer}`; amount = c.total; requester = c.ap.requestedBy ?? c.o.by; dept = c.cust?.dept; detail = c.ap.reasons.join('; '); break;
    case 'SALE_ISSUE': title = `Xuất kho ${c.o.code}: ${c.o.customer}`; amount = c.total; requester = c.o.issueRequest?.by; dept = c.cust?.dept; break;
    case 'SALE_PAY': title = `${c.o.code}: tiền ${c.p.method === 'CASH' ? 'mặt' : 'chuyển khoản'} của ${c.o.customer}`; amount = c.p.amount; requester = c.p.by; break;
    case 'JOB_QUOTE': title = `${c.j.code} v${c.q.version}: ${c.j.siteContact || ctx.custName(c.j.customerId) || '—'}`; amount = c.q.total; requester = c.ap.requestedBy; dept = c.j.dept; gm = c.ap.gm; detail = c.ap.reasons.join('; '); break;
    case 'DESIGN': title = `${c.w.code}: bản vẽ ${c.w.title}`; requester = c.w.design?.by; break;
    case 'REQUEST': title = `${c.r.code ?? ''}: ${c.r.title ?? c.def.name}`; amount = c.r.amount; requester = c.r.requesterId; dept = c.r.dept; break;
    case 'PURCHASE': title = `${c.po.code}: ${c.po.vendor}`; amount = c.total; requester = c.po.requestedBy ?? c.po.createdBy; detail = c.po.routing?.reasons.join('; '); break;
  }
  if (f) { requestedAt = f.at; if (!fixedSla) slaMin = f.step?.slaMin ?? slaMin; }
  const deadline = requestedAt + slaMin * 60_000;
  const flag = f?.can.onBehalf ? `duyệt thay ${ctx.userName(f.can.onBehalf)}` : f?.can.escalated ? 'quá hạn, đã chuyển cấp trên' : f?.can.self ? 'tự duyệt (Giám đốc duy nhất)' : undefined;
  return {
    kind: c.kind, kind_label: KIND_LABEL[c.kind], title,
    ...(amount !== undefined ? { amount_vnd: amount } : {}),
    ...(gm !== undefined && ctx.canSeeCost ? { gm_pct: Math.round(gm * 10) / 10 } : {}),
    ...(requester ? { requester: ctx.userName(requester) || requester } : {}),
    ...(dept ? { dept } : {}),
    ...(detail ? { detail } : {}),
    waiting_since: vnTime(requestedAt), deadline: vnTime(deadline), overdue: ctx.now > deadline,
    ...(f && f.steps.length > 1 ? { step: `${Math.min(f.idx, f.steps.length - 1) + 1}/${f.steps.length}: ${f.step?.name ?? ''}` } : {}),
    ...(flag ? { note: flag } : {}),
  };
}

export const getPendingApprovals: SkillTool<{ approver_id?: string; kind?: string }> = {
  name: 'get_pending_approvals', ...TOOL_SCHEMAS.get_pending_approvals,
  timeoutMs: 20_000,
  async handler({ approver_id, kind }, rt) {
    const { db, ctx, signal } = rt;
    const me = await whoAmI(db, ctx.tenant, signal);
    const targetId = approver_id?.trim() || me.appUserId;
    if (!targetId) return { error: 'no_profile', message: 'Tài khoản chưa liên kết hồ sơ nhân sự trong app nên chưa xác định được hàng chờ duyệt' };
    // Xem hàng chờ của người khác: chỉ Giám đốc / quản trị 3A (tránh lộ việc của phòng khác)
    if (targetId !== me.appUserId && !(ctx.platformAdmin || ctx.role === 'BOD')) return { error: 'forbidden', message: 'Chỉ Giám đốc xem được hàng chờ duyệt của người khác' };
    if (kind && !(APPROVAL_KINDS as readonly string[]).includes(kind)) return { error: 'bad_kind', message: `Loại không hợp lệ: ${kind}` };
    const now = ctx.now.getTime();
    const x = await loadApprovalData(db, ctx.tenant, signal, now);
    // Nhận mã nhân sự, hoặc họ tên / email (Giám đốc hỏi "việc chờ của chị Lan Kế toán"): trùng nhiều người thì hỏi lại
    let approver = x.users.find((u) => u.id === targetId);
    if (!approver && approver_id?.trim()) {
      const key = fold(approver_id);
      const hits = x.users.filter((u) => fold(u.name ?? '') === key || (u.email ?? '').toLowerCase() === approver_id.trim().toLowerCase());
      if (hits.length > 1) return { error: 'ambiguous', message: 'Có nhiều nhân sự trùng tên, hỏi lại người dùng', candidates: hits.map((u) => ({ id: u.id, name: u.name, role: u.role, ...(u.dept ? { dept: u.dept } : {}) })) };
      approver = hits[0];
    }
    if (!approver) return { error: 'not_found', message: 'Không tìm thấy nhân sự này trong doanh nghiệp' };
    if (!approver.active) return { error: 'inactive', message: `${approver.name} đang ngừng hoạt động, không có hàng chờ duyệt` };
    const env = approverEnv(x, approver, now);
    const all = approvalCandidates(x.data, env);
    const list = kind ? all.filter((c) => c.kind === kind) : all;
    const userName = (id?: string) => x.users.find((u) => u.id === id)?.name ?? '';
    const custName = (id?: string) => x.data.customers.find((c) => c.id === id)?.name ?? '';
    const items = list.map((c) => describe(c, { userName, custName, canSeeCost: env.canDo('price.viewCost'), submitHours: x.submitHours, now }));
    // Quá hạn trước, rồi hạn gần nhất
    const order = items.map((it, i) => ({ it, i })).sort((a, b) => Number(b.it.overdue) - Number(a.it.overdue) || a.i - b.i);
    const byKind: Record<string, number> = {};
    for (const it of items) byKind[it.kind_label] = (byKind[it.kind_label] ?? 0) + 1;
    return {
      approver: { id: approver.id, name: approver.name, role: approver.role, ...(approver.dept ? { dept: approver.dept } : {}) },
      total: items.length, overdue: items.filter((i) => i.overdue).length, by_kind: byKind,
      items: order.slice(0, 30).map((o) => o.it),
      ...(items.length > 30 ? { more: items.length - 30 } : {}),
      ...(x.missing.departments ? { warning: 'Doanh nghiệp chưa lưu danh sách phòng ban lên máy chủ: việc cần Trưởng phòng duyệt được tính cho Giám đốc' } : {}),
      source: 'Cùng cách tính với Trung tâm phê duyệt (Chờ tôi duyệt)',
    };
  },
};
