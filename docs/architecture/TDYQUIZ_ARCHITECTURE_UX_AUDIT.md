# BÁO CÁO AUDIT KIẾN TRÚC NGHIỆP VỤ & CHUẨN HÓA UI/UX — TDYQUIZ

- **Phiên bản báo cáo:** `v20261207-2008` (giờ Việt Nam `UTC+7`)
- **Phạm vi đối chiếu trực tiếp:** Codebase `src/`, `worker/`, `migrations/0001`–`0007`, `tests/unit/`, `DESIGN.md`, cấu hình Wrangler Production/Staging.
- **Nguyên tắc tuân thủ:** Firebase Authentication (Spark) + Cloudflare Workers + Cloudflare D1 (`27` bảng từ `0001`–`0007`, `7` triggers); không sửa lịch sử migration cũ, không `DROP` hay reset dữ liệu hiện hành; không nâng cấp dịch vụ trả phí.

---

## 1. Kiến trúc hiện trạng

TdyQuiz vận hành theo mô hình hai chế độ trên cùng hợp đồng giao diện (`IAuthService` + `IDataService`):

- **Production:** React SPA (Static Assets) kết hợp Same-Origin Cloudflare Worker API (`/api/*`) ⟶ Xác thực Firebase RS256 ID Token qua Google SecureToken JWKS ⟶ Truy vấn Cloudflare D1 qua binding nội bộ `env.DB` kèm 5 Cloudflare Rate Limiting bindings (`[[ratelimits]]`).
- **Demo MVP:** `MockAuthService` + `MockDataService` + `MockDemoStore` (`LocalStorage` namespace `tdyquiz:demo:v1:*`) tách biệt hoàn toàn khỏi Production bundle (`verifyProductionBundle.ts` xác nhận `violations: []`).

### Mô hình dữ liệu & Bảng phân cấp thực tế (27 bảng, 7 triggers)

- **Xác thực & Vòng đời tài khoản (`0001`, `0002`):** `app_users`, `user_identities`, `system_settings`, `audit_logs` (append-only triggers).
- **Lớp truy cập & Allowlist (`0001`, `0002`, `0007`):** `classes`, `email_allowlist`, `class_memberships`, `access_requests` (`decision_nonce`).
- **Lớp học phân cấp (`0005`–`0007`):**
  - **Lớp sinh viên hành chính/niên khóa:** `student_classes` (có `linked_class_id` liên kết 1 chiều với `classes`) + `student_class_members`.
  - **Lớp học phần (LHP):** `course_sections` (`course_id`, `unlocked_topic_ids_json`) + `section_enrollments` (`student_member_id`, `unlocked_topic_ids_json`).
- **Học liệu 4 cấp & Ngân hàng câu hỏi (`0001`–`0005`):** `courses`, `course_classes`, `chapters`, `lessons`, `topics`, `course_lessons` (ánh xạ `B01`–`Bxx`), `questions` (`version`), `question_options`.
- **Bài làm & Chấm điểm (`0001`, `0003`, `0004`):** `attempts` (`mode IN ('practice', 'exam')`), `attempt_items` (`question_snapshot_json`, `question_version`), `attempt_responses` (monotonic `revision`), `attempt_results`, `question_import_jobs`, `question_import_job_chunks`.

### Bảng phân loại Existing / Missing / Conflict / Risk

