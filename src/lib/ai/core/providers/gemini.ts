import { toGeminiSchema } from '../validate';
import type { LlmMessage, LlmPart, LlmPartMeta, LlmProvider, LlmRequest, LlmResponse } from './types';

type GPart = {
  text?: string;
  /** Phần "suy nghĩ" (chỉ có khi bật includeThoughts): không hiển thị cho người dùng */
  thought?: boolean;
  /** v63: chữ ký suy nghĩ — phải gửi lại nguyên văn ở lượt sau (Gemini 3 bắt buộc với phần gọi công cụ) */
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
};
type GResponse = {
  candidates?: { content?: { parts?: GPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { message?: string; status?: string };
};

/** Mã gọi công cụ do adapter tự đánh (Gemini không trả id): không gửi ngược lên Gemini */
const LOCAL_ID = /^local-g\d+$/;

/** Phần dôi thêm cho token "suy nghĩ" theo mức: maxOutputTokens của Gemini tính CẢ token suy nghĩ lẫn câu trả lời */
const THINK_ROOM: Record<string, number> = { minimal: 256, low: 1024, medium: 4096, high: 8192 };

/**
 * Cấu hình sinh cho Gemini (dùng chung Copilot và /api/ai/*).
 * - Gemini 3 trở lên: gửi thinkingLevel (mặc định 'low' cho nhanh và rẻ; dòng Flash-Lite để mặc định của mô hình).
 *   Đời trước Gemini 3 gửi thinkingLevel sẽ bị lỗi nên không gửi.
 * - maxOutputTokens = trần câu trả lời + phần dôi cho suy nghĩ, để suy nghĩ không "ăn" hết chỗ của câu trả lời.
 */
export function geminiGenConfig(model: string, maxTokens: number, level?: string): Record<string, unknown> {
  const major = Number(/^gemini-(\d+)/i.exec(model)?.[1] ?? 0);
  const lv = (level ?? '').trim().toLowerCase() || (/flash-lite/i.test(model) ? '' : 'low');
  const thinking = major >= 3 && lv && lv !== 'auto' ? lv : '';
  const room = thinking ? THINK_ROOM[thinking] ?? 2048 : major >= 2 ? 2048 : 0;
  return { maxOutputTokens: Math.min(maxTokens + room, 65_536), ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) };
}

/** Lý do dừng bất thường -> câu báo cho người dùng (thay vì trả lời rỗng) */
const STOP_NOTE: Record<string, string> = {
  SAFETY: 'Gemini dừng câu trả lời vì bộ lọc an toàn. Hãy hỏi lại theo cách khác.',
  PROHIBITED_CONTENT: 'Gemini từ chối nội dung này.',
  BLOCKLIST: 'Gemini từ chối nội dung này.',
  SPII: 'Gemini dừng vì câu trả lời có thông tin cá nhân nhạy cảm.',
  RECITATION: 'Gemini dừng vì câu trả lời trùng nội dung có bản quyền.',
  MALFORMED_FUNCTION_CALL: 'Gemini gọi công cụ sai định dạng. Hãy hỏi lại cụ thể hơn.',
};

/**
 * Gemini generateContent với function calling (v1beta).
 * v63:
 *  - Giữ `thoughtSignature` của từng phần (gọi công cụ, văn bản) và gửi lại nguyên văn ở bước sau. Gemini 3 trả lỗi 400
 *    nếu phần gọi công cụ trong lượt hiện tại thiếu chữ ký (tài liệu "Thought signatures" của Google).
 *  - Dùng `id` của lời gọi nếu Gemini trả về và gửi lại trong functionResponse; không có thì tự đánh mã nội bộ.
 *  - Bỏ phần "suy nghĩ" khỏi câu trả lời; dừng vì an toàn / gọi công cụ sai định dạng thì trả câu báo rõ ràng.
 */
export class GeminiProvider implements LlmProvider {
  readonly id = 'gemini' as const;
  constructor(private readonly apiKey: string, readonly model: string, private readonly f: typeof fetch = fetch, private readonly thinkingLevel?: string) {}

  async chat(req: LlmRequest): Promise<LlmResponse> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const r = await this.f(url, {
      method: 'POST',
      signal: req.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: req.system }] },
        contents: req.messages.map(toGemini),
        ...(req.tools.length ? { tools: [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: toGeminiSchema(t.input) })) }] } : {}),
        generationConfig: geminiGenConfig(this.model, req.maxTokens, this.thinkingLevel),
      }),
    });
    const d = (await r.json().catch(() => ({}))) as GResponse;
    if (!r.ok) throw new Error(d.error?.message ?? `gemini_${r.status}`);
    const usage = { input: d.usageMetadata?.promptTokenCount, output: (d.usageMetadata?.candidatesTokenCount ?? 0) + (d.usageMetadata?.thoughtsTokenCount ?? 0) || undefined };
    const c = d.candidates?.[0];
    if (!c && d.promptFeedback?.blockReason) return { parts: [], stop: 'other', usage, note: `Gemini từ chối câu hỏi (${d.promptFeedback.blockReason}).` };

    let n = 0;
    const parts: LlmPart[] = (c?.content?.parts ?? []).flatMap((p): LlmPart[] => {
      const meta: LlmPartMeta | undefined = p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : undefined;
      if (p.functionCall) return [{ type: 'tool_call', id: p.functionCall.id || `local-g${n++}`, name: p.functionCall.name, input: p.functionCall.args ?? {}, ...(meta ? { meta } : {}) }];
      if (p.thought) return [];
      // Phần văn bản rỗng nhưng có chữ ký vẫn giữ lại để gửi chữ ký ở lượt sau
      if (typeof p.text === 'string' && (p.text || meta)) return [{ type: 'text', text: p.text, ...(meta ? { meta } : {}) }];
      return [];
    });
    const hasCall = parts.some((p) => p.type === 'tool_call');
    const fr = c?.finishReason;
    const stop = hasCall ? 'tool_use' : fr === 'MAX_TOKENS' ? 'max_tokens' : fr === 'STOP' || !fr ? 'end' : 'other';
    const note = !hasCall && fr && STOP_NOTE[fr] ? STOP_NOTE[fr] : undefined;
    return { parts, stop, usage, ...(note ? { note } : {}) };
  }
}

export function toGemini(m: LlmMessage): { role: 'user' | 'model'; parts: GPart[] } {
  const role = m.role === 'assistant' ? 'model' : 'user';
  if (typeof m.content === 'string') return { role, parts: [{ text: m.content }] };
  const sig = (meta?: LlmPartMeta) => (meta?.thoughtSignature ? { thoughtSignature: meta.thoughtSignature } : {});
  const gid = (id: string) => (id && !LOCAL_ID.test(id) ? { id } : {});
  return {
    role,
    parts: m.content.map((p): GPart => (p.type === 'text' ? { text: p.text, ...sig(p.meta) }
      : p.type === 'tool_call' ? { functionCall: { ...gid(p.id), name: p.name, args: p.input }, ...sig(p.meta) }
      : { functionResponse: { ...gid(p.id), name: p.name, response: { result: safeJson(p.content), ...(p.isError ? { error: true } : {}) } } })),
  };
}
const safeJson = (s: string): unknown => { try { return JSON.parse(s); } catch { return s; } };
