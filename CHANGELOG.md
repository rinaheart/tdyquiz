# CHANGELOG — TdyQuiz

Mọi thay đổi quan trọng của dự án **TdyQuiz** (`https://quiz.tdy.io.vn`) được ghi nhận theo mốc phiên bản `vYYYYMMDD-HHmm` (giờ Việt Nam `UTC+7`).

---

## [v20261207-0828] - 2026-12-07 — PWA, Roster CSV/TSV Import (`0007`), Tái cấu trúc Repository & Công cụ D1 Migration

### Added
- **Migration `0007` & Nhập danh sách sinh viên chuẩn UMS (`migrations/0007_student_roster_import_sync.sql`):**
  - Thêm cột `last_name` (Họ + chữ lót) và `first_name` (Tên) xuyên suốt `app_users`, `email_allowlist`, `access_requests`, `student_class_members`, `section_enrollments`; thêm `student_classes.linked_class_id` ánh xạ về `classes(id)` và cho phép trạng thái `pending` trong `student_class_members`.
  - Hỗ trợ nhập TSV/CSV 4–5 cột từ UMS trong `StudentClassesTab.tsx`, `academicHierarchyRepository.ts` và `mockDataService.ts`, tự động tách Họ/Tên và đồng bộ Accept List + quyền truy cập.
- **PWA, Logo & Bộ Icon (`vite-plugin-pwa@2.0.0`):**
  - Tích hợp `vite-plugin-pwa` (Workbox `generateSW`, `vite.config.ts`), thêm `PWAInstallButton.tsx`, `OfflineIndicator.tsx`, `usePWAInstall.ts` và `tests/unit/pwaIntegration.test.ts`.
  - Bổ sung `src/components/common/TdyQuizLogo.tsx`, `public/favicon.svg`, `public/favicon-{16x16,32x32}.png`, `public/favicon.ico`, `public/apple-touch-icon.png`, và `public/icons/icon-{192,512,maskable-512}.png`.
- **Tài liệu & Công cụ vận hành:**
  - Thêm `docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md` (chiến lược D1 migration forward-only `0001`–`0007` ⟶ `0008+`).
  - Tạo script `migrate-d1.ps1` ở thư mục cha (`rinaheart-tdyquiz/`) tự động kiểm tra pending migrations, export backup đầy đủ schema + data vào `backups/` trước khi migrate remote, apply và xác minh `PRAGMA foreign_key_check` / số bảng & trigger.

### Changed & Cleanup
- **Tái cấu trúc Repository & Cô lập Production Bundle:**
  - Tách `worker/repositories/businessRepository.ts` thành các module miền (`academicHierarchyRepository.ts`, `attemptRepository.ts`, `classAccessRepository.ts`, `questionBankRepository.ts`, `businessRepositoryShared.ts`); chuyển `worker/auth/authSession.ts`, phân nhóm `docs/{architecture,archive,go-live,runbooks,templates}/` và `src/pages/student/`, kèm test kiểm định cấu trúc `tests/unit/repoStructureAndBarrel.test.ts`.
  - Bổ sung `'__TDYQUIZ_PROD_BUILD__': JSON.stringify(isProductionMode)` trong `vite.config.ts` và tách `createProductionServices()` trong `src/services/serviceFactory.ts` để loại bỏ hoàn toàn stub mock khỏi production bundle (`verify:bundle:production`).
- **Đóng gói sạch & Quy ước `tdyquiz_update.zip`:**
  - Thêm `dev-dist/` vào `.gitignore` và `$excludedDirNames` của `export-clean-zip.ps1`; `export-clean-zip.ps1` tự động đóng gói kèm `HANDOFF.md` từ thư mục cha.
  - Bổ sung Mục 8 trong `README.md` về quy ước chỉ giải nén `tdyquiz_update.zip` khi người dùng yêu cầu.

### Verified
- `bun run lint` (`tsc --noEmit`), `bun run verify:config`, `bun run verify:audit` (`0` Firestore/gRPC) và `bun run test` (**149/149 PASS**, `0` fail, `0` skip).

---

## [v20261206-2233] - 2026-12-06 — Kiến trúc Học vụ 4 Tầng, Kiểm toán UI/UX (`axe-core`) & Đóng gói Clean Release

### Added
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

