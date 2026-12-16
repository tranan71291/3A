-- =====================================================================
--  !!! THỨ TỰ TRIỂN KHAI: DEPLOY CODE v66 (Vercel đã chạy bản v66) XONG MỚI CHẠY FILE NÀY !!!
--  Chạy SQL trước khi app v66 lên mạng: app cũ tạo PO không có trạng thái sẽ bị máy chủ chặn
--  ("po_invalid: đề xuất / PO mới phải có trạng thái") → không tạo được PO cho tới khi deploy v66.
-- =====================================================================
--  3A Platform — v66: Đề xuất mua hàng → Phòng Mua → (Ban Lãnh Đạo) → đặt hàng → nhập kho
--  Chạy SAU supabase-v58.sql. Chạy lại nhiều lần không sao (chỉ thay hàm / trigger). Không đổi bảng, không đổi / xóa dữ liệu.
--  Không dùng service_role: mọi kiểm tra chạy trong trigger khi người dùng ghi bằng JWT của chính họ (RLS như cũ).
--
--  Dữ liệu: vẫn coll 'pos' (mỗi PO 1 dòng, KEYED_COLLS), thêm trường trạng thái / lịch sử trong data. PO cũ (không có
--  data.status) giữ nguyên cách theo dõi cũ. Cấu hình thẩm quyền: coll '$', id 'purchaseCfg'.
--
--  1. has_perm(t, action): quyền thao tác theo $/perms (ngoại lệ từng tài khoản → theo vai trò → mặc định như app).
--  2. po_norm(text): chuẩn hóa tên NCC giống app (lib/domain/purchase.ts vendorKey): NFC, khoảng trắng cứng → cách,
--     chữ thường (A–Z + chữ có dấu tiếng Việt), gộp khoảng trắng thừa, bỏ khoảng trắng 2 đầu.
--  3. po_route_reasons: tính lại điều kiện thẩm quyền Phòng Mua (giống purchaseRouting): hạn mức, tăng giá so với lần mua
--     gần nhất, vượt giá vốn chuẩn, NCC mới / ngoài danh sách chuẩn, tạm ứng.
--  4. po_guard (trigger trên public.records, chỉ coll 'pos'):
--     - đề xuất / PO mới phải có trạng thái, đứng tên người tạo (requestedBy = chính mình);
--     - người đề xuất không đổi; lịch sử chỉnh sửa / dời ngày về chỉ được thêm;
--     - Phòng Mua (po.manage) sửa NCC / giá / dòng hàng của đề xuất đã gửi phải ghi lịch sử;
--     - Phòng Mua "Duyệt & Đặt hàng ngay" chỉ khi máy chủ tính lại thấy trong thẩm quyền;
--     - đơn chờ Ban Lãnh Đạo: chỉ Giám đốc / quản trị doanh nghiệp / người được Giám đốc ủy quyền duyệt; người đề xuất và
--       người đã sửa NCC / đơn giá / dòng hàng không tự duyệt (ngoại lệ Giám đốc, bắt buộc selfLog);
--     - sau khi đặt: khóa NCC, đơn giá, số lượng, ngày về gốc, điều khoản; dời ngày về phải ghi lịch sử kèm lý do;
--     - nhập kho chỉ PO đã đặt; trạng thái về một phần / hoàn tất khớp số đã nhập; từ chối / hủy / chốt thiếu bắt buộc lý do;
--     - chỉ xóa được đề xuất nháp, đơn đã hủy / từ chối chưa nhập kho (PO cũ: Phòng Mua xóa khi chưa nhập kho).
--  5. can_write: '$/purchaseCfg' chỉ Giám đốc / quản trị doanh nghiệp ghi được (như perms / security / aiQuota).
--  Không đổi định khoản, phiếu kho, sổ quỹ (nhập kho PO vẫn không sinh bút toán như trước).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Quyền thao tác (mặc định khớp src/crm/lib/domain/perms.ts INITIAL_PERM_ACTIONS cho các quyền dùng ở đây)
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
    else r = 'BOD'
  end;
