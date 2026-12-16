'use client';

import { Paperclip, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Chip, Field, Modal, MoneyInput } from '../../components/ui';
import { cloudMessage } from '../../lib/cloud';
import { ATTACH_PREFIX, btnGhost, btnPrimary, btnSm, cloud, CLOUD_ON, CloudError, fmtDate, fold, inputBase, inputCls, openAttachment, PO_PURPOSE, todayISO, uid, useApp, vnd } from '../../lib/core';
import { isDate, poDiff, poRequestErrors, poStatusOf, purchaseRouting, REV_FIELD, revNeedsReason, vendorApproved, vendorClean, vendorHasHistory, vendorKey } from '../../lib/domain/purchase';
import type { PoEditable, PoLine, PoPurpose, PoQuote, VendorPO } from '../../lib/types';
import { cn } from '../../lib/utils';
import { SkuPicker } from './purchase-orders';

// =====================================================================
//  v66: FORM ĐỀ XUẤT MUA HÀNG
//  - Người đề xuất: mặt hàng, số lượng, ngày cần hàng, NCC gợi ý (tùy chọn), liên kết đơn bán / dự án.
//  - Phòng Mua (po.manage): thêm NCC, đơn giá, điều khoản thanh toán, tạm ứng, ngày về dự kiến, so sánh 2–3 báo giá.
//    Sửa sau khi đề xuất đã gửi: mỗi thay đổi ghi lịch sử (người, lúc, cũ → mới, lý do); đổi NCC / giá / dời ngày về bắt buộc lý do.
//  - Thẩm quyền Phòng Mua tính ngay khi nhập (purchaseRouting), cùng công thức máy chủ kiểm tra lại khi lưu.
// =====================================================================

/** Mã đề xuất / PO: PO-<NCC>-<năm>-<số thứ tự> (giữ cách đánh số PO cũ) */
export function nextPoCode(pos: VendorPO[], vendor: string, date: string) {
  const seq = Math.max(0, ...pos.map((p) => Number(p.code.match(/(\d+)$/)?.[1] ?? 0))) + 1;
  const prefix = fold(vendor).replace(/[^a-z0-9]/g, '').slice(0, 6).toUpperCase() || 'NCC';
  return `PO-${prefix}-${date.slice(0, 4)}-${String(seq).padStart(4, '0')}`;
}

const MAX_FILE = 10 * 1024 * 1024;

