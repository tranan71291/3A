'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Field, Modal } from '../../components/ui';
import { btnGhost, btnPrimary, btnSm, fold, inputCls, PO_PURPOSE, todayISO, uid, useApp } from '../../lib/core';
import { applyEdit, isDate, poRequestErrors, poStatusOf, vendorClean, vendorKey } from '../../lib/domain/purchase';
import type { PoEditable, PoLine, PoPurpose, VendorPO } from '../../lib/types';
import { cn } from '../../lib/utils';
import { SkuPicker } from './purchase-orders';

// =====================================================================
//  v68: FORM ĐỀ XUẤT MUA HÀNG (người đề xuất: Sales / Kho / Kỹ thuật — tạo mới hoặc sửa nháp)
//  Chỉ các trường của người đề xuất: Mục đích, Đơn bán / Dự án liên quan, Ngày cần hàng, NCC gợi ý (tùy chọn),
//  Ghi chú yêu cầu kỹ thuật, Mặt hàng (SKU + số lượng). Không có đơn giá mua, điều khoản, tạm ứng, ngày về, báo giá
//  (kể cả khi người tạo là Phòng Mua / Giám đốc): phần đó Phòng Mua nhập trong bảng trượt chi tiết sau khi "Nhận xử lý".
//  "Gửi đề xuất" → Chờ Phòng Mua (PENDING_PURCHASING). Bảng `pos`, luật máy chủ po_guard (v66) giữ nguyên.
// =====================================================================

/** Mã đề xuất / PO: PO-<NCC>-<năm>-<số thứ tự> (giữ cách đánh số PO cũ) */
export function nextPoCode(pos: VendorPO[], vendor: string, date: string) {
  const seq = Math.max(0, ...pos.map((p) => Number(p.code.match(/(\d+)$/)?.[1] ?? 0))) + 1;
  const prefix = fold(vendor).replace(/[^a-z0-9]/g, '').slice(0, 6).toUpperCase() || 'NCC';
  return `PO-${prefix}-${date.slice(0, 4)}-${String(seq).padStart(4, '0')}`;
}

type ReqLine = { sku: string; qty: number };

