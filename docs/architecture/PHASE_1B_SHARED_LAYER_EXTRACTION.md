# PHASE 1B — SHARED LAYER EXTRACTION REPORT (`TDYQUIZ`)

- **Ngày hoàn thành:** `2026-12-08` (`UTC+7`)
- **Repository / Branch:** `rinaheart/tdyquiz` · branch `main`
- **Phạm vi:** Phase 1 / Slice 1B — Tạo tầng `shared/`, loại bỏ toàn bộ `24` câu lệnh `worker/ ⟶ src/` trên `14` tệp `worker/`, giữ `7` compatibility barrels ở `src/`, bổ sung AST boundary test `tests/unit/sharedLayerBoundary.test.ts`.
- **Trạng thái nghiệm thu:** **PASS toàn phần (`10/10` cổng kiểm định PASS, `0` lỗi TypeScript, `177/177` tests PASS)**

---

## 1. Kết quả Thực hiện từng Group

| Group | Phạm vi triển khai | Kết quả kiểm định sau Group | Trạng thái |
|---|---|---|---|
| **Pre-Check & Plan Checkpoint** | Kiểm tra branch `main`, 3 commits Slice 1A, `TRACKED_SENSITIVE_COUNT=0`; chỉnh số liệu AST chính xác (`24` statements trên `14` files) & ghi chú `@babel/parser` trong `PHASE_1B_EXTRACTION_PLAN.md`; commit riêng plan checkpoint (`f2606eb`). | `git status` sạch | **DONE** |
| **Group 1 — Shared Types & DTOs** | Tạo `shared/types/{auth,question,academic,attempt,index}.ts`; chuyển 2 DTO `BulkAddAllowlistResult`, `QuestionListFilter` từ `dataService.ts` sang `shared/types/`; giữ `AuthSession` & compatibility barrel tại `src/types/domain.ts` + re-export DTO tại `dataService.ts`; cập nhật `10` tệp Worker. | `lint`: `0` lỗi; `test:unit`: **119/119 PASS** (`4.131,61ms`) | **PASS** |
| **Group 2 — CSV Domain** | Tạo `shared/domain/csv/index.ts` (giữ nguyên RFC 4180 + DoS caps); chuyển `src/utils/csvParser.ts` thành barrel; cập nhật `questionBankRepository.ts`, `questionImportService.ts`, và `tests/unit/questionImport.test.ts` (đang import `worker/utils/csvParser`); xóa `worker/utils/csvParser.ts`. | `lint`: `0` lỗi; `test:unit`: **119/119 PASS** (`3.379,59ms`)* | **PASS** |
| **Group 3 — Email Domain** | Tạo `shared/domain/email/index.ts` (giữ nguyên `EMAIL_PATTERN`, `normalizeEmail`, `isValidEmail`, `parseBulkEmails`); chuyển `src/utils/email.ts` thành barrel; cập nhật `7` tệp Worker. | `lint`: `0` lỗi; `test:unit`: **119/119 PASS** (`3.461,90ms`) | **PASS** |
| **Group 4 — Quiz ⟶ Scoring Domain** | Làm **Quiz trước, Scoring sau**: tạo `shared/domain/quiz/index.ts` và `shared/domain/scoring/index.ts` (`scoring` import `orderQuestionOptions` từ `../quiz`; bảo toàn `100 * correctCount >= passThresholdPercent * totalQuestions` & `exam_summary_only`); giữ barrels ở `src/utils/{quiz,scoring}.ts`; cập nhật `businessRepositoryShared.ts` & `attemptRepository.ts`. | `lint`: `0` lỗi; `test:unit`: **119/119 PASS** (`3.921,23ms`) | **PASS** |
| **Group 5 — Lesson, Adapter & AST Boundary Test** | Tạo `shared/domain/lesson/index.ts` (lõi pure `712` dòng) & `shared/index.ts`; giữ `src/utils/lessonParser.ts` barrel; giữ `worker/utils/lessonParser.ts` làm `ApiHttpError` adapter trỏ sang `../../shared/domain/lesson`; tạo `tests/unit/sharedLayerBoundary.test.ts` (4 AST checks bằng `@babel/parser`). | `lint`: `0` lỗi; `sharedLayerBoundary.test.ts`: **4/4 PASS** (`1.165,55ms`); `test:unit`: **123/123 PASS** (`6.452,09ms`) | **PASS** |

