/**
 * v64: bộ máy quy trình duyệt (ai duyệt bước nào, duyệt thay, chuyển cấp trên) dùng chung cho app và máy chủ (Trợ lý AI).
 * Tệp này KHÔNG có 'use client' và chỉ nhập kiểu từ ../types. Nội dung chuyển nguyên văn từ core.tsx / utils.tsx (v63);
 * core.tsx và utils.tsx xuất lại đúng các tên này nên chỗ gọi cũ không phải sửa.
 * Thay đổi duy nhất: wfDayOf / wfOnLeave đọc ngày giờ qua WfCtx.clock khi có (máy chủ chạy giờ UTC cần giờ Việt Nam);
 * app không truyền clock nên chạy y như trước (giờ của máy).
 */
import type { Action, ApprovalKind, User, WfCond, WfCtx, WfDef, WfPolicy, WfStep, WfSubject, WfWho } from '../types';
import { iso } from './format';
import { INITIAL_PERM_ACTIONS } from './perms';

// ---------------- v48: QUY TRÌNH & PHÊ DUYỆT (bộ máy) ----------------
export const WF_POLICY: WfPolicy = { noSelf: true, soleBodSelf: true, bodOverride: true, escalate: true, leaveDelegate: true };

export const wfStep = (id: string, name: string, who: WfWho, slaMin: number, extra: Partial<WfStep> = {}): WfStep => ({ id, name, who, slaMin, allowNeedInfo: true, ...extra });

export const BOD_WHO: WfWho = { kind: 'ROLE', role: 'BOD' };

