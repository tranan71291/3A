/**
 * v64: hàng chờ duyệt của MỘT người duyệt — phần quyết định "việc nào đang chờ người này duyệt, ở bước nào", tách nguyên văn
 * từ useApprovalQueue (modules/tasks/tasks.tsx v63) thành hàm thuần. App (Trung tâm phê duyệt) và Trợ lý AI
 * (admin_ops__get_pending_approvals) cùng gọi hàm này nên hai bên không lệch nhau.
 *
 * Hàm chỉ CHỌN việc và tính bước quy trình; câu chữ hiển thị, nút duyệt / từ chối vẫn ở useApprovalQueue.
 * Thứ tự kết quả giữ đúng thứ tự cũ của hàng chờ (báo giá, hợp đồng, công tác, chi phí, quỹ MDF, claim, phân lead,
 * hàng giữ chỗ, nội dung, phiếu thu, phiếu kho, đơn bán, báo giá xưởng, bản vẽ, v66: đơn mua vượt thẩm quyền, đề nghị tự tạo).
 * Không 'use client', chỉ nhập kiểu từ ../types.
 */
import type {
  Action, Activity, Claim, Customer, GeneratedDoc, Job, JobQuote, Lead, MktContent, Program, Quote, QuoteApproval, Receipt, Role,
  SalePayment, SalesOrder, StockReservation, StockVoucher, User, VendorPO, WfCtx, WfDef, WfRun, WfStep, WfSubject, WorkOrder,
} from '../types';
import { poNoSelfIds, poTotal } from './purchase';
import { dayStart as dayStartLocal } from './format';
import { latestContracts, saleTotals } from './sales';
import { WF_DEFAULTS, wfCan, wfFormVals, wfPath } from './workflow';

/** Dữ liệu doanh nghiệp cần để dựng hàng chờ duyệt */
export interface ApprovalData {
  quotes: Quote[]; leads: Lead[]; customers: Customer[]; genDocs: GeneratedDoc[]; activities: Activity[]; users: User[];
  programs: Program[]; claims: Claim[]; reservations: StockReservation[]; contents: MktContent[]; receipts: Receipt[]; jobs: Job[];
  stockVouchers: StockVoucher[]; salesOrders: SalesOrder[]; workOrders: WorkOrder[]; wfRuns: WfRun[];
  /** v66: đơn mua (chỉ cần đơn đang chờ Ban Lãnh Đạo duyệt); bỏ trống = không có */
  pos?: VendorPO[];
}

/** Người duyệt và bộ máy quy trình (app: lấy từ useApp(); máy chủ: dựng từ dữ liệu đã lưu) */
export interface ApprovalEnv {
  me: User;
  role: Role;
  /** Bối cảnh quy trình (người dùng, phòng ban, kho, ủy quyền, chính sách, quyền); wctx.me là người duyệt */
  wctx: WfCtx;
  wfDef: (key: string) => WfDef | undefined;
  canDo: (a: Action) => boolean;
  canRelease: (r: StockReservation) => boolean;
  /** Đầu ngày làm việc của một chuỗi ngày (bản ghi cũ không có mốc gửi). Bỏ trống = giờ của máy (như app) */
  dayStart?: (s: string) => number;
  /** Đồng hồ (mili giây). Bỏ trống = Date.now */
  now?: () => number;
}

/** Bước hiện tại của một yêu cầu theo quy trình và người duyệt có duyệt được không (giống flowOf cũ trong useApprovalQueue) */
export type ApprovalFlow = {
  def: WfDef | undefined; steps: WfStep[]; idx: number; step: WfStep | undefined; at: number;
  can: { ok: boolean; escalated: boolean; who: User[]; onBehalf?: string; self?: boolean };
  key: string; refId: string; s: WfSubject;
};

