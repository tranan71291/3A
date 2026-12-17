'use client';

// =====================================================================
//  v73 NƠI MỞ BẢN GHI TỪ LIÊN KẾT (một chỗ cho toàn app)
//  App giữ một ngăn xếp EntityRef; mỗi phần tử kết xuất thành đúng bảng chi tiết của loại đó.
//  Mọi bảng đều đăng ký vào ngăn xếp lớp phủ (useOverlay): chỉ bảng trên cùng hiện -> "bảng mới thay bảng cũ, không chồng bảng";
//  đóng bảng trên là về bảng trước (đầu bảng có "‹ Quay lại <bảng trước>").
//  Màn đích dùng lại bảng chi tiết sẵn có của từng phân hệ; 3 loại chưa có màn riêng được dựng gọn ở đây:
//  Đơn bán (xem nhanh), Chương trình quỹ, Nhà cung cấp (gom theo tên từ đơn mua / sản phẩm / phiếu nhập).
// =====================================================================
import { ExternalLink } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Drawer } from '../../components/drawer';
import { CustLk, Lk, RefLk, SkuLk } from '../../components/entity-link';
import { Chip, OverlayName, Table } from '../../components/ui';
import { compact, fmtDate, fmtN, progName, PROGRAM_STATUS, rowCls, SALE_DELIVERY, SALE_PAY, tdCls, tdFirst, tdLast, useApp, VOUCHER_META, vnd } from '../../lib/core';
import { PO_STATUS, poStatusOf } from '../../lib/domain/purchase';
import { SALE_STATUS, salePaid, saleLineNet, saleTotals } from '../../lib/domain/sales';
import { sponsorOfProgram } from '../../lib/business';
import { ENTITY_LABEL, entityLabel, supplierKey, supplierNames, type EntityRef } from '../../lib/entity';
import { cn } from '../../lib/utils';
import { InstallDrawer } from '../alux/install';
import { JobDrawer } from '../alux/orders';
import { WorkOrderDrawer } from '../alux/production';
import { CustomerDrawer } from '../customers/customer-360';
import { CashViewModal } from '../finance/cashbook';
import { ClaimDrawer } from '../mdf/claims';
import { SkuDetail } from '../products/catalog';
import { ProjectDrawer } from '../projects/projects';
import { PurchaseDrawer } from '../supply/purchase-drawer';
import { ConversionDrawer } from '../warehouse/conversion';
import { VoucherModal } from '../warehouse/warehouse';

const R = (x: string) => <span className="block text-right">{x}</span>;

