'use client';

import { useState } from 'react';
import { Plus, Truck, Warehouse } from 'lucide-react';
import { Pagination, usePaged } from '../../components/controls';
import { FilterBar, QuickChips } from '../../components/filters';
import { Lk, RefText, SkuLk } from '../../components/entity-link';
import { Chip, EmptyState, Field, Modal, Panel, Table, useSticky } from '../../components/ui';
import { btnGhost, btnPrimary, btnSm, fmtDate, inputCls, MOVE_LABEL, receivedReservedFor, RESERVATION_STATUS, rowCls, tdCls, tdFirst, tdLast, useApp } from '../../lib/core';
import type { PoAllocation, StockReservation } from '../../lib/types';
import { cn } from '../../lib/utils';
import { SkuPicker, useAllocName } from './purchase-orders';
import { PO_INBOUND, poStatusOf } from '../../lib/domain/supply';

// =====================================================================
//  KHO & GIỮ CHỖ: hàng giữ chỗ trong kho, xuất giao, giải phóng có xác nhận
//  v69: bỏ hàng thẻ KPI (v49) — lọc nhanh có số đếm; ô 1 dòng; không câu hướng dẫn
// =====================================================================

type ResQuick = 'ACTIVE' | 'PENDING_RELEASE' | 'DELIVERED' | 'RELEASED' | 'ALL';
const RES_QUICK: { id: ResQuick; label: string }[] = [
  { id: 'ACTIVE', label: 'Trong kho' }, { id: 'PENDING_RELEASE', label: 'Chờ giải phóng' }, { id: 'DELIVERED', label: 'Đã giao hết' }, { id: 'RELEASED', label: 'Đã trả về tồn' }, { id: 'ALL', label: 'Tất cả' },
];
const resQuickMatch = (r: StockReservation, q: ResQuick) => (q === 'ALL' ? true : q === 'ACTIVE' ? r.status === 'HELD' || r.status === 'PENDING_RELEASE' : r.status === q);

/** Chọn đích giữ chỗ: dự án đang mở / đã chốt hoặc khách hàng */
export function TargetSelect({ kind, refId, onChange }: { kind: PoAllocation['kind']; refId: string; onChange: (kind: PoAllocation['kind'], refId: string) => void }) {
  const { leads, customers } = useApp();
  const projects = leads.filter((l) => ['ACCEPTED', 'QUOTED', 'WON'].includes(l.status));
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <select className={inputCls} value={kind} onChange={(e) => onChange(e.target.value as PoAllocation['kind'], '')} aria-label="Loại đích">
        <option value="LEAD">Dự án</option>
        <option value="CUSTOMER">Khách hàng / đại lý</option>
      </select>
      <select className={cn(inputCls, 'sm:col-span-2')} value={refId} onChange={(e) => onChange(kind, e.target.value)} aria-label="Đích giữ chỗ">
        <option value="">Chọn…</option>
        {kind === 'LEAD' ? projects.map((l) => <option key={l.id} value={l.id}>{l.company}: {l.boqNote}</option>) : customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
    </div>
  );
}

export function DeliverModal({ r, onClose }: { r: StockReservation; onClose: () => void }) {
  const { deliverReservation, skus } = useApp();
  const allocName = useAllocName();
  const [qty, setQty] = useState(r.qty);
  const [note, setNote] = useState('');
  return (
    <Modal title="Xuất giao hàng giữ chỗ" onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} disabled={qty <= 0 || qty > r.qty || !note.trim()} onClick={() => { deliverReservation(r.id, qty, note.trim()); onClose(); }}><Truck className="h-4 w-4" aria-hidden />Xác nhận xuất</button></>}>
      <div className="space-y-4">
        <div className="rounded bg-[rgb(var(--raised))] p-3 text-sm">
          <p><span className="code-chip">{r.sku}</span> {skus.find((s) => s.sku === r.sku)?.name}</p>
          <p className="text-xs text-[rgb(var(--muted))]">Giữ cho {allocName(r)}, còn trong kho {r.qty.toLocaleString('vi-VN')}, đã giao {r.delivered.toLocaleString('vi-VN')}</p>
        </div>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
          <Field label="Số lượng xuất" error={qty > r.qty ? `Vượt số trong kho (${r.qty.toLocaleString('vi-VN')})` : undefined}><input className={inputCls} type="number" min={1} max={r.qty} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
          <Field label="Chứng từ xuất *"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: PXK-0012, DH18150" /></Field>
        </div>
      </div>
    </Modal>
  );
}