/** 13 quy trình có sẵn (v66: thêm PURCHASE — đơn mua vượt thẩm quyền, 14 quy trình), giữ đúng cách duyệt của các bản trước (thêm bước Giám đốc có điều kiện cho báo giá, hợp đồng lớn) */
export const WF_DEFAULTS: WfDef[] = [
  { key: 'QUOTE', name: 'Duyệt giá báo giá', group: 'Bán hàng', builtin: true, enabled: true, version: 1,
    trigger: [{ field: 'gm', op: 'lt', value: 25 }, { field: 'gm', op: 'empty' }, { field: 'amount', op: 'gt', value: 1e9 }], skipText: 'Báo giá nháp khách lẻ (không MST, công nợ 0 ngày)',
    steps: [wfStep('q1', 'Trưởng phòng duyệt', { kind: 'DEPT_HEAD' }, 240, { perm: 'quote.approve' }), wfStep('q2', 'Giám đốc duyệt', BOD_WHO, 240, { when: [{ field: 'gm', op: 'lt', value: 15 }, { field: 'amount', op: 'gt', value: 1e9 }] })] },
  { key: 'CONTRACT', name: 'Duyệt hợp đồng', group: 'Bán hàng', builtin: true, lockEnable: true, enabled: true, version: 1, trigger: [], triggerText: 'Có điều khoản khác mẫu (điều khoản đặc biệt)',
    steps: [wfStep('c1', 'Trưởng phòng duyệt', { kind: 'DEPT_HEAD' }, 480, { perm: 'contract.approve' }), wfStep('c2', 'Giám đốc duyệt', BOD_WHO, 480, { when: [{ field: 'amount', op: 'gt', value: 2e9 }] })] },
  { key: 'SALE', name: 'Đơn bán: giảm giá, vượt hạn mức nợ', group: 'Bán hàng', builtin: true, enabled: true, version: 1, mode: 'TRADING',
    trigger: [{ field: 'maxDisc', op: 'gt', value: 10 }, { field: 'overLimit', op: 'gt', value: 0 }], skipText: 'Đơn tự tạo từ báo giá đã duyệt',
    steps: [wfStep('s1', 'Trưởng phòng duyệt', { kind: 'DEPT_HEAD' }, 120)] },
  { key: 'SALE_PAY', name: 'Xác nhận tiền thu đơn bán', group: 'Tài chính', builtin: true, lockSteps: true, lockEnable: true, enabled: true, version: 1, trigger: [], triggerText: 'Tiền do người không có quyền quỹ ghi nhận',
    steps: [wfStep('p1', 'Kế toán xác nhận', { kind: 'ROLE', role: 'ACCOUNTANT' }, 240, { perm: 'receipt.confirm', allowNeedInfo: false })] },
  { key: 'ACTIVITY', name: 'Công tác / nghỉ / giải trình công', group: 'Nhân sự & công tác', builtin: true, lockEnable: true, enabled: true, version: 1, trigger: [], triggerText: 'Công tác, nghỉ, giải trình; gặp khách / khảo sát có chi phí',
    steps: [wfStep('a1', 'Quản lý trực tiếp duyệt', { kind: 'MANAGER' }, 240, { perm: 'activity.approve' })] },
  { key: 'EXPENSE', name: 'Chi phí công tác', group: 'Nhân sự & công tác', builtin: true, lockSteps: true, lockEnable: true, enabled: true, version: 1, trigger: [], triggerText: 'Mọi chứng từ chi phí',
    steps: [wfStep('e1', 'Trưởng phòng duyệt chi', { kind: 'MANAGER' }, 1440, { perm: 'activity.approve', allowNeedInfo: false }), wfStep('e2', 'Kế toán thanh toán', { kind: 'ROLE', role: 'ACCOUNTANT' }, 1440, { perm: 'claim.accounting', allowNeedInfo: false })] },
  { key: 'PROGRAM', name: 'Đề xuất chi quỹ MDF', group: 'Quỹ Hãng', builtin: true, lockEnable: true, enabled: true, version: 1, mode: 'TRADING', trigger: [], triggerText: 'Mọi đề xuất (sau khi duyệt nội bộ: chờ Hãng Pre-Approval)',
    steps: [wfStep('m1', 'Trưởng phòng trong hạn mức', { kind: 'DEPT_HEAD' }, 1440, { perm: 'program.approveInternal', userLimit: true, allowNeedInfo: false })] },
  { key: 'CLAIM', name: 'Thẩm định POP và đối soát hóa đơn', group: 'Quỹ Hãng', builtin: true, lockSteps: true, lockEnable: true, enabled: true, version: 1, mode: 'TRADING', trigger: [], triggerText: 'Có chứng từ POP mới / hóa đơn claim',
    steps: [wfStep('k1', 'Thẩm định POP (khác người đề xuất)', { kind: 'ROLE', role: 'MKT_LEAD' }, 2880, { perm: 'claim.verify', allowNeedInfo: false }), wfStep('k2', 'Kế toán đối soát hóa đơn', { kind: 'ROLE', role: 'ACCOUNTANT' }, 2880, { perm: 'claim.accounting', allowNeedInfo: false })] },
  { key: 'VOUCHER', name: 'Phiếu kho (nhập, xuất, chuyển, kiểm)', group: 'Kho', builtin: true, lockEnable: true, enabled: true, version: 1, mode: 'TRADING', trigger: [], triggerText: 'Mọi phiếu lập bởi người không có quyền duyệt',
    steps: [wfStep('v1', 'Thủ kho / Kế toán duyệt', { kind: 'WH_MANAGER' }, 240, { allowNeedInfo: false })] },
  { key: 'CONTENT', name: 'Nội dung marketing', group: 'Marketing', builtin: true, lockEnable: true, enabled: true, version: 1, trigger: [], triggerText: 'Bài gửi duyệt từ Content Studio',
    steps: [wfStep('n1', 'Trưởng MKT duyệt (khác người viết)', { kind: 'ROLE', role: 'MKT_LEAD' }, 1440, { perm: 'mkt.manage' })] },
  { key: 'JOB_QUOTE', name: 'Báo giá xưởng lãi gộp thấp', group: 'Xưởng', builtin: true, enabled: true, version: 1, mode: 'MFG',
    trigger: [{ field: 'gm', op: 'lt', value: 25 }],
    steps: [wfStep('j1', 'Trưởng phòng duyệt', { kind: 'DEPT_HEAD' }, 240, { perm: 'quote.approve' }), wfStep('j2', 'Giám đốc duyệt', BOD_WHO, 240, { when: [{ field: 'gm', op: 'lt', value: 15 }] })] },
  { key: 'DESIGN', name: 'Duyệt bản vẽ triển khai', group: 'Xưởng', builtin: true, lockEnable: true, enabled: true, version: 1, mode: 'MFG', trigger: [], triggerText: 'Bản vẽ gửi duyệt trước khi cắt',
    steps: [wfStep('d1', 'Quản lý sản xuất duyệt', { kind: 'ROLE', role: 'DEPT_HEAD' }, 480, { perm: 'production.manage' })] },
  { key: 'RECEIPT', name: 'Xác nhận tiền thu đơn hàng', group: 'Tài chính', builtin: true, lockSteps: true, lockEnable: true, enabled: true, version: 1, mode: 'MFG', trigger: [], triggerText: 'Phiếu thu nộp về kế toán',
    steps: [wfStep('r1', 'Kế toán xác nhận', { kind: 'ROLE', role: 'ACCOUNTANT' }, 240, { perm: 'receipt.confirm', allowNeedInfo: false })] },
  // v66: đơn mua vượt thẩm quyền Phòng Mua. Người duyệt cố định Ban Giám đốc (máy chủ po_guard cũng chỉ nhận Giám đốc / người được ủy quyền)
  { key: 'PURCHASE', name: 'Đơn mua hàng vượt thẩm quyền Phòng Mua', group: 'Mua hàng', builtin: true, lockSteps: true, lockEnable: true, lockWho: true, enabled: true, version: 1, mode: 'TRADING', trigger: [],
    triggerText: 'Vượt một điều kiện thẩm quyền Phòng Mua: hạn mức, tăng giá, giá vốn, NCC mới, tạm ứng (Cài đặt › Quy trình & phê duyệt › Thẩm quyền Phòng Mua)',
    steps: [wfStep('b1', 'Ban Lãnh Đạo duyệt', BOD_WHO, 480)] },
];

