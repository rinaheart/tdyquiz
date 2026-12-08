# Mô hình dữ liệu & Lưu trữ Demo (DATA MODEL)

## 1. Các thực thể cốt lõi (`src/types/domain.ts`)

### Phân tách Role, AccessStatus và AttemptMode
- `UserRole`: `'owner' | 'teacher' | 'student'`
- `AccessStatus`: `'pending' | 'active' | 'blocked'`
- `AuthResolutionStatus`: `AccessStatus | 'unregistered' | 'owner_bootstrap_required'`
- `AttemptMode`: `'practice' | 'exam'`
- `AttemptReviewPolicy`: `'full_review' | 'exam_summary_only'`

Hai thuộc tính này luôn tách rời nhau: một sinh viên có thể có `role = 'student'` và `accessStatus = 'blocked'` mà không làm mất thông tin vai trò. Tương tự, `AttemptMode` tách biệt chế độ Ôn tập (`'practice'`) khỏi chế độ Kiểm tra tổng hợp (`'exam'`).

### Thực thể tài khoản & Accept List
- **`DemoClass`**: `id`, `code`, `name`, `academicYear`, `description`.
- **`AllowlistEntry`**: `id`, `email` (đã chuẩn hóa lowercase + trim), `displayName`, `studentCode?`, `classId`, `role`, `status`, `createdAt`, `approvedAt`, `approvedBy`.
- **`AccessRequest`**: `id`, `email`, `displayName`, `studentCode?`, `requestedClassId`, `status` (`pending | approved | rejected`), `createdAt`, `reviewedAt`, `reviewedBy`, `note?`.

### Thực thể nội dung học tập (4 cấp) & Lớp học phân cấp
- **Phân cấp học liệu:** `Course` ⟶ `Chapter` ⟶ `Lesson` ⟶ `Topic` (kèm `course_lessons` ánh xạ chuẩn mã `B01`–`Bxx`).
- **Phân cấp lớp (Single Source of Truth):**
  - `student_classes` + `student_class_members`: Lớp sinh viên hành chính/niên khóa (hồ sơ gốc sinh viên; mỗi SV có thể tham gia nhiều LHP).
  - `course_sections` + `section_enrollments`: Lớp học phần (LHP) thuộc `course_id` và danh sách ghi danh sinh viên vào LHP.
  - `classes` + `class_memberships` + `email_allowlist`: Tầng kiểm soát truy cập gốc (`email_allowlist` làm cổng xác thực truy cập theo email; `approveAccessRequestRecord` đồng bộ 1 chiều `UPSERT` sang `student_class_members` qua `student_classes.linked_class_id`).
- **Quy tắc phân quyền bài học 3 cấp:** `Access = CourseAllowed AND SectionAllowed AND EnrollmentAllowed`.
  - Cấp Học phần (`CourseAllowed`): lưu nguyên tử theo từng bài học `lesson_access:course_topic:<courseId>:<topicId>` trong `system_settings` (vẫn đọc tương thích ngược khóa cũ `lesson_access:course:<courseId>`).
  - Cấp LHP (`SectionAllowed`): `course_sections.unlocked_topic_ids_json`.
  - Cấp Cá nhân (`EnrollmentAllowed`): `section_enrollments.unlocked_topic_ids_json` (mặc định mở nếu `null`, nhưng không thể vượt qua khóa của cấp Course hoặc Section).

### Thực thể ngân hàng câu hỏi & bài làm (tách 3 mức payload)
1. **`Question` (Bank nội bộ):** chứa `correctOptionId`, `explanation`, và `version`.
2. **`StudentQuestionPayload` (Đang làm bài):** chỉ chứa `id`, `topicId`, `difficulty`, `stem`, `options` (đã sắp xếp theo `attempt.optionOrders[questionId]`). Không chứa đáp án đúng hay giải thích.
3. **`AttemptResultPayload` (Sau khi nộp):** chứa `attemptMode`, `reviewPolicy`, `totalQuestions`, `correctCount`, `incorrectCount`, `unansweredCount`, `scorePercent`, `passThresholdPercent`, `passed`, và danh sách `GradedQuestionItem` (`sourceTopicId?`, `questionVersion?`, `selectedOptionId`, `correctOptionId`, `explanation`). Với sinh viên ở `attemptMode = 'exam'`, `applyAttemptResultReviewPolicy` áp dụng `reviewPolicy = 'exam_summary_only'` (`correctOptionId: null`, `explanation: ''`).

