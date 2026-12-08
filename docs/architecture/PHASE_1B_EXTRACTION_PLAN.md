# PHASE 1B — SHARED LAYER EXTRACTION PLAN (`TDYQUIZ`)

- **Ngày lập kế hoạch:** `2026-12-08` (`UTC+7`)
- **Repository / Branch:** `rinaheart/tdyquiz` · branch `main`
- **Phạm vi:** Chuẩn bị kiến trúc & kế hoạch triển khai cho **Phase 1 / Slice 1B (`shared/` Layer Extraction)** — CHƯA sửa source code, `package.json`, `bun.lock`, hay migrations.
- **Kết luận chuẩn bị:** **CONDITIONAL GO**

---

## 0. Xác nhận Trạng thái Ban đầu (Pre-Check)

| Hạng mục kiểm tra | Kết quả thực đo | Trạng thái |
|---|---|---|
| Git branch hiện tại | `main` | **PASS** |
| Git working tree | Sạch (`STATUS_LINES=0`, không có thay đổi chưa commit) | **PASS** |
| Lịch sử 3 commits Slice 1A | `aa93f91` (baseline) ⟶ `481d382` (Slice 1A) ⟶ `74e9413` (Phase 1A report) | **PASS** |
| Kiểm tra secrets / `.env` / `.dev.vars` / D1 local trong Git | `TRACKED_SENSITIVE_COUNT=0` (`firebase-applet-config.json`, `wrangler.production.jsonc`, `backups/`, `.wrangler/`, `.env*`, `.dev.vars*` đều đang bị ignore) | **PASS** |
| Thống kê chính xác import `worker/ ⟶ src/` | **`24` câu lệnh (`23` `import`/`import type` + `1` `export` re-export tại `worker/utils/csvParser.ts`) trên `14` unique `worker/` files** (xác minh bằng `@babel/parser` AST) | **VERIFIED** |

---

## 1. Dependency Map Đầy đủ (`24` statements `worker/ ⟶ src/` trên `14` tệp & Phân loại A / B / C)

### 1.1. Bảng toàn bộ `24` câu lệnh `worker/ ⟶ src/`

