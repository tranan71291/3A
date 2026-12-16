'use client';

import { AlertTriangle, CalendarClock, Check, PackageCheck, Paperclip, Pencil, Plus, RotateCcw, Save, Send, Ship, Trash2, Undo2, X, XCircle } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { CommentButton } from '../../components/comments';
import { ConfirmDialog } from '../../components/crud';
import { Drawer } from '../../components/drawer';
import { Chip, Code, Field, MoneyInput } from '../../components/ui';
import { shipmentAllocation } from '../../lib/business';
import { cloudMessage } from '../../lib/cloud';
import { ATTACH_PREFIX, btnGhost, btnPrimary, btnSm, cloud, CLOUD_ON, CloudError, daysBetween, fmtDate, fmtDT, inputBase, inputCls, iso, openAttachment, PO_PURPOSE, SHIP_MODE, SHIPMENT_STATUS, todayISO, uid, useApp, vnd } from '../../lib/core';
import { applyEdit, etaAlert, isDate, PO_INBOUND, PO_STATUS, poDiff, poEta, poOrderErrors, poReceiveRows, poRequestErrors, poStatusOf, poTotal, purchaseRouting, REV_FIELD, revNeedsReason, vendorApproved, vendorClean, vendorHasHistory, vendorKey } from '../../lib/domain/purchase';
import type { ConfirmState, PoEditable, PoLine, PoQuote, ShipmentStatus, VendorPO } from '../../lib/types';
import { cn } from '../../lib/utils';
import { useHubItem } from '../tasks/tasks';
import { PurchaseFormModal } from './purchase-form';
import { AllocationModal, POFormModal, ShipmentModal, SkuPicker, useAllocName } from './purchase-orders';

// =====================================================================
//  v66: BẢNG TRƯỢT CHI TIẾT ĐỀ XUẤT / PO (mở từ danh sách, hàng chờ duyệt, đơn bán, dự án)
//  - Nút theo trạng thái và quyền: người đề xuất, Phòng Mua (po.manage), Ban Lãnh Đạo (qua hàng chờ duyệt / bộ máy quy trình)
//  - Thao tác cần lý do (từ chối, hủy, trả lại, dời ngày về, chốt thiếu) nhập ngay ở chân bảng, không mở popup chồng
//  - Nhập kho từng phần ngay trong bảng: Đặt / Đã nhận / Còn thiếu / Nhận lần này
//  v68: nghiệp vụ Phòng Mua (NCC, đơn giá mua, điều khoản, tạm ứng, ngày về, so sánh báo giá) chỉ nhập ở khối
//  "Xử lý mua hàng" trong bảng này, khi Phòng Mua đã "Nhận xử lý" (PURCHASING_REVIEW). Form đề xuất chỉ còn phần người đề xuất.
// =====================================================================

const MAX_FILE = 10 * 1024 * 1024;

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

// v69: nhãn ngắn, không câu hướng dẫn dưới ô nhập
const MODE_TEXT: Record<Exclude<Mode, null | 'receive'>, { label: string; ok: string }> = {
  reject: { label: 'Lý do từ chối *', ok: 'Từ chối đề xuất' },
  cancel: { label: 'Lý do hủy *', ok: 'Hủy' },
  recall: { label: 'Lý do rút lại *', ok: 'Rút về Phòng Mua' },
  eta: { label: 'Lý do dời ngày *', ok: 'Dời ngày về' },
  close: { label: 'Lý do chốt thiếu *', ok: 'Chốt thiếu, đóng PO' },
  bodReturn: { label: 'Cần bổ sung *', ok: 'Trả lại Phòng Mua' },
  bodReject: { label: 'Lý do từ chối *', ok: 'Từ chối đơn mua' },
};

/** v69: trạng thái khối Xử lý mua hàng đưa lên chân bảng trượt (nút Lưu / Hoàn tác ghim ở chân) */
type BuyState = { dirty: boolean; err?: string; busy: boolean; save: () => void; reset: () => void };

