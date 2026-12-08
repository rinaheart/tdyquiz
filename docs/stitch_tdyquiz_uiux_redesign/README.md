# Kho Tham chiếu UI/UX Stitch TdyQuiz (`48` Màn hình — Desktop & Mobile)

> **Lưu ý quan trọng:** Thư mục này chứa **48 tệp tham chiếu thiết kế HTML tĩnh (design references)** xuất từ Google Stitch (`24` màn hình Desktop `1280px` + `24` màn hình Mobile `390px`), kèm đặc tả hệ thống thiết kế và biểu trưng vector chuẩn hóa sang **Lucide Icons**. Đây **KHÔNG phải mã nguồn runtime** của ứng dụng và **KHÔNG được đóng gói vào production bundle (`dist/`), PWA precache hay Cloudflare Worker** (đã loại trừ qua `@source not "../docs";` trong [src/index.css](../../src/index.css) và build Vite).

## 1. Tài liệu & Tài nguyên Hệ thống Thiết kế

| Tệp tài nguyên | Mô tả | Ánh xạ Runtime Web App |
|---|---|---|
| [tdyquiz_design_system.md](tdyquiz_design_system.md) | Đặc tả Design System chính thức: bảng màu Deep Forest Teal (`#0B5D56` / `#00443E`), typography (`Plus Jakarta Sans` + `Red Hat Mono`), spacing, tonal surfaces, shapes & quy chuẩn **Lucide Icons** (`stroke-width: 2`, active `2.25`) | [src/index.css](../../src/index.css), [DESIGN.md](../../DESIGN.md) |
| [favicon_tdyquiz.svg](favicon_tdyquiz.svg) | Biểu trưng vector chữ `Q` chuẩn (`#0B5D56` trên nền `#FFFFFF` / biến thể đảo màu teal) | [public/favicon.svg](../../public/favicon.svg), [TdyQuizLogo.tsx](../../src/components/common/TdyQuizLogo.tsx) |
| [docs/README.md](../README.md) | Chỉ mục tài liệu dự án TdyQuiz | — |

---

## 2. Quy chuẩn Biểu tượng Lucide Icons & App Shell

Toàn bộ giao diện Stitch và web app `src/` sử dụng đồng bộ thư viện **Lucide Icons** (`lucide-react`):

- **Điều hướng Sinh viên (`STUDENT_NAV` — 4 mục):**
  - Tổng quan (`/student`): `LayoutGrid`
  - Ôn tập (`/catalog?mode=practice`): `BookOpen`
  - Kiểm tra (`/catalog?mode=exam`): `ClipboardCheck`
  - Lịch sử làm bài (`/history`): `History`
- **Điều hướng Giảng viên / Owner (`TEACHER_NAV` — 6 mục):**
  - Tổng quan (`/teacher`): `LayoutGrid`
  - Accept List (`/teacher/allowlist`): `ShieldCheck`
  - Chờ duyệt (`/teacher/requests`): `UserCheck`
  - Ngân hàng câu hỏi (`/teacher/questions`): `HelpCircle`
  - Thiết lập 3 cấp (`/teacher/setup`): `SlidersHorizontal`
  - Danh mục học tập (`/catalog` — `desktopOnly`): `BookOpen`
- **Thao tác dùng chung & trạng thái:** `Pencil`, `LockOpen`, `Lock`, `Trash2`, `Plus`, `Play`, `ChevronRight`, `ArrowLeft`, `ArrowRight`, `CheckCircle2`, `FileUp`, `FileText`, `RefreshCcw`, `LogOut`, `Mail`, `BadgeCheck`, `Sparkles`, `GraduationCap`, `TrendingUp`, `Star`, `Database`, `Users`, `Clock`.

---

## 3. Nhóm `01` — Chung, Xác thực & Trạng thái Hệ thống (`3` cặp = `6` màn hình)

| # | Mã màn hình | Desktop (`1280px`) | Mobile (`390px`) | Ánh xạ Route / Component Web App |
|---:|---|---|---|---|
| 1 | `chung_01` — Đăng nhập TdyQuiz | [desktop_chung_01_dang_nhap](desktop_chung_01_dang_nhap/code.html) | [mobile_chung_01_dang_nhap](mobile_chung_01_dang_nhap/code.html) | `/login` ([LoginPage.tsx](../../src/pages/LoginPage.tsx)) |
| 2 | `chung_02` — Đăng ký Lớp SV & Chờ duyệt | [desktop_chung_02_dang_ky_lop_va_cho_duyet](desktop_chung_02_dang_ky_lop_va_cho_duyet/code.html) | [mobile_chung_02_dang_ky_lop_va_cho_duyet](mobile_chung_02_dang_ky_lop_va_cho_duyet/code.html) | `/pending` ([PendingAccessPage.tsx](../../src/pages/PendingAccessPage.tsx)) |
| 3 | `chung_03` — Trạng thái Hệ thống & Bảo mật | [desktop_chung_03_trang_thai_he_thong_va_bao_mat](desktop_chung_03_trang_thai_he_thong_va_bao_mat/code.html) | [mobile_chung_03_trang_thai_he_thong_va_bao_mat](mobile_chung_03_trang_thai_he_thong_va_bao_mat/code.html) | Owner Bootstrap (`/login`), [OfflineIndicator.tsx](../../src/components/common/OfflineIndicator.tsx), lỗi `403` ([router.tsx](../../src/app/router.tsx)), `404` ([NotFoundPage.tsx](../../src/pages/NotFoundPage.tsx)) |

