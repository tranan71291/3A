/**
 * v63: hàm định dạng thuần dùng chung cho app và máy chủ (không 'use client', không React).
 * pad2 / compact / fmtDT chuyển nguyên văn từ core.tsx (core.tsx xuất lại, chỗ gọi cũ giữ nguyên).
 */

export const pad2 = (n: number) => String(n).padStart(2, '0');

export const compact = (n: number) =>
  Math.abs(n) >= 1e9
    ? (n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' tỷ'
    : (n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' tr';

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
