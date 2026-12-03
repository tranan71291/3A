'use client';

import { CASH_ACCOUNT, iso, jobCustName, vnd } from './core';
import type { Activity, CashDraft, CashEntry, CashLine, CashSource, Customer, InvMove, Job, Receipt, User, WorkOrder } from './types';

/**
 * v63: lineMeasure, quoteTotalsOf, jobMoney, jobStageOf, jobDetailOf, dueByStage, stockOf chuyển nguyên văn sang
 * ./domain/workshop (tệp không 'use client', máy chủ / Trợ lý AI dùng chung). Xuất lại ở đây: chỗ gọi cũ giữ nguyên.
 */
export { dueByStage, jobDetailOf, jobMoney, jobStageOf, lineMeasure, quoteTotalsOf, stockOf } from './domain/workshop';

/** Phiếu thu quỹ tự sinh khi kế toán xác nhận tiền khách hàng */
export function receiptCash(r: Receipt, job: Job | undefined, customers: Customer[]): CashDraft {
  return {
    kind: 'IN', account: r.method === 'CASH' ? 'CASH' : 'BANK', category: 'Thu tiền khách hàng', amount: r.amount, partner: job ? jobCustName(job, customers) : undefined,
    jobId: r.jobId, ref: r.code, note: job ? `${job.code} ${job.title}` : r.note, source: 'RECEIPT', sourceId: r.id,
  };
}

/** Phiếu chi tạm ứng công tác tự sinh khi lịch công tác có tạm ứng được duyệt */
export function advanceCash(a: Activity, users: User[]): CashDraft | null {
  if (a.type !== 'TRIP' || !(a.advance && a.advance > 0)) return null;
  return {
    kind: 'OUT', account: 'CASH', category: 'Tạm ứng công tác', amount: a.advance, partner: users.find((u) => u.id === a.userId)?.name,
    ref: a.title, note: `Tạm ứng${a.location ? ` đi ${a.location}` : ''}, quyết toán khi nộp chứng từ`, source: 'ADVANCE', sourceId: a.id,
  };
}

/** Quyết toán công tác phí khi kế toán xác nhận thanh toán: trừ phần đã tạm ứng (nếu đã chi); tạm ứng thừa thì sinh phiếu thu hoàn ứng */
export function expenseCash(a: Activity, users: User[], entries: CashEntry[] = []): CashDraft {
  const total = (a.expenses ?? []).reduce((s, x) => s + x.amount, 0);
  const adv = entries.filter((e) => e.source === 'ADVANCE' && e.sourceId === a.id).reduce((s, e) => s + e.amount, 0);
  const net = total - adv;
  return {
    kind: net >= 0 ? 'OUT' : 'IN', account: 'CASH', category: net >= 0 ? (a.programId ? 'Chi phí triển khai sự kiện' : 'Công tác phí') : 'Hoàn ứng công tác', amount: Math.abs(net), partner: users.find((u) => u.id === a.userId)?.name,
    ref: a.title, note: `${(a.expenses ?? []).map((x) => x.name).join(', ')}${adv ? `. Chứng từ ${vnd(total)}, đã tạm ứng ${vnd(adv)}` : ''}`, source: 'EXPENSE', sourceId: a.id,
  };
}

/**
 * Sổ quỹ = phiếu đã lập (kể cả phiếu tự sinh khi kế toán xác nhận thu tiền / thanh toán công tác phí)
 * + phần ghi nhận từ dữ liệu cũ chưa có phiếu (phiếu thu đã xác nhận, công tác phí đã thanh toán trước bản v18).
 */
export function cashLines(entries: CashEntry[], receipts: Receipt[], jobs: Job[], customers: Customer[], activities: Activity[] = [], users: User[] = []): CashLine[] {
  const out: CashLine[] = [];
  for (const e of entries) {
    const auto = !!e.source && e.source !== 'MANUAL';
    if (e.kind === 'TRANSFER') {
      out.push({ id: `${e.id}-o`, entryId: e.id, code: e.code, date: e.date, account: e.account, kind: 'OUT', category: 'Chuyển quỹ', amount: e.amount, note: `Sang ${CASH_ACCOUNT[e.toAccount ?? 'BANK']}${e.note ? `. ${e.note}` : ''}` });
      out.push({ id: `${e.id}-i`, entryId: e.id, code: e.code, date: e.date, account: e.toAccount ?? 'BANK', kind: 'IN', category: 'Chuyển quỹ', amount: e.amount, note: `Từ ${CASH_ACCOUNT[e.account]}${e.note ? `. ${e.note}` : ''}` });
    } else out.push({ id: e.id, entryId: e.id, code: e.code, date: e.date, account: e.account, kind: e.kind, category: e.category, amount: e.amount, partner: e.partner, jobId: e.jobId, note: e.note, ref: e.ref, auto, source: e.source });
  }
  const has = (src: CashSource, id: string) => entries.some((e) => e.source === src && e.sourceId === id);
  for (const r of receipts) {
    if (r.status !== 'CONFIRMED' || !r.confirmedAt || has('RECEIPT', r.id)) continue;
    const j = jobs.find((x) => x.id === r.jobId);
    out.push({ id: `rc-${r.id}`, code: r.code, date: iso(new Date(r.confirmedAt)), account: r.method === 'CASH' ? 'CASH' : 'BANK', kind: 'IN', category: 'Thu tiền khách hàng', amount: r.amount,
      partner: j ? jobCustName(j, customers) : undefined, jobId: r.jobId, note: j ? `${j.code} ${j.title}` : r.note, ref: r.code, auto: true, source: 'RECEIPT' });
  }
  for (const a of activities) {
    if (a.expenseStatus !== 'PAID' || has('EXPENSE', a.id)) continue;
    const total = (a.expenses ?? []).reduce((s, x) => s + x.amount, 0);
    if (!total) continue;
    out.push({ id: `ex-${a.id}`, code: `CTP-${a.id.slice(-5).toUpperCase()}`, date: iso(new Date(a.expenseSubmittedAt ?? Date.parse(a.to))), account: 'CASH', kind: 'OUT', category: a.programId ? 'Chi phí triển khai sự kiện' : 'Công tác phí', amount: total,
      partner: users.find((u) => u.id === a.userId)?.name, note: a.title, auto: true, source: 'EXPENSE' });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.code.localeCompare(a.code));
}

/** Chi phí thực tế của đơn: vật tư xuất kho cho đơn / lệnh SX + phiếu chi gắn đơn */
export function jobActualCost(job: Job, moves: InvMove[], entries: CashEntry[], wos: WorkOrder[]) {
  const woIds = new Set(wos.filter((w) => w.jobId === job.id).map((w) => w.id));
  const material = moves.filter((m) => m.type === 'OUT' && (m.jobId === job.id || (m.woId && woIds.has(m.woId)))).reduce((s, m) => s + m.qty * m.unitCost, 0);
  const other = entries.filter((e) => e.kind === 'OUT' && e.jobId === job.id).reduce((s, e) => s + e.amount, 0);
  return { material: Math.round(material), other, total: Math.round(material) + other };
}

/** Nén ảnh (khảo sát, chuyển khoản, bản vẽ dạng ảnh) để lưu được trong dữ liệu */
export async function compressImage(file: File, maxSide = 1280): Promise<string> {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Không đọc được ảnh')); i.src = src; });
    const k = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  } finally { URL.revokeObjectURL(src); }
}

