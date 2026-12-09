# HANDOFF — TdyQuiz Session Summary

- **Ngày tạo:** `2026-12-07 07:24` (`UTC+7`)
- **Cập nhật gần nhất:** `2026-12-09 09:42` (`UTC+7`)
- **Vị trí hiện tại của HANDOFF.md:** `d:\Project\GAntigravity\Projects_Active\TdyCompany\TdyQuiz\rinaheart-tdyquiz\tdyquiz\HANDOFF.md`
- **Workspace chính:** `d:\Project\GAntigravity\Projects_Active\TdyCompany\TdyQuiz\rinaheart-tdyquiz\tdyquiz\`
- **Thư mục cha:** `d:\Project\GAntigravity\Projects_Active\TdyCompany\TdyQuiz\rinaheart-tdyquiz\`
- **Quy định gói cập nhật:** `..\tdyquiz_update.zip` ở thư mục cha là gói codebase cập nhật từ **AI Studio**; chỉ giải nén/áp dụng khi người dùng yêu cầu trực tiếp (luôn giữ lại `HANDOFF.md`, `wrangler.production.jsonc`, `.env*`, `backups/` và bỏ qua `.aistudio/`).

---

## 1. Các mốc đã hoàn thành (1 ⟶ 20)

1. **Security Audit & Hardening (`SEC-01` ⟶ `SEC-19`):**
   - Áp dụng đầy đủ bản vá bảo mật backend/frontend/CI (`migrations/0005_scope_external_code_per_topic.sql`, `securityHardeningRegression.test.ts`, rate-limit phân tầng `1001`–`1005` / `2001`–`2005`, RBAC cô lập đa giảng viên, JWT pre-validation, autosave revision monotonicity).
2. **Kiến trúc Học vụ 4 Tầng (`Lớp SV ⟶ Học phần & Bài học B01..Bxx ⟶ Lớp học phần ⟶ Ngân hàng câu hỏi`):**
   - Thêm `migrations/0006_academic_hierarchy_v2.sql` (giữ nguyên `0001..0005`), `src/utils/lessonParser.ts` + `worker/utils/lessonParser.ts`, `worker/repositories/academicHierarchyRepository.ts`, `worker/auth/d1AccountStateReader.ts` (cô lập quyền học theo `section_enrollments ⟶ course_sections ⟶ courses`).
   - Hỗ trợ import JSON 11 cột (`topic` `B01`..`B08`, `tags`) trong `worker/services/questionImportService.ts` & `QuestionBankPage.tsx`.
   - Giao diện 3 tab quản trị trong `src/pages/teacher/hierarchy/` (`StudentClassesTab.tsx`, `CoursesLessonsTab.tsx`, `CourseSectionsTab.tsx`) + `tests/unit/academicHierarchy.test.ts`.
3. **Kiểm toán & Sửa lỗi UI/UX + WCAG (`axe-core` + `/frontend-design` đợt 1):**
   - Tạo `src/components/common/ModalDialog.tsx` (`aria-labelledby`, `Escape`, focus trap/restore) và `:focus-visible` trong `src/index.css`.
   - Sửa nhãn form (`htmlFor`/`id`, `aria-label`), tràn ngang Mobile `390px` tại `/teacher/setup`, nâng tương phản và chuẩn hóa `<main>`/`<aside aria-label>` (`29/29` lượt quét đạt `0` vi phạm).
4. **Logo, Favicon & Bộ Icon PWA:**
   - Tạo `src/components/common/TdyQuizLogo.tsx`, `public/favicon.svg`, `public/favicon-{16x16,32x32}.png`, `public/favicon.ico`, `public/apple-touch-icon.png`, và `public/icons/icon-{192,512,maskable-512}.png`.
5. **Cô lập Production Bundle (`verify:bundle:production`):**
   - Bổ sung `'__TDYQUIZ_PROD_BUILD__': JSON.stringify(isProductionMode)` trong `vite.config.ts` và tách `createProductionServices()` trong `src/services/serviceFactory.ts` để Rolldown loại bỏ hoàn toàn stub mock/seed khỏi `dist/`.
6. **Cập nhật codebase từ `tdyquiz_update.zip` (PWA & Repository Domain Split):**
   - Tích hợp `vite-plugin-pwa@2.0.0` (Workbox `generateSW`, `PWAInstallButton.tsx`, `OfflineIndicator.tsx`, `usePWAInstall.ts`, `pwaIntegration.test.ts`).
   - Tách `worker/repositories/*` + `tests/unit/repoStructureAndBarrel.test.ts`, phân nhóm `docs/{architecture,archive,go-live,runbooks,templates}/`, nhóm trang sinh viên vào `src/pages/student/`, giữ nguyên `wrangler.production.jsonc`.
7. **Script đóng gói sạch (`..\export-clean-zip.ps1`):**
   - Xuất gói `tdyquiz-yyyyMMdd-HHmm.zip` chuẩn UTF-8 đường dẫn `/`, tự động loại `node_modules/`, `dist/`, `dev-dist/`, `.wrangler/`, `wrangler.production.jsonc`, `.env*`, bí mật.
8. **Script D1 Migration (`..\migrate-d1.ps1`) & Migration `0007` UMS Roster Import (`2026-12-07 08:28`):**
   - Thêm `migrations/0007_student_roster_import_sync.sql` (nhập danh sách SV CSV/TSV 4–5 cột từ UMS, tách `last_name`/`first_name`, đồng bộ Accept List, thêm `student_classes.linked_class_id`) và `docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md`.
   - `..\migrate-d1.ps1` hỗ trợ kiểm tra pending migrations, tự backup `--remote` (kèm schema + data) trước khi migrate và xác minh `PRAGMA foreign_key_check`.
9. **Stitch UI/UX Redesign (Đợt đầu), Trang Tài khoản & Thi tổng hợp (`2026-12-07 19:32`):**
   - Thêm `AccountPage.tsx` (`/account`), `accountMetrics.ts`, `PaginationBar.tsx`, `pagination.ts`, `StudentWorkflowAuditPanel.tsx`.
   - Thêm `POST /api/attempts/start-course-exam` và `PATCH /api/teacher/courses/:courseId/lessons/:topicId/lock` dùng `system_settings` (`lesson_access:*`), không phát sinh migration mới (`0001`–`0007`).
10. **Deep Architecture Review, Phân quyền 3 Cấp, `DESIGN.md` & Chuẩn hóa UI/UX (`2026-12-07 20:10`):**
    - Tạo `DESIGN.md` và `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`.
    - Chuẩn hóa `evaluateThreeLevelTopicAccess` (`CourseAllowed AND SectionAllowed AND EnrollmentAllowed`), khóa nguyên tử `lesson_access:course_topic:<courseId>:<topicId>`, `assertTeacherCourseManagePermission`, đồng bộ `UPSERT` `student_class_members`, chuyển thi tổng hợp sang `mode = 'exam'` + `generateCourseExamBlueprint` + `applyAttemptResultReviewPolicy` (`exam_summary_only`).
    - Tách menu sinh viên thành **Ôn tập** (`/catalog?mode=practice`) và **Kiểm tra** (`/catalog?mode=exam`), gắn `(Legacy)` tại `OwnerSetupPage.tsx`, thêm `tests/unit/architectureAuditRegression.test.ts` (18 kịch bản).
11. **Kết nối Stitch MCP & Đồng bộ 14 Màn hình Chính thức (`2026-12-07 21:28`):**
    - Cấu hình Stitch MCP ngoài repo (`~/.gemini/antigravity/mcp_config.json`, `~/.gemini/config/mcp_config.json`), `SECRET_HITS: 0` trong repo.
    - Tải đủ 14 màn hình từ `projects/3918464095229248581`, đồng bộ token `#A30E0E`, `#4A635F`, `#602E19`, bổ sung breakdown độ khó `03d` (`ResultPage.tsx`), callout câu bỏ trống `03c` (`AttemptPage.tsx`), dọn thẻ thừa cuối `CourseSectionsTab.tsx`.
12. **Mở rộng Stitch Companion Project (`17794335924667815702`) — Tổng cộng 25 Màn hình:**
    - Tạo 11 màn hình Mobile & Desktop còn thiếu (`00b` Pending, `00c` Blocked, `01m`–`05m`, `Owner 01b`–`Owner 05b`) trên project `17794335924667815702` và lưu đủ `25` tệp HTML trong `stitch_tdyquiz_uiux_redesign/`.
13. **Kiểm định Toàn diện WCAG `axe-core`, `/frontend-design` & 100% Bảng màu Stitch (`2026-12-07 23:29` – `23:37`):**
    - Sửa toàn bộ lỗi `axe-core` & cấu trúc trên 41 lượt quét Live DOM (`StudentClassesTab.tsx`, `QuestionBankPage.tsx`, `AttemptPage.tsx`, `AccountPage.tsx`, `NotFoundPage.tsx`, `router.tsx`, `OwnerSetupPage.tsx`).
    - Quy chuẩn 100% mã màu Amber/Red/Gray legacy trên `16` tệp `src/**/*.tsx` sang bảng màu chính thức `DESIGN.md` (`REMAINING_NON_STITCH_FILES: 0`, trừ 4 màu SVG logo Google).
    - Bổ sung 3 chi tiết UI từ bộ 11 màn hình Stitch mới trên `PendingAccessPage.tsx` (`00b`), `QuestionBankPage.tsx` (`Owner 04b`), `AccessRequestsPage.tsx` (`Owner 03b`).
14. **Chuẩn hóa Tài liệu (`README.md`, `CHANGELOG.md`, `HANDOFF.md`) & Đề xuất Tái cấu trúc Codebase (`2026-12-07 23:45`):**
    - Viết lại chuẩn hóa `README.md`, `CHANGELOG.md`, `HANDOFF.md` và lập phương án tái cấu trúc codebase 4 phase.
15. **Thực thi Tái cấu trúc Phase 1 (`1A` ⟶ `1D`) & Mở rộng Kho Stitch lên `48` Màn hình (`2026-12-08`):**
    - `Phase 1A`: Tách `tests/unit/` và `tests/integration/` (`npm run test:unit`, `npm run test:integration`).
    - `Phase 1B`: Trích xuất domain dùng chung sang `shared/` (`shared/domain/quiz/index.ts`) và khóa biên kiến trúc qua `tests/unit/layerBoundaries.test.ts`.
    - `Phase 1C`: Áp dụng Route Code Splitting (`src/app/lazyRoute.tsx`: `lazyNamed`, `RouteLoadingFallback`, `RouteChunkErrorBoundary`) kèm `tests/unit/routeCodeSplitting.test.ts`.
    - `Phase 1D`: Di dời toàn bộ tham chiếu Stitch sang `docs/stitch_tdyquiz_uiux_redesign/`, chuẩn hóa 24 màn hình Desktop (`1280px`) + 24 màn hình Mobile (`390px`) = **`48` màn hình** kèm `tdyquiz_design_system.md` và `favicon_tdyquiz.svg`.
16. **Security Audit Run-2 & Firebase Runtime Env Hardening (`2026-12-08 09:37`):**
    - Sửa `src/services/production/firebaseClient.ts` đọc `import.meta.env.VITE_FIREBASE_*` (bỏ static import JSON).
    - Vá toàn bộ 8 phát hiện `/security-audit` `run-2` (`academicHierarchyRepository.ts`, `questionBankRepository.ts`, `questionImportService.ts`, `businessRoutes.ts`, `businessRepositoryShared.ts`, `vite.config.ts`) + D1 regression test.
17. **Đồng bộ `DESIGN.md`, Stitch Parity & Tổng duyệt UI/UX (`impeccable` + `web-design-guidelines` + `axe-core`, `2026-12-08 13:15`):**
    - Đồng bộ `DESIGN.md`, giới hạn `StudentWorkflowAuditPanel` cho `owner`/`teacher`, bỏ tab chuyển `Ôn tập | Kiểm tra` trùng lặp, chuẩn hóa `LoginPage` (`chung_01`/`chung_03`), tách 2 dòng metadata & lưới `2×2` (`sv_02`, `sv_04`).
    - Khắc phục toàn bộ lỗi `P0`–`P3`: thêm `ConfirmDialog` cho 5 luồng xóa (`StudentClassesTab`, `CourseSectionsTab`, `QuestionBankPage`), dựng card mobile `390px` cho `CourseSectionsTab` (`mobile_gv_09`), nâng nút `< 24px` đạt WCAG 2.2 SC 2.5.8, nâng nhãn bottom nav GV lên `11px`, thêm focus trap + `overscroll-contain` modal/sheet, đồng hồ `MM:SS` & 1 `<h1>` duy nhất (`AttemptPage`), `OfflineIndicator` có số câu chờ + thử lại, phân trang `20` mục/trang, và nâng contrast placeholder `#525E5C`.
