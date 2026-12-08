# PHASE 0 — ARCHITECTURE BASELINE & RESTRUCTURING VALIDATION (`TDYQUIZ`)

- **Ngày thực hiện:** `2026-12-08` (`UTC+7`)
- **Workspace audit:** `d:\Project\GAntigravity\Projects_Active\TdyCompany\TdyQuiz\rinaheart-tdyquiz\tdyquiz\`
- **Phạm vi:** Read-only baseline audit & validation cho lộ trình tái cấu trúc 4 Phase (KHÔNG thay đổi source code, `migrations/0001..0007`, `package.json`, `bun.lock`, hoặc hạ tầng deploy).
- **Khuyến nghị cuối cùng:** **CONDITIONAL GO**

---

## 1. Executive Summary

Quá trình audit Phase 0 xác nhận **hướng tái cấu trúc tổng thể là hoàn toàn khả thi và mang lại giá trị cao**, đặc biệt ở việc tách `shared/` để chấm dứt 23 import xuyên tầng từ `worker/` sang `src/`, tách tầng Unit test vs Miniflare D1 Integration test để đưa vòng lặp phản hồi nhanh xuống dưới `5s`, và bổ sung route-level `React.lazy` để giảm chi phí tải JavaScript ban đầu trên mobile (`360px`–`430px`).

### 5 phát hiện cốt lõi từ số liệu thực đo

1. **Ranh giới `worker/ ⟶ src/` bị xâm lấn có hệ thống nhưng `0` circular dependency:** `14` tệp dưới `worker/` có **23 dòng import** trỏ vào `7` module nguồn dưới `src/`, bao gồm cả 2 interface DTO (`BulkAddAllowlistResult`, `QuestionListFilter`) đang nằm sai tầng tại `src/services/interfaces/dataService.ts`. Đồ thị `src/` + `worker/` hiện có **`0` circular dependencies**.
2. **`worker/utils/lessonParser.ts` (98 dòng) KHÔNG phải bản sao trùng lặp của `src/utils/lessonParser.ts` (712 dòng):** Kiểm tra mã nguồn xác nhận `worker/utils/lessonParser.ts` là **Worker HTTP Error Adapter** bọc `ApiHttpError(400, ...)` quanh lõi parser thuần ở `src/utils/lessonParser.ts`. Quyết định đúng là **Shared Core + giữ Worker Adapter**, không gộp mù quáng.
3. **Tách Unit Test & Integration Test giảm thời gian vòng lặp nhanh từ `~191–376s` xuống `3,35s`:** `19` tệp pure unit (`119` tests, gồm `16` tệp trong `tests/unit/` và `3` tệp `src/utils/*.test.ts` hiện đang bị bỏ sót ngoài `bun run test`) chạy hết **`3.354ms` (`3,63s` wall-clock)** bằng `tsx --test` — đạt mục tiêu `< 5s` mà không cần đổi runner sang `bun:test` hay giảm độ phủ. Ngược lại, `9` tệp Miniflare D1 Integration chứa `54` tests mất **`376,25s` (`6m16s`)**.
4. **Bundle Production đang dồn một khối duy nhất `841,04 kB` JS:** Vì `src/app/router.tsx` import tĩnh toàn bộ `14` trang Student + Teacher/Owner, `dist/assets/index-tov_6s2N.js` đạt **`841,04 kB` raw** (`217,16 kB` gzip / `172,11 kB` brotli) với PWA precache `22` entries (`965,13 KiB`). Lazy-load 5 route Giảng viên và tách hợp lý route Sinh viên sẽ giảm tải ban đầu rõ rệt mà không đổi authorization backend.
5. **Thiếu `.git` repository trong thư mục dự án:** Cả `tdyquiz/` và thư mục cha `rinaheart-tdyquiz/` đều chưa khởi tạo `.git` (`git_in_tdyquiz = False`, `git_in_parent = False`). Cần thiết lập cơ chế snapshot/Git trước khi bắt đầu Phase 1 để bảo đảm khả năng rollback theo từng Slice.

---

## 2. Git & Environment Baseline

| Thành phần | Giá trị thực đo | Ghi chú |
|---|---|---|
| **Git Repository** | Không tìm thấy `.git` | Cả `tdyquiz\` (`False`) và `rinaheart-tdyquiz\` (`False`) đều không phải Git working tree; không thể đọc `branch`/`HEAD commit`/`git status` |
| **Package Name & Type** | `tdyquiz-demo` (`"private": true`, `"type": "module"`) | `package.json` |
| **Node.js** | `v26.13.0` | Khai báo CI dùng Node `22` |
| **Bun** | `1.4.5` | Lockfile duy nhất: `bun.lock` |
| **Wrangler CLI** | `4.171.0` | `devDependencies` |
| **Vite / TypeScript / PWA** | `vite@8.4.1` (cài `^8.3.0`), `typescript@^7.0.2`, `vite-plugin-pwa@2.0.0` | `tsc --noEmit`, Rolldown bundler |
| **Test Runner hiện hành** | `tsx@4.21.0` chạy `node:test` (`tsx --test`) | Không dùng `bun:test` |

### Danh sách Scripts hiện có (`package.json` — 26 scripts)

| Nhóm | Script | Lệnh hiện tại |
|---|---|---|
| **Dev & Build** | `dev`, `dev:worker`, `preview`, `clean` | `vite --port=3000 --host=0.0.0.0`, `wrangler dev --local --port 8787`, `vite preview`, `rm -rf dist server.js` |
| | `build`, `build:demo`, `build:staging`, `build:production` | `vite build --mode {production-app, demo-app, staging-app}` |
| **Lint & Test** | `lint` | `tsc --noEmit` |
| | `test` | `tsx --test tests/unit/*.test.ts` |
| | `test:e2e`, `smoke:worker` | `tsx tests/e2e/browserE2e.ts`, `tsx tests/smoke/workerSmoke.ts` |
| **Verify Gates** | `verify:bundle:production`, `verify:config`, `verify:staging:config`, `verify:audit` | `tsx scripts/verifyProductionBundle.ts`, `verifyDeploymentConfig.ts [--staging]`, `verifyDependencyAudit.ts` |
| **D1 & Ops** | `d1:migrate:{local,staging,remote}`, `d1:setup:{prod,staging}` | `wrangler d1 migrations apply ...`, `tsx scripts/setupRemoteD1.ts --env={production,staging}` |
| | `restore:drill:local`, `load:test:{local,staging}`, `deploy:staging` | `tsx scripts/{restoreDrillLocal,loadTestHarness,loadTestStaging}.ts`, `wrangler deploy` |

> **Phát hiện CI (`.github/workflows/ci.yml`):** Workflow CI hiện có 2 jobs (`verify` trên `ubuntu-latest` + `windows-latest`, `browser-e2e` trên `ubuntu-24.04`). Dòng 47 ghi tên step `"Apply local D1 migrations (0001–0006)"` trong khi thực tế `migrations/` đã có 7 tệp (`0001`–`0007`). Sẽ đồng bộ label ở Phase 4.

---

## 3. Test Baseline

Tất cả số liệu dưới đây được chạy và đo trực tiếp trong Phase 0:

| Hạng mục kiểm thử | Lệnh thực thi | Tests | Pass | Fail | Skip | Thời gian thực đo | Trạng thái |
|---|---|---|---|---|---|---|---|
| **TypeScript Strict** | `bun run lint` (`tsc --noEmit`) | — | — | 0 | — | `3.01s` (`3.009ms`) | **PASS** |
| **Utility Suites (ngoài `bun run test`)** | `bun x tsx --test src/utils/*.test.ts` | 22 | 22 | 0 | 0 | `476ms` runner / `884ms` tổng | **PASS** |
| **Nhóm Pure Unit đầy đủ (16 trong `tests/unit/` + 3 trong `src/utils/`)** | `bun x tsx --test <19 pure files>` | 119 | 119 | 0 | 0 | `3,35s` (`3.354ms`) / `3,63s` tổng | **PASS** |
| **Nhóm 9 tệp Miniflare D1 Integration** | `bun x tsx --test <9 D1 files>` | 54 | 54 | 0 | 0 | `376,25s` (`376.251ms`) | **PASS** |
| **Production Build** | `bun run build:production` | — | — | — | — | `1,68s` Vite / `6,83s` tổng | **PASS** |
| **Production Bundle Isolation** | `bun run verify:bundle:production` | 38 sentinels | PASS | 0 violations | — | `797ms` | **PASS** |

- **Tổng hợp độ phủ unit + integration hiện có:** `119 + 54 = 173` tests (`97 + 54 = 151` tests đang thuộc `bun run test`, cộng `22` tests trong `src/utils/*.test.ts` hiện chưa nằm trong `bun run test`). Toàn bộ **173/173 PASS**, `0` fail, `0` skip.
- **Các suite chưa chạy trong Phase 0 (cần chạy khi xác nhận Phase 4 hoặc Go-Live):**
  - `bun run smoke:worker` (`tests/smoke/workerSmoke.ts`)
  - `bun run test:e2e` (`tests/e2e/browserE2e.ts` — đòi hỏi isolated Chromium `/tmp/tdyquiz-pw` hoặc local browser path)
  - `bun run load:test:local` & `bun run load:test:staging`

---

## 4. Current Dependency Graph

### 4.1. Thống kê phụ thuộc xuyên tầng (`worker/ ⟶ src/`)

Phân tích AST/regex import trên toàn bộ `src/` (66 tệp) và `worker/` (21 tệp) ghi nhận **`0` circular dependencies** (`NONE`) và **23 import xuyên tầng** từ `worker/` sang `src/`:

```text
worker/api/businessRoutes.ts           ──⟶ src/types/domain.ts
worker/auth/accountLifecycle.ts        ──⟶ src/types/domain.ts, src/utils/email.ts, worker/utils/lessonParser.ts
worker/auth/d1AccountStateReader.ts    ──⟶ src/types/domain.ts, src/utils/email.ts
worker/auth/firebaseTokenVerifier.ts   ──⟶ src/utils/email.ts
worker/auth/ownerBootstrap.ts          ──⟶ src/utils/email.ts
worker/middleware/authMiddleware.ts    ──⟶ src/types/domain.ts, src/utils/email.ts
worker/repositories/academicHierarchy  ──⟶ src/types/domain.ts, src/utils/email.ts, worker/utils/lessonParser.ts
worker/repositories/attemptRepository  ──⟶ src/types/domain.ts, src/utils/quiz.ts, src/utils/scoring.ts
worker/repositories/businessRepoShared ──⟶ src/types/domain.ts, src/utils/quiz.ts
worker/repositories/classAccessRepo    ──⟶ src/types/domain.ts, src/services/interfaces/dataService.ts (BulkAddAllowlistResult), src/utils/email.ts
worker/repositories/questionBankRepo   ──⟶ src/types/domain.ts, src/services/interfaces/dataService.ts (QuestionListFilter)
worker/services/questionImportService  ──⟶ src/types/domain.ts, worker/utils/csvParser.ts
worker/utils/csvParser.ts              ──⟶ src/utils/csvParser.ts (re-export barrel)
worker/utils/lessonParser.ts           ──⟶ src/utils/lessonParser.ts (adapter + re-export)
```

### 4.2. Barrel Exports hiện tại

1. `worker/repositories/businessRepository.ts`: Re-export public symbols từ `businessRepositoryShared.ts`, `classAccessRepository.ts`, `questionBankRepository.ts`, `attemptRepository.ts` (được kiểm tra tự động bởi `tests/unit/repoStructureAndBarrel.test.ts`). Lưu ý: `academicHierarchyRepository.ts` **chưa** đi qua barrel này mà được `businessRoutes.ts` import trực tiếp.
2. `worker/utils/csvParser.ts`: Re-export 4 hàm từ `src/utils/csvParser.ts`.

### 4.3. Điểm nghẽn phụ thuộc phát hiện được

- **Xâm lấn tầng Service Interface:** `classAccessRepository.ts` và `questionBankRepository.ts` import type `BulkAddAllowlistResult` và `QuestionListFilter` từ `src/services/interfaces/dataService.ts` — nghĩa là Backend đang phụ thuộc ngược vào hợp đồng tầng Client Service!
- **`tsconfig.json` dùng chung cấu hình DOM:** `tsconfig.json` có `"lib": ["ES2022", "DOM", "DOM.Iterable"]` và không có `include`/`files` tách riêng `worker/` hay `shared/`. Vì vậy TypeScript không tự bắt được lỗi nếu `shared/` hoặc `worker/` vô tình dùng `window`/`document`.

---

## 5. Proposed Dependency Graph

Mục tiêu kiến trúc 3 tầng **một chiều tuyệt đối**:

```text
┌────────────────────────────────────────────────────────────────────┐
│                    shared/ (Zero React / DOM / D1 / CF)            │
│   shared/types/*  <──  shared/domain/{quiz,scoring,lesson,csv,email} │
└───────────────▲────────────────────────────────────▲───────────────┘
                │                                    │
┌───────────────┴──────────────────┐  ┌──────────────┴───────────────┐
│        src/ (Frontend SPA)       │  │   worker/ (Cloudflare API)   │
│ app/ ⟶ features/ ⟶ services/     │  │ http/ ⟶ auth/ + domains/     │
│ utils/ (DOM, IndexedDB, format)  │  │ utils/ (ApiHttpError adapters)│
└──────────────────────────────────┘  └──────────────────────────────┘
```

**Quy tắc ràng buộc bắt buộc (được khóa bằng Automated Gate ở Phase 4):**
1. `shared/` tuyệt đối KHÔNG import từ `src/` hoặc `worker/`.
2. `shared/` tuyệt đối KHÔNG import `react`, `react-dom`, `firebase`, `@cloudflare/*`, hoặc sử dụng `window`, `document`, `localStorage`, `indexedDB`, `DOMParser`.
3. `worker/` tuyệt đối KHÔNG import bất kỳ file nào thuộc `src/`.
4. Không tồn tại circular dependency ở mọi tầng (`0` cycles).

---

## 6. Shared Domain Extraction Assessment

Kết quả kiểm tra tĩnh 13 tệp ứng viên trong `src/types/` và `src/utils/`:

| Tệp hiện tại | Imports nội bộ | DOM / React | Consumers (`src` / `worker`) | Quyết định Phase 1 | Đích đến đề xuất |
|---|---|---|---|---|---|
| `src/types/domain.ts` (594 dòng) | Không | `0` DOM / `0` React | `40` / `10` | **Tách có chọn lọc** | `65` types dùng chung + `2` DTO từ `dataService.ts` ⟶ `shared/types/` (`auth.ts`, `academic.ts`, `question.ts`, `attempt.ts`, `index.ts`). Giữ `10` UI-only types ở `src/types/` + giữ `src/types/domain.ts` làm barrel tương thích. Đánh dấu `2` unused types (`AttemptReviewPolicy`, `QuestionDifficulty`) để kiểm tra trước khi dọn. |
| `src/utils/email.ts` (103) | `domain.ts` | `0` DOM / `0` React | `4` / `7` | **Chuyển `shared/`** | `shared/domain/validation/email.ts` (giữ barrel `src/utils/email.ts`). |
| `src/utils/quiz.ts` (695) | `domain.ts` | `0` DOM / `0` React | `7` / `2` | **Chuyển `shared/`** | `shared/domain/quiz/` (tách hoặc giữ nguyên thuần `quiz.ts`, giữ barrel `src/utils/quiz.ts`). |
| `src/utils/scoring.ts` (184) | `domain.ts`, `quiz.ts` | `0` DOM / `0` React | `2` / `1` | **Chuyển `shared/`** | `shared/domain/scoring/scoring.ts` (giữ barrel `src/utils/scoring.ts`). |
| `src/utils/csvParser.ts` (154) | Không | `0` DOM / `0` React | `3` / `1` | **Chuyển `shared/`** | `shared/domain/validation/csvParser.ts` (dùng chung cho `worker/services/questionImportService.ts` và `src/utils/markdown.ts`). |
| `src/utils/lessonParser.ts` (712) | Không | `0` DOM / `0` React | `4` / `1` | **Chuyển lõi pure** | `shared/domain/lesson/` (xem Mục 7 — giữ adapter `worker/utils/lessonParser.ts`). |
| `src/utils/autosaveQueue.ts` (257) | `domain.ts` | **IndexedDB (`hasDOM=true`)** | `2` / `0` | **GIỮ ở `src/`** | Thuộc browser storage layer, chỉ Client sử dụng. |
| `src/utils/persistence.ts` (132) | Không | **`localStorage` (`hasDOM=true`)** | `2` / `0` | **GIỮ ở `src/`** | Thuộc browser storage layer. |
| `src/utils/autosave.ts` (282) | `domain.ts` | Timer client | `1` / `0` | **GIỮ ở `src/`** | State coordinator cho `AttemptPage`, không có consumer phía Worker. |
| `src/utils/format.ts` (54) | `domain.ts` | `0` DOM | `9` / `0` | **GIỮ ở `src/`** | Chỉ format nhãn tiếng Việt trên UI. |
| `src/utils/accountMetrics.ts` (150) | `domain.ts` | `0` DOM | `3` / `0` | **GIỮ ở `src/`** | Chỉ phục vụ UI `/account`. |
| `src/utils/pagination.ts` (118) | Không | `0` DOM | `3` / `0` | **GIỮ ở `src/`** | Chỉ phục vụ UI `PaginationBar` & `QuestionBankPage`. |
| `src/utils/markdown.ts` (90) | `marked`, `csvParser.ts` | `0` DOM | `1` / `0` | **GIỮ ở `src/`** | Chỉ phục vụ UI `MarkdownContent.tsx`, có dependency ngoài `marked`. |

> **Phân loại chi tiết `src/types/domain.ts` (77 exports):**
> - **65 types dùng chung `worker/` & `src/`:** `UserRole`, `AccessStatus`, `AuthResolutionStatus`, `Difficulty`, `AttemptMode`, `AppUser`, `AllowlistEntry`, `AllowlistInput`, `AccessRequest`, `CreateAccessRequestInput`, `Topic`, `TopicWithStats`, `Lesson`, `Chapter`, `Course`, `QuestionOption`, `Question`, `StudentQuestionPayload`, `QuizConfig`, `Attempt`, `AttemptResponse`, `StartAttemptInput`, `StartCourseExamInput`, `ActiveAttemptPayload`, `SaveResponseInput`, `SaveResponseResult`, `GradedQuestionItem`, `AttemptResultPayload`, `AttemptHistoryRow`, `StudentDashboardSummary`, `TeacherDashboardSummary`, `ManagedClass`, `ClassInput`, `TeacherAccountSummary`, `AssignTeacherInput`, `CourseSetupInput`, `ChapterSetupInput`, `LessonSetupInput`, `TopicSetupInput`, `QuestionStatus`, `QuestionInput`, `ManagedQuestion`, `MissingImportLessonError`, `QuestionImportPreview`, `QuestionImportCommitInput`, `QuestionImportCommitResult`, `StudentClass`, `StudentClassInput`, `StudentMemberStatus`, `StudentClassMember`, `StudentClassMemberInput`, `BulkStudentClassMembersResult`, `RosterImportInitialStatus`, `BulkStudentRosterImportInput`, `BulkStudentRosterClassSummary`, `BulkStudentRosterImportResult`, `AcceptStudentClassMembersResult`, `CourseLesson`, `CourseLessonsSyncResult`, `CourseSectionStatus`, `CourseSection`, `CourseSectionInput`, `SectionEnrollment`, `EnrollFromClassInput`, `EnrollFromClassResult`.
> - **10 types chỉ thuộc `src/`:** `AttemptStatus`, `DemoClass`, `AuthSession`, `AccessRequestStatus`, `DifficultyAllocation`, `DifficultyShortage`, `StartAttemptConfigInput`, `BulkEmailParseResult`, `QuestionImportPreviewRow`, `ImportLessonStat`.
> - **2 types chưa có consumer:** `AttemptReviewPolicy`, `QuestionDifficulty`.

---

## 7. Lesson Parser Compatibility Assessment

### So sánh trực tiếp hai tệp

| Tiêu chí | `src/utils/lessonParser.ts` (`712` dòng) | `worker/utils/lessonParser.ts` (`98` dòng) |
|---|---|---|
| **Trách nhiệm** | Pure parser & validator: (1) cú pháp `B01 - Tên bài học`, (2) tách/ghép chuẩn tên tiếng Việt (`lastName`, `firstName`, `fullName`), (3) bulk parser 3–4 cột thành viên & 4–5 cột UMS CSV/TSV roster (`\uFEFF` BOM, RFC 4180 quotes, Unicode header normalization). | HTTP Error Adapter cho Cloudflare Worker: re-export toàn bộ 9 symbols & 8 types từ `src/utils/lessonParser.ts` + cung cấp 3 wrapper `parseLessonLinesOrThrow`, `parseStudentMemberLinesOrThrow`, `parseStudentRoster4ColOrThrow` ném `ApiHttpError(400, ...)` kèm `{ details: { errors } }`. |
| **Dependencies** | `0` imports (100% pure TypeScript). | `../api/httpError` (`ApiHttpError`) + `../../src/utils/lessonParser`. |
| **Edge cases đã xử lý** | Chống BOM `\uFEFF`, dấu gạch ngang `-`/`–`/`—`/`:` ở `Bxx`, tự nhận diện header 3/4/5 cột có dấu/không dấu tiếng Việt, `looksLikeStudentCode`, trùng mã SV/email theo từng lớp. | Chuyển mảng `errors` thành `400 LESSON_SYNTAX_ERROR` / `STUDENT_MEMBER_PARSE_ERROR` / `STUDENT_ROSTER_PARSE_ERROR`, chặn input rỗng bằng `400 VALIDATION_ERROR`. |
| **Consumers** | `CoursesLessonsTab.tsx`, `StudentClassesTab.tsx`, `mockAuthService.ts`, `mockDataService.ts`, `tests/unit/academicHierarchy.test.ts`, `worker/utils/lessonParser.ts`. | `worker/auth/accountLifecycle.ts`, `worker/repositories/academicHierarchyRepository.ts`, `worker/repositories/classAccessRepository.ts`. |

### Quyết định kiến trúc có căn cứ

Chọn **Phương án 2 (Shared Core + giữ Worker Adapter riêng)**:
1. Di chuyển lõi pure (`712` dòng) từ `src/utils/lessonParser.ts` sang `shared/domain/lesson/` (giữ nguyên toàn bộ logic RFC 4180, chuẩn tên tiếng Việt và thông điệp lỗi tiếng Việt không thay đổi 1 ký tự hành vi).
2. **Giữ nguyên `worker/utils/lessonParser.ts` (`98` dòng)** như HTTP error adapter mỏng, chỉ đổi đường dẫn import từ `../../src/utils/lessonParser` sang `../../shared/domain/lesson`.
3. Giữ compatibility re-export tại `src/utils/lessonParser.ts` trong giai đoạn chuyển tiếp để không làm gãy bất kỳ UI component, mock service hay integration test nào.

---

## 8. Test Architecture Assessment

Kiểm kê toàn bộ **`31` tệp test** (`28` trong `tests/` + `3` trong `src/utils/`):

| Tầng kiểm thử | Số tệp | Số test | Thời gian thực đo | Danh sách tệp |
|---|---|---|---|---|
| **Pure Unit Tests (không cần Miniflare/Wrangler)** | `19` (`16` trong `tests/unit/` + `3` trong `src/utils/`) | `119` | `3,35s` | `authSession`, `autosave`, `autosaveQueue`, `businessLogic`, `d1AccountStateReader`, `d1CapacityModel`, `firebaseTokenVerifier`, `loadTestStaging`, `mockServices`, `productionServices`, `pwaIntegration`, `questionImport`, `repoStructureAndBarrel`, `setupRemoteD1`, `workerApi`, `workerSmokeProcess`, + `src/utils/{accountMetrics,pagination,quizConfig}.test.ts` |
| **D1 & Worker Integration Tests (Miniflare + Wrangler)** | `9` (đang nằm lẫn trong `tests/unit/`) | `54` | `376,25s` | `academicHierarchy`, `architectureAuditRegression`, `d1AuthIntegration`, `d1BusinessIntegration`, `gfmTableImport`, `gl43Hardening`, `goLiveHardening`, `phaseC0Hardening`, `securityHardeningRegression` |
| **Worker Process Smoke** | `2` (`tests/smoke/`) | `1` entrypoint + helper | — | `workerSmoke.ts` (`465` dòng), `workerProcess.ts` (`366` dòng) |
| **Browser E2E** | `1` (`tests/e2e/`) | `5` nhóm kịch bản (`GL43-05`) | — | `browserE2e.ts` (`1.433` dòng) |

### Đề xuất cấu hình Script (chưa sửa `package.json` trong Phase 0)

- **Giữ runner `tsx --test`** (vì toàn bộ 31 tệp viết bằng `node:test` + `tsx` và `miniflare` chạy trên Node; chuyển sang `bun test` không đảm bảo tương thích với `miniflare` và `tsx` hooks).
- **Cấu trúc đề xuất cho Phase 1 (Slice 1A):**
  - `test:unit`: `"tsx --test tests/unit/*.test.ts"` (sau khi chuyển 9 tệp Miniflare sang `tests/integration/` và 3 tệp `src/utils/*.test.ts` sang `tests/unit/` ⟶ chạy `119` tests trong **`~3,4s`**, đạt chuẩn `< 5s` mà không mất test nào).
  - `test:integration`: `"tsx --test tests/integration/*.test.ts"` (chạy trọn vẹn `54` tests Miniflare D1).
  - `test`: `"bun run test:unit && bun run test:integration"` (giữ 100% ngữ nghĩa kiểm định tổng thể cho CI).
  - `test:all`: `"bun run test && bun run smoke:worker"`.

> **Lưu ý:** `productionServices.test.ts` và `setupRemoteD1.test.ts` có tham chiếu chuỗi `wrangler` nhưng không khởi chạy Miniflare/Wrangler daemon (thuộc nhóm pure unit chạy nhanh).

---

## 9. Bundle & Mobile Performance Baseline

### 9.1. Chỉ số Production Bundle thực đo (`bun run build:production`)

| Artifact (`dist/`) | Raw Size | Gzip Size | Brotli Size | Ghi chú |
|---|---|---|---|---|
| `dist/assets/index-tov_6s2N.js` | `841,04 kB` (`821,33 KiB`) | `217,16 kB` (`210,59 KiB`) | `172,11 KiB` | **Initial JS & Largest Chunk** (chứa toàn bộ 14 route Student + Teacher) |
| `dist/assets/index-nV71IVI6.css` | `60,50 kB` (`59,08 KiB`) | `11,68 kB` (`11,25 KiB`) | `9,22 KiB` | Tailwind CSS v4 + Design System tokens |
| `dist/assets/workbox-window.prod.es5-Bd17z0YL.js` | `5,65 kB` (`5,52 KiB`) | `2,20 kB` (`2,15 KiB`) | `1,90 KiB` | PWA client registration |
| `dist/workbox-835c8c05.js` + `dist/sw.js` | `24,09 KiB` | `8,39 KiB` | `7,56 KiB` | Workbox SW runtime (`22` precache entries = `965,13 KiB`) |
| `dist/index.html` + `dist/manifest.webmanifest` | `2,74 KiB` | `1,21 KiB` | `0,94 KiB` | SPA shell + PWA manifest |

### 9.2. Đánh giá Route Lazy-Loading & Bảo vệ Mobile (`360px`–`430px`)

- **Ứng viên Lazy-load ưu tiên cao (Teacher/Owner — 5 routes, sinh viên không bao giờ truy cập):** `/teacher` (`TeacherDashboardPage` `314` dòng), `/teacher/allowlist` (`AllowlistPage` `853`), `/teacher/requests` (`AccessRequestsPage` `299`), `/teacher/questions` (`QuestionBankPage` `1.426`), `/teacher/setup` (`OwnerSetupPage` `1.291` + `StudentClassesTab` `1.112` + `CourseSectionsTab` `904` + `CoursesLessonsTab` `483`).
- **Nhóm Student (`7` routes):** `/student`, `/catalog`, `/topic/:topicId`, `/attempt/:attemptId`, `/result/:attemptId`, `/history`, `/account`. Có thể lazy-load nhưng phải đặt `Suspense` fallback đồng màu nền `#F8FAF8` (skeleton phẳng theo `DESIGN.md`) để không gây nháy trắng trên mobile, và giữ nguyên `ProtectedRoute` (`key={session.user.id}`) để không làm mất trạng thái làm bài hay IndexedDB autosave queue.
- **Nhóm Auth/Core (`3` routes):** `/login`, `/pending`, `*` nên giữ nhẹ hoặc preload mượt.
- **Tiêu chí đo ở Phase 1 (Slice 1C):** So sánh đủ 5 chỉ số (`Initial JS`, `Teacher chunk`, `AttemptPage chunk`, `Largest chunk`, `CSS`, kèm `gzip` + `brotli`), bảo đảm `AttemptPage` trên mobile tải nhanh hơn hiện tại.

---

## 10. Large Files Refactoring Matrix

Thang đánh giá áp dụng theo thực tế kỹ thuật (KHÔNG ép cứng `350` dòng/file): `< 300` Bình thường | `300–500` Theo dõi | `500–800` Đánh giá tách | `> 800` Bắt buộc audit | `> 1.000` Phải có quyết định Giữ nguyên hoặc Kế hoạch tách.

| Tệp (`dòng`) | Trách nhiệm chính | Coupling / Rủi ro | Test Coverage | Quyết định & Ranh giới tách khuyến nghị |
|---|---|---|---|---|
| `src/services/mock/mockDataService.ts` (`3.302`) | Tổng hợp 4 việc: Mock state, Seed clone, Business rules, và Demo Repository triển khai 49 methods của `IDataService` | Rất lớn, dễ lệch với Worker; phải giữ isolation trong `vite.config.ts` | `mockServices.test.ts`, `academicHierarchy.test.ts` | **TÁCH (Phase 3D):** Giữ Facade `MockDataService` + tách `services/mock/repositories/{academic,access,questionBank,attempt}Repository.ts` trên `MockDemoStore`. |
| `worker/repositories/questionBankRepository.ts` (`3.086`) | Catalog read, Topic stats, Course/Chapter/Lesson/Topic setup, Question CRUD, Import Preview/Commit SHA-256 | Lỗi một phần dễ ảnh hưởng chunk idempotency hoặc RLS giảng viên | `questionImport`, `gfmTableImport`, `phaseC0`, `securityHardening` | **TÁCH (Phase 3B):** Tách thành `catalogQueries.ts`, `questionCrud.ts`, `questionImportRepo.ts`. |
| `worker/repositories/academicHierarchyRepository.ts` (`2.908`) | Lớp SV + UMS Roster sync (`0007`), Courses/Lessons sync, Course Sections + Enrollments + 3-level locks | Cao; liên kết trực tiếp `student_class_members` ⇄ `email_allowlist` ⇄ `d1AccountStateReader` | `academicHierarchy`, `architectureAuditRegression` | **TÁCH (Phase 3B):** Tách thành `studentClassesRepo.ts`, `courseLessonsRepo.ts`, `courseSectionsRepo.ts`. |
| `worker/repositories/classAccessRepository.ts` (`2.464`) | Classes, Teachers, Allowlist, Access Requests & đồng bộ `student_class_members` | Cao; nhiều transaction đồng bộ `block_scope` | `d1AuthIntegration`, `d1BusinessIntegration`, `securityHardening` | **TÁCH (Phase 3C):** Tách thành `classManagementRepo.ts`, `allowlistRepo.ts`, `accessRequestsRepo.ts`. |
| `worker/repositories/attemptRepository.ts` (`1.957`) | Start Practice/Course-Exam, Active Attempt, Monotonic Save, Submit Lease `30s`, Result Review Policy, Dashboards | Rất cao; đụng trực tiếp chấm điểm & snapshot bất biến | `phaseC0Hardening`, `architectureAuditRegression`, `gl43Hardening` | **TÁCH (Phase 3C):** Tách thành `attemptStartRepo.ts`, `attemptExecutionRepo.ts`, `attemptDashboardRepo.ts`. |
| `worker/api/businessRoutes.ts` (`1.727`) | Router thủ công cho 25+ endpoints `/api/*`, auth gate, rate-limit dispatch | Thấp nếu tách theo prefix URL, giữ nguyên `dispatchBusinessApiRoute` | `workerApi`, `d1BusinessIntegration`, `gl43Hardening` | **TÁCH (Phase 3A):** Tách thành 6 route modules dưới `worker/http/routes/`. |
| `worker/auth/accountLifecycle.ts` (`1.458`) | Khởi tạo session D1, sync profile email, giữ toàn vẹn identity | Rất nhạy cảm bảo mật (`SEC-02`, `SEC-03`, `SEC-10`) | `d1AuthIntegration`, `securityHardeningRegression` | **GIỮ NGUYÊN (Phase 1–2):** Cohesion cao; chỉ xem xét tách helper nhỏ ở Phase 3 nếu thật sự cần. |
| `worker/auth/ownerBootstrap.ts` (`1.143`) | One-time Owner Bootstrap nguyên tử + rate limit NAT-safe | Rất nhạy cảm bảo mật (`StaleAuthTimeError`, atomic lock) | `d1AuthIntegration`, `phaseC0Hardening` | **GIỮ NGUYÊN:** Đơn trách nhiệm rõ ràng (Owner Bootstrap), không tách vụn. |
| `src/pages/teacher/QuestionBankPage.tsx` (`1.426`) | Danh sách câu hỏi, filter, modal tạo/sửa, modal import CSV/JSON 2 bước | Trung bình–Cao; vừa sửa `axe-core` & stepper `04b` | `browserE2e`, Playwright DOM audit (`41/41`) | **TÁCH (Phase 2B):** `QuestionFiltersBar`, `QuestionEditorModal`, `QuestionImportStepperModal`, hook `useQuestionBank`. |
| `src/pages/teacher/OwnerSetupPage.tsx` (`1.291`) | Shell 6 tabs `/teacher/setup` + chứa inline JSX của 2 tab `(Legacy)` + tab Teachers | Thấp–Trung bình | `browserE2e`, Playwright DOM audit | **TÁCH (Phase 2C):** Đưa 3 tab inline thành `TeachersTab`, `LegacyClassesTab`, `LegacyCurriculumTab` giống 3 tab `hierarchy/`. |
| `src/pages/student/AttemptPage.tsx` (`1.263`) | Làm bài thi, `AutosaveCoordinator` + IndexedDB queue, Desktop sidebar, Mobile bottom sheet, ConfirmDialog | Rất cao (trải nghiệm thi cốt lõi trên mobile `360px`–`430px`) | `autosave`, `autosaveQueue`, `browserE2e`, `axe-core` | **TÁCH (Phase 2A):** `useAttemptAutosave` hook + `QuestionNavigatorSheet` + `AttemptQuestionCard`. |
| `src/pages/student/CatalogPage.tsx` (`1.116`) | Danh sách học phần + filter cho cả Ôn tập & Thi tổng hợp 20/30 câu | Thấp–Trung bình | `browserE2e`, `axe-core` | **TÁCH (Phase 2C):** Tách `PracticeCatalogSection` & `CourseExamSection`. |
| `src/pages/teacher/hierarchy/StudentClassesTab.tsx` (`1.112`) | Quản lý Lớp SV + modal paste 3–4 cột + CSV/TSV UMS import + Accept pending | Trung bình; giữ nguyên `#roster-csv-file-input` `aria-label` | `academicHierarchy`, `axe-core` | **TÁCH (Phase 2D):** Tách `RosterImportModal` & `StudentMembersDrawer`. |
| `src/pages/teacher/hierarchy/CourseSectionsTab.tsx` (`904`) | Tạo LHP, gán lớp SV/nhóm nhỏ, phân quyền Enrollment 3 cấp | Trung bình | `academicHierarchy`, `architectureAuditRegression` | **THEO DÕI / TÁCH NHẸ (Phase 2D):** Tách `EnrollmentPermissionsModal` nếu phát triển thêm. |
| `src/pages/student/TopicPage.tsx` (`892`) | Chi tiết bài học + cấu hình `QuizConfig` động (Dễ/TB/Khó) | Thấp | `quizConfig.test.ts`, `browserE2e` | **THEO DÕI:** Cohesion ổn định; giữ nguyên ở Phase 1–2. |
| `src/pages/teacher/AllowlistPage.tsx` (`853`) | Bảng Accept List, phân trang, bulk email, khóa/mở khóa/revoke sessions | Thấp | `browserE2e`, `axe-core` | **THEO DÕI:** Giữ nguyên ở Phase 1–2. |
| `src/services/production/apiDataService.ts` (`852`) | Client HTTP cho 49 methods của `IDataService` + import chunk retry/backoff | Thấp–Trung bình | `productionServices`, `questionImport` | **THEO DÕI / TÁCH Ở PHASE 3D:** Tách song song nếu tách `IDataService`. |
| `worker/repositories/businessRepositoryShared.ts` (`793`) | Constants (`EXPECTED_SCHEMA_TABLES`), audit statement, 3-level access evaluator, readiness check | Thấp | `repoStructureAndBarrel`, `architectureAuditRegression` | **GIỮ NGUYÊN:** File nền dùng chung hợp lý. |
| `src/data/seed/questions.ts` (`1.281`) & `epidemiologyTestQuestions.ts` (`1.141`) | Dữ liệu câu hỏi mẫu tĩnh cho Demo Mode | Bằng 0 (đã strip ở Prod build) | `businessLogic`, `gfmTableImport` | **QUYẾT ĐỊNH GIỮ NGUYÊN:** Dữ liệu tĩnh thuần túy, tách file không cải thiện kiến trúc. |

---

## 11. Phase 1–4 Revised Roadmap (Slice-by-Slice)

Mỗi Phase được chia thành các **Slice độc lập**. Quy tắc: **1 Slice = 1 tập thay đổi nguyên tử = 1 kiểm định đầy đủ = 1 điểm checkpoint/rollback rõ ràng**.

### Phase 1 — Foundation (`4 Slices độc lập`)

| Slice | Phạm vi (Scope) | Phụ thuộc | Rủi ro | Điều kiện tiên quyết | Tiêu chí chấp nhận (Acceptance Criteria) | Rollback & Tệp bị ảnh hưởng |
|---|---|---|---|---|---|---|
| **Slice 1A: Tách tầng kiểm thử** | Chuyển 9 tệp Miniflare sang `tests/integration/`; chuyển 3 tệp `src/utils/*.test.ts` sang `tests/unit/`; thêm `test:unit` (`<5s`) & `test:integration` vào `package.json`. | Không | Thấp | Tạo backup/Git baseline trước khi sửa | `bun run test:unit` pass **119/119** (`< 5s`); `bun run test:integration` pass **54/54**; `bun run test` pass **173/173**; `lint` PASS. | Revert `tests/` moves & `package.json`. Tệp: `package.json`, `tests/{unit,integration}/*`, `src/utils/*.test.ts`. |
| **Slice 1B: Tạo `shared/` & Cắt `worker ⟶ src`** | Tạo `shared/types/` + `shared/domain/{email,quiz,scoring,csv,lesson}`; giữ adapter `worker/utils/lessonParser.ts`; giữ compatibility barrel tại `src/types/domain.ts`, `src/utils/{email,quiz,scoring,csvParser,lessonParser}.ts`; xóa 23 import `worker/ ⟶ src/`. | Nên làm sau 1A | Trung bình (import path, `vite` prod isolation) | 1A xanh | `worker/` có **0** import tới `src/`; `shared/` có **0** import tới `src/`, `worker/`, React, DOM, D1; `lint`, `test`, `build:production`, `verify:bundle:production` PASS. | Giữ compatibility barrel nên chỉ cần revert imports `worker/`. Tệp: `shared/**`, `worker/**`, compatibility barrels ở `src/`. |
| **Slice 1C: Route-level `React.lazy`** | Chuyển 5 route Teacher & nhóm route Student hợp lý sang `React.lazy` + `Suspense` fallback `#F8FAF8` trong `src/app/router.tsx`. | Không | Trung bình (flash UI trên mobile, mất state khi lazy loading) | Baseline bundle từ Phase 0 | Đo `Initial JS`, `AttemptPage chunk`, `Teacher chunk`, `CSS` (raw/gzip/brotli); giữ nguyên `ProtectedRoute` key & autosave; test thủ công/E2E trên `360×800` không flash trắng. | Khôi phục static import trong `src/app/router.tsx`. Tệp: `src/app/router.tsx`, fallback component. |
| **Slice 1D: Di chuyển Stitch assets & Audit doc** | Di dời `stitch_tdyquiz_uiux_redesign/` ⟶ `docs/design/stitch/`, dời `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` ⟶ `docs/architecture/`; cập nhật `README.md`, `DESIGN.md`, `repoStructureAndBarrel.test.ts`. | Nên làm cuối Phase 1 | Rất thấp | Không ảnh hưởng runtime code | `repoStructureAndBarrel.test.ts` PASS; mọi link trong `README.md` & `DESIGN.md` hợp lệ; `build:production` PASS. | Di chuyển ngược thư mục + revert 3 doc files. |

### Phase 2 — Frontend Modularization (`4 Slices độc lập`)

Tổ chức theo nghiệp vụ trước: `src/features/{student,teacher,auth,system}/`, chỉ tạo thư mục con khi số lượng file thực sự đòi hỏi.

- **Slice 2A (`AttemptPage`):** Tách `useAttemptAutosave`, `QuestionNavigatorSheet`, `AttemptQuestionCard`. *Acceptance:* `autosave` + `autosaveQueue` pass, E2E luồng chọn đáp án ⟶ offline IndexedDB ⟶ online flush ⟶ reload ⟶ submit pass, `axe-core` `0` vi phạm ở `360×800` & `1280×800`.
- **Slice 2B (`QuestionBankPage`):** Tách `QuestionFiltersBar`, `QuestionEditorModal`, `QuestionImportStepperModal`. *Acceptance:* import CSV/JSON 40 câu/lô pass, `axe-core` `0` vi phạm.
- **Slice 2C (`OwnerSetupPage` & `CatalogPage`):** Tách 3 inline tabs khỏi `OwnerSetupPage` (`TeachersTab`, `LegacyClassesTab`, `LegacyCurriculumTab`) và tách `CatalogPage` thành Practice vs Exam sections. *Acceptance:* tách biệt chế độ Ôn tập/Kiểm tra & 6 tabs Setup giữ nguyên hành vi + `axe-core` `0` vi phạm.
- **Slice 2D (`StudentClassesTab` & `src/features/` routing):** Tách `RosterImportModal` ở `StudentClassesTab`, gom các trang theo `src/features/{student,teacher,auth,system}/` và cập nhật `repoStructureAndBarrel.test.ts`. *Acceptance:* UMS 4–5 cột import pass, toàn bộ route hoạt động 100%, `verify:bundle:production` PASS.

### Phase 3 — Backend & Mock Modularization (`4 Slices độc lập`)

- **Slice 3A (`businessRoutes.ts`):** Tách router thành 6 module dưới `worker/http/routes/` (`readinessAuth`, `access`, `hierarchy`, `catalog`, `questionBank`, `attempt`), giữ nguyên signature `dispatchBusinessApiRoute`.
- **Slice 3B (`questionBankRepository` + `academicHierarchyRepository`):** Chia nhỏ theo ranh giới read/CRUD/import và classes/lessons/sections; giữ compatibility barrel `worker/repositories/businessRepository.ts`.
- **Slice 3C (`classAccessRepository` + `attemptRepository`):** Chia nhỏ theo classes/allowlist/requests và start/execution/dashboard; giữ barrel `businessRepository.ts` & toàn bộ `54` Miniflare D1 integration tests xanh.
- **Slice 3D (`mockDataService.ts`):** Tách thành `MockDataService` Facade + `src/services/mock/repositories/{academic,access,questionBank,attempt}Repository.ts` dùng `MockDemoStore`; xác minh `vite.config.ts` (`isProductionMode` block `/services/mock/`) vẫn loại bỏ 100% mã mock (`verify:bundle:production` `0` violations).

### Phase 4 — Architecture Enforcement & Release Hygiene (`3 Slices độc lập`)

- **Slice 4A:** Viết automated gate test khóa ranh giới dependency (`worker/ ↛ src/`, `shared/ ↛ src/|worker/|DOM|React|CF`, `0` cycles, barrel parity).
- **Slice 4B:** Bổ sung script/check kiểm soát kích thước bundle (`Initial JS`, `AttemptPage`, `CSS`, gzip/brotli) và cập nhật `.github/workflows/ci.yml` (sửa label `0001–0007`, tách step `test:unit` trước `test:integration` để fail-fast trong `< 5s`).
- **Slice 4C:** Full regression (`lint`, `test:unit`, `test:integration`, `smoke:worker`, `restore:drill:local`, `test:e2e`, `verify:bundle:production`, `axe-core` Desktop/Mobile) + cập nhật `docs/architecture/ARCHITECTURE.md`, `HANDOFF.md`, `CHANGELOG.md` và kiểm tra `..\export-clean-zip.ps1`.

---

## 12. Risk & Rollback Matrix

| Rủi ro kỹ thuật | Mức độ | Tác động | Biện pháp phòng ngừa | Chiến lược Rollback |
|---|---|---|---|---|
| **Chưa có `.git` để rollback theo commit** | **Cao** | Khó hoàn tác nhanh nếu sửa nhầm nhiều tệp | Khởi tạo Git local (`git init` + baseline commit) hoặc tạo bản sao zip sạch bằng `export-clean-zip.ps1` **trước Slice 1A** | `git reset --hard <commit-trước-slice>` hoặc khôi phục từ bản snapshot zip baseline |
| **Gãy Production Bundle Isolation (`vite.config.ts`)** | **Cao** | Lọt mã mock/seed vào `dist/` nếu đổi tên thư mục `src/services/mock/` hoặc `src/data/seed/` | Giữ nguyên path `/services/mock/` và `/data/seed/` bên trong `src/`, hoặc đồng bộ trước rule ở `createProductionBundleIsolationPlugin`; luôn chạy `build:production && verify:bundle:production` sau mỗi Slice | Revert Slice; `verify:bundle:production` chặn ngay ở build/CI |
| **Gãy `repoStructureAndBarrel.test.ts`** | **Trung bình** | Test cấu trúc fail khi di dời `src/pages/student/*` hoặc `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` | Chỉ đổi vị trí những file đó ở **Slice 1D / Slice 2D** đi kèm cập nhật chính xác assertion trong `repoStructureAndBarrel.test.ts` | Revert Slice tương ứng |
| **Vỡ imports trên các test tích hợp & E2E** | **Trung bình** | `tests/` đang import sâu vào `src/utils/*`, `src/services/*`, `worker/repositories/*` | Duy trì compatibility barrel tại đường dẫn cũ xuyên suốt Phase 1–3; chỉ dọn barrel khi mọi consumer đã chuyển xong | Không xóa module/barrel cũ cho tới khi `tsc --noEmit` & toàn bộ `173` tests pass |
| **Hồi quy Autosave / Offline Queue / Focus khi tách `AttemptPage` & `React.lazy`** | **Cao** | Mất câu trả lời đang chọn hoặc nháy trắng trên mobile (`360px`–`430px`) | Tách `AttemptPage` thành Slice 2A riêng biệt; chạy lại toàn bộ nhóm E2E D (`Autosave Browser Cases`) & `axe-core` trước khi gộp | Revert riêng Slice 2A hoặc 1C không ảnh hưởng backend |
| **Chậm hoặc treo khi chạy Miniflare D1 bằng `bun test`** | **Trung bình** | Sai khác runtime giữa `bun:test` và `node:test` + `miniflare` | Giữ `tsx --test` cho cả `test:unit` và `test:integration` | Giữ nguyên command `tsx --test` |

---

## 13. Acceptance Criteria (Bảo toàn 10 Tiêu chí Bất biến của TdyQuiz)

Mọi Slice từ Phase 1 ⟶ Phase 4 chỉ được coi là **DONE** khi thỏa mãn đồng thời 10 tiêu chí sau:

1. **Auth & Session Integrity:** Không thay đổi Firebase RS256 verification, `block_scope`, `min_valid_auth_time`, và `ownerBootstrap`.
2. **Phân quyền 3 cấp:** `evaluateThreeLevelTopicAccess` (`CourseAllowed AND SectionAllowed AND EnrollmentAllowed`) cho kết quả đồng nhất 100% giữa UI, Worker API và Mock (`architectureAuditRegression.test.ts` pass).
3. **API Contracts (`/api/*`):** Giữ nguyên toàn bộ URL, HTTP method, status code và JSON schema phản hồi.
4. **D1 Schema & Migrations:** Không sửa `migrations/0001`–`0007`, không tạo migration mới trong quá trình tái cấu trúc cấu trúc code; `restore:drill:local` vẫn xác nhận `27` bảng, `7` triggers, `0` vi phạm FK.
5. **Tiến độ làm bài & Autosave:** Không làm rớt đáp án chọn, revision monotonic (`stale: true`), hàng đợi offline IndexedDB hoặc lease lock nộp bài `30s`.
6. **Quy tắc chấm điểm & Review Policy:** Không thay đổi `gradeAttempt` và `applyAttemptResultReviewPolicy` (`exam_summary_only` vẫn ẩn đáp án đúng sau khi nộp đề kiểm tra).
7. **Import/Export Ngân hàng câu hỏi & UMS Roster:** Import 40 câu/lô SHA-256 idempotent, bảng GFM Markdown an toàn XSS, và import CSV/TSV 4–5 cột UMS hoạt động nguyên vẹn.
8. **Workflow Sinh viên & Giảng viên:** Bảo toàn trọn vẹn 6 bước Sinh viên (Ôn tập & Kiểm tra) và 4 tầng quản trị Giảng viên/Owner.
9. **Hiệu năng & Trải nghiệm Mobile-first (`360px`–`430px`):** `0` tràn khung ngang, `0` vi phạm `axe-core`, đo lường cải thiện kích thước chunk sau `React.lazy`.
10. **Zero Cost / Free Tier:** Không thêm phụ thuộc trả phí, không mở rộng ngoài Cloudflare Workers/D1 Free Tier + Firebase Spark (`verify:audit` = `0` Firestore/gRPC imports).

---

## 14. Final Recommendation: `CONDITIONAL GO`

- **Phán quyết:** **`CONDITIONAL GO`** — Codebase đủ khỏe mạnh (`0` circular dependencies, `173/173` tests pass, `tsc --noEmit` `0` errors) để tái cấu trúc dần theo từng Slice an toàn.
- **2 Điều kiện cần thỏa trước khi mở Slice 1A:**
  1. Thiết lập checkpoint kiểm soát phiên bản (tạo Git repo cục bộ + baseline commit, hoặc xuất snapshot zip sạch bằng `..\export-clean-zip.ps1`) để bảo đảm khả năng rollback tức thời.
  2. Bạn xác nhận cho phép bắt đầu với **Slice 1A — Test Layer Separation** (rủi ro thấp nhất: tách `tests/integration/` khỏi `tests/unit/` và kéo `src/utils/*.test.ts` vào `test:unit`, đưa vòng lặp test nhanh về **`3,35s`**).
