# CHANGELOG — TdyQuiz

Mọi thay đổi quan trọng của dự án **TdyQuiz** (`https://quiz.tdy.io.vn`) được ghi nhận theo mốc phiên bản `vYYYYMMDD-HHmm` (giờ Việt Nam `UTC+7`), phân loại theo giá trị mang lại cho người dùng và độ an toàn vận hành.

---

## [v20261209-0942] - 2026-12-09 — Báo cáo Tiến độ Ôn tập GV/Owner, RBAC v2 (`0008`–`0009`), Logo Double-Ring & Safe PWA Reload

### ✨ Tính năng mới (Added)
- **Thống kê Tiến độ & Tỷ lệ đúng SV (`TeacherAnalyticsPage.tsx`, `analyticsRepository.ts`, `shared/domain/analytics/`):**
  - Thêm route `/teacher/analytics` và 4 endpoint read-only (`/api/teacher/analytics/{overview,lessons,students,students/:email}`) cho **Giảng viên** (theo LHP được phân công) và **Owner** (toàn hệ thống).
  - Hiển thị chỉ số chính **`%` đúng theo tổng câu** (`SUM(correct_count) / SUM(total_questions) × 100`), điểm cao nhất trung bình, tỷ lệ tham gia, Top bài học cần chú ý, chi tiết từng bài `B01..Bxx` của mỗi SV và xuất báo cáo CSV `UTF-8 with BOM`.
  - Mặc định lọc chế độ **Ôn tập** (`Ôn tập | Kiểm tra | Tất cả`), giao diện responsive tách Card List trên Mobile và bảng có sắp xếp trên Desktop.
- **Phân quyền Lớp học phần, Ngân hàng câu hỏi & Phản hồi câu hỏi (`0008` & `0009`):**
  - Thêm `migrations/0008_section_teachers_and_analytics_indexes.sql` (`section_teachers` + 2 index tổng hợp trên `attempt_results` và `attempts`).
  - Thêm `migrations/0009_section_rbac_v2_and_question_flags.sql` mở rộng `section_teachers` (`section_role` `lead | assistant | viewer`, `expires_at`), tạo bảng `course_bank_permissions` (`contributor | reviewer`) và `question_flags` (quy trình báo lỗi & xử lý câu hỏi).
  - Bổ sung các màn hình quản trị mới từ bản cập nhật AI Studio: `OwnerDashboardPage.tsx`, `SectionHubPage.tsx`, `AuditLogPage.tsx`.

### 🎨 Giao diện & PWA (Changed)
- **Logo & Avatar Tài khoản:** Cập nhật `TdyQuizLogo.tsx`, `public/favicon.svg` và toàn bộ 7 icon PWA tĩnh (`16x16`, `32x32`, `ico`, `apple-touch-icon`, `192`, `512`, `maskable-512`) sang kiểu double-ring `#0B5D56` + `d>` trắng; đổi khung avatar tài khoản (`AppShell.tsx`, `AccountPage.tsx`) sang viền đậm, nền trong suốt, chữ đậm `#00443E`.
- **Safe PWA Chunk Auto-Reload (`src/app/lazyRoute.tsx`, `src/main.tsx`):** Bổ sung `trySafeChunkAutoReload` xử lý `vite:preloadError` & `ChunkLoadError` tự reload tối đa 1 lần trong `60s` ở các trang ngoài `/attempt/*` (tuyệt đối không reload khi SV đang làm bài).
- **Clean Packaging (`..\export-clean-zip.ps1`):** Bổ sung `firebase-applet-config.json` vào danh sách loại trừ khi xuất `.ZIP`.

### 🧪 Kiểm định & Vận hành (Verified)
- `..\migrate-d1.ps1`: Đã áp dụng thành công `0008` & `0009` lên **Production** (`tdyquiz-prod`, kèm backup trước migrate, `https://quiz.tdy.io.vn/api/ready` xác nhận `schema0008: true`, `schema0009: true`) và **Local** (`tdyquiz-local-dev`).
- `npm run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `npm run test:unit`: **147/147 PASS** (`9` suites, gồm `analyticsDomain.test.ts` & `trySafeChunkAutoReload`).
- `npm run test:integration`: **57/57 PASS** (`0` fail, gồm `teacherAnalyticsAndSectionRbac.test.ts` & `ADR-002 RBAC v2`).
- `npm run build:demo`: **PASS** (sinh `dist/sw.js` `55` entries).

---

## [v20261208-1315] - 2026-12-08 — Harden Security Run-2, Tái cấu trúc Phase 1A–1D, Đồng bộ 48 Màn hình Stitch & Tổng duyệt UI/UX (`P0`–`P3`)

### 🔒 Bảo mật & Tái cấu trúc Kiến trúc (Security & Phase 1A–1D)
- **Tách biến môi trường Firebase (`src/services/production/firebaseClient.ts`):** Chuyển sang đọc cấu hình runtime từ `import.meta.env.VITE_FIREBASE_*` và loại bỏ static import `firebase-applet-config.json`.
- **Khắc phục `/security-audit` Run-2:** Siết phân quyền và ranh giới import/amplify trong `academicHierarchyRepository.ts`, `questionBankRepository.ts`, `questionImportService.ts`, `businessRoutes.ts`, `businessRepositoryShared.ts` và `vite.config.ts`; bổ sung kiểm thử hồi quy D1 tại `tests/integration/securityHardeningRegression.test.ts`.
- **Hoàn tất Tái cấu trúc Phase 1 (`1A` ⟶ `1D`):**
  - `1A`: Tách biệt `tests/unit/` và `tests/integration/` (`package.json`: `test:unit`, `test:integration`, `test`, `test:all`).
  - `1B`: Trích xuất domain dùng chung sang `shared/` (`shared/domain/quiz/index.ts`), kiểm soát biên module qua `tests/unit/layerBoundaries.test.ts`.
  - `1C`: Áp dụng Route Code Splitting (`src/app/lazyRoute.tsx`: `lazyNamed`, `RouteLoadingFallback`, `RouteChunkErrorBoundary`) kèm `tests/unit/routeCodeSplitting.test.ts`.
  - `1D`: Di dời toàn bộ tài liệu thiết kế vào `docs/stitch_tdyquiz_uiux_redesign/`, mở rộng đủ **`48` màn hình tham chiếu Stitch** (`24` Desktop `1280px` + `24` Mobile `390px` + `tdyquiz_design_system.md` + `favicon_tdyquiz.svg`), đồng bộ hoàn chỉnh [DESIGN.md](DESIGN.md).

### 🎨 Đồng bộ UI/UX Stitch, Tiếp cận (`axe-core`) & An toàn Thao tác
- **Chuẩn hóa điều hướng & luồng sử dụng:**
  - Giới hạn `StudentWorkflowAuditPanel` chỉ hiển thị cho `owner` và `teacher`, ẩn khỏi màn hình sinh viên (`PendingAccessPage.tsx`, `StudentDashboardPage.tsx`) và thu gọn mặc định trên mobile.
  - Bỏ thanh chuyển chế độ `Ôn tập | Kiểm tra` trùng lặp trong `CatalogPage.tsx`; kiểm định luồng 4 tab sinh viên độc lập qua `tests/unit/studentNavigation.test.ts`.
  - Đồng bộ `LoginPage.tsx` theo `mobile_chung_01` / `desktop_chung_01` và bổ sung checkbox xác nhận khởi tạo Owner (`#owner-confirm-checkbox`) theo `chung_03`.
  - Tách 2 dòng thông tin giảng viên / tiến độ / ngưỡng đạt chuẩn và lưới thông số `2×2` trên `CatalogPage.tsx` (`sv_02`, `sv_04`); cân chỉnh khoảng đệm 390px cho `AccessRequestsPage.tsx`, `StateViews.tsx`, `TeacherDashboardPage.tsx`, `TopicPage.tsx`.
