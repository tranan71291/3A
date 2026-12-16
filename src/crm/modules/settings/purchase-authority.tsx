'use client';

import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Field, MoneyInput, SetBlock } from '../../components/ui';
import { btnGhost, btnPrimary, btnSm, inputCls, useApp } from '../../lib/core';
import { moneyShort, PURCHASE_CFG_DEFAULT, vendorClean, vendorKey } from '../../lib/domain/purchase';
import type { PurchaseCfg } from '../../lib/types';
import { cn } from '../../lib/utils';
import { Switch } from '../platform/console';

// =====================================================================
//  v66: THẨM QUYỀN PHÒNG MUA HÀNG (Cài đặt › Quy trình & phê duyệt)
//  Đơn vượt một điều kiện thì Phòng Mua phải trình Ban Lãnh Đạo; trong thẩm quyền thì "Duyệt & Đặt hàng ngay".
//  Chỉ Ban Giám đốc sửa (máy chủ: $/purchaseCfg chỉ Giám đốc / quản trị doanh nghiệp ghi được — supabase-v66.sql).
// =====================================================================

export function PurchaseAuthority() {
  const { purchaseCfg, setPurchaseCfg, pos, role, me, audit, notify } = useApp();
  const can = role === 'BOD';
  const [d, setD] = useState<PurchaseCfg | null>(null);
  const [add, setAdd] = useState('');
  const cur = d ?? purchaseCfg;
  const set = (p: Partial<PurchaseCfg>) => setD({ ...cur, ...p });
  const dirty = !!d && JSON.stringify(d) !== JSON.stringify(purchaseCfg);
  const addVendor = () => {
    const v = vendorClean(add);
    if (vendorKey(v).length < 2) return;
    if (cur.approvedVendors.some((x) => vendorKey(x) === vendorKey(v))) { notify(`${v} đã có trong danh sách`, 'orange'); return; }
    set({ approvedVendors: [...cur.approvedVendors, v] });
    setAdd('');
  };
  const save = () => {
    if (!d) return;
    if (!(d.limit >= 0) || d.priceUpPct < 0 || d.advancePct < 0 || d.advancePct > 100) return notify('Kiểm tra lại: hạn mức ≥ 0, tỷ lệ % không âm, tạm ứng ≤ 100%', 'red');
    const next: PurchaseCfg = { ...d, updatedBy: me?.id, updatedAt: Date.now() };
    setPurchaseCfg(next);
    audit('PURCHASE_CFG', `Thẩm quyền Phòng Mua: hạn mức ${moneyShort(next.limit)}, tăng giá > ${next.priceUpPct}%, tạm ứng > ${next.advancePct}%, kiểm tra NCC ${next.checkNewVendor ? 'bật' : 'tắt'}, giá vốn ${next.checkCost ? 'bật' : 'tắt'}, ${next.approvedVendors.length} NCC chuẩn`, 'SECURITY');
    setD(null);
    notify('Đã lưu thẩm quyền Phòng Mua', 'teal');
  };
  const known = Array.from(new Map(pos.map((p) => p.vendor).filter((v) => vendorKey(v)).map((v) => [vendorKey(v), vendorClean(v)])).values()).filter((v) => !cur.approvedVendors.some((x) => vendorKey(x) === vendorKey(v)));

  return (
    <SetBlock title="Thẩm quyền Phòng Mua hàng" sub="Đơn vượt một điều kiện dưới đây thì Phòng Mua phải trình Ban Lãnh Đạo duyệt; máy chủ kiểm tra lại khi lưu đơn"
      action={can && dirty ? <span className="flex gap-2"><button className={cn(btnGhost, btnSm)} onClick={() => setD(null)}>Hủy</button><button className={cn(btnPrimary, btnSm)} onClick={save}>Lưu</button></span> : undefined}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field label="Hạn mức giá trị đơn" hint={`Tổng đơn từ ${moneyShort(cur.limit)} trở lên cần Ban Lãnh Đạo duyệt`}><MoneyInput value={cur.limit} disabled={!can} onChange={(n) => set({ limit: n })} label="Hạn mức giá trị đơn" /></Field>
        <Field label="Đơn giá tăng quá (%)" hint="So với lần mua gần nhất cùng SKU (PO đã đặt)"><input className={cn(inputCls, 'text-right tabular-nums')} type="number" min={0} step={0.5} disabled={!can} value={cur.priceUpPct} onChange={(e) => set({ priceUpPct: Number(e.target.value) })} /></Field>
        <Field label="Tạm ứng cho NCC quá (%)" hint="Phần trăm giá trị đơn trả trước"><input className={cn(inputCls, 'text-right tabular-nums')} type="number" min={0} max={100} disabled={!can} value={cur.advancePct} onChange={(e) => set({ advancePct: Number(e.target.value) })} /></Field>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2">
        <div className="flex items-start gap-3"><Switch on={cur.checkNewVendor} disabled={!can} onChange={(v) => set({ checkNewVendor: v })} label="Kiểm tra NCC mới" /><div><p className="text-[13.5px]">Kiểm tra nhà cung cấp</p><p className="text-[12px] text-[rgb(var(--muted))]">NCC mới (chưa từng có PO đã đặt) hoặc ngoài danh sách chuẩn (khi danh sách có tên). So tên không phân biệt hoa / thường, bỏ khoảng trắng thừa</p></div></div>
        <div className="flex items-start gap-3"><Switch on={cur.checkCost} disabled={!can} onChange={(v) => set({ checkCost: v })} label="Kiểm tra giá vốn" /><div><p className="text-[13.5px]">Đơn giá vượt giá vốn chuẩn</p><p className="text-[12px] text-[rgb(var(--muted))]">So với giá vốn nhập Hãng của SKU (danh mục Sản phẩm)</p></div></div>
      </div>
      <div className="mt-4">
        <p className="text-[13px] font-medium">Danh sách NCC chuẩn ({cur.approvedVendors.length})</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {cur.approvedVendors.map((v) => (
            <span key={vendorKey(v)} className="inline-flex items-center gap-1 rounded-md bg-[rgb(var(--raised))] px-2 py-1 text-[12.5px]">
              {v}
              {can && <button className="text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))]" onClick={() => set({ approvedVendors: cur.approvedVendors.filter((x) => x !== v) })} aria-label={`Bỏ ${v}`}><X className="h-3.5 w-3.5" /></button>}
            </span>
          ))}
          {!cur.approvedVendors.length && <span className="text-[12.5px] text-[rgb(var(--muted))]">Chưa có. Khi danh sách trống, chỉ NCC chưa từng đặt hàng bị tính là NCC mới.</span>}
        </div>
        {can && (
          <div className="mt-2 flex max-w-lg gap-2">
            <input className={inputCls} value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addVendor(); } }} list="po-cfg-vendors" placeholder="Tên NCC" aria-label="Thêm NCC chuẩn" />
            <datalist id="po-cfg-vendors">{known.map((v) => <option key={v} value={v} />)}</datalist>
            <button className={cn(btnGhost, 'shrink-0')} onClick={addVendor}><Plus className="h-4 w-4" aria-hidden />Thêm</button>
          </div>
        )}
      </div>
      <p className="mt-3 text-[12px] text-[rgb(var(--muted))]">
        {can ? 'Mặc định: hạn mức ' : 'Chỉ Ban Giám đốc sửa được. Mặc định: hạn mức '}{moneyShort(PURCHASE_CFG_DEFAULT.limit)}, tăng giá {PURCHASE_CFG_DEFAULT.priceUpPct}%, tạm ứng {PURCHASE_CFG_DEFAULT.advancePct}%. Người đề xuất và người đã sửa NCC / đơn giá không tự duyệt khi đơn trình Ban Lãnh Đạo.
      </p>
    </SetBlock>
  );
}
