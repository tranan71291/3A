'use client';

import { useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Pencil, Trash2, Upload } from 'lucide-react';
import { removeWithUndo } from '../../app/context';
import { BulkBar, Fab, MobileRow, Pagination, RowMenu, usePaged, useSelection } from '../../components/controls';
import { ConfirmDialog } from '../../components/crud';
import { ChipFilter, FilterBar, stMatch, useInRange } from '../../components/filters';
import { ImportModal } from '../../components/import-csv';
import { CustLk, Lk } from '../../components/entity-link';
import { Chip, EmptyState, Panel, Table, useSort, useSticky } from '../../components/ui';
import { scoreLead } from '../../lib/business';
import { boqIsEstimate, boqTotal, btnGhost, btnSm, compact, digits, findByTax, inputBase, inputCls, LEAD_STATUS, leadDate, lListCols, LOST_REASON, nextCode, todayISO, REGION_LABEL, rowCls, SEGMENT_LABEL, segName, SOURCE_LABEL, tdCls, tdFirst, tdLast, useApp } from '../../lib/core';
import { downloadCsv, matchEnum } from '../../lib/csv';
import type { ConfirmState, ImportSpec, LBlockCfg, Lead, LeadForm, LeadStatus, Source } from '../../lib/types';
import { cn } from '../../lib/utils';
import { formToLead, LeadFormModal, validateLead } from './lead-form';
import { cfText, EntityListPage, useEntityCf } from '../page-builder';

// =====================================================================
//  DATA MKT — danh sách lead, thêm mới, nhập từ CSV
// =====================================================================

/** v55.3: trang Data MKT theo bố cục 3A phát hành ("Danh sách lead"), chưa phát hành thì giao diện gốc */
export function DataMktLayoutPage() {
  return <EntityListPage page="lead-list" render={(cfg) => <DataMktPage cfg={cfg} />} />;
}

