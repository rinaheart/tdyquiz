# PHASE 1A — TEST LAYER SEPARATION REPORT (`TDYQUIZ`)

- **Ngày thực hiện:** `2026-12-08` (`UTC+7`)
- **Phạm vi:** Phase 1 / Slice 1A — Tách tầng kiểm thử (`Pure Unit` vs `Miniflare D1 Integration`) trên nền Git baseline an toàn.
- **Trạng thái:** **PASS (173/173 tests, 0 lỗi TypeScript, 0 violations Production bundle)**

---

## 1. Git Baseline Commit

- **Trạng thái `.git` trước Slice 1A:** Thư mục gốc `tdyquiz/` và các thư mục cha trực tiếp chưa có `.git` riêng (`D:\Project\GAntigravity\.git` không track tệp nào của `tdyquiz/`, `PARENT_TRACKED_COUNT=0`).
- **Khởi tạo & bảo vệ `.gitignore`:**
  - Khởi tạo Git repository tại `tdyquiz/` trên branch `main` (`git init -b main`).
  - Bổ sung quy tắc loại trừ tệp cấu hình/credential vào `.gitignore`: `firebase-applet-config.json`, `*credentials*.json`, `*.p12`, `*.pfx` (giữ nguyên toàn bộ quy tắc cũ gồm `.dev.vars.*`, `.staging-tokens*`, `wrangler.production.jsonc`, `wrangler.staging.jsonc`, `backups/`, `.wrangler/`, `dist/`, `dev-dist/`, `node_modules/`).
  - Quét toàn bộ `224` tệp chuẩn bị stage: `SECRET_SCAN_HITS=0`, không có tệp credential hay `.sql` backup nào lọt vào Git.
- **Baseline Commit Hash:** `aa93f912e7fb8d236ad56d55313994f75657968e`
  - Message: `chore(baseline): initialize git baseline before phase 1a`

---

## 2. Files Moved (`12` tệp)

### 2.1. Di chuyển `9` tệp Miniflare D1 Integration (`tests/unit/ ⟶ tests/integration/`)

Giữ nguyên `100%` nội dung, test cases, fixtures và assertions (`R100` trên `git diff`):

| # | Tệp nguồn | Tệp đích | Độ giống `git mv` |
|---|---|---|---|
| 1 | `tests/unit/academicHierarchy.test.ts` | `tests/integration/academicHierarchy.test.ts` | `R100` (`100%`) |
| 2 | `tests/unit/architectureAuditRegression.test.ts` | `tests/integration/architectureAuditRegression.test.ts` | `R100` (`100%`) |
| 3 | `tests/unit/d1AuthIntegration.test.ts` | `tests/integration/d1AuthIntegration.test.ts` | `R100` (`100%`) |
| 4 | `tests/unit/d1BusinessIntegration.test.ts` | `tests/integration/d1BusinessIntegration.test.ts` | `R100` (`100%`) |
| 5 | `tests/unit/gfmTableImport.test.ts` | `tests/integration/gfmTableImport.test.ts` | `R100` (`100%`) |
| 6 | `tests/unit/gl43Hardening.test.ts` | `tests/integration/gl43Hardening.test.ts` | `R100` (`100%`) |
| 7 | `tests/unit/goLiveHardening.test.ts` | `tests/integration/goLiveHardening.test.ts` | `R100` (`100%`) |
| 8 | `tests/unit/phaseC0Hardening.test.ts` | `tests/integration/phaseC0Hardening.test.ts` | `R100` (`100%`) |
| 9 | `tests/unit/securityHardeningRegression.test.ts` | `tests/integration/securityHardeningRegression.test.ts` | `R100` (`100%`) |

### 2.2. Di chuyển `3` tệp Utility Unit Test (`src/utils/ ⟶ tests/unit/`)

Chỉ cập nhật đường dẫn import tương đối (không thay đổi test case hay assertion nào):

| # | Tệp nguồn | Tệp đích | Thay đổi import path |
|---|---|---|---|
| 10 | `src/utils/accountMetrics.test.ts` | `tests/unit/accountMetrics.test.ts` | `'./accountMetrics.ts'` ⟶ `'../../src/utils/accountMetrics'` |
| 11 | `src/utils/pagination.test.ts` | `tests/unit/pagination.test.ts` | `'./pagination'` ⟶ `'../../src/utils/pagination'` |
| 12 | `src/utils/quizConfig.test.ts` | `tests/unit/quizConfig.test.ts` | `'./quiz'` ⟶ `'../../src/utils/quiz'`; `'../types/domain'` ⟶ `'../../src/types/domain'` |

---

## 3. Package Scripts Changed (`package.json`)

Giữ nguyên runner `tsx --test` (`node:test`), không dùng `bun:test`, không thêm dependency, không đổi `bun.lock`:

**Trước (`package.json`):**
```json
"lint": "tsc --noEmit",
"test": "tsx --test tests/unit/*.test.ts",
"test:e2e": "tsx tests/e2e/browserE2e.ts",
```

**Sau (`package.json`):**
```json
"lint": "tsc --noEmit",
"test:unit": "tsx --test tests/unit/*.test.ts",
"test:integration": "tsx --test tests/integration/*.test.ts",
"test": "bun run test:unit && bun run test:integration",
"test:all": "bun run test && bun run smoke:worker",
"test:e2e": "tsx tests/e2e/browserE2e.ts",
```

> Glob `tests/unit/*.test.ts` và `tests/integration/*.test.ts` hoạt động ổn định qua `tsx --test` trên Windows (đã chạy PASS thực tế) và chuẩn POSIX/bash trên Ubuntu.

