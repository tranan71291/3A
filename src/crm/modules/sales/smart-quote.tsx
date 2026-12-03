'use client';

import { type KeyboardEvent as RKeyboardEvent, useEffect, useRef, useState } from 'react';
import { ClipboardPaste, Maximize2, Minimize2, PackagePlus, Plus, RefreshCw, ScanText, Sparkles, Trash2, Truck } from 'lucide-react';
import { removeWithUndo } from '../../app/context';
import { Pagination, usePaged } from '../../components/controls';
import { EmptyState, FilePicker, Table } from '../../components/ui';
import { aiErrText, btnGhost, btnSm, catalogSkus, digits, fileB64, fold, HEAD_RULES, inputBase, isUnitWord, lineNet, liveDrafts, netOf, nextCode, normKey, rowCls, shrinkImage, tdCls, tdLast, tierPrice, uid, useApp } from '../../lib/core';
import type { AiProviderId, DocLine, DraftProduct, PasteRow, PastSale, PriceTier, Quote, SkuItem, SmartCatalog, SmartSuggest } from '../../lib/types';
import { cn } from '../../lib/utils';
import { apiPost, useAi } from '../ai/ai-core';

/** Số kiểu Việt Nam / quốc tế: 1.250.000 · 1,5 · 1,234.5 · 12 */
export function parseVnNum(raw: string): number | null {
  const s = raw.replace(/\s|đ|vnđ|vnd/gi, '').trim();
  if (!s || !/^-?[\d.,]+$/.test(s)) return null;
  let t = s;
  if (/^-?\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');
  else if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else t = t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** v48: đọc file .xlsx (gói zip + XML) và .csv thành bảng ô, chạy trên trình duyệt, không cần thư viện ngoài */
export async function unzipText(buf: Uint8Array, want: (name: string) => boolean): Promise<Record<string, string>> {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not_zip');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out: Record<string, string> = {};
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (!want(name)) continue;
    const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    const data = new Uint8Array(buf.subarray(start, start + csize));
    if (method === 0) out[name] = dec.decode(data);
    else if (method === 8) out[name] = dec.decode(new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw' as CompressionFormat))).arrayBuffer()));
  }
  return out;
}

export function csvCells(text: string): string[][] {
  const delim = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : text.includes('\t') ? '\t' : ',';
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; continue; }
    if (c === '"') q = true; else if (c === delim) { row.push(cur); cur = ''; } else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.map((r) => r.map((x) => x.replace(/\s+/g, ' ').trim())).filter((r) => r.some(Boolean));
}

/** Trang tính đầu tiên của file .xlsx / .csv */
export async function readSheetFile(f: File): Promise<string[][]> {
  const lower = f.name.toLowerCase();
  if (lower.endsWith('.csv') || f.type === 'text/csv') return csvCells(await f.text());
  const files = await unzipText(new Uint8Array(await f.arrayBuffer()), (n) => n === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
  const shared = files['xl/sharedStrings.xml'] ? Array.from(xml(files['xl/sharedStrings.xml']).getElementsByTagName('si')).map((si) => Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('')) : [];
  const sheet = Object.keys(files).filter((k) => k.includes('worksheets/')).sort((a, b) => Number(a.match(/(\d+)\.xml$/)?.[1]) - Number(b.match(/(\d+)\.xml$/)?.[1]))[0];
  if (!sheet) return [];
  const colOf = (ref: string) => { const m = ref.match(/^[A-Z]+/)?.[0] ?? 'A'; let n = 0; for (const ch of m) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const rows: string[][] = [];
  for (const r of Array.from(xml(files[sheet]).getElementsByTagName('row'))) {
    const row: string[] = [];
    for (const c of Array.from(r.getElementsByTagName('c'))) {
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      const val = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('') : v;
      row[colOf(c.getAttribute('r') ?? '')] = val;
    }
    rows.push(Array.from(row, (x) => (x ?? '').replace(/\s+/g, ' ').trim()));
  }
  return rows.filter((r) => r.some(Boolean)).slice(0, 1000);
}

/** Tên hàng ngắt nhiều dòng (dòng sau không có số lượng, đơn giá, ĐVT): nối vào dòng trên */
export function mergeWrapped<T extends { name: string; unit?: string; qty?: number | null; price?: number | null }>(rows: T[]): T[] {
  const out: T[] = [];
  for (const r of rows) {
    const bare = !(Number(r.qty) > 0) && !(Number(r.price) > 0) && !(r.unit ?? '').trim();
    if (bare && out.length && !/^\d+[.)]\s/.test(r.name)) { const p = out[out.length - 1]; out[out.length - 1] = { ...p, name: `${p.name} ${r.name}`.replace(/\s+/g, ' ').trim() }; continue; }
    out.push(r);
  }
  return out;
}

/** Ô từ bộ nhớ tạm: ưu tiên dạng tab (Excel, Word đều có), sau đó bảng HTML, cuối cùng là từng dòng chữ */
export function clipboardCells(text: string, html = ''): string[][] {
  const clean = (r: string[][]) => r.map((x) => x.map((c) => c.replace(/\s+/g, ' ').trim())).filter((x) => x.some(Boolean));
  if (text.includes('\t')) return clean(text.replace(/\r/g, '').split('\n').map((l) => l.split('\t')));
  if (/<table/i.test(html) && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const rows = clean(Array.from(doc.querySelectorAll('tr')).map((tr) => Array.from(tr.querySelectorAll('td,th')).map((c) => c.textContent ?? '')));
    if (rows.length) return rows;
  }
  return clean(text.replace(/\r/g, '').split('\n').map((l) => [l]));
}

/** "Magic paste": tự nhận cột Tên / ĐVT / SL / Đơn giá từ bảng dán vào (có hoặc không có dòng tiêu đề) */
export function mapPastedRows(cells: string[][]): PasteRow[] {
  if (!cells.length) return [];
  const width = Math.max(...cells.map((r) => r.length));
  if (width === 1) {
    // Danh sách chữ: "Cáp CV 2.5mm2 - 200 m" / "Aptomat 3P 63A x 4 cái"
    return cells.map(([l]) => {
      const m = l.match(/^(.*?)[\s:x×*-]+(\d[\d.,]*)\s*([\p{L}²³0-9]{1,10})?\s*$/u);
      if (m && m[1].trim().length >= 2) { const q = parseVnNum(m[2]); const u = m[3] ?? ''; if (q !== null && (!u || isUnitWord(u))) return { name: m[1].trim(), unit: u, qty: q }; }
      return { name: l.replace(/^\d+[.)]\s*/, '').trim(), unit: '', qty: 1 };
    }).filter((r) => r.name.length >= 2);
  }
  // 1) dòng tiêu đề (trong 3 dòng đầu)
  let headIdx = -1; let cols: Record<string, number> = {};
  for (let r = 0; r < Math.min(3, cells.length); r++) {
    const found: Record<string, number> = {};
    cells[r].forEach((c, i) => { const k = normKey(c); if (!k) return; const hit = HEAD_RULES.find(([, re]) => re.test(k)); if (hit && found[hit[0]] === undefined) found[hit[0]] = i; });
    if (Object.keys(found).length >= 2 && (found.name !== undefined || found.qty !== undefined)) { headIdx = r; cols = found; break; }
  }
  const body = cells.slice(headIdx + 1);
  // 2) không có tiêu đề: đoán theo dữ liệu từng cột
  if (headIdx < 0) {
    const stat = Array.from({ length: width }, (_, i) => {
      const vals = body.map((r) => r[i] ?? '').filter(Boolean);
      const nums = vals.map(parseVnNum).filter((x): x is number => x !== null);
      const sorted = [...nums].sort((a, b) => a - b);
      return {
        i, n: vals.length, numeric: vals.length ? nums.length / vals.length : 0, avgLen: vals.length ? vals.reduce((a, v) => a + v.length, 0) / vals.length : 0,
        unit: vals.length ? vals.filter(isUnitWord).length / vals.length : 0, median: sorted[Math.floor(sorted.length / 2)] ?? 0,
        stt: nums.length >= 2 && nums.every((x, j) => x === j + 1 || x === nums[0] + j),
      };
    });
    const text = stat.filter((s) => s.numeric < 0.5 && s.n > 0);
    const name = [...text].sort((a, b) => b.avgLen - a.avgLen)[0];
    if (name) cols.name = name.i;
    const unit = text.filter((s) => s.i !== name?.i).sort((a, b) => b.unit - a.unit || a.avgLen - b.avgLen)[0];
    if (unit && (unit.unit >= 0.5 || unit.avgLen <= 6)) cols.unit = unit.i;
    const nums = stat.filter((s) => s.numeric >= 0.6 && !(s.stt && s.i < (name?.i ?? 99)));
    const small = nums.filter((s) => s.median < 1000);
    const big = nums.filter((s) => s.median >= 1000);
    const qty = small.find((s) => s.i > (name?.i ?? -1)) ?? small[0] ?? (big.length > 2 ? big[0] : undefined);
    if (qty) cols.qty = qty.i;
    const price = big.filter((s) => s.i !== qty?.i)[0];
    if (price) cols.price = price.i;
    text.filter((s) => s.i !== name?.i && s.i !== cols.unit).forEach((s, k) => { cols[k === 0 ? 'code' : 'spec'] = s.i; });
  }
  const get = (r: string[], k: string) => (cols[k] !== undefined ? (r[cols[k]] ?? '').trim() : '');
  return body.map((r) => {
    let name = get(r, 'name');
    for (const extra of [get(r, 'code'), get(r, 'spec')]) if (extra && !normKey(name).includes(normKey(extra))) name = name ? `${name} ${extra}` : extra;
    const qty = parseVnNum(get(r, 'qty')) ?? 0;
    const price = parseVnNum(get(r, 'price'));
    return { name: name.trim(), unit: get(r, 'unit'), qty: qty > 0 ? qty : 1, ...(price && price > 0 ? { price } : {}) };
  }).filter((r) => r.name.length >= 2 && !/^(tong|cong|vat|thue|chiet khau|tong cong|thanh tien)\b/.test(normKey(r.name)));
}

export function pastSales(match: { sku?: string; name: string }, quotes: Quote[], cust?: { id?: string; name: string }) {
  const key = normKey(match.name);
  const who = cust?.name.trim() ? fold(cust.name.trim()) : '';
  let mine: PastSale | null = null;
  let any: PastSale | null = null;
  for (const q of quotes) {
    const l = q.lines.find((x) => (match.sku ? x.sku === match.sku : !x.sku && normKey(x.name) === key));
    if (!l) continue;
    const at = q.createdAt ?? Date.parse(q.date);
    const name = q.quoteForm?.party.name ?? '';
    const rec: PastSale = { listPrice: l.listPrice, discountPct: l.discountPct, net: lineNet(l), at, code: q.code, customer: name };
    const isMine = (!!cust?.id && q.customerId === cust.id) || (!!who && fold(name.trim()) === who);
    if (isMine && (!mine || at > mine.at)) mine = rec;
    if (!any || at > any.at) any = rec;
  }
  return { mine, any };
}

/** Khớp chính xác (bỏ dấu, bỏ ký tự đặc biệt) với mã / tên trong danh mục hoặc danh mục nháp */
export function exactMatch(name: string, c: SmartCatalog): { sku?: SkuItem; draft?: DraftProduct } {
  const k = normKey(name);
  if (!k) return {};
  const sku = catalogSkus(c).find((s) => normKey(s.name) === k || normKey(s.sku) === k);
  if (sku) return { sku };
  const draft = liveDrafts(c).find((d) => d.key === k);
  return draft ? { draft } : {};
}

/** Gợi ý khi gõ: mọi từ khóa đều có trong tên / mã (hoặc khớp ≥ 60% số từ), ưu tiên khớp đầu tên và hàng hay dùng */
export function smartSuggest(q: string, c: SmartCatalog, limit = 8): SmartSuggest[] {
  const toks = normKey(q).split(' ').filter(Boolean);
  if (!toks.length || normKey(q).length < 2) return [];
  const score = (hay: string) => {
    const hit = toks.filter((t) => hay.includes(t)).length;
    if (hit === toks.length) return 100 + (hay.startsWith(toks[0]) ? 15 : 0) - Math.min(20, hay.length / 8);
    return hit / toks.length >= 0.6 ? 50 * (hit / toks.length) : 0;
  };
  const out: (SmartSuggest & { s: number })[] = [];
  const dateVN = (t: number) => new Date(t).toLocaleDateString('vi-VN');
  for (const k of catalogSkus(c)) {
    const s = score(normKey(`${k.sku} ${k.name}`));
    if (!s) continue;
    const { mine, any } = pastSales({ sku: k.sku, name: k.name }, c.quotes, c.cust);
    const hit = mine ?? any;
    out.push({ s: s + 5 + (mine ? 20 : 0), kind: 'SKU', key: `s:${k.sku}`, name: k.name, unit: k.unit, sku: k.sku, price: hit ? hit.listPrice : tierPrice(k, c.tier), discountPct: hit ? hit.discountPct : undefined,
      sub: `${k.sku} · ${mine ? `giá đã bán cho khách này ${mine.net.toLocaleString('vi-VN')}đ (${dateVN(mine.at)}, ${mine.code})` : any ? `giá bán gần nhất ${any.net.toLocaleString('vi-VN')}đ cho ${any.customer || 'khách khác'} (${dateVN(any.at)})` : 'theo bảng giá'}` });
  }
  for (const d of liveDrafts(c)) {
    const s = score(d.key);
    if (!s) continue;
    const { mine } = pastSales({ name: d.name }, c.quotes, c.cust);
    out.push({ s: s + Math.min(10, d.uses) + (mine ? 20 : 0), kind: 'DRAFT', key: `d:${d.id}`, name: d.name, unit: d.unit, price: mine ? mine.listPrice : d.lastPrice, discountPct: mine ? mine.discountPct : d.lastDiscountPct,
      sub: mine ? `Nháp · giá đã bán cho khách này ${mine.net.toLocaleString('vi-VN')}đ (${dateVN(mine.at)})` : `Nháp · bán gần nhất ${d.lastPrice.toLocaleString('vi-VN')}đ, ${dateVN(d.lastAt)}${d.lastCustomer ? ` cho ${d.lastCustomer}` : ''}` });
  }
  return out.sort((a, b) => b.s - a.s).slice(0, limit).map(({ s: _s, ...x }) => x);
}

/** Dòng dán / AI -> dòng báo giá, tự gắn mã và giá nếu trùng danh mục hoặc danh mục nháp */
export function pasteToLine(p: PasteRow, c: SmartCatalog, ai = false): DocLine {
  const { sku, draft } = exactMatch(p.name, c);
  if (sku) { const lp = p.price ?? tierPrice(sku, c.tier); return { sku: sku.sku, name: sku.name, unit: p.unit || sku.unit, qty: p.qty, listPrice: lp, discountPct: 0, price: lp, ...(ai ? { ai } : {}) }; }
  if (draft) { const lp = p.price ?? draft.lastPrice; const dc = p.price ? 0 : draft.lastDiscountPct ?? 0; return { sku: '', name: draft.name, unit: p.unit || draft.unit, qty: p.qty, listPrice: lp, discountPct: dc, price: netOf(lp, dc), ...(ai ? { ai } : {}) }; }
  const lp = p.price ?? 0;
  return { sku: '', name: p.name, unit: p.unit || 'Cái', qty: p.qty, listPrice: lp, discountPct: 0, price: lp, ...(ai ? { ai } : {}) };
}

/** Ghi / cập nhật danh mục nháp từ các dòng gõ tự do của báo giá vừa tạo */
export function learnDrafts(all: DraftProduct[], lines: DocLine[], skus: SkuItem[], ctx: { quote: string; customer: string; by?: string }): DraftProduct[] {
  const next = [...all];
  const at = Date.now();
  for (const l of lines) {
    if (l.sku && skus.some((s) => s.sku === l.sku)) continue;
    const key = normKey(l.name);
    const price = l.listPrice ?? l.price;
    if (!key || price <= 0) continue;
    const rec = { price, at, quote: ctx.quote, customer: ctx.customer };
    const i = next.findIndex((d) => d.key === key);
    if (i >= 0) {
      const d = next[i];
      next[i] = { ...d, name: l.name.trim(), unit: l.unit || d.unit, lastPrice: price, lastDiscountPct: l.discountPct ?? 0, lastAt: at, lastBy: ctx.by, lastQuote: ctx.quote, lastCustomer: ctx.customer, uses: d.uses + 1, history: [rec, ...(d.history ?? [])].slice(0, 10) };
    } else next.unshift({ id: uid('dp'), key, name: l.name.trim(), unit: l.unit || 'Cái', lastPrice: price, lastDiscountPct: l.discountPct ?? 0, lastAt: at, lastBy: ctx.by, lastQuote: ctx.quote, lastCustomer: ctx.customer, uses: 1, history: [rec] });
  }
  return next;
}

/** Bảng tính dòng hàng của báo giá */
export function SmartQuoteGrid({ items, onChange, locked, tier, wide, onWide, cust, vatLine, vatPct }: { items: DocLine[]; onChange: (v: DocLine[]) => void; locked: boolean; tier: PriceTier; wide: boolean; onWide: (v: boolean) => void; canSeeCost?: boolean; cust?: { id?: string; name: string }; vatLine?: boolean; vatPct?: number }) {
  const { skus, quotes, draftProducts, notify, org } = useApp();
  const ai = useAi('extract');
  const ref = useRef<HTMLDivElement>(null);
  const [ac, setAc] = useState<{ r: number; i: number } | null>(null);
  const [flash, setFlash] = useState<{ from: number; n: number } | null>(null);
  const [busy, setBusy] = useState('');
  // Ô số đang gõ: giữ nguyên chuỗi (cho phép gõ "2," trước khi gõ phần thập phân)
  const [ed, setEd] = useState<{ r: number; c: number; v: string } | null>(null);
  const numText = (r: number, c: number, n: number, empty: boolean) => (ed && ed.r === r && ed.c === c ? ed.v : empty ? '' : String(n).replace('.', ','));
  const typeNum = (r: number, c: number, v: string, apply: (n: number) => void) => { setEd({ r, c, v }); const n = parseVnNum(v); if (n !== null) apply(n); else if (!v.trim()) apply(0); };
  const cat: SmartCatalog = { skus, drafts: draftProducts, quotes, tier, cust };
  /** Gợi ý tiến độ theo tồn kho cho cột Ghi chú */
  const etaOf = (l: DocLine) => { const k = skus.find((x) => x.sku === l.sku); if (!k || !l.qty) return ''; if (k.stock >= l.qty) return 'Có sẵn'; return k.stock > 0 ? `Có sẵn ${k.stock.toLocaleString('vi-VN')}, còn lại${k.leadTimeDays ? ` ~${k.leadTimeDays} ngày` : ' đặt hàng'}` : `Đặt hàng${k.leadTimeDays ? ` ~${k.leadTimeDays} ngày` : ''}`; };
  const blank: DocLine = { sku: '', name: '', unit: '', qty: 0, price: 0, listPrice: 0, discountPct: 0 };
  const rows = locked ? items : [...items, blank];
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 2600); return () => clearTimeout(t); }, [flash]);

  const focus = (r: number, c: number) => setTimeout(() => { const el = ref.current?.querySelector<HTMLInputElement>(`[data-r="${r}"][data-c="${c}"]`); el?.focus(); el?.select?.(); }, 0);
  const upd = (i: number, p: Partial<DocLine>) => {
    const cur = i < items.length ? items[i] : blank;
    const n: DocLine = { ...cur, ...p };
    if (p.name !== undefined && cur.sku) { const k = skus.find((s) => s.sku === cur.sku); if (!k || normKey(k.name) !== normKey(p.name)) n.sku = ''; }
    n.price = netOf(n.listPrice ?? n.price, n.discountPct ?? 0);
    if (i >= items.length) { if (!n.name.trim() && !n.qty && !n.listPrice) return; onChange([...items, { ...n, unit: n.unit || 'Cái', qty: n.qty || 1 }]); }
    else onChange(items.map((x, j) => (j === i ? n : x)));
  };
  const pick = (i: number, s: SmartSuggest) => {
    const cur = i < items.length ? items[i] : blank;
    const disc = s.discountPct ?? cur.discountPct ?? 0;
    const n: DocLine = { ...cur, sku: s.sku ?? '', name: s.name, unit: s.unit || cur.unit || 'Cái', qty: cur.qty || 1, listPrice: s.price, discountPct: disc, price: netOf(s.price, disc) };
    onChange(i < items.length ? items.map((x, j) => (j === i ? n : x)) : [...items, n]);
    setAc(null);
    focus(i, 2);
  };
  /** Chèn các dòng đã nhận dạng tại vị trí r */
  const insert = (parsed: PasteRow[], r: number, fromAi = false, label = 'Đã dán') => {
    if (!parsed.length) return notify('Không nhận ra dòng hàng nào trong dữ liệu dán', 'orange');
    const lines = parsed.map((p) => pasteToLine(p, cat, fromAi));
    const at = Math.min(r, items.length);
    const after = items.slice(at).filter((x) => x.name.trim());
    onChange([...items.slice(0, at), ...lines, ...after]);
    setFlash({ from: at, n: lines.length });
    const inCat = lines.filter((l) => l.sku).length;
    const known = lines.filter((l) => !l.sku && (l.listPrice ?? 0) > 0).length;
    const need = lines.filter((l) => !(l.listPrice ?? 0)).length;
    notify(`${label} ${lines.length} dòng: ${inCat} khớp danh mục, ${known} có giá gần nhất / giá trong file, ${need} cần nhập đơn giá`, need ? 'orange' : 'teal');
    if (need) { const first = lines.findIndex((l) => !(l.listPrice ?? 0)); focus(at + first, 3); }
  };
  const onPaste = (e: { clipboardData: DataTransfer; target: EventTarget; preventDefault: () => void }) => {
    if (locked) return;
    const t = e.clipboardData.getData('text/plain');
    const h = e.clipboardData.getData('text/html');
    const multi = /\t/.test(t) || /\n\s*\S/.test(t.trim()) || /<table/i.test(h);
    if (!multi) return;
    e.preventDefault();
    const el = e.target as HTMLElement;
    const r = el.dataset.r !== undefined ? Number(el.dataset.r) : items.length;
    const c = el.dataset.c !== undefined ? Number(el.dataset.c) : 0;
    const cells = clipboardCells(t, h);
    // Dán 1 cột vào cột số (SL, đơn giá, CK): điền xuống như Excel
    if (cells.every((x) => x.length === 1) && c >= 2) {
      const vals = cells.map(([v]) => parseVnNum(v));
      onChange(items.map((x, j) => {
        const v = vals[j - r];
        if (j < r || v === undefined || v === null) return x;
        const n = { ...x, ...(c === 2 ? { qty: v } : c === 3 ? { listPrice: v } : { discountPct: v }) };
        return { ...n, price: netOf(n.listPrice ?? n.price, n.discountPct ?? 0) };
      }));
      return notify(`Đã điền ${Math.min(vals.length, items.length - r)} ô`, 'teal');
    }
    insert(mapPastedRows(cells), r);
  };
  const pasteButton = async () => {
    try {
      const t = await navigator.clipboard.readText();
      insert(mapPastedRows(clipboardCells(t)), items.length);
    } catch { notify('Trình duyệt chặn đọc bộ nhớ tạm: bấm vào bảng rồi nhấn Ctrl + V', 'orange'); }
  };
  const extract = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const lower = f.name.toLowerCase();
    const sheet = lower.endsWith('.xlsx') || lower.endsWith('.csv') || f.type === 'text/csv' || f.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (lower.endsWith('.xls')) return notify('File Excel .xls đời cũ: mở bằng Excel, lưu lại dạng .xlsx hoặc .csv rồi tải lên', 'orange');
    // ---- Excel / CSV: đọc bảng ngay trên máy, gửi nội dung bảng cho CRM 3A phân tích; chưa bật phân tích thì tự nhận cột
    if (sheet) {
      let cells: string[][] = [];
      try { cells = await readSheetFile(f); } catch { return notify('Không đọc được file Excel (cần .xlsx hoặc .csv)', 'red'); }
      if (!cells.length) return notify('File Excel không có dữ liệu', 'orange');
      if (!ai.available) { insert(mergeWrapped(mapPastedRows(cells)), items.length, false, `Đọc từ ${f.name}`); return; }
      const text = cells.slice(0, 600).map((r) => r.join('\t')).join('\n').slice(0, 120_000);
      setBusy(`CRM 3A đang phân tích ${f.name}…`);
      const r = await apiPost<{ items: { name: string; unit?: string; qty?: number | null; price?: number | null }[]; provider: AiProviderId; model: string }>('/api/ai/extract', { tenant: org.id, provider: ai.provider, text });
      setBusy('');
      if (!r.ok) { insert(mergeWrapped(mapPastedRows(cells)), items.length, false, `Đọc từ ${f.name}`); return; }
      const parsed: PasteRow[] = mergeWrapped(r.items ?? []).map((x) => ({ name: String(x.name ?? '').trim(), unit: String(x.unit ?? '').trim(), qty: Number(x.qty) > 0 ? Number(x.qty) : 1, ...(Number(x.price) > 0 ? { price: Number(x.price) } : {}) })).filter((x) => x.name.length >= 2);
      insert(parsed, items.length, true, 'CRM 3A đọc được');
      return;
    }
    if (!ai.available) return notify('Chưa bật phân tích tài liệu: quản trị viên bật ở Cài đặt › AI & trợ lý (cần khóa ANTHROPIC_API_KEY, GEMINI_API_KEY hoặc OPENAI_API_KEY trên máy chủ). File Excel vẫn nhập được.', 'orange');
    let mediaType = f.type; let data = '';
    try {
      if (f.type === 'application/pdf') {
        if (ai.provider === 'OPENAI') return notify('Đọc PDF cần Claude hoặc Gemini (ANTHROPIC_API_KEY / GEMINI_API_KEY). Với OpenAI, chụp ảnh trang danh sách để tải lên.', 'orange');
        if (f.size > 3 * 1024 * 1024) return notify('PDF tối đa 3 MB (giới hạn gói tin của máy chủ). Tách bớt trang hoặc chụp ảnh trang danh sách.', 'red');
        data = await fileB64(f);
      } else if (f.type.startsWith('image/')) { const url = await shrinkImage(f, 2000); mediaType = 'image/jpeg'; data = url.split(',')[1] ?? ''; }
      else return notify('Chọn ảnh (JPG, PNG), file PDF hoặc Excel (.xlsx, .csv)', 'red');
    } catch { return notify('Không đọc được file', 'red'); }
    setBusy(`CRM 3A đang phân tích ${f.name}…`);
    const r = await apiPost<{ items: { name: string; unit?: string; qty?: number | null; price?: number | null }[]; provider: AiProviderId; model: string }>('/api/ai/extract', { tenant: org.id, provider: ai.provider, file: { mediaType, data } });
    setBusy('');
    if (!r.ok) return notify(`Chưa bóc tách được: ${r.error === 'pdf_needs_claude' ? 'đọc PDF cần Claude hoặc Gemini' : r.error === 'no_items' ? 'không thấy bảng vật tư trong file' : aiErrText(r.error)}`, 'red');
    const parsed: PasteRow[] = mergeWrapped(r.items ?? []).map((x) => ({ name: String(x.name ?? '').trim(), unit: String(x.unit ?? '').trim(), qty: Number(x.qty) > 0 ? Number(x.qty) : 1, ...(Number(x.price) > 0 ? { price: Number(x.price) } : {}) })).filter((x) => x.name.length >= 2);
    insert(parsed, items.length, true, 'CRM 3A đọc được');
  };

  const onKey = (e: RKeyboardEvent<HTMLInputElement>, r: number, c: number, sugg: SmartSuggest[]) => {
    const open = ac?.r === r && c === 0 && sugg.length > 0;
    if (open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setAc({ r, i: (ac.i + (e.key === 'ArrowDown' ? 1 : -1) + sugg.length) % sugg.length }); return; }
    if (open && (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey && ac.i >= 0))) { if (ac.i >= 0) { e.preventDefault(); pick(r, sugg[ac.i]); return; } }
    if (e.key === 'Escape' && ac) { e.preventDefault(); setAc(null); return; }
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); setAc(null); focus(Math.min(r + 1, rows.length - 1), c); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAc(null); focus(Math.max(0, r - 1), c); }
  };

  const cell = 'w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-xs text-[rgb(var(--fg))] focus:border-[rgb(var(--accent))] focus:bg-[rgb(var(--bg))] focus:outline-none disabled:opacity-80';
  const num = cn(cell, 'text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none');
  const missing = items.filter((l) => !(l.listPrice ?? l.price)).length;
  const isNew = items.filter((l) => l.name.trim() && !l.sku && !exactMatch(l.name, cat).draft).length;
  return (
    <div className="space-y-2">
      {!locked && (
        <div className="flex flex-wrap items-center gap-2">
          <FilePicker accept="image/*,application/pdf,.xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onFiles={(fs) => void extract(fs)} disabled={!!busy} className={cn(btnGhost, btnSm)}>
            {busy ? <RefreshCw className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden /> : <ScanText className="h-3.5 w-3.5" aria-hidden />}{busy ? 'CRM 3A đang phân tích…' : 'Nhập từ ảnh / PDF / Excel'}
          </FilePicker>
          {typeof navigator !== 'undefined' && !!navigator.clipboard?.readText && <button className={cn(btnGhost, btnSm)} onClick={() => void pasteButton()}><ClipboardPaste className="h-3.5 w-3.5" aria-hidden />Dán từ Excel</button>}
          <button className={cn(btnGhost, btnSm, 'hidden lg:inline-flex')} onClick={() => onWide(!wide)} aria-pressed={wide}>{wide ? <Minimize2 className="h-3.5 w-3.5" aria-hidden /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden />}{wide ? 'Thu gọn bảng' : 'Mở rộng bảng'}</button>
          {items.some((l) => !l.note?.trim() && etaOf(l)) && <button className={cn(btnGhost, btnSm)} onClick={() => { onChange(items.map((l) => (!l.note?.trim() && etaOf(l) ? { ...l, note: etaOf(l) } : l))); notify('Đã điền tiến độ theo tồn kho vào cột Ghi chú', 'teal'); }} title="Điền cột Ghi chú theo tồn kho và thời gian về hàng"><Truck className="h-3.5 w-3.5" aria-hidden />Điền tiến độ hàng</button>}
          {items.length > 0 && <button className={cn(btnGhost, btnSm, 'ml-auto hover:text-[rgb(var(--danger-fg))]')} onClick={() => { const prev = items; onChange([]); notify('Đã xóa hết dòng hàng', 'orange', { label: 'Hoàn tác', run: () => onChange(prev) }); }}><Trash2 className="h-3.5 w-3.5" aria-hidden />Xóa hết</button>}
        </div>
      )}
      {busy && <p className="flex items-center gap-2 rounded-md border border-[rgb(var(--secondary)/0.4)] bg-[rgb(var(--secondary)/0.08)] px-3 py-2 text-xs text-[rgb(var(--secondary-fg))]" role="status"><Sparkles className="h-3.5 w-3.5" aria-hidden />{busy} Các dòng sẽ tự thêm vào cuối bảng.</p>}
      <div ref={ref} onPaste={onPaste} className="-mx-1 overflow-x-auto px-1" aria-label="Bảng dòng hàng báo giá">
        <table className="w-full min-w-[800px] table-fixed text-xs">
          <colgroup><col className="w-7" /><col /><col className="w-[60px]" /><col className="w-[60px]" /><col className={wide ? 'w-[110px]' : 'w-[92px]'} /><col className="w-[48px]" /><col className={wide ? 'w-[120px]' : 'w-[96px]'} />{vatLine && <col className="w-[60px]" />}<col className={wide ? 'w-[180px]' : 'w-[130px]'} /><col className="w-7" /></colgroup>
          <thead className="border-b border-[rgb(var(--line))] text-[11.5px] text-[rgb(var(--muted))]">
            <tr><th className="py-2 text-center font-normal">#</th><th className="px-2 text-left font-medium">Tên hàng / quy cách</th><th className="px-1 text-left font-medium">ĐVT</th><th className="px-1 text-right font-medium">SL</th><th className="px-1 text-right font-medium">Đơn giá</th><th className="px-1 text-right font-medium">CK %</th><th className="px-2 text-right font-medium">Thành tiền</th>{vatLine && <th className="px-1 text-center font-medium">VAT</th>}<th className="px-2 text-left font-medium">Ghi chú</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((l, r) => {
              const ghost = r >= items.length;
              const k = l.sku ? skus.find((s) => s.sku === l.sku) : undefined;
              const dr = !k && l.name.trim() ? exactMatch(l.name, cat).draft : undefined;
              const sugg = ac?.r === r ? smartSuggest(l.name, cat) : [];
              const hot = flash && r >= flash.from && r < flash.from + flash.n;
              return (
                <tr key={r} className={cn('border-t border-[rgb(var(--line))] align-top', hot && 'bg-[rgb(var(--success)/0.1)]', ghost && 'bg-[rgb(var(--raised)/0.4)]')}>
                  <td className="py-2 text-center text-[11px] tabular-nums text-[rgb(var(--faint))]">{ghost ? <Plus className="mx-auto h-3 w-3" aria-hidden /> : r + 1}</td>
                  <td className="relative px-1 py-1">
                    <input data-r={r} data-c={0} disabled={locked} className={cell} value={l.name} placeholder={ghost ? 'Gõ tên hàng hoặc dán bảng từ Excel (Ctrl + V)' : ''} autoComplete="off"
                      onChange={(e) => { upd(r, { name: e.target.value }); setAc({ r, i: -1 }); }} onFocus={() => setAc(null)} onBlur={() => setTimeout(() => setAc((a) => (a?.r === r ? null : a)), 150)}
                      onKeyDown={(e) => onKey(e, r, 0, sugg)} aria-label={`Tên hàng dòng ${r + 1}`} aria-autocomplete="list" aria-expanded={sugg.length > 0} />
                    {!ghost && (
                      <p className="mt-0.5 flex items-center gap-1 truncate px-1.5 text-[11px] text-[rgb(var(--muted))]">
                        {l.ai && <span className="rounded bg-[rgb(var(--secondary)/0.15)] px-1 font-semibold text-[rgb(var(--secondary-fg))]">AI</span>}
                        {k ? <span className="truncate"><span className="code-chip">{k.sku}</span></span>
                          : dr ? <span className="truncate">Nháp · bán gần nhất {dr.lastPrice.toLocaleString('vi-VN')}đ, {new Date(dr.lastAt).toLocaleDateString('vi-VN')}</span>
                          : l.name.trim() ? <span className="truncate text-[rgb(var(--accent-fg))]">Mới · tự lưu vào danh mục nháp khi tạo báo giá</span> : null}
                      </p>
                    )}
                    {sugg.length > 0 && (
                      <ul className="absolute left-1 top-full z-40 mt-0.5 max-h-72 w-[26rem] min-w-[calc(100%-0.5rem)] overflow-y-auto rounded-md border border-[rgb(var(--line))] bg-[rgb(var(--surface))] p-1 shadow-[var(--shadow-lg)] max-lg:static max-lg:w-auto" role="listbox" aria-label="Gợi ý hàng hóa">
                        {sugg.map((s, i) => (
                          <li key={s.key} role="option" aria-selected={ac?.i === i}>
                            <button type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); pick(r, s); }} className={cn('flex w-full items-start gap-2 rounded px-2 py-1.5 text-left', ac?.i === i ? 'bg-[rgb(var(--secondary)/0.12)]' : 'hover:bg-[rgb(var(--ink)/0.05)]')}>
                              <span className={cn('mt-0.5 shrink-0 rounded px-1 text-[11px] font-semibold', s.kind === 'SKU' ? 'bg-[rgb(var(--success)/0.15)] text-[rgb(var(--success-fg))]' : 'bg-[rgb(var(--accent)/0.15)] text-[rgb(var(--accent-fg))]')}>{s.kind === 'SKU' ? 'DM' : 'NHÁP'}</span>
                              <span className="min-w-0 flex-1"><span className="block truncate text-xs text-[rgb(var(--fg))]">{s.name}</span><span className="block truncate text-[11px] text-[rgb(var(--muted))]">{s.sub}</span></span>
                              <span className="shrink-0 text-right text-xs font-semibold tabular-nums">{s.price ? s.price.toLocaleString('vi-VN') : '—'}<span className="block text-[11px] font-normal text-[rgb(var(--muted))]">/{s.unit}</span></span>
                            </button>
                          </li>
                        ))}
                        <li className="px-2 pb-1 pt-1.5 text-[11px] text-[rgb(var(--faint))]">↑ ↓ chọn · Enter điền giá · Esc giữ tên đang gõ</li>
                      </ul>
                    )}
                  </td>
                  <td className="px-0.5 py-1"><input data-r={r} data-c={1} disabled={locked} className={cell} value={l.unit} onChange={(e) => upd(r, { unit: e.target.value })} onKeyDown={(e) => onKey(e, r, 1, [])} aria-label={`Đơn vị tính dòng ${r + 1}`} /></td>
                  <td className="px-0.5 py-1"><input data-r={r} data-c={2} disabled={locked} className={num} inputMode="decimal" value={numText(r, 2, l.qty, ghost && !l.qty)} onChange={(e) => typeNum(r, 2, e.target.value, (n) => upd(r, { qty: n }))} onBlur={() => setEd(null)} onKeyDown={(e) => onKey(e, r, 2, [])} aria-label={`Số lượng dòng ${r + 1}`} /></td>
                  <td className="px-0.5 py-1"><input data-r={r} data-c={3} disabled={locked} className={cn(num, !ghost && !(l.listPrice ?? l.price) && 'border-[rgb(var(--accent)/0.6)] bg-[rgb(var(--accent)/0.06)]')} inputMode="numeric" placeholder={ghost ? '' : 'Nhập giá'} value={(l.listPrice ?? l.price) ? (l.listPrice ?? l.price).toLocaleString('vi-VN') : ''} onChange={(e) => upd(r, { listPrice: digits(e.target.value) })} onKeyDown={(e) => onKey(e, r, 3, [])} aria-label={`Đơn giá dòng ${r + 1}`} /></td>
                  <td className="px-0.5 py-1"><input data-r={r} data-c={4} disabled={locked} className={num} inputMode="decimal" value={numText(r, 4, l.discountPct ?? 0, ghost)} onChange={(e) => typeNum(r, 4, e.target.value, (n) => upd(r, { discountPct: Math.min(100, Math.max(0, n)) }))} onBlur={() => setEd(null)} onKeyDown={(e) => onKey(e, r, 4, [])} aria-label={`Chiết khấu dòng ${r + 1}`} /></td>
                  <td className="px-2 py-2 text-right tabular-nums">{!ghost && <span className="font-medium text-[rgb(var(--fg))]">{Math.round(l.qty * l.price).toLocaleString('vi-VN')}</span>}</td>
                  {vatLine && <td className="px-0.5 py-1">{!ghost && <select className={cn(cell, 'px-1 text-center')} disabled={locked} value={l.vat ?? vatPct ?? 10} onChange={(e) => upd(r, { vat: Number(e.target.value) })} aria-label={`Thuế suất dòng ${r + 1}`}>{[0, 5, 8, 10].map((v) => <option key={v} value={v}>{v}%</option>)}</select>}</td>}
                  <td className="px-0.5 py-1">{!ghost && <input disabled={locked} className={cn(cell, 'text-[12px]')} value={l.note ?? ''} placeholder={etaOf(l)} title={!l.note && etaOf(l) ? `Gợi ý theo tồn kho: ${etaOf(l)}` : undefined} onChange={(e) => upd(r, { note: e.target.value })} aria-label={`Ghi chú dòng ${r + 1}`} />}</td>
                  <td className="py-1.5 pr-1 text-center">{!ghost && !locked && <button tabIndex={-1} className="rounded p-1 text-[rgb(var(--muted))] hover:text-[rgb(var(--danger-fg))]" onClick={() => onChange(items.filter((_, j) => j !== r))} aria-label={`Xóa dòng ${r + 1}`}><Trash2 className="h-3.5 w-3.5" /></button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!locked && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[rgb(var(--muted))]">
          <span><kbd className="rounded border border-[rgb(var(--line))] px-1">Ctrl</kbd> + <kbd className="rounded border border-[rgb(var(--line))] px-1">V</kbd> dán bảng (Tên, ĐVT, SL, Đơn giá) từ Excel / Word, tự nhận cột</span>
          <span className="hidden lg:inline"><kbd className="rounded border border-[rgb(var(--line))] px-1">Enter</kbd> xuống dòng · <kbd className="rounded border border-[rgb(var(--line))] px-1">↑↓</kbd> chọn gợi ý</span>
          {isNew > 0 && <span className="text-[rgb(var(--accent-fg))]">{isNew} hàng mới sẽ vào danh mục nháp</span>}
          {missing > 0 && <span className="text-[rgb(var(--danger-fg))]">{missing} dòng chưa có đơn giá</span>}
        </p>
      )}
    </div>
  );
}

