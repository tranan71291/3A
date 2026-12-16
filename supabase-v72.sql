-- =====================================================================
--  3A Platform — v72: KHÓA doanh nghiệp khi hợp đồng bản quyền quá hạn (hoặc 3A tạm dừng)
--  Chạy SAU khi deploy code v72 (Supabase › SQL Editor). Chạy lại nhiều lần không sao.
--  Không đổi bảng, không đổi / xóa dữ liệu, không dùng service_role. Không phụ thuộc v58 / v66 / v67 / v69.
--
--  - Nguồn: _platform / tenants / <mã doanh nghiệp>.data.contractEnd (YYYY-MM-DD) và .status. Chỉ 3A ghi được dòng này.
--  - Bị khóa khi: status = 'SUSPENDED', HOẶC hôm nay (giờ Việt Nam) đã qua ngày contractEnd.
--    Doanh nghiệp CHƯA có dòng đăng ký ở _platform thì không khóa (chưa khai hợp đồng).
--  - Khi khóa: người dùng doanh nghiệp không GHI được dữ liệu (thêm / sửa / xóa) — app v72 đồng thời chặn đăng nhập
--    và hiện màn khóa. Quản trị 3A không bị chặn. Dữ liệu GIỮ NGUYÊN; 3A gia hạn trong Console là mở lại ngay.
--  - Đọc dữ liệu không đổi (RLS như cũ).
-- =====================================================================

create or replace function public.app_tenant_locked(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select t is not null and t <> '_platform' and not public.is_platform_admin() and coalesce((
    select coalesce(r.data->>'status', 'ACTIVE') = 'SUSPENDED'
        or (coalesce(r.data->>'contractEnd', '') ~ '^\d{4}-\d{2}-\d{2}$'
            and (r.data->>'contractEnd') < to_char((now() at time zone 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD'))
    from public.records r
    where r.tenant_id = '_platform' and r.coll = 'tenants' and r.id = t and not r.deleted
    limit 1
  ), false)
$$;
revoke all on function public.app_tenant_locked(text) from public, anon;
grant execute on function public.app_tenant_locked(text) to authenticated;

create or replace function public.tenant_lock_guard() returns trigger
language plpgsql as $$
begin
  raise exception 'tenant_locked: doanh nghiệp đang bị khóa (hợp đồng bản quyền quá hạn hoặc tạm dừng). Liên hệ 3A Group để gia hạn.'
    using errcode = '42501';
end;
$$;

drop trigger if exists tenant_lock_guard_iu on public.records;
drop trigger if exists tenant_lock_guard_d on public.records;
-- Tên trigger bắt đầu bằng "a_" để chạy TRƯỚC các trigger nghiệp vụ khác (PostgreSQL chạy theo thứ tự tên)
drop trigger if exists a_tenant_lock_guard_iu on public.records;
drop trigger if exists a_tenant_lock_guard_d on public.records;
create trigger a_tenant_lock_guard_iu before insert or update on public.records
  for each row when (NEW.tenant_id <> '_platform' and public.app_tenant_locked(NEW.tenant_id)) execute function public.tenant_lock_guard();
create trigger a_tenant_lock_guard_d before delete on public.records
  for each row when (OLD.tenant_id <> '_platform' and public.app_tenant_locked(OLD.tenant_id)) execute function public.tenant_lock_guard();

-- Kiểm tra nhanh sau khi chạy (tùy chọn): liệt kê doanh nghiệp đang / sắp bị khóa
--   select r.id, r.data->>'contractEnd' as het_han, r.data->>'status' as trang_thai
--   from public.records r where r.tenant_id = '_platform' and r.coll = 'tenants' and not r.deleted order by 2;

-- =====================================================================
-- HOÀN TÁC (chỉ chạy khi cần bỏ khóa phía máy chủ):
--   drop trigger if exists a_tenant_lock_guard_iu on public.records;
--   drop trigger if exists a_tenant_lock_guard_d on public.records;
--   drop function if exists public.tenant_lock_guard();
--   drop function if exists public.app_tenant_locked(text);
-- =====================================================================