export const wfCondOk = (c: WfCond, s: WfSubject) => {
  const v = s.vals[c.field];
  if (c.op === 'empty') return v === null || v === undefined || v === '';
  if (v === null || v === undefined || v === '') return false;
  if (c.op === 'lt') return Number(v) < Number(c.value);
  if (c.op === 'gt') return Number(v) > Number(c.value);
  if (c.op === 'eq') return String(v) === String(c.value);
  return String(v) !== String(c.value);
};

export const wfHasPerm = (u: User, a: Action, c: WfCtx) => c.perms.users?.[u.id]?.actions?.[a] ?? (c.perms.actions[a] ?? INITIAL_PERM_ACTIONS[a] ?? []).includes(u.role);

export const wfHeadOf = (dept: string | undefined, c: WfCtx) => { const d = c.departments.find((x) => x.code === dept); return c.users.find((u) => u.id === d?.headId && u.active); };

export const wfBods = (c: WfCtx) => c.users.filter((u) => u.active && u.role === 'BOD');

/** v64: tham số `c` (tùy chọn) để máy chủ tính "hôm nay" theo giờ Việt Nam; app gọi không có `c` => giờ của máy như trước */
export const wfDayOf = (t: number, c?: Pick<WfCtx, 'clock'>) => (c?.clock ? c.clock.day(t) : iso(new Date(t)));

export const wfOnLeave = (u: User, c: WfCtx) => { const parse = c.clock?.parse ?? Date.parse; return c.activities.some((a) => a.userId === u.id && a.type === 'LEAVE' && a.status === 'APPROVED' && (a.leaveKind ?? 'LEAVE') === 'LEAVE' && parse(a.from) <= c.now && parse(a.to) >= c.now); };

export const wfDelegateOf = (u: User, c: WfCtx) => { const day = wfDayOf(c.now, c); const d = c.delegations.find((x) => x.fromId === u.id && x.from <= day && x.to >= day); return d ? c.users.find((x) => x.id === d.toId && x.active) : undefined; };

export const wfOverdue = (step: WfStep, startedAt: number, now: number) => now > startedAt + step.slaMin * 60_000;

/** Giá trị trường số của đề nghị tự tạo dùng cho điều kiện */
export const wfFormVals = (d: WfDef, form: Record<string, string>) => Object.fromEntries((d.form ?? []).map((f) => [f.id, f.type === 'NUMBER' || f.type === 'MONEY' ? (form[f.id] ? Number(form[f.id]) : null) : form[f.id] ?? null]));

/** Thời hạn xử lý mặc định (phút) của từng loại yêu cầu chờ duyệt */
export const HUB_SLA: Record<ApprovalKind, number> = { QUOTE: 120, CONTRACT: 480, ACTIVITY: 240, EXPENSE: 2880, PROGRAM: 1440, CLAIM: 2880, LEAD_ASSIGN: 60, STOCK: 1440, RECEIPT: 240, CASH: 1440, CONTENT: 1440, VOUCHER: 240, SALE: 120, SALE_PAY: 240, JOB_QUOTE: 240, DESIGN: 480, REQUEST: 1440, PURCHASE: 480 };

// ---------------- Chuyển từ utils.tsx ----------------

/** Quy trình đã lưu đè lên mặc định (giữ quy trình có sẵn mới thêm ở bản sau), cộng quy trình tự tạo */
export function wfMerge(saved: WfDef[]): WfDef[] {
  return [...WF_DEFAULTS.map((d) => { const s = saved.find((x) => x.key === d.key); return s ? { ...d, ...s, builtin: true, lockSteps: d.lockSteps, lockEnable: d.lockEnable, lockWho: d.lockWho, mode: d.mode, triggerText: d.triggerText, skipText: d.skipText } : d; }), ...saved.filter((x) => !WF_DEFAULTS.some((d) => d.key === x.key))];
}