| Hạng mục | Existing (Hiện có) | Missing (Thiếu) | Conflict (Xung đột) | Risk (Rủi ro) |
|---|---|---|---|---|
| **Workflow 6 bước SV** | Google OAuth ⟶ Firebase JWT ⟶ `access_requests` Pending ⟶ Teacher/Owner duyệt | Chưa `UPSERT` SV tự đăng ký mới vào `student_class_members` khi duyệt; `createStudentAccessRequest` chưa kiểm tra `blocked` trên `student_class_members` liên kết | Allowlist/memberships hoạt động tốt nhưng thiếu đồng bộ 1 chiều sang danh sách Lớp SV | **P1:** SV được duyệt đăng nhập bình thường nhưng không hiện trong tab Lớp SV để gán LHP |
| **Phân cấp Lớp** | Đã có đủ `student_classes`, `student_class_members`, `course_sections`, `section_enrollments`, `classes` (Legacy) | Ghi nhãn rõ ràng `Legacy` cho 2 tab cũ trên `OwnerSetupPage` | Không phát sinh đồng bộ hai chiều nhưng dễ gây nhầm lẫn trên UI quản trị | **P2:** Giảng viên thao tác nhầm vào tab `Legacy` thay vì mô hình `Lớp SV ⟶ LHP` |
| **Phân quyền 3 cấp** | Có khóa cấp Course (`system_settings`), cấp Section và cấp Enrollment (`unlocked_topic_ids_json`) | Thiếu hàm đánh giá thống nhất `CourseAllowed AND SectionAllowed AND EnrollmentAllowed`; UI chip cấp Enrollment không disable khi cấp trên khóa | **Xung đột nghiêm trọng:** Enrollment có `unlockedTopicIds` khác `null` bỏ qua kiểm tra khóa cấp Section | **P0:** SV bị khóa ở LHP vẫn có thể mở bài học nếu Enrollment có danh sách cá nhân; thao tác khóa cấp Course đồng thời gây lost-update trên blob JSON chung |
| **RBAC Hierarchy** | Có `assertClassManagePermission` cho một số endpoint LHP | Thiếu kiểm tra `assertTeacherCourseManagePermission` khi khóa bài cấp Course, sửa LHP, sửa Enrollment | Teacher ngoài phạm vi có thể tác động tới khóa bài hoặc LHP không thuộc học phần mình | **P0/P1:** Leo thang phạm vi ngang hàng giữa các giảng viên |
| **Đề kiểm tra tổng hợp** | Có `POST /api/attempts/start-course-exam` & UI Chọn 20/30 câu | Thiếu phân tách `mode = 'exam'`, thiếu phân bổ rải đều Cross-lesson, thiếu `reviewPolicy = 'exam_summary_only'`, thiếu chặn cứng ngân hàng thiếu ở Demo | Ghi `mode = 'practice'`, đổi tên topic dùng chung theo `(20 câu)`/`(30 câu)`, lệch tiền tố `course-exam:` vs `topic-course-exam-` | **P0/P1:** Lộ đáp án/giải thích ngay sau khi nộp đề kiểm tra, không công bằng giữa các bài học, tên topic lịch sử bị ghi đè |
| **UI/UX & Menu** | Đã triển khai giao diện Stitch light theme (`#F8FAF8` / `#00443E`) | Chưa tách menu `Khóa học` thành **Ôn tập** và **Kiểm tra**; còn một số `rounded-xl`/`2xl`, gradient và shadow đậm | UI nút tạo đề vẫn cho bấm hoặc báo lỗi muộn khi ngân hàng chưa đủ câu | **P2:** Sinh viên dễ nhầm giữa luyện tập từng bài và thi tổng hợp; trải nghiệm trên 360px thiếu đồng nhất |

---

## 2. Các vấn đề phát hiện (P0 / P1 / P2)

### Mức độ P0 (Nghiêm trọng — Bảo mật & Toàn vẹn Nghiệp vụ)

1. **Vượt quyền khóa cấp LHP bởi cấp Cá nhân (3-Level Auth Bypass):** Trong `worker/repositories/businessRepositoryShared.ts` (`buildTopicAccessResolverForPrincipal`) và `src/services/mock/mockDataService.ts`, khi `enrollment.unlockedTopicIds` là mảng, logic cũ bỏ qua kiểm tra `section.unlockedTopicIds`, cho phép cấp Enrollment mở bài học đang bị khóa ở cấp LHP.
2. **Lost-Update khi khóa/mở bài cấp Học phần đồng thời (Scenario 18):** `writeCourseLessonLock` trước đây đọc-sửa-ghi nguyên 1 JSON array trong `system_settings` khóa `lesson_access:course:<courseId>`, làm mất cập nhật khi 2 giảng viên khóa 2 bài `B01` và `B02` cùng lúc.
3. **Thiếu `assertTeacherCourseManagePermission` trên Hierarchy Endpoints:** `updateCourseLessonLockRecord`, `updateCourseSection`, và `updateSectionEnrollmentStatus` trong `academicHierarchyRepository.ts` chưa kiểm tra phạm vi học phần của `teacher`.
4. **Đề kiểm tra tổng hợp lưu sai `mode = 'practice'` và lộ đáp án cho sinh viên:** `startCourseExamAttempt` lưu `mode = 'practice'`, khiến kết quả sau khi nộp áp dụng chế độ xem lại toàn bộ đáp án đúng & giải thích thay vì `exam_summary_only`.
5. **Mid-flight access revocation trên bài Ôn tập đang làm dở:** Khi bài học bị khóa ở cấp Course/Section/Enrollment hoặc sinh viên bị rút khỏi LHP sau khi tạo attempt `practice`, `GET /api/attempts/:attemptId` chưa kiểm tra lại quyền truy cập 3 cấp ở thời điểm hiện tại.