---

## 4. Nhóm `02` — Không gian Sinh viên (`11` cặp = `22` màn hình)

| # | Mã màn hình | Desktop (`1280px`) | Mobile (`390px`) | Ánh xạ Route / Component Web App |
|---:|---|---|---|---|
| 4 | `sv_01` — Tổng quan học tập | [desktop_sv_01_tong_quan](desktop_sv_01_tong_quan/code.html) | [mobile_sv_01_tong_quan](mobile_sv_01_tong_quan/code.html) | `/student` ([StudentDashboardPage.tsx](../../src/pages/student/StudentDashboardPage.tsx)) |
| 5 | `sv_02` — Danh mục khóa học | [desktop_sv_02_khoa_hoc](desktop_sv_02_khoa_hoc/code.html) | [mobile_sv_02_khoa_hoc](mobile_sv_02_khoa_hoc/code.html) | `/catalog` ([CatalogPage.tsx](../../src/pages/student/CatalogPage.tsx)) |
| 6 | `sv_03` — Ôn tập theo bài (`B01–Bxx` & khóa 3 cấp) | [desktop_sv_03_on_tap_theo_bai](desktop_sv_03_on_tap_theo_bai/code.html) | [mobile_sv_03_on_tap_theo_bai](mobile_sv_03_on_tap_theo_bai/code.html) | `/catalog?mode=practice` ([CatalogPage.tsx](../../src/pages/student/CatalogPage.tsx)) |
| 7 | `sv_04` — Kiểm tra tổng hợp (`20` / `30` câu) | [desktop_sv_04_kiem_tra_tong_hop](desktop_sv_04_kiem_tra_tong_hop/code.html) | [mobile_sv_04_kiem_tra_tong_hop](mobile_sv_04_kiem_tra_tong_hop/code.html) | `/catalog?mode=exam` ([CatalogPage.tsx](../../src/pages/student/CatalogPage.tsx)) |
| 8 | `sv_05` — Thiết lập bài làm | [desktop_sv_05_thiet_lap_bai_lam](desktop_sv_05_thiet_lap_bai_lam/code.html) | [mobile_sv_05_thiet_lap_bai_lam](mobile_sv_05_thiet_lap_bai_lam/code.html) | `/topic/:topicId` ([TopicPage.tsx](../../src/pages/student/TopicPage.tsx)) |
| 9 | `sv_06` — Làm bài trực tiếp | [desktop_sv_06_lam_bai_truc_tiep](desktop_sv_06_lam_bai_truc_tiep/code.html) | [mobile_sv_06_lam_bai_truc_tiep](mobile_sv_06_lam_bai_truc_tiep/code.html) | `/attempt/:attemptId` ([AttemptPage.tsx](../../src/pages/student/AttemptPage.tsx)) |
| 10 | `sv_07` — Bảng câu hỏi & Nộp bài | [desktop_sv_07_bang_cau_hoi_va_nop_bai](desktop_sv_07_bang_cau_hoi_va_nop_bai/code.html) | [mobile_sv_07_bang_cau_hoi_va_nop_bai](mobile_sv_07_bang_cau_hoi_va_nop_bai/code.html) | `/attempt/:attemptId` (Navigator Grid / Bottom Sheet / Confirm Submit) |
| 11 | `sv_08` — Kết quả & Giải thích (`full_review`) | [desktop_sv_08_ket_qua_va_giai_thich](desktop_sv_08_ket_qua_va_giai_thich/code.html) | [mobile_sv_08_ket_qua_va_giai_thich](mobile_sv_08_ket_qua_va_giai_thich/code.html) | `/result/:attemptId` ([ResultPage.tsx](../../src/pages/student/ResultPage.tsx)) |
| 12 | `sv_09` — Kết quả Kiểm tra (`exam_summary_only`) | [desktop_sv_09_ket_qua_chinh_sach_dap_an](desktop_sv_09_ket_qua_chinh_sach_dap_an/code.html) | [mobile_sv_09_ket_qua_chinh_sach_dap_an](mobile_sv_09_ket_qua_chinh_sach_dap_an/code.html) | `/result/:attemptId` ([ResultPage.tsx](../../src/pages/student/ResultPage.tsx)) |
| 13 | `sv_10` — Lịch sử làm bài | [desktop_sv_10_lich_su_lam_bai](desktop_sv_10_lich_su_lam_bai/code.html) | [mobile_sv_10_lich_su_lam_bai](mobile_sv_10_lich_su_lam_bai/code.html) | `/history` ([HistoryPage.tsx](../../src/pages/student/HistoryPage.tsx)) |
| 14 | `sv_11` — Tài khoản Sinh viên | [desktop_sv_11_tai_khoan](desktop_sv_11_tai_khoan/code.html) | [mobile_sv_11_tai_khoan](mobile_sv_11_tai_khoan/code.html) | `/account` ([AccountPage.tsx](../../src/pages/student/AccountPage.tsx)) |