export function PurchaseFormModal({ id, preset, onClose }: { id?: string; preset?: { salesOrderId?: string; projectId?: string }; onClose: () => void }) {
  const { pos, skus, me, canDo, org, notify, salesOrders, leads, purchaseCfg, createPurchase, poAction } = useApp();
  const existing = pos.find((p) => p.id === id);
  const st = existing ? poStatusOf(existing) : 'DRAFT';
  const buyer = canDo('po.manage');
  const viewCost = canDo('price.viewCost');
  /** Phòng Mua sửa đề xuất đã gửi: ghi lịch sử, bắt buộc lý do */
  const review = !!existing && (st === 'PENDING_PURCHASING' || st === 'PURCHASING_REVIEW');
  const today = todayISO();
  const [poId] = useState(() => existing?.id ?? uid('po'));
  const so0 = salesOrders.find((o) => o.id === (existing?.salesOrderId ?? preset?.salesOrderId));
  const [vendor, setVendor] = useState(existing?.vendor ?? '');
  const [neededBy, setNeededBy] = useState(existing?.neededBy ?? so0?.deliverAt?.slice(0, 10) ?? '');
  const [purpose, setPurpose] = useState<PoPurpose>(existing?.purpose ?? (preset?.salesOrderId || preset?.projectId ? 'PROJECT' : 'STOCK'));
  const [salesOrderId, setSalesOrderId] = useState(existing?.salesOrderId ?? preset?.salesOrderId ?? '');
  const [projectId, setProjectId] = useState(existing?.projectId ?? preset?.projectId ?? so0?.leadId ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [lines, setLines] = useState<PoLine[]>(existing?.lines.length ? existing.lines : [{ sku: '', qty: 0, unitPrice: 0, allocations: [] }]);
  const [paymentTerms, setPaymentTerms] = useState(existing?.paymentTerms ?? '');
  const [advancePct, setAdvancePct] = useState<number>(existing?.advancePct ?? 0);
  const [etaOriginal, setEtaOriginal] = useState(existing?.etaOriginal ?? '');
  const [quotes, setQuotes] = useState<PoQuote[]>(existing?.quotes ?? []);
  const [quoteNote, setQuoteNote] = useState(existing?.quoteNote ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const setLine = (i: number, p: Partial<PoLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const clean = lines.filter((l) => l.sku);
  const total = clean.reduce((a, l) => a + l.qty * l.unitPrice, 0);

  /** Giữ chỗ mặc định theo liên kết: dự án → giữ cho dự án; đơn bán có khách → giữ cho khách (dòng đã có phân bổ thì giữ nguyên) */
  const so = salesOrders.find((o) => o.id === salesOrderId);
  const allocFor = (l: PoLine): PoLine => {
    if (l.allocations.length) return l;
    const lead = projectId || so?.leadId;
    if (lead) return { ...l, allocations: [{ kind: 'LEAD', refId: lead, qty: l.qty }] };
    if (so?.customerId) return { ...l, allocations: [{ kind: 'CUSTOMER', refId: so.customerId, qty: l.qty }] };
    return l;
  };
  const patch: PoEditable = {
    vendor, lines: clean.map(allocFor), purpose, note, neededBy: neededBy || undefined, salesOrderId: salesOrderId || undefined, projectId: projectId || undefined,
    paymentTerms, advancePct: advancePct || undefined, etaOriginal: etaOriginal || undefined, quotes: quotes.filter((q) => q.vendor.trim() || q.amount || q.file), quoteNote,
  };
  const preview: VendorPO = { ...(existing ?? { id: poId, code: '', orderDate: today, expectedDate: today, shipments: [], purpose, note: '' }), ...patch, vendor: vendorClean(vendor), id: poId, lines: patch.lines } as VendorPO;
  const route = buyer && clean.length && clean.every((l) => l.unitPrice > 0) ? purchaseRouting(preview, { cfg: purchaseCfg, pos, skus, viewCost }) : null;
  const revs = review && me ? poDiff(existing!, { ...patch, vendor: vendorClean(vendor) }, me.id, reason.trim(), Date.now()) : [];
  const needReason = revNeedsReason(revs);

  const errs: string[] = [...poRequestErrors({ lines: clean.length ? clean : lines })];
  if (neededBy && !isDate(neededBy)) errs.push('Ngày cần hàng không hợp lệ');
  if (etaOriginal && !isDate(etaOriginal)) errs.push('Ngày về dự kiến không hợp lệ');
  if (advancePct < 0 || advancePct > 100) errs.push('Tạm ứng trong khoảng 0–100%');
  if (needReason && reason.trim().length < 3) errs.push('Nhập lý do thay đổi');

  const vk = vendorKey(vendor);
  const vendorTag = !vk ? null : vendorApproved(purchaseCfg, vendor) ? <Chip tone="teal">NCC chuẩn</Chip> : vendorHasHistory(pos, vendor, poId) ? <Chip tone="muted">Đã từng đặt</Chip> : <Chip tone="orange">NCC mới</Chip>;
  const vendorOpts = Array.from(new Map([...purchaseCfg.approvedVendors, ...pos.map((p) => p.vendor)].filter((v) => vendorKey(v)).map((v) => [vendorKey(v), vendorClean(v)])).values()).sort((a, b) => a.localeCompare(b, 'vi'));

  const attach = async (i: number, f: File) => {
    if (!CLOUD_ON) return notify('Cần kết nối máy chủ để đính kèm báo giá (tệp lưu ở kho riêng của doanh nghiệp)', 'orange');
    if (f.size > MAX_FILE) return notify(`${f.name} lớn hơn 10 MB`, 'orange');
    setBusy(true);
    try {
      const up = await cloud.uploadAttachment(org.id, `supply/${poId}`, f, f.name);
      setQuotes((qs) => qs.map((q, j) => (j === i ? { ...q, file: { name: f.name, url: `${ATTACH_PREFIX}${up.path}`, path: up.path, size: f.size } } : q)));
    } catch (e) { notify(e instanceof CloudError ? cloudMessage(e) : `Không tải được ${f.name}`, 'red'); }
    finally { setBusy(false); }
  };

  const save = (submit: boolean) => {
    setTouched(true);
    if (errs.length || busy || !me) return;
    if (existing) {
      if (poAction(existing.id, { type: 'EDIT', patch, reason })) onClose();
      return;
    }
    const draft: VendorPO = {
      ...patch, vendor: vendorClean(vendor), lines: patch.lines, id: poId, code: nextPoCode(pos, vendor, today), orderDate: today, expectedDate: etaOriginal || neededBy || today, shipments: [], createdBy: me.id,
    };
    if (createPurchase(draft, submit)) onClose();
  };

  const title = existing ? `${review ? 'Phòng Mua cập nhật' : 'Sửa đề xuất'} ${existing.code}` : 'Đề xuất mua hàng';
  return (
    <Modal title={title} onClose={onClose} xl footer={(
      <>
        <span className="mr-auto self-center text-sm tabular-nums">Tổng giá trị: <b>{total ? vnd(total) : 'chưa có đơn giá'}</b></span>
        <button className={btnGhost} onClick={onClose}>Hủy</button>
        {existing ? <button className={btnPrimary} disabled={busy} onClick={() => save(false)}>Lưu</button> : <>
          <button className={btnGhost} disabled={busy} onClick={() => save(false)}>Lưu nháp</button>
          <button className={btnPrimary} disabled={busy} onClick={() => save(true)}>{buyer ? 'Tạo và xử lý' : 'Gửi Phòng Mua'}</button>
        </>}
      </>
    )}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <Field label={buyer ? 'Nhà cung cấp' : 'Nhà cung cấp gợi ý (không bắt buộc)'} className="sm:col-span-2">
          <div className="flex items-center gap-2">
            <input className={inputCls} value={vendor} onChange={(e) => setVendor(e.target.value)} list="po-vendor-list" placeholder="Tên NCC" />
            {vendorTag}
          </div>
        </Field>
        <datalist id="po-vendor-list">{vendorOpts.map((v) => <option key={v} value={v} />)}</datalist>
        <Field label="Ngày cần hàng"><input className={inputCls} type="date" value={neededBy} min={existing ? undefined : today} onChange={(e) => setNeededBy(e.target.value)} /></Field>
        <Field label="Mục đích">
          <select className={inputCls} value={purpose} onChange={(e) => setPurpose(e.target.value as PoPurpose)}>
            {(Object.keys(PO_PURPOSE) as PoPurpose[]).map((x) => <option key={x} value={x}>{PO_PURPOSE[x]}</option>)}
          </select>
        </Field>
        <Field label="Đơn bán liên quan" className="sm:col-span-2">
          <select className={inputCls} value={salesOrderId} onChange={(e) => { const v = e.target.value; setSalesOrderId(v); const o = salesOrders.find((x) => x.id === v); if (o?.leadId && !projectId) setProjectId(o.leadId); }}>
            <option value="">Không liên kết</option>
            {salesOrders.filter((o) => o.status !== 'CANCELLED' || o.id === salesOrderId).slice(0, 300).map((o) => <option key={o.id} value={o.id}>{o.code}: {o.customer}</option>)}
          </select>
        </Field>
        <Field label="Dự án liên quan" className="sm:col-span-2">
          <select className={inputCls} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Không liên kết</option>
            {leads.filter((l) => ['ACCEPTED', 'QUOTED', 'WON'].includes(l.status) || l.id === projectId).map((l) => <option key={l.id} value={l.id}>{l.code}: {l.company}</option>)}
          </select>
        </Field>
        <Field label="Ghi chú" className="sm:col-span-4"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Mục đích sử dụng, yêu cầu kỹ thuật…" /></Field>
      </div>

      <h3 className="mb-2 mt-5 text-sm font-semibold">Mặt hàng</h3>
      <div className="space-y-2">
        {lines.map((l, i) => {
          const k = skus.find((s) => s.sku === l.sku);
          return (
            <div key={i} className="grid grid-cols-12 items-start gap-2 rounded bg-[rgb(var(--raised))] p-2">
              <div className="col-span-12 sm:col-span-5">
                <SkuPicker value={l.sku} exclude={lines.filter((_, j) => j !== i).map((x) => x.sku)} onChange={(sku) => setLine(i, { sku, unitPrice: l.unitPrice || (viewCost ? skus.find((s) => s.sku === sku)?.costPrice : 0) || 0 })} />
                {k && <p className="mt-1 text-[11px] text-[rgb(var(--muted))]">{k.unit}, tồn {k.stock.toLocaleString('vi-VN')}, lead-time {k.leadTimeDays} ngày{k.supplier ? `, NCC thường mua: ${k.supplier}` : ''}</p>}
              </div>
              <input className={cn(inputCls, 'col-span-4 py-1.5 text-right text-xs tabular-nums sm:col-span-2')} type="number" min={0} placeholder="Số lượng" value={l.qty || ''} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} aria-label="Số lượng" />
              <input className={cn(inputCls, 'col-span-5 py-1.5 text-right text-xs tabular-nums sm:col-span-2')} inputMode="numeric" placeholder={buyer ? 'Đơn giá mua' : 'Đơn giá (nếu biết)'} value={l.unitPrice ? new Intl.NumberFormat('vi-VN').format(l.unitPrice) : ''} onChange={(e) => setLine(i, { unitPrice: Number(e.target.value.replace(/\D/g, '')) || 0 })} aria-label="Đơn giá" />
              <span className="col-span-2 self-center text-right text-xs tabular-nums text-[rgb(var(--fg2))] max-sm:hidden">{l.qty && l.unitPrice ? vnd(l.qty * l.unitPrice) : '—'}</span>
              <button className="col-span-3 flex justify-center pt-2 text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))] disabled:opacity-40 sm:col-span-1" disabled={lines.length <= 1} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} aria-label="Xóa dòng"><Trash2 className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
      <button className={cn(btnGhost, btnSm, 'mt-2')} onClick={() => setLines((ls) => [...ls, { sku: '', qty: 0, unitPrice: 0, allocations: [] }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm mặt hàng</button>

      {buyer && (
        <>
          <h3 className="mb-2 mt-5 text-sm font-semibold">Phòng Mua</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <Field label="Điều khoản thanh toán" className="sm:col-span-2"><input className={inputCls} value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="VD: tạm ứng 30%, còn lại 30 ngày sau giao" /></Field>
            <Field label="Tạm ứng cho NCC (%)"><input className={cn(inputCls, 'text-right tabular-nums')} type="number" min={0} max={100} value={advancePct || ''} onChange={(e) => setAdvancePct(Number(e.target.value))} /></Field>
            <Field label="Ngày về dự kiến" hint={neededBy && etaOriginal > neededBy ? `Trễ so với ngày cần hàng ${fmtDate(neededBy)}` : undefined}><input className={inputCls} type="date" value={etaOriginal} onChange={(e) => setEtaOriginal(e.target.value)} /></Field>
          </div>

          <div className="mt-4 flex items-center justify-between gap-2">
            <h4 className="text-[13px] font-semibold">So sánh báo giá NCC <span className="font-normal text-[rgb(var(--muted))]">(2–3 báo giá)</span></h4>
            <button className={cn(btnGhost, btnSm)} disabled={quotes.length >= 3} onClick={() => setQuotes((qs) => [...qs, { id: uid('pq'), vendor: '', amount: 0 }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm báo giá</button>
          </div>
          {quotes.length > 0 && (
            <div className="mt-2 space-y-2">
              {quotes.map((q, i) => (
                <div key={q.id} className="grid grid-cols-12 items-center gap-2 rounded bg-[rgb(var(--raised))] p-2">
                  <input className={cn(inputBase, 'col-span-12 py-1.5 text-xs sm:col-span-3')} list="po-vendor-list" placeholder="NCC" value={q.vendor} onChange={(e) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, vendor: e.target.value } : x)))} aria-label="NCC báo giá" />
                  <div className="col-span-6 sm:col-span-2"><MoneyInput value={q.amount} onChange={(n) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, amount: n } : x)))} label="Tổng báo giá" /></div>
                  <input className={cn(inputBase, 'col-span-6 py-1.5 text-right text-xs tabular-nums sm:col-span-2')} type="number" min={0} placeholder="Giao (ngày)" value={q.leadDays ?? ''} onChange={(e) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, leadDays: e.target.value ? Number(e.target.value) : undefined } : x)))} aria-label="Thời gian giao (ngày)" />
                  <input className={cn(inputBase, 'col-span-12 py-1.5 text-xs sm:col-span-3')} placeholder="Ghi chú" value={q.note ?? ''} onChange={(e) => setQuotes((qs) => qs.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} aria-label="Ghi chú báo giá" />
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
          <Field label="Nhận xét so sánh báo giá" className="mt-3"><textarea className={cn(inputCls, 'min-h-16')} value={quoteNote} onChange={(e) => setQuoteNote(e.target.value)} placeholder="VD: chọn NCC A vì giá thấp hơn 4%, giao sớm 5 ngày" /></Field>

          {route && (
            <div className={cn('mt-4 rounded-lg px-3 py-2.5 text-[13px]', route.ok ? 'bg-[rgb(var(--ok)/0.1)]' : 'bg-[rgb(var(--accent)/0.08)]')} role="status">
              {route.ok ? <p><b>Trong thẩm quyền Phòng Mua.</b> Sau khi lưu, bấm "Duyệt & Đặt hàng ngay" ở chi tiết đơn.</p> : (
                <>
                  <p className="font-semibold">Vượt thẩm quyền Phòng Mua, cần trình Ban Lãnh Đạo:</p>
                  <ul className="mt-1 list-disc pl-5">{route.reasons.map((r) => <li key={r.code + (r.sku ?? '')}>{r.text}</li>)}</ul>
                </>
              )}
            </div>
          )}
        </>
      )}

      {review && revs.length > 0 && (
        <div className="mt-4 rounded-lg border border-[rgb(var(--line))] p-3">
          <p className="text-[13px] font-semibold">Thay đổi sẽ ghi vào lịch sử ({revs.length})</p>
          <ul className="mt-1 space-y-0.5 text-[12.5px] text-[rgb(var(--fg2))]">
            {revs.map((r, i) => <li key={i}>{REV_FIELD[r.field]}{r.sku ? ` ${r.sku}` : ''}: {r.oldValue ?? '—'} → {r.newValue ?? '—'}</li>)}
          </ul>
          <Field label={needReason ? 'Lý do thay đổi *' : 'Lý do thay đổi'} className="mt-2"><textarea className={cn(inputCls, 'min-h-14')} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="VD: NCC cũ hết hàng, chuyển sang NCC B giá tương đương" /></Field>
        </div>
      )}
      {touched && errs.length > 0 && <ul className="mt-3 space-y-0.5 text-xs text-[rgb(var(--danger-fg))]">{errs.map((x) => <li key={x}>{x}</li>)}</ul>}
    </Modal>
  );
}
