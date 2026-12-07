# TdyQuiz — Hệ thống Học tập & Kiểm tra Trắc nghiệm (`https://quiz.tdy.io.vn`)

Ứng dụng web giảng dạy, học tập và kiểm tra trắc nghiệm **TdyQuiz** (giao diện Tiếng Việt, thiết kế Mobile-first · Responsive, hỗ trợ bảng số liệu GFM Markdown an toàn XSS), vận hành song song ở **Demo Mode** (100% trình duyệt) và **Staging / Production Mode** trên **Firebase Authentication + Cloudflare Workers + Cloudflare D1**.

- **Phiên bản tài liệu:** `v20261207-0828`
- **Domain mục tiêu (Production):** `https://quiz.tdy.io.vn`
- **Trạng thái kiểm định hiện tại (Local Verification sau `tdyquiz_update.zip` + Migration `0007`):**
  - `tsc --noEmit` (`bun run lint`): **PASS**
  - `tsx --test tests/unit/*.test.ts` (`bun run test`): **149/149 PASS** (gồm test hồi quy bảo mật P0/P1/P2, academic hierarchy, UMS CSV/TSV roster import, PWA & kiểm tra cấu trúc/barrel)
  - `verify:config`: **PASS** | `verify:audit`: **PASS** (`0` import Firestore/gRPC)
  - **Public Production:** Đã kết nối `tdyquiz-prod` (`quiz.tdy.io.vn`); chạy `..\migrate-d1.ps1 -Environment production -CheckReady` để áp dụng các migration mới (`0005`–`0007`) khi deploy bản cập nhật.

---

## 1. Tính năng & Bảo mật nổi bật

- **Phân quyền 3 vai trò (`owner`, `teacher`, `student`) & Cô lập đa giảng viên:**
  - Học phần dùng chung bảo vệ mapping lớp qua `owner_teacher_id` (`course_classes`), khóa nâng cấp hàng loạt và chặn rò rỉ dữ liệu liên lớp qua `activeClassIds`.
  - Allowlist phân tách `block_scope` (`allowlist` vs `global`), đồng bộ email qua `/api/auth/sync-profile`, thu hồi quyền khi hạ cấp `active ⟶ pending` và kiểm tra lại quyền truy cập học phần trên bài làm đang mở.
- **Xác thực & Chống lạm dụng (Auth & Rate Limiting):**
  - Xác thực Firebase RS256 ID Token qua `jose` (`RS256`, `iss`, `aud`, `exp`, `iat`, `auth_time`, `sub`, `email_verified`, `sign_in_provider === 'google.com'`), pre-validate cấu trúc JWT trước khi gọi JWKS cooldown.
  - Rate limit phân tầng bằng Cloudflare `[[ratelimits]]` cho unauthenticated IP, endpoint đọc, `POST /api/attempts/start` và thao tác quản trị giảng viên.
  - Bảo toàn `min_valid_auth_time` sau chu kỳ `revoke-sessions ⟶ block ⟶ unblock`.
- **Làm bài & Ngân hàng câu hỏi an toàn:**
  - Tách đáp án (`correctOptionId`, `explanation`) trước khi nộp bài; bảng điểm `attempt_results` append-only bằng trigger SQLite.
  - Autosave debounce `2000ms` kết hợp hàng đợi IndexedDB phân tách theo `userId::attemptId::questionId`, cập nhật watermark revision ngay cả khi server trả `stale: true` và dequeue có điều kiện theo `clientRevision`.
  - Import câu hỏi CSV/JSON UTF-8 BOM theo chunk tối đa `40` câu/request với SHA-256 idempotency, giới hạn cột/dòng chống DoS, và phạm vi hóa `external_code` theo từng chủ đề (`UNIQUE(topic_id, external_code)` qua migration `0005`).
- **Chống XSS & An toàn Client:**
  - Render Markdown qua `marked.lexer` thành React JSX thuần (không dùng `dangerouslySetInnerHTML`), lọc `isSafeMarkdownHref` nghiêm ngặt (chặn `javascript:`, `data:`, `\\`, control chars).
  - Bảo vệ giao diện với `AppErrorBoundary`, reset component tree theo `session.user.id`, và `AbortController` timeout (`30s`) + parse JSON an toàn trong `ApiClient`.

---

## 2. Công nghệ sử dụng

- **Frontend:** React 19, TypeScript (`strict: true`), Vite 8, `vite-plugin-pwa` (Workbox `generateSW`), Tailwind CSS v4 (`Be Vietnam Pro` + `JetBrains Mono`), React Router v7 (`react-router-dom`), `lucide-react`, `marked`
- **Backend & Persistence (Production/Staging):** Cloudflare Workers + Workers Static Assets + Cloudflare D1 (migrations `0001`–`0007`) + Cloudflare Native Rate Limiting (`[[ratelimits]]`)
- **Persistence (Demo):** LocalStorage có namespace và version (`tdyquiz:demo:v1:*`)
- **Testing & QA:** Node Test Runner (`node:test`) qua `tsx`, Miniflare D1 local, Headless Chromium E2E (`playwright-core`)

