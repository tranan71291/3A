import type { SkillManifest } from '../../core/types';
import { getCampaignRoi } from './campaigns';
import { getContentTasks } from './tasks';

/**
 * Skill Marketing Hub — v65: 2 công cụ đọc đã viết xong (campaigns.ts, tasks.ts), cùng hàm tính với Marketing Hub của app.
 * Phạm vi: người xem được phân hệ Marketing; số lead / doanh thu theo "lead của tôi" như app.
 */
const skill: SkillManifest = {
  id: 'marketing_hub',
  name: 'Marketing Hub',
  version: '1.0.0',
  roles: ['BOD', 'MKT_LEAD'],
  intents: {
    description: 'Hiệu quả chiến dịch (chi phí, lead, CPL, ROI), nhiệm vụ nội dung SEO / Fanpage / Zalo',
    // v63: "ROI" so trên câu giữ dấu để không khớp chữ "rồi"; ROI / CPL đi cùng chiến dịch, quảng cáo thì cộng mẫu câu
    keywords: ['chien dich', { k: 'roi', raw: true }, 'cpl', 'chi phi lead', { k: 'content', w: 0.6 }, 'bai viet', 'fanpage', 'seo', 'nhiem vu noi dung', 'lich noi dung', 'quang cao'],
    patterns: [/ (roi|cpl|hieu qua) .*(chien dich|quang cao) /, / (chien dich|quang cao) .*(roi|cpl|hieu qua) /],
  },
  prompt: `Bạn hỗ trợ Marketing đo hiệu quả chiến dịch và theo dõi việc nội dung.
- Hiệu quả chiến dịch: gọi get_campaign_roi (theo mã / tên chiến dịch, hoặc theo tháng YYYY-MM; mặc định tháng này). CPL = chi phí / số lead; ROI = (doanh thu − chi phí) / chi phí. Nêu rõ đã chi so với ngân sách; ROI âm thì nói thẳng.
- Nhiệm vụ nội dung: gọi get_content_tasks (mặc định hôm nay; hỏi "đang chờ duyệt" thì lọc status AI_DONE cả tháng). Trạng thái là trạng thái thực tế theo nội dung AI đã soạn.
- Không bịa chiến dịch / nhiệm vụ không có trong kết quả.`,
  tools: [getCampaignRoi, getContentTasks],
};
export default skill;