| # | Worker file | Imported module | Imported symbols | Dependency type | Proposed destination | Risk |
|---|---|---|---|---|---|---|
| 1 | `worker/api/businessRoutes.ts:1` | `../../src/types/domain` | `AccessStatus`, `AssignTeacherInput`, `BulkStudentRosterImportInput`, `ChapterSetupInput`, `ClassInput`, `CourseSectionInput`, `CourseSetupInput`, `Difficulty`, `EnrollFromClassInput`, `LessonSetupInput`, `QuestionInput`, `QuestionStatus`, `StartAttemptInput`, `StartCourseExamInput`, `StudentClassInput`, `StudentClassMemberInput`, `TopicSetupInput`, `UserRole` (`18` types) | **A (Shared Domain Types)** | `shared/types` (`academic`, `auth`, `question`, `attempt`) | Low |
| 2 | `worker/auth/accountLifecycle.ts:1` | `../../src/types/domain` | `AccessStatus`, `AppUser`, `AuthResolutionStatus`, `UserRole` | **A (Shared Domain Types)** | `shared/types/auth` | Low |
| 3 | `worker/auth/accountLifecycle.ts:7` | `../../src/utils/email` | `isValidEmail`, `normalizeEmail` | **A (Shared Domain Logic)** | `shared/domain/email` | Medium (Auth identity) |
| 4 | `worker/auth/d1AccountStateReader.ts:1` | `../../src/types/domain` | `AccessStatus` | **A (Shared Domain Types)** | `shared/types/auth` | Low |
| 5 | `worker/auth/d1AccountStateReader.ts:2` | `../../src/utils/email` | `isValidEmail`, `normalizeEmail` | **A (Shared Domain Logic)** | `shared/domain/email` | Medium (D1 lookup) |
| 6 | `worker/auth/firebaseTokenVerifier.ts:11` | `../../src/utils/email` | `isValidEmail`, `normalizeEmail` | **A (Shared Domain Logic)** | `shared/domain/email` | Medium (JWT email check) |
| 7 | `worker/auth/ownerBootstrap.ts:1` | `../../src/utils/email` | `isValidEmail`, `normalizeEmail` | **A (Shared Domain Logic)** | `shared/domain/email` | Medium (Owner bootstrap) |
| 8 | `worker/middleware/authMiddleware.ts:1` | `../../src/types/domain` | `AccessStatus`, `UserRole` | **A (Shared Domain Types)** | `shared/types/auth` | Low |
| 9 | `worker/middleware/authMiddleware.ts:2` | `../../src/utils/email` | `isValidEmail`, `normalizeEmail` | **A (Shared Domain Logic)** | `shared/domain/email` | Medium (Auth middleware) |
| 10 | `worker/repositories/academicHierarchyRepository.ts:1` | `../../src/types/domain` | `AcceptStudentClassMembersResult`, `AccessStatus`, `BulkStudentClassMembersResult`, `BulkStudentRosterClassSummary`, `BulkStudentRosterImportInput`, `BulkStudentRosterImportResult`, `Course`, `CourseLesson`, `CourseLessonsSyncResult`, `CourseSection`, `CourseSectionInput`, `CourseSectionStatus`, `CourseSetupInput`, `EnrollFromClassInput`, `EnrollFromClassResult`, `RosterImportInitialStatus`, `SectionEnrollment`, `StudentClass`, `StudentClassInput`, `StudentClassMember`, `StudentClassMemberInput`, `StudentMemberStatus` (`22` types) | **A (Shared Domain Types)** | `shared/types` (`academic`, `auth`) | Low |
| 11 | `worker/repositories/academicHierarchyRepository.ts:25` | `../../src/utils/email` | `isValidEmail`, `normalizeEmail` | **A (Shared Domain Logic)** | `shared/domain/email` | Medium |
| 12 | `worker/repositories/attemptRepository.ts:1` | `../../src/types/domain` | `ActiveAttemptPayload`, `Attempt`, `AttemptHistoryRow`, `AttemptMode`, `AttemptResponse`, `AttemptResultPayload`, `Difficulty`, `GradedQuestionItem`, `Question`, `QuestionOption`, `QuizConfig`, `SaveResponseInput`, `SaveResponseResult`, `StartAttemptInput`, `StartCourseExamInput`, `StudentDashboardSummary`, `TeacherDashboardSummary`, `StudentQuestionPayload` (`18` types) | **A (Shared Domain Types)** | `shared/types` (`attempt`, `question`) | Low |
| 13 | `worker/repositories/attemptRepository.ts:21` | `../../src/utils/quiz` | `DEFAULT_QUIZ_CONFIG`, `InsufficientQuestionsError`, `generateAttemptBlueprint`, `generateCourseExamBlueprint`, `resolveFeasibleQuizConfig` | **A (Shared Domain Logic)** | `shared/domain/quiz` | Medium (Exam blueprint) |
| 14 | `worker/repositories/attemptRepository.ts:28` | `../../src/utils/scoring` | `applyAttemptResultReviewPolicy`, `gradeAttempt` | **A (Shared Domain Logic)** | `shared/domain/scoring` | **High** (Grading & Policy) |
| 15 | `worker/repositories/businessRepositoryShared.ts:1` | `../../src/types/domain` | `Difficulty`, `QuestionOption` | **A (Shared Domain Types)** | `shared/types/question` | Low |
| 16 | `worker/repositories/businessRepositoryShared.ts:2` | `../../src/utils/quiz` | `type EnrollmentLessonAccessScope`, `type TopicAccessEvaluation`, `evaluateThreeLevelTopicAccess` | **A (Shared Domain Logic)** | `shared/domain/quiz` | **High** (3-level Access) |
| 17 | `worker/repositories/classAccessRepository.ts:1` | `../../src/types/domain` | `AccessRequest`, `AccessStatus`, `AllowlistEntry`, `AllowlistInput`, `AppUser`, `AssignTeacherInput`, `ClassInput`, `CreateAccessRequestInput`, `ManagedClass`, `TeacherAccountSummary`, `UserRole` (`11` types) | **A (Shared Domain Types)** | `shared/types` (`auth`, `academic`) | Low |
| 18 | `worker/repositories/classAccessRepository.ts:14` | `../../src/services/interfaces/dataService` | `BulkAddAllowlistResult` | **A (Shared Contract DTO — đang nằm sai tầng Interface Client)** | `shared/types/auth` (giữ re-export ở `dataService.ts`) | Medium |
| 19 | `worker/repositories/classAccessRepository.ts:15` | `../../src/utils/email` | `isValidEmail`, `normalizeEmail`, `parseBulkEmails` | **A (Shared Domain Logic)** | `shared/domain/email` | Medium |
| 20 | `worker/repositories/questionBankRepository.ts:1` | `../../src/types/domain` | `Chapter`, `ChapterSetupInput`, `Course`, `CourseSetupInput`, `Difficulty`, `Lesson`, `LessonSetupInput`, `ManagedQuestion`, `Question`, `QuestionImportCommitInput`, `QuestionImportCommitResult`, `QuestionImportPreview`, `QuestionInput`, `QuestionOption`, `QuestionStatus`, `Topic`, `TopicSetupInput`, `TopicWithStats`, `UserRole` (`19` types) | **A (Shared Domain Types)** | `shared/types` (`academic`, `question`, `auth`) | Low |
| 21 | `worker/repositories/questionBankRepository.ts:22` | `../../src/services/interfaces/dataService` | `QuestionListFilter` | **A (Shared Contract DTO — đang nằm sai tầng Interface Client)** | `shared/types/question` (giữ re-export ở `dataService.ts`) | Medium |
| 22 | `worker/services/questionImportService.ts:1` | `../../src/types/domain` | `Difficulty`, `MissingImportLessonError`, `QuestionOption`, `QuestionStatus` | **A (Shared Domain Types)** | `shared/types/question` | Low |
| 23 | `worker/utils/csvParser.ts:1` (`export`) | `../../src/utils/csvParser` | `normalizeEscapedNewlines`, `parseCsvMatrix`, `parseSemicolonTags`, `splitCsvLogicalLines` | **A (Shared Domain Logic — re-export barrel)** | `shared/domain/csv` | Low–Medium |
| 24 | `worker/utils/lessonParser.ts:19` | `../../src/utils/lessonParser` | `combineVietnameseName`, `normalizeStudentClassCode`, `resolveVietnameseNameParts`, `splitVietnameseFullName`, `validateAndParseLessonLines`, `validateAndParseStudentMemberLines`, `validateAndParseStudentRoster`, `validateAndParseStudentRoster4Col`, + `8` types | **A (Core) + C (Worker Adapter)** | Lõi pure ⟶ `shared/domain/lesson`; giữ `worker/utils/lessonParser.ts` làm adapter `ApiHttpError` | Medium |

