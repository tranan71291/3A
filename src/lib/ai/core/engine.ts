import { buildBasePrompt, buildSystemPrompt } from './base-prompt';
import { routeIntents } from './intent';
import type { LlmMessage, LlmPart, LlmProvider, LlmToolDef } from './providers/types';
import type { ResolvedTool, SkillRegistry } from './registry';
import type { UserDb } from './supabase-user';
import { AiError, type AiContext, type ChatTurn, type CopilotAnswer, type KnowledgeSearch, type SkillManifest, type ToolCallTrace } from './types';
import { validateInput } from './validate';

export interface EngineDeps {
  registry: SkillRegistry;
  provider: LlmProvider;
  company: string;
  db: (jwt: string) => UserDb;
  /** Tạo bộ tra cứu đã khóa vào namespace của 1 Skill */
  kb: (ctx: AiContext, db: UserDb, namespaces: readonly string[]) => KnowledgeSearch;
  audit?: (db: UserDb, row: AuditRow) => Promise<void>;
  maxSteps?: number;
  maxTokens?: number;
  /** Tool ghi dữ liệu mà người dùng đã bấm xác nhận trong lượt này */
  confirmed?: readonly string[];
  /**
   * v65: thao tác ghi người dùng vừa bấm "Xác nhận" trên bản xem trước — chạy ĐÚNG đầu vào đã xem, không gọi AI
   * (AI không thể đổi tham số sau khi người dùng đã duyệt). Chỉ nhận tool có `mutates`; vẫn kiểm quyền + kiểm đầu vào như thường.
   */
  execute?: readonly { tool: string; input: Record<string, unknown> }[];
  /** Số liệu tóm tắt app gửi kèm (đã trong phạm vi quyền người dùng) — cho câu hỏi chưa có Skill riêng (SLA, dòng tiền…) */
  appContext?: string;
}
export interface AuditRow { request_id: string; tenant_id: string; user_id: string; role: string; skill: string; skill_version: string; tool: string; ok: boolean; ms: number; error?: string; args_digest: string }

const RESULT_LIMIT = 12_000;

/**
 * Vòng lặp Copilot: chọn Skill -> dựng system prompt -> gọi LLM -> chạy tool -> trả kết quả cho LLM -> lặp đến khi có câu trả lời.
 * Lõi không biết nghiệp vụ nào: mọi thứ nghiệp vụ đến từ SkillManifest.
 */
export async function runCopilot(deps: EngineDeps, ctx: AiContext, history: readonly ChatTurn[], signal?: AbortSignal): Promise<CopilotAnswer> {
  const { registry, provider } = deps;
  const db = deps.db(ctx.jwt);

  // v65: người dùng đã xác nhận bản xem trước => chạy đúng thao tác đó, trả kết quả, không qua AI
  if (deps.execute?.length) return runConfirmed(deps, ctx, db, deps.execute, signal);

  // 1) Lọc theo vai trò / doanh nghiệp + bỏ Skill chưa có tool chạy được (v63), 2) định tuyến theo ý định
  const allowed = registry.usable(ctx);
  const { picked, confident, scores } = routeIntents(history, allowed);
  const active: SkillManifest[] = confident ? picked : allowed;
  const tools = registry.toolsFor(active, ctx.role);

  // 3) System prompt: nền + prompt đầy đủ của Skill được chọn (hoặc mô tả ngắn khi chưa chắc ý định)
  const system = buildSystemPrompt(buildBasePrompt(ctx, deps.company), active, confident ? 'full' : 'brief', deps.appContext);
  const toolDefs: LlmToolDef[] = tools.map((t) => ({ name: t.fullName, description: `[${t.skill.name}] ${t.tool.description}`, input: t.tool.input }));

  const messages: LlmMessage[] = history.slice(-20).map((t) => ({ role: t.role, content: t.content.slice(0, 8000) }));
  const trace: ToolCallTrace[] = [];
  const confirm: { tool: string; input: Record<string, unknown>; preview?: unknown }[] = [];
  const usage = { input: 0, output: 0 };
  let finalText = '';

  for (let step = 0; step < (deps.maxSteps ?? 5); step++) {
    const res = await provider.chat({ system, messages, tools: toolDefs, maxTokens: deps.maxTokens ?? 1500, signal }).catch((e: Error) => { throw new AiError('upstream', e.message, 502); });
    usage.input += res.usage?.input ?? 0; usage.output += res.usage?.output ?? 0;
    messages.push({ role: 'assistant', content: res.parts });
    finalText = res.parts.filter((p): p is Extract<LlmPart, { type: 'text' }> => p.type === 'text' && !!p.text.trim()).map((p) => p.text).join('\n').trim();
    // v63: nhà cung cấp dừng bất thường (bị chặn an toàn, gọi công cụ sai định dạng…) mà không có chữ: báo lý do thay vì trả lời rỗng
    if (!finalText && res.note) finalText = res.note;
    const calls = res.parts.filter((p): p is Extract<LlmPart, { type: 'tool_call' }> => p.type === 'tool_call');
    if (res.stop !== 'tool_use' || !calls.length) break;

    // Chạy song song các tool trong cùng một lượt, mỗi tool độc lập (lỗi 1 tool không làm hỏng tool khác)
    const results = await Promise.all(calls.map((c) => execTool(deps, ctx, db, c, trace, signal, confirm)));
    messages.push({ role: 'user', content: results });
    if (step === (deps.maxSteps ?? 5) - 1) finalText ||= 'Câu hỏi cần quá nhiều bước tra cứu. Hãy hỏi cụ thể hơn (một chỉ số, một kỳ, một phòng ban).';
  }

  return { text: finalText, skills: active.map((s) => s.id), route: { confident, scores }, tools: trace, provider: provider.id, model: provider.model, usage, ...(confirm.length ? { confirm } : {}) };
}

