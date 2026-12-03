import { AnthropicProvider } from './anthropic';
import { GeminiProvider } from './gemini';
import type { LlmProvider } from './types';

/** Biến môi trường có thể thêm hậu tố __<MÃ_DOANH_NGHIỆP> (giống _lib/server.ts hiện có) */
export function envFor(name: string, tenant?: string): string {
  const t = tenant ? process.env[`${name}__${tenant.toUpperCase().replace(/-/g, '_')}`] : undefined;
  return (t ?? process.env[name] ?? '').trim();
}

export type ProviderPref = 'AUTO' | 'ANTHROPIC' | 'GEMINI';
export const ANTHROPIC_DEFAULT_MODEL = 'claude-sonnet-5-5';
/** v63: mô hình Gemini mặc định (bản ổn định GA, có gọi công cụ, đọc ảnh + PDF). Đổi bằng AI_MODEL hoặc GEMINI_MODEL. */
export const GEMINI_DEFAULT_MODEL = 'gemini-3.8-flash';

/**
 * v63: AI_PROVIDER = auto | anthropic | gemini (mặc định auto: có khóa Claude thì dùng Claude, không thì Gemini — như trước).
 * Giá trị khác (vd "openai": Copilot chưa hỗ trợ OpenAI gọi công cụ) coi như auto.
 */
export function providerPref(tenant?: string): ProviderPref {
  const v = envFor('AI_PROVIDER', tenant).toLowerCase();
  return v === 'anthropic' || v === 'claude' ? 'ANTHROPIC' : v === 'gemini' || v === 'google' ? 'GEMINI' : 'AUTO';
}

/**
 * v63: AI_MODEL đặt mô hình cho nhà cung cấp tương ứng theo tiền tố tên (claude-… / gemini-…), để đổi nhà cung cấp
 * chỉ cần sửa 2 biến AI_PROVIDER + AI_MODEL. Biến cũ ANTHROPIC_MODEL / GEMINI_MODEL vẫn dùng được.
 */
export function modelFor(p: 'ANTHROPIC' | 'GEMINI', tenant?: string): string {
  const m = envFor('AI_MODEL', tenant);
  if (p === 'ANTHROPIC') return (/^claude/i.test(m) ? m : '') || envFor('ANTHROPIC_MODEL', tenant) || ANTHROPIC_DEFAULT_MODEL;
  return (/^gemini/i.test(m) ? m : '') || envFor('GEMINI_MODEL', tenant) || GEMINI_DEFAULT_MODEL;
}

/** Nhà cung cấp Copilot sẽ dùng theo cấu hình + khóa hiện có (không lộ khóa); null = chưa cấu hình */
export function pickLlm(tenant?: string, pref: ProviderPref = providerPref(tenant)): 'ANTHROPIC' | 'GEMINI' | null {
  const ak = !!envFor('ANTHROPIC_API_KEY', tenant);
  const gk = !!envFor('GEMINI_API_KEY', tenant);
  if (pref === 'ANTHROPIC') return ak ? 'ANTHROPIC' : null;
  if (pref === 'GEMINI') return gk ? 'GEMINI' : null;
  return ak ? 'ANTHROPIC' : gk ? 'GEMINI' : null;
}

/** Chọn nhà cung cấp theo cấu hình; không có khóa => null (route trả "not_configured") */
export function providerFor(tenant: string, pref: ProviderPref = providerPref(tenant)): LlmProvider | null {
  const p = pickLlm(tenant, pref);
  if (p === 'ANTHROPIC') return new AnthropicProvider(envFor('ANTHROPIC_API_KEY', tenant), modelFor('ANTHROPIC', tenant));
  if (p === 'GEMINI') return new GeminiProvider(envFor('GEMINI_API_KEY', tenant), modelFor('GEMINI', tenant), fetch, envFor('GEMINI_THINKING_LEVEL', tenant) || undefined);
  return null;
}
