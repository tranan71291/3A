# 3A CRM v72 (Nhiều hãng tài trợ, ẩn theo quyền, khóa hợp đồng quá hạn, phân hệ Ngân sách MKT, mật độ cao đợt 4–6 — nhánh v72)

> **Thứ tự triển khai v72:** deploy code v72, rồi chạy `supabase-v72.sql` (Supabase › SQL Editor; chạy lại nhiều lần không sao, không đổi bảng / dữ liệu). File này khóa GHI ở máy chủ khi hợp đồng bản quyền quá hạn hoặc doanh nghiệp bị tạm dừng. **Trước khi chạy:** vào 3A Console › Doanh nghiệp kiểm tra ngày hết hạn từng doanh nghiệp (mặc định 31/12/2026, VASSH 30/06/2027) và bấm **Gia hạn 12 tháng** cho doanh nghiệp còn dùng — quá ngày đó người dùng doanh nghiệp không đăng nhập / không ghi được cho tới khi 3A gia hạn.
>

> **v71 không có SQL mới.** Chế độ thử nghiệm vẫn dùng `supabase-v69.sql` (chạy 1 lần sau khi deploy nếu chưa chạy).
>
> **v70 không có SQL mới.** Nếu chưa chạy `supabase-v69.sql` (cài thẳng từ v68 lên v70) thì chạy file đó sau khi deploy code — Chế độ thử nghiệm cần nó; công tắc mặc định TẮT.
>
> **Thứ tự triển khai v69:** deploy code v69, rồi chạy `supabase-v69.sql` (sau `supabase-v58.sql`, `supabase-v66.sql`, `supabase-v67.sql`). Chạy lại một trong 3 file cũ thì chạy lại `supabase-v69.sql` ngay sau đó. Công tắc mặc định TẮT: chưa bật trong Console thì mọi luật như cũ.
>
> **v68 không có SQL mới**: giữ nguyên bảng `pos` và trigger `po_guard` của v66. Chỉ deploy code. Nếu chưa chạy `supabase-v66.sql` / `supabase-v67.sql` thì làm theo thứ tự bên dưới.
>
> **Thứ tự triển khai v67:** deploy code v67, rồi chạy `supabase-v67.sql` (Supabase › SQL Editor) — file này **cần `supabase-v66.sql` đã chạy trước** (dùng lại `has_perm`, `po_prefix`). Chạy SQL v67 trước hay sau deploy đều không chặn app cũ (bảng mới, app v66 không ghi `conversionOrders`).
>
> **⚠️ THỨ TỰ TRIỂN KHAI v66 (bắt buộc, nếu chưa làm):**
> 1. Gộp nhánh `v66` và **deploy code v66** (Vercel chạy xong bản v66, mọi người tải lại trang).
> 2. **Sau đó** mới chạy `supabase-v66.sql` trong Supabase › SQL Editor.
>
> Chạy SQL trước khi app v66 lên mạng: app cũ tạo PO không có trạng thái sẽ bị máy chủ chặn ("po_invalid: đề xuất / PO mới phải có trạng thái") — không tạo được PO cho tới khi deploy xong v66. Muốn quay lại: xem đoạn HOÀN TÁC cuối file SQL.

## Cập nhật v73 — Liên kết theo từng trường: bấm chữ nào mở đúng bản ghi chữ đó (17/12)

Không có SQL mới, không đổi phiên bản dữ liệu. Chạy `cai-dat-v73.ps1` là đủ (máy chủ giữ nguyên `supabase-v69.sql`, `supabase-v72.sql`).

**Quy tắc (áp dụng từ nay cho mọi màn hình).** Chữ xanh nghĩa là bấm được và mở ĐÚNG thứ đang ghi. Ví dụ ở phiếu xuất kho: *Mã phiếu* mở phiếu xuất, *Chứng từ gốc* mở đơn bán, *Khách hàng* mở hồ sơ khách. Bấm vùng trống của dòng vẫn mở bản chính của dòng. v72 tô xanh theo tên cột (mọi ô xanh đều mở bản ghi của dòng) đã bỏ.

- Chỉ xanh khi mở được: có bản ghi thật, vai trò được cấp phân hệ đích **và** phân hệ đang bật cho doanh nghiệp, bản ghi nằm trong phạm vi dữ liệu của người dùng. Không đủ điều kiện thì là chữ thường (chứng từ giấy, khách ngoài phạm vi phụ trách, Sales không có Sổ quỹ nhìn mã phiếu thu…).
- Màu: nền sáng `#10519F`, nền tối `#7AADF0`, rê chuột `#F28C28` + gạch chân (biến `--link`, `--link-hover`; không ghi cứng màu).
- Mã chứng từ không bao giờ bị cắt "…"; liên kết chữ dài thì xuống dòng.

**Cách làm trong mã.**

- `lib/entity.ts` (thuần, không React): 16 loại bản ghi (`EntityKind`), phân hệ đích từng loại (`ENTITY_MODULES`), `entityOpenable`, tra theo mã `entityByCode`, tra khách theo ID / đúng tên `customerRef`, nhà cung cấp gom theo tên đã chuẩn hóa (`supplierKey` = `vendorKey` của Mua hàng).
- `components/entity-link.tsx`: `Lk` (theo loại + ID), `RefLk` (theo mã), `RefText` (diễn giải có lẫn mã), `CustLk`, `SupLk`, `SkuLk`, dải `RelatedLinks` / `Rel` đặt đầu bảng chi tiết. Không mở được thì tự vẽ chữ thường.
- `modules/entity/entity-host.tsx`: App giữ MỘT ngăn xếp `ents` (thay 3 trạng thái mở bảng khách / claim / đơn công trình cũ) và `openEntity(ref)` trong `AppCtx`. Bảng mới thay bảng cũ (không chồng bảng), đầu bảng có "‹ Quay lại <bảng trước>", Esc đóng lớp trên cùng; bấm lại bản ghi đang nằm dưới thì quay về lớp đó. Ba màn đích mới: *Đơn bán (xem nhanh)*, *Chương trình quỹ*, *Nhà cung cấp* (gom đơn mua, sản phẩm, phiếu nhập theo tên).
- `components/ui.tsx`: `Table` chỉ còn tự tô cột ĐẦU khi đó là mã của chính dòng (`OWN_CODE`) trong dòng bấm được; `OverlayBack`, `OverlayName` (tên bảng do nơi mở đặt, VD "Đơn mua PO-2026-0001"); `Modal noBack` cho hộp xác nhận.

**Đã áp dụng** ở Kho (phiếu, thẻ kho, xuất nhập tồn, chuyển đổi), Bán hàng (danh sách, chi tiết, báo giá, hợp đồng), Thu chi, Công nợ, Hoa hồng, Kế toán, Đặt hàng (PR / PO), Hàng giữ chỗ, Dự án, Lead, Khách hàng (thêm tab *Đơn bán*), Quỹ MDF/CS, Báo cáo, Lịch công tác, Yêu cầu duyệt, Tổng quan, xưởng ALUX (đơn công trình, lệnh sản xuất, lịch lắp, vật tư). Các nút "Xem" / "Mở" kiểu đóng bảng rồi chuyển trang được thay bằng liên kết tại chỗ.

**Sửa bố cục khi rà màn hình đích** (đo trên App chạy thật ở 1440px):

- Bảng tự vừa khung: cột tên (khách hàng, nhà cung cấp, công ty…) nhường chỗ trước (200 → 150 → 120px, vẫn hiện đủ tên, xuống dòng); mã là liên kết không bao giờ bị cắt (cột không hẹp hơn mã dài nhất); cột có liên kết chữ không co dưới 160px; hết mức mà vẫn tràn thì ép thêm mọi cột chữ thường xuống tới 64px, vẫn 1 dòng, cắt "…" có chú thích khi rê chuột.
- Ẩn sẵn (bật lại ở nút chọn cột; ai đã tự chọn cột thì giữ nguyên): *Số mã* + *Người lập* ở phiếu kho, *VAT* ở danh sách đơn bán, *Số hóa đơn* + *Giá trị CN* ở Đối soát quỹ, *HĐ VAT* + *Giá trị CN* ở Quyết toán quỹ MDF.
- Tra liên kết dùng bảng tra dựng một lần cho mỗi lượt vẽ (đo với 120.000 bản ghi: 110 ms cho lượt đầu, các liên kết sau gần như tức thì).
- Phiếu kho (bảng dòng hàng trong hộp thoại) hết cuộn ngang; phiếu quỹ: khối *Chứng từ gốc* tách đơn hàng / khách hàng thành liên kết riêng; đơn mua: thêm dòng *Nhà cung cấp*.
- Sửa lỗi có sẵn: ở Kế toán, "Mở đơn hàng" gọi mở đơn rồi mới chuyển trang nên đơn không mở; nay mở đúng đơn.

**Đã kiểm.** Biên dịch TypeScript không lỗi mới. Kết xuất thành phần: v73 47 kiểm; hồi quy v67 25, v69 26, v70 25, v71 35, v72 44 (2 kiểm của v72 về "tô theo tên cột" đổi theo quy tắc mới). Luồng nghiệp vụ v67 89, v68 41, v69 21, v71 45; đơn vị 80 + 90. **App chạy thật trên Chrome** (chế độ cục bộ, không Supabase): 23 kiểm bấm liên kết (đúng đích, Quay lại, Esc, màu sáng / tối / rê chuột), 5 kiểm quyền với tài khoản Sales, quét 27 bảng ở 1440px: 0 bảng cuộn ngang, 0 liên kết bị cắt.

**Chưa kiểm được.** Chế độ máy chủ Supabase thật; màn xưởng ALUX trên trình duyệt (mới kiểm bằng kết xuất thành phần); ở 1366px còn 4 bảng nhiều cột số tràn 16–60px (Đơn bán, Đối chiếu đơn hàng, Đối soát quỹ, Quyết toán quỹ MDF; thu gọn thanh bên thì vừa). Trên điện thoại, bảng dạng thẻ vẫn có liên kết từng trường; riêng thẻ đơn công trình và lịch lắp của xưởng là một nút lớn nên không lồng liên kết con: bấm thẻ mở bản chính, bản ghi liên quan nằm ở dải *Liên quan* đầu bảng chi tiết.

## Cập nhật v72 — Nhiều hãng tài trợ, ẩn theo quyền, khóa hợp đồng, Ngân sách MKT, mật độ cao đợt 4–6 (17/12)

**Hãng tài trợ theo doanh nghiệp (0 / 1 / nhiều hãng).** Hãng = `vendorCode` của các ngân sách đã khai (`sponsorsOf`, `sponsorScope`, `sponsorOfProgram` trong `lib/business.tsx`; không thêm danh mục riêng, không đổi phiên bản dữ liệu). Không có hãng: ẩn phân hệ quỹ và mọi thông tin quỹ ở nơi khác (`mdfOn` trong `useApp()`), riêng người có quyền cấu hình thấy tab **Hạn mức quỹ** để khai hãng đầu tiên. Từ 2 hãng: nút chuyển hãng ở đầu phân hệ (`modules/mdf/sponsor.tsx`); ngân sách, chương trình, claim, đối soát tính riêng theo hãng đang xem; chương trình mới tự gắn `sponsor`; chương trình cũ chưa gắn tính cho hãng khai đầu tiên; báo cáo quyết toán gộp mọi hãng có thêm cột Hãng. Bỏ chữ "3M" ghi cứng trên giao diện (dùng tên / mã hãng đã khai; `CN-<mã hãng>-<năm>-`).

**Hạn mức quỹ theo năm** chuyển từ Cài đặt vào phân hệ Quỹ MDF/CS (tab *Hạn mức quỹ*); Cài đặt › *Quy tắc quỹ Hãng* chỉ còn tiêu chí duyệt claim.

**Phân hệ Ngân sách MKT** (`mktbudget`, nhóm Marketing; `modules/marketing/mkt-budget.tsx`, thay tab Cài đặt › Ngân sách Marketing): mỗi dòng là một đề xuất hoạt động do doanh nghiệp tự chi. Luồng Đề xuất → Duyệt / Từ chối (có lý do) → ghi chi thực tế. Không tự duyệt đề xuất của mình; Giám đốc tự duyệt có nhật ký `MKT_BUDGET_SELF_APPROVE`. Dòng cũ chưa có trạng thái coi như đã duyệt. Mặc định: Giám đốc, Marketing, Trưởng phòng, Kế toán thấy; Sales không.

**Sales không lập đề xuất tài trợ ở phía khách hàng.** Bỏ mục / nút *Đề xuất tài trợ* ở danh sách và hồ sơ khách; mặc định `program.create` chỉ còn Giám đốc + Marketing (doanh nghiệp đã tự sửa ma trận quyền thì giữ nguyên lựa chọn của họ). Marketing gắn khách hưởng lợi ngay trong form chương trình.

**Ẩn theo quyền (mọi luồng).** Thao tác không được phép thì ẩn hẳn, không hiện mờ: `RowMenu` bỏ mục `disabled` (hết mục thì ẩn nút ⋯), `Fab` không vẽ khi `disabled` / `hidden`, 124 nút `disabled={!quyền}` đổi sang `hidden={!quyền}` (điều kiện nghiệp vụ vẫn là `disabled`; 21 chỗ tách đôi `hidden` + `disabled`), CSS `[hidden]{display:none!important}`. Ô nhập ở trang cấu hình vẫn chỉ-đọc.

**Việc chưa xong hiện bất kể kỳ.** Lead chưa chốt / trượt, báo giá nháp / đã gửi, hợp đồng chờ duyệt, đơn bán chưa giao hết hoặc chưa thu đủ (kỳ chung), phiếu kho chờ duyệt, lịch chờ duyệt, chương trình quỹ năm trước chưa đóng, claim chưa nộp / chưa cấn trừ, đề xuất MKT chờ duyệt luôn nằm trong danh sách cho tới khi người có quyền chuyển trạng thái hoặc hủy.

**Khóa khi hợp đồng quá hạn.** `tenantLockOf` (`lib/core.tsx`): quá ngày `contractEnd` hoặc 3A tạm dừng thì người dùng doanh nghiệp không đăng nhập được, phiên đang mở chuyển sang màn khóa; quản trị 3A không bị chặn. Console có *Gia hạn 12 tháng* (ghi nhật ký `TENANT_RENEW`). `supabase-v72.sql` chặn ghi ở máy chủ (trigger `a_tenant_lock_guard_*`), dữ liệu giữ nguyên, gia hạn là mở lại ngay.

**Bảng.** Cột tên khách hàng luôn hiện đủ tên (xuống dòng, không cắt "…"). Mã, SKU, tên sản phẩm, tên đơn, khách hàng ở dòng bấm được hiện dạng liên kết: `--link` (nền sáng `#10519F`), rê chuột `--link-hover` (`#F28C28`); tiêu đề tab cùng quy tắc. Sửa gốc lỗi dòng có ô gộp (`colSpan`) bị lệch khi người dùng ẩn cột: `Table` tự co ô gộp theo số cột đang ẩn.

**Mật độ cao đợt 4–6.** Bỏ hàng thẻ KPI ở Đơn hàng công trình, Phân lead xưởng, Lệnh sản xuất, Lắp đặt, Vật tư (số đếm đã có trên nút lọc; việc gấp là nhãn đỏ cạnh ô tìm); bỏ dải hướng dẫn 2 bước và các đoạn chữ hướng dẫn thừa ở Dự án, Công việc, Xưởng, Sản phẩm, Nội dung, Trang chủ, Bảng điều khiển, Cài đặt. Chưa làm trong v72: chuyển `BudgetStrip` / `ClaimTable` / các trang tổng quan ra khỏi `messages/messenger.tsx`, màu ghi cứng ở Zalo Hub / Auto Content.

**Dọn tệp cũ.** Xóa `src/app/page-v25…v28.bak` và `scripts/cai-dat-v40…v71.ps1` (bộ cài mới nằm trong gói, không lưu trong repo).

SQL: `supabase-v72.sql` (mới). Kiểm tra: tsc 0 lỗi mới; SQL v72 19/19 trên PostgreSQL 16 (chung với trigger v58–v69); UI v72 44/44; hồi quy UI v67 25, v69 26, v70 25, v71 35; luồng v67 89, v68 41, v69 21, v71 45; unit 80 + 90.

## Cập nhật v71 — Giao diện mật độ cao (đợt 3): Sổ quỹ, Kế toán, MDF, Báo cáo + sửa lỗi (17/12)

Không đổi dữ liệu, trạng thái, luồng duyệt, định khoản (v58), route, biến môi trường; không SQL mới.

**Sửa lỗi**
- **Sang năm mới:** kỳ mặc định khi mở app là năm hiện tại (trước đây ghi cứng 2026 → từ 01/01/2027 mọi danh sách vẫn lọc năm 2026, chứng từ mới bị ẩn). Mã lead `LD-`, hồ sơ claim `CLM-`, Credit Note `CN-3MVN-` lấy năm hiện tại (trước đây ghi cứng `-2026-`).
- **Sổ quỹ:** dòng "Số dư đầu kỳ" và dòng cộng lệch sang phải 1 cột (Thu nằm dưới Chi, tồn quỹ nằm dưới cột thao tác) vì gộp ô trong khi cột "Diễn giải" ẩn mặc định → nay mỗi ô đúng cột, dòng cộng ở chân bảng.
- **Kế toán › Đối chiếu đơn hàng:** cùng lỗi lệch cột ở dòng cộng (cột "Ngày đơn" ẩn mặc định), dòng cộng còn bị gắn ô chọn → chuyển xuống chân bảng.
- **Quyết toán quỹ MDF:** dòng cộng bị đánh số thứ tự như một hồ sơ → chuyển xuống chân bảng.
- **Đối soát MDF:** hồ sơ đã ghi "Lệch" hóa đơn bị kẹt vĩnh viễn (không nhận được Credit Note) → thêm "Đối soát lại" khi chưa có Credit Note.
- **Hộp thoại trình duyệt:** từ chối duyệt giá báo giá và từ chối phiếu thu xưởng dùng `window.prompt` (popup chồng popup, sai giao diện) → nhập lý do ngay tại chỗ, Enter để gửi, Esc để thôi.

**Giao diện (quy tắc v69)**
- **Hoa hồng:** bỏ 4 thẻ KPI; tỷ lệ hoa hồng thành nhãn ngắn cạnh nút lọc; bảng tách cột (Mã đơn, Khách hàng, Đã thu, Ngày thu đủ, Người nhận, Ngày chi, Người chi), dòng cộng ở chân.
- **MDF › Claim:** bỏ 3 thẻ KPI (số đếm đã ở chip). **MDF › Đối soát:** bỏ 4 thẻ KPI → lọc nhanh theo bước (Chờ đối soát VAT — badge đỏ, Chờ Hãng duyệt, Chờ Credit Note, Chờ cấn trừ, Đã cấn trừ); bảng 13 cột mỗi trường 1 cột, dòng cộng. **Kế hoạch quỹ:** bảng 16 cột (6 cột phụ ẩn mặc định), 1 nút chính theo trạng thái + menu ⋯, không tràn ngang ở 1440px. **Quyết toán quỹ MDF**, bảng ROI trong Báo cáo: tách cột.
- **Kế toán:** form số hóa đơn 2 cột; bỏ các đoạn giải thích (bắt đầu ghi sổ, chân Cân đối, chân Đối chiếu). **Sổ quỹ:** form hóa đơn đầu vào, số dư đầu 2 cột; bỏ câu giải thích. **Công nợ:** dòng cộng theo từng nhóm tuổi nợ; bỏ đoạn giải thích.

**Tính năng**
- **Xuất Excel** cho Sổ nhật ký chung, Sổ cái (theo tài khoản đang xem), Cân đối số phát sinh, Đối chiếu đơn hàng.
- **Chế độ thử nghiệm (mở rộng; chỉ Giám đốc / quản trị, cần `supabase-v69.sql`, ghi nhật ký `TEST_DELETE`):**
  - Sổ quỹ › ⋯ › **Xóa (thử)**: phiếu lập tay; phiếu thu / hoàn tiền đơn hàng đã hủy (xóa cả phiếu gốc và phiếu đảo nên tồn quỹ không đổi); phiếu thặng dư MDF. Phiếu còn gắn khoản thu trên đơn: phải Hủy phiếu trước. Có Hoàn tác.
  - Hoa hồng › **Hoàn chi (thử)**: bỏ quyết toán của đơn và xóa các phiếu chi hoa hồng của đơn đó.
  - Kế toán › **Đặt lại sổ (thử)**: xóa toàn bộ bút toán, bỏ ngày ghi sổ / số dư đầu kỳ / khóa kỳ (giữ chế độ kế toán và hệ thống tài khoản) để chạy thử lại từ đầu.
  - MDF › Kế hoạch quỹ › **Xóa (thử)** chương trình đã duyệt / đã claim kèm hồ sơ claim (chặn nếu còn phiếu quỹ gắn hồ sơ).

Tệp: `app/App.tsx`, `lib/types.ts`, `modules/finance/{cashbook,commission,ar-aging}.tsx`, `modules/accounting/accounting.tsx`, `modules/mdf/{claims,settlement,surplus,programs,pre-approval}.tsx`, `modules/reports/reports.tsx`, `modules/messages/messenger.tsx` (bảng claim), `modules/alux/orders.tsx`, `modules/sales/quote.tsx`, `modules/leads/{lead-form,data-mkt}.tsx`. Mới: `scripts/cai-dat-v71.ps1`.

## Cập nhật v70 — Giao diện mật độ cao (đợt 2): Bán hàng, Khách hàng, Lead (16/12)

Áp dụng quy tắc v69 cho nhóm Bán hàng / Khách hàng / Lead. Không đổi dữ liệu, trạng thái, luồng duyệt, định khoản, route, biến môi trường; không SQL mới.
- **Báo giá & Hợp đồng:** bỏ 2 hàng thẻ KPI → lọc nhanh có số đếm (Báo giá: Tất cả, Nháp khách lẻ, Đã gửi, Đã điều chỉnh, Khách chấp nhận, Khách từ chối, **Sắp hết hiệu lực** ≤ 7 ngày — badge đỏ; Hợp đồng: Chờ duyệt, Hiệu lực, Đã duyệt hiệu lực, **Bị từ chối** — badge đỏ). Form hợp đồng: Bên mua và Bảo lãnh / phạt / bảo hành lưới 2 cột. Bỏ câu hướng dẫn trong form báo giá, hộp trạng thái hợp đồng, mẫu tài liệu; "Công nợ (ngày)" chỉ cảnh báo khi vượt chuẩn của mẫu (cần duyệt).
- **Đơn bán:** thông tin xuất hóa đơn lưới 2 cột (bỏ dòng hướng dẫn định dạng MST dưới form, giữ ở ô gợi ý); rút gọn câu trạng thái duyệt / hủy / sổ kế toán.
- **Khách hàng:** khối người liên hệ 1 lưới 2 cột (thay lưới 3 + 4 cột); hạng khách chỉ nhắc khi lệch quy tắc; bỏ công thức MDF ROI và câu giải thích nguồn khách.
- **Lead:** bỏ dải 4 thẻ quy trình ở màn Phân lead (số đếm đã có trên chip trạng thái); form lead / dự án bỏ 4 helper text và đoạn giải thích.
- **Chế độ thử nghiệm (mở rộng, cần `supabase-v69.sql`, chỉ Giám đốc / quản trị khi doanh nghiệp đang thử nghiệm, ghi nhật ký `TEST_DELETE`):** **Xóa (thử)** bộ báo giá ở mọi trạng thái (chặn nếu còn đơn bán chưa hủy lập từ bộ đó), cả bộ hợp đồng (mọi phiên bản), khách hàng (chặn nếu còn đơn bán chưa hủy), lead đã chốt; đơn bán ở mọi trạng thái khi hàng đã xuất được nhập trả hết và thu − hoàn = 0 (nếu không, nút ghi rõ lý do); **Sửa** đơn bán đã duyệt khi chưa xuất kho. Có Hoàn tác. Vai trò khác và doanh nghiệp không thử nghiệm: như cũ.

Tệp: `modules/sales/quote.tsx`, `orders.tsx`, `templates.tsx`, `smart-quote.tsx`, `sales-flow.tsx`, `modules/customers/customer-360.tsx`, `sources.tsx`, `getfly-history.tsx`, `modules/leads/allocation.tsx`, `data-mkt.tsx`, `lead-form.tsx`, `modules/contacts/contacts.tsx`. Mới: `scripts/cai-dat-v70.ps1`.

## Cập nhật v69 — Giao diện mật độ cao (đợt 1) + Chế độ thử nghiệm (16/12)

Quy tắc mới (chuẩn MISA AMIS / Getfly, áp dụng cho mọi bản sau, rà toàn bộ phần mềm theo đợt v69 → v74):
- **Bảng:** mọi bảng kẻ ô đầy đủ (ngang + dọc), tiêu đề cột (STT, tên cột…) in đậm trên nền nhạt — áp dụng toàn cục bằng CSS của App (cả bảng dùng chung `Table` lẫn bảng dòng hàng trong form / bảng trượt). Bảng `Table` không còn tràn sát viền thẻ (tránh kẻ đôi). Bảng nằm trong hộp đã có viền dùng viền hộp làm khung ngoài.
- **Không ghi chú hướng dẫn thừa:** `EmptyState` chỉ còn 1 câu + nút (bỏ `hint`, `steps`); bảng trượt bỏ `description`; bỏ câu giải thích / helper text tĩnh. Giữ nhãn ngắn, placeholder ví dụ định dạng, cảnh báo nghiệp vụ động (quá hạn, vượt hạn mức, thiếu tồn, thiếu thông tin để đặt hàng).
- **Form / bảng trượt 2 cột:** lưới 2 cột từ 640px, nhãn trên ô nhập, nút hành động ghim ở chân. Khối "Xử lý mua hàng": Lưu / Hoàn tác ghim ở chân bảng trượt khi có thay đổi.
- **Danh sách không có hàng thẻ KPI (v49):** số đếm trên nút lọc nhanh (`QuickChips` dùng chung, badge đỏ cho mục cần xử lý gấp).

Đợt 1 đã rà: component dùng chung; Đề xuất mua hàng (PR) / Đơn đặt hàng (PO): bỏ 4 thẻ KPI, thêm lọc "Sắp về 15 ngày", badge đỏ "Trễ hạn", giữ dải cảnh báo trễ và đơn trễ lên đầu; form đề xuất, bảng trượt, form PO cũ, đợt hàng, phân bổ; Kho & giữ chỗ (bỏ 4 thẻ KPI, lọc nhanh có số đếm, tách cột Tên hàng / Loại đích); Kho (phiếu kho 2 cột, Xuất nhập tồn: tổng ở dòng cuối thay thẻ KPI); Lệnh chuyển đổi (bỏ 4 thẻ KPI, lọc nhanh theo trạng thái).

**Chế độ thử nghiệm (bản Test)** — `supabase-v69.sql`:
- 3A bật / tắt theo từng doanh nghiệp: Console › Doanh nghiệp › ⋯ › "Bật Chế độ thử nghiệm" (cột "Thử nghiệm", có nhật ký). Ghi `tenants.testMode` ở `_platform` (chỉ 3A ghi được). Doanh nghiệp đang thử nghiệm hiện nhãn "Thử nghiệm" ở thanh đầu.
- Khi bật, **Giám đốc / quản trị doanh nghiệp** (và 3A) có thêm **Xóa (thử)** / **Sửa (thử)**: PR / PO ở mọi trạng thái (sửa NCC, dòng hàng, giá, ngày về, điều khoản — vẫn ghi lịch sử, lý do "Thử nghiệm"); lệnh chuyển đổi (đang giữ hàng phải Hủy lệnh trước); phiếu kho chưa ghi tồn (phiếu đã ghi tồn: Hủy phiếu để hoàn tồn rồi xóa). Mọi lần xóa / sửa thử ghi nhật ký `TEST_DELETE` / `TEST_EDIT` (mức WARN). Vai trò khác vẫn đi đúng luồng như bản thật.
- Máy chủ: thân các trigger `journal_guard`, `acct_cfg_guard`, `invoice_req_guard` (v58), `po_guard` (v66), `conversion_guard` (v67) giữ nguyên; trigger được tạo lại với điều kiện `WHEN` (`app_test_free`) — bỏ qua chỉ khi doanh nghiệp đang thử nghiệm và người ghi là Giám đốc / quản trị. RLS tách doanh nghiệp, quyền ghi `perms` / `security` / `purchaseCfg`, kiểm tra trường tùy chỉnh luôn chạy. Lên bản thương mại: 3A tắt công tắc (không cần chạy lại SQL).

Tệp: `app/App.tsx` (CSS bảng, `testMode` / `testFree` / `testRemove` / `poTestEdit`, nhãn Thử nghiệm), `lib/types.ts`, `lib/domain/purchase.ts` (`testEditPo`, lọc "Sắp về 15 ngày"), `components/ui.tsx`, `components/filters.tsx` (`QuickChips`), `components/kit/empty-state.tsx`, `components/kit/slide-over.tsx`, `modules/platform/console.tsx`, `modules/supply/*`, `modules/warehouse/warehouse.tsx`, `modules/warehouse/conversion.tsx`. Mới: `supabase-v69.sql`, `scripts/cai-dat-v69.ps1`.

## Cập nhật v68 — Tách Đề xuất mua hàng (PR) và Đơn đặt hàng (PO) (16/12)

Chỉ sửa giao diện và 1 luật gửi đề xuất; không đổi bảng `pos`, `po_guard`, trạng thái, lịch sử thay đổi, thẩm quyền Phòng Mua, luồng Ban Lãnh Đạo, định khoản. Mọi truy vấn chạy bằng JWT người dùng (RLS), không dùng service_role. Không đổi DATA_VERSION, route Next.js, biến môi trường.

### Form "Đề xuất mua hàng" (chỉ phần người đề xuất)
- Trường: Mục đích, Ngày cần hàng, Nhà cung cấp gợi ý (tùy chọn), Đơn bán liên quan, Dự án liên quan, Ghi chú yêu cầu kỹ thuật, danh sách mặt hàng (Mã SKU / tên + Số lượng).
- Bỏ khối "Phòng Mua" (điều khoản thanh toán, tạm ứng %, ngày về dự kiến, so sánh báo giá) và cột "Đơn giá mua" — kể cả khi người tạo là Admin / BOD / Phòng Mua.
- Nút: **"Lưu nháp"** và **"Gửi đề xuất"** (thay "Tạo và xử lý"). Gửi luôn vào `PENDING_PURCHASING` Chờ Phòng Mua, kể cả người có `po.manage`; muốn xử lý thì bấm "Nhận xử lý". Form chỉ mở cho đề xuất mới hoặc nháp; mở form thì thay chỗ bảng trượt (không popup chồng popup).
- Đề xuất tự tạo từ đơn bán (phần thiếu) và từ lệnh chuyển đổi (v67) cũng không điền sẵn đơn giá mua; NCC theo danh mục SKU là gợi ý.

### Bảng trượt chi tiết (`purchase-drawer.tsx`)
- `DRAFT` / `PENDING_PURCHASING`: chỉ hiện thông tin người đề xuất (NCC gợi ý, SKU, số lượng). Phòng Mua thấy "Từ chối" và **"Nhận xử lý"**.
- `PURCHASING_REVIEW` + quyền `po.manage`: khối **"Xử lý mua hàng (Phòng Mua)"** ngay trong bảng trượt: NCC (nhãn NCC chuẩn / đã từng đặt / NCC mới), ngày về dự kiến, điều khoản thanh toán, tạm ứng %, đơn giá mua từng dòng (thêm / bỏ dòng, "Điền theo giá vốn" nếu có quyền xem giá vốn), so sánh báo giá (≤ 3 tệp) + nhận xét, xem trước các thay đổi ghi lịch sử + lý do. "Lưu thông tin mua hàng" → rồi "Duyệt & Đặt hàng ngay" hoặc "Trình Ban Lãnh Đạo duyệt" (nút đặt hàng khóa khi còn thay đổi chưa lưu).
- Người đề xuất không có quyền `po.manage` không thấy khối này.

### Danh sách: 2 tab
- **Đề xuất mua hàng (PR)**: Nháp, Chờ Phòng Mua, Phòng Mua đang xử lý, Chờ BOD duyệt, Từ chối, Đã hủy (chưa đặt). Lọc nhanh: Tất cả / Của tôi / Nháp / Chờ Phòng Mua / Chờ BOD duyệt / Từ chối – hủy. Nút chính **"+ Tạo đề xuất"**. Cột: Mã đề xuất, Người đề xuất, Ngày đề xuất, Ngày cần hàng (đỏ khi đã qua), Mục đích*, Đơn bán / dự án*, Mặt hàng, Nhà cung cấp, Phòng Mua phụ trách, Trạng thái, Thao tác (* cột thêm).
- **Đơn đặt hàng (PO)**: Đã đặt hàng, Về một phần, Hoàn tất (và PO đã đặt rồi mới hủy, lọc "Đã hủy"). Giữ 4 thẻ số liệu, dải cảnh báo trễ, badge đỏ đếm đơn trễ, đơn quá ngày về lên đầu, nhập kho từng phần trong bảng trượt. Không có nút tạo ở tab này.
- Phòng Mua đặt hàng chủ động (không qua Sales): tạo đề xuất nội bộ (Mục đích: Nhập tồn kho) → "Gửi đề xuất" → "Nhận xử lý" trong bảng trượt.

### Tệp
Sửa: `src/crm/lib/domain/purchase.ts` (SUBMIT luôn vào Chờ Phòng Mua; `applyEdit` xuất ra; `PR_TAB`, `PO_TAB`, `poStage`, lọc nhanh PR / PO), `purchase-form.tsx` (viết lại), `purchase-drawer.tsx` (khối Xử lý mua hàng), `purchase-orders.tsx` (2 tab), `App.tsx` (`poAction` nhận bản ghi vừa sửa; đề xuất tự tạo không điền đơn giá), `types.ts`. Mới: `scripts/cai-dat-v68.ps1` (cài được cho repo có main ở v63 hoặc v67).

## Cập nhật v67 — Định mức vật tư (BOM) & Lệnh chuyển đổi / Tách–ghép (16/12)

Không đổi định khoản: phiếu kho của lệnh **không gắn đơn bán** nên kế toán v58 không sinh bút toán (`SALE_REVENUE`, `SALE_COGS`, `IN_SALE` giữ nguyên). Lệnh chưa hoàn thành thì **không cộng / trừ tồn thực tế**. Mọi truy vấn chạy bằng JWT người dùng (RLS), không dùng service_role. Bảng mới `conversionOrders` khai báo trong `KEYED_COLLS` (mỗi lệnh 1 dòng), không thuộc `records_cf_guard`; định mức lưu trên sản phẩm (`skus.data.bom`) — sửa định mức không đổi `cf` nên `records_cf_guard` không kiểm tra lại. Không đổi phiên bản dữ liệu (DATA_VERSION giữ 33), không sửa route Next.js, không biến môi trường mới. Chỉ doanh nghiệp Thương mại (phân hệ Kho hàng / Sản phẩm).

### Định mức vật tư (Sản phẩm › chi tiết SKU › Định mức vật tư)
- **1 cấp**: chỉ ghi vật tư cấu thành trực tiếp cho 1 đơn vị sản phẩm (mã vật tư trong danh mục + số lượng, cho phép lẻ 3 số); vật tư có định mức riêng không tự bung thêm cấp.
- Sửa ngay trong bảng trượt chi tiết (không popup chồng); người sửa = quyền sửa danh mục (`po.manage`). Kiểm tra: không chứa chính sản phẩm, không trùng dòng, số lượng > 0, mã có trong danh mục.
- Menu dòng "Định mức vật tư", cột thêm "Định mức" (bộ chọn cột, mặc định ẩn).

### Lệnh chuyển đổi (Kho hàng › Chuyển đổi / Tách–ghép, hoặc từ Đơn bán)
Logic thuần ở `src/crm/lib/domain/conversion.ts` (không `'use client'`): `computeConversionDiff`, `conversionStockMaps`, `conversionCost`, `planConversion`, `suggestSources`, `convCoverage`, `completionPlan`, `convGuard`, `convSaleStatus`.
- **Chênh lệch**: `delta = ĐM đích × N − ĐM nguồn × N`. Khả dụng = tồn thực tế kho tổng − đang giữ chỗ (mọi đích) − đơn bán chờ xuất đang giữ mềm − phiếu chờ xuất. Bảng xem trước 3 màu: **xanh dương** thừa (tháo ra nhập lại), **xanh lá** thiếu – lấy từ tồn, **đỏ** thiếu – phải mua (`qtyFromStock = max(0, khả dụng)`, `qtyToPurchase = delta − qtyFromStock`).
- **Giá vốn đích / SP** = giá vốn nguồn − vật tư tháo ra / SP + vật tư lắp thêm / SP + nhân công / N (giá vốn chuẩn `costPrice`). Hao hụt ghi riêng "Hao hụt của lệnh", không cộng vào giá vốn đích. Không tự ghi đè `costPrice` của SP đích: hiện **giá bình quân gợi ý** và nút **"Cập nhật giá vốn"** (người có quyền xem giá vốn + sửa danh mục, 1 lần, có nhật ký).
- Trạng thái: `DRAFT` Nháp → **Xác nhận lệnh** (giữ chỗ `CONVERSION` ở kho tổng cho N SP nguồn + vật tư lấy từ tồn; tồn thực tế không đổi) → `WAITING_MATERIAL` Chờ vật tư (có vật tư phải mua; tạo đề xuất mua v66 gắn `conversionOrderId` + `salesOrderId`, gom theo NCC gợi ý của SKU; hàng PR về được **giữ ngay cho lệnh**, đủ thì báo người tạo) → "Bắt đầu thực hiện" → `IN_PROGRESS` → **"Xác nhận hoàn thành"** → `COMPLETED`. `CANCELLED` bắt buộc lý do: nhả mọi giữ chỗ về tồn tự do, đề xuất chưa đặt hàng tự hủy, PO đã đặt giữ nguyên (hàng về vào tồn tự do).
- **Xác nhận hoàn thành** chỉ Thủ kho (quyền duyệt phiếu kho hoặc quản lý kho tổng), **khác người tạo lệnh** (Giám đốc được, ghi `selfLog` + nhật ký WARN). N cố định; từng vật tư thừa nhập **số thực thu hồi** + phân loại: Hàng mới (nhập kho tổng) / Hàng tháo máy (nhập "Kho hàng tháo máy", tự tạo nếu chưa có) / Hao hụt (không nhập). Thu hồi thiếu tính hao hụt. Sinh phiếu **XK** (N SP nguồn + vật tư lắp thêm, lấy từ giữ chỗ) và **NK** (N SP đích theo giá vốn đích + vật tư thừa), trạng thái Hoàn tất, gắn `convId`. Phiếu của lệnh chỉ xem ở Kho, không hủy lẻ.
- **Từ đơn bán**: dòng thiếu có định mức hiện nút **"Tạo lệnh chuyển đổi"** (điền sẵn đơn, mã thiếu, số thiếu; gợi ý SP nguồn đủ tồn, ít phải mua nhất). Thẻ trạng thái trên đơn: "Đang chuyển đổi — Chờ mua 2 vật tư", "… Đủ vật tư, chờ bắt đầu thực hiện", "… Đang thực hiện", "Đã chuyển đổi xong". Hoàn thành thì N SP đích được **giữ chỗ cho khách / dự án của đơn** (đơn tự thấy đủ hàng, đơn khác không lấy mất).
- **Ẩn giá vốn theo quyền**: không có `price.viewCost` (VD Sales tạo lệnh từ đơn bán) thì không thấy giá vốn nguồn / đích, đơn giá vật tư, giá trị hao hụt, giá bình quân — kể cả đơn giá trên phiếu kho của lệnh.
- Quyền mới `conversion.manage` (tạo / xác nhận / hủy lệnh; mặc định Giám đốc, Trưởng phòng, Sales, Kế toán; Phân quyền › Kho hàng › Lệnh chuyển đổi / tách–ghép). Hàng giữ cho lệnh hiện ở "Hàng giữ chỗ" với nhãn "Lệnh chuyển đổi CD-…", nút "Mở lệnh" (không xuất giao / trả về lẻ).

### Máy chủ (`supabase-v67.sql`, trigger `conversion_guard`)
Lệnh mới đứng tên chính mình và cần `conversion.manage`; nháp chỉ người tạo / Giám đốc sửa, xóa; sau khi xác nhận khóa SP nguồn / đích, số lượng, kho, nhân công, bảng vật tư, giá vốn dự kiến; danh sách đề xuất mua chỉ được thêm; hoàn thành chỉ Thủ kho, đúng người ghi, khác người tạo (Giám đốc kèm `selfLog`); hủy bắt buộc lý do; lệnh đã hủy / hoàn thành không sửa (trừ ghi 1 lần "đã cập nhật giá vốn"); không xóa lệnh đã xác nhận. `has_perm` thêm mặc định `conversion.manage`, `stock.approve`.

### Tệp
Mới: `src/crm/lib/domain/conversion.ts`, `src/crm/modules/warehouse/conversion.tsx`, `src/crm/modules/products/bom-editor.tsx`, `supabase-v67.sql`, `scripts/cai-dat-v67.ps1`. Sửa: `App.tsx`, `types.ts`, `core.tsx`, `domain/colls.ts`, `domain/perms.ts`, `catalog.tsx`, `orders.tsx`, `warehouse.tsx`, `inventory.tsx`, `purchase-orders.tsx`, `purchase-drawer.tsx`, `command-palette.tsx`, `src/lib/ai/skills/admin_ops/approvals.ts` (Trợ lý AI: hàng giữ cho lệnh không vào hàng chờ giải phóng, cùng luật app).

## Cập nhật v66 — Đề xuất mua hàng & Đặt hàng (PR → PO → Nhập kho) (16/12)

Không đổi định khoản (nhập kho PO vẫn không sinh bút toán như trước; trả NCC vẫn qua Sổ quỹ), không đổi phiếu kho, không phá quy tắc **không tự duyệt**. Mọi truy vấn chạy bằng JWT người dùng (RLS), không dùng service_role. Không bảng mới: PO vẫn ở `pos` (đã có trong `KEYED_COLLS`, không thuộc `records_cf_guard`); cấu hình ở `$/purchaseCfg`. Không đổi phiên bản dữ liệu (DATA_VERSION giữ 33), không sửa route Next.js, không biến môi trường mới.

### Luồng trạng thái
`DRAFT` Nháp → `PENDING_PURCHASING` Chờ Phòng Mua → `PURCHASING_REVIEW` Phòng Mua đang xử lý →
- trong thẩm quyền: **"Duyệt & Đặt hàng ngay"** → `APPROVED_ORDERED` Đã đặt hàng;
- ngoài thẩm quyền: hiện lý do (VD "Vượt hạn mức 20tr (tổng 25tr)") và **"Trình Ban Lãnh Đạo duyệt"** → `PENDING_BOD` (vào Trung tâm phê duyệt, loại "Đơn mua hàng") → Ban Lãnh Đạo duyệt / trả lại Phòng Mua / từ chối;

→ nhập kho từng phần `PARTIAL_RECEIVED` Về một phần → `COMPLETED` Hoàn tất (hoặc "Chốt thiếu hàng" có lý do). `REJECTED` / `CANCELLED` bắt buộc lý do.
- "Phòng Mua hàng" = người có quyền `po.manage` (mặc định Giám đốc, Trưởng phòng, Kế toán; đổi trong Phân quyền). Quyền mới `po.request` (tạo đề xuất) mặc định mọi vai trò.
- "Đề xuất mua hàng" trên đơn bán (phần thiếu hàng) nay tạo **đề xuất chờ Phòng Mua**, không đặt hàng ngay. ~~Người có `po.manage` tạo thì vào thẳng bước xử lý.~~ (v68: mọi đề xuất gửi đi đều vào Chờ Phòng Mua, Phòng Mua bấm "Nhận xử lý".)
- PO tạo trước v66 (không có trạng thái) giữ nguyên: tự suy Đã đặt / Về một phần / Hoàn tất / Đã hủy, sửa / hủy / mở lại như cũ.
- Chỉ doanh nghiệp Thương mại (phân hệ "Đặt hàng & hàng về"); doanh nghiệp Sản xuất vẫn mua vật tư qua Kho vật tư.

### Thẩm quyền Phòng Mua (Cài đặt › Quy trình & phê duyệt › Thẩm quyền Phòng Mua hàng — chỉ Giám đốc sửa)
Vượt một điều kiện là phải trình Ban Lãnh Đạo: tổng đơn **≥ hạn mức** (mặc định 20.000.000 đ); đơn giá một SKU **tăng > X%** (mặc định 5%) so với lần mua gần nhất cùng SKU (PO đã đặt); đơn giá **vượt giá vốn chuẩn** (`costPrice` của SKU); **NCC mới** (chưa từng có PO đã đặt) hoặc **ngoài danh sách NCC chuẩn** (khi danh sách có tên); **tạm ứng > Y%** (mặc định 50%). Tên NCC so sánh sau khi chuẩn hóa (bỏ khoảng trắng thừa, không phân biệt hoa / thường) nên gõ lệch một chút không bị tính là NCC mới. Người không có quyền xem giá vốn không thấy số giá vốn trong lý do.
Quy trình "Đơn mua hàng vượt thẩm quyền Phòng Mua" (nhóm Mua hàng) có người duyệt cố định là Ban Giám đốc (sửa được SLA); vắng mặt thì dùng Ủy quyền duyệt.

### Không tự duyệt khi vượt thẩm quyền
Người đề xuất và người đã sửa NCC / đơn giá / dòng hàng không thấy đơn trong hàng chờ và không duyệt được (kể cả khi tắt chính sách "Không tự duyệt"). Ngoại lệ: Giám đốc duy nhất khi bật "Giám đốc duy nhất được tự duyệt" — đơn ghi `selfLog`, nhật ký bảo mật ghi WF_SELF_APPROVE.

### Lưu vết & ngày về
- Phòng Mua sửa đề xuất đã gửi: mỗi thay đổi 1 dòng `revisions[] { at, by, field, sku, oldValue, newValue, reason }`; đổi NCC / đơn giá / số lượng / bỏ dòng / dời ngày về đã có **bắt buộc lý do**. Khối "Lịch sử chỉnh sửa" trong bảng trượt chi tiết. Báo người đề xuất khi đổi NCC hoặc ngày về muộn hơn ngày cần hàng.
- So sánh 2–3 báo giá NCC (số tiền, thời gian giao, ghi chú, tệp đính kèm lên kho riêng `crm-attach/<dn>/supply/<mã PO>/`) + nhận xét chọn NCC.
- `etaOriginal` chốt lúc đặt hàng, không ghi đè; `etaCurrent` + `etaHistory[] { at, by, from, to, reason }` khi "Dời ngày về" (báo người đề xuất, Sales của đơn bán, Sales phụ trách dự án).
- Cảnh báo (hàm thuần `etaAlert`): Còn ≤ 2 ngày / Về hôm nay / **Trễ X ngày** (đỏ). Màn Đề xuất & PO: lọc nhanh Tất cả / Chờ mua hàng / Chờ BOD duyệt / Đang về / **Trễ hạn** (badge đỏ đếm số), PO trễ lên đầu, dải cảnh báo đỏ. Đơn bán và hồ sơ dự án hiện danh sách đề xuất / PO kèm cảnh báo.
- Nhập kho từng phần ngay trong bảng trượt (Đặt / Đã nhận / Còn thiếu / Nhận lần này) hoặc theo đợt hàng như cũ; tồn tự do / giữ chỗ / lịch sử kho giữ nguyên cách tính. "Đang đặt Hãng" (Sản phẩm, Trợ lý AI) chỉ tính PO đã đặt, chưa về đủ.

### Máy chủ (`supabase-v66.sql`, trigger `po_guard`)
Đề xuất mới phải có trạng thái và đứng tên chính người tạo; Phòng Mua tự đặt hàng chỉ khi máy chủ tính lại thấy trong thẩm quyền (`po_route_reasons`, cùng công thức app); đơn chờ Ban Lãnh Đạo chỉ Giám đốc / quản trị doanh nghiệp / người được Giám đốc ủy quyền duyệt, chặn tự duyệt; sau khi đặt khóa NCC, giá, số lượng, ngày về gốc, điều khoản; lịch sử chỉ được thêm; từ chối / hủy / chốt thiếu bắt buộc lý do; nhập kho chỉ PO đã đặt. `$/purchaseCfg` chỉ Giám đốc / quản trị doanh nghiệp ghi được.

### Tệp
Mới: `src/crm/lib/domain/purchase.ts` (logic thuần, không 'use client'), `src/crm/modules/supply/purchase-form.tsx`, `src/crm/modules/supply/purchase-drawer.tsx`, `src/crm/modules/settings/purchase-authority.tsx`, `supabase-v66.sql`, `scripts/cai-dat-v66.ps1`.

## Cập nhật v65 — AI Copilot Bước 2 + Bước 3 (15/12)

Không đổi định khoản, luồng duyệt, quy tắc không tự duyệt. Mọi truy vấn chạy bằng JWT người hỏi (RLS), không dùng service_role. Không có SQL mới, không có biến môi trường mới, không đổi phiên bản dữ liệu (DATA_VERSION giữ 33 nên quay lại v64 không bị khóa dữ liệu).

### Bước 2 — 4 công cụ đọc (cùng hàm tính với app)
- `marketing_hub__get_campaign_roi`: đã chi / ngân sách, lead, chốt, doanh thu, CPL, ROI theo chiến dịch hoặc theo tháng — `campaignStats()` trên "lead của tôi" như tab Ngân sách.
- `marketing_hub__get_content_tasks`: nhiệm vụ nội dung theo ngày / tháng / trạng thái / người phụ trách (mã, họ tên hoặc email); trạng thái thực tế bằng `taskStatusOf()`. Enum trạng thái đủ 5 giá trị (thêm "Đã duyệt").
- `alux_production__check_production_status`: giai đoạn đơn (`jobStageOf`), câu trạng thái (`jobDetailOf`, giờ Việt Nam), tiền đã thu / còn phải thu, từng lệnh sản xuất (% hoàn thành, trễ hạn, vật tư cần / đã xuất, bản vẽ), lắp đặt gần nhất. Xem được màn Sản xuất thì thấy mọi lệnh; chỉ xem được Đơn hàng thì theo phạm vi đơn (`jobInScope`).
- `alux_production__get_installation_schedule`: lịch lắp đặt / nghiệm thu trong khoảng ngày (mặc định tuần này), đội, lỗi còn tồn, trạng thái `installView()`, kèm lệnh đã xong chưa hẹn lắp.
- Skill Sản xuất & lắp đặt bật lại; Skill Marketing Hub hết công cụ khung.

### Bước 3 — 2 công cụ ghi, phải xác nhận
- `sales_crm__create_quote_draft`: tạo **nháp báo giá** (bảng mới `aiQuoteDrafts`), giá theo bảng giá của loại khách (`TX_TYPE[guessTx(phân khúc)]`, `tierPrice()` như Soạn báo giá). Không ghi thẳng vào `quotes`: báo giá thật vẫn do nhân viên bấm Tạo báo giá nên duyệt giá / GM% giữ nguyên. Nháp hiện ở **Khách hàng › Báo giá › Nháp từ Trợ lý AI** và link `#/<dn>/customers/<mã nháp>`; mở ra là Soạn báo giá điền sẵn, tạo xong nháp tự chuyển "đã dùng".
- `alux_production__report_material_issue`: ghi **báo cáo sự cố vật tư** (bảng mới `materialIssues`), giá trị ước tính theo giá bình quân (`stockOf()`). Không tự trừ tồn. Kho xem ở **Kho vật tư › Sự cố vật tư** (bảng trượt bên phải): Xác nhận / Không đúng (người báo không tự xác nhận, Giám đốc được và có nhật ký), rồi Lập phiếu kiểm kê như thường.
- Cả 2 bảng mới khai báo trong `KEYED_COLLS`. `records_cf_guard` và các guard kế toán v58 không áp cho 2 bảng này (chỉ áp đơn bán / khách / lead / sản phẩm / nhiệm vụ nội dung / bút toán / yêu cầu hóa đơn / cấu hình kế toán), chính sách `can_write` của doanh nghiệp vẫn áp dụng.
- Chống ghi trùng: cùng người, cùng nội dung trong 10 phút thì dùng lại bản đã ghi.

### Cơ chế xác nhận mới (lõi Copilot)
- Công cụ ghi có `preview`: trước khi hỏi xác nhận, lõi tính bản xem trước CHỈ ĐỌC (khách, dòng hàng, giá, tồn khả dụng, giá trị…). Đầu vào sai (mã hàng không có…) thì báo lỗi luôn, không hỏi xác nhận.
- App hiện **thẻ xác nhận** dưới câu trả lời của Trợ lý AI; bấm Xác nhận gửi `POST /api/chat` với `execute: [{ tool, input }]` — chạy đúng đầu vào đã xem, không qua AI (AI không đổi được tham số sau khi người dùng duyệt). Cách cũ `confirmed: [tool]` vẫn chạy. Lịch hẹn (`add_calendar_event`) giữ hành vi cũ.
- `scripts/copilot-test.mjs ask "…" --yes` = bấm Xác nhận từ dòng lệnh (đặt `--yes` sau câu hỏi).

### Tách lõi dùng chung (không đổi kết quả app)
Chép nguyên văn sang `src/crm/lib/domain/`: `TASK_STATUS`, `CAMP_STATUS`, `WRITER` (marketing); `INSTALL_VIEW`, `installView`, `DESIGN_STATUS` (workshop); `TX_TYPE`, `PRICE_TIER`, `tierPrice`, `guessTx` (sales). `core.tsx` xuất lại đúng tên cũ.

## Cập nhật v64 — AI Copilot Bước 1: 3 công cụ đọc (15/12)

Chỉ ĐỌC dữ liệu, không thêm công cụ ghi; không đổi định khoản, luồng duyệt, quy tắc không tự duyệt. Mọi truy vấn chạy bằng JWT người hỏi (RLS tách doanh nghiệp), không dùng service_role. Không cần SQL mới, không cần biến môi trường mới.

### 1. `admin_ops__get_pending_approvals` — việc đang chờ tôi duyệt
- Đủ **17 loại** của Trung tâm phê duyệt (thêm Phân lead, Phiếu thu, Nộp tiền mặt, Nội dung, Phiếu kho, Đơn bán, Tiền thu đơn bán, Báo giá xưởng, Bản vẽ, Đề nghị tự tạo). Enum `kind` trong `tools/schema.ts` khớp `ApprovalKind` (kiểm tra lúc biên dịch).
- Không viết lại luật duyệt: tách phần "chọn việc + bước quy trình" của `useApprovalQueue` thành hàm thuần `approvalCandidates()` (`src/crm/lib/domain/approvals.ts`). App và Trợ lý AI gọi cùng hàm (người duyệt theo bước, ủy quyền, nghỉ phép, quá hạn chuyển cấp trên, không tự duyệt, Giám đốc duyệt thay).
- Máy chủ chạy giờ UTC nên đọc ngày giờ theo giờ Việt Nam (`VN_CLOCK`); trả hạn xử lý, cờ quá hạn, bước k/n, "duyệt thay" / "đã chuyển cấp trên". GM% chỉ hiện khi có quyền `price.viewCost`. Xem hàng chờ của người khác: chỉ Giám đốc / quản trị 3A.

### 2. `sales_crm__get_product_inventory` — tồn kho và giá
- Cùng cách tính với thẻ sản phẩm / màn Kho (`stockFigures`): **Thực tế** = tồn tự do + hàng giữ chỗ; **Khả dụng** = tồn tự do − phiếu xuất chờ duyệt (lưu ý: `skus.stock` đã là tồn tự do, hàng giữ chỗ trừ ra lúc giữ, nên không trừ thêm lần nữa). Thêm theo từng kho, giữ chỗ cho dự án, **đang đặt Hãng** (PO chưa về), mức tồn so Min/Max.
- Giá như catalog.tsx: bán lẻ; đại lý / dự án trống thì theo bán lẻ. Giá vốn và % lãi gộp chỉ trả khi có quyền `price.viewCost`. Chặn nếu tài khoản không xem được phân hệ Sản phẩm.
- Tìm không dấu: đúng mã > mã bắt đầu bằng > cả cụm > đủ mọi từ; chỉ trả "gần đúng" khi không có mã nào khớp đủ. Hàng lưu trữ chỉ hiện khi gõ đúng mã.

### 3. `sales_crm__get_recent_orders` — đơn đã chốt gần nhất của khách
- Gộp đơn bán (cả dòng kiểu cũ trước v55.1), đơn Getfly, dự án đã chốt (bỏ dự án đã có đơn tương ứng), đơn xưởng đã nhận cọc (ALUX). Ghi rõ số tiền gồm VAT / trước VAT, đã thu, còn nợ, trạng thái.
- **Phạm vi giống hệt app:** khối tính "khách của tôi / đơn của tôi / lead của tôi" trong `App.tsx` chuyển nguyên văn sang `src/crm/lib/domain/scope.ts`; App và AI gọi cùng hàm (gồm phạm vi tùy chỉnh trong bảng Phân quyền, quyền xem tất cả, người liên quan của đơn). Khách ngoài phạm vi trả "không tìm thấy". Đơn bán chỉ hiện khi xem được phân hệ Bán hàng.
- `listRecordsMerged()` nhận thêm `filter` + `match` cho nhóm kiểu cũ: lọc ở cơ sở dữ liệu mà kết quả vẫn giống đọc hết rồi lọc.

### 4. Tách lõi dùng chung (không đổi kết quả của app)
Chép nguyên văn sang `src/crm/lib/domain/` (perms, workflow, sales, stock, supply, scope, approvals; thêm vào format, colls, workshop); `core.tsx`, `utils.tsx`, `business.tsx`, `getfly.tsx`, `storage.tsx` xuất lại đúng tên cũ. Màn Trung tâm phê duyệt, Kho, Sản phẩm, App (phạm vi), Đơn xưởng gọi hàm dùng chung. Quyền phía máy chủ đọc bảng Phân quyền giống App (`src/lib/ai/core/app-perms.ts`).

### 5. Kiểm thử
Xem `kiem-thu-v64/ket-qua-kiem-thu-v64.txt` trong gói: TypeScript chặt (React types thật) không thêm lỗi nào so với `main`; hàng chờ duyệt app main vs v64 trùng 100%; Trợ lý AI vs app (cùng dữ liệu, TZ Việt Nam) trùng 100% cả danh sách lẫn số tiền / hạn / người gửi; tồn kho và đơn gần đây so với chính mã app `main` trùng 100%; kiểm thử đột biến xác nhận bộ so sánh bắt được lỗi.

## Cập nhật v63 — AI Copilot Bước 0 (03/12)

Nền móng cho các bước gắn công cụ thật (Bước 1–3). Không đổi định khoản, luồng duyệt, quy tắc không tự duyệt; không thêm công cụ ghi dữ liệu. Mọi truy vấn của Copilot vẫn chạy bằng JWT người dùng (RLS lọc), không dùng service_role.

### 1. Định tuyến Skill (router)
- Từ khóa có trọng số; cụm nhiều từ được cộng điểm cao hơn từ đơn; mẫu câu (regex) cộng điểm mạnh; câu hỏi cũ trong hội thoại chỉ tính 40%.
- Sửa các ca chọn nhầm đã kiểm chứng trên `main` (27/31 → 31/31): "lịch sử mua hàng" không còn kéo Skill Điều hành (chữ "lịch"), "ROI" không còn khớp nhầm chữ "rồi" ("khách nhận hàng rồi" không vào Marketing Hub), "việc đang chờ tôi duyệt" vào Điều hành.
- Bỏ khỏi định tuyến các Skill **chưa có công cụ chạy được** với vai trò người hỏi (chỉ có công cụ khung), để không chiếm chỗ.
- Câu trả lời `/api/chat` có thêm `route: { confident, scores }` để soi vì sao Copilot chọn Skill đó.

### 2. Đọc đơn bán cũ + mới
- `listRecordsMerged()` (src/lib/ai/core/records.ts): gộp `salesOrders` lưu kiểu cũ (cả mảng trong 1 dòng) với kiểu mới (mỗi đơn 1 dòng), bản mới thắng khi trùng mã. Sửa lỗi đọc nhầm bản ghi đã xóa mềm ở dạng cũ.

### 3. Tách lõi nghiệp vụ dùng chung (không đổi kết quả)
- Hàm tính toán thuần chuyển sang `src/crm/lib/domain/` (colls, format, marketing, workshop) — không có `'use client'`, máy chủ (Copilot) dùng chung được. 24 hàm chép nguyên văn; `core.tsx`, `workshop.tsx`, `marketing-hub.tsx` xuất lại như cũ nên mã giao diện không phải sửa. Thêm `fmtDTVN` (giờ Việt Nam cho máy chủ chạy UTC).

### 4. Gemini cho toàn hệ thống (chỉ cần `GEMINI_API_KEY`)
- **Copilot (/api/chat):** adapter Gemini giữ và gửi lại `thoughtSignature` (Gemini 3 bắt buộc khi gọi công cụ nhiều bước), dùng `id` lời gọi nếu Gemini trả, bỏ phần "suy nghĩ", báo rõ khi bị chặn an toàn / gọi công cụ sai định dạng. Mô hình mặc định `gemini-3.8-flash`, mức suy nghĩ `low` (đổi bằng `GEMINI_THINKING_LEVEL`).
- **/api/ai, /api/ai/extract, /api/ai/complete:** thêm nhà cung cấp `GEMINI` (chữ, ảnh, **PDF**). Gợi ý viết tiếp dùng `gemini-3.5-flash-lite`.
- **Cài đặt › AI & trợ lý:** thẻ Gemini (Google), lựa chọn Gemini, ô Mô hình Gemini; "Tự động" hiện tên nhà cung cấp máy chủ chọn.
- **Thứ tự mặc định giữ nguyên** khi có nhiều khóa (Claude → OpenAI → Gemini). Muốn ưu tiên Gemini: `AI_PROVIDER=gemini`.
- Sửa lỗi cũ: `/api/ai` bỏ mất tệp PDF nên "đọc giấy phép kinh doanh từ PDF" ở Cài đặt › Doanh nghiệp không gửi được tài liệu.
- **Embedding (kho kiến thức):** `EMBEDDING_PROVIDER=openai|gemini` (trống: có `OPENAI_API_KEY` thì OpenAI như cũ, chỉ có Gemini thì `gemini-embedding-2`). Luôn 1536 chiều cho khớp cột. Mỗi đoạn ghi kèm mô hình đã nhúng; tìm kiếm chỉ so cùng mô hình.

### 5. SQL — chạy 1 lần trên Supabase (sau `ai-copilot.sql`)
`supabase-v63-kb-embed-model.sql`: thêm cột `kb_chunks.embed_model` (đoạn cũ nhận nhãn `openai:text-embedding-3-small`), chỉ mục, hàm `match_kb_chunks_v2(..., p_model)` và `kb_embed_stats(tenant)` (SECURITY INVOKER — RLS vẫn lọc). Hàm cũ `match_kb_chunks` giữ chữ ký, chỉ so đoạn OpenAI để bản v62 đang chạy không so lẫn mô hình. Chạy lại nhiều lần không sao; không xóa / sửa nội dung dữ liệu. Có đoạn hoàn tác ở cuối tệp.
- Đổi nhà cung cấp embedding: chạy SQL trên → đặt `EMBEDDING_PROVIDER` → `node --env-file=.env.local scripts/copilot-test.mjs reembed --tenant <mã>` (đăng nhập Giám đốc / quản trị; `--dry` để chỉ đếm).

### 6. Biến môi trường mới (đều tùy chọn)
`GEMINI_API_KEY`, `GEMINI_MODEL`, `AI_PROVIDER`, `AI_MODEL`, `GEMINI_THINKING_LEVEL`, `EMBEDDING_PROVIDER`, `AI_COMPLETE_MODEL_GEMINI` — xem `env.local.example`. Tạo ảnh minh họa vẫn cần `OPENAI_API_KEY`.

### 7. Xác thực tên miền Zalo OA
- Thẻ `<meta property="zalo-platform-site-verification" …>` trong `src/app/layout.tsx` (React 19 tự đưa lên `<head>`; đã thử kết xuất máy chủ).
- Tệp `public/zalo_verifierHTIm5yB_6Ieh_SehyzPfDmQYt0hgr0TTEJWv.html` (cách tải tệp HTML). Sau khi Vercel triển khai, bấm Xác thực trong Zalo for Developers.

### 8. Thử Copilot theo vai trò
`node --env-file=.env.local scripts/copilot-test.mjs whoami --tenant vassh` in ra vai trò, nhà cung cấp Copilot, mô hình embedding, số đoạn theo mô hình. Lệnh `ask` cần app đang chạy (`npm run dev`, hoặc `APP_URL` = địa chỉ Vercel Preview); đổi tài khoản thử bằng `TEST_EMAIL` / `TEST_PASSWORD` (biến đặt trong terminal được ưu tiên hơn `.env.local`).

## Cập nhật v61 — Tạo đơn / chi tiết đơn theo ảnh đã duyệt, Cài đặt › Bán hàng, rà soát Cài đặt (28/11)

Không có SQL mới, không có biến môi trường mới. Dữ liệu mới nằm trong bản ghi sẵn có: đơn bán (`email`, `contact`, `recvPhone`, `dept`, `watchers`), khách hàng (`phone`, `email`, `contacts[]`), cấu hình doanh nghiệp (`mfgConfig.saleOrigins`, `mfgConfig.saleDefaults`). Đơn / khách cũ không cần chuyển đổi: trường còn trống thì đọc theo dữ liệu cũ. Không đổi định khoản, luồng duyệt, quy tắc không tự duyệt. Ảnh chạy thật trong `anh-v61/`.

### 1. Tạo đơn hàng (ảnh 01–03, 06, 10–13)
- **Liên hệ trên đơn:** nhập thẳng **Người liên hệ**, **Điện thoại**, **Email nhận hóa đơn** trong khối Thông tin khách hàng. Khách trong danh bạ thì điền sẵn từ hồ sơ (liên hệ chính), sửa được cho riêng đơn đó. Khi sửa khác hồ sơ, hàng tiêu đề hiện thêm ô **Lưu liên hệ vào hồ sơ** (chỉ với người có quyền sửa khách, mặc định không tích).
- **Email ghi trên đơn** được điền sẵn khi **Gửi email** và khi **Yêu cầu xuất hóa đơn** (nhất là khách lẻ).
- **Điện thoại khách tách riêng khỏi điện thoại người nhận hàng** (đơn cũ chưa tách thì dùng số điện thoại trên đơn).
- **Ô Xuất hóa đơn thuế** gọn trên hàng tiêu đề "Thông tin khách hàng", không còn dòng riêng / ghi chú.
- **Nguồn đơn hàng** chọn trong danh mục ở Cài đặt › Bán hàng; nút **+** cạnh ô để thêm nhanh (thêm vào cùng danh mục, có ghi nhật ký).
- **Công nợ khách** chỉ hiện khi khách đang có công nợ.
- **Thông tin thanh toán:** bỏ ghi chú dưới tiêu đề, nhãn và ô nhập thẳng cột; dòng "Cần duyệt" chỉ hiện khi đơn cần duyệt.
- **Người thực hiện / Phòng ban** mặc định theo tài khoản tạo đơn; người có quyền quản lý đơn (`sale.manage`) đổi được hoặc chuyển cho người khác.
- **Giao hàng mặc định "Tại kho"** (đổi được ở Cài đặt › Bán hàng).
- **Bảng chọn sản phẩm** (theo mẫu ảnh đính kèm): ảnh, `MÃ - Tên (ĐVT)`, nhóm, hãng, đơn giá (đánh dấu "giá đã bán" khi lấy theo lần bán trước), tồn; 5 dòng / trang; **Thêm mới** giữ dòng nhập tự do. Mở ở ô tìm nhanh trên đầu bảng **và ở ô Mã / Tên của từng dòng** (gõ để lọc, Enter chọn dòng đầu, Esc đóng; gần cuối màn hình thì mở lên trên, đi theo ô khi cuộn).

### 2. Thêm nhanh khách hàng (ảnh 04–05)
- Một hộp thoại, 3 thẻ: **Khách hàng** (tên, MST + tra cứu, mã khách tự sinh, điện thoại, email, địa chỉ, nhóm, nguồn khách có nút +, mối quan hệ, khu vực, phòng ban, người phụ trách) · **Người liên hệ** (nhiều người: danh xưng, họ tên, chức vụ, điện thoại, email, sinh nhật, giới tính, ghi chú, nhận email, liên hệ chính) · **Công nợ & khác** (hạn mức, công nợ, doanh số, hạng, trường tùy chỉnh).
- Liên hệ chính đồng bộ sang hồ sơ (`contactName / contactPhone / contactEmail`) để các màn cũ vẫn đọc đúng. Lưu lỗi thì tự mở thẻ có lỗi. Không còn popup chồng popup (bỏ hộp quản lý nguồn khách lồng nhau).

### 3. Chi tiết đơn hàng (ảnh 07–08)
- Bỏ các ghi chú: tệp đính kèm trống, ghi chú giá vốn, công nợ khách lẻ, tóm tắt hóa đơn ở khối Thanh toán, khối Lãi trên đơn. Yêu cầu chờ kế toán nay hiện ở bước **Hóa đơn thuế** của quy trình (kèm nút Mở Kế toán).
- **Người liên quan:** mỗi người một dòng kèm vai trò trên đơn (Người lên đơn, Người duyệt, Thủ kho, Kế toán…); nút **+** thêm người theo dõi (ghi lịch sử đơn, gửi thông báo); người được thêm **thấy đơn trong danh sách của mình**; bỏ được người đã thêm.
- **Nhận tại kho:** ghi "Địa điểm nhận hàng: tên kho · địa chỉ kho" (không lặp chữ "Nhận tại kho").
- Thông tin đơn có thêm Người liên hệ, Điện thoại khách, Email nhận hóa đơn, Điện thoại người nhận (sửa được ở "Cập nhật thông tin").

### 4. Cài đặt › Bán hàng (mới — ảnh 09)
- **Mặc định khi lên đơn:** nguồn đơn hàng, kho xuất, giao hàng, phương thức thanh toán; số ngày công nợ dùng chung với Kế toán & công nợ (nút Sửa chuyển sang đó, không khai báo 2 nơi); ô Xuất hóa đơn thuế: **tự tích khi chọn khách có MST** (mặc định bật) và **tích sẵn cho mọi đơn mới, kể cả khách lẻ**. Nút Lưu / Hủy, ghi nhật ký `SALE_SETTINGS`.
- **Danh mục nguồn đơn hàng:** thêm / sửa / ngừng dùng / xóa, số đơn theo nguồn, nhãn **Mặc định**. Nguồn đã có đơn chỉ ngừng dùng được (đơn cũ giữ tên nguồn); nguồn mặc định không xóa / ngừng dùng được cho tới khi chọn nguồn mặc định khác.
- Chỉ người có quyền Cài đặt (Giám đốc) sửa được; Tổng quan cài đặt có thêm mục Bán hàng.

### 5. Rà soát toàn bộ Cài đặt (ảnh 14–17)
Đã chụp và đo cả 18 mục (và các thẻ con: Hệ thống tài khoản, AI, Zalo, Người dùng / Nhật ký phân quyền) ở 1440px và 390px. Sau khi sửa: không mục nào tràn trang, không bảng nào cuộn ngang ở 1440px.
- **Phân quyền:** trước đây tràn trang 88px ở 1440px và 404px trên điện thoại. Nay danh sách nhóm quyền nằm ngang phía trên (thành cột trái chỉ ở màn ≥ 1680px), ma trận 7 cột tác vụ cố định 78px, ghi chú chức năng dài rút gọn "…" (rê chuột xem đủ); phạm vi dữ liệu xếp 2 × 2 trên điện thoại.
- **Phòng ban & nhân sự:** tên phòng / tên nhân sự bị cắt cụt, nút chọn cột đè tiêu đề, bảng nhân sự cuộn ngang. Nay Mã phòng, SLA, Email, Chức vụ là cột thêm (bật ở nút chọn cột); trạng thái ghi tiếng Việt **Hoạt động / Đã khóa** (trước ghi Active / Inactive).
- **Quy trình & phê duyệt:** tên quy trình bị cắt cụt → đủ rộng, rút gọn "…" khi cần; SLA bước đầu là cột thêm.
- **Phân loại khách:** bảng Hạng khách hàng mất cột Thao tác → dùng hết bề ngang; tách "Khách / lead" và "Khách hiện tại / theo quy tắc" thành 2 cột riêng (quy tắc bảng v49).
- **Quỹ Hãng 3M:** ô nhập tiêu chí claim thẳng hàng; ma trận chứng từ theo hạng mục vừa khung (tên hạng mục xuống dòng trong tiêu đề, bỏ ô chọn dòng / nút chọn cột); trạng thái năm không còn bị cắt.
- **Ngân sách Marketing:** bảng hạng mục không còn mất cột CPL / Thao tác.
- **Doanh nghiệp › Phân hệ sử dụng:** nhóm Dùng chung rộng 2 cột, tên phân hệ không xuống dòng.
- **Tài nguyên:** tiêu đề không còn lặp "Tài nguyên & tài nguyên".
- **Getfly:** bảng ánh xạ ghi "Trường trong CRM" (bỏ tên cũ "App MDF"), bỏ ô chọn dòng / nút chọn cột vô nghĩa.

### 6. Sửa lỗi phát hiện khi rà soát (có từ trước v61)
- **Ngày "hôm nay" lấy theo UTC:** từ 0h đến 7h sáng giờ Việt Nam, ngày đặt hàng / ngày chứng từ ra ngày hôm trước, lệch với mã đơn `DHddmmyy`. Nay lấy theo giờ máy người dùng (`todayISO`), cùng sửa ở mẫu chứng từ, bình chọn bảng tin, ngày yêu cầu hóa đơn.
- Hộp xác nhận xóa ở các bảng danh mục ghi "[object Object]" khi cột tên có định dạng → ghi đúng tên.
- Ô tích trong form danh mục không hiện lỗi kiểm tra (bấm Lưu không có phản hồi) → hiện lỗi ngay dưới ô.
- Bảng dùng chung (`components/ui.tsx`): khi bảng phải rút gọn chữ, chữ trong khối con (tên kèm ảnh đại diện, tên + dòng phụ) nay rút gọn "…" thay vì bị cắt cụt; cột Thao tác cuối bảng chỉ còn nút chọn cột ở tiêu đề (chữ "Thao tác" vẫn có cho trình đọc màn hình) nên các cột chữ rộng hơn; thêm `colPick={false}` cho bảng ma trận / bảng tra cứu.
- **Còn để ngỏ (từ v60):** phí vận chuyển chưa được đưa vào yêu cầu xuất hóa đơn, chờ thống nhất cách xuất.
- Lưu ý phạm vi: việc "người được thêm thấy đơn" lọc ở giao diện theo phạm vi dữ liệu như mọi đơn khác; máy chủ vẫn cô lập dữ liệu theo doanh nghiệp (RLS), chưa lọc theo từng người trong cùng doanh nghiệp.

### 7. Kiểm thử (máy chạy thử, TZ=UTC) — `anh-v61/ket-qua-chay-thu.txt`
Bộ mới `t61` 43/43 đạt (gồm kiểm tra 00:30 sáng 28/11 giờ Việt Nam ra đúng ngày 28/11). Hồi quy: uk59 26, st59 44, lc59b 2, ap58 44, ap5521 41, ap553 22, ap56 32, ap563 42, ap563b 10, ap563c 5, ap57a 23, ap57b 25, ap58c 9, t58-acct 21, flow58, t60 67, t60b 12 — đều đạt, 0 lỗi giao diện. Đã cập nhật bộ cũ theo giao diện mới (người liên hệ ở thẻ riêng, "Tại kho", yêu cầu hóa đơn ở bước Hóa đơn thuế).

### 8. Tệp thay đổi
- Mới: `src/crm/components/kit/add-name-pop.tsx`, `src/crm/modules/settings/sales-settings.tsx`.
- Sửa: `modules/sales/orders.tsx`, `modules/customers/customer-360.tsx`, `modules/settings/{security-data,company,settings,my-account,permissions,workflow,mkt-budget,resources,getfly}.tsx`, `modules/page-builder/sample.tsx`, `modules/sales/templates.tsx`, `modules/home/home.tsx`, `modules/accounting/accounting.tsx`, `components/{ui,crud}.tsx`, `components/kit/index.ts`, `lib/{core.tsx,types.ts}`, `app/App.tsx`.

---

## Cập nhật v60 — Tạo đơn hàng, Chi tiết đơn hàng, tra cứu mã số thuế (27/11)

Không có SQL mới. Có **biến môi trường mới (không bắt buộc)** cho tra cứu mã số thuế, xem mục 4. Không đổi định khoản, luồng duyệt, quy tắc không tự duyệt. Ảnh chạy thật trong `anh-v60/`.

### 1. Tạo đơn hàng (theo ảnh đã duyệt, bỏ tiêu đề "Tạo đơn hàng")
- **Dải đầu trang:** chỉ còn đường dẫn `Quản lý đơn hàng \ Tạo đơn hàng` (theo từ điển ngành `useTerminology()`), nút **Quay lại** và nút chính **Lưu đơn / Lưu & gửi duyệt** (phím F9). Bỏ tiêu đề lớn và bỏ dải "Việc tiếp theo".
- **Hai cột:**
  - **Thông tin khách hàng:** tìm khách (tên, mã, SĐT, MST), tên, mã số thuế (chip "Khớp" khi trùng dữ liệu thuế), điện thoại, email nhận hóa đơn, người liên hệ, địa chỉ; **Nguồn chứng từ** (số PO / hợp đồng); tích **Yêu cầu xuất hóa đơn thuế**. Khách lẻ nay ghi được mã số thuế.
  - **Thông tin đơn hàng:** mã đơn, ngày đặt hàng, **người thực hiện**, phòng ban, **kho xuất**, nguồn đơn hàng, **tài liệu liên quan** (chọn tệp trước khi lưu, tự tải lên kho tệp riêng tư khi đơn đã có mã; lỗi tải tệp không chặn lưu đơn), công nợ hiện tại của khách.
- **Bảng Sản phẩm** toàn chiều ngang. **VAT và chiết khấu vẫn theo từng dòng** như cũ.
- **Thông tin giao hàng:** Tại quầy / Giao tận nơi / Chành xe, người nhận, điện thoại, ngày giao dự kiến, địa chỉ giao, ghi chú cho kho.
- **Khung Thông tin thanh toán:** tổng tiền hàng, phương thức thanh toán, số ngày công nợ, chiết khấu (% và số tiền, chỉ đọc), **phí vận chuyển (ô nhập duy nhất)**, thuế VAT (mức + số tiền, chỉ đọc), **Tổng cộng**, dòng báo cần duyệt / tự duyệt.
- Form sửa đơn dùng cùng bố cục (dải đầu có mã đơn + "Sửa xong phải duyệt lại").

### 2. Chi tiết đơn hàng (áp dụng mọi trạng thái: chờ duyệt, đã duyệt, đang giao, đã giao, hoàn tất, đã hủy)
- **Dải đầu:** `Mã đơn · Trạng thái`, nút Hủy đơn, **Gửi email**, Thanh toán, **In ▾** (In phiếu bán hàng, Tải Excel), **Từ chối** (mở bảng trượt Duyệt đơn, con trỏ đặt sẵn ở ô lý do), ⋯ và một nút chính theo bước hiện tại.
- **Khối phiếu "ĐƠN HÀNG BÁN · mã"** (viết hoa): bảng kẻ ô, **nhãn in đậm**, mỗi ô một trường (khách hàng, MST + "Khớp dữ liệu thuế", người thực hiện, phòng ban, địa chỉ, ngày đặt, điện thoại, phương thức thanh toán, email, kho xuất, người nhận, SĐT người nhận, địa chỉ giao, hình thức giao, chứng từ, nguồn, mã đơn, số hóa đơn).
- **Bảng hàng hóa:** gọn trong 1440px; cột Đã xuất / Trả lại / Còn lại chỉ hiện khi đơn đã có phiếu kho (Trả lại chỉ khi có hàng trả). Dưới bảng là các dòng tổng: tiền hàng, chiết khấu, phí vận chuyển, thuế VAT, hàng trả lại, **Tổng cộng / Thực tế phải thu**.
- **Điều khoản đơn hàng**, **Các thông tin bổ trợ**, **Ghi chú & hoạt động** (ô soạn, Ctrl+Enter để gửi).
- **Cột phải:** nút nhanh **Thông tin xuất hàng** (bảng trượt chỉ xem) và **Yêu cầu hóa đơn**; **Quy trình xử lý đơn hàng** theo từng bước (ngày, người làm, người có quyền duyệt bước đang chờ, người duyệt phiếu xuất kho); **Người liên quan**; **Tài liệu liên quan**; **Thanh toán** (bảng tiền + **Lịch sử thanh toán**); Lãi gộp; Công nợ.
- **Gửi email phiếu bán hàng** (bảng trượt): máy chủ đã cấu hình SMTP thì gửi kèm `MÃ-ĐƠN.pdf` và ghi nhật ký đơn; chưa cấu hình thì mở ứng dụng email trên máy (mailto) và ghi nhật ký "chưa xác nhận đã gửi".
- **3A Studio:** bố cục mặc định mới của trang chi tiết đơn là 9 / 3 cột. Doanh nghiệp đã có bố cục phát hành từ 3A Studio vẫn hiển thị đúng bố cục đó (thứ tự trường, độ rộng, nhãn đổi tên giữ nguyên). Màn xem trước trong Studio dùng chung component với màn vận hành. Khối Chi tiết bản ghi có thêm các trường gốc mới (MST, địa chỉ, điện thoại, email, người nhận, địa chỉ giao, hình thức giao, ngày đặt, phòng ban, phương thức thanh toán).

### 3. Tra cứu mã số thuế
- **Định dạng chấp nhận:** tổ chức 10 số, chi nhánh / đơn vị phụ thuộc 10-3 số, **cá nhân, hộ kinh doanh dùng số định danh 12 số** (áp dụng ở khách hàng, lead, thông tin công ty, báo giá, yêu cầu hóa đơn).
- **Tạo đơn:** gõ một MST chưa có trong danh bạ thì tự tra (chờ 0,45 giây sau phím cuối) và hiện kết quả ngay trong danh sách gợi ý, với 2 lựa chọn **Chỉ điền vào đơn** hoặc **Tạo khách & dùng cho đơn**. Chọn khách đã có MST thì tự tra lại khi chưa tra hoặc lần tra gần nhất đã quá 30 ngày; tên / địa chỉ khác dữ liệu thuế thì báo lệch, có nút **Dùng tên này / Dùng địa chỉ thuế** (chỉ người có quyền sửa khách mới ghi vào hồ sơ khách; người không có quyền chỉ dùng cho đơn).
- **Form khách hàng:** nút Tra cứu cạnh ô MST.
- **Yêu cầu xuất hóa đơn:** chọn loại người mua **Tổ chức / Hộ KD, cá nhân / Không có MST**, ô MST đổi theo loại (tổ chức không nhận 12 số), có nút Tra cứu.
- Kết quả tra **chỉ là gợi ý**: người dùng bấm mới ghi. Khi ghi, hồ sơ khách lưu thêm `taxInfo` (tên, địa chỉ, tình trạng, nguồn, thời điểm tra) để lần sau không tra lại.
- Luôn có liên kết mở **trang tra cứu của Cục Thuế** (`tracuunnt.gdt.gov.vn`) để tự đối chiếu. Trang này có mã xác nhận nên phần mềm không gọi tự động được.

### 4. Máy chủ: `POST /api/tax/lookup` (mới) — biến môi trường (không bắt buộc)
- Bắt buộc phiên đăng nhập là thành viên doanh nghiệp (`authorize` bằng access token của người dùng, không dùng service_role); giới hạn số lần tra / người / phút; khóa nguồn dữ liệu chỉ nằm trên máy chủ.
- Mặc định dùng API tra cứu doanh nghiệp công khai của **VietQR** (`https://api.vietqr.io/v2/business/{code}`), không cần khóa. Đây là nguồn bên thứ ba, không phải cổng của Cục Thuế; số định danh cá nhân 12 số thường không có trong nguồn này (phần mềm báo "Không tìm thấy" và gợi ý mở trang Cục Thuế).
- Đổi nguồn (VD cổng tra cứu của nhà cung cấp hóa đơn điện tử) bằng biến trong `env.local.example`; thêm hậu tố `__<MÃ_DOANH_NGHIỆP>` để mỗi doanh nghiệp dùng nguồn riêng:

  | Biến | Ý nghĩa |
  |---|---|
  | `TAX_LOOKUP_URL` | mẫu địa chỉ có `{code}`, chỉ nhận https |
  | `TAX_LOOKUP_KEY` | gửi ở header `x-api-key` |
  | `TAX_LOOKUP_CLIENT_ID` | gửi ở header `x-client-id` |
  | `TAX_LOOKUP_RATE_PER_MIN` | số lần tra / người / phút (mặc định 20) |
  | `TAX_LOOKUP_DISABLED=1` | tắt tra cứu |
- `/api/integrations` trả thêm `tax: true/false` để giao diện biết có tự tra hay không.

### 5. Sửa lỗi phát hiện khi rà soát
- Gõ phí vận chuyển rồi đổi lại "Tại quầy": phí không còn bị cộng vào tổng đơn (lỗi có từ trước).
- Điện thoại: danh sách đơn và bảng sản phẩm form tạo đơn làm trang tràn ngang do nhãn ẩn ở cột cuối thoát khỏi khung cuộn (lỗi có từ trước). Bảng tồn kho trong chi tiết đơn nay cuộn trong khung.
- Ô MST trên form khách hàng giữ đúng nhãn "Mã số thuế *" cho trình đọc màn hình; ô Phí vận chuyển có nhãn.
- Yêu cầu xuất hóa đơn: dòng "Lấy từ hồ sơ khách hàng" chỉ hiện khi ô còn đúng giá trị ban đầu; người mua khác khách đặt thì không ghi kết quả tra của người mua vào hồ sơ khách.
- Gửi email bằng ứng dụng trên máy (chưa có SMTP) nay ghi vào nhật ký đơn.
- **Còn để ngỏ (có từ trước v60):** phí vận chuyển chưa được đưa vào yêu cầu xuất hóa đơn, nên tổng yêu cầu hóa đơn thấp hơn tổng đơn đúng bằng phí vận chuyển. Chưa sửa ở v60 vì đụng định khoản doanh thu / thuế; cần thống nhất cách xuất trước.

### 6. Tệp thay đổi
- Mới: `src/crm/lib/taxcode.ts`, `src/crm/components/kit/tax-lookup.tsx`, `src/app/api/_lib/tax.ts`, `src/app/api/tax/lookup/route.ts`.
- Sửa: `modules/sales/orders.tsx` (form tạo / sửa đơn, chi tiết đơn, yêu cầu hóa đơn, gửi email), `modules/page-builder/{fields,views,sample}.tsx`, `lib/core.tsx` (`MST_RE`, `lStarterSale`, danh sách trường gốc), `lib/types.ts` (`Customer.taxInfo`, `CustomerFormOpts`), `app/App.tsx`, `modules/customers/customer-360.tsx`, `modules/leads/lead-form.tsx`, `modules/settings/company.tsx`, `modules/sales/quote.tsx`, `components/ui.tsx` (`MoneyInput` nhận `label`), `components/kit/index.ts`, `src/app/api/integrations/route.ts`, `env.local.example`.


## Cập nhật v59 — Lọc trạng thái 2 lớp toàn CRM + Lô C: phân hệ nghiệp vụ (27/11)

Không có SQL mới, không có biến môi trường mới, không đổi dữ liệu hay logic nghiệp vụ. Ảnh trước / sau trong `anh-v59/lo-c/`.

### 1. Lọc trạng thái 2 lớp (dùng chung: `components/kit/status-filter.tsx`)
- **Thanh lọc nhanh:** "Tất cả" luôn đứng đầu bên trái + tối đa 5 trạng thái chính, nút bo tròn, **không còn chấm màu**, có số đếm.
  - **Desktop:** trạng thái thừa gom vào **"Thêm ▾"**. Khi chọn một mục trong đó, nút đổi thành tên mục đang chọn. Hàng công cụ hẹp (nhiều nút thao tác) thì nút chính cuối tự chuyển vào "Thêm" chứ không bị cắt. Có thẻ đang lọc thì cũng nhường chỗ để thanh công cụ giữ 1 dòng.
  - **Mobile:** hiện đủ trạng thái, cuộn ngang.
- **Phễu lọc:** danh sách **đủ trạng thái, chọn nhiều** (ô tích). Chọn trong phễu thì **thẻ tên trạng thái hiện ra thanh công cụ kèm ✕** để bỏ nhanh; từ 3 trạng thái trở lên gộp 1 thẻ "3 trạng thái". Số trên nút phễu tính cả trạng thái đã tích.
- Chọn nhanh và chọn trong phễu loại trừ nhau: chọn bên này thì bỏ bên kia. Phễu tích sẵn trạng thái đang chọn nhanh.
- **Tên dài rút gọn** trên nút / thẻ (tên đầy đủ vẫn ở phễu, Thêm ▾ và khi rê chuột), khai báo `short` ngay trong từ điển trạng thái:

  | Tên đầy đủ | Tên rút gọn |
  |---|---|
  | Chưa thanh toán | Chưa thu |
  | Đã thanh toán | Đã thu |
  | Công tác & giải trình công | Công tác |
  | Chi & claim quỹ MDF | Quỹ MDF |
  | Giá & chiết khấu | Giá & CK |
  | Thu tiền & nộp quỹ | Thu tiền |
  | Nội dung marketing | Marketing |
  | Kho, đơn bán & xưởng | Vận hành |
  | Khảo sát / Nghiệm thu công trình | Khảo sát / NT |
  | Đi công tác ngoại tỉnh / Hãng | Công tác |
  | Nghỉ việc riêng / Đi muộn có lý do | Nghỉ / đi muộn |
  | Chờ Sales tiếp nhận | Chờ tiếp nhận |
  | Khảo sát & báo giá | Khảo sát |
  | Đã nghiệm thu, chờ thu tiền | Chờ thu tiền |
  | Hoàn tất, bảo hành | Bảo hành |
  | Quy chế & Chính sách chung | Quy chế |
  | Chưa đủ điều kiện | Chưa đủ ĐK |
- **Áp dụng:**
  - Có phễu sẵn, nay thêm chọn nhiều: Công việc (9 loại yêu cầu), Lịch công tác, Lead (Phân lead, Data MKT), Dự án, Khách hàng, MDF, Tài liệu.
  - **Bán hàng** VASSH và Lệnh SX ALUX: hàng tab gạch chân đổi thành thanh lọc nhanh. Phễu "Bộ lọc" có thêm mục "Trạng thái đơn" (chọn nhiều, áp dụng cùng nút Tìm kiếm). Tùy chọn thứ tự / ẩn tab trạng thái của 3A Studio vẫn giữ.
  - **ALUX:** Đơn hàng (7 trạng thái + lối tắt "Đang xử lý", có phễu riêng), Sản xuất, Lắp đặt, Quyết toán hoa hồng.
  - **Khác:** Kế toán (Yêu cầu xuất hóa đơn, Đối chiếu đơn hàng), Công nợ, Danh bạ, Kho.
  - Ô chọn trạng thái trùng trong phễu được bỏ.
  - Ô chọn để trần trong phễu được thêm nhãn và giãn đủ khung.
  - Lịch công tác bỏ ô "Nhân sự" bị lặp ở hàng công cụ; ô này vẫn còn trong phễu.
- Console › Bộ giao diện có mục mẫu "StatusBar — lọc trạng thái 2 lớp".

### 2. Lô C — phân hệ nghiệp vụ VASSH + ALUX
- **Thanh tiến trình chung (WorkflowStepper):**
  - **Chi tiết đơn bán:** "Quy trình xử lý" và "Quy trình duyệt" dùng bản dọc. Bước song song (Hóa đơn thuế, Thanh toán) có vòng nét đứt. Đơn **không được duyệt** thì bước Duyệt đơn hiện **"vướng"** (đỏ).
  - **Đơn hàng ALUX:** thanh tiến độ 6 bước dùng bản ngang. Báo giá cuối chưa được duyệt giá (lãi gộp dưới ngưỡng quy trình "Báo giá xưởng lãi gộp thấp", mặc định 25%) thì bước **Báo giá "vướng"** kèm "Lãi gộp 18,2% · chờ duyệt giá". Đơn trượt dừng ở bước đã tới, các bước sau "bỏ qua". Quy tắc duyệt / không tự duyệt giữ nguyên.
- **Sản phẩm:**
  - Hàng tab còn 2 chế độ xem: Sản phẩm / Danh mục nháp.
  - Tình trạng tồn (Tất cả · Còn hàng · Hết hàng · Lưu trữ) dùng thanh lọc nhanh.
  - Kho, thương hiệu, phân loại, mức tồn gom vào nút phễu có số đếm; "Lọc nâng cao" ở chân phễu.
  - Nhãn đang lọc dùng thẻ ✕ chung.
  - Bộ lọc đã lưu (⭐) nằm cạnh phễu trên điện thoại.
- **Kho:**
  - Tồn kho: "Tất cả" lên đầu, ô tìm cùng chiều cao 32px, mã kho so sánh có nhãn "So sánh kho".
  - Phiếu kho: ô Kho vào phễu, trạng thái phiếu thành thanh lọc nhanh. Nút "Xem" (phiếu chờ duyệt) vẫn chuyển đúng trạng thái.
- **Lead › Điều phối:**
  - Nút thao tác (Phân phòng / Chỉ định / Tiếp nhận) không còn bị cắt.
  - Cột SLA không bị co. Quá hạn từ 24 giờ hiện "Quá 11 ngày 3 giờ" thay cho "Quá 267:13:15" (cách hiển thị của trang Công việc). Hạn báo giá quá hạn trên Dự án dùng cùng cách hiển thị ("Quá 10 ngày 10 giờ").
  - Cột Nhu cầu ẩn sẵn để bảng vừa 1440px.
- **Dự án:** cột Hạng mục ẩn sẵn (bật lại trong nút chọn cột), để bảng vừa 1440px khi cột thao tác và cột hạn báo giá không còn bị co.
- **Bảng dùng chung:**
  - Tiêu đề cột cuối dạng `<span>Thao tác</span>` (căn phải) nay được nhận là cột thao tác: không bị co, không ẩn được, không xuất CSV (9 bảng).
  - Ô có đồng hồ SLA không bị co.
- **Bán hàng:** cột Ghi chú ẩn sẵn (bật trong Cột hiển thị) để bảng đơn vừa 1440px. Người đã tự chọn cột thì giữ lựa chọn cũ.

**Kiểm tra:**
- TypeScript không lỗi, kể cả strict.
- Bộ thử mới:
  - lọc 2 lớp `rt/st59.js` 44 / 44;
  - thanh tiến trình "vướng" `rt/lc59b.js` 2 / 2.
- Bộ giao diện 26 / 26.
- Hồi quy 253 / 253: ap58 44, ap5521 41, ap553 22, ap56 32, ap563 42, ap563b 10, ap57a 23, ap57b 25, ap563c 5, ap58c 9.
- Node kế toán 21 / 21.
- Luồng đơn hàng → xuất hóa đơn 0 lỗi.
- 50 màn hình × 2 doanh nghiệp: 0 bảng cuộn ngang ở 1440px. 17 phân hệ nghiệp vụ chụp thêm ở điện thoại 390px: không trang nào tràn ngang.
- Bộ thử Kế toán (ap58, ap58c) chạy với giờ UTC, vì từ 0h đến 7h giờ Việt Nam ngày của bộ thử và trình duyệt lệch nhau 1 ngày (không phải lỗi phần mềm).

## Cập nhật v59 — Đợt 2, Lô B: Tổng quan + Không gian làm việc (26/11)

Rà toàn trang 7 màn hình × 2 doanh nghiệp (Tổng quan, Bàn làm việc, Công việc, Lịch công tác, Tin nhắn, Danh bạ, Tài liệu), ảnh trước / sau trong `anh-v59/lo-b/`. Bộ lọc trạng thái **giữ nguyên như cũ** (chờ chốt kiểu hiển thị).
- **Tin nhắn:** tên kênh / người chat ở đầu khung không còn bị cắt ("Kê…" → "Kênh chung"): ô "Tìm trong kênh" gọn hơn, nút AI tóm tắt chỉ còn biểu tượng ở màn < 1536px (giữ tên khi rê chuột, đọc màn hình).
- **Tài liệu:** nút chính "Tải lên" chuyển lên hàng tab (cùng chỗ với Thêm lịch, Thêm lead…), không lẫn trong hàng lọc; cột Phạm vi, Phiên bản ẩn sẵn → tên tài liệu, danh mục hiện đủ.
- **Danh bạ:** cột Ngày sinh ẩn sẵn (tab Nội bộ) → họ tên, chức danh, phòng ban, email hiện đủ.
- **Lịch công tác:** cột Duyệt chi, Check-in ẩn sẵn → nhân sự, loại, nội dung, khách hàng hiện đủ; ngày hiển thị thống nhất `dd/mm` (trước phụ thuộc trình duyệt, có máy hiện `12-03`).
- **Tổng quan:** tiêu đề khối giữ 1 dòng ("Doanh số phòng ban" không còn xuống dòng), chú thích dài cắt "…" và xem đủ khi rê chuột.
- Cột ẩn sẵn chỉ áp cho người chưa từng tự chọn cột; bật lại trong nút chọn cột.

**Kiểm tra:** TypeScript không lỗi (kể cả strict); bộ giao diện 26 / 26; hồi quy 253 / 253 (ap58 44, ap5521 41, ap553 22, ap56 32, ap563 42, ap563b 10, ap57a 23, ap57b 25, máy chủ giả lập ap563c 5 + ap58c 9); luồng đơn hàng → xuất hóa đơn 0 lỗi; 50 màn hình, 0 bảng cuộn ngang ở 1440px.

## Cập nhật v59 — Đợt 2, Lô A: áp dụng cho toàn bộ màn hình VASSH + ALUX (26/11)

Rà 50 màn hình (25 phân hệ × 2 doanh nghiệp) ở 1440px nền sáng, ảnh trước / sau trong `anh-v59/truoc-sau/`.

- **Bảng tự vừa khung (v49):** trước có 15 bảng cuộn ngang ở 1440px (Công việc, Lịch công tác, Danh bạ, Khách hàng, Lead, Dự án, Tài liệu, Sản phẩm, Đặt hàng, Thu chi, Công nợ; ALUX: Đơn hàng 1478px, Sản xuất, Lắp đặt, Vật tư), nay **0 bảng**. `Table` dùng chung tự đo khi màn ≥ 1200px:
  - bỏ độ rộng tối thiểu cố định nếu nội dung thật vừa khung;
  - nếu vẫn tràn: chỉ cắt bớt các cột chữ dài nhất về cùng một mức trần (tối thiểu 120px), cột ngắn giữ nguyên; cột số / tiền, cột thao tác, cột có nhãn trạng thái không bị co; ô bị cắt có chữ đầy đủ khi rê chuột;
  - màn hẹp hơn 1200px giữ cách cũ (cuộn ngang / thẻ trên điện thoại).
- **Cột phụ ẩn sẵn** (bật lại trong nút chọn cột, nhớ theo người dùng): Sản phẩm (Hãng, Lead-time, Tài liệu), Công việc (Phòng, Lưu ý), ALUX Đơn hàng (Địa chỉ, Tiến độ), Sản xuất (Số mục, Ngày nhận, Thiết kế), Lắp đặt (Địa chỉ). Người đã từng chọn cột thì giữ lựa chọn cũ.
- **Nhãn trạng thái pastel:** `Chip` (208 chỗ) đổi từ chấm màu sang nhãn nền pastel cùng lớp `.ui-tone-*` với StatusBadge (giữ nguyên chữ, tông).
- **Bộ lọc phễu (v49):** `FilterBar` (10 phân hệ: Công việc, Lịch công tác, Dự án, Lead, Data MKT, Khách hàng 360, Tài liệu, Báo giá, MDF, Đặt hàng) đổi nút "Bộ lọc" mở khung bên phải thành nút phễu có số đếm, bảng lọc nhỏ ngay dưới nút, nhãn bộ lọc đang bật có ×.
- **Dải số trên trang danh sách** (`StatCard`, ALUX Lead / Đơn hàng / Sản xuất / Lắp đặt / Vật tư, Kho, Đặt hàng…): thu gọn thành dòng tóm tắt (số + nhãn cùng 1 dòng, dòng phụ bên dưới), giữ đủ thông tin.
- **Tổng quan:** số KPI dùng Archivo, thay đổi so kỳ trước có mũi tên ↑↓ (không chỉ dựa vào màu), ô bấm có viền tiêu điểm bàn phím.

**Kiểm tra:** TypeScript không lỗi (kể cả strict); 50 màn hình mở được, 0 bảng cuộn ngang ở 1440px; bộ giao diện 26 / 26; hồi quy 253 / 253; luồng đơn hàng → xuất hóa đơn 0 lỗi.

**Còn làm ở Lô B / C:** đầu trang chuẩn (PageHeader) và bảng chuẩn (SmartDataTable) theo từng phân hệ; thanh tiến trình chi tiết đơn / công trình ALUX dùng WorkflowStepper.

## Cập nhật v59 — Đợt 1 (26/11)

**Triển khai**
1. Không có SQL mới, không có biến môi trường mới, không đổi dữ liệu. Nếu chưa chạy `supabase-v58.sql` thì chạy trước (sau `v56.2`).
2. Chạy `scripts/cai-dat-v59.ps1`: nhánh `v59`, tạo từ `v58` (hoặc `v57` / `v56`) nếu nhánh đó chưa gộp vào `main`.

**Giữ nguyên tuyệt đối**: logic nghiệp vụ, dữ liệu, hệ biến màu RGB trong `THEME_CSS` (Sáng / Tối, White-label), sidebar `.side-dark` Navy, font Archivo / Be Vietnam Pro / JetBrains Mono, quy tắc bảng v49. Không thêm màu mới.

### 1. Token trong `THEME_CSS` (`lib/core.tsx`)
- `--border` = viền mảnh (bằng `--line`), khai báo ở `:root`, `.light`, `.side-dark` để menu Navy nhận đúng viền của nó: dùng `border-[rgb(var(--border))]`.
- Khoảng cách lưới 4px: `--space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-5` 20 · `-6` 24 · `-8` 32 · `-10` 40. Bảng / menu dùng 1–4, thẻ 5–6, giữa các khối 6–8.
- Bo góc: badge 6px (`--radius-badge`), nút / ô nhập 8px (`rounded-lg`), thẻ 12px (`rounded-xl`), sheet 16px (`--radius-xl`).
- Chữ: nhãn 12,5 · bảng 13,5 · nội dung 14 · tiêu đề khối 15 · bảng trượt 17 · tiêu đề trang 20 (Archivo) · số KPI 26 (Archivo, `tabular-nums`).
- Trạng thái: `--hover-a` .04, `--press-a` .07, `--control-a` .12 (độ đậm của `--ink`); lớp `.ui-hover`.
- Bóng: `--shadow-xs` (thẻ nền sáng), `--shadow-pop` (popover). Thẻ chỉ dùng viền, không viền + bóng cùng lúc.
- Chuyển động `--dur-fast` 120 · `--dur` 180 · `--dur-slow` 280 ms; lớp `z` 20 / 40 / 50 / 62 / 65 / 80.
- Lớp tiện ích: `.ui-num` (chữ số đều), `.font-archivo`, `.ui-scroll` (thanh cuộn mảnh theo màu chữ, không kéo trang phía sau), `.ui-tone-*` (màu nhãn trạng thái).
- Nạp thêm font Archivo 500 / 600 (có bộ chữ tiếng Việt) cho tiêu đề trang và số KPI.

### 2. Bộ giao diện lõi `src/crm/components/kit/` (`import { … } from '../../components/kit'`)
Đặt tên thư mục `kit` để không trùng với file `components/ui.tsx` đang có.
- **PageHeader** — đường dẫn · tiêu đề (+ nhãn trạng thái) · mô tả · đúng 1 nút chính · nút phụ viền mảnh (quá 3 nút thì từ nút thứ 3 vào menu ⋯).
- **SmartDataTable** — dựng trên `Table` dùng chung: mỗi trường 1 cột, mỗi ô 1 dòng, nút chọn cột `Columns3`, sắp xếp theo cột, cột số / tiền căn phải + `tabular-nums`, **dòng tổng** đúng cột, nút **phễu lọc** có số đếm mở bảng nhỏ ngay dưới nút (Esc đóng), nhãn bộ lọc đang bật có ×, phân trang gọn, trống thì hiện EmptyState (có nút Xóa bộ lọc khi đang lọc). Bấm dòng / Enter mở chi tiết.
- **SlideOverDrawer** — bảng trượt phải: sm 480 / md 672 / lg 896 / xl 1152; đầu cố định, thân cuộn riêng, chân dính đáy (`primaryAction`, `secondaryActions`, `footerNote`); `useOverlay` nên không popup chồng popup; mở thì đưa tiêu điểm vào bảng, Tab không thoát ra, Esc / đóng thì trả về nút đã mở.
- **StatKpiCard** — nhãn · số lớn · ↑↓ % so với kỳ trước (`lowerIsBetter` cho chỉ số giảm là tốt). Dùng ở Tổng quan / báo cáo, không đặt trên đầu trang danh sách (v49).
- **StatusBadge** — 6 tông neutral / info / success / warning / danger / accent, nền pastel 12%, chữ cùng tông; nhận luôn tông cũ của `Chip` (muted / blue / teal / orange / red). Tương phản chữ đo được: nền sáng 5,6–7,0:1, nền tối 6,8–9,2:1.
- **WorkflowStepper** — ngang (đầu chi tiết, bảng trượt) hoặc dọc (cột phải): Xong / Đang làm / Chưa / Vướng / Bỏ qua, có chữ đọc màn hình cho từng trạng thái.
- **EmptyState** — giữ API cũ; thêm `icon`, tối đa 3 bước hướng dẫn, nút phụ. Minh họa nét mảnh không còn trùng id khi nhiều ô trống cùng trang.

### 3. Áp dụng ngay (không đổi API)
- `Drawer` cũ (16 bảng trượt: Duyệt đơn, Yêu cầu xuất kho, Thanh toán, Yêu cầu xuất hóa đơn, Kế toán…) giờ là `SlideOverDrawer` → tự nhận đầu cố định, cuộn riêng, giữ tiêu điểm bàn phím (vẫn render tại chỗ như cũ để khung cha "bấm ra ngoài thì đóng" không tự đóng).
- `EmptyState` cũ (88 chỗ) dùng bản mới.
- `Table`: thêm `foot` (dòng tổng). Sửa lỗi có từ trước: nút chọn cột nổi ở góc phải che tên cột cuối khi cột cuối là cột dữ liệu; nút giờ gọn (chấm cam khi có cột ẩn), số cột ẩn ghi trong bảng chọn cột ("n cột ẩn").
- Console 3A thêm tab **Bộ giao diện** (`#/console/uikit`): trưng bày token + 7 thành phần bằng dữ liệu giả lập, dùng để duyệt Sáng / Tối trước khi áp dụng vào từng module.

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Bộ giao diện 26 / 26 (Sáng / Tối, 1440 và 390px: không cuộn ngang, mỗi ô 1 dòng, tương phản, tiêu điểm bàn phím, Esc). Chạy lại toàn bộ bộ thử v55.2.1 → v58 (gồm luồng đơn hàng → xuất hóa đơn và máy chủ giả lập): xem `anh-v59/ket-qua-chay-thu.txt`.

**Đợt sau** (chưa làm ở Đợt 1): thay dần đầu trang và bảng của từng module (Bán hàng, Kế toán, Kho, Khách hàng…) sang PageHeader / SmartDataTable; đổi `Chip` chấm màu sang StatusBadge theo từng module; `SoFlow` của chi tiết đơn sang WorkflowStepper dọc.

## Cập nhật v58 (25/11)

**Triển khai theo thứ tự**
1. Supabase › SQL Editor: chạy `supabase-v58.sql` (sau `v56.2`). Chỉ thêm hàm / trigger / policy kho tệp, không đổi bảng, không đổi dữ liệu. Chạy lại nhiều lần không sao.
2. Chạy `scripts/cai-dat-v58.ps1`: nhánh `v58`, tạo từ `v57` (hoặc `v56`) nếu nhánh đó chưa gộp vào `main`.
3. Không có biến môi trường mới. Lần đầu mở bản mới nên để Giám đốc / Kế toán đăng nhập trước (chuyển yêu cầu xuất hóa đơn cũ sang bảng mới).

**Mặc định em chọn cho 3 câu anh chưa chốt** (đổi được, báo em nếu anh muốn khác)
- Hàng không qua kho (vật tư xưởng, gia công, dòng tự nhập) theo `ON_DELIVERY`: ghi doanh thu khi giao / hoàn thành đơn.
- Sổ ghi thật bắt đầu từ ngày Kế toán bấm **Bắt đầu ghi sổ** (mặc định hôm nay, chọn được ngày trước, ví dụ 01/01/2026). Chứng từ trước ngày đó chuyển thành **số dư đầu kỳ** tính theo sổ cũ; kế toán sửa được số dư đầu kỳ trước khi khóa kỳ.
- Hóa đơn điện tử: ghi tay số / ký hiệu / ngày / mẫu số / mã tra cứu + tải PDF, XML. Kết nối nhà cung cấp hóa đơn điện tử để bản sau.

### Phần A — Mục Kế toán (nhóm Tài chính)
- Dữ liệu mới, mỗi bản ghi 1 dòng (`KEYED_COLLS`):
  - `invoiceRequests` — yêu cầu xuất hóa đơn (mã `YCHĐ-yymm-nnn`, người mua, hàng hóa, tiền hàng / thuế / tổng, trạng thái Chờ xuất → Đã xuất / Trả lại → Đã hủy, số hóa đơn, tệp). Yêu cầu cũ trong đơn (`invReqs`) chuyển sang 1 lần, cùng mã; đơn vẫn giữ bản sao để màn hình / báo cáo cũ đọc như trước.
  - `journalEntries` — bút toán đã ghi sổ, mã theo nguồn: `CE:` phiếu quỹ, `SV:` phiếu kho bán, `SVC:` hàng không qua kho, `INV:` hóa đơn; ghi lại thêm `~2`, `~3`; đảo `REV:<mã gốc>`.
- Ghi sổ tự động (máy của Kế toán / Giám đốc): bút toán **lưu thật, không sửa đè**. Chứng từ gốc sửa / hủy / xóa → tự sinh bút toán đảo + ghi lại. Đổi giá vốn mã hàng không ghi lại phiếu kho đã ghi.
- **Khóa kỳ** (tab Cân đối): không ghi vào ngày đã khóa; chứng từ phát sinh trong kỳ đã khóa ghi vào ngày đầu kỳ còn mở. Chỉ Giám đốc mở lại kỳ.
- **Thời điểm ghi doanh thu** (Cài đặt › Hệ thống tài khoản › Quy tắc định khoản): Khi giao hàng (mặc định, TT99 / TT133) hoặc Khi xuất hóa đơn (ngành dịch vụ: phiếu xuất chỉ ghi giá vốn, hóa đơn ghi doanh thu + thuế). Khóa khi năm tài chính đã có bút toán doanh thu. Quy tắc `SALE_REVENUE` / `IN_SALE` giữ nguyên.
- 5 tab:
  1. **Yêu cầu xuất hóa đơn** — bảng v49 (mỗi trường 1 cột, chọn cột, phễu lọc có số đếm). Bấm dòng mở bảng trượt: người mua, hàng hóa, nhập số / ký hiệu / ngày / mẫu số / mã tra cứu, tải PDF + XML (kho riêng `crm-attach/<dn>/invoices/<mã>/`), Xuất hóa đơn / Trả lại; hóa đơn đã xuất: bổ sung tệp, Hủy hóa đơn (có lý do).
  2. **Bảng kê hóa đơn đầu ra** — theo kỳ, tách theo thuế suất, tổng doanh thu / thuế; hóa đơn hủy ghi 0; Xuất Excel.
  3. **Sổ nhật ký & Sổ cái** — nhật ký chung từ bút toán đã ghi (nguồn, đã đảo); sổ cái theo tài khoản (gồm tài khoản chi tiết): số dư đầu, phát sinh, số dư lũy kế, cuối kỳ; bấm dòng mở chứng từ gốc.
  4. **Cân đối số phát sinh** — đầu kỳ / phát sinh / cuối kỳ Nợ – Có, kiểm tra cân; Khóa kỳ; Số dư đầu kỳ (bảng trượt, tổng dư Nợ = dư Có).
  5. **Đối chiếu đơn hàng (Giao – Hóa đơn – Thu tiền)** — mỗi đơn 1 dòng (gồm thuế): đã giao, đã xuất hóa đơn, đã thu, chênh lệch; cờ Hóa đơn trước giao / Giao chưa hóa đơn / Thu vượt hóa đơn.
- Sổ nhật ký và Cân đối trong Cài đặt › Hệ thống tài khoản chuyển sang mục Kế toán (Cài đặt giữ cấu hình).
- Quyền: `acct.view` (xem), `acct.post` (xuất / hủy hóa đơn, khóa kỳ, số dư đầu kỳ) — mặc định Giám đốc, Kế toán. Không tự xuất hóa đơn cho yêu cầu của chính mình (v46); Giám đốc tự xuất được, có ghi nhật ký.
- Máy chủ (`supabase-v58.sql`), kiểm soát cả khi gọi thẳng API:
  - `journal_guard`: chỉ thêm; không sửa / xóa (chỉ đánh dấu đã đảo 1 lần); mã theo nguồn; mỗi dòng Nợ ≠ Có, số tiền nguyên dương, tổng khớp; không ghi vào kỳ đã khóa; chỉ Kế toán / Giám đốc.
  - `acct_cfg_guard`: cấu hình kế toán chỉ Kế toán / Giám đốc; mở lại kỳ chỉ Giám đốc; khóa kỳ rồi không sửa số dư đầu kỳ.
  - `invoice_req_guard`: tạo yêu cầu đứng tên chính mình; Chờ xuất → Đã xuất / Trả lại, Đã xuất → Đã hủy chỉ Kế toán / Giám đốc; không tự xuất (Giám đốc cần ghi nhật ký); hóa đơn đã xuất chỉ bổ sung tệp; không xóa.
  - Kho tệp: thư mục `<dn>/invoices/` chỉ Kế toán / Giám đốc tải lên / xóa.
- Đồng bộ: 1 bản ghi bị máy chủ từ chối không còn làm hỏng cả lượt lưu (gửi lại từng dòng; dòng bị chặn giữ lại trên máy, báo lỗi). Cấu hình chỉ Giám đốc được ghi (phân quyền, bảo mật) không còn báo lỗi lặp với tài khoản khác.

### Phần B — Chi tiết đơn hàng
- Bố cục 2 cột 8 / 4. Cột phải (Quy trình xử lý + **Người liên quan**, **Thanh toán & hóa đơn**, **Tệp đính kèm**, Lãi trên đơn, Công nợ) dính khi cuộn nếu lọt màn hình.
- Đầu trang **1 nút hành động chính đổi theo bước**: Duyệt đơn → Yêu cầu xuất kho (đơn chỉ có hàng gia công: Lệnh sản xuất) → Ghi thu (đã giao còn nợ) → Yêu cầu xuất hóa đơn (khách lấy hóa đơn). Người tự lên đơn không thấy Duyệt đơn nếu không có quyền tự duyệt (v46). Thao tác khác (Lập phiếu thu, Yêu cầu xuất hóa đơn, In, Mở báo giá, Sửa, Hủy, Xóa) vào menu ⋯.
- Cột trái: thông tin đơn (DynamicFieldRenderer), hàng hóa, thẻ **Trao đổi** / **Chứng từ & Bút toán** (phiếu kho, phiếu thu, hóa đơn + bút toán đã ghi của đơn, bút toán đảo).
- **Bảng trượt bên phải thay toàn bộ popup / trang riêng**: Duyệt đơn (kiểm tra trước khi duyệt có ô xác nhận đã xem), Yêu cầu xuất kho / Lệnh sản xuất (hàng còn phải giao, tồn khả dụng, lịch sử giao hàng), Yêu cầu xuất hóa đơn, Thanh toán (Khách trả / Hoàn tiền, lịch sử thu chi), Xem chứng từ. Mỗi lần 1 bảng, không chồng popup.
- Kế toán không xử lý hóa đơn ngay trên đơn nữa: thẻ Thanh toán báo số yêu cầu chờ, nút "Xử lý ở Kế toán".

**Kiểm tra**: TypeScript không lỗi (kể cả strict).
- Lõi kế toán (Node) 21 / 21; máy chủ SQL 48 / 48 (`anh-v58/kiem-tra-sql-v58.sql`); giao diện 44 / 44; máy chủ giả lập (PostgreSQL thật, RLS + trigger thật) 9 / 9.
- Chạy lại bộ thử v55.2.1, v55.3, v56, v56.3, v57a, v57b: 41 + 22 + 32 + 42 + 10 + 23 + 25 + 5 (máy chủ) = 200 / 200.
- Bộ thử SQL v56 / v56.2 / v55.3 cho kết quả y hệt khi có / không có `supabase-v58.sql`.

**Giới hạn đã biết**
- Giá vốn trong bút toán là giá vốn tạm tính của mã hàng lúc ghi sổ (chưa tính giá xuất kho bình quân).
- Theo `ON_INVOICE`, hàng bán trả lại chỉ ghi nhập lại kho; giảm doanh thu theo hóa đơn điều chỉnh để bản sau.
- Báo cáo tình hình tài chính (B01), kết quả kinh doanh (B02) theo mẫu thông tư: bản sau.



## Cập nhật v57 (25/11)

**Triển khai**
1. Không có SQL mới, không có biến môi trường mới. Bố cục lưu trong `_platform` như cũ (thêm trường trong JSON, đọc ngược được bố cục cũ).
2. Chạy `scripts/cai-dat-v57.ps1`: nhánh `v57`, tạo từ `v56` nếu `v56` chưa gộp vào `main`.

### V57a — Lưới & khoảng cách, khối chuyên ngành
- **Lưới trang**: "Cổ điển · hàng 56px" (như cũ) hoặc "Mịn · hàng 8px". Chuyển sang lưới 8px giữ nguyên chiều cao khối trên màn. Kéo đổi chiều cao từng 8px.
- **Khoảng cách theo token** 0 / 4 / 8 / 12 / 16 / 24 / 32px: khoảng cách giữa khối, lề trang (cài đặt trang); đệm trong, cách trên, cách dưới, khung (Thẻ / Viền / Phẳng) theo từng khối.
- **Ghi đè theo thiết bị**: khoảng cách riêng cho Máy tính bảng / Điện thoại; độ rộng riêng trên máy tính bảng; "Chiều cao theo nội dung" (đo nội dung thật, khối bên dưới tự dời).
- **5 khối chuyên ngành** (đọc quy trình, loại tài nguyên từ hồ sơ ngành):
  - Chi tiết đơn: Quy trình theo ngành (chuyển bước có lịch sử, không đổi trạng thái kế toán / kho), Tiến độ công đoạn (tích từng công đoạn, lưu vào trường của đơn).
  - Quản lý đơn: Bảng giai đoạn (kéo thẻ sang cột để chuyển bước), Lịch tài nguyên theo tuần, Bán nhanh tại quầy (lên đơn đi qua luồng duyệt như đơn thường).
- Studio xem trước khối chuyên ngành bằng chính component của doanh nghiệp với dữ liệu mẫu.

### V57b — Khung linh hoạt & Khung tự do
- **Khung linh hoạt** (`K-FlexContainer`): xếp Chữ / Nhãn / Nút / Ảnh / Đường kẻ theo hàng (tự xuống dòng) hoặc cột; khoảng cách theo token; căn; phân bố (đầu / giữa / cuối / dàn đều); phần tử "giãn chiếm chỗ trống".
- **Khung tự do** (`K-FreeformBox`): đặt phần tử theo khổ thiết kế (mặc định 720 × 160px). Bảng trượt **Sắp xếp trên khung**:
  - kéo để di chuyển, kéo góc dưới phải để đổi cỡ;
  - **hít lưới 8px**, **đường gióng** khi mép / tâm trùng mép / tâm khung hoặc phần tử khác;
  - phím mũi tên dịch 1px, Shift + mũi tên 8px;
  - **neo cạnh**: ngang Trái / Phải / Giữa / Giãn 2 bên, dọc Trên / Dưới / Giữa / Giãn 2 đầu — khung rộng / hẹp hơn khổ thiết kế vẫn giữ khoảng cách mép như lúc thiết kế;
  - khung hẹp hơn 60% khổ (điện thoại) tự xếp phần tử thành cột theo thứ tự trên → dưới.
- **Gắn dữ liệu** trong chữ, nhãn, nút: nút `{ }` chèn `{{customer.name}}`, `{{order.code}}`, `{{order.total}}`, `{{cf.<mã>}}` (trường tùy chỉnh đầu đơn đang dùng) và các trường khác của đơn (điện thoại, MST, ngày đơn, đã thu, còn phải thu, trạng thái, người lên đơn, ngày giao). Biến trang `{…}` vẫn dùng được.
  - Mã gắn sai báo ngay "Không có trường gắn".
  - Studio hiện giá trị mẫu (đơn DH201126-02); mã chưa có giá trị giữ nguyên để 3A thấy.
  - Màn doanh nghiệp: giá trị thật của đơn; thiếu giá trị hiện "—". Giá trị hiện dạng chữ thường (không chạy HTML / định dạng).
  - Dữ liệu đơn chỉ gắn được ở trang Chi tiết đơn hàng; trang khác dùng biến trang.
- Nút trong khung dùng hành động chung của trang (Quay lại, Mở trang, Liên kết, In…). Ảnh nhận địa chỉ `https://`.

**Kiểm tra**: TypeScript không lỗi (kể cả strict).
- V57a 23 / 23, V57b 25 / 25 (`anh-v57/ket-qua-chay-thu.txt`).
- Chạy lại bộ thử v55.2.1, v55.3, v56, v56.3: 137 / 137.

**Giới hạn đã biết**
- Hoàn tác (Undo) chưa trả lại thay đổi lưới / token của trang.
- Khối nghiệp vụ dạng thẻ (Thanh toán, Quy trình…) chỉ nhận cách trên / dưới và khoảng cách giữa khối, chưa nhận khung / đệm.
- Ảnh trong khung chưa có nút tải lên (dán địa chỉ https).



## Cập nhật v56.3 (25/11)

**Triển khai**
1. Không có SQL mới. Chưa chạy `supabase-v56.2.sql` thì chạy (sau `v56`).
2. Chạy `scripts/cai-dat-v56.3.ps1` (cùng nhánh `v56`).

**1. Thanh chọn tháng ở Auto Content › Kế hoạch**
- Cụm "‹ Tháng 11/2026 › · Hôm nay · Lịch tháng / Danh sách / Bảng" chuyển lên bên phải, cùng hàng với các tab Kế hoạch / Nội dung / Hình ảnh / Ngân sách / Tự động.
- Hàng trong khung lịch còn: chip trạng thái (Tất cả / Kế hoạch / Chờ AI xử lý…, giữ nguyên) bên trái, Xuất Excel · Chiến dịch · Nhiệm vụ bên phải. Lịch được thêm 1 hàng.
- Dòng gợi ý "Bấm vào một ngày để thêm nhiệm vụ…" chuyển xuống chân khung lịch.

**2. Ảnh tham chiếu tải tự do (Bước 3 của Nhiệm vụ nội dung)**
- Luôn có ô **Tải ảnh**, không cần chọn sản phẩm ở Bước 1.
- Ảnh tải lên thuộc riêng nhiệm vụ (`MktTask.refImages`), **không ghi vào danh mục sản phẩm**. Bản v56.2 tải ảnh vào sản phẩm: đã bỏ.
- Có máy chủ: ảnh nén (cạnh dài 1600px) lên kho riêng tư `crm-attach`, thư mục `<doanh nghiệp>/marketing/tasks/<mã nhiệm vụ>/`; nhiệm vụ chỉ lưu đường dẫn `attach:` (không nhúng base64). Ảnh nhỏ đọc lại có xác thực.
- Vẫn chọn được ảnh từ danh mục sản phẩm. Tổng tối đa 2 ảnh; đủ 2 ảnh thì ẩn ô Tải ảnh, bỏ 1 ảnh thì hiện lại.
- Khi tạo ảnh, bộ soạn nền dùng ảnh tải lên làm ảnh tham chiếu trước, sau đó mới tới ảnh sản phẩm.

**3. Bỏ "Đóng dấu"**
- Bỏ nhóm Đóng dấu (Logo / Tên doanh nghiệp / Không đóng). Ảnh mới mặc định không đóng dấu.
- Nhiệm vụ / bài đã lưu chọn rõ Logo hoặc Tên doanh nghiệp vẫn đóng dấu như cũ (không đổi dữ liệu cũ).

**4. Màu sắc mặc định "Màu tự nhiên"**
- Nhóm Màu sắc đổi mặc định từ "Màu thương hiệu" sang "Màu tự nhiên". 2 mẫu cài sẵn trước đây ép "Màu thương hiệu" nay để theo mặc định.
- Doanh nghiệp đã đặt mặc định riêng ở Cài đặt biến thể nội dung thì giữ lựa chọn của doanh nghiệp.

**Kiểm tra**: TypeScript không lỗi (kể cả strict).
- Giao diện 42 / 42 + Studio 10 / 10 (`anh-v56.3/ket-qua-chay-thu.txt`).
- Máy chủ giả lập (PostgreSQL thật, RLS kho tệp thật) 5 / 5: ảnh lên `crm-attach` đúng thư mục doanh nghiệp, nhiệm vụ lưu 1 dòng với `attach:`, không base64, không ghi sang doanh nghiệp khác.
- Chạy lại bộ thử v56, v56.0.1, v55.3, v55.2.1: 108 / 108.


## Cập nhật v56.2 (25/11)

**Triển khai theo thứ tự**
1. Supabase › SQL Editor: chạy `supabase-v56.2.sql` (sau `v56`). Chỉ thay hàm trigger, không đổi bảng, không đổi dữ liệu. Chưa cài v56 thì chạy `v55.1` → `v55.3` → `v56` → `v56.2`.
2. Chạy `scripts/cai-dat-v56.2.ps1` (cùng nhánh `v56`, chạy được cả khi chưa cài v56 / v56.0.1).
3. Không có biến môi trường mới.

**1. Đối tượng `content_task` trong 3A Studio**
- `contentTasks` trong yêu cầu = bộ sưu tập `mktTasks` đang dùng. Bộ này đã nằm trong `KEYED_COLLS` (mỗi nhiệm vụ 1 dòng theo `id`), nên giữ tên cũ, không chuyển dữ liệu.
- Mỗi nhiệm vụ có thêm `cf` (giá trị trường tùy chỉnh) và `productSku` (sản phẩm trọng tâm).
- Trường tùy chỉnh có đối tượng mới **Nhiệm vụ nội dung**. Mức bắt buộc ghi là **"Trước khi giao AI"**: lưu nháp luôn được, chỉ chặn lúc giao.
- 3 trang mới trong Thiết kế giao diện, mỗi trang một khối Form:
  - `content-step-1` Bước 1: Định hướng
  - `content-step-2` Bước 2: Kịch bản nội dung
  - `content-step-3` Bước 3: Cấu hình hình ảnh
- 17 trường gốc đặt được trong khối Form:
  - Bước 1: Chủ đề / ý tưởng, Kênh đăng, Ngày đăng, Sản phẩm / dịch vụ trọng tâm, Chiến dịch, Loại nội dung, Phụ trách;
  - Bước 2: Mẫu nhanh, Yêu cầu soạn bài, Thông số kênh (từ khóa, SEO), Thông số kênh mặc định, Brief chi tiết, Ghi chú thêm cho bài;
  - Bước 3: Yêu cầu hình ảnh, Ảnh tham chiếu, Cài đặt nâng cao hình ảnh, Ghi chú thêm cho ảnh.
- Bố cục mặc định chuẩn có sẵn khi 3A chưa thiết kế. 3A kéo-thả, đổi nhãn, đổi độ rộng, đặt trường tùy chỉnh vào bước bất kỳ rồi phát hành như các trang khác.
- Quy tắc ghép 3 bước:
  - Chủ đề và Kênh đăng luôn ở Bước 1;
  - mỗi trường chỉ hiện 1 lần;
  - trường tùy chỉnh mới (cờ "Form") tự vào Bước 1, trừ khi 3A đã đặt ở Bước 2 / 3;
  - Thông số kênh chưa đặt ở đâu thì tự thêm cuối Bước 2 (kiểm tra bắt buộc của kênh cần các ô này).
- Màn xem trước trong Studio dùng chung `DynamicFieldRenderer` với bảng thật. Trường gốc hiện giá trị mẫu.

**2. Bảng trượt "Nhiệm vụ mới" (Auto Content › Kế hoạch)**
- Rộng 580px. Thanh 3 bước dính trên cùng: bấm để chuyển bước, chấm đỏ là bước còn thiếu thông tin.
- Chân bảng dính: Xóa (biểu tượng) · ← Quay lại · Lưu nháp · Tiếp tục → · ✨ Giao cho AI xử lý.
- Bỏ ô "Trạng thái thủ công". Trạng thái hiện ở dưới tiêu đề. Bài đăng ngoài hệ thống: dòng nhỏ "Đánh dấu đã đăng" ở cuối Bước 1.
- **Bước 1**:
  - nút **Gợi ý tiêu đề** cho 3–5 tiêu đề để chọn ngay dưới ô (không mở thêm cửa sổ);
  - chọn **Sản phẩm / dịch vụ trọng tâm**: ảnh sản phẩm tự thành ảnh tham chiếu ở Bước 3, tên sản phẩm tự vào "Sản phẩm / mã hàng cần nhắc tới" ở Bước 2, thông số sản phẩm vào ngữ cảnh gửi AI.
- **Bước 2**:
  - Mẫu nhanh thành thanh chip ngang 1 dòng;
  - khối "Yêu cầu soạn bài" ở giữa;
  - SĐT, liên kết, hashtag cố định (kênh Facebook / Zalo) gom vào thẻ thu gọn "Kế thừa từ thương hiệu". Thẻ tự mở khi còn thiếu, có nút "Lấy lại theo thương hiệu".
- **Bước 3**:
  - Số lượng ảnh: **1 ảnh đơn / Bộ ảnh theo từng ý / Không dùng ảnh**. Nhiệm vụ cũ chọn "Tối đa 3 ảnh" vẫn ra đúng 3 ảnh;
  - Ảnh tham chiếu: sản phẩm chưa có ảnh thì có nút **Tải ảnh cho [mã]**. Ảnh lưu vào sản phẩm (cùng cách màn Sản phẩm) và tự chọn làm tham chiếu. Chỉ người có quyền quản lý sản phẩm thấy nút;
  - Cài đặt nâng cao: **Mô hình tạo ảnh** Nhanh (mặc định, `gpt-image-2.5-flare`) / Chi tiết cao (`gpt-image-2.5-sunburst`).
- Bấm Giao khi còn thiếu: về bước thiếu đầu tiên, báo tên ô cần nhập.

**3. Ngữ cảnh gửi AI**
- Lúc giao, hệ thống ghép `aiCtx` vào bản nội dung:
  - sản phẩm trọng tâm: tên, mã, thương hiệu, đơn vị, xuất xứ, thông số do 3A định nghĩa cho sản phẩm;
  - mọi trường tùy chỉnh có giá trị của nhiệm vụ, dạng "nhãn: giá trị" (nhãn theo bố cục 3A).
- Bộ soạn nền gửi kèm ngữ cảnh này ở lời gọi lập dàn ý, soạn từng mục và mô tả ảnh. Ảnh gửi đúng chế độ Nhanh / Chi tiết cao đã chọn.

**4. Máy chủ (`supabase-v56.2.sql`)**
- Trigger `records_cf_guard` nhận thêm `mktTasks` → `content_task`. Chỉ kiểm tra **kiểu dữ liệu** (số, ngày, danh sách chọn…), không chặn lưu nháp vì thiếu trường.
- RLS không đổi: nhiệm vụ vẫn theo `tenant_id` của doanh nghiệp.

**Kiểm tra**: TypeScript không lỗi (kể cả strict).
- Giao diện 43 / 43 (`anh-v56.2/ket-qua-chay-thu.txt`): bảng 33, Studio 10.
- SQL (`anh-v56.2/kiem-tra-sql-v56.2.sql`, PostgreSQL 16):
  - sai kiểu số và giá trị ngoài danh sách bị chặn;
  - nháp thiếu trường bắt buộc lưu được;
  - nhiệm vụ cũ không có `cf` lưu được;
  - doanh nghiệp khác không bị ảnh hưởng.
- Chạy lại bộ thử v56, v56.0.1, v55.3, v55.2.1: 108 / 108 đạt.


## Cập nhật v56.0.1 (25/11)

**Nguyên nhân lỗi "The model 'gpt-image-1' does not exist"**: OpenAI đã ngừng mô hình `gpt-image-1` từ 23/10/2026. Code cũ dùng tên này làm mặc định. Cài đặt vẫn báo "Đã kết nối" vì chỉ xét máy chủ có `OPENAI_API_KEY` hay không.

**Triển khai**
1. Không có SQL mới. Nếu chưa cài v56: vẫn chạy 3 file SQL theo thứ tự `v55.1` → `v55.3` → `v56` như hướng dẫn v56.
2. Vercel › Settings › Environment Variables:
   - `OPENAI_IMAGE_MODEL`: **để trống** (mặc định `gpt-image-2.5-flare`) hoặc xóa giá trị `gpt-image-1`. Nếu vẫn để `gpt-image-1`, máy chủ tự dùng mô hình mới và ghi cảnh báo vào log.
   - Tùy chọn: `OPENAI_IMAGE_MODEL_DETAIL` (mặc định `gpt-image-2.5-sunburst`).
3. Chạy `scripts/cai-dat-v56.0.1.ps1` (cùng nhánh `v56`; chạy được cả khi chưa cài v56 vì zip chứa toàn bộ code).
4. Vào Cài đặt › AI & trợ lý: thẻ "Tạo ảnh" phải báo **Sẵn sàng** cho cả 2 chế độ. Nếu báo lỗi xác minh tổ chức: platform.openai.com › Organization › General › Verify.

**1. Máy chủ (`src/app/api`)**
- `_lib/image.ts` (mới):
  - 2 chế độ: **Nhanh** = `gpt-image-2.5-flare` (mặc định), **Chi tiết cao** = `gpt-image-2.5-sunburst`;
  - ghi đè bằng `OPENAI_IMAGE_MODEL` / `OPENAI_IMAGE_MODEL_DETAIL`, theo doanh nghiệp thêm `__MA_DN`;
  - tên mô hình đã ngừng (`gpt-image-1`, `dall-e-2/3`…) tự đổi sang mô hình hiện hành.
- `ai/image/route.ts`:
  - nhận `mode: 'fast' | 'detail'`;
  - `{ check: true }` hỏi OpenAI 2 mô hình còn dùng được không (`GET /v1/models/{id}`, không tạo ảnh, không tốn phí, lưu kết quả 10 phút);
  - mô hình mới không nhận `input_fidelity` hoặc kích thước cũ thì tự bỏ tham số đó / dùng `size=auto` và gửi lại 1 lần (app vẫn cắt đúng khung đã chọn);
  - lỗi trả về thành mã có nghĩa: `image_model_unavailable`, `image_org_unverified`, `image_billing`, `image_policy`, `image_key_invalid`, `image_rate_limited`…
- `integrations/route.ts`: `models.image` / `models.imageDetail` là mô hình thực dùng.
- Khóa API vẫn chỉ ở máy chủ.

**2. Cài đặt › AI & trợ lý**
- Thẻ **Tạo ảnh** hiện 2 dòng Nhanh / Chi tiết cao, mỗi dòng có trạng thái thật: Sẵn sàng · Không dùng được · Chưa có khóa · Đang kiểm tra. Một chế độ lỗi thì báo "Dùng được 1/2 chế độ" kèm lý do tiếng Việt.
- Thêm thẻ **Thử tạo ảnh**: tạo 1 ảnh vuông chế độ Nhanh, hiện ảnh + mô hình + thời gian.

**3. Màn Auto Content › Hình ảnh (gọn lại, theo THEME_CSS)**
- Không còn gọi tên AI trên giao diện: "Tạo ảnh", "Mô tả cảnh", "Viết từ chủ đề"; bỏ biểu tượng lấp lánh.
- 2 cột cân:
  - trái là thiết lập ("Nội dung ảnh" gộp chủ đề, mô tả, ảnh sản phẩm tham chiếu; "Khung hình & phong cách"; "Xuất file & SEO" thu gọn sẵn, hiện tóm tắt tên file);
  - nút **Tạo N ảnh W × H** dính chân cột;
  - phải là **khung xem trước đúng tỉ lệ đã chọn**, dính khi cuộn, nhãn kích thước chữ mono ở góc, ảnh tham chiếu mờ phía sau khi chưa có kết quả.
- Chọn **chế độ Nhanh / Chi tiết cao** ngay trên màn (nhớ theo người dùng), kèm dòng gợi ý khi nào dùng.
- Kết quả: ảnh lớn trong khung + dải các phương án, tên file / KB / mô hình, Tải về, Lưu vào thư viện.
- Mức bám ảnh sản phẩm hiện bằng lời ("Giữ sản phẩm, đổi bối cảnh và góc chụp"…) thay cho số 0,35.
- Lỗi hiện thành thẻ tiếng Việt trong khung xem trước, có việc cần làm và nút "Mở Cài đặt tạo ảnh".
- Tạo ảnh chưa bật thật (trợ lý tắt, tính năng tắt, máy chủ chưa có khóa) thì báo trước là sẽ ra ảnh mẫu.
- Nút bỏ ảnh tham chiếu đổi sang nút trung tính.
- Nhãn SEO tiếng Việt: Mô tả ảnh (alt), Chú thích, Tiêu đề ảnh (title).

**Kiểm tra**: TypeScript không lỗi (kể cả strict, gồm route máy chủ).
- **Máy chủ 16 / 16** (`anh-v56.0.1/kiem-tra-may-chu.js`, OpenAI giả lập):
  - mặc định flare, chế độ chi tiết sunburst, `gpt-image-1` trong biến môi trường tự đổi, ghi đè theo doanh nghiệp;
  - tự bỏ `input_fidelity` / đổi `size=auto` rồi gửi lại;
  - 5 loại lỗi có nghĩa;
  - kiểm tra mô hình không tạo ảnh và có lưu 10 phút; không có khóa; `/api/integrations` trả mô hình mới.
- **Giao diện 13 / 13** (`anh-v56.0.1/ket-qua-chay-thu.txt`):
  - không còn chữ AI, SEO thu gọn, khung 3:2, nút tạo trong màn hình đầu;
  - thẻ lỗi tiếng Việt;
  - chế độ Nhanh mặc định, Chi tiết cao gửi đúng `mode=detail`, 2 phương án và chọn phương án 2;
  - Cài đặt báo "Dùng được 1/2 chế độ" và lý do; Tạo ảnh thử.
- **Còn phải xác nhận trên khóa thật của anh**: kích thước và `input_fidelity` mà 2 mô hình 2.5 nhận. Code đã tự xử lý khi bị từ chối. Bấm "Tạo ảnh thử" để xác nhận.

## Cập nhật v56 (24/11)

**Triển khai theo thứ tự**
1. Supabase › SQL Editor: chạy `supabase-v56.sql` (sau v55.1 và v55.3). Chạy lại nhiều lần vẫn an toàn, không sửa dữ liệu doanh nghiệp. Cách hoàn tác ghi ở cuối file.
2. Chạy `scripts/cai-dat-v56.ps1`: tạo nhánh `v56` (từ `v55` nếu `v55` chưa gộp vào main), build thử, đẩy lên GitHub. Mở Pull Request, xem bản Vercel Preview rồi gộp.
3. Báo mọi người tải lại trang. Dữ liệu trên máy tự nâng lên phiên bản 32 (thêm nhóm `resources`, không đổi dữ liệu cũ).

**1. Ngành nghề và bộ mẫu ngành (`IndustryProfile`, lưu ở `_platform/industryProfiles`)**
- 6 ngành chuẩn:
  - đủ bộ mẫu: `trade` (Phân phối thương mại), `mfg_install` (Sản xuất & lắp đặt);
  - mới có hạ tầng (thuật ngữ, trạng thái, loại tài nguyên): `studio`, `car_rental`, `booking`, `canteen`.
- Mỗi hồ sơ ngành gồm: từ điển thuật ngữ, quy trình trạng thái (`workflowStates`, dùng cho các khối V56.1), loại tài nguyên, trường mẫu, bố cục mẫu.
- Bản có sẵn trong code: `src/crm/lib/industry.ts`. `supabase-v56.sql` nạp đúng bản này vào `_platform` (chỉ thêm khi chưa có). 3A sửa thuật ngữ trong Console thì bản 3A thắng.
- Ngành của doanh nghiệp: `TenantReg.industry`. Chưa đặt thì theo mô hình: Xưởng = Sản xuất & lắp đặt, còn lại = Thương mại.

**2. Bộ mẫu 2 ngành trọng điểm**
- **Thương mại** — trường:
  - Tuyến giao (danh sách chọn);
  - Xe giao hàng (chọn tài nguyên, chống trùng theo Khung giờ giao);
  - Khung giờ giao (khoảng thời gian);
  - Thời hạn nợ (khách hàng, số ngày).

  "Kho xuất" và "Hạn mức nợ" dùng **trường gốc** (`wh`, `creditLimit`) đặt sẵn trong bố cục, nhãn "Hạn mức nợ". Không tạo trường trùng: kiểm tra công nợ và kế toán vẫn đọc trường gốc.

  Bố cục: Quản lý đơn hàng, Chi tiết đơn, Form lên đơn, Danh sách khách hàng, Chi tiết / form khách hàng.
- **Sản xuất & lắp đặt (ALUX)** — trường:
  - Địa chỉ công trình (bắt buộc khi lưu);
  - Khối lượng (m²);
  - Đơn giá lắp đặt / m²;
  - Giá trị lắp đặt (công thức = Khối lượng × Đơn giá);
  - Lịch lắp đặt (khoảng thời gian);
  - Đội lắp đặt (chọn tài nguyên, chống trùng lịch);
  - Checklist kỹ thuật (7 công đoạn);
  - Ảnh nghiệm thu;
  - Chữ ký nghiệm thu.

  Bố cục: Quản lý lệnh, Chi tiết lệnh (nhóm Công trình / Lắp đặt / Nghiệm thu), Form tạo lệnh.

  Thuật ngữ: "Lệnh sản xuất & lắp đặt", menu "Lệnh SX & lắp đặt", nút "Tạo lệnh". Theo phương án đã chốt, lệnh dùng luồng đơn bán; không đụng module Xưởng.

**3. Nhân bản mẫu ngành cho doanh nghiệp (3A Console › Doanh nghiệp)**
- Cột **Ngành** và mục **Ngành & mẫu ngành** mở bảng trượt bên phải, gồm: chọn ngành, xem thuật ngữ, quy trình, loại tài nguyên, danh sách trường mẫu (Mới / Bỏ qua) và bố cục mẫu.
- **Áp dụng bộ mẫu ngành** sao chép thành **bản riêng** của doanh nghiệp:
  - trường: `levels.tenants = [mã DN]`, `fromIndustry`;
  - bố cục: `tenantId = mã DN`, đã phát hành, nơi áp dụng "Riêng doanh nghiệp";
  - ghi `industryApplied` và nhật ký nền tảng.
- Không xóa gì. Trường cùng mã đã có thì bỏ qua. Áp dụng lại phải tích "Thay N bố cục riêng".
- Cùng mã trường được dùng cho nhiều doanh nghiệp khi phạm vi riêng tách biệt (mỗi DN một bản sao).
- **Thêm doanh nghiệp** có ô chọn Ngành nghề; tạo xong mở luôn bảng Ngành & mẫu ngành.
- **Studio bố cục riêng**: nút "Mở Studio" ở bảng trượt mở `#/console/design/<trang>/<id bản riêng>` (bản nháp mới: `new@<mã DN>`). Nhân sự 3A kéo thả tinh chỉnh riêng cho doanh nghiệp đó:
  - bản nháp, lịch sử, phát hành tách khỏi bố cục chung;
  - phát hành chỉ cho chính doanh nghiệp;
  - Health Check đối chiếu với đúng doanh nghiệp đó.

**4. Từ điển thuật ngữ `useTerminology()`**
- `const { t, code, profile } = useTerminology(); t('saleList')`.
- Các khóa: `module.sales`, `sale`, `saleShort`, `saleList`, `newSale`, `createSale`, `editSale`, `customer`, `resource`.
- Đã áp vào: menu trái và tiêu đề trang (phân hệ Bán hàng), tiêu đề Quản lý đơn, nút tạo mới, tiêu đề form tạo / sửa, đường dẫn quay lại ở chi tiết / duyệt / thu tiền.
- 3A sửa thuật ngữ ngay trong bảng Ngành & mẫu ngành.

**5. Tài nguyên doanh nghiệp (Cài đặt › Tài nguyên)**
- Doanh nghiệp tự thêm / sửa / ngừng dùng đội thợ, xe, phòng chụp… Loại tài nguyên theo ngành.
- Cột "Lịch sắp tới" lấy từ các đơn đang giữ tài nguyên.
- Lưu từng bản ghi (`resources` trong `KEYED_COLLS`). Tài nguyên ngừng dùng vẫn giữ lịch cũ.

**6. Kiểu trường chuyên ngành (`CfDef.type`, `DynamicFieldRenderer`, `CfInput`)**
- `datetime_range`: 2 ô bắt đầu / kết thúc, tự tính thời lượng (giờ, ngày + giờ). Lưu dạng `"YYYY-MM-DDTHH:mm/YYYY-MM-DDTHH:mm"`.
- `resource_picker`: chọn tài nguyên theo `resourceKind`, kiểm tra trùng lịch theo trường thời gian `rangeKey` (`checkResourceAvailability`).
  - Đội / xe đã kín giờ đánh dấu "trùng lịch" và báo ngay dưới ô.
  - Lưu đơn / cập nhật thông tin bị chặn; đơn đã hủy không giữ lịch.
- `formula`: biểu thức `+ - * / ( )` trên mã trường số / tiền. Bộ tính riêng, không dùng `eval`. Console báo lỗi mã trường không có. Giá trị tự tính khi nhập và tính lại khi lưu.
- `checklist`: danh sách công đoạn (3A khai báo), thanh tiến độ. Chi tiết hiện "2/7".
- `media_gallery`: ảnh nén, tải lên kho tệp riêng `crm-attach/<DN>/cf/...` (không nhúng base64), tối đa 12 ảnh.
- `signature`: ký trên màn hình, lưu ảnh ở kho riêng kèm mã SHA-256, người ký, thời điểm.
- Ô nhiều điều khiển không bọc trong `<label>`, tránh bấm nhầm kích hoạt ô đầu tiên.
- Console › Trường tùy chỉnh có ô cấu hình cho từng kiểu: loại tài nguyên, trường thời gian, công thức + đơn vị, danh sách công đoạn.

**7. Phía máy chủ (`supabase-v56.sql`)**
- `validate_custom_fields` kiểm tra kiểu 6 trường mới:
  - khoảng thời gian hợp lệ, kết thúc sau bắt đầu;
  - công thức là số;
  - checklist / ảnh là JSON đúng dạng;
  - chữ ký phải có SHA-256 64 ký tự.
- Kiểu chỉ xét khi giá trị đổi, nên 3A sửa định nghĩa không chặn bản ghi cũ.
- `cf_resource_conflict` + trigger `records_cf_guard` chặn trùng lịch tài nguyên kể cả khi gọi thẳng REST API.
  - Khóa giao dịch theo tài nguyên, nên 2 người lưu cùng lúc không cùng chiếm một lịch.
  - Không đổi tài nguyên / giờ thì sửa thông tin khác bình thường.
  - Lỗi trả `CF_INVALID: …`: app giữ bản ghi chờ gửi và báo như v55.3.
- Quyền đọc hồ sơ ngành dùng quy tắc đã mở ở v55.1: người dùng doanh nghiệp đọc được, không đọc `tenants` / `logs`.

**Không đổi**: định khoản (`SALE_REVENUE`, `IN_SALE`), quy tắc không tự duyệt, duyệt lãi gộp xưởng < 25%, luồng duyệt / xuất kho / thu tiền. Trường chuyên ngành nằm trong `cf`, không cộng vào tiền đơn.

**Để V56.1**: 5 khối `K-WorkflowHeader`, `K-StageBoard`, `K-ResourceCalendar`, `K-ChecklistTracker`, `K-QuickPOS` (dữ liệu nền đã có: `workflowStates`, tài nguyên, khoảng thời gian, checklist).

**Kiểm tra**: TypeScript không lỗi (kể cả strict).
- **Chạy thử 41 / 41 mục đạt** (`anh-v56/ket-qua-chay-thu.txt`):
  - Console: cột Ngành, bảng Ngành & mẫu ngành, áp dụng 9 trường + 3 bố cục riêng ALUX, áp dụng lại an toàn;
  - Studio bố cục riêng: tự lưu nháp mang `tenantId`, phát hành chỉ cho ALUX, bố cục chung không bị lẫn;
  - công thức báo lỗi mã trường;
  - ALUX: menu / tiêu đề / nút theo thuật ngữ; thêm 2 đội thợ;
  - tạo lệnh với địa chỉ, khối lượng, công thức tự tính 54.000.000 đ, lịch 1 ngày 4 giờ, đội, 2 công đoạn, 2 ảnh, chữ ký SHA-256;
  - chi tiết lệnh hiện đủ; lệnh thứ 2 trùng giờ đội 1 bị chặn, đổi đội 2 thì lưu được; cột lịch sắp tới;
  - VASSH giữ thuật ngữ gốc, không thấy trường riêng ALUX.
- **Phía máy chủ**: tài nguyên lưu từng dòng; chữ ký lên `crm-attach` (không base64); gọi thẳng API trùng lịch xe bị chặn, khung giờ nối tiếp được ghi, chữ ký thiếu SHA-256 bị chặn.
- **SQL** (`anh-v56/kiem-tra-sql.sql` / `.txt`): 10 tình huống.
- **Hồi quy**: v55.3 (22 + 7 máy chủ), v55.2.1 (41), v55.1 máy chủ (27; mục "phiên bản 31" nay là 32 đúng thiết kế).


## Cập nhật v55.3 (24/11)

**Triển khai theo thứ tự**
1. Supabase › SQL Editor: chạy `supabase-v55.3.sql` (sau v55.1). Chạy lại nhiều lần vẫn an toàn, không sửa dữ liệu đang có. Cách hoàn tác ghi ở cuối file.
2. Chạy `scripts/cai-dat-v55.3.ps1` (nhánh `v55`), gộp vào main.
3. Báo mọi người tải lại trang.

**1. Trường tùy chỉnh theo đối tượng**
- `CfDef.entity`: `'sale' | 'customer' | 'lead' | 'product'`.
- Tab mới trong 3A Studio › Trường tùy chỉnh: Đơn bán hàng · Khách hàng · Lead · Sản phẩm. Mỗi tab có cờ Form / Thông tin / Danh sách riêng. Dòng hàng và "Bắt buộc khi duyệt" chỉ có ở đơn bán.
- Giá trị lưu ở `cf` của từng bản ghi: `Customer.cf`, `Lead.cf`, `SkuItem.cf`.
- `customers`, `leads` đã nằm trong `KEYED_COLLS` từ trước; sản phẩm lưu theo `skus` (khóa `sku`). Không cần chuyển dữ liệu.

**2. Trang thiết kế mới cho từng doanh nghiệp, cùng bộ Studio và `DynamicFieldRenderer`**
- **Danh sách khách hàng** (`customer-list`) và **Danh sách lead · Data MKT** (`lead-list`): khối **Danh sách bản ghi** (`K-RecordList`) chính là bảng thật của phân hệ. 3A chọn cột trường tùy chỉnh và thứ tự cột (mỗi trường một cột, trước cột Thao tác); thêm được khối text / nút / đường kẻ. Xem trước bằng bảng thật với dữ liệu mẫu.
- **Chi tiết / form khách hàng** (`customer-detail`) và **Chi tiết / form lead** (`lead-detail`):
  - khối **Chi tiết bản ghi**, hiện trong hồ sơ khách hàng và hồ sơ dự án / lead, gồm trường tùy chỉnh và trường gốc 3A kéo thêm (MST, người liên hệ, điện thoại…);
  - khối **Form bản ghi**: phần "Thông tin thêm" trong form thêm / sửa khách hàng, thêm / sửa lead.
  - Kéo thả trường, độ rộng, nhãn, gợi ý, chỉ đọc, bắt buộc như trang đơn bán.
- **Sản phẩm**: trường tùy chỉnh hiện trong form thêm / sửa sản phẩm (cờ Form) và chi tiết sản phẩm (cờ Thông tin). Chưa có trang thiết kế riêng (theo phạm vi đã chốt).
- Chưa phát hành bố cục: các trang giữ giao diện gốc, chỉ thêm phần trường tùy chỉnh theo cờ.

**3. Kiểm tra trạng thái hợp lệ (Health Check) trong 3A Studio**
- Khi mở một bản thiết kế, Studio đối chiếu từng `fieldKey` trong khối Chi tiết / Form / Danh sách với trường thực tế:
  - trường **đã bị xóa**;
  - trường **đã ngừng dùng (OFF)**;
  - trường **không áp dụng cho doanh nghiệp** đang nhận trang này (theo các cấp đã phát hành: riêng DN, mô hình, toàn hệ thống).
- Cảnh báo màu vàng hiện:
  - trên thẻ khối ở lưới trang (số trường lỗi);
  - trên từng ô trường ở khung bố cục trường, kèm lý do; ô vẫn giữ để 3A bấm và bỏ;
  - trong ngăn "Kiểm tra trước khi phát hành".

**4. Kiểm tra trường tùy chỉnh phía máy chủ (`supabase-v55.3.sql`)**
- **`validate_custom_fields(p_tenant_id, p_entity, p_stage, p_cf [, p_old_cf])`** trả danh sách lỗi:
  - đọc định nghĩa từ `customFields` của `_platform`, đúng đối tượng, áp dụng cho doanh nghiệp;
  - **bắt buộc**: `SAVE` = bắt buộc khi lưu (trường có cờ Form, không chỉ đọc); `APPROVE` = bắt buộc khi lưu hoặc khi duyệt. Áp `requiredOverride` / `readOnly` theo bố cục form 3A đã phát hành, giống hệt app;
  - **kiểu dữ liệu**: số, số tiền, ngày `YYYY-MM-DD` hợp lệ, true/false, chữ; giá trị danh sách chọn phải nằm trong lựa chọn (chỉ xét khi giá trị đổi, vì 3A bỏ lựa chọn không xóa giá trị cũ).
- **Trigger `records_cf_guard`** trên `records` chặn ghi (mã `P0001`, thông điệp `CF_INVALID: …`) kể cả khi gọi thẳng REST API.
  - Chỉ xét khi tạo bản ghi mới, khi sửa `cf`, hoặc khi đơn bán chuyển sang Đã duyệt.
  - Bản ghi cũ thiếu trường mới đặt bắt buộc vẫn ghi thu tiền / xuất kho / sửa thông tin khác bình thường.
  - Bỏ qua dòng đánh dấu xóa, dữ liệu nền tảng, thao tác của quản trị 3A (khôi phục sao lưu, hỗ trợ).
  - Đơn còn trong dòng gộp cũ (chuyển đổi v55.1) không bị coi là đơn mới.
- **App**:
  - lần gửi bị chặn thì gửi lại từng bản ghi: bản ghi hợp lệ vẫn lưu, bản ghi bị chặn giữ chờ gửi trên máy (không mất) và báo lỗi đồng bộ "Máy chủ từ chối lưu: …";
  - khi 3A sửa cấu hình hoặc người dùng bổ sung, bản ghi tự lưu lên.
- Kiểm tra trước khi lưu trên app (form khách hàng / lead / sản phẩm, form và duyệt đơn) dùng đúng quy tắc này nên bình thường không chạm tới máy chủ.

**Kiểm tra**: TypeScript không lỗi (kể cả strict).
- **Chạy thử 29 / 29 mục đạt** (`anh-v55.3/ket-qua-chay-thu.txt`):
  - tab trường theo đối tượng, tạo trường khách hàng;
  - Health Check: 3 trường lỗi trên khối (đã xóa, OFF, chỉ áp dụng ALUX), ô vàng có lý do, bỏ trường lỗi, ngăn kiểm tra;
  - xem trước Danh sách khách hàng bằng bảng thật, đổi thứ tự cột;
  - thiết kế Chi tiết / form khách hàng: thêm trường gốc, đặt gợi ý; phát hành;
  - Giám đốc: cột trường tùy chỉnh đúng thứ tự, form chặn thiếu trường bắt buộc, lưu `cf`, hồ sơ hiện khối Chi tiết; Data MKT có cột Ngân sách; form lead và form sản phẩm có Thông tin thêm.
- **Phía máy chủ** (PostgreSQL thật qua máy chủ giả lập):
  - gọi thẳng API với giá trị sai hoặc thiếu trường bắt buộc: bị chặn; app lưu khách hàng hợp lệ: lên máy chủ;
  - 3A vừa đặt trường bắt buộc mà máy người dùng chưa nhận: máy chủ chặn đúng bản ghi đó, bản ghi vẫn còn trên máy;
  - 3A hạ yêu cầu bằng bố cục form: máy chủ nhận ngay và bản ghi đang chờ tự lưu lên.
- **10 tình huống SQL** (`anh-v55.3/kiem-tra-sql.txt`): sai kiểu số / ngày / lựa chọn; trường chỉ áp dụng mô hình Xưởng; bản ghi cũ sửa thông tin khác; upsert như app; duyệt đơn thiếu trường; xóa mềm; quản trị 3A.
- **Hồi quy** trên bản này: kịch bản v55.2.1 (41 / 41), v55.1 có trigger (28 / 28), v54.1: không lỗi.

**Lưu ý**
- Lead chưa có trang danh sách riêng ngoài Data MKT (tab Điều phối dạng thẻ giữ nguyên). Khối Chi tiết lead hiện trong hồ sơ dự án / lead.
- Bộ lọc theo trường tùy chỉnh mới có ở Quản lý đơn hàng; khách hàng / lead để chặng sau.
- Quản trị 3A không bị trigger kiểm tra (để khôi phục sao lưu, hỗ trợ dữ liệu).

## (v55.2.1) 3A CRM v55.2.1 (bổ sung Chặng 2: khung trường giữa màn, Field Inspector, độ rộng nhanh, xem trước bằng bảng thật — vẫn nhánh v55)

## Cập nhật v55.2.1 (24/11)

**Cài đặt**: chạy `scripts/cai-dat-v55.2.1.ps1` (nhánh `v55`). Không có SQL mới, không thêm thư viện, không đổi dữ liệu.

**1. Studio Cấp 2 chia 3 cột**
- Chọn khối Thông tin đơn hàng (`K-RecordDetail`) hoặc Thông tin thêm (`K-RecordForm`), bấm **Thiết kế bố cục trường**:
  - **Trái — Trường dữ liệu**: trường chưa đặt. Kéo vào khung giữa, hoặc bấm + để thêm vào nhóm đang chọn.
  - **Giữa — khung trường**, vẽ bằng chính `DynamicFieldRenderer` (cùng component với SaleDetail / SaleForm), có thêm chế độ thiết kế:
    - tạo nhóm, đặt tiêu đề nhóm ngay trên khung;
    - kéo thả trường trong một nhóm và giữa các nhóm;
    - trường đang chọn có nút độ rộng nhanh **1/3 · 1/2 · Cả dòng** và nút bỏ trường.
  - **Phải — Field Inspector**:
    - trường đang chọn: nhãn hiển thị (`labelOverride`), độ rộng (nút nhanh và đủ 1–12 cột), gợi ý trong ô (`placeholder`), chú thích, chỉ đọc (`readOnly`), bắt buộc riêng (`requiredOverride`), chuyển nhóm, lên / xuống, bỏ khỏi bố cục;
    - bấm vào nhóm thì chỉnh tiêu đề, số cột, thu gọn sẵn, thứ tự, xóa nhóm.
- "Về lưới trang" quay lại lưới khối; "Cài đặt khối" mở cài đặt chung của khối. Hoàn tác / Làm lại, tự lưu nháp 2 giây vẫn áp dụng.

**2. Xem trước bằng component thật, không còn HTML mẫu vẽ tay**
- Khối Danh sách đơn hàng trong Studio (khung lưới và Xem trước) dùng chính bảng `SaleList` của doanh nghiệp với 4 đơn mẫu. Cột, tab trạng thái, dòng tổng, nút đầu bảng, bộ lọc, số dòng đều là bảng thật.
- Dữ liệu mẫu nằm trong ngữ cảnh riêng: không đọc dữ liệu doanh nghiệp, mọi thao tác ghi bị vô hiệu, vùng xem trước đặt `inert`.
- Khối Chi tiết / Form đã dùng `DynamicFieldRenderer` từ v55.2. Các khối Hàng hóa, Thanh toán, Quy trình vẫn dùng mẫu như trước (theo phạm vi đã chốt).

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử 41 / 41 mục đạt (`anh-v55.2.1/ket-qua-chay-thu.txt`):
- xem trước Quản lý đơn hàng ra bảng thật, đủ 4 đơn mẫu và dòng tổng;
- chế độ 3 cột; thêm nhóm "Vận chuyển"; kéo trường giữa các nhóm và trong nhóm bằng chuột;
- nút "Cả dòng" trên trường; Inspector đổi nhãn "Kênh bán" và chọn 1/2 dòng;
- trường khóa không bỏ được; bỏ Số PO thì trường về cột trái; Hoàn tác / Làm lại;
- Form: bắt buộc khi lưu, gợi ý trong ô, chỉ đọc hiện ngay trên khung giữa;
- toàn bộ kịch bản v55.2 (tự lưu, URL, Back, phát hành, form và chi tiết phía doanh nghiệp, giữ giá trị trường bị bỏ, hỏi lại khi đóng tab).

Chạy lại kịch bản v54.1 và v55.1 trên bản này: không lỗi.

## (v55.2) 3A CRM v55.2 (Chặng 2: tái cấu trúc Page Builder, URL màn thiết kế, kéo thả từng trường dữ liệu — dựa trên v55.1, vẫn nhánh v55)

## Cập nhật v55.2 (24/11)

**Cài đặt**: chạy `scripts/cai-dat-v55.2.ps1` (nhánh `v55`). Không có SQL mới; cần đã chạy `supabase-v55.1.sql`. Gộp vào main xong báo mọi người tải lại trang.

**1. Tách bộ vẽ trang ra `src/crm/modules/page-builder/`** (trước nằm lẫn trong `modules/messages/messenger.tsx`)
- `engine.tsx`: cấu hình mặc định khối, xếp lưới, dữ liệu thật / mẫu, kỳ, biến, kiểu dáng, xuất Excel.
- `blocks.tsx`: khối hiển thị (chỉ số, biểu đồ, text, nút, bộ lọc, tab, mục tiêu, đường kẻ, bảng).
- `views.tsx`: `LayoutView`, `LBusinessView`, nội dung mẫu trang đơn hàng.
- `tenant.tsx`: `useTenantLayout`, `TenantLayoutPage`.
- `fields.tsx`: `CfInput`, `cfText`, `DynamicFieldRenderer`.
- `index.ts`: xuất chung.
- `messenger.tsx` chỉ còn Tin nhắn và các trang Tổng quan. `core.tsx` hết import ngược từ `messenger.tsx`.
- Màn Xem trước của 3A và màn hình doanh nghiệp dùng cùng `DynamicFieldRenderer`.

**2. Màn thiết kế có URL riêng**
- `#/console/design/<trang>/<id phiên bản>`, hoặc `/new` khi trang chưa có bản nháp. Tải lại trang, gửi link, nút Back của trình duyệt đều giữ đúng màn hình; Back đóng màn thiết kế.
- **Tự lưu nháp** sau 2 giây không thao tác; thanh trên ghi "Đã tự lưu hh:mm:ss". Bản nháp đầu tiên tạo ra thì URL tự chuyển sang id bản nháp. Nhật ký nền tảng chỉ ghi lần tự lưu đầu tiên trong mỗi phiên.
- Đóng tab hoặc tải lại khi còn thay đổi chưa lưu: trình duyệt hỏi lại.
- Mở trang chỉ để xem không tự tạo bản nháp. Mỗi trang vẫn chỉ có một bản nháp: mở link phiên bản cũ khi đang có bản nháp thì vào bản nháp và báo cách lấy bản cũ (Lịch sử phiên bản › Khôi phục).

**3. Kéo thả từng trường (Cấp 2)**
- Kiểu mới trong `types.ts`:
  - `LSection { id, title, cols, collapsedByDefault, fields }`;
  - `LFieldItem { id, fieldKey, colSpan 1..12, labelOverride, placeholder, readOnly, requiredOverride, helpText }`;
  - `LBlockCfg.sections`.
- Khối **Chi tiết bản ghi `K-RecordDetail`** thay khối Thông tin đơn hàng (trang Chi tiết đơn hàng). Đặt được trường gốc (khách hàng, mã đơn, nguồn đơn, người thực hiện, kho, chứng từ, số hóa đơn) và trường tùy chỉnh đầu đơn.
- Trang thiết kế mới **Form lên đơn bán**, khối **`K-RecordForm`**: điều khiển phần "Thông tin thêm" của form Lên đơn bán và của "Cập nhật thông tin" trên đơn. Có gợi ý trong ô, chú thích, chỉ đọc, bắt buộc riêng (khi lưu / trước khi duyệt).
- Trong Cài đặt khối:
  - thêm, xóa, đổi tên, đổi thứ tự nhóm; số cột của nhóm; thu gọn sẵn;
  - kéo trường bằng tay nắm để đổi thứ tự hoặc chuyển nhóm; kéo từ "Trường chưa đặt" vào nhóm (có cả nút ↑ ↓, + và ô chọn Nhóm cho bàn phím);
  - độ rộng: Cả hàng, 3/4, 2/3, 1/2, 1/3, 1/4, 1/6;
  - Hoàn tác / Làm lại áp dụng cho bố cục trường.
- **Bỏ trường khỏi bố cục chỉ ẩn hiển thị**, giá trị `cf[...]` trong đơn giữ nguyên. Không bỏ được trường gốc bắt buộc (khách hàng, mã đơn, người thực hiện, kho) và trường bắt buộc của form.
- Trường mới tạo (cờ "Form" / "Thông tin") tự vào nhóm cuối, như trước.
- Màn hẹp: trường giãn tối thiểu nửa hàng (máy tính bảng), cả hàng (điện thoại).
- **Kiểm tra khi duyệt** (Duyệt đơn tự duyệt, Hàng đợi duyệt, nhãn "Thiếu … để duyệt") theo định nghĩa trường cộng phần bắt buộc đặt riêng trong bố cục Form. Quy tắc không tự duyệt, định khoản `SALE_REVENUE` / `IN_SALE` và quy định lãi gộp không đổi.

**4. Tự chuyển bố cục cũ (`lMigrate`)**
- Khối `K-Order-Info` của bố cục V53 → V55.1 đã phát hành tự đọc thành `K-RecordDetail`: một nhóm không tiêu đề, giữ đúng thứ tự `fields`, trường tắt `off`, số cột `gridCols` (Khách hàng rộng gấp đôi). Trường tùy chỉnh có cờ "Thông tin" chưa có trong thứ tự cũ thêm cuối như trước.
- Kết quả cố định (id theo khóa), đọc lại nhiều lần vẫn như nhau. Không cần phát hành lại; lần lưu kế tiếp trong Studio mới ghi dạng mới.
- Form lên đơn chưa thiết kế: trường theo cờ "Form" như cũ (2 cột).

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử 33 / 33 mục đạt (`anh-v55.2/ket-qua-chay-thu.txt`):
- bố cục V54.1 đã phát hành (3 cột, tắt Nguồn chứng từ) hiển thị đúng thứ tự, đúng độ rộng;
- 3A mở thiết kế bằng URL, thêm nhóm "Vận chuyển", kéo trường sang nhóm, kéo đổi thứ tự, đổi nhãn "Kênh bán", bỏ "Số PO khách", Hoàn tác / Làm lại;
- tự lưu sau 2 giây, URL chuyển sang id bản nháp; tải lại vào đúng bản nháp; Back đóng màn thiết kế; phát hành;
- Form lên đơn: Biển số xe bắt buộc khi lưu, có gợi ý trong ô và chú thích; Số PO chỉ đọc; thiếu trường thì chặn lưu, đủ thì lưu được;
- chi tiết đơn theo bố cục mới; đơn cũ vẫn còn giá trị Số PO; báo thiếu trường để duyệt;
- đóng tab khi chưa lưu thì trình duyệt hỏi lại.

Chạy lại kịch bản V54.1 (thiết kế Quản lý đơn hàng, Tổng quan) và V55.1 (RLS, chuyển đơn, kho tệp, Lưu cho tôi) trên bản này: không lỗi.

**Lưu ý**
- Máy còn chạy bản v55.1 khi 3A phát hành bố cục mới: khối Thông tin đơn hàng hiện theo giao diện mặc định cho tới khi tải lại trang. Không mất dữ liệu.
- Trong khung thiết kế, khối giữ chiều cao đặt trên lưới nên nhóm trường dài có thể bị cắt; Xem trước và màn hình thật hiện đủ.
- Các trang Tổng quan (`TradingOverview`, `MktOverview`…) vẫn nằm trong `messenger.tsx`; tách ở chặng sau.

## (v55.1) 3A CRM v55.1 (Chặng 1: vá bảo mật nền tảng, lưu đơn bán từng bản ghi, kho tệp riêng tư, "Lưu cho tôi" theo người dùng — dựa trên v54.1, nhánh mới v55)

## Cập nhật v55.1 (22/11)

**Triển khai theo thứ tự**
1. Supabase › SQL Editor: chạy `supabase-v55.1.sql` (chạy lại nhiều lần vẫn an toàn, không sửa dữ liệu nghiệp vụ).
2. Deploy code v55.1 ngay sau đó (gộp nhánh `v55` vào `main`).
3. Báo mọi người **tải lại trang trên tất cả máy** (kể cả tab đang mở). Dữ liệu lên phiên bản 31: máy còn chạy bản cũ sẽ tự chuyển sang chỉ đọc, không ghi đè được.
4. Lần đầu sau khi deploy nên để Giám đốc / quản trị doanh nghiệp đăng nhập trước (chuyển đổi dữ liệu chạy ở máy người mở đầu tiên).

**1. Siết quyền đọc dữ liệu nền tảng (`_platform`)**
- Tài khoản doanh nghiệp chỉ đọc được 4 nhóm `layouts`, `layoutAssigns`, `customFields`, `industryProfiles`, và chỉ phần thuộc phạm vi của mình: cấp Toàn hệ thống, đúng mô hình (Thương mại / Xưởng) hoặc đúng mã doanh nghiệp. Bố cục bản nháp, bố cục / trường riêng của doanh nghiệp khác không còn đọc được.
- Chặn hoàn toàn `tenants` (danh sách doanh nghiệp, ghi chú nội bộ 3A) và `logs` (nhật ký nền tảng).
- RPC mới `get_my_tenant_info()`: trả hồ sơ các doanh nghiệp của chính tài khoản (module được bật, tạm dừng…), bỏ ghi chú nội bộ. App dùng RPC này khi đăng nhập và hỏi lại mỗi 60 giây, nên 3A bật / tắt module thì doanh nghiệp vẫn nhận được không cần tải lại trang.
- Quản trị 3A đọc / ghi như cũ.

**2. Đơn bán lưu từng bản ghi**
- `salesOrders` vào `KEYED_COLLS`: mỗi đơn một dòng theo `id` (trước đây cả danh sách đơn là một dòng JSON).
- Tự chuyển dữ liệu cũ khi mở: đọc dòng gộp cũ, ghi đủ từng đơn rồi mới đánh dấu xóa dòng gộp. Nếu một đơn đã có dòng riêng (bản mới hơn) thì giữ dòng riêng. Không mất đơn nào.

**3. Tệp đính kèm đơn hàng lên kho riêng tư `crm-attach`**
- Tệp mới tải lên Supabase Storage, thư mục `<mã doanh nghiệp>/sales/<mã đơn>/`; trong đơn chỉ lưu `{ id, name, url, size, mimeType }` (url dạng `attach:<đường dẫn>`), không còn base64 trong JSON. Tối đa 10 MB mỗi tệp (ảnh vẫn tự nén).
- Kho riêng tư: chỉ thành viên đúng doanh nghiệp (và quản trị 3A) mở / tải lên / xóa được; không có đường link công khai. Mở tệp: app tải bằng phiên đăng nhập rồi mở trong tab mới; nút tải về giữ đúng tên tệp.
- Bỏ tệp khỏi đơn thì xóa luôn tệp trong kho (nếu không còn dòng nào khác dùng chung).
- Tệp cũ đã nhúng base64 trong đơn vẫn mở / tải được như trước.

**4. "Lưu cho tôi" theo người dùng (làm trước cho Quản lý đơn hàng)**
- Kỳ xem, số đơn mỗi trang, bộ cột lưu vào dữ liệu doanh nghiệp, nhóm `userPrefs`, mỗi người một dòng theo mã nhân sự → đăng nhập máy khác vẫn giữ nguyên. Lựa chọn cũ trong trình duyệt được tự chép sang lần đầu.
- Mỗi người chỉ ghi được dòng của chính mình (quản trị doanh nghiệp ghi được mọi dòng). Các danh sách khác áp dụng ở Chặng 3.

**Kiểm tra**: TypeScript không lỗi (kể cả strict). SQL chạy thật trên PostgreSQL 16 với RLS. Chạy thử giao diện qua máy chủ giả lập Supabase dùng PostgreSQL thật (RLS, RPC, chính sách kho tệp đều thật): dữ liệu VASSH kiểu v54.1 (3 đơn trong một dòng gộp, một đơn đã có dòng riêng mới hơn, một đơn có tệp base64 cũ). Sales Bảo đăng nhập → 3 đơn thành 3 dòng, dòng gộp đánh dấu xóa, phiên bản 31, đơn -01 giữ bản mới hơn; Bảo không đọc được `tenants`, `logs`, bố cục ALUX, bản nháp; RPC chỉ trả VASSH, không có ghi chú; Bảo chọn Quý này, 50 / trang, bỏ cột Ghi chú → máy thứ hai nhận đúng; tài khoản ALUX không ghi được tùy chọn của Bảo. Tải lên PDF và tệp chữ: đơn chỉ lưu thông tin tệp, tệp nằm đúng thư mục, mở / tải về được; tệp base64 cũ vẫn mở được; ALUX không đọc / không tải lên được vào thư mục VASSH; không có link công khai; bỏ tệp thì xóa trong kho. Chạy lại kịch bản v54.1 ở chế độ máy đơn: không lỗi. Kết quả và ảnh ở thư mục `anh-v55.1`.

**Lưu ý còn lại (để các chặng sau)**
- Tài khoản là thành viên nhiều doanh nghiệp thấy phạm vi nền tảng của tất cả doanh nghiệp đó (theo tài khoản, chưa theo doanh nghiệp đang mở).
- Thành viên chưa gắn mã nhân sự (`app_user_id` trống) vẫn ghi được mọi dòng `userPrefs` để không gãy tài khoản cũ; nên gắn mã nhân sự cho đủ.
- Tệp đã lên bucket công khai `crm-files` từ các bản trước (ảnh nhúng lớn) vẫn công khai; chưa chuyển.
- Nếu một máy còn mở bản cũ và ghi đơn đúng lúc chuyển đổi, dòng gộp cũ có thể bị ghi lại; app vẫn ưu tiên dòng riêng, nhưng đơn đã xóa ở bản mới có thể hiện lại — vì vậy cần tải lại trang trên mọi máy (bước 3).
- Chuyển engine Page Builder sang `src/crm/modules/page-builder/` thuộc Chặng 2.

> Có SQL mới (`supabase-v55.1.sql`), không thêm bảng, không thêm thư viện. Cách hoàn tác ghi ở cuối file SQL.

## (v54.1) 3A CRM v54.1 (Page Builder bản 3.1: kiểu dáng cho mọi khối, khối Bảng Quản lý đơn hàng — dựa trên v54, vẫn nhánh v54)

## Cập nhật v54.1 (21/11)

- **Cài đặt khối chia 3 thẻ**: Nội dung · Kiểu · Hiển thị (vị trí, thiết bị, thuộc tab, điều kiện hiện).
- **Thẻ Kiểu cho mọi khối**: cỡ chữ (Nhỏ / Vừa / Lớn / Rất lớn), màu chữ; tiêu đề khối (cỡ, độ đậm, màu); nền (không nền, nền thẻ, nền chìm, 8 màu hệ thống hoặc mã # tự chọn; độ đậm Nhạt / Vừa / Đặc, nền đặc tự đổi chữ trắng / đen); viền (màu, Liền / Gạch / Chấm, dày 1–3); bo góc; đổ bóng; nút "Về mặc định". Màu hệ thống tự đổi theo nền sáng / tối.
- **Riêng từng loại**: biểu đồ chọn màu từng đường; bảng chọn mật độ dòng, sọc xen kẽ, nền dòng tiêu đề; tab chọn kiểu Gạch chân / Khối / Viên; đường kẻ chọn màu, kiểu, độ dày, màu nhãn; mỗi nút chọn màu riêng.
- **Khối Bảng (Danh sách đơn hàng)**, nguồn Đơn bán:
  - Đầu bảng: sửa tiêu đề trang (có biến {tên doanh nghiệp}, {ngày}, {người xem}) hoặc ẩn; bật / tắt ô tìm kiếm, chữ gợi ý, chọn trường tìm (mã đơn, khách hàng, SĐT, mã hàng, ghi chú, người tạo, MST, trường tùy chỉnh chữ / danh sách); ô chọn kỳ và kỳ mặc định (hoặc cố định kỳ); bật / tắt nút Bộ lọc, Cột hiển thị, Tải Excel, In, Lên đơn bán.
  - Bộ lọc: chọn trường được lọc; trường 3A tắt thì điều kiện cũ người dùng đã lưu cũng không áp.
  - Cột: thêm nhóm **Khách hàng ›** (mã KH, MST, SĐT, phòng ban phụ trách, khu vực, phân khúc, hạng, NV phụ trách, hạn mức, công nợ hiện tại) và **Người tạo ›** (phòng ban, chức danh); cột STT, ô chọn dòng; số dòng mỗi trang mặc định.
  - **Dòng tổng**: bật / tắt, chọn cột được cộng; trường tùy chỉnh kiểu Số / Tiền nay cũng được cộng.
  - Khung thiết kế hiện đúng tiêu đề, ô tìm, nút, cột và dòng tổng theo cấu hình.
- Sửa: bấm nhãn của nhóm nút chọn trong cài đặt kiểu không còn chọn nhầm ô đầu tiên.

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử: 3A đặt tiêu đề "Đơn hàng {tên doanh nghiệp}", thêm MST vào trường tìm, tắt nút In, tắt lọc Kho xuất / Hóa đơn thuế, bỏ cột Ghi chú / Hóa đơn thuế, thêm Mã khách hàng / Phòng ban phụ trách, không cộng VAT, bảng Gọn + sọc, tiêu đề cam cỡ lớn → phát hành. Tổng quan: thẻ Doanh số nền cam nhạt viền cam chữ lớn, Còn phải thu nền xanh đặc có bóng, biểu đồ xanh dương / xanh lá, ghi chú nền # tự chọn viền gạch xanh lá, tab kiểu Khối, đường kẻ cam dày 2, nút Lên đơn màu xanh → phát hành; xem cả nền sáng và nền tối. Sales thấy đúng tiêu đề "Đơn hàng VASSH", gợi ý tìm có MST, không có nút In, cột và dòng tổng đúng cấu hình, bộ lọc không còn Kho xuất / Hóa đơn thuế. Ảnh ở thư mục `anh-v54.1`.

> Không đổi bảng, SQL, không thêm thư viện. Kiểu dáng lưu trong cấu hình khối của bố cục (`_platform`) như v54; bố cục v54 đã phát hành giữ nguyên hiển thị.

## (v54) 3A CRM v54 (Page Builder bản 3: thư viện khối dùng chung, mở trang Quản lý đơn hàng — dựa trên v53)

## Cập nhật v54 (21/11)

- **Thư viện khối 3 tầng** (3A Platform › Thiết kế giao diện): *Khối hiển thị* dùng mọi trang (Khối text, Nút / Icon, Đường kẻ, Khoảng trống); *Khối dữ liệu* (Chỉ số, Biểu đồ, Bảng, Bộ lọc chung, Tab, Tiến độ mục tiêu); *Khối nghiệp vụ* riêng từng trang.
- **Khối text 8 kiểu**: Tiêu đề trang, Tiêu đề mục, Đoạn văn, Nhãn nhỏ, Ghi chú, Lưu ý, Cảnh báo, Trích dẫn; dòng phụ, căn trái / giữa / phải, cỡ chữ, khung. **Biến tự điền**: {kỳ}, {kỳ trước}, {giờ cập nhật}, {kỳ vọng %}, {số ngày còn lại}, {ngày}, {tên doanh nghiệp}, {người xem}; trang đơn thêm {mã đơn}, {khách hàng}, {trạng thái đơn}.
- **Nút / Icon**: mỗi nút tự chọn icon (~30), nhãn, kiểu (Chỉ icon / Viền / Chỉ chữ cho nút phụ / Nút chính), hành động. Chọn *Mở trang trong CRM* thì chọn trang đích; *Liên kết ngoài* thì nhập URL (chỉ https). Nút người xem không có quyền tự ẩn.
- **Bộ lọc chung** (Tổng quan): kỳ Tuần / Tháng / Quý / Năm, so với kỳ trước, phòng ban (theo quyền xem). Các khối Chỉ số, Biểu đồ, Bảng, Tiến độ đi theo bộ lọc.
- **Tab**: mỗi tab một nhóm khối; tab mà người xem không có quyền với mọi khối bên trong thì tự ẩn. Đổi tab **giữ nguyên kỳ và phòng ban** đã chọn.
- **Tiến độ mục tiêu**: doanh thu so với chỉ tiêu, vạch kỳ vọng; chưa có chỉ tiêu thì hiện lời nhắc và nút Nhập chỉ tiêu.
- **Trang Quản lý đơn hàng** mở cho thiết kế: khối lõi Danh sách đơn (3A đặt thứ tự / ẩn tab trạng thái và bộ cột mặc định cho doanh nghiệp; mỗi người vẫn tự đổi cột riêng) + khối hiển thị phía trên / dưới.
- **Tự chuyển bố cục v53**: Khối text kiểu cũ và Nút biểu tượng (K-Icons) đã phát hành tự đổi sang dạng mới khi mở, giữ nguyên vị trí và nút.

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử: bố cục trang đơn v53 đã phát hành tự chuyển sang nút mới; 3A thiết kế Tổng quan 3 tab (Tổng quan / Kinh doanh / Tài chính) với tiêu đề có biến, bộ lọc chung, nút Chỉ tiêu / PDF / Đơn hàng (Chỉ chữ, mở trang Bán hàng), xem trước Sales trên điện thoại rồi phát hành; thiết kế Quản lý đơn hàng (thêm khối text, ẩn tab Đã thanh toán / Đã hủy, bỏ cột Ghi chú, thêm cột Người tạo) rồi phát hành. Giám đốc chọn Quý, đổi tab vẫn giữ Quý; mở Nhập chỉ tiêu từ khối. Sales chỉ thấy tab Tổng quan và Kinh doanh. Ảnh ở thư mục `anh-v54`.

> Không đổi bảng, SQL, không thêm thư viện. Bố cục vẫn lưu trong kho dữ liệu nền tảng `_platform` như v53. Khối Ảnh / Logo để bản 4 (cùng kho tệp Supabase Storage).

## (v53) 3A CRM v53 (Page Builder bản 2: trang Chi tiết đơn hàng theo khối, khối text, nút biểu tượng, trường tùy chỉnh đơn bán — dựa trên v52)

## Cập nhật v53 (20/11)

- **Trang Chi tiết đơn hàng dựng bằng khối** (3A Platform › Thiết kế giao diện › Trang). Khối lõi khóa (không xóa, luôn hiện): Thông tin đơn hàng, Hàng hóa & chứng từ, Quy trình xử lý, Thanh toán. Khối thêm: Lãi trên đơn, Công nợ khách, Trao đổi & nhật ký, Giao hàng & ghi chú, Tệp đính kèm. Chưa phát hành thì doanh nghiệp dùng giao diện gốc như cũ.
- **Khối text** (cả Tổng quan và trang đơn): **đậm**, *nghiêng*, danh sách, tiêu đề nhỏ, liên kết; khung Thường / Lưu ý / Cảnh báo; hiện theo trạng thái đơn và vai trò. Không dùng HTML.
- **Nút biểu tượng**: Quay lại, Đơn trước / Đơn sau, In, Tải xuống Excel, Tải lên tệp đính kèm, Xổ xuống (Sửa / Hủy / Xóa đơn theo quyền). Trang Tổng quan: In, Tải số liệu các khối ra Excel.
- **Trường tùy chỉnh đơn bán** (3A Platform › Thiết kế giao diện › Trường tùy chỉnh): đầu đơn hoặc dòng hàng; kiểu Chữ, Số, Tiền, Ngày, Danh sách chọn, Người dùng, Tích chọn; bắt buộc khi lưu / khi duyệt; áp dụng Toàn hệ thống / Mô hình / Riêng doanh nghiệp; hiện ở form lên đơn, khối Thông tin, cột và bộ lọc Quản lý đơn hàng. Giá trị lưu trong đơn của doanh nghiệp (không thêm bảng, vẫn qua RLS). Trường dòng hàng chỉ để ghi chú, không tính tiền.
- **Bảng**: cột STT; trên điện thoại bảng thu gọn và bảng Hàng hóa tự chuyển dạng thẻ.
- **Xem trước** trang đơn hàng theo vai trò và trạng thái đơn mẫu (Chờ duyệt / Chờ xuất kho / Chờ thu tiền / Đang hủy / Hoàn thành).
- Tệp đính kèm lưu ngay trong đơn (ảnh tự nén; PDF, Word, Excel tối đa 2 MB; tối đa 10 tệp/đơn).

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử: 3A tạo trường "Hình thức vận chuyển" (bắt buộc khi duyệt, Mô hình Thương mại, có lọc) → thiết kế trang đơn hàng (thêm Nút biểu tượng, Khối text có điều kiện, Tệp đính kèm, Giao hàng; tắt cột Trả lại) → xem trước Kế toán trên điện thoại, Sales khi đơn đang hủy → phát hành. Sales lên đơn có Thông tin thêm; đơn thiếu trường bị chặn duyệt, cập nhật thông tin xong duyệt được; tải lên tệp, tải Excel, đơn trước / sau; danh sách bật cột và lọc theo trường. Kế toán thấy Lãi trên đơn. Ảnh ở thư mục `anh-v53`.


> Không đổi bảng, SQL, không thêm thư viện. Mẫu bố cục lưu trong kho dữ liệu nền tảng `_platform` (2 danh sách mới `layouts`, `layoutAssigns`), cùng chỗ với hồ sơ doanh nghiệp: chỉ quản trị 3A ghi, doanh nghiệp chỉ đọc (theo chính sách RLS hiện có).

## Cập nhật v52 (20/11)
1. **3A Platform › Thiết kế giao diện** (chỉ tài khoản quản trị 3A): danh sách trang (Tổng quan mở ở bản này; Bàn làm việc, Báo cáo, trang nghiệp vụ ghi "Bản 2 / Bản sau"), cột phiên bản đang áp dụng theo cấp Toàn hệ thống / Thương mại / Xưởng / Riêng doanh nghiệp; mỗi dòng có nút **Thiết kế** và **Phát hành**.
2. **Màn thiết kế** toàn màn hình (ẩn thanh điều hướng, có ← Quay lại; quay lại khi còn thay đổi thì tự lưu nháp): thư viện khối (3 khối dùng được; các khối khác gom ở mục "Bản sau"), lưới 12 cột: kéo khối bằng tay nắm, kéo góc phải dưới đổi độ rộng 1–12 / chiều cao, thêm khối bằng bấm hoặc kéo từ thư viện, nhân bản, xóa, Hoàn tác / Làm lại; khối tự dồn lên, không chồng nhau. Dữ liệu mẫu, không đọc dữ liệu doanh nghiệp.
3. **Cài đặt khối**: tiêu đề, nguồn dữ liệu (Đơn bán, Lead, Khách hàng, Thu chi, Chương trình MDF), lọc, chỉ tiêu, cách tính (Tổng / Đếm / Trung bình), kỳ, so sánh kỳ trước; biểu đồ 2 đường 6 / 12 tháng; bảng thu gọn dạng danh sách (≤ 5 cột) hoặc nhóm theo (VD Top 5 khách hàng); nút mở phân hệ; vị trí cột / hàng / rộng / cao; **hiển thị trên Máy tính / Tablet / Điện thoại**; **độ rộng trên điện thoại** Cả hàng / 1/2 / 1/3 / 1/4 (khối chỉ số xếp lưới 2 × 2).
4. **Xem trước**: chọn thiết bị (máy tính 12 cột, tablet 6 cột, điện thoại theo độ rộng khối) và **vai trò** (Giám đốc, Trưởng phòng, Sales, Trưởng MKT, Kế toán) để thấy khối tự ẩn theo quyền mặc định; ngăn kiểm tra trước khi phát hành; danh sách khối trên từng thiết bị (bật / tắt, kéo đổi thứ tự trên điện thoại).
5. **Phát hành** (ngăn phải, tab Phát hành / Lịch sử): tick Toàn hệ thống / Mô hình Thương mại / Mô hình Xưởng / Riêng doanh nghiệp, phát hành thử cho 1 doanh nghiệp, ghi chú phiên bản, danh sách đang áp dụng có nút Gỡ; Lịch sử phiên bản có Khôi phục (chép thành bản nháp). Mọi thao tác ghi nhật ký nền tảng.
6. **Phía doanh nghiệp**: trang Tổng quan hiện bố cục đã phát hành (ưu tiên riêng doanh nghiệp → mô hình → toàn hệ thống), chưa phát hành thì giữ giao diện gốc; không có nút sửa, kể cả Giám đốc. Số liệu theo phạm vi xem của người đăng nhập; khối thuộc phân hệ / quyền người đó không có thì tự ẩn; tự xếp lại theo bề rộng màn hình.
7. **Schema JSON**: `LayoutVer { id, schema: 1, page, version, status: DRAFT | PUBLISHED, role (null = mọi vai trò; để dành tách theo vai trò), blocks[], note, by, at }`; `LBlock { id, type, pos: { lg: { x, y, w, h }, sm: { w, order } }, show: { lg, md, sm }, config }`; `LayoutAssign { page, level: SYSTEM | PROFILE | TENANT, profile, tenantId, role, verId }`. Vị trí x / y / w / h cùng định dạng react-grid-layout.

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử: quản trị 3A mở Thiết kế Tổng quan → đổi tiêu đề, kéo khối, kéo góc đổi cỡ, thêm khối bằng bấm và kéo thả, hoàn tác / làm lại → xem trước điện thoại và tablet với vai trò Sales → phát hành Toàn hệ thống → Lịch sử; đăng nhập Sales và Giám đốc VASSH thấy bố cục mới, màn điện thoại xếp 2 cột cho khối chỉ số. Chạy lại luồng đơn hàng v50 không lỗi. Ảnh ở thư mục `anh-v52`.
**Giới hạn**: lưới kéo thả tự viết thay cho `react-grid-layout` vì môi trường build của 3A lần này không tải được gói npm để kiểm thử; dữ liệu cùng định dạng nên đổi sang thư viện sau không phải chuyển dữ liệu. Bản 1 chỉ áp dụng trang Tổng quan và 3 khối; vai trò khi xem trước dùng phân quyền mặc định (khi chạy thật theo phân quyền thật của doanh nghiệp). Mọi thành viên doanh nghiệp đọc được mẫu bố cục của nền tảng (không chứa dữ liệu nghiệp vụ).

## (v51.3) 3A CRM v51.3 (hệ thống tài khoản TT 99 / TT 133, định khoản tự động, lãi đơn hàng — dựa trên v51.2)

> Không đổi bảng, SQL, không thêm thư viện. Cấu hình kế toán lưu trong cấu hình doanh nghiệp sẵn có (khóa `mfgConfig.acct`); phiếu quỹ thêm trường tùy chọn phân bổ chi phí.

## Cập nhật v51.3 (20/11)
1. **Chế độ kế toán** (Cài đặt › Hệ thống tài khoản): chọn bộ tài khoản **TT 99/2025/TT-BTC** hoặc **TT 133/2016/TT-BTC**, khóa trong năm tài chính (01/01–31/12), đổi được từ năm sau. Danh mục tài khoản đối chiếu phụ lục của từng thông tư; kế toán thêm tài khoản chi tiết (cấp 2, 3…) dưới tài khoản cha (số hiệu bắt đầu bằng số hiệu cha), xóa được tài khoản chi tiết chưa dùng; tài khoản của thông tư không sửa / xóa.
2. **Định khoản tự động theo sự kiện kinh tế**: thu tiền khách, thu hoàn ứng, thu khác, chi phí (tách thuế GTGT đầu vào khi có hóa đơn), trả nhà cung cấp, tạm ứng, hoàn tiền khách, chuyển quỹ, doanh thu + thuế đầu ra + giá vốn khi kho duyệt xuất bán, hàng bán bị trả lại. Mỗi sự kiện có cặp Nợ / Có sửa được; tài khoản quỹ, thuế; bảng **khoản mục thu chi → tài khoản** (khoản mục chưa gán được nhắc). Mặc định theo thông tư (VD chi phí vận chuyển: 6417 theo TT 99, 6421 theo TT 133). Có **Sổ nhật ký** (xuất CSV) và **Bảng cân đối số phát sinh** theo kỳ.
3. **Khung Hạch toán (Nợ / Có)** ở phiếu thu, phiếu chi, chuyển quỹ (hiện trước khi lưu) và ở bản xem phiếu.
4. **Lãi trên đơn** (chi tiết đơn, người có quyền quản lý bán hàng / kế toán / Giám đốc): Doanh thu thuần (sau chiết khấu, trừ hàng trả lại, chưa VAT) − Giá vốn tạm tính = **Lãi gộp chuẩn**; trừ chi phí gắn vào đơn (chưa gồm thuế được khấu trừ) = **Lãi ước tính**. Phiếu chi gắn đơn vẫn hạch toán vào tài khoản chi phí của khoản mục, kèm mã đơn.
5. **Một phiếu chi cho nhiều đơn**: "Tính vào chi phí của › Nhiều đơn bán (phân bổ)", chọn đơn, phân bổ theo doanh thu / số lượng / chia đều; cột phải hiện lãi ước tính từng đơn trước → sau.
6. **Giao diện Thu chi theo ảnh mẫu**: thanh công cụ (tìm kiếm, nút lọc gom khoản mục / đối tượng / loại phiếu, tải CSV, Chuyển quỹ / Phiếu thu / Phiếu chi); thẻ sổ gồm tab, chọn sổ có số dư, dòng Đầu kỳ + Thu − Chi = Cuối kỳ, bảng có cột Nguồn (mã chứng từ gốc), Trạng thái, cột thao tác (xem / sửa, in, hủy phiếu); cột Diễn giải ẩn mặc định (bật ở nút chọn cột).
7. **Phiếu thu**: thêm **Thu hoàn ứng** (chọn nhân viên, hiện số tạm ứng đang giữ trước / sau); chọn khách dạng thẻ (MST, còn nợ). **Phiếu chi**: chọn người nhận dạng thẻ (nhà cung cấp / nhân viên / khách, SĐT). **Chuyển quỹ**: thẻ quỹ có tên ngân hàng / số tài khoản (theo Cài đặt › Doanh nghiệp), mã phiếu CQ ở phần Ghi vào sổ, "In giấy rút tiền" khi rút từ ngân hàng; phí chuyển ghi khoản mục "Phí ngân hàng".
8. **Hủy đơn theo ảnh mẫu**: thẻ hủy nằm cột trái cùng bảng chứng từ (tự mở tab Chứng từ, thêm dòng "Phiếu chi hoàn tiền · Cần lập"); cột phải Thanh toán (có "Khách trả thừa") và **Quy trình hủy**; ẩn các nút thu tiền / xuất kho / hóa đơn khi đang hủy.

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử: chọn TT 99 → phiếu thu 2 đơn (Nợ 111 / Có 131) → hủy phiếu (phiếu đảo) → chuyển quỹ có phí (Nợ 111, Nợ 6427 / Có 112) → phiếu chi 600.000 có hóa đơn 8% phân bổ 2 đơn (Nợ 152 555.556, Nợ 1331 44.444 / Có 111; mỗi đơn chịu 277.778) → bảng cân đối số phát sinh tổng Nợ = tổng Có → nhập trả, hoàn tiền ở Phiếu chi › Hoàn tiền khách → hủy đơn. Chạy lại luồng đơn hàng v50, v51 không lỗi; xem được ở giao diện tối. Ảnh ở thư mục `anh-v51-3`.
**Giới hạn**: Báo cáo tình hình tài chính (B01) và Kết quả kinh doanh (B02) theo mẫu từng thông tư chưa làm (cần thêm bút toán mua hàng, lương, khấu hao, số dư đầu kỳ các tài khoản). Giá vốn là tạm tính theo giá vốn hiện tại của mã hàng, chưa tự cập nhật theo bình quân cuối kỳ. Chưa có phân bổ theo trọng lượng (mã hàng chưa có trường trọng lượng). Năm tài chính tính theo năm dương lịch.

## (v51.2) 3A CRM v51.2 (Thu chi nâng cấp, hủy đơn đã có chứng từ — dựa trên v51.1)

> Không đổi bảng, SQL, không thêm thư viện. Phiếu quỹ thêm vài trường tùy chọn (phiếu đảo, các khoản thu gộp, đơn chịu chi phí, hóa đơn đầu vào, chứng từ kèm); dữ liệu cũ đọc như trước.

## Cập nhật v51.2 (20/11)
1. **Sổ thu chi**: thay 4 thẻ số liệu bằng một dòng Đầu kỳ + Thu − Chi = Cuối kỳ. Sổ chi tiết có thêm cột **Nguồn** (Đơn hàng kèm mã đơn, Lập tay, Kho, Hoa hồng, Công tác phí, Phiếu đảo, Chuyển quỹ…) và **Trạng thái** (Hiệu lực / Đã hủy / Hủy một phần / Phiếu đảo). Phiếu đã hủy hiện mờ, số phiếu gạch ngang. Bỏ đoạn ghi chú dài cuối bảng.
2. **Bấm phiếu tự sinh ngay trong Thu chi** mở bản xem: bản in phiếu, Chứng từ gốc (bấm Mở để sang đơn hàng / đơn xưởng), số tiền và quỹ khóa, sửa được Ngày chứng từ và Diễn giải (đồng bộ ngày vào khoản thu trên đơn). Phiếu thu / chi của đơn hàng có **Hủy phiếu** (bắt buộc lý do): sinh phiếu đảo, gỡ khoản thu khỏi đơn (đơn quay về còn phải thu). Phiếu tự sinh từ nghiệp vụ khác hướng dẫn hủy ở chứng từ gốc. Phiếu lập tay vẫn sửa / xóa như cũ.
3. **Phiếu thu** (khung rộng 2 cột): loại Thu tiền khách hàng / Thu khác. Thu tiền khách: chọn khách → hiện các đơn còn phải thu; tick đơn, nhập số thu từng đơn hoặc nhập tổng rồi "Phân bổ cho đơn cũ trước"; một phiếu thu cho nhiều đơn, các đơn ghi nhận doanh thu ngay. Cột phải: công nợ khách trước / sau, tồn quỹ trước / sau. Số tiền bằng chữ, chứng từ kèm (ảnh, PDF ≤ 1 MB), In phiếu sau khi lưu, Lưu và thêm mới.
4. **Phiếu chi**: loại Chi phí / Trả nhà cung cấp / Tạm ứng / Hoàn tiền khách. Chi phí tính vào đơn bán hoặc đơn xưởng (cột phải hiện chi phí đã tính của đơn trước / sau). Hóa đơn đầu vào: số hóa đơn, thuế suất, tiền thuế tự tính. Hoàn tiền khách: chọn khách → các đơn đang trả thừa (kể cả đơn đã hủy), hoàn theo từng đơn. Cảnh báo khi quỹ âm sau khi chi.
5. **Chuyển quỹ**: hai thẻ Từ quỹ / Sang quỹ với số dư trước → sau, nút đổi chiều; một phiếu CQ hiện ở cả hai sổ; nhập **Phí chuyển** thì tự lập thêm phiếu chi từ quỹ nguồn.
6. **Hủy đơn đã có chứng từ** (không xóa): menu ⋯ › Hủy đơn mở bảng kiểm tra: hàng đã xuất phải nhập trả đủ (nút **Lập phiếu nhập trả** gửi kho duyệt), tiền khách đã trả phải hoàn đủ (nút **Lập phiếu chi hoàn tiền**, chọn tiền mặt / chuyển khoản; nhân viên không phải kế toán thì là Đề nghị hoàn tiền chờ kế toán xác nhận), hóa đơn đã xuất nhắc lập hóa đơn điều chỉnh, phiếu xuất chờ kho được hủy kèm, yêu cầu hóa đơn đang chờ được trả lại. Đủ điều kiện mới bấm Hủy đơn (bắt buộc lý do); đơn đóng lại, giữ toàn bộ chứng từ.
7. **Đơn đã hủy**: số phải thu = 0, tiền khách đã trả thành tiền phải hoàn; trong đơn có nút "Hoàn tiền khách". Menu Xóa đơn ghi đúng lý do: "đã xuất kho, dùng Hủy đơn" / "đã có phiếu thu, dùng Hủy đơn".

**Kiểm tra**: TypeScript không lỗi (kể cả strict). Chạy thử: 2 đơn của cùng khách → kho xuất → kế toán lập 1 phiếu thu cho 2 đơn → bấm phiếu trong Thu chi, hủy → sinh phiếu đảo, 2 đơn quay về chưa thu; chuyển quỹ có phí → thêm phiếu chi phí; đơn đã thu tiền: lập phiếu nhập trả → kho duyệt → kế toán hoàn tiền ở Phiếu chi › Hoàn tiền khách → người lên đơn hủy đơn thành công. Chạy lại luồng đơn hàng v50 không lỗi. Ảnh ở thư mục `anh-v51-2`.
**Giới hạn**: khung Hạch toán (Nợ / Có) trong ảnh mẫu chưa làm vì cần chốt hệ thống tài khoản; chứng từ kèm lưu trong dữ liệu phiếu (ảnh được nén) nên giới hạn 6 tệp / phiếu.

## (v51) 3A CRM v51 (phân quyền theo tác vụ: Truy cập · Thêm mới · Sửa · Xóa · Duyệt · Thanh toán · Xem tất cả — dựa trên v50.2)

> Không đổi bảng, SQL, không thêm thư viện. Ma trận dùng chính dữ liệu phân quyền cũ (phân hệ, thao tác, phạm vi, ngoại lệ tài khoản), chỉ thêm 9 quyền mới; cấu hình cũ giữ nguyên.

## Sửa v51.1 (20/11)
1. **Nhóm Giám đốc không khóa**: cấu hình từng ô như nhóm khác; chỉ giữ cố định quyền vào và sửa Cài đặt của Giám đốc để không tự khóa mình. Quyền Giám đốc giờ đọc đúng theo ma trận (bỏ ép toàn quyền).
2. **Xóa đơn hàng**: người có quyền "Đơn hàng bán · Xóa" xóa được đơn chưa xuất kho và chưa có phiếu thu đã xác nhận (không cần hủy trước); phiếu xuất đang chờ kho được hủy theo; có Hoàn tác. Khi không xóa được, menu ghi rõ lý do (chưa có quyền / đã xuất kho / đã có phiếu thu). Trước đây chỉ xóa được đơn đã hủy nên bấm không có tác dụng.
3. **Yêu cầu xuất hóa đơn** mở bảng riêng: thông tin xuất hóa đơn (tên đơn vị, MST, người mua, địa chỉ, email nhận hóa đơn) tự điền từ hồ sơ khách hàng / đơn; thiếu thì bắt buộc nhập (MST 10 hoặc 13 số, hoặc chọn khách cá nhân không MST; email hợp lệ); hàng hóa kế thừa từ đơn: chọn dòng, số lượng (không vượt phần chưa xuất hóa đơn), đổi tên hàng trên hóa đơn; tự tính tiền hàng, VAT, tổng; tùy chọn lưu thông tin vào hồ sơ khách. Kế toán thấy đủ thông tin người mua và hàng hóa khi xử lý; bản xem chứng từ có đủ các thông tin này.

## Cập nhật v51 (20/11)
1. **Cài đặt › Phân quyền làm lại**: cột trái là nhóm quyền dạng cây (Giám đốc, Trưởng MKT, Trưởng phòng › Nhân viên KD, Kế toán) kèm số tài khoản, lối vào Ngoại lệ từng tài khoản và Nhật ký thay đổi. Đầu trang: thành viên nhóm, phạm vi dữ liệu. Tab Ma trận quyền / Người dùng / Nhật ký thay đổi.
2. **Ma trận chức năng × 7 tác vụ**: mỗi ô gắn với quyền thật (bật phân hệ hoặc một thao tác cụ thể); ô không áp dụng gạch mờ; tắt Truy cập thì cả dòng khóa; bật / tắt cả cột ở tiêu đề; tìm chức năng; sao chép quyền từ nhóm khác. Thao tác cũ chưa có ô riêng tự hiện thành dòng con trong phân hệ của nó.
3. **Sửa nháp rồi Lưu**: thanh dưới cùng đếm thay đổi chưa lưu, Bỏ thay đổi / Lưu phân quyền; mỗi thay đổi ghi nhật ký.
4. **Quyền riêng từng tài khoản** ở tab Người dùng: đổi phạm vi dữ liệu, bấm tên để mở ma trận của người đó (ô viền cam là khác nhóm), Đưa về theo nhóm.
6. **Quyền mới**: Lên đơn bán; Duyệt đơn trong ngưỡng; Xem tất cả đơn / khách hàng / lead (bỏ qua phạm vi dữ liệu theo từng chức năng); Xóa khách hàng (tách khỏi Sửa); Xóa đơn xưởng, lệnh sản xuất, lịch lắp đặt.
7. **Thêm thao tác ở danh sách** (chế độ xưởng): Lệnh sản xuất (xem / sửa, xóa lệnh chưa làm và chưa có lịch lắp), Lắp đặt (xem / sửa, xóa lịch chưa nghiệm thu), Đơn xưởng (xem / sửa, xóa đơn chưa có phiếu thu / lệnh sản xuất); xóa có Hoàn tác.

**Kiểm tra**: TypeScript không lỗi (kể cả strict); chạy thử: Giám đốc tắt "Đơn hàng bán · Thêm mới" và bật "Khách hàng · Xem tất cả" cho Nhân viên KD, lưu → Hà không còn nút Lên đơn bán, thấy mọi khách hàng; cấp riêng "Thêm mới" cho Bảo → Bảo vẫn lên đơn được; nhật ký ghi thay đổi. Chạy lại toàn bộ luồng đơn hàng v50.1 không lỗi. Ảnh ở thư mục `anh-v51`.
**Giới hạn**: nhóm quyền là 5 vai trò sẵn có (chưa tạo nhóm tùy ý như Kho vận, Kỹ thuật dự án; dùng quyền riêng từng tài khoản để thay); thao tác xóa ở Xưởng / Sản xuất / Lắp đặt mới kiểm tra bằng TypeScript, chưa chạy thử trên doanh nghiệp chế độ xưởng; phạm vi xem vẫn lọc ở giao diện như v50.2.

## Sửa v50.2 (20/11, phân quyền đơn hàng)
1. **Đơn đã hoàn thành vẫn cập nhật được thông tin** (nguồn đơn, nguồn chứng từ, người thực hiện, người nhận, SĐT, ngày / địa chỉ giao, ghi chú, khách lấy hóa đơn) bằng nút "Cập nhật thông tin" ở khối Thông tin đơn hàng; không đổi hàng hóa, giá; ghi vào nhật ký đơn. Yêu cầu xuất hóa đơn gửi được cả khi đơn đã hoàn thành (và cả đơn trước đó chọn không lấy hóa đơn).
2. **Chứng từ liên quan chỉ xem**: bấm dòng chứng từ mở bản xem dạng file (phiếu xuất / nhập trả, phiếu thu / chi, yêu cầu hóa đơn, đặt hàng), có In / lưu PDF. Nút "Sửa chứng từ" chỉ hiện với Giám đốc và người có quyền "Bán hàng: sửa / hủy chứng từ liên quan" (mặc định Kế toán). Hủy phiếu thu của đơn cũng theo quyền này.
3. **Phân quyền chi tiết** ở Cài đặt › Phân quyền, nhóm Bán hàng: sửa hàng hóa / hủy đơn của người khác; cập nhật thông tin đơn của người khác; xóa đơn đã hủy; sửa / hủy chứng từ liên quan. Giám đốc luôn có toàn quyền.
4. **Phạm vi xem đơn** theo "Phạm vi dữ liệu" (vai trò hoặc từng tài khoản, do Giám đốc cấp): Chỉ của mình = đơn mình lên; Phòng ban = đơn của người cùng phòng; Toàn doanh nghiệp = mọi đơn. Kế toán xem mọi đơn để thu tiền, xuất hóa đơn. Người đang phải duyệt đơn / duyệt kho vẫn mở được đơn đó; đơn ngoài phạm vi hiện thông báo không có quyền. Lưu ý: phạm vi xem đơn đang lọc ở giao diện; dữ liệu giữa các doanh nghiệp vẫn tách bằng RLS như cũ, nhưng máy chủ chưa chặn theo từng đơn trong cùng doanh nghiệp.

## Sửa luồng v50.1 (20/11, sau góp ý)
1. **Lưu đơn chỉ ghi nhận doanh số**: không còn tự sinh phiếu xuất kho, không tự sinh phiếu thu (bỏ "Khách trả trước" và "gửi xuất kho ngay" trên form). Luồng: Lưu đơn → Duyệt → Yêu cầu xuất kho (bấm tay) → kho Duyệt / Từ chối → kế toán lập / xác nhận phiếu thu.
2. **Duyệt đơn luôn là một bước**: đơn chạm điều kiện quy trình "Đơn bán" thì chờ người duyệt theo quy trình (có báo); đơn trong ngưỡng thì người lên đơn (hoặc Giám đốc / người có quyền) bấm Duyệt đơn.
3. **Doanh thu = tiền kế toán đã thu**: danh sách đổi cột thành Doanh số (trước VAT) · VAT · Tổng đơn · Doanh thu (phiếu thu kế toán đã xác nhận) · Còn lại; thêm cột tùy chọn "Chờ kế toán thu". Nhân viên không phải kế toán chỉ "Báo đã nhận tiền" (chờ kế toán xác nhận); kế toán "Lập phiếu thu" thì vào quỹ ngay.
4. **Phiếu kho**: danh sách phiếu có cột Thao tác (Duyệt / Từ chối) cho người có quyền duyệt; trong phiếu có nút Từ chối (bắt buộc lý do), báo người lập phiếu / người lên đơn; đơn trở về "Đã duyệt" để gửi lại. Giám đốc duyệt được cả phiếu do mình lập.
5. **Quyền mới "Bán hàng: sửa, hủy, xóa đơn"** (Cài đặt › Phân quyền; mặc định Giám đốc, Trưởng phòng; Giám đốc luôn có): menu ⋯ ở từng dòng đơn và trong đơn: Sửa đơn (khi chưa xuất kho, sửa xong phải duyệt lại), Hủy đơn (hủy luôn phiếu xuất đang chờ kho), Xóa đơn (đơn đã hủy, chưa có phiếu thu, có Hoàn tác). Người lên đơn sửa / hủy được đơn của mình. Hủy phiếu thu của đơn (Giám đốc / kế toán / quyền trên): phiếu đã vào quỹ thì sinh phiếu đảo, giữ lịch sử sổ quỹ.

## Cập nhật v50 (20/11)
1. **Danh sách đơn hàng**: tiêu đề "Quản lý đơn hàng", ô tìm kiếm ở giữa, chọn thời gian (Tất cả, Hôm nay … Năm nay, Thời gian khác có Từ / Đến ngày + Áp dụng), nút bộ lọc mở khung 2 cột (theo ngày đặt / ngày tạo, mã đơn, nguồn đơn, NV bán, khách, kho, trạng thái xuất kho, phương thức / trạng thái thanh toán, hóa đơn thuế, doanh thu lớn hơn / nhỏ hơn, có hàng trả lại, quá hạn), nút chọn cột theo 3 nhóm (cột cố định có khóa, Mặc định, Lưu cho tôi), xuất CSV / in (đơn đã chọn hoặc cả danh sách), Lên đơn bán (phím N). Tab Tất cả / Chờ duyệt / Đã duyệt / Chờ xuất kho / Chưa thanh toán / Đã thanh toán / Hoàn thành / Đã hủy nằm cùng hàng với phân trang 20 / 50 / 100. Mã đơn 2 dòng (mã / NV bán), dòng tổng theo bộ lọc.
2. **Mã đơn mới** dạng `DHddmmyy-NN` (vd. DH201126-01); có thể tự nhập khi tạo đơn (kiểm tra trùng).
3. **Tạo đơn hàng**: 2 cột. Thông tin đơn hàng (khách + nút thêm khách mới, mã đơn, nguồn đơn, người thực hiện, kho xuất, nguồn chứng từ, số hóa đơn thuế do kế toán nhập); bảng Hàng hóa nhập trực tiếp từng ô (mã / tên chọn từ danh mục, tồn kho, SL, đơn giá, CK%, CK đồng, VAT%); Giao hàng & ghi chú. Cột phải: Quy trình xử lý (báo trước đơn có cần duyệt và lý do), Thanh toán (tiền mặt / chuyển khoản / công nợ + trả trước), Công nợ khách. Nút Gửi duyệt / Lưu đơn (F9), Lưu nháp.
4. **Chi tiết đơn**: bỏ thanh bước trên cùng; tab Hàng hóa (bảng như tạo đơn + Đã xuất / Trả lại / Còn phải xuất) và Chứng từ liên quan (phiếu xuất / nhập trả, phiếu thu, hóa đơn, đặt hàng NCC, lệnh sản xuất; lọc Kho / Thu chi / Hóa đơn); Trao đổi & nhật ký (ghi trao đổi trên đơn + nhật ký hệ thống). Cột phải: Quy trình xử lý (hóa đơn, thanh toán chạy song song), Thanh toán + lịch sử thu chi, Công nợ khách.
5. **Trang Duyệt đơn** (riêng, mở từ chi tiết đơn): đi lần lượt các đơn chờ mình duyệt; bảng Kiểm tra trước khi duyệt (điều kiện quy trình, chiết khấu, tồn khả dụng, hạn mức công nợ, giao hàng, giá bán so với giá vốn) phải đánh dấu đã xem các điểm cần lưu ý mới duyệt được; Từ chối / Yêu cầu bổ sung bắt buộc ý kiến; cột phải quy trình duyệt nhiều bước, CRM 3A phân tích thói quen trả tiền, thanh toán, công nợ.
6. **Trang Ghi thu** (riêng): khách trả / hoàn tiền (khi khách trả thừa), ngày thu, tiền mặt / chuyển khoản, tài khoản nhận, người nộp, số tiền (Thu đủ / 50%), gắn hóa đơn thuế, ghi chú; Lưu hoặc Lưu & in phiếu; lịch sử thu chi của đơn (xác nhận, in lại phiếu). Kế toán lưu là vào quỹ ngay; nhân viên khác lưu thì chờ kế toán xác nhận.

**Kiểm tra**: TypeScript không lỗi (kể cả strict); chạy thử trên trình duyệt: NV kinh doanh tạo đơn 2 dòng (CK 15% → Gửi duyệt) → Trưởng phòng mở trang Duyệt đơn, đánh dấu các điểm cần xem, duyệt → NV gửi yêu cầu xuất kho → kế toán duyệt xuất một phần → trang Ghi thu thu đủ → chi tiết đơn hiện Đã xuất / Còn phải xuất, chứng từ liên quan, nhật ký; bộ lọc, chọn cột, chọn thời gian hoạt động. Ảnh ở thư mục `anh-v50`.
**Giới hạn**: chưa đọc ủy nhiệm chi tự động và chưa có hình thức Bù trừ ở trang Ghi thu; tiến độ phiếu kho chỉ có Chờ kho / Đã xuất (chưa tách soạn, kiểm, giao); chưa có module Hóa đơn điện tử riêng.

## Cập nhật v49 (20/11)
1. **Bán hàng (NV kinh doanh)**: lên đơn → duyệt theo quy trình "Đơn bán" (Cài đặt › Quy trình & phê duyệt: điều kiện cần duyệt, người duyệt; đơn không chạm điều kiện thì tự duyệt) → bấm **Yêu cầu xuất kho**. Hệ thống tạo phiếu xuất chờ duyệt (số còn lại của từng dòng) và báo người duyệt kho.
2. **Kho**: mở phiếu ở Kho › Phiếu kho › Xuất (hoặc Trung tâm phê duyệt), sửa số thực xuất nếu xuất một phần (không vượt số yêu cầu) → **Duyệt**: trừ tồn (dùng hàng giữ chỗ theo PO trước), đơn tự ghi "Đã xuất", trạng thái **Xuất một phần** hoặc **Hoàn thành** khi xuất đủ; báo người lên đơn. Phần chưa xuất: NV kinh doanh bấm Yêu cầu xuất kho tiếp.
3. **Trả hàng**: kho lập **phiếu nhập kho**, chọn **Đơn hàng trả lại** (nạp các dòng đã xuất), nhập số trả, chọn kho nhận → duyệt: cộng tồn, đơn ghi cột "Trả", giảm số phải thu (giá sau chiết khấu + VAT); báo người lên đơn (và kế toán nếu đơn đã thu tiền). Hủy phiếu đã duyệt thì đơn trừ lại số đã xuất / đã trả.
4. **Kế toán**: mở đơn ở Bán hàng → **Ghi thu** (tự sinh phiếu thu quỹ); tab "Chưa thu đủ" lọc đơn còn phải thu; báo khi khách trả thừa (sau trả hàng).
5. **Hóa đơn**: trong đơn có **Yêu cầu xuất hóa đơn** (số tiền, ghi chú) gửi kế toán; kế toán nhập số hóa đơn → "Đã xuất", hoặc trả lại có lý do; tab "Chờ xuất HĐ".
6. **Danh sách đơn bán**: bỏ hàng chỉ số; tab Tất cả / Chờ duyệt / Chờ xuất kho / Xuất một phần / Hoàn thành / Chưa thu đủ / Chờ xuất HĐ / Đã hủy; lọc thời gian (hôm nay … năm nay); bộ lọc gom vào nút phễu (thanh toán, NV bán, kho); mỗi trường 1 cột, 8 cột ẩn sẵn bật ở nút chọn cột; dòng tổng.
7. **Chi tiết đơn**: thanh bước Tạo đơn → Duyệt → Yêu cầu xuất kho → Kho xuất → Hoàn thành; bảng hàng có Đặt / Đã xuất / Chờ kho / Còn lại / Trả; khối "Phiếu kho của đơn"; khối Hóa đơn; khóa sửa khi đã xuất.
8. Nút **Yêu cầu xuất hóa đơn** và khối Hóa đơn luôn có trong đơn (sau khi đơn được duyệt), không phụ thuộc ô "Xuất hóa đơn VAT" lúc lên đơn.
9. Bảng dùng chung: nút chọn cột không còn đè lên tiêu đề cột cuối khi các cột cuối đang ẩn.

**Kiểm tra**: TypeScript không lỗi (kể cả strict); chạy thử trên trình duyệt: NV kinh doanh lên đơn 5 cuộn → yêu cầu xuất kho → kế toán (quyền duyệt kho) duyệt xuất 2 → đơn "Xuất một phần" → yêu cầu tiếp → duyệt 3 từ Trung tâm phê duyệt → "Hoàn thành"; yêu cầu xuất hóa đơn → kế toán ghi số HĐ; ghi thu; kho nhập trả 1 cuộn theo mã đơn → đơn ghi Trả 1, giảm phải thu 307.800. Chạy lại kiểm tra v48 (duyệt đơn giảm giá, đề nghị 3 bước, ủy quyền) không lỗi.
**Giới hạn**: đơn có vật tư xưởng / hàng gia công (MFG) vẫn xuất theo cách cũ; hủy phiếu xuất đã duyệt không trả lại hàng giữ chỗ theo PO (chỉ hoàn phần tồn tự do); "Hoàn thành" tính theo xuất đủ, chưa xét thu tiền / hóa đơn (theo dõi riêng); chưa kết nối nhà cung cấp hóa đơn điện tử (kế toán nhập số HĐ tay).


# 3A CRM v48 (Quy trình & phê duyệt, Đề nghị, bảng chọn nhiều, ảnh nổi / con dấu, nhập Excel — dựa trên v46)

> Không đổi bảng, SQL. Không thêm thư viện. Dữ liệu mới nằm trong dữ liệu doanh nghiệp: `wfDefs` (quy trình đã sửa / tự tạo), `wfRuns` (tiến trình duyệt nhiều bước, đề nghị), `wfPolicy`, `wfDelegations`. Dữ liệu cũ mở bình thường; yêu cầu đang chờ từ bản trước vẫn duyệt được.
> Máy chủ: sửa `src/app/api/ai/extract/route.ts` (nhận bảng Excel, gộp tên hàng xuống dòng) và `src/app/api/_lib/ai.ts` (giới hạn trả lời 8.192 token cho danh sách dài).

## Cập nhật v48 (19/11)

**Cài đặt › Quy trình & phê duyệt (mới)**
- 13 quy trình có sẵn (hiện theo loại doanh nghiệp): duyệt giá báo giá, hợp đồng, đơn bán (giảm giá / vượt hạn mức nợ), xác nhận tiền thu đơn bán, công tác / nghỉ, chi phí công tác, đề xuất quỹ MDF, thẩm định POP & đối soát hóa đơn, phiếu kho, nội dung marketing, báo giá xưởng lãi gộp thấp, bản vẽ triển khai, xác nhận tiền thu đơn hàng.
- Sửa từng quy trình: điều kiện cần duyệt (lãi gộp, giá trị, chiết khấu…), thêm / bớt / đổi thứ tự bước, người duyệt (trưởng phòng của khách / dự án, quản lý trực tiếp, vai trò, người cụ thể, thủ kho), bước có điều kiện, SLA, hạn mức bước, hạn mức cá nhân, quá hạn chuyển cấp trên, cho / không cho yêu cầu bổ sung; chạy thử với số liệu giả định; lưu thành phiên bản mới, nhật ký thay đổi.
- Quy tắc chung: không tự duyệt; Giám đốc duy nhất được tự duyệt (ghi nhật ký bảo mật); Giám đốc duyệt thay mọi bước; quá SLA thì trưởng phòng của người duyệt / Giám đốc cùng duyệt được; người duyệt nghỉ phép cả ngày thì tự chuyển người thay.
- Ủy quyền duyệt theo khoảng ngày (người duyệt thay, ghi "duyệt thay ai").
- Tạo quy trình mới: biểu mẫu tự thiết kế (chữ, số, số tiền, ngày, chọn, file / ảnh, người, khách hàng), 5 mẫu sẵn (mua tài sản, tạm ứng, thanh toán nhà cung cấp, văn phòng phẩm, tuyển dụng), ai được gửi, tiền tố mã, sau khi duyệt (báo người gửi, tự sinh phiếu chi, báo thêm một người).

**Công việc › Đề nghị (mới)**: chọn loại đề nghị, điền biểu mẫu, xem trước đường duyệt; theo dõi từng bước; rút lại; sửa và gửi lại khi bị trả; in phiếu đề nghị có người duyệt; người duyệt duyệt / từ chối / yêu cầu bổ sung ngay trong đề nghị. Đề nghị cũng hiện ở Trung tâm phê duyệt (nhóm "Đề nghị").

**Sửa lỗi luồng duyệt (theo kiểm tra v46)**
1. Báo giá khách không gắn dự án tới đúng Trưởng phòng của khách (trước chỉ Giám đốc thấy).
2. Báo giá Giám đốc tự lập không còn bị kẹt (Giám đốc duy nhất tự duyệt, có nhật ký).
3. Báo giá điều chỉnh: bản cũ rời hàng chờ.
4. Phiếu kho chờ duyệt vào Trung tâm phê duyệt, báo người duyệt khi lập phiếu; người lập không tự duyệt phiếu chờ của mình.
5. Lịch công tác đã duyệt mà đổi thời gian / chi phí thì phải duyệt lại.
6. Thông báo lọc theo người nhận (mã người dùng); Trưởng MKT không còn xem thông báo của người khác.
7. Không tự duyệt: đề xuất quỹ, POP, nội dung marketing, bản vẽ, hợp đồng (trừ Giám đốc duy nhất).
8. Duyệt hợp đồng / đề xuất quỹ từ danh sách đi qua quy trình; từ chối nhập lý do ở Công việc.
9. Hạn mức: tùy chọn "người duyệt phải đủ hạn mức cá nhân" và "hạn mức bước" cho mọi quy trình.
10. Đơn bán: người không có quyền duyệt phiếu kho bấm "Gửi yêu cầu xuất kho", Thủ kho / Kế toán duyệt; đơn giảm giá trên 10% hoặc vượt hạn mức nợ chờ Trưởng phòng duyệt mới xuất kho; tiền thu chờ xác nhận vào Trung tâm phê duyệt.
11. Báo giá xưởng (ALUX) lãi gộp dưới 25% phải duyệt mới in / nhận cọc.
12. Bản vẽ chờ duyệt vào Trung tâm phê duyệt, báo người duyệt.

**Bảng**: mọi bảng dùng chung có ô tích chọn nhiều dòng + thanh thao tác (sao chép, xuất CSV, in các dòng chọn, thao tác riêng như in phiếu / hủy đơn ở Bán hàng) và nút chọn cột hiển thị (nhớ theo trình duyệt; "Hiện tất cả", "Mặc định"). Danh sách đơn bán có thêm 4 cột ẩn sẵn: NV bán, Kho xuất, Hẹn giao, Hạn công nợ. Bảng đã có ô chọn riêng (lead, khách hàng, Trung tâm phê duyệt…) giữ cách chọn cũ.

**Báo giá / hợp đồng › Sửa trực tiếp**
- "Ảnh nổi": ảnh PNG kéo thả tự do, đặt trên hoặc dưới chữ, phóng to / thu nhỏ, phím mũi tên nhích (Shift: 10px), Delete để xóa; không làm xô lệch chữ.
- "Dấu & ký" (ảnh mộc ở Cài đặt › Doanh nghiệp) hoặc "Dấu / ký khác": báo giá đặt ở đầu trang đè lên góc logo; hợp đồng đặt đúng ô "Đại diện bên bán / Bên B", giữ khoảng trống ký; kéo chỉnh được. Ảnh mộc đã in sẵn trong ô ký được chuyển thành ảnh nổi (không bị trùng). Vị trí gắn theo ô nên bản in / PDF đúng chỗ.
- Khung sửa dùng đúng khổ A4 như bản in.

**Báo giá › Nhập từ ảnh / PDF / Excel**: nhận .xlsx và .csv (đọc trên trình duyệt; có phân tích thì CRM 3A phân tích bảng, chưa bật thì tự nhận cột Tên / ĐVT / SL / Đơn giá); .xls đời cũ nhắc lưu lại .xlsx. Tên hàng xuống nhiều dòng trong PDF / ảnh không còn bị tách thành nhiều dòng hàng (máy chủ và trình duyệt cùng nối dòng tiếp nối vào tên dòng trên); danh sách dài bị cắt giữa chừng vẫn giữ các dòng đã đọc trọn.

**Kiểm tra**: TypeScript không lỗi (kể cả strict); chạy thử trên trình duyệt với 6 tài khoản mẫu: đề nghị 3 bước (Trưởng phòng → Giám đốc → Kế toán, tự sinh phiếu chi); báo giá khách tới Trưởng phòng; bản cũ rời hàng chờ; Giám đốc tự duyệt báo giá của mình; đơn bán giảm giá chờ duyệt → yêu cầu xuất kho → Kế toán duyệt; phiếu kho mẫu duyệt trong Trung tâm; ủy quyền duyệt thay; chọn nhiều + chọn cột; con dấu ở báo giá / hợp đồng, so vị trí khi in; nhập Excel (có và không có phân tích).
**Chưa làm / giới hạn**: nhắc lại tự động theo giờ khi quá SLA (hiện là chuyển thêm người duyệt và đánh dấu quá hạn); bước "cần tất cả người trong nhóm cùng duyệt"; file Word xuất ra không giữ vị trí ảnh nổi (PDF / in giữ đúng); nhập Excel và gộp tên hàng mới thử với dữ liệu giả lập, cần thử lại với file thật trên bản có khóa phân tích.


# 3A CRM v46 (phân hệ Bán hàng, sắp xếp lại menu trái — dựa trên v45)

> Không đổi bảng, API hay SQL, không thêm thư viện. Đơn bán lưu trong dữ liệu doanh nghiệp như các phân hệ khác (khóa mới `salesOrders`); dữ liệu cũ mở bình thường.

## Cập nhật v46 (19/11)
**Menu trái** (phân phối): Tổng quan · Làm việc · **Bán hàng** (Bán hàng, Khách hàng, Dự án, Tài liệu) · **Marketing** (Lead, Auto Content, MDF/CS) · Hàng hóa · Tài chính (Thu chi, Công nợ) · Cài đặt.
Sản xuất (ALUX): Bán hàng (Bán hàng, Khách hàng, Đơn hàng, Tài liệu) · Marketing (Lead, Auto Content) · Xưởng · Tài chính · Cài đặt. Đường dẫn cũ (#/…/marketing, /claims, /docs) vẫn mở đúng trang.

**Bán hàng › danh sách đơn bán**: 4 số (doanh số hôm nay so với hôm qua, doanh số tháng, chờ xuất kho, ghi công nợ trong tháng), tab Tất cả / Chờ xuất kho / Đang giao / Hoàn thành / Đã hủy / Từ báo giá, tìm theo mã đơn, khách, SĐT, mã hàng, lọc hình thức thanh toán, xuất CSV.

**Lên đơn bán** (tại quầy): tìm hoặc quét mã hàng (Enter thêm dòng đầu), gợi ý hiện tồn khả dụng và giá đã bán cho khách này; khách CRM (hiện đang nợ / hạn mức / khoản quá hạn, tự áp bảng giá) hoặc khách lẻ (tên + SĐT); thanh toán Tiền mặt / Chuyển khoản / Trả một phần / Công nợ (hạn ngày); VAT từng dòng, chiết khấu, phí giao; Lấy tại cửa hàng / Giao hàng / Gửi xe; "Xuất kho ngay khi hoàn tất"; Lưu tạm; phím F9 = Hoàn tất.
Sản xuất: bán vật tư, phụ kiện (trừ tồn Vật tư, lập phiếu PX) và sản phẩm gia công trong bảng giá (đơn vị bộ / cái → tự tạo lệnh sản xuất, xuất giao khi xưởng làm xong).

**Chốt báo giá tự tạo đơn bán**: Chốt đơn dự án, Ghi nhận chốt báo giá nháp, và (mới) Ghi nhận chốt báo giá của khách có sẵn trong CRM → tạo đơn bán lấy nguyên giá, chiết khấu, VAT, hạn công nợ. Màn báo giá đã chốt có thẻ "Đơn bán tự tạo khi chốt": từng mã đủ hàng (đang giữ) hoặc thiếu, nút **Tạo phiếu đặt hàng** (lập PO theo nhà cung cấp cho phần thiếu, hàng về tự giữ chỗ cho khách / dự án) và **Giao trước phần có sẵn** (tách phần thiếu sang đơn giao sau).

**Chi tiết đơn**: Xuất kho (dùng hàng giữ chỗ cho khách / dự án trước, phần còn lại lập phiếu xuất kho XK đã duyệt, trừ tồn kho đã chọn), Đã giao xong, Hủy đơn (chỉ khi chưa xuất kho; đã xuất thì nhập trả ở Kho), In phiếu bán hàng, Thu tiền (người có quyền quỹ: tự sinh phiếu thu "Thu tiền bán hàng"; người khác: chờ Kế toán xác nhận), chứng từ liên quan.

**Giữ hàng**: đơn chưa xuất kho giữ mềm số lượng (chưa trừ tồn); đơn lên trước được ưu tiên hàng. **Công nợ**: đơn đã xuất kho chưa thu đủ vào Tài chính › Công nợ & tuổi nợ (hạn = ngày xuất kho + số ngày công nợ, chỉ tính tiền Kế toán đã xác nhận).

**Quyền**: thêm dòng "Bán hàng" trong ma trận phân quyền (mặc định bật cho mọi vai trò trừ Marketing). Lên đơn: quyền lập phiếu kho hoặc quản lý đơn hàng; Xuất kho: quyền xuất giao / quản lý kho / duyệt phiếu kho; Đặt hàng: quyền PO; xác nhận tiền: Kế toán.

**Kiểm tra**: TypeScript không lỗi (kể cả strict như Next build); chạy thử trên trình duyệt: lên đơn tại quầy trả tiền mặt (tự xuất kho XK, phiếu thu vào quỹ), chốt báo giá nháp thiếu hàng → tự tạo đơn, lập PO phần thiếu, tách giao trước, xuất kho; đơn công nợ khách CRM → vào bảng tuổi nợ; giao diện ALUX tìm vật tư đúng tồn; không lỗi console.
**Chưa làm**: giữ hàng chưa hiện ở màn Kho (chỉ hiện ở Bán hàng và báo giá); trả hàng sau khi xuất kho làm bằng phiếu nhập ở Kho; quét mã vạch dùng máy quét dạng bàn phím (gõ vào ô tìm), chưa dùng camera.

# 3A CRM v45 (sửa theo góp ý test báo giá — dựa trên v44)

> Cần cài thêm thư viện: `jspdf`, `html2canvas` (tạo PDF để chia sẻ / đính kèm), `nodemailer` (gửi email từ máy chủ). Script `cai-dat-v45.ps1` tự cài.
> Gửi email thật cần biến môi trường SMTP_* trên Vercel (xem env.local.example). Không đổi bảng / SQL.

## Cập nhật v45 (19/11)
1. **Báo giá nháp**: Sửa (lưu đè, giữ số), Xóa (có Hoàn tác), Báo giá điều chỉnh (phiên bản mới) — trong màn báo giá và menu "⋮" ở Tài liệu › Báo giá. Báo giá không gắn dự án cũng tạo được báo giá điều chỉnh; các phiên bản gom chung một dòng.
2. **Chia sẻ**: tạo file PDF rồi mở bảng chia sẻ của máy (Zalo, Messenger, Email…) trên điện thoại / Windows / macOS; trình duyệt không hỗ trợ thì tải PDF về.
3. **Tên pháp nhân**: không còn tự gập thẻ khi vừa gõ 1 ký tự.
4. **Thẻ Khách hàng** có nút Thu gọn / Mở.
5. **Bảng hàng**: bỏ cột Kho, GM; thêm cột **Ghi chú** (in lên báo giá), gợi ý tiến độ theo tồn kho (Có sẵn / Có sẵn x, còn lại ~N ngày / Đặt hàng ~N ngày), nút "Điền tiến độ hàng".
6. **Mặc định**: công nợ 0 ngày; bảo hành để trống = "theo tiêu chuẩn nhà sản xuất" (in đúng câu này trên báo giá / hợp đồng).
7. **VAT nhiều thuế suất**: chọn VAT "Theo từng dòng" → mỗi dòng chọn 0/5/8/10%; bảng in thêm cột VAT và tách dòng "Thuế GTGT 8% (trên …)", "Thuế GTGT 10% (trên …)"; tổng tiền, danh sách báo giá tính đúng theo từng thuế suất.
8. **Gửi khách**: Email gửi từ máy chủ email của doanh nghiệp kèm PDF (khi có SMTP_*), chưa cấu hình thì mở ứng dụng email và chỉ đường tới Cài đặt › Email. Zalo: nếu khách đã nhắn / quan tâm OA (tìm theo số điện thoại trong hội thoại Zalo của CRM) thì gửi thư + file PDF qua **Zalo OA**, lưu vào hội thoại; chưa có thì sao chép thư và mở Zalo cá nhân.
9. **Sửa trực tiếp** có thanh soạn thảo: hoàn tác / làm lại, đậm / nghiêng / gạch chân, tiêu đề, danh sách, căn trái / giữa / phải, chèn ảnh (đổi cỡ 25–100%, căn giữa, xóa, kéo thả để di chuyển), chèn bảng, thêm / xóa dòng, cột, xóa bảng.
10. **Gợi ý giá theo lịch sử**: gõ tên hàng → ưu tiên giá đã bán gần nhất cho chính khách này, sau đó giá bán gần nhất cho khách khác, cuối cùng là bảng giá (ghi rõ nguồn giá trong gợi ý).
11. **Từ ngữ**: các thao tác đọc tài liệu / soạn / rà soát ghi "CRM 3A đang phân tích…", "CRM 3A đang soạn…" thay cho tên AI.

**Chưa kiểm chứng với tài khoản thật**: gửi email qua SMTP và gửi file qua Zalo OA (upload file v2.0 + tin nhắn tư vấn v3.0) — mã đã viết theo tài liệu Zalo / nodemailer, cần thử trên bản Vercel với khóa thật. Zalo OA chỉ gửi được cho người đã nhắn / quan tâm OA trong thời hạn Zalo cho phép.
**Giới hạn trình soạn thảo**: chưa kéo giãn độ rộng cột bảng bằng chuột (đổi cỡ ảnh bằng nút %).

# 3A CRM v44 (Cài đặt, Báo giá, Hợp đồng bám 18 ảnh đề xuất — dựa trên v43)

> Không đổi bảng, API hay SQL. Các trường mới (báo giá nháp, nội dung sửa trực tiếp, phạt chậm thanh toán, giấy ủy quyền, chi nhánh) là trường tùy chọn trong dữ liệu đã có; dữ liệu cũ mở bình thường.

## Cập nhật v44 (19/11)

**Báo giá**
- Thẻ từng phần: Khách hàng dạng tóm tắt + "Đổi" (bảng giá, VAT ở cạnh), Hàng hóa có cột Kho và GM riêng, "Thường mua kèm" trong thẻ hàng, Điều khoản 4 ô một hàng với chọn mẫu ở đầu thẻ.
- Kiểm tra trước khi gửi có nút xử lý ngay: Gửi duyệt, Ghi chú giao (tự thêm câu giao hàng vào ghi chú), Nhập MST.
- Bước Gửi khách là màn riêng: kênh Email / Zalo / Tải về, thư soạn sẵn (AI: ngắn hơn, trang trọng hơn, soạn lại; dùng chữ ký của người gửi nếu có), đính kèm, chân màn hình "Quay lại / Gửi báo giá".
- **Báo giá nháp (khách lẻ)**: không MST, công nợ 0 ngày, chưa có trong CRM → lưu là xuất được ngay, không cần duyệt giá; Tài liệu › Báo giá có lọc "Nháp, khách lẻ"; nút "Ghi nhận chốt" tự thêm khách vào CRM (dùng khách trùng tên + điện thoại nếu đã có).

**Hợp đồng**
- Thẻ Căn cứ (tóm tắt báo giá + Đổi báo giá, hàng hóa gấp gọn), Bên mua 3 cột có **Giấy ủy quyền** (in cạnh chức vụ người ký), Thanh toán theo đợt có dòng Cộng, Bảo lãnh / **Phạt chậm thanh toán** (%/ngày, in dưới điều thanh toán) / Bảo hành.
- Chế độ **So sánh phiên bản** riêng: danh sách thay đổi, tóm tắt AI cho người duyệt, ô ý kiến + Duyệt / Từ chối (ghi lý do), **Khôi phục bản cũ** (tạo phiên bản mới từ nội dung bản cũ).
- Nút chính: "Trình ký" (điều khoản chuẩn) hoặc "Trình duyệt" (có điều khoản đặc biệt).

**Khung xem trước (báo giá và hợp đồng)**
- Thu nhỏ / phóng to, 100%, Vừa khung (nhớ lựa chọn), Toàn màn hình, In, **Chia sẻ** (điện thoại / máy hỗ trợ: gửi file Word qua Zalo, email; máy không hỗ trợ: tải file về). In và chia sẻ theo đúng khóa duyệt giá / hiệu lực.
- **Sửa trực tiếp** trên trang xem trước: bấm vào chữ để sửa, "Xong" lưu nội dung vào bản đang soạn (lưu cùng phiên bản, xuất PDF / Word đúng bản đã sửa); "Dựng lại từ form" để quay về bản dựng từ mẫu.
- Mục lục "Điều N" bên trái trang hợp đồng.

**Cài đặt**
- Tổng quan: thẻ Sức khỏe hệ thống. Doanh nghiệp: nút "Điền từ giấy phép ĐKKD", nhãn MST đúng / sai dạng, bảng Văn phòng / chi nhánh (biến {{company_branches}}).
- Phân quyền: ô tích 3 trạng thái (đủ / một phần / tắt), tab Nhật ký thay đổi.
- Phòng ban, Phân loại khách, Dữ liệu & bảo mật: tiêu đề ngoài thẻ, bỏ khung gấp; Phân loại khách có "Đề xuất xếp hạng" theo doanh số (Duyệt từng khách); Dữ liệu & bảo mật có tải nhật ký CSV và thẻ "Phát hiện bất thường" (đăng nhập lỗi dồn dập, khóa tài khoản, đổi quyền ngoài giờ).
- Kế toán: thẻ Công nợ, Số chứng từ (định dạng + số tiếp theo, chỉ xem), Số dư đầu kỳ, Phiếu tự sinh, AI soạn mẫu tin nhắc nợ (sao chép để gửi).
- Kho: bảng kho, Quy tắc phiếu kho đang áp dụng, Gợi ý mức tồn tối thiểu (Áp dụng tất cả).
- Quỹ Hãng: cột Đã dùng (đã duyệt chi + đang giữ chỗ) và Trạng thái; tiêu chí claim mở sẵn.
- Ngân sách Marketing: 4 số (kế hoạch, đã chi, chi phí mỗi lead, ROI theo đơn chốt từ kênh), cột % dùng và CPL, AI gợi ý phân bổ.
- AI & trợ lý: 3 thẻ trạng thái nhà cung cấp, Nhà cung cấp, Tính năng, An toàn dữ liệu, Thử kết nối (đo thời gian). Zalo: thẻ OA + webhook, Phân công hội thoại, Mẫu trả lời nhanh, Mẫu ZNS. Email: 2 cột, thanh "Có thay đổi chưa lưu". Getfly: dải 4 số trạng thái.

**Kiểm tra:** TypeScript không lỗi (kể cả chế độ strict như Next build); chụp lại 14 mục Cài đặt và 4 màn báo giá / hợp đồng ở 1440px, không lỗi console. Ảnh 3 cột trước (v43) / sau (v44) / đề xuất trong `anh-v44`.

**Không làm vì cần dịch vụ hoặc dữ liệu chưa có (không làm giả):** tra cứu MST trực tuyến, gửi email trực tiếp từ hệ thống và theo dõi khách đã mở thư, nhắc nợ / nhắc khách tự động theo lịch, thống kê lượt dùng và chi phí AI, đổi định dạng số chứng từ, lịch đồng bộ Getfly tự động, AI tự kiểm chứng chứng từ POP, xác thực 2 bước, công tắc cho các quy tắc kho (đang là quy tắc cố định của hệ thống nên hiện "Đang áp dụng").

# 3A CRM v43 (Phân quyền chỉnh lại theo đề xuất — dựa trên v42)

> v43 chỉ đổi giao diện trang Cài đặt › Phân quyền: **không đổi dữ liệu quyền, API hay SQL**.

## Cập nhật v43 (19/11): Phân quyền
- Ma trận: ô tích luôn cùng một cột (rãnh cố định ô tích 16px + số đếm 36px, dòng không có thao tác vẫn giữ rãnh trống); cột vai trò chia đều, cột Phân hệ cố định và đứng yên khi cuộn ngang trên điện thoại; mọi dòng cao 48px.
- Tiêu đề vai trò: tên, số tài khoản, phạm vi dữ liệu trên 3 dòng; vai trò đang chọn có vạch cam trên đầu và cả cột nền nhạt.
- Nhóm (Làm việc, Bán hàng…) không còn dải nền xám; bỏ khoảng trống thừa trước nhóm không tên.
- Số đếm 3 mức: bật đủ (đậm), bật một phần, 0 hoặc phân hệ tắt (nhạt). Ô khóa hiện ổ khóa thay cho ô tích xám. Ô tích vẽ riêng, giống nhau trên Windows / Mac, theo giao diện sáng / tối. Chú giải dùng đúng các ký hiệu.
- Chi tiết vai trò: Phạm vi dữ liệu dạng nút chọn tròn, mục đang chọn viền đậm; phân hệ và thao tác gộp một thẻ, mỗi dòng 3 cột (phân hệ | thao tác dạng ô tích 2 cột | công tắc), bỏ chữ "Truy cập" lặp lại; "Cho phép tất cả / Tắt tất cả" ở đầu mỗi nhóm.
- Bàn phím: ô tích là nút có vòng focus, đọc được bằng trình đọc màn hình.

# 3A CRM v42 (Cài đặt, Báo giá, Hợp đồng làm lại theo 18 ảnh đề xuất v42 — dựa trên v41)

> v42 **không đổi bảng, API hay SQL**. Không cần chạy file SQL mới. Trường mới "thanh toán theo đợt" là trường tùy chọn nằm trong dữ liệu hợp đồng đã có; hợp đồng cũ vẫn mở bình thường.

## Cập nhật v42 (19/11)

**Cài đặt**
- Mục mới **Tổng quan**: danh sách việc cần thiết lập tính từ dữ liệu thật (thông tin doanh nghiệp, logo và mộc, đại diện và ngân hàng, phòng ban và tài khoản, mật khẩu yếu, số dư đầu kỳ, kho, AI, Zalo, Email, Getfly), thanh tiến độ, nút đi tới từng mục.
- **AI & trợ lý** và **Zalo OA & ZNS** tách thành hai mục riêng, mỗi mục có tab con (AI: Trợ lý · Gợi ý khi gõ · Biến thể · Kiến thức · Bản tin & truyền thông; Zalo: Kết nối OA · Mẫu ZNS · Thông báo). Đường dẫn cũ `hub` / `zns` tự chuyển sang mục mới.
- **Doanh nghiệp**: bố cục 2 cột, xem trước đầu trang in (ô còn thiếu tô vàng), thanh "Có thay đổi chưa lưu"; **AI điền từ giấy phép kinh doanh / ảnh** (PDF cần Claude), chỉ liệt kê trường khác nhau để bấm "Dùng".
- **Phân quyền**: ma trận phân hệ × vai trò (tích để bật / tắt, số thao tác n/tổng bấm để xem chi tiết); **AI rà soát phân quyền** theo nguyên tắc quyền tối thiểu (chỉ gợi ý, không tự đổi).
- **Phòng ban & nhân sự**: dải số (phòng ban, tài khoản hoạt động, chưa đăng nhập 30 ngày, ghế bản quyền), cột "Đăng nhập" gần nhất.
- **Kế toán & công nợ**: thanh nhóm tuổi nợ đang dùng; thanh "Có thay đổi chưa lưu".
- **Kho hàng**: gợi ý mức tồn tối thiểu từ lượng xuất 90 ngày × thời gian về hàng, bấm "Áp dụng" (có ghi nhật ký).

**Báo giá**
- Thanh bước trên đầu (Khách hàng · Hàng hóa · Điều khoản · Gửi khách), bấm để cuộn tới phần tương ứng.
- Mỗi dòng hàng hiện **tồn kho** (đỏ khi thiếu, ghi số thiếu) cạnh mã hàng; lãi gộp từng dòng giữ như cũ.
- Chân màn hình: Tổng, Lãi gộp (chỉ người xem được giá vốn); màn rộng ≥1536px hiện thêm Cộng tiền hàng, VAT.
- **Kiểm tra trước khi gửi** (tính ngay, không cần AI): dòng có lãi gộp dưới ngưỡng, hàng thiếu tồn, MST trống / sai định dạng, thiếu email và điện thoại người nhận.
- **Thường mua kèm**: hàng hay đi cùng hàng đang báo trong các báo giá trước (từ 2 lần và ≥30%), bấm "Thêm".
- **Gửi khách** (sau khi báo giá được duyệt / không cần duyệt): thư soạn sẵn, **AI soạn / ngắn hơn / trang trọng hơn**, sao chép (dán vào Zalo, email), **Mở ứng dụng email** của máy (mailto) và Xuất PDF để đính kèm.

**Hợp đồng**
- Thanh bước (Căn cứ · Bên mua · Điều khoản · Trình ký), **mục lục "Điều N"** cạnh khung xem trước (màn ≥1280px), bấm để cuộn tới điều đó.
- Nút **Lấy lại từ CRM** điền pháp nhân bên mua từ hồ sơ khách / dự án.
- **Thanh toán theo đợt** (không bắt buộc): tên đợt, tỷ lệ, số tiền tự tính, điều kiện; tổng phải đúng 100%; bảng tự chèn dưới "Điều … Thanh toán" của mẫu (mẫu không có điều này thì thêm cuối văn bản).
- **AI rà soát hợp đồng**: đọc bản xem trước, nêu tối đa 6 điểm thiếu / mơ hồ / lệch số; chỉ gợi ý, không tự sửa, không thay luật sư.
- **So sánh phiên bản**: chọn 2 phiên bản, liệt kê thay đổi (giá trị, bên mua, điều khoản, hàng hóa, đợt thanh toán), **AI tóm tắt cho người duyệt**.
- Cột trái rộng hơn (54/46); link "Khai báo ở Cài đặt › Doanh nghiệp" mở đúng mục.

**Kiểm tra:** TypeScript không lỗi (cả chế độ strict như Next build); chụp lại 14 mục Cài đặt, Báo giá, Hợp đồng ở 1440px, không lỗi console. Ảnh trước / sau trong thư mục `anh-v42`.

**Chưa làm (cần thêm dữ liệu / dịch vụ, không tự bịa):**
- Gửi email trực tiếp từ hệ thống: chưa có máy chủ gửi thư thật, v42 mở ứng dụng email trên máy bạn (mailto, không tự đính kèm file). Gửi báo giá qua Zalo ZNS chưa làm (cần mẫu ZNS được duyệt có tham số báo giá).
- Tra cứu MST trực tuyến: chưa có API, chỉ kiểm tra định dạng.
- Thống kê lượt dùng / chi phí AI: cần ghi nhật ký ở máy chủ (thêm bảng SQL).
- Xác thực 2 lớp, đổi định dạng đánh số chứng từ, chi nhánh trên mẫu in.

# 3A CRM v41 (bố cục mới theo 75 ảnh đề xuất v40 — dựa trên v40)

> v41 chỉ đổi giao diện: **không đổi bảng, dữ liệu, API hay SQL**. Không cần chạy file SQL mới.

## Cập nhật v41 (19/11): đổi bố cục trang theo ảnh đề xuất

**Khung chung (mọi trang)**
- Đầu menu là tên doanh nghiệp, bấm vào để chuyển doanh nghiệp / Console (bỏ hàng "3A Group › VASSH"). Chân menu hiện người đang đăng nhập.
- Tiêu đề trang dùng tên ngắn như menu (Lead, Marketing, Kho, Công nợ, Quỹ MDF, Vật tư…). Bộ chọn thời gian hiện gọn "Tháng 11/2026", "Quý 4/2026", "Năm 2026".
- Nút tạo mới / thao tác chính nằm ở bên phải hàng tab (Thêm lead, Duyệt chọn, Thêm lịch, Lập phiếu, Tạo PO, Phiếu thu / chi, Đề xuất chương trình, Thêm đơn…).
- Thanh lọc một hàng: [ô tìm][lọc nhanh có số đếm][Bộ lọc][kiểu xem]; lọc nhanh trung tính (chấm màu + số).
- Bảng nằm sát mép thẻ, bỏ dòng tiêu đề kiểu "4 khách hàng"; dòng thấp hơn (≈44px); phân trang "1–4 trong 4 khách hàng".

**Từng trang**
- Bàn làm việc: Việc của tôi dạng danh sách; Sinh nhật sang cột phải.
- Tổng quan (4 tab): tiêu đề kỳ lớn "Tháng 11/2026" + dòng cập nhật; bộ chọn kỳ / so sánh / phòng / chỉ tiêu / PDF bên phải; phễu thanh mảnh.
- Công việc, Lịch công tác, Lead (Điều phối: dải 4 bước thay 4 thẻ số trùng; Data MKT), Khách hàng, Dự án (cảnh báo 1 dòng trên cùng), Sản phẩm (thanh lọc không khung), Kho (5 tab, Kiểm kho / Lập phiếu), Đặt hàng, Quỹ MDF (Claim & POP đứng đầu), Tài liệu.
- Thu chi: tab Sổ chi tiết / Tổng hợp trên cùng, chọn sổ dạng nút gộp có số dư, thanh lọc ngoài bảng.
- Công nợ: thẻ Tuổi nợ (thanh cơ cấu + chú giải) thay 4 ô; lọc nhanh theo nhóm nợ.
- Danh bạ: mặc định dạng bảng (họ tên, chức danh, phòng, điện thoại, email, ngày sinh, trạng thái), vẫn chuyển được sang thẻ.
- Tin nhắn / Zalo: màn rộng tự mở Kênh chung / hội thoại mới nhất (không còn màn chào trống).
- Marketing: tab tiếng Việt (Kế hoạch · Nội dung · Hình ảnh · Ngân sách · Tự động), thanh lịch gọn.
- Cài đặt: menu mục không khung, nhóm chữ thường, tên mục ngắn.
- ALUX: Đơn hàng, Sản xuất, Lắp đặt, Vật tư theo cùng bố cục (tab + nút trên cùng, thanh lọc ngoài bảng).
- 3A Console: bỏ băng tiêu đề và tab viên (menu trái đã có); Doanh nghiệp dạng bảng (mã, đường dẫn, gói, người dùng, hết hạn, module, dữ liệu, trạng thái, Truy cập).

**Kiểm tra:** TypeScript không lỗi; chụp lại 74 màn (VASSH, ALUX, Console, 12 mục Cài đặt) ở 1440px, không lỗi console. Ảnh trước / sau kèm theo.

**Chưa làm theo đề xuất:** nội dung form trong Cài đặt (thanh "Có thay đổi chưa lưu", công tắc), Cấp phép module / Người dùng của Console dạng bảng, Kế hoạch quỹ MDF dạng bảng hạng mục, giao diện điện thoại.

> v40 chỉ đổi giao diện: **không đổi bảng, dữ liệu, API hay SQL**. Không cần chạy file SQL mới (nếu chưa chạy `supabase-v39.sql` thì vẫn cần chạy file đó).

## Cập nhật v40 (18/11): giao diện mới theo đề xuất v40

**Khung ứng dụng**
- Menu trái nền xanh đậm, mở sẵn; **Tổng quan** nằm trên cùng, bỏ nút "+ Thêm nhanh". Tên mục rút gọn (Lead, Dự án, Kho, Đặt hàng, Quỹ MDF, Lịch công tác, Công nợ…) và xếp lại nhóm: Làm việc · Bán hàng · Hàng hóa (ALUX: Xưởng) · Tài chính · Tài liệu, Cài đặt.
- Chọn doanh nghiệp chuyển vào đầu menu. Thanh trên: tiêu đề trang, ô tìm khách hàng / MST / mã đơn, Chat và Trợ lý AI luôn ở thanh trên (bỏ cột biểu tượng bên phải).
- Có liên kết "Bỏ qua tới nội dung" cho bàn phím; nội dung rộng tối đa 1680px.

**Hệ thống giao diện chung** (sửa một chỗ, áp dụng mọi trang)
- Màu nền trung tính, một màu nhấn cam cho nút chính và mục đang chọn; nút phụ viền mảnh; trạng thái là chấm màu + chữ thay cho nhãn tô nền.
- Tiêu đề bảng chữ thường; số căn phải, cùng độ rộng chữ số; mã (SKU, mã KH, số phiếu, số HĐ) hiện dạng thẻ xám chữ đơn cách; SLA hiện "Còn 3 giờ" / "Quá 2 ngày" kèm đồng hồ, bỏ khung nhấp nháy.
- Chữ nhỏ nhất 11px, bỏ chữ IN HOA giãn chữ, bỏ chữ đậm 700–800; có viền focus cho bàn phím.
- Ô điện thoại `type="tel"`, ô email `type="email"` (bàn phím đúng trên điện thoại, trình duyệt tự điền).
- Bỏ hộp `window.confirm` khi đóng bài đang soạn ở Bàn làm việc, thay bằng xác nhận ngay trong khung.

**Bảng: mỗi thông tin một cột, mỗi dòng một bản ghi**
- Sản phẩm, Khách hàng, Dự án, Lead (Data MKT, Phân luồng), Công việc, Lịch công tác, Kho tài liệu, Kho (tồn kho, phiếu kho, xuất nhập tồn), Đặt hàng, Thu chi, Công nợ, ALUX (đơn hàng, sản xuất, lắp đặt, vật tư), Cài đặt (phòng ban, nhân sự, danh mục kho).
- Kho hàng: 8 tab gọn thành 5 (Tồn kho · Phiếu kho có chọn Nhập / Xuất / Chuyển / Kiểm · Thẻ kho · Xuất nhập tồn · Danh mục kho).
- Tổng quan: thẻ KPI thành một dải số; biểu đồ doanh thu tháng trước màu xám, tháng này màu cam, chỉ tiêu là đường mực.
- Khung cảnh báo lớn (chưa có chỉ tiêu, dự án quá hạn) đổi thành dòng chú thích có liên kết.

**Tài liệu › Báo giá & Hợp đồng** (làm lại cả hai)
- Nút chuyển Báo giá / Hợp đồng; nút chính đổi theo: "Tạo báo giá" / "Tạo hợp đồng".
- Báo giá: dải số (bộ báo giá, đã gửi chờ phản hồi, khách chấp nhận, hết hiệu lực trong 7 ngày); cột Mã (+ phiên bản), Khách hàng, Dự án, Ngày, Hiệu lực đến (đỏ khi hết hạn), Trước VAT, Sau VAT, Trạng thái. Menu dòng có **Tạo hợp đồng từ báo giá** và lịch sử phiên bản.
- Hợp đồng: dải số (hợp đồng hiệu lực, giá trị hiệu lực, chờ duyệt, bị từ chối cần sửa); cột Số hợp đồng (+ phiên bản), Bên mua, MST, Báo giá căn cứ, Ngày lập, Giá trị, Tạm ứng, Công nợ, Trạng thái. Rê chuột vào trạng thái xem lý do từ chối, điều khoản đặc biệt, bảo hành. Nút **Duyệt** ngay trên dòng chờ duyệt (người có quyền), Từ chối / xem / in / xuất Word, PDF / phiên bản cũ trong menu. Dòng bị từ chối có vạch đỏ; phiên bản cũ mở ngay dưới dòng, thẳng cột.

**Rà soát mã**
- Bỏ thư mục `single-file/` (bản sao 1 file 2,5 MB của chính `src/crm`, không được dùng khi build).
- Bỏ các hàm / component không còn ai gọi sau khi đổi giao diện (thẻ tóm tắt điều hành cũ, Sparkline, thanh "Thêm nhanh"…). Cấu trúc 86 file trong `src/crm` giữ nguyên như v39.
- Đã kiểm tra: TypeScript không lỗi; chạy thử trên trình duyệt ở 1440px các trang chính (Tổng quan, Bàn làm việc, Lead, Dự án, Sản phẩm, Khách hàng, Công việc, Quỹ MDF, Kho, Tài liệu › Hợp đồng, Cài đặt, Thu chi), không lỗi console.

**Còn lại / giới hạn**
- Ở màn 1440px, các bảng nhiều cột (Công việc, Lead, Dự án, Lịch công tác, Kế hoạch MDF, Sản phẩm, Phiếu kho, Đặt hàng, Kho tài liệu, Công nợ) vẫn cuộn ngang một đoạn; ở màn ~1920px vừa khung.
- Chưa làm lại trong đợt này: thẻ các bước Phân luồng lead, Kế hoạch quỹ MDF, lịch chiến dịch Marketing, bảng của 3A Platform Console, thanh lưu ở các form Cài đặt, danh sách dạng thẻ trên điện thoại, lưu tab / bộ lọc trên đường dẫn.
- Người dùng cũ: menu trái sẽ mở lại một lần (khóa ghi nhớ mới `pin40`).


> Luồng Plan → AI soạn → duyệt → Workspace đã chạy thử trên trình duyệt (riêng trình soạn TipTap thay bằng bản giả vì môi trường dựng không cài được thư viện). Đã kiểm tra kiểu TypeScript với khai báo TipTap v3
> và kiểm thử các hàm tính toán (chuyển dữ liệu, Human Score, so sánh, kiểm số liệu). Hãy thử trên máy / Vercel Preview trước khi gộp vào main.

## Cập nhật v39 (18/11): thêm doanh nghiệp A, B, C… không cần sửa code
**Cần làm 1 lần:** chạy `supabase-v39.sql` trong Supabase › SQL Editor (sau các file SQL trước). Chỉ thêm hàm `tenant_brand`, không đổi bảng / dữ liệu.

- **Danh mục doanh nghiệp không còn ghi cứng.** VASSH, ALUX có sẵn; doanh nghiệp mới tạo ở **3A Platform Console › Doanh nghiệp › Thêm doanh nghiệp**: tên, tên viết tắt, mã đường dẫn, tên miền email, loại hình (thương mại / sản xuất / cả hai), gói bản quyền, màu, logo, quản trị viên đầu tiên (email + mật khẩu tạm, bắt buộc đổi ở lần đăng nhập đầu). Hồ sơ lưu trong dữ liệu nền tảng, mọi máy tự cập nhật.
- **Doanh nghiệp mới bắt đầu sạch:** không mang dữ liệu mẫu của VASSH; phòng ban, nguồn lead, mẫu báo giá lấy theo loại hình; module cấp phép theo loại hình (chỉnh ở Cấp phép module). Dữ liệu tách biệt bằng RLS như VASSH / ALUX.
- **Đường dẫn riêng:** `crm.3agroup.vn/vassh`, `/alux`, `/<mã mới>` (thêm route `src/app/[org]/page.tsx`). Console hiện đường dẫn từng doanh nghiệp, có nút chép để gửi nhân viên. Vào app, đường dẫn tự đổi theo doanh nghiệp đang mở.
- **Trang đăng nhập mới** (theo mẫu): một thẻ Đăng nhập (email, mật khẩu, ghi nhớ), không còn ô chọn VASSH / ALUX nên không lộ danh sách khách hàng của nền tảng. Bên phải: logo + tên. Vào bằng đường dẫn riêng thì hiện logo, tên, màu của doanh nghiệp đó và giới thiệu theo loại hình; đường dẫn chung hiện nhận diện 3A Group.
- **Sau khi đăng nhập:** đúng đường dẫn và có quyền → vào thẳng; tài khoản thuộc 1 doanh nghiệp → vào thẳng; thuộc nhiều doanh nghiệp → màn **Chọn doanh nghiệp** (chỉ các doanh nghiệp được cấp quyền); quản trị 3A → chọn 3A Platform Console hoặc một doanh nghiệp. Vào nhầm đường dẫn doanh nghiệp không có quyền → báo rõ và cho chọn doanh nghiệp của mình.
- Chế độ lưu trên máy (không Supabase): đăng nhập nhận doanh nghiệp theo đường dẫn hoặc theo tên miền email.

## Cập nhật v38.10.1 (18/11): sửa lỗi build trên Vercel
- `src/crm/modules/home/home.tsx`: `useRef()` thiếu giá trị khởi tạo (React 19 bắt buộc), gây lỗi TS2554 khi `npm run build`. Đã sửa; bộ kiểm tra kiểu nội bộ cũng siết lại để bắt lỗi này.

## Cập nhật v38.10 (18/11): bỏ hàng ô chỉ số đầu trang
- Bỏ hàng KPI phía trên ở: Khách hàng (cả chế độ Nhà máy), Dự án & BOQ, Lịch công tác, Tài liệu (Kho tài liệu và Báo giá & Hợp đồng), Marketing Hub › Plan. Trang mở ra là thấy ngay bộ lọc và danh sách.
- Marketing Hub › Budget vẫn giữ 4 ô ngân sách / đã chi / lead / ROI vì đó là nội dung chính của tab. Số liệu tổng hợp vẫn xem ở Tổng quan và Báo cáo.

## Cập nhật v38.9 (18/11): tối giản Công việc và thanh trên cùng
- Công việc: bỏ hàng 4 ô chỉ số; tab Chờ tôi duyệt / Tôi đã yêu cầu / Lịch sử nằm ngay trên cùng. Cột "Nội dung" chỉ 1 dòng (lý do / mô tả hiện khi rê chuột, bấm để xem chi tiết). Số việc quá hạn vẫn thấy qua nhãn SLA đỏ và "Khẩn cấp" từng dòng.
- Thanh trên cùng: chỉ còn ảnh đại diện; tên, email, vai trò, doanh nghiệp hiện trong menu khi bấm vào ảnh (Tài khoản của tôi, Cài đặt, Đổi mật khẩu, Giao diện tối, Xem với vai trò, Đăng xuất như cũ).
- Bàn làm việc: bỏ thẻ Bản tin điều hành.

## Cập nhật v38.8 (18/11): Bàn làm việc tối giản, bảng tin kiểu Facebook
- Bố cục 3 cột: trái = mục bảng tin + Sinh nhật (+ hashtag); giữa = soạn bài + bảng tin (rộng tối đa 680px như Facebook); phải = Việc của tôi, Truyền thông (bỏ thẻ Bản tin điều hành khỏi Bàn làm việc). Bỏ thẻ hồ sơ và "Bán hàng xuất sắc" khỏi trang này. Ô "Hỏi trợ lý hoặc tìm nhanh" chuyển lên thanh trên cùng (⌘K vẫn mở tìm nhanh). Màu theo giao diện sáng / tối của app.
- Khung "Tạo bài viết": ảnh/video (nhiều ảnh, kéo thả, dán ảnh từ bộ nhớ tạm; ảnh tự nén ≤ 1600px), gắn thẻ đồng nghiệp (được báo), cảm xúc / hoạt động, địa điểm, bình chọn, đính kèm tài liệu; loại bài (Chia sẻ / Sáng kiến / Thông báo / Bình chọn). Các bước chọn đổi trang trong cùng khung, không mở thêm cửa sổ.
- Bài đăng: dòng đầu "… đang 😎 cảm thấy tuyệt cùng A và B tại Bắc Ninh.", thời gian kiểu Facebook, ảnh dạng lưới (1 / 2 / 3 / 4 / 5+ ảnh, ô cuối "+N"), bấm ảnh xem toàn màn hình (← → để chuyển, tải về), "Xem thêm" cho bài dài, chữ to cho bài ngắn.
- Thanh tương tác: Thích + 6 cảm xúc (rê chuột vào nút Thích), Bình luận, Chia sẻ (có số lượt), Lượt xem 👁 (tính khi bài hiện trên màn hình 1 giây, mỗi người 1 lần).
- Chia sẻ: chia sẻ ngay lên Bảng tin, chia sẻ kèm cảm nghĩ (bài gốc lồng bên trong **kèm ảnh**), chia sẻ ra Zalo / Facebook kèm ảnh (điện thoại mở bảng chia sẻ của máy; máy tính chép nội dung và tải ảnh về để dán), sao chép nội dung.
- Dữ liệu: bài cũ hiển thị bình thường; chỉ thêm các trường tùy chọn vào bài viết, không cần chạy SQL.

## Cập nhật v38.7 (18/11): nút thao tác ở Plan / Content / Budget; mẫu báo giá thiết bị vật tư
- **Content**: cột thao tác mỗi bài: Mở / sửa, Xem & duyệt, Nhân bản (bản nháp mới), Tải Word (.doc), Tải PDF (in / lưu PDF), Tải HTML, Sao chép nội dung, Xóa (hỏi xác nhận, hoàn tác được; bài AI đang soạn không xóa được). Thêm ô tìm kiếm và Xuất Excel danh sách.
- **Plan**: Xuất Excel có ở mọi chế độ xem; dạng Danh sách có menu: Sửa, Giao cho AI, Xem & duyệt, Mở Workspace, Nhân bản, xuất bài (Word / PDF / HTML / sao chép), Xóa. Xóa nhiệm vụ không xóa bài AI đã soạn.
- **Budget**: menu chiến dịch Sửa / Nhân bản (đã chi về 0) / Xóa; Xuất Excel bảng hiệu quả chiến dịch.
- **Mẫu báo giá**: biến mới `{{items_table_full}}` (STT, mã hàng, hạng mục, hãng SX lấy từ danh mục sản phẩm, đơn vị, số lượng, đơn giá, VAT từng dòng, thành tiền, ghi chú; dòng tổng nền vàng), `{{doc_date_long}}` (ngày 29 tháng 07 năm 2026), `{{doc_revision}}` (lần thứ), `{{sales_email}}`.
- File `mau/mau-bao-gia-vassh.html`: mẫu báo giá dựng theo file Excel "Mẫu báo giá 2026 VASSH", dán vào Tài liệu › Mẫu văn bản › Thêm mẫu mới.

## Cập nhật v38.6 (18/11): Marketing Hub = Plan · Content · Image · Budget · Automation
- **Tab mới, theo thứ tự**: Plan (trước là Lịch tổng), Content (Content Studio giữ nguyên), Image (mới), Budget (Ngân sách & ROI), Automation. Tab cũ đang ghi nhớ trên máy tự chuyển: Thiết kế banner → Image, Phân khúc → Automation.
- **Phân khúc được giữ** (không xóa) vì đang dùng thật: là điều kiện kích hoạt "Toàn bộ phân khúc" của kịch bản tự động và là "Phân khúc mục tiêu" của chiến dịch. Đã chuyển vào Automation › Phân khúc khách hàng.
- **Nhiệm vụ nội dung (Plan)** chia 3 tab: Thông tin chung · Cấu hình nội dung · Cấu hình hình ảnh; nút Lưu / Giao cho AI luôn nằm ở chân khung; tab còn thiếu thông tin có chấm đỏ.
  - **Mẫu nhanh** ở đầu tab nội dung (Bài PR kỹ thuật chuẩn SEO, Hướng dẫn thi công, So sánh / tư vấn chọn mua, Case study, Khuyến mãi Fanpage, Kể chuyện công trình, Mẹo kỹ thuật nhanh, Bản tin / Ưu đãi Zalo OA, Bài Google Maps) + mẫu riêng của doanh nghiệp: bấm 1 lần điền toàn bộ thông số. Nút ✦ cạnh "Mẫu nhanh": AI gợi ý 3 cấu hình theo tiêu đề.
  - Nhóm 2–3 lựa chọn dùng thanh chọn liền khối (VD Độ dài); nhóm nhiều lựa chọn dùng ô xổ xuống có tìm kiếm, chọn nhiều hiện thành thẻ trong ô (Chứng cứ, Bối cảnh…). Bỏ dấu sao cam; lựa chọn mặc định ghi chữ nhỏ "mặc định".
  - "+ Hiện cài đặt nâng cao": Số mục H2, Cấu trúc thêm, Mức độ kỹ thuật, Xưng hô, Mật độ / vị trí từ khóa, thông tin brief, Ghi chú thêm cho AI.
  - Nút AI ✦ trong góc ô Focus Keyword (hoặc Từ khóa địa phương / Lời kêu gọi) và ở tiêu đề khối Thông số kênh: AI điền các ô còn trống.
- **Chiến dịch** chia 3 tab: Thông tin chung · Mục tiêu & ngân sách (thanh đã chi, chi phí / lead mục tiêu) · Nội dung AI (chọn kênh AI soạn bài đầu tiên + đầy đủ thông số kênh, mẫu nhanh, cấu hình ảnh như Nhiệm vụ). Kênh chọn nhiều bằng ô xổ xuống.
- **Image**: Tạo ảnh AI · Thư viện ảnh · Thiết kế banner.
  - Tải tối đa 3 ảnh tham chiếu hoặc chọn ảnh sản phẩm trong danh mục, thanh "bám ảnh gốc ↔ sáng tạo".
  - 10 kích thước có sẵn (Bài Facebook 1200×630, Vuông 1080, Dọc 4:5, Story 9:16, Bìa Zalo OA, Ảnh bài website, Banner website 1920×600, Ảnh sản phẩm, Google Maps) hoặc tự nhập; ảnh xuất được cắt đúng kích thước.
  - Bối cảnh / phong cách / màu sắc, 1–3 phương án; ✦ AI viết mô tả ảnh.
  - SEO ảnh: từ khóa, tên file không dấu, alt ≤ 125 ký tự, chú thích, title (✦ AI viết cả 4), đóng logo / tên / không, WebP hoặc JPEG, chất lượng nén; ảnh xuất xóa EXIF / GPS của ảnh gốc, cảnh báo khi > 300 KB.
  - Lưu vào **Thư viện ảnh** (tối đa 200 ảnh / doanh nghiệp, nhóm dữ liệu mới `mktImages`); trong Workspace, khung chèn ảnh có "Chọn từ thư viện ảnh".
- **Automation**: thêm kênh Messenger (Fanpage). SMS và Messenger vẫn ghi nhận ở chế độ mô phỏng cho đến khi kết nối nhà cung cấp; ZNS / Zalo OA gửi thật như trước.
- Dữ liệu: DATA_VERSION 30 (chỉ thêm nhóm `mktImages`, không đổi dữ liệu cũ). Không cần chạy thêm SQL.

## Cập nhật v38.5 (18/11): sửa lỗi "AI trả sai định dạng"
- Nguyên nhân: "AI điền ô trống" chỉ cho AI tối đa 700 token; câu trả lời tiếng Việt dài (8 từ khóa LSI, meta description…) bị cắt giữa chừng, thường nằm trong khối ```json chưa đóng, nên bộ đọc JSON cũ không đọc được.
- Bộ đọc JSON mới (dùng cho mọi tính năng AI trả JSON): chịu được khối ```json, chữ giải thích trước / sau, ngoặc kép cong, dấu phẩy thừa, và câu trả lời bị cắt (giữ các ô đã trọn vẹn).
- AI điền ô trống: tăng lên 1.600 token, sai định dạng thì tự hỏi lại 1 lần; vẫn sai thì ghi câu trả lời gốc ra F12 › Console. AI gợi ý biến thể: 1.800 token; AI viết alt / chú thích ảnh: 600 token.

## Cập nhật v38.4 (18/11): luồng duyệt không phải qua 3 bước — đã chạy thử trên trình duyệt
- **Khung "Xem & duyệt"**: bấm bài ở Trung tâm phê duyệt (nhóm Nội dung marketing) hoặc "Xem & duyệt" trong Nhiệm vụ nội dung là mở ngay bài như sẽ đăng (bản xuất bản theo kênh, xem trước trên Google), điểm SEO, điểm tự nhiên, từ khóa, thông số còn thiếu, các tiêu chí SEO chưa đạt; nút Duyệt / Trả về sửa (bắt buộc lý do) / Mở để sửa. Không cần đi qua Cài đặt → Dàn ý.
- **Bài đã có nội dung (đã soạn, chờ duyệt, đã duyệt, bị trả về) mở thẳng Workspace**, ẩn thanh 3 bước; cần thì bấm "Sửa cài đặt / dàn ý". Ở Cài đặt / Dàn ý có nút "Về Workspace", không bị chặn khi thiếu Focus Keyword. Bài nháp mới vẫn đi 3 bước.
- Bài cũ chỉ có nội dung dạng chữ (không có khối) được tách theo tiêu đề ##/### để mở được trong Workspace.
- "Mở Workspace" từ Lịch tổng chuyển đúng sang Content Studio và mở bài, kể cả khi đang đứng ở Marketing Hub.
- Lịch tổng có trạng thái **Đã duyệt** (trước đây bài đã duyệt vẫn hiện "AI xong / chờ duyệt").
- "Giao AI làm lại" đưa bài về Nháp; bài AI đang viết dở không hiện trong danh sách chờ duyệt.
- Luật SEO "Độ dài" của Website theo nhóm Độ dài đã chọn (VD chọn Ngắn 600–800 từ thì chấm theo mức đó).
- Sửa lỗi form Nhiệm vụ nội dung bị tràn ngang khi mở phần biến thể.

## Cập nhật v38.3 (18/11): luồng duyệt nội dung
- **Trung tâm phê duyệt (Công việc)** có nhóm mới "Nội dung marketing": mọi bài Chờ duyệt (gửi tay hoặc AI soạn xong từ Lịch tổng) hiện ở đây cho Giám đốc / Trưởng Marketing, có đếm SLA 24 giờ, nút Duyệt / Từ chối / Yêu cầu sửa (bắt buộc ghi lý do) và "Xem" mở bài trong Content Studio. Người gửi thấy trạng thái ở tab "Của tôi".
- **Content Studio**: nút Gửi duyệt / Duyệt / Trả về sửa / Đánh dấu đã đăng nằm ngay đầu trang cạnh nhãn trạng thái (trước đây ở cuối trang, bị khuất dưới Workspace). Bài bị trả về hiện dải "Cần sửa trước khi gửi duyệt lại" kèm lý do.
- Gửi duyệt hoặc AI soạn xong: chuông thông báo của Giám đốc và Trưởng Marketing; duyệt / trả về: báo lại người gửi. Mỗi quyết định ghi vào nhật ký duyệt và chụp mốc "Đã duyệt" trong Lịch sử phiên bản.

## Cập nhật v38.2 (18/11): biến thể nội dung & hình ảnh, mẫu brief, AI gợi ý, cảnh báo trùng từ khóa
- **Yêu cầu nội dung bấm chọn** (form Nhiệm vụ nội dung ở Lịch tổng và Bước 1 Content Studio): Dạng bài · Độ dài (theo kênh: Website 600–800 / 1.200–1.500 / 1.800–2.500 từ; Facebook ≤ 80 / 120–200 / 300–500 từ; Zalo ≤ 150 / 150–300 từ; Maps ≤ 750 / ≤ 1.500 ký tự) · Giọng văn · Đối tượng đọc · Chứng cứ cần có · Số mục H2 · Cấu trúc thêm (FAQ, bảng, gạch đầu dòng, tóm tắt) · Mức độ kỹ thuật · Kết bài / CTA · Xưng hô · Mật độ và vị trí từ khóa (Website). Ô ★ là mặc định.
- **Mẫu brief theo dạng bài**: chọn Hướng dẫn, So sánh, Case study, Giới thiệu sản phẩm, Sai lầm thường gặp, Tin tức, Khuyến mãi là tự tích sẵn các nhóm phù hợp (VD Case study: ví dụ công trình, trước / sau, ý kiến khách, CTA khảo sát, ảnh tại công trình).
- **Yêu cầu hình ảnh bấm chọn**: số lượng ảnh, khung hình, bối cảnh, phong cách, màu sắc, đóng dấu (logo / tên / không), ảnh tham chiếu lấy từ danh mục Sản phẩm (AI bám theo hình sản phẩm thật).
- **✦ AI gợi ý**: AI đề xuất 3 tổ hợp phù hợp với tiêu đề, bấm là áp dụng. **Bộ cài sẵn**: lưu tổ hợp đang chọn thành bộ có tên, lần sau chọn 1 lần.
- "Xem chỉ dẫn gửi AI" hiện đúng đoạn yêu cầu được ghép từ các ô đã chọn. Ô ghi chú tự do vẫn giữ.
- **Cài đặt › AI, Zalo › Biến thể nội dung & hình ảnh**: ẩn / hiện lựa chọn, đặt mặc định riêng (☆), thêm lựa chọn riêng của doanh nghiệp (VD "Bảo hành 10 năm 3M"), xóa bộ cài sẵn. VASSH và ALUX cấu hình riêng.
- **Cảnh báo trùng từ khóa chính** với bài / nhiệm vụ khác ở form Nhiệm vụ và Bước 1 Studio, kèm danh sách bài trùng.
- Website: ô Đối tượng đọc, Độ dài, FAQ chuyển vào nhóm biến thể (dùng chung mọi kênh). Không đổi dữ liệu, không cần chạy SQL.

## Cập nhật v38.1 (18/11)
- **Bài AI soạn xong mở thẳng Workspace**, không bắt làm lại bước Cài đặt. Thiếu thông số kênh (VD Focus Keyword) thì hiện dải nhắc "Mở Cài đặt", nội dung vẫn sửa được.
- **Nhiệm vụ nội dung (Lịch tổng) có đủ thông số của kênh** như Bước 1 Content Studio: Website có Focus Keyword, LSI, Meta Title, Meta Description, slug, đối tượng đọc, ý định tìm kiếm, độ dài bài, liên kết nội bộ, FAQ; Facebook / Zalo có hook, giọng, CTA, hashtag; Maps có loại bài, từ khóa địa phương, NAP. Thêm "Brief nội dung": thông điệp chính, sản phẩm / mã hàng, ưu đãi, ý bắt buộc, điều không nhắc, nguồn tham khảo.
- Nút **"AI điền ô trống"** đề xuất từ khóa, LSI, meta, slug, ý định tìm kiếm từ tiêu đề (chỉ điền ô trống). Thiếu trường bắt buộc thì chưa giao AI được.
- AI chạy nền soạn theo đúng prompt của kênh + brief (như Content Studio), tự điền meta còn trống, ảnh có alt. Giao AI làm lại sẽ soạn mới theo thông số mới.
- Sửa lỗi kênh Google Maps không nhận đúng cài đặt khi mở lại bài.

## Cài đặt / nâng cấp từ v37
```bash
git checkout -b v38
npm i @tiptap/react@^3 @tiptap/core@^3 @tiptap/pm@^3 @tiptap/starter-kit@^3 @tiptap/extension-image@^3
# chép đè thư mục src/ của gói vào dự án, rồi XÓA thư mục cũ src/lib/ai/skills/sales_pipeline/ (đã gộp vào sales_crm)
npm run build
```
- Supabase SQL Editor: chạy `supabase-v38.sql` (sau v37; chạy lại nhiều lần vẫn an toàn). Tạo bảng đếm lượt `ai_usage`, hàm `ai_ghost_status` / `ai_ghost_take`, và chỉ cho Giám đốc / quản trị ghi cấu hình hạn mức (`'$'/aiQuota`).
- Biến môi trường mới (tùy chọn): `AI_COMPLETE_MODEL_ANTHROPIC` (mặc định claude-haiku-5-5), `AI_COMPLETE_MODEL_OPENAI` (mặc định gpt-4o-mini), `AI_GHOST_RATE_PER_MIN` (mặc định 12 lượt / phút / người), `AI_GHOST_DAILY_LIMIT` (chỉ dùng khi chạy cục bộ không Supabase).
- Dữ liệu: DATA_VERSION 29 chỉ thêm `contentVersions` (lịch sử phiên bản) và `aiQuota`. Bài cũ (dạng `blocks`) tự chuyển sang `doc` khi mở lần đầu; vẫn ghi `blocks` song song nên bản v37 đọc được. Không xóa dữ liệu, không đổi API cũ.

## Điểm mới v38

### Marketing Hub
- Tab "Lịch chiến dịch" đổi tên thành **Lịch tổng** (một lịch duy nhất cho chiến dịch và nội dung; đợt 3 nâng cấp kéo thả đa kênh).
- Content Studio còn 3 bước: Cài đặt → Dàn ý → **Workspace** (gộp "Viết & ảnh" và "Hoàn thiện").

### Workspace soạn thảo (TipTap)
- Một trang: dàn ý (trái, bấm để nhảy tới mục, "✦ Viết" cho mục trống, "AI viết n mục trống") · trình soạn (giữa) · sidebar dính 4 tab SEO · Tự nhiên · LSI · Lịch sử (phải).
- Bôi đen → thanh công cụ nổi: Đậm, Nghiêng, Liên kết (Ctrl+K), H2, H3, ✦ Viết lại (ngắn hơn / rõ hơn / thuyết phục hơn), ✦ Humanize, ✦ Chèn LSI.
- Gõ `/` ở dòng trống để chèn: H2, H3, đoạn, danh sách, danh sách số, trích dẫn, ảnh chuẩn SEO, lời kêu gọi liên hệ, đường kẻ.
- Mọi lệnh AI ra **đề xuất dạng so sánh** (chữ xóa gạch đỏ, chữ thêm xanh), Nhận / Bỏ; cảnh báo đỏ khi bản mới làm mất số liệu, mã sản phẩm hoặc từ khóa. Trình soạn khóa trong lúc chờ đề xuất.
- Ghost text: ngừng gõ ~0,6 giây ở cuối đoạn → AI gợi ý tối đa ~30 từ chữ mờ, Tab nhận, Esc bỏ, gõ tiếp thì hủy. Mặc định bật cho Giám đốc, Trưởng Marketing, nhân sự phòng Marketing; giới hạn 50 lượt / người / ngày (chọn 50, 100 hoặc số khác ở Cài đặt › AI, Zalo › "Gợi ý viết tiếp"). Máy chủ đếm và chặn khi vượt. Mỗi người tự tắt được ở cột dàn ý.
- Zen Mode: chỉ còn trang viết (~720 px), Esc thoát, có nút toàn màn hình.
- Xem bản xuất bản theo kênh ngay trong Workspace (nút "Bản Website / Facebook…"), sao chép HTML / bài.

### Tự nhiên (Human Score) & Humanize
- Điểm 0–100 tính trong trình duyệt, không tốn tiền AI: câu dài ngắn xen kẽ, đa dạng từ vựng, lặp cụm 3 từ, mật độ cụm sáo (sửa danh sách ở Cài đặt), độ đều của đoạn văn. Đoạn dưới ngưỡng được tô viền cam, liệt kê kèm lý do và nút "Humanize đoạn này".
- Humanize chọn giọng Giao tiếp / Chuyên gia / Bán hàng; giữ số liệu, mã, từ khóa. Đây là công cụ biên tập, **không phải máy dò AI** và không đảm bảo qua công cụ phát hiện nào.

### LSI, lịch sử, ảnh SEO
- Tab LSI: số lần từng từ khóa xuất hiện (không dấu), bấm từ còn thiếu → tô 1–3 đoạn hợp nhất, "Chèn vào đoạn này".
- Tab Lịch sử: tự lưu mốc khi AI viết, khi Humanize, khi Gửi duyệt / Duyệt, hoặc bấm "Lưu mốc"; tối đa 20 mốc / bài; chọn 2 mốc để so sánh theo từng khối (kèm điểm SEO, Human Score); khôi phục mốc (tự lưu mốc hiện tại trước).
- Ảnh chuẩn SEO: tải lên hoặc AI tạo; tên file theo tiêu đề mục (`bang-keo-vhb-mat-dung-kinh-1.webp`), alt ≤ 125 ký tự và chú thích do AI viết (sửa được), đóng logo doanh nghiệp, chuyển WebP. Tab SEO có danh sách ảnh để sửa alt / chú thích và luật mới: thiếu alt, alt trùng, alt ảnh đầu thiếu từ khóa. HTML xuất bản Website có `<figure>`, `alt`, `<figcaption>`.

### AI Copilot: 15 công cụ
- `src/lib/ai/tools/schema.ts`: định nghĩa tham số của 15 công cụ. Chạy được: `get_customer_360`, `get_sales_pipeline`, `check_mdf_budget`, `get_revenue_report`, `search_internal_documents`, `add_calendar_event` (ghi, cần xác nhận). Còn lại là khung (`draft: true`, AI không thấy) có chú thích bảng cần đọc.
- Mọi truy vấn dùng client gắn phiên đăng nhập người dùng (RLS tách doanh nghiệp); phạm vi Giám đốc / Trưởng phòng / nhân viên được lọc trong từng công cụ.
- Khung chat của app chưa có nút "Xác nhận" cho công cụ ghi dữ liệu: AI sẽ hỏi lại, việc thêm lịch qua Copilot cần bổ sung nút này ở bản sau.

## Ghi chú v37 (Tổng quan điều hành + chỉ tiêu KPI, AI Content Studio đa kênh, Copilot dạng Skill — dựa trên v36)

## Cài đặt / nâng cấp từ v36
```bash
npm i @supabase/supabase-js      # mới: Copilot đọc dữ liệu bằng phiên đăng nhập người dùng
# chép đè thư mục src/ và scripts/ vào dự án (src/lib/ai, src/app/api/chat là thư mục mới)
npm run build
```
- `package.json` › `scripts`: thêm `"prebuild": "node scripts/gen-skill-index.mjs"` (sinh lại danh sách Skill khi thêm / bớt Skill; gói đã kèm sẵn `src/lib/ai/skills/_generated.ts`).
- `tsconfig.json`: cần alias `"@/*": ["./src/*"]` (mặc định của create-next-app có thư mục src).
- Supabase SQL Editor, chạy theo thứ tự (chạy lại nhiều lần vẫn an toàn): `supabase-v37.sql` (quyền ghi chỉ tiêu KPI) và `ai-copilot.sql` (bật extension vector trước; kho tài liệu RAG + nhật ký tool).
- Biến môi trường mới (tùy chọn): `EMBEDDING_MODEL` (để trống = text-embedding-3-small), `COMPANY_NAME` (tên trong prompt Copilot).
- Dữ liệu: DATA_VERSION 28 chỉ thêm nhóm `kpiTargets`. Không đổi dữ liệu cũ, không đổi API cũ.

## Điểm mới v37

### Tổng quan điều hành (4 tab)
- Tab Tổng Quan · Kinh doanh · Marketing · Tài chính (+ Xưởng & công trình khi có mô hình xưởng). Thanh lọc: Tuần / Tháng / Quý / Năm, so với kỳ trước, phòng ban, kỳ vọng tiến độ theo thời gian, In / PDF.
- Thẻ KPI: số chính, so kỳ trước, thanh tiến độ có vạch kỳ vọng, trạng thái Đạt / Theo dõi / Chậm. Doanh thu, Pipeline (độ phủ phần còn thiếu), Tỷ lệ chốt, Lead, Quỹ Hãng, Công nợ, Chu kỳ chốt, Tiền thu, Chờ Hãng hoàn.
- Biểu đồ doanh thu 12 tháng so chỉ tiêu + dự báo; Cần duyệt; phễu bán hàng; doanh số phòng ban có vạch chỉ tiêu; Sắp chốt; Lý do trượt; Chỉ tiêu nhân viên; Rủi ro SLA; Lead theo tuần theo kênh; phễu data MKT; hiệu quả theo kênh; dòng tiền quỹ Hãng; claim sắp hạn; thu chi 6 tháng; khách vượt hạn mức.
- Trưởng phòng chỉ xem phòng mình, nhân viên kinh doanh xem số của mình. Bảng điều khiển kéo-thả cũ không còn ở Tổng quan.

### Chỉ tiêu KPI (nút "Chỉ tiêu")
- Giám đốc nhập chỉ tiêu tháng cho phòng ban (doanh thu, lead, số dự án chốt) và ngưỡng đánh giá (tỷ lệ chốt, chu kỳ chốt, độ phủ pipeline, chi phí / lead).
- Trưởng phòng nhập chỉ tiêu nhân viên phòng mình (không tự giao cho mình); Giám đốc sửa được. Hiện tổng chỉ tiêu nhân viên so với chỉ tiêu phòng. "Chép từ tháng trước".
- Kiểm quyền 2 lớp: giao diện + RLS máy chủ (`supabase-v37.sql`, kiểm theo mã bản ghi). Mọi lần lưu ghi nhật ký bảo mật.

### AI Content Studio (Marketing Hub › Content Studio)
- "Nội dung mới" mở Studio toàn khung 4 bước: Cài đặt kênh → Dàn ý (kéo thả, H2/H3) → Viết & ảnh (split-view: dàn ý | nội dung | điểm SEO) → Hoàn thiện (bản xuất bản theo kênh, sao chép HTML / bài).
- Kênh: Website (focus / LSI keyword, meta title ≤ 60, meta description ≤ 155, slug), Facebook, Zalo OA (hook AIDA / PAS, CTA, hashtag, không H2/H3), Google Maps (Cập nhật / Sự kiện / Ưu đãi, 100 ký tự đầu, NAP). Thêm kênh = thêm 1 hằng PlatformStrategy.
- Ảnh từng mục: ảnh tham chiếu (img2img) + Image Strength 0–1, màu thương hiệu, watermark tên doanh nghiệp. OpenAI không có denoising strength thật: thanh trượt đổi thành chỉ dẫn prompt + input_fidelity cao khi ≤ 0,35.
- Tự lưu nháp 1,5 giây sau thay đổi, Hoàn tác thao tác cấu trúc, Gửi duyệt / Duyệt / Đã đăng như trước. Bài ZNS, email báo giá, tin chăm sóc vẫn mở trình soạn cũ. Chưa kết nối AI: dùng dàn ý / đoạn mẫu và ảnh mẫu.

### AI Copilot dạng Skill
- Có máy chủ Supabase: khung AI Copilot gọi `/api/chat`; AI tự gọi công cụ (Skill MDF, pipeline) đọc dữ liệu bằng phiên đăng nhập của chính người hỏi (RLS, không dùng service role), kèm số liệu tóm tắt trong phạm vi quyền. Chưa cài route / thiếu khóa: tự quay về cách v36.
- Thêm Skill = thêm thư mục `src/lib/ai/skills/<id>/` rồi chạy `node scripts/gen-skill-index.mjs`. Thử nhanh: `scripts/copilot-test.mjs` (xem hướng dẫn thử Copilot).


## Điểm mới v36 — AI Copilot
- Lời chào, cảm ơn, câu xã giao: trả lời 1–2 câu, không chạy bộ phân tích, không gửi số liệu CRM cho AI, không hiện 8 nút gợi ý.
- Câu hỏi nghiệp vụ (quỹ MDF, SLA, dòng tiền, công nợ…): số liệu tính sẵn trong app như cũ; AI trả lời thẳng con số trước, tối đa vài ý; thẻ chi tiết chỉ hiện 3 mục đầu ("Xem thêm" để mở).
- Câu hỏi bộ phân tích không hiểu: AI trả lời tự do trên dữ liệu CRM thay vì "Mình chưa hiểu" + bản tin tổng quan.
- Lịch sử hội thoại 10 lượt gần nhất, không còn chèn số liệu tổng quan vào từng lượt hỏi.
- Câu trả lời hiển thị Markdown (chữ đậm, gạch đầu dòng, danh sách số) thay vì ký tự ** và gạch đầu dòng dính liền; có dấu "đang trả lời" khi chờ AI.
- @AI trong chat nhóm: cùng phong cách, trả lời chữ thường (không ký tự Markdown).
- Chỉ sửa 4 file: lib/core.tsx, lib/types.ts, modules/ai/copilot-plus.tsx, modules/messages/comm-hub.tsx. Không đổi dữ liệu, không đổi API, không cần chạy SQL.


Next.js (App Router) + TypeScript + Tailwind CSS. Tùy chọn Supabase cho nhiều người dùng.

## Cài đặt

```bash
npm i recharts lucide-react
# chép thư mục src/ của gói này đè vào src/ của dự án Next.js
npm run dev        # thử
npm run build      # kiểm tra trước khi triển khai
```

- Dùng Supabase: chạy `supabase-setup.sql` trong Supabase SQL Editor (chạy lại nhiều lần vẫn an toàn), đổi `env.local.example` thành `.env.local` và điền 2 biến. Chỉ dùng khóa anon/publishable, không dùng service_role.
- Không khai báo Supabase: chạy như bản demo, dữ liệu lưu trong trình duyệt.
- Dữ liệu cũ giữ nguyên: DATA_VERSION 24 (22: bảng tin `posts`; 23: danh mục kho `warehouses`, tạo sẵn Kho Tổng và toàn bộ tồn hiện có thuộc Kho Tổng; 24: phiếu kho `stockVouchers`). Chỉ thêm, không đổi số lượng. Mở app là tự nâng cấp; bản app cũ sẽ báo dữ liệu mới hơn và không ghi đè.
- Không cần cài thêm thư viện Excel: đọc / ghi .xlsx bằng mã có sẵn trong `lib/csv.tsx` (dùng DecompressionStream của trình duyệt), tránh gói `xlsx` trên npm (bản 0.18.5 có lỗ hổng đã công bố).
- `supabase-setup.sql` giữ như v26 (bảng tin lưu trong `records`, đã được RLS tách theo doanh nghiệp).

## Cấu trúc thư mục

```
src/
  app/page.tsx                 điểm vào, chỉ import DashboardApp
  crm/
    app/        App.tsx (khung ứng dụng, định tuyến #/<dn>/<module>), context, header, login
    components/ ui (Design System: nút, bảng, tab, badge, toast, drawer...), controls, filters, crud, comments...
    lib/        types.ts (kiểu dữ liệu), core.tsx (hằng số, token màu, cấu hình, dữ liệu khởi tạo, giữ thứ tự gốc),
                business, cloud (Supabase), storage (phiên bản dữ liệu), security, modules, workshop, getfly...
    modules/    dashboard, leads, customers, projects, sales, products, supply, mdf, finance,
                alux (đơn hàng, sản xuất, lắp đặt, vật tư), staff, tasks, docs, reports, settings, messages, platform
```

Quy ước: hằng số và lớp nằm ở `lib/core.tsx` (giữ đúng thứ tự khởi tạo), các file module chỉ chứa hàm và component. Muốn thêm hằng số mới thì đặt ở `core.tsx` để tránh vòng import lúc khởi tạo.

## Điểm mới v35

### Báo giá thông minh (Smart Quote)
- Phần Hàng hóa của màn Tạo báo giá là bảng tính: gõ thẳng vào dòng trống cuối bảng, Enter / ↑ ↓ di chuyển như Excel, bảng mở rộng 64% màn hình (nút Thu gọn / Mở rộng bảng).
- Dán bảng (Ctrl + V): bôi đen bảng vật tư trong Excel / Word của khách rồi dán vào bảng. Tự nhận cột Tên, Mã hiệu / Quy cách (ghép vào tên), ĐVT, Số lượng, Đơn giá, có hoặc không có dòng tiêu đề; bỏ dòng STT, Tổng cộng, VAT; hiểu số kiểu Việt Nam (1.500 = 1500, 2,5). Dán một cột số vào cột SL / Đơn giá / CK thì điền xuống như Excel. Danh sách chữ dạng "Cáp CV 2.5mm2 - 200 m" cũng tách được.
- Gõ tên hàng tự do: không cần danh mục trước, không báo lỗi. Hàng trùng danh mục tự gắn mã và giá theo bảng giá; hàng đã từng báo tự điền giá bán gần nhất; hàng mới để ô đơn giá màu cam chờ nhập.
- Tự học: khi tạo báo giá, hàng gõ tự do và đơn giá được lưu vào Danh mục nháp (Sản phẩm › Danh mục nháp). Lần sau gõ từ khóa gần đúng sẽ có gợi ý kèm giá bán gần nhất, ngày, khách và mã báo giá. Từ Danh mục nháp có thể "Tạo mã hàng" chính thức.
- Nhập từ ảnh / PDF: AI đọc ảnh chụp, bản scan, viết tay hoặc PDF dự toán, tách Tên hàng - Số lượng - ĐVT (- đơn giá nếu có) rồi thêm vào bảng, dòng có nhãn AI. Claude đọc được ảnh và PDF; OpenAI chỉ đọc ảnh. PDF tối đa 3 MB.
- Hàng nháp chưa có giá vốn nên báo giá có hàng nháp chưa tính được biên gộp và theo quy tắc hiện có sẽ cần Trưởng phòng duyệt giá.

### Bàn làm việc (Social Intranet)
- Bố cục 3 cột: trái là menu bảng tin; giữa là thanh lệnh Trợ lý số + soạn bài + luồng tin nội bộ; phải là widget.
- Thanh lệnh Trợ lý số (phím /): tìm nhanh bài viết, khách hàng, dự án, báo giá (cả theo tên hàng), đồng nghiệp; Enter để hỏi AI về số liệu; gợi ý sẵn (việc chờ, tóm tắt hôm nay, doanh số tháng, rủi ro SLA).
- Bản tin điều hành (Giám đốc) chuyển lên đầu cột phải, dạng thu gọn: thẻ số liệu luôn hiện, "Xem chi tiết" để mở; nút tạo lại / sao chép / đăng Kênh chung dạng icon.
- Widget "Truyền thông VASSH & 3A Group" với 3 tab Fanpage · Zalo OA · YouTube (YouTube có dạng danh sách / lưới). Mỗi thẻ có ảnh, tiêu đề, thời gian, nút Sao chép liên kết và Chia sẻ nhanh (chia sẻ qua ứng dụng trên điện thoại, sao chép kèm lời giới thiệu, gửi qua Zalo Hub, Facebook, email, đăng lên Bảng tin).
- Nguồn bài: YouTube qua RSS công khai (chỉ cần Channel ID); Fanpage qua Graph API (FACEBOOK_PAGE_ACCESS_TOKEN); Zalo OA qua API tin bài (dùng chung kết nối Zalo Hub). Marketing / Giám đốc bấm + để ghim bài, video thủ công (hiển thị cả khi chưa kết nối API). Khai báo kênh ở Cài đặt › AI, Zalo OA & ZNS › Truyền thông đa kênh.
- "Việc của tôi & hiệu suất": việc chờ xử lý, lead mới 7 ngày, báo giá đã tạo và doanh số đã chốt trong tháng.

### Máy chủ & dữ liệu
- Route mới: POST /api/ai/extract, GET /api/social (bắt buộc đăng nhập Supabase, giới hạn tần suất, bộ nhớ đệm 10 phút). Biến môi trường mới xem env.local.example.
- DATA_VERSION 27: thêm nhóm dữ liệu draftProducts (danh mục nháp), socialPosts (bài ghim), cấu hình kênh. Chỉ thêm, không đổi dữ liệu cũ, không cần chạy thêm SQL.

## Điểm mới v34 — Tinh gọn & phân quyền

### Dữ liệu sạch
- Bỏ toàn bộ chức năng nạp dữ liệu mẫu (nút "Nạp dữ liệu mẫu", "Tạo ví dụ luồng bán hàng", "Mô phỏng lead / quá hạn", "Mô phỏng tin đến" ở Zalo Hub), bảng giá và vật tư mẫu của doanh nghiệp xưởng, danh sách tài khoản demo và mật khẩu gợi ý ở màn hình đăng nhập.
- Doanh nghiệp mới bắt đầu trống, chỉ có cấu hình mặc định (phòng ban, nhóm khách, nguồn khách, hạng mục quỹ… đều sửa được).
- Doanh nghiệp còn dữ liệu mẫu từ bản cũ: Cài đặt › Dữ liệu & bảo mật hiện mục "Xóa dữ liệu mẫu" (chỉ xóa bản ghi mã demo-, giữ dữ liệu thật).

### Menu & bố cục
- Menu trái dạng thanh icon gọn, rê chuột vào icon hiện nhãn chức năng (kèm số việc chờ), không còn bung rộng khi rê; Ctrl + B hoặc nút cuối menu để mở rộng có chữ khi cần.
- Sắp xếp nhóm: Không gian làm việc · Kinh doanh · Marketing & Quỹ Hãng · Hàng hóa & Sản xuất · Tài chính · Hệ thống.
- Bỏ phần trùng lặp: nút 9 chấm trên header, nhóm "Hay dùng", các lối tắt trùng menu ở thanh phải (chỉ giữ Chat & AI), nút nổi "Quỹ 3M" luôn hiện (mở lại bằng Ctrl + K › "widget theo dõi quỹ"), KPI trùng ở Thu chi.
- Thanh chọn dạng nút (segmented) thống nhất kiểu nền trắng viền mảnh thay cho khối cam; tab cấp phân hệ (Đơn hàng công trình, Nhập xuất tồn) dùng kiểu gạch chân như các trang khác.

### Cài đặt
- Menu cài đặt chia nhóm: Tổ chức · Nghiệp vụ · Marketing & quỹ · Tích hợp · Hệ thống; các khối mở sẵn, bỏ bước "Mở để chỉnh sửa".
- Gộp "Zalo ZNS" vào "AI, Zalo OA & ZNS": kết nối dùng chung cấu hình máy chủ; phần thông báo hệ thống chọn mẫu ZNS đã khai báo, không còn ô nhập App ID / Secret Key trên trình duyệt.

### Phân quyền chi tiết (Cài đặt › Phân quyền)
- Theo vai trò: chọn vai trò → phạm vi dữ liệu (Toàn doanh nghiệp / Phòng ban / Chỉ của mình / Chỉ đơn đã chốt) → từng phân hệ có công tắc Truy cập và các thao tác bên trong; "Cho phép tất cả / Tắt tất cả" theo nhóm.
- Ngoại lệ từng tài khoản: mỗi quyền chọn Theo vai trò / Cho phép / Chặn, phạm vi dữ liệu riêng; số ngoại lệ hiện cạnh tên, "Xóa mọi ngoại lệ".
- Quyền hiệu lực = ngoại lệ tài khoản › vai trò › mặc định; mọi thay đổi ghi nhật ký bảo mật. Giám đốc luôn giữ quyền Cài đặt.

### Tài khoản của tôi (menu avatar › Tài khoản của tôi)
- Ảnh đại diện (tự thu nhỏ 256px, hiện ở header, bảng tin, tin nhắn, danh bạ, danh sách nhân sự), họ tên, chức danh, điện thoại, ngày sinh, chữ ký email / báo giá, đổi mật khẩu.

Không đổi cấu trúc dữ liệu (DATA_VERSION 26); trường mới đều tùy chọn.

## Điểm mới v33 — Marketing Hub

### AI Content & Visual Studio (thay Content Studio)
Cửa sổ 4 bước: (1) Tiêu đề & phân tích → (2) Dàn ý → (3) Nội dung & hình ảnh → (4) Xem trước & lưu.
- Phân tích tiêu đề: nút "Phân tích" cạnh ô tiêu đề; điểm hấp dẫn, điểm SEO, điểm mạng xã hội kèm nhận xét, gợi ý cải thiện và 3 tiêu đề tối ưu (bấm để thay).
- Dàn ý: AI tách tiêu đề H1 thành các mục H2 / H3 kèm ý chính; khối kéo thả (hoặc nút lên / xuống), sửa, đổi cấp, thêm, xóa; tạo lại dàn ý có Hoàn tác.
- Nội dung: viết từng mục hoặc "Viết các mục còn trống" — AI viết đúng phạm vi từng mục, dễ kiểm soát hơn một đoạn dài.
- Ảnh theo tiểu mục: nút "Tạo ảnh minh họa bằng AI" ở mỗi mục, mô tả ảnh tự lấy từ tiêu đề mục + ý chính + yêu cầu hình ảnh chung (sửa được); ảnh chèn ngay dưới mục; xem lớn, tạo lại, đổi giữa các phương án đã tạo, tải ảnh của mình lên, bỏ ảnh; "Tạo ảnh cho mọi H2".
- Xem trước bài hoàn chỉnh, đếm từ / ảnh, sao chép văn bản, tải HTML kèm ảnh; Lưu nháp → Gửi duyệt → Duyệt → Đã đăng.
- Ảnh tạo qua route `/api/ai/image` (OpenAI Images, OPENAI_IMAGE_MODEL mặc định gpt-image-1); ảnh được thu nhỏ JPEG ≤ 1280px trước khi lưu. Chưa cấu hình: dùng ảnh minh họa mẫu có ghi chú rõ để vẫn chạy được trọn luồng.

### Lịch chiến dịch = Bảng kế hoạch thực thi tích hợp AI
- 3 chế độ xem: Lịch tháng · Danh sách (cột như Excel, xuất Excel) · Bảng (4 cột theo trạng thái).
- Bấm vào một ngày (hoặc "Nhiệm vụ nội dung") mở thẻ nhiệm vụ: tiêu đề, ngày đăng, chiến dịch, kênh phân phối, loại nội dung, yêu cầu nội dung (prompt), yêu cầu hình ảnh / video (prompt), phụ trách, trạng thái.
- "Giao cho AI xử lý" (trong thẻ nhiệm vụ, trên danh sách, và khi tạo / sửa chiến dịch): đẩy prompt sang Content Studio; AI chạy nền lập dàn ý → viết từng mục → tạo ảnh cho các mục H2 → chuyển Chờ duyệt. Có thể đóng cửa sổ, việc vẫn chạy trên phiên của người giao.
- Màu trạng thái tự cập nhật: Kế hoạch (xám) → Chờ AI xử lý (vàng) → AI xong / chờ duyệt (xanh dương) → Đã đăng (xanh lá). Chiến dịch hiển thị bằng thanh mảnh phía trên mỗi ngày.

Dữ liệu nâng lên DATA_VERSION 26 (thêm nhóm mktTasks), không thay đổi dữ liệu cũ.

## Điểm mới v32

### Phần 1 — Zalo Hub (menu trái, nhóm Không gian làm việc)
- 3 cột: danh sách hội thoại (lọc Đang mở / Chưa đọc / Của tôi / Chưa nhận / Đã xong, cảnh báo khách chờ quá X phút) · khung chat (trả lời khách, ghi chú nội bộ, mẫu nhanh, gợi ý trả lời AI, soạn tin chăm sóc) · ngữ cảnh khách hàng / đơn hàng / dự án / báo giá, phụ trách, nhãn, gửi ZNS.
- Tự liên kết hội thoại khi trùng SĐT, khách nhắc mã (KH-, LD-, DH-, BG-, PO-), hoặc trùng tên + địa chỉ (VD: "Cô Nga ở Khâm Thiên" → khách Cô Nguyễn Thị Nga, đơn tủ bếp tại ngõ 46 Khâm Thiên). Gợi ý liên kết khác hiển thị kèm lý do và % khớp.
- Bảo mật: nhân viên chỉ thấy hội thoại được giao hoặc chưa ai nhận (bật/tắt ở Cài đặt); áp dụng cả ở máy chủ bằng RLS (supabase-v32.sql). Liên kết / phân công ghi nhật ký kiểm toán. Quyền mới: zalo.reply, zalo.assign.
- Máy chủ: `/api/zalo/send` (tin tư vấn OA), `/api/zalo/zns` (ZNS theo mẫu đã duyệt), `/api/zalo/webhook?tenant=<mã>` (nhận tin, xác thực chữ ký, ghi vào Supabase qua hàm zalo_ingest — chỉ dùng khóa anon + mã bí mật). Chưa cấu hình: chạy chế độ mô phỏng (nút "Mô phỏng tin đến").

### Phần 2 — Tìm kiếm toàn cục & tìm bằng hình ảnh
- Ô tìm kiếm (Ctrl/⌘+K): tìm nhiều từ ("cô nga khâm thiên"), theo MST / SĐT (so phần số), thêm đơn hàng công trình, sản phẩm, hội thoại Zalo, chiến dịch. Gõ `>` để ra lệnh; câu có "phân tích / dự báo / báo cáo / rủi ro / thưởng…" đưa lên mục Hỏi AI Copilot.
- Tìm bằng ảnh: biểu tượng máy ảnh trên ô tìm kiếm, kéo thả hoặc dán ảnh (Ctrl+V). So khớp cục bộ (ảnh sản phẩm, ảnh / bản vẽ công trình, tên file) và khi có AI: nhận diện loại, vật liệu, màu rồi đối chiếu danh mục (SKU, hạng mục báo giá, vật tư, đơn hàng, dự án). Bản vẽ CAD / SketchUp: xuất ra PNG / JPG.

### Phần 3 — AI Copilot (Claude và OpenAI, chọn ở Cài đặt > AI & Zalo Hub)
- `/api/ai`: khóa API chỉ ở máy chủ, bắt buộc đăng nhập Supabase và đúng doanh nghiệp, giới hạn tần suất; tùy chọn che SĐT / email trước khi gửi.
- Copilot tính số liệu tất định trong app trước (rủi ro trễ SLA có điểm và lý do, dự báo dòng tiền quỹ MDF 6 tháng, thưởng tăng trưởng đại lý, bản tin), sau đó AI diễn giải trên chính số liệu đó; không có AI vẫn trả lời bằng bộ phân tích cục bộ.
- Bản tin điều hành mỗi sáng cho BOD trên Bàn làm việc (tự tạo sau giờ cấu hình; Tạo lại / Sao chép / Đăng Kênh chung).
- @AI trong mọi kênh chat / tin nhắn: gõ "@AI câu hỏi", Trợ lý AI trả lời ngay trong kênh. Kiến thức cho AI (Cài đặt) gồm chính sách thưởng đại lý: tăng trưởng ≥ 7% thưởng 10 tr mỗi 100 tr doanh thu tăng thêm (sửa được ngưỡng, bậc, mức thưởng, cách tính).
- Soạn thảo: email báo giá (nút "Soạn email" ở danh sách báo giá), tin chăm sóc khách, kịch bản Zalo OA, quảng cáo, thông cáo báo chí, ZNS.

### Phần 4 — Marketing Hub (menu trái, nhóm Vận hành Bán hàng)
- Lịch chiến dịch theo tháng, ngân sách & ROI từng chiến dịch và từng kênh (lead theo kênh nguồn và thời gian chạy, CPL, chốt, doanh thu, ROI).
- Content Studio có AI Copilot, quy trình Nháp → Chờ duyệt → Đã duyệt → Đã đăng.
- Thiết kế banner trong app: 4 mẫu, 5 kích thước, ảnh nền / ảnh sản phẩm, màu, AI gợi ý tiêu đề, xuất PNG đúng kích thước.
- Phân khúc khách hàng (micro-segmentation) theo hạng, nhóm, miền, nguồn, địa chỉ, doanh số, tăng trưởng, công nợ, kết nối Zalo; xuất CSV.
- Tự động hóa: kích hoạt khi có lead mới / báo giá chưa phản hồi N ngày / khách chốt đơn / khách mới quan tâm OA / khách chưa mua lại / cả phân khúc; nhiều bước chờ X giờ gửi ZNS / Zalo OA / SMS / Email; mặc định "Chạy thử" (không gửi thật), nhật ký gửi đầy đủ, mỗi đối tượng chạy 1 lần.

### Cài đặt máy chủ cho v32
1. Chạy `supabase-v32.sql` trong Supabase SQL Editor (sau file supabase-setup.sql).
2. Đặt mã bí mật webhook: `select public.set_integration_token('vassh', 'zalo', '<chuỗi ngẫu nhiên dài>');` (đăng nhập tài khoản Giám đốc / quản trị, hoặc chạy trong SQL Editor sau khi thêm mình vào platform_admins).
3. Khai báo biến môi trường theo `env.local.example` (Vercel > Settings > Environment Variables), deploy lại.
4. Zalo for Developers: khai báo URL webhook (Cài đặt > AI & Zalo Hub có nút sao chép), bật các sự kiện user_send_text / user_send_image / follow / user_submit_info.
5. Kiểm tra lại công thức chữ ký webhook và hạn mức gửi tin tư vấn / ZNS theo tài liệu Zalo hiện hành của OA.

Lưu ý: access token Zalo được làm mới trong bộ nhớ tiến trình máy chủ; trên Vercel (serverless) nên cập nhật ZALO_OA_REFRESH_TOKEN định kỳ hoặc dùng máy chủ chạy liên tục. Kịch bản tự động chạy trên phiên trình duyệt của Marketing / BOD đang mở app (mỗi phút). Dữ liệu nâng lên DATA_VERSION 25, chỉ thêm nhóm dữ liệu mới.

## Điểm mới v31 — Bảng dữ liệu thống nhất
- Mọi bảng danh sách dùng chung một khuôn theo bảng Sản phẩm: cột **STT** ở đầu (đánh số liên tục khi chuyển trang), tiêu đề in hoa cỡ nhỏ, số liệu căn phải font số, dòng xen kẽ nền nhạt, rê chuột tô sáng.
- Cột cuối chuẩn hóa thành **Thao tác**, căn phải, nút gọn một hàng.
- Các bảng phụ trong cửa sổ (định mức BOQ, chi phí claim, dòng PO, tồn theo kho, phiếu kho, module Console, đơn Getfly) theo cùng kiểu tiêu đề và dòng.
- Bảng ma trận (phân quyền, kênh thông báo, chứng từ) và bảng tổng hợp nhỏ trong Tổng quan giữ nguyên không có STT. Trên điện thoại vẫn hiển thị dạng thẻ.
- Trang Sản phẩm bỏ các thẻ KPI: mở trang là thấy ngay tab, nút Nhập / Xuất Excel, Thêm sản phẩm mới và bảng. Lọc “Dưới Min / Sắp chạm Min” vẫn có trong ô Tình trạng tồn.
- Kỹ thuật: `Table` có thêm `stt` (số bắt đầu, `false` để tắt); STT dùng CSS counter nên không phải sửa từng dòng.

## Điểm mới v30 — Trang Sản phẩm
- Bảng: **STT · SKU · Tên sản phẩm · Giá bán lẻ · Giá đại lý · Giá dự án · Tồn kho · Lead-time · Tài liệu · Thao tác**; bấm dòng mở **Chi tiết sản phẩm** (thông tin, giá & lãi gộp, tồn theo kho, tài liệu, phát sinh gần đây).
- Nút **Nhập Excel · Xuất Excel · Thêm sản phẩm mới** nằm dưới thẻ KPI, ngang hàng tab Tất cả / Còn hàng / Hết hàng / Lưu trữ, phía trên bên phải bảng.
- Bộ lọc: ô tìm + Kho, Thương hiệu, Phân loại, Tình trạng tồn trên thanh; **Bộ lọc khác** (nhà cung cấp, xuất xứ, ĐVT, khoảng giá bán lẻ, lead-time tối đa, đang đặt Hãng, có tài liệu, có ảnh); **chip điều kiện đang lọc** (bỏ từng cái / xóa tất cả); **Bộ lọc của tôi** (lưu & dùng lại).
- Form thêm / sửa theo thứ tự bảng: ① Sản phẩm (SKU, tên, ĐVT) ② Giá bán (kèm lãi gộp) ③ Tồn kho & lead-time (tồn đầu kỳ theo kho, Min/Max) ④ Tài liệu (đính kèm nhiều file) ⑤ Thông tin bổ sung (ảnh, thương hiệu, phân loại, NCC, xuất xứ, VAT, giá vốn).
- File Excel mẫu / xuất file theo cùng thứ tự cột; ĐVT không bắt buộc (mặc định “Cái”); cập nhật SKU đã có thì ô trống giữ giá trị cũ. Trạng thái tồn thêm mức “Hết hàng”.

## Điểm mới v29 — Kho hàng (`#/vassh/warehouse`)
| Tab | Nội dung |
|---|---|
| Tồn kho | Ma trận Tổng + từng kho (bấm mã kho để thêm cột), mỗi kho **Thực tế / Khả dụng**; lọc Còn hàng / Hết hàng |
| Nhập / Xuất / Chuyển kho | Phiếu NK / XK / CK mã tự động, loại phiếu, chứng từ gốc (PO, đơn hàng), nhà cung cấp / khách hàng, dòng hàng có đơn giá; **Chờ duyệt → Hoàn tất / Hủy**; tồn chỉ đổi khi duyệt; hủy phiếu đã duyệt tự hoàn tồn; **in phiếu** (A4, có ô ký) |
| Kiểm kho | Phiếu KK: nạp toàn bộ hàng của kho, nhập số đếm, xem chênh lệch, duyệt là cân đối tồn |
| Thẻ kho | Từng mặt hàng × kho: nhập, xuất, tồn lũy kế, người thực hiện |
| Xuất nhập tồn | Theo kỳ đang chọn: tồn đầu, nhập, xuất, tồn cuối (số lượng + giá trị), xuất Excel |
| Danh mục kho | Mã, tên, địa chỉ, thủ kho, trạng thái |

Quyền: `stock.voucher` (lập phiếu: BOD, Trưởng phòng, Sales, Kế toán), `stock.approve` (duyệt: BOD, Kế toán) và **thủ kho của kho đó** cũng được duyệt.
Sản phẩm: tab Tất cả / Còn hàng / Hết hàng / Lưu trữ; Bộ lọc nâng cao (phân loại, ĐVT, nhà cung cấp, xuất xứ, thương hiệu, tình trạng) + **lưu bộ lọc của tôi**; form chia nhóm Thông tin chung / Giá & thuế / Tồn kho, thêm ảnh, VAT, nhà cung cấp, xuất xứ; tồn chỉ thay đổi qua phiếu kho (sản phẩm mới có tồn đầu kỳ theo kho). Nút Nhập kho trên dòng sản phẩm lập phiếu nhập; bấm số tồn → chi tiết từng kho, Thẻ kho, Lập phiếu chuyển kho.

## Điểm mới v28 — Sản phẩm & Đa kho (`#/vassh/products`, `#/vassh/settings/warehouses`)
| Hạng mục | Nội dung |
|---|---|
| Nhập Excel | File mẫu `Template_DanhMuc_SanPham.xlsx` (3 trang: danh mục, hướng dẫn, mã kho). Đọc .xlsx / .csv, xem trước, tô đỏ dòng lỗi (SKU sai / trùng, thiếu trường, số sai, Max < Min, mã kho không có). SKU đã có: bỏ qua hoặc cập nhật (giữ tồn). Tồn đầu kỳ theo `Mã kho`, nhiều kho = nhiều dòng cùng SKU |
| Xuất Excel / CSV | Theo bộ lọc hiện tại hoặc toàn bộ; có cột tồn theo từng kho; giá vốn chỉ xuất khi có quyền xem giá vốn |
| Bảng sản phẩm | SKU + ảnh đại diện · Tên & quy cách (thương hiệu, phân loại, ĐVT, vốn) · Bảng giá Bán lẻ / Đại lý / Dự án · Tồn tự do, giữ chỗ, tổng + chi tiết từng kho + trạng thái 🟢 Trong định mức / 🟡 Sắp chạm Min (≤ Min×1,2) / 🔴 Dưới Min · Min/Max, đang đặt, lead-time · Sửa / Nhập kho / Xóa (SKU còn PO, giữ chỗ hoặc tồn thì chuyển Lưu trữ) |
| Đa kho | Bộ chọn kho trên đầu trang: KPI và bảng lọc theo tồn tại kho. Bấm số tồn: chi tiết theo kho + điều chuyển (ghi lịch sử “Điều chuyển giữa các kho”). Cài đặt › Kho hàng: mã, tên, địa chỉ, quản lý kho, trạng thái (kho còn hàng không tạm ngưng được) |

## Điểm mới v27
| Bước | Nội dung |
|---|---|
| 1. Khung ứng dụng | Nút 9 chấm (12 ứng dụng theo quyền) + ghim phân hệ “Hay dùng”; nút “Thêm nhanh”; kỳ dữ liệu trên header; thanh công cụ dọc bên phải (≥1280px); menu trái luôn nền tối Navy, nội dung mặc định nền sáng; khối KPI và thẻ có nền + viền rõ |
| 2. Widget chuẩn | Mọi widget: tiêu đề · Kỳ · ĐVT · “Số liệu tính đến hh:mm · Tải lại” (`WidgetCard`) |
| 3. Danh bạ | Nội bộ + người liên hệ khách hàng; Chat, gọi, email, sao chép, vCard; Yêu thích, Gần đây, Nhãn; lọc phòng ban / nhóm khách |
| 4. Chat | Tab Hội thoại / Ưa thích / Trợ lý AI; màn chào; AI tóm tắt hội thoại; chip @ai; thông báo trình duyệt |
| 5. Bàn làm việc | Trang đầu sau đăng nhập: bảng tin (Chia sẻ, Thông báo, Sáng kiến, Bình chọn), thích, bình luận @, lưu, hashtag, tóm tắt bài dài, hoạt động kinh doanh tự động, sinh nhật, widget Trợ lý số / Việc của tôi / Bán hàng xuất sắc. Quyền mới: `feed.moderate`, `feed.poll` |

## Điểm mới v26

| Giai đoạn | Nội dung |
|---|---|
| P1 Design System | Token màu CSS (Navy #172B49, Blue #2563EB, Orange #F28C28, Green #10B981, nền #F5F7FA / #101827), Dark/Light đồng bộ, nút Primary/Accent/Ghost/Danger, toast có Hoàn tác, không popup chồng popup, Esc đóng lớp trên cùng |
| P2 Core Layout | Định tuyến theo URL (Back/Forward, link trực tiếp), giữ ngữ cảnh tab/tìm kiếm khi quay lại, bắt lỗi từng module, Skeleton khi tải |
| P3 Dashboard | Tổng quan 3A Platform (KPI, bản quyền, cảnh báo, hoạt động), rà lại dashboard VASSH / ALUX |
| P4 CRM & Lead | Sắp xếp theo cột dùng chung (7 danh sách), Pipeline Kanban có tổng giá trị theo giai đoạn |
| P5 Sales & Project | Bước Thiết kế & bản vẽ cho lệnh sản xuất ALUX, dòng thời gian thi công trong đơn hàng |
| P6 Finance & Document | Xóa có Hoàn tác (lead, khách hàng, dự án, phiếu thu chi, tài liệu, danh mục) |
| P7 Mobile | Bảng tự thành thẻ dưới 768px, ô nhập 44px, nút chân form full-width, 0 trang tràn ngang |
| P8 Platform Console | Tab Người dùng & quyền toàn nền tảng; SQL: vai trò thành viên, chỉ Giám đốc sửa phân quyền / bảo mật, tin nhắn riêng & nhóm kín chỉ thành viên đọc |

## Sau khi chạy SQL v26 (Supabase)

Tài khoản cũ chưa có vai trò vẫn hoạt động như trước. Vai trò được gán tự động khi Giám đốc tạo tài khoản, đổi vai trò hoặc đặt lại mật khẩu trong Cài đặt. Muốn gán ngay cho toàn bộ: vào Cài đặt > Nhân sự, bấm “Đặt lại mật khẩu” từng người, hoặc gọi `select set_member_profile('email', 'vassh', 'SALES_REP', '<mã nhân sự>')`.
