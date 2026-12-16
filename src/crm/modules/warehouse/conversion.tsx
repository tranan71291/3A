'use client';

import { AlertTriangle, Check, Layers, PackageCheck, Pencil, Play, Plus, Send, Trash2, XCircle } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Fab, Pagination, usePaged } from '../../components/controls';
import { Drawer } from '../../components/drawer';
import { FilterBar } from '../../components/filters';
import { Chip, Code, EmptyState, Field, MoneyInput, Panel, StatCard, Table, useSticky } from '../../components/ui';
import { btnGhost, btnPrimary, btnSm, C, fmtDate, fmtDT, fmtN, inputCls, iso, kpiGrid, rowCls, tdCls, tdFirst, tdLast, todayISO, useApp, vnd } from '../../lib/core';
import { CONV_GROUP, CONV_STATUS, convCoverage, convEta, convPos, convSaleStatus, findUsedWh, planConversion, SURPLUS_CLASS, suggestSources, USED_WH_NAME, type SurplusInput } from '../../lib/domain/conversion';
import { etaAlert, PO_INBOUND, PO_STATUS, poEta, poStatusOf } from '../../lib/domain/purchase';
import type { ConversionOrder, ConvGroup, ConvLine, ConvStatus, ConvSurplusClass, SalesOrder, Tone } from '../../lib/types';
import { cn } from '../../lib/utils';
import { SkuPicker } from '../supply/purchase-orders';

// =====================================================================
//  v67: LỆNH CHUYỂN ĐỔI / TÁCH–GHÉP (Kho hàng › Chuyển đổi / Tách–ghép)
//  - Danh sách: mỗi trường 1 cột, bộ lọc trạng thái gom trong nút phễu (v49); bấm dòng mở bảng trượt phải.
//  - Bảng trượt (dùng chung cho Kho, Đơn bán, Hàng giữ chỗ, Đề xuất mua): tạo / sửa nháp, xem trước chênh lệch 3 màu,
//    xác nhận (giữ hàng), tạo đề xuất mua, bắt đầu, xác nhận hoàn thành (Thủ kho) và hủy — nhập ngay trong bảng, không mở popup chồng.
//  - Người không có quyền xem giá vốn không thấy giá vốn nguồn / đích, đơn giá vật tư, giá trị hao hụt.
// =====================================================================

export function ConvStatusChip({ o }: { o: Pick<ConversionOrder, 'status'> }) {
  const s = CONV_STATUS[o.status];
  return <Chip tone={s.tone}>{s.label}</Chip>;
}

const GROUP_ROW: Record<ConvGroup, string> = {
  SURPLUS: 'bg-[rgb(var(--secondary)/0.06)]',
  FROM_STOCK: 'bg-[rgb(var(--ok)/0.07)]',
  PURCHASE: 'bg-[rgb(var(--danger)/0.06)]',
  SAME: '',
};

