# TdyQuiz — Nền tảng Học tập & Kiểm tra Trắc nghiệm Học thuật

Nền tảng học tập, ôn luyện và kiểm tra trắc nghiệm học thuật **TdyQuiz** (`https://quiz.tdy.io.vn`), thiết kế **Clean · Academic · Mobile-first**, hỗ trợ hiển thị công thức & bảng số liệu GFM Markdown an toàn XSS. Hệ thống vận hành song song ở **Demo Mode** (100% trình duyệt) và **Staging / Production Mode** trên **Firebase Authentication Spark + Cloudflare Workers + Cloudflare D1**.

- **Phiên bản hiện tại:** `v20261209-0942` (`UTC+7`)
- **Domain Production:** `https://quiz.tdy.io.vn`
- **Database Schema:** 9 forward-only D1 migrations (`0001`–`0009`), `30` bảng, `7` triggers SQLite append-only
- **Design System:** [DESIGN.md](DESIGN.md) — đồng bộ 100% bộ **`48` màn hình Stitch** (`24` Desktop `1280px` + `24` Mobile `390px`) từ Stitch Projects `3918464095229248581` & `17794335924667815702`

---

## 1. Kiến trúc & Công nghệ (Tech Stack)

| Thành phần | Công nghệ & Chuẩn áp dụng |
|---|---|
| **Frontend** | React 19, TypeScript (`strict: true`), Vite 8, Tailwind CSS v4, React Router v7, `lucide-react`, `marked` |
| **PWA & Offline** | `vite-plugin-pwa@2.0.0` (Workbox `generateSW`), IndexedDB offline autosave queue, `OfflineIndicator` |
| **Backend API** | Cloudflare Workers + Workers Static Assets (`worker/index.ts`), `jose` (RS256 JWT verification) |
| **Cơ sở dữ liệu** | Cloudflare D1 (SQLite phân tán, migrations `0001`–`0009`); Demo Mode dùng `localStorage` (`tdyquiz:demo:v1:*`) |
| **Xác thực & Rate Limit** | Firebase Authentication Spark (Google OAuth + JWT RS256), Cloudflare `[[ratelimits]]` (`1001`–`1005` Prod vs `2001`–`2005` Staging) |
| **Design System** | Clean Academic Light-first (`#F8FAF8` / `#FFFFFF` / `#00443E`), font `Instrument Sans` + `Plus Jakarta Sans` + `Red Hat Mono` |
| **Kiểm thử & QA** | Node Test Runner (`tsx --test`), Miniflare D1 local, Playwright Chromium E2E, `axe-core` WCAG 2.0/2.1/2.2 A/AA |

---

## 2. Tính năng Chính

### 2.1. Luồng Sinh viên (Workflow 6 Bước & Phân tách Ôn tập / Kiểm tra)

- **Workflow 6 bước chuẩn hóa:** Đăng nhập Google OAuth ⟶ Xác thực Firebase JWT & Kiểm tra trạng thái tài khoản ⟶ Đăng ký Lớp SV hành chính có sẵn (`Pending`) ⟶ Giảng viên/Owner duyệt ⟶ Gán vào một hoặc nhiều Lớp học phần (Course Sections) ⟶ Thực hiện Ôn tập / Kiểm tra.
- **Tách biệt 2 chế độ học vụ rõ ràng:**
  - **Ôn tập (`/catalog?mode=practice`):** Danh sách học phần ⟶ bài học `B01`–`Bxx` ⟶ luyện tập từng bài ⟶ xem đáp án đúng và giải thích chi tiết ngay sau khi nộp.
  - **Kiểm tra (`/catalog?mode=exam`):** Tạo đề tổng hợp `20` hoặc `30` câu cấp học phần (`POST /api/attempts/start-course-exam`, phân bổ cân bằng giữa các bài được phép truy cập), snapshot câu hỏi & `questionVersion` bất biến, áp dụng chính sách `exam_summary_only` (ẩn đáp án đúng & giải thích sau khi nộp).
