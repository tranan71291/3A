'use client';

// =====================================================================
//  v73 LIÊN KẾT THEO TỪNG TRƯỜNG (quy tắc bắt buộc cho mọi màn về sau)
//  - Xanh --link (#10519F), rê chuột cam --link-hover (#F28C28) + gạch chân.
//  - Bấm vào mở ĐÚNG bản ghi đang ghi trong ô: mã phiếu -> phiếu; chứng từ gốc -> chứng từ đó; khách hàng -> hồ sơ khách.
//  - Chỉ tô xanh khi mở được (có bản ghi trong phạm vi dữ liệu + vai trò được cấp phân hệ đích). Không mở được -> chữ thường.
//  - Không dừng ở bảng: dùng cho thẻ điện thoại, bảng trượt, form chi tiết, báo cáo.
//  - Vùng trống của dòng vẫn mở bản ghi chính của dòng (onClick của <tr>); liên kết tự chặn nổi bọt.
// =====================================================================
import { Fragment, type ReactNode } from 'react';
import { useApp } from '../lib/core';
import { CODE_RE, customerRef, entityByCode, entityOpenable, ENTITY_LABEL, supplierKey, type EntityKind, type EntityRef } from '../lib/entity';
import { cn } from '../lib/utils';

function LinkBtn({ to, children, className, title }: { to: EntityRef; children: ReactNode; className?: string; title?: string }) {
  const { openEntity } = useApp();
  return (
    <button type="button" className={cn('lk', className)} data-lk={`${to.kind}:${to.id}`} title={title ?? `Mở ${ENTITY_LABEL[to.kind].toLowerCase()}`}
      onClick={(e) => { e.stopPropagation(); openEntity(to); }}>{children}</button>
  );
}

/** Liên kết tới một bản ghi đã biết loại + ID. Không mở được thì hiện chữ thường (cùng className) */
export function Lk({ kind, id, children, className, title }: { kind: EntityKind; id?: string | null; children: ReactNode; className?: string; title?: string }) {
  const app = useApp();
  const to = id ? { kind, id } : null;
  if (!to || !entityOpenable(to, app)) return <span className={className}>{children}</span>;
  return <LinkBtn to={to} className={className} title={title}>{children}</LinkBtn>;
}

/** Ô "Chứng từ gốc" / "Tham chiếu": tự tìm chứng từ theo mã. Không tìm thấy -> chữ thường */
export function RefLk({ code, children, className }: { code?: string | null; children?: ReactNode; className?: string }) {
  const app = useApp();
  if (!code) return null;
  const to = entityByCode(code, app);
  if (!to) return <span className={className}>{children ?? code}</span>;
  return <LinkBtn to={to} className={className}>{children ?? code}</LinkBtn>;
}

/** Chuỗi tự do có thể chứa mã chứng từ (diễn giải, ghi chú): tô liên kết từng mã tìm thấy, phần còn lại giữ nguyên */
export function RefText({ text, className }: { text?: string | null; className?: string }) {
  const app = useApp();
  if (!text) return null;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(CODE_RE)) {
    const to = entityByCode(m[0], app);
    if (!to || m.index === undefined) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<LinkBtn key={m.index} to={to}>{m[0]}</LinkBtn>);
    last = m.index + m[0].length;
  }
  if (!out.length) return <span className={className}>{text}</span>;
  if (last < text.length) out.push(text.slice(last));
  return <span className={className}>{out.map((x, i) => <Fragment key={i}>{x}</Fragment>)}</span>;
}

/** Tên khách hàng: theo ID; bản ghi cũ chỉ lưu tên thì khớp đúng tên (trùng tên không đoán) */
export function CustLk({ id, name, children, className }: { id?: string | null; name?: string | null; children?: ReactNode; className?: string }) {
  const app = useApp();
  const label = children ?? name ?? '';
  const to = customerRef(id ?? undefined, name ?? undefined, app);
  if (!to) return <span className={className}>{label}</span>;
  return <LinkBtn to={to} className={className}>{label}</LinkBtn>;
}

/** Nhà cung cấp (gom theo tên): mở hồ sơ nhà cung cấp */
export function SupLk({ name, className }: { name?: string | null; className?: string }) {
  if (!name) return null;
  return <Lk kind="supplier" id={supplierKey(name)} className={className}>{name}</Lk>;
}

/**
 * Dải "Liên quan" ở đầu bảng chi tiết: các bản ghi nối với bản ghi đang xem (khách hàng, chứng từ gốc, chứng từ sinh ra).
 * Mỗi mục là một <Rel label="…"> chứa đúng một liên kết; mục không có bản ghi thì truyền null để bỏ.
 */
export function RelatedLinks({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5 rounded-md bg-[rgb(var(--ink)/0.035)] px-3 py-2 text-[13px]" data-related>{children}</div>;
}
export function Rel({ label, children }: { label: string; children: ReactNode }) {
  return <span className="inline-flex min-w-0 items-baseline gap-1.5"><span className="shrink-0 text-[rgb(var(--muted))]">{label}</span>{children}</span>;
}

/** Mã SKU / tên sản phẩm: mở thẻ sản phẩm */
export function SkuLk({ sku, children, className }: { sku?: string | null; children?: ReactNode; className?: string }) {
  return <Lk kind="sku" id={sku} className={className}>{children ?? sku}</Lk>;
}