/** Danh sách lệnh (tab Kho hàng › Chuyển đổi / Tách–ghép) */
export function ConversionList() {
  const { conversionOrders, skus, salesOrders, reservations, pos, userName, canDo, setOpenConv, startConversion } = useApp();
  const [q, setQ] = useSticky('ConversionList.q', '');
  const [st, setSt] = useSticky<string>('ConversionList.st', 'OPEN');
  const canCreate = canDo('conversion.manage');
  const nameOf = (code: string) => skus.find((k) => k.sku === code)?.name ?? '';
  const soOf = (o: ConversionOrder) => salesOrders.find((s) => s.id === o.salesOrderId);
  const open = (o: ConversionOrder) => o.status !== 'COMPLETED' && o.status !== 'CANCELLED';
  const since30 = Date.now() - 30 * 864e5;
  const list = conversionOrders.filter((o) => {
    const t = q.trim().toLowerCase();
    return (!t || [o.code, o.sourceSku, o.targetSku, nameOf(o.sourceSku), nameOf(o.targetSku), soOf(o)?.code, soOf(o)?.customer].some((v) => (v ?? '').toLowerCase().includes(t)))
      && (st === 'ALL' || (st === 'OPEN' ? open(o) : o.status === st));
  }).sort((a, b) => Number(open(b)) - Number(open(a)) || b.createdAt - a.createdAt);
  const paged = usePaged(list, 15);
  const waitBuy = (o: ConversionOrder) => (o.status === 'WAITING_MATERIAL' ? convCoverage(o, reservations, pos).waitingBuy : 0);
  const count = (s: ConvStatus) => conversionOrders.filter((o) => o.status === s).length;

  return (
    <div className="space-y-4">
      <div className={kpiGrid('lg:grid-cols-4')}>
        <StatCard label="Nháp" value={String(count('DRAFT'))} icon={Pencil} color={C.blue} sub="Chưa giữ hàng" />
        <StatCard label="Chờ vật tư" value={String(count('WAITING_MATERIAL'))} icon={AlertTriangle} color={C.orange} sub={`${conversionOrders.filter((o) => o.status === 'WAITING_MATERIAL' && convCoverage(o, reservations, pos).ready).length} lệnh đã đủ, chờ bắt đầu`} />
        <StatCard label="Đang thực hiện" value={String(count('IN_PROGRESS'))} icon={Play} color={C.teal} sub="Chờ Thủ kho xác nhận hoàn thành" />
        <StatCard label="Hoàn thành 30 ngày" value={String(conversionOrders.filter((o) => o.status === 'COMPLETED' && (o.completion?.at ?? 0) >= since30).length)} icon={PackageCheck} color="#8B5CF6" sub={`${count('CANCELLED')} lệnh đã hủy`} />
      </div>

      <FilterBar q={q} onQ={(v) => { setQ(v); paged.setPage(1); }} placeholder="Tìm mã lệnh, mã / tên sản phẩm, đơn bán…" status={st} onStatus={(v) => { setSt(v); paged.setPage(1); }} statusLabel="Tất cả trạng thái"
        statusOptions={[{ value: 'OPEN', label: 'Đang mở' }, ...(Object.keys(CONV_STATUS) as ConvStatus[]).map((s) => ({ value: s, label: CONV_STATUS[s].label }))]}
        actions={<button className={cn(btnPrimary, btnSm, 'max-md:hidden')} disabled={!canCreate} onClick={() => startConversion()} title={canCreate ? undefined : 'Cần quyền lệnh chuyển đổi'}><Plus className="h-3.5 w-3.5" aria-hidden />Tạo lệnh chuyển đổi</button>} />

      <Panel>
        <div className="space-y-2 md:hidden">
          {paged.slice.map((o) => (
            <button key={o.id} className="w-full rounded-md border border-[rgb(var(--line))] bg-[rgb(var(--surface))] p-3 text-left" onClick={() => setOpenConv(o.id)}>
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-medium">{o.code}</p><p className="truncate text-xs text-[rgb(var(--muted))]">{o.sourceSku} → {o.targetSku} · {fmtN(o.qty)}</p></div><ConvStatusChip o={o} /></div>
              {waitBuy(o) > 0 && <p className="mt-1.5 text-xs text-[rgb(var(--accent-fg))]">Chờ mua {waitBuy(o)} vật tư</p>}
            </button>
          ))}
        </div>
        <div className="hidden md:block">
          <Table stt={Math.max(0, paged.from - 1)} optional={[7]} head={['Mã lệnh', 'Ngày tạo', 'Sản phẩm nguồn', 'Sản phẩm đích', <span key="n" className="block text-right">Số lượng</span>, 'Vật tư', 'Đơn bán', 'Người tạo', 'Trạng thái']} minW={960}>
            {paged.slice.map((o) => {
              const so = soOf(o);
              const wb = waitBuy(o);
              return (
                <tr key={o.id} className={cn(rowCls, 'cursor-pointer', o.status === 'CANCELLED' && 'opacity-60')} onClick={() => setOpenConv(o.id)}>
                  <td className={tdFirst}><Code>{o.code}</Code></td>
                  <td className={cn(tdCls, 'font-mono text-xs text-[rgb(var(--fg2))]')}>{fmtDate(iso(new Date(o.createdAt)))}</td>
                  <td className={tdCls}><span className="block max-w-[190px] truncate" title={nameOf(o.sourceSku)}>{o.sourceSku}</span></td>
                  <td className={tdCls}><span className="block max-w-[190px] truncate font-medium" title={nameOf(o.targetSku)}>{o.targetSku}</span></td>
                  <td className={cn(tdCls, 'text-right tabular-nums')}>{fmtN(o.qty)}</td>
                  <td className={tdCls}>{o.status === 'WAITING_MATERIAL' ? (wb ? <Chip tone="orange">Chờ mua {wb}</Chip> : <Chip tone="blue">Đủ, chờ bắt đầu</Chip>) : <span className="text-[rgb(var(--muted))]">—</span>}</td>
                  <td className={tdCls}>{so ? <Code>{so.code}</Code> : <span className="text-[rgb(var(--muted))]">—</span>}</td>
                  <td className={tdCls}><span className="block max-w-[140px] truncate">{userName(o.requestedBy) || '—'}</span></td>
                  <td className={tdLast}><ConvStatusChip o={o} /></td>
                </tr>
              );
            })}
          </Table>
        </div>
        {!list.length && <EmptyState text={conversionOrders.length ? <>Không có lệnh khớp bộ lọc.</> : <>Chưa có lệnh chuyển đổi / tách–ghép</>} hint={conversionOrders.length ? undefined : <>Chuyển sản phẩm có sẵn sang mã khác bằng cách tháo / lắp vật tư theo định mức (VD hạ cấu hình A+ → A). Cần định mức vật tư cho cả hai mã ở Sản phẩm.</>} art={conversionOrders.length ? 'search' : 'box'} action={conversionOrders.length || !canCreate ? undefined : 'Tạo lệnh'} onAction={() => startConversion()} />}
        <Pagination paged={paged} unit="lệnh" />
      </Panel>
      <Fab label="Tạo lệnh chuyển đổi" onClick={() => startConversion()} disabled={!canCreate} />
    </div>
  );
}