end $$;
revoke all on function public.has_perm(text, text) from public, anon;
grant execute on function public.has_perm(text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Hàm thuần cho PO
-- ---------------------------------------------------------------------
create or replace function public.po_norm(s text) returns text
language sql immutable set search_path = public as $$
  select btrim(regexp_replace(
    translate(normalize(coalesce(s, ''), NFC),
      chr(160) || 'AÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬBCDĐEÈÉẺẼẸÊỀẾỂỄỆFGHIÌÍỈĨỊJKLMNOÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢPQRSTUÙÚỦŨỤƯỪỨỬỮỰVWXYỲÝỶỸỴZ',
      ' ' || 'aàáảãạăằắẳẵặâầấẩẫậbcdđeèéẻẽẹêềếểễệfghiìíỉĩịjklmnoòóỏõọôồốổỗộơờớởỡợpqrstuùúủũụưừứửữựvwxyỳýỷỹỵz'),
    '[ \t\r\n]+', ' ', 'g'), ' ')
$$;

-- PO tính vào lịch sử mua: đã đặt (APPROVED_ORDERED / PARTIAL_RECEIVED / COMPLETED); PO cũ: chưa hủy
create or replace function public.po_is_ordered(d jsonb) returns boolean
language sql immutable set search_path = public as $$
  select case when coalesce(d->>'status', '') <> '' then d->>'status' in ('APPROVED_ORDERED', 'PARTIAL_RECEIVED', 'COMPLETED')
    else coalesce(d->>'cancelled', 'false') <> 'true' end
$$;

create or replace function public.po_received(d jsonb) returns boolean
language sql immutable set search_path = public as $$
  select exists (select 1 from jsonb_array_elements(case when jsonb_typeof(d->'shipments') = 'array' then d->'shipments' else '[]'::jsonb end) s where s->>'status' = 'RECEIVED')
$$;

-- Tiến độ nhận: ALL (mọi dòng nhận đủ) / SOME (có nhận) / NONE
create or replace function public.po_recv_state(d jsonb) returns text
language sql immutable set search_path = public as $$
  with l as (
    select coalesce((x->>'qty')::numeric, 0) as qty,
      coalesce((select sum(coalesce((y->>'qty')::numeric, 0))
        from jsonb_array_elements(case when jsonb_typeof(d->'shipments') = 'array' then d->'shipments' else '[]'::jsonb end) s,
             jsonb_array_elements(case when jsonb_typeof(s->'lines') = 'array' then s->'lines' else '[]'::jsonb end) y
        where s->>'status' = 'RECEIVED' and y->>'sku' = x->>'sku'), 0) as got
    from jsonb_array_elements(case when jsonb_typeof(d->'lines') = 'array' then d->'lines' else '[]'::jsonb end) x
  )
  select case when not exists (select 1 from l) or bool_and(got >= qty) then 'ALL' when bool_or(got > 0) then 'SOME' else 'NONE' end from l
$$;

-- Phần "cốt lõi" của đơn (NCC theo tên chuẩn hóa, dòng hàng sku / số lượng / đơn giá, ngày về gốc, tạm ứng, điều khoản)
create or replace function public.po_core(d jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'vendor', public.po_norm(d->>'vendor'),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('sku', x->'sku', 'qty', x->'qty', 'unitPrice', x->'unitPrice') order by x->>'sku'), '[]'::jsonb)
              from jsonb_array_elements(case when jsonb_typeof(d->'lines') = 'array' then d->'lines' else '[]'::jsonb end) x),
    'etaOriginal', d->'etaOriginal', 'advancePct', d->'advancePct', 'paymentTerms', d->'paymentTerms')
$$;

-- Mảng b bắt đầu bằng đúng các phần tử của a (lịch sử chỉ được thêm)
create or replace function public.po_prefix(a jsonb, b jsonb) returns boolean
language sql immutable set search_path = public as $$
  select case
    when a is null or jsonb_typeof(a) <> 'array' or jsonb_array_length(a) = 0 then true
    when b is null or jsonb_typeof(b) <> 'array' or jsonb_array_length(b) < jsonb_array_length(a) then false
    else not exists (select 1 from generate_series(0, jsonb_array_length(a) - 1) i where (a->i) is distinct from (b->i))
  end
$$;

