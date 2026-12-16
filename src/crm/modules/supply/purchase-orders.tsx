'use client';

import { AlertTriangle, CalendarDays, Plus, Ship, Trash2, Warehouse } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useOutsideClose } from '../../app/header';
import { useIntent } from '../../components/command-palette';
import { CommentButton } from '../../components/comments';
import { Fab, Pagination, usePaged } from '../../components/controls';
import { FilterBar } from '../../components/filters';
import { Chip, Code, EmptyState, Field, Modal, Panel, StatCard, Table, Tabs, useSticky } from '../../components/ui';
import { poLineStats, poProgress } from '../../lib/business';
import { btnGhost, btnPrimary, btnSm, C, compact, digits, fmtDate, inputBase, inputCls, inRangeOf, iso, kpiGrid, PO_PURPOSE, receivedReservedFor, rowCls, SHIP_MODE, SHIPMENT_STATUS, tdCls, tdFirst, tdLast, todayISO, uid, useApp, vnd } from '../../lib/core';
import { etaAlert, PO_INBOUND, PO_LIST_QUICK, PO_STATUS, PO_TAB, poEta, poListQuickMatch, poStage, poStatusOf, PR_QUICK, PR_TAB, prQuickMatch, type PoListQuick, type PrQuick } from '../../lib/domain/purchase';
import type { PoAllocation, PoLine, PoPurpose, PoStatus, ResKind, Shipment, ShipmentStatus, ShipMode, SkuItem, VendorPO } from '../../lib/types';
import { cn } from '../../lib/utils';
import { InventoryPage } from './inventory';
import { PoEtaChip, PoStatusChip, PurchaseDrawer } from './purchase-drawer';
import { PurchaseFormModal } from './purchase-form';

// =====================================================================
//  PHÂN HỆ: ĐẶT HÀNG HÃNG & LỊCH HÀNG VỀ (Vendor PO & Inbound Shipments)
//  - v66: Đề xuất mua hàng → Phòng Mua (NCC, giá, thẩm quyền) → Ban Lãnh Đạo (vượt thẩm quyền) → đặt hàng → nhập kho từng phần
//    (form: purchase-form.tsx, chi tiết + thao tác: purchase-drawer.tsx, luật: lib/domain/purchase.ts)
//  - PO đặt trước 3–4 tháng, chia nhiều đợt hàng về (ETA, phương thức, BL/AWB)
//  - Phân bổ giữ chỗ cho dự án / khách hàng, phần còn lại nhập tồn kho tự do
//  - Danh mục SKU (Master SKU Catalog) dùng chung cho PO và bóc tách BOQ
// =====================================================================

/** v68: tab Đề xuất mua hàng (PR) / Đơn đặt hàng (PO) / Kho & giữ chỗ */
type SupplyTab = 'pr' | 'po' | 'stock';

export function SupplyModule() {
  const { reservations, pos, canDo, setIntent, intent, openPo, setOpenPo, me } = useApp();
  const [tab, setTab] = useSticky<SupplyTab>('SupplyModule.tab', 'pr');
  const pending = reservations.filter((r) => r.status === 'PENDING_RELEASE').length;
  // v66: ai có quyền đề xuất (po.request) hoặc Phòng Mua (po.manage) đều tạo được đề xuất mua hàng
  const canCreate = canDo('po.request') || canDo('po.manage');
  const buyer = canDo('po.manage');
  // Lệnh "Tạo đề xuất" (bảng lệnh Ctrl+K) mở đúng tab Đề xuất để form tự mở
  useEffect(() => { if (intent === 'po.create' && tab !== 'pr') setTab('pr'); }, [intent, tab, setTab]);
  // Số trên tab Đề xuất: việc đang chờ mình (Phòng Mua: chờ nhận / đang xử lý; người khác: đề xuất của mình đang mở)
  const prOpen = pos.filter((p) => poStage(p) === 'PR' && (buyer ? prQuickMatch(p, 'WAIT_BUY', me?.id) : prQuickMatch(p, 'MINE', me?.id) && !prQuickMatch(p, 'CLOSED', me?.id))).length;
  return (
    <div className="space-y-4">
      <Tabs tabs={[
        { id: 'pr' as SupplyTab, label: 'Đề xuất mua hàng (PR)', count: prOpen || undefined },
        { id: 'po' as SupplyTab, label: 'Đơn đặt hàng (PO)' },
        { id: 'stock' as SupplyTab, label: 'Kho & giữ chỗ', count: pending || undefined },
      ]} value={tab} onChange={setTab}
        aside={canCreate && tab === 'pr' ? <button className={cn(btnPrimary, btnSm, 'max-lg:hidden')} onClick={() => setIntent('po.create')}><Plus className="h-3.5 w-3.5" aria-hidden />Tạo đề xuất</button> : undefined} />
      {tab === 'pr' ? <PRPage /> : tab === 'po' ? <POPage /> : <InventoryPage />}
      {openPo && <PurchaseDrawer id={openPo} onClose={() => setOpenPo(null)} />}
    </div>
  );
}

/** Tên đích giữ chỗ (dự án hoặc khách hàng) */
export function useAllocName() {
  const { leads, customers, conversionOrders } = useApp();
  // v67: hàng giữ cho lệnh chuyển đổi hiện mã lệnh
  return (a: { kind: ResKind; refId: string }) => (a.kind === 'LEAD' ? leads.find((l) => l.id === a.refId)?.company ?? 'Dự án đã xóa'
    : a.kind === 'CONVERSION' ? `Lệnh chuyển đổi ${conversionOrders.find((o) => o.id === a.refId)?.code ?? '(đã xóa)'}`
    : customers.find((c) => c.id === a.refId)?.name ?? 'Khách đã xóa');
}

export function BackorderBadge({ ordered, received }: { ordered: number; received: number }) {
  const owe = Math.max(0, ordered - received);
  if (!owe) return <Chip tone="teal">Đủ</Chip>;
  return <Chip tone={owe === ordered ? 'red' : 'orange'}>Nợ {owe.toLocaleString('vi-VN')}{owe === ordered ? ' (100%)' : ''}</Chip>;
}

