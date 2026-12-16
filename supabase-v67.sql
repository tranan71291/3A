-- =====================================================================
--  3A Platform — v67: Định mức vật tư (BOM) & Lệnh chuyển đổi / Tách–ghép (coll 'conversionOrders')
--  Chạy SAU supabase-v66.sql (dùng lại has_perm, po_prefix). Chạy lại nhiều lần không sao (chỉ thay hàm / trigger).
--  Không đổi bảng, không đổi / xóa dữ liệu. Không dùng service_role: kiểm tra chạy trong trigger khi người dùng ghi bằng JWT
--  của chính họ (RLS như cũ).
--  Thứ tự với deploy: chạy trước hay sau khi deploy code v67 đều được — app cũ không ghi 'conversionOrders';
--  has_perm chỉ thêm mặc định cho 2 quyền mới / bổ sung, các quyền cũ giữ nguyên kết quả.
--
--  1. has_perm: thêm mặc định 'conversion.manage' (Giám đốc, Trưởng phòng, Sales, Kế toán) và 'stock.approve'
--     (Giám đốc, Kế toán) — khớp src/crm/lib/domain/perms.ts. Phần còn lại giữ nguyên bản v66.
--  2. conv_keeper(t, me): Thủ kho = quyền duyệt phiếu kho (stock.approve) hoặc người quản lý kho tổng.
--  3. conversion_guard (trigger trên public.records, chỉ coll 'conversionOrders') — cùng luật với
--     src/crm/lib/domain/conversion.ts convGuard:
--     - lệnh mới đứng tên chính mình (requestedBy), cần quyền conversion.manage;
--     - nháp: người tạo hoặc Giám đốc sửa / xóa; xác nhận lệnh: quyền conversion.manage;
--     - sau khi xác nhận: khóa SP nguồn / đích, số lượng, kho, nhân công, bảng vật tư, giá vốn dự kiến, đơn bán liên kết;
--       chờ vật tư: chỉ thêm đề xuất mua (prIds chỉ được thêm, cần quyền lệnh) và đánh dấu đủ vật tư (readyAt);
--     - bắt đầu thực hiện: quyền lệnh hoặc Thủ kho;
--     - hoàn thành: chỉ Thủ kho, người xác nhận ghi đúng là mình, khác người tạo lệnh (Giám đốc được, bắt buộc selfLog);
--     - hủy: quyền lệnh, bắt buộc lý do (≥ 3 ký tự); lệnh đã hủy không sửa;
--     - lệnh hoàn thành: chỉ ghi một lần "đã cập nhật giá vốn" (quyền xem giá vốn + sửa danh mục), còn lại không sửa;
--     - không xóa lệnh đã xác nhận (hủy thay vì xóa).
--  Kế toán: phiếu kho của lệnh không gắn đơn bán → không sinh bút toán (v58 giữ nguyên); không đổi định khoản.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Quyền thao tác (bản v66 + mặc định conversion.manage, stock.approve)
-- ---------------------------------------------------------------------
create or replace function public.has_perm(t text, a text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  p jsonb; me text; r text; v jsonb;
begin
  if public.is_platform_admin() or public.is_tenant_admin(t) then return true; end if;
  if not public.is_member(t) then return false; end if;
  r := coalesce(public.member_role(t), 'BOD'); -- tài khoản cũ chưa có vai trò: coi như Giám đốc (giống can_write)
  me := public.member_app_user(t);
  select x.data into p from public.records x where x.tenant_id = t and x.coll = '$' and x.id = 'perms' and not x.deleted;
  if me is not null then
    v := p->'users'->me->'actions'->a;
    if jsonb_typeof(v) = 'boolean' then return v = 'true'::jsonb; end if;
  end if;
  v := p->'actions'->a;
  if jsonb_typeof(v) = 'array' then return v ? r; end if;
  return case a
    when 'po.manage' then r in ('BOD', 'DEPT_HEAD', 'ACCOUNTANT')
    when 'po.request' then true
    when 'price.viewCost' then r in ('BOD', 'DEPT_HEAD')
    when 'conversion.manage' then r in ('BOD', 'DEPT_HEAD', 'SALES_REP', 'ACCOUNTANT')
    when 'stock.approve' then r in ('BOD', 'ACCOUNTANT')
    else r = 'BOD'
  end;
end $$;
revoke all on function public.has_perm(text, text) from public, anon;
grant execute on function public.has_perm(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Thủ kho: quyền duyệt phiếu kho hoặc quản lý kho tổng (kho có main = true)
-- ---------------------------------------------------------------------
create or replace function public.conv_keeper(t text, me text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_perm(t, 'stock.approve') or (me is not null and exists (
    select 1 from public.records w
    where w.tenant_id = t and w.coll = 'warehouses' and not w.deleted
      and w.data->>'main' = 'true' and w.data->>'managerId' = me))
$$;
revoke all on function public.conv_keeper(text, text) from public, anon;
grant execute on function public.conv_keeper(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Trigger kiểm tra ghi lệnh chuyển đổi
-- ---------------------------------------------------------------------
create or replace function public.conversion_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t text; d jsonb; o jsonb; ns text; os text; me text; role text; is_new boolean; manage boolean; boss boolean;
  vol text[] := array['status', 'readyAt', 'prIds', 'startedAt', 'startedBy', 'completion', 'cancelReason', 'cancelledBy', 'cancelledAt'];
  cmp jsonb; cmo jsonb;
begin
  if TG_OP = 'DELETE' then
    if OLD.coll = 'conversionOrders' and OLD.tenant_id <> '_platform' and not public.is_platform_admin() and not OLD.deleted
       and coalesce(OLD.data->>'status', 'DRAFT') <> 'DRAFT' then
      raise exception 'conv_immutable: không xóa lệnh chuyển đổi đã xác nhận (dùng Hủy lệnh)' using errcode = '42501';
    end if;
    return OLD;
  end if;
  if NEW.coll <> 'conversionOrders' or NEW.tenant_id = '_platform' then return NEW; end if;
  if public.is_platform_admin() then return NEW; end if;
  -- upsert: bước INSERT gặp dòng đã có thì để bước UPDATE kiểm tra
  if TG_OP = 'INSERT' and exists (select 1 from public.records r where r.tenant_id = NEW.tenant_id and r.coll = NEW.coll and r.id = NEW.id) then return NEW; end if;
  t := NEW.tenant_id; d := NEW.data;
  is_new := TG_OP = 'INSERT' or OLD.deleted;
  o := case when is_new then null else OLD.data end;
  me := public.member_app_user(t);
  role := coalesce(public.member_role(t), 'BOD');
  boss := role = 'BOD' or public.is_tenant_admin(t);
  manage := public.has_perm(t, 'conversion.manage');

  -- ---- Xóa (đánh dấu xóa): chỉ lệnh nháp, người tạo hoặc Giám đốc ----
  if NEW.deleted then
    if is_new then return NEW; end if;
    if coalesce(o->>'status', 'DRAFT') <> 'DRAFT' then raise exception 'conv_immutable: chỉ xóa được lệnh nháp (lệnh đã xác nhận dùng Hủy lệnh)' using errcode = '42501'; end if;
    if boss or me is null or (o->>'requestedBy') is not distinct from me then return NEW; end if;
    raise exception 'conv_role: chỉ người tạo hoặc Giám đốc xóa được lệnh nháp' using errcode = '42501';
  end if;

  if d->>'id' is distinct from NEW.id then raise exception 'conv_invalid: mã lệnh không khớp' using errcode = '23514'; end if;
  ns := d->>'status';
  if ns is null or ns not in ('DRAFT', 'WAITING_MATERIAL', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') then
    raise exception 'conv_invalid: trạng thái % không hợp lệ', coalesce(ns, '(trống)') using errcode = '23514';
  end if;
  if jsonb_typeof(d->'qty') is distinct from 'number' or (d->>'qty')::numeric < 1 or (d->>'qty')::numeric <> trunc((d->>'qty')::numeric) then
    raise exception 'conv_invalid: số lượng chuyển đổi là số nguyên từ 1' using errcode = '23514';
  end if;
  if coalesce(d->>'sourceSku', '') = '' or coalesce(d->>'targetSku', '') = '' or d->>'sourceSku' = d->>'targetSku' then
    raise exception 'conv_invalid: sản phẩm nguồn và đích phải có và khác nhau' using errcode = '23514';
  end if;

  -- ---- Lệnh mới: đứng tên chính mình, cần quyền lệnh; coi như đi từ nháp (cùng lượt lưu có thể đã xác nhận) ----
  if is_new then
    if not manage then raise exception 'conv_role: cần quyền lệnh chuyển đổi (conversion.manage)' using errcode = '42501'; end if;
    if me is not null and (d->>'requestedBy') is distinct from me then raise exception 'conv_role: lệnh phải đứng tên chính mình' using errcode = '42501'; end if;
    os := 'DRAFT';
  else
    os := coalesce(o->>'status', 'DRAFT');
    if (d->>'requestedBy') is distinct from (o->>'requestedBy') then raise exception 'conv_immutable: không đổi người tạo lệnh' using errcode = '42501'; end if;
    if (d->>'code') is distinct from (o->>'code') then raise exception 'conv_immutable: không đổi mã lệnh' using errcode = '42501'; end if;
    -- Ghi lại y nguyên (đồng bộ lại) luôn được
    if d = o then return NEW; end if;
  end if;

  -- ---- Đã xác nhận: khóa phần lõi của lệnh ----
  if os <> 'DRAFT' and (d - vol) is distinct from (o - vol) then
    raise exception 'conv_immutable: lệnh đã xác nhận, không sửa sản phẩm / số lượng / vật tư / giá vốn dự kiến' using errcode = '42501';
  end if;
  if os in ('COMPLETED', 'CANCELLED') and ns <> os then raise exception 'conv_immutable: lệnh đã đóng' using errcode = '42501'; end if;
  if os = 'CANCELLED' then raise exception 'conv_immutable: lệnh đã hủy, không sửa' using errcode = '42501'; end if;

  -- ---- Lệnh hoàn thành: chỉ ghi một lần "đã cập nhật giá vốn" ----
  if os = 'COMPLETED' then
    cmp := coalesce(d->'completion', '{}'::jsonb); cmo := coalesce(o->'completion', '{}'::jsonb);
    if (d - 'completion') is distinct from (o - 'completion') or (cmp - 'costUpdatedAt' - 'costUpdatedBy') is distinct from (cmo - 'costUpdatedAt' - 'costUpdatedBy') then
      raise exception 'conv_immutable: lệnh đã hoàn thành, không sửa' using errcode = '42501';
    end if;
    if cmo ? 'costUpdatedAt' then raise exception 'conv_immutable: đã cập nhật giá vốn theo lệnh này' using errcode = '42501'; end if;
    if not (public.has_perm(t, 'price.viewCost') and public.has_perm(t, 'po.manage')) then raise exception 'conv_role: cần quyền xem giá vốn và sửa danh mục' using errcode = '42501'; end if;
    if me is not null and (cmp->>'costUpdatedBy') is distinct from me then raise exception 'conv_role: người cập nhật giá vốn phải là chính mình' using errcode = '42501'; end if;
    return NEW;
  end if;

  -- ---- Nháp → nháp: người tạo hoặc Giám đốc sửa ----
  if ns = 'DRAFT' then
    if os <> 'DRAFT' then raise exception 'conv_invalid: không đưa lệnh đã xác nhận về nháp' using errcode = '23514'; end if;
    if not manage then raise exception 'conv_role: cần quyền lệnh chuyển đổi' using errcode = '42501'; end if;
    if not is_new and not boss and me is not null and (o->>'requestedBy') is distinct from me then raise exception 'conv_role: chỉ người tạo hoặc Giám đốc sửa được lệnh nháp' using errcode = '42501'; end if;
    if d ? 'completion' or d ? 'cancelReason' then raise exception 'conv_invalid: lệnh nháp không có kết quả hoàn thành / hủy' using errcode = '23514'; end if;
    return NEW;
  end if;

  -- Rời nháp (xác nhận lệnh): quyền lệnh
  if os = 'DRAFT' and not manage then raise exception 'conv_role: cần quyền lệnh chuyển đổi để xác nhận' using errcode = '42501'; end if;
  -- Đề xuất mua của lệnh chỉ được thêm, cần quyền lệnh
  if not is_new and os <> 'DRAFT' and (d->'prIds') is distinct from (o->'prIds') then
    if not manage then raise exception 'conv_role: cần quyền lệnh chuyển đổi để tạo đề xuất mua' using errcode = '42501'; end if;
    if not public.po_prefix(o->'prIds', d->'prIds') then raise exception 'conv_immutable: danh sách đề xuất mua của lệnh chỉ được thêm' using errcode = '42501'; end if;
  end if;

  if ns = 'WAITING_MATERIAL' then
    if os not in ('DRAFT', 'WAITING_MATERIAL') then raise exception 'conv_invalid: không chuyển % → chờ vật tư', os using errcode = '23514'; end if;
    if d ? 'completion' or d ? 'cancelReason' or d ? 'startedAt' then raise exception 'conv_invalid: lệnh chờ vật tư không có thông tin bắt đầu / hoàn thành / hủy' using errcode = '23514'; end if;
    -- chờ vật tư → chờ vật tư: chỉ thêm đề xuất mua (đã kiểm tra) và đánh dấu đủ vật tư (ai nhập kho PO cũng ghi được)
    return NEW;
  end if;

  if ns = 'IN_PROGRESS' then
    if os = 'IN_PROGRESS' then
      if (d - 'readyAt') is distinct from (o - 'readyAt') then raise exception 'conv_immutable: lệnh đang thực hiện, chỉ Thủ kho xác nhận hoàn thành hoặc hủy lệnh' using errcode = '42501'; end if;
      return NEW;
    end if;
    if os not in ('DRAFT', 'WAITING_MATERIAL') then raise exception 'conv_invalid: không chuyển % → đang thực hiện', os using errcode = '23514'; end if;
    if not (manage or public.conv_keeper(t, me)) then raise exception 'conv_role: cần quyền lệnh chuyển đổi hoặc Thủ kho để bắt đầu' using errcode = '42501'; end if;
    if d ? 'completion' or d ? 'cancelReason' then raise exception 'conv_invalid: lệnh đang thực hiện không có kết quả hoàn thành / hủy' using errcode = '23514'; end if;
    return NEW;
  end if;

  if ns = 'COMPLETED' then
    if jsonb_typeof(d->'completion') is distinct from 'object' then raise exception 'conv_invalid: thiếu kết quả hoàn thành' using errcode = '23514'; end if;
    if not public.conv_keeper(t, me) then raise exception 'conv_role: chỉ Thủ kho (duyệt phiếu kho / quản lý kho tổng) xác nhận hoàn thành' using errcode = '42501'; end if;
    if me is not null and (d->'completion'->>'by') is distinct from me then raise exception 'conv_role: người xác nhận hoàn thành phải là chính mình' using errcode = '42501'; end if;
    if me is not null and (d->>'requestedBy') is not distinct from me then
      if role <> 'BOD' then raise exception 'conv_self: người tạo lệnh không tự xác nhận hoàn thành' using errcode = '42501'; end if;
      if coalesce(btrim(d->'completion'->>'selfLog'), '') = '' then raise exception 'conv_self: Giám đốc tự xác nhận lệnh mình tạo phải ghi nhật ký (selfLog)' using errcode = '42501'; end if;
    end if;
    if d->'completion' ? 'costUpdatedAt' then raise exception 'conv_invalid: cập nhật giá vốn là bước riêng sau khi hoàn thành' using errcode = '23514'; end if;
    return NEW;
  end if;

  -- ns = 'CANCELLED'
  if not manage then raise exception 'conv_role: cần quyền lệnh chuyển đổi để hủy' using errcode = '42501'; end if;
  if char_length(coalesce(btrim(d->>'cancelReason'), '')) < 3 then raise exception 'conv_invalid: thiếu lý do hủy (ít nhất 3 ký tự)' using errcode = '23514'; end if;
  if d ? 'completion' then raise exception 'conv_invalid: lệnh đã hủy không có kết quả hoàn thành' using errcode = '23514'; end if;
  if me is not null and (d->>'cancelledBy') is distinct from me then raise exception 'conv_role: người hủy phải là chính mình' using errcode = '42501'; end if;
  return NEW;
end $$;

drop trigger if exists conversion_guard on public.records;
create trigger conversion_guard before insert or update or delete on public.records
  for each row execute function public.conversion_guard();

-- =====================================================================
--  HOÀN TÁC (chỉ khi cần quay lại v66; chạy riêng):
--  drop trigger if exists conversion_guard on public.records;  drop function if exists public.conversion_guard();
--  drop function if exists public.conv_keeper(text, text);
--  -- has_perm: chạy lại đoạn has_perm của supabase-v66.sql
--  Dữ liệu lệnh chuyển đổi, định mức (skus.data.bom) giữ nguyên; app v66 bỏ qua các trường mới.
-- =====================================================================