---

## 3. Cấu trúc dự án

```text
tdyquiz/
├── .github/workflows/ci.yml   # CI đa nền tảng (Ubuntu, Windows) + Browser E2E
├── docs/                      # Tài liệu phân nhóm (architecture, go-live, runbooks, templates, archive)
├── migrations/                # SQL migrations D1 (0001 → 0007)
├── public/                    # Static assets & _headers bảo mật Cloudflare Pages/Assets
├── scripts/                   # Scripts audit, config verify, D1 setup, load/restore drill
├── src/                       # Frontend React (app, components, pages/student, pages/teacher, services, utils)
├── tests/                     # Unit, D1 integration (Miniflare), smoke & browser E2E
└── worker/                    # Cloudflare Worker API router, auth/ & middleware/, D1 domain repositories
```

---

## 4. Cài đặt & Chạy Local

Dự án sử dụng **Bun** (lockfile `bun.lock`) hoặc **npm** (package name: `tdyquiz-demo`).

### Điều kiện tiên quyết
- **Node.js** `>= 22`
- **Bun** (khuyến nghị cho CI parity & `verify:audit`)

### Các lệnh phát triển & kiểm tra

```bash
# Cài đặt dependencies theo lockfile
bun install --frozen-lockfile

# Chạy môi trường phát triển Demo (cổng 3000)
bun run dev

# Kiểm tra TypeScript (strict)
bun run lint

# Kiểm tra cấu hình triển khai & cô lập namespace Rate Limit (1001..1005 vs 2001..2005)
bun run verify:config
bun run verify:staging:config

# Kiểm tra bảo mật dependency & quét zero Firestore/gRPC imports
bun run verify:audit

# Áp dụng migrations (0001 → 0007) lên Cloudflare D1 local
bun run d1:migrate:local

# Chạy toàn bộ unit, service & local D1 integration tests (149 tests)
bun run test

# Diễn tập Export/Restore D1 local & kiểm thử tải đồng thời cục bộ
bun run restore:drill:local
bun run load:test:local

# Build & kiểm tra bundle theo từng chế độ
bun run build:demo && bun run smoke:worker
bun run build:staging && bun run verify:bundle:production
bun run build:production && bun run verify:bundle:production

# Chạy bộ kiểm thử trình duyệt E2E (Demo Mode + Local Worker/D1)
bun run test:e2e
```

> **Các chế độ chạy (`VITE_APP_MODE`):**
> - **Demo Mode (`VITE_APP_MODE=demo`, `bun run build:demo`):** Chạy 100% trên trình duyệt qua `MockAuthService`, `MockDataService`, `MockDemoStore` và bộ dữ liệu mẫu `src/data/seed/**`, hiển thị `DemoModeBanner` và nút `Reset Demo Data`.
> - **Staging Mode (`--mode staging-app`, `bun run build:staging`):** Yêu cầu `.env.staging-app.local`, triển khai lên Worker staging riêng (`wrangler.staging.jsonc.example`, `namespace_id` `2001`–`2005`, `REQUIRE_RATE_LIMITS="true"`).
> - **Production Mode (`--mode production-app`, `bun run build:production` / `npm run build`):** Fail-closed nếu thiếu `.env.production-app.local` (xem `.env.example`), sử dụng `FirebaseAuthService` + `ApiDataService` gọi cùng origin `/api/*` trên Cloudflare Workers & D1 (`namespace_id` `1001`–`1005`), đồng thời Vite plugin tự động loại bỏ hoàn toàn mã mock/seed khỏi `dist/`.

---

## 5. Tài khoản Demo mặc định

| Email | Vai trò | Trạng thái | Mục đích kiểm thử |
|---|---|---|---|
| `teacher@example.test` | Giảng viên | `active` | Quản lý Accept List, thêm hàng loạt, duyệt yêu cầu, Reset Demo Data |
| `sv01@example.test` | Sinh viên (`YK24A`) | `active` | Đầy đủ quyền học tập, làm bài, autosave, reload, xem lịch sử mẫu |
| `sv02@example.test` | Sinh viên (`YK24B`) | `active` | Kiểm tra tách biệt lịch sử giữa hai sinh viên |
| `sv03@example.test` | Sinh viên (`YK24A`) | `pending` | Kiểm tra màn hình chờ giảng viên phê duyệt |
| `sv04@example.test` | Sinh viên (`DD25A`) | `blocked` | Kiểm tra màn hình tài khoản bị khóa |
| `newstudent@example.test` | Chưa có trong Accept List | `unregistered` | Kiểm tra luồng gửi yêu cầu quyền truy cập mới rồi để Giảng viên duyệt |

### Khôi phục dữ liệu Demo (Reset Demo Data)
Bạn có thể nhấn nút **Reset Demo Data** (có hộp thoại xác nhận) tại `/login` hoặc `/teacher` để khôi phục toàn bộ Accept List, yêu cầu truy cập, bài làm và lịch sử về trạng thái mẫu ban đầu.

---

## 6. Giới hạn bảo mật của Demo Mode