-- Đủ thông tin để đặt hàng (giống poOrderErrors)
create or replace function public.po_order_ok(d jsonb) returns boolean
language sql immutable set search_path = public as $$
  select length(public.po_norm(d->>'vendor')) >= 2
    and coalesce(d->>'etaOriginal', '') ~ '^\d{4}-\d{2}-\d{2}$'
    and jsonb_typeof(d->'lines') = 'array' and jsonb_array_length(d->'lines') > 0
    and not exists (select 1 from jsonb_array_elements(d->'lines') x
      where coalesce(x->>'sku', '') = '' or coalesce((x->>'qty')::numeric, 0) <= 0 or coalesce((x->>'unitPrice')::numeric, 0) <= 0)
    and coalesce((d->>'advancePct')::numeric, 0) between 0 and 100
$$;

-- Cấu hình thẩm quyền (mặc định giống PURCHASE_CFG_DEFAULT, cấu hình đã lưu đè lên)
create or replace function public.po_cfg(t text) returns jsonb
language sql stable security definer set search_path = public as $$
  select '{"limit": 20000000, "priceUpPct": 5, "advancePct": 50, "checkNewVendor": true, "checkCost": true, "approvedVendors": []}'::jsonb
    || coalesce((select case when jsonb_typeof(x.data) = 'object' then x.data end from public.records x
                 where x.tenant_id = t and x.coll = '$' and x.id = 'purchaseCfg' and not x.deleted), '{}'::jsonb)