export function PurchaseFormModal({ id, preset, onClose }: { id?: string; preset?: { salesOrderId?: string; projectId?: string }; onClose: () => void }) {
  const { pos, skus, me, salesOrders, leads, purchaseCfg, createPurchase, poAction } = useApp();
  const found = pos.find((p) => p.id === id);
  // Form chỉ dùng cho đề xuất mới và bản nháp; đề xuất đã gửi do Phòng Mua xử lý trong bảng trượt
  const existing = found && poStatusOf(found) === 'DRAFT' ? found : undefined;
  const today = todayISO();
  const [poId] = useState(() => existing?.id ?? uid('po'));
  const so0 = salesOrders.find((o) => o.id === (existing?.salesOrderId ?? preset?.salesOrderId));
  const [purpose, setPurpose] = useState<PoPurpose>(existing?.purpose ?? (preset?.salesOrderId || preset?.projectId ? 'PROJECT' : 'STOCK'));
  const [salesOrderId, setSalesOrderId] = useState(existing?.salesOrderId ?? preset?.salesOrderId ?? '');
  const [projectId, setProjectId] = useState(existing?.projectId ?? preset?.projectId ?? so0?.leadId ?? '');
  const [neededBy, setNeededBy] = useState(existing?.neededBy ?? so0?.deliverAt?.slice(0, 10) ?? '');
  const [vendor, setVendor] = useState(existing?.vendor ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [lines, setLines] = useState<ReqLine[]>(existing?.lines.length ? existing.lines.map((l) => ({ sku: l.sku, qty: l.qty })) : [{ sku: '', qty: 0 }]);
  const [touched, setTouched] = useState(false);

  const setLine = (i: number, p: Partial<ReqLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const clean = lines.filter((l) => l.sku);

  /** Giữ chỗ mặc định theo liên kết: dự án → giữ cho dự án; đơn bán có khách → giữ cho khách (dòng đã có phân bổ thì giữ nguyên) */
  const so = salesOrders.find((o) => o.id === salesOrderId);
  const toLine = (l: ReqLine): PoLine => {
    // Sửa nháp: giữ phần Phòng Mua đã có trên dòng cũ (đơn giá, phân bổ), form không hiện các trường này
    const old = existing?.lines.find((x) => x.sku === l.sku);
    const base: PoLine = { sku: l.sku, qty: l.qty, unitPrice: old?.unitPrice ?? 0, allocations: old?.allocations.length === 1 ? [{ ...old.allocations[0], qty: l.qty }] : old?.allocations ?? [] };
    if (base.allocations.length) return base;
    const lead = projectId || so?.leadId;
    if (lead) return { ...base, allocations: [{ kind: 'LEAD', refId: lead, qty: l.qty }] };
    if (so?.customerId) return { ...base, allocations: [{ kind: 'CUSTOMER', refId: so.customerId, qty: l.qty }] };
    return base;
  };
  const patch: PoEditable = {
    vendor, lines: clean.map(toLine), purpose, note, neededBy: neededBy || undefined, salesOrderId: salesOrderId || undefined, projectId: projectId || undefined,
    // phần Phòng Mua: không sửa ở đây, giữ nguyên nếu nháp đã có
    paymentTerms: existing?.paymentTerms, advancePct: existing?.advancePct, etaOriginal: existing?.etaOriginal, quotes: existing?.quotes, quoteNote: existing?.quoteNote,
  };

  const errs: string[] = [...poRequestErrors({ lines: clean.length ? patch.lines : lines.map((l) => ({ ...l, unitPrice: 0, allocations: [] })) })];
  if (neededBy && !isDate(neededBy)) errs.push('Ngày cần hàng không hợp lệ');
  const vendorOpts = Array.from(new Map([...purchaseCfg.approvedVendors, ...pos.map((p) => p.vendor)].filter((v) => vendorKey(v)).map((v) => [vendorKey(v), vendorClean(v)])).values()).sort((a, b) => a.localeCompare(b, 'vi'));

  const save = (submit: boolean) => {
    setTouched(true);
    if (errs.length || !me) return;
    if (existing) {
      if (!poAction(existing.id, { type: 'EDIT', patch, reason: '' })) return;
      // Lưu rồi gửi trong cùng lượt bấm: gửi bản vừa sửa (state chưa kịp cập nhật)
      if (submit && !poAction(existing.id, { type: 'SUBMIT' }, applyEdit(existing, patch))) return;
      onClose();
      return;
    }
    const draft: VendorPO = {
      ...patch, vendor: vendorClean(vendor), lines: patch.lines, id: poId, code: nextPoCode(pos, vendor, today), orderDate: today, expectedDate: neededBy || today, shipments: [], createdBy: me.id,
    };
    if (createPurchase(draft, submit)) onClose();
  };

  return (
    <Modal title={existing ? `Sửa đề xuất ${existing.code}` : 'Đề xuất mua hàng'} onClose={onClose} wide footer={(
      <>
        <span className="mr-auto self-center text-sm tabular-nums text-[rgb(var(--fg2))]">{clean.length} mặt hàng</span>
        <button className={btnGhost} onClick={onClose}>Hủy</button>
        <button className={btnGhost} onClick={() => save(false)}>Lưu nháp</button>
        <button className={btnPrimary} onClick={() => save(true)}>Gửi đề xuất</button>
      </>
    )}>
      {/* v69: lưới 2 cột, nhãn ngắn trên ô nhập, không câu hướng dẫn */}
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <Field label="Mục đích">
          <select className={inputCls} value={purpose} onChange={(e) => setPurpose(e.target.value as PoPurpose)}>
            {(Object.keys(PO_PURPOSE) as PoPurpose[]).map((x) => <option key={x} value={x}>{PO_PURPOSE[x]}</option>)}
          </select>
        </Field>
        <Field label="Ngày cần hàng"><input className={inputCls} type="date" value={neededBy} min={existing ? undefined : today} onChange={(e) => setNeededBy(e.target.value)} /></Field>
        <Field label="Đơn bán liên quan">
          <select className={inputCls} value={salesOrderId} onChange={(e) => { const v = e.target.value; setSalesOrderId(v); const o = salesOrders.find((x) => x.id === v); if (o?.leadId && !projectId) setProjectId(o.leadId); }}>
            <option value="">Không liên kết</option>
            {salesOrders.filter((o) => o.status !== 'CANCELLED' || o.id === salesOrderId).slice(0, 300).map((o) => <option key={o.id} value={o.id}>{o.code}: {o.customer}</option>)}
          </select>
        </Field>
        <Field label="Dự án liên quan">
          <select className={inputCls} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Không liên kết</option>
            {leads.filter((l) => ['ACCEPTED', 'QUOTED', 'WON'].includes(l.status) || l.id === projectId).map((l) => <option key={l.id} value={l.id}>{l.code}: {l.company}</option>)}
          </select>
        </Field>
        <Field label="NCC gợi ý" className="sm:col-span-2">
          <input className={inputCls} value={vendor} onChange={(e) => setVendor(e.target.value)} list="pr-vendor-list" placeholder="VD: Công ty ABC" />
        </Field>
        <datalist id="pr-vendor-list">{vendorOpts.map((v) => <option key={v} value={v} />)}</datalist>
        <Field label="Yêu cầu kỹ thuật" className="sm:col-span-2"><textarea className={cn(inputCls, 'min-h-16')} value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: IP65, vỏ nhôm, hãng tương đương" /></Field>
      </div>

      <h3 className="mb-2 mt-5 text-sm font-semibold">Mặt hàng</h3>
      {/* v69: bảng dòng hàng kẻ ô đầy đủ, tiêu đề in đậm */}
      <table className="w-full text-[13px]">
        <thead><tr className="text-left"><th className="w-12 px-2 py-1.5 text-center">STT</th><th className="px-2 py-1.5">Mã SKU / tên hàng</th><th className="w-32 px-2 py-1.5 text-right">Số lượng</th><th className="w-10 px-2 py-1.5"><span className="sr-only">Xóa</span></th></tr></thead>
        <tbody>
          {lines.map((l, i) => {
            const k = skus.find((s) => s.sku === l.sku);
            return (
              <tr key={i} className="align-top">
                <td className="px-2 py-1.5 text-center tabular-nums text-[rgb(var(--muted))]">{i + 1}</td>
                <td className="px-2 py-1.5">
                  <SkuPicker value={l.sku} exclude={lines.filter((_, j) => j !== i).map((x) => x.sku)} onChange={(sku) => setLine(i, { sku })} />
                  {k && <p className="mt-1 text-[11px] text-[rgb(var(--muted))]">{k.unit} · tồn {k.stock.toLocaleString('vi-VN')} · lead-time {k.leadTimeDays} ngày</p>}
                </td>
                <td className="px-2 py-1.5"><input className={cn(inputCls, 'py-1.5 text-right text-xs tabular-nums')} type="number" min={0} placeholder="VD: 10" value={l.qty || ''} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} aria-label={`Số lượng dòng ${i + 1}`} /></td>
                <td className="px-2 py-1.5"><button className="flex w-full justify-center pt-1.5 text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))] disabled:opacity-40" disabled={lines.length <= 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label={`Xóa dòng ${i + 1}`}><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <button className={cn(btnGhost, btnSm, 'mt-2')} onClick={() => setLines((ls) => [...ls, { sku: '', qty: 0 }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm mặt hàng</button>
      {touched && errs.length > 0 && <ul className="mt-3 space-y-0.5 text-xs text-[rgb(var(--danger-fg))]" role="alert">{errs.map((x) => <li key={x}>{x}</li>)}</ul>}
    </Modal>
  );
}
