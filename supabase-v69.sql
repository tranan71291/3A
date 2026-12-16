-- =====================================================================
--  3A Platform — v69: Chế độ thử nghiệm (bản Test) theo từng doanh nghiệp
--  Chạy SAU supabase-v58.sql, supabase-v66.sql, supabase-v67.sql. Chạy lại nhiều lần không sao.
--  Không đổi bảng, không đổi / xóa dữ liệu, không dùng service_role.
--
--  - Công tắc: _platform / tenants / <mã doanh nghiệp>.data.testMode = true. Chỉ 3A ghi được dòng này
--    (can_write: tenant '_platform' chỉ quản trị nền tảng) → bật / tắt trong Console.
--  - Khi BẬT và người ghi là Giám đốc / quản trị doanh nghiệp (vai trò trống = Giám đốc như các hàm cũ):
--    bỏ qua các trigger bảo vệ nghiệp vụ để Sửa / Xóa tự do dữ liệu thử:
--      v58 journal_guard, acct_cfg_guard, invoice_req_guard; v66 po_guard; v67 conversion_guard.
--    Vai trò khác vẫn chạy đủ trigger (kiểm thử luồng như bản thật).
--  - Khi TẮT (mặc định, bản thương mại): trigger chạy y như trước.
--  - Thân các hàm trigger GIỮ NGUYÊN. File này chỉ tạo lại trigger với điều kiện WHEN
--    (lọc đúng nhóm dữ liệu mà hàm vốn chỉ kiểm tra, rồi hỏi công tắc) — các nhóm khác hàm vốn trả về ngay.
--  - Luôn chạy, không phụ thuộc công tắc: RLS tách dữ liệu doanh nghiệp, can_write (perms / security / purchaseCfg…),
--    records_cf_guard (trường tùy chỉnh), records_touch.
--  LƯU Ý: chạy lại supabase-v58 / v66 / v67.sql sẽ tạo lại trigger cũ (không có công tắc) → chạy lại file này ngay sau đó.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Công tắc
-- ---------------------------------------------------------------------
create or replace function public.app_test_mode(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select (r.data->>'testMode') = 'true' from public.records r
    where r.tenant_id = '_platform' and r.coll = 'tenants' and r.id = t and not r.deleted
    limit 1
  ), false)
$$;
revoke all on function public.app_test_mode(text) from public, anon;
grant execute on function public.app_test_mode(text) to authenticated;

-- Được Sửa / Xóa tự do: doanh nghiệp đang thử nghiệm VÀ người ghi là Giám đốc / quản trị doanh nghiệp
create or replace function public.app_test_free(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select t is not null and t <> '_platform' and public.app_test_mode(t) and public.is_member(t)
    and (public.is_tenant_admin(t) or coalesce(public.member_role(t), 'BOD') = 'BOD')
$$;
revoke all on function public.app_test_free(text) from public, anon;
grant execute on function public.app_test_free(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Trigger có công tắc (thay trigger gộp insert/update/delete bằng 2 trigger: ghi / xóa)
-- ---------------------------------------------------------------------
-- v58: bút toán
drop trigger if exists journal_guard on public.records;
drop trigger if exists journal_guard_iu on public.records;
drop trigger if exists journal_guard_d on public.records;
create trigger journal_guard_iu before insert or update on public.records
  for each row when (NEW.coll = 'journalEntries' and not public.app_test_free(NEW.tenant_id)) execute function public.journal_guard();
create trigger journal_guard_d before delete on public.records
  for each row when (OLD.coll = 'journalEntries' and not public.app_test_free(OLD.tenant_id)) execute function public.journal_guard();

-- v58: cấu hình kế toán (chỉ insert / update)
drop trigger if exists acct_cfg_guard on public.records;
drop trigger if exists acct_cfg_guard_iu on public.records;
create trigger acct_cfg_guard_iu before insert or update on public.records
  for each row when (NEW.coll = '$' and NEW.id = 'mfgConfig' and not public.app_test_free(NEW.tenant_id)) execute function public.acct_cfg_guard();

-- v58: yêu cầu xuất hóa đơn
drop trigger if exists invoice_req_guard on public.records;
drop trigger if exists invoice_req_guard_iu on public.records;
drop trigger if exists invoice_req_guard_d on public.records;
create trigger invoice_req_guard_iu before insert or update on public.records
  for each row when (NEW.coll = 'invoiceRequests' and not public.app_test_free(NEW.tenant_id)) execute function public.invoice_req_guard();
create trigger invoice_req_guard_d before delete on public.records
  for each row when (OLD.coll = 'invoiceRequests' and not public.app_test_free(OLD.tenant_id)) execute function public.invoice_req_guard();

-- v66: đề xuất mua / PO
drop trigger if exists po_guard on public.records;
drop trigger if exists po_guard_iu on public.records;
drop trigger if exists po_guard_d on public.records;
create trigger po_guard_iu before insert or update on public.records
  for each row when (NEW.coll = 'pos' and not public.app_test_free(NEW.tenant_id)) execute function public.po_guard();
create trigger po_guard_d before delete on public.records
  for each row when (OLD.coll = 'pos' and not public.app_test_free(OLD.tenant_id)) execute function public.po_guard();

-- v67: lệnh chuyển đổi / tách–ghép
drop trigger if exists conversion_guard on public.records;
drop trigger if exists conversion_guard_iu on public.records;
drop trigger if exists conversion_guard_d on public.records;
create trigger conversion_guard_iu before insert or update on public.records
  for each row when (NEW.coll = 'conversionOrders' and not public.app_test_free(NEW.tenant_id)) execute function public.conversion_guard();
create trigger conversion_guard_d before delete on public.records
  for each row when (OLD.coll = 'conversionOrders' and not public.app_test_free(OLD.tenant_id)) execute function public.conversion_guard();

-- =====================================================================
--  HOÀN TÁC (quay lại trigger không có công tắc; chạy riêng):
--  chạy lại phần "create trigger" của supabase-v58.sql, supabase-v66.sql, supabase-v67.sql, rồi:
--  drop trigger if exists journal_guard_iu on public.records; drop trigger if exists journal_guard_d on public.records;
--  drop trigger if exists acct_cfg_guard_iu on public.records;
--  drop trigger if exists invoice_req_guard_iu on public.records; drop trigger if exists invoice_req_guard_d on public.records;
--  drop trigger if exists po_guard_iu on public.records; drop trigger if exists po_guard_d on public.records;
--  drop trigger if exists conversion_guard_iu on public.records; drop trigger if exists conversion_guard_d on public.records;
--  drop function if exists public.app_test_free(text); drop function if exists public.app_test_mode(text);
-- =====================================================================