$$;
revoke all on function public.po_cfg(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Điều kiện thẩm quyền Phòng Mua (giống purchaseRouting). Trả mã lý do; rỗng = trong thẩm quyền.
-- ---------------------------------------------------------------------
create or replace function public.po_route_reasons(t text, d jsonb, pid text) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  cfg jsonb := public.po_cfg(t);
  out text[] := '{}';
  total numeric; ln jsonb; unit numeric; last numeric; cost numeric; bp numeric; vk text; in_list boolean; hist boolean;
  lines jsonb := case when jsonb_typeof(d->'lines') = 'array' then d->'lines' else '[]'::jsonb end;
begin
  select coalesce(round(sum(coalesce((x->>'qty')::numeric, 0) * coalesce((x->>'unitPrice')::numeric, 0))), 0) into total from jsonb_array_elements(lines) x;
  if coalesce((cfg->>'limit')::numeric, 0) > 0 and total >= (cfg->>'limit')::numeric then out := out || 'LIMIT'::text; end if;
  bp := round(coalesce((cfg->>'priceUpPct')::numeric, 0) * 100);
  for ln in select value from jsonb_array_elements(lines) loop
    unit := coalesce((ln->>'unitPrice')::numeric, 0);
    continue when coalesce(ln->>'sku', '') = '' or unit <= 0;
    -- lần mua gần nhất cùng SKU: PO đã đặt khác PO này, mới nhất theo ngày đặt, lúc duyệt, mã
    select coalesce((y.value->>'unitPrice')::numeric, 0) into last
      from public.records r, jsonb_array_elements(case when jsonb_typeof(r.data->'lines') = 'array' then r.data->'lines' else '[]'::jsonb end) with ordinality as y(value, ord)
      where r.tenant_id = t and r.coll = 'pos' and not r.deleted and r.id <> pid and public.po_is_ordered(r.data) and y.value->>'sku' = ln->>'sku'
      order by coalesce(r.data->>'orderDate', '') collate "C" desc, coalesce((r.data->>'approvedAt')::numeric, 0) desc, r.id collate "C" desc, y.ord
      limit 1;
    if found and last > 0 and unit * 10000 > last * (10000 + bp) then out := out || ('PRICE_UP:' || (ln->>'sku')); end if;
    if coalesce((cfg->>'checkCost')::boolean, true) then
      select coalesce((s.data->>'costPrice')::numeric, 0) into cost from public.records s where s.tenant_id = t and s.coll = 'skus' and s.id = ln->>'sku' and not s.deleted;
      if found and cost > 0 and unit > cost then out := out || ('OVER_COST:' || (ln->>'sku')); end if;
    end if;
  end loop;
  vk := public.po_norm(d->>'vendor');
  if coalesce((cfg->>'checkNewVendor')::boolean, true) and vk <> '' then
    select exists (select 1 from jsonb_array_elements_text(case when jsonb_typeof(cfg->'approvedVendors') = 'array' then cfg->'approvedVendors' else '[]'::jsonb end) v where public.po_norm(v) = vk) into in_list;
    select exists (select 1 from public.records r where r.tenant_id = t and r.coll = 'pos' and not r.deleted and r.id <> pid and public.po_is_ordered(r.data) and public.po_norm(r.data->>'vendor') = vk) into hist;
    if not in_list and not hist then out := out || 'NEW_VENDOR'::text;
    elsif not in_list and jsonb_array_length(case when jsonb_typeof(cfg->'approvedVendors') = 'array' then cfg->'approvedVendors' else '[]'::jsonb end) > 0 then out := out || 'NOT_APPROVED_VENDOR'::text;
    end if;
  end if;
  if coalesce((d->>'advancePct')::numeric, 0) > coalesce((cfg->>'advancePct')::numeric, 0) then out := out || 'ADVANCE'::text; end if;
  return out;
end $$;
revoke all on function public.po_route_reasons(text, jsonb, text) from public, anon, authenticated;

-- Người duyệt cấp Ban Lãnh Đạo: Giám đốc, quản trị doanh nghiệp, hoặc người được một Giám đốc ủy quyền duyệt hôm nay ($/wfDelegations)
create or replace function public.po_bod_ok(t text, me text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_tenant_admin(t) or coalesce(public.member_role(t), 'BOD') = 'BOD'
    or (me is not null and exists (
      select 1 from public.records w, jsonb_array_elements(case when jsonb_typeof(w.data) = 'array' then w.data else '[]'::jsonb end) g
      where w.tenant_id = t and w.coll = '$' and w.id = 'wfDelegations' and not w.deleted
        and g->>'toId' = me
        and coalesce(g->>'from', '') <= ((now() at time zone 'Asia/Ho_Chi_Minh')::date)::text
        and coalesce(g->>'to', '') >= ((now() at time zone 'Asia/Ho_Chi_Minh')::date)::text
        and exists (select 1 from public.records u where u.tenant_id = t and u.coll = 'users' and u.id = g->>'fromId' and not u.deleted and u.data->>'role' = 'BOD')))
$$;
revoke all on function public.po_bod_ok(text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Trigger kiểm tra ghi PO
-- ---------------------------------------------------------------------
create or replace function public.po_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t text; d jsonb; o jsonb; ns text; os text; me text; role text; pm boolean; is_new boolean; core_changed boolean; is_req boolean;
  reasons text[]; self boolean; nrev int; orev int; h jsonb; n int; m int; st text;
begin
  if TG_OP = 'DELETE' then
    if OLD.coll = 'pos' and OLD.tenant_id <> '_platform' and not public.is_platform_admin() and not OLD.deleted and public.po_received(OLD.data) then
      raise exception 'po_immutable: không xóa PO đã nhập kho' using errcode = '42501';
    end if;
    return OLD;
  end if;
  if NEW.coll <> 'pos' or NEW.tenant_id = '_platform' then return NEW; end if;
  if public.is_platform_admin() then return NEW; end if;
  -- upsert: bước INSERT gặp dòng đã có thì để bước UPDATE kiểm tra
  if TG_OP = 'INSERT' and exists (select 1 from public.records r where r.tenant_id = NEW.tenant_id and r.coll = NEW.coll and r.id = NEW.id) then return NEW; end if;
  t := NEW.tenant_id; d := NEW.data;
  is_new := TG_OP = 'INSERT' or OLD.deleted;
  o := case when is_new then null else OLD.data end;
  me := public.member_app_user(t);
  role := coalesce(public.member_role(t), 'BOD');
  pm := public.has_perm(t, 'po.manage');

  -- ---- Xóa (đánh dấu xóa) ----
  if NEW.deleted then
    if is_new then return NEW; end if;
    if public.po_received(o) then raise exception 'po_immutable: PO đã có hàng nhập kho, không xóa được (dùng Hủy / Chốt thiếu)' using errcode = '42501'; end if;
    os := o->>'status';
    is_req := me is null or coalesce(o->>'requestedBy', o->>'createdBy') is not distinct from me;
    if os is null then
      if pm then return NEW; end if;
      raise exception 'po_role: chỉ Phòng Mua (quyền po.manage) xóa PO' using errcode = '42501';
    end if;
    if os in ('DRAFT', 'CANCELLED', 'REJECTED') and (pm or is_req) then return NEW; end if;
    raise exception 'po_immutable: chỉ xóa được đề xuất nháp hoặc đơn đã hủy / từ chối (đơn đang xử lý dùng Hủy)' using errcode = '42501';
  end if;

  if d->>'id' is distinct from NEW.id then raise exception 'po_invalid: mã PO không khớp' using errcode = '23514'; end if;
  ns := d->>'status';

  -- ---- PO cũ (trước v66, không có trạng thái) ----
  if ns is null then
    if is_new then raise exception 'po_invalid: đề xuất / PO mới phải có trạng thái (cần app v66, tải lại trang)' using errcode = '23514'; end if;
    if (o->>'status') is not null then raise exception 'po_invalid: không bỏ trạng thái của đơn' using errcode = '23514'; end if;
    if not pm then raise exception 'po_role: chỉ Phòng Mua (quyền po.manage) sửa PO' using errcode = '42501'; end if;
    if not public.po_prefix(o->'etaHistory', d->'etaHistory') then raise exception 'po_immutable: lịch sử dời ngày về chỉ được thêm' using errcode = '42501'; end if;
    return NEW;
  end if;
  if ns not in ('DRAFT', 'PENDING_PURCHASING', 'PURCHASING_REVIEW', 'PENDING_BOD', 'APPROVED_ORDERED', 'PARTIAL_RECEIVED', 'COMPLETED', 'REJECTED', 'CANCELLED') then
    raise exception 'po_invalid: trạng thái % không hợp lệ', ns using errcode = '23514';
  end if;
  if not is_new and (o->>'status') is null then raise exception 'po_invalid: PO cũ giữ cách theo dõi cũ, không chuyển sang luồng đề xuất' using errcode = '23514'; end if;
  os := case when is_new then '' else o->>'status' end;

  -- ---- Chung: người đề xuất, lịch sử chỉ thêm, nhập kho chỉ PO đã đặt ----
  if is_new then
    if me is not null and (d->>'requestedBy') is distinct from me then raise exception 'po_role: đề xuất phải đứng tên chính mình' using errcode = '42501'; end if;
  else
    if (d->>'requestedBy') is distinct from (o->>'requestedBy') then raise exception 'po_immutable: không đổi người đề xuất' using errcode = '42501'; end if;
    if not public.po_prefix(o->'revisions', d->'revisions') then raise exception 'po_immutable: lịch sử chỉnh sửa chỉ được thêm' using errcode = '42501'; end if;
    if not public.po_prefix(o->'etaHistory', d->'etaHistory') then raise exception 'po_immutable: lịch sử dời ngày về chỉ được thêm' using errcode = '42501'; end if;
  end if;
  st := public.po_recv_state(d);
  if public.po_received(d) and ns not in ('PARTIAL_RECEIVED', 'COMPLETED') then raise exception 'po_invalid: chỉ PO đã đặt hàng mới nhập kho' using errcode = '23514'; end if;
  if ns = 'APPROVED_ORDERED' and st <> 'NONE' and public.po_received(d) then raise exception 'po_invalid: PO đã nhận hàng phải ở trạng thái về một phần / hoàn tất' using errcode = '23514'; end if;
  if ns = 'PARTIAL_RECEIVED' and st <> 'SOME' then raise exception 'po_invalid: trạng thái về một phần không khớp số đã nhập' using errcode = '23514'; end if;

  core_changed := not is_new and public.po_core(d) is distinct from public.po_core(o);
  nrev := jsonb_array_length(case when jsonb_typeof(d->'revisions') = 'array' then d->'revisions' else '[]'::jsonb end);
  orev := case when is_new then 0 else jsonb_array_length(case when jsonb_typeof(o->'revisions') = 'array' then o->'revisions' else '[]'::jsonb end) end;
  is_req := me is null or coalesce(d->>'requestedBy', d->>'createdBy') is not distinct from me;

  -- ---- Sửa, giữ nguyên trạng thái ----
  if not is_new and os = ns then
    if d = o then return NEW; end if;
    if os = 'DRAFT' then
      if pm or is_req then return NEW; end if;
      raise exception 'po_role: chỉ người đề xuất sửa bản nháp' using errcode = '42501';
    end if;
    if os in ('PENDING_PURCHASING', 'PURCHASING_REVIEW') then
      if not pm then raise exception 'po_role: chỉ Phòng Mua sửa đề xuất đã gửi' using errcode = '42501'; end if;
      if core_changed and nrev <= orev then raise exception 'po_invalid: đổi NCC / giá / dòng hàng phải ghi lịch sử chỉnh sửa' using errcode = '23514'; end if;
      return NEW;
    end if;
    if os = 'PENDING_BOD' then raise exception 'po_immutable: đơn đang chờ Ban Lãnh Đạo duyệt, rút lại trước khi sửa' using errcode = '42501'; end if;
    if os in ('APPROVED_ORDERED', 'PARTIAL_RECEIVED', 'COMPLETED') then
      if not pm then raise exception 'po_role: chỉ Phòng Mua cập nhật PO đã đặt' using errcode = '42501'; end if;
      -- rơi xuống kiểm tra khóa sau khi đặt
    else
      raise exception 'po_immutable: đơn đã đóng (từ chối / hủy) không sửa được' using errcode = '42501';
    end if;
  end if;

  -- ---- Sau khi đặt: khóa phần cốt lõi; dời ngày về phải ghi lịch sử + lý do ----
  if os in ('APPROVED_ORDERED', 'PARTIAL_RECEIVED', 'COMPLETED') then
    if ns not in ('APPROVED_ORDERED', 'PARTIAL_RECEIVED', 'COMPLETED', 'CANCELLED') then raise exception 'po_invalid: không chuyển % → %', os, ns using errcode = '23514'; end if;
    if not pm then raise exception 'po_role: chỉ Phòng Mua cập nhật PO đã đặt' using errcode = '42501'; end if;
    if core_changed then raise exception 'po_immutable: PO đã đặt không sửa NCC, đơn giá, số lượng, ngày về gốc, điều khoản (chỉ dời ngày về)' using errcode = '42501'; end if;
    if (d->'approvedBy') is distinct from (o->'approvedBy') or (d->'approvedAt') is distinct from (o->'approvedAt') or (d->'orderDate') is distinct from (o->'orderDate') then
      raise exception 'po_immutable: không đổi người duyệt / ngày đặt hàng' using errcode = '42501';
    end if;
    if (d->>'etaCurrent') is distinct from (o->>'etaCurrent') then
      n := jsonb_array_length(case when jsonb_typeof(d->'etaHistory') = 'array' then d->'etaHistory' else '[]'::jsonb end);
      m := jsonb_array_length(case when jsonb_typeof(o->'etaHistory') = 'array' then o->'etaHistory' else '[]'::jsonb end);
      h := d->'etaHistory'->(n - 1);
      if n <> m + 1 or (h->>'to') is distinct from (d->>'etaCurrent') or coalesce(btrim(h->>'reason'), '') = '' then
        raise exception 'po_invalid: dời ngày về phải ghi lịch sử kèm lý do' using errcode = '23514';
      end if;
    end if;
    if ns = 'COMPLETED' and os <> 'COMPLETED' and st <> 'ALL' and not (os = 'PARTIAL_RECEIVED' and coalesce(btrim(d->>'closedShortReason'), '') <> '') then
      raise exception 'po_invalid: chưa nhận đủ hàng (chốt thiếu cần lý do)' using errcode = '23514';
    end if;
    if ns = 'CANCELLED' then
      if os <> 'APPROVED_ORDERED' or public.po_received(d) then raise exception 'po_invalid: chỉ hủy PO đã đặt chưa nhập kho' using errcode = '23514'; end if;
      if coalesce(btrim(d->>'cancelReason'), '') = '' then raise exception 'po_invalid: thiếu lý do hủy' using errcode = '23514'; end if;
    end if;
    return NEW;
  end if;

  -- ---- Chuyển trạng thái trước khi đặt hàng ----
  if os in ('REJECTED', 'CANCELLED') then raise exception 'po_immutable: đơn đã đóng (từ chối / hủy) không mở lại được' using errcode = '42501'; end if;
  -- sửa NCC / giá / dòng hàng của đề xuất đã gửi (không phải nháp) phải kèm dòng lịch sử
  if core_changed and os in ('PENDING_PURCHASING', 'PURCHASING_REVIEW') and nrev <= orev then
    raise exception 'po_invalid: đổi NCC / giá / dòng hàng phải ghi lịch sử chỉnh sửa' using errcode = '23514';
  end if;
  if core_changed and os = 'PENDING_BOD' then raise exception 'po_immutable: đơn chờ Ban Lãnh Đạo không sửa NCC / giá / dòng hàng' using errcode = '42501'; end if;

  if ns in ('DRAFT', 'PENDING_PURCHASING') then
    if os = '' then return NEW; end if;
    if os = 'DRAFT' and ns = 'PENDING_PURCHASING' and (is_req or pm) then return NEW; end if;
    if os = 'PENDING_PURCHASING' and ns = 'DRAFT' and is_req and coalesce(d->>'buyerId', '') = '' then return NEW; end if;
    raise exception 'po_invalid: không chuyển % → %', coalesce(nullif(os, ''), 'mới'), ns using errcode = '23514';
  end if;

  if ns = 'PURCHASING_REVIEW' then
    if os in ('', 'DRAFT', 'PENDING_PURCHASING') then
      if pm then return NEW; end if;
      raise exception 'po_role: chỉ Phòng Mua nhận xử lý đề xuất' using errcode = '42501';
    end if;
    if os = 'PENDING_BOD' then
      if coalesce(btrim(d->>'returnReason'), '') = '' then raise exception 'po_invalid: trả lại / rút lại cần lý do' using errcode = '23514'; end if;
      if pm or public.po_bod_ok(t, me) then return NEW; end if;
      raise exception 'po_role: chỉ Ban Lãnh Đạo trả lại hoặc Phòng Mua rút lại' using errcode = '42501';
    end if;
  end if;

  if ns = 'PENDING_BOD' then
    if os not in ('', 'DRAFT', 'PENDING_PURCHASING', 'PURCHASING_REVIEW') then raise exception 'po_invalid: không chuyển % → %', os, ns using errcode = '23514'; end if;
    if not pm then raise exception 'po_role: chỉ Phòng Mua trình Ban Lãnh Đạo' using errcode = '42501'; end if;
    if jsonb_typeof(d->'routing') <> 'object' then raise exception 'po_invalid: thiếu lý do trình duyệt' using errcode = '23514'; end if;
    return NEW;
  end if;

  if ns = 'APPROVED_ORDERED' then
    if not public.po_order_ok(d) then raise exception 'po_invalid: thiếu NCC / đơn giá / ngày về dự kiến để đặt hàng' using errcode = '23514'; end if;
    if (d->>'etaCurrent') is distinct from (d->>'etaOriginal') then raise exception 'po_invalid: lúc đặt hàng, ngày về hiện tại phải bằng ngày về gốc' using errcode = '23514'; end if;
    if coalesce(d->>'approvedBy', '') = '' or (me is not null and (d->>'approvedBy') is distinct from me) then raise exception 'po_role: người duyệt phải là chính mình' using errcode = '42501'; end if;
    if os in ('', 'DRAFT', 'PENDING_PURCHASING', 'PURCHASING_REVIEW') then
      -- Phòng Mua tự duyệt: máy chủ tính lại thẩm quyền
      if not pm then raise exception 'po_role: chỉ Phòng Mua duyệt đặt hàng trong thẩm quyền' using errcode = '42501'; end if;
      reasons := public.po_route_reasons(t, d, NEW.id);
      if coalesce(array_length(reasons, 1), 0) > 0 then
        raise exception 'po_route: vượt thẩm quyền Phòng Mua (%) — phải trình Ban Lãnh Đạo duyệt', array_to_string(reasons, ', ') using errcode = '42501';
      end if;
      return NEW;
    end if;
    if os = 'PENDING_BOD' then
      if not public.po_bod_ok(t, me) then raise exception 'po_role: chỉ Ban Lãnh Đạo (hoặc người được Giám đốc ủy quyền) duyệt đơn vượt thẩm quyền' using errcode = '42501'; end if;
      self := me is not null and (coalesce(o->>'requestedBy', o->>'createdBy') = me or exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(o->'revisions') = 'array' then o->'revisions' else '[]'::jsonb end) r
        where r->>'by' = me and r->>'field' in ('vendor', 'unitPrice', 'line')));
      if self and (role <> 'BOD' or coalesce(btrim(d->>'selfLog'), '') = '') then
        raise exception 'po_self: không tự duyệt đơn mình đề xuất / đã sửa NCC, đơn giá (Giám đốc duy nhất: bắt buộc selfLog)' using errcode = '42501';
      end if;
      return NEW;
    end if;
    raise exception 'po_invalid: không chuyển % → %', os, ns using errcode = '23514';
  end if;

  if ns = 'REJECTED' then
    if coalesce(btrim(d->>'rejectReason'), '') = '' then raise exception 'po_invalid: thiếu lý do từ chối' using errcode = '23514'; end if;
    if os in ('PENDING_PURCHASING', 'PURCHASING_REVIEW') and pm then return NEW; end if;
    if os = 'PENDING_BOD' and public.po_bod_ok(t, me) then return NEW; end if;
    raise exception 'po_role: không có quyền từ chối đơn ở bước này' using errcode = '42501';
  end if;

  if ns = 'CANCELLED' then
    if coalesce(btrim(d->>'cancelReason'), '') = '' then raise exception 'po_invalid: thiếu lý do hủy' using errcode = '23514'; end if;
    if os in ('DRAFT', 'PENDING_PURCHASING', 'PURCHASING_REVIEW', 'PENDING_BOD') and (pm or is_req) then return NEW; end if;
    raise exception 'po_role: chỉ người đề xuất hoặc Phòng Mua hủy đơn' using errcode = '42501';
  end if;

  raise exception 'po_invalid: không chuyển % → %', coalesce(nullif(os, ''), 'mới'), ns using errcode = '23514';
end $$;

drop trigger if exists po_guard on public.records;
create trigger po_guard before insert or update or delete on public.records
  for each row execute function public.po_guard();

-- ---------------------------------------------------------------------
-- 5. Ghi dữ liệu: thêm '$/purchaseCfg' vào nhóm chỉ Giám đốc / quản trị doanh nghiệp ghi (nội dung khác giữ nguyên bản v55.1)
-- ---------------------------------------------------------------------
create or replace function public.can_write(t text, c text, i text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or (
    t <> '_platform' and public.is_member(t) and (
      not (c = '$' and i in ('perms', 'security', 'aiQuota', 'purchaseCfg'))
      or public.is_tenant_admin(t)
      or coalesce(public.member_role(t), 'BOD') = 'BOD'
    )
    and (c <> 'kpiTargets' or public.can_write_kpi(t, i))
    and (c <> 'userPrefs' or public.is_tenant_admin(t) or public.member_app_user(t) is null or i = public.member_app_user(t))
  )
$$;

-- =====================================================================
--  HOÀN TÁC (chỉ khi cần quay lại v65; chạy riêng):
--  drop trigger if exists po_guard on public.records;  drop function if exists public.po_guard();
--  drop function if exists public.po_route_reasons(text, jsonb, text); drop function if exists public.po_bod_ok(text, text);
--  drop function if exists public.po_cfg(text); drop function if exists public.po_order_ok(jsonb); drop function if exists public.po_prefix(jsonb, jsonb);
--  drop function if exists public.po_core(jsonb); drop function if exists public.po_recv_state(jsonb); drop function if exists public.po_received(jsonb);
--  drop function if exists public.po_is_ordered(jsonb); drop function if exists public.po_norm(text); drop function if exists public.has_perm(text, text);
--  -- can_write: chạy lại đoạn can_write của supabase-v55.1.sql
--  Dữ liệu PO (kể cả trạng thái, lịch sử) giữ nguyên; app v65 vẫn đọc được PO (bỏ qua trường mới).
-- =====================================================================