/** Danh mục nháp: vật tư học được từ báo giá, xem giá gần nhất, chuyển thành mã hàng chính thức */
export function DraftCatalog() {
  const { draftProducts, setDraftProducts, skus, setSkus, canDo, notify, userName } = useApp();
  const [q, setQ] = useState('');
  const canEdit = canDo('po.manage');
  const list = draftProducts.filter((d) => !d.promotedSku && (!q || d.key.includes(normKey(q)))).sort((a, b) => b.lastAt - a.lastAt);
  const paged = usePaged(list, 20);
  const promote = (d: DraftProduct) => {
    const code = nextCode(skus.map((s) => s.sku), 'VT-', 5);
    const s: SkuItem = { sku: code, name: d.name, brand: '', category: 'Vật tư từ báo giá', unit: d.unit || 'Cái', minStock: 0, maxStock: 0, leadTimeDays: 0, stock: 0, costPrice: 0, basePrice: d.lastPrice, dealerPrice: d.lastPrice, projectPrice: d.lastPrice, vatPct: 8 };
    setSkus((p) => [s, ...p]);
    setDraftProducts((p) => p.map((x) => (x.id === d.id ? { ...x, promotedSku: code } : x)));
    notify(`Đã tạo mã ${code} cho ${d.name}. Bổ sung giá vốn, nhóm hàng ở tab Tất cả.`, 'teal');
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-[rgb(var(--muted))]">Hàng Sales gõ tự do khi báo giá được tự lưu ở đây kèm giá bán gần nhất, để lần sau gõ là có gợi ý. Chuyển thành mã chính thức khi cần quản lý tồn kho.</p>
        <input className={cn(inputBase, 'w-64')} placeholder="Tìm tên vật tư" value={q} onChange={(e) => { setQ(e.target.value); paged.setPage(1); }} aria-label="Tìm trong danh mục nháp" />
      </div>
      {list.length ? (
        <>
          <Table stt={Math.max(0, paged.from - 1)} head={['Tên hàng / quy cách', 'ĐVT', <span key="p" className="block text-right">Giá bán gần nhất</span>, 'Lần cuối', <span key="u" className="block text-right">Số lần</span>, <span key="a" className="block text-right">Thao tác</span>]} minW={860}>
            {paged.slice.map((d) => (
              <tr key={d.id} className={rowCls}>
                <td className={tdCls}><p className="font-medium">{d.name}</p>{(d.history?.length ?? 0) > 1 && <p className="text-xs text-[rgb(var(--muted))]">Giá các lần: {d.history!.slice(0, 4).map((h) => h.price.toLocaleString('vi-VN')).join(' · ')}</p>}</td>
                <td className={tdCls}>{d.unit}</td>
                <td className={cn(tdCls, 'text-right font-num')}>{d.lastPrice.toLocaleString('vi-VN')}</td>
                <td className={tdCls}><p>{new Date(d.lastAt).toLocaleDateString('vi-VN')}{d.lastQuote ? ` · ${d.lastQuote}` : ''}</p><p className="text-xs text-[rgb(var(--muted))]">{d.lastCustomer ?? ''}{d.lastBy ? ` · ${userName(d.lastBy)}` : ''}</p></td>
                <td className={cn(tdCls, 'text-right tabular-nums')}>{d.uses}</td>
                <td className={cn(tdLast, 'text-right')}>
                  <div className="flex justify-end gap-1.5">
                    <button className={cn(btnGhost, btnSm)} disabled={!canEdit} onClick={() => promote(d)}><PackagePlus className="h-3.5 w-3.5" aria-hidden />Tạo mã hàng</button>
                    <button className={cn(btnGhost, 'p-1.5 hover:text-[rgb(var(--danger-fg))]')} disabled={!canEdit} onClick={() => removeWithUndo(setDraftProducts, d, notify, `Đã xóa ${d.name} khỏi danh mục nháp`)} aria-label={`Xóa ${d.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
          <Pagination paged={paged} unit="vật tư" />
        </>
      ) : <EmptyState art="box" text={q ? 'Không có vật tư khớp' : 'Danh mục nháp đang trống'} hint={q ? undefined : 'Khi Sales tạo báo giá với tên hàng gõ tự do, vật tư và đơn giá được lưu ở đây.'} />}
    </div>
  );
}

