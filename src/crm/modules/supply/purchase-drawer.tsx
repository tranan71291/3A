'use client';

import { AlertTriangle, CalendarClock, Check, PackageCheck, Pencil, Send, Ship, Trash2, Undo2, XCircle } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { CommentButton } from '../../components/comments';
import { ConfirmDialog } from '../../components/crud';
import { Drawer } from '../../components/drawer';
import { Chip, Code, Field } from '../../components/ui';
import { shipmentAllocation } from '../../lib/business';
import { btnGhost, btnPrimary, btnSm, daysBetween, fmtDate, fmtDT, inputCls, iso, openAttachment, PO_PURPOSE, SHIP_MODE, SHIPMENT_STATUS, todayISO, useApp, vnd } from '../../lib/core';
import { etaAlert, isDate, PO_INBOUND, PO_STATUS, poEta, poOrderErrors, poReceiveRows, poStatusOf, poTotal, purchaseRouting, REV_FIELD } from '../../lib/domain/purchase';
import type { ConfirmState, ShipmentStatus, VendorPO } from '../../lib/types';
import { cn } from '../../lib/utils';
import { useHubItem } from '../tasks/tasks';
import { PurchaseFormModal } from './purchase-form';
import { AllocationModal, POFormModal, ShipmentModal, useAllocName } from './purchase-orders';

// =====================================================================
//  v66: BẢNG TRƯỢT CHI TIẾT ĐỀ XUẤT / PO (mở từ danh sách, hàng chờ duyệt, đơn bán, dự án)
//  - Nút theo trạng thái và quyền: người đề xuất, Phòng Mua (po.manage), Ban Lãnh Đạo (qua hàng chờ duyệt / bộ máy quy trình)
//  - Thao tác cần lý do (từ chối, hủy, trả lại, dời ngày về, chốt thiếu) nhập ngay ở chân bảng, không mở popup chồng
//  - Nhập kho từng phần ngay trong bảng: Đặt / Đã nhận / Còn thiếu / Nhận lần này
// =====================================================================

export function PoStatusChip({ po }: { po: VendorPO }) {
  const s = PO_STATUS[poStatusOf(po)];
  return <Chip tone={s.tone}>{s.label}</Chip>;
}

/** Cảnh báo ngày về: Còn ≤ 2 ngày / Về hôm nay / Trễ X ngày (chỉ PO đã đặt, chưa về đủ) */
export function PoEtaChip({ po, today }: { po: VendorPO; today: string }) {
  const a = etaAlert(po, today);
  return a ? <Chip tone={a.tone}>{a.text}</Chip> : null;
}

/** v66: PO gắn với đơn bán / dự án: trạng thái, ngày về, cảnh báo trễ (Sales, quản lý dự án theo dõi) */
export function PoLinkList({ pos, empty }: { pos: VendorPO[]; empty?: ReactNode }) {
  const { go, setOpenPo, canSee } = useApp();
  const today = todayISO();
  if (!pos.length) return <>{empty ?? null}</>;
  return (
    <ul className="divide-y divide-[rgb(var(--line))] rounded border border-[rgb(var(--line))] text-[13px]">
      {pos.map((p) => {
        const eta = poEta(p);
        return (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <Code>{p.code}</Code>
            <span className="min-w-0 max-w-[200px] truncate">{p.vendor || 'Chưa chọn NCC'}</span>
            <PoStatusChip po={p} />
            {eta && PO_INBOUND.includes(poStatusOf(p)) && <span className="font-mono text-xs tabular-nums text-[rgb(var(--fg2))]">Về {fmtDate(eta)}</span>}
            <PoEtaChip po={p} today={today} />
            {canSee('supply') && <button className={cn(btnGhost, btnSm, 'ml-auto')} onClick={() => { go('supply'); setOpenPo(p.id); }}>Xem</button>}
          </li>
        );
      })}
    </ul>
  );
}

type Mode = null | 'reject' | 'cancel' | 'recall' | 'eta' | 'close' | 'bodReturn' | 'bodReject' | 'receive';

