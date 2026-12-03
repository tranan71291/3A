import type { SkillManifest } from '../../core/types';
import { getCustomer360 } from './customer360';
import { getSalesPipeline } from './pipeline';
import { createQuoteDraft, getProductInventory, getRecentOrders } from './scaffolds';

/** Skill Kinh doanh & Khách hàng (thay skill sales_pipeline cũ) */
const skill: SkillManifest = {
  id: 'sales_crm',
  name: 'Kinh doanh & khách hàng',
  version: '1.0.0',
  roles: ['BOD', 'DEPT_HEAD', 'SALES_REP', 'MKT_LEAD', 'ACCOUNTANT'],
  intents: {
    description: 'Tra cứu khách hàng (liên hệ, công nợ, doanh số), tồn kho và giá, đơn hàng gần đây, báo giá nháp, pipeline dự án',
    // v63: từ chung chung trọng số thấp; "lich su mua" thắng từ khóa "lich" của Điều hành
    keywords: [{ k: 'khach hang', w: 0.8 }, { k: 'khach', w: 0.4 }, 'cong no', 'han muc', 'sdt', 'so dien thoai', 'mst', 'ma so thue', 'ton kho', 'gia ban', 'ma hang', 'don hang', 'don ban', 'bao gia', 'pipeline', { k: 'lead', w: 0.8 }, { k: 'du an', w: 0.8 }, 'sap chot', 'boq', 'lich su mua', 'mua hang'],
    patterns: [/(thong tin|tra cuu|tim) .*(khach|cong ty)/, /(con|het) hang/, /(bao nhieu|may) (lead|du an)/],
  },
  prompt: `Bạn hỗ trợ đội kinh doanh tra cứu khách hàng và dự án.
- Câu hỏi về một khách hàng: gọi get_customer_360. Nếu kết quả "ambiguous", liệt kê ngắn các ứng viên và hỏi lại, không đoán.
- Công nợ: luôn nêu công nợ so với hạn mức; vượt hạn mức thì cảnh báo.
- Pipeline: gọi get_sales_pipeline; giá trị là tổng BOQ sau chiết khấu, trước VAT, không phải doanh thu đã chốt.
- Không đọc to số điện thoại / email trừ khi người dùng hỏi đúng thông tin đó.`,
  tools: [getCustomer360, getSalesPipeline, getProductInventory, getRecentOrders, createQuoteDraft],
};
export default skill;
