'use client';

import { Check, Pencil, Plus, Trash2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { removeWithUndo } from '../../app/context';
import { Fab, RowMenu } from '../../components/controls';
import { QuickChips } from '../../components/filters';
import { Chip, EmptyState, Field, Modal, MoneyInput, Panel, SideCard, Table } from '../../components/ui';
import { btnGhost, btnPrimary, btnSm, compact, inputCls, pct, rowCls, SOURCE_LABEL, tdCls, tdFirst, tdLast, todayISO, uid, useApp } from '../../lib/core';
import type { CheckItem, Lead, MktItem, MktItemStatus, Source } from '../../lib/types';
import { cn } from '../../lib/utils';
import { parseAiJson, useAi } from '../ai/ai-core';
import { CheckList } from '../sales/quote';

// =====================================================================
//  PHÂN HỆ NGÂN SÁCH MKT (v72, nhóm Marketing): mỗi dòng là một ĐỀ XUẤT HOẠT ĐỘNG do doanh nghiệp tự chi
//  (tách khỏi quỹ MDF / CS của Hãng). Luồng: Đề xuất -> Duyệt / Từ chối -> ghi chi thực tế.
//  Không tự duyệt đề xuất của mình; ngoại lệ Giám đốc tự duyệt có ghi nhật ký.
// =====================================================================

const ST: Record<MktItemStatus, { label: string; tone: 'orange' | 'teal' | 'red' }> = {
  PROPOSED: { label: 'Chờ duyệt', tone: 'orange' },
  APPROVED: { label: 'Đã duyệt', tone: 'teal' },
  REJECTED: { label: 'Từ chối', tone: 'red' },
};
/** Dòng ngân sách cũ (trước v72) chưa có trạng thái: coi như đã duyệt */
export const mktStatusOf = (i: MktItem): MktItemStatus => i.status ?? 'APPROVED';
const R = (x: string) => <span className="block text-right">{x}</span>;

type Form = { name: string; source: Source | ''; month: string; planned: number; spent: number; note: string };

export function MktBudgetPage() {
  const { mktItems, setMktItems, canDo, notify, leads, me, role, userName, audit, range } = useApp();
  const canPropose = canDo('mkt.manage') || canDo('lead.create') || canDo('settings.edit');
  const canApprove = role === 'BOD' || canDo('settings.edit');
  const [view, setView] = useState<'ALL' | MktItemStatus>('ALL');
  const [edit, setEdit] = useState<MktItem | 'new' | null>(null);
  const [reject, setReject] = useState<MktItem | null>(null);
  const [why, setWhy] = useState('');

  // Việc chưa xong (chờ duyệt) luôn hiện bất kể kỳ; dòng đã duyệt / từ chối lọc theo tháng dự kiến nằm trong kỳ đang xem
  const inPeriod = (i: MktItem) => !i.month || (i.month >= range.from.slice(0, 7) && i.month <= range.to.slice(0, 7));
  const scope = mktItems.filter((i) => mktStatusOf(i) === 'PROPOSED' || inPeriod(i));
  const counts = { ALL: scope.length, PROPOSED: 0, APPROVED: 0, REJECTED: 0 } as Record<'ALL' | MktItemStatus, number>;
  scope.forEach((i) => { counts[mktStatusOf(i)] += 1; });
  const list = scope.filter((i) => view === 'ALL' || mktStatusOf(i) === view).sort((a, b) => Number(mktStatusOf(b) === 'PROPOSED') - Number(mktStatusOf(a) === 'PROPOSED') || (a.month ?? '').localeCompare(b.month ?? '') || a.name.localeCompare(b.name));
  // Dòng cộng ở chân bảng không tính đề xuất đã bị từ chối
  const live = list.filter((i) => mktStatusOf(i) !== 'REJECTED');
  const approved = scope.filter((i) => mktStatusOf(i) === 'APPROVED');
  const planned = approved.reduce((s, i) => s + i.planned, 0);
  const spent = approved.reduce((s, i) => s + i.spent, 0);
  const leadsOf = (i: MktItem) => (i.source ? leads.filter((l) => l.source === i.source) : []);
  const srcSet = new Set(approved.map((i) => i.source).filter(Boolean));
  const revenue = leads.filter((l) => srcSet.has(l.source) && l.status === 'WON').reduce((s, l) => s + (l.wonAmount ?? 0), 0);

  const mine = (i: MktItem) => !!me && i.proposedBy === me.id;
  /** Không tự duyệt đề xuất của mình; Giám đốc được tự duyệt, có ghi nhật ký */
  const mayDecide = (i: MktItem) => mktStatusOf(i) === 'PROPOSED' && canApprove && (!mine(i) || role === 'BOD');
  const mayEdit = (i: MktItem) => (mktStatusOf(i) === 'APPROVED' ? canApprove || canPropose : mktStatusOf(i) === 'PROPOSED' && (mine(i) || canApprove));
  const mayDelete = (i: MktItem) => (mktStatusOf(i) === 'APPROVED' ? canApprove : mine(i) || canApprove);
  const decide = (i: MktItem, status: 'APPROVED' | 'REJECTED', reason?: string) => {
    setMktItems((p) => p.map((x) => (x.id === i.id ? { ...x, status, decidedBy: me?.id, decidedAt: todayISO(), ...(reason ? { note: [x.note, `Từ chối: ${reason}`].filter(Boolean).join(' · ') } : {}) } : x)));
    audit(mine(i) ? 'MKT_BUDGET_SELF_APPROVE' : status === 'APPROVED' ? 'MKT_BUDGET_APPROVE' : 'MKT_BUDGET_REJECT', `${i.name}: ${status === 'APPROVED' ? 'duyệt' : 'từ chối'} ${compact(i.planned)}${mine(i) ? ' (Giám đốc tự duyệt đề xuất của mình)' : ''}${reason ? `, lý do: ${reason}` : ''}`, mine(i) ? 'WARN' : undefined);
    notify(status === 'APPROVED' ? `Đã duyệt ${i.name}` : `Đã từ chối ${i.name}`, status === 'APPROVED' ? 'teal' : 'orange');
  };

  return (
    <div className="grid grid-cols-1 gap-4 min-[1680px]:grid-cols-[1fr_320px]" data-mkt-budget>
      <div className="min-w-0 space-y-4">
        <div className="tb40 flex flex-col gap-2 lg:flex-row lg:items-center">
          <QuickChips label="Trạng thái đề xuất" items={[{ id: 'ALL', label: 'Tất cả' }, { id: 'PROPOSED', label: 'Chờ duyệt' }, { id: 'APPROVED', label: 'Đã duyệt' }, { id: 'REJECTED', label: 'Từ chối' }]} value={view} onChange={setView} counts={counts} red="PROPOSED" redLabel="chờ duyệt" />
          <span className="whitespace-nowrap text-xs tabular-nums text-[rgb(var(--fg2))] lg:ml-auto" data-mkt-sum>Đã duyệt <b className="font-semibold text-[rgb(var(--fg))]">{compact(planned)}</b> · Đã chi <b className="font-semibold text-[rgb(var(--fg))]">{compact(spent)}</b> ({pct(spent, planned)}){spent && revenue ? <> · ROI <b className="font-semibold text-[rgb(var(--fg))]">{(revenue / spent).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}×</b></> : null}</span>
          <button className={cn(btnPrimary, btnSm, 'max-lg:hidden')} hidden={!canPropose} onClick={() => setEdit('new')}><Plus className="h-3.5 w-3.5" aria-hidden />Đề xuất hoạt động</button>
        </div>
        <Panel>
          <Table id="mkt-budget" title="Ngân sách MKT" select={false} minW={1040} optional={[7]}
            head={['Hoạt động', 'Kênh lead', 'Tháng', 'Người đề xuất', R('Kế hoạch'), R('Đã chi'), R('% dùng'), R('CPL'), 'Trạng thái', '']}
            foot={live.length ? [`Cộng ${live.length} hoạt động${live.length < list.length ? ' (không tính từ chối)' : ''}`, '', '', '', R(live.reduce((s, i) => s + i.planned, 0).toLocaleString('vi-VN')), R(live.reduce((s, i) => s + i.spent, 0).toLocaleString('vi-VN')), '', '', '', ''] : undefined}>
            {list.map((i) => {
              const st = mktStatusOf(i);
              const n = leadsOf(i).length;
              return (
                <tr key={i.id} className={cn(rowCls, mayEdit(i) && 'cursor-pointer')} data-mkt-row={i.id} data-mkt-status={st} onClick={() => mayEdit(i) && setEdit(i)}>
                  <td className={tdFirst} title={i.note}>{i.name}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap text-[rgb(var(--fg2))]')}>{i.source ? SOURCE_LABEL[i.source] : '—'}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap tabular-nums')}>{i.month ? `${i.month.slice(5, 7)}/${i.month.slice(0, 4)}` : '—'}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap')}>{i.proposedBy ? userName(i.proposedBy) : '—'}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{i.planned.toLocaleString('vi-VN')}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{i.spent.toLocaleString('vi-VN')}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums', i.planned > 0 && i.spent > i.planned && 'font-semibold text-[rgb(var(--danger-fg))]')}>{i.planned ? `${Math.round((i.spent / i.planned) * 100)}%` : '—'}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')} title={i.source ? `${n} lead từ kênh ${SOURCE_LABEL[i.source]}` : undefined}>{n && i.spent ? compact(i.spent / n) : '—'}</td>
                  <td className={tdCls}><Chip tone={ST[st].tone}>{ST[st].label}</Chip></td>
                  <td className={cn(tdLast, 'whitespace-nowrap text-right')} onClick={(e) => e.stopPropagation()}>
                    {mayDecide(i) && <button className={cn(btnPrimary, btnSm)} data-mkt-approve={i.id} onClick={() => decide(i, 'APPROVED')}><Check className="h-3.5 w-3.5" aria-hidden />Duyệt</button>}
                    <RowMenu items={[
                      { label: 'Sửa', icon: Pencil, onClick: () => setEdit(i), disabled: !mayEdit(i) },
                      { label: 'Từ chối', icon: XCircle, onClick: () => { setWhy(''); setReject(i); }, disabled: !mayDecide(i) },
                      { label: 'Xóa', icon: Trash2, danger: true, onClick: () => removeWithUndo(setMktItems, i, notify, `Đã xóa ${i.name}`), disabled: !mayDelete(i) || (st === 'APPROVED' && i.spent > 0) },
                    ]} />
                  </td>
                </tr>
              );
            })}
          </Table>
          {!list.length && <EmptyState text="Chưa có đề xuất hoạt động" art="box" action={canPropose ? 'Đề xuất hoạt động' : undefined} onAction={canPropose ? () => setEdit('new') : undefined} />}
        </Panel>
      </div>
      <div className="min-w-0 space-y-4"><MktAllocAi items={approved} leads={leads} /></div>
      <Fab label="Đề xuất hoạt động" onClick={() => setEdit('new')} hidden={!canPropose} />
      {edit && <MktItemModal item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} canApprove={canApprove} />}
      {reject && (
        <Modal title={`Từ chối: ${reject.name}`} onClose={() => setReject(null)} footer={<><button className={btnGhost} onClick={() => setReject(null)}>Hủy</button><button className={btnPrimary} disabled={why.trim().length < 3} onClick={() => { decide(reject, 'REJECTED', why.trim()); setReject(null); }}>Từ chối</button></>}>
          <Field label="Lý do từ chối *"><input autoFocus className={inputCls} value={why} onChange={(e) => setWhy(e.target.value)} /></Field>
        </Modal>
      )}
    </div>
  );
}