/** Một việc đang chờ người duyệt; `src` cho biết nguồn (để app gắn đúng nút), `kind` là loại hiển thị của hàng chờ */
export type ApprovalCandidate =
  | { src: 'QUOTE'; kind: 'QUOTE'; key: string; refId: string; f: ApprovalFlow; q: Quote; a: QuoteApproval; l?: Lead; dept?: string }
  | { src: 'CONTRACT'; kind: 'CONTRACT'; key: string; refId: string; f: ApprovalFlow; d: GeneratedDoc; dept?: string }
  | { src: 'ACTIVITY'; kind: 'ACTIVITY'; key: string; refId: string; f: ApprovalFlow; a: Activity; owner?: User; days: number }
  | { src: 'EXPENSE'; kind: 'EXPENSE'; key: string; refId: string; f: ApprovalFlow; a: Activity; owner?: User; total: number; stage: 0 | 1 }
  | { src: 'PROGRAM'; kind: 'PROGRAM'; key: string; refId: string; f: ApprovalFlow; p: Program }
  | { src: 'CLAIM_POP'; kind: 'CLAIM'; key: string; refId: string; f: ApprovalFlow; c: Claim; prog?: Program; pendingProofs: Claim['proofs'] }
  | { src: 'CLAIM_VAT'; kind: 'CLAIM'; key: string; refId: string; f: ApprovalFlow; c: Claim; prog?: Program; invoice: NonNullable<Claim['invoice']> }
  | { src: 'LEAD_ASSIGN'; kind: 'LEAD_ASSIGN'; key: string; refId: string; l: Lead }
  | { src: 'STOCK'; kind: 'STOCK'; key: string; refId: string; r: StockReservation }
  | { src: 'CONTENT'; kind: 'CONTENT'; key: string; refId: string; f: ApprovalFlow; c: MktContent; requester?: string }
  | { src: 'RECEIPT'; kind: 'RECEIPT'; key: string; refId: string; f: ApprovalFlow; r: Receipt; job?: Job }
  | { src: 'CASH'; kind: 'CASH'; key: string; refId: string; r: Receipt; job?: Job }
  | { src: 'VOUCHER'; kind: 'VOUCHER'; key: string; refId: string; f: ApprovalFlow; v: StockVoucher; amount: number }
  | { src: 'SALE'; kind: 'SALE'; key: string; refId: string; f: ApprovalFlow; o: SalesOrder; ap: NonNullable<SalesOrder['approval']>; total: number; cust?: Customer }
  | { src: 'SALE_ISSUE'; kind: 'VOUCHER'; key: string; refId: string; f: ApprovalFlow; o: SalesOrder; total: number; cust?: Customer }
  | { src: 'SALE_PAY'; kind: 'SALE_PAY'; key: string; refId: string; f: ApprovalFlow; o: SalesOrder; p: SalePayment }
  | { src: 'JOB_QUOTE'; kind: 'JOB_QUOTE'; key: string; refId: string; f: ApprovalFlow; j: Job; q: JobQuote; ap: NonNullable<JobQuote['approval']> }
  | { src: 'DESIGN'; kind: 'DESIGN'; key: string; refId: string; f: ApprovalFlow; w: WorkOrder }
  | { src: 'REQUEST'; kind: 'REQUEST'; key: string; refId: string; f: ApprovalFlow; r: WfRun; def: WfDef }
  | { src: 'PURCHASE'; kind: 'PURCHASE'; key: string; refId: string; f: ApprovalFlow; po: VendorPO; total: number };

/**
 * Các việc đang chờ `env.me` duyệt, đúng như hàng "Chờ tôi duyệt" của Trung tâm phê duyệt.
 * Điều kiện từng nhóm chép nguyên văn từ useApprovalQueue (v63); chỉ khác chỗ lấy dữ liệu (tham số thay vì useApp()).
 */
