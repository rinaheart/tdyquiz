# HANDOFF — TdyQuiz Session Summary

- **Ngày tạo:** `2026-12-07 07:24` (`UTC+7`)
- **Cập nhật gần nhất:** `2026-12-07 08:28` (`UTC+7`)
- **Workspace chính:** `d:\Project\GAntigravity\Projects_Active\TdyCompany\TdyQuiz\rinaheart-tdyquiz\tdyquiz\`
- **Thư mục cha:** `d:\Project\GAntigravity\Projects_Active\TdyCompany\TdyQuiz\rinaheart-tdyquiz\`
- **Quy định gói cập nhật:** `tdyquiz_update.zip` ở thư mục cha là gói codebase cập nhật từ **AI Studio**; chỉ giải nén/áp dụng khi người dùng yêu cầu trực tiếp (luôn giữ lại `HANDOFF.md`, `wrangler.production.jsonc`, `.env*` và bỏ qua `.aistudio/`).

---

## 1. Các mốc đã hoàn thành trong session

1. **Security Audit & Hardening (`SEC-01` ⟶ `SEC-19`):**
   - Áp dụng đầy đủ bản vá bảo mật backend/frontend/CI (`migrations/0005_scope_external_code_per_topic.sql`, `securityHardeningRegression.test.ts`, rate-limit, RBAC cô lập đa giảng viên, JWT pre-validation, autosave revision monotonicity).
2. **Kiến trúc Học vụ 4 Tầng (`Lớp SV ⟶ Học phần & Bài học B01..Bxx ⟶ Lớp học phần ⟶ Ngân hàng câu hỏi`):**
   - Thêm `migrations/0006_academic_hierarchy_v2.sql` (giữ nguyên `0001..0005`), `src/utils/lessonParser.ts` + `worker/utils/lessonParser.ts`, `worker/repositories/academicHierarchyRepository.ts`, `worker/auth/d1AccountStateReader.ts` (cô lập quyền học theo `section_enrollments ⟶ course_sections ⟶ courses`).
   - Hỗ trợ import JSON 11 cột (`topic` `B01`..`B08`, `tags`) trong `worker/services/questionImportService.ts` & `QuestionBankPage.tsx`.
   - Giao diện 3 tab quản trị trong `src/pages/teacher/hierarchy/` (`StudentClassesTab.tsx`, `CoursesLessonsTab.tsx`, `CourseSectionsTab.tsx`) + `tests/unit/academicHierarchy.test.ts`.
3. **Kiểm toán & Sửa lỗi UI/UX + WCAG (`axe-core` + `/frontend-design`):**
   - Tạo `src/components/common/ModalDialog.tsx` (`aria-labelledby`, `Escape`, focus trap/restore) và chuẩn hóa `:focus-visible` trong `src/index.css`.
   - Sửa toàn bộ nhãn form (`htmlFor`/`id`, `aria-label`), tràn ngang Mobile `390px` tại `/teacher/setup`, nâng tương phản `#8A9996` ⟶ `#5A6B68`, chuẩn hóa `<main>`/`<aside aria-label>`/heading order và điều hướng tab bàn phím.
   - Đã xác nhận `29/29` lượt quét `axe-core` đạt `0` vi phạm trước bước giải nén `tdyquiz_update.zip`.
4. **Logo, Favicon & Bộ Icon PWA:**
   - Tạo `src/components/common/TdyQuizLogo.tsx` (thay thế `ClipboardCheck` ở `AppShell.tsx`, `LoginPage.tsx`, `PendingAccessPage.tsx`), `public/favicon.svg` (light/dark adaptive `#0B5D56`/`#FFFFFF`), `public/favicon-{16x16,32x32}.png`, `public/favicon.ico`, `public/apple-touch-icon.png`, và `public/icons/icon-{192,512,maskable-512}.png`.
5. **Sửa lỗi Cloudflare Workers Production Build (`verify:bundle:production`):**
   - Bổ sung `'__TDYQUIZ_PROD_BUILD__': JSON.stringify(isProductionMode)` trong `vite.config.ts` và tách `createProductionServices()` trong `src/services/serviceFactory.ts` để Rolldown loại bỏ hoàn toàn stub mock khỏi production bundle.
6. **Cập nhật codebase từ `tdyquiz_update.zip`:**
   - Giải nén ghi đè `187` tệp và dọn `46` tệp cũ đã di chuyển/thay thế (`docs/*.md` vào `docs/{architecture,archive,go-live,runbooks}/`, `src/pages/*.tsx` sinh viên vào `src/pages/student/`, `worker/authSession.ts` vào `worker/auth/authSession.ts`, xóa `public/manifest.webmanifest` vì chuyển sang `vite-plugin-pwa@2.0.0`).
   - Giữ nguyên cấu hình cục bộ `wrangler.production.jsonc`.
   - Thêm PWA (`vite-plugin-pwa`, Workbox `generateSW`, `PWAInstallButton.tsx`, `OfflineIndicator.tsx`, `usePWAInstall.ts`, `pwaIntegration.test.ts`), tách `worker/repositories/*` + `repoStructureAndBarrel.test.ts`.