function MktItemModal({ item, onClose, canApprove }: { item: MktItem | null; onClose: () => void; canApprove: boolean }) {
  const { setMktItems, notify, me, role, audit } = useApp();
  const [f, setF] = useState<Form>(item ? { name: item.name, source: item.source, month: item.month ?? '', planned: item.planned, spent: item.spent, note: item.note ?? '' } : { name: '', source: '', month: todayISO().slice(0, 7), planned: 0, spent: 0, note: '' });
  const [touched, setTouched] = useState(false);
  // Hoạt động đã duyệt: người không có quyền duyệt chỉ ghi được chi thực tế và ghi chú (đổi kế hoạch phải qua duyệt lại)
  const locked = !!item && mktStatusOf(item) === 'APPROVED' && !canApprove;
  const e = { name: f.name.trim().length < 3 ? 'Tối thiểu 3 ký tự' : '', planned: f.planned <= 0 ? 'Nhập chi phí dự kiến' : '', month: /^\d{4}-\d{2}$/.test(f.month) ? '' : 'Chọn tháng thực hiện' };
  const err = (k: keyof typeof e) => (touched ? e[k] || undefined : undefined);
  const save = () => {
    setTouched(true);
    if (Object.values(e).some(Boolean)) return;
    const base = { name: f.name.trim(), source: f.source, month: f.month, planned: f.planned, spent: f.spent, note: f.note.trim() || undefined };
    if (item) {
      setMktItems((p) => p.map((x) => (x.id === item.id ? { ...x, ...base } : x)));
      notify(`Đã lưu ${base.name}`, 'teal');
    } else {
      // Giám đốc lập thì duyệt luôn (tự duyệt có nhật ký); vai trò khác lập thành đề xuất chờ duyệt
      const self = role === 'BOD';
      setMktItems((p) => [...p, { id: uid('mk'), ...base, status: self ? 'APPROVED' : 'PROPOSED', proposedBy: me?.id, ...(self ? { decidedBy: me?.id, decidedAt: todayISO() } : {}) }]);
      if (self) audit('MKT_BUDGET_SELF_APPROVE', `${base.name}: Giám đốc lập và tự duyệt ${compact(base.planned)}`, 'WARN');
      notify(self ? `Đã thêm ${base.name}` : `Đã gửi đề xuất ${base.name}, chờ duyệt`, 'teal');
    }
    onClose();
  };
  return (
    <Modal title={item ? `Sửa: ${item.name}` : 'Đề xuất hoạt động Marketing'} onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} onClick={save}>{item ? 'Lưu' : role === 'BOD' ? 'Thêm' : 'Gửi đề xuất'}</button></>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Tên hoạt động *" error={err('name')} className="sm:col-span-2"><input autoFocus className={inputCls} disabled={locked} value={f.name} onChange={(ev) => setF({ ...f, name: ev.target.value })} /></Field>
        <Field label="Kênh lead tương ứng">
          <select className={inputCls} disabled={locked} value={f.source} onChange={(ev) => setF({ ...f, source: ev.target.value as Source | '' })}>
            <option value="">Không gắn kênh lead</option>
            {(Object.keys(SOURCE_LABEL) as Source[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
          </select>
        </Field>
        <Field label="Tháng thực hiện *" error={err('month')}><input type="month" className={inputCls} disabled={locked} value={f.month} onChange={(ev) => setF({ ...f, month: ev.target.value })} /></Field>
        <Field label="Chi phí dự kiến *" error={err('planned')}><MoneyInput value={f.planned} onChange={(n) => setF({ ...f, planned: n })} disabled={locked} /></Field>
        <Field label="Đã chi thực tế"><MoneyInput value={f.spent} onChange={(n) => setF({ ...f, spent: n })} disabled={!item || mktStatusOf(item) !== 'APPROVED'} /></Field>
        <Field label="Nội dung / mục tiêu" className="sm:col-span-2"><textarea className={cn(inputCls, 'min-h-[72px]')} value={f.note} onChange={(ev) => setF({ ...f, note: ev.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/** AI gợi ý phân bổ ngân sách kỳ tới theo CPL và tỷ lệ chốt của từng kênh (chỉ gợi ý) */
export function MktAllocAi({ items, leads }: { items: MktItem[]; leads: Lead[] }) {
  const ai = useAi('copilot');
  const { notify } = useApp();
  const [res, setRes] = useState<CheckItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const data = items.map((i) => { const ls = i.source ? leads.filter((l) => l.source === i.source) : []; const won = ls.filter((l) => l.status === 'WON'); return `${i.name}: kế hoạch ${compact(i.planned)}, đã chi ${compact(i.spent)}, ${ls.length} lead, ${won.length} đơn chốt, doanh thu ${compact(won.reduce((a, l) => a + (l.wonAmount ?? 0), 0))}`; }).join('\n');
    const r = await ai.ask({ maxTokens: 700, prompt: `Dựa trên số liệu ngân sách Marketing theo kênh dưới đây, gợi ý tối đa 4 điều chỉnh phân bổ cho kỳ tới (tăng / giảm bao nhiêu, vì sao theo CPL và tỷ lệ chốt). Chỉ dùng số liệu được cung cấp.\nTrả JSON: {"items":[{"level":"up|down|keep","title":"...","detail":"..."}]}\n${data}` });
    setBusy(false);
    if (!r.ok) return notify(r.error, 'orange');
    const d = parseAiJson<{ items?: { level: string; title: string; detail: string }[] }>(r.text);
    setRes((d?.items ?? []).slice(0, 4).map((x) => ({ tone: x.level === 'up' ? 'teal' : x.level === 'down' ? 'orange' : 'teal', title: x.title, detail: x.detail })));
  };
  if (!ai.available) return null;
  return (
    <SideCard title="Gợi ý phân bổ ngân sách" sub="dựa trên lead và đơn chốt">
      {res ? (res.length ? <CheckList items={res} /> : <p className="text-xs text-[rgb(var(--muted))]">AI không trả về gợi ý</p>) : null}
      <button type="button" className={cn(btnGhost, btnSm, res ? 'mt-3' : '')} disabled={busy || !items.length} onClick={() => void run()}>{busy ? 'Đang phân tích…' : res ? 'Phân tích lại' : 'Gợi ý bằng AI'}</button>
    </SideCard>
  );
}