export function approvalCandidates(data: ApprovalData, env: ApprovalEnv): ApprovalCandidate[] {
  const { quotes, leads, customers, genDocs, activities, users, programs, claims, reservations, receipts, jobs } = data;
  const { me, role, canDo, canRelease } = env;
  const dayStart = env.dayStart ?? dayStartLocal;
  const now = env.now ?? Date.now;
  const wctx = env.wctx;
  const userOf = (id?: string) => users.find((u) => u.id === id);
  const leadOf = (id?: string) => leads.find((l) => l.id === id);
  const deptOfDoc = (d: GeneratedDoc) => leadOf(d.leadId)?.dept ?? customers.find((c) => c.id === d.customerId)?.dept;
  /** Bước hiện tại của yêu cầu theo quy trình (fixed: quy trình có trạng thái nghiệp vụ riêng cho từng bước) */
  const flowOf = (key: string, refId: string, s: WfSubject, startedAt: number, fixed?: number): ApprovalFlow => {
    const def = env.wfDef(key);
    const run = fixed === undefined ? data.wfRuns.find((r) => r.key === key && r.refId === refId && r.status === 'PENDING') : undefined;
    const steps = run?.steps ?? (def ? wfPath(def, s) : []);
    const idx = fixed ?? (run ? run.decisions.filter((d) => d.decision === 'APPROVED').length : 0);
    const step = steps[Math.min(idx, steps.length - 1)];
    const at = run?.decisions[run.decisions.length - 1]?.at ?? startedAt;
    const can = step ? wfCan(step, s, wctx, at) : { ok: false, escalated: false, who: [] as User[], onBehalf: undefined as string | undefined, self: undefined as boolean | undefined };
    return { def, steps, idx, step, at, can, key, refId, s };
  };

  const out: ApprovalCandidate[] = [];

  // ---- Giá báo giá (bản đã điều chỉnh thì rời hàng chờ) ----
  for (const q of quotes) {
    const a = q.approval;
    if (!a || a.status !== 'PENDING' || q.status === 'REVISED' || q.status === 'REJECTED') continue;
    const l = leadOf(q.leadId);
    const dept = l?.dept ?? customers.find((c) => c.id === q.customerId)?.dept;
    const s: WfSubject = { requesterId: a.requestedBy, dept, amount: q.amount, vals: { gm: q.gmPct ?? null, amount: q.amount, maxDisc: Math.max(0, ...q.lines.map((x) => x.discountPct)) } };
    const f = flowOf('QUOTE', q.id, s, a.requestedAt);
    if (!f.can.ok) continue;
    out.push({ src: 'QUOTE', kind: 'QUOTE', key: `q-${q.id}`, refId: q.id, f, q, a, l, dept });
  }
  // ---- Hợp đồng ----
  for (const d of latestContracts(genDocs)) {
    if (d.status !== 'PENDING_APPROVAL') continue;
    const s: WfSubject = { requesterId: d.createdBy, dept: deptOfDoc(d), amount: d.total, vals: { amount: d.total, special: d.special.length } };
    const f = flowOf('CONTRACT', d.id, s, d.submittedAt ?? dayStart(d.createdAt));
    if (!f.can.ok) continue;
    out.push({ src: 'CONTRACT', kind: 'CONTRACT', key: `c-${d.id}`, refId: d.id, f, d, dept: deptOfDoc(d) });
  }
  // ---- Lịch công tác / nghỉ / giải trình ----
  for (const a of activities) {
    if (a.status !== 'PENDING_APPROVAL') continue;
    const owner = userOf(a.userId);
    const days = Math.max(1, Math.ceil((Date.parse(a.to) - Date.parse(a.from)) / 864e5));
    const s: WfSubject = { requesterId: a.userId, dept: owner?.dept, amount: a.cost || undefined, vals: { amount: a.cost, days } };
    const f = flowOf('ACTIVITY', a.id, s, a.submittedAt ?? dayStart(a.createdAt));
    if (!f.can.ok) continue;
    out.push({ src: 'ACTIVITY', kind: 'ACTIVITY', key: `a-${a.id}`, refId: a.id, f, a, owner, days });
  }
  // ---- Chứng từ chi phí công tác: bước 1 Trưởng phòng, bước 2 Kế toán (trạng thái nghiệp vụ riêng) ----
  for (const a of activities) {
    if (a.expenseStatus !== 'SUBMITTED' && a.expenseStatus !== 'HEAD_APPROVED') continue;
    const owner = userOf(a.userId);
    const total = (a.expenses ?? []).reduce((s, x) => s + x.amount, 0);
    const s: WfSubject = { requesterId: a.userId, dept: owner?.dept, amount: total, vals: { amount: total } };
    const stage = a.expenseStatus === 'SUBMITTED' ? 0 : 1;
    const f = flowOf('EXPENSE', a.id, s, a.expenseSubmittedAt ?? dayStart(a.to), stage);
    if (!f.can.ok) continue;
    out.push({ src: 'EXPENSE', kind: 'EXPENSE', key: `e-${a.id}`, refId: a.id, f, a, owner, total, stage });
  }
  // ---- Đề xuất chi quỹ MDF ----
  for (const p of programs) {
    if (p.status !== 'PENDING_INTERNAL') continue;
    const s: WfSubject = { requesterId: p.requestedBy, dept: p.dept, amount: p.held, vals: { amount: p.held } };
    const f = flowOf('PROGRAM', p.id, s, p.requestedAt ?? dayStart(p.start) - 14 * 864e5);
    if (!f.can.ok) continue;
    out.push({ src: 'PROGRAM', kind: 'PROGRAM', key: `p-${p.id}`, refId: p.id, f, p });
  }
  // ---- Claim: bước 1 thẩm định POP (không phải người đề xuất), bước 2 Kế toán đối soát hóa đơn ----
  for (const c of claims) {
    const pendingProofs = c.proofs.filter((x) => x.verification === 'PENDING');
    const prog = programs.find((x) => x.id === c.programId);
    const s: WfSubject = { requesterId: prog?.requestedBy, dept: c.dept, amount: c.claimed, vals: { amount: c.claimed } };
    if (!c.submitted && pendingProofs.length) {
      const f = flowOf('CLAIM', c.id, s, now() - (30 - Math.min(30, c.daysLeft)) * 864e5, 0);
      if (!f.can.ok) continue;
      out.push({ src: 'CLAIM_POP', kind: 'CLAIM', key: `pop-${c.id}`, refId: c.id, f, c, prog, pendingProofs });
    } else if (c.submitted && !c.vatCheck && c.invoice) {
      const f = flowOf('CLAIM', c.id, s, dayStart(c.invoice.date), 1);
      if (!f.can.ok) continue;
      out.push({ src: 'CLAIM_VAT', kind: 'CLAIM', key: `vat-${c.id}`, refId: c.id, f, c, prog, invoice: c.invoice });
    }
  }
  // ---- Phân lead: Trưởng phòng chỉ định Sales ----
  for (const l of leads) {
    if (l.status !== 'ROUTED' || !(role === 'BOD' || (role === 'DEPT_HEAD' && l.dept === me.dept)) || !canDo('lead.assign')) continue;
    out.push({ src: 'LEAD_ASSIGN', kind: 'LEAD_ASSIGN', key: `l-${l.id}`, refId: l.id, l });
  }
  // ---- Giải phóng hàng giữ chỗ (mở hộp quyết định) ----
  for (const r of reservations) {
    if (r.status !== 'PENDING_RELEASE' || !canRelease(r)) continue;
    out.push({ src: 'STOCK', kind: 'STOCK', key: `s-${r.id}`, refId: r.id, r });
  }
  // ---- Nội dung marketing (người viết không tự duyệt) ----
  for (const c of data.contents) {
    if (c.status !== 'REVIEW' || c.aiJob?.status === 'QUEUED' || c.aiJob?.status === 'RUNNING') continue;
    const requester = c.submittedBy ?? c.aiJob?.by ?? c.ownerId;
    const s: WfSubject = { requesterId: requester, vals: {} };
    const f = flowOf('CONTENT', c.id, s, c.submittedAt ?? c.aiJob?.at ?? c.updatedAt);
    if (!f.can.ok) continue;
    out.push({ src: 'CONTENT', kind: 'CONTENT', key: `ct-${c.id}`, refId: c.id, f, c, requester });
  }
  // ---- Phiếu thu: kế toán xác nhận tiền về; người thu nộp tiền mặt ----
  for (const r of receipts) {
    const job = jobs.find((j) => j.id === r.jobId);
    if (r.status === 'SUBMITTED') {
      const f = flowOf('RECEIPT', r.id, { requesterId: r.collectedBy, amount: r.amount, vals: { amount: r.amount } }, r.submittedAt ?? r.collectedAt, 0);
      if (!f.can.ok) continue;
      out.push({ src: 'RECEIPT', kind: 'RECEIPT', key: `rc-${r.id}`, refId: r.id, f, r, job });
    } else if (r.status === 'HOLDING' && r.collectedBy === me.id) {
      out.push({ src: 'CASH', kind: 'CASH', key: `cash-${r.id}`, refId: r.id, r, job });
    }
  }
  // ---- v48: Phiếu kho chờ duyệt ----
  for (const v of data.stockVouchers) {
    if (v.status !== 'PENDING') continue;
    const amount = v.lines.reduce((s, l) => s + l.qty * (l.price ?? 0), 0);
    const s: WfSubject = { requesterId: v.requestedBy, whId: v.whId, amount: amount || undefined, vals: { amount } };
    const f = flowOf('VOUCHER', v.id, s, v.createdAt);
    if (!f.can.ok) continue;
    out.push({ src: 'VOUCHER', kind: 'VOUCHER', key: `sv-${v.id}`, refId: v.id, f, v, amount });
  }
  // ---- v48: Đơn bán: duyệt giảm giá / vượt hạn mức nợ; yêu cầu xuất kho; tiền thu chờ xác nhận ----
  for (const o of data.salesOrders) {
    if (o.status === 'CANCELLED') continue;
    const t = saleTotals(o).grand;
    const cust = customers.find((c) => c.id === o.customerId);
    if (o.approval?.status === 'PENDING' && !o.approval.self) {
      const s: WfSubject = { requesterId: o.approval.requestedBy ?? o.by, dept: cust?.dept, amount: t, vals: { amount: t, maxDisc: Math.max(0, ...o.lines.map((l) => l.discountPct)) } };
      const f = flowOf('SALE', o.id, s, o.approval.requestedAt);
      if (f.can.ok) out.push({ src: 'SALE', kind: 'SALE', key: `so-${o.id}`, refId: o.id, f, o, ap: o.approval, total: t, cust });
    }
    if (o.status === 'PENDING' && o.issueRequest && o.approval?.status !== 'PENDING') {
      const s: WfSubject = { requesterId: o.issueRequest.by, whId: o.whId, amount: t, vals: { amount: t } };
      const f = flowOf('VOUCHER', `issue-${o.id}`, s, o.issueRequest.at);
      if (f.can.ok) out.push({ src: 'SALE_ISSUE', kind: 'VOUCHER', key: `si-${o.id}`, refId: o.id, f, o, total: t, cust });
    }
    for (const p of o.payments.filter((x) => !x.confirmed)) {
      const s: WfSubject = { requesterId: p.by, amount: p.amount, vals: { amount: p.amount } };
      const f = flowOf('SALE_PAY', p.id, s, p.at, 0);
      if (!f.can.ok) continue;
      out.push({ src: 'SALE_PAY', kind: 'SALE_PAY', key: `sp-${p.id}`, refId: p.id, f, o, p });
    }
  }
  // ---- v48: Báo giá xưởng lãi gộp thấp ----
  for (const j of jobs) {
    const q = j.quotes[j.quotes.length - 1];
    const ap = q?.approval;
    if (!q || ap?.status !== 'PENDING') continue;
    const s: WfSubject = { requesterId: ap.requestedBy, dept: j.dept, amount: q.total, vals: { gm: ap.gm ?? null, amount: q.total } };
    const f = flowOf('JOB_QUOTE', q.id, s, ap.requestedAt);
    if (!f.can.ok) continue;
    out.push({ src: 'JOB_QUOTE', kind: 'JOB_QUOTE', key: `jq-${q.id}`, refId: q.id, f, j, q, ap });
  }
  // ---- v48: Bản vẽ triển khai chờ duyệt ----
  for (const w of data.workOrders) {
    if (w.design?.status !== 'REVIEW') continue;
    const s: WfSubject = { requesterId: w.design.by, vals: {} };
    const f = flowOf('DESIGN', w.id, s, w.design.at ?? now());
    if (!f.can.ok) continue;
    out.push({ src: 'DESIGN', kind: 'DESIGN', key: `dw-${w.id}`, refId: w.id, f, w });
  }
  // ---- v66: Đơn mua vượt thẩm quyền Phòng Mua chờ Ban Lãnh Đạo ----
  // Không tự duyệt (luôn áp, không phụ thuộc chính sách noSelf): người đề xuất và người đã sửa NCC / đơn giá / dòng hàng.
  // Ngoại lệ: Giám đốc duy nhất khi bật "Giám đốc duy nhất được tự duyệt" (ghi nhật ký, đơn lưu selfLog).
  for (const po of data.pos ?? []) {
    if (po.status !== 'PENDING_BOD') continue;
    const total = poTotal(po);
    const s: WfSubject = { requesterId: po.requestedBy ?? po.createdBy, amount: total, vals: { amount: total } };
    const f = flowOf('PURCHASE', po.id, s, po.routing?.at ?? po.requestedAt ?? now());
    if (!f.can.ok) continue;
    const blocked = poNoSelfIds(po);
    const sole = me.role === 'BOD' && wctx.policy.soleBodSelf && wctx.users.filter((u) => u.active && u.role === 'BOD').length === 1;
    if (blocked.includes(me.id) && !sole) continue;
    const ff: ApprovalFlow = blocked.includes(me.id) ? { ...f, can: { ...f.can, self: true } } : { ...f, can: { ...f.can, who: f.can.who.filter((u) => !blocked.includes(u.id)) } };
    out.push({ src: 'PURCHASE', kind: 'PURCHASE', key: `pur-${po.id}`, refId: po.id, f: ff, po, total });
  }
  // ---- v48: Đề nghị tự tạo ----
  for (const r of data.wfRuns) {
    if (r.status !== 'PENDING' || WF_DEFAULTS.some((d) => d.key === r.key)) continue;
    const def = env.wfDef(r.key);
    if (!def) continue;
    const s: WfSubject = { requesterId: r.requesterId, dept: r.dept, amount: r.amount, vals: wfFormVals(def, r.form ?? {}) };
    const idx = r.decisions.filter((d) => d.decision === 'APPROVED').length;
    const step = r.steps[Math.min(idx, r.steps.length - 1)];
    if (!step) continue;
    const at = r.decisions[r.decisions.length - 1]?.at ?? r.startedAt;
    const can = wfCan(step, s, wctx, at);
    if (!can.ok) continue;
    const f: ApprovalFlow = { def, steps: r.steps, idx, step, at, can, key: r.key, refId: r.id, s };
    out.push({ src: 'REQUEST', kind: 'REQUEST', key: `wr-${r.id}`, refId: r.id, f, r, def });
  }
  return out;
}