/** v65: chạy các thao tác ghi người dùng đã xác nhận (tối đa 3), trả câu trả lời dựng từ `message` của kết quả */
async function runConfirmed(deps: EngineDeps, ctx: AiContext, db: UserDb, list: readonly { tool: string; input: Record<string, unknown> }[], signal?: AbortSignal): Promise<CopilotAnswer> {
  const trace: ToolCallTrace[] = [];
  const executed: { tool: string; ok: boolean; result: unknown }[] = [];
  const lines: string[] = [];
  for (const [i, x] of list.slice(0, 3).entries()) {
    const r = deps.registry.resolve(x.tool, ctx);
    if (!r || !r.tool.mutates) {
      trace.push({ tool: x.tool, skill: r?.skill.id ?? '?', ok: false, ms: 0, error: 'not_mutating' });
      executed.push({ tool: x.tool, ok: false, result: { error: 'forbidden', message: 'Chỉ thao tác ghi dữ liệu mới cần xác nhận / chạy trực tiếp' } });
      lines.push('Không chạy được thao tác này (không phải thao tác ghi dữ liệu hoặc vai trò hiện tại không được dùng).');
      continue;
    }
    const part = await execTool({ ...deps, confirmed: [x.tool] }, ctx, db, { id: `exec-${i}`, name: x.tool, input: x.input ?? {} }, trace, signal);
    const content = part.type === 'tool_result' ? part.content : '';
    let result: unknown = content;
    try { result = JSON.parse(content); } catch { /* giữ chuỗi */ }
    const ok = part.type === 'tool_result' && !part.isError && !(result && typeof result === 'object' && (result as { ok?: boolean }).ok === false);
    executed.push({ tool: x.tool, ok, result });
    const msg = result && typeof result === 'object' ? (result as { message?: string }).message : undefined;
    lines.push(msg ?? (ok ? 'Đã thực hiện.' : 'Chưa thực hiện được thao tác.'));
  }
  return { text: lines.join('\n'), skills: [...new Set(trace.map((t) => t.skill).filter((s) => s !== '?'))], route: { confident: true, scores: [] }, tools: trace, provider: deps.provider.id, model: deps.provider.model, executed };
}