- **Sửa lỗi Tổng duyệt UI (`impeccable` + `web-design-guidelines` + `axe-core v4.14.1`):**
  - Bổ sung `ConfirmDialog` xác nhận cho 5 thao tác xóa trực tiếp ở `StudentClassesTab.tsx`, `CourseSectionsTab.tsx` và `QuestionBankPage.tsx`.
  - Bổ sung giao diện thẻ mobile (`md:hidden`, lưới 4 cột chip `min-h-[40px]`) cho `CourseSectionsTab.tsx` theo Stitch `mobile_gv_09`; thêm phân trang `PaginationControls` (`20` mục/trang) cho `AllowlistPage.tsx`, `HistoryPage.tsx`, `StudentClassesTab.tsx` và `CourseSectionsTab.tsx`.
  - Nâng toàn bộ nút chạm `< 24px` (`CoursesLessonsTab.tsx`, `TeacherDashboardPage.tsx`, `OwnerSetupPage.tsx`) đạt WCAG 2.2 SC 2.5.8; nâng nhãn bottom nav 5 tab mobile GV lên `11px` (`AppShell.tsx`); ẩn 2 tab `(Legacy)` mặc định ở `OwnerSetupPage.tsx` sau nút mở rộng.
  - Thêm focus trap, `aria-describedby` và `overscroll-contain` cho `ConfirmDialog.tsx`, `ModalDialog.tsx` và bottom sheet mobile của `AttemptPage.tsx`; bổ sung đồng hồ đếm thời gian `MM:SS` và giữ đúng 1 `<h1>` duy nhất trong DOM trên `AttemptPage.tsx`.
  - Nâng tương phản placeholder toàn cục lên `#525E5C`, thêm `scroll-padding-bottom: 6rem` (`src/index.css`), bổ sung đếm hàng đợi offline + nút `"Thử đồng bộ lại"` (`OfflineIndicator.tsx`, `autosaveQueue.ts`), và chuẩn hóa `transition-[width]`, `aria-hidden="true"`, dấu `…`.

### 🧪 Kiểm định (Verified)
- `npm run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `npm run test:unit`: **134/134 PASS** (`9` suites, `0` fail, `0` skipped).
- `npm run test:integration`: **55/55 PASS** (`0` fail, `0` skipped, gồm D1 Security Hardening Run-2).
- `npm run build:production` + `npm run verify:bundle:production`: **PASS** (`violations: []`, `0` source maps, `_headers` hợp lệ).
- `axe-core v4.14.1` + `impeccable detect` Live DOM (`390×844` & `1280×800`, `45` lượt quét + LHP có SV + `5` dialog): **0 vi phạm WCAG**, **0 touch target `< 24×24px`**, **0 tràn ngang**, **0 `low-contrast`**, **0 `undersized-ui-text`**.

---

## [v20261207-2345] - 2026-12-07 — Hoàn thiện Bộ 25 Màn hình Stitch, Chuẩn hóa Tài liệu & Lộ trình Tái cấu trúc

### ✨ Tính năng mới (Added)
- **Mở rộng Stitch Companion Project (`17794335924667815702`):** Đồng bộ bổ sung `11` màn hình Mobile & Desktop (`00b`, `00c`, `01m`, `02m`, `03b-m`, `04m`, `05m`, `Owner 01b`, `Owner 03b`, `Owner 04b`, `Owner 05b`), nâng kho lưu trữ mẫu HTML tại `stitch_tdyquiz_uiux_redesign/` lên đủ **`25` màn hình**.
- **Đề xuất Lộ trình Tái cấu trúc Codebase (4 Phase):** Chẩn đoán 15 tệp đơn khối `> 1.000` dòng, phần trùng lặp `lessonParser`, trộn test unit/integration và bundle production `> 500 kB`, từ đó lập phương án chuyển đổi sang cấu trúc Feature-Sliced + `shared/` an toàn không đổi schema D1.

### 🎨 Cải tiến & Tài liệu (Changed)
- **Viết lại toàn diện tài liệu dự án:**
  - `README.md`: Chuẩn hóa tổng quan, stack kỹ thuật, tính năng Sinh viên/Giảng viên, bảng QA Status, đầy đủ danh sách `package.json` scripts, Demo accounts, Stitch Design System 25 màn hình và chỉ mục tài liệu `docs/`.
  - `CHANGELOG.md`: Chuẩn hóa định dạng release notes thân thiện, giữ nguyên toàn bộ mốc lịch sử từ Phase A ⟶ `v20261207-2345`.
  - `HANDOFF.md`: Cập nhật tại vị trí mới trong `tdyquiz/HANDOFF.md`, tổng hợp đầy đủ `14` mốc đã hoàn thành, ma trận kiểm tra xanh mới nhất và danh sách việc bàn giao tiếp theo.

### 🧪 Kiểm định (Verified)
- `bun run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `bun x tsx --test tests/unit/repoStructureAndBarrel.test.ts`: **2/2 PASS** (xác minh 100% liên kết `docs/...` trong `README.md` hợp lệ).

---

## [v20261207-2337] - 2026-12-07 — Đồng bộ 100% Bảng màu & Chi tiết 25 Màn hình Stitch