7. **Script đóng gói & Changelog:**
   - Tạo `export-clean-zip.ps1` (UTF-8 with BOM) xuất gói `tdyquiz-yyyyMMdd-HHmm.zip` sạch.
   - Cập nhật `tdyquiz/CHANGELOG.md` tới mốc `[v20261206-2233]`.
8. **Script Migration, Cập nhật `tdyquiz_update.zip` & Đóng gói (`2026-12-07 08:28`):**
   - Tạo `migrate-d1.ps1` ở thư mục cha để kiểm tra pending migrations, tự động backup (`--remote`, không dùng `--no-schema`), áp dụng migration mới và kiểm tra `PRAGMA foreign_key_check` / số bảng & trigger.
   - Giải nén cập nhật `tdyquiz_update.zip` (`189` tệp, bỏ qua `17` mục `.aistudio/`, giữ nguyên `HANDOFF.md` và `wrangler.production.jsonc`): bổ sung `migrations/0007_student_roster_import_sync.sql` (nhập danh sách sinh viên CSV/TSV UMS, tách `last_name`/`first_name`, đồng bộ Accept List) và `docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md`.
   - Ghi quy định `tdyquiz_update.zip` vào `d:\Project\GAntigravity\AGENTS.md`, `tdyquiz/README.md` và `HANDOFF.md`.
   - Thêm `dev-dist/` vào `tdyquiz/.gitignore` và `$excludedDirNames` của `export-clean-zip.ps1`; cập nhật `export-clean-zip.ps1` đóng gói kèm `HANDOFF.md`.
   - Cập nhật `tdyquiz/CHANGELOG.md` (`[v20261207-0828]`) và `tdyquiz/README.md` (`v20261207-0828`).

---

## 2. Trạng thái kiểm tra gần nhất (sau `tdyquiz_update.zip`)

| Kiểm tra | Kết quả | Ghi chú |
| --- | --- | --- |
| `bun install --frozen-lockfile` | **PASS** | `288` packages (`+ vite-plugin-pwa@2.0.0`) |
| `bun run lint` (`tsc --noEmit`) | **PASS** | `0` lỗi |
| `bun run test` (`tsx --test tests/unit/*.test.ts`) | **PASS** | **145/145** (`0` fail, `0` skip) |
| `bun run build:production` + `verify:bundle:production` | **PASS** | Chạy với biến CI dummy; `violations: []`, `0` source maps |
| `bun run verify:config` | **PASS** | Đủ `.env.example`, `_headers`, `wrangler.*.example` |
| `bun run build:demo` | **PASS** | `1734` modules, sinh `dist/sw.js` & `dist/manifest.webmanifest` |

### Kiểm tra sau cập nhật `tdyquiz_update.zip` (`2026-12-07 08:08`)

| Kiểm tra | Kết quả | Ghi chú |
| --- | --- | --- |
| `bun run lint` (`tsc --noEmit`) | **PASS** | `0` lỗi |
| `bun run verify:config` | **PASS** | `production` & `staging` isolation PASS |
| `bun run verify:audit` | **PASS** | `0` import Firestore/gRPC trong `src/`, `worker/`, `dist/` và Worker bundle |
| `bun run test` (`tsx --test tests/unit/*.test.ts`) | **PASS** | **149/149** (`0` fail, `0` skip) — gồm `0007` UMS roster import & sync |

---

## 3. Việc cần làm tiếp ở session mới

1. **Phát hành & Đồng bộ thủ công:**
   - Giải nén gói `tdyquiz-yyyyMMdd-HHmm.zip` (đã loại trừ `dev-dist/`, `.wrangler/`, `node_modules/`, `dist/`, bí mật và kèm sẵn `HANDOFF.md`) để đẩy lên GitHub hoặc nạp vào AI Studio khi cần.
   - Chạy `.\migrate-d1.ps1 -Environment production -CheckReady` (hoặc `staging`) ở thư mục cha để sao lưu và áp dụng migration `0005`–`0007` lên D1 remote trước/khi deploy.
2. **Kiểm tra bổ sung (nếu cần):** Chạy lại `axe-core` trên các UI mới (`PWAInstallButton`, `OfflineIndicator`, `src/pages/student/`, UMS roster import ở `StudentClassesTab`).