export function DataMktPage({ cfg }: { cfg?: LBlockCfg } = {}) {
  // v55.3: cột trường tùy chỉnh lead (theo khối Danh sách bản ghi; chưa có bố cục thì theo cờ "Danh sách")
  const cfCols = lListCols(useEntityCf('lead'), cfg);
  const { leads: allLeads, myLeads: leads, setLeads, customers, notify, presetQuery, canDo, userName, dept, openWin, testFree, audit } = useApp();
  const [q, setQ] = useSticky('DataMktPage.q', presetQuery, !!presetQuery);
  const [status, setStatus] = useState<string>('ALL');
  const [statusM, setStatusM] = useState<LeadStatus[]>([]);
  const [src, setSrc] = useState<'ALL' | Source>('ALL');
  const inR = useInRange();
  const [dp, setDp] = useState('ALL');
  const [modal, setModal] = useState<'add' | 'import' | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const canEdit = canDo('lead.create');

  const list = leads.filter((l) => {
    const t = q.trim().toLowerCase();
    const hit = !t || [l.company, l.code, l.taxCode ?? '', l.contact, l.phone].some((v) => v.toLowerCase().includes(t));
    return hit && stMatch(status as LeadStatus | 'ALL', statusM, (s) => l.status === s) && (src === 'ALL' || l.source === src) && (dp === 'ALL' || l.dept === dp) && ((l.status !== 'WON' && l.status !== 'LOST') || inR(leadDate(l)));
  });

  const srt = useSort('DataMkt40b', list, { 1: (l) => l.code, 2: (l) => l.company, 8: (l) => l.boqValue, 9: (l) => l.score ?? scoreLead(l, customers), 10: (l) => l.status });
  const paged = usePaged(srt.rows, 12);
  const sel = useSelection(list.map((l) => l.id));
  const { routeLeads, routableDepts } = useApp();

  const importSpec: ImportSpec<LeadForm> = {
    title: 'Nhập lead từ file CSV',
    templateName: 'mau_nhap_lead.csv',
    headers: ['ten_cong_ty', 'nguoi_lien_he', 'so_dien_thoai', 'mst', 'email', 'phan_khuc', 'khu_vuc', 'nguon', 'gia_tri_uoc_tinh', 'nhu_cau'],
    sample: ['Công ty CP Cơ điện ABC', 'Nguyễn Văn A', '0903123456', '0312345678', 'a.nv@abc.vn', 'Tổng thầu / Nhà thầu M&E', 'Miền Nam', 'Google Ads', '1500000000', 'Đầu cáp co nguội 24kV cho trạm biến áp'],
    parseRow: (r) => {
      const segment = r.phan_khuc ? matchEnum(r.phan_khuc, SEGMENT_LABEL) : 'OTHER';
      if (!segment) return { ok: false, error: `Phân khúc "${r.phan_khuc}" không hợp lệ` };
      const source = r.nguon ? matchEnum(r.nguon, SOURCE_LABEL) : 'WEBSITE_FORM';
      if (!source) return { ok: false, error: `Nguồn "${r.nguon}" không hợp lệ` };
      const region = matchEnum(r.khu_vuc || 'Miền Nam', REGION_LABEL) ?? (/b[aắ]c/i.test(r.khu_vuc) ? 'NORTH' : /nam/i.test(r.khu_vuc) ? 'SOUTH' : undefined);
      if (!region) return { ok: false, error: `Khu vực "${r.khu_vuc}" không hợp lệ (Miền Bắc / Miền Nam)` };
      const form: LeadForm = { company: r.ten_cong_ty, contact: r.nguoi_lien_he, phone: r.so_dien_thoai, taxCode: r.mst, email: r.email, segment, source, region, province: '', boqValue: digits(r.gia_tri_uoc_tinh), boqNote: r.nhu_cau, attachments: [] };
      const e = validateLead(form, allLeads);
      const first = Object.values(e)[0];
      return first ? { ok: false, error: first } : { ok: true, item: form };
    },
    onImport: (items) => {
      const seen = new Set<string>();
      const codes = allLeads.map((l) => l.code);
      const created: Lead[] = [];
      for (const f of items) {
        if (f.taxCode && seen.has(f.taxCode)) continue; // trùng MST trong cùng file
        if (f.taxCode) seen.add(f.taxCode);
        const code = nextCode(codes, `LD-${todayISO().slice(0, 4)}-`, 4);
        codes.push(code);
        created.push(formToLead(f, code));
      }
      setLeads((p) => [...created, ...p]);
      notify(`Đã nhập ${created.length} lead vào hộp chờ phân bổ`, 'teal');
    },
  };

  const exportCsv = () =>
    downloadCsv('danh_sach_lead.csv', [
      ['ma', 'cong_ty', 'nguoi_lien_he', 'so_dien_thoai', 'mst', 'phan_khuc', 'nguon', 'gia_tri_boq', 'diem', 'trang_thai', 'phong_ban', 'phu_trach'],
      ...list.map((l) => [l.code, l.company, l.contact, l.phone, l.taxCode ?? '', segName(l.segment), SOURCE_LABEL[l.source], boqTotal(l), l.score ?? scoreLead(l, customers), LEAD_STATUS[l.status].label, dept(l.dept)?.short ?? '', userName(l.assignee)]),
    ]);

  return (
    <div className="space-y-5">
      <FilterBar
        q={q} onQ={setQ} placeholder="Tìm MST, tên khách, mã lead, SĐT"
        dept={dp} onDept={setDp} status={status} onStatus={setStatus} extraActive={src !== 'ALL' ? 1 : 0}
        statusOptions={(Object.keys(LEAD_STATUS) as LeadStatus[]).map((s) => ({ value: s, label: LEAD_STATUS[s].label }))}
        chips={<ChipFilter total={leads.length} value={status as LeadStatus | 'ALL'} onChange={(v) => setStatus(v)} multi={statusM} onMulti={setStatusM} options={(Object.keys(LEAD_STATUS) as LeadStatus[]).map((x) => ({ value: x, label: LEAD_STATUS[x].label, short: LEAD_STATUS[x].short, count: leads.filter((l) => l.status === x).length })).filter((o) => o.count > 0)} />}
        actions={<RowMenu text="Nhập / xuất" icon={FileSpreadsheet} items={[{ label: 'Xuất CSV', icon: Download, onClick: exportCsv }, { label: 'Nhập từ file', icon: Upload, onClick: () => setModal('import'), disabled: !canEdit }]} />}
      >
        <select className={cn(inputCls, 'w-full border-[rgb(var(--line))] bg-[rgb(var(--bg))] py-2 sm:w-auto')} value={src} onChange={(e) => setSrc(e.target.value as 'ALL' | Source)} aria-label="Lọc nguồn">
          <option value="ALL">Mọi nguồn</option>
          {(Object.keys(SOURCE_LABEL) as Source[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
        </select>
      </FilterBar>

      <BulkBar count={sel.ids.length} onClear={sel.clear}>
        <select className={cn(inputBase, 'w-auto py-1 text-xs')} disabled={!canDo('lead.route')} value="" onChange={(e) => { if (!e.target.value) return; const ids = allLeads.filter((l) => sel.has(l.id) && ['NEW', 'NURTURE', 'ROUTED'].includes(l.status)).map((l) => l.id); routeLeads(ids, e.target.value); sel.clear(); }} aria-label="Phân về phòng">
          <option value="">Phân về phòng…</option>
          {routableDepts.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
        </select>
        <button className={cn(btnGhost, btnSm, 'hover:text-[rgb(var(--danger-fg))]')} hidden={!canEdit} onClick={() => {
          const ok = allLeads.filter((l) => sel.has(l.id) && l.status !== 'WON');
          setConfirm({ title: 'Xóa lead đã chọn', message: <>Xóa {ok.length} lead đã chọn? Lead đã chốt đơn được giữ lại.</>, blocked: ok.length ? undefined : 'Các lead đã chọn đều đã chốt đơn.', onConfirm: () => { setLeads((p) => p.filter((l) => !ok.some((x) => x.id === l.id))); sel.clear(); notify(`Đã xóa ${ok.length} lead`, 'orange'); } });
        }}><Trash2 className="h-3.5 w-3.5" aria-hidden />Xóa</button>
      </BulkBar>

      <Panel>
        <div className="space-y-2 md:hidden">
          {paged.slice.map((l) => (
            <MobileRow key={l.id} avatar={l.company} title={l.company} sub={`${l.code}, ${l.phone}, ${l.province ?? REGION_LABEL[l.region]}`}
              badge={<Chip tone={(l.score ?? scoreLead(l, customers)) >= 80 ? 'red' : 'orange'}>{l.score ?? scoreLead(l, customers)}</Chip>}
              value={boqTotal(l) ? compact(boqTotal(l)) : '—'} status={<Chip tone={LEAD_STATUS[l.status].tone}>{LEAD_STATUS[l.status].label}</Chip>}
              menu={<RowMenu items={[{ label: 'Sửa lead', icon: Pencil, onClick: () => setEditId(l.id), disabled: !canEdit }, ...(l.status === 'QUOTED' ? [{ label: 'Chốt đơn', icon: CheckCircle2, onClick: () => openWin(l.id), disabled: !canDo('project.update') }] : [])]} />} />
          ))}
        </div>
        <div className="hidden md:block">
        <Table stt={Math.max(0, paged.from - 1)} head={[<input key="all" type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={sel.allOn} onChange={sel.toggleAll} aria-label="Chọn tất cả" />, 'Mã', 'Công ty', 'Liên hệ', 'Điện thoại', 'MST', 'Nhóm khách', 'Nguồn', <span key="v" className="block text-right">Giá trị</span>, <span key="s" className="block text-right">Điểm</span>, 'Trạng thái', 'Phụ trách', ...cfCols.map((d) => d.label), '']} minW={1080 + cfCols.length * 140} sort={srt.th}>
          {paged.slice.map((l) => {
            const score = l.score ?? scoreLead(l, customers);
            const v = boqTotal(l);
            return (
              <tr key={l.id} className={rowCls}>
                <td className={cn(tdFirst, 'w-10')}><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={sel.has(l.id)} onChange={() => sel.toggle(l.id)} aria-label={`Chọn ${l.code}`} /></td>
                <td className={tdCls} title={`Nhận ${l.receivedDaysAgo === 0 ? 'hôm nay' : `${l.receivedDaysAgo} ngày trước`}`}><Lk kind="lead" id={l.id} className="code-chip">{l.code}</Lk></td>
                <td className={tdCls}><CustLk id={l.customerId} name={l.company} className="font-medium" /></td>
                <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}><span className="block max-w-[160px] truncate">{l.contact || '—'}</span></td>
                <td className={cn(tdCls, 'tabular-nums text-[rgb(var(--fg2))]')}>{l.phone || '—'}</td>
                <td className={cn(tdCls, 'tabular-nums')} title={findByTax(customers, l.taxCode) ? 'Khách hiện hữu' : undefined}>{l.taxCode ? <span className={findByTax(customers, l.taxCode) ? 'text-[rgb(var(--success-fg))]' : ''}>{l.taxCode}</span> : <span className="text-[rgb(var(--faint))]">—</span>}</td>
                <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')}><span className="block max-w-[170px] truncate">{segName(l.segment)}</span></td>
                <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')} title={REGION_LABEL[l.region]}>{SOURCE_LABEL[l.source]}</td>
                <td className={cn(tdCls, 'text-right tabular-nums')} title={v ? (boqIsEstimate(l) ? 'Ước tính' : 'Theo BOQ') : undefined}>{v ? compact(v) : '—'}</td>
                <td className={cn(tdCls, 'text-right tabular-nums', score >= 80 ? 'font-medium text-[rgb(var(--fg))]' : 'text-[rgb(var(--muted))]')}>{score}</td>
                <td className={tdCls} title={l.status === 'LOST' && l.lostReason ? LOST_REASON[l.lostReason] : l.getflySync?.status === 'SYNCED' ? `Getfly ${l.getflySync.orderCode}` : undefined}><Chip tone={LEAD_STATUS[l.status].tone}>{LEAD_STATUS[l.status].label}</Chip></td>
                <td className={cn(tdCls, 'text-[rgb(var(--fg2))]')} title={l.dept ? dept(l.dept)?.short : 'Chưa phân bổ'}><span className="block max-w-[150px] truncate">{l.assignee ? userName(l.assignee) : l.dept ? dept(l.dept)?.short : <span className="text-[rgb(var(--faint))]">Chưa phân bổ</span>}</span></td>
                {cfCols.map((d) => { const tx = cfText(d, l.cf?.[d.key], userName); return <td key={d.id} className={cn(tdCls, (d.type === 'money' || d.type === 'number') && 'text-right tabular-nums')} data-cf={d.key}><span className="block max-w-[180px] truncate" title={tx}>{tx || <span className="text-[rgb(var(--faint))]">—</span>}</span></td>; })}
                <td className={cn(tdLast, 'whitespace-nowrap text-right')}>
                  <RowMenu label={`Thao tác ${l.code}`} items={[
                    ...(l.status === 'QUOTED' ? [{ label: 'Chốt đơn', icon: CheckCircle2, disabled: !canDo('project.update'), onClick: () => openWin(l.id) }] : []),
                    { label: 'Sửa', icon: Pencil, disabled: !canEdit, onClick: () => setEditId(l.id) },
                    // v70 Chế độ thử nghiệm: Giám đốc xóa cả lead đã chốt (khách hàng, đơn đã tạo giữ nguyên)
                    { label: testFree && (l.status === 'WON' || !canEdit) ? 'Xóa (thử)' : 'Xóa', icon: Trash2, danger: true, disabled: !canEdit && !testFree, onClick: () => setConfirm({
                      title: testFree && (l.status === 'WON' || !canEdit) ? 'Xóa (thử nghiệm)' : 'Xóa lead',
                      message: <>Xóa lead <b>{l.code}</b> {l.company}?</>,
                      blocked: l.status === 'WON' && !testFree ? 'Lead đã chốt đơn' : undefined,
                      onConfirm: () => { if (testFree && (l.status === 'WON' || !canEdit)) audit('TEST_DELETE', `Xóa (thử nghiệm) lead ${l.code} · ${l.status}`, 'WARN'); removeWithUndo(setLeads, l, notify, `Đã xóa lead ${l.code}`); },
                    }) },
                  ]} />
                </td>
              </tr>
            );
          })}
        </Table>
        </div>
        {!list.length && <EmptyState text={<>Không có lead khớp bộ lọc.</>} art="search" />}
        <Pagination paged={paged} unit="lead" />
      </Panel>
      {canEdit && <Fab label="Thêm lead" onClick={() => setModal('add')} />}

      {modal === 'add' && <LeadFormModal onClose={() => setModal(null)} />}
      {editId && <LeadFormModal id={editId} onClose={() => setEditId(null)} />}
      {confirm && <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />}
      {modal === 'import' && <ImportModal spec={importSpec} onClose={() => setModal(null)} />}
    </div>
  );
}

