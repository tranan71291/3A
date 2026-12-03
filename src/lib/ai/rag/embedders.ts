import { envFor } from '../core/providers';

/**
 * v63: mô hình embedding cho kho kiến thức (RAG), chọn bằng biến môi trường:
 *  - EMBEDDING_PROVIDER = openai | gemini (để trống: suy ra từ EMBEDDING_MODEL, rồi theo khóa có sẵn — có OPENAI_API_KEY
 *    thì OpenAI như trước, chỉ có GEMINI_API_KEY thì Gemini, nên cả hệ thống chạy được với một khóa Gemini).
 *  - EMBEDDING_MODEL: OpenAI mặc định text-embedding-3-small; Gemini mặc định gemini-embedding-2.
 *
 * Cột kb_chunks.embedding là vector(1536): mọi mô hình đều xuất 1536 chiều (OpenAI tham số `dimensions`, Gemini
 * `outputDimensionality`). Vector của hai mô hình khác nhau KHÔNG so sánh được với nhau, nên mỗi đoạn ghi kèm
 * `embed_model` và hàm tìm kiếm chỉ so trong cùng mô hình. Đổi mô hình => chạy lệnh `reembed` của scripts/copilot-test.mjs.
 */
export const EMBED_DIMS = 1536;

export type EmbedTask = 'query' | 'document';

export interface TextEmbedder {
  /** Định danh lưu ở kb_chunks.embed_model, vd 'openai:text-embedding-3-small', 'gemini:gemini-embedding-2' */
  readonly id: string;
  /** Nhúng nhiều đoạn một lượt (cùng loại tác vụ); trả đúng thứ tự, mỗi vector EMBED_DIMS chiều, đã chuẩn hóa độ dài 1 */
  embed(texts: string[], task: EmbedTask, title?: string): Promise<number[][]>;
}

export type EmbedConfig = { provider: 'openai' | 'gemini'; model: string };

/** Cấu hình embedding hiện hành của doanh nghiệp; null = chưa có khóa nào dùng được */
export function embedConfig(tenant?: string): EmbedConfig | null {
  const p = envFor('EMBEDDING_PROVIDER', tenant).toLowerCase();
  const m = envFor('EMBEDDING_MODEL', tenant).replace(/^models\//, '');
  const provider: EmbedConfig['provider'] | null = p === 'gemini' || p === 'google' ? 'gemini' : p === 'openai' ? 'openai'
    : /^gemini/i.test(m) ? 'gemini' : /^text-embedding/i.test(m) ? 'openai'
    : envFor('OPENAI_API_KEY', tenant) ? 'openai' : envFor('GEMINI_API_KEY', tenant) ? 'gemini' : null;
  if (!provider) return null;
  if (provider === 'gemini') return { provider, model: /^gemini/i.test(m) ? m : 'gemini-embedding-2' };
  return { provider, model: /^gemini/i.test(m) || !m ? 'text-embedding-3-small' : m };
}

/** Định danh mô hình (không cần khóa) — dùng cho lệnh thống kê / nhúng lại */
export const embedId = (c: EmbedConfig) => `${c.provider}:${c.model}`;

/** Bộ nhúng theo cấu hình; thiếu khóa => lỗi 'embedding_not_configured' khi gọi (không lỗi lúc khởi tạo) */
export function embedderFor(tenant?: string, f: typeof fetch = fetch): TextEmbedder {
  const c = embedConfig(tenant);
  if (!c) return { id: 'none', embed: async () => { throw new Error('embedding_not_configured'); } };
  return c.provider === 'gemini'
    ? geminiEmbedder(envFor('GEMINI_API_KEY', tenant), c.model, f)
    : openAiEmbedder(envFor('OPENAI_API_KEY', tenant), c.model, f);
}

export function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0));
  return n > 0 ? v.map((x) => x / n) : v;
}

function checkDims(vs: number[][], n: number): number[][] {
  if (vs.length !== n) throw new Error(`embedding_count_mismatch:${vs.length}/${n}`);
  for (const v of vs) if (!Array.isArray(v) || v.length !== EMBED_DIMS) throw new Error(`embedding_dims_mismatch:${Array.isArray(v) ? v.length : 0}`);
  return vs.map(normalize);
}

/** OpenAI /v1/embeddings: dòng text-embedding-3 nhận `dimensions`; mô hình cũ (ada-002) vốn 1536 chiều */
export function openAiEmbedder(key: string, model = 'text-embedding-3-small', f: typeof fetch = fetch): TextEmbedder {
  return {
    id: `openai:${model}`,
    async embed(texts) {
      if (!key) throw new Error('embedding_not_configured');
      if (!texts.length) return [];
      const r = await f('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, input: texts, ...(/^text-embedding-3/.test(model) ? { dimensions: EMBED_DIMS } : {}) }),
      });
      const d = (await r.json().catch(() => ({}))) as { data?: { index: number; embedding: number[] }[]; error?: { message?: string } };
      if (!r.ok || !d.data) throw new Error(d.error?.message ?? `embedding_${r.status}`);
      return checkDims([...d.data].sort((a, b) => a.index - b.index).map((x) => x.embedding), texts.length);
    },
  };
}

/**
 * Gemini batchEmbedContents (một lượt nhiều đoạn).
 *  - gemini-embedding-2: KHÔNG nhận taskType; tài liệu của Google hướng dẫn ghi tác vụ ngay trong chữ:
 *    câu hỏi "task: search result | query: …", tài liệu "title: … | text: …" (không có tiêu đề: "title: none").
 *  - gemini-embedding-001 (và đời cũ): dùng taskType RETRIEVAL_QUERY / RETRIEVAL_DOCUMENT (+ title cho tài liệu).
 *  - outputDimensionality = 1536 cho khớp cột; luôn chuẩn hóa lại độ dài (001 bắt buộc khi không phải 3072 chiều).
 */
export function geminiEmbedder(key: string, model = 'gemini-embedding-2', f: typeof fetch = fetch): TextEmbedder {
  const prefixStyle = !/^gemini-embedding-0/i.test(model) && !/^text-embedding/i.test(model);
  return {
    id: `gemini:${model}`,
    async embed(texts, task, title) {
      if (!key) throw new Error('embedding_not_configured');
      if (!texts.length) return [];
      const requests = texts.map((t) => {
        const text = !prefixStyle ? t : task === 'query' ? `task: search result | query: ${t}` : `title: ${title?.trim() || 'none'} | text: ${t}`;
        return {
          model: `models/${model}`,
          content: { parts: [{ text }] },
          outputDimensionality: EMBED_DIMS,
          ...(prefixStyle ? {} : { taskType: task === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT', ...(task === 'document' && title ? { title } : {}) }),
        };
      });
      const r = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:batchEmbedContents`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ requests }),
      });
      const d = (await r.json().catch(() => ({}))) as { embeddings?: { values: number[] }[]; error?: { message?: string } };
      if (!r.ok || !d.embeddings) throw new Error(d.error?.message ?? `embedding_${r.status}`);
      return checkDims(d.embeddings.map((e) => e.values), texts.length);
    },
  };
}