export function RequestReleaseModal({ r, onClose }: { r: StockReservation; onClose: () => void }) {
  const { requestRelease } = useApp();
  const allocName = useAllocName();
  const [reason, setReason] = useState('');
  return (
    <Modal title="Yêu cầu trả về tồn tự do" onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} disabled={reason.trim().length < 5} onClick={() => { requestRelease(r.id, reason.trim()); onClose(); }}>Gửi yêu cầu</button></>}>
      <p className="mb-3 text-sm text-[rgb(var(--muted))]">{r.qty.toLocaleString('vi-VN')} {r.sku} · giữ cho {allocName(r)}</p>
      <Field label="Lý do *"><textarea className={cn(inputCls, 'min-h-20')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: Khách đổi quy cách, hủy đơn…" /></Field>
    </Modal>
  );
}

export function DecideReleaseModal({ r, onClose }: { r: StockReservation; onClose: () => void }) {
  const { decideRelease, canRelease, userName, skus } = useApp();
  const allocName = useAllocName();
  const [decision, setDecision] = useState<'RELEASE' | 'TRANSFER' | 'KEEP'>('RELEASE');
  const [target, setTarget] = useState<{ kind: PoAllocation['kind']; refId: string }>({ kind: 'LEAD', refId: '' });
  const [note, setNote] = useState('');
  const allowed = canRelease(r);
  // v69: nhãn ngắn, không dòng giải thích dưới lựa chọn
  const opts: [typeof decision, string][] = [
    ['RELEASE', 'Trả về tồn tự do'],
    ['TRANSFER', 'Chuyển sang đích khác'],
    ['KEEP', 'Giữ lại (từ chối)'],
  ];
  return (
    <Modal
      title="Xác nhận giải phóng hàng giữ chỗ"
      onClose={onClose}
      footer={<><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} disabled={!allowed || (decision === 'TRANSFER' && !target.refId)} onClick={() => { decideRelease(r.id, decision, note.trim(), decision === 'TRANSFER' ? target : undefined); onClose(); }}>Xác nhận</button></>}
    >
      <div className="space-y-4">
        <div className="rounded bg-[rgb(var(--raised))] p-3 text-sm">
          <p><span className="code-chip">{r.sku}</span> {skus.find((s) => s.sku === r.sku)?.name}</p>
          <p className="text-xs text-[rgb(var(--muted))]">{r.qty.toLocaleString('vi-VN')} đang giữ cho {allocName(r)}</p>
          {r.releaseRequest && <p className="mt-1 text-xs text-[rgb(var(--accent-fg))]">{r.releaseRequest.reason}{r.releaseRequest.by ? `, đề nghị bởi ${userName(r.releaseRequest.by)}` : ''}, {fmtDate(r.releaseRequest.at)}</p>}
        </div>
        {!allowed && <p className="rounded bg-[rgb(var(--danger)/0.1)] p-3 text-sm text-[rgb(var(--danger-fg))]">Không có quyền xác nhận (Trưởng phòng phụ trách / Giám đốc)</p>}
        <fieldset className="space-y-2" disabled={!allowed}>
          {opts.map(([k, label]) => (
            <label key={k} className={cn('flex cursor-pointer items-center gap-3 rounded border px-3 py-2', decision === k ? 'border-[rgb(var(--accent))] bg-[rgb(var(--accent)/0.05)]' : 'border-[rgb(var(--line))] hover:bg-[rgb(var(--raised))]')}>
              <input type="radio" name="decision" className="accent-[rgb(var(--accent))]" checked={decision === k} onChange={() => setDecision(k)} />
              <span className="text-sm">{label}</span>
            </label>
          ))}
        </fieldset>
        {decision === 'TRANSFER' && <TargetSelect kind={target.kind} refId={target.refId} onChange={(kind, refId) => setTarget({ kind, refId })} />}
        <Field label="Ghi chú"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function ReserveFromStockModal({ onClose, preset }: { onClose: () => void; preset?: { kind: PoAllocation['kind']; refId: string } }) {
  const { skus, reserveFromStock } = useApp();
  const [sku, setSku] = useState('');
  const [target, setTarget] = useState(preset ?? { kind: 'LEAD' as PoAllocation['kind'], refId: '' });
  const [qty, setQty] = useState(0);
  const [note, setNote] = useState('');
  const k = skus.find((s) => s.sku === sku);
  const ok = !!k && qty > 0 && qty <= k.stock && !!target.refId;
  return (
    <Modal title="Giữ chỗ từ tồn tự do" onClose={onClose} footer={<><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} disabled={!ok} onClick={() => { reserveFromStock(sku, target.kind, target.refId, qty, note.trim() || 'Giữ chỗ từ tồn kho'); onClose(); }}>Giữ chỗ</button></>}>
      <div className="space-y-4">
        <Field label="Sản phẩm"><SkuPicker value={sku} onChange={setSku} exclude={skus.filter((s) => s.stock <= 0).map((s) => s.sku)} /></Field>
        {k && <p className="-mt-2 text-xs text-[rgb(var(--muted))]">Tồn tự do hiện có {k.stock.toLocaleString('vi-VN')} {k.unit}</p>}
        <TargetSelect kind={target.kind} refId={target.refId} onChange={(kind, refId) => setTarget({ kind, refId })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Số lượng"><input className={inputCls} type="number" min={1} max={k?.stock ?? 0} value={qty || ''} onChange={(e) => setQty(Number(e.target.value))} /></Field>
          <Field label="Ghi chú"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
      </div>
    </Modal>
  );
}

export function ReservationActions({ r, onDeliver, onRequest, onDecide }: { r: StockReservation; onDeliver: () => void; onRequest: () => void; onDecide: () => void }) {
  const { canDo, canRelease, setOpenConv } = useApp();
  // v67: hàng giữ cho lệnh chuyển đổi: không xuất giao / trả về lẻ, xử lý trong lệnh (hoàn thành hoặc hủy)
  if (r.kind === 'CONVERSION') {
    if (r.status !== 'HELD') return <span className="text-xs text-[rgb(var(--muted))]">—</span>;
    return <button className={cn(btnGhost, btnSm)} onClick={() => setOpenConv(r.refId)}>Mở lệnh</button>;
  }
  if (r.status === 'HELD') {
    return (
      <div className="flex flex-wrap gap-1.5">
        <button className={cn(btnPrimary, 'px-2.5 py-1 text-xs')} hidden={!canDo('stock.deliver')} disabled={r.qty <= 0} onClick={onDeliver}><Truck className="h-3.5 w-3.5" aria-hidden />Xuất giao</button>
        <button className={cn(btnGhost, btnSm)} hidden={!canDo('stock.deliver')} onClick={onRequest}>Trả về tồn</button>
      </div>
    );
  }
  if (r.status === 'PENDING_RELEASE') {
    return <button className={cn(btnGhost, btnSm, canRelease(r) && 'border-[rgb(var(--accent)/0.6)] text-[rgb(var(--accent-fg))]')} onClick={onDecide}>{canRelease(r) ? 'Xác nhận' : 'Xem yêu cầu'}</button>;
  }
  return <span className="text-xs text-[rgb(var(--muted))]">—</span>;
}

/** Hàng giữ chỗ của một dự án / khách hàng: trong kho, đang về, đã giao */
export function ReservedGoodsPanel({ kind, refId }: { kind: PoAllocation['kind']; refId: string }) {
  const { reservations, pos, skus, canDo } = useApp();
  const [deliver, setDeliver] = useState<StockReservation | null>(null);
  const [request, setRequest] = useState<StockReservation | null>(null);
  const [decide, setDecide] = useState<StockReservation | null>(null);
  const [reserve, setReserve] = useState(false);
  const mine = reservations.filter((r) => r.kind === kind && r.refId === refId && r.status !== 'RELEASED');
  // v66: chỉ PO đã đặt, chưa về đủ (đề xuất chưa duyệt, PO đã hủy / chốt thiếu không tính hàng đang về)
  const incoming = pos.filter((p) => PO_INBOUND.includes(poStatusOf(p))).flatMap((p) => p.lines.flatMap((l) => l.allocations.filter((a) => a.kind === kind && a.refId === refId).map((a) => ({ po: p, sku: l.sku, qty: a.qty - receivedReservedFor(p, l.sku, kind, refId) })))).filter((x) => x.qty > 0);
  const unit = (sku: string) => skus.find((s) => s.sku === sku)?.unit ?? '';
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Warehouse className="h-4 w-4 text-[rgb(var(--accent))]" aria-hidden />Hàng giữ chỗ</h3>
        <button className={cn(btnGhost, btnSm)} hidden={!canDo('stock.deliver')} onClick={() => setReserve(true)}><Plus className="h-3.5 w-3.5" aria-hidden />Giữ từ tồn</button>
      </div>
      {!mine.length && !incoming.length && <p className="text-sm text-[rgb(var(--muted))]">Chưa có hàng giữ chỗ.</p>}
      <ul className="space-y-2">
        {mine.map((r) => (
          <li key={r.id} className="rounded bg-[rgb(var(--raised))] px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span><span className="code-chip">{r.sku}</span> <span className="text-xs text-[rgb(var(--muted))]">trong kho</span> <b className="tabular-nums">{r.qty.toLocaleString('vi-VN')}</b> {unit(r.sku)}{r.delivered > 0 && <span className="text-xs text-[rgb(var(--success-fg))]">, đã giao {r.delivered.toLocaleString('vi-VN')}</span>}</span>
              <Chip tone={RESERVATION_STATUS[r.status].tone}>{RESERVATION_STATUS[r.status].label}</Chip>
            </div>
            <div className="mt-2"><ReservationActions r={r} onDeliver={() => setDeliver(r)} onRequest={() => setRequest(r)} onDecide={() => setDecide(r)} /></div>
          </li>
        ))}
        {incoming.map((x) => (
          <li key={x.po.id + x.sku} className="flex items-center justify-between gap-2 rounded border border-dashed border-[rgb(var(--line))] px-3 py-2 text-sm">
            <span><span className="code-chip">{x.sku}</span> <span className="text-xs text-[rgb(var(--muted))]">đang về theo {x.po.code}</span> <b className="tabular-nums">{x.qty.toLocaleString('vi-VN')}</b> {unit(x.sku)}</span>
            <Chip tone="blue">Chưa về kho</Chip>
          </li>
        ))}
      </ul>
      {deliver && <DeliverModal r={deliver} onClose={() => setDeliver(null)} />}
      {request && <RequestReleaseModal r={request} onClose={() => setRequest(null)} />}
      {decide && <DecideReleaseModal r={decide} onClose={() => setDecide(null)} />}
      {reserve && <ReserveFromStockModal preset={{ kind, refId }} onClose={() => setReserve(false)} />}
    </section>
  );
}

