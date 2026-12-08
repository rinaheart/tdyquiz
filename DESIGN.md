# TdyQuiz Design System (`DESIGN.md`)

Tài liệu đặc tả hệ thống thiết kế (**Design System**) chính thức của **TdyQuiz** (`https://quiz.tdy.io.vn`), đồng bộ trực tiếp từ Stitch project `TdyQuiz UIUX Redesign` (`projects/3918464095229248581`, `14` màn hình gốc) và project bổ sung `TdyQuiz UIUX — Màn hình Bổ sung & Desktop` (`projects/17794335924667815702`, `11` màn hình mới, tổng cộng **25 màn hình**) theo định hướng **Clean · Academic · Professional · Minimal · Mobile-first**.

---

## 1. Triết lý & Nguyên tắc Thiết kế

1. **Academic & Clean:** Ưu tiên độ rõ ràng của nội dung học thuật (câu hỏi trắc nghiệm, bảng số liệu GFM Markdown, giải thích chuyên môn) hơn trang trí.
2. **Minimal & Flat-Crisp:** Dùng đường viền `1px` sắc nét (`#BEC9C6`) và phân tầng bề mặt tinh tế (`#F8FAF8` ⟶ `#FFFFFF` ⟶ `#F2F4F2`) thay vì gradient trang trí hay đổ bóng đậm.
3. **Reduced Radius (Giảm bo cong):**
   - Khung thẻ / Panel / Modal: `rounded-lg` (`8px`–`10px`).
   - Nút bấm / Ô nhập / Nhóm tab / Thẻ phụ: `rounded-md` (`6px`–`8px`).
   - Nhãn mã học phần / Mã bài (`B01`..`Bxx`): `rounded` (`4px`).
   - Tránh `rounded-2xl` / `rounded-3xl` trên card; chỉ dùng `rounded-full` cho avatar đại diện hoặc chấm trạng thái nhỏ.
4. **Mobile-first (`360px`–`430px`):**
   - Mọi màn hình phải hiển thị không tràn khung ngang (`scrollWidth <= clientWidth`) tại `360px`, `390px`, `430px` và Desktop `1280px+`.
   - Lề ngang tối thiểu `20px` trên mobile (`page-margin: 20px`), mở rộng vào container `max-w-5xl` trên desktop.
   - Kích thước chạm tối thiểu `44px`–`48px` cho primary actions trên mobile, chữ ô nhập trên mobile `16px` (`sm:text-sm`) để tránh iOS Safari auto-zoom.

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
| `--color-tertiary` | `#602E19` | Điểm nhấn terracotta cho streak / đánh dấu xem lại |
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

- **Display & Headings (`--font-display`):** `Instrument Sans`, `Plus Jakarta Sans`, sans-serif — cân đối dấu tiếng Việt.
- **Body & UI (`--font-sans`):** `Plus Jakarta Sans`, sans-serif — rõ nét trên màn hình di động nhỏ.
- **Code, Timer, Scores (`--font-mono`):** `Red Hat Mono`, monospace — luôn kèm `.tabular-nums`.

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

- **Elevation:** Mặc định phẳng với viền `1px` (`border-[#BEC9C6]/75`). Chỉ dùng `shadow-xs` cho card chính hoặc modal; tuyệt đối không dùng `bg-gradient-*` trang trí hoặc `shadow-md`/`lg`/`xl`.
- **Accessibility Motion:** Tôn trọng `@media (prefers-reduced-motion: reduce)`, chỉ animate `transform` và `opacity`.

---

## 5. Danh mục 25 Màn hình Stitch & Ánh xạ Web App

### 5.1. Bộ 14 Màn hình Gốc (`projects/3918464095229248581`)

