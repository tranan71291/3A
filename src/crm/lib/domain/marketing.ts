/**
 * v63: tính toán thuần của Marketing Hub, dùng chung cho app và Trợ lý AI.
 * Không 'use client', không React. Chuyển nguyên văn từ core.tsx (MKT_CH, dayMs, leadAt, boqTotal)
 * và modules/marketing/marketing-hub.tsx (campaignStats, taskStatusOf); các tệp cũ xuất lại, chỗ gọi cũ giữ nguyên.
 */
import type { Campaign, CampaignStatus, Job, Lead, MktChannel, MktContent, MktTask, Source, TaskStatus, Tone, WriterPreset } from '../types';

export const MKT_CH: Record<MktChannel, { label: string; color: string; sources: Source[] }> = {
  ZALO_OA: { label: 'Zalo OA', color: '#0068FF', sources: ['ZALO_OA'] },
  ZNS: { label: 'Zalo ZNS', color: '#0EA5E9', sources: [] },
  SMS: { label: 'SMS', color: '#64748B', sources: [] },
  FACEBOOK: { label: 'Facebook', color: '#1877F2', sources: ['FACEBOOK_ADS'] },
  GOOGLE: { label: 'Google', color: '#EA4335', sources: ['GOOGLE_ADS'] },
  TIKTOK: { label: 'TikTok', color: '#111827', sources: [] },
  EMAIL: { label: 'Email', color: '#8B5CF6', sources: [] },
  EVENT: { label: 'Sự kiện / hội thảo', color: '#F59E0B', sources: ['EXHIBITION', 'TECH_SEMINAR'] },
  WEBSITE: { label: 'Website / SEO', color: '#10B981', sources: ['WEBSITE_FORM', 'HOTLINE'] },
};

export const dayMs = 864e5;

/** Giá trị BOQ: có dòng bóc tách -> tổng sau chiết khấu dòng; chưa có -> ước tính MKT nhập khi tạo lead */
export const boqTotal = (l: Lead) =>
  l.boqItems?.length ? Math.round(l.boqItems.reduce((s, i) => s + i.qty * i.price * (1 - i.discountPct / 100), 0)) : l.boqValue;

/** Thời điểm nhận lead (dữ liệu lưu số ngày trước) */
export const leadAt = (l: { receivedDaysAgo: number; routedAt?: number }) => l.routedAt ?? Date.now() - l.receivedDaysAgo * 864e5;

/** Kết quả chiến dịch: lead theo kênh nguồn trong thời gian chạy (+30 ngày), doanh thu từ lead đã chốt / đơn đã ký */
export function campaignStats(c: Campaign, leads: Lead[], jobs: Job[]) {
  const srcs = new Set(c.channels.flatMap((ch) => MKT_CH[ch].sources));
  const s = new Date(c.start).getTime();
  const e = new Date(c.end).getTime() + 30 * dayMs;
  const ls = leads.filter((l) => srcs.has(l.source) && leadAt(l) >= s && leadAt(l) <= e);
  const won = ls.filter((l) => l.status === 'WON');
  const jobRev = jobs.filter((j) => j.wonAt && j.leadId && ls.some((l) => l.id === j.leadId)).reduce((a, j) => a + (j.contractValue ?? 0), 0);
  const revenue = won.reduce((a, l) => a + (l.wonAmount ?? boqTotal(l)), 0) + jobRev + (c.manualRevenue ?? 0);
  const nLeads = ls.length + (c.manualLeads ?? 0);
  return { leads: nLeads, won: won.length + jobs.filter((j) => j.wonAt && j.leadId && ls.some((l) => l.id === j.leadId)).length, revenue, cpl: nLeads ? c.spent / nLeads : 0, roi: c.spent ? (revenue - c.spent) / c.spent : 0 };
}

/** Trạng thái thực tế: suy ra từ nội dung AI đã sinh (nếu có), không để lệch giữa Lịch và Content Studio */
export function taskStatusOf(t: MktTask, contents: MktContent[]): TaskStatus {
  const c = contents.find((x) => x.id === t.contentId);
  if (!c) return t.status === 'PUBLISHED' ? 'PUBLISHED' : 'PLAN';
  if (c.status === 'PUBLISHED') return 'PUBLISHED';
  if (c.status === 'APPROVED') return 'APPROVED';
  if (c.aiJob && (c.aiJob.status === 'QUEUED' || c.aiJob.status === 'RUNNING')) return 'AI_QUEUED';
  if (c.status === 'REVIEW' || c.aiJob?.status === 'DONE') return 'AI_DONE';
  return c.aiJob?.status === 'FAILED' ? 'AI_QUEUED' : 'PLAN';
}

/** v65: nhãn mẫu viết, trạng thái chiến dịch, trạng thái nhiệm vụ nội dung (chuyển nguyên văn từ core.tsx v64) */
export const WRITER: Record<WriterPreset, { label: string; brief: string; max?: number }> = {
  QUOTE_EMAIL: { label: 'Email gửi báo giá', brief: 'Email gửi báo giá cho khách: tiêu đề (dòng đầu "Tiêu đề: ..."), lời chào, tóm tắt báo giá, điều kiện chính, lời kêu gọi phản hồi, chữ ký.' },
  CARE_MSG: { label: 'Tin chăm sóc khách hàng', brief: 'Tin nhắn Zalo chăm sóc khách hàng: thân thiện, xưng em, 2-4 câu.', max: 600 },
  ZALO_OA: { label: 'Kịch bản tin Zalo OA', brief: 'Kịch bản tin truyền thông Zalo OA: tiêu đề ngắn, 3-5 câu nội dung, 1 nút kêu gọi hành động (ghi "Nút: ...").', max: 1000 },
  AD_POST: { label: 'Bài quảng cáo', brief: 'Bài quảng cáo mạng xã hội: câu mở thu hút, lợi ích chính dạng gạch đầu dòng, ưu đãi, kêu gọi hành động, 3-5 hashtag.' },
  PRESS: { label: 'Thông cáo báo chí', brief: 'Thông cáo báo chí: tiêu đề, sapo, 3-4 đoạn thân bài, trích dẫn lãnh đạo (để trống tên nếu chưa có), thông tin liên hệ.' },
  ZNS: { label: 'Nội dung ZNS / SMS', brief: 'Nội dung tin ZNS/SMS: tối đa 300 ký tự, không dấu chấm than thừa, có tên thương hiệu.', max: 300 },
};

export const CAMP_STATUS: Record<CampaignStatus, { label: string; tone: Tone }> = { PLANNED: { label: 'Kế hoạch', tone: 'muted' }, RUNNING: { label: 'Đang chạy', tone: 'teal' }, PAUSED: { label: 'Tạm dừng', tone: 'orange' }, DONE: { label: 'Đã kết thúc', tone: 'blue' } };

export const TASK_STATUS: Record<TaskStatus, { label: string; color: string; bg: string; fg: string }> = {
  PLAN: { label: 'Kế hoạch', color: '#94A3B8', bg: '#F1F5F9', fg: '#334155' },
  AI_QUEUED: { label: 'Chờ AI xử lý', color: '#EAB308', bg: '#FEF9C3', fg: '#713F12' },
  AI_DONE: { label: 'AI xong / chờ duyệt', color: '#2563EB', bg: '#DBEAFE', fg: '#1E3A8A' },
  APPROVED: { label: 'Đã duyệt', color: '#0D9488', bg: '#CCFBF1', fg: '#134E4A' },
  PUBLISHED: { label: 'Đã đăng', color: '#16A34A', bg: '#DCFCE7', fg: '#14532D' },
};