18. **Cập nhật Logo Double-Ring Inline SVG, PWA Icons & Avatar Viền Đậm (`2026-12-08 14:05`):**
    - Cập nhật `src/components/common/TdyQuizLogo.tsx` và `public/favicon.svg` sang kiểu double-ring badge `#0B5D56` kèm chữ `d>` trắng, xuất lại đủ 7 icon PWA tĩnh (`favicon-16x16.png`, `favicon-32x32.png`, `favicon.ico`, `apple-touch-icon.png`, `icons/icon-{192,512,maskable-512}.png`).
    - Đổi khung avatar tài khoản trong `AppShell.tsx` và `AccountPage.tsx` sang `border-2 border-[#00443E] bg-transparent font-bold text-[#00443E]`.
    - Bổ sung `firebase-applet-config.json` vào danh sách loại trừ của `..\export-clean-zip.ps1`.
19. **Báo cáo Tiến độ Ôn tập GV/Owner, Phân quyền GV theo LHP (`0008`) & Safe Chunk Auto-Reload (`2026-12-08 17:50`):**
    - Thêm `migrations/0008_section_teachers_and_analytics_indexes.sql` (`section_teachers` + 2 index tổng hợp trên `attempt_results` & `attempts`).
    - Xây dựng `shared/types/analytics.ts`, `shared/domain/analytics/index.ts`, `worker/repositories/analyticsRepository.ts` và 4 endpoint `/api/teacher/analytics/{overview,lessons,students,students/:email}` với chỉ số chính `%` đúng theo tổng câu (`SUM(correct)/SUM(total)*100`), mặc định `mode=practice`, kèm `TeacherAnalyticsPage.tsx` (`/teacher/analytics`), xuất CSV `UTF-8 with BOM`, và phân quyền GV theo LHP.
    - Thêm `trySafeChunkAutoReload` (`src/app/lazyRoute.tsx`, `src/main.tsx`) tự động reload 1 lần khi gặp `ChunkLoadError` / `vite:preloadError` ngoài `/attempt/*`.