/** Bảng chênh lệch vật tư: xanh dương = thừa, xanh lá = lấy từ tồn, đỏ = phải mua */
function DiffTable({ lines, cost, extra }: { lines: ConvLine[]; cost: boolean; extra?: (l: ConvLine) => ReactNode }) {
  const { skus } = useApp();
  const unit = (s: string) => skus.find((k) => k.sku === s)?.unit ?? '';
  if (!lines.length) return <p className="text-sm text-[rgb(var(--muted))]">Chọn sản phẩm nguồn, đích (đều có định mức) và số lượng để xem chênh lệch.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="dt w-full min-w-[620px] text-[13px]">
        <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left">
          <th className="py-1.5 pr-2 font-medium">Mã vật tư</th><th className="px-2 text-right font-medium">ĐM nguồn</th><th className="px-2 text-right font-medium">ĐM đích</th><th className="px-2 text-right font-medium">Chênh lệch</th><th className="px-2 text-right font-medium">Khả dụng</th><th className="px-2 text-right font-medium">Lấy từ tồn</th><th className="px-2 text-right font-medium">Phải mua</th>{cost && <th className="px-2 text-right font-medium">Giá vốn</th>}<th className="pl-2 font-medium">Nhóm</th>
          {extra && <th className="pl-2 font-medium" />}
        </tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.sku} className={cn('border-b border-[rgb(var(--ink)/0.05)]', GROUP_ROW[l.group])}>
              <td className="whitespace-nowrap py-1.5 pr-2"><span className="font-mono text-xs">{l.sku}</span> <span className="text-xs text-[rgb(var(--muted))]">{unit(l.sku)}</span></td>
              <td className="px-2 text-right tabular-nums">{fmtN(l.srcQty)}</td>
              <td className="px-2 text-right tabular-nums">{fmtN(l.tgtQty)}</td>
              <td className={cn('px-2 text-right font-medium tabular-nums', l.delta > 0 ? 'text-[rgb(var(--danger-fg))]' : l.delta < 0 ? 'text-[rgb(var(--secondary-fg))]' : 'text-[rgb(var(--muted))]')}>{l.delta > 0 ? '+' : ''}{fmtN(l.delta)}</td>
              <td className="px-2 text-right tabular-nums text-[rgb(var(--fg2))]">{l.delta > 0 ? fmtN(l.available) : '—'}</td>
              <td className="px-2 text-right tabular-nums">{l.qtyFromStock ? fmtN(l.qtyFromStock) : '—'}</td>
              <td className={cn('px-2 text-right tabular-nums', l.qtyToPurchase > 0 && 'font-semibold text-[rgb(var(--danger-fg))]')}>{l.qtyToPurchase ? fmtN(l.qtyToPurchase) : '—'}</td>
              {cost && <td className="px-2 text-right tabular-nums text-[rgb(var(--fg2))]">{fmtN(l.unitCost)}</td>}
              <td className="whitespace-nowrap pl-2"><Chip tone={CONV_GROUP[l.group].tone}>{CONV_GROUP[l.group].label}</Chip></td>
              {extra && <td className="pl-2">{extra(l)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Giá vốn dự kiến / SP đích (chỉ người được xem giá vốn) */
function CostBox({ src, removed, added, labor, target, note }: { src: number; removed: number; added: number; labor: number; target: number; note?: string }) {
  const r = (k: string, v: string, strong = false) => <div className={cn('flex justify-between gap-3 py-1 text-[13px]', strong && 'border-t border-[rgb(var(--line))] pt-1.5 font-semibold')}><span className={strong ? '' : 'text-[rgb(var(--muted))]'}>{k}</span><span className="tabular-nums">{v}</span></div>;
  return (
    <div className="rounded-lg bg-[rgb(var(--raised))] px-3 py-2">
      {r('Giá vốn SP nguồn', vnd(src))}
      {r('− Vật tư tháo ra / SP', vnd(removed))}
      {r('+ Vật tư lắp thêm / SP', vnd(added))}
      {r('+ Nhân công / SP', vnd(labor))}
      {r('Giá vốn SP đích', vnd(target), true)}
      {note && <p className="mt-1 text-[11.5px] text-[rgb(var(--muted))]">{note}</p>}
    </div>
  );
}

type Mode = null | 'cancel' | 'complete' | 'delete';
type Form = { sourceSku: string; targetSku: string; qty: number; laborCost: number; note: string };

/** Bảng trượt chi tiết / tạo lệnh. id = 'new': tạo mới (điền sẵn từ convPreset) */
export function ConversionDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { conversionOrders, skus, warehouses, reservations, stockVouchers, salesOrders, pos, me, canDo, userName, saveConversion, convAction, convPreset, setOpenConv, go, setOpenSale, setOpenPo, canSee } = useApp();
  const o = id === 'new' ? undefined : conversionOrders.find((x) => x.id === id);
  const preset = id === 'new' ? convPreset ?? {} : {};
  const [edit, setEdit] = useState(id === 'new');
  const [f, setF] = useState<Form>(() => ({ sourceSku: o?.sourceSku ?? preset.sourceSku ?? '', targetSku: o?.targetSku ?? preset.targetSku ?? '', qty: o?.qty ?? preset.qty ?? 1, laborCost: o?.laborCost ?? preset.laborCost ?? 0, note: o?.note ?? preset.note ?? '' }));
  const canPropose = canDo('po.request') || canDo('po.manage');
  const [createPr, setCreatePr] = useState(canPropose);
  const [mode, setMode] = useState<Mode>(null);
  const [text, setText] = useState('');
  const [surplus, setSurplus] = useState<Record<string, SurplusInput>>({});
  const data = { skus, warehouses, reservations, stockVouchers, salesOrders };
  if (id !== 'new' && !o) return null;
  if (!me) return null;

  const viewCost = canDo('price.viewCost');
  const manage = canDo('conversion.manage');
  const keeper = canDo('stock.approve') || warehouses.find((w) => w.main)?.managerId === me.id;
  const soId = o?.salesOrderId ?? preset.salesOrderId;
  const so = salesOrders.find((s) => s.id === soId);
  const skuOf = (c: string) => skus.find((k) => k.sku === c);
  const nameOf = (c: string) => skuOf(c)?.name ?? 'Mã đã xóa khỏi danh mục';
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  // Nháp / đang sửa: tính trực tiếp theo tồn hiện tại; đã xác nhận: số chốt trên lệnh
  const live = !o || o.status === 'DRAFT';
  const plan = live ? planConversion({ ...(edit ? f : o!), id: o?.id }, data) : null;
  const lines = plan ? plan.lines : o!.lines;
  const cover = o && (o.status === 'WAITING_MATERIAL' || o.status === 'IN_PROGRESS') ? convCoverage(o, reservations, pos) : null;
  const myPos = o ? convPos(o.id, pos) : [];
  const eta = o ? convEta(o.id, pos) : undefined;
  const sugg = edit && f.targetSku && f.qty > 0 ? suggestSources(f.targetSku, f.qty, data, 4) : [];
  const surplusLines = lines.filter((l) => l.delta < 0);
  const usedWh = findUsedWh(warehouses);

  const draftOf = (): ConversionOrder => ({
    id: o?.id ?? '', code: o?.code ?? '', status: 'DRAFT', whId: o?.whId ?? '', sourceSku: f.sourceSku, targetSku: f.targetSku, qty: Math.floor(Number(f.qty) || 0), laborCost: Number(f.laborCost) || 0, note: f.note,
    ...(soId ? { salesOrderId: soId } : {}), ...((o?.salesLineId ?? preset.salesLineId) ? { salesLineId: o?.salesLineId ?? preset.salesLineId } : {}),
    lines: [], sourceUnitCost: 0, targetUnitCost: 0, requestedBy: o?.requestedBy ?? me.id, createdAt: o?.createdAt ?? 0,
  });
  const saveDraft = (confirm: boolean) => {
    const saved = saveConversion(draftOf());
    if (!saved) return;
    if (confirm) convAction(saved.id, { type: 'CONFIRM', createPr: createPr && canPropose }, saved);
    setEdit(false);
    if (id === 'new') setOpenConv(saved.id);
  };
  const act = (a: Parameters<typeof convAction>[1]) => { if (convAction(o!.id, a)) { setMode(null); setText(''); } };
  const startComplete = () => { setSurplus(Object.fromEntries(surplusLines.map((l) => [l.sku, { sku: l.sku, actual: -l.delta, cls: 'NEW' as ConvSurplusClass }]))); setMode('complete'); };
  const doComplete = () => act({ type: 'COMPLETE', surplus: surplusLines.map((l) => surplus[l.sku] ?? { sku: l.sku, actual: 0, cls: 'SCRAP' as ConvSurplusClass }) });
  const openSale = (s: SalesOrder) => { onClose(); go('sales'); setOpenSale(s.id); };
  const openPo = (pid: string) => { onClose(); go('supply'); setOpenPo(pid); };

  const row = (k: string, v: ReactNode) => <div className="flex justify-between gap-3 border-b border-[rgb(var(--ink)/0.06)] py-1.5 text-sm"><dt className="shrink-0 text-[rgb(var(--muted))]">{k}</dt><dd className="min-w-0 text-right">{v}</dd></div>;
  const box = (tone: Tone, children: ReactNode) => (
    <div className={cn('mb-3 rounded-lg px-3 py-2.5 text-[13px]', tone === 'red' ? 'bg-[rgb(var(--danger)/0.08)] text-[rgb(var(--danger-fg))]' : tone === 'orange' ? 'bg-[rgb(var(--accent)/0.08)]' : tone === 'teal' ? 'bg-[rgb(var(--ok)/0.1)]' : tone === 'blue' ? 'bg-[rgb(var(--secondary)/0.08)]' : 'bg-[rgb(var(--raised))] text-[rgb(var(--fg2))]')} role={tone === 'red' ? 'alert' : undefined}>{children}</div>
  );
  const B = (label: string, onClick: () => void, opts: { icon?: typeof Check; primary?: boolean; danger?: boolean; disabled?: boolean; title?: string } = {}) => (
    <button key={label} className={cn(opts.primary ? btnPrimary : btnGhost, opts.danger && 'hover:text-[rgb(var(--danger-fg))]')} disabled={opts.disabled} title={opts.title} onClick={onClick}>{opts.icon && <opts.icon className="h-4 w-4" aria-hidden />}{label}</button>
  );

  // ---- Chân bảng: nút theo trạng thái / quyền; thao tác cần lý do nhập ngay tại chân ----
  const buttons: ReactNode[] = [];
  if (edit) {
    buttons.push(B(id === 'new' ? 'Đóng' : 'Hủy sửa', () => (id === 'new' ? onClose() : setEdit(false))));
    buttons.push(B('Lưu nháp', () => saveDraft(false), { disabled: !manage || !!plan?.errors.length }));
    buttons.push(B('Lưu & xác nhận lệnh', () => saveDraft(true), { icon: Check, primary: true, disabled: !manage || !!plan?.errors.length || !!plan?.blockers.length, title: plan?.blockers[0] }));
  } else if (o) {
    const self = o.requestedBy === me.id;
    if (o.status === 'DRAFT') {
      if (self || me.role === 'BOD') buttons.push(B('Xóa nháp', () => setMode('delete'), { icon: Trash2, danger: true }));
      if (manage && (self || me.role === 'BOD')) buttons.push(B('Sửa', () => { setF({ sourceSku: o.sourceSku, targetSku: o.targetSku, qty: o.qty, laborCost: o.laborCost, note: o.note ?? '' }); setEdit(true); }, { icon: Pencil }));
      if (manage) buttons.push(B('Xác nhận lệnh', () => act({ type: 'CONFIRM', createPr: createPr && canPropose }), { icon: Check, primary: true, disabled: !!plan?.errors.length || !!plan?.blockers.length, title: plan?.blockers[0] }));
    }
    if (o.status === 'WAITING_MATERIAL' && cover) {
      if (manage) buttons.push(B('Hủy lệnh', () => setMode('cancel'), { icon: XCircle, danger: true }), B('Lấy thêm từ tồn', () => act({ type: 'TOP_UP' })));
      if (manage && canPropose && cover.uncovered.length) buttons.push(B('Tạo đề xuất mua', () => act({ type: 'CREATE_PR' }), { icon: Send }));
      if (manage || keeper) buttons.push(B('Bắt đầu thực hiện', () => act({ type: 'START' }), { icon: Play, primary: true, disabled: !cover.ready, title: cover.ready ? undefined : 'Chưa đủ vật tư' }));
    }
    if (o.status === 'IN_PROGRESS') {
      if (manage) buttons.push(B('Hủy lệnh', () => setMode('cancel'), { icon: XCircle, danger: true }));
      const blocked = !keeper ? 'Chỉ Thủ kho (duyệt phiếu kho / quản lý kho tổng) xác nhận hoàn thành' : self && me.role !== 'BOD' ? 'Người tạo lệnh không tự xác nhận hoàn thành' : undefined;
      buttons.push(B('Xác nhận hoàn thành', startComplete, { icon: PackageCheck, primary: true, disabled: !!blocked, title: blocked }));
    }
    if (o.status === 'COMPLETED' && o.completion && viewCost && canDo('po.manage') && !o.completion.costUpdatedAt && o.completion.avgCostSuggest != null && o.completion.avgCostSuggest !== skuOf(o.targetSku)?.costPrice) {
      buttons.push(B('Cập nhật giá vốn', () => act({ type: 'UPDATE_COST' }), { primary: true }));
    }
  }
  const footer = mode === 'cancel' ? (
    <div className="w-full space-y-2">
      <Field label="Lý do hủy lệnh *" hint="Hàng đang giữ cho lệnh trả về tồn tự do; đề xuất mua chưa đặt hàng tự hủy, PO đã đặt giữ nguyên"><textarea className={cn(inputCls, 'min-h-16')} value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
      <div className="flex flex-wrap justify-end gap-2"><button className={btnGhost} onClick={() => setMode(null)}>Quay lại</button><button className={btnPrimary} disabled={text.trim().length < 3} onClick={() => act({ type: 'CANCEL', reason: text.trim() })}>Hủy lệnh</button></div>
    </div>
  ) : mode === 'delete' ? (
    <div className="flex w-full flex-wrap items-center justify-end gap-2">
      <span className="mr-auto text-sm">Xóa nháp <b>{o?.code}</b>?</span>
      <button className={btnGhost} onClick={() => setMode(null)}>Quay lại</button>
      <button className={cn(btnPrimary, 'bg-[rgb(var(--danger))]')} onClick={() => { if (convAction(o!.id, { type: 'DELETE' })) onClose(); }}>Xóa nháp</button>
    </div>
  ) : mode === 'complete' ? (
    <div className="flex w-full flex-wrap justify-end gap-2">
      <button className={btnGhost} onClick={() => setMode(null)}>Quay lại</button>
      <button className={btnPrimary} onClick={doComplete}><PackageCheck className="h-4 w-4" aria-hidden />Xác nhận hoàn thành, sinh phiếu kho</button>
    </div>
  ) : buttons.length ? <div className="flex w-full flex-wrap justify-end gap-2">{buttons}</div> : undefined;

  const title = o ? `${o.sourceSku} → ${o.targetSku}` : 'Lệnh chuyển đổi / tách–ghép mới';
  const cc = plan?.cost;
  return (
    <Drawer size="lg" title={title} eyebrow={o ? `${o.code} · tạo bởi ${userName(o.requestedBy) || '—'}` : 'Kho hàng › Chuyển đổi / Tách–ghép'}
      badge={o ? <ConvStatusChip o={o} /> : undefined}
      onClose={onClose} footer={footer}>

      {/* ---- Thông báo theo trạng thái ---- */}
      {o?.status === 'WAITING_MATERIAL' && cover && (cover.ready
        ? box('blue', <p><b>Đủ vật tư.</b> Hàng đã giữ cho lệnh ở kho tổng. Bấm "Bắt đầu thực hiện".</p>)
        : box('orange', <p><b>Chờ mua {cover.waitingBuy} vật tư</b>{eta ? `, dự kiến về ${fmtDate(eta)}` : ''}. Hàng của đề xuất mua về kho được giữ ngay cho lệnh.{cover.uncovered.length ? ` Còn ${cover.uncovered.length} mã chưa có đề xuất mua.` : ''}</p>))}
      {o?.status === 'IN_PROGRESS' && box('blue', <p><b>Đang thực hiện.</b> {keeper ? 'Khi tháo / lắp xong, bấm "Xác nhận hoàn thành", nhập số vật tư thực thu hồi.' : 'Thủ kho xác nhận hoàn thành khi xong.'} Tồn kho chỉ thay đổi ở bước này.</p>)}
      {o?.status === 'CANCELLED' && box('muted', <p><b>Đã hủy{o.cancelledBy ? ` bởi ${userName(o.cancelledBy)}` : ''}:</b> {o.cancelReason}</p>)}
      {o?.completion?.selfLog && box('muted', <p>Giám đốc tự xác nhận hoàn thành lệnh mình tạo (đã ghi nhật ký bảo mật).</p>)}
      {/* form mới: chỉ báo lỗi khi đã chọn đủ nguồn / đích (trước đó bảng chênh lệch tự hướng dẫn) */}
      {live && plan && (!edit || (f.sourceSku && f.targetSku)) && (plan.errors.length > 0 || plan.blockers.length > 0) && box('red', <ul className="list-disc pl-5">{[...plan.errors, ...plan.blockers].map((e) => <li key={e}>{e}</li>)}</ul>)}
      {live && plan && plan.warnings.length > 0 && box('orange', <ul className="list-disc pl-5">{plan.warnings.map((e) => <li key={e}>{e}</li>)}</ul>)}

      {/* ---- Form nháp (tạo / sửa) ---- */}
      {edit ? (
        <section className="mb-4 space-y-3">
          {so && <p className="rounded-lg bg-[rgb(var(--ink)/0.05)] px-3 py-2 text-[13px]">Bù hàng thiếu cho đơn bán <Code>{so.code}</Code> · {so.customer}. Xong lệnh, SP đích được giữ cho đơn{so.customerId || so.leadId ? '' : ' (đơn khách lẻ: SP đích vào tồn tự do kho tổng)'}.</p>}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Sản phẩm đích (cần có) *"><SkuPicker value={f.targetSku} onChange={(v) => set('targetSku', v)} exclude={f.sourceSku ? [f.sourceSku] : []} /></Field>
            <Field label="Số lượng *" hint="Số SP nguồn đem chuyển = số SP đích nhận"><input className={cn(inputCls, 'tabular-nums')} type="number" min={1} step={1} value={f.qty || ''} onChange={(e) => set('qty', Number(e.target.value))} /></Field>
            <Field label="Sản phẩm nguồn (đang có) *" hint="Lấy tại kho tổng"><SkuPicker value={f.sourceSku} onChange={(v) => set('sourceSku', v)} exclude={f.targetSku ? [f.targetSku] : []} /></Field>
            <Field label="Chi phí nhân công (cả lệnh)"><MoneyInput value={f.laborCost} onChange={(n) => set('laborCost', n)} /></Field>
          </div>
          {sugg.length > 0 && (
            <div>
              <p className="mb-1 text-xs text-[rgb(var(--muted))]">Gợi ý sản phẩm nguồn (đủ tồn, ít phải mua nhất)</p>
              <div className="flex flex-wrap gap-1.5">
                {sugg.map((s) => (
                  <button key={s.sku} className={cn(btnGhost, btnSm, f.sourceSku === s.sku && 'border-[rgb(var(--accent))]')} onClick={() => set('sourceSku', s.sku)} title={s.name}>
                    <span className="font-mono">{s.sku}</span><span className="text-[rgb(var(--muted))]">còn {fmtN(s.available)}</span>{s.toPurchase ? <span className="text-[rgb(var(--danger-fg))]">mua {fmtN(s.toPurchase)}</span> : <span className="text-[rgb(var(--ok-fg))]">đủ vật tư</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          {f.targetSku && !skuOf(f.targetSku)?.bom?.length && <p className="text-xs text-[rgb(var(--muted))]">Chưa có định mức cho {f.targetSku}: mở Sản phẩm › {f.targetSku} › Định mức vật tư.</p>}
          <Field label="Ghi chú"><textarea className={cn(inputCls, 'min-h-14')} value={f.note} onChange={(e) => set('note', e.target.value)} /></Field>
        </section>
      ) : o && (
        <dl className="mb-4 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
          {row('Sản phẩm nguồn', <span title={nameOf(o.sourceSku)}><Code>{o.sourceSku}</Code></span>)}
          {row('Sản phẩm đích', <span title={nameOf(o.targetSku)}><Code>{o.targetSku}</Code></span>)}
          {row('Số lượng', <span className="tabular-nums">{fmtN(o.qty)} {skuOf(o.targetSku)?.unit ?? ''}</span>)}
          {row('Kho thực hiện', warehouses.find((w) => w.id === o.whId)?.name ?? 'Kho tổng')}
          {row('Nhân công (cả lệnh)', <span className="tabular-nums">{vnd(o.laborCost)}</span>)}
          {row('Đơn bán', so ? <button className="text-[rgb(var(--secondary-fg))] hover:underline disabled:no-underline" disabled={!canSee('sales')} onClick={() => openSale(so)}>{so.code}: {so.customer}</button> : '—')}
          {row('Ngày tạo', fmtDT(new Date(o.createdAt).toISOString()))}
          {row('Xác nhận', o.confirmedAt ? `${fmtDT(new Date(o.confirmedAt).toISOString())}${o.confirmedBy ? `, ${userName(o.confirmedBy)}` : ''}` : '—')}
          {row('Bắt đầu', o.startedAt ? `${fmtDT(new Date(o.startedAt).toISOString())}${o.startedBy ? `, ${userName(o.startedBy)}` : ''}` : '—')}
          {row(o.status === 'CANCELLED' ? 'Hủy' : 'Hoàn thành', o.completion ? `${fmtDT(new Date(o.completion.at).toISOString())}, ${userName(o.completion.by)}` : o.cancelledAt ? fmtDT(new Date(o.cancelledAt).toISOString()) : '—')}
          {o.note && <div className="sm:col-span-2">{row('Ghi chú', o.note)}</div>}
        </dl>
      )}

      {/* ---- Chênh lệch vật tư ---- */}
      {o?.status !== 'COMPLETED' && mode !== 'complete' && (
        <section className="mb-4">
          <h3 className="mb-1 text-sm font-semibold">Chênh lệch vật tư{plan ? ' (theo tồn hiện tại)' : ' (chốt lúc xác nhận)'}</h3>
          <p className="mb-2 text-xs text-[rgb(var(--muted))]">Định mức 1 SP × {fmtN(live ? (edit ? f.qty : o!.qty) || 0 : o!.qty)}. Khả dụng = tồn thực tế kho tổng − hàng đang giữ chỗ, đơn chờ xuất.</p>
          <DiffTable lines={lines} cost={viewCost} />
          {live && plan && plan.toPurchase.length > 0 && manage && (
            <label className="mt-2 flex items-center gap-2 text-[13px]"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={createPr && canPropose} disabled={!canPropose} onChange={(e) => setCreatePr(e.target.checked)} />Khi xác nhận, tạo đề xuất mua {plan.toPurchase.length} vật tư thiếu (gửi Phòng Mua){!canPropose && ' — bạn chưa có quyền đề xuất mua hàng'}</label>
          )}
        </section>
      )}

      {/* ---- Độ phủ: cần giữ / đã giữ / còn thiếu / đang về ---- */}
      {cover && mode !== 'complete' && (
        <section className="mb-4">
          <h3 className="mb-2 text-sm font-semibold">Hàng giữ cho lệnh (kho tổng)</h3>
          <table className="dt w-full text-[13px]">
            <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 font-medium">Mã</th><th className="px-2 text-right font-medium">Cần</th><th className="px-2 text-right font-medium">Đã giữ</th><th className="px-2 text-right font-medium">Còn thiếu</th><th className="pl-2 text-right font-medium">Đang về</th></tr></thead>
            <tbody>
              {cover.rows.map((r) => (
                <tr key={r.sku} className="border-b border-[rgb(var(--ink)/0.05)]">
                  <td className="py-1.5"><span className="font-mono text-xs">{r.sku}</span>{r.source && <span className="ml-1.5 text-xs text-[rgb(var(--muted))]">SP nguồn</span>}</td>
                  <td className="px-2 text-right tabular-nums">{fmtN(r.need)}</td>
                  <td className="px-2 text-right tabular-nums">{fmtN(r.held)}</td>
                  <td className={cn('px-2 text-right tabular-nums', r.missing > 0 && 'font-semibold text-[rgb(var(--danger-fg))]')}>{r.missing > 0 ? fmtN(r.missing) : '—'}</td>
                  <td className="pl-2 text-right tabular-nums text-[rgb(var(--fg2))]">{r.incoming ? fmtN(r.incoming) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* ---- Xác nhận hoàn thành: số thực thu hồi + phân loại từng vật tư thừa ---- */}
      {mode === 'complete' && o && (
        <section className="mb-4 space-y-2">
          <h3 className="text-sm font-semibold">Xác nhận hoàn thành {o.code}</h3>
          <p className="text-[13px] text-[rgb(var(--fg2))]">Xuất {fmtN(o.qty)} {o.sourceSku}{lines.some((l) => l.delta > 0) ? ` và ${lines.filter((l) => l.delta > 0).map((l) => `${fmtN(l.delta)} ${l.sku}`).join(', ')}` : ''} (từ hàng đã giữ), nhập {fmtN(o.qty)} {o.targetSku} vào kho tổng. Số lượng {fmtN(o.qty)} cố định theo lệnh.</p>
          {surplusLines.length ? (
            <>
              <table className="dt w-full text-[13px]">
                <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 font-medium">Vật tư thừa</th><th className="px-2 text-right font-medium">Dự kiến</th><th className="px-2 text-right font-medium">Thực thu hồi</th><th className="pl-2 font-medium">Phân loại</th></tr></thead>
                <tbody>
                  {surplusLines.map((l) => {
                    const s = surplus[l.sku] ?? { sku: l.sku, actual: -l.delta, cls: 'NEW' as ConvSurplusClass };
                    const put = (p: Partial<SurplusInput>) => setSurplus((m) => ({ ...m, [l.sku]: { ...s, ...p } }));
                    return (
                      <tr key={l.sku} className="border-b border-[rgb(var(--ink)/0.05)]">
                        <td className="py-1.5"><span className="font-mono text-xs">{l.sku}</span><span className="block max-w-[200px] truncate text-xs text-[rgb(var(--muted))]">{nameOf(l.sku)}</span></td>
                        <td className="px-2 text-right tabular-nums">{fmtN(-l.delta)}</td>
                        <td className="px-2 text-right"><input className={cn(inputCls, 'ml-auto w-24 py-1 text-right tabular-nums')} type="number" min={0} max={-l.delta} disabled={s.cls === 'SCRAP'} value={s.cls === 'SCRAP' ? 0 : Number.isFinite(s.actual) ? s.actual : ''} onChange={(e) => put({ actual: e.target.value === '' ? NaN : Number(e.target.value) })} aria-label={`Thực thu hồi ${l.sku}`} /></td>
                        <td className="pl-2"><select className={cn(inputCls, 'py-1 text-xs')} value={s.cls} onChange={(e) => put({ cls: e.target.value as ConvSurplusClass })} aria-label={`Phân loại ${l.sku}`}>{(Object.keys(SURPLUS_CLASS) as ConvSurplusClass[]).map((k) => <option key={k} value={k}>{SURPLUS_CLASS[k].label}</option>)}</select></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <ul className="space-y-0.5 text-xs text-[rgb(var(--muted))]">
                {(Object.keys(SURPLUS_CLASS) as ConvSurplusClass[]).map((k) => <li key={k}><b className="font-medium text-[rgb(var(--fg2))]">{SURPLUS_CLASS[k].label}:</b> {SURPLUS_CLASS[k].hint}</li>)}
                <li>Thu hồi ít hơn dự kiến: phần thiếu tính hao hụt của lệnh.</li>
              </ul>
              {Object.values(surplus).some((s) => s.cls === 'USED') && <p className="text-[13px]">{usedWh ? <>Hàng tháo máy nhập vào <b>{usedWh.name}</b> ({usedWh.code}).</> : <>Chưa có kho hàng tháo máy: hệ thống tạo nhanh <b>{USED_WH_NAME}</b> khi xác nhận.</>}</p>}
            </>
          ) : <p className="text-[13px] text-[rgb(var(--muted))]">Lệnh không có vật tư thừa.</p>}
        </section>
      )}

      {/* ---- Kết quả hoàn thành ---- */}
      {o?.status === 'COMPLETED' && o.completion && (
        <section className="mb-4 space-y-2">
          <h3 className="text-sm font-semibold">Kết quả</h3>
          <div className="flex flex-wrap gap-1.5 text-[13px]">
            <span className="text-[rgb(var(--muted))]">Phiếu kho:</span>
            {o.completion.voucherIds.map((vid) => { const v = stockVouchers.find((x) => x.id === vid); return v ? <Code key={vid}>{v.code}</Code> : null; })}
          </div>
          {o.completion.surplus.length > 0 && (
            <table className="dt w-full text-[13px]">
              <thead className="text-xs text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))] text-left"><th className="py-1.5 font-medium">Vật tư thừa</th><th className="px-2 text-right font-medium">Dự kiến</th><th className="px-2 text-right font-medium">Nhập kho</th><th className="pl-2 font-medium">Phân loại</th></tr></thead>
              <tbody>{o.completion.surplus.map((s) => (
                <tr key={s.sku} className="border-b border-[rgb(var(--ink)/0.05)]"><td className="py-1.5 font-mono text-xs">{s.sku}</td><td className="px-2 text-right tabular-nums">{fmtN(s.planned)}</td><td className="px-2 text-right tabular-nums">{fmtN(s.actual)}</td><td className="pl-2"><Chip tone={SURPLUS_CLASS[s.cls].tone}>{SURPLUS_CLASS[s.cls].label}</Chip></td></tr>
              ))}</tbody>
            </table>
          )}
          {viewCost && (
            <div className="rounded-lg bg-[rgb(var(--raised))] px-3 py-2 text-[13px]">
              <div className="flex justify-between gap-3 py-0.5"><span className="text-[rgb(var(--muted))]">Giá vốn SP đích (trên phiếu nhập)</span><span className="tabular-nums">{vnd(o.completion.targetUnitCost)}</span></div>
              <div className="flex justify-between gap-3 py-0.5"><span className="text-[rgb(var(--muted))]">Hao hụt của lệnh</span><span className="tabular-nums">{vnd(o.completion.scrapValue)}</span></div>
              {o.completion.avgCostSuggest != null && <div className="flex justify-between gap-3 py-0.5"><span className="text-[rgb(var(--muted))]">Giá vốn bình quân gợi ý {o.targetSku}</span><span className="tabular-nums">{vnd(o.completion.avgCostSuggest)}</span></div>}
              <div className="flex justify-between gap-3 py-0.5"><span className="text-[rgb(var(--muted))]">Giá vốn chuẩn hiện tại {o.targetSku}</span><span className="tabular-nums">{vnd(skuOf(o.targetSku)?.costPrice ?? 0)}</span></div>
              <p className="mt-1 text-[11.5px] text-[rgb(var(--muted))]">{o.completion.costUpdatedAt ? `Đã cập nhật giá vốn theo lệnh, ${fmtDT(new Date(o.completion.costUpdatedAt).toISOString())}${o.completion.costUpdatedBy ? ` bởi ${userName(o.completion.costUpdatedBy)}` : ''}.` : 'Giá vốn chuẩn không tự đổi. Người có quyền sửa danh mục bấm "Cập nhật giá vốn" nếu dùng giá bình quân.'}</p>
            </div>
          )}
        </section>
      )}

      {/* ---- Giá vốn dự kiến (chỉ người được xem giá vốn) ---- */}
      {viewCost && live && cc && lines.length > 0 && <section className="mb-4"><h3 className="mb-2 text-sm font-semibold">Giá vốn dự kiến / 1 SP</h3><CostBox src={plan!.sourceUnitCost} removed={cc.removedPerUnit} added={cc.addedPerUnit} labor={cc.laborPerUnit} target={cc.targetUnitCost} note="Theo giá vốn chuẩn hiện tại. Vật tư tháo ra hao hụt ghi chi phí hao hụt, không cộng vào giá vốn đích." /></section>}
      {viewCost && o && !live && o.status !== 'COMPLETED' && o.status !== 'CANCELLED' && <section className="mb-4"><h3 className="mb-2 text-sm font-semibold">Giá vốn dự kiến / 1 SP (chốt lúc xác nhận)</h3><CostBox src={o.sourceUnitCost} removed={Math.round(o.lines.reduce((a, l) => a + (l.delta < 0 ? -l.delta * l.unitCost : 0), 0) / o.qty)} added={Math.round(o.lines.reduce((a, l) => a + (l.delta > 0 ? l.delta * l.unitCost : 0), 0) / o.qty)} labor={Math.round(o.laborCost / o.qty)} target={o.targetUnitCost} note="Khi hoàn thành tính lại theo giá vốn chuẩn tại thời điểm đó." /></section>}

      {/* ---- Đề xuất mua của lệnh ---- */}
      {myPos.length > 0 && (
        <section className="mb-4">
          <h3 className="mb-2 text-sm font-semibold">Đề xuất mua / PO vật tư ({myPos.length})</h3>
          <ul className="divide-y divide-[rgb(var(--line))] rounded border border-[rgb(var(--line))] text-[13px]">
            {myPos.map((p) => {
              const s = poStatusOf(p);
              const a = etaAlert(p, todayISO());
              const e = poEta(p);
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                  <Code>{p.code}</Code>
                  <span className="min-w-0 max-w-[160px] truncate">{p.lines.map((l) => `${l.sku} ×${fmtN(l.qty)}`).join(', ')}</span>
                  <Chip tone={PO_STATUS[s].tone}>{PO_STATUS[s].label}</Chip>
                  {e && PO_INBOUND.includes(s) && <span className="font-mono text-xs tabular-nums text-[rgb(var(--fg2))]">Về {fmtDate(e)}</span>}
                  {a && <Chip tone={a.tone}>{a.text}</Chip>}
                  {canSee('supply') && <button className={cn(btnGhost, btnSm, 'ml-auto')} onClick={() => openPo(p.id)}>Xem</button>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!o && !manage && <p className="text-sm text-[rgb(var(--danger-fg))]">Bạn chưa có quyền tạo lệnh chuyển đổi (Phân quyền › Kho hàng › Lệnh chuyển đổi).</p>}
      {o && !buttons.length && !mode && o.status !== 'COMPLETED' && o.status !== 'CANCELLED' && <p className="text-xs text-[rgb(var(--muted))]">Bạn chỉ xem được lệnh này.</p>}
    </Drawer>
  );
}

/** Thẻ trạng thái lệnh chuyển đổi trên đơn bán: "Đang chuyển đổi — Chờ mua 2 vật tư", "Đã chuyển đổi xong" */
export function ConvOrderStatus({ o }: { o: SalesOrder }) {
  const { conversionOrders, reservations, pos, setOpenConv } = useApp();
  const mine = conversionOrders.filter((c) => c.salesOrderId === o.id).sort((a, b) => b.createdAt - a.createdAt);
  if (!mine.length) return null;
  return (
    <div className="mt-3">
      <p className="mb-1.5 flex items-center gap-1.5 text-[12.5px] text-[rgb(var(--muted))]"><Layers className="h-3.5 w-3.5" aria-hidden />Lệnh chuyển đổi cho đơn này</p>
      <ul className="divide-y divide-[rgb(var(--line))] rounded border border-[rgb(var(--line))] text-[13px]">
        {mine.map((c) => {
          const s = convSaleStatus(c, reservations, pos);
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <Code>{c.code}</Code>
              <span className="min-w-0 truncate font-mono text-xs text-[rgb(var(--fg2))]">{c.sourceSku} → {c.targetSku} ×{fmtN(c.qty)}</span>
              <Chip tone={s.tone}>{s.text}</Chip>
              <button className={cn(btnGhost, btnSm, 'ml-auto')} onClick={() => setOpenConv(c.id)}>Xem</button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