- **Làm bài bền bỉ & Tài khoản:** Đồng hồ đếm thời gian (`MM:SS`), autosave đơn điệu (`debounce 2000ms`), xử lý xung đột revision (`stale: true`), hàng đợi offline IndexedDB kèm bộ đếm & nút `"Thử đồng bộ lại"` trên `OfflineIndicator`, bottom sheet danh sách câu hỏi có focus trap, đánh dấu xem lại, callout câu bỏ trống, breakdown theo độ khó và trang Tài khoản (`/account`) thống kê chuỗi ngày học.

### 2.2. Luồng Giảng viên & Owner (Quản trị Học vụ 4 Tầng & Phân quyền 3 Cấp)

- **Mô hình Học vụ 4 tầng:** `Lớp SV (Student Classes) ⟶ Học phần & Bài học B01..Bxx (Courses & Lessons) ⟶ Lớp học phần (Course Sections & Enrollments) ⟶ Ngân hàng câu hỏi`.
- **Phân quyền bài học 3 cấp đồng nhất API & UI:**
  - Công thức: `Access = CourseAllowed AND SectionAllowed AND EnrollmentAllowed`.
  - Khóa nguyên tử cấp Học phần (`lesson_access:course_topic:<courseId>:<topicId>`) chống lost-update; quyền cấp Enrollment không bao giờ vượt khóa ở cấp Course hoặc Section.
- **Báo cáo Tiến độ & Phân quyền LHP (`0008`–`0009`):** Trang `/teacher/analytics` theo dõi tỷ lệ tham gia, `%` đúng theo tổng câu và điểm cao nhất theo Học phần / LHP / Lớp SV / từng SV kèm xuất CSV `UTF-8 with BOM`; gán quyền GV theo từng LHP (`section_teachers`: `lead`/`assistant`/`viewer`, `expires_at`), phân quyền ngân hàng câu hỏi (`course_bank_permissions`), phản hồi lỗi câu hỏi (`question_flags`), `OwnerDashboardPage`, `SectionHubPage`, và `AuditLogPage`.
- **Quản lý Danh sách & Nhập liệu hàng loạt:**
  - Nhập danh sách sinh viên CSV/TSV chuẩn UMS 4–5 cột (`0007`), tự tách Họ/Tên và đồng bộ Accept List ⟶ `student_class_members`.
  - Nhập câu hỏi CSV/JSON 11 cột chuẩn UTF-8 BOM theo lô `40` câu/request với SHA-256 idempotency, stepper kiểm lỗi 2 bước và preview bảng GFM Markdown.
  - Duyệt yêu cầu truy cập (`/teacher/requests`) tự động đồng bộ 1 chiều vào `student_class_members`, hỗ trợ giữ tab `(Legacy)` chỉ cho mục đích tương thích ngược.

### 2.3. Bảo mật, Tiếp cận & Toàn vẹn Hệ thống

- **Bảo mật (`SEC-01` ⟶ `SEC-19` & Hardening Run-2):** Đọc cấu hình Firebase client an toàn qua `import.meta.env.VITE_FIREBASE_*` (không static import JSON), cô lập đa giảng viên (`assertTeacherCourseManagePermission`), `block_scope` (`allowlist` vs `global`), pre-validation JWT trước khi kích hoạt JWKS cooldown `30s`, `abort` bài thi đang mở nếu bị thu hồi quyền, chống XSS qua `marked.lexer` + `isSafeMarkdownHref` (không dùng `dangerouslySetInnerHTML`), fail-closed `503` nếu thiếu `[[ratelimits]]`, `ConfirmDialog` cho toàn bộ thao tác xóa 4 tầng, và `0` phụ thuộc Firestore/gRPC.
- **Tiếp cận (WCAG 2.0/2.1/2.2 A & AA):** Đạt `0` vi phạm trên `45+` lượt quét `axe-core v4.14.1` Live DOM (`390×844` Mobile & `1280×800` Desktop, gồm cả LHP có SV & hộp thoại xác nhận), `0` touch target `< 24×24px`, `0` tràn ngang, `0` `low-contrast`, đầy đủ `ConfirmDialog`/`ModalDialog` focus-trap và phân trang `20` mục/trang cho danh sách lớn.