### Mức độ P1 (Quan trọng — Nhất quán Workflow & Nghiệp vụ)

1. **Đứt gãy bước 4 ⟶ bước 5 trong Workflow 6 bước:** `approveAccessRequestRecord` chỉ `UPDATE` các dòng đã có trong `student_class_members`, nên sinh viên mới tự đăng ký từ màn hình Pending sau khi được duyệt không tự động xuất hiện trong danh sách Lớp SV để gán vào LHP.
2. **Kiểm tra `blocked` thiếu lớp khi sinh viên gửi yêu cầu truy cập:** `createStudentAccessRequest` chưa đối soát trạng thái `blocked` trên `student_class_members` liên kết với `student_classes.linked_class_id`.
3. **Thuật toán chọn câu hỏi đề tổng hợp & xung đột ID tổng hợp:**
   - Thiếu phân bổ đều cross-lesson (có thể gom lệch vào 1–2 bài đầu).
   - Tên topic tổng hợp bị nối thêm `(${questionCount} câu)` làm ghi đè tên chủ đề lịch sử giữa lượt 20 câu và 30 câu.
   - Tiền tố ID không thống nhất giữa `course-exam:<courseId>` và `topic-course-exam-<courseId>`.
   - `MockDataService.startCourseExam` trước đây co nhỏ đề xuống `pool.length` khi ngân hàng thiếu câu thay vì báo lỗi `InsufficientQuestionsError`.
4. **Tính ngưỡng đạt sai lệch ở `CatalogPage.tsx`:** Hiển thị cứng `70%` trên card Kiểm tra thay vì lấy `defaultPassThresholdPercent` thực tế (`80%`).

### Mức độ P2 (Chuẩn hóa UI/UX & Bảo trì)

1. **Menu Khóa học gộp chung:** Không tách rõ 2 mục **Ôn tập** (luyện từng bài `B01`–`Bxx`) và **Kiểm tra** (đề tổng hợp 20/30 câu).
2. **Độ bo cong & trang trí quá mức:** Còn tồn tại `rounded-xl`/`2xl`/`3xl`, `bg-gradient-to-*`, `shadow-md`/`lg` ở một số banner, card và modal; UI chip Enrollment chưa hiển thị rõ lý do và vô hiệu hóa khi cấp Course hoặc Section đang khóa.
3. **Nhãn tab Legacy chưa rõ:** `OwnerSetupPage` chưa gắn nhãn `(Legacy · N)` cho 2 tab tương thích cũ.

---

## 3. Các vấn đề đã sửa

