# TdyQuiz Design System (`DESIGN.md`)

Tài liệu đặc tả hệ thống thiết kế (**Design System**) chính thức của **TdyQuiz** (`https://quiz.tdy.io.vn`), đồng bộ trực tiếp từ [tdyquiz_design_system.md](docs/stitch_tdyquiz_uiux_redesign/tdyquiz_design_system.md) và kho **48 màn hình Stitch** (`24` Desktop `1280px` + `24` Mobile `390px`) trong [docs/stitch_tdyquiz_uiux_redesign/README.md](docs/stitch_tdyquiz_uiux_redesign/README.md) theo định hướng **Minimalist · Modern Academic · Mobile-first**.

---

## 1. Triết lý & Nguyên tắc Thiết kế

1. **Academic Focus & Clarity:** Ưu tiên sự tập trung và khả năng đọc học thuật (câu hỏi trắc nghiệm, bảng số liệu GFM Markdown, giải thích chuyên môn), loại bỏ chi tiết trang trí gây nhiễu.
2. **Tonal Layers & Crisp Borders:** Phân tầng bề mặt bằng các sắc độ nhẹ (`surface` `#F8FAF8` ⟶ `surface-container-low` `#F2F4F2` ⟶ `surface-container-lowest` `#FFFFFF`) kết hợp đường viền mảnh `1px` (`outline-variant` `#BEC9C6`); chỉ dùng đổ bóng cực nhẹ (`shadow-xs` / `shadow-sm`) cho thẻ hành động trọng tâm.
3. **Typography & Line Balancing:** Cỡ chữ cân đối dấu tiếng Việt với `Instrument Sans` (tiêu đề), `Plus Jakarta Sans` (nội dung, nhãn nút) và `Red Hat Mono` (mã lớp/học phần, đồng hồ, chỉ số `.tabular-nums`). Dùng `text-balance` cho tiêu đề/thông số ngắn và `text-pretty` cho đoạn mô tả để tránh rớt chữ đơn lẻ trên mobile `390px`.
4. **Mobile-first Fluid Grid (`360px`–`430px` ⟶ Desktop `1280px+`):**
   - Lề ngang an toàn `20px` trên mobile (`page-margin: 20px`), mở rộng vào container `max-w-5xl` (hoặc `max-w-md md:max-w-lg` cho trang Đăng nhập / Chờ duyệt) trên desktop.
   - Đảm bảo không tràn ngang (`scrollWidth <= clientWidth`), kích thước vùng chạm tối thiểu `44px`–`48px` (nút Google Sign-In `56px`–`60px`), chữ ô nhập trên mobile `16px` (`sm:text-sm`) để tránh iOS Safari auto-zoom.

---

## 2. Hệ thống Màu sắc Chính thức (Stitch Official Color Tokens)

### 2.1. Light Mode (Mặc định chính thức) & Dark Mode (Tham chiếu dự phòng)

```yaml
colors:
  brand-teal: "#0B5D56"
  light:
    primary: "#00443E"
    on-primary: "#FFFFFF"
    primary-container: "#0B5D56"
    on-primary-container: "#8ED3CA"
    secondary: "#4A635F"
    on-secondary: "#FFFFFF"
    secondary-container: "#CAE5E0"
    on-secondary-container: "#223C39"
    tertiary: "#602E19"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#7C442E"
    on-tertiary-container: "#FFB69B"
    error: "#A30E0E"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F8FAF8"
    on-background: "#191C1C"
    surface: "#F8FAF8"
    surface-dim: "#D8DBD9"
    surface-bright: "#F8FAF8"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F2F4F2"
    surface-container: "#ECEEED"
    surface-container-high: "#E6E9E7"
    surface-container-highest: "#E0E3E1"
    on-surface: "#191C1C"
    surface-variant: "#DAE5E2"
    on-surface-variant: "#3F4947"
    outline: "#6F7977"
    outline-variant: "#BEC9C6"
    inverse-surface: "#2D3130"
    inverse-on-surface: "#EFF1EF"
    inverse-primary: "#8ED3CA"
    shadow: "#000000"
    scrim: "#000000"
  dark:
    primary: "#8ED3CA"
    on-primary: "#003733"
    primary-container: "#0B5D56"
    on-primary-container: "#8ED3CA"
    secondary: "#B1CCC7"
    on-secondary: "#1C3532"
    secondary-container: "#354E4A"
    on-secondary-container: "#A3BEB9"
    tertiary: "#FFB59A"
    on-tertiary: "#52230F"
    tertiary-container: "#7C442E"
    on-tertiary-container: "#FFB69B"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#101413"
    on-background: "#E0E3E1"
    surface: "#101413"
    surface-dim: "#101413"
    surface-bright: "#363A39"
    surface-container-lowest: "#0B0F0E"
    surface-container-low: "#191C1C"
    surface-container: "#1D2020"
    surface-container-high: "#272B2A"
    surface-container-highest: "#323535"
    on-surface: "#E0E3E1"
    surface-variant: "#3F4947"
    on-surface-variant: "#BEC9C6"
    outline: "#899391"
    outline-variant: "#3F4947"
    inverse-surface: "#E0E3E1"
    inverse-on-surface: "#2D3130"
    inverse-primary: "#1F6962"
    shadow: "#000000"
    scrim: "#000000"
```

