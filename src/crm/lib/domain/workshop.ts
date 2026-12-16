/**
 * v63: tính toán thuần của Sản xuất & lắp đặt (ALUX) và kho vật tư, dùng chung cho app và Trợ lý AI.
 * Không 'use client', không React; chỉ import kiểu (bị xóa khi biên dịch) và các tệp domain khác.
 * Chuyển nguyên văn từ lib/workshop.tsx và core.tsx (v61). lib/workshop.tsx, core.tsx xuất lại, chỗ gọi cũ giữ nguyên.
 * Thay đổi duy nhất: jobDetailOf nhận thêm tham số định dạng (mặc định như cũ) để máy chủ in giờ theo giờ Việt Nam.
 */
import type { DesignStatus, InstallJob, InstallView, InvMove, Job, JobLine, JobLostReason, JobStage, PayTrigger, PriceItem, Receipt, Role, Tone, WoStage, WorkOrder } from '../types';
import { compact, fmtDT } from './format';

export const JOB_LOST: Record<JobLostReason, string> = { PRICE: 'Giá cao', COMPETITOR: 'Chọn đơn vị khác', POSTPONED: 'Khách hoãn công trình', NO_RESPONSE: 'Khách không phản hồi', OTHER: 'Khác' };

export const WO_STAGE: Record<WoStage, { label: string; short?: string; color: string; tone: Tone }> = {
  WAITING: { label: 'Chờ sản xuất', color: '#F6B533', tone: 'orange' },
  IN_PROGRESS: { label: 'Đang sản xuất', color: '#1F74D4', tone: 'blue' },
  DONE: { label: 'Đã hoàn thành', short: 'Hoàn thành', color: '#00B894', tone: 'teal' },
};

export const signedQty = (m: InvMove) => (m.type === 'OUT' ? -m.qty : m.qty);

/** Khối lượng tính tiền của 1 dòng: m² = rộng × cao (mm) / 1e6 × SL (áp tối thiểu / tấm), md = dài × SL, bộ / cái = SL */
export function lineMeasure(l: JobLine, minMeasure = 0) {
  if (l.unit === 'M2') return Math.round(Math.max((l.width * l.height) / 1e6, minMeasure) * l.qty * 100) / 100;
  if (l.unit === 'MD') return Math.round(Math.max(l.length, minMeasure) * l.qty * 100) / 100;
  return l.qty;
}

export const lineAmount = (l: JobLine, minMeasure = 0) => Math.round(lineMeasure(l, minMeasure) * l.unitPrice * (1 - l.discountPct / 100));

export const lineCost = (l: JobLine, minMeasure = 0) => Math.round(lineMeasure(l, minMeasure) * l.unitCost);

export function quoteTotalsOf(lines: JobLine[], vatPct: number, items: PriceItem[]) {
  const min = (l: JobLine) => items.find((p) => p.id === l.priceItemId)?.minMeasure ?? 0;
  const subtotal = lines.reduce((s, l) => s + lineAmount(l, min(l)), 0);
  const cost = lines.reduce((s, l) => s + lineCost(l, min(l)), 0);
  return { subtotal, vat: Math.round((subtotal * vatPct) / 100), total: subtotal + Math.round((subtotal * vatPct) / 100), cost };
}

export function jobMoney(job: Job, receipts: Receipt[]) {
  const mine = receipts.filter((r) => r.jobId === job.id && r.status !== 'REJECTED');
  const confirmed = mine.filter((r) => r.status === 'CONFIRMED').reduce((s, r) => s + r.amount, 0);
  const pending = mine.filter((r) => r.status !== 'CONFIRMED').reduce((s, r) => s + r.amount, 0);
  const value = job.contractValue ?? 0;
  return { value, confirmed, pending, collected: confirmed + pending, remaining: Math.max(0, value - confirmed - pending), receivable: Math.max(0, value - confirmed) };
}