/** Thanh lọc nhanh dạng chip (số đếm; chip "Trễ hạn" có badge đỏ) */
function QuickChips<T extends string>({ items, value, onChange, counts, red, label }: { items: { id: T; label: string }[]; value: T; onChange: (v: T) => void; counts: Record<T, number>; red?: T; label: string }) {
  return (
    <div className="flex max-w-full gap-1 overflow-x-auto rounded-md border border-[rgb(var(--line))] bg-[rgb(var(--sunken))] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label={label}>
      {items.map((x) => {
        const n = counts[x.id];
        const isRed = x.id === red && n > 0;
        return (
          <button key={x.id} role="tab" aria-selected={value === x.id} onClick={() => onChange(x.id)}
            className={cn('flex items-center gap-1.5 whitespace-nowrap rounded px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent))]', value === x.id ? 'bg-[rgb(var(--surface))] text-[rgb(var(--fg))] shadow-sm ring-1 ring-[rgb(var(--line))]' : 'text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]')}>
            {x.label}
            {isRed ? <span className="min-w-[18px] rounded-full bg-[rgb(var(--danger))] px-1.5 text-center text-[11px] font-semibold leading-[18px] text-white tabular-nums" aria-label={`${n} đơn trễ hạn`}>{n}</span>
              : <span className="font-mono text-[11.5px] font-normal tabular-nums text-[rgb(var(--muted))]">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * v68: tab "Đề xuất mua hàng (PR)": nháp, chờ Phòng Mua, Phòng Mua đang xử lý, chờ BOD duyệt, từ chối / hủy.
 * Nút chính "+ Tạo đề xuất" (form chỉ phần người đề xuất). Bấm dòng mở bảng trượt: Phòng Mua "Nhận xử lý" rồi nhập NCC, giá, điều khoản ngay trong bảng.
 * Phòng Mua cần đặt hàng chủ động (không qua Sales): tạo đề xuất nội bộ (Mục đích: Nhập tồn kho), gửi, rồi "Nhận xử lý".
 */
export function PRPage() {
  const { pos, canDo, userName, range, setOpenPo, salesOrders, leads, me } = useApp();
  const canCreate = canDo('po.request') || canDo('po.manage');
  const today = todayISO();
  const [q, setQ] = useSticky('PRPage.q', '');
  const [quick, setQuick] = useSticky<PrQuick>('PRPage.quick', 'ALL');
  const [st, setSt] = useState('ALL');
  const [purpose, setPurpose] = useState('ALL');
  const [form, setForm] = useState(false);
  useIntent('po.create', () => setForm(true));
  const inR = inRangeOf(range);
  const closed = (p: VendorPO) => prQuickMatch(p, 'CLOSED', me?.id);
  const reqDay = (p: VendorPO) => (p.requestedAt ? iso(new Date(p.requestedAt)) : p.orderDate);
  const base = pos.filter((p) => {
    const t = q.trim().toLowerCase();
    return poStage(p) === 'PR'
      && (!t || [p.code, p.vendor, p.note, userName(p.requestedBy ?? p.createdBy), ...p.lines.map((l) => l.sku)].some((v) => (v ?? '').toLowerCase().includes(t)))
      && (st === 'ALL' || poStatusOf(p) === st) && (purpose === 'ALL' || p.purpose === purpose) && (!closed(p) || inR(reqDay(p)));
  });
  const counts = Object.fromEntries(PR_QUICK.map((x) => [x.id, base.filter((p) => prQuickMatch(p, x.id, me?.id)).length])) as Record<PrQuick, number>;
  const at = (p: VendorPO) => Math.max(p.requestedAt ?? 0, p.decidedAt ?? 0, Date.parse(`${p.orderDate}T00:00:00`) || 0);
  const list = base.filter((p) => prQuickMatch(p, quick, me?.id)).sort((a, b) => Number(closed(a)) - Number(closed(b)) || at(b) - at(a));
  const paged = usePaged(list, 10);
  const linkOf = (p: VendorPO) => { const so = salesOrders.find((o) => o.id === p.salesOrderId); const l = leads.find((x) => x.id === p.projectId); return so ? so.code : l ? l.company : '—'; };
  const late = (p: VendorPO) => !!p.neededBy && p.neededBy < today && !closed(p);

  return (
    <div className="space-y-4">
      <QuickChips items={PR_QUICK} value={quick} onChange={setQuick} counts={counts} label="Lọc nhanh đề xuất mua hàng" />
      <FilterBar q={q} onQ={setQ} placeholder="Tìm mã đề xuất, người đề xuất, NCC, SKU…" status={st} onStatus={setSt} statusOptions={PR_TAB.map((x) => ({ value: x, label: PO_STATUS[x].label }))} extraActive={purpose !== 'ALL' ? 1 : 0}
        actions={canCreate ? <button className={cn(btnPrimary, btnSm, 'lg:hidden')} onClick={() => setForm(true)}><Plus className="h-3.5 w-3.5" aria-hidden />Tạo đề xuất</button> : undefined}>
        <select className={cn(inputCls, 'w-full border-[rgb(var(--line))] bg-[rgb(var(--bg))] py-2 sm:w-auto')} value={purpose} onChange={(e) => setPurpose(e.target.value)} aria-label="Mục đích">
          <option value="ALL">Mọi mục đích</option>
          {(Object.keys(PO_PURPOSE) as PoPurpose[]).map((x) => <option key={x} value={x}>{PO_PURPOSE[x]}</option>)}
        </select>
      </FilterBar>

      <Panel>
        <div className="space-y-2 md:hidden">
          {paged.slice.map((p) => (
            <button key={p.id} className="w-full rounded-md border border-[rgb(var(--line))] bg-[rgb(var(--surface))] p-3 text-left" onClick={() => setOpenPo(p.id)}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="font-medium">{p.code}</p><p className="truncate text-xs text-[rgb(var(--muted))]">{userName(p.requestedBy ?? p.createdBy) || '—'} · {p.lines.length} mặt hàng</p></div>
                <PoStatusChip po={p} />
              </div>
              <p className={cn('mt-2 text-xs', late(p) ? 'text-[rgb(var(--danger-fg))]' : 'text-[rgb(var(--muted))]')}>{p.neededBy ? `Cần trước ${fmtDate(p.neededBy)}` : `Đề xuất ${fmtDate(reqDay(p))}`}</p>
            </button>
          ))}
        </div>
        {/* Desktop: mỗi trường 1 cột; Mục đích, Liên kết là cột thêm (bộ chọn cột) */}
        <div className="hidden md:block">
          <Table stt={Math.max(0, paged.from - 1)} optional={[4, 5]} head={['Mã đề xuất', 'Người đề xuất', 'Ngày đề xuất', 'Ngày cần hàng', 'Mục đích', 'Đơn bán / dự án', <span key="n" className="block text-right">Mặt hàng</span>, 'Nhà cung cấp', 'Phòng Mua phụ trách', 'Trạng thái', 'Thao tác']} minW={1000}>
            {paged.slice.map((p) => {
              const s = poStatusOf(p);
              return (
                <tr key={p.id} className={cn(rowCls, 'cursor-pointer', (s === 'CANCELLED' || s === 'REJECTED') && 'opacity-60')} onClick={() => setOpenPo(p.id)}>
                  <td className={tdFirst}><Code>{p.code}</Code></td>
                  <td className={tdCls}><span className="block max-w-[150px] truncate">{userName(p.requestedBy ?? p.createdBy) || '—'}</span></td>
                  <td className={cn(tdCls, 'font-mono text-xs text-[rgb(var(--fg2))]')}>{fmtDate(reqDay(p))}</td>
                  <td className={cn(tdCls, 'font-mono text-xs tabular-nums', late(p) ? 'text-[rgb(var(--danger-fg))]' : 'text-[rgb(var(--fg2))]')} title={late(p) ? 'Đã qua ngày cần hàng' : undefined}>{p.neededBy ? fmtDate(p.neededBy) : '—'}</td>
                  <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}>{PO_PURPOSE[p.purpose]}</td>
                  <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}><span className="block max-w-[160px] truncate">{linkOf(p)}</span></td>
                  <td className={cn(tdCls, 'text-right tabular-nums')}>{p.lines.length}</td>
                  <td className={tdCls}><span className="block max-w-[180px] truncate" title={p.vendor}>{p.vendor || <span className="text-[rgb(var(--muted))]">Chưa chọn</span>}</span></td>
                  <td className={tdCls}><span className="block max-w-[150px] truncate">{p.buyerId ? userName(p.buyerId) : <span className="text-[rgb(var(--muted))]">—</span>}</span></td>
                  <td className={tdCls}><PoStatusChip po={p} /></td>
                  <td className={tdLast} onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-end gap-1.5"><CommentButton entity="po" entityId={p.id} title={`${p.code}${p.vendor ? ` · ${p.vendor}` : ''}`} module="supply" /></div></td>
                </tr>
              );
            })}
          </Table>
        </div>
        {!list.length && <EmptyState text={base.length || pos.some((p) => poStage(p) === 'PR') ? <>Không có đề xuất khớp bộ lọc.</> : <>Chưa có đề xuất mua hàng</>} hint={pos.some((p) => poStage(p) === 'PR') ? undefined : <>Sales / Kho / Kỹ thuật đề xuất mặt hàng, số lượng, ngày cần hàng; Phòng Mua nhận xử lý, chọn NCC, giá, duyệt trong thẩm quyền hoặc trình Ban Lãnh Đạo.</>} art={list.length || base.length ? 'search' : 'box'} action={canCreate ? 'Tạo đề xuất' : undefined} onAction={canCreate ? () => setForm(true) : undefined} />}
        <Pagination paged={paged} unit="đề xuất" />
      </Panel>

      <Fab label="Tạo đề xuất mua hàng" onClick={() => setForm(true)} disabled={!canCreate} />
      {form && <PurchaseFormModal onClose={() => setForm(false)} />}
    </div>
  );
}

/**
 * v66 → v68: tab "Đơn đặt hàng (PO)": đơn đã duyệt mua (đã đặt, về một phần, hoàn tất; PO đã đặt rồi hủy lọc "Đã hủy").
 * Lọc nhanh: Tất cả / Đang về / Trễ hạn (badge đỏ) / Hoàn tất / Đã hủy; PO trễ ngày về lên đầu và có dải cảnh báo.
 * Bấm dòng mở bảng trượt: dời ngày về, thêm đợt hàng, nhập kho từng phần. Đơn đang về luôn hiện; đơn đã đóng lọc theo khoảng thời gian.
 */
export function POPage() {
  const { pos, userName, range, setOpenPo, salesOrders, leads } = useApp();
  const today = todayISO();
  const in15 = iso(new Date(Date.now() + 15 * 864e5));
  const [q, setQ] = useSticky('POPage.q', '');
  const [quick, setQuick] = useSticky<PoListQuick>('POPage.quick2', 'ALL');
  const [st, setSt] = useState('ALL');
  const [purpose, setPurpose] = useState('ALL');
  const inR = inRangeOf(range);

  // Số liệu hàng về: chỉ PO đã đặt, chưa về đủ (đề xuất chưa đặt không tính)
  const active = pos.filter((p) => PO_INBOUND.includes(poStatusOf(p)));
  const allShip = active.flatMap((p) => p.shipments.map((s) => ({ po: p, s })));
  const shipValue = (po: VendorPO, s: Shipment) => s.lines.reduce((a, l) => a + l.qty * (po.lines.find((x) => x.sku === l.sku)?.unitPrice ?? 0), 0);
  const transit = allShip.filter(({ s }) => s.status === 'IN_TRANSIT' || s.status === 'ARRIVED');
  const soon = active.filter((p) => { const e = poEta(p); return !!e && e >= today && e <= in15; });
  const late = active.filter((p) => etaAlert(p, today)?.level === 'OVERDUE');
  const oweValue = active.reduce((a, p) => a + p.lines.reduce((b, l) => b + poLineStats(p, l).backorder * l.unitPrice, 0), 0);

  const closed = (p: VendorPO) => { const s = poStatusOf(p); return s === 'COMPLETED' || s === 'CANCELLED'; };
  const base = pos.filter((p) => {
    const t = q.trim().toLowerCase();
    return poStage(p) === 'PO'
      && (!t || [p.code, p.vendor, p.note, ...p.lines.map((l) => l.sku), ...p.shipments.map((s) => s.docNo)].some((v) => (v ?? '').toLowerCase().includes(t)))
      && (st === 'ALL' || poStatusOf(p) === st) && (purpose === 'ALL' || p.purpose === purpose) && (!closed(p) || inR(p.orderDate));
  });
  const counts = Object.fromEntries(PO_LIST_QUICK.map((x) => [x.id, base.filter((p) => poListQuickMatch(p, x.id, today)).length])) as Record<PoListQuick, number>;
  const at = (p: VendorPO) => Math.max(p.approvedAt ?? 0, p.requestedAt ?? 0, Date.parse(`${p.orderDate}T00:00:00`) || 0);
  const list = base.filter((p) => poListQuickMatch(p, quick, today)).sort((a, b) => {
    const la = etaAlert(a, today), lb = etaAlert(b, today);
    const da = la?.level === 'OVERDUE' ? la.days : -1, db = lb?.level === 'OVERDUE' ? lb.days : -1;
    return db - da || at(b) - at(a);
  });
  const paged = usePaged(list, 10);
  const linkOf = (p: VendorPO) => { const so = salesOrders.find((o) => o.id === p.salesOrderId); const l = leads.find((x) => x.id === p.projectId); return so ? so.code : l ? l.company : '—'; };

  const progressCell = (p: VendorPO) => {
    const g = poProgress(p);
    return (
      <div className="flex items-center gap-2" title={`${g.pct.toFixed(0)}% đã về${g.transit ? `, ${g.transitPct.toFixed(0)}% đang về` : ''}`}>
        <div className="flex h-1 w-20 overflow-hidden rounded-full bg-[rgb(var(--ink)/0.08)]">
          <div style={{ width: `${g.pct}%`, background: 'rgb(var(--fg2))' }} />
          <div style={{ width: `${g.transitPct}%`, background: 'rgb(var(--faint))' }} />
        </div>
        <span className="font-mono text-xs tabular-nums text-[rgb(var(--fg2))]">{g.pct.toFixed(0)}% / {g.transitPct.toFixed(0)}%</span>
      </div>
    );
  };

  const sooner = [...soon].sort((a, b) => (poEta(a) ?? '').localeCompare(poEta(b) ?? ''))[0];
  return (
    <div className="space-y-4">
      <div className={kpiGrid('lg:grid-cols-4')}>
        <StatCard label="Đang vận chuyển" value={compact(transit.reduce((a, x) => a + shipValue(x.po, x.s), 0))} icon={Ship} color={C.blue} sub={`${transit.length} lô: ${transit.filter((x) => x.s.mode === 'SEA').length} đường biển, ${transit.filter((x) => x.s.mode === 'AIR').length} đường bay`} />
        <StatCard label="Sắp về 15 ngày" value={String(soon.length)} icon={CalendarDays} color={C.orange} sub={sooner ? `${compact(soon.reduce((a, p) => a + poProgress(p).value, 0))}, sớm nhất ${fmtDate(poEta(sooner))}` : 'Không có PO sắp về'} />
        <StatCard label="Trễ hạn" value={String(late.length)} icon={AlertTriangle} color={C.red} sub={late.length ? late.map((p) => p.code).join(', ') : 'Không có PO trễ'} />
        <StatCard label="Hãng còn nợ" value={compact(oweValue)} icon={Warehouse} color="#8B5CF6" sub="Giá trị chưa về kho của các PO đã đặt" />
      </div>

      {late.length > 0 && quick !== 'OVERDUE' && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-[rgb(var(--danger)/0.08)] px-4 py-2.5 text-[13px] text-[rgb(var(--danger-fg))]" role="alert">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1"><b>{late.length} PO đã quá ngày về:</b> {late.slice(0, 4).map((p) => `${p.code} (${etaAlert(p, today)?.text.toLowerCase()})`).join(', ')}{late.length > 4 ? '…' : ''}</span>
          <button className={cn(btnGhost, btnSm)} onClick={() => setQuick('OVERDUE')}>Xem PO trễ hạn</button>
        </div>
      )}

      <QuickChips items={PO_LIST_QUICK} value={quick} onChange={setQuick} counts={counts} red="OVERDUE" label="Lọc nhanh đơn đặt hàng" />

      <FilterBar q={q} onQ={setQ} placeholder="Tìm mã PO, NCC, SKU, số BL / AWB…" status={st} onStatus={setSt} statusOptions={([...PO_TAB, 'CANCELLED'] as PoStatus[]).map((x) => ({ value: x, label: PO_STATUS[x].label }))} extraActive={purpose !== 'ALL' ? 1 : 0}>
        <select className={cn(inputCls, 'w-full border-[rgb(var(--line))] bg-[rgb(var(--bg))] py-2 sm:w-auto')} value={purpose} onChange={(e) => setPurpose(e.target.value)} aria-label="Mục đích">
          <option value="ALL">Mọi mục đích</option>
          {(Object.keys(PO_PURPOSE) as PoPurpose[]).map((x) => <option key={x} value={x}>{PO_PURPOSE[x]}</option>)}
        </select>
      </FilterBar>

      <Panel>
        {/* Mobile */}
        <div className="space-y-2 md:hidden">
          {paged.slice.map((p) => {
            const eta = poEta(p);
            return (
              <button key={p.id} className="w-full rounded-md border border-[rgb(var(--line))] bg-[rgb(var(--surface))] p-3 text-left" onClick={() => setOpenPo(p.id)}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="font-medium">{p.code}</p><p className="truncate text-xs text-[rgb(var(--muted))]">{p.vendor || 'Chưa chọn NCC'} · {userName(p.requestedBy ?? p.createdBy) || '—'}</p></div>
                  <PoStatusChip po={p} />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[rgb(var(--muted))]">{eta && PO_INBOUND.includes(poStatusOf(p)) ? `Về ${fmtDate(eta)}` : `Ngày ${fmtDate(p.orderDate)}`}</span>
                  <PoEtaChip po={p} today={today} />
                  <span className="ml-auto font-semibold tabular-nums">{poProgress(p).value ? compact(poProgress(p).value) : '—'}</span>
                </div>
              </button>
            );
          })}
        </div>
        {/* Desktop: mỗi trường 1 cột; Mục đích, Liên kết là cột thêm (bộ chọn cột) */}
        <div className="hidden md:block">
          <Table stt={Math.max(0, paged.from - 1)} optional={[4, 5]} head={['Mã PO', 'Nhà cung cấp', 'Người đề xuất', 'Ngày', 'Mục đích', 'Đơn bán / dự án', <span key="v" className="block text-right">Giá trị</span>, 'Tiến độ nhận', 'Ngày về', 'Cảnh báo', 'Trạng thái', 'Thao tác']} minW={1040}>
            {paged.slice.map((p) => {
              const s = poStatusOf(p);
              const eta = poEta(p);
              const a = etaAlert(p, today);
              const ordered = PO_INBOUND.includes(s) || s === 'COMPLETED';
              return (
                <tr key={p.id} className={cn(rowCls, 'cursor-pointer', (s === 'CANCELLED' || s === 'REJECTED') && 'opacity-60')} onClick={() => setOpenPo(p.id)}>
                  <td className={tdFirst}><Code>{p.code}</Code></td>
                  <td className={tdCls}><span className="block max-w-[200px] truncate font-medium" title={p.vendor}>{p.vendor || <span className="font-normal text-[rgb(var(--muted))]">Chưa chọn</span>}</span></td>
                  <td className={tdCls}><span className="block max-w-[140px] truncate">{userName(p.requestedBy ?? p.createdBy) || '—'}</span></td>
                  <td className={cn(tdCls, 'font-mono text-xs text-[rgb(var(--fg2))]')} title={ordered ? 'Ngày đặt hàng' : 'Ngày đề xuất'}>{fmtDate(p.orderDate)}</td>
                  <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}>{PO_PURPOSE[p.purpose]}</td>
                  <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}><span className="block max-w-[160px] truncate">{linkOf(p)}</span></td>
                  <td className={cn(tdCls, 'text-right tabular-nums')}>{poProgress(p).value ? compact(poProgress(p).value) : '—'}</td>
                  <td className={tdCls}>{ordered ? progressCell(p) : <span className="text-[rgb(var(--muted))]">—</span>}</td>
                  <td className={cn(tdCls, 'font-mono text-xs tabular-nums', a?.level === 'OVERDUE' ? 'text-[rgb(var(--danger-fg))]' : 'text-[rgb(var(--fg2))]')}>{eta && (ordered || p.etaOriginal) ? fmtDate(eta) : '—'}</td>
                  <td className={tdCls}>{a ? <Chip tone={a.tone}>{a.text}</Chip> : <span className="text-[rgb(var(--muted))]">—</span>}</td>
                  <td className={tdCls}><PoStatusChip po={p} /></td>
                  <td className={tdLast} onClick={(e) => e.stopPropagation()}><div className="flex items-center justify-end gap-1.5"><CommentButton entity="po" entityId={p.id} title={`${p.code} · ${p.vendor}`} module="supply" /></div></td>
                </tr>
              );
            })}
          </Table>
        </div>
        {!list.length && (pos.some((p) => poStage(p) === 'PO')
          ? <EmptyState text={<>Không có đơn khớp bộ lọc.</>} art="search" />
          : <EmptyState text={<>Chưa có đơn đặt hàng</>} hint={<>Đơn đặt hàng xuất hiện ở đây khi Phòng Mua duyệt đặt hàng một đề xuất (tab Đề xuất mua hàng) hoặc Ban Lãnh Đạo duyệt đơn vượt thẩm quyền.</>} art="box" />)}
        <Pagination paged={paged} unit="đơn" />
      </Panel>
    </div>
  );
}

/** Ô chọn SKU có tìm kiếm theo mã, tên, thương hiệu */
export function SkuPicker({ value, onChange, exclude = [] }: { value: string; onChange: (sku: string) => void; exclude?: string[] }) {
  const { skus } = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const ref = useOutsideClose(open, () => setOpen(false));
  const cur = skus.find((s) => s.sku === value);
  const t = q.trim().toLowerCase();
  const opts = skus.filter((s) => !exclude.includes(s.sku) && (!t || [s.sku, s.name, s.brand, s.category].some((v) => v.toLowerCase().includes(t)))).slice(0, 8);
  const pick = (s: SkuItem) => { onChange(s.sku); setOpen(false); setQ(''); };
  return (
    <div className="relative" ref={ref} data-picker>
      <input
        className={cn(inputCls, 'py-1.5 text-xs')}
        value={open ? q : cur ? `${cur.sku} – ${cur.name}` : ''}
        placeholder="Tìm mã SKU hoặc tên hàng…"
        onFocus={() => { setOpen(true); setQ(''); setHi(0); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !open) { e.preventDefault(); setOpen(true); return; }
          if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, opts.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          if (e.key === 'Enter' && opts[hi]) { e.preventDefault(); pick(opts[hi]); }
          if (e.key === 'Escape') setOpen(false);
        }}
        role="combobox"
        aria-expanded={open}
        aria-label="Chọn SKU"
      />
      {open && (
        <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded border border-[rgb(var(--line))] bg-[rgb(var(--surface))] py-1 shadow-2xl" role="listbox">
          {opts.map((s, i) => (
            <li key={s.sku} role="option" aria-selected={i === hi}>
              <button className={cn('w-full px-3 py-2 text-left text-xs', i === hi ? 'bg-[rgb(var(--accent)/0.1)]' : 'hover:bg-[rgb(var(--raised))]')} onMouseEnter={() => setHi(i)} onMouseDown={(e) => { e.preventDefault(); pick(s); }}>
                <span className="code-chip">{s.sku}</span> <span className="text-[rgb(var(--fg))]">{s.name}</span>
                <span className="block text-[rgb(var(--muted))]">{s.brand}, {s.category}, {s.unit}, lead-time {s.leadTimeDays} ngày, tồn {s.stock.toLocaleString('vi-VN')}</span>
              </button>
            </li>
          ))}
          {!opts.length && <li className="px-3 py-3 text-xs text-[rgb(var(--muted))]">Không có SKU phù hợp. Thêm ở phân hệ Sản phẩm.</li>}
        </ul>
      )}
    </div>
  );
}

export function POFormModal({ id, onClose }: { id?: string; onClose: () => void }) {
  const { pos, setPos, skus, me, notify, budget, canDo } = useApp();
  const existing = pos.find((p) => p.id === id);
  const today = todayISO();
  const [vendor, setVendor] = useState(existing?.vendor ?? budget.vendor);
  const [orderDate, setOrderDate] = useState(existing?.orderDate ?? today);
  const [expectedDate, setExpectedDate] = useState(existing?.expectedDate ?? '');
  const [purpose, setPurpose] = useState<PoPurpose>(existing?.purpose ?? 'MIXED');
  const [note, setNote] = useState(existing?.note ?? '');
  const [lines, setLines] = useState<PoLine[]>(existing?.lines ?? [{ sku: '', qty: 0, unitPrice: 0, allocations: [] }]);
  const [touched, setTouched] = useState(false);
  const shippedOf = (sku: string) => existing ? existing.shipments.reduce((a, s) => a + (s.lines.find((x) => x.sku === sku)?.qty ?? 0), 0) : 0;
  const lead = Math.max(0, ...lines.map((l) => skus.find((s) => s.sku === l.sku)?.leadTimeDays ?? 0));
  const autoExpected = lead ? iso(new Date(new Date(`${orderDate}T12:00:00`).getTime() + lead * 864e5)) : '';
  const setLine = (i: number, p: Partial<PoLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const errs: string[] = [];
  const clean = lines.filter((l) => l.sku);
  if (vendor.trim().length < 2) errs.push('Nhập tên Hãng');
  if (!clean.length) errs.push('Chọn ít nhất 1 SKU');
  if (clean.some((l) => l.qty <= 0 || l.unitPrice <= 0)) errs.push('Số lượng và đơn giá phải lớn hơn 0');
  if (existing && clean.some((l) => l.qty < shippedOf(l.sku))) errs.push('Số lượng đặt không được nhỏ hơn số đã lên lịch giao');
  if (existing && existing.lines.some((l) => shippedOf(l.sku) > 0 && !clean.some((x) => x.sku === l.sku))) errs.push('Không xóa được SKU đã có đợt hàng');
  const total = clean.reduce((a, l) => a + l.qty * l.unitPrice, 0);

  const save = () => {
    setTouched(true);
    if (errs.length) return;
    const fixed = clean.map((l) => ({ ...l, allocations: l.allocations.filter((a) => a.qty > 0).slice(), qty: l.qty }));
    if (existing) {
      setPos((all) => all.map((p) => (p.id === existing.id ? { ...p, vendor: vendor.trim(), orderDate, expectedDate: expectedDate || autoExpected, purpose, note: note.trim(), lines: fixed } : p)));
      notify(`Đã cập nhật ${existing.code}`, 'teal');
    } else {
      const prefix = /hilti/i.test(vendor) ? 'HILTI' : budget.vendorCode;
      const seq = Math.max(0, ...pos.map((p) => Number(p.code.match(/(\d+)$/)?.[1] ?? 0))) + 1;
      const code = `PO-${prefix}-${orderDate.slice(0, 4)}-${String(seq).padStart(4, '0')}`;
      setPos((all) => [{ id: uid('po'), code, vendor: vendor.trim(), orderDate, expectedDate: expectedDate || autoExpected || orderDate, purpose, note: note.trim(), lines: fixed, shipments: [], createdBy: me.id }, ...all]);
      notify(`Đã tạo ${code}, ${compact(total)}. Thêm các đợt hàng về khi Hãng xác nhận lịch giao.`, 'teal');
    }
    onClose();
  };

  return (
    <Modal title={existing ? `Sửa ${existing.code}` : 'Tạo PO đặt Hãng'} onClose={onClose} wide footer={<><span className="mr-auto self-center text-sm tabular-nums">Tổng giá trị: <b>{vnd(total)}</b></span><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} onClick={save}>{existing ? 'Lưu' : 'Tạo PO'}</button></>}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Field label="Hãng / nhà cung cấp" className="sm:col-span-2"><input className={inputCls} value={vendor} onChange={(e) => setVendor(e.target.value)} list="vendor-list" /></Field>
        <datalist id="vendor-list">{Array.from(new Set([budget.vendor, ...pos.map((p) => p.vendor)])).map((v) => <option key={v} value={v} />)}</datalist>
        <Field label="Ngày đặt"><input className={inputCls} type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} /></Field>
        <Field label="Dự kiến về đủ" hint={autoExpected ? `Theo lead-time dài nhất ${lead} ngày: ${fmtDate(autoExpected)}` : undefined}><input className={inputCls} type="date" value={expectedDate || autoExpected} onChange={(e) => setExpectedDate(e.target.value)} /></Field>
        <Field label="Mục đích" className="sm:col-span-2">
          <select className={inputCls} value={purpose} onChange={(e) => setPurpose(e.target.value as PoPurpose)}>
            {(Object.keys(PO_PURPOSE) as PoPurpose[]).map((x) => <option key={x} value={x}>{PO_PURPOSE[x]}</option>)}
          </select>
        </Field>
        <Field label="Ghi chú" className="sm:col-span-2"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <h3 className="mb-2 mt-5 text-sm font-semibold">Sản phẩm đặt (chọn từ danh mục SKU)</h3>
      <div className="space-y-2">
        {lines.map((l, i) => {
          const k = skus.find((s) => s.sku === l.sku);
          const shipped = shippedOf(l.sku);
          return (
            <div key={i} className="grid grid-cols-12 items-start gap-2 rounded bg-[rgb(var(--raised))] p-2">
              <div className="col-span-12 sm:col-span-6">
                <SkuPicker value={l.sku} exclude={lines.filter((_, j) => j !== i).map((x) => x.sku)} onChange={(sku) => setLine(i, { sku, unitPrice: l.unitPrice || (canDo('price.viewCost') ? skus.find((s) => s.sku === sku)?.costPrice : 0) || 0 })} />
                {k && <p className="mt-1 text-[11px] text-[rgb(var(--muted))]">{k.unit}, tồn {k.stock.toLocaleString('vi-VN')} (min {k.minStock}, max {k.maxStock}){shipped ? `, đã lên lịch ${shipped}` : ''}</p>}
              </div>
              <input className={cn(inputCls, 'col-span-4 py-1.5 text-xs sm:col-span-2')} type="number" min={0} placeholder="SL" value={l.qty || ''} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} aria-label="Số lượng" />
              <input className={cn(inputCls, 'col-span-6 py-1.5 text-xs tabular-nums sm:col-span-3')} inputMode="numeric" placeholder="Đơn giá" value={l.unitPrice ? new Intl.NumberFormat('vi-VN').format(l.unitPrice) : ''} onChange={(e) => setLine(i, { unitPrice: digits(e.target.value) })} aria-label="Đơn giá" />
              <button className="col-span-2 flex justify-center pt-2 text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))] disabled:opacity-40 sm:col-span-1" disabled={shipped > 0} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label="Xóa dòng"><Trash2 className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
      <button className={cn(btnGhost, btnSm, 'mt-2')} onClick={() => setLines((ls) => [...ls, { sku: '', qty: 0, unitPrice: 0, allocations: [] }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm SKU</button>
      {touched && errs.length > 0 && <ul className="mt-3 space-y-0.5 text-xs text-[rgb(var(--danger-fg))]">{errs.map((x) => <li key={x}>{x}</li>)}</ul>}
    </Modal>
  );
}

export function ShipmentModal({ poId, shipmentId, onClose }: { poId: string; shipmentId?: string; onClose: () => void }) {
  const { pos, setPos, skus, notify } = useApp();
  const po = pos.find((p) => p.id === poId)!;
  const existing = po.shipments.find((s) => s.id === shipmentId);
  const otherQty = (sku: string) => po.shipments.filter((s) => s.id !== shipmentId).reduce((a, s) => a + (s.lines.find((x) => x.sku === sku)?.qty ?? 0), 0);
  const [code, setCode] = useState(existing?.code ?? `Đợt ${po.shipments.length + 1}`);
  const [mode, setMode] = useState<ShipMode>(existing?.mode ?? 'SEA');
  const [docNo, setDocNo] = useState(existing?.docNo ?? '');
  const [etd, setEtd] = useState(existing?.etd ?? '');
  const [eta, setEta] = useState(existing?.eta ?? '');
  const [status, setStatus] = useState<ShipmentStatus>(existing?.status ?? 'PLANNED');
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(po.lines.map((l) => [l.sku, existing ? existing.lines.find((x) => x.sku === l.sku)?.qty ?? 0 : Math.max(0, l.qty - otherQty(l.sku))])));
  const [touched, setTouched] = useState(false);
  const errs: string[] = [];
  if (!eta) errs.push('Nhập ETA');
  if (etd && eta && etd > eta) errs.push('ETD phải trước ETA');
  if (status !== 'PLANNED' && !docNo.trim()) errs.push(`Nhập số ${mode === 'AIR' ? 'AWB' : 'vận đơn BL'} khi hàng đã xuất`);
  po.lines.forEach((l) => { if ((qty[l.sku] ?? 0) + otherQty(l.sku) > l.qty) errs.push(`${l.sku}: vượt số lượng đặt (còn ${l.qty - otherQty(l.sku)})`); });
  if (!Object.values(qty).some((v) => v > 0)) errs.push('Nhập số lượng ít nhất 1 SKU');

  const save = () => {
    setTouched(true);
    if (errs.length) return;
    const s: Shipment = { id: existing?.id ?? uid('s'), code: code.trim() || 'Đợt', mode, docNo: docNo.trim(), etd: etd || undefined, eta, status, receivedAt: existing?.receivedAt, lines: po.lines.filter((l) => (qty[l.sku] ?? 0) > 0).map((l) => ({ sku: l.sku, qty: qty[l.sku] })) };
    setPos((all) => all.map((p) => (p.id === po.id ? { ...p, shipments: existing ? p.shipments.map((x) => (x.id === s.id ? s : x)) : [...p.shipments, s] } : p)));
    notify(`${po.code}: ${existing ? 'đã cập nhật' : 'đã thêm'} ${s.code}, ETA ${fmtDate(eta)}`, 'teal');
    onClose();
  };

  return (
    <Modal title={`${existing ? 'Sửa' : 'Thêm'} đợt hàng về: ${po.code}`} onClose={onClose} wide footer={<><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} onClick={save}>Lưu</button></>}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Field label="Tên đợt"><input className={inputCls} value={code} onChange={(e) => setCode(e.target.value)} /></Field>
        <Field label="Phương thức">
          <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value as ShipMode)}>
            {(Object.keys(SHIP_MODE) as ShipMode[]).map((m) => <option key={m} value={m}>{SHIP_MODE[m].label}</option>)}
          </select>
        </Field>
        <Field label={mode === 'AIR' ? 'Số AWB' : 'Số vận đơn (BL)'}><input className={cn(inputCls, 'font-mono')} value={docNo} onChange={(e) => setDocNo(e.target.value.toUpperCase())} /></Field>
        <Field label="ETD (ngày xuất)"><input className={inputCls} type="date" value={etd} onChange={(e) => setEtd(e.target.value)} /></Field>
        <Field label="ETA (dự kiến về) *"><input className={inputCls} type="date" value={eta} onChange={(e) => setEta(e.target.value)} /></Field>
        <Field label="Trạng thái">
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as ShipmentStatus)} disabled={existing?.status === 'RECEIVED'}>
            {(Object.keys(SHIPMENT_STATUS) as ShipmentStatus[]).filter((x) => x !== 'RECEIVED' || existing?.status === 'RECEIVED').map((x) => <option key={x} value={x}>{SHIPMENT_STATUS[x].label}</option>)}
          </select>
        </Field>
      </div>
      <p className="mt-2 text-xs text-[rgb(var(--muted))]">Nhập kho bằng nút "Nhập kho" ở danh sách đợt hàng để cộng phần tồn tự do vào tồn kho.</p>
      <h3 className="mb-2 mt-4 text-sm font-semibold">Số lượng trong đợt này</h3>
      <div className="space-y-2">
        {po.lines.map((l) => (
          <div key={l.sku} className="flex items-center gap-3 rounded bg-[rgb(var(--raised))] px-3 py-2 text-sm">
            <div className="min-w-0 flex-1"><p className="code-chip">{l.sku}</p><p className="truncate text-xs text-[rgb(var(--muted))]">{skus.find((s) => s.sku === l.sku)?.name}, đặt {l.qty}, các đợt khác {otherQty(l.sku)}</p></div>
            <input className={cn(inputBase, 'w-28 py-1.5 text-right text-xs tabular-nums')} type="number" min={0} max={l.qty - otherQty(l.sku)} value={qty[l.sku] ?? 0} onChange={(e) => setQty({ ...qty, [l.sku]: Number(e.target.value) })} aria-label={`Số lượng ${l.sku}`} />
          </div>
        ))}
      </div>
      {touched && errs.length > 0 && <ul className="mt-3 space-y-0.5 text-xs text-[rgb(var(--danger-fg))]">{errs.map((x) => <li key={x}>{x}</li>)}</ul>}
    </Modal>
  );
}