---

## 4. CI Changes

- **Không sửa `.github/workflows/ci.yml`** trong Slice 1A theo nguyên tắc phạm vi hẹp.
- Do `bun run test` nay chạy tuần tự `test:unit && test:integration`, job CI hiện tại vẫn tự động chạy đủ toàn bộ **173/173 tests** (`119` unit + `54` integration) mà không bỏ sót bất kỳ kiểm thử nào.
- Việc tách step `test:unit` / `test:integration` riêng và cập nhật nhãn `0001–0007` trên CI được lên lịch ở Phase 4B.

---

## 5. Test Results và Execution Time

Tất cả lệnh dưới đây được chạy tuần tự sau khi di chuyển tệp và sửa `package.json`:

| Thứ tự | Lệnh | Tests | Pass | Fail | Skip | Thời gian thực đo | Đánh giá |
|---|---|---|---|---|---|---|---|
| 1 | `bun run lint` (`tsc --noEmit`) | — | — | 0 | — | `2.639ms` (`2,64s`) | **PASS** |
| 2 | `bun run test:unit` | **119** (`9` suites) | **119** | 0 | 0 | `4.353,94ms` runner / `4.833ms` wall | **PASS (`< 5s`)** |
| 3 | `bun run test:integration` | **54** | **54** | 0 | 0 | `456.968,40ms` runner / `458.735ms` wall | **PASS** |
| 4 | `bun run test` (chạy nối `test:unit && test:integration`) | **173** | **173** | 0 | 0 | Unit `9.376,29ms` + Integration `372.178,66ms` / `382.588ms` wall | **PASS (`173/173`)** |

---

## 6. Production Build Results

| Thứ tự | Lệnh | Kết quả | Chi tiết thực đo |
|---|---|---|---|
| 5 | `bun run build:production` | **PASS** | `1734` modules transformed, Vite build `5,14s` (`29,98s` wall); `dist/assets/index-tov_6s2N.js` = `841,04 kB` (`217,16 kB` gzip); `dist/assets/index-nV71IVI6.css` = `60,50 kB` (`11,68 kB` gzip); PWA precache `22` entries (`965,13 KiB`). |
| 6 | `bun run verify:bundle:production` | **PASS** | `distHeadersPresent: true`, `checkedFiles: 7`, `totalDistFiles: 16`, `sourceMapFilesCount: 0`, `sentinelCount: 38`, `violations: []`. |

---

## 7. Git Diff Summary

Kết quả `git show --stat -M 481d3827e5dfc735f3e63112b81fd3853336823c`:

```text
 package.json                                                    | 5 ++++-
 tests/{unit => integration}/academicHierarchy.test.ts           | 0
 tests/{unit => integration}/architectureAuditRegression.test.ts | 0
 tests/{unit => integration}/d1AuthIntegration.test.ts           | 0
 tests/{unit => integration}/d1BusinessIntegration.test.ts       | 0
 tests/{unit => integration}/gfmTableImport.test.ts              | 0
 tests/{unit => integration}/gl43Hardening.test.ts               | 0
 tests/{unit => integration}/goLiveHardening.test.ts             | 0
 tests/{unit => integration}/phaseC0Hardening.test.ts            | 0
 tests/{unit => integration}/securityHardeningRegression.test.ts | 0
 {src/utils => tests/unit}/accountMetrics.test.ts                | 2 +-
 {src/utils => tests/unit}/pagination.test.ts                    | 2 +-
 {src/utils => tests/unit}/quizConfig.test.ts                    | 4 ++--
 13 files changed, 8 insertions(+), 5 deletions(-)
```

---

## 8. Confirmation về các Thành phần Bất biến

Xác nhận qua `git diff --stat -M` và lịch sử commit:

- Không thay đổi `src/` ngoài việc di chuyển `3` tệp `*.test.ts` sang `tests/unit/`.
- Không thay đổi `worker/`.
- Không thay đổi `migrations/0001`–`0007` hay D1 schema.
- Không thay đổi API contract `/api/*`, authentication/authorization, hay business logic.
- Không thêm/xóa dependency và không thay đổi `bun.lock`.
- Không có secrets trong Git (`firebase-applet-config.json` & credential patterns đã được ignore).
- Không mất bất kỳ test case nào (`173/173 PASS`, tăng +22 tests vào luồng `bun run test` so với 151 trước đây do đã gom `3` tệp `src/utils/*.test.ts`).

---

## 9. Slice 1A Commit Hash

- **Baseline Commit:** `aa93f912e7fb8d236ad56d55313994f75657968e` (`chore(baseline): initialize git baseline before phase 1a`)
- **Slice 1A Commit:** `481d3827e5dfc735f3e63112b81fd3853336823c` (`refactor(test): separate unit and integration suites`)

---

## 10. Remaining Issues

1. **Các Slice tiếp theo chưa thực hiện (dừng đúng phạm vi Slice 1A):**
   - **Slice 1B:** Tạo `shared/` và loại bỏ `23` import `worker/ ⟶ src/`.
   - **Slice 1C:** Route-level `React.lazy` trong `src/app/router.tsx`.
   - **Slice 1D:** Di chuyển `stitch_tdyquiz_uiux_redesign/` và `TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`.
2. **Kiểm định ngoài phạm vi Slice 1A:** `bun run smoke:worker`, `bun run test:e2e` chưa chạy trong lượt này (dùng ở Phase 4 / trước phát hành).
3. **Git remote & deploy:** Chưa cấu hình remote hay thực hiện `git push` / `wrangler deploy`.