### 2.2. Bảng Ánh xạ CSS Tokens trong `src/index.css`

| Token CSS | Giá trị Hex | Vai trò sử dụng |
|---|---|---|
| `--color-canvas` | `#F8FAF8` | Nền trang tổng thể (`light-background`) |
| `--color-surface` | `#FFFFFF` | Thẻ nội dung chính, Sidebar, Top bar (`light-surface-container-lowest`) |
| `--color-surface-low` | `#F2F4F2` | Nền khối phụ, thanh segmented control, vùng hover (`light-surface-container-low`) |
| `--color-surface-mid` | `#ECEEED` | Nền phân cách nhẹ, thanh tiến độ (`light-surface-container`) |
| `--color-surface-high` | `#E6E9E7` | Bề mặt nhấn thứ cấp (`light-surface-container-high`) |
| `--color-surface-highest` | `#E0E3E1` | Vùng nền tĩnh cao nhất (`light-surface-container-highest`) |
| `--color-surface-variant` | `#DAE5E2` | Bề mặt biến thể nhẹ (`light-surface-variant`) |
| `--color-primary` | `#00443E` | Màu chủ đạo (Primary CTA, tiêu đề nhấn, trạng thái active) |
| `--color-primary-hover` | `#0B5D56` | Hover cho Primary button (`light-primary-container`) |
| `--color-secondary` | `#4A635F` | Hành động/nhãn phụ (`light-secondary`) |
| `--color-primary-soft` / `--color-secondary-container` | `#CAE5E0` | Nền badge/pill active (`light-secondary-container`) |
| `--color-on-secondary-container` | `#223C39` | Chữ trên nền `secondary-container` |
| `--color-tertiary` | `#602E19` | Điểm nhấn terracotta cho streak / đánh dấu xem lại / chờ duyệt |
| `--color-tertiary-container` | `#7C442E` | Nền điểm nhấn terracotta đậm |
| `--color-on-tertiary-container` | `#FFB69B` | Chữ trên nền `tertiary-container` |
| `--color-ink` | `#191C1C` | Chữ chính, tiêu đề (`light-on-surface`) |
| `--color-ink-muted` | `#3F4947` | Chữ phụ, mô tả, metadata (`light-on-surface-variant`, tương phản WCAG AA `> 7:1`) |
| `--color-border-subtle` | `#BEC9C6` | Đường viền card, input, bảng (`light-outline-variant`) |
| `--color-outline-strong` | `#6F7977` | Đường viền nhấn hoặc focus ring phụ (`light-outline`) |
| `--color-error` | `#A30E0E` | Lỗi, cảnh báo khóa, câu trả lời sai (`light-error`) |
| `--color-error-container` | `#FFDAD6` | Nền thông báo lỗi / trạng thái bị khóa |
| `--color-on-error-container` | `#93000A` | Chữ trên nền `error-container` |

---

## 3. Hệ thống Chữ (Typography Scale)

