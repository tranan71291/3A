'use client';

import { useState } from 'react';
import { Banknote } from 'lucide-react';
import { Pagination, usePaged } from '../../components/controls';
import { useInRange } from '../../components/filters';
import { Chip, Code, EmptyState, Field, Modal, Panel, Table } from '../../components/ui';
import { btnGhost, btnPrimary, btnSm, CASH_ACCOUNT, COMMISSION_STATUS, compact, inputCls, jobCustName, rowCls, tdCls, tdFirst, tdLast, useApp, vnd, wonQuoteOf } from '../../lib/core';
import type { CashAccount, CommissionRow, InstallJob, Job, MfgConfig, Receipt } from '../../lib/types';
import { cn } from '../../lib/utils';
import { StagePills } from '../alux/orders';

export function commissionRows(jobs: Job[], receipts: Receipt[], installs: InstallJob[], cfg: MfgConfig): CommissionRow[] {
  return jobs.filter((j) => j.wonAt && !j.lostAt && j.contractValue).map((j) => {
    const q = wonQuoteOf(j);
    const base = q ? q.subtotal : Math.round((j.contractValue ?? 0) / (1 + j.vatPct / 100));
    const conf = receipts.filter((r) => r.jobId === j.id && r.status === 'CONFIRMED');
    const confirmed = conf.reduce((s, r) => s + r.amount, 0);
    const pctPaid = j.contractValue ? Math.min(100, (confirmed / j.contractValue) * 100) : 0;
    const crew = Array.from(new Set(installs.filter((i) => i.jobId === j.id && i.status === 'ACCEPTED').flatMap((i) => [i.leaderId, ...i.team]).filter((x): x is string => !!x)));
    const lines = j.commission?.lines ?? [
      ...(j.ownerId ? [{ userId: j.ownerId, role: 'SALES' as const, amount: Math.round((base * cfg.salesCommissionPct) / 100) }] : []),
      ...crew.map((u) => ({ userId: u, role: 'INSTALL' as const, amount: Math.round((base * cfg.installCommissionPct) / 100 / crew.length) })),
    ];
    const full = confirmed >= (j.contractValue ?? 0);
    const fullAt = full ? Math.max(...conf.map((r) => r.confirmedAt ?? 0)) : undefined;
    return { j, base: j.commission?.base ?? base, confirmed, pctPaid, status: j.commission ? 'PAID' : full ? 'READY' : 'WAIT', lines, total: lines.reduce((s, l) => s + l.amount, 0), fullAt };
  });
}