---

## 3. Trạng thái Kiểm định (QA Status Matrix)

| Hạng mục kiểm định | Lệnh thực thi | Kết quả xác minh gần nhất |
|---|---|---|
| TypeScript Strict | `npm run lint` (`tsc --noEmit`) | **PASS** (`0` lỗi) |
| Unit Tests & Kiến trúc | `npm run test:unit` (`tsx --test tests/unit/*.test.ts`) | **147/147 PASS** (`9` suites, gồm boundary `shared/`, lazy route, analytics & Stitch nav) |
| Integration & Miniflare D1 Tests | `npm run test:integration` (`tsx --test tests/integration/*.test.ts`) | **57/57 PASS** (`0` fail, gồm `0008` Analytics, `0009` ADR-002 RBAC v2 & D1 Security Run-2) |
| Build & Workbox SW | `npm run build:demo` (`build:production` kiểm định trước cutover) | **PASS** (`dist/sw.js` `55` entries, tách chunk `TeacherAnalyticsPage`) |
| WCAG & UI/UX Live DOM | `axe-core v4.14.1` + `impeccable detect` (`390×844` & `1280×800`) | **45/45+ PASS** (`0` vi phạm `axe-core`, `0` touch `<24px`, `0` tràn ngang, `0` `low-contrast`) |

---

## 4. Cấu trúc Dự án

```text
tdyquiz/
├── .github/workflows/ci.yml        # CI đa nền tảng (Ubuntu, Windows) + Browser E2E
├── backups/                        # Bản sao lưu D1 export cục bộ (gitignored khi có dữ liệu nhạy cảm)
├── docs/                           # Tài liệu kỹ thuật (README.md, architecture/, go-live/, runbooks/, stitch_tdyquiz_uiux_redesign/, templates/, archive/)
├── migrations/                     # SQL migrations forward-only cho Cloudflare D1 (0001 → 0009)
├── public/                         # Favicon, PWA icons (192/512/maskable) & Cloudflare _headers
├── scripts/                        # Công cụ verify config, dependency audit, setup D1, capacity model, load test, restore drill
├── shared/                         # Tầng domain thuần runtime-agnostic (shared/domain/{analytics,csv,email,lesson,quiz,scoring}/)
├── src/                            # Frontend React (app/, components/, data/seed/, hooks/, pages/student/, pages/teacher/, services/, types/, utils/)
├── tests/                          # Bộ kiểm thử tách tầng (tests/unit/, tests/integration/, tests/smoke/, tests/e2e/)
├── worker/                         # Cloudflare Worker backend (api/, auth/, middleware/, repositories/, services/, utils/)
├── DESIGN.md                       # Đặc tả Design System TdyQuiz (Stitch Tokens, Typography, 48 màn hình)
├── CHANGELOG.md                    # Nhật ký thay đổi theo chuẩn vYYYYMMDD-HHmm (UTC+7)
├── HANDOFF.md                      # Tài liệu bàn giao trạng thái phiên làm việc & checklist tiếp theo
└── package.json                    # Scripts build/test/deploy & cấu hình dependencies
```

---

## 5. Cài đặt & Chạy Cục bộ (Getting Started)

### 5.1. Yêu cầu tiên quyết

- **Node.js** `>= 22`
- **Bun** (khuyến nghị để đồng bộ `bun.lock` và chạy `verify:audit`)
- **Wrangler CLI** (`wrangler` đã khai báo sẵn trong `devDependencies`)

### 5.2. Cài đặt & Khởi chạy nhanh (Demo Mode)

```bash
# 1. Di chuyển vào thư mục dự án
cd Projects_Active/TdyCompany/TdyQuiz/rinaheart-tdyquiz/tdyquiz

# 2. Cài đặt dependencies theo đúng lockfile
bun install --frozen-lockfile

# 3. Khởi chạy Demo Mode (100% trình duyệt, cổng 3000)
bun run dev
```

### 5.3. Chạy Local Worker + Cloudflare D1