| Hạng mục | Giải pháp đã triển khai | Tệp thay đổi chính |
|---|---|---|
| **Hàm phân quyền 3 cấp thống nhất** | Tạo pure function `evaluateThreeLevelTopicAccess` thực thi `CourseAllowed AND SectionAllowed AND EnrollmentAllowed` (khóa Course ⟶ Section ⟶ Enrollment không thể bị vượt cấp); tích hợp vào `buildTopicAccessResolverForPrincipal` (Worker) và `MockDataService` (Demo). | `src/utils/quiz.ts`, `worker/repositories/businessRepositoryShared.ts`, `src/services/mock/mockDataService.ts` |
| **Chốt khóa cấp Course nguyên tử (No Lost-Update)** | Tách khóa từng bài sang key độc lập `lesson_access:course_topic:<encCourse>:<encTopic>` trong `system_settings`, vẫn đọc tương thích ngược khóa cũ `lesson_access:course:<courseId>` ở `readCourseLockedTopicIdsMap`. | `worker/repositories/businessRepositoryShared.ts`, `worker/repositories/businessRepository.ts` |
| **RBAC phạm vi Giảng viên cho Hierarchy** | Bổ sung `assertTeacherCourseManagePermission` vào `updateCourseLessonLockRecord`, `updateCourseSection`, và `updateSectionEnrollmentStatus` (giữ `assertOwnerOnly` cho `deleteCourseSection`). | `worker/repositories/academicHierarchyRepository.ts` |
| **Đồng bộ Workflow 6 bước (Pending ⟶ Lớp SV)** | `createStudentAccessRequest` kiểm tra thêm `student_class_members.status = 'blocked'` theo `linked_class_id`; `approveAccessRequestRecord` thực hiện `UPSERT` (`ON CONFLICT DO UPDATE`) vào `student_class_members` khi duyệt đơn hợp lệ. | `worker/repositories/classAccessRepository.ts`, `src/services/mock/mockDataService.ts` |
| **Đề kiểm tra tổng hợp & Review Policy** | Tạo `generateCourseExamBlueprint` (water-filling cân bằng Cross-lesson + budget độ khó, không trùng câu, ném `InsufficientQuestionsError` khi thiếu). Chuyển `startCourseExamAttempt` sang `mode = 'exam'`, tên topic ổn định, snapshot + `questionVersion` bất biến. Áp dụng `applyAttemptResultReviewPolicy` (`exam_summary_only` ẩn `correctOptionId` & `explanation` với SV ở chế độ `exam`; `full_review` cho `practice` & `teacher`/`owner`). | `src/types/domain.ts`, `src/utils/quiz.ts`, `src/utils/scoring.ts`, `worker/repositories/attemptRepository.ts`, `src/services/mock/mockDataService.ts` |
| **Kiểm soát giữa chừng & Snapshot bất biến** | `assertAttemptCourseEntitlement` trong `attemptRepository.ts` & `assertDemoAttemptEntitlement` trong `MockDataService` kiểm tra lại quyền 3 cấp khi tải/lưu bài `practice` đang dở; giữ nguyên snapshot cho bài `exam` đã tạo để sửa câu hỏi/khóa bài không làm hỏng chấm điểm trên snapshot đóng băng. | `worker/repositories/attemptRepository.ts`, `src/services/mock/mockDataService.ts` |
| **Chuẩn hóa Design System & Menu Ôn tập / Kiểm tra** | Tạo `DESIGN.md`; tách Student sidebar & mobile bottom nav thành **Ôn tập** (`/catalog?mode=practice`) và **Kiểm tra** (`/catalog?mode=exam`); bổ sung banner `exam-review-policy-banner` trên `ResultPage`; disable nút Tạo đề khi thiếu câu; cập nhật `CourseSectionsTab` disable chip bị khóa ở cấp Course/Section; hạ bán kính về `rounded-md`/`rounded-lg`, bỏ toàn bộ gradient/shadow nặng trên toàn bộ pages & components. | `DESIGN.md`, `index.html`, `src/index.css`, `src/app/router.tsx`, `src/components/layout/AppShell.tsx`, `src/pages/student/*`, `src/pages/teacher/*`, `src/components/common/*` |

---

## 4. Những thay đổi Schema / API / UI

### 4.1. Schema & Migrations (`0001`–`0007`)
- **Không sửa bất kỳ file migration nào (`0001`–`0007`) và không cần tạo bảng mới:**
  - Cột `attempts.mode IN ('practice', 'exam')` đã tồn tại từ `0001_auth_core.sql`.
  - Cột `attempt_items.question_snapshot_json` và `question_version` đã tồn tại và được khai thác đầy đủ.
  - Bảng `student_classes.linked_class_id`, `student_class_members`, `course_sections`, `section_enrollments` đã có từ `0005`–`0007`.
  - Bảng `system_settings` lưu nguyên tử khóa bài cấp Course dưới key `lesson_access:course_topic:<courseId>:<topicId>` (forward-only, không ảnh hưởng trigger bảo vệ `owner_bootstrapped`).

