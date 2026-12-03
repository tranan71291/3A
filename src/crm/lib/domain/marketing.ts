/**
 * v63: tính toán thuần của Marketing Hub, dùng chung cho app và Trợ lý AI.
 * Không 'use client', không React. Chuyển nguyên văn từ core.tsx (MKT_CH, dayMs, leadAt, boqTotal)
 * và modules/marketing/marketing-hub.tsx (campaignStats, taskStatusOf); các tệp cũ xuất lại, chỗ gọi cũ giữ nguyên.
 */
import type { Campaign, Job, Lead, MktChannel, MktContent, MktTask, Source, TaskStatus } from '../types';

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