```bash
# Áp dụng toàn bộ 9 migrations (0001 → 0009) lên D1 local
bun run d1:migrate:local

# Chạy Worker backend local (cổng 8787)
bun run dev:worker
```

### 5.4. Cấu hình Staging / Production

1. Sao chép `.env.example` thành `.env.production-app.local` (hoặc `.env.staging-app.local`) và điền Firebase Web SDK config.
2. Cấu hình Wrangler bằng `bun run d1:setup:prod` / `bun run d1:setup:staging` hoặc tạo từ `wrangler.production.jsonc.example` / `wrangler.staging.jsonc.example`.
3. Kiểm tra an toàn trước khi build:
   ```bash
   bun run verify:config && bun run verify:staging:config && bun run verify:audit
   ```
4. Áp dụng migration D1 remote an toàn (tự động kiểm tra pending & export backup trước khi migrate) bằng script ở thư mục cha:
   ```powershell
   ..\migrate-d1.ps1 -Environment production -CheckReady
   ```

> **Các chế độ build (`VITE_APP_MODE`):**
> - **Demo Mode (`bun run build:demo`):** Dùng `MockAuthService`, `MockDataService`, `src/data/seed/**`, bật `DemoModeBanner` & nút `Reset Demo Data`. Chỉ phục vụ demo/kiểm thử UI, **không** dùng trong môi trường thật.
> - **Staging Mode (`bun run build:staging`):** Cô lập `namespace_id` `2001`–`2005`, `REQUIRE_RATE_LIMITS="true"`.
> - **Production Mode (`bun run build` / `bun run build:production`):** Fail-closed nếu thiếu `.env.production-app.local`; loại bỏ hoàn toàn stub mock/seed khỏi `dist/`.

---

## 6. Danh sách Scripts (`package.json`)

| Nhóm | Lệnh | Mô tả |
|---|---|---|
| **Phát triển & Build** | `bun run dev` | Chạy Vite dev server tại cổng `3000` (`--host=0.0.0.0`) |
| | `bun run dev:worker` | Chạy Cloudflare Worker + D1 local tại cổng `8787` |
| | `bun run build` / `build:production` | Build Production SPA + Worker (`--mode production-app`) |
| | `bun run build:demo` | Build Demo Mode (`--mode demo-app`, sinh `dist/sw.js` & manifest) |
| | `bun run build:staging` | Build Staging Mode (`--mode staging-app`) |
| | `bun run preview` / `clean` | Xem trước `dist/` hoặc dọn `dist` & `server.js` |
| **Kiểm định & Test** | `bun run lint` / `npm run lint` | Kiểm tra kiểu TypeScript (`tsc --noEmit`) |
| | `npm run test:unit` | Chạy unit tests (`tests/unit/*.test.ts`) |
| | `npm run test:integration` | Chạy D1 integration tests (`tests/integration/*.test.ts`) |
| | `bun run test` / `test:all` | Chạy cả `test:unit` + `test:integration` (và `smoke:worker` với `test:all`) |
| | `bun run test:e2e` | Chạy Playwright Chromium E2E (`tests/e2e/browserE2e.ts`) |
| | `bun run smoke:worker` | Smoke test Worker build (`tests/smoke/workerSmoke.ts`) |
| | `bun run verify:bundle:production` | Kiểm tra `dist/` sạch mock/seed, 0 source maps, đủ `_headers` |
| | `bun run verify:config` / `verify:staging:config` | Kiểm tra biến môi trường & cô lập rate-limit namespace |
| | `bun run verify:audit` | Kiểm tra `0` import Firestore/gRPC trong `src/`, `worker/`, `dist/` |
| **D1 & Vận hành** | `bun run d1:migrate:local` | Áp dụng migrations `0001`–`0009` lên D1 local |
| | `bun run d1:migrate:staging` / `d1:migrate:remote` | Áp dụng migrations lên D1 remote Staging / Production |
| | `bun run d1:setup:prod` / `d1:setup:staging` | Cấp phát/đồng bộ cấu hình Cloudflare D1 & `wrangler.*.jsonc` |
| | `bun run restore:drill:local` | Diễn tập export/restore schema & dữ liệu D1 local (`PRAGMA foreign_key_check`) |
| | `bun run load:test:local` / `load:test:staging` | Kiểm thử tải đồng thời cục bộ hoặc trên Staging |
| | `bun run deploy:staging` | Triển khai thủ công lên Staging (`wrangler.staging.jsonc`) |