async function execTool(deps: EngineDeps, ctx: AiContext, db: UserDb, call: { id: string; name: string; input: Record<string, unknown> }, trace: ToolCallTrace[], signal?: AbortSignal, pending?: { tool: string; input: Record<string, unknown>; preview?: unknown }[]): Promise<LlmPart> {
  const t0 = Date.now();
  const done = (content: unknown, ok: boolean, r?: ResolvedTool, error?: string): LlmPart => {
    const ms = Date.now() - t0;
    trace.push({ tool: call.name, skill: r?.skill.id ?? '?', ok, ms, ...(error ? { error } : {}) });
    // Ghi cả lần bị từ chối (LLM gọi tool ngoài quyền) để phát hiện prompt injection / lạm dụng
    if (deps.audit) void deps.audit(db, { request_id: ctx.requestId, tenant_id: ctx.tenant, user_id: ctx.userId, role: ctx.role, skill: r?.skill.id ?? 'unknown', skill_version: r?.skill.version ?? '-', tool: call.name, ok, ms, error, args_digest: digest(call.input) }).catch(() => undefined);
    const text = typeof content === 'string' ? content : JSON.stringify(content);
    return { type: 'tool_result', id: call.id, name: call.name, content: text.length > RESULT_LIMIT ? `${text.slice(0, RESULT_LIMIT)}…(đã cắt)` : text, ...(ok ? {} : { isError: true }) };
  };

  // Phòng thủ lớp 2: kiểm lại quyền ngay trước khi chạy, kể cả khi LLM "bịa" tên tool không được cấp
  const r = deps.registry.resolve(call.name, ctx);
  if (!r) return done({ error: 'forbidden', message: 'Công cụ không tồn tại hoặc vai trò hiện tại không được dùng.' }, false, undefined, 'forbidden');
  const needsConfirm = !!r.tool.mutates && !deps.confirmed?.includes(call.name);
  // v65: tool ghi có bản xem trước thì kiểm đầu vào + tính xem trước trước khi hỏi xác nhận; tool cũ giữ hành vi cũ
  if (needsConfirm && !r.tool.preview) {
    pending?.push({ tool: call.name, input: call.input });
    return done({ needs_confirmation: true, message: 'Thao tác ghi dữ liệu: hỏi người dùng xác nhận trước.' }, false, r, 'needs_confirmation');
  }

  const v = validateInput(r.tool.input, call.input);
  if (!v.ok) return done({ error: 'invalid_input', details: v.errors }, false, r, 'invalid_input');

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), r.tool.timeoutMs ?? 10_000);
  signal?.addEventListener('abort', () => ac.abort(), { once: true });
  const rt = {
    ctx, db, signal: ac.signal,
    kb: deps.kb(ctx, db, r.skill.knowledge?.namespaces ?? []),
    log: (msg: string, extra?: Record<string, unknown>) => console.info(`[ai:${ctx.requestId}] ${r.skill.id}: ${msg}`, extra ?? {}),
  };
  try {
    if (needsConfirm && r.tool.preview) {
      const pv = await r.tool.preview(v.value, rt);
      // Đầu vào sai (không thấy khách / mã hàng…): trả lỗi cho AI, không hỏi xác nhận
      if (pv && typeof pv === 'object' && (pv as { ok?: boolean }).ok === false) return done(pv, true, r);
      pending?.push({ tool: call.name, input: v.value, preview: pv });
      return done({ needs_confirmation: true, preview: pv, message: 'CHƯA ghi gì. Trình bày ngắn gọn bản xem trước này cho người dùng và nhờ họ bấm Xác nhận trên thẻ xác nhận (hoặc trả lời đồng ý). Không nói là đã tạo / đã ghi.' }, false, r, 'needs_confirmation');
    }
    const out = await r.tool.handler(v.value, rt);
    return done(out ?? { result: null }, true, r);
  } catch (e) {
    const msg = ac.signal.aborted ? 'timeout' : e instanceof Error ? e.message : 'tool_failed';
    return done({ error: 'tool_failed', message: msg }, false, r, msg);
  } finally { clearTimeout(timer); }
}

/** Không lưu nguyên văn tham số (có thể chứa dữ liệu khách hàng), chỉ lưu dấu vết để đối chiếu */
function digest(o: unknown): string {
  const s = JSON.stringify(o) ?? '';
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return `${s.length}:${(h >>> 0).toString(16)}`;
}