> *Ghi chú Group 2:* Ở lượt chạy nền đầu tiên (`task-1112`, chạy `13.116ms`) có `1` test fail nhất thời (`118/119`), ngay sau đó kiểm tra lại trực tiếp bằng `bun run test:unit` 2 lần liên tiếp đều đạt **119/119 PASS** (`3,48s` và `3,38s`).

---

## 2. Dependency Map Trước / Sau

| Chiều phụ thuộc | Trước Slice 1B | Sau Slice 1B | Trạng thái |
|---|---|---|---|
| `worker/ ⟶ src/` (AST `import`, `import type`, `export`, `dynamic import`) | **`24` statements** trên **`14` unique Worker files** | **`0` statements** trên **`0` files** | **RESOLVED** |
| `shared/ ⟶ src/` hoặc `shared/ ⟶ worker/` | *(Chưa tồn tại)* | **`0` statements** | **PASS** |
| `shared/ ⟶ external runtime/DOM/CF/Node` | *(Chưa tồn tại)* | **`0` imports**, **`0` forbidden runtime globals** | **PASS** |
| Circular dependencies (`shared/` + `src/` + `worker/`) | `0` cycles | **`0` cycles** | **PASS** |
| `src/ ⟶ shared/` (qua 7 compatibility barrels) | — | 7 barrels trỏ 1 chiều xuống `shared/` (`39+` tệp `src/` không đổi import) | **PRESERVED** |

---

## 3. Cấu trúc `shared/` Cuối cùng

```text
shared/
├── index.ts                      # Barrel tổng export type * from './types' và các domain modules
├── types/
│   ├── auth.ts                   # UserRole, AccessStatus, AuthResolutionStatus, AppUser, Allowlist*, AccessRequest*, TeacherAccountSummary, AssignTeacherInput, BulkAddAllowlistResult, BulkEmailParseResult
│   ├── question.ts               # Difficulty, QuestionDifficulty, QuestionOption, Question, StudentQuestionPayload, QuestionStatus, QuestionInput, ManagedQuestion, QuestionListFilter, QuestionImport*, MissingImportLessonError, ImportLessonStat
│   ├── academic.ts               # DemoClass, ManagedClass, ClassInput, Course, Chapter, Lesson, Topic, TopicWithStats, *SetupInput, StudentClass*, CourseLesson*, CourseSection*, SectionEnrollment*, EnrollFromClass*, RosterImport*
│   ├── attempt.ts                # AttemptStatus, AttemptMode, AttemptReviewPolicy, QuizConfig, DifficultyAllocation, DifficultyShortage, Attempt, AttemptResponse, StartAttempt*, StartCourseExamInput, ActiveAttemptPayload, SaveResponse*, GradedQuestionItem, AttemptResultPayload, AttemptHistoryRow, StudentDashboardSummary, TeacherDashboardSummary
│   └── index.ts                  # Re-export đầy đủ types (không chứa AuthSession)
└── domain/
    ├── csv/index.ts              # normalizeEscapedNewlines, parseSemicolonTags, parseCsvMatrix, splitCsvLogicalLines
    ├── email/index.ts            # normalizeEmail, isValidEmail, hasDuplicateEmail, resolveAccessStatus, parseBulkEmails
    ├── quiz/index.ts             # DEFAULT_QUIZ_CONFIG, DIFFICULTY_*, InsufficientQuestionsError, allocateQuestionsByDifficulty, detectQuestionShortages, resolveFeasibleQuizConfig, shuffleArray, generateAttemptBlueprint, orderQuestionOptions, toStudentQuestionPayload, evaluateThreeLevelTopicAccess, generateCourseExamBlueprint
    ├── scoring/index.ts          # applyResponseRevision, isPassingScore, gradeAttempt, applyAttemptResultReviewPolicy
    └── lesson/index.ts           # validateAndParseLessonLines, splitVietnameseFullName, combineVietnameseName, resolveVietnameseNameParts, validateAndParseStudentMemberLines, normalizeStudentClassCode, validateAndParseStudentRoster4Col, validateAndParseStudentRoster + 8 parsed types
```

---

## 4. Các Compatibility Barrels được Giữ