/** Lưới thông tin 2 cột, nhãn trên giá trị (quy tắc form / bảng trượt mật độ cao) */
function Facts({ rows }: { rows: [string, ReactNode][] }) {
  const live = rows.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== false);
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {live.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-[rgb(var(--muted))]">{k}</dt>
          <dd className="mt-0.5 break-words text-sm text-[rgb(var(--fg))]">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
const Sec = ({ title, children }: { title: string; children: ReactNode }) => (
  <section><h3 className="mb-2 text-sm font-semibold text-[rgb(var(--fg))]">{title}</h3>{children}</section>
);

/** Đơn bán: xem nhanh trong bảng trượt. Thao tác (duyệt, thu tiền, xuất kho, sửa) làm ở màn đơn đầy đủ */
export function SaleQuickDrawer({ id, onClose, onFull }: { id: string; onClose: () => void; onFull: (id: string) => void }) {
  const { mySales, quotes, stockVouchers, cashEntries, warehouses, userName, skus } = useApp();
  const o = mySales.find((x) => x.id === id);
  if (!o) return null;
  const t = saleTotals(o);
  const paid = salePaid(o);
  const quote = o.quoteId ? quotes.find((q) => q.id === o.quoteId) : undefined;
  const vouchers = stockVouchers.filter((v) => v.ref === o.code || (o.issueRefs ?? []).includes(v.code));
  const cash = cashEntries.filter((e) => e.ref === o.code);
  // dữ liệu cũ / nhập từ ngoài có thể mang trạng thái lạ: vẫn mở được bảng, hiện nguyên mã trạng thái
  const st = SALE_STATUS[o.status] ?? { label: String(o.status), tone: 'muted' as const };
  return (
    <Drawer title={`Đơn bán ${o.code}`} eyebrow={o.customer} badge={<Chip tone={st.tone}>{st.label}</Chip>} size="lg" onClose={onClose}
      footerNote={<>Tổng <b className="text-[rgb(var(--fg))]">{vnd(t.grand)}</b> · Đã thu {vnd(paid)} · Còn {vnd(Math.max(0, t.grand - paid))}</>}
      primaryAction={{ label: 'Mở đơn đầy đủ', icon: ExternalLink, onClick: () => onFull(o.id) }}>
      <div data-entity-panel="sale" className="space-y-6">
        <Facts rows={[
          ['Khách hàng', <CustLk key="c" id={o.customerId} name={o.customer} />],
          ['Ngày đặt', fmtDate(o.date)],
          ['Báo giá', quote ? <Lk key="q" kind="quote" id={quote.id} className="code-chip">{quote.code}</Lk> : null],
          ['Dự án', o.leadId ? <Lk key="l" kind="lead" id={o.leadId}>Xem dự án</Lk> : null],
          ['Kho xuất', warehouses.find((w) => w.id === o.whId)?.name],
          ['Giao hàng', SALE_DELIVERY[o.delivery] ? `${SALE_DELIVERY[o.delivery]}${o.deliverAt ? ` · ${fmtDate(o.deliverAt.slice(0, 10))}` : ''}` : null],
          ['Thanh toán', SALE_PAY[o.pay] ? `${SALE_PAY[o.pay]}${o.creditDays ? ` · ${o.creditDays} ngày` : ''}` : null],
          ['Người lập', o.by ? userName(o.by) : null],
          ['Ghi chú', o.note],
        ]} />
        <Sec title="Hàng hóa">
          <Table id="ent-sale-lines" select={false} colPick={false} minW={560}
            head={['Mã hàng', 'Tên hàng', R('SL'), R('Đơn giá'), R('Thành tiền')]}
            foot={['', `Cộng ${o.lines.length} dòng`, '', '', R(fmtN(t.net))]}>
            {o.lines.map((l) => (
              <tr key={l.id} className={rowCls}>
                <td className={cn(tdFirst, 'whitespace-nowrap')}>{l.kind === 'SKU' && l.ref ? <SkuLk sku={l.ref} className="code-chip" /> : '—'}</td>
                <td className={tdCls}>{l.name || (l.kind === 'SKU' ? skus.find((s) => s.sku === l.ref)?.name : '') || '—'}</td>
                <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{fmtN(l.qty)} {l.unit}</td>
                <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{fmtN(l.price)}</td>
                <td className={cn(tdLast, 'whitespace-nowrap text-right tabular-nums')}>{fmtN(saleLineNet(l))}</td>
              </tr>
            ))}
          </Table>
        </Sec>
        {(vouchers.length > 0 || cash.length > 0) && (
          <Sec title="Chứng từ liên quan">
            <Facts rows={[
              ['Phiếu kho', vouchers.length ? <span key="v" className="flex flex-wrap gap-x-3 gap-y-1">{vouchers.map((v) => <Lk key={v.id} kind="voucher" id={v.id} className="code-chip">{v.code}</Lk>)}</span> : null],
              ['Phiếu quỹ', cash.length ? <span key="e" className="flex flex-wrap gap-x-3 gap-y-1">{cash.map((e) => <Lk key={e.id} kind="cash" id={e.id} className="code-chip">{e.code}</Lk>)}</span> : null],
            ]} />
          </Sec>
        )}
      </div>
    </Drawer>
  );
}

/** Chương trình quỹ Hãng: màn xem (trước v73 chỉ có form sửa) */
export function ProgramDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { programs, claims, sponsors, userName, canDo, openProgramForm } = useApp();
  const p = programs.find((x) => x.id === id);
  if (!p) return null;
  const st = PROGRAM_STATUS[p.status] ?? { label: String(p.status), tone: 'muted' as const };
  const mine = claims.filter((c) => c.programId === p.id);
  const sp = sponsorOfProgram(p.id, programs, sponsors);
  const editable = canDo('program.create') && ['PENDING_INTERNAL', 'PENDING_VENDOR'].includes(p.status);
  return (
    <Drawer title={p.title} eyebrow={p.code} badge={<Chip tone={st.tone}>{st.label}</Chip>} size="md" onClose={onClose}
      primaryAction={editable ? { label: 'Sửa đề xuất', onClick: () => openProgramForm(undefined, p.id) } : undefined}>
      <div data-entity-panel="program" className="space-y-6">
        <Facts rows={[
          ['Khách hàng hưởng lợi', p.customerId ? <CustLk key="c" id={p.customerId} /> : 'Hoạt động chung'],
          ['Hãng tài trợ', sp?.name],
          ['Hạng mục', progName(p.type)],
          ['Thời gian', `${fmtDate(p.start)} – ${fmtDate(p.end)}`],
          ['Ngân sách đề xuất', vnd(p.requested)],
          ['Hãng tài trợ (giữ chỗ)', `${vnd(p.held)} · ${p.sharePct}%`],
          ['Mã Pre-Approval', p.preApprovalId],
          ['Người đề xuất', p.requestedBy ? userName(p.requestedBy) : null],
          ['Người duyệt nội bộ', p.approvedBy ? userName(p.approvedBy) : null],
          ['Hãng duyệt ngày', p.vendorApprovedAt ? fmtDate(p.vendorApprovedAt.slice(0, 10)) : null],
        ]} />
        {mine.length > 0 && (
          <Sec title="Hồ sơ claim">
            <Table id="ent-prog-claims" select={false} colPick={false} minW={420} head={['Mã claim', 'Kỳ', R('Đề nghị'), 'Tình trạng']}>
              {mine.map((c) => (
                <tr key={c.id} className={rowCls}>
                  <td className={cn(tdFirst, 'whitespace-nowrap')}><Lk kind="claim" id={c.id} className="code-chip">{c.code}</Lk></td>
                  <td className={cn(tdCls, 'whitespace-nowrap')}>{c.period}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{fmtN(c.claimed)}</td>
                  <td className={cn(tdLast, 'whitespace-nowrap')}>{c.offset ? 'Đã cấn trừ' : c.submitted ? 'Đã nộp Hãng' : 'Đang lập'}</td>
                </tr>
              ))}
            </Table>
          </Sec>
        )}
      </div>
    </Drawer>
  );
}