### 🎨 Cải tiến & UI/UX (Changed)
- **Chuẩn hóa 100% bảng màu chính thức Stitch (`DESIGN.md`):**
  - Quy chuẩn toàn bộ mã màu Amber/Red/Gray Tailwind cũ (`#B45309`, `#92400E`, `#78350F`, `#FFFBEB`, `#FEF3C7`, `#FDE68A`, `#FCD34D`, `#F59E0B`, `#991B1B`, `#B91C1C`, `#FEF2F2`, `#FEE2E2`, `#F5C6C6`, `#4B5563`, `#94A3B8`, `#F3F4F6`) sang token chính thức Stitch (`#602E19`, `#7C442E`, `#FFF3EE`, `#A30E0E`, `#93000A`, `#FFDAD6`, `#3F4947`, `#6F7977`, `#F2F4F2`) trên toàn bộ `16` tệp `src/**/*.tsx` (giữ nguyên 4 màu logo Google trong `LoginPage.tsx`).
- **Hoàn thiện 3 chi tiết UI từ bộ 11 màn hình Stitch mới:**
  - `src/pages/PendingAccessPage.tsx` (`00b`): Thêm pill email xác thực nền `#CAE5E0` / chữ `#00443E` (`Red Hat Mono`) và viền Terracotta `#602E19` cho thẻ Pending.
  - `src/pages/teacher/QuestionBankPage.tsx` (`Owner 04b`): Thêm stepper 2 bước `1. Chọn tệp & Kiểm lỗi ⟶ 2. Xác nhận ghi dữ liệu (chunk 40 câu/lượt)` trong hộp thoại nhập CSV/JSON.
  - `src/pages/teacher/AccessRequestsPage.tsx` (`Owner 03b`): Thêm ghi chú đồng bộ *"Khi phê duyệt, sinh viên tự động được thêm vào danh sách Lớp SV liên kết."* trên thẻ yêu cầu Pending.

### 🧪 Kiểm định (Verified)
- Quét bảng màu `src/**/*.tsx` so với `DESIGN.md`: **`0`** mã màu ngoài hệ Stitch (`REMAINING_NON_STITCH_FILES: 0`, trừ 4 màu SVG logo Google).
- `bun run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `axe-core` + `/frontend-design` Live DOM Audit (`1280×800` & `360×800`, **41 lượt quét**): **0 vi phạm `axe-core`**, **0 lỗi cấu trúc / tràn ngang / touch target**.
- `bun run build:production` + `bun run verify:bundle:production`: **PASS** (`violations: []`, `sourceMapFilesCount: 0`).
- `bun x tsx --test tests/unit/repoStructureAndBarrel.test.ts`: **2/2 PASS**.

---

## [v20261207-2329] - 2026-12-07 — Kiểm định & Chuẩn hóa WCAG (`axe-core`) và `/frontend-design`

### 🔒 Tiếp cận & Sửa lỗi UI (Changed & Fixed)
- **Khắc phục 100% vi phạm `axe-core` & tinh chỉnh cấu trúc `/frontend-design`:**
  - `src/pages/teacher/hierarchy/StudentClassesTab.tsx`: Bổ sung `aria-label` và chuyển `#roster-csv-file-input` sang `className="hidden"` (xử lý lỗi `Critical` thiếu nhãn + vùng chạm `1×1px`).
  - `src/pages/teacher/QuestionBankPage.tsx`: Bổ sung `aria-label` cho `<input type="file">`.
  - `src/pages/student/AttemptPage.tsx`: Chuẩn hóa `<h1>` hiển thị trên mobile top bar (`page-has-heading-one`), sửa tên tiếp cận nút `Mở danh sách câu hỏi` (`<span className="sr-only">`) và nút `Câu tiếp` (`aria-label="Câu tiếp theo"`) để đạt chuẩn `label-content-name-mismatch` (WCAG 2.5.3), đồng thời thay toàn bộ màu legacy (`#5A6B68`/`#F6F8F7`/`#172422`/`#EBF0EE`) sang token Stitch (`#3F4947`/`#F2F4F2`/`#191C1C`/`#ECEEED`).
  - `src/pages/student/AccountPage.tsx`: Hiển thị tiêu đề `<h1>` rõ ràng trên cả mobile & desktop (`page-has-heading-one`).
  - `src/pages/NotFoundPage.tsx` & `src/app/router.tsx` (`UnauthorizedView`): Dùng landmark `<main>` chuẩn hóa cho màn hình 404 và 403 (`landmark-one-main`, `region`).
  - `src/pages/teacher/OwnerSetupPage.tsx`: Đồng bộ bán kính tab `rounded-md` khớp `DESIGN.md`.

### 🧪 Kiểm định (Verified)
- `bun run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `axe-core` + `/frontend-design` Live DOM Audit (Desktop `1280×800` + Mobile `360×800`, **41 lượt quét** trên toàn bộ route SV/GV + 4 tabs Setup + Mobile Sheet + 404): **0 vi phạm `axe-core`**, **0 lỗi cấu trúc** (`h1 = 1`, không nhảy cóc heading, `0` tràn ngang, `0` touch target `< 24px`).
- `bun run build:production` + `bun run verify:bundle:production`: **PASS** (`violations: []`, `0` source maps).
- `bun x tsx --test tests/unit/repoStructureAndBarrel.test.ts`: **2/2 PASS**.

---

## [v20261207-2128] - 2026-12-07 — Kết nối Stitch MCP, Đồng bộ 14 Màn hình & Token Chính thức

### ✨ Tính năng mới (Added)
- **Kho lưu trữ đầy đủ 14 màn hình Stitch (`stitch_tdyquiz_uiux_redesign/`):** Tải về qua Stitch MCP (`projects/3918464095229248581`) bổ sung 8 màn hình mới: `03b_lam_bai_truc_tiep`, `03c_bang_cau_hoi_nop_bai`, `03d_ket_qua_giai_thich`, `owner_01_tong_quan`, `owner_02_accept_list`, `owner_03_cho_duyet`, `owner_04_cau_hoi`, `owner_05_thiet_lap`.

### 🎨 Cải tiến & UI/UX (Changed)
- **Đồng bộ Token & Quy tắc chính thức từ Stitch `TdyQuiz Design System`:**
  - Cập nhật `DESIGN.md` và `src/index.css` với đầy đủ light/dark tokens chính thức (`--color-error: #A30E0E`, `--color-secondary: #4A635F`, `--color-tertiary: #602E19`, `--color-surface-high: #E6E9E7`, `--color-surface-highest: #E0E3E1`, `--color-surface-variant: #DAE5E2`), typography scale (`display-lg`..`mono-md`), bảng ánh xạ 14 màn hình và quy tắc `@media (prefers-reduced-motion: reduce)`.
  - Chuẩn hóa màu lỗi `#BA1A1A` ⟶ `#A30E0E` đồng bộ trên `21` tệp `src/**/*.tsx`.
