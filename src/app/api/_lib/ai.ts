import { envFor } from './server';
import { geminiGenConfig } from '@/lib/ai/core/providers/gemini';

export type AiProvider = 'ANTHROPIC' | 'OPENAI' | 'GEMINI';
export type AiTurn = { role: 'user' | 'assistant'; content: string };
export type AiImage = { mediaType: string; data: string };
export type AiRequest = { provider: AiProvider | 'AUTO'; system?: string; messages: AiTurn[]; image?: AiImage; maxTokens?: number; model?: string };
export type AiResult = { ok: true; text: string; provider: AiProvider; model: string; usage?: { input?: number; output?: number } } | { ok: false; error: string; status?: number };

const ANTHROPIC_DEFAULT = 'claude-sonnet-5-5';
const OPENAI_DEFAULT = 'gpt-4o-mini';
/** v63: mô hình Gemini mặc định (bản ổn định GA, đọc được ảnh và PDF); đổi bằng GEMINI_MODEL */
export const GEMINI_DEFAULT = 'gemini-3.8-flash';

/** Tên được chấp nhận từ trình duyệt / thân yêu cầu */
export const isAiProvider = (v: unknown): v is AiProvider => v === 'ANTHROPIC' || v === 'OPENAI' || v === 'GEMINI';

/**
 * Đã cấu hình hay chưa (true/false, không lộ khóa).
 * v63: thêm gemini; `auto` = nhà cung cấp máy chủ chọn khi doanh nghiệp để "Tự động" (theo AI_PROVIDER nếu có khóa).
 */
export function aiStatus(tenant?: string): { anthropic: boolean; openai: boolean; gemini: boolean; auto: AiProvider | null } {
  const s = { anthropic: !!envFor('ANTHROPIC_API_KEY', tenant), openai: !!envFor('OPENAI_API_KEY', tenant), gemini: !!envFor('GEMINI_API_KEY', tenant) };
  return { ...s, auto: autoPick(s, tenant) };
}

function autoPick(s: { anthropic: boolean; openai: boolean; gemini: boolean }, tenant?: string): AiProvider | null {
  const pref = envFor('AI_PROVIDER', tenant).toLowerCase();
  if ((pref === 'gemini' || pref === 'google') && s.gemini) return 'GEMINI';
  if ((pref === 'anthropic' || pref === 'claude') && s.anthropic) return 'ANTHROPIC';
  if (pref === 'openai' && s.openai) return 'OPENAI';
  // Thứ tự cũ giữ nguyên (Claude rồi OpenAI); Gemini đứng sau để máy chủ đang chạy không đổi nhà cung cấp khi thêm khóa Gemini
  return s.anthropic ? 'ANTHROPIC' : s.openai ? 'OPENAI' : s.gemini ? 'GEMINI' : null;
}

export function pickProvider(p: AiRequest['provider'], tenant?: string): AiProvider | null {
  const s = aiStatus(tenant);
  if (p === 'ANTHROPIC') return s.anthropic ? 'ANTHROPIC' : null;
  if (p === 'OPENAI') return s.openai ? 'OPENAI' : null;
  if (p === 'GEMINI') return s.gemini ? 'GEMINI' : null;
  return s.auto;
}

/** Mô hình mặc định của từng nhà cung cấp (khi trình duyệt không gửi tên mô hình) */
export function defaultModel(p: AiProvider, tenant?: string): string {
  if (p === 'ANTHROPIC') return envFor('ANTHROPIC_MODEL', tenant) || ANTHROPIC_DEFAULT;
  if (p === 'OPENAI') return envFor('OPENAI_MODEL', tenant) || OPENAI_DEFAULT;
  return envFor('GEMINI_MODEL', tenant) || GEMINI_DEFAULT;
}

type GeminiPart = { text?: string; thought?: boolean; inlineData?: { mimeType: string; data: string } };
type GeminiReply = {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { message?: string };
};

