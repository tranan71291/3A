/**
 * v64: quyền thao tác mặc định theo vai trò, dùng chung cho app (trình duyệt) và máy chủ (Trợ lý AI).
 * Tệp này KHÔNG có 'use client' và chỉ nhập kiểu từ ../types. core.tsx dùng đúng đối tượng này cho INITIAL_PERMS.actions
 * (nội dung chuyển nguyên văn từ core.tsx v63, không đổi vai trò nào).
 */
import type { Module, Perms } from '../types';

export const INITIAL_PERM_ACTIONS: Perms['actions'] = {
    'lead.create': ['BOD', 'MKT_LEAD'],
    'lead.route': ['BOD', 'MKT_LEAD'],
    'lead.assign': ['BOD', 'DEPT_HEAD'],
    'lead.accept': ['BOD', 'DEPT_HEAD', 'SALES_REP'],
    'customer.edit': ['BOD', 'MKT_LEAD', 'DEPT_HEAD'],
    'docs.manage': ['BOD', 'MKT_LEAD'],
    // v72: Sales (kể cả Trưởng phòng kinh doanh) không lập đề xuất tài trợ; Marketing lập chương trình và gắn khách hàng hưởng lợi
    'program.create': ['BOD', 'MKT_LEAD'],
    'program.approveInternal': ['BOD', 'DEPT_HEAD'],
    'program.vendorDecision': ['BOD', 'MKT_LEAD'],
    'claim.uploadPop': ['BOD', 'MKT_LEAD', 'DEPT_HEAD', 'SALES_REP'],
    'claim.verify': ['BOD', 'MKT_LEAD', 'ACCOUNTANT'],
    'claim.submit': ['BOD', 'MKT_LEAD'],
    'claim.accounting': ['BOD', 'ACCOUNTANT'],
    'project.update': ['BOD', 'DEPT_HEAD', 'SALES_REP'],
    'price.request': ['BOD', 'DEPT_HEAD', 'SALES_REP'],
    'price.decide': ['BOD', 'MKT_LEAD'],
    'settings.edit': ['BOD'],
    'feed.moderate': ['BOD', 'MKT_LEAD'],
    'feed.poll': ['BOD', 'MKT_LEAD', 'DEPT_HEAD'],
    'stock.voucher': ['BOD', 'DEPT_HEAD', 'SALES_REP', 'ACCOUNTANT'],
    'stock.approve': ['BOD', 'ACCOUNTANT'],
    'zalo.reply': ['BOD', 'MKT_LEAD', 'DEPT_HEAD', 'SALES_REP'],
    'zalo.assign': ['BOD', 'MKT_LEAD', 'DEPT_HEAD'],
    'mkt.manage': ['BOD', 'MKT_LEAD'],
    'acct.view': ['BOD', 'ACCOUNTANT'],
    'acct.post': ['BOD', 'ACCOUNTANT'],
    'mdf.margin': ['BOD', 'ACCOUNTANT'],
    'po.manage': ['BOD', 'DEPT_HEAD', 'ACCOUNTANT'],
    // v66: ai cũng đề xuất mua hàng được; Phòng Mua = po.manage (máy chủ supabase-v66.sql has_perm dùng cùng mặc định)
    'po.request': ['BOD', 'MKT_LEAD', 'DEPT_HEAD', 'SALES_REP', 'ACCOUNTANT'],
    // v67: tạo / xác nhận / hủy lệnh chuyển đổi; bước Hoàn thành do Thủ kho (stock.approve hoặc thủ kho kho tổng) — supabase-v67.sql dùng cùng mặc định
    'conversion.manage': ['BOD', 'DEPT_HEAD', 'SALES_REP', 'ACCOUNTANT'],
    'stock.deliver': ['BOD', 'DEPT_HEAD', 'ACCOUNTANT'],
    'stock.release': ['BOD', 'DEPT_HEAD'],
    'price.viewCost': ['BOD', 'DEPT_HEAD'],
    'contract.approve': ['BOD', 'DEPT_HEAD'],
    'template.manage': ['BOD', 'MKT_LEAD'],
    'activity.approve': ['BOD', 'DEPT_HEAD'],
    'quote.approve': ['BOD', 'DEPT_HEAD'],
    'production.manage': ['BOD', 'DEPT_HEAD'],
    'install.manage': ['BOD', 'DEPT_HEAD', 'SALES_REP'],
    'data.backup': ['BOD'],
    'security.manage': ['BOD'],
    'job.manage': ['BOD', 'DEPT_HEAD', 'SALES_REP'],
    'receipt.confirm': ['BOD', 'ACCOUNTANT'],
    'priceList.manage': ['BOD', 'DEPT_HEAD'],
    'stock.manage': ['BOD', 'DEPT_HEAD', 'ACCOUNTANT'],
    'cash.manage': ['BOD', 'ACCOUNTANT'],
    'sale.create': ['BOD', 'DEPT_HEAD', 'SALES_REP', 'ACCOUNTANT'],
    'sale.approve': ['BOD', 'DEPT_HEAD', 'SALES_REP'],
    'sale.viewAll': ['BOD', 'ACCOUNTANT'],
    'customer.delete': ['BOD', 'MKT_LEAD', 'DEPT_HEAD'],
    'customer.viewAll': ['BOD', 'MKT_LEAD'],
    'lead.viewAll': ['BOD', 'MKT_LEAD'],
    'job.delete': ['BOD'],
    'production.delete': ['BOD'],
    'install.delete': ['BOD'],
    'sale.manage': ['BOD', 'DEPT_HEAD'],
    'sale.info': ['BOD', 'DEPT_HEAD', 'ACCOUNTANT'],
    'sale.delete': ['BOD'],
    'sale.docs': ['BOD', 'ACCOUNTANT'],
};

/** v64: danh sách phân hệ + quyền xem phân hệ mặc định theo vai trò (chuyển nguyên văn từ core.tsx v63) */
export const MODULES: Module[] = ['home', 'overview', 'tasks', 'sales', 'leads', 'customers', 'projects', 'products', 'warehouse', 'supply', 'claims', 'jobs', 'production', 'install', 'inventory', 'cashbook', 'accounting', 'staff', 'docs', 'reports', 'settings', 'messages', 'contacts', 'zalo', 'marketing', 'mktbudget'];

export const allModules = (v: boolean) => Object.fromEntries(MODULES.map((m) => [m, v])) as Record<Module, boolean>;

export const INITIAL_PERM_MODULES: Perms['modules'] = {
    BOD: allModules(true),
    MKT_LEAD: { ...allModules(true), cashbook: false, inventory: false, warehouse: false, sales: false, accounting: false },
    DEPT_HEAD: { ...allModules(true), settings: false, accounting: false },
    SALES_REP: { ...allModules(true), reports: false, settings: false, cashbook: false, marketing: false, mktbudget: false, accounting: false },
    ACCOUNTANT: { ...allModules(true), leads: false, zalo: false, marketing: false },
};