### Thực thể Attempt & Autosave Response
- **`Attempt`**: lưu cố định `mode` (`'practice' | 'exam'`), `questionIds: string[]`, `optionOrders: Record<string, string[]>`, `flaggedQuestionIds: string[]`, `config: QuizConfig`, `status` (`in_progress | submitted`), `startedAt`, `submittedAt`. Ở D1, `attempt_items` đóng băng `question_snapshot_json` và `question_version` bất biến để mọi thay đổi ngân hàng câu hỏi về sau không làm sai lệch bài đang làm hoặc điểm đã chấm.
- **`AttemptResponse`**: lưu `attemptId`, `questionId`, `selectedOptionId`, `revision` (số nguyên dương tăng đơn điệu), `savedAt`.

### Bất biến nghiệp vụ (Domain Invariants)
- **Chấm điểm chính xác:** Luôn bảo đảm `correctCount + incorrectCount + unansweredCount === totalQuestions`. Điểm phần trăm hiển thị được làm tròn đến số nguyên (`Math.round`), nhưng quyết định Đạt/Chưa đạt sử dụng phép so sánh số nguyên chính xác `100 * correctCount >= passThresholdPercent * totalQuestions` (khi `totalQuestions > 0`).
- **Tính toàn vẹn câu trả lời & đánh dấu:** `saveResponse` chỉ chấp nhận `questionId` nằm trong `attempt.questionIds`, `selectedOptionId` là `null` hoặc tồn tại trong `question.options`, và `clientRevision` là số nguyên dương; `toggleFlagQuestion` chỉ chấp nhận `questionId` thuộc bài làm đang ở trạng thái `in_progress` của chính sinh viên sở hữu.
- **Tính nhất quán lớp & yêu cầu truy cập:** `classId` / `requestedClassId` bắt buộc tồn tại trong danh sách lớp (`SEED_CLASSES`). Chỉ các yêu cầu có `status === 'pending'` mới được phê duyệt hoặc từ chối; khi từ chối yêu cầu hoặc cập nhật trạng thái trong Accept List, trạng thái hai bảng được đồng bộ nhất quán.

---

## 2. Persistence trong Demo MVP (LocalStorage)

Tất cả khóa đều có namespace và version `tdyquiz:demo:v1:*`:

| Key | Nội dung lưu trữ |
|---|---|
| `tdyquiz:demo:v1:auth` | Phiên đăng nhập mô phỏng hiện tại (`email`, `status`, `user`, `signedInAt`) — không chứa mật khẩu hay Google token |
| `tdyquiz:demo:v1:allowlist` | Danh sách Accept List hiện hành |
| `tdyquiz:demo:v1:requests` | Danh sách yêu cầu truy cập (pending / approved / rejected) |
| `tdyquiz:demo:v1:attempts` | Danh sách bài làm (đang làm và đã nộp), lưu cố định thứ tự câu hỏi và đáp án |
| `tdyquiz:demo:v1:responses` | Các lựa chọn autosave kèm số `revision` |
| `tdyquiz:demo:v1:history` | Kết quả chấm điểm đã chốt của các bài đã nộp |

Mỗi key có hàm kiểm tra cấu trúc độc lập trong `MockDemoStore`: nếu một key bị lỗi JSON hoặc sai định dạng, chỉ riêng key đó quay về bộ seed hợp lệ mà không xóa dữ liệu hợp lệ ở các key khác. Khi `localStorage` đầy (`QuotaExceededError`) hoặc không ghi được, hệ thống ném `StoragePersistenceError` với thông báo tiếng Việt rõ ràng; nếu `localStorage` hoàn toàn không khả dụng, ứng dụng tự chuyển sang bộ nhớ tạm trong phiên.