### Changed & Accessibility (`axe-core` + `/frontend-design`)
- Chuẩn hóa quy tắc `:focus-visible` mặc định trong `src/index.css` và bổ sung `focus:ring-2` cho các trường nhập liệu/bộ lọc.
- Gắn đầy đủ `htmlFor` + `id` và `aria-label` cho toàn bộ `<input>`, `<select>`, `<textarea>` trong `QuestionBankPage.tsx`, `OwnerSetupPage.tsx`, `StudentClassesTab.tsx`, `CoursesLessonsTab.tsx`, `CourseSectionsTab.tsx`.
- Thay thế các modal inline trong `QuestionBankPage.tsx`, `AllowlistPage.tsx`, `OwnerSetupPage.tsx` và `CourseSectionsTab.tsx` bằng `<ModalDialog>`; bổ sung phím `Escape` đóng mobile drawer tại `AttemptPage.tsx`.
- Khắc phục tràn khung ngang trên Mobile (`390×844`) tại `/teacher/setup` (`grid-cols-1`, `min-w-0`), đồng bộ thứ tự heading (`<h2>`/`<h3>`) trong 3 tab `hierarchy/`.
- Nâng độ tương phản placeholder & icon tìm kiếm từ `#8A9996` (`2.97:1`) lên `#5A6B68` (`5.62:1` trên `#FFFFFF`) tại `LoginPage.tsx`, `CatalogPage.tsx`, `QuestionBankPage.tsx`.
- Cải thiện landmarks & điều hướng bàn phím: thêm `<main>` và chuẩn hóa cấp heading (`<p>` brand ⟶ `<h1>` tiêu đề ⟶ `<h2>` các bước) ở `LoginPage.tsx`; thêm `aria-label` phân biệt cho `<aside>` ở `AppShell.tsx` và `AttemptPage.tsx`; hỗ trợ `ArrowLeft`/`ArrowRight` cho `role="tablist"` ở `OwnerSetupPage.tsx`; tăng vùng chạm tối thiểu `min-h-[28px]` cho các action link đơn lẻ ở `StudentDashboardPage.tsx`, `CatalogPage.tsx`, `HistoryPage.tsx`.

### Verified
- `axe-core` qua Playwright trên **29 lượt quét** (Desktop `1280×800`, Mobile `390×844`, tabs `/teacher/setup` và 3 modal chính): **0 vi phạm WCAG**, **0 tràn khung ngang**, đóng modal bằng `Escape` PASS `3/3`.
- `npm run lint` (`tsc --noEmit`) và `npm run build:demo` (`vite build --mode demo-app`, `1727` modules) PASS sau lần chỉnh sửa cuối cùng.

---

## [v20261206-2137] - 2026-12-06 (`2026-12-06 14:37 UTC`) — Production Cutover `quiz.tdy.io.vn` & D1 Setup Automation

### Added
- Bổ sung công cụ CLI `scripts/setupRemoteD1.ts` cùng 2 script `bun run d1:setup:prod` và `bun run d1:setup:staging` trong `package.json`:
  - Tự động phát hiện/tạo (hoặc tái sử dụng) Cloudflare D1 database, sinh cấu hình `wrangler.production.jsonc` / `wrangler.staging.jsonc` (gitignored), giữ nguyên `REQUIRE_RATE_LIMITS="true"` và cô lập dải `namespace_id` (`1001`–`1005` vs `2001`–`2005`), đồng thời loại bỏ hoàn toàn `INITIAL_OWNER_EMAIL` khỏi `vars`.
  - Hỗ trợ `--database-id=<uuid>` và biến môi trường `CLOUDFLARE_D1_DATABASE_ID` cho luồng tạo cấu hình offline / Cloudflare Workers Builds.
  - Hỗ trợ `--firebase-project-id`, `--location`, `--apply-migrations` (tự truyền `-y` không chặn prompt trên Windows/CI) và `--dry-run`.
- Thêm bộ kiểm thử `tests/unit/setupRemoteD1.test.ts` (`11` unit tests kiểm tra phân tích tham số, độ ưu tiên đọc Firebase Project ID, idempotency, cô lập staging và dry-run).