1. `src/types/domain.ts`: `export * from '../../shared/types';` và **giữ nguyên định nghĩa `AuthSession`** tại đây.
2. `src/services/interfaces/dataService.ts`: Import & `export type { BulkAddAllowlistResult, QuestionListFilter } from '../../../shared/types';` (giữ nguyên toàn bộ `IDataService`).
3. `src/utils/csvParser.ts`: `export * from '../../shared/domain/csv';`
4. `src/utils/email.ts`: `export * from '../../shared/domain/email';`
5. `src/utils/quiz.ts`: `export * from '../../shared/domain/quiz';`
6. `src/utils/scoring.ts`: `export * from '../../shared/domain/scoring';`
7. `src/utils/lessonParser.ts`: `export * from '../../shared/domain/lesson';`

---

## 5. Danh sách Worker Imports Đã Chuyển (`14` files)

| # | Tệp | Đường dẫn cũ ⟶ Đường dẫn mới |
|---|---|---|
| 1 | `worker/api/businessRoutes.ts` | `../../src/types/domain` ⟶ `../../shared/types` |
| 2 | `worker/auth/accountLifecycle.ts` | `../../src/types/domain` ⟶ `../../shared/types`; `../../src/utils/email` ⟶ `../../shared/domain/email` |
| 3 | `worker/auth/d1AccountStateReader.ts` | `../../src/types/domain` ⟶ `../../shared/types`; `../../src/utils/email` ⟶ `../../shared/domain/email` |
| 4 | `worker/auth/firebaseTokenVerifier.ts` | `../../src/utils/email` ⟶ `../../shared/domain/email` |
| 5 | `worker/auth/ownerBootstrap.ts` | `../../src/utils/email` ⟶ `../../shared/domain/email` |
| 6 | `worker/middleware/authMiddleware.ts` | `../../src/types/domain` ⟶ `../../shared/types`; `../../src/utils/email` ⟶ `../../shared/domain/email` |
| 7 | `worker/repositories/academicHierarchyRepository.ts` | `../../src/types/domain` ⟶ `../../shared/types`; `../../src/utils/email` ⟶ `../../shared/domain/email` |
| 8 | `worker/repositories/attemptRepository.ts` | `../../src/types/domain` ⟶ `../../shared/types`; `../../src/utils/quiz` ⟶ `../../shared/domain/quiz`; `../../src/utils/scoring` ⟶ `../../shared/domain/scoring` |
| 9 | `worker/repositories/businessRepositoryShared.ts` | `../../src/types/domain` ⟶ `../../shared/types`; `../../src/utils/quiz` ⟶ `../../shared/domain/quiz` |
| 10 | `worker/repositories/classAccessRepository.ts` | `../../src/types/domain` + `../../src/services/interfaces/dataService` ⟶ `../../shared/types`; `../../src/utils/email` ⟶ `../../shared/domain/email` |
| 11 | `worker/repositories/questionBankRepository.ts` | `../../src/types/domain` + `../../src/services/interfaces/dataService` ⟶ `../../shared/types`; `../utils/csvParser` ⟶ `../../shared/domain/csv` |
| 12 | `worker/services/questionImportService.ts` | `../../src/types/domain` ⟶ `../../shared/types`; `../utils/csvParser` ⟶ `../../shared/domain/csv` |
| 13 | `worker/utils/lessonParser.ts` *(Adapter giữ nguyên)* | `../../src/utils/lessonParser` ⟶ `../../shared/domain/lesson` (giữ 3 hàm `*OrThrow` + `ApiHttpError`) |
| 14 | `worker/utils/csvParser.ts` | **Đã xóa** bằng `git rm` sau khi chuyển #11, #12 và `tests/unit/questionImport.test.ts` |

---

## 6. Boundary Test (`tests/unit/sharedLayerBoundary.test.ts`)

- **Công cụ AST sử dụng:** `@babel/parser` (`plugins: ['typescript', 'jsx']`, đã có sẵn trong `node_modules`, không thêm dependency mới). *Lý do kỹ thuật:* gói `typescript@7.0.2` (TSGo) trong project chỉ export `{ version, versionMajorMinor }`, chưa cung cấp JS `ts.createSourceFile` AST API.
- **4 test cases AST đã PASS (`1.165,55ms` độc lập / tích hợp trong `test:unit`):**
  1. `worker/ has zero AST imports or re-exports from src/ and resolves all relative imports cleanly` (`604,48ms`)
  2. `shared/ is runtime-agnostic with zero imports to src/, worker/, React, DOM, Firebase, or Cloudflare APIs` (`52,36ms` — loại bỏ `TS*` type nodes, `ImportDeclaration`, `Export*`, comments, strings và non-computed property keys để 0 false positive)
  3. `module dependency graph across shared/, src/, and worker/ has zero circular dependencies` (`609,80ms` — DFS trên toàn đồ thị `shared/` + `src/` + `worker/`)
  4. `compatibility barrels in src/ and Worker adapters preserve exact public exports` (`1,68ms`)