### 4.2. API Contract & Domain Types
- `src/types/domain.ts`: Bổ sung `AttemptMode`, `AttemptReviewPolicy`, `Attempt.mode`, `AttemptHistoryRow.mode`, `AttemptResultPayload.{attemptMode, reviewPolicy}`, `GradedQuestionItem.{sourceTopicId, questionVersion}` và `correctOptionId: string | null`.
- `POST /api/attempts/start-course-exam`: Khởi tạo `mode = 'exam'`, bắt buộc `questionCount ∈ {20, 30}`, đánh giá quyền 3 cấp, trả `400 INSUFFICIENT_QUESTIONS` nếu ngân hàng mở khóa chưa đủ.
- `GET /api/results/:attemptId` & `POST /api/attempts/:attemptId/submit`: Trả `attemptMode` và `reviewPolicy` (`exam_summary_only` cho SV làm `exam`).
- `PATCH /api/teacher/courses/:courseId/lessons/:topicId/lock`: Thực thi quyền Giảng viên theo phạm vi học phần và ghi nguyên tử theo từng bài học.

### 4.3. Giao diện UI/UX
- **Tài liệu chuẩn hóa:** `DESIGN.md` (Light-first `#F8FAF8`/`#FFFFFF`/`#00443E`, font `Instrument Sans` + `Plus Jakarta Sans` + `Red Hat Mono`, phẳng chuẩn học thuật).
- **Điều hướng sinh viên (`AppShell`):** Tổng quan ⟶ **Ôn tập** ⟶ **Kiểm tra** ⟶ Lịch sử (Desktop Sidebar & Mobile 4-tab Bottom Nav).
- **Phòng chống nhầm lẫn Teacher Setup:** Hai tab tương thích cũ được đổi nhãn thành `Lớp học (Legacy · N)` và `Cấu trúc cũ (Legacy · N)`; tab `LHP & SV` hiển thị rõ badge khóa ở cấp Course/Section và vô hiệu hóa toggle Enrollment khi cấp trên đang khóa.

---

## 5. Migration và mức độ an toàn dữ liệu

- **Lịch sử migration:** Giữ nguyên 100% `migrations/0001` đến `0007`, không `DROP TABLE`, không reset DB.
- **Tương thích ngược dữ liệu đang chạy (Staging/Production):**
  - `readCourseLockedTopicIdsMap` đọc **gộp cả hai định dạng**: khóa legacy `lesson_access:course:<courseId>` lẫn khóa nguyên tử mới `lesson_access:course_topic:<courseId>:<topicId>`, sau đó đồng bộ ghi nguyên tử khi giảng viên cập nhật từng bài.
  - Kết quả chấm điểm cũ chưa có trường `attemptMode`/`reviewPolicy` trong `attempt_results.summary_json` được đối chiếu bổ sung từ cột `attempts.mode` ở tầng repository (`readStoredAttemptResultPayload`), bảo toàn 100% lịch sử làm bài cũ mà không cần chạy backfill script.
  - Tab `Legacy` trên UI vẫn hoạt động nguyên trạng ở chế độ tương thích.

---

## 6. Kết quả kiểm thử

### 6.1. Kiểm thử tự động (Backend, D1 Integration, Security & Build)

| Lệnh kiểm tra | Phạm vi | Kết quả thực tế |
|---|---|---|
| `bun run lint` (`tsc --noEmit`) | TypeScript toàn bộ `src/`, `worker/`, `tests/`, `scripts/` | **PASS** (0 lỗi) |
| `bun run test` (`tsx --test tests/unit/*.test.ts`) | toàn bộ suite unit & Miniflare D1 integration (bao gồm `architectureAuditRegression.test.ts` & `academicHierarchy.test.ts`) | **151/151 PASS** (`0` fail, `0` skipped, `191288.25ms`) |
| `bun x tsx --test src/utils/*.test.ts` | Thuật toán chia đề, `evaluateThreeLevelTopicAccess`, `generateCourseExamBlueprint`, scoring | **22/22 PASS** (`9` suites, `0` fail, `370.02ms`) |
| `bun run restore:drill:local` | Khôi phục & nâng cấp schema D1 `0001`–`0007` | **PASS** (`27` bảng, `7` triggers, `0` FK violations) |
| `bun run verify:config` & `verify:staging:config` | Cấu hình Production & Staging Wrangler, cross-env rate-limit isolation | **PASS** |
| `bun run verify:audit` | Quét dependency, import source, browser bundle & worker bundle | **PASS** (`0` Firestore/gRPC imports; worker bundle `576860` bytes) |
| `bun run build:demo` | Build PWA Demo Mode (`dist/sw.js`, `dist/manifest.webmanifest`) | **PASS** (`dist/sw.js` = `True`, `manifest` = `True`) |
| `bun run build:production` + `verify:bundle:production` | Build Production SPA + kiểm tra `0` source maps & `38` sentinel exclusions | **PASS** (`violations: []`, `sourceMapFilesCount: 0`) |