export function AllocationModal({ poId, sku, onClose }: { poId: string; sku: string; onClose: () => void }) {
  const { pos, setPos, leads, customers, skus, notify } = useApp();
  const po = pos.find((p) => p.id === poId)!;
  const line = po.lines.find((l) => l.sku === sku)!;
  const [rows, setRows] = useState<PoAllocation[]>(line.allocations);
  // Phần đã nhập kho theo từng đích bị khóa: chỉ sửa được phần chưa về
  const lockedOf = (kind: PoAllocation['kind'], refId: string) => receivedReservedFor(po, sku, kind, refId);
  const lockErr = line.allocations
    .filter((a) => lockedOf(a.kind, a.refId) > 0)
    .find((a) => (rows.find((r) => r.kind === a.kind && r.refId === a.refId)?.qty ?? 0) < lockedOf(a.kind, a.refId));
  const projects = leads.filter((l) => ['ACCEPTED', 'QUOTED', 'WON'].includes(l.status));
  const used = rows.reduce((a, r) => a + r.qty, 0);
  const over = used > line.qty;
  const dupKey = new Set<string>();
  const dup = rows.some((r) => { const k = r.kind + r.refId; if (dupKey.has(k)) return true; dupKey.add(k); return false; });
  const setRow = (i: number, p: Partial<PoAllocation>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const save = () => {
    if (over || dup || rows.some((r) => !r.refId || r.qty <= 0)) return notify('Kiểm tra lại phân bổ: chọn đích, số lượng > 0, không trùng và không vượt số đặt', 'red');
    if (lockErr) return notify(`Không giảm dưới số đã nhập kho giữ chỗ (${lockedOf(lockErr.kind, lockErr.refId)}). Phần đã về kho xử lý ở tab Kho & giữ chỗ.`, 'red');
    setPos((all) => all.map((p) => (p.id === po.id ? { ...p, lines: p.lines.map((l) => (l.sku === sku ? { ...l, allocations: rows } : l)) } : p)));
    notify(`Đã phân bổ ${sku}: giữ chỗ ${used}, tồn tự do ${line.qty - used}`, 'teal');
    onClose();
  };

  return (
    <Modal title={`Phân bổ giữ chỗ: ${sku}`} onClose={onClose} wide footer={<><span className={cn('mr-auto self-center text-sm tabular-nums', over && 'text-[rgb(var(--danger-fg))]')}>Giữ chỗ {used} / {line.qty}, tồn tự do {Math.max(0, line.qty - used)}</span><button className={btnGhost} onClick={onClose}>Hủy</button><button className={btnPrimary} onClick={save}>Lưu phân bổ</button></>}>
      <p className="mb-3 text-sm text-[rgb(var(--muted))]">{skus.find((s) => s.sku === sku)?.name}, PO {po.code}. Hàng về theo từng đợt được lấp vào các suất giữ chỗ theo thứ tự dưới đây; phần còn lại nhập tồn kho tự do.</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-12 items-center gap-2 rounded bg-[rgb(var(--raised))] p-2">
            <select className={cn(inputCls, 'col-span-4 py-1.5 text-xs sm:col-span-3')} value={r.kind} onChange={(e) => setRow(i, { kind: e.target.value as PoAllocation['kind'], refId: '' })} aria-label="Loại đích">
              <option value="LEAD">Dự án</option>
              <option value="CUSTOMER">Khách hàng / đại lý</option>
            </select>
            <select className={cn(inputCls, 'col-span-8 py-1.5 text-xs sm:col-span-6')} value={r.refId} onChange={(e) => setRow(i, { refId: e.target.value })} aria-label="Đích giữ chỗ">
              <option value="">Chọn…</option>
              {r.kind === 'LEAD' ? projects.map((l) => <option key={l.id} value={l.id}>{l.company}: {l.boqNote}</option>) : customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input className={cn(inputCls, 'col-span-9 py-1.5 text-right text-xs tabular-nums sm:col-span-2')} type="number" min={lockedOf(r.kind, r.refId)} value={r.qty || ''} onChange={(e) => setRow(i, { qty: Number(e.target.value) })} aria-label="Số lượng giữ" />
            <button className="col-span-3 flex justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))] disabled:opacity-30 sm:col-span-1" disabled={lockedOf(r.kind, r.refId) > 0} title={lockedOf(r.kind, r.refId) > 0 ? 'Đã có hàng nhập kho cho đích này' : undefined} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} aria-label="Xóa dòng"><Trash2 className="h-4 w-4" /></button>
            {lockedOf(r.kind, r.refId) > 0 && <p className="col-span-12 text-[11px] text-[rgb(var(--accent-fg))]">Đã nhập kho giữ chỗ {lockedOf(r.kind, r.refId).toLocaleString('vi-VN')} (khóa), chỉ chỉnh được phần chưa về.</p>}
          </div>
        ))}
      </div>
      <button className={cn(btnGhost, btnSm, 'mt-2')} onClick={() => setRows((rs) => [...rs, { kind: 'LEAD', refId: '', qty: 0 }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm giữ chỗ</button>
      {dup && <p className="mt-2 text-xs text-[rgb(var(--danger-fg))]">Có đích giữ chỗ bị trùng.</p>}
    </Modal>
  );
}