/** Gọi Claude (Messages API), OpenAI (Chat Completions) hoặc Gemini (generateContent); ảnh / PDF gửi kèm tin nhắn người dùng cuối cùng */
export async function callAi(req: AiRequest, tenant?: string, f: typeof fetch = fetch): Promise<AiResult> {
  const provider = pickProvider(req.provider, tenant);
  if (!provider) return { ok: false, error: 'ai_not_configured', status: 503 };
  const maxTokens = Math.min(Math.max(req.maxTokens ?? 1024, 64), 8192);
  const turns = req.messages.slice(-30);
  const lastUser = turns.map((t) => t.role).lastIndexOf('user');
  try {
    if (provider === 'ANTHROPIC') {
      const model = req.model || defaultModel('ANTHROPIC', tenant);
      const att = req.image && (req.image.mediaType === 'application/pdf'
        ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: req.image.data } }
        : req.image ? { type: 'image', source: { type: 'base64', media_type: req.image.mediaType, data: req.image.data } } : null);
      const messages = turns.map((t, i) => (i === lastUser && att
        ? { role: t.role, content: [att, { type: 'text', text: t.content }] }
        : { role: t.role, content: t.content }));
      const r = await f('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': envFor('ANTHROPIC_API_KEY', tenant), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: maxTokens, ...(req.system ? { system: req.system } : {}), messages }),
      });
      const d = (await r.json().catch(() => ({}))) as { content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number }; error?: { message?: string } };
      if (!r.ok) return { ok: false, error: d.error?.message ?? `anthropic_${r.status}`, status: r.status };
      return { ok: true, provider, model, text: (d.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('\n').trim(), usage: { input: d.usage?.input_tokens, output: d.usage?.output_tokens } };
    }
    if (provider === 'GEMINI') {
      // v63: Gemini đọc được cả ảnh lẫn PDF (inlineData); vai trò "assistant" của Gemini tên là "model"
      const model = req.model || defaultModel('GEMINI', tenant);
      const contents = turns.map((t, i) => ({
        role: t.role === 'assistant' ? 'model' : 'user',
        parts: i === lastUser && req.image
          ? [{ inlineData: { mimeType: req.image.mediaType, data: req.image.data } }, { text: t.content }]
          : [{ text: t.content }],
      }));
      const r = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': envFor('GEMINI_API_KEY', tenant), 'content-type': 'application/json' },
        body: JSON.stringify({
          ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
          contents,
          generationConfig: geminiGenConfig(model, maxTokens, envFor('GEMINI_THINKING_LEVEL', tenant) || undefined),
        }),
      });
      const d = (await r.json().catch(() => ({}))) as GeminiReply;
      if (!r.ok) return { ok: false, error: d.error?.message ?? `gemini_${r.status}`, status: r.status };
      const c = d.candidates?.[0];
      const text = (c?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text ?? '').join('').trim();
      if (!text && (d.promptFeedback?.blockReason || (c?.finishReason && c.finishReason !== 'STOP' && c.finishReason !== 'MAX_TOKENS'))) {
        // Dạng "mã: chi tiết" để aiErrText ở trình duyệt dịch phần mã và giữ chi tiết
        return { ok: false, error: `gemini_blocked: ${d.promptFeedback?.blockReason ?? c?.finishReason}`, status: 422 };
      }
      const u = d.usageMetadata;
      return { ok: true, provider, model, text, usage: { input: u?.promptTokenCount, output: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) || undefined } };
    }
    if (req.image?.mediaType === 'application/pdf') return { ok: false, error: 'pdf_needs_claude', status: 400 };
    const model = req.model || defaultModel('OPENAI', tenant);
    const messages = [
      ...(req.system ? [{ role: 'system', content: req.system }] : []),
      ...turns.map((t, i) => (i === lastUser && req.image
        ? { role: t.role, content: [{ type: 'text', text: t.content }, { type: 'image_url', image_url: { url: `data:${req.image.mediaType};base64,${req.image.data}` } }] }
        : { role: t.role, content: t.content })),
    ];
    const r = await f('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${envFor('OPENAI_API_KEY', tenant)}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: maxTokens, messages }),
    });
    const d = (await r.json().catch(() => ({}))) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; error?: { message?: string } };
    if (!r.ok) return { ok: false, error: d.error?.message ?? `openai_${r.status}`, status: r.status };
    return { ok: true, provider, model, text: (d.choices?.[0]?.message?.content ?? '').trim(), usage: { input: d.usage?.prompt_tokens, output: d.usage?.completion_tokens } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'ai_failed', status: 502 };
  }
}