---

## 5. Nhóm `03` — Không gian Giảng viên / Owner (`10` cặp = `20` màn hình)

| # | Mã màn hình | Desktop (`1280px`) | Mobile (`390px`) | Ánh xạ Route / Component Web App |
|---:|---|---|---|---|
| 15 | `gv_01` — Tổng quan quản trị | [desktop_gv_01_tong_quan](desktop_gv_01_tong_quan/code.html) | [mobile_gv_01_tong_quan](mobile_gv_01_tong_quan/code.html) | `/teacher` ([TeacherDashboardPage.tsx](../../src/pages/teacher/TeacherDashboardPage.tsx)) |
| 16 | `gv_02` — Quản lý Accept List | [desktop_gv_02_danh_sach_duoc_phep](desktop_gv_02_danh_sach_duoc_phep/code.html) | [mobile_gv_02_danh_sach_duoc_phep](mobile_gv_02_danh_sach_duoc_phep/code.html) | `/teacher/allowlist` ([AllowlistPage.tsx](../../src/pages/teacher/AllowlistPage.tsx)) |
| 17 | `gv_03` — Yêu cầu chờ duyệt (Trạng thái rỗng) | [desktop_gv_03_sinh_vien_cho_duyet](desktop_gv_03_sinh_vien_cho_duyet/code.html) | [mobile_gv_03_sinh_vien_cho_duyet](mobile_gv_03_sinh_vien_cho_duyet/code.html) | `/teacher/requests` ([AccessRequestsPage.tsx](../../src/pages/teacher/AccessRequestsPage.tsx)) |
| 18 | `gv_04` — Phê duyệt yêu cầu truy cập | [desktop_gv_04_phe_duyet_truy_cap](desktop_gv_04_phe_duyet_truy_cap/code.html) | [mobile_gv_04_phe_duyet_truy_cap](mobile_gv_04_phe_duyet_truy_cap/code.html) | `/teacher/requests` ([AccessRequestsPage.tsx](../../src/pages/teacher/AccessRequestsPage.tsx)) |
| 19 | `gv_05` — Ngân hàng câu hỏi | [desktop_gv_05_ngan_hang_cau_hoi](desktop_gv_05_ngan_hang_cau_hoi/code.html) | [mobile_gv_05_ngan_hang_cau_hoi](mobile_gv_05_ngan_hang_cau_hoi/code.html) | `/teacher/questions` ([QuestionBankPage.tsx](../../src/pages/teacher/QuestionBankPage.tsx)) |
| 20 | `gv_06` — Nhập câu hỏi CSV / JSON & Xem trước | [desktop_gv_06_nhap_cau_hoi_csv_json](desktop_gv_06_nhap_cau_hoi_csv_json/code.html) | [mobile_gv_06_nhap_cau_hoi_csv_json](mobile_gv_06_nhap_cau_hoi_csv_json/code.html) | `/teacher/questions` (Bulk Import Modal + Validation Preview) |
| 21 | `gv_07` — Thiết lập Lớp SV & Import UMS | [desktop_gv_07_thiet_lap_he_thong](desktop_gv_07_thiet_lap_he_thong/code.html) | [mobile_gv_07_thiet_lap_he_thong](mobile_gv_07_thiet_lap_he_thong/code.html) | `/teacher/setup` ([OwnerSetupPage.tsx](../../src/pages/teacher/OwnerSetupPage.tsx) + [StudentClassesTab.tsx](../../src/pages/teacher/hierarchy/StudentClassesTab.tsx)) |
| 22 | `gv_08` — Thiết lập Học phần & Bài học | [desktop_gv_08_thiet_lap_hoc_phan](desktop_gv_08_thiet_lap_hoc_phan/code.html) | [mobile_gv_08_thiet_lap_hoc_phan](mobile_gv_08_thiet_lap_hoc_phan/code.html) | `/teacher/setup` Tab 2 ([CoursesLessonsTab.tsx](../../src/pages/teacher/hierarchy/CoursesLessonsTab.tsx)) |
| 23 | `gv_09` — LHP & Phân quyền 3 cấp | [desktop_gv_09_lhp_va_phan_quyen_3_cap](desktop_gv_09_lhp_va_phan_quyen_3_cap/code.html) | [mobile_gv_09_lhp_va_phan_quyen_3_cap](mobile_gv_09_lhp_va_phan_quyen_3_cap/code.html) | `/teacher/setup` Tab 3 ([CourseSectionsTab.tsx](../../src/pages/teacher/hierarchy/CourseSectionsTab.tsx)) |
| 24 | `gv_10` — Tài khoản Giảng viên / Owner | [desktop_gv_10_tai_khoan](desktop_gv_10_tai_khoan/code.html) | [mobile_gv_10_tai_khoan](mobile_gv_10_tai_khoan/code.html) | `/account` ([AccountPage.tsx](../../src/pages/student/AccountPage.tsx) — Teacher/Owner view) |
