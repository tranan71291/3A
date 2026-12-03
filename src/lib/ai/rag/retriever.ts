import type { UserDb } from '../core/supabase-user';
import type { AiContext, KnowledgeHit, KnowledgeSearch } from '../core/types';
import { embedderFor, type TextEmbedder } from './embedders';

/**
 * RAG theo namespace:
 *  - Mỗi Skill khai báo knowledge.namespaces (VD marketing_mdf: ['mdf_policy', 'vendor_3m']).
 *  - Engine tạo bộ tra cứu ĐÃ KHÓA vào đúng các namespace đó cho handler của Skill.
 *  - Hàm SQL match_kb_chunks_v2 chạy SECURITY INVOKER bằng JWT người dùng => RLS còn lọc thêm theo doanh nghiệp
 *    và vai trò được đọc namespace (bảng kb_namespaces.allowed_roles).
 *  => Thêm tài liệu kỹ thuật vào namespace 'tech_*' không thể lọt vào câu trả lời của Skill nhân sự / MDF.
 * v63: chỉ so với các đoạn nhúng CÙNG mô hình (cột embed_model, chạy supabase-v63-ai.sql); nhúng câu hỏi theo tác vụ 'query'.
 */
export function createKnowledgeSearch(ctx: AiContext, db: UserDb, allowed: readonly string[], embedder: TextEmbedder = embedderFor(ctx.tenant)): KnowledgeSearch {
  return {
    async search(query, opts) {
      const wanted = opts?.namespaces?.length ? opts.namespaces.filter((n) => allowed.includes(n)) : [...allowed];
      if (!wanted.length || !query.trim()) return [];
      const [vector] = await embedder.embed([query.slice(0, 2000)], 'query');
      const { data, error } = await db.rpc('match_kb_chunks_v2', {
        p_tenant: ctx.tenant,
        p_namespaces: wanted,
        p_query: vector,
        p_model: embedder.id,
        p_limit: Math.min(Math.max(opts?.limit ?? 5, 1), 10),
        p_min_similarity: 0.25,
      });
      if (error) throw new Error(/match_kb_chunks_v2/.test(error.message) ? 'kb_needs_v63_sql' : error.message);
      return ((data ?? []) as { chunk_id: string; doc_title: string; namespace: string; content: string; similarity: number }[])
        .map((r): KnowledgeHit => ({ chunkId: r.chunk_id, docTitle: r.doc_title, namespace: r.namespace, content: r.content, similarity: r.similarity }));
    },
  };
}

/** Giữ tên cũ cho mã đang import từ đây (v63 chuyển sang ./embedders) */
export type { TextEmbedder as Embedder } from './embedders';
export { embedderFor, geminiEmbedder, openAiEmbedder } from './embedders';
