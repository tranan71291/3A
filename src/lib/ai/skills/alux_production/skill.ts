import type { SkillManifest } from '../../core/types';
import { getInstallationSchedule } from './install';
import { reportMaterialIssue } from './materials';
import { checkProductionStatus } from './production';

/**
 * Skill Sản xuất & Kỹ thuật (xưởng ALUX) — v65: bật lại, đủ 3 công cụ (2 đọc, 1 ghi có xác nhận).
 * Cùng hàm tính với app (src/crm/lib/domain/workshop.ts): giai đoạn đơn, câu trạng thái, lắp đặt, tồn vật tư.
 */
const skill: SkillManifest = {
  id: 'alux_production',
  name: 'Sản xuất & lắp đặt',
  version: '1.0.0',
  roles: ['BOD', 'DEPT_HEAD', 'SALES_REP', 'ACCOUNTANT'],
  tenants: ['alux'],
  intents: {
    description: 'Tiến độ sản xuất đơn hàng xưởng, lịch lắp đặt / nghiệm thu, báo hao hụt vật tư',
    keywords: ['san xuat', { k: 'tien do', w: 0.8 }, { k: 'xuong', w: 0.8 }, 'lap dat', { k: 'nghiem thu', w: 0.8 }, { k: 'cong trinh', w: 0.8 }, 'hao hut', { k: 'vat tu', w: 0.8 }, 'tu bep', 'nhom kinh', 'lenh san xuat', 'doi lap dat'],
  },
  prompt: `Bạn hỗ trợ điều phối xưởng và đội lắp đặt.
- Tiến độ đơn / lệnh sản xuất: gọi check_production_status (mã đơn, mã lệnh hoặc tên khách). Báo giai đoạn, % hoàn thành, số ngày trễ so với hạn giao, vật tư đã xuất so với cần.
- Lịch lắp đặt / nghiệm thu: gọi get_installation_schedule (mặc định tuần này; "ngày mai", "tuần sau" thì quy đổi ra YYYY-MM-DD theo ngày hôm nay). Nêu đội, địa chỉ, giờ, lỗi còn tồn; nhắc các đơn đã sản xuất xong nhưng chưa hẹn lắp.
- Báo hao hụt / lỗi vật tư: chỉ gọi report_material_issue khi người dùng yêu cầu rõ và đã nói vật tư, số lượng, mô tả. Đây là thao tác GHI: trình bày bản xem trước và chờ người dùng bấm Xác nhận; chưa xác nhận thì không nói là đã ghi. Báo cáo không tự trừ tồn — kho kiểm tra rồi mới điều chỉnh.`,
  tools: [checkProductionStatus, getInstallationSchedule, reportMaterialIssue],
};
export default skill;