### Changed
- Đồng bộ `"name": "tdyquiz"` trong `wrangler.production.jsonc.example` để khớp tên Worker trên Cloudflare Workers Builds và tránh cảnh báo lệch cấu hình khi deploy `quiz.tdy.io.vn`.
- Cập nhật `docs/PRODUCTION_DEPLOYMENT_RUNBOOK.md` (Mục 3 & Mục 6.3) và `docs/STAGING_DEPLOYMENT_RUNBOOK.md` (Mục 3) với quy trình `d1:setup:prod`, `d1:setup:staging` và cấu hình Cloudflare Workers Builds (`bun run build:production && bun run verify:bundle:production && bun run d1:setup:prod`).

### Verified & Production Readiness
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

### 🧪 Kiểm thử, CI & Tài liệu (Testing, CI & Docs)
- **Bộ test hồi quy mới:** Thêm `tests/unit/securityHardeningRegression.test.ts` (4 test cases phủ Autosave stale revision, CSV DoS caps, Markdown path check, và D1 E2E cho SEC-01/02/08/11/13) — nâng tổng số test pass lên **139/139**.
- **Migration & Harnesses:** Bổ sung `migrations/0005_scope_external_code_per_topic.sql` vào toàn bộ D1 harnesses (`tests/`, `scripts/`).
- **CI & Verification Scripts:** Thêm `permissions: contents: read` trong `.github/workflows/ci.yml`; sửa `isDirectExecution` không phân biệt hoa/thường trên Windows và siết regex phát hiện side-effect import Firestore/gRPC trong `verifyDependencyAudit.ts`; bổ sung cảnh báo không dùng `--no-schema` khi export D1 trong `docs/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md`.

---

## Các mốc nền tảng trước đó (Baseline History)

### Phase GL-45 (`2026-12-06`, `main` @ `dcf66bc`) — Release Baseline & Capacity Reconciliation
- Rebaseline toàn bộ tài liệu Go-Live theo GitHub Actions Run `#23` (`Verify ubuntu-latest`, `Verify windows-latest`, `Browser E2E ubuntu-24.04` xanh toàn phần).
- Chuẩn hóa contract biến môi trường cho `scripts/loadTestStaging.ts` và `docs/STAGING_DEPLOYMENT_RUNBOOK.md`.
- Siết chặt `scripts/verifyDependencyAudit.ts` đối chiếu chính xác version trên `bun.lock` (`@grpc/grpc-js@1.9.16`) kết hợp quét `dist/` và bundle Worker đầu ra (`wrangler deploy --dry-run`).
- Đối soát lại mô hình dung lượng D1 Free Tier (`scripts/d1CapacityModel.ts`) gồm cả secondary-index writes và quy trình nghiệm thu ngân hàng 100 câu hỏi trên Staging (`docs/QUESTION_BANK_100_STAGING_ACCEPTANCE.md`).

### Phase GL-43 → GL-44 (`2026-12-05` – `2026-12-06`) — Hardening & CI E2E Stabilization
- Cô lập rate-limit `[[ratelimits]]` trên Cloudflare Workers (`1001`–`1005` Production vs `2001`–`2005` Staging), bổ sung bảo vệ Auth burst (`50` UID cùng NAT IP) và fail-closed `503` khi thiếu binding (`REQUIRE_RATE_LIMITS="true"`).
- Khắc phục job `Browser E2E` trên CI bằng runner `ubuntu-24.04` và `playwright-core@1.51.0` chạy độc lập tại `/tmp/tdyquiz-pw`.
- Hoàn thiện hỗ trợ nhập câu hỏi CSV/JSON chuẩn RFC 4180 (UTF-8 BOM, đa dòng, chunking idempotent 40 câu/lô) và hiển thị bảng số liệu GFM Markdown an toàn XSS.
- Bổ sung giới hạn kích thước streaming body (`413`), security headers tĩnh tại `public/_headers`, hàng đợi offline IndexedDB và bộ gate kiểm soát `G-01` ⟶ `G-20`.

### Phase B.1 & Phase C.0 – C.0.2
- Triển khai backend Cloudflare Workers + D1 (`0001_auth_core.sql` ⟶ `0004_question_import_chunk_idempotency.sql`), cơ chế One-Time Owner Bootstrap nguyên tử, lease lock nộp bài `30s` và import chunk idempotency theo SHA-256.

### Phase A & A.1 (Demo MVP)
- Hoàn thiện ứng dụng React/Tailwind hỗ trợ Demo Mode 100% trình duyệt, 35 câu hỏi Dịch tễ học kèm bảng GFM Markdown an toàn XSS và kịch bản Reset Demo Data.