---

## 7. Tài khoản Demo Mode mặc định

| Email | Vai trò | Trạng thái | Mục đích kiểm thử |
|---|---|---|---|
| `teacher@example.test` | Giảng viên | `active` | Quản lý Accept List, duyệt yêu cầu, khóa/mở bài học, Reset Demo Data |
| `sv01@example.test` | Sinh viên (`YK24A`) | `active` | Học tập, thi thử/thi tổng hợp, autosave, xem lịch sử mẫu |
| `sv02@example.test` | Sinh viên (`YK24B`) | `active` | Kiểm tra cô lập dữ liệu và lịch sử giữa các sinh viên |
| `sv03@example.test` | Sinh viên (`YK24A`) | `pending` | Kiểm tra màn hình chờ phê duyệt (`00b`) |
| `sv04@example.test` | Sinh viên (`DD25A`) | `blocked` | Kiểm tra màn hình tài khoản bị khóa (`00c`) |
| `newstudent@example.test` | Chưa đăng ký | `unregistered` | Kiểm tra luồng đăng ký Lớp SV và gửi yêu cầu truy cập mới |

---

## 8. Hệ thống Thiết kế (Stitch Design System)

- Đặc tả token màu, typography, spacing, bo góc phẳng học thuật và ánh xạ UI chi tiết nằm tại [DESIGN.md](DESIGN.md).
- Thư mục [`docs/stitch_tdyquiz_uiux_redesign/`](docs/stitch_tdyquiz_uiux_redesign/README.md) lưu trữ đầy đủ **`48` tệp HTML tham chiếu** (`24` màn hình Desktop `1280px` + `24` màn hình Mobile `390px`), kèm `tdyquiz_design_system.md` và `favicon_tdyquiz.svg` đồng bộ sang Lucide Icons.

---

## 9. Chỉ mục Tài liệu (`docs/`)

- **Mục lục tài liệu đầy đủ (Current & Historical/Archive):** [`docs/README.md`](docs/README.md)

### Kiến trúc & Bảo mật
- [`docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`](docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md) — Báo cáo Audit kiến trúc 3 cấp, thi tổng hợp & chuẩn hóa UI/UX (18 kịch bản + kiểm thử đa kích thước màn hình)
- [`docs/architecture/PROJECT_OVERVIEW.md`](docs/architecture/PROJECT_OVERVIEW.md) — Tổng quan mục tiêu và phạm vi hệ thống
- [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md) — Kiến trúc tổng thể Frontend, Worker API & D1
- [`docs/architecture/DATA_MODEL.md`](docs/architecture/DATA_MODEL.md) — Mô hình dữ liệu & quan hệ học vụ 4 tầng
- [`docs/architecture/API_CONTRACT.md`](docs/architecture/API_CONTRACT.md) — Đặc tả endpoint `/api/*`
- [`docs/architecture/PRODUCTION_SECURITY_MODEL.md`](docs/architecture/PRODUCTION_SECURITY_MODEL.md) — Mô hình bảo mật, Auth JWT & Rate Limiting
- [`docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md`](docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md) — Kế hoạch chuẩn hóa D1 migration forward-only
- [`docs/architecture/ARCHITECTURE_DECISION_RECORD.md`](docs/architecture/ARCHITECTURE_DECISION_RECORD.md) — Nhật ký quyết định kiến trúc (ADR)
- [`docs/architecture/FREE_TIER_OPTIONS.md`](docs/architecture/FREE_TIER_OPTIONS.md) — Đánh giá giới hạn Cloudflare Workers/D1 & Firebase Spark Free Tier
- [`docs/architecture/PHASE_0_RESTRUCTURING_BASELINE.md`](docs/architecture/PHASE_0_RESTRUCTURING_BASELINE.md) · `Phase 1A–1D` ([1A](docs/architecture/PHASE_1A_TEST_LAYER_SEPARATION.md) · [1B](docs/architecture/PHASE_1B_SHARED_LAYER_EXTRACTION.md) · [1C](docs/architecture/PHASE_1C_ROUTE_CODE_SPLITTING_REPORT.md) · [1D](docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_REPORT.md)) — Báo cáo tái cấu trúc codebase & Stitch relocation