/** Nhà cung cấp: chưa có danh mục riêng nên hồ sơ gom theo tên từ đơn mua, sản phẩm và phiếu nhập */
export function SupplierDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const app = useApp();
  const { pos, skus, stockVouchers } = app;
  const name = supplierNames(app).get(id);
  if (!name) return null;
  const myPos = pos.filter((p) => supplierKey(p.vendor) === id).sort((a, b) => b.orderDate.localeCompare(a.orderDate));
  const mySkus = skus.filter((s) => supplierKey(s.supplier) === id);
  const myIn = stockVouchers.filter((v) => v.type === 'IN' && supplierKey(v.partner) === id).sort((a, b) => b.date.localeCompare(a.date));
  const val = (p: (typeof pos)[number]) => p.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  const live = myPos.filter((p) => !['CANCELLED', 'REJECTED'].includes(poStatusOf(p)));
  return (
    <Drawer title={name} eyebrow="Nhà cung cấp" size="lg" onClose={onClose}
      footerNote={<>{live.length} đơn mua · Tổng đặt <b className="text-[rgb(var(--fg))]">{compact(live.reduce((s, p) => s + val(p), 0))}</b> · {mySkus.length} mặt hàng</>}>
      <div data-entity-panel="supplier" className="space-y-6">
        {myPos.length > 0 && (
          <Sec title="Đơn mua">
            <Table id="ent-sup-po" select={false} colPick={false} minW={520} head={['Mã đơn', 'Ngày đặt', 'Dự kiến về', R('Giá trị'), 'Trạng thái']}>
              {myPos.slice(0, 30).map((p) => { const s = PO_STATUS[poStatusOf(p)] ?? { label: String(p.status ?? ''), tone: 'muted' as const }; return (
                <tr key={p.id} className={rowCls}>
                  <td className={cn(tdFirst, 'whitespace-nowrap')}><Lk kind="po" id={p.id} className="code-chip">{p.code}</Lk></td>
                  <td className={cn(tdCls, 'whitespace-nowrap tabular-nums')}>{fmtDate(p.orderDate)}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap tabular-nums')}>{fmtDate(p.expectedDate)}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap text-right tabular-nums')}>{fmtN(val(p))}</td>
                  <td className={cn(tdLast, 'whitespace-nowrap')}><Chip tone={s.tone}>{s.label}</Chip></td>
                </tr>
              ); })}
            </Table>
          </Sec>
        )}
        {mySkus.length > 0 && (
          <Sec title="Sản phẩm cung cấp">
            <Table id="ent-sup-sku" select={false} colPick={false} minW={520} head={['SKU', 'Tên sản phẩm', 'ĐVT', R('Tồn')]}>
              {mySkus.slice(0, 50).map((s) => (
                <tr key={s.sku} className={rowCls}>
                  <td className={cn(tdFirst, 'whitespace-nowrap')}><SkuLk sku={s.sku} className="code-chip" /></td>
                  <td className={tdCls}>{s.name}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap')}>{s.unit}</td>
                  <td className={cn(tdLast, 'whitespace-nowrap text-right tabular-nums')}>{fmtN(s.stock)}</td>
                </tr>
              ))}
            </Table>
          </Sec>
        )}
        {myIn.length > 0 && (
          <Sec title="Phiếu nhập kho">
            <Table id="ent-sup-in" select={false} colPick={false} minW={420} head={['Mã phiếu', 'Ngày', 'Chứng từ gốc', 'Lý do']}>
              {myIn.slice(0, 30).map((v) => (
                <tr key={v.id} className={rowCls}>
                  <td className={cn(tdFirst, 'whitespace-nowrap')}><Lk kind="voucher" id={v.id} className="code-chip">{v.code}</Lk></td>
                  <td className={cn(tdCls, 'whitespace-nowrap tabular-nums')}>{fmtDate(v.date)}</td>
                  <td className={cn(tdCls, 'whitespace-nowrap')}>{v.ref ? <RefLk code={v.ref} className="code-chip" /> : '—'}</td>
                  <td className={tdLast}>{v.reason || VOUCHER_META[v.type].label}</td>
                </tr>
              ))}
            </Table>
          </Sec>
        )}
      </div>
    </Drawer>
  );
}