- **Display & Headings:** `Instrument Sans`, sans-serif — cân đối dấu tiếng Việt.
- **Body & Labels:** `Plus Jakarta Sans`, sans-serif — rõ nét trên màn hình di động nhỏ.
- **Mono:** `Red Hat Mono`, monospace — dùng cho bộ đếm, số câu, điểm số, mã lớp/học phần (`.tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Instrument Sans"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Instrument Sans"
    fontSize: 30px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Instrument Sans"
    fontSize: 34px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  headline-lg-mobile:
    fontFamily: "Instrument Sans"
    fontSize: 26px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.35px
  headline-md:
    fontFamily: "Instrument Sans"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.15px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "Red Hat Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.2px
```

---

## 4. Layout, Spacing, Shapes & Motion

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 20px

rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  xl: 12px
  full: 9999px

motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

- **Elevation & Depth:** Mặc định phẳng với viền `1px` (`outline-variant` `#BEC9C6`); chỉ dùng `shadow-xs` / `shadow-sm` trên thẻ hành động trọng tâm và modal; tuyệt đối không dùng `bg-gradient-*` trang trí.
- **Shapes & Pills:** Cards, inputs, và nút thao tác chuẩn dùng bo góc `8px`–`12px` (`md`/`lg`/`xl`); riêng `rounded-full` dùng cho avatar đại diện, nút icon, status badges, thanh tiến độ và cặp nút pill trên màn Đăng nhập (`Đăng nhập bằng Google`, `Cài đặt ứng dụng (PWA)`).
- **Mobile Bento & Metrics Rules:**
  - Thông tin giảng viên và ngưỡng đạt chuẩn / tiến độ trên thẻ Học phần di động (`sv_02`, `sv_04`) tách thành **2 dòng rõ ràng** (`flex flex-col gap-0.5`), tránh ghép nối ký tự `·` gây tràn hoặc gãy dòng chữ đơn lẻ.
  - Khối thông số Kiểm tra tổng hợp (`sv_04`) dùng lưới **2×2 tách rời** (`grid-cols-2 gap-2`) với đệm gọn (`p-2.5`) và dãy phân bố độ khó (`25D · 42TB · 18K`) ở cỡ `11px` mono `whitespace-nowrap` để luôn nằm trọn trên một dòng.
  - Header thẻ có nút thao tác bên phải (`TopicPage`, `CourseSectionsTab`, `TeacherDashboardPage`) luôn dùng `flex items-start justify-between` với `min-w-0 flex-1` bên trái và `shrink-0 whitespace-nowrap` bên phải để giữ cân đối ở `390px`.
- **Accessibility Motion:** Tôn trọng `@media (prefers-reduced-motion: reduce)`, chỉ animate `transform` và `opacity`.

---

## 5. Brand Logo, Lucide Iconography & App Shell

- **Brand Logo:** Sử dụng biểu trưng vector chữ `Q` tròn chính thức ([favicon_tdyquiz.svg](docs/stitch_tdyquiz_uiux_redesign/favicon_tdyquiz.svg) ⟶ [TdyQuizLogo.tsx](src/components/common/TdyQuizLogo.tsx), [public/favicon.svg](public/favicon.svg)). Kích thước chuẩn: `w-9 h-9` trên Mobile Top App Bar, `h-20 w-20 md:h-24 md:w-24` ở tâm màn hình Đăng nhập. Không thay bằng icon trường học/mũ cử nhân chung.
- **Icon System (Lucide Icons):** Toàn hệ thống dùng thống nhất bộ **Lucide Icons** (`lucide-react`, `1em`, `stroke-width: 2`, trạng thái active `stroke-width: 2.25`).
- **Top App Bar (Mobile):** `sticky top-0 z-30 bg-[#F8FAF8] border-b border-[#BEC9C6]/50 px-5 h-16 flex items-center justify-between` — Logo + `TdyQuiz` (kèm badge vai trò `Owner`/`Teacher` khi quản trị) bên trái, avatar chữ cái đầu (`w-10 h-10 rounded-full bg-[#00443E] text-white`) dẫn tới `/account` bên phải. Màn hình con (`/topic/:topicId`, `/attempt/:attemptId`, `/result/:attemptId`) dùng header ngữ cảnh có nút quay lại `ArrowLeft`.
- **Bottom Navigation (Mobile) & Sidebar (Desktop `lg:`):**
  - **Sinh viên (`STUDENT_NAV` — 4 mục độc lập):**
    1. **Tổng quan** (`/student` — `LayoutGrid`)
    2. **Ôn tập** (`/catalog?mode=practice` — `BookOpen`)
    3. **Kiểm tra** (`/catalog?mode=exam` — `ClipboardCheck`)
    4. **Lịch sử** (`/history` — `History`)
  - **Giảng viên / Owner (`TEACHER_NAV` — 5 mục mobile + 1 mục `desktopOnly`):**
    1. **Tổng quan** (`/teacher` — `LayoutGrid`)
    2. **Accept List** (`/teacher/allowlist` — `ShieldCheck`)
    3. **Chờ duyệt** (`/teacher/requests` — `UserCheck`)
    4. **Câu hỏi** (`/teacher/questions` — `HelpCircle`)
    5. **Thiết lập** (`/teacher/setup` — `SlidersHorizontal`)
    6. **Xem khóa học** (`/catalog?mode=practice` — `BookOpen`, `desktopOnly: true`)

---

## 6. Danh mục 48 Màn hình Stitch (`24` Desktop & `24` Mobile) & Ánh xạ Web App

| # | Mã màn hình | Desktop (`1280px`) | Mobile (`390px`) | Route / Thành phần Web App |
|---:|---|---|---|---|
| 1 | `chung_01` — Đăng nhập TdyQuiz | `desktop_chung_01_dang_nhap` | `mobile_chung_01_dang_nhap` | `/login` (`LoginPage.tsx`) |
| 2 | `chung_02` — Đăng ký Lớp SV & Chờ duyệt | `desktop_chung_02_dang_ky_lop_va_cho_duyet` | `mobile_chung_02_dang_ky_lop_va_cho_duyet` | `/pending` (`PendingAccessPage.tsx`) |
| 3 | `chung_03` — Trạng thái Hệ thống & Bảo mật | `desktop_chung_03_trang_thai_he_thong_va_bao_mat` | `mobile_chung_03_trang_thai_he_thong_va_bao_mat` | Owner Bootstrap (`/login`), `OfflineIndicator`, lỗi `403`/`404` |
| 4 | `sv_01` — Tổng quan học tập | `desktop_sv_01_tong_quan` | `mobile_sv_01_tong_quan` | `/student` (`StudentDashboardPage.tsx`) |
| 5 | `sv_02` — Danh mục khóa học | `desktop_sv_02_khoa_hoc` | `mobile_sv_02_khoa_hoc` | `/catalog` (`CatalogPage.tsx`) |
| 6 | `sv_03` — Ôn tập theo bài (`B01–Bxx`) | `desktop_sv_03_on_tap_theo_bai` | `mobile_sv_03_on_tap_theo_bai` | `/catalog?mode=practice` (`CatalogPage.tsx`) |
| 7 | `sv_04` — Kiểm tra tổng hợp (`20` / `30` câu) | `desktop_sv_04_kiem_tra_tong_hop` | `mobile_sv_04_kiem_tra_tong_hop` | `/catalog?mode=exam` (`CatalogPage.tsx`) |
| 8 | `sv_05` — Thiết lập bài làm | `desktop_sv_05_thiet_lap_bai_lam` | `mobile_sv_05_thiet_lap_bai_lam` | `/topic/:topicId` (`TopicPage.tsx`) |
| 9 | `sv_06` — Làm bài trực tiếp | `desktop_sv_06_lam_bai_truc_tiep` | `mobile_sv_06_lam_bai_truc_tiep` | `/attempt/:attemptId` (`AttemptPage.tsx`) |
| 10 | `sv_07` — Bảng câu hỏi & Nộp bài | `desktop_sv_07_bang_cau_hoi_va_nop_bai` | `mobile_sv_07_bang_cau_hoi_va_nop_bai` | `/attempt/:attemptId` (Navigator Grid / Sheet) |
| 11 | `sv_08` — Kết quả & Giải thích (`full_review`) | `desktop_sv_08_ket_qua_va_giai_thich` | `mobile_sv_08_ket_qua_va_giai_thich` | `/result/:attemptId` (`ResultPage.tsx`) |
| 12 | `sv_09` — Kết quả Kiểm tra (`exam_summary_only`) | `desktop_sv_09_ket_qua_chinh_sach_dap_an` | `mobile_sv_09_ket_qua_chinh_sach_dap_an` | `/result/:attemptId` (`ResultPage.tsx`) |
| 13 | `sv_10` — Lịch sử làm bài | `desktop_sv_10_lich_su_lam_bai` | `mobile_sv_10_lich_su_lam_bai` | `/history` (`HistoryPage.tsx`) |
| 14 | `sv_11` — Tài khoản Sinh viên | `desktop_sv_11_tai_khoan` | `mobile_sv_11_tai_khoan` | `/account` (`AccountPage.tsx`) |
| 15 | `gv_01` — Tổng quan quản trị | `desktop_gv_01_tong_quan` | `mobile_gv_01_tong_quan` | `/teacher` (`TeacherDashboardPage.tsx`) |
| 16 | `gv_02` — Quản lý Accept List | `desktop_gv_02_danh_sach_duoc_phep` | `mobile_gv_02_danh_sach_duoc_phep` | `/teacher/allowlist` (`AllowlistPage.tsx`) |
| 17 | `gv_03` — Yêu cầu chờ duyệt (Rỗng) | `desktop_gv_03_sinh_vien_cho_duyet` | `mobile_gv_03_sinh_vien_cho_duyet` | `/teacher/requests` (`AccessRequestsPage.tsx`) |
| 18 | `gv_04` — Phê duyệt yêu cầu truy cập | `desktop_gv_04_phe_duyet_truy_cap` | `mobile_gv_04_phe_duyet_truy_cap` | `/teacher/requests` (`AccessRequestsPage.tsx`) |
| 19 | `gv_05` — Ngân hàng câu hỏi | `desktop_gv_05_ngan_hang_cau_hoi` | `mobile_gv_05_ngan_hang_cau_hoi` | `/teacher/questions` (`QuestionBankPage.tsx`) |
| 20 | `gv_06` — Nhập câu hỏi CSV / JSON | `desktop_gv_06_nhap_cau_hoi_csv_json` | `mobile_gv_06_nhap_cau_hoi_csv_json` | `/teacher/questions` (Bulk Import Modal) |
| 21 | `gv_07` — Thiết lập Lớp SV & UMS | `desktop_gv_07_thiet_lap_he_thong` | `mobile_gv_07_thiet_lap_he_thong` | `/teacher/setup` (`OwnerSetupPage.tsx` + `StudentClassesTab.tsx`) |
| 22 | `gv_08` — Thiết lập Học phần & Bài | `desktop_gv_08_thiet_lap_hoc_phan` | `mobile_gv_08_thiet_lap_hoc_phan` | `/teacher/setup` Tab 2 (`CoursesLessonsTab.tsx`) |
| 23 | `gv_09` — LHP & Phân quyền 3 cấp | `desktop_gv_09_lhp_va_phan_quyen_3_cap` | `mobile_gv_09_lhp_va_phan_quyen_3_cap` | `/teacher/setup` Tab 3 (`CourseSectionsTab.tsx`) |
| 24 | `gv_10` — Tài khoản Giảng viên / Owner | `desktop_gv_10_tai_khoan` | `mobile_gv_10_tai_khoan` | `/account` (`AccountPage.tsx`) |

---

## 7. Phân tách Ngữ nghĩa UI: Ôn tập vs Kiểm tra & Phân quyền hiển thị

- Việc chuyển đổi giữa **Ôn tập** và **Kiểm tra** đi qua **hai mục điều hướng độc lập trên thanh điều hướng chính** (`STUDENT_NAV`: `Ôn tập` `/catalog?mode=practice` và `Kiểm tra` `/catalog?mode=exam`); không đặt thanh chuyển tab `Ôn tập | Kiểm tra` trùng lặp ở đầu vùng nội dung `CatalogPage`.
- **Ôn tập (`/catalog?mode=practice`):** Liệt kê học phần ⟶ bài học (`B01..Bxx`) đã được mở quyền 3 cấp (`CourseAllowed AND SectionAllowed AND EnrollmentAllowed`). Sau khi nộp (`mode = 'practice'`): hiển thị đầy đủ đáp án đúng & giải thích chi tiết (`reviewPolicy: 'full_review'`).
- **Kiểm tra (`/catalog?mode=exam`):** Liệt kê học phần kèm cấu hình **Đề kiểm tra tổng hợp `20` câu hoặc `30` câu** rút từ các bài đã mở khóa. Sau khi nộp (`mode = 'exam'`): hiển thị điểm tổng hợp, phân bố độ khó & đúng/sai nhưng **ẩn đáp án đúng và giải thích** với sinh viên (`reviewPolicy: 'exam_summary_only'`).
- **Sơ đồ Workflow 6 bước (`StudentWorkflowAuditPanel`):** Chỉ hiển thị tại không gian quản trị (`/teacher/setup`) cho vai trò `owner` và `teacher`, thu gọn mặc định trên mobile, không hiển thị trên bất kỳ màn hình sinh viên nào.

---

## 8. Voice, Nội dung & Khả năng tiếp cận (WCAG AA)

- **Giọng điệu & Ngôn từ:** Rõ ràng, chuẩn học thuật, ưu tiên cụm động từ súc tích (`Đăng nhập bằng Google`, `Tạo đề kiểm tra`, `Nộp bài`, `Cài đặt ứng dụng (PWA)`). Sentence case cho tiêu đề, nút và văn bản hướng dẫn; uppercase tracking chỉ dùng cho nhãn phụ/micro-label.
- **Thuật ngữ nhất quán:** Sử dụng đồng bộ `Lớp học` / `Lớp SV` / `Lớp học phần (LHP)`, `Bộ đề` / `Ngân hàng câu hỏi`, `Tài khoản Google được cấp quyền`.
- **Focus & Semantic HTML:** `:focus-visible` (`outline: 2px solid #00443E; outline-offset: 2px`), `<label htmlFor>` đầy đủ, modal dùng chung `ModalDialog` (`role="dialog"`, `aria-modal="true"`, `Escape`).
- **Bảng dữ liệu GFM Markdown:** Bọc trong container `overflow-x-auto` (`touch-pan-x`) để không gây tràn khung di động `360–430px`.
