'use client';

import { ListTree, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { SkuLk } from '../../components/entity-link';
import { btnGhost, btnPrimary, btnSm, fmtDT, fmtN, inputCls, useApp } from '../../lib/core';
import { bomClean, bomErrors } from '../../lib/domain/conversion';
import type { BomLine, SkuItem } from '../../lib/types';
import { cn } from '../../lib/utils';
import { SkuPicker } from '../supply/purchase-orders';

// =====================================================================
//  v67: ĐỊNH MỨC VẬT TƯ (BOM 1 CẤP) của một sản phẩm — xem và sửa ngay trong bảng trượt chi tiết SKU (không mở popup chồng).
//  Lưu trên SkuItem.bom; người sửa = quyền sửa danh mục (po.manage). Dùng để tính chênh lệch khi chuyển đổi / tách–ghép.
// =====================================================================

export function BomSection({ s, startEdit = false }: { s: SkuItem; startEdit?: boolean }) {
  const { skus, setSkus, canDo, me, userName, notify } = useApp();
  const canEdit = canDo('po.manage') && !s.archived;
  const [edit, setEdit] = useState(startEdit && canEdit);
  const [rows, setRows] = useState<BomLine[]>(s.bom?.length ? s.bom.map((l) => ({ ...l })) : [{ sku: '', qty: 1 }]);
  const unitOf = (code: string) => skus.find((k) => k.sku === code)?.unit ?? '';
  const nameOf = (code: string) => skus.find((k) => k.sku === code)?.name ?? 'Mã đã xóa khỏi danh mục';
  const clean = bomClean(rows);
  const errs = bomErrors(s.sku, rows.filter((r) => r.sku || r.qty !== 1), skus);
  const setRow = (i: number, p: Partial<BomLine>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const begin = () => { setRows(s.bom?.length ? s.bom.map((l) => ({ ...l })) : [{ sku: '', qty: 1 }]); setEdit(true); };
  const save = () => {
    if (errs.length) return notify(errs[0], 'red');
    setSkus((all) => all.map((k) => (k.sku === s.sku ? { ...k, bom: clean.length ? clean : undefined, bomAt: Date.now(), bomBy: me?.id } : k)));
    setEdit(false);
    notify(clean.length ? `Đã lưu định mức ${s.sku}: ${clean.length} vật tư` : `Đã xóa định mức ${s.sku}`, 'teal');
  };

  return (
    <section>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><ListTree className="h-4 w-4 text-[rgb(var(--muted))]" aria-hidden />Định mức vật tư ({s.bom?.length ?? 0})</h3>
        {canEdit && !edit && <button className={cn(btnGhost, btnSm)} onClick={begin}><Pencil className="h-3.5 w-3.5" aria-hidden />{s.bom?.length ? 'Sửa định mức' : 'Thêm định mức'}</button>}
      </div>
      <p className="mb-2 text-xs text-[rgb(var(--muted))]">Định mức 1 cấp: chỉ ghi vật tư cấu thành trực tiếp cho 1 {s.unit || 'đơn vị'} sản phẩm. Vật tư có định mức riêng không tự bung thêm cấp.</p>

      {!edit && (s.bom?.length ? (
        <>
          <table className="dt w-full text-sm">
            <thead className="text-[11px] text-[rgb(var(--muted))]"><tr className="border-b border-[rgb(var(--line))]"><th className="py-1.5 text-left font-medium">Mã vật tư</th><th className="py-1.5 text-left font-medium">Tên vật tư</th><th className="py-1.5 text-right font-medium">SL / 1 SP</th><th className="py-1.5 pl-2 text-left font-medium">ĐVT</th></tr></thead>
            <tbody>
              {s.bom.map((l) => (
                <tr key={l.sku} className="border-b border-[rgb(var(--ink)/0.06)]">
                  <td className="py-1.5"><SkuLk sku={l.sku} /></td>
                  <td className="py-1.5"><span className="block max-w-[220px] truncate" title={l.note ? `${nameOf(l.sku)} · ${l.note}` : nameOf(l.sku)}>{nameOf(l.sku)}</span></td>
                  <td className="py-1.5 text-right tabular-nums">{fmtN(l.qty)}</td>
                  <td className="py-1.5 pl-2 text-[rgb(var(--fg2))]">{unitOf(l.sku)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {s.bomAt && <p className="mt-1 text-xs text-[rgb(var(--muted))]">Sửa lần cuối {fmtDT(new Date(s.bomAt).toISOString())}{s.bomBy ? ` bởi ${userName(s.bomBy)}` : ''}</p>}
        </>
      ) : <p className="text-sm text-[rgb(var(--muted))]">Chưa có định mức. Cần định mức cho cả sản phẩm nguồn và đích thì mới lập lệnh chuyển đổi / tách–ghép được.</p>)}

      {edit && (
        <div className="space-y-2">
          <div className="hidden grid-cols-[minmax(0,1fr)_88px_minmax(0,0.7fr)_32px] gap-2 text-[11px] text-[rgb(var(--muted))] sm:grid"><span>Vật tư</span><span className="text-right">SL / 1 SP</span><span>Ghi chú</span><span /></div>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_88px_32px] gap-2 sm:grid-cols-[minmax(0,1fr)_88px_minmax(0,0.7fr)_32px]">
              <SkuPicker value={r.sku} onChange={(v) => setRow(i, { sku: v })} exclude={[s.sku, ...rows.filter((_, j) => j !== i).map((x) => x.sku)]} />
              <input className={cn(inputCls, 'py-1.5 text-right text-xs tabular-nums')} type="number" min={0} step="any" value={Number.isFinite(r.qty) ? r.qty : ''} onChange={(e) => setRow(i, { qty: e.target.value === '' ? NaN : Number(e.target.value) })} aria-label={`Số lượng dòng ${i + 1}`} />
              <input className={cn(inputCls, 'col-span-2 py-1.5 text-xs sm:col-span-1')} value={r.note ?? ''} onChange={(e) => setRow(i, { note: e.target.value })} placeholder="Ghi chú (tùy chọn)" aria-label={`Ghi chú dòng ${i + 1}`} />
              <button className="row-start-1 col-start-3 grid h-8 w-8 place-items-center rounded text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))] sm:col-start-4" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((_, j) => j !== i) : [{ sku: '', qty: 1 }]))} aria-label={`Xóa dòng ${i + 1}`}><Trash2 className="h-4 w-4" aria-hidden /></button>
            </div>
          ))}
          <button className={cn(btnGhost, btnSm)} onClick={() => setRows((rs) => [...rs, { sku: '', qty: 1 }])}><Plus className="h-3.5 w-3.5" aria-hidden />Thêm vật tư</button>
          {errs.length > 0 && <ul className="list-disc rounded bg-[rgb(var(--danger)/0.08)] py-2 pl-7 pr-3 text-[12.5px] text-[rgb(var(--danger-fg))]" role="alert">{errs.slice(0, 4).map((e) => <li key={e}>{e}</li>)}</ul>}
          <div className="flex justify-end gap-2">
            <button className={btnGhost} onClick={() => setEdit(false)}>Hủy</button>
            <button className={btnPrimary} disabled={errs.length > 0} onClick={save}>Lưu định mức</button>
          </div>
        </div>
      )}
    </section>
  );
}