/** Một phần tử của ngăn xếp -> bảng chi tiết đúng loại. Bản ghi không còn (đã xóa) thì không vẽ gì */
export function EntityPanel(p: { e: EntityRef; onClose: () => void; onFullSale: (id: string) => void }) {
  const app = useApp();
  // tên của bảng này trong ngăn xếp lớp phủ: "Đơn mua PO-2026-0001", "Phiếu kho XK-…"; khách hàng / nhà cung cấp chỉ ghi tên
  const [tok] = useState<{ name: string; by?: number }>(() => ({ name: '' }));
  const label = entityLabel(p.e, app) ?? '';
  tok.name = p.e.kind === 'customer' || p.e.kind === 'supplier' ? label : `${ENTITY_LABEL[p.e.kind]} ${label}`.trim();
  return <OverlayName.Provider value={tok}><EntityBody {...p} /></OverlayName.Provider>;
}

function EntityBody({ e, onClose, onFullSale }: { e: EntityRef; onClose: () => void; onFullSale: (id: string) => void }) {
  const { stockVouchers, cashEntries } = useApp();
  switch (e.kind) {
    case 'customer': return <CustomerDrawer id={e.id} onClose={onClose} />;
    case 'supplier': return <SupplierDrawer id={e.id} onClose={onClose} />;
    case 'sku': return <SkuDetail sku={e.id} onClose={onClose} />;
    case 'sale': return <SaleQuickDrawer id={e.id} onClose={onClose} onFull={onFullSale} />;
    case 'po': return <PurchaseDrawer id={e.id} onClose={onClose} />;
    case 'voucher': { const v = stockVouchers.find((x) => x.id === e.id); return v ? <VoucherModal type={v.type} voucher={v} onClose={onClose} /> : null; }
    case 'conversion': return <ConversionDrawer id={e.id} onClose={onClose} />;
    case 'cash': { const c = cashEntries.find((x) => x.id === e.id); return c ? <CashViewModal e={c} onClose={onClose} /> : null; }
    case 'lead': return <ProjectDrawer id={e.id} onClose={onClose} />;
    case 'job': return <JobDrawer id={e.id} onClose={onClose} />;
    case 'workorder': return <WorkOrderDrawer id={e.id} onClose={onClose} />;
    case 'install': return <InstallDrawer id={e.id} onClose={onClose} />;
    case 'program': return <ProgramDrawer id={e.id} onClose={onClose} />;
    case 'claim': return <ClaimDrawer id={e.id} onClose={onClose} />;
    // Báo giá / hợp đồng mở bằng trình soạn ở chế độ xem (App xử lý trong openEntity) nên không vào ngăn xếp này
    case 'quote': case 'contract': return null;
  }
}
