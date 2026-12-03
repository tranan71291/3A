import type { ChatTurn, SkillManifest } from './types';

export const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** Câu đã bỏ dấu, mọi ký tự không phải chữ / số thành 1 khoảng trắng, bọc 2 đầu bằng khoảng trắng: " lich su mua hang " */
export const wordsOf = (s: string) => ` ${fold(s).replace(/[^a-z0-9]+/g, ' ').trim()} `;
/** Như wordsOf nhưng GIỮ dấu tiếng Việt (chỉ chữ thường): tách "rồi" khỏi "roi" (ROI) */
export const rawWordsOf = (s: string) => ` ${s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Trọng số mặc định (v63) */
export const ROUTE_WEIGHT = { phrase: 1.5, word: 1, pattern: 3, olderTurn: 0.4, confident: 1 } as const;

interface Compiled { keys: { text: string; w: number; raw: boolean }[]; patterns: readonly RegExp[]; ignore: string[] }
const compiled = new WeakMap<SkillManifest, Compiled>();

function compile(s: SkillManifest): Compiled {
  const hit = compiled.get(s);
  if (hit) return hit;
  const keys = s.intents.keywords.flatMap((kw) => {
    const o = typeof kw === 'string' ? { k: kw } : kw;
    const raw = !!o.raw;
    const text = raw ? rawWordsOf(o.k) : wordsOf(o.k);
    if (!text.trim()) return [];
    return [{ text, raw, w: o.w ?? (text.trim().includes(' ') ? ROUTE_WEIGHT.phrase : ROUTE_WEIGHT.word) }];
  });
  const c: Compiled = { keys, patterns: s.intents.patterns ?? [], ignore: (s.intents.ignore ?? []).map(wordsOf).filter((x) => x.trim()) };
  compiled.set(s, c);
  return c;
}

/** Bỏ các cụm "ignore" khỏi câu (giữ khoảng trắng 2 bên để các từ còn lại vẫn khớp nguyên từ) */
const strip = (text: string, ignore: readonly string[]) => ignore.reduce((t, ph) => t.split(ph).join(' '), text);

/** Điểm của 1 Skill trên 1 câu (đã chuẩn hóa) */
export function scoreText(s: SkillManifest, words: string, rawWords: string): number {
  const c = compile(s);
  const w = c.ignore.length ? strip(words, c.ignore) : words;
  let score = 0;
  // Từ khóa "raw" so trên câu giữ dấu; cụm "ignore" viết không dấu nên chỉ áp cho câu đã bỏ dấu
  for (const k of c.keys) if ((k.raw ? rawWords : w).includes(k.text)) score += k.w;
  for (const re of c.patterns) {
    if (re.global || re.sticky) re.lastIndex = 0;
    if (re.test(w)) score += ROUTE_WEIGHT.pattern;
  }
  return score;
}

/**
 * Bộ định tuyến ý định (rẻ, chạy cục bộ, không gọi LLM):
 *  - Chấm điểm từ khóa (nguyên từ, có trọng số) + mẫu câu trên 1–2 câu hỏi gần nhất (giữ mạch "còn quý sau thì sao?").
 *  - Chọn tối đa `max` Skill điểm cao nhất => system prompt và danh sách tool ngắn, LLM chọn tool chính xác hơn, rẻ hơn.
 *  - Điểm cao nhất dưới ngưỡng: chưa chắc ý định => engine đưa mọi Skill được phép, chỉ kèm mô tả ngắn.
 */
export function routeIntents(history: readonly ChatTurn[], skills: readonly SkillManifest[], max = 3): { picked: SkillManifest[]; confident: boolean; scores: { id: string; score: number }[] } {
  const users = history.filter((t) => t.role === 'user').slice(-2);
  if (!users.length) return { picked: [], confident: false, scores: [] };
  const texts = users.map((t) => ({ words: wordsOf(t.content), raw: rawWordsOf(t.content) }));
  const scored = skills.map((s) => {
    let score = 0;
    texts.forEach((t, i) => { score += scoreText(s, t.words, t.raw) * (i === texts.length - 1 ? 1 : ROUTE_WEIGHT.olderTurn); });
    return { s, score: Math.round(score * 100) / 100 };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  return {
    picked: scored.slice(0, max).map((x) => x.s),
    confident: scored.length > 0 && scored[0].score >= ROUTE_WEIGHT.confident,
    scores: scored.map((x) => ({ id: x.s.id, score: x.score })),
  };
}