const MODE_TEXT: Record<Exclude<Mode, null | 'receive'>, { label: string; ok: string; hint: string }> = {
  reject: { label: 'Lý do từ chối *', ok: 'Từ chối đề xuất', hint: 'Người đề xuất nhận được lý do này' },
  cancel: { label: 'Lý do hủy *', ok: 'Hủy', hint: 'Đơn hủy không xóa dữ liệu, vẫn xem lại được' },
  recall: { label: 'Lý do rút lại *', ok: 'Rút về Phòng Mua', hint: 'Đơn rời hàng chờ Ban Lãnh Đạo, sửa xong trình lại' },
  eta: { label: 'Lý do dời ngày về *', ok: 'Dời ngày về', hint: 'Ngày về gốc giữ nguyên; người đề xuất, Sales của đơn bán / dự án nhận thông báo' },
  close: { label: 'Lý do chốt thiếu hàng *', ok: 'Chốt thiếu, đóng PO', hint: 'Phần còn thiếu không về nữa, không tính đang đặt' },
  bodReturn: { label: 'Nội dung cần Phòng Mua bổ sung *', ok: 'Trả lại Phòng Mua', hint: 'Đơn quay về Phòng Mua xử lý' },
  bodReject: { label: 'Lý do từ chối *', ok: 'Từ chối đơn mua', hint: 'Đơn đóng, người đề xuất và Phòng Mua nhận lý do' },
};

