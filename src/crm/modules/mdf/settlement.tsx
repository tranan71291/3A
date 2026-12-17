'use client';

import { type ReactNode, useState } from 'react';
import { Lk } from '../../components/entity-link';
import { Chip, EmptyState, Field, Panel, Table } from '../../components/ui';
import { claimFinance, sponsorOfProgram } from '../../lib/business';
import { PO_ORDERED, poStatusOf } from '../../lib/domain/supply';
import { btnPrimary, btnSm, CASH_ACCOUNT, fmtDate, inputCls, rowCls, SURPLUS_LABEL, tdCls, tdFirst, tdLast, useApp, vnd } from '../../lib/core';
import type { CashAccount, Claim } from '../../lib/types';
import { cn } from '../../lib/utils';

// =====================================================================
//  QUYẾT TOÁN QUỸ MDF (VASSH): Hãng duyệt -> hóa đơn VAT đầu vào -> Credit Note -> cấn trừ PO; hạch toán thặng dư vào sổ quỹ
// =====================================================================

export function MdfSettlementPanel({ claim }: { claim: Claim }) {
  const { setClaims, pos, canDo, postCash, audit, notify, cashEntries, programs, sponsors } = useApp();
  const [account, setAccount] = useState<CashAccount>('BANK');
  const f = claimFinance(claim);
  const can = canDo('claim.accounting');
  const update = (p: Partial<Claim>) => setClaims((all) => all.map((c) => (c.id === claim.id ? { ...c, ...p } : c)));
  const po = pos.find((p) => p.id === claim.offsetPoId);
  const posted = cashEntries.find((e) => e.id === claim.surplusEntryId || (e.source === 'MDF_SURPLUS' && e.sourceId === claim.id));
  const surplus = f.settlement === 'LUMP_SUM' ? Math.max(0, f.mdfMargin) : 0;
  const steps: { label: string; value: ReactNode; done: boolean; note?: string }[] = [
    { label: 'Tiền Hãng duyệt', value: claim.vendorApproved != null ? vnd(claim.vendorApproved) : 'Chưa duyệt', done: claim.vendorApproved != null, note: `Claim ${vnd(claim.claimed)}` },
    { label: 'Hóa đơn VAT đầu vào', value: claim.invoice ? vnd(claim.invoice.amount) : 'Chưa có', done: !!claim.invoice, note: claim.invoice ? `${claim.invoice.serial}-${claim.invoice.number}, ${claim.vatCheck === 'MATCHED' ? 'khớp' : claim.vatCheck === 'MISMATCH' ? 'lệch' : 'chưa đối soát'}` : undefined },
    { label: 'Credit Note từ Hãng', value: claim.creditNote ? vnd(claim.creditNote.amount) : 'Chưa nhận', done: !!claim.creditNote, note: claim.creditNote ? `Số ${claim.creditNote.number}, ${fmtDate(claim.creditNote.date)}` : undefined },
    { label: 'Cấn trừ PO nhập khẩu', value: po ? po.code : claim.offset ? 'Đã cấn trừ' : 'Chưa cấn trừ', done: !!po || !!claim.offset, note: po ? `${po.vendor}, đặt ${fmtDate(po.orderDate)}` : undefined },
  ];
  const postSurplus = () => {
    if (surplus <= 0) return;
    const sourceId = claim.id;
    postCash({ kind: 'IN', account, category: 'Thặng dư quỹ MDF', amount: surplus, partner: sponsorOfProgram(claim.programId, programs, sponsors)?.name ?? 'Hãng tài trợ', ref: claim.code, note: `Thặng dư ${claim.code} (${SURPLUS_LABEL[claim.surplusAllocation ?? 'COMPANY_PROFIT'] ?? ''})`, source: 'MDF_SURPLUS', sourceId, claimId: claim.id });
    audit('MDF_SURPLUS_POST', `${claim.code}: hạch toán thặng dư ${vnd(surplus)} vào sổ quỹ`, 'WARN');
    notify(`Đã hạch toán thặng dư ${vnd(surplus)} vào sổ quỹ ${CASH_ACCOUNT[account].toLowerCase()}`, 'teal');
  };
  return (
    <section className="rounded-md border border-[rgb(var(--line))] p-4">
      <h3 className="mb-3 text-sm font-semibold">Quyết toán dòng tiền quỹ MDF</h3>
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.label} className={cn('rounded border p-2.5', s.done ? 'border-[rgb(var(--success)/0.4)] bg-[rgb(var(--success)/0.05)]' : 'border-[rgb(var(--line))] bg-[rgb(var(--raised))]')}>
            <p className="flex items-center gap-1.5 text-[11px] text-[rgb(var(--muted))]"><span className={cn('flex h-4 w-4 items-center justify-center rounded-full text-[11px] font-semibold', s.done ? 'border border-[rgb(var(--ink)/0.12)] bg-[rgb(var(--surface))] text-[rgb(var(--fg))]' : 'bg-[rgb(var(--line))] text-[rgb(var(--muted))]')}>{i + 1}</span>{s.label}</p>
            <p className="mt-1 text-sm font-semibold tabular-nums">{s.value}</p>
            {s.note && <p className="mt-0.5 text-[11px] text-[rgb(var(--muted))]">{s.note}</p>}
          </li>
        ))}
      </ol>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Credit Note cấn trừ vào PO">
          <select className={inputCls} disabled={!can || !claim.creditNote} value={claim.offsetPoId ?? ''} onChange={(e) => { update({ offsetPoId: e.target.value || undefined, offset: !!e.target.value || claim.offset }); if (e.target.value) audit('MDF_OFFSET_PO', `${claim.code}: cấn trừ vào PO ${pos.find((p) => p.id === e.target.value)?.code}`); }}>
            <option value="">{claim.creditNote ? 'Chọn PO nhập khẩu…' : 'Chờ nhận Credit Note'}</option>
            {/* v66: chỉ PO đã đặt hàng (đề xuất chưa duyệt / đã hủy không cấn trừ được); giữ PO đang chọn */}
            {pos.filter((p) => PO_ORDERED.includes(poStatusOf(p)) || p.id === claim.offsetPoId).map((p) => <option key={p.id} value={p.id}>{p.code}: {p.vendor}, {fmtDate(p.orderDate)}</option>)}
          </select>
        </Field>
        {canDo('mdf.margin') && (
          <div className="rounded bg-[rgb(var(--raised))] p-3 text-sm">
            <p className="flex justify-between"><span className="text-[rgb(var(--muted))]">Thặng dư quỹ (MDF Profit Margin)</span><b className={cn('tabular-nums', surplus ? 'text-[rgb(var(--success-fg))]' : '')}>{f.hasActual ? vnd(surplus) : 'Chưa nhập thực chi'}</b></p>
            {posted ? <p className="mt-1 text-xs text-[rgb(var(--success-fg))]">Đã hạch toán vào sổ quỹ: {posted.code}, {fmtDate(posted.date)}</p>
              : surplus > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select className={cn(inputCls, 'w-auto py-1 text-xs')} value={account} onChange={(e) => setAccount(e.target.value as CashAccount)} aria-label="Sổ quỹ">{(Object.keys(CASH_ACCOUNT) as CashAccount[]).map((a) => <option key={a} value={a}>{CASH_ACCOUNT[a]}</option>)}</select>
                  <button className={cn(btnPrimary, btnSm)} hidden={!can} disabled={!claim.creditNote} title={!claim.creditNote ? 'Hạch toán sau khi nhận Credit Note' : undefined} onClick={postSurplus}>Hạch toán vào sổ quỹ</button>
                </div>
              )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Bảng tổng hợp quyết toán MDF toàn bộ claim (báo cáo kế toán VASSH) */
export function MdfSettlementReport() {
  const { claims, pos, cashEntries, openClaim, canDo, programs, sponsors } = useApp();
  // v72: báo cáo gộp mọi hãng; doanh nghiệp có từ 2 hãng thì thêm cột Hãng
  const multi = sponsors.length > 1;
  const rows = claims.filter((c) => c.submitted || c.vendorApproved != null || c.creditNote);
  const seeMargin = canDo('mdf.margin');
  const sum = (fn: (c: Claim) => number) => rows.reduce((s, c) => s + fn(c), 0);
  const surplusOf = (c: Claim) => { const f = claimFinance(c); return f.settlement === 'LUMP_SUM' ? Math.max(0, f.mdfMargin) : 0; };
  const R = (x: ReactNode) => <span className="block text-right">{x}</span>;
  return (
    <Panel title="Đối soát quỹ MDF & thặng dư">
      {/* v71: mỗi trường 1 cột; dòng cộng chuyển xuống chân bảng (trước đây nằm trong thân bảng nên bị đánh STT và ô chọn) */}
      <Table id="mdf-settle" title="Đối soát quỹ MDF" select={false} minW={1080}
        /* v73: HĐ VAT và Giá trị CN ẩn sẵn (bật ở nút chọn cột) để bảng vừa khung 1440px; chỉ số chính của báo cáo: Mức Hãng duyệt, Thực chi, Thặng dư, Biên */
        optional={[5 + (multi ? 1 : 0), 7 + (multi ? 1 : 0) + (seeMargin ? 2 : 0)]}
        head={['Mã claim', 'Chương trình', ...(multi ? ['Hãng'] : []), 'Kiểu quyết toán', R('Mức Hãng duyệt'), R('Thực chi NCC'), R('HĐ VAT'), ...(seeMargin ? [R('Thặng dư'), R('Biên')] : []), 'Số Credit Note', R('Giá trị CN'), 'Cấn trừ PO', ...(seeMargin ? ['Sổ quỹ'] : [])]}
        foot={rows.length ? [`Cộng ${rows.length} claim`, '', ...(multi ? [''] : []), '', R(sum((c) => c.vendorApproved ?? claimFinance(c).vendorApprovedBudget).toLocaleString('vi-VN')), R(sum((c) => claimFinance(c).actualExecutionCost).toLocaleString('vi-VN')), R(sum((c) => c.invoice?.amount ?? 0).toLocaleString('vi-VN')), ...(seeMargin ? [R(sum(surplusOf).toLocaleString('vi-VN')), ''] : []), '', R(sum((c) => c.creditNote?.amount ?? 0).toLocaleString('vi-VN')), '', ...(seeMargin ? [''] : [])] : undefined}>
        {rows.map((c) => {
          const f = claimFinance(c);
          const posted = cashEntries.find((e) => e.source === 'MDF_SURPLUS' && e.sourceId === c.id);
          const approved = c.vendorApproved ?? f.vendorApprovedBudget;
          const po = pos.find((p) => p.id === c.offsetPoId);
          const surplus = surplusOf(c);
          return (
            <tr key={c.id} className={cn(rowCls, 'cursor-pointer')} onClick={() => openClaim(c.id)}>
              <td className={tdFirst}><span className="code-chip">{c.code}</span></td>
              <td className={tdCls}><span className="block max-w-[220px] truncate" title={c.programTitle}><Lk kind="program" id={c.programId}>{c.programTitle}</Lk></span></td>
              {multi &&<td className={cn(tdCls, 'whitespace-nowrap')}>{sponsorOfProgram(c.programId, programs, sponsors)?.name ?? '—'}</td>}
              <td className={cn(tdCls, 'whitespace-nowrap text-[rgb(var(--fg2))]')}>{f.settlement === 'LUMP_SUM' ? 'Khoán trọn gói' : 'Theo thực chi'}</td>
              <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{approved ? approved.toLocaleString('vi-VN') : '—'}</td>
              <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{f.hasActual ? f.actualExecutionCost.toLocaleString('vi-VN') : '—'}</td>
              <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums', c.vatCheck === 'MISMATCH' && 'text-[rgb(var(--danger-fg))]')} title={c.vatCheck === 'MISMATCH' ? 'Hóa đơn lệch' : undefined}>{c.invoice ? c.invoice.amount.toLocaleString('vi-VN') : '—'}</td>
              {seeMargin && <td className={cn(tdCls, 'whitespace-nowrap text-right font-semibold tabular-nums', surplus > 0 ? 'text-[rgb(var(--success-fg))]' : 'text-[rgb(var(--muted))]')}>{surplus > 0 ? surplus.toLocaleString('vi-VN') : '—'}</td>}
              {seeMargin && <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums text-[rgb(var(--fg2))]')}>{surplus > 0 && approved > 0 ? `${((surplus / approved) * 100).toFixed(1).replace('.', ',')}%` : '—'}</td>}
              <td className={cn(tdCls, 'whitespace-nowrap')}>{c.creditNote ? <span className="font-mono text-xs">{c.creditNote.number}</span> : <Chip tone="orange">Chờ Credit Note</Chip>}</td>
              <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{c.creditNote ? c.creditNote.amount.toLocaleString('vi-VN') : '—'}</td>
              <td className={cn(tdCls, 'whitespace-nowrap text-xs')}>{c.offset || po ? <Chip tone="teal">{po?.code ?? 'Đã cấn trừ'}</Chip> : c.creditNote ? <Chip tone="orange">Chưa cấn trừ</Chip> : <span className="text-[rgb(var(--muted))]">—</span>}</td>
              {seeMargin && <td className={cn(tdLast, 'whitespace-nowrap text-xs')}>{posted ? <Chip tone="teal">{posted.code}</Chip> : surplus > 0 ? <Chip tone="orange">Chưa hạch toán</Chip> : '—'}</td>}
            </tr>
          );
        })}
      </Table>
      {!rows.length && <EmptyState text="Chưa có claim đã nộp Hãng" art="doc" />}
    </Panel>
  );
}