### Vận hành, Triển khai & Go-Live Runbooks
- [`docs/runbooks/DEMO_GUIDE.md`](docs/runbooks/DEMO_GUIDE.md) — Hướng dẫn sử dụng Demo Mode
- [`docs/runbooks/STAGING_DEPLOYMENT_RUNBOOK.md`](docs/runbooks/STAGING_DEPLOYMENT_RUNBOOK.md) — Triển khai Staging & chạy `load:test:staging`
- [`docs/runbooks/PRODUCTION_DEPLOYMENT_RUNBOOK.md`](docs/runbooks/PRODUCTION_DEPLOYMENT_RUNBOOK.md) — Cấu hình D1, Firebase Auth & triển khai `https://quiz.tdy.io.vn`
- [`docs/runbooks/PRODUCTION_RELEASE_RUNBOOK.md`](docs/runbooks/PRODUCTION_RELEASE_RUNBOOK.md) — Quy trình Cutover, Smoke Check & Rollback
- [`docs/runbooks/PRODUCTION_OPERATIONS_RUNBOOK.md`](docs/runbooks/PRODUCTION_OPERATIONS_RUNBOOK.md) — Sổ tay vận hành & thu hồi quyền hàng ngày
- [`docs/runbooks/PRODUCTION_MONITORING_RUNBOOK.md`](docs/runbooks/PRODUCTION_MONITORING_RUNBOOK.md) — Giám sát Workers, D1 capacity & cảnh báo `429`/`413`/`503`/`5xx`
- [`docs/runbooks/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md`](docs/runbooks/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md) — Sao lưu & phục hồi 2 tầng (D1 Time Travel + `wrangler d1 export --remote`)
- [`docs/runbooks/QUESTION_BANK_100_STAGING_ACCEPTANCE.md`](docs/runbooks/QUESTION_BANK_100_STAGING_ACCEPTANCE.md) — Nghiệm thu ngân hàng 100 câu hỏi trên Staging
- [`docs/go-live/GO_LIVE_READINESS_REPORT.md`](docs/go-live/GO_LIVE_READINESS_REPORT.md) · [`docs/go-live/GO_LIVE_RELEASE_GATES.md`](docs/go-live/GO_LIVE_RELEASE_GATES.md) · [`docs/go-live/GO_LIVE_ACCEPTANCE_MATRIX.md`](docs/go-live/GO_LIVE_ACCEPTANCE_MATRIX.md)
- **Mẫu nhập câu hỏi:** [`docs/templates/questions-template.csv`](docs/templates/questions-template.csv) · [`docs/templates/questions-template.json`](docs/templates/questions-template.json)

---

## 10. Quy ước Đồng bộ & Phát hành Thủ công

- **Gói cập nhật AI Studio (`../tdyquiz_update.zip`):** Chỉ giải nén/áp dụng vào `tdyquiz/` khi người dùng yêu cầu trực tiếp. Luôn bảo toàn [`HANDOFF.md`](HANDOFF.md), `wrangler.production.jsonc`, `.env*`, bỏ qua `.aistudio/`, chạy lại kiểm định và dùng `..\migrate-d1.ps1` nếu có migration mới.
- **Triển khai & Git Push:** Quá trình `git push` và deploy Production lên Cloudflare Workers luôn do người dùng thực hiện thủ công sau khi kiểm định hoàn tất.

---

## 11. Giấy phép (License)

Dự án nội bộ (`"private": true` trong `package.json`), phục vụ mục đích giảng dạy và kiểm tra học thuật của TdyCompany, không phát hành công khai dưới giấy phép mã nguồn mở.
