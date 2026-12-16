#!/usr/bin/env node
/**
 * Công cụ thử AI Copilot trên Supabase test — chạy trên máy, từ thư mục gốc dự án.
 *
 *   node --env-file=.env.local scripts/copilot-test.mjs whoami  --tenant vassh
 *   node --env-file=.env.local scripts/copilot-test.mjs ingest  docs/quy-dinh-mdf.md --tenant vassh --ns mdf_policy --title "Quy định quỹ MDF 2026"
 *   node --env-file=.env.local scripts/copilot-test.mjs search  "hóa đơn VAT cần những gì" --tenant vassh --ns mdf_policy
 *   node --env-file=.env.local scripts/copilot-test.mjs ask     "Quỹ 3M năm nay còn bao nhiêu?" --tenant vassh
 *   node --env-file=.env.local scripts/copilot-test.mjs ask     "Tạo nháp báo giá cho ..." --tenant vassh [--yes]   (v65: --yes = bấm Xác nhận thao tác ghi)
 *   node --env-file=.env.local scripts/copilot-test.mjs reembed --tenant vassh [--ns mdf_policy,tech_alux] [--dry]
 *   node scripts/copilot-test.mjs chunks docs/quy-dinh-mdf.md          (xem cách cắt đoạn, không cần mạng)
 *
 * Đăng nhập BẰNG TÀI KHOẢN NGƯỜI DÙNG (không dùng service_role):
 *   TEST_EMAIL + TEST_PASSWORD  (tài khoản Supabase Auth của người thử), hoặc
 *   TEST_ACCESS_TOKEN           (access_token copy từ trình duyệt đang đăng nhập app)
 * => Mọi thao tác chịu RLS y như trên app: nạp / nhúng lại tài liệu cần quyền ghi namespace (BOD / quản trị, hoặc Trưởng MKT với mdf_*, mkt_*).
 *
 * Biến khác: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, APP_URL (mặc định http://localhost:3000, cho lệnh ask).
 * v63 — embedding chọn giống src/lib/ai/rag/embedders.ts:
 *   EMBEDDING_PROVIDER = openai | gemini (trống: suy ra từ EMBEDDING_MODEL, rồi theo khóa: có OPENAI_API_KEY => OpenAI, chỉ có GEMINI_API_KEY => Gemini)
 *   EMBEDDING_MODEL    = text-embedding-3-small (OpenAI, mặc định) | gemini-embedding-2 (Gemini, mặc định) | gemini-embedding-001
 *   Đổi mô hình => chạy `reembed` để nhúng lại các đoạn cũ (cần supabase-v63-kb-embed-model.sql).
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const cmd = argv[0];
const pos = argv.filter((a, i) => i > 0 && !a.startsWith('--') && !argv[i - 1]?.startsWith('--'));
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i > 0 ? argv[i + 1] : d; };
const flag = (k) => argv.includes(`--${k}`);
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

/** Giống envFor của máy chủ: biến có hậu tố __<MÃ_DOANH_NGHIỆP> được ưu tiên */
export const envOf = (src, tenant) => (k, d = '') => {
  const t = tenant ? src[`${k}__${tenant.toUpperCase().replace(/-/g, '_')}`] : undefined;
  return (t ?? src[k] ?? d).trim();
};
const env = (k, d = '') => envOf(process.env, opt('tenant'))(k, d);

