import { MKT_CH, TASK_STATUS, taskStatusOf, WRITER } from '../../../../crm/lib/domain/marketing';
import type { Campaign, MktContent, MktTask, TaskStatus, User } from '../../../../crm/lib/types';
import { appViewer } from '../../core/app-perms';
import { fold, listRecords, vnDate } from '../../core/records';
import type { SkillTool } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * get_content_tasks — v65: nhiệm vụ nội dung ĐÚNG như Lịch kế hoạch của Marketing Hub (CampaignCalendar).
 * Trạng thái thực tế tính bằng taskStatusOf() (src/crm/lib/domain/marketing.ts) — cùng hàm app dùng: suy từ nội dung AI
 * đã sinh (đang chờ AI, AI xong / chờ duyệt, đã duyệt, đã đăng), không lấy trạng thái lưu sẵn trên nhiệm vụ.
 * Mặc định: việc của hôm nay; lọc theo trạng thái mà không nêu ngày thì lấy cả tháng hiện tại.
 * Ai được xem: người xem được phân hệ Marketing (app hiện lịch chung cho cả phòng). Chỉ đọc.
 */
const nn = <T>(r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)) as T;

export const getContentTasks: SkillTool<{ status?: string; assignee_id?: string; date?: string; month?: string }> = {
  name: 'get_content_tasks', ...TOOL_SCHEMAS.get_content_tasks,
  timeoutMs: 15_000,
  async handler({ status, assignee_id, date, month }, rt) {
    const { db, ctx, signal } = rt;
    const v = await appViewer(db, ctx, signal);
    if (v.me && !v.me.active) return { found: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
    if (!v.canSee('marketing')) return { found: false, error: 'forbidden', message: 'Tài khoản không được xem phân hệ Marketing (bảng Phân quyền)' };
    if (status && !(status in TASK_STATUS)) return { found: false, error: 'bad_status', message: `Trạng thái không hợp lệ: ${status}` };
    const today = vnDate(ctx.now);
    // Khoảng ngày: ngày cụ thể > tháng > (có lọc trạng thái: cả tháng này) > hôm nay
    const day = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
    const ym = month && /^\d{4}-\d{2}$/.test(month) ? month : undefined;
    const prefix = day ?? ym ?? (status ? today.slice(0, 7) : today);
    const label = day ? `ngày ${day.split('-').reverse().join('/')}` : ym || status ? `tháng ${prefix.slice(5, 7)}/${prefix.slice(0, 4)}` : 'hôm nay';

    const [users, tasks, campaigns] = await Promise.all([
      listRecords<User>(db, ctx.tenant, 'users', { signal, columns: 'id, name:data->>name, email:data->>email' }),
      listRecords<MktTask>(db, ctx.tenant, 'mktTasks', { signal, max: 20_000, filter: (q) => q.like('data->>date', `${prefix}%`) }),
      listRecords<Campaign>(db, ctx.tenant, 'campaigns', { signal, max: 5000, columns: 'id, code:data->>code, name:data->>name' }),
    ]);
    // Người phụ trách: mã nhân sự, họ tên hoặc email
    let owner: User | undefined;
    if (assignee_id?.trim()) {
      const k = fold(assignee_id);
      const hits = users.filter((u) => u.id === assignee_id.trim() || fold(u.name ?? '') === k || (u.email ?? '').toLowerCase() === assignee_id.trim().toLowerCase());
      if (hits.length > 1) return { found: false, error: 'ambiguous', message: 'Có nhiều nhân sự trùng tên, hỏi lại người dùng', candidates: hits.map((u) => ({ id: u.id, name: u.name })) };
      if (!hits.length) return { found: false, error: 'not_found', message: `Không tìm thấy nhân sự "${assignee_id}"` };
      owner = hits[0];
    }
    const inRange = tasks.filter((t) => (t.date ?? '').startsWith(prefix) && (!owner || t.ownerId === owner.id));
    const contentIds = [...new Set(inRange.map((t) => t.contentId).filter((x): x is string => !!x))];
    const contents: MktContent[] = [];
    for (let i = 0; i < contentIds.length; i += 150) {
      const part = contentIds.slice(i, i + 150);
      contents.push(...(await listRecords<Record<string, unknown>>(db, ctx.tenant, 'contents', { signal, columns: 'id, title:data->>title, status:data->>status, aiJob:data->aiJob', filter: (q) => q.in('id', part) })).map((c) => nn<MktContent>(c)));
    }
    const name = (id?: string) => users.find((u) => u.id === id)?.name ?? '';
    const rows = inRange.map((t) => ({ t, st: taskStatusOf(t, contents) as TaskStatus }))
      .filter((r) => !status || r.st === status)
      .sort((a, b) => a.t.date.localeCompare(b.t.date));
    const counts: Record<string, number> = {};
    for (const r of inRange.map((t) => taskStatusOf(t, contents))) counts[TASK_STATUS[r].label] = (counts[TASK_STATUS[r].label] ?? 0) + 1;
    return {
      found: true, range: label, ...(owner ? { assignee: owner.name } : {}), ...(status ? { status: TASK_STATUS[status as TaskStatus].label } : {}),
      total: rows.length, by_status: counts,
      tasks: rows.slice(0, 40).map(({ t, st }) => {
        const c = contents.find((x) => x.id === t.contentId);
        const camp = campaigns.find((x) => x.id === t.campaignId);
        return {
          date: t.date, title: t.title || c?.title || '(chưa đặt tên)', channel: MKT_CH[t.channel]?.label ?? t.channel,
          type: WRITER[t.contentType as keyof typeof WRITER]?.label ?? t.contentType, status: TASK_STATUS[st].label,
          ...(t.ownerId ? { owner: name(t.ownerId) || t.ownerId } : {}), ...(camp ? { campaign: `${camp.code}: ${camp.name}` } : {}),
          ...(c?.aiJob?.status === 'FAILED' ? { note: 'AI soạn lỗi, cần giao lại' } : {}),
        };
      }),
      ...(rows.length > 40 ? { more: rows.length - 40 } : {}),
    };
  },
};