export function PurchaseDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { pos, setPos, skus, me, canDo, userName, salesOrders, leads, purchaseCfg, poAction, receivePo, receiveShipment, notify, go, setOpenSale, canSee, conversionOrders, setOpenConv, testFree, testRemove } = useApp();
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
  /** v68: khối Xử lý mua hàng còn thay đổi chưa lưu → khóa Duyệt / Trình BLĐ; v69: nút Lưu / Hoàn tác ghim ở chân */
  const [buy, setBuy] = useState<BuyState | null>(null);
  const dirty = !!buy?.dirty;
  /** v69: Chế độ thử nghiệm — Giám đốc sửa tự do ở mọi trạng thái */
  const [testEdit, setTestEdit] = useState(false);
  const po = pos.find((p) => p.id === id);
  if (!po || !me) return null;
  // v68: sửa nháp mở form thay cho bảng trượt (không chồng popup); đóng form thì quay lại bảng trượt
  if (form) return <PurchaseFormModal id={po.id} onClose={() => setForm(false)} />;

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
  /** Chưa vào bước Phòng Mua xử lý: chưa có NCC chốt, giá, điều khoản, ngày về */
  const prOnly = st === 'DRAFT' || st === 'PENDING_PURCHASING';
  /** Khối Xử lý mua hàng (sửa trực tiếp trong bảng trượt); v69: Giám đốc ở Chế độ thử nghiệm mở được ở mọi trạng thái */
  const testPanel = testFree && testEdit && st !== 'DRAFT';
  const buyPanel = (buyer && st === 'PURCHASING_REVIEW') || testPanel;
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
    title: 'Xóa đề xuất / PO', message: <>Xóa <b>{po.code}</b>?</>,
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
  if (st === 'DRAFT' && (isReq || buyer)) buttons.push(B('Xóa nháp', remove, { icon: Trash2, danger: true }), B('Sửa', () => setForm(true), { icon: Pencil }), B('Gửi đề xuất', () => act({ type: 'SUBMIT' }), { icon: Send, primary: true }));
  if (st === 'PENDING_PURCHASING') {
    if (isReq && !po.buyerId) buttons.push(B('Rút về nháp', () => act({ type: 'WITHDRAW' }), { icon: Undo2 }));
    if (isReq || buyer) buttons.push(B('Hủy đề xuất', () => open('cancel'), { icon: XCircle, danger: true }));
    // v68: Phòng Mua nhận xử lý trước, rồi mới nhập NCC / giá / điều khoản ở khối Xử lý mua hàng
    if (buyer) buttons.push(B('Từ chối', () => open('reject'), { danger: true }), B('Nhận xử lý', () => act({ type: 'TAKE' }), { icon: Check, primary: true }));
  }
  if (st === 'PURCHASING_REVIEW') {
    if (isReq || buyer) buttons.push(B('Hủy', () => open('cancel'), { icon: XCircle, danger: true }));
    if (buyer) {
      buttons.push(B('Từ chối', () => open('reject'), { danger: true }));
      if (dirty) buttons.push(B(route && !route.ok ? 'Trình Ban Lãnh Đạo duyệt' : 'Duyệt & Đặt hàng ngay', () => undefined, { primary: true, disabled: true, title: 'Lưu thông tin mua hàng trước' }));
      else if (orderErrs.length) buttons.push(B('Duyệt & Đặt hàng ngay', () => undefined, { primary: true, disabled: true, title: `Cần bổ sung: ${orderErrs.join('; ')}` }));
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
  // v69 Chế độ thử nghiệm: Giám đốc xóa / sửa ở mọi trạng thái (nháp dùng nút thường)
  const testButtons: ReactNode[] = testFree && st !== 'DRAFT' ? [
    B('Xóa (thử)', () => setConfirm({
      title: 'Xóa (thử nghiệm)', confirmLabel: 'Xóa',
      message: <>Xóa <b>{po.code}</b>?{received ? ' Phiếu nhập và tồn kho đã ghi giữ nguyên.' : ''}</>,
      onConfirm: () => { if (testRemove('po', po.id)) onClose(); },
    }), { icon: Trash2, danger: true }),
    ...(buyer && st === 'PURCHASING_REVIEW' ? [] : [B('Sửa (thử)', () => setTestEdit(true), { icon: Pencil })]),
  ] : [];

  const reasonMode = mode && mode !== 'receive' ? MODE_TEXT[mode] : null;
  const footer = reasonMode ? (
    <div className="w-full space-y-2">
      <div className={cn('grid gap-x-4 gap-y-3', mode === 'eta' && 'sm:grid-cols-2')}>
        {mode === 'eta' && <Field label="Ngày về mới *" hint={curEta ? `Hiện tại ${fmtDate(curEta)}${po.etaOriginal && po.etaOriginal !== curEta ? `, gốc ${fmtDate(po.etaOriginal)}` : ''}` : undefined}><input className={inputCls} type="date" value={eta} onChange={(e) => setEta(e.target.value)} /></Field>}
        <Field label={reasonMode.label}><textarea className={cn(inputCls, 'min-h-16')} value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
      </div>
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
  ) : buy && (buy.dirty || testPanel) ? (
    // v69: khối Xử lý mua hàng đang sửa: Lưu / Hoàn tác ghim ở chân (nút đặt hàng hiện lại sau khi lưu)
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      {buy.dirty && <span className="mr-auto text-[13px] text-[rgb(var(--accent-fg))]">Chưa lưu</span>}
      {testPanel && <button className={btnGhost} onClick={() => setTestEdit(false)}>Thoát sửa</button>}
      <button className={btnGhost} disabled={!buy.dirty || buy.busy} onClick={buy.reset}><RotateCcw className="h-4 w-4" aria-hidden />Hoàn tác</button>
      <button className={btnPrimary} disabled={!buy.dirty || buy.busy || !!buy.err} title={buy.err} onClick={buy.save}><Save className="h-4 w-4" aria-hidden />{testPanel ? 'Lưu (thử)' : 'Lưu thông tin mua hàng'}</button>
    </div>
  ) : buttons.length || testButtons.length ? <div className="flex w-full flex-wrap justify-end gap-2">{testButtons.length > 0 && <span className="mr-auto flex flex-wrap gap-2">{testButtons}</span>}{buttons}</div> : undefined;

  return (
    <>
      <Drawer
        size="lg"
        title={prOnly ? 'Đề xuất mua hàng' : po.vendor || 'Chưa chọn nhà cung cấp'}
        eyebrow={`${po.code} · đề xuất bởi ${userName(requester) || '—'}`}
        badge={<span className="flex flex-wrap gap-1.5"><PoStatusChip po={po} /><PoEtaChip po={po} today={today} /></span>}
        onClose={onClose}
        actions={<CommentButton entity="po" entityId={po.id} title={`${po.code} · ${po.vendor}`} module="supply" />}
        footer={footer}
      >
        {/* ---- Thông báo theo trạng thái ---- */}
        {alert?.level === 'OVERDUE' && box('red', <p className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /><b>{alert.text}</b> so với ngày về {fmtDate(alert.eta)}</p>)}
        {st === 'PENDING_BOD' && box('orange', <>
          <p className="font-semibold">Chờ Ban Lãnh Đạo duyệt{po.routing ? ` · trình bởi ${userName(po.routing.by)}, ${fmtDT(new Date(po.routing.at).toISOString())}` : ''}</p>
          {po.routing && <ul className="mt-1 list-disc pl-5">{po.routing.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          {hub?.flagged && <p className="mt-1 text-[12.5px]">{hub.flagged}</p>}
        </>)}
        {st === 'PURCHASING_REVIEW' && po.returnReason && box('orange', <p><b>Trả lại:</b> {po.returnReason}</p>)}
        {st === 'REJECTED' && box('red', <p><b>Từ chối{po.rejectedBy ? ` bởi ${userName(po.rejectedBy)}` : ''}:</b> {po.rejectReason}</p>)}
        {st === 'CANCELLED' && (po.cancelReason || legacy) && box('muted', <p><b>Đã hủy{po.cancelledBy ? ` bởi ${userName(po.cancelledBy)}` : ''}</b>{po.cancelReason ? `: ${po.cancelReason}` : ''}</p>)}
        {po.closedShortReason && box('muted', <p><b>Chốt thiếu hàng:</b> {po.closedShortReason}</p>)}
        {po.selfLog && box('muted', <p>Giám đốc tự duyệt (đã ghi nhật ký)</p>)}

        {/* ---- Thông tin (trước khi Phòng Mua xử lý chỉ hiện phần của người đề xuất) ---- */}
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
          {prOnly ? row('NCC gợi ý', po.vendor || '—') : <>
            {row('Giá trị', <span className="font-medium tabular-nums">{total ? vnd(total) : 'chưa có đơn giá'}</span>)}
            {row('Điều khoản thanh toán', po.paymentTerms || '—')}
            {row('Tạm ứng', po.advancePct ? `${po.advancePct}%` : '—')}
            {row('Ngày đặt hàng', inbound || st === 'COMPLETED' ? fmtDate(po.orderDate) : '—')}
            {row('Ngày về gốc', po.etaOriginal ? fmtDate(po.etaOriginal) : legacy ? fmtDate(po.expectedDate) : '—')}
            {row('Ngày về hiện tại', curEta ? <span className={cn('tabular-nums', alert?.level === 'OVERDUE' && 'font-semibold text-[rgb(var(--danger-fg))]')}>{fmtDate(curEta)}</span> : '—')}
            {row('Người duyệt', po.approvedBy ? `${userName(po.approvedBy)}${po.approvedAt ? `, ${fmtDT(new Date(po.approvedAt).toISOString())}` : ''}` : '—')}
          </>}
          {po.note && <div className="sm:col-span-2">{row(prOnly ? 'Yêu cầu kỹ thuật' : 'Ghi chú', po.note)}</div>}
        </dl>

        {/* ---- v68: Phòng Mua xử lý ngay trong bảng trượt; v69: Giám đốc sửa thử ở mọi trạng thái ---- */}
        {buyPanel && <BuyerPanel key={`${po.id}-${po.revisions?.length ?? 0}-${testPanel ? 't' : 'b'}`} po={po} test={testPanel} onState={setBuy} onSaved={() => setTestEdit(false)} />}

        {/* ---- Dòng hàng (chỉ xem; khi Phòng Mua đang xử lý thì sửa ở khối trên) ---- */}
        {!buyPanel && prOnly && (
          <section className="mt-5">
            <h3 className="mb-2 text-sm font-semibold">Mặt hàng ({po.lines.length})</h3>
            <table className="dt w-full text-[13px]">
              <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 pr-2 font-medium">Mã SKU</th><th className="px-2 font-medium">Tên hàng</th><th className="pl-2 text-right font-medium">Số lượng</th></tr></thead>
              <tbody>
                {po.lines.map((l) => (
                  <tr key={l.sku} className="border-b border-[rgb(var(--ink)/0.05)]">
                    <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-xs">{l.sku}</td>
                    <td className="px-2"><span className="block max-w-[320px] truncate" title={skuOf(l.sku)?.name}>{skuOf(l.sku)?.name ?? 'SKU đã xóa'}</span></td>
                    <td className="pl-2 text-right tabular-nums">{l.qty.toLocaleString('vi-VN')} {skuOf(l.sku)?.unit ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {!buyPanel && !prOnly && <section className="mt-5">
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
            <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
              <Field label="Số phiếu giao / HĐ NCC"><input className={inputCls} value={recvNote} onChange={(e) => setRecvNote(e.target.value)} placeholder="VD: PGH-0123" /></Field>
            </div>
          )}
          {inbound && buyer && po.lines.some((l) => l.allocations.length) && (
            <ul className="mt-2 space-y-1 text-xs text-[rgb(var(--muted))]">
              {po.lines.filter((l) => l.allocations.length).map((l) => <li key={l.sku}><span className="font-mono">{l.sku}</span> giữ chỗ: {l.allocations.map((a) => `${allocName(a)} ${a.qty.toLocaleString('vi-VN')}`).join('; ')} <button className="ml-1 text-[rgb(var(--secondary-fg))] hover:underline" onClick={() => setAllocSku(l.sku)}>Phân bổ</button></li>)}
            </ul>
          )}
        </section>}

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
            ) : <p className="text-[13px] text-[rgb(var(--muted))]">Chưa có đợt hàng</p>}
          </section>
        )}

        {/* ---- So sánh báo giá (chỉ xem; Phòng Mua đang xử lý thì sửa ở khối Xử lý mua hàng) ---- */}
        {!buyPanel && (po.quotes?.length || po.quoteNote) ? (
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
        {!(prOnly && !po.revisions?.length) && <section className="mt-5">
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
          ) : <p className="text-[13px] text-[rgb(var(--muted))]">Chưa có thay đổi</p>}
        </section>}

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
      </Drawer>
      {legacyForm && <POFormModal id={po.id} onClose={() => setLegacyForm(false)} />}
      {shipForm && <ShipmentModal poId={po.id} shipmentId={shipForm.shipmentId} onClose={() => setShipForm(null)} />}
      {allocSku && <AllocationModal poId={po.id} sku={allocSku} onClose={() => setAllocSku(null)} />}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
    </>
  );
}

/**
 * v68: khối "Xử lý mua hàng" — chỉ Phòng Mua (po.manage), chỉ khi đề xuất đã được nhận xử lý (PURCHASING_REVIEW).
 * Nhập / sửa NCC, đơn giá mua, số lượng, dòng hàng, điều khoản thanh toán, tạm ứng, ngày về dự kiến, so sánh 2–3 báo giá.
 * Thẩm quyền tính ngay khi nhập (cùng công thức máy chủ); mỗi thay đổi ghi lịch sử, đổi NCC / giá / dời ngày về bắt buộc lý do (EDIT v66).
 */
function BuyerPanel({ po, test, onState, onSaved }: { po: VendorPO; test?: boolean; onState: (s: BuyState | null) => void; onSaved?: () => void }) {
  const { pos, skus, me, canDo, org, notify, purchaseCfg, poAction, poTestEdit, salesOrders } = useApp();
  const viewCost = canDo('price.viewCost');
  const [vendor, setVendor] = useState(po.vendor ?? '');
  const [lines, setLines] = useState<PoLine[]>(() => po.lines.map((l) => ({ ...l })));
  const [paymentTerms, setPaymentTerms] = useState(po.paymentTerms ?? '');
  const [advancePct, setAdvancePct] = useState<number>(po.advancePct ?? 0);
  const [etaOriginal, setEtaOriginal] = useState(po.etaOriginal ?? '');
  const [quotes, setQuotes] = useState<PoQuote[]>(po.quotes ?? []);
  const [quoteNote, setQuoteNote] = useState(po.quoteNote ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = () => { setVendor(po.vendor ?? ''); setLines(po.lines.map((l) => ({ ...l }))); setPaymentTerms(po.paymentTerms ?? ''); setAdvancePct(po.advancePct ?? 0); setEtaOriginal(po.etaOriginal ?? ''); setQuotes(po.quotes ?? []); setQuoteNote(po.quoteNote ?? ''); setReason(''); };

  const so = salesOrders.find((o) => o.id === po.salesOrderId);
  const setLine = (i: number, p: Partial<PoLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  /** Dòng thêm mới giữ chỗ theo liên kết của đề xuất; dòng 1 đích giữ chỗ đi theo số lượng */
  const fixAlloc = (l: PoLine): PoLine => {
    if (l.allocations.length === 1) return { ...l, allocations: [{ ...l.allocations[0], qty: l.qty }] };
    if (l.allocations.length || po.lines.some((x) => x.sku === l.sku)) return l;
    const lead = po.projectId || so?.leadId;
    if (lead) return { ...l, allocations: [{ kind: 'LEAD', refId: lead, qty: l.qty }] };
    if (so?.customerId) return { ...l, allocations: [{ kind: 'CUSTOMER', refId: so.customerId, qty: l.qty }] };
    return l;
  };
  const clean = lines.filter((l) => l.sku);
  const patch: PoEditable = {
    vendor, lines: clean.map(fixAlloc), purpose: po.purpose, note: po.note, neededBy: po.neededBy, salesOrderId: po.salesOrderId, projectId: po.projectId,
    paymentTerms, advancePct: advancePct || undefined, etaOriginal: etaOriginal || undefined, quotes: quotes.filter((q) => q.vendor.trim() || q.amount || q.file), quoteNote,
  };
  const preview = applyEdit(po, patch);
  const revs = me ? poDiff(po, { ...patch, vendor: vendorClean(vendor) }, me.id, reason.trim(), Date.now()) : [];
  const needReason = revNeedsReason(revs);
  const quotesChanged = JSON.stringify(patch.quotes ?? []) !== JSON.stringify(po.quotes ?? []) || quoteNote.trim() !== (po.quoteNote ?? '').trim();
  const dirty = revs.length > 0 || quotesChanged;

  const errs: string[] = [...poRequestErrors({ lines: clean.length ? clean : lines })];
  if (etaOriginal && !isDate(etaOriginal)) errs.push('Ngày về dự kiến không hợp lệ');
  if (advancePct < 0 || advancePct > 100) errs.push('Tạm ứng trong khoảng 0–100%');
  if (needReason && !test && reason.trim().length < 3) errs.push('Nhập lý do thay đổi');
  const missing = poOrderErrors(preview);
  const route = !missing.length ? purchaseRouting(preview, { cfg: purchaseCfg, pos, skus, viewCost }) : null;
  const total = clean.reduce((a, l) => a + l.qty * l.unitPrice, 0);

  const vk = vendorKey(vendor);
  const vendorTag = !vk ? null : vendorApproved(purchaseCfg, vendor) ? <Chip tone="teal">NCC chuẩn</Chip> : vendorHasHistory(pos, vendor, po.id) ? <Chip tone="muted">Đã từng đặt</Chip> : <Chip tone="orange">NCC mới</Chip>;
  const vendorOpts = Array.from(new Map([...purchaseCfg.approvedVendors, ...pos.map((p) => p.vendor)].filter((v) => vendorKey(v)).map((v) => [vendorKey(v), vendorClean(v)])).values()).sort((a, b) => a.localeCompare(b, 'vi'));
  const emptyPrice = clean.filter((l) => !(l.unitPrice > 0) && (skus.find((k) => k.sku === l.sku)?.costPrice ?? 0) > 0);

  const attach = async (i: number, f: File) => {
    if (!CLOUD_ON) return notify('Cần kết nối máy chủ để đính kèm báo giá (tệp lưu ở kho riêng của doanh nghiệp)', 'orange');
    if (f.size > MAX_FILE) return notify(`${f.name} lớn hơn 10 MB`, 'orange');
    setBusy(true);
    try {
      const up = await cloud.uploadAttachment(org.id, `supply/${po.id}`, f, f.name);
      setQuotes((qs) => qs.map((q, j) => (j === i ? { ...q, file: { name: f.name, url: `${ATTACH_PREFIX}${up.path}`, path: up.path, size: f.size } } : q)));
    } catch (e) { notify(e instanceof CloudError ? cloudMessage(e) : `Không tải được ${f.name}`, 'red'); }
    finally { setBusy(false); }
  };
  const save = () => {
    if (errs.length) return notify(errs[0], 'red');
    if (busy || !dirty) return;
    if (test) { if (poTestEdit(po.id, patch, reason)) onSaved?.(); return; }
    poAction(po.id, { type: 'EDIT', patch, reason });
  };
  // v69: nút Lưu / Hoàn tác ở chân bảng trượt luôn gọi bản mới nhất của save / reset
  const fns = useRef({ save, reset });
  fns.current = { save, reset };
  const err = errs[0];
  useEffect(() => { onState({ dirty, err, busy, save: () => fns.current.save(), reset: () => fns.current.reset() }); }, [dirty, err, busy, onState]);
  useEffect(() => () => onState(null), [onState]);

  return (
    <section className="mt-5 rounded-lg border border-[rgb(var(--line))] p-3" data-buy-panel={test ? 'test' : 'buyer'}>
      <h3 className="mb-3 text-sm font-semibold">{test ? 'Sửa (thử nghiệm)' : 'Xử lý mua hàng (Phòng Mua)'}</h3>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <Field label="Nhà cung cấp *">
          <div className="flex items-center gap-2">
            <input className={inputCls} value={vendor} onChange={(e) => setVendor(e.target.value)} list="po-buy-vendor-list" placeholder="Tên NCC" />
            {vendorTag}
          </div>
        </Field>
        <datalist id="po-buy-vendor-list">{vendorOpts.map((v) => <option key={v} value={v} />)}</datalist>
        <Field label="Ngày về *" error={po.neededBy && etaOriginal > po.neededBy ? `Trễ so với ngày cần hàng ${fmtDate(po.neededBy)}` : undefined} hint={po.neededBy ? `Cần hàng ${fmtDate(po.neededBy)}` : undefined}>
          <input className={inputCls} type="date" value={etaOriginal} onChange={(e) => setEtaOriginal(e.target.value)} />
        </Field>
        <Field label="Điều khoản thanh toán"><input className={inputCls} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="VD: tạm ứng 30%, 30 ngày" /></Field>
        <Field label="Tạm ứng (%)"><input className={cn(inputCls, 'text-right tabular-nums')} type="number" min={0} max={100} value={advancePct || ''} onChange={(e) => setAdvancePct(Number(e.target.value))} placeholder="VD: 30" /></Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[13px] font-semibold">Mặt hàng & đơn giá mua</h4>
        {viewCost && emptyPrice.length > 0 && <button className={cn(btnGhost, btnSm)} onClick={() => setLines((ls) => ls.map((l) => (l.sku && !(l.unitPrice > 0) ? { ...l, unitPrice: skus.find((k) => k.sku === l.sku)?.costPrice ?? 0 } : l)))}>Điền theo giá vốn ({emptyPrice.length})</button>}
      </div>
      <div className="mt-2 overflow-x-auto">
        <table className="dt w-full min-w-[600px] text-[13px]">
          <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 pr-2 font-medium">Mã SKU / tên hàng</th><th className="px-2 text-right font-medium">Số lượng</th><th className="px-2 text-right font-medium">Đơn giá mua</th><th className="px-2 text-right font-medium">Thành tiền</th><th className="w-8" /></tr></thead>
          <tbody>
            {lines.map((l, i) => {
              const k = skus.find((s) => s.sku === l.sku);
              const isNew = !po.lines.some((x) => x.sku === l.sku);
              return (
                <tr key={i} className="border-b border-[rgb(var(--ink)/0.05)] align-top">
                  <td className="py-1.5 pr-2">
                    {isNew ? <SkuPicker value={l.sku} exclude={lines.filter((_, j) => j !== i).map((x) => x.sku)} onChange={(sku) => setLine(i, { sku })} />
                      : <><span className="font-mono text-xs">{l.sku}</span><span className="block max-w-[260px] truncate text-[rgb(var(--fg2))]" title={k?.name}>{k?.name ?? 'SKU đã xóa'}</span></>}
                    {k && <span className="block text-[11px] text-[rgb(var(--muted))]">{k.unit}, tồn {k.stock.toLocaleString('vi-VN')}{viewCost && k.costPrice ? `, giá vốn ${k.costPrice.toLocaleString('vi-VN')}` : ''}{k.supplier ? `, NCC thường mua: ${k.supplier}` : ''}</span>}
                  </td>
                  <td className="px-2"><input className={cn(inputBase, 'ml-auto w-20 py-1 text-right text-xs tabular-nums')} type="number" min={0} value={l.qty || ''} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} aria-label={`Số lượng ${l.sku || `dòng ${i + 1}`}`} /></td>
                  <td className="px-2"><input className={cn(inputBase, 'ml-auto w-32 py-1 text-right text-xs tabular-nums')} inputMode="numeric" placeholder="Đơn giá" value={l.unitPrice ? new Intl.NumberFormat('vi-VN').format(l.unitPrice) : ''} onChange={(e) => setLine(i, { unitPrice: Number(e.target.value.replace(/\D/g, '')) || 0 })} aria-label={`Đơn giá mua ${l.sku || `dòng ${i + 1}`}`} /></td>
                  <td className="px-2 pt-2 text-right tabular-nums text-[rgb(var(--fg2))]">{l.qty && l.unitPrice ? (l.qty * l.unitPrice).toLocaleString('vi-VN') : '—'}</td>
                  <td className="pt-1"><button className="flex w-8 justify-center pt-1 text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))] disabled:opacity-40" disabled={lines.length <= 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label={`Bỏ dòng ${l.sku || i + 1}`}><Trash2 className="h-4 w-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td className="pt-2" colSpan={3}><button className={cn(btnGhost, btnSm)} onClick={() => setLines((ls) => [...ls, { sku: '', qty: 0, unitPrice: 0, allocations: [] }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm mặt hàng</button></td><td className="px-2 pt-2 text-right font-semibold tabular-nums">{total ? vnd(total) : '—'}</td><td /></tr></tfoot>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <h4 className="text-[13px] font-semibold">So sánh báo giá NCC</h4>
        <button className={cn(btnGhost, btnSm)} disabled={quotes.length >= 3} onClick={() => setQuotes((qs) => [...qs, { id: uid('pq'), vendor: '', amount: 0 }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm báo giá</button>
      </div>
      {quotes.length > 0 && (
        <div className="mt-2 space-y-2">
          {quotes.map((q, i) => (
            <div key={q.id} className="grid grid-cols-12 items-center gap-2 rounded bg-[rgb(var(--raised))] p-2">
              <input className={cn(inputBase, 'col-span-12 py-1.5 text-xs sm:col-span-3')} list="po-buy-vendor-list" placeholder="NCC" value={q.vendor} onChange={(e) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, vendor: e.target.value } : x)))} aria-label="NCC báo giá" />
              <div className="col-span-6 sm:col-span-3"><MoneyInput value={q.amount} onChange={(n) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, amount: n } : x)))} label="Tổng báo giá" /></div>
              <input className={cn(inputBase, 'col-span-6 py-1.5 text-right text-xs tabular-nums sm:col-span-2')} type="number" min={0} placeholder="Giao (ngày)" value={q.leadDays ?? ''} onChange={(e) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, leadDays: e.target.value ? Number(e.target.value) : undefined } : x)))} aria-label="Thời gian giao (ngày)" />
              <input className={cn(inputBase, 'col-span-12 py-1.5 text-xs sm:col-span-2')} placeholder="Ghi chú" value={q.note ?? ''} onChange={(e) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} aria-label="Ghi chú báo giá" />
              <div className="col-span-10 flex min-w-0 items-center gap-1 sm:col-span-1">
                {q.file ? (
                  <button className="truncate text-xs text-[rgb(var(--secondary-fg))] hover:underline" title={q.file.name} onClick={() => void openAttachment(q.file!)}>{q.file.name}</button>
                ) : (
                  <label className={cn(btnGhost, btnSm, 'cursor-pointer px-2')} title="Đính kèm báo giá (PDF, ảnh)">
                    <Paperclip className="h-3.5 w-3.5" aria-hidden /><span className="sr-only">Đính kèm</span>
                    <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.xlsx,.xls,.doc,.docx" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(i, f); }} />
                  </label>
                )}
              </div>
              <button className="col-span-2 flex justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))] sm:col-span-1" onClick={() => setQuotes((qs) => qs.filter((_, j) => j !== i))} aria-label="Bỏ báo giá"><X className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
      <Field label="Nhận xét báo giá" className="mt-3"><textarea className={cn(inputCls, 'min-h-14')} value={quoteNote} onChange={(e) => setQuoteNote(e.target.value)} placeholder="VD: NCC A rẻ hơn 4%, giao sớm 5 ngày" /></Field>

      {/* cảnh báo nghiệp vụ động: thiếu thông tin để đặt hàng / thẩm quyền */}
      {!test && (missing.length > 0 ? (
        <p className="mt-3 rounded-lg bg-[rgb(var(--raised))] px-3 py-2 text-[13px] text-[rgb(var(--fg2))]"><b>Thiếu để đặt hàng:</b> {missing.join('; ')}</p>
      ) : route && (
        <div className={cn('mt-3 rounded-lg px-3 py-2.5 text-[13px]', route.ok ? 'bg-[rgb(var(--ok)/0.1)]' : 'bg-[rgb(var(--accent)/0.08)]')} role="status">
          {route.ok ? <p><b>Trong thẩm quyền Phòng Mua</b> · {vnd(route.total)}</p> : (
            <>
              <p className="font-semibold">Vượt thẩm quyền Phòng Mua</p>
              <ul className="mt-1 list-disc pl-5">{route.reasons.map((r) => <li key={r.code + (r.sku ?? '')}>{r.text}</li>)}</ul>
            </>
          )}
        </div>
      ))}

      {revs.length > 0 && (
        <div className="mt-3 rounded-lg border border-[rgb(var(--line))] p-3">
          <p className="text-[13px] font-semibold">Thay đổi ({revs.length})</p>
          <ul className="mt-1 space-y-0.5 text-[12.5px] text-[rgb(var(--fg2))]">
            {revs.map((r, i) => <li key={i}>{REV_FIELD[r.field]}{r.sku ? ` ${r.sku}` : ''}: {fmtVal(r.oldValue, r.field)} → {fmtVal(r.newValue, r.field)}</li>)}
          </ul>
          <Field label={needReason && !test ? 'Lý do *' : 'Lý do'} className="mt-2"><textarea className={cn(inputCls, 'min-h-14')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: NCC B giá tương đương, giao sớm hơn" /></Field>
        </div>
      )}
    </section>
  );
}

/** Giá trị trong lịch sử: số có phân cách, ngày dạng dd/mm/yyyy */
function fmtVal(v: string | number | null, field: string): string {
  if (v === null || v === '') return '—';
  if (typeof v === 'number') return field === 'advancePct' ? `${v}%` : v.toLocaleString('vi-VN');
  if (field === 'etaOriginal' && isDate(v)) return fmtDate(v);
  return v;
}