export function PurchaseDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { pos, setPos, skus, me, canDo, userName, salesOrders, leads, purchaseCfg, poAction, receivePo, receiveShipment, notify, go, setOpenSale, canSee, conversionOrders, setOpenConv } = useApp();
  const hubOf = useHubItem();
  const allocName = useAllocName();
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState('');
  const [eta, setEta] = useState('');
  const [recv, setRecv] = useState<Record<string, number>>({});
  const [recvNote, setRecvNote] = useState('');
  const [form, setForm] = useState(false);
  const [legacyForm, setLegacyForm] = useState(false);
  const [shipForm, setShipForm] = useState<{ shipmentId?: string } | null>(null);
  const [allocSku, setAllocSku] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const po = pos.find((p) => p.id === id);
  if (!po || !me) return null;

  const today = todayISO();
  const st = poStatusOf(po);
  const legacy = !po.status;
  const buyer = canDo('po.manage');
  const viewCost = canDo('price.viewCost');
  const requester = po.requestedBy ?? po.createdBy;
  const isReq = requester === me.id;
  const alert = etaAlert(po, today);
  const curEta = poEta(po);
  const preOrder = st === 'PENDING_PURCHASING' || st === 'PURCHASING_REVIEW';
  const orderErrs = poOrderErrors(po);
  const route = buyer && preOrder && !orderErrs.length ? purchaseRouting(po, { cfg: purchaseCfg, pos, skus, viewCost }) : null;
  const hub = st === 'PENDING_BOD' ? hubOf('PURCHASE', po.id) : undefined;
  const so = salesOrders.find((o) => o.id === po.salesOrderId);
  const lead = leads.find((l) => l.id === po.projectId);
  const conv = po.conversionOrderId ? conversionOrders.find((c) => c.id === po.conversionOrderId) : undefined;
  const rows = poReceiveRows(po);
  const received = po.shipments.some((s) => s.status === 'RECEIVED');
  const inbound = PO_INBOUND.includes(st);
  const total = poTotal(po);
  const skuOf = (code: string) => skus.find((s) => s.sku === code);

  const act = (a: Parameters<typeof poAction>[1]) => { if (poAction(po.id, a)) { setMode(null); setText(''); } };
  const confirmMode = () => {
    const n = text.trim();
    if (mode === 'reject') return act({ type: 'REJECT', reason: n });
    if (mode === 'cancel') return act({ type: 'CANCEL', reason: n });
    if (mode === 'recall') return act({ type: 'RECALL', reason: n });
    if (mode === 'close') return act({ type: 'CLOSE_SHORT', reason: n });
    if (mode === 'eta') return act({ type: 'ETA', to: eta, reason: n });
    if (mode === 'bodReturn' || mode === 'bodReject') {
      if (n.length < 3) return notify('Nhập nội dung (tối thiểu 3 ký tự)', 'red');
      if (!hub) return notify('Đơn không còn trong hàng chờ duyệt của bạn', 'orange');
      if (mode === 'bodReturn') hub.needInfo?.(n); else hub.reject?.(n);
      setMode(null); setText('');
    }
  };
  const doReceive = () => {
    const lines = rows.map((r) => ({ sku: r.sku, qty: recv[r.sku] ?? 0 })).filter((l) => l.qty > 0);
    if (receivePo(po.id, lines, recvNote)) { setMode(null); setRecv({}); setRecvNote(''); }
  };
  const remove = () => setConfirm({
    title: 'Xóa đề xuất / PO', message: <>Xóa <b>{po.code}</b>? Dữ liệu đơn sẽ bị xóa khỏi danh sách.</>,
    blocked: received ? 'Đơn đã có hàng nhập kho, không xóa được.' : undefined,
    onConfirm: () => { setPos((all) => all.filter((x) => x.id !== po.id)); notify(`Đã xóa ${po.code}`, 'orange'); onClose(); },
  });
  const setShipStatus = (shipId: string, status: ShipmentStatus) => {
    if (status === 'RECEIVED') return receiveShipment(po.id, shipId);
    setPos((all) => all.map((p) => (p.id === po.id ? { ...p, shipments: p.shipments.map((x) => (x.id === shipId ? { ...x, status } : x)) } : p)));
    notify(`${po.code}: ${SHIPMENT_STATUS[status].label}`, 'teal');
  };

  const row = (k: string, v: ReactNode) => <div className="flex justify-between gap-3 border-b border-[rgb(var(--ink)/0.06)] py-1.5 text-sm"><dt className="shrink-0 text-[rgb(var(--muted))]">{k}</dt><dd className="min-w-0 text-right">{v}</dd></div>;
  const box = (tone: 'red' | 'orange' | 'teal' | 'muted', children: ReactNode) => (
    <div className={cn('mb-3 rounded-lg px-3 py-2.5 text-[13px]', tone === 'red' ? 'bg-[rgb(var(--danger)/0.08)] text-[rgb(var(--danger-fg))]' : tone === 'orange' ? 'bg-[rgb(var(--accent)/0.08)]' : tone === 'teal' ? 'bg-[rgb(var(--ok)/0.1)]' : 'bg-[rgb(var(--raised))] text-[rgb(var(--fg2))]')} role={tone === 'red' ? 'alert' : undefined}>{children}</div>
  );
  const B = (label: string, onClick: () => void, opts: { icon?: typeof Check; primary?: boolean; danger?: boolean; disabled?: boolean; title?: string } = {}) => (
    <button key={label} className={cn(opts.primary ? btnPrimary : btnGhost, opts.danger && 'hover:text-[rgb(var(--danger-fg))]')} disabled={opts.disabled} title={opts.title} onClick={onClick}>{opts.icon && <opts.icon className="h-4 w-4" aria-hidden />}{label}</button>
  );
  const open = (m: Mode) => { setMode(m); setText(''); if (m === 'eta') setEta(curEta ?? ''); };

  // ---- Nút ở chân theo trạng thái / quyền ----
  const buttons: ReactNode[] = [];
  if (st === 'DRAFT' && (isReq || buyer)) buttons.push(B('Xóa nháp', remove, { icon: Trash2, danger: true }), B('Sửa', () => setForm(true), { icon: Pencil }), B(buyer ? 'Gửi và xử lý' : 'Gửi Phòng Mua', () => act({ type: 'SUBMIT' }), { icon: Send, primary: true }));
  if (st === 'PENDING_PURCHASING') {
    if (isReq && !po.buyerId) buttons.push(B('Rút về nháp', () => act({ type: 'WITHDRAW' }), { icon: Undo2 }));
    if (isReq || buyer) buttons.push(B('Hủy đề xuất', () => open('cancel'), { icon: XCircle, danger: true }));
    if (buyer) buttons.push(B('Từ chối', () => open('reject'), { danger: true }), B('Sửa', () => setForm(true), { icon: Pencil }), B('Nhận xử lý', () => act({ type: 'TAKE' }), { icon: Check, primary: true }));
  }
  if (st === 'PURCHASING_REVIEW') {
    if (isReq || buyer) buttons.push(B('Hủy', () => open('cancel'), { icon: XCircle, danger: true }));
    if (buyer) {
      buttons.push(B('Từ chối', () => open('reject'), { danger: true }), B('Sửa', () => setForm(true), { icon: Pencil }));
      if (orderErrs.length) buttons.push(B('Duyệt & Đặt hàng ngay', () => undefined, { primary: true, disabled: true, title: `Cần bổ sung: ${orderErrs.join('; ')}` }));
      else if (route?.ok) buttons.push(B('Duyệt & Đặt hàng ngay', () => act({ type: 'APPROVE' }), { icon: Check, primary: true }));
      else buttons.push(B('Trình Ban Lãnh Đạo duyệt', () => act({ type: 'SUBMIT_BOD' }), { icon: Send, primary: true }));
    }
  }
  if (st === 'PENDING_BOD') {
    if ((isReq || buyer) && !hub) buttons.push(B('Hủy', () => open('cancel'), { icon: XCircle, danger: true }));
    if (buyer && !hub) buttons.push(B('Rút lại', () => open('recall'), { icon: Undo2 }));
    if (hub) buttons.push(B('Từ chối', () => open('bodReject'), { danger: true }), ...(hub.needInfo ? [B('Trả lại Phòng Mua', () => open('bodReturn'), { icon: Undo2 })] : []), B('Duyệt & đặt hàng', () => hub.approve?.(), { icon: Check, primary: true }));
  }
  if (inbound && buyer) {
    if (legacy) buttons.push(B('Sửa PO', () => setLegacyForm(true), { icon: Pencil }));
    if (st === 'APPROVED_ORDERED' && !received) buttons.push(B('Hủy PO', () => open('cancel'), { icon: XCircle, danger: true }));
    if (st === 'PARTIAL_RECEIVED' && !legacy) buttons.push(B('Chốt thiếu hàng', () => open('close')));
    buttons.push(B('Dời ngày về', () => open('eta'), { icon: CalendarClock }), B('Thêm đợt hàng', () => setShipForm({}), { icon: Ship }), B('Nhập kho', () => { setMode('receive'); setRecv(Object.fromEntries(rows.map((r) => [r.sku, r.unscheduled]))); }, { icon: PackageCheck, primary: true }));
  }
  if (legacy && st === 'CANCELLED' && buyer) buttons.push(B('Mở lại PO', () => { setPos((all) => all.map((x) => (x.id === po.id ? { ...x, cancelled: false } : x))); notify(`Đã mở lại ${po.code}`, 'teal'); }));
  // PO cũ: chỉ Phòng Mua xóa (như trước); đề xuất v66 đã hủy / từ chối: người đề xuất hoặc Phòng Mua (máy chủ po_guard cùng luật)
  if ((st === 'CANCELLED' || st === 'REJECTED') && (buyer || (isReq && !legacy)) && !received) buttons.push(B('Xóa', remove, { icon: Trash2, danger: true }));
  if (legacy && st === 'APPROVED_ORDERED' && buyer && !received) buttons.push(B('Xóa PO', remove, { icon: Trash2, danger: true }));

  const reasonMode = mode && mode !== 'receive' ? MODE_TEXT[mode] : null;
  const footer = reasonMode ? (
    <div className="w-full space-y-2">
      {mode === 'eta' && <Field label="Ngày về mới *" hint={curEta ? `Hiện tại ${fmtDate(curEta)}${po.etaOriginal && po.etaOriginal !== curEta ? `, gốc ${fmtDate(po.etaOriginal)}` : ''}` : undefined}><input className={inputCls} type="date" value={eta} onChange={(e) => setEta(e.target.value)} /></Field>}
      <Field label={reasonMode.label} hint={reasonMode.hint}><textarea className={cn(inputCls, 'min-h-16')} value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
      <div className="flex flex-wrap justify-end gap-2">
        <button className={btnGhost} onClick={() => setMode(null)}>Quay lại</button>
        <button className={btnPrimary} disabled={text.trim().length < 3 || (mode === 'eta' && !isDate(eta))} onClick={confirmMode}>{reasonMode.ok}</button>
      </div>
    </div>
  ) : mode === 'receive' ? (
    <div className="flex w-full flex-wrap justify-end gap-2">
      <button className={btnGhost} onClick={() => setMode(null)}>Quay lại</button>
      <button className={btnPrimary} onClick={doReceive}><PackageCheck className="h-4 w-4" aria-hidden />Xác nhận nhập kho</button>
    </div>
  ) : buttons.length ? <div className="flex w-full flex-wrap justify-end gap-2">{buttons}</div> : undefined;

  return (
    <>
      <Drawer
        size="lg"
        title={po.vendor || 'Chưa chọn nhà cung cấp'}
        eyebrow={`${po.code} · đề xuất bởi ${userName(requester) || '—'}`}
        badge={<span className="flex flex-wrap gap-1.5"><PoStatusChip po={po} /><PoEtaChip po={po} today={today} /></span>}
        onClose={onClose}
        actions={<CommentButton entity="po" entityId={po.id} title={`${po.code} · ${po.vendor}`} module="supply" />}
        footer={footer}
      >
        {/* ---- Thông báo theo trạng thái ---- */}
        {alert?.level === 'OVERDUE' && box('red', <p className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /><b>{alert.text}</b> so với ngày về {fmtDate(alert.eta)}. {buyer ? 'Liên hệ NCC, dời ngày về hoặc nhập kho phần đã nhận.' : 'Phòng Mua đang theo dõi với NCC.'}</p>)}
        {st === 'PENDING_BOD' && box('orange', <>
          <p className="font-semibold">Chờ Ban Lãnh Đạo duyệt{po.routing ? ` · trình bởi ${userName(po.routing.by)}, ${fmtDT(new Date(po.routing.at).toISOString())}` : ''}</p>
          {po.routing && <ul className="mt-1 list-disc pl-5">{po.routing.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          {hub?.flagged && <p className="mt-1 text-[12.5px]">{hub.flagged}</p>}
        </>)}
        {st === 'PURCHASING_REVIEW' && po.returnReason && box('orange', <p><b>Trả lại:</b> {po.returnReason}</p>)}
        {st === 'REJECTED' && box('red', <p><b>Từ chối{po.rejectedBy ? ` bởi ${userName(po.rejectedBy)}` : ''}:</b> {po.rejectReason}</p>)}
        {st === 'CANCELLED' && (po.cancelReason || legacy) && box('muted', <p><b>Đã hủy{po.cancelledBy ? ` bởi ${userName(po.cancelledBy)}` : ''}</b>{po.cancelReason ? `: ${po.cancelReason}` : ''}</p>)}
        {po.closedShortReason && box('muted', <p><b>Chốt thiếu hàng:</b> {po.closedShortReason}</p>)}
        {po.selfLog && box('muted', <p>Giám đốc duy nhất tự duyệt đơn này (đã ghi nhật ký bảo mật).</p>)}
        {buyer && preOrder && (orderErrs.length ? box('muted', <p><b>Cần bổ sung trước khi đặt hàng:</b> {orderErrs.join('; ')}. Bấm "Sửa".</p>) : route && (route.ok
          ? box('teal', <p><b>Trong thẩm quyền Phòng Mua</b> ({vnd(route.total)}). Bấm "Duyệt & Đặt hàng ngay".</p>)
          : box('orange', <><p className="font-semibold">Vượt thẩm quyền Phòng Mua, cần trình Ban Lãnh Đạo:</p><ul className="mt-1 list-disc pl-5">{route.reasons.map((r) => <li key={r.code + (r.sku ?? '')}>{r.text}</li>)}</ul></>)))}

        {/* ---- Thông tin ---- */}
        <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {row('Người đề xuất', userName(requester) || '—')}
          {row('Ngày đề xuất', po.requestedAt ? fmtDate(iso(new Date(po.requestedAt))) : fmtDate(po.orderDate))}
          {row('Ngày cần hàng', po.neededBy ? fmtDate(po.neededBy) : '—')}
          {row('Phòng Mua phụ trách', po.buyerId ? userName(po.buyerId) : '—')}
          {row('Đơn bán', so ? <button className="text-[rgb(var(--secondary-fg))] hover:underline" onClick={() => { go('sales'); setOpenSale(so.id); }} disabled={!canSee('sales')}>{so.code}: {so.customer}</button> : '—')}
          {row('Dự án', lead ? `${lead.code}: ${lead.company}` : '—')}
          {/* v67: vật tư cho lệnh chuyển đổi: hàng về được giữ ngay cho lệnh */}
          {conv && row('Lệnh chuyển đổi', <button className="text-[rgb(var(--secondary-fg))] hover:underline" onClick={() => { onClose(); setOpenConv(conv.id); }}>{conv.code}: {conv.sourceSku} → {conv.targetSku}</button>)}
          {row('Mục đích', PO_PURPOSE[po.purpose])}
          {row('Giá trị', <span className="font-medium tabular-nums">{total ? vnd(total) : 'chưa có đơn giá'}</span>)}
          {row('Điều khoản thanh toán', po.paymentTerms || '—')}
          {row('Tạm ứng', po.advancePct ? `${po.advancePct}%` : '—')}
          {row('Ngày đặt hàng', inbound || st === 'COMPLETED' ? fmtDate(po.orderDate) : '—')}
          {row('Ngày về gốc', po.etaOriginal ? fmtDate(po.etaOriginal) : legacy ? fmtDate(po.expectedDate) : '—')}
          {row('Ngày về hiện tại', curEta ? <span className={cn('tabular-nums', alert?.level === 'OVERDUE' && 'font-semibold text-[rgb(var(--danger-fg))]')}>{fmtDate(curEta)}</span> : '—')}
          {row('Người duyệt', po.approvedBy ? `${userName(po.approvedBy)}${po.approvedAt ? `, ${fmtDT(new Date(po.approvedAt).toISOString())}` : ''}` : '—')}
          {po.note && <div className="sm:col-span-2">{row('Ghi chú', po.note)}</div>}
        </dl>

        {/* ---- Dòng hàng ---- */}
        <section className="mt-5">
          <h3 className="mb-2 text-sm font-semibold">Mặt hàng ({po.lines.length})</h3>
          <div className="overflow-x-auto">
            <table className="dt w-full min-w-[640px] text-[13px]">
              <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left">
                <th className="py-1.5 pr-2 font-medium">Mã SKU</th><th className="px-2 font-medium">Tên hàng</th><th className="px-2 text-right font-medium">Đặt</th><th className="px-2 text-right font-medium">Đã nhận</th><th className="px-2 text-right font-medium">Còn thiếu</th><th className="px-2 text-right font-medium">Đơn giá</th><th className="pl-2 text-right font-medium">Thành tiền</th>
                {mode === 'receive' && <th className="pl-3 text-right font-medium">Nhận lần này</th>}
              </tr></thead>
              <tbody>
                {po.lines.map((l) => {
                  const r = rows.find((x) => x.sku === l.sku)!;
                  return (
                    <tr key={l.sku} className="border-b border-[rgb(var(--ink)/0.05)]">
                      <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-xs">{l.sku}</td>
                      <td className="px-2"><span className="block max-w-[220px] truncate" title={skuOf(l.sku)?.name}>{skuOf(l.sku)?.name ?? 'SKU đã xóa'}</span></td>
                      <td className="px-2 text-right tabular-nums">{r.ordered.toLocaleString('vi-VN')}</td>
                      <td className="px-2 text-right tabular-nums">{r.received.toLocaleString('vi-VN')}</td>
                      <td className={cn('px-2 text-right tabular-nums', r.remaining > 0 && inbound && 'text-[rgb(var(--accent-fg))]')}>{r.remaining.toLocaleString('vi-VN')}</td>
                      <td className="px-2 text-right tabular-nums">{l.unitPrice ? l.unitPrice.toLocaleString('vi-VN') : '—'}</td>
                      <td className="pl-2 text-right tabular-nums">{l.unitPrice ? (l.qty * l.unitPrice).toLocaleString('vi-VN') : '—'}</td>
                      {mode === 'receive' && <td className="pl-3 text-right"><input className={cn(inputCls, 'ml-auto w-24 py-1 text-right text-xs tabular-nums')} type="number" min={0} max={r.unscheduled} value={recv[l.sku] ?? 0} onChange={(e) => setRecv((m) => ({ ...m, [l.sku]: Number(e.target.value) }))} aria-label={`Nhận lần này ${l.sku}`} /></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {mode === 'receive' && (
            <div className="mt-3 space-y-2">
              <Field label="Số phiếu giao hàng / hóa đơn NCC (nếu có)"><input className={inputCls} value={recvNote} onChange={(e) => setRecvNote(e.target.value)} /></Field>
              <p className="text-xs text-[rgb(var(--muted))]">Nhận tối đa phần chưa có đợt hàng về; phần đã lên đợt (dưới đây) nhập ở chính đợt đó. Nhập kho cộng tồn tự do / giữ chỗ như trước, không sinh bút toán.</p>
            </div>
          )}
          {inbound && buyer && po.lines.some((l) => l.allocations.length) && (
            <ul className="mt-2 space-y-1 text-xs text-[rgb(var(--muted))]">
              {po.lines.filter((l) => l.allocations.length).map((l) => <li key={l.sku}><span className="font-mono">{l.sku}</span> giữ chỗ: {l.allocations.map((a) => `${allocName(a)} ${a.qty.toLocaleString('vi-VN')}`).join('; ')} <button className="ml-1 text-[rgb(var(--secondary-fg))] hover:underline" onClick={() => setAllocSku(l.sku)}>Phân bổ</button></li>)}
            </ul>
          )}
        </section>

        {/* ---- Đợt hàng về ---- */}
        {(inbound || po.shipments.length > 0) && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold">Đợt hàng về ({po.shipments.length})</h3>
            {po.shipments.length ? (
              <div className="space-y-2">
                {[...po.shipments].sort((a, b) => a.eta.localeCompare(b.eta)).map((s) => {
                  const M = SHIP_MODE[s.mode];
                  const late = s.status !== 'RECEIVED' && s.eta < today;
                  const left = daysBetween(today, s.eta);
                  const next: ShipmentStatus | null = s.status === 'PLANNED' ? 'IN_TRANSIT' : s.status === 'IN_TRANSIT' ? 'ARRIVED' : s.status === 'ARRIVED' ? 'RECEIVED' : null;
                  return (
                    <div key={s.id} className={cn('rounded-md border p-3', late ? 'border-[rgb(var(--danger)/0.5)] bg-[rgb(var(--danger)/0.05)]' : 'border-[rgb(var(--line))]')}>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
                        <span className="font-medium">{s.code}</span>
                        <span className="flex items-center gap-1.5 text-xs text-[rgb(var(--muted))]"><M.icon className="h-3.5 w-3.5" aria-hidden />{M.label}</span>
                        {s.docNo && <span className="font-mono text-xs text-[rgb(var(--muted))]">{s.docNo}</span>}
                        <span className="text-xs text-[rgb(var(--muted))]">ETA <b className={cn('tabular-nums', late ? 'text-[rgb(var(--danger-fg))]' : 'text-[rgb(var(--fg))]')}>{fmtDate(s.eta)}</b>{s.status !== 'RECEIVED' && <span className={late ? 'text-[rgb(var(--danger-fg))]' : ''}> ({late ? `trễ ${-left} ngày` : left === 0 ? 'hôm nay' : `còn ${left} ngày`})</span>}{s.receivedAt && `, nhập kho ${fmtDate(s.receivedAt)}`}</span>
                        <Chip tone={late ? 'red' : SHIPMENT_STATUS[s.status].tone}>{late ? 'Trễ ETA' : SHIPMENT_STATUS[s.status].label}</Chip>
                        {buyer && inbound && (
                          <span className="ml-auto flex gap-1.5">
                            {next && <button className={cn(next === 'RECEIVED' ? btnPrimary : btnGhost, btnSm)} onClick={() => setShipStatus(s.id, next)}>{next === 'IN_TRANSIT' ? 'Đã xuất hàng' : next === 'ARRIVED' ? 'Đã cập cảng' : 'Nhập kho'}</button>}
                            <button className={cn(btnGhost, 'p-1.5')} onClick={() => setShipForm({ shipmentId: s.id })} aria-label={`Sửa ${s.code}`}><Pencil className="h-3.5 w-3.5" /></button>
                            <button className={cn(btnGhost, 'p-1.5 hover:text-[rgb(var(--danger-fg))]')} disabled={s.status === 'RECEIVED'} onClick={() => setConfirm({ title: 'Xóa đợt hàng', message: <>Xóa {s.code} của {po.code}?</>, onConfirm: () => setPos((all) => all.map((p) => (p.id === po.id ? { ...p, shipments: p.shipments.filter((y) => y.id !== s.id) } : p))) })} aria-label={`Xóa ${s.code}`}><Trash2 className="h-3.5 w-3.5" /></button>
                          </span>
                        )}
                      </div>
                      <ul className="mt-2 grid grid-cols-1 gap-1.5 md:grid-cols-2">
                        {s.lines.map((l) => {
                          const al = shipmentAllocation(po, s.id, l.sku);
                          return (
                            <li key={l.sku} className="rounded bg-[rgb(var(--raised))] px-3 py-2 text-xs">
                              <p><span className="font-mono">{l.sku}</span> <b className="tabular-nums">{l.qty.toLocaleString('vi-VN')}</b> {skuOf(l.sku)?.unit ?? ''}</p>
                              <p className="mt-0.5 text-[rgb(var(--muted))]">{al.reserved.map((r) => `Giữ cho ${allocName(r.a)}: ${r.qty.toLocaleString('vi-VN')}`).join('; ')}{al.reserved.length > 0 && '; '}Tồn tự do: {al.free.toLocaleString('vi-VN')}</p>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            ) : <p className="text-[13px] text-[rgb(var(--muted))]">Chưa có đợt hàng. Hàng nội địa về một lần: bấm "Nhập kho" và nhập số nhận; hàng nhập khẩu nhiều đợt: "Thêm đợt hàng".</p>}
          </section>
        )}

        {/* ---- So sánh báo giá ---- */}
        {(po.quotes?.length || po.quoteNote) ? (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold">So sánh báo giá NCC</h3>
            {!!po.quotes?.length && (
              <table className="dt w-full text-[13px]">
                <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 pr-2 font-medium">NCC</th><th className="px-2 text-right font-medium">Tổng báo giá</th><th className="px-2 text-right font-medium">Giao (ngày)</th><th className="px-2 font-medium">Ghi chú</th><th className="pl-2 font-medium">Tệp</th></tr></thead>
                <tbody>
                  {po.quotes.map((q) => (
                    <tr key={q.id} className="border-b border-[rgb(var(--ink)/0.05)]">
                      <td className="py-1.5 pr-2"><span className="block max-w-[180px] truncate">{q.vendor || '—'}</span></td>
                      <td className="px-2 text-right tabular-nums">{q.amount ? q.amount.toLocaleString('vi-VN') : '—'}</td>
                      <td className="px-2 text-right tabular-nums">{q.leadDays ?? '—'}</td>
                      <td className="px-2"><span className="block max-w-[200px] truncate" title={q.note}>{q.note || '—'}</span></td>
                      <td className="pl-2">{q.file ? <button className="block max-w-[140px] truncate text-[rgb(var(--secondary-fg))] hover:underline" onClick={() => void openAttachment(q.file!)}>{q.file.name}</button> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {po.quoteNote && <p className="mt-2 whitespace-pre-wrap text-[13px] text-[rgb(var(--fg2))]">{po.quoteNote}</p>}
          </section>
        ) : null}

        {/* ---- Lịch sử chỉnh sửa (Phòng Mua) ---- */}
        <section className="mt-5">
          <h3 className="mb-2 text-sm font-semibold">Lịch sử chỉnh sửa ({po.revisions?.length ?? 0})</h3>
          {po.revisions?.length ? (
            <div className="overflow-x-auto">
              <table className="dt w-full min-w-[640px] text-[13px]">
                <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 pr-2 font-medium">Thời gian</th><th className="px-2 font-medium">Người sửa</th><th className="px-2 font-medium">Trường</th><th className="px-2 font-medium">SKU</th><th className="px-2 font-medium">Giá trị cũ</th><th className="px-2 font-medium">Giá trị mới</th><th className="pl-2 font-medium">Lý do</th></tr></thead>
                <tbody>
                  {[...po.revisions].reverse().map((r, i) => (
                    <tr key={i} className="border-b border-[rgb(var(--ink)/0.05)]">
                      <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-xs tabular-nums">{fmtDT(new Date(r.at).toISOString())}</td>
                      <td className="whitespace-nowrap px-2">{userName(r.by)}</td>
                      <td className="whitespace-nowrap px-2">{REV_FIELD[r.field]}</td>
                      <td className="whitespace-nowrap px-2 font-mono text-xs">{r.sku ?? '—'}</td>
                      <td className="px-2 tabular-nums"><span className="block max-w-[140px] truncate" title={String(r.oldValue ?? '')}>{fmtVal(r.oldValue, r.field)}</span></td>
                      <td className="px-2 tabular-nums"><span className="block max-w-[140px] truncate" title={String(r.newValue ?? '')}>{fmtVal(r.newValue, r.field)}</span></td>
                      <td className="pl-2"><span className="block max-w-[200px] truncate" title={r.reason}>{r.reason || '—'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="text-[13px] text-[rgb(var(--muted))]">Chưa có thay đổi của Phòng Mua.</p>}
        </section>

        {/* ---- Lịch sử dời ngày về ---- */}
        {!!po.etaHistory?.length && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold">Lịch sử dời ngày về ({po.etaHistory.length})</h3>
            <table className="dt w-full text-[13px]">
              <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 pr-2 font-medium">Thời gian</th><th className="px-2 font-medium">Người dời</th><th className="px-2 font-medium">Từ ngày</th><th className="px-2 font-medium">Sang ngày</th><th className="pl-2 font-medium">Lý do</th></tr></thead>
              <tbody>
                {[...po.etaHistory].reverse().map((h, i) => (
                  <tr key={i} className="border-b border-[rgb(var(--ink)/0.05)]">
                    <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-xs tabular-nums">{fmtDT(new Date(h.at).toISOString())}</td>
                    <td className="whitespace-nowrap px-2">{userName(h.by)}</td>
                    <td className="whitespace-nowrap px-2 tabular-nums">{h.from ? fmtDate(h.from) : '—'}</td>
                    <td className="whitespace-nowrap px-2 tabular-nums">{fmtDate(h.to)}</td>
                    <td className="pl-2"><span className="block max-w-[260px] truncate" title={h.reason}>{h.reason}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {!buyer && !isReq && preOrder && <p className="mt-4 text-xs text-[rgb(var(--muted))]">Phòng Mua (quyền "Tạo / sửa PO") xử lý đề xuất này.</p>}
      </Drawer>
      {form && <PurchaseFormModal id={po.id} onClose={() => setForm(false)} />}
      {legacyForm && <POFormModal id={po.id} onClose={() => setLegacyForm(false)} />}
      {shipForm && <ShipmentModal poId={po.id} shipmentId={shipForm.shipmentId} onClose={() => setShipForm(null)} />}
      {allocSku && <AllocationModal poId={po.id} sku={allocSku} onClose={() => setAllocSku(null)} />}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </>
  );
}

/** Giá trị trong lịch sử: số có phân cách, ngày dạng dd/mm/yyyy */
function fmtVal(v: string | number | null, field: string): string {
  if (v === null || v === '') return '—';
  if (typeof v === 'number') return field === 'advancePct' ? `${v}%` : v.toLocaleString('vi-VN');
  if (field === 'etaOriginal' && isDate(v)) return fmtDate(v);
  return v;
}

