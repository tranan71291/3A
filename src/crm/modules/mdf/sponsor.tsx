'use client';

// v72 HÃNG TÀI TRỢ theo doanh nghiệp: 0 hãng (ẩn mọi thông tin quỹ), 1 hãng (như trước), nhiều hãng (chuyển hãng ở đầu phân hệ;
// ngân sách, chương trình, claim, đối soát tính riêng cho hãng đang xem). Hãng = vendorCode trong ngân sách đã khai (Cài đặt › Quỹ).
import { QuickChips } from '../../components/filters';
import { sponsorScope } from '../../lib/business';
import { useApp } from '../../lib/core';

/** Chương trình / claim của hãng đang xem (một hãng thì trả nguyên danh sách) */
export function useSponsorScope() {
  const { sponsor, sponsors, programs, claims } = useApp();
  return sponsorScope(sponsor?.code, sponsors, programs, claims);
}

/** Nút chuyển hãng, số đếm = chương trình chưa đóng của từng hãng. Chỉ hiện khi có từ 2 hãng */
export function SponsorSwitch() {
  const { sponsors, sponsor, setSponsor, programs, claims } = useApp();
  if (sponsors.length < 2 || !sponsor) return null;
  const counts = Object.fromEntries(sponsors.map((s) => [s.code, sponsorScope(s.code, sponsors, programs, claims).programs.filter((p) => !['REJECTED', 'CANCELLED', 'CLOSED'].includes(p.status)).length]));
  return <QuickChips label="Hãng tài trợ" items={sponsors.map((s) => ({ id: s.code, label: s.name }))} value={sponsor.code} onChange={setSponsor} counts={counts} />;
}