- **Cải tiến UX từ Stitch `03c` & `03d` (bảo toàn 100% logic & review policy):**
  - `src/pages/student/ResultPage.tsx`: Thêm dải thống kê 3 cột theo độ khó `Dễ / Trung bình / Khó` (`data-testid="result-difficulty-breakdown"`), an toàn cho cả `practice` và `exam_summary_only`.
  - `src/pages/student/AttemptPage.tsx`: Đồng bộ màu đánh dấu xem lại `#602E19` (terracotta) và thêm callout liệt kê danh sách câu bỏ trống (`data-testid="unanswered-callout"`) ở Desktop sidebar, Mobile bottom sheet và ConfirmDialog nộp bài.
  - `src/pages/teacher/hierarchy/CourseSectionsTab.tsx`: Dọn 5 dòng thẻ đóng thừa ở cuối tệp.

### 🧪 Kiểm định (Verified)
- `bun run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `bun x tsx --test tests/unit/repoStructureAndBarrel.test.ts`: **2/2 PASS**.
- `bun x tsx --test src/utils/*.test.ts`: **22/22 PASS** (`9` suites, `619.81ms`).
- `bun run build:demo` & Playwright Desktop (`1280×800`) + Mobile (`360×800`): **PASS** (`0` console/page errors, `0` tràn ngang, xác nhận `unanswered-callout`, `result-difficulty-breakdown`, và `exam-review-policy-banner`).
- `bun run build:production` + `bun run verify:bundle:production`: **PASS** (`violations: []`, `sourceMapFilesCount: 0`).
- Kiểm tra rò rỉ khóa bí mật trong repo: **0** lần xuất hiện (`SECRET_HITS: 0`).

---

## [v20261207-2010] - 2026-12-07 — Audit Kiến trúc 3 Cấp, Thi Tổng hợp Exam Policy, `DESIGN.md` & Chuẩn hóa UI/UX

### ✨ Tính năng mới (Added)
- **Design System & Báo cáo Audit kiến trúc:**
  - Tạo `DESIGN.md` trích xuất từ Stitch Design System (`#F8FAF8`/`#FFFFFF`/`#00443E`, font `Instrument Sans` + `Plus Jakarta Sans` + `Red Hat Mono`, phẳng chuẩn học thuật Mobile-first).
  - Tạo báo cáo `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` (8 mục đầy đủ: kiến trúc hiện trạng, bảng Existing/Missing/Conflict/Risk, lỗ hổng P0/P1/P2 đã vá, thay đổi schema/API/UI, an toàn migration, kết quả 18 kịch bản + Desktop/Mobile UI, và đánh giá Go-Live readiness).
- **Hàm kiểm soát & Bộ kiểm thử hồi quy mới:**
  - Thêm `evaluateThreeLevelTopicAccess` và `generateCourseExamBlueprint` trong `src/utils/quiz.ts`, cùng `applyAttemptResultReviewPolicy` trong `src/utils/scoring.ts`.
  - Thêm `tests/unit/architectureAuditRegression.test.ts` (Miniflare D1) kiểm thử trọn vẹn 18 tình huống nghiệp vụ, phân quyền 3 cấp, thi tổng hợp và tranh chấp đồng thời; bổ sung test trong `src/utils/quizConfig.test.ts`.

### 🔒 Bảo mật, Kiến trúc & UI/UX (Changed & Fixed)
- **Phân quyền bài học 3 cấp & RBAC nguyên tử:**
  - Chuẩn hóa `Access = CourseAllowed AND SectionAllowed AND EnrollmentAllowed` tại `worker/repositories/businessRepositoryShared.ts` và `src/services/mock/mockDataService.ts` (chặn cấp Enrollment vượt khóa cấp Course/Section).
  - Chuyển khóa bài cấp Học phần sang khóa nguyên tử `lesson_access:course_topic:<courseId>:<topicId>` trong `system_settings` (vẫn đọc tương thích ngược khóa cũ `lesson_access:course:<courseId>`).
  - Bổ sung `assertTeacherCourseManagePermission` trong `worker/repositories/academicHierarchyRepository.ts`.
  - Đồng bộ 1 chiều `approveAccessRequestRecord` (`UPSERT` vào `student_class_members`) và kiểm tra trạng thái `blocked` của `student_class_members` trong `createStudentAccessRequest` (`worker/repositories/classAccessRepository.ts`).
- **Đề kiểm tra tổng hợp (`mode = 'exam'`) & Phân tách chế độ Ôn tập / Kiểm tra:**
  - `POST /api/attempts/start-course-exam` sử dụng `mode = 'exam'`, phân bổ câu hỏi cân bằng cross-lesson (20/30 câu), đóng băng snapshot + `questionVersion`, chặn giữa chừng bài `practice` bị thu hồi quyền và áp dụng `reviewPolicy = 'exam_summary_only'` cho sinh viên sau khi nộp đề kiểm tra.
  - Tách điều hướng sinh viên (`AppShell.tsx`, `router.tsx`) thành **Ôn tập** (`/catalog?mode=practice`) và **Kiểm tra** (`/catalog?mode=exam`); hiển thị `exam-review-policy-banner` trên `ResultPage.tsx`; vô hiệu hóa toggle Enrollment bị khóa cấp trên tại `CourseSectionsTab.tsx`; gắn nhãn `(Legacy)` cho 2 tab cũ tại `OwnerSetupPage.tsx`; bỏ toàn bộ gradient/shadow nặng và `rounded-xl+` trên toàn bộ UI.

### 🧪 Kiểm định (Verified)
- `bun run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `bun run test`: **151/151 PASS** (`191288.25ms`, gồm 18 kịch bản `architectureAuditRegression.test.ts`).
- `bun x tsx --test src/utils/*.test.ts`: **22/22 PASS** (`9` suites, `370.02ms`).
- `bun run restore:drill:local`: **PASS** (`27` bảng, `7` triggers, `0` vi phạm khóa ngoại).
- `bun run verify:config` & `verify:staging:config` & `verify:audit`: **PASS** (`0` import Firestore/gRPC).
- `bun run build:demo` & `bun run build:production` + `verify:bundle:production`: **PASS** (`violations: []`, `sourceMapFilesCount: 0`).
- Playwright Chromium Desktop (`1280×800`) & Mobile (`360×800`, `390×844`, `430×932`) trên Demo build: **PASS** (`0` lỗi console/page, `0` tràn ngang trên 11–13 màn hình, xác minh luồng **Ôn tập** vs **Kiểm tra** & `exam-review-policy-banner`).

---

## [v20261207-1932] - 2026-12-07 — Stitch UI/UX Redesign, Trang Tài khoản, Thi tổng hợp Học phần & Khóa/Mở bài học

### ✨ Tính năng mới (Added)
- **Giao diện Stitch UI/UX Redesign & Trang Tài khoản mới (`/account`):**
  - Thêm `src/pages/student/AccountPage.tsx`, `src/utils/accountMetrics.ts` (`getVietnameseAvatarInitial`, `calculateStudyStreakDays`, `computeAccountLearningSummary`) và `src/utils/accountMetrics.test.ts`.
  - Thêm `src/components/common/PaginationBar.tsx`, `src/utils/pagination.ts` (`paginateItems`, `buildPageNumbers`, `normalizePageSize`) và `src/utils/pagination.test.ts`.
  - Thêm `src/components/common/StudentWorkflowAuditPanel.tsx` và `src/utils/quizConfig.test.ts` (`resolveFeasibleQuizConfig`).
  - Lưu trữ bộ mẫu HTML tham chiếu thiết kế tại `stitch_tdyquiz_uiux_redesign/` (`00`–`05`).
- **Thi tổng hợp cấp Học phần & Kiểm soát khóa/mở bài học (không thêm D1 migration):**
  - Thêm endpoint `POST /api/attempts/start-course-exam` (`startCourseExamAttempt`) để tạo bài thi tổng hợp theo học phần (`20`/`30` câu).
  - Thêm endpoint `PATCH /api/teacher/courses/:courseId/lessons/:topicId/lock` (`updateCourseLessonLockRecord`) và hỗ trợ `unlockedTopicIds` khi cập nhật trạng thái ghi danh lớp học phần (`PATCH /api/teacher/sections/:sectionId/enrollments/:enrollmentId`), lưu trạng thái qua bảng `system_settings` hiện có (`lesson_access:*` trong `businessRepositoryShared.ts`).

### 🎨 Cải tiến (Changed)
- **Đồng bộ Design System mới (`index.html`, `src/index.css`, `src/app/router.tsx`):**
  - Cập nhật theme `#00443E` / nền `#F8FAF8` và bộ font `Plus Jakarta Sans` + `Red Hat Mono` xuyên suốt `AppShell.tsx`, các component dùng chung (`ConfirmDialog`, `ModalDialog`, `PWAInstallButton`, `StateViews`, `TdyQuizLogo`), các trang sinh viên (`StudentDashboardPage`, `CatalogPage`, `TopicPage`, `AttemptPage`, `ResultPage`, `HistoryPage`, `AccountPage`) và giảng viên (`OwnerSetupPage`, `QuestionBankPage`, `CourseSectionsTab`, `CoursesLessonsTab`).
  - Cập nhật `src/types/domain.ts`, `src/utils/quiz.ts`, `src/services/interfaces/dataService.ts`, `src/services/mock/mockDataService.ts`, `src/services/production/apiDataService.ts`, `src/data/seed/{courses,questions}.ts`, cùng `worker/repositories/{academicHierarchyRepository,attemptRepository,questionBankRepository,businessRepository}.ts` và `tests/unit/academicHierarchy.test.ts`.

### 🧪 Kiểm định (Verified)
- `bun run lint` (`tsc --noEmit`): **PASS** (`0` lỗi).
- `bun run test` (`tsx --test tests/unit/*.test.ts`): **150/150 PASS** (`0` fail, `0` skip).
- `bun x tsx --test src/utils/*.test.ts`: **19/19 PASS** (`7` suites, `0` fail, `0` skip).
- `bun run verify:config`, `bun run verify:staging:config`, `bun run verify:audit`: **PASS** (`0` Firestore/gRPC imports).
- `bun run build:demo` (`1740` modules, sinh `dist/sw.js` & `dist/manifest.webmanifest`) và `bun run build:production` (`1734` modules) + `bun run verify:bundle:production` (`violations: []`, `0` source maps): **PASS**.

---

## [v20261207-0828] - 2026-12-07 — PWA, Roster CSV/TSV Import (`0007`), Tái cấu trúc Repository & Công cụ D1 Migration

### ✨ Tính năng mới (Added)
- **Migration `0007` & Nhập danh sách sinh viên chuẩn UMS (`migrations/0007_student_roster_import_sync.sql`):**
  - Thêm cột `last_name` (Họ + chữ lót) và `first_name` (Tên) xuyên suốt `app_users`, `email_allowlist`, `access_requests`, `student_class_members`, `section_enrollments`; thêm `student_classes.linked_class_id` ánh xạ về `classes(id)` và cho phép trạng thái `pending` trong `student_class_members`.
  - Hỗ trợ nhập TSV/CSV 4–5 cột từ UMS trong `StudentClassesTab.tsx`, `academicHierarchyRepository.ts` và `mockDataService.ts`, tự động tách Họ/Tên và đồng bộ Accept List + quyền truy cập.
- **PWA, Logo & Bộ Icon (`vite-plugin-pwa@2.0.0`):**
  - Tích hợp `vite-plugin-pwa` (Workbox `generateSW`, `vite.config.ts`), thêm `PWAInstallButton.tsx`, `OfflineIndicator.tsx`, `usePWAInstall.ts` và `tests/unit/pwaIntegration.test.ts`.
  - Bổ sung `src/components/common/TdyQuizLogo.tsx`, `public/favicon.svg`, `public/favicon-{16x16,32x32}.png`, `public/favicon.ico`, `public/apple-touch-icon.png`, và `public/icons/icon-{192,512,maskable-512}.png`.
- **Tài liệu & Công cụ vận hành:**
  - Thêm `docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md` (chiến lược D1 migration forward-only `0001`–`0007` ⟶ `0008+`).
  - Tạo script `migrate-d1.ps1` ở thư mục cha (`rinaheart-tdyquiz/`) tự động kiểm tra pending migrations, export backup đầy đủ schema + data vào `backups/` trước khi migrate remote, apply và xác minh `PRAGMA foreign_key_check` / số bảng & trigger.

### 🎨 Cải tiến & Dọn dẹp (Changed & Cleanup)
- **Tái cấu trúc Repository & Cô lập Production Bundle:**
  - Tách `worker/repositories/businessRepository.ts` thành các module miền (`academicHierarchyRepository.ts`, `attemptRepository.ts`, `classAccessRepository.ts`, `questionBankRepository.ts`, `businessRepositoryShared.ts`); chuyển `worker/auth/authSession.ts`, phân nhóm `docs/{architecture,archive,go-live,runbooks,templates}/` và `src/pages/student/`, kèm test kiểm định cấu trúc `tests/unit/repoStructureAndBarrel.test.ts`.
  - Bổ sung `'__TDYQUIZ_PROD_BUILD__': JSON.stringify(isProductionMode)` trong `vite.config.ts` và tách `createProductionServices()` trong `src/services/serviceFactory.ts` để loại bỏ hoàn toàn stub mock khỏi production bundle (`verify:bundle:production`).
- **Đóng gói sạch & Quy ước `tdyquiz_update.zip`:**
  - Thêm `dev-dist/` vào `.gitignore` và `$excludedDirNames` của `export-clean-zip.ps1`; `export-clean-zip.ps1` đóng gói sạch chuẩn UTF-8.
  - Bổ sung quy ước chỉ giải nén `tdyquiz_update.zip` khi người dùng yêu cầu vào `README.md`.

### 🧪 Kiểm định (Verified)
- `bun run lint` (`tsc --noEmit`), `bun run verify:config`, `bun run verify:audit` (`0` Firestore/gRPC) và `bun run test` (**149/149 PASS**, `0` fail, `0` skip).

---

## [v20261206-2233] - 2026-12-06 — Kiến trúc Học vụ 4 Tầng, Kiểm toán UI/UX (`axe-core`) & Đóng gói Clean Release

### ✨ Tính năng mới (Added)
- **Kiến trúc quản lý học vụ 4 tầng (`Lớp SV ⟶ Học phần & Bài học B01..Bxx ⟶ Lớp học phần ⟶ Ngân hàng câu hỏi`):**
  - Thêm migration `migrations/0006_academic_hierarchy_v2.sql` (bảo toàn 100% `0001..0005`): tạo `student_classes`, `student_class_members`, `course_lessons` (tự đồng bộ 1-1 với `backing_topic_id`), `course_sections`, `section_enrollments`, thêm `courses.planned_lesson_count`, và mở rộng `questions` (`course_id`, `lesson_id`, `tags`, `UNIQUE(course_id, external_code)`).
  - Bổ sung parser `src/utils/lessonParser.ts` và `worker/utils/lessonParser.ts` hỗ trợ chuẩn cú pháp `B01 - Tên bài` (`B01..Bxx`) cùng bulk paste `Mã SV, Họ tên, Email`.
  - Bổ sung repository & API (`worker/repositories/academicHierarchyRepository.ts`, `worker/api/businessRoutes.ts`) quản lý Lớp SV, đồng bộ danh sách bài học, gán cả lớp hoặc chia nhóm con vào Lớp học phần, và cô lập quyền truy cập học phần của sinh viên theo `section_enrollments (active) ⟶ course_sections (active) ⟶ courses` (`worker/auth/d1AccountStateReader.ts`).
  - Bổ sung 3 tab quản trị mới (`StudentClassesTab.tsx`, `CoursesLessonsTab.tsx`, `CourseSectionsTab.tsx`) trong `OwnerSetupPage.tsx`, đồng bộ hợp đồng dữ liệu Demo Mode (`mockDataService.ts`, `mockStore.ts`) và Production Mode (`apiDataService.ts`).
  - Hỗ trợ import JSON 11 cột chuẩn (`topic` `B01`..`B08`, `tags` phân tách `;`) đối chiếu atomic `course_lessons` theo `courseId` trong `worker/services/questionImportService.ts` và `QuestionBankPage.tsx`.
  - Thêm bộ kiểm thử `tests/unit/academicHierarchy.test.ts` (nâng tổng bộ test lên **141/141 PASS**).
- **Component & Script mới:**
  - Tạo shared modal `src/components/common/ModalDialog.tsx` chuẩn `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, hỗ trợ đóng bằng `Escape` và khóa/khôi phục focus.
  - Tạo script `export-clean-zip.ps1` ở thư mục cha để xuất file `tdyquiz-yyyyMMdd-HHmm.zip` sạch (loại bỏ `node_modules/`, `dist/`, `.wrangler/`, `wrangler.production.jsonc`, `.env*`, khóa bí mật) dùng đường dẫn `/` chuẩn UTF-8.

### 🎨 Cải tiến & Tiếp cận (`axe-core` + `/frontend-design`)
- Chuẩn hóa quy tắc `:focus-visible` mặc định trong `src/index.css` và bổ sung `focus:ring-2` cho các trường nhập liệu/bộ lọc.
- Gắn đầy đủ `htmlFor` + `id` và `aria-label` cho toàn bộ `<input>`, `<select>`, `<textarea>` trong `QuestionBankPage.tsx`, `OwnerSetupPage.tsx`, `StudentClassesTab.tsx`, `CoursesLessonsTab.tsx`, `CourseSectionsTab.tsx`.
- Thay thế các modal inline trong `QuestionBankPage.tsx`, `AllowlistPage.tsx`, `OwnerSetupPage.tsx` và `CourseSectionsTab.tsx` bằng `<ModalDialog>`; bổ sung phím `Escape` đóng mobile drawer tại `AttemptPage.tsx`.
- Khắc phục tràn khung ngang trên Mobile (`390×844`) tại `/teacher/setup` (`grid-cols-1`, `min-w-0`), đồng bộ thứ tự heading (`<h2>`/`<h3>`) trong 3 tab `hierarchy/`.
- Nâng độ tương phản placeholder & icon tìm kiếm từ `#8A9996` (`2.97:1`) lên `#5A6B68` (`5.62:1` trên `#FFFFFF`) tại `LoginPage.tsx`, `CatalogPage.tsx`, `QuestionBankPage.tsx`.
- Cải thiện landmarks & điều hướng bàn phím: thêm `<main>` và chuẩn hóa cấp heading (`<p>` brand ⟶ `<h1>` tiêu đề ⟶ `<h2>` các bước) ở `LoginPage.tsx`; thêm `aria-label` phân biệt cho `<aside>` ở `AppShell.tsx` và `AttemptPage.tsx`; hỗ trợ `ArrowLeft`/`ArrowRight` cho `role="tablist"` ở `OwnerSetupPage.tsx`; tăng vùng chạm tối thiểu `min-h-[28px]` cho các action link đơn lẻ ở `StudentDashboardPage.tsx`, `CatalogPage.tsx`, `HistoryPage.tsx`.

### 🧪 Kiểm định (Verified)
- `axe-core` qua Playwright trên **29 lượt quét** (Desktop `1280×800`, Mobile `390×844`, tabs `/teacher/setup` và 3 modal chính): **0 vi phạm WCAG**, **0 tràn khung ngang**, đóng modal bằng `Escape` PASS `3/3`.
- `npm run lint` (`tsc --noEmit`) và `npm run build:demo` (`vite build --mode demo-app`, `1727` modules) PASS sau lần chỉnh sửa cuối cùng.

---

## [v20261206-2137] - 2026-12-06 (`2026-12-06 14:37 UTC`) — Production Cutover `quiz.tdy.io.vn` & D1 Setup Automation

### ✨ Tính năng mới (Added)
- Bổ sung công cụ CLI `scripts/setupRemoteD1.ts` cùng 2 script `bun run d1:setup:prod` và `bun run d1:setup:staging` trong `package.json`:
  - Tự động phát hiện/tạo (hoặc tái sử dụng) Cloudflare D1 database, sinh cấu hình `wrangler.production.jsonc` / `wrangler.staging.jsonc` (gitignored), giữ nguyên `REQUIRE_RATE_LIMITS="true"` và cô lập dải `namespace_id` (`1001`–`1005` vs `2001`–`2005`), đồng thời loại bỏ hoàn toàn `INITIAL_OWNER_EMAIL` khỏi `vars`.
  - Hỗ trợ `--database-id=<uuid>` và biến môi trường `CLOUDFLARE_D1_DATABASE_ID` cho luồng tạo cấu hình offline / Cloudflare Workers Builds.
  - Hỗ trợ `--firebase-project-id`, `--location`, `--apply-migrations` (tự truyền `-y` không chặn prompt trên Windows/CI) và `--dry-run`.
- Thêm bộ kiểm thử `tests/unit/setupRemoteD1.test.ts` (`11` unit tests kiểm tra phân tích tham số, độ ưu tiên đọc Firebase Project ID, idempotency, cô lập staging và dry-run).

### 🎨 Cải tiến (Changed)
- Đồng bộ `"name": "tdyquiz"` trong `wrangler.production.jsonc.example` để khớp tên Worker trên Cloudflare Workers Builds và tránh cảnh báo lệch cấu hình khi deploy `quiz.tdy.io.vn`.
- Cập nhật `docs/runbooks/PRODUCTION_DEPLOYMENT_RUNBOOK.md` (Mục 3 & Mục 6.3) và `docs/runbooks/STAGING_DEPLOYMENT_RUNBOOK.md` (Mục 3) với quy trình `d1:setup:prod`, `d1:setup:staging` và cấu hình Cloudflare Workers Builds (`bun run build:production && bun run verify:bundle:production && bun run d1:setup:prod`).

### 🧪 Kiểm định & Sẵn sàng Production (Verified & Production Readiness)
- Kết nối dự án Firebase **`tdyquiz`** (Google Sign-In) qua `firebase-applet-config.json`.
- Áp dụng đầy đủ 4 migration (`0001`–`0004`: `22` bảng + `7` triggers) lên Cloudflare D1 Production `tdyquiz-prod` và triển khai Production bundle lên **`https://quiz.tdy.io.vn`**.
- Xác nhận trực tiếp `GET https://quiz.tdy.io.vn/api/ready` trả `HTTP/2 200` (`"ready": true`, `"infrastructureReady": true`, `"ownerConfigured": true`, `"ownerBootstrapped": true`, `22/22` bảng, `7/7` triggers).
- Kiểm định hợp lệ 40/40 câu hỏi mẫu môn Dịch tễ học (`validateAndBuildQuestionImportPreview`, `splitImportContentIntoChunks`, `extractMarkdownTables`).

---

## [v20261206-2121] - 2026-12-06 — Security Hardening & Reliability Release

Phiên bản **Security Hardening & Reliability Release** tổng lực dựa trên kết quả kiểm toán toàn dự án kết hợp `/security-audit` (`run-1`) trên nền Phase GL-45.

### 🔒 Bảo mật & Cô lập Đa giảng viên (Security)
- **Bảo vệ mapping học phần dùng chung (SEC-01):** Khóa giảng viên xóa toàn bộ `course_classes` (`[]`), giới hạn thao tác xóa theo `owner_teacher_id` và kiểm tra lớp tồn tại trước khi ánh xạ trong `setCourseClassMappings`.
- **Cô lập trạng thái khóa theo lớp (SEC-02 & SEC-16):** Phân tách `block_scope` (`allowlist` vs `global`) trong `authMiddleware.ts`, `accountLifecycle.ts` và `businessRepository.ts`; cho phép kích hoạt lại tài khoản bị khóa ở lớp khác khi được thêm vào allowlist hoặc duyệt yêu cầu truy cập, đồng thời loại trừ class đang bị khóa khi tính quyền còn lại trong `syncAllowlistEntriesToUser`.
- **Đồng bộ email & danh sách cho phép (SEC-03):** `synchronizeAccountEmail` kiểm tra `assertLinkedIdentityIntegrity`, chặn tài khoản `blocked` (`403`), chỉ cập nhật `access_requests` đang `pending`, gộp `email_allowlist` giữ ưu tiên trạng thái `blocked` và xử lý xung đột `UNIQUE` thành `409`.
- **Pre-validation JWT & Chống ngập 500/JWKS (SEC-04):** Bổ sung `preValidateCompactRs256Token` trong `firebaseTokenVerifier.ts` để từ chối token sai cấu trúc/claim trước khi kích hoạt JWKS cooldown `30s`; tính hạn mức IP `RL_AUTH` kể cả khi gặp `TokenVerifierInfrastructureError`; `ownerBootstrap.ts` bắt `StaleAuthTimeError` trả `401`.
- **Giới hạn tài nguyên & Chống DoS (SEC-05, SEC-06, SEC-07):**
  - Giới hạn số cột (`maxColumns = 100` ở CSV parser, `50` ở import service) và số dòng tối đa trước khi cấp phát mảng; sử dụng `Object.create(null)` cho bản ghi CSV.
  - Gắn rate limit `RL_AUTH` theo IP cho `GET /api/ready`, `RL_ATTEMPTS` cho các route đọc (`GET`), `RL_TEACHER_ADMIN` cho `GET /api/teacher/dashboard`, và `RL_ACCESS_REQUESTS` cho `POST /api/attempts/start`.
  - Gộp truy vấn `app_users` theo batch trong `bulkAddAllowlistRecords`, đẩy bộ lọc `WHERE` xuống SQL ở các danh sách câu hỏi/allowlist/access-requests, và giảm tần suất ghi `last_login_at` xuống mỗi 15 phút.
- **Chặn leo thang & rò rỉ chéo giảng viên (SEC-08, SEC-09, SEC-12, SEC-13, SEC-14, SEC-19):**
  - Kiểm tra quan hệ `lesson.chapter_id === chapterId && chapter.course_id === courseId` khi tạo topic và lọc catalog topic theo khóa học hợp lệ.
  - Loại bỏ `principal.activeClassIds` khỏi truy vấn quản trị allowlist, access requests và dashboard giảng viên; phạm vi hóa `topicsCount` và `attemptsStats` theo `managedCourseIds`.
  - Áp dụng `assertOwnerOnly` cho `GET /api/owner/teachers`; ẩn `ownerTeacherId` và `ownerTeacherEmail` khỏi `GET /api/classes` với tài khoản không phải giảng viên/owner.
  - Phạm vi hóa `external_code` theo từng chủ đề qua migration `0005_scope_external_code_per_topic.sql` (`UNIQUE(topic_id, external_code)`).
- **Vòng đời Allowlist & Thu hồi phiên (SEC-10, SEC-11, SEC-15):**
  - Thu hồi `class_memberships` và hạ trạng thái tài khoản bằng SQL `NOT EXISTS` nguyên tử khi chuyển allowlist từ `active ⟶ pending`.
  - Bảo toàn `min_valid_auth_time` qua chu kỳ `revoke-sessions ⟶ block ⟶ unblock` và tính lại `account_status` theo role/membership thực tế.
  - Kiểm tra lại quyền truy cập học phần (`assertAttemptCourseEntitlement`) khi đọc, lưu, gắn cờ và nộp bài làm đang mở.
- **Hardening Client, Build & Input (SEC-17, SEC-18 & Defense-in-Depth):**
  - Đặt `key={session.user.id}` cho `ProtectedRoute` và phát `notifySubscribers(null)` khi chuyển UID Firebase để xóa state DOM cũ.
  - Bổ sung `vite.config.ts` nhận `mode === 'production'`, đặt `npm run build` mặc định `--mode production-app` và sửa sentinel kiểm tra trong `verifyProductionBundle.ts`.
  - Thêm Security Headers cho API JSON (`Strict-Transport-Security`, `Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`).
  - Chặn `\\` và ký tự điều khiển trong đường dẫn tương đối tại `isSafeMarkdownHref`.
  - Bổ sung `typeof === 'string'` và giới hạn độ dài cho `updateClassRecord`, `createStudentAccessRequest`, `updateQuestionRecord`, `saveAttemptResponseMonotonic`; xác thực `ownerTeacherId` mới phải là tài khoản `teacher`/`owner`.

### 🛠️ Độ tin cậy & Sửa lỗi (Fixes & Improvements)
- **Autosave & Offline Queue:** `AutosaveCoordinator` luôn cập nhật watermark revision khi server trả `stale: true`; `enqueuePendingResponse` không ghi đè revision mới hơn và `dequeuePendingResponse` chỉ xóa khi `clientRevision <= maxRevision`.
- **Import Chunk Retry:** Lưu giữ `importIdempotencyRef` xuyên suốt các lần retry trên UI (`QuestionBankPage.tsx`) và thêm backoff + xử lý `429` trong `apiDataService.ts`; thêm debounce `300ms` cho ô tìm kiếm và reset file input sau import.
- **Khởi tạo bài làm an toàn:** `startPracticeAttempt` (`forceNew: true`) chỉ tự động nộp bài cũ sau khi đã kiểm tra hợp lệ cấu hình và tạo xong blueprint bài mới.
- **Ổn định Routing, Decode & Network Client:** Thêm `safeDecodePathParam` tránh crash `URIError` trên param URL; chờ `isLoadingAuth` ở `PendingAccessPage`; điều hướng `owner` ⟶ `/teacher` tại `NotFoundPage`; sửa nhãn `owner` và kiểm tra trùng theo từng lớp ở `AllowlistPage`; bổ sung `AppErrorBoundary`; thêm `AbortController` timeout `30s` và parse JSON an toàn ở `ApiClient`.

### 🧪 Kiểm định, CI & Tài liệu (Testing, CI & Docs)
- **Bộ test hồi quy mới:** Thêm `tests/unit/securityHardeningRegression.test.ts` (4 test cases phủ Autosave stale revision, CSV DoS caps, Markdown path check, và D1 E2E cho SEC-01/02/08/11/13) — nâng tổng số test pass lên **139/139**.
- **Migration & Harnesses:** Bổ sung `migrations/0005_scope_external_code_per_topic.sql` vào toàn bộ D1 harnesses (`tests/`, `scripts/`).
- **CI & Verification Scripts:** Thêm `permissions: contents: read` trong `.github/workflows/ci.yml`; sửa `isDirectExecution` không phân biệt hoa/thường trên Windows và siết regex phát hiện side-effect import Firestore/gRPC trong `verifyDependencyAudit.ts`; bổ sung cảnh báo không dùng `--no-schema` khi export D1 trong `docs/runbooks/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md`.

---

## Các mốc nền tảng trước đó (Baseline History)

### Phase GL-45 (`2026-12-06`, `main` @ `dcf66bc`) — Release Baseline & Capacity Reconciliation
- Rebaseline toàn bộ tài liệu Go-Live theo GitHub Actions Run `#23` (`Verify ubuntu-latest`, `Verify windows-latest`, `Browser E2E ubuntu-24.04` xanh toàn phần).
- Chuẩn hóa contract biến môi trường cho `scripts/loadTestStaging.ts` và `docs/runbooks/STAGING_DEPLOYMENT_RUNBOOK.md`.
- Siết chặt `scripts/verifyDependencyAudit.ts` đối chiếu chính xác version trên `bun.lock` (`@grpc/grpc-js@1.9.16`) kết hợp quét `dist/` và bundle Worker đầu ra (`wrangler deploy --dry-run`).
- Đối soát lại mô hình dung lượng D1 Free Tier (`scripts/d1CapacityModel.ts`) gồm cả secondary-index writes và quy trình nghiệm thu ngân hàng 100 câu hỏi trên Staging (`docs/runbooks/QUESTION_BANK_100_STAGING_ACCEPTANCE.md`).

### Phase GL-43 ⟶ GL-44 (`2026-12-05` – `2026-12-06`) — Hardening & CI E2E Stabilization
- Cô lập rate-limit `[[ratelimits]]` trên Cloudflare Workers (`1001`–`1005` Production vs `2001`–`2005` Staging), bổ sung bảo vệ Auth burst (`50` UID cùng NAT IP) và fail-closed `503` khi thiếu binding (`REQUIRE_RATE_LIMITS="true"`).
- Khắc phục job `Browser E2E` trên CI bằng runner `ubuntu-24.04` và `playwright-core@1.51.0` chạy độc lập tại `/tmp/tdyquiz-pw`.
- Hoàn thiện hỗ trợ nhập câu hỏi CSV/JSON chuẩn RFC 4180 (UTF-8 BOM, đa dòng, chunking idempotent 40 câu/lô) và hiển thị bảng số liệu GFM Markdown an toàn XSS.
- Bổ sung giới hạn kích thước streaming body (`413`), security headers tĩnh tại `public/_headers`, hàng đợi offline IndexedDB và bộ gate kiểm soát `G-01` ⟶ `G-20`.

### Phase B.1 & Phase C.0 – C.0.2
- Triển khai backend Cloudflare Workers + D1 (`0001_auth_core.sql` ⟶ `0004_question_import_chunk_idempotency.sql`), cơ chế One-Time Owner Bootstrap nguyên tử, lease lock nộp bài `30s` và import chunk idempotency theo SHA-256.

### Phase A & A.1 (Demo MVP)
- Hoàn thiện ứng dụng React/Tailwind hỗ trợ Demo Mode 100% trình duyệt, 35 câu hỏi Dịch tễ học kèm bảng GFM Markdown an toàn XSS và kịch bản Reset Demo Data.
