import { fmtDTVN } from '../../../../crm/lib/domain/format';
import { INSTALL_VIEW, installView } from '../../../../crm/lib/domain/workshop';
import type { Customer, InstallJob, Job, Receipt, User, WorkOrder } from '../../../../crm/lib/types';
import { appViewer } from '../../core/app-perms';
import { listRecords, vnDate } from '../../core/records';
import type { SkillTool } from '../../core/types';
import { TOOL_SCHEMAS } from '../../tools/schema';

/**
 * get_installation_schedule — v65: lịch lắp đặt / nghiệm thu ĐÚNG như màn Lắp đặt của app (InstallModule):
 * trạng thái = installView() (src/crm/lib/domain/workshop.ts: đã hẹn, đang lắp, đã nghiệm thu chờ thu tiền, hoàn tất),
 * kèm danh sách lệnh sản xuất đã xong nhưng chưa hẹn lắp ("Chờ hẹn lắp").
 * Khoảng ngày theo giờ Việt Nam, mặc định tuần này (thứ 2 – chủ nhật). Lịch giao với khoảng ngày thì được lấy.
 * Phạm vi giống app: người xem được phân hệ Lắp đặt thấy toàn bộ lịch của xưởng. Chỉ đọc.
 */
const nn = <T>(r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)) as T;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export const getInstallationSchedule: SkillTool<{ start_date?: string; end_date?: string }> = {
  name: 'get_installation_schedule', ...TOOL_SCHEMAS.get_installation_schedule,
  timeoutMs: 15_000,
  async handler({ start_date, end_date }, rt) {
    const { db, ctx, signal } = rt;
    const v = await appViewer(db, ctx, signal);
    if (v.me && !v.me.active) return { found: false, error: 'inactive', message: 'Tài khoản đang bị khóa trong app' };
    if (!v.canSee('install')) return { found: false, error: 'forbidden', message: 'Tài khoản không được xem phân hệ Lắp đặt (bảng Phân quyền)' };
    const today = vnDate(ctx.now);
    const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = thứ 2
    const okDate = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
    const from = okDate(start_date) ? start_date! : addDays(today, -dow);
    const to = okDate(end_date) ? end_date! : okDate(start_date) ? start_date! : addDays(from, 6);
    if (to < from) return { found: false, error: 'bad_range', message: 'Ngày kết thúc trước ngày bắt đầu' };
    if (daysSpan(from, to) > 92) return { found: false, error: 'range_too_long', message: 'Khoảng ngày tối đa 3 tháng' };
    const t = ctx.tenant;

    // Lịch giao với [from, to]: bắt đầu trước hết ngày `to` và kết thúc từ ngày `from` (chuỗi giờ Việt Nam YYYY-MM-DDTHH:mm)
    const [installs, users, doneWos] = await Promise.all([
      listRecords<InstallJob>(db, t, 'installJobs', { signal, max: 5000, filter: (q) => q.lte('data->>from', `${to}T23:59`).gte('data->>to', from) }),
      listRecords<User>(db, t, 'users', { signal, columns: 'id, name:data->>name, phone:data->>phone' }),
      listRecords<WorkOrder>(db, t, 'workOrders', { signal, max: 5000, filter: (q) => q.eq('data->>stage', 'DONE') }),
    ]);
    // Lệnh xong nhưng chưa có lịch lắp (giống dòng "Chờ hẹn lắp" của app)
    const allInstallWo = await listRecords<Record<string, unknown>>(db, t, 'installJobs', { signal, max: 20_000, columns: 'id, workOrderId:data->>workOrderId' });
    const waiting = doneWos.filter((w) => w.jobId && !allInstallWo.some((i) => i.workOrderId === w.id));
    const jobIds = [...new Set([...installs.map((i) => i.jobId), ...waiting.map((w) => w.jobId)].filter((x): x is string => !!x))];
    const [jobsRaw, receipts] = await Promise.all([
      jobIds.length ? listRecords<Record<string, unknown>>(db, t, 'jobs', { signal, columns: 'id, code:data->>code, title:data->>title, customerId:data->>customerId, siteContact:data->>siteContact, sitePhone:data->>sitePhone, siteAddress:data->>siteAddress, contractValue:data->contractValue', filter: (q) => q.in('id', jobIds.slice(0, 300)) }) : Promise.resolve([]),
      jobIds.length ? listRecords<Receipt>(db, t, 'receipts', { signal, max: 5000, filter: (q) => q.in('data->>jobId', jobIds.slice(0, 300)) }) : Promise.resolve([] as Receipt[]),
    ]);
    const jobs = jobsRaw.map((j) => nn<Job>(j));
    const custIds = [...new Set(jobs.map((j) => j.customerId).filter(Boolean))];
    const customers = custIds.length ? (await listRecords<Record<string, unknown>>(db, t, 'customers', { signal, columns: 'id, name:data->>name', filter: (q) => q.in('id', custIds.slice(0, 300)) })).map((c) => nn<Customer>(c)) : [];
    const name = (id?: string) => users.find((u) => u.id === id)?.name ?? '';
    const custOf = (j?: Job) => (j ? j.siteContact || customers.find((c) => c.id === j.customerId)?.name || '—' : '—');

    const rows = installs.sort((a, b) => a.from.localeCompare(b.from)).map((i) => {
      const job = jobs.find((j) => j.id === i.jobId);
      const view = installView(i, job, receipts);
      return {
        code: i.code, title: i.title, ...(job ? { order: job.code } : {}), customer: custOf(job), address: i.address || job?.siteAddress || '',
        from: fmtDTVN(i.from), to: fmtDTVN(i.to), status: INSTALL_VIEW[view].label,
        ...(i.leaderId ? { leader: name(i.leaderId) } : {}), team: (i.team ?? []).map(name).filter(Boolean),
        open_defects: (i.defects ?? []).filter((d) => !d.fixed).map((d) => d.text),
        ...(i.acceptance ? { accepted_at: fmtDTVN(i.acceptance.at), acceptance: i.acceptance.result === 'PASS' ? 'Đạt' : 'Đạt, có ghi chú' } : {}),
      };
    });
    const label = from === to ? `ngày ${from.split('-').reverse().join('/')}` : `${from.split('-').reverse().join('/')} – ${to.split('-').reverse().join('/')}`;
    return {
      found: rows.length > 0 || waiting.length > 0, range: label, total: rows.length,
      schedule: rows.slice(0, 40), ...(rows.length > 40 ? { more: rows.length - 40 } : {}),
      waiting_to_schedule: { count: waiting.length, orders: waiting.slice(0, 10).map((w) => { const j = jobs.find((x) => x.id === w.jobId); return { work_order: w.code, order: j?.code, customer: custOf(j) }; }) },
    };
  },
};

function daysSpan(a: string, b: string) { return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5); }
