-- =====================================================================
--  3A Platform — v63: Kho kiến thức AI (kb_chunks) ghi rõ mô hình embedding + hàm tìm kiếm theo mô hình
--  Chạy SAU ai-copilot.sql (bảng kb_chunks, hàm match_kb_chunks). Chạy lại nhiều lần không sao.
--  Không xóa / không sửa nội dung dữ liệu: chỉ thêm 1 cột (đoạn cũ được ghi nhãn mô hình cũ), 1 chỉ mục, 1 hàm mới.
--
--  Vì sao: v63 cho phép nhúng bằng OpenAI hoặc Gemini (EMBEDDING_PROVIDER / EMBEDDING_MODEL). Vector của hai mô hình
--  khác nhau KHÔNG so sánh được với nhau (cùng 1536 chiều vẫn vô nghĩa khi so chéo), nên:
--    1. kb_chunks.embed_model: mô hình đã nhúng đoạn đó, dạng '<nhà cung cấp>:<mô hình>'.
--       Đoạn cũ (trước v63) đều do OpenAI nhúng => nhãn 'openai:text-embedding-3-small'.
--       Nếu trước đây đặt EMBEDDING_MODEL khác (vd text-embedding-ada-002), sửa nhãn bằng lệnh ở cuối file.
--    2. match_kb_chunks_v2(..., p_model): chỉ so với đoạn cùng mô hình. SECURITY INVOKER: chạy bằng JWT người hỏi,
--       RLS kb_chunk_read (doanh nghiệp + vai trò được đọc namespace) vẫn lọc như cũ.
--    3. match_kb_chunks (hàm cũ, code v62 đang chạy còn gọi): thêm điều kiện chỉ lấy đoạn OpenAI, để khi đã có đoạn
--       Gemini trong bảng thì code cũ không so lẫn mô hình.
--  Đổi mô hình: chạy `node --env-file=.env.local scripts/copilot-test.mjs reembed --tenant <mã>` (đăng nhập bằng tài khoản
--  Giám đốc / quản trị doanh nghiệp; RLS kb_can_write quyết định được nhúng lại namespace nào). Không cần service_role.
-- =====================================================================

-- 1. Cột embed_model: thêm cột có giá trị mặc định => các dòng hiện có nhận nhãn OpenAI ngay (không ghi lại bảng)
alter table public.kb_chunks add column if not exists embed_model text not null default 'openai:text-embedding-3-small';
comment on column public.kb_chunks.embed_model is 'v63: mô hình đã nhúng đoạn này (<nhà cung cấp>:<mô hình>); chỉ so vector cùng mô hình';

-- Định dạng nhãn: chữ thường / số / . _ - : (chặn nhãn rỗng hoặc gõ nhầm khoảng trắng)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'kb_chunks_embed_model_chk' and conrelid = 'public.kb_chunks'::regclass) then
    alter table public.kb_chunks add constraint kb_chunks_embed_model_chk check (embed_model ~ '^[a-z0-9]+:[A-Za-z0-9._-]{2,80}$');
  end if;
end $$;

create index if not exists kb_chunks_model_idx on public.kb_chunks (tenant_id, embed_model, namespace);

-- 2. Hàm tìm kiếm theo mô hình (v63 trở đi gọi hàm này)
create or replace function public.match_kb_chunks_v2(
  p_tenant text, p_namespaces text[], p_query vector(1536), p_model text,
  p_limit int default 5, p_min_similarity float default 0.25)
returns table (chunk_id uuid, doc_title text, namespace text, content text, similarity float)
language sql stable security invoker set search_path = public, extensions as $$
  select c.id, d.title, c.namespace, c.content, 1 - (c.embedding <=> p_query) as similarity
  from public.kb_chunks c join public.kb_documents d on d.id = c.document_id
  where c.tenant_id = p_tenant and c.namespace = any (p_namespaces) and c.embed_model = p_model
    and 1 - (c.embedding <=> p_query) >= p_min_similarity
  order by c.embedding <=> p_query
  limit least(greatest(p_limit, 1), 10)
$$;
revoke all on function public.match_kb_chunks_v2(text, text[], vector, text, int, float) from public, anon;
grant execute on function public.match_kb_chunks_v2(text, text[], vector, text, int, float) to authenticated;

-- 3. Hàm cũ: giữ nguyên chữ ký (code v62 vẫn chạy), chỉ so với đoạn do OpenAI nhúng
create or replace function public.match_kb_chunks(p_tenant text, p_namespaces text[], p_query vector(1536), p_limit int default 5, p_min_similarity float default 0.25)
returns table (chunk_id uuid, doc_title text, namespace text, content text, similarity float)
language sql stable security invoker set search_path = public, extensions as $$
  select c.id, d.title, c.namespace, c.content, 1 - (c.embedding <=> p_query) as similarity
  from public.kb_chunks c join public.kb_documents d on d.id = c.document_id
  where c.tenant_id = p_tenant and c.namespace = any (p_namespaces) and c.embed_model like 'openai:%'
    and 1 - (c.embedding <=> p_query) >= p_min_similarity
  order by c.embedding <=> p_query
  limit least(greatest(p_limit, 1), 10)
$$;
grant execute on function public.match_kb_chunks(text, text[], vector, int, float) to authenticated;

-- 4. Thống kê số đoạn theo mô hình (lệnh reembed dùng để báo còn bao nhiêu đoạn cần nhúng lại). SECURITY INVOKER: RLS lọc.
create or replace function public.kb_embed_stats(p_tenant text)
returns table (namespace text, embed_model text, chunks bigint)
language sql stable security invoker set search_path = public as $$
  select c.namespace, c.embed_model, count(*) from public.kb_chunks c where c.tenant_id = p_tenant group by 1, 2 order by 1, 2
$$;
revoke all on function public.kb_embed_stats(text) from public, anon;
grant execute on function public.kb_embed_stats(text) to authenticated;

-- =====================================================================
--  Sửa nhãn khi trước v63 đã dùng mô hình OpenAI khác (chạy riêng, thay tên mô hình đúng):
--    update public.kb_chunks set embed_model = 'openai:text-embedding-ada-002' where embed_model = 'openai:text-embedding-3-small';
--
--  HOÀN TÁC (quay lại v62; chạy riêng):
--    drop function if exists public.kb_embed_stats(text);
--    drop function if exists public.match_kb_chunks_v2(text, text[], vector, text, int, float);
--    -- match_kb_chunks: chạy lại đoạn tạo hàm trong ai-copilot.sql
--    alter table public.kb_chunks drop constraint if exists kb_chunks_embed_model_chk;
--    drop index if exists kb_chunks_model_idx;
--    alter table public.kb_chunks drop column if exists embed_model;   -- chỉ khi chưa có đoạn nhúng bằng Gemini
-- =====================================================================