/** Các bước của một yêu cầu: bỏ bước có điều kiện không khớp; vượt hạn mức bước cuối thì thêm Giám đốc */
export function wfPath(d: WfDef, s: WfSubject): WfStep[] {
  const path = d.steps.filter((st) => !st.when?.length || st.when.some((c) => wfCondOk(c, s)));
  const last = path[path.length - 1];
  if (last?.limit && (s.amount ?? 0) > last.limit && !(last.who.kind === 'ROLE' && last.who.role === 'BOD')) path.push(wfStep('over', 'Giám đốc (vượt hạn mức)', BOD_WHO, last.slaMin));
  return path.length ? path : [wfStep('bod', 'Giám đốc duyệt', BOD_WHO, 240)];
}

/** Người duyệt gốc của bước (chưa xét ủy quyền); không có ai thì Giám đốc */
export function wfBase(step: WfStep, s: WfSubject, c: WfCtx): User[] {
  const req = c.users.find((u) => u.id === s.requesterId);
  let out: User[] = [];
  if (step.who.kind === 'DEPT_HEAD') { const h = wfHeadOf(s.dept ?? req?.dept, c); out = h ? [h] : []; }
  else if (step.who.kind === 'MANAGER') { const h = wfHeadOf(req?.dept, c); out = h ? [h] : []; }
  else if (step.who.kind === 'ROLE') out = c.users.filter((u) => u.active && u.role === step.who.role);
  else if (step.who.kind === 'USER') out = c.users.filter((u) => u.active && u.id === step.who.userId);
  else { const m = c.warehouses.find((w) => w.id === s.whId)?.managerId; out = c.users.filter((u) => u.active && (u.id === m || wfHasPerm(u, 'stock.approve', c))); }
  if (step.perm && step.who.kind !== 'USER') out = out.filter((u) => wfHasPerm(u, step.perm!, c));
  if (step.userLimit && s.amount) out = out.filter((u) => u.role === 'BOD' || u.approvalLimit >= s.amount!);
  if (c.policy.noSelf) out = out.filter((u) => u.id !== s.requesterId);
  return out.length ? out : wfBods(c);
}

/** Người duyệt thực tế: người được ủy quyền thay người vắng; người nghỉ phép cả ngày thì cấp trên / Giám đốc thay */
export function wfApprovers(step: WfStep, s: WfSubject, c: WfCtx): { u: User; onBehalf?: User }[] {
  const out: { u: User; onBehalf?: User }[] = [];
  for (const u of wfBase(step, s, c)) {
    const d = wfDelegateOf(u, c);
    if (d) { out.push({ u: d, onBehalf: u }); continue; }
    if (c.policy.leaveDelegate && wfOnLeave(u, c)) {
      const h = wfHeadOf(u.dept, c);
      const alt = h && h.id !== u.id && !wfOnLeave(h, c) ? [h] : wfBods(c).filter((b) => b.id !== u.id);
      alt.forEach((a) => out.push({ u: a, onBehalf: u }));
      continue;
    }
    out.push({ u });
  }
  return out.filter((x, i) => out.findIndex((y) => y.u.id === x.u.id) === i);
}

/** Người đang đăng nhập có duyệt được bước này không (và duyệt thay ai, có phải tự duyệt, đã chuyển cấp trên chưa) */
export function wfCan(step: WfStep, s: WfSubject, c: WfCtx, startedAt: number): { ok: boolean; onBehalf?: string; self?: boolean; escalated: boolean; who: User[] } {
  const me = c.me;
  const list = wfApprovers(step, s, c);
  const escalated = c.policy.escalate && step.overdue !== 'REMIND' && wfOverdue(step, startedAt, c.now);
  const who = list.map((x) => x.u);
  if (!me) return { ok: false, escalated, who };
  const self = me.id === s.requesterId;
  if (self && c.policy.noSelf && !(me.role === 'BOD' && c.policy.soleBodSelf && wfBods(c).length === 1)) return { ok: false, escalated, who };
  const hit = list.find((x) => x.u.id === me.id);
  if (hit) return { ok: true, onBehalf: hit.onBehalf?.id, self, escalated, who };
  if (escalated && list.some((x) => x.u.dept && wfHeadOf(x.u.dept, c)?.id === me.id)) return { ok: true, self, escalated, who };
  if (me.role === 'BOD' && (c.policy.bodOverride || escalated)) return { ok: true, self, escalated, who };
  return { ok: false, escalated, who };
}