| # | Màn hình Stitch (`docs/stitch_tdyquiz_uiux_redesign/`) | Stitch Screen ID (`node_*`) | Route / Thành phần Web App | Ghi chú đồng bộ |
|---|---|---|---|---|
| 1 | `00_ng_nh_p_tdyquiz` (`Đăng nhập TdyQuiz`) | `node_6197494092437363342` | `/login` (`LoginPage.tsx`) | Google Sign-In + Demo quick login |
| 2 | `01_t_ng_quan` (`01 - Tổng quan`) | `node_1777243752208243416` | `/student` (`StudentDashboardPage.tsx`) | Tổng quan học tập & streak cá nhân |
| 3 | `02_kh_a_h_c` (`02 - Khóa học`) | `node_7937969029098169826` | `/catalog` (`CatalogPage.tsx`) | Danh mục tổng quát ban đầu (được nâng cấp ở `02a` & `02b`) |
| 4 | `03_l_m_b_i` (`03 - Làm bài`) | `node_14765476971531824383` | `/topic/:topicId` (`TopicPage.tsx`) | Cấu hình câu hỏi & ngưỡng đạt |
| 5 | `03b_lam_bai_truc_tiep` (`03b - Làm bài trực tiếp`) | `node_14125479047323476407` | `/attempt/:attemptId` (`AttemptPage.tsx`) | Câu hỏi + thanh tiến độ + đánh dấu terracotta `#602E19` |
| 6 | `03c_bang_cau_hoi_nop_bai` (`03c - Bảng câu hỏi & Nộp bài`) | `node_17026011612309457427` | `/attempt/:attemptId` (Navigator / Sheet) | Thống kê `Đã làm / Chưa làm / Đánh dấu` + callout câu bỏ trống |
| 7 | `03d_ket_qua_giai_thich` (`03d - Kết quả & Giải thích`) | `node_14023848243157892862` | `/result/:attemptId` (`ResultPage.tsx`) | Điểm đạt + strip `Dễ / Trung bình / Khó` + giải thích (`full_review`) |
| 8 | `04_l_ch_s` (`04 - Lịch sử`) | `node_10597449971910885276` | `/history` (`HistoryPage.tsx`) | Lịch sử làm bài phân biệt badge `Ôn tập` / `Kiểm tra` |
| 9 | `05_t_i_kho_n` (`05 - Tài khoản`) | `node_8202870999441276725` | `/account` (`AccountPage.tsx`) | Hồ sơ, streak, thống kê học tập |
| 10 | `owner_01_tong_quan` (`Owner 01 - Tổng quan`) | `node_4101795782512489323` | `/teacher` (`TeacherDashboardPage.tsx`) | Số liệu lớp & điều hướng nhanh quản trị |
| 11 | `owner_02_accept_list` (`Owner 02 - Accept List`) | `node_8983630004754249891` | `/teacher/allowlist` (`AllowlistPage.tsx`) | Quản lý danh sách email được cấp quyền |
| 12 | `owner_03_cho_duyet` (`Owner 03 - Chờ duyệt`) | `node_14288659121784043748` | `/teacher/requests` (`AccessRequestsPage.tsx`) | Trạng thái rỗng ban đầu (được bổ sung list ở `Owner 03b`) |
| 13 | `owner_04_cau_hoi` (`Owner 04 - Câu hỏi`) | `node_3199557349895477728` | `/teacher/questions` (`QuestionBankPage.tsx`) | Ngân hàng câu hỏi & bộ lọc |
| 14 | `owner_05_thiet_lap` (`Owner 05 - Thiết lập`) | `node_3698915847271594873` | `/teacher/setup` (`OwnerSetupPage.tsx`) | Tab 1 (`Lớp SV` & Import UMS) |

### 5.2. Bộ 11 Màn hình Bổ sung & Desktop (`projects/17794335924667815702`)