export function jobStageOf(job: Job, wos: WorkOrder[], installs: InstallJob[], receipts: Receipt[]): JobStage {
  if (job.lostAt) return 'LOST';
  if (!job.wonAt) return job.quotes.length ? 'QUOTED' : 'SURVEY';
  if (installs.some((i) => i.jobId === job.id && i.status === 'ACCEPTED')) {
    const m = jobMoney(job, receipts);
    return m.confirmed >= m.value ? 'DONE' : 'WAIT_PAYMENT';
  }
  const wo = wos.find((w) => w.jobId === job.id);
  return wo?.stage === 'DONE' ? 'INSTALL' : 'PRODUCTION';
}

/** Cách in giờ / tiền trong câu trạng thái. App: mặc định (giờ trình duyệt). Máy chủ: { dt: fmtDTVN }. */
export type JobDetailFmt = { dt?: (s: string) => string; money?: (n: number) => string };

/** Trạng thái chi tiết hiển thị trong bảng (vd. "Đang sản xuất", "Đã hẹn lắp 12/10 08:00") */
export function jobDetailOf(job: Job, stage: JobStage, wos: WorkOrder[], installs: InstallJob[], receipts: Receipt[], fmt: JobDetailFmt = {}) {
  const dt = fmt.dt ?? fmtDT, money = fmt.money ?? compact;
  const wo = wos.find((w) => w.jobId === job.id);
  const ins = installs.filter((i) => i.jobId === job.id).sort((a, b) => b.from.localeCompare(a.from))[0];
  const m = jobMoney(job, receipts);
  switch (stage) {
    case 'SURVEY': return job.appointmentAt ? `Hẹn khảo sát ${dt(job.appointmentAt)}` : 'Chưa hẹn lịch khảo sát';
    case 'QUOTED': { const q = job.quotes[job.quotes.length - 1]; return `Báo giá v${q.version}: ${money(q.total)}`; }
    case 'PRODUCTION': return wo ? WO_STAGE[wo.stage].label : 'Chờ sản xuất';
    case 'INSTALL': return ins ? (ins.status === 'IN_PROGRESS' ? 'Đang lắp đặt' : `Đã hẹn lắp ${dt(ins.from)}`) : 'Sản xuất xong, chờ hẹn lắp';
    case 'WAIT_PAYMENT': return m.pending > 0 && m.remaining <= 0 ? `Chờ kế toán xác nhận ${money(m.pending)}` : `Còn phải thu ${money(m.remaining)}`;
    case 'DONE': return job.warrantyMonths ? `Bảo hành ${job.warrantyMonths} tháng` : 'Hoàn tất';
    default: return job.lostReason ? JOB_LOST[job.lostReason] : '';
  }
}

/** Số tiền phải thu tới mốc hiện tại theo lịch thanh toán */
export function dueByStage(job: Job, stage: JobStage) {
  const reached: PayTrigger[] = ['SIGN', ...(['INSTALL', 'WAIT_PAYMENT', 'DONE'].includes(stage) ? ['DELIVERY' as PayTrigger] : []), ...(['WAIT_PAYMENT', 'DONE'].includes(stage) ? ['ACCEPT' as PayTrigger] : [])];
  const pct = job.schedule.filter((s) => reached.includes(s.trigger)).reduce((s, x) => s + x.pct, 0);
  return Math.round(((job.contractValue ?? 0) * pct) / 100);
}

/** Tồn và giá bình quân của 1 vật tư đến hết ngày `until` (ISO, bỏ trống = tới nay) */
export function stockOf(itemId: string, moves: InvMove[], until?: string) {
  let qty = 0, value = 0;
  for (const m of [...moves].filter((x) => x.itemId === itemId && (!until || x.date <= until)).sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)) {
    const avg = qty > 0 ? value / qty : m.unitCost;
    if (m.type === 'IN') { qty += m.qty; value += m.qty * m.unitCost; }
    else { const d = signedQty(m); qty += d; value += d * (m.type === 'ADJUST' && d > 0 ? m.unitCost || avg : avg); }
    if (qty <= 0) { value = 0; }
  }
  return { qty: Math.round(qty * 1000) / 1000, value: Math.max(0, Math.round(value)), avg: qty > 0 ? value / qty : 0 };
}