---

## 7. Toàn bộ Kết quả Kiểm định (`10/10` Lệnh Theo Thứ tự)

| # | Lệnh | Kết quả | Thời gian đo | Chi tiết xác minh |
|---|---|---|---|---|
| 1 | `bun run lint` | **PASS** | `2,20s` (`2.202ms`) | `tsc --noEmit`: `0` lỗi |
| 2 | `bun run test:unit` | **PASS** | `4,31s` runner (`4,76s` wall) | **123/123 PASS** (`0` fail, `0` skip, gồm 4 AST boundary tests) |
| 3 | `bun run test:integration` | **PASS** | `201,09s` runner (`201,45s` wall) | **54/54 PASS** (`0` fail, `0` skip) |
| 4 | `bun run test` | **PASS** | `178,75s` wall (`4,32s` + `173,60s`) | **177/177 PASS** |
| 5 | `bun run verify:config` | **PASS** | `473ms` | Production `.env.example`, `public/_headers`, rate-limit isolation |
| 6 | `bun run verify:staging:config` | **PASS** | `589ms` | Staging config & cross-env isolation |
| 7 | `bun run verify:audit` | **PASS** | `4.149ms` | `0` Firestore/gRPC imports (`src/` + `worker/` + `dist/`), Worker bundle `576.898` bytes (`0` refs) |
| 8 | `bun run build:production` | **PASS** | Vite `1,56s` (`7,29s` wall) | `1738` modules; JS `841,04 kB` (`217,16 kB` gzip); CSS `60,50 kB` (`11,68 kB` gzip); `22` precache entries |
| 9 | `bun run verify:bundle:production` | **PASS** | `404ms` | `distHeadersPresent: true`, `sourceMapFilesCount: 0`, `38` sentinels, `violations: []` |
| 10 | `bun run smoke:worker` | **PASS** | `5.017ms` | `wrangler dev` local `/api/health` (`200`), `/api/auth/session` (`401`/`405`), `/api/auth/bootstrap-owner` (`401`/`405`), `/api/*` (`404`), `/login` + JS/CSS (`200`), cleanup verified |

---

## 8. Git Commit Hashes (`main`, local, chưa push/deploy)

- **Plan Checkpoint Commit:** `f2606ebe4e00b21307556d0534d2d9193a4be0ab` (`docs(architecture): finalize phase 1b shared layer extraction plan`)
- **Slice 1B Implementation Commit:** `f150eef49043eb86e7bcbcd7af93a35f7fb09f97` (`refactor(shared): extract shared domain layer and eliminate worker-to-src imports` — `34` files changed, `SECRET_HITS=0`, không đổi `package.json`, `bun.lock`, `migrations/0001..0007`, `scripts/verifyDependencyAudit.ts`, `vite.config.ts`, `tsconfig.json`)

---

## 9. Các Vấn đề Còn Tồn tại

1. **`verifyDependencyAudit.ts` chưa quét thư mục `shared/`:** Giữ nguyên theo Quyết định #4 đã phê duyệt; sẽ bổ sung ở **Phase 4A**.
2. **Compatibility barrels ở `src/`:** Đang giữ `7` barrels tại `src/types/domain.ts`, `dataService.ts`, và `src/utils/*`; việc dọn imports trực tiếp trong `src/` ⟶ `shared/` được xử lý khi tách features ở Phase 2–4.
3. **Các phần tiếp theo chưa thực hiện (dừng đúng phạm vi Slice 1B):** Slice 1C (`React.lazy` — lưu ý JS bundle production hiện vẫn `841,04 kB` > `500 kB`), Slice 1D (Stitch assets & audit doc), Phase 2/3/4, và `git push` / `wrangler deploy`.

---

## 10. Kết luận cho Bước Tiếp theo: `GO`

- **Phán quyết:** **`GO`** cho **Slice 1C — Route-level `React.lazy` Code Splitting** (hoặc **Slice 1D — Docs/Stitch Asset Relocation**) khi bạn sẵn sàng phê duyệt mở lượt tiếp theo.