20. **Cập nhật Codebase từ `tdyquiz_update.zip` (ADR-002 RBAC v2, `0009`, `OwnerDashboard`, `SectionHub`, `AuditLog`) (`2026-12-09 09:40`):**
    - Áp dụng bản cập nhật từ `..\tdyquiz_update.zip` (`+7` file mới, `53` file cập nhật, bảo toàn `HANDOFF.md`, `wrangler.production.jsonc`, `.env*`, bỏ qua `.aistudio/`).
    - Thêm `migrations/0009_section_rbac_v2_and_question_flags.sql` (`section_teachers.section_role`/`expires_at`, `course_bank_permissions`, `question_flags`) và các trang mới `OwnerDashboardPage.tsx`, `SectionHubPage.tsx`, `AuditLogPage.tsx`.
    - Đã chạy `..\migrate-d1.ps1` áp dụng thành công `0008` & `0009` trên cả **Production** (`tdyquiz-prod`, `https://quiz.tdy.io.vn/api/ready` xác nhận `schema0008: true`, `schema0009: true`) và **Local** (`tdyquiz-local-dev`).

---

## 2. Trạng thái Kiểm định Hiện hành (Verified Baseline)

| Kiểm tra | Lệnh thực thi | Kết quả gần nhất | Ghi chú |
|---|---|---|---|
| **TypeScript Strict** | `npm run lint` (`tsc --noEmit`) | **PASS** | `0` lỗi |
| **Unit Tests** | `npm run test:unit` | **147/147 PASS** | `9` suites, `0` fail, `0` skip |
| **Integration & Miniflare D1 Tests** | `npm run test:integration` | **57/57 PASS** | `0` fail, `0` skip (gồm `0008` Analytics, `0009` ADR-002 RBAC v2, `SEC` Run-2 & `L1`–`L10`) |
| **Demo Build & Workbox SW** | `npm run build:demo` | **PASS** | Sinh `dist/sw.js` (`55` entries), tách chunk `TeacherAnalyticsPage` |
| **WCAG & UI/UX Live DOM (`390×844` & `1280×800`)** | `axe-core v4.14.1` + `impeccable detect` | **45/45+ PASS** | `0` vi phạm `axe-core`, `0` touch `<24px`, `0` tràn ngang, `0` `low-contrast`, `0` `undersized-ui-text` |