export function CommissionPanel() {
  const { jobs, setJobs, receipts, installJobs, mfgConfig, customers, userName, canDo, role, me, postCash, audit, notify, openJob, testFree, testRemove } = useApp();
  const inR = useInRange();
  const [st, setSt] = useState<'ALL' | CommissionRow['status']>('READY');
  const [pay, setPay] = useState<CommissionRow[] | null>(null);
  const [account, setAccount] = useState<CashAccount>('BANK');
  const canPay = canDo('cash.manage');
  const seeAll = canPay || role === 'BOD' || role === 'ACCOUNTANT';
  const all = commissionRows(jobs, receipts, installJobs, mfgConfig).filter((r) => seeAll || r.lines.some((l) => l.userId === me.id))
    .map((r) => (seeAll ? r : { ...r, lines: r.lines.filter((l) => l.userId === me.id), total: r.lines.filter((l) => l.userId === me.id).reduce((s, l) => s + l.amount, 0) }));
  const rows = all.filter((r) => (st === 'ALL' || r.status === st) && (r.status !== 'PAID' || inR(new Date(r.j.commission!.paidAt))));
  const paged = usePaged(rows, 20);
  const day = (t?: number) => (t ? new Date(t).toLocaleDateString('vi-VN') : '—');
  const doPay = () => {
    if (!pay) return;
    const at = Date.now();
    for (const r of pay) {
      setJobs((all2) => all2.map((j) => (j.id === r.j.id ? { ...j, commission: { paidAt: at, by: me.id, base: r.base, lines: r.lines } } : j)));
      r.lines.forEach((l) => postCash({ kind: 'OUT', account, category: 'Hoa hồng', amount: l.amount, partner: userName(l.userId), jobId: r.j.id, ref: r.j.code, note: `Hoa hồng ${l.role === 'SALES' ? 'sales / kỹ thuật' : 'lắp đặt'} đơn ${r.j.code}`, source: 'COMMISSION', sourceId: `${r.j.id}:${l.userId}:${l.role}` }));
      audit('COMMISSION_PAY', `${r.j.code}: chi hoa hồng ${vnd(r.total)} cho ${r.lines.length} người`, 'WARN');
    }
    notify(`Đã quyết toán hoa hồng ${pay.length} đơn, tự sinh ${pay.reduce((s, r) => s + r.lines.length, 0)} phiếu chi vào sổ quỹ`, 'teal');
    setPay(null);
  };
  const ready = all.filter((r) => r.status === 'READY');
  return (
    <div className="space-y-4">
      {/* v71: bỏ hàng 4 thẻ KPI — số đếm trên nút lọc, tổng tiền ở dòng cuối bảng; mỗi trường 1 cột */}
      <Panel>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <StagePills items={[{ id: 'READY' as const, label: 'Chờ chi', count: ready.length }, { id: 'WAIT' as const, label: 'Chưa đủ điều kiện', short: 'Chưa đủ ĐK', count: all.filter((r) => r.status === 'WAIT').length }, { id: 'PAID' as const, label: 'Đã chi', count: all.filter((r) => r.status === 'PAID').length }, { id: 'ALL' as const, label: 'Tất cả', count: all.length }]} value={st} onChange={(v) => { setSt(v); paged.setPage(1); }} />
          <span className="text-[12.5px] tabular-nums text-[rgb(var(--muted))]" data-commission-rate>Sales {String(mfgConfig.salesCommissionPct).replace('.', ',')}% · Lắp đặt {String(mfgConfig.installCommissionPct).replace('.', ',')}%</span>
          {canPay && ready.length > 0 && <button className={cn(btnPrimary, btnSm, 'ml-auto')} onClick={() => setPay(ready)}><Banknote className="h-3.5 w-3.5" aria-hidden />Quyết toán tất cả ({ready.length} đơn, {compact(ready.reduce((s, r) => s + r.total, 0))})</button>}
        </div>
        <Table id="commission" title="Hoa hồng" stt={Math.max(0, paged.from - 1)} select={false} minW={1180} optional={[2, 5, 10]}
          head={['Mã đơn', 'Khách hàng', 'Tên đơn', <span key="b" className="block text-right">Giá trị tính HH</span>, <span key="p" className="block text-right">Đã thu</span>, 'Ngày thu đủ', 'Người nhận', <span key="t" className="block text-right">Tổng hoa hồng</span>, 'Trạng thái', 'Ngày chi', 'Người chi', <span key="a" className="block text-right">Thao tác</span>]}
          foot={[`Cộng ${rows.length} đơn`, '', '', <span key="b" className="block text-right tabular-nums">{rows.reduce((s, r) => s + r.base, 0).toLocaleString('vi-VN')}</span>, '', '', '', <span key="t" className="block text-right font-semibold tabular-nums" data-commission-total>{rows.reduce((s, r) => s + r.total, 0).toLocaleString('vi-VN')}</span>, '', '', '', '']}>
          {paged.slice.map((r) => (
            <tr key={r.j.id} className={rowCls}>
              <td className={tdFirst}><button className="hover:underline" onClick={() => openJob(r.j.id)}><Code>{r.j.code}</Code></button></td>
              <td className={tdCls}><span className="block max-w-[220px] truncate font-medium" title={jobCustName(r.j, customers)}>{jobCustName(r.j, customers)}</span></td>
              <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}><span className="block max-w-[200px] truncate" title={r.j.title}>{r.j.title}</span></td>
              <td className={cn(tdCls, 'text-right tabular-nums')}>{r.base.toLocaleString('vi-VN')}</td>
              <td className={cn(tdCls, 'text-right tabular-nums', r.pctPaid >= 100 ? 'text-[rgb(var(--success-fg))]' : 'text-[rgb(var(--warn))]')}>{r.pctPaid.toFixed(0)}%</td>
              <td className={cn(tdCls, 'whitespace-nowrap tabular-nums text-[rgb(var(--fg2))]')}>{day(r.fullAt)}</td>
              <td className={tdCls}>{r.lines.length ? <span className="block max-w-[260px] truncate" title={r.lines.map((l) => `${userName(l.userId)} (${l.role === 'SALES' ? 'sales' : 'lắp đặt'}) ${l.amount.toLocaleString('vi-VN')}`).join('\n')}>{r.lines.map((l) => `${userName(l.userId)} ${compact(l.amount)}`).join(' · ')}</span> : <span className="text-[rgb(var(--warn))]">Chưa nghiệm thu</span>}</td>
              <td className={cn(tdCls, 'text-right font-semibold tabular-nums')}>{r.total.toLocaleString('vi-VN')}</td>
              <td className={cn(tdCls, 'whitespace-nowrap')}><Chip tone={COMMISSION_STATUS[r.status].tone}>{COMMISSION_STATUS[r.status].label}</Chip></td>
              <td className={cn(tdCls, 'whitespace-nowrap tabular-nums text-[rgb(var(--fg2))]')}>{r.status === 'PAID' ? day(r.j.commission!.paidAt) : '—'}</td>
              <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}>{r.status === 'PAID' ? userName(r.j.commission!.by) : '—'}</td>
              <td className={cn(tdLast, 'whitespace-nowrap text-right')}>
                {r.status === 'READY' && canPay && <button className={cn(btnGhost, btnSm)} onClick={() => setPay([r])}>Chi hoa hồng</button>}
                {/* v71 Chế độ thử nghiệm: Giám đốc hoàn chi (bỏ quyết toán, xóa các phiếu chi hoa hồng của đơn) */}
                {r.status === 'PAID' && testFree && <button className={cn(btnGhost, btnSm, 'text-[rgb(var(--danger-fg))]')} onClick={() => testRemove('commission', r.j.id)}>Hoàn chi (thử)</button>}
              </td>
            </tr>
          ))}
        </Table>
        {!rows.length && <EmptyState text="Không có đơn ở trạng thái này" art="box" />}
        <Pagination paged={paged} unit="đơn" />
      </Panel>
      {pay && (
        <Modal title={`Quyết toán hoa hồng ${pay.length} đơn`} onClose={() => setPay(null)} footer={<><button className={btnGhost} onClick={() => setPay(null)}>Hủy</button><button className={btnPrimary} onClick={doPay}>Xác nhận chi {vnd(pay.reduce((s, r) => s + r.total, 0))}</button></>}>
          <ul className="max-h-64 space-y-1.5 overflow-y-auto">
            {pay.map((r) => <li key={r.j.id} className="rounded bg-[rgb(var(--raised))] px-3 py-2 text-sm"><p className="flex justify-between gap-2"><b>{r.j.code}</b><span className="tabular-nums">{vnd(r.total)}</span></p><p className="text-xs text-[rgb(var(--muted))]">{r.lines.map((l) => `${userName(l.userId)} ${compact(l.amount)}`).join(', ')}</p></li>)}
          </ul>
          <Field label="Chi từ" className="mt-4"><select className={inputCls} value={account} onChange={(e) => setAccount(e.target.value as CashAccount)}>{(Object.keys(CASH_ACCOUNT) as CashAccount[]).map((a) => <option key={a} value={a}>{CASH_ACCOUNT[a]}</option>)}</select></Field>
        </Modal>
      )}
    </div>
  );
}

