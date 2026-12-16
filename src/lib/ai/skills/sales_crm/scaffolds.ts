/**
 * v65: không còn công cụ khung nào trong Skill Kinh doanh.
 *   get_product_inventory → inventory.ts, get_recent_orders → orders.ts (v64), create_quote_draft → quote-draft.ts (v65).
 * Giữ tệp này để chỗ nhập cũ không gãy; công cụ mới viết thẳng trong tệp riêng.
 */
export { createQuoteDraft } from './quote-draft';