### 6.2. Ma trận 18 tình huống nghiệp vụ & bảo mật bắt buộc (`architectureAuditRegression.test.ts` + `academicHierarchy.test.ts`)

| # | Tình huống kiểm thử | Trạng thái | Ghi chú kiểm chứng (Miniflare D1 API thực tế) |
|---|---|---|---|
| 1 | Sinh viên mới chưa có hồ sơ | **PASS** | `POST /api/auth/initialize` trả `unregistered` khi chưa có allowlist/request |
| 2 | Sinh viên Pending | **PASS** | `POST /api/access-requests` tạo đơn Pending vào Lớp SV có sẵn (`400` nếu không chọn lớp hợp lệ) |
| 3 | Sinh viên Active | **PASS** | Duyệt đơn (`approve`) chuyển `active`, đồng bộ `class_memberships` + `UPSERT` `student_class_members` |
| 4 | Sinh viên Blocked | **PASS** | Chặn tức thời `403`, không cho phép tạo/tải attempt hoặc gửi yêu cầu mở khóa giả |
| 5 | SV thuộc Lớp SV nhưng chưa được gán LHP | **PASS** | `GET /api/catalog` & `GET /api/topics` chỉ trả khóa học trống / chặn `403` vào chủ đề chưa ghi danh |
| 6 | Sinh viên thuộc nhiều LHP | **PASS** | Thấy đủ cả các LHP và học phần được ghi danh, tách biệt khóa mở từng LHP |
| 7 | Course khóa bài | **PASS** | Khóa ở cấp Học phần chặn `GET /api/topics/:id`, `POST /api/attempts` và loại khỏi đề tổng hợp kể cả khi Enrollment mở |
| 8 | Section khóa bài | **PASS** | Khóa ở cấp LHP chặn SV kể cả khi Enrollment cá nhân có chứa `topicId` đó (`CourseAllowed AND SectionAllowed AND EnrollmentAllowed`) |
| 9 | Enrollment khóa bài | **PASS** | Thu hồi quyền cá nhân trên `section_enrollments` chặn SV dù Course và Section đều mở |
| 10 | SV truy cập API trực tiếp khi bài bị khóa | **PASS** | Trả `403 TOPIC_FORBIDDEN` ở cả `GET /api/topics/:topicId` lẫn `POST /api/attempts` |
| 11 | SV thử truy cập bài thuộc LHP khác | **PASS** | Bị chặn `403 FORBIDDEN` / `TOPIC_FORBIDDEN` |
| 12 | Tạo đề tổng hợp 20 câu | **PASS** | Trả đúng 20 câu thuộc bài đang mở, rải đều các bài học, không trùng câu, `mode = 'exam'`, không lộ đáp án trước khi nộp, kết quả áp dụng `exam_summary_only` |
| 13 | Tạo đề tổng hợp 30 câu | **PASS** | Trả đúng 30 câu cân bằng cross-lesson, không trùng câu, không lấy câu `archived` |
| 14 | Ngân hàng không đủ số câu | **PASS** | Trả `400 INSUFFICIENT_QUESTIONS` (không co nhỏ số lượng câu) |
| 15 | Bài học bị khóa sau khi attempt đã bắt đầu | **PASS** | Attempt `practice` đang dở bị chặn truy cập giữa chừng (`403`); bài đã hoàn tất hoặc snapshot đề thi vẫn bảo toàn tính chấm điểm nhất quán |
| 16 | Câu hỏi bị sửa sau khi attempt đã bắt đầu | **PASS** | Đề thi đọc từ `attempt_items.question_snapshot_json` bất biến; nộp bài chấm theo đáp án tại thời điểm snapshot được đóng băng |
| 17 | SV bị thu hồi quyền khi đang có attempt | **PASS** | Chặn `403` ngay khi tải lại `GET /api/attempts/:attemptId` hoặc lưu đáp án `PUT /responses/:qId` |
| 18 | Hai thao tác phân quyền đồng thời | **PASS** | Khóa `B01` và `B02` đồng thời qua `Promise.all` giữ nguyên cả 2 trạng thái khóa (không lost-update) |