> **Lưu ý:** Chế độ **Demo Mode** chỉ phục vụ kiểm thử luồng nghiệp vụ trên trình duyệt, không sử dụng xác thực Google/Firebase thật và giữ dữ liệu mẫu trong bundle client (`src/data/seed/**`). Môi trường thực tế bắt buộc build ở chế độ **Staging** hoặc **Production** với Cloudflare Workers + D1 + Firebase Auth.

---

## 7. Tài liệu & Runbooks (`docs/`)

### Triển khai, Go-Live & Vận hành Production
- [`docs/architecture/API_CONTRACT.md`](docs/architecture/API_CONTRACT.md) — Đặc tả API backend `/api/*`.
- [`docs/runbooks/STAGING_DEPLOYMENT_RUNBOOK.md`](docs/runbooks/STAGING_DEPLOYMENT_RUNBOOK.md) — Cấp phát môi trường Staging tách biệt và chạy `load:test:staging`.
- [`docs/runbooks/PRODUCTION_DEPLOYMENT_RUNBOOK.md`](docs/runbooks/PRODUCTION_DEPLOYMENT_RUNBOOK.md) — Cấu hình Cloudflare D1, Firebase Auth và triển khai lên `https://quiz.tdy.io.vn`.
- [`docs/runbooks/PRODUCTION_RELEASE_RUNBOOK.md`](docs/runbooks/PRODUCTION_RELEASE_RUNBOOK.md) — Quy trình Cutover, Smoke Check, Rollback và bảo vệ nhánh `main`.
- [`docs/runbooks/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md`](docs/runbooks/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md) — Quy trình sao lưu & phục hồi 2 tầng (D1 Time Travel + `wrangler d1 export --remote`, lưu ý không dùng `--no-schema`).
- [`docs/runbooks/PRODUCTION_MONITORING_RUNBOOK.md`](docs/runbooks/PRODUCTION_MONITORING_RUNBOOK.md) — Giám sát Workers, mô hình hạn mức D1 (`scripts/d1CapacityModel.ts`) và xử lý cảnh báo `429`/`413`/`503`/`5xx`.
- [`docs/runbooks/PRODUCTION_OPERATIONS_RUNBOOK.md`](docs/runbooks/PRODUCTION_OPERATIONS_RUNBOOK.md) — Sổ tay vận hành hàng ngày và thu hồi quyền truy cập.

### Báo cáo Kiểm thử, Hardening & Kiến trúc
- [`docs/runbooks/QUESTION_BANK_100_STAGING_ACCEPTANCE.md`](docs/runbooks/QUESTION_BANK_100_STAGING_ACCEPTANCE.md) — Quy trình nghiệm thu ngân hàng 100 câu hỏi trên Staging (`Gate G-15`).
- [`docs/go-live/GO_LIVE_RELEASE_GATES.md`](docs/go-live/GO_LIVE_RELEASE_GATES.md), [`docs/go-live/GO_LIVE_READINESS_REPORT.md`](docs/go-live/GO_LIVE_READINESS_REPORT.md), [`docs/go-live/GO_LIVE_HARDENING_REPORT.md`](docs/go-live/GO_LIVE_HARDENING_REPORT.md), [`docs/go-live/GO_LIVE_ACCEPTANCE_MATRIX.md`](docs/go-live/GO_LIVE_ACCEPTANCE_MATRIX.md).
- [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md), [`docs/architecture/PRODUCTION_SECURITY_MODEL.md`](docs/architecture/PRODUCTION_SECURITY_MODEL.md), [`docs/architecture/DATA_MODEL.md`](docs/architecture/DATA_MODEL.md), [`docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md`](docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md), [`docs/architecture/ARCHITECTURE_DECISION_RECORD.md`](docs/architecture/ARCHITECTURE_DECISION_RECORD.md), [`docs/architecture/FREE_TIER_OPTIONS.md`](docs/architecture/FREE_TIER_OPTIONS.md).
- **Lịch sử các phase cũ (`docs/archive/`):** `GL43..GL45_IMPLEMENTATION_REPORT.md`, `PHASE_C0*`, `PHASE_B*`, `SLICE_*`.

---

## 8. Quy ước cập nhật từ AI Studio (`tdyquiz_update.zip`)

- Tệp `../tdyquiz_update.zip` ở thư mục cha (`rinaheart-tdyquiz/`) là gói codebase cập nhật từ **AI Studio**; chỉ giải nén/áp dụng đè vào `tdyquiz/` khi người dùng yêu cầu trực tiếp.
- Khi cập nhật từ `tdyquiz_update.zip`: giữ nguyên `../HANDOFF.md`, `wrangler.production.jsonc`, `.env*`, bỏ qua `.aistudio/`, chạy lại kiểm định (`bun run lint`, `bun run test`, `bun run verify:config`, `bun run verify:audit`) và dùng `../migrate-d1.ps1` để kiểm tra/áp dụng các D1 migration mới (nếu có).

---

## 9. Giấy phép (License)

Dự án nội bộ (`"private": true` trong `package.json`), không phát hành công khai dưới giấy phép mã nguồn mở.