### 1.2. Phân loại toàn cảnh 3 nhóm (A / B / C)

- **Nhóm A — Shared Domain Logic (chuyển vào `shared/`):**
  - Hợp đồng kiểu dùng chung từ `src/types/domain.ts` + 2 DTO (`BulkAddAllowlistResult`, `QuestionListFilter`) từ `src/services/interfaces/dataService.ts`.
  - Pure domain logic (`0` DOM, `0` React, `0` D1/Cloudflare): `email.ts`, `csvParser.ts`, `quiz.ts`, `scoring.ts`, `lessonParser.ts` (lõi pure).
- **Nhóm B — Frontend-only (GIỮ NGUYÊN ở `src/`, TUYỆT ĐỐI KHÔNG đưa vào `shared/`):**
  - `src/utils/autosaveQueue.ts` (IndexedDB), `src/utils/persistence.ts` (`localStorage`), `src/utils/autosave.ts` (UI debounce timer), `src/utils/format.ts` (nhãn UI tiếng Việt), `src/utils/accountMetrics.ts` (metric UI `/account`), `src/utils/pagination.ts` (UI phân trang), `src/utils/markdown.ts` (phụ thuộc thư viện `marked`, dùng cho `MarkdownContent.tsx`).
  - Kiểu UI thuần (`AuthSession`, UI state interfaces), `src/app/`, `src/components/`, `src/pages/`, `src/hooks/`, `src/services/`, `src/data/seed/`.
- **Nhóm C — Worker-specific (GIỮ NGUYÊN ở `worker/`):**
  - `worker/index.ts`, `worker/api/*` (`businessRoutes`, `httpError`, `rateLimit`, `requestBody`), `worker/auth/*`, `worker/middleware/*`, `worker/repositories/*`, `worker/services/questionImportService.ts`, và **Worker HTTP Adapter `worker/utils/lessonParser.ts`** (`parseLessonLinesOrThrow`, `parseStudentMemberLinesOrThrow`, `parseStudentRoster4ColOrThrow` ném `ApiHttpError`).

---

## 2. Cấu trúc `shared/` Đề xuất

Dựa trên đồ thị phụ thuộc thực tế (`email` ⟶ `types`, `quiz` ⟶ `types`, `scoring` ⟶ `types` + `quiz`, `csv` ⟶ `∅`, `lesson` ⟶ `∅`), cấu trúc tối thiểu, không tạo tầng thừa, xuất barrel rõ ràng:

```text
tdyquiz/
├── shared/
│   ├── index.ts                      # Public barrel tổng (export * from './types' và './domain/*')
│   ├── types/
│   │   ├── index.ts                  # Re-export đầy đủ các module types + BulkEmailParseResult
│   │   ├── auth.ts                   # UserRole, AccessStatus, AuthResolutionStatus, AppUser, Allowlist*, AccessRequest*, TeacherAccountSummary, AssignTeacherInput, BulkAddAllowlistResult, BulkEmailParseResult (không gồm AuthSession)
│   │   ├── academic.ts               # DemoClass, ManagedClass, ClassInput, Course, Chapter, Lesson, Topic, TopicWithStats, *SetupInput, StudentClass*, CourseLesson*, CourseSection*, SectionEnrollment*, EnrollFromClass*, RosterImport*
│   │   ├── question.ts               # Difficulty, QuestionOption, Question, StudentQuestionPayload, QuestionStatus, QuestionInput, ManagedQuestion, QuestionListFilter, QuestionImport*, MissingImportLessonError, ImportLessonStat
│   │   └── attempt.ts                # AttemptStatus, AttemptMode, AttemptReviewPolicy, QuizConfig, DifficultyAllocation, DifficultyShortage, Attempt, AttemptResponse, StartAttempt*, StartCourseExamInput, ActiveAttemptPayload, SaveResponse*, GradedQuestionItem, AttemptResultPayload, AttemptHistoryRow, StudentDashboardSummary, TeacherDashboardSummary
│   └── domain/
│       ├── csv/index.ts              # Lõi từ src/utils/csvParser.ts (0 deps)
│       ├── email/index.ts            # Lõi từ src/utils/email.ts (chỉ import shared/types)
│       ├── quiz/index.ts             # Lõi từ src/utils/quiz.ts (chỉ import shared/types)
│       ├── scoring/index.ts          # Lõi từ src/utils/scoring.ts (import shared/types + shared/domain/quiz)
│       └── lesson/index.ts           # Lõi pure từ src/utils/lessonParser.ts (0 deps)
├── src/                              # GIỮ compatibility barrels tại src/types/domain.ts, src/services/interfaces/dataService.ts, src/utils/{email,csvParser,quiz,scoring,lessonParser}.ts
└── worker/                           # Import trực tiếp từ ../../shared/... ; giữ worker/utils/lessonParser.ts làm ApiHttpError adapter
```