/** Giống lib/ai/rag/ingest.ts: cắt theo đoạn văn, ~1.200 ký tự, gối 150 */
export function chunkText(text, size = 1200, overlap = 150) {
  const paras = text.replace(/\r/g, '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const out = [];
  let cur = '';
  for (const p of paras) {
    if ((cur + '\n\n' + p).length > size && cur) { out.push(cur); cur = cur.slice(-overlap); }
    cur = cur ? `${cur}\n\n${p}` : p;
    while (cur.length > size * 1.5) { out.push(cur.slice(0, size)); cur = cur.slice(size - overlap); }
  }
  if (cur.trim()) out.push(cur);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Cấu hình AI — GIỮ ĐỒNG BỘ với src/lib/ai/core/providers/index.ts và src/lib/ai/rag/embedders.ts
// (tests/copilot-script.test.ts so kết quả hai bên)
// ---------------------------------------------------------------------------------------------------------------
export const EMBED_DIMS = 1536;

/** Nhà cung cấp + mô hình Copilot (gọi công cụ) theo AI_PROVIDER / AI_MODEL và khóa có sẵn */
export function llmConfig(e) {
  const v = e('AI_PROVIDER').toLowerCase();
  const pref = v === 'anthropic' || v === 'claude' ? 'ANTHROPIC' : v === 'gemini' || v === 'google' ? 'GEMINI' : 'AUTO';
  const ak = !!e('ANTHROPIC_API_KEY'), gk = !!e('GEMINI_API_KEY');
  const p = pref === 'ANTHROPIC' ? (ak ? 'ANTHROPIC' : null) : pref === 'GEMINI' ? (gk ? 'GEMINI' : null) : ak ? 'ANTHROPIC' : gk ? 'GEMINI' : null;
  const m = e('AI_MODEL');
  const model = p === 'ANTHROPIC' ? (/^claude/i.test(m) ? m : '') || e('ANTHROPIC_MODEL') || 'claude-sonnet-5-5'
    : p === 'GEMINI' ? (/^gemini/i.test(m) ? m : '') || e('GEMINI_MODEL') || 'gemini-3.8-flash' : '';
  return { pref, provider: p, model };
}

export function embedConfig(e) {
  const p = e('EMBEDDING_PROVIDER').toLowerCase();
  const m = e('EMBEDDING_MODEL').replace(/^models\//, '');
  const provider = p === 'gemini' || p === 'google' ? 'gemini' : p === 'openai' ? 'openai'
    : /^gemini/i.test(m) ? 'gemini' : /^text-embedding/i.test(m) ? 'openai'
    : e('OPENAI_API_KEY') ? 'openai' : e('GEMINI_API_KEY') ? 'gemini' : null;
  if (!provider) return null;
  if (provider === 'gemini') return { provider, model: /^gemini/i.test(m) ? m : 'gemini-embedding-2' };
  return { provider, model: /^gemini/i.test(m) || !m ? 'text-embedding-3-small' : m };
}

const normalize = (v) => { const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)); return n > 0 ? v.map((x) => x / n) : v; };
const checkDims = (vs, n) => {
  if (vs.length !== n) throw new Error(`embedding_count_mismatch:${vs.length}/${n}`);
  for (const v of vs) if (!Array.isArray(v) || v.length !== EMBED_DIMS) throw new Error(`embedding_dims_mismatch:${Array.isArray(v) ? v.length : 0}`);
  return vs.map(normalize);
};

/** Bộ nhúng: { id, embed(texts, 'query' | 'document', title?) } — cùng cách gọi API như embedders.ts */
export function makeEmbedder(cfg, key, f = fetch) {
  if (cfg.provider === 'openai') {
    return {
      id: `openai:${cfg.model}`,
      async embed(texts) {
        if (!texts.length) return [];
        const r = await f('https://api.openai.com/v1/embeddings', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: cfg.model, input: texts, ...(/^text-embedding-3/.test(cfg.model) ? { dimensions: EMBED_DIMS } : {}) }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d.data) throw new Error(d.error?.message ?? `embedding_${r.status}`);
        return checkDims([...d.data].sort((a, b) => a.index - b.index).map((x) => x.embedding), texts.length);
      },
    };
  }
  const prefixStyle = !/^gemini-embedding-0/i.test(cfg.model) && !/^text-embedding/i.test(cfg.model);
  return {
    id: `gemini:${cfg.model}`,
    async embed(texts, task, title) {
      if (!texts.length) return [];
      const requests = texts.map((t) => {
        const text = !prefixStyle ? t : task === 'query' ? `task: search result | query: ${t}` : `title: ${title?.trim() || 'none'} | text: ${t}`;
        return {
          model: `models/${cfg.model}`,
          content: { parts: [{ text }] },
          outputDimensionality: EMBED_DIMS,
          ...(prefixStyle ? {} : { taskType: task === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT', ...(task === 'document' && title ? { title } : {}) }),
        };
      });
      const r = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:batchEmbedContents`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({ requests }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.embeddings) throw new Error(d.error?.message ?? `embedding_${r.status}`);
      return checkDims(d.embeddings.map((x) => x.values), texts.length);
    },
  };
}

function embedder() {
  const cfg = embedConfig(env);
  if (!cfg) die('Chưa có khóa embedding: khai báo OPENAI_API_KEY hoặc GEMINI_API_KEY (EMBEDDING_PROVIDER để chọn)');
  const key = env(cfg.provider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY');
  if (!key) die(`EMBEDDING_PROVIDER=${cfg.provider} nhưng thiếu ${cfg.provider === 'gemini' ? 'GEMINI_API_KEY' : 'OPENAI_API_KEY'}`);
  const e = makeEmbedder(cfg, key);
  return { id: e.id, embed: async (texts, task, title) => { try { return await e.embed(texts, task, title); } catch (err) { die(`Embedding lỗi (${e.id}): ${err.message}`); } } };
}

async function client() {
  const url = env('NEXT_PUBLIC_SUPABASE_URL').replace(/\/+$/, '');
  const anon = env('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!url || !anon) die('Thiếu NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (chạy với --env-file=.env.local)');
  if (anon.startsWith('sb_secret_') || /service_role/.test(Buffer.from(anon.split('.')[1] ?? '', 'base64url').toString())) die('Đây là khóa service_role / secret. Chỉ dùng khóa anon / publishable.');
  const { createClient } = await import('@supabase/supabase-js');
  let token = env('TEST_ACCESS_TOKEN');
  if (!token) {
    const email = env('TEST_EMAIL'), password = env('TEST_PASSWORD');
    if (!email || !password) die('Khai báo TEST_EMAIL + TEST_PASSWORD hoặc TEST_ACCESS_TOKEN');
    const auth = createClient(url, anon, { auth: { persistSession: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (error) die(`Đăng nhập thất bại: ${error.message}`);
    token = data.session.access_token;
  }
  const db = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
  return { db, token };
}

const tenant = () => opt('tenant') || die('Thiếu --tenant <mã doanh nghiệp>, VD --tenant vassh');
const NEED_V63 = 'chưa chạy supabase-v63-kb-embed-model.sql trên Supabase?';

const commands = {
  async chunks() {
    const file = pos[0] || die('Thiếu đường dẫn file');
    const parts = chunkText(readFileSync(file, 'utf8'));
    parts.forEach((c, i) => console.log(`\n── Đoạn ${i + 1} (${c.length} ký tự) ──\n${c.slice(0, 300)}${c.length > 300 ? '…' : ''}`));
    console.log(`\n${parts.length} đoạn`);
  },

  async whoami() {
    const t = tenant();
    const { db } = await client();
    const { data: u } = await db.auth.getUser();
    const { data: access, error } = await db.rpc('my_access');
    if (error) die(`my_access lỗi: ${error.message}`);
    const { data: role } = await db.rpc('member_role', { t });
    const { data: ns, error: e2 } = await db.from('kb_namespaces').select('key,title,allowed_roles').eq('tenant_id', t);
    const llm = llmConfig(env), emb = embedConfig(env);
    console.log({
      email: u?.user?.email, tenant: t, member_of: (access ?? []).map((r) => r.tenant_id), role: role ?? '(chưa gán)',
      copilot: llm.provider ? `${llm.provider} · ${llm.model}` : `chưa cấu hình (AI_PROVIDER=${llm.pref})`,
      embedding: emb ? `${emb.provider}:${emb.model}` : 'chưa cấu hình',
    });
    if (e2) console.log(`kb_namespaces: ${e2.message} — đã chạy ai-copilot.sql chưa?`);
    else console.table(ns);
    const { data: st, error: e3 } = await db.rpc('kb_embed_stats', { p_tenant: t });
    if (e3) console.log(`kb_embed_stats: ${e3.message} — ${NEED_V63}`);
    else if (st?.length) console.table(st);
  },

  async ingest() {
    const t = tenant();
    const file = pos[0] || die('Thiếu đường dẫn file .md / .txt');
    const ns = opt('ns', 'mdf_policy');
    const text = readFileSync(file, 'utf8').trim();
    if (text.length < 50) die('File quá ngắn');
    const title = opt('title') || text.split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '').slice(0, 120) || file;
    const emb = embedder();
    const { db } = await client();
    const checksum = createHash('sha256').update(text).digest('hex');
    const { data: same } = await db.from('kb_documents').select('id').eq('tenant_id', t).eq('namespace', ns).eq('checksum', checksum).maybeSingle();
    if (same) return console.log(`= Bỏ qua: tài liệu này đã nạp (id ${same.id})`);
    const { data: d, error } = await db.from('kb_documents').insert({ tenant_id: t, namespace: ns, title, source_url: opt('source') ?? null, checksum }).select('id').single();
    if (error) die(`Ghi kb_documents bị từ chối: ${error.message}\n  → Kiểm tra vai trò (whoami) và namespace "${ns}" đã có trong kb_namespaces`);
    const parts = chunkText(text);
    for (let i = 0; i < parts.length; i += 16) {
      const batch = parts.slice(i, i + 16);
      const vectors = await emb.embed(batch, 'document', title);
      const { error: e2 } = await db.from('kb_chunks').insert(batch.map((content, k) => ({ document_id: d.id, tenant_id: t, namespace: ns, ord: i + k, content, embedding: vectors[k], embed_model: emb.id })));
      if (e2) { await db.from('kb_documents').delete().eq('id', d.id); die(`Ghi kb_chunks lỗi: ${e2.message} (đã gỡ tài liệu dở dang)${/embed_model/.test(e2.message) ? ` — ${NEED_V63}` : ''}`); }
      process.stdout.write(`\r  đã nạp ${Math.min(i + 16, parts.length)}/${parts.length} đoạn`);
    }
    console.log(`\n✓ "${title}" → ${t}/${ns}, ${parts.length} đoạn, mô hình ${emb.id}, id ${d.id}`);
  },

  async search() {
    const t = tenant();
    const q = pos[0] || die('Thiếu câu tìm kiếm');
    const emb = embedder();
    const { db } = await client();
    const [vector] = await emb.embed([q], 'query');
    const { data, error } = await db.rpc('match_kb_chunks_v2', { p_tenant: t, p_namespaces: (opt('ns', 'mdf_policy')).split(','), p_query: vector, p_model: emb.id, p_limit: 5, p_min_similarity: Number(opt('min', '0.25')) });
    if (error) die(`match_kb_chunks_v2 lỗi: ${error.message}${/match_kb_chunks_v2/.test(error.message) ? ` — ${NEED_V63}` : ''}`);
    if (!data?.length) return console.log(`Không có đoạn nào khớp với mô hình ${emb.id} (hoặc vai trò này không được đọc namespace). Đoạn nhúng bằng mô hình khác: chạy reembed.`);
    for (const r of data) console.log(`\n[${r.similarity.toFixed(3)}] ${r.doc_title} · ${r.namespace}\n${r.content.slice(0, 400)}`);
  },

  /** v63: nhúng lại các đoạn chưa dùng mô hình hiện hành (đổi OpenAI ↔ Gemini). Chạy bằng JWT người dùng: RLS quyết định namespace nào được ghi. */
  async reembed() {
    const t = tenant();
    const nsList = opt('ns') ? opt('ns').split(',').map((s) => s.trim()).filter(Boolean) : null;
    const dry = flag('dry');
    const emb = embedder();
    const { db } = await client();
    const { data: st, error: e0 } = await db.rpc('kb_embed_stats', { p_tenant: t });
    if (e0) die(`kb_embed_stats lỗi: ${e0.message} — ${NEED_V63}`);
    const todo = (st ?? []).filter((r) => r.embed_model !== emb.id && (!nsList || nsList.includes(r.namespace)));
    console.log(`Mô hình hiện hành: ${emb.id}`);
    console.table(st ?? []);
    const total = todo.reduce((s, r) => s + Number(r.chunks), 0);
    if (!total) return console.log('✓ Không có đoạn nào cần nhúng lại.');
    console.log(`Cần nhúng lại ${total} đoạn${dry ? ' (--dry: chỉ đếm, không ghi)' : ''}.`);
    if (dry) return;
    let last = '00000000-0000-0000-0000-000000000000', done = 0, denied = 0;
    for (;;) {
      let q = db.from('kb_chunks').select('id,namespace,content,kb_documents(title)').eq('tenant_id', t).neq('embed_model', emb.id).gt('id', last).order('id').limit(48);
      if (nsList) q = q.in('namespace', nsList);
      const { data: rows, error } = await q;
      if (error) die(`Đọc kb_chunks lỗi: ${error.message}`);
      if (!rows?.length) break;
      last = rows[rows.length - 1].id;
      // Nhúng theo từng tài liệu (tiêu đề đi kèm đoạn như lúc nạp), lô 16 đoạn
      const byTitle = new Map();
      for (const r of rows) { const k = r.kb_documents?.title ?? ''; if (!byTitle.has(k)) byTitle.set(k, []); byTitle.get(k).push(r); }
      for (const [title, list] of byTitle) {
        for (let i = 0; i < list.length; i += 16) {
          const part = list.slice(i, i + 16);
          const vectors = await emb.embed(part.map((r) => r.content), 'document', title);
          for (let k = 0; k < part.length; k++) {
            const { data: up, error: e2 } = await db.from('kb_chunks').update({ embedding: vectors[k], embed_model: emb.id }).eq('id', part[k].id).select('id');
            if (e2) die(`Ghi kb_chunks lỗi: ${e2.message}`);
            if (up?.length) done++; else denied++;
          }
        }
      }
      process.stdout.write(`\r  đã nhúng lại ${done}/${total}${denied ? ` · ${denied} đoạn không có quyền ghi` : ''}`);
    }
    console.log(`\n✓ Xong: ${done} đoạn → ${emb.id}${denied ? `; ${denied} đoạn bỏ qua vì vai trò này không được ghi namespace đó (đăng nhập Giám đốc / quản trị để nhúng nốt)` : ''}`);
  },

  async ask() {
    const t = tenant();
    const q = pos[0] || die('Thiếu câu hỏi');
    const { token } = await client();
    const app = env('APP_URL', 'http://localhost:3000').replace(/\/+$/, '');
    const r = await fetch(`${app}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant: t, messages: [{ role: 'user', content: q }] }),
    }).catch((e) => die(`Không gọi được ${app}/api/chat: ${e.message} — app đã chạy (npm run dev) chưa?`));
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) die(`HTTP ${r.status}: ${d.error ?? ''} ${d.message ?? ''}`);
    console.log(`\n${d.text ?? d.answer ?? JSON.stringify(d, null, 2)}\n`);
    const meta = { ...d }; delete meta.text; delete meta.answer; delete meta.ok;
    console.log('— chi tiết:', JSON.stringify(meta, null, 2));
    // v65: thao tác ghi chờ xác nhận — in bản xem trước; thêm --yes để bấm "Xác nhận" (gửi execute đúng đầu vào đã xem)
    if (Array.isArray(d.confirm) && d.confirm.length) {
      console.log(`\n⚠ Có ${d.confirm.length} thao tác GHI chờ xác nhận (chưa ghi gì):`);
      d.confirm.forEach((c, i) => console.log(`  ${i + 1}. ${c.tool}\n${JSON.stringify(c.preview ?? c.input, null, 2).replace(/^/gm, '     ')}`));
      if (!flag('yes')) return console.log('\n→ Chạy lại cùng câu với --yes để xác nhận (giống bấm nút Xác nhận trên app).');
      const r2 = await fetch(`${app}/api/chat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tenant: t, messages: [{ role: 'user', content: 'Xác nhận thực hiện' }], execute: d.confirm.map((c) => ({ tool: c.tool, input: c.input })) }),
      }).catch((e) => die(`Không gọi được ${app}/api/chat: ${e.message}`));
      const d2 = await r2.json().catch(() => ({}));
      if (!r2.ok || !d2.ok) die(`HTTP ${r2.status}: ${d2.error ?? ''} ${d2.message ?? ''}`);
      console.log(`\n✓ Đã xác nhận:\n${d2.text}\n`);
      for (const x of d2.executed ?? []) {
        const path = x.result?.open_path;
        console.log(`  ${x.ok ? '✓' : '✗'} ${x.tool}${path ? ` — mở trên app: ${app}${path}` : ''}`);
      }
    }
  },
};

// Chỉ chạy lệnh khi gọi trực tiếp (kiểm thử import được các hàm cấu hình ở trên mà không chạy lệnh)
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!commands[cmd]) {
    console.log('Lệnh: whoami | ingest <file> | search "<câu>" | ask "<câu hỏi>" | reembed [--ns a,b] [--dry] | chunks <file>   (thêm --tenant <mã>)');
    process.exit(cmd ? 1 : 0);
  }
  await commands[cmd]();
}