export function InventoryPage() {
  const { reservations, moves, skus, pos, userName, canRelease } = useApp();
  const allocName = useAllocName();
  const [q, setQ] = useSticky('InventoryPage.q', '');
  const [st, setSt] = useSticky<ResQuick>('InventoryPage.quick', 'ACTIVE');
  const [deliver, setDeliver] = useState<StockReservation | null>(null);
  const [request, setRequest] = useState<StockReservation | null>(null);
  const [decide, setDecide] = useState<StockReservation | null>(null);
  const [reserve, setReserve] = useState(false);
  const pending = reservations.filter((r) => r.status === 'PENDING_RELEASE');
  // v69: không còn hàng thẻ KPI (v49) — số đếm trên nút lọc nhanh, "Chờ giải phóng" badge đỏ
  const base = reservations.filter((r) => {
    const t = q.trim().toLowerCase();
    return !t || r.sku.toLowerCase().includes(t) || allocName(r).toLowerCase().includes(t);
  });
  const counts = Object.fromEntries(RES_QUICK.map((x) => [x.id, base.filter((r) => resQuickMatch(r, x.id)).length])) as Record<ResQuick, number>;
  const list = base.filter((r) => resQuickMatch(r, st))
    .sort((a, b) => Number(b.status === 'PENDING_RELEASE') - Number(a.status === 'PENDING_RELEASE') || b.receivedAt.localeCompare(a.receivedAt));
  const paged = usePaged(list, 12);
  const source = (r: StockReservation) => { const po = pos.find((p) => p.id === r.poId); return po ? `${po.code} ${po.shipments.find((s) => s.id === r.shipmentId)?.code ?? ''}` : 'Từ tồn tự do'; };

  return (
    <div className="space-y-4">
      {pending.length > 0 && (
        <Panel title={`Chờ xác nhận giải phóng (${pending.length})`}>
          <ul className="space-y-2">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 rounded border border-[rgb(var(--accent)/0.4)] bg-[rgb(var(--accent)/0.05)] px-3 py-2.5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 text-sm">
                  <p><span className="code-chip">{r.sku}</span> <b className="tabular-nums">{r.qty.toLocaleString('vi-VN')}</b> đang giữ cho <b>{allocName(r)}</b></p>
                  <p className="text-xs text-[rgb(var(--muted))]">{r.releaseRequest?.reason}{r.releaseRequest?.by ? `, đề nghị bởi ${userName(r.releaseRequest.by)}` : ''}{r.releaseRequest ? `, ${fmtDate(r.releaseRequest.at)}` : ''}</p>
                </div>
                <button className={cn(canRelease(r) ? btnPrimary : btnGhost, btnSm)} onClick={() => setDecide(r)}>{canRelease(r) ? 'Xác nhận' : 'Chờ TP / Giám đốc'}</button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <QuickChips items={RES_QUICK} value={st} onChange={setSt} counts={counts} red="PENDING_RELEASE" redLabel="chờ xác nhận giải phóng" label="Lọc nhanh hàng giữ chỗ" />
      <FilterBar q={q} onQ={setQ} placeholder="Tìm SKU, dự án, khách hàng…"
        actions={<button className={cn(btnPrimary, 'justify-center py-2')} onClick={() => setReserve(true)}><Plus className="h-4 w-4" aria-hidden />Giữ chỗ từ tồn</button>} />

      <Panel title={`Hàng giữ chỗ (${list.length})`}>
        <div className="space-y-2 md:hidden">
          {paged.slice.map((r) => (
            <div key={r.id} className="rounded-md border border-[rgb(var(--line))] bg-[rgb(var(--surface))] p-3">
              <div className="flex items-start justify-between gap-2"><p className="text-sm font-medium">{allocName(r)}</p><Chip tone={RESERVATION_STATUS[r.status].tone}>{RESERVATION_STATUS[r.status].label}</Chip></div>
              <p className="mt-0.5 text-xs text-[rgb(var(--muted))]"><span className="font-mono">{r.sku}</span>, trong kho {r.qty.toLocaleString('vi-VN')}, đã giao {r.delivered.toLocaleString('vi-VN')}</p>
              <div className="mt-2"><ReservationActions r={r} onDeliver={() => setDeliver(r)} onRequest={() => setRequest(r)} onDecide={() => setDecide(r)} /></div>
            </div>
          ))}
        </div>
        <div className="hidden md:block">
          {/* v69 (v49): mỗi trường 1 cột, mỗi ô 1 dòng — tách Tên hàng, Loại đích; cột thêm qua bộ chọn cột */}
          <Table stt={Math.max(0, paged.from - 1)} optional={[3, 4]} head={['SKU', 'Tên hàng', 'Giữ cho', 'Loại đích', 'Nguồn', 'Ngày nhập', <span key="q" className="block text-right">Còn trong kho</span>, <span key="d" className="block text-right">Đã giao</span>, 'Trạng thái', 'Thao tác']} minW={1000}>
            {paged.slice.map((r) => (
              <tr key={r.id} className={rowCls}>
                {/* v73: SKU mở thẻ sản phẩm; "Giữ cho" mở đúng dự án / khách hàng / lệnh chuyển đổi; "Nguồn" mở đơn mua */}
                <td className={tdFirst}><SkuLk sku={r.sku} className="code-chip" /></td>
                <td className={tdCls}><span className="block max-w-[220px] truncate">{skus.find((s) => s.sku === r.sku)?.name ?? '—'}</span></td>
                <td className={cn(tdCls, 'min-w-[160px]')}><Lk kind={r.kind === 'LEAD' ? 'lead' : r.kind === 'CONVERSION' ? 'conversion' : 'customer'} id={r.refId}>{allocName(r)}</Lk></td>
                <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}>{r.kind === 'LEAD' ? 'Dự án' : r.kind === 'CONVERSION' ? 'Chuyển đổi' : 'Khách hàng'}</td>
                <td className={cn(tdCls, 'text-xs')}>{r.poId ? <Lk kind="po" id={r.poId}>{source(r)}</Lk> : source(r)}</td>
                <td className={cn(tdCls, 'tabular-nums')}>{fmtDate(r.receivedAt)}</td>
                <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{r.qty.toLocaleString('vi-VN')}</td>
                <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums text-[rgb(var(--success-fg))]')}>{r.delivered ? r.delivered.toLocaleString('vi-VN') : '—'}</td>
                <td className={tdCls}><Chip tone={RESERVATION_STATUS[r.status].tone}>{RESERVATION_STATUS[r.status].label}</Chip></td>
                <td className={tdLast}><ReservationActions r={r} onDeliver={() => setDeliver(r)} onRequest={() => setRequest(r)} onDecide={() => setDecide(r)} /></td>
              </tr>
            ))}
          </Table>
        </div>
        {!list.length && <EmptyState text={base.length ? 'Không có hàng khớp bộ lọc' : 'Chưa có hàng giữ chỗ'} art="ledger" />}
        <Pagination paged={paged} unit="suất giữ chỗ" />
      </Panel>

      <Panel title="Lịch sử xuất nhập kho">
        <Table head={['Ngày', 'Nghiệp vụ', 'SKU', 'Số lượng', 'Đích', 'Chứng từ / ghi chú', 'Người thực hiện']} minW={900}>
          {moves.slice(0, 30).map((m) => (
            <tr key={m.id} className={rowCls}>
              <td className={cn(tdFirst, 'tabular-nums')}>{fmtDate(m.at)}</td>
              <td className={tdCls}><Chip tone={m.type === 'DELIVER' ? 'teal' : m.type === 'RELEASE' ? 'orange' : m.type === 'TRANSFER' ? 'blue' : 'muted'}>{MOVE_LABEL[m.type]}</Chip></td>
              <td className={cn(tdCls, 'font-mono text-xs')}><SkuLk sku={m.sku} /></td>
              <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{m.type === 'DELIVER' ? '-' : '+'}{m.qty.toLocaleString('vi-VN')}</td>
              <td className={tdCls}>{m.refId && m.kind ? <Lk kind={m.kind === 'LEAD' ? 'lead' : m.kind === 'CONVERSION' ? 'conversion' : 'customer'} id={m.refId}>{allocName({ kind: m.kind, refId: m.refId })}</Lk> : 'Tồn tự do'}</td>
              <td className={cn(tdCls, 'text-xs text-[rgb(var(--muted))]')}><RefText text={m.note} /></td>
              <td className={tdLast}>{m.by ? userName(m.by) : '—'}</td>
            </tr>
          ))}
        </Table>
        {!moves.length && <EmptyState text="Chưa có giao dịch kho" art="ledger" />}
      </Panel>

      {deliver && <DeliverModal r={deliver} onClose={() => setDeliver(null)} />}
      {request && <RequestReleaseModal r={request} onClose={() => setRequest(null)} />}
      {decide && <DecideReleaseModal r={decide} onClose={() => setDecide(null)} />}
      {reserve && <ReserveFromStockModal onClose={() => setReserve(false)} />}
    </div>
  );
}

