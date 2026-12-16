import { CAMP_STATUS, campaignStats, MKT_CH } from '../../../../crm/lib/domain/marketing';
import { dataScopes, scopedLeads } from '../../../../crm/lib/domain/scope';
import type { Campaign, Job, Lead, User } from '../../../../crm/lib/types';
import { appViewer } from '../../core/app-perms';
import { fold, listRecords, vnDate } from '../../core/records';
import type { SkillTool } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * get_campaign_roi — v65: hiệu quả chiến dịch ĐÚNG như tab Ngân sách của Marketing Hub (CampaignRoi).
 * Số lead / chốt / doanh thu tính bằng campaignStats() (src/crm/lib/domain/marketing.ts) — cùng hàm app dùng — trên
 * "lead của tôi" (scopedLeads, cùng phạm vi App.tsx) và các đơn xưởng (jobs) gắn lead đó.
 * Ai được xem: người xem được phân hệ Marketing (bảng Phân quyền). Chỉ đọc.
 */
const LEAD_COLS = 'id, source:data->>source, status:data->>status, receivedDaysAgo:data->receivedDaysAgo, routedAt:data->routedAt, wonAmount:data->wonAmount, boqItems:data->boqItems, boqValue:data->boqValue, dept:data->>dept, assignee:data->>assignee';
const nn = <T>(r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)) as T;
const r1 = (x: number) => Math.round(x * 10) / 10;

export const getCampaignRoi: SkillTool<{ campaign_id?: string; month?: string }> = {
  name: 'get_campaign_roi', ...TOOL_SCHEMAS.get_campaign_roi,
  timeoutMs: 15_000,
  async handler({ campaign_id, month }, rt) {
    const { db, ctx, signal } = rt;
    const v = await appViewer(db, ctx, signal);
    if (v.me && !v.me.active) return { found: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
    if (!v.canSee('marketing')) return { found: false, error: 'forbidden', message: 'Tài khoản không được xem phân hệ Marketing (bảng Phân quyền)' };
    const sc = dataScopes(v.perms, v.me, v.role, v.canDo);
    if (!v.me && sc.leadScope !== 'ALL') return { found: false, error: 'no_profile', message: 'Tài khoản chưa liên kết hồ sơ nhân sự trong app' };
    const ym = (month && /^\d{4}-\d{2}$/.test(month) ? month : vnDate(ctx.now).slice(0, 7));

    const all = await listRecords<Campaign>(db, ctx.tenant, 'campaigns', { signal, max: 5000 });
    let picked: Campaign[];
    let label: string;
    if (campaign_id?.trim()) {
      const k = fold(campaign_id);
      picked = all.filter((c) => c.id === campaign_id.trim() || fold(c.code ?? '') === k);
      if (!picked.length) picked = all.filter((c) => fold(c.name ?? '').includes(k));
      if (!picked.length) return { found: false, message: `Không tìm thấy chiến dịch "${campaign_id}"` };
      if (picked.length > 5) return { found: false, ambiguous: true, candidates: picked.slice(0, 8).map((c) => ({ id: c.id, code: c.code, name: c.name, start: c.start, end: c.end })) };
      label = picked.length === 1 ? `chiến dịch ${picked[0].code}` : `${picked.length} chiến dịch khớp "${campaign_id}"`;
    } else {
      const [y, m] = ym.split('-').map(Number);
      const from = `${ym}-01`, to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      // Chiến dịch có thời gian chạy giao với tháng
      picked = all.filter((c) => (c.start ?? '') <= to && (c.end ?? '') >= from);
      label = `các chiến dịch chạy trong tháng ${m}/${y}`;
      if (!picked.length) return { found: false, message: `Không có chiến dịch nào chạy trong tháng ${m}/${y}` };
    }

    const [leadsRaw, jobsRaw] = await Promise.all([
      listRecords<Record<string, unknown>>(db, ctx.tenant, 'leads', { signal, max: 50_000, columns: LEAD_COLS }),
      listRecords<Record<string, unknown>>(db, ctx.tenant, 'jobs', { signal, max: 20_000, columns: 'id, leadId:data->>leadId, wonAt:data->>wonAt, contractValue:data->contractValue' }),
    ]);
    const leads = leadsRaw.map((l) => nn<Lead>(l));
    const jobs = jobsRaw.map((j) => nn<Job>(j));
    const me = v.me ?? ({ id: '', role: 'BOD' } as User);
    const mine = scopedLeads(sc.leadScope, me, leads);

    const rows = picked.sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')).map((c) => {
      const s = campaignStats(c, mine, jobs);
      return {
        code: c.code, name: c.name, status: CAMP_STATUS[c.status]?.label ?? c.status,
        channels: (c.channels ?? []).map((ch) => MKT_CH[ch]?.label ?? ch), start: c.start, end: c.end,
        budget: c.budget ?? 0, spent: c.spent ?? 0, leads: s.leads, won: s.won, revenue: Math.round(s.revenue),
        cpl: Math.round(s.cpl), roi_pct: c.spent ? r1(s.roi * 100) : null,
      };
    });
    const spent = rows.reduce((a, r) => a + r.spent, 0), revenue = rows.reduce((a, r) => a + r.revenue, 0), nLeads = rows.reduce((a, r) => a + r.leads, 0);
    return {
      found: true, scope: label, currency: 'VND',
      campaigns: rows.slice(0, 20), ...(rows.length > 20 ? { more: rows.length - 20 } : {}),
      total: { budget: rows.reduce((a, r) => a + r.budget, 0), spent, leads: nLeads, won: rows.reduce((a, r) => a + r.won, 0), revenue, cpl: nLeads ? Math.round(spent / nLeads) : 0, roi_pct: spent ? r1(((revenue - spent) / spent) * 100) : null },
      method: 'Lead: nguồn thuộc kênh của chiến dịch, nhận trong thời gian chạy + 30 ngày; doanh thu = lead đã chốt (giá trị chốt hoặc BOQ) + đơn xưởng đã ký từ lead đó + doanh thu nhập tay',
      ...(sc.leadScope !== 'ALL' ? { note: 'Số lead và doanh thu chỉ tính trên lead trong phạm vi tài khoản này được xem (giống màn hình Marketing)' } : {}),
    };
  },
};