| # | Màn hình Stitch (`docs/stitch_tdyquiz_uiux_redesign/`) | Device | Stitch Screen ID | Route / Thành phần Web App |
|---|---|---|---|---|
| 15 | `00b_dang_ky_cho_duyet` (`00b - Đăng ký Lớp SV & Trạng thái Chờ duyệt`) | `MOBILE` | `8c20854aec2a449da6dc6af5a86e25c1` | `/pending` (`PendingAccessPage.tsx` — Chọn Lớp SV, Pending, Blocked) |
| 16 | `02a_khoa_hoc_on_tap` (`02a - Khóa học: Ôn tập (B01–Bxx & Khóa 3 cấp)`) | `MOBILE` | `3fdae61e472349e5b25ef73c5214659b` | `/catalog?mode=practice` (`CatalogPage.tsx` — tách Ôn tập + badge khóa) |
| 17 | `02b_kiem_tra_tong_hop` (`02b - Kiểm tra tổng hợp (20 / 30 câu)`) | `MOBILE` | `8f604466b32e43369f0dda51bac0a8c0` | `/catalog?mode=exam` (`CatalogPage.tsx` — chọn 20/30 câu & trạng thái thiếu câu) |
| 18 | `03e_ket_qua_kiem_tra` (`03e - Kết quả Kiểm tra (Chính sách ẩn đáp án)`) | `MOBILE` | `a5603bd26126445b8af9016c83736231` | `/result/:attemptId` (`ResultPage.tsx` — `exam_summary_only`) |
| 19 | `06_trang_thai_he_thong` (`06 - Trạng thái Hệ thống & Bảo mật`) | `MOBILE` | `f64ef99649da4c52a1052c4fc91b35d6` | Owner Bootstrap (`/login`), `OfflineIndicator`, lỗi `403`/`404` |
| 20 | `owner_03b_phe_duyet` (`Owner 03b - Phê duyệt Yêu cầu Truy cập`) | `MOBILE` | `60cf98fe51764035813092d6103f2504` | `/teacher/requests` (`AccessRequestsPage.tsx` — danh sách Pending + chọn Lớp SV) |
| 21 | `owner_04b_nhap_cau_hoi` (`Owner 04b - Nhập Câu hỏi CSV/JSON & Xem trước`) | `MOBILE` | `4c3fdd09cb59424da64e6596460675e2` | `/teacher/questions` (Modal Import + bảng GFM 2×2 + báo lỗi dòng) |
| 22 | `owner_05b_hoc_phan_bai_hoc` (`Owner 05b - Thiết lập: Học phần & Bài học`) | `MOBILE` | `64e23d1c84fb49f9b2e3c3a4c0ba6aa9` | `/teacher/setup` Tab 2 (`CoursesLessonsTab.tsx` — khóa nguyên tử cấp HP) |
| 23 | `owner_05c_lhp_phan_quyen_3_cap` (`Owner 05c - Thiết lập: LHP & Phân quyền 3 cấp`) | `MOBILE` | `9911e71afedd4fc0b9f184f780613384` | `/teacher/setup` Tab 3 (`CourseSectionsTab.tsx` — Section & Enrollment) |
| 24 | `desktop_01_sv_on_tap_kiem_tra` (`Desktop 01 - Sinh viên: Ôn tập & Kiểm tra (1280px)`) | `DESKTOP` | `383c0655040042239d04a350b4a1eaeb` | Desktop `AppShell` + `CatalogPage` (`/catalog?mode=exam`) |
| 25 | `desktop_02_gv_lhp_3_cap` (`Desktop 02 - Giảng viên: LHP & Phân quyền 3 cấp (1280px)`) | `DESKTOP` | `10e4b48e225647c981fc334a1528d1ef` | Desktop `AppShell` + `OwnerSetupPage` (`LHP & SV` + `Legacy` tabs) |

---

## 6. Phân tách Ngữ nghĩa UI: Ôn tập vs Kiểm tra

Menu **Khóa học** của sinh viên tách thành 2 mục con rõ ràng nhưng dùng chung 1 nguồn dữ liệu Học phần & Ngân hàng câu hỏi:

1. **Ôn tập (`/catalog?mode=practice`):**
   - Liệt kê học phần ⟶ bài học (`B01..Bxx`) đã được mở quyền (`CourseAllowed AND SectionAllowed AND EnrollmentAllowed`).
   - Sau khi nộp bài (`mode = 'practice'`): hiển thị **Đáp án đúng + Giải thích chi tiết** (`reviewPolicy: 'full_review'`).
2. **Kiểm tra (`/catalog?mode=exam`):**
   - Liệt kê học phần kèm cấu hình **Đề kiểm tra tổng hợp 20 câu hoặc 30 câu** (chỉ rút từ các bài đã mở khóa, phân bổ cân bằng giữa các bài).
   - Sau khi nộp bài (`mode = 'exam'`): hiển thị điểm tổng hợp, phân bố độ khó `Dễ / Trung bình / Khó` và trạng thái Đúng/Sai/Bỏ trống từng câu nhưng **ẩn đáp án đúng và giải thích** đối với sinh viên (`reviewPolicy: 'exam_summary_only'`). Giảng viên/Owner vẫn có quyền xem đầy đủ.

---

## 7. Voice, Nội dung & Khả năng tiếp cận (WCAG AA)

- **Ngôn ngữ & Giọng điệu:** Rõ ràng, chuẩn học thuật, câu chữ ngắn gọn hướng hành động (`Đăng nhập bằng Google`, `Tạo đề kiểm tra`, `Nộp bài`).
- **Focus & Semantic HTML:** `:focus-visible` (`outline: 2px solid #00443E; outline-offset: 2px`), `<label htmlFor>` đầy đủ, modal dùng chung `ModalDialog` (`role="dialog"`, `aria-modal="true"`, `Escape`).
- **Bảng dữ liệu GFM Markdown:** Bọc trong container `overflow-x-auto` (`touch-pan-x`) để không gây tràn khung di động `360–430px`.
