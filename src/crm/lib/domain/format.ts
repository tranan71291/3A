/**
 * v63: hàm định dạng thuần dùng chung cho app và máy chủ (không 'use client', không React).
 * pad2 / compact / fmtDT chuyển nguyên văn từ core.tsx (core.tsx xuất lại, chỗ gọi cũ giữ nguyên).
 */

export const pad2 = (n: number) => String(n).padStart(2, '0');

export const compact = (n: number) =>
  Math.abs(n) >= 1e9
    ? (n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ'
    : (n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr';

/** Ngày YYYY-MM-DD theo giờ của máy đang chạy (v64: chuyển nguyên văn từ core.tsx) */
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Đầu ngày làm việc (8:00) theo giờ của máy (v64: chuyển nguyên văn từ core.tsx) */
export const dayStart = (iso: string) => Date.parse(`${iso.slice(0, 10)}T08:00:00`);

/**
 * v64: đồng hồ giờ Việt Nam (UTC+7) cho máy chủ: "hôm nay", đọc chuỗi giờ không múi giờ, đầu ngày làm việc —
 * cho kết quả giống trình duyệt ở Việt Nam dù máy chủ chạy giờ UTC.
 */
export const VN_CLOCK = {
  day: (t: number) => new Date(t + 7 * 3600_000).toISOString().slice(0, 10),
  parse: (s: string) => { const x = s.trim(); return /(?:Z|[+-]\d{2}:?\d{2})$/.test(x) ? Date.parse(x) : Date.parse(`${x.length === 10 ? `${x}T00:00` : x}+07:00`); },
  dayStart: (s: string) => Date.parse(`${s.slice(0, 10)}T08:00:00+07:00`),
};

/** Giờ theo MÚI GIỜ CỦA MÁY ĐANG CHẠY (trình duyệt người dùng ở Việt Nam). Trên máy chủ (UTC) dùng fmtDTVN. */
export const fmtDT = (s: string) => { const d = new Date(s); return `${pad2(d.getHours())}:${pad2(d.getMinutes())} ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}`; };

/**
 * v63: như fmtDT nhưng luôn theo giờ Việt Nam (UTC+7), cho máy chủ / Trợ lý AI.
 * Chuỗi không có múi giờ ("2026-12-03T08:00", cách app lưu giờ hẹn) được hiểu là giờ Việt Nam, giống trình duyệt ở Việt Nam.
 */
export const fmtDTVN = (s: string) => {
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/.test(s.trim());
  const t = hasZone ? Date.parse(s) : Date.parse(`${s.trim().length === 10 ? `${s.trim()}T00:00` : s.trim()}+07:00`);
  if (!Number.isFinite(t)) return s;
  const d = new Date(t + 7 * 3600_000);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} ${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}`;
};