### 6.3. Kiểm thử giao diện thực tế Desktop & Mobile (Chromium Playwright trên Demo Build `vite preview`)

| Viewport | Các trang đã kiểm tra | Overflow (`scrollWidth <= clientWidth`) | Console / Page Errors | Xác minh luồng UI |
|---|---|---|---|---|
| **Desktop (`1280×800`)** | `/login`, `/student`, `/catalog?mode=practice`, `/catalog?mode=exam`, `/attempt/:id`, `/result/:id`, `/history`, `/account`, `/teacher`, `/teacher/setup`, `/teacher/allowlist`, `/teacher/requests`, `/teacher/questions` | **0 overflow** (`1280/1280`) | **0 lỗi** | Sidebar tách riêng **Ôn tập** & **Kiểm tra**; tạo đề kiểm tra hiển thị `exam-review-policy-banner` (`exam_summary_only`), bài ôn tập hiển thị đầy đủ đáp án & giải thích |
| **Mobile (`360×800`)** | Toàn bộ 13 màn hình (cả SV & GV + Attempt + Result) | **0 overflow** (`360/360`) | **0 lỗi** | Bottom navigation 4 mục hoạt động gọn; xác nhận `exam_banner=True` trên Exam Result và `False` trên Practice Result |
| **Mobile (`390×844`)** | 11 màn hình chính (SV & GV) | **0 overflow** (`390/390`) | **0 lỗi** | Không tràn ngang, bảng cuộn nội bộ an toàn |
| **Mobile (`430×932`)** | 11 màn hình chính (SV & GV) | **0 overflow** (`430/430`) | **0 lỗi** | Phù hợp kích thước màn hình di động phổ biến |

---

## 7. Những vấn đề còn tồn tại & Khuyến nghị kế tiếp

1. **Tương thích tab Legacy (`classes`, `course_classes`):** Hiện giữ lại dưới nhãn `(Legacy · N)` để bảo toàn dữ liệu trước `0005`. Khi toàn bộ các khóa đã chuyển sang mô hình `student_classes ⟶ course_sections`, có thể cân nhắc ẩn hoặc chuyển sang chế độ chỉ đọc trong phiên bản tiếp theo.
2. **Dọn dẹp khóa `lesson_access:course:<courseId>` cũ:** Chế độ đọc hiện tại gộp cả key cũ và key nguyên tử mới `lesson_access:course_topic:*`. Sau khi dữ liệu thực tế đã ổn định, mọi cập nhật mới đều tự chuyển sang key nguyên tử mà không cần chạy migration xóa dữ liệu.
3. **E2E trên Cloudflare Worker + Remote D1 Staging:** Bộ `tests/e2e/browserE2e.ts` đòi hỏi cài `playwright-core` trong `NODE_PATH`; kiểm thử trên môi trường thực tế Staging (`quiz-staging`) sẽ hoàn tất sau khi người vận hành chạy `wrangler deploy` thủ công.

---

## 8. Đánh giá Go-Live Readiness

- **Trạng thái:** **READY FOR STAGING / PRODUCTION DEPLOYMENT (Thủ công bởi Operator)**
- **Cơ sở đánh giá:**
  - `tsc --noEmit` (`lint`): **PASS**.
  - `151/151` Unit & D1 Miniflare Integration Tests (bao gồm toàn bộ 18 tình huống nghiệp vụ, IDOR, concurrent locks, finalization lease, scoped question bank): **PASS**.
  - `22/22` Pure Business Logic Tests: **PASS**.
  - `restore:drill:local` (`27` bảng, `7` triggers, `0` FK errors): **PASS**.
  - `verify:config`, `verify:staging:config`, `verify:audit`, `build:production` + `verify:bundle:production`: **PASS**.
  - Desktop (`1280×800`) & Mobile (`360×800`, `390×844`, `430×932`) Playwright UI & Responsive Checks: **PASS (0 errors, 0 overflows)**.