/**
 * v64: phạm vi xem đơn xưởng (biểu thức của useJobScope trong modules/alux/orders.tsx, chuyển nguyên văn thành hàm thuần):
 * BOD / Kế toán / MKT xem hết; Trưởng phòng xem phòng mình; nhân viên xem đơn mình phụ trách hoặc đội lắp
 */
export const jobInScope = (role: Role, me: { id: string }, installJobs: InstallJob[]) => (j: Job) => role === 'BOD' || role === 'ACCOUNTANT' || role === 'MKT_LEAD' || role === 'DEPT_HEAD' || j.ownerId === me.id || j.createdBy === me.id
    || installJobs.some((i) => i.jobId === j.id && (i.leaderId === me.id || i.team.includes(me.id)));

/** v64: nhãn giai đoạn đơn xưởng (chuyển nguyên văn từ core.tsx v63) */
export const JOB_STAGE: Record<JobStage, { label: string; short: string; color: string; tone: Tone }> = {
  SURVEY: { label: 'Đang chờ khảo sát', short: 'Chờ khảo sát', color: '#8B5CF6', tone: 'blue' },
  QUOTED: { label: 'Đã báo giá, chờ chốt', short: 'Đã báo giá', color: '#1F74D4', tone: 'blue' },
  PRODUCTION: { label: 'Sản xuất', short: 'Sản xuất', color: '#F28C33', tone: 'orange' },
  INSTALL: { label: 'Lắp đặt', short: 'Lắp đặt', color: '#06B6D4', tone: 'orange' },
  WAIT_PAYMENT: { label: 'Đã nghiệm thu, chờ thu tiền', short: 'Chờ thu tiền', color: '#EF4444', tone: 'red' },
  DONE: { label: 'Hoàn tất, đang bảo hành', short: 'Hoàn tất', color: '#00B894', tone: 'teal' },
  LOST: { label: 'Trượt', short: 'Trượt', color: '#94A3B8', tone: 'muted' },
};

/** v65: trạng thái lắp đặt và bản vẽ (chuyển nguyên văn từ core.tsx v64) */
export const INSTALL_VIEW: Record<InstallView, { label: string; short?: string; tone: Tone }> = {
  WAIT: { label: 'Chờ hẹn lắp', tone: 'orange' },
  SCHEDULED: { label: 'Đã hẹn lắp', tone: 'blue' },
  IN_PROGRESS: { label: 'Đang lắp đặt', tone: 'orange' },
  WAIT_PAYMENT: { label: 'Đã nghiệm thu, chờ thu tiền', short: 'Chờ thu tiền', tone: 'red' },
  DONE: { label: 'Hoàn tất, bảo hành', short: 'Bảo hành', tone: 'teal' },
};

export const installView = (i: InstallJob, job: Job | undefined, receipts: Receipt[]): InstallView => {
  if (i.status !== 'ACCEPTED') return i.status;
  if (!job) return 'DONE';
  const m = jobMoney(job, receipts);
  return m.confirmed >= m.value ? 'DONE' : 'WAIT_PAYMENT';
};

export const DESIGN_STATUS: Record<DesignStatus, { label: string; tone: Tone; next?: string }> = {
  DRAFTING: { label: 'Đang triển khai bản vẽ', tone: 'orange', next: 'Gửi duyệt bản vẽ' },
  REVIEW: { label: 'Chờ duyệt bản vẽ', tone: 'blue', next: 'Duyệt bản vẽ' },
  APPROVED: { label: 'Bản vẽ đã duyệt', tone: 'teal' },
};