> **Quyết định `AuthSession`:** `AuthSession` thuộc UI auth state (`0` worker consumer) nên tiếp tục giữ nguyên định nghĩa tại `src/types/domain.ts` thay vì đưa vào `shared/types/auth.ts`.

**Ràng buộc bất biến đối với `shared/`:**
- `0` import từ `src/` hoặc `worker/`.
- `0` import `react`, `react-dom`, `firebase/*`, `jose`, `marked`, `@cloudflare/*`, hoặc sử dụng `window`, `document`, `localStorage`, `indexedDB`, `DOMParser`.
- `0` logic truy cập D1 (`D1DatabaseLike`), SQL, hay session/HTTP `Request`/`Response`.
- `0` circular dependencies: `types` ⟵ `email`, `types` ⟵ `quiz` ⟵ `scoring`; `csv` và `lesson` độc lập `∅`.

---

## 3. Danh sách File Cần Di chuyển / Tạo mới / Cập nhật

| Hành động | Đường dẫn | Ghi chú chi tiết |
|---|---|---|
| **Tạo mới (`shared/types/`)** | `shared/types/{auth,academic,question,attempt,index}.ts` | Chứa pure interfaces/types tách từ `src/types/domain.ts` + 2 DTO `BulkAddAllowlistResult`, `QuestionListFilter`. |
| **Tạo mới (`shared/domain/`)** | `shared/domain/{csv,email,quiz,scoring,lesson}/index.ts`, `shared/index.ts` | Sao chép nguyên trạng logic pure từ `src/utils/{csvParser,email,quiz,scoring,lessonParser}.ts`, chỉ chỉnh import nội bộ sang `../../types`. |
| **Chuyển thành Compatibility Barrel (`src/`)** | `src/types/domain.ts`, `src/utils/csvParser.ts`, `src/utils/email.ts`, `src/utils/quiz.ts`, `src/utils/scoring.ts`, `src/utils/lessonParser.ts` | Re-export toàn bộ symbols từ `../../shared/...` (riêng `src/types/domain.ts` giữ thêm UI-only types như `AuthSession` nếu không đưa sang `shared/types`). |
| **Cập nhật Barrel (`src/services/`)** | `src/services/interfaces/dataService.ts` | Import và re-export `BulkAddAllowlistResult`, `QuestionListFilter` từ `../../../shared/types` để giữ tương thích cho `ApiDataService`, `MockDataService` & UI. |
| **Giữ Adapter & đổi import (`worker/utils/`)** | `worker/utils/lessonParser.ts` | Giữ nguyên 3 hàm `*OrThrow` + `ApiHttpError`; chỉ đổi nguồn import sang `../../shared/domain/lesson`. |
| **Đề xuất xóa hoặc giữ thin barrel (`worker/utils/`)** | `worker/utils/csvParser.ts` (`6` dòng) | Xóa file này và cho 2 worker consumers import thẳng `../../shared/domain/csv` (khuyến nghị), hoặc trỏ lại sang `../../shared/domain/csv` (xem Mục 8). |
| **Cập nhật import (`worker/`)** | `14` tệp thuộc `worker/` | Đổi đường dẫn import `../../src/...` sang `../../shared/...` (xem danh sách Mục 4). |

---

## 4. Danh sách Consumer Cần Cập nhật

### 4.1. Consumers PHẢI cập nhật đường dẫn import (`14` unique `worker/` files — `24` statements)

