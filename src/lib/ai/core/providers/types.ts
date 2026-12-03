import type { JsonSchema } from '../types';

/**
 * Dữ liệu riêng của nhà cung cấp gắn với một phần tin, engine giữ nguyên và gửi lại ở lượt sau, không đọc nội dung.
 * v63: Gemini trả `thoughtSignature` trên phần gọi công cụ / văn bản; Gemini 3 bắt buộc gửi lại đúng chuỗi đó
 * trong các bước gọi công cụ tiếp theo, thiếu là lỗi 400. Claude bỏ qua trường này.
 */
export type LlmPartMeta = { thoughtSignature?: string };

/** Định dạng trung lập: engine chỉ nói chuyện bằng các kiểu này, mỗi adapter tự dịch sang API của hãng */
export type LlmPart =
  | { type: 'text'; text: string; meta?: LlmPartMeta }
  | { type: 'tool_call'; id: string; name: string; input: Record<string, unknown>; meta?: LlmPartMeta }
  | { type: 'tool_result'; id: string; name: string; content: string; isError?: boolean };

export interface LlmMessage { role: 'user' | 'assistant'; content: string | LlmPart[] }
export interface LlmToolDef { name: string; description: string; input: JsonSchema & { type: 'object' } }

export interface LlmRequest { system: string; messages: LlmMessage[]; tools: LlmToolDef[]; maxTokens: number; signal?: AbortSignal }
export interface LlmResponse {
  parts: LlmPart[];
  stop: 'end' | 'tool_use' | 'max_tokens' | 'other';
  usage?: { input?: number; output?: number };
  /** v63: lý do dừng bất thường (bị chặn an toàn, gọi công cụ sai định dạng…), engine dùng để trả lời người dùng thay vì im lặng */
  note?: string;
}

export interface LlmProvider {
  readonly id: 'anthropic' | 'gemini';
  readonly model: string;
  chat(req: LlmRequest): Promise<LlmResponse>;
}