---

## 3. Tài nguyên Stitch MCP & Design System

- **Stitch Project 1 (Chính):** `https://stitch.google.com/projects/3918464095229248581`
- **Stitch Project 2 (Mở rộng):** `https://stitch.google.com/projects/17794335924667815702`
- **Kho HTML cục bộ:** `tdyquiz/docs/stitch_tdyquiz_uiux_redesign/` (**`48` màn hình**: `24` Desktop `1280px` + `24` Mobile `390px`, kèm `tdyquiz_design_system.md` và `favicon_tdyquiz.svg` — xem `docs/stitch_tdyquiz_uiux_redesign/README.md`)
- **Tài liệu đặc tả:** `tdyquiz/DESIGN.md`
- **Cấu hình Stitch MCP:** Lưu ngoài repo tại `~/.gemini/antigravity/mcp_config.json` & `~/.gemini/config/mcp_config.json`.

---

## 4. Việc cần làm tiếp ở Session mới

1. **Xử lý cảnh báo `PUSH_BLOCKED` từ Phase 1D trước khi `git push` công khai:**
   - Theo `docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_REPORT.md`, lịch sử commit cũ trước `6ec2daa` còn chứa `2` blob có địa chỉ email cá nhân; cần rà soát/dọn history trước khi `git push` lên repo công khai nếu cần thiết.
2. **Đóng gói, Migration D1 & Triển khai Thủ công:**
   - Đóng gói mã nguồn sạch bằng `..\export-clean-zip.ps1` (xuất `tdyquiz-yyyyMMdd-HHmm.zip`).
   - Database D1 Production & Local đã chạy xong `..\migrate-d1.ps1` đủ `0001`–`0009` (`schema0009: true` trên `/api/ready`).
   - Build Production (`npm run build:production && npm run verify:bundle:production`) và deploy Worker thủ công theo `docs/runbooks/PRODUCTION_RELEASE_RUNBOOK.md`.