1. `worker/api/businessRoutes.ts` (`../../src/types/domain` ⟶ `../../shared/types`)
2. `worker/auth/accountLifecycle.ts` (`../../src/types/domain` ⟶ `../../shared/types`, `../../src/utils/email` ⟶ `../../shared/domain/email`)
3. `worker/auth/d1AccountStateReader.ts` (`../../src/types/domain` ⟶ `../../shared/types`, `../../src/utils/email` ⟶ `../../shared/domain/email`)
4. `worker/auth/firebaseTokenVerifier.ts` (`../../src/utils/email` ⟶ `../../shared/domain/email`)
5. `worker/auth/ownerBootstrap.ts` (`../../src/utils/email` ⟶ `../../shared/domain/email`)
6. `worker/middleware/authMiddleware.ts` (`../../src/types/domain` ⟶ `../../shared/types`, `../../src/utils/email` ⟶ `../../shared/domain/email`)
7. `worker/repositories/academicHierarchyRepository.ts` (`../../src/types/domain` ⟶ `../../shared/types`, `../../src/utils/email` ⟶ `../../shared/domain/email`)
8. `worker/repositories/attemptRepository.ts` (`../../src/types/domain` ⟶ `../../shared/types`, `../../src/utils/quiz` ⟶ `../../shared/domain/quiz`, `../../src/utils/scoring` ⟶ `../../shared/domain/scoring`)
9. `worker/repositories/businessRepositoryShared.ts` (`../../src/types/domain` ⟶ `../../shared/types`, `../../src/utils/quiz` ⟶ `../../shared/domain/quiz`)
10. `worker/repositories/classAccessRepository.ts` (`../../src/types/domain` & `../../src/services/interfaces/dataService` ⟶ `../../shared/types`, `../../src/utils/email` ⟶ `../../shared/domain/email`)
11. `worker/repositories/questionBankRepository.ts` (`../../src/types/domain` & `../../src/services/interfaces/dataService` ⟶ `../../shared/types`; đổi `../utils/csvParser` ⟶ `../../shared/domain/csv`)
12. `worker/services/questionImportService.ts` (`../../src/types/domain` ⟶ `../../shared/types`; đổi `../utils/csvParser` ⟶ `../../shared/domain/csv`)
13. `worker/utils/lessonParser.ts` (`../../src/utils/lessonParser` ⟶ `../../shared/domain/lesson`, giữ làm `ApiHttpError` adapter)
14. `worker/utils/csvParser.ts` (xóa sau khi #11 & #12 chuyển thẳng sang `../../shared/domain/csv`)

> Các tệp `worker/index.ts`, `worker/auth/authSession.ts`, `worker/auth/d1Types.ts` hiện không import từ `src/` nên giữ nguyên `0` sửa đổi.

### 4.2. Consumers được BẢO TOÀN không cần sửa nhờ Compatibility Barrels (`src/` & `tests/`)

- **Frontend (`src/`):** `39` tệp đang import `types/domain`, `4` tệp dùng `utils/email`, `6` dùng `utils/quiz`, `2` dùng `utils/scoring`, `3` dùng `utils/csvParser` (bao gồm `src/utils/markdown.ts`, `apiDataService.ts`, `mockDataService.ts`), `4` dùng `utils/lessonParser` — giữ nguyên đường dẫn hiện tại trong Slice 1B.
- **Tests (`tests/`):** `10` tệp test đang import từ `src/types/domain` hoặc `src/utils/*` (`autosave`, `autosaveQueue`, `businessLogic`, `productionServices`, `quizConfig`, `gfmTableImport`, `securityHardeningRegression`, `academicHierarchy`, `mockServices`, `questionImport`) tiếp tục chạy nguyên vẹn qua compatibility barrels.

---

## 5. Thứ tự Extraction (5 Nhóm Nhỏ theo Dependency Order)

Thực hiện tuần tự từ tầng phụ thuộc gốc (`shared/types`, zero-dep utilities) ⟶ các module nghiệp vụ phụ thuộc:

### Nhóm 1 — Pure Domain Types & Cross-Layer DTOs (`shared/types/`)
- **Nguồn:** `src/types/domain.ts`, 2 DTO (`BulkAddAllowlistResult`, `QuestionListFilter`) trong `src/services/interfaces/dataService.ts`.
- **Đích:** `shared/types/{auth,academic,question,attempt,index}.ts`.
- **Consumers cập nhật:** `10` tệp `worker/` (`businessRoutes`, `accountLifecycle`, `d1AccountStateReader`, `authMiddleware`, `academicHierarchyRepository`, `attemptRepository`, `businessRepositoryShared`, `classAccessRepository`, `questionBankRepository`, `questionImportService`) + 2 DTO ở `classAccessRepository` và `questionBankRepository`.
- **Compatibility barrels:** `src/types/domain.ts` (export lại từ `shared/types` + giữ `AuthSession` nếu phân tách UI-only), `src/services/interfaces/dataService.ts` (re-export `BulkAddAllowlistResult`, `QuestionListFilter`).
- **Tests liên quan:** `tsc --noEmit`, `workerApi.test.ts`, `d1BusinessIntegration.test.ts`, `repoStructureAndBarrel.test.ts`.
- **Rủi ro & Rollback:** Sai sót chữ ký nullable/optional hoặc quên export symbol ⟶ `tsc --noEmit` bắt ngay lập tức; rollback bằng revert nhóm file `shared/types` + barrel.

### Nhóm 2 — Zero-Dependency CSV Parser (`shared/domain/csv/`)
- **Nguồn:** `src/utils/csvParser.ts`.
- **Đích:** `shared/domain/csv/index.ts`.
- **Consumers cập nhật:** `worker/repositories/questionBankRepository.ts`, `worker/services/questionImportService.ts` (và xử lý `worker/utils/csvParser.ts`).
- **Compatibility barrel:** `src/utils/csvParser.ts` (bảo toàn cho `src/utils/markdown.ts`, `apiDataService.ts`, `mockDataService.ts`, `gfmTableImport.test.ts`, `securityHardeningRegression.test.ts`).
- **Tests liên quan:** `questionImport.test.ts`, `gfmTableImport.test.ts`, `securityHardeningRegression.test.ts`.
- **Rủi ro & Rollback:** Rất thấp (0 import nội bộ); `parseCsvMatrix` có cap DoS (`maxColumns`, `maxRows`) phải copy nguyên bản.

### Nhóm 3 — Email Normalization & Allowlist Resolution (`shared/domain/email/`)
- **Nguồn:** `src/utils/email.ts` (chỉ phụ thuộc `shared/types`).
- **Đích:** `shared/domain/email/index.ts`.
- **Consumers cập nhật:** `7` tệp `worker/` (`accountLifecycle`, `d1AccountStateReader`, `firebaseTokenVerifier`, `ownerBootstrap`, `authMiddleware`, `academicHierarchyRepository`, `classAccessRepository`).
- **Compatibility barrel:** `src/utils/email.ts` (bảo toàn cho `LoginPage`, `AllowlistPage`, `mockAuthService`, `mockDataService`, `businessLogic.test.ts`).
- **Tests liên quan:** `businessLogic.test.ts`, `authSession.test.ts`, `firebaseTokenVerifier.test.ts`, `d1AccountStateReader.test.ts`, `d1AuthIntegration.test.ts`.
- **Rủi ro & Rollback:** Trung bình (ảnh hưởng Auth & Allowlist lookup); không chỉnh sửa `EMAIL_PATTERN`, `normalizeEmail`, `resolveAccessStatus`.

### Nhóm 4 — Quiz Blueprint, 3-Level Access & Scoring (`shared/domain/quiz/` ⟶ `shared/domain/scoring/`)
- **Thứ tự nội bộ:** Tách `quiz` trước, rồi tới `scoring` (vì `scoring.ts` gọi `orderQuestionOptions` từ `quiz`).
- **Nguồn:** `src/utils/quiz.ts` ⟶ `shared/domain/quiz/index.ts`; `src/utils/scoring.ts` ⟶ `shared/domain/scoring/index.ts`.
- **Consumers cập nhật:** `worker/repositories/businessRepositoryShared.ts` (`evaluateThreeLevelTopicAccess` + types) và `worker/repositories/attemptRepository.ts` (`generateAttemptBlueprint`, `generateCourseExamBlueprint`, `resolveFeasibleQuizConfig`, `DEFAULT_QUIZ_CONFIG`, `InsufficientQuestionsError`, `gradeAttempt`, `applyAttemptResultReviewPolicy`).
- **Compatibility barrels:** `src/utils/quiz.ts`, `src/utils/scoring.ts` (bảo toàn `TopicPage`, `AttemptPage`, `ResultPage`, `mockDataService`, `seed/attempts.ts`, `quizConfig.test.ts`, `businessLogic.test.ts`).
- **Tests liên quan:** `businessLogic.test.ts`, `quizConfig.test.ts`, `architectureAuditRegression.test.ts`, `d1BusinessIntegration.test.ts`, `phaseC0Hardening.test.ts`.
- **Rủi ro & Rollback:** **Cao** (chấm điểm và khóa 3 cấp); bảo toàn 100% biểu thức `100 * correctCount >= passThresholdPercent * totalQuestions` và `exam_summary_only`.

### Nhóm 5 — Lesson Core + Worker Adapter & Boundary Gate Test (`shared/domain/lesson/` + `tests/unit/`)
- **Nguồn:** `src/utils/lessonParser.ts`.
- **Đích:** `shared/domain/lesson/index.ts`.
- **Consumers cập nhật:** `worker/utils/lessonParser.ts` (chỉ sửa import path sang `../../shared/domain/lesson`; giữ nguyên 3 hàm `*OrThrow` bọc `ApiHttpError`).
- **Compatibility barrel:** `src/utils/lessonParser.ts` (bảo toàn `CoursesLessonsTab`, `StudentClassesTab`, `mockAuthService`, `mockDataService`, `academicHierarchy.test.ts`).
- **Test bổ sung:** Thêm `tests/unit/sharedLayerBoundary.test.ts` (thuộc nhóm Pure Unit chạy `< 5s`) kiểm tra tự động mọi ràng buộc ranh giới ở Mục 6.

---

## 6. Test Plan

### 6.1. Test hiện có cần chạy đầy đủ
- **Unit (`119` tests hiện có):** Đặc biệt `businessLogic.test.ts`, `quizConfig.test.ts`, `authSession.test.ts`, `firebaseTokenVerifier.test.ts`, `d1AccountStateReader.test.ts`, `questionImport.test.ts`, `mockServices.test.ts`, `productionServices.test.ts`, `repoStructureAndBarrel.test.ts`.
- **Integration (`54` tests hiện có):** Đặc biệt `academicHierarchy.test.ts`, `architectureAuditRegression.test.ts`, `d1AuthIntegration.test.ts`, `d1BusinessIntegration.test.ts`, `gfmTableImport.test.ts`, `gl43Hardening.test.ts`, `phaseC0Hardening.test.ts`, `securityHardeningRegression.test.ts`.

### 6.2. Unit Test Bổ sung trong Slice 1B (`tests/unit/sharedLayerBoundary.test.ts`)
Xác minh tự động bằng **AST Parser (`@babel/parser` với `plugins: ['typescript', 'jsx']`)** + graph cycle detector (lưu ý `typescript@7.0.2` TSGo chỉ xuất `{ version, versionMajorMinor }`, chưa cung cấp `ts.createSourceFile`, còn `@babel/parser` đã có sẵn trong `node_modules` mà không cần thêm dependency mới):
1. `0` câu lệnh `import` / `import type` / `export ... from` / dynamic `import()` từ bất kỳ file nào trong `worker/` trỏ vào `src/`.
2. `0` câu lệnh `import` / `import type` / `export ... from` / dynamic `import()` từ bất kỳ file nào trong `shared/` trỏ vào `src/` hoặc `worker/`.
3. `shared/` không import `react`, `react-dom`, `firebase`, `jose`, `marked`, `@cloudflare/*`, `cloudflare:*`, `node:*`, `wrangler`, `miniflare`; và không truy cập runtime DOM/Browser/Worker globals (`window`, `document`, `localStorage`, `sessionStorage`, `indexedDB`, `navigator`, `DOMParser`, `D1Database`, `D1DatabaseLike`, `ApiHttpError`, `Request`, `Response`, `Headers`) — kiểm tra chính xác trên AST runtime identifiers để tránh false positive từ comments, string literals hoặc type annotations.
4. `0` circular dependencies trên toàn đồ thị `shared/` + `src/` + `worker/`.
5. Compatibility barrels tại `src/types/domain.ts`, `src/utils/{email,csvParser,quiz,scoring,lessonParser}.ts` và `src/services/interfaces/dataService.ts` còn re-export đầy đủ các public symbol đã khai báo.

### 6.3. Chuỗi lệnh kiểm định bắt buộc khi kết thúc Slice 1B
1. `bun run lint` (`0` lỗi TypeScript strict)
2. `bun run test:unit` (`119` cũ + boundary tests mới, `0` fail, mục tiêu `< 5s`)
3. `bun run test:integration` (`54/54` PASS)
4. `bun run test` (toàn bộ pass)
5. `bun run verify:config && bun run verify:staging:config && bun run verify:audit`
6. `bun run build:production && bun run verify:bundle:production` (`0` violations, `0` source maps)
7. `bun run smoke:worker` (xác nhận Worker bundle build & `/api/health` với `wrangler dev` hoạt động bình thường sau khi đổi đường dẫn sang `../shared/`).

---

## 7. Đánh giá Rủi ro Chi tiết & Rollback Plan

### 7.1. Ma trận Rủi ro Bắt buộc (6 điểm kiểm tra trọng tâm)

| Điểm kiểm tra | Phân tích thực tế trên codebase | Mức rủi ro | Biện pháp phòng ngừa |
|---|---|---|---|
| **1. DTO từ `dataService.ts`** (`BulkAddAllowlistResult`, `QuestionListFilter`) | Chỉ có 2 type này bị Worker import ngược từ interface Client. Không chứa method hay runtime code. | Trung bình | Chuyển định nghĩa interface sang `shared/types/{auth,question}.ts`, đồng thời re-export lại trong `src/services/interfaces/dataService.ts`. |
| **2. Lesson parser & adapter** | `worker/utils/lessonParser.ts` (98 dòng) là **Worker HTTP Adapter** ném `ApiHttpError(400)`, không phải bản sao trùng của `src/utils/lessonParser.ts` (712 dòng). | Trung bình | Di chuyển lõi pure 712 dòng sang `shared/domain/lesson`; **giữ nguyên `worker/utils/lessonParser.ts`** bọc `ApiHttpError`. |
| **3. CSV parser & Frontend consumers** | `src/utils/markdown.ts` dùng `normalizeEscapedNewlines`; `apiDataService.ts` dùng `splitCsvLogicalLines`; `mockDataService.ts` dùng `parseCsvMatrix` & `parseSemicolonTags`. | Thấp–Trung bình | Giữ compatibility barrel tại `src/utils/csvParser.ts`; copy nguyên trạng parser RFC 4180 + giới hạn `maxColumns`/`maxRows`. |
| **4. Email normalization** | `normalizeEmail` & `isValidEmail` được gọi ở cả `firebaseTokenVerifier`, `ownerBootstrap`, `accountLifecycle`, `d1AccountStateReader`, `authMiddleware`, `classAccessRepository`, `academicHierarchyRepository`. | Trung bình–Cao | Copy nguyên trạng `EMAIL_PATTERN`, `normalizeEmail`, `isValidEmail`, `parseBulkEmails` không sửa logic; chạy đủ suite Auth + Allowlist D1. |
| **5. Scoring** | `gradeAttempt`, `isPassingScore` (`100 * correct >= threshold * total`), `applyResponseRevision`, `applyAttemptResultReviewPolicy` (`exam_summary_only`) quyết định điểm số & ẩn đáp án bài thi. | **Cao** | Copy nguyên trạng 100%, giữ import `orderQuestionOptions` từ `../quiz`, đối chiếu pass toàn bộ `businessLogic`, `phaseC0Hardening`, `architectureAuditRegression`. |
| **6. Type optionality, nullability & serialization** | `domain.ts` có các field `?`, `| null` (`approvedAt: string | null`, `bestScorePercent: number | null`, `correctOptionId: string | null`, `questionVersion?: number`). | Trung bình | Không hợp nhất/đổi kiểu bất kỳ field nào; giữ nguyên từng union/nullable property; chỉ định nghĩa 1 nguồn tại `shared/types/` và re-export nguyên vẹn ở `src/types/domain.ts`. |

- **Lưu ý bổ sung cho `scripts/verifyDependencyAudit.ts`:** Hiện `scanDirectoryForForbiddenImports()` quét `src/` và `worker/` nhưng chưa liệt kê `shared/` (và `tsconfig.json` dùng `exclude: ["dist"]` nên tự động typecheck `shared/`). Ở Slice 1B nên khóa thêm `shared/` trong `sharedLayerBoundary.test.ts` (hoặc mở rộng `verifyDependencyAudit.ts` nếu được duyệt ở Mục 8).
- **Lưu ý Production Isolation (`vite.config.ts`):** `createProductionBundleIsolationPlugin` chỉ chặn `/src/services/mock/` và `/src/data/seed/`. Không đụng vào 2 thư mục này trong Slice 1B nên hoàn toàn an toàn.

### 7.2. Rollback Plan
1. Bản kế hoạch này được commit thành một checkpoint riêng trước khi sửa source code; phần implementation Slice 1B gom vào **1 commit riêng trên `main`** sau khi toàn bộ kiểm định PASS.
2. Nhờ giữ 7 compatibility barrels ở `src/`, thay đổi tập trung ở `shared/` + `14` tệp `worker/`. Nếu cần hoàn tác có kiểm soát khi một group gặp lỗi, hoàn tác chọn lọc theo từng file/group vừa sửa (hoặc `git revert` commit Slice 1B sau khi đã commit), không dùng `git checkout` diện rộng hay `git reset --hard` làm thao tác mặc định.
3. Không sửa D1 schema, migrations `0001`–`0007` hay API contract `/api/*` nên **không phát sinh rủi ro rollback dữ liệu database**.

---

## 8. 5 Quyết định Kiến trúc Đã Được Phê duyệt

1. **`shared/types/`:** Tách 4 tệp theo miền (`auth.ts`, `academic.ts`, `question.ts`, `attempt.ts`) + `index.ts`.
2. **`worker/utils/csvParser.ts`:** Chuyển 2 consumers (`questionBankRepository.ts`, `questionImportService.ts`) sang import trực tiếp `../../shared/domain/csv`, sau đó xóa thin barrel `worker/utils/csvParser.ts`.
3. **Compatibility Barrels tại `src/`:** Giữ nguyên `7` barrels (`src/types/domain.ts`, `src/services/interfaces/dataService.ts`, `src/utils/{email,csvParser,quiz,scoring,lessonParser}.ts`); không cập nhật hàng loạt frontend imports trong Slice 1B.
4. **Architecture Boundary:** Thêm `tests/unit/sharedLayerBoundary.test.ts`; chưa sửa `scripts/verifyDependencyAudit.ts` (dành cho Phase 4A).
5. **`AuthSession`:** Tiếp tục giữ trong `src/types/domain.ts` (không đưa vào `shared/types/auth.ts`).

---

## Kết luận: `GO — Đã phê duyệt triển khai`

- **Phán quyết:** **`GO`** cho việc triển khai **Phase 1 / Slice 1B** theo đúng 5 nhóm extraction và các nguyên tắc bất biến trên.
