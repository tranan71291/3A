/**
 * v63: hằng số lưu trữ dùng chung cho app (trình duyệt) và máy chủ (Trợ lý AI).
 * Tệp này KHÔNG có 'use client' và không import gì từ src/crm/lib/*.tsx (các tệp đó đều là module phía client),
 * để route máy chủ nhập được. core.tsx xuất lại nguyên các tên này, nên chỗ gọi cũ không phải sửa.
 * Nội dung chuyển nguyên văn từ core.tsx (v61), không đổi giá trị.
 */

/** Nhóm dữ liệu lưu theo từng bản ghi (khóa = trường định danh); nhóm khác lưu nguyên khối */
export const KEYED_COLLS: Record<string, string> = {
  leads: 'id', customers: 'id', users: 'id', activities: 'id', programs: 'id', claims: 'id', quotes: 'id', pos: 'id', reservations: 'id', moves: 'id',
  genDocs: 'id', comments: 'id', contentVersions: 'id', mktImages: 'id', channels: 'id', posts: 'id', warehouses: 'id', stockVouchers: 'id', zaloConvs: 'id', zaloMsgs: 'id', campaigns: 'id', contents: 'id', banners: 'id', audiences: 'id', automations: 'id', autoRuns: 'id', kb: 'id', mktTasks: 'id', briefs: 'id', draftProducts: 'id', socialPosts: 'id', kpiTargets: 'id', getflyOrders: 'orderCode', notices: 'id', docs: 'id', approvalLogs: 'id', auditLogs: 'id', workOrders: 'id', installJobs: 'id', jobs: 'id',
  receipts: 'id', stockItems: 'id', stockMoves: 'id', cashEntries: 'id', priceItems: 'id', docTemplates: 'id', skus: 'sku', mktItems: 'id',
  // nền tảng 3A
  tenants: 'id', logs: 'id', layouts: 'id', layoutAssigns: 'id', customFields: 'id', industryProfiles: 'id',
  // v55.1: đơn bán mỗi đơn 1 dòng (trước đây cả mảng nằm trong 1 dòng '$'); tùy chọn cá nhân mỗi người 1 dòng
  salesOrders: 'id', userPrefs: 'id',
  // v56: tài nguyên doanh nghiệp (đội thợ, xe, phòng chụp…)
  resources: 'id',
  // v58: yêu cầu xuất hóa đơn, bút toán đã ghi sổ (mỗi bản ghi 1 dòng; bút toán chỉ thêm, không sửa đè — trigger journal_guard)
  invoiceRequests: 'id', journalEntries: 'id',
};

/**
 * v55.1: nhóm dữ liệu từng lưu nguyên khối (1 dòng coll '$') nay lưu theo từng bản ghi.
 * Khi tải: gộp dòng cũ với các dòng mới theo khóa (dòng mới thắng), giữ dòng cũ trong base để lần gửi sau
 * tự đánh dấu xóa nó — chuyển đổi chạy lại được, dừng giữa chừng không mất bản ghi.
 */
export const LEGACY_WHOLE = ['salesOrders'];

export const WHOLE = '$';

export const META = '$meta';
