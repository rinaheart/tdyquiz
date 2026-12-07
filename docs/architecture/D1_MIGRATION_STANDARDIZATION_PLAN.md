# Kế Hoạch Chuẩn Hóa Kiến Trúc & Quy Trình D1 Migration (TdyQuiz)

> **Trạng thái:** Đã lên kế hoạch — Lưu để triển khai trong tương lai  
> **Ngày lập:** 2026-12-06  
> **Môi trường áp dụng:** Cloudflare D1 (`local`, `staging`, `production`) — đã có dữ liệu thật trên Staging/Production

---

## 1. Kết Luận Kiến Trúc & Quyết Định Đã Chốt

**KHÔNG gộp hoặc viết lại từ đầu các file migration `0001`–`0007`.**

- **Hiện trạng dữ liệu:** Staging/Production Cloudflare D1 đã có dữ liệu thật và bảng hệ thống `d1_migrations` đã ghi nhận tên các file `0001_auth_core.sql` đến `0007_student_roster_import_sync.sql`. Việc xóa, gộp hoặc sửa nội dung các file cũ sẽ làm lệch lịch sử Wrangler D1 và gây rủi ro hỏng deploy hoặc mất dữ liệu.
- **Chiến lược chuẩn sản xuất (Forward-Only):**
  1. **Đóng băng tuyệt đối `0001`–`0007`** bằng cơ chế kiểm tra khóa băm SHA-256 (checksum lock).
  2. **Giữ nguyên toàn bộ 27 bảng và hợp đồng API hiện hành** (tương thích ngược v1 & v2), triển khai một migration nối tiếp không phá vỡ (`0008_schema_integrity_and_indexes.sql`) để chuẩn hóa dữ liệu, chỉ mục và ràng buộc toàn vẹn.
  3. **Quản lý tương lai bằng thuần SQL D1** kết hợp bộ nạp migration tự động dùng chung, hợp đồng schema một nguồn duy nhất, ảnh chụp schema tổng hợp (`schema snapshot`) và bộ kiểm định chống lệch tự động.

---

## 2. Phân Tích 4 Nút Thắt Hiện Tại

1. **Khai báo cứng danh sách migration lặp lại ở hơn 10 file:**
   - Mỗi lần thêm 1 file migration mới phải sửa tay ở nhiều file test & script (`tests/unit/d1BusinessIntegration.test.ts`, `tests/unit/phaseC0Hardening.test.ts`, `tests/unit/goLiveHardening.test.ts`, `tests/unit/gl43Hardening.test.ts`, `tests/unit/gfmTableImport.test.ts`, `tests/unit/academicHierarchy.test.ts`, `tests/unit/securityHardeningRegression.test.ts`, `tests/e2e/browserE2e.ts`, `scripts/restoreDrillLocal.ts`, `scripts/loadTestHarness.ts`).
2. **Hợp đồng kiểm tra schema phân mảnh:**
   - `worker/repositories/businessRepositoryShared.ts` (`EXPECTED_SCHEMA_TABLES`) mới liệt kê 22 bảng và dùng các cờ rời rạc (`schema0003Ready`, `schema0004Ready`, `schema0006Ready`, `schema0007Ready`), trong khi `scripts/restoreDrillLocal.ts` tự giữ danh sách 27 bảng và `TABLE_RESTORE_ORDER` riêng.
3. **Thiếu sót ràng buộc & chỉ mục tích lũy từ các đợt `ALTER TABLE`:**
   - `questions.course_id` và `questions.lesson_id` (thêm từ `0006`) chưa có ràng buộc tham chiếu ở tầng database.
   - `UQ_questions_topic_external_code` (`0005`) chỉ lọc `WHERE external_code IS NOT NULL`, chưa loại chuỗi rỗng `length(trim(external_code)) > 0` như `UQ_questions_course_external_code` (`0006`).
   - Dữ liệu cũ trước `0007` chưa được điền bù `last_name` / `first_name`; một số câu hỏi cũ có thể chưa điền đủ `course_id` / `lesson_id`.
   - Thiếu chỉ mục cho một số đường truy vấn thường dùng (`questions(lesson_id, status)`, `topics(lesson_id)`, `topics(chapter_id)`, `attempts(topic_id, status)`, `attempt_results(topic_id, submitted_at DESC)`, `section_enrollments(student_member_id)`, `access_requests(requested_class_id, status, created_at DESC)`, `app_users(student_code)`, `student_class_members(student_code)`).
4. **Thiếu hàng rào bảo vệ lịch sử & phát hiện lệch schema:**
   - Chưa có kiểm tra tự động phát hiện file `0001`–`0007` bị sửa tay, số thứ tự trùng/nhảy cóc, hoặc schema thực tế lệch với tài liệu tổng hợp.

---

## 3. Kiến Trúc Mục Tiêu

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    NGUỒN CHÂN LÝ SQL (IMMUTABLE LEDGER)                 │
│  [0001..0007: Đóng băng tuyệt đối]  ──▶  [0008: Chuẩn hóa] ──▶ [0009+] │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │                                         │
                ▼                                         ▼
┌────────────────────────────────────┐   ┌────────────────────────────────┐
│   BỘ NẠP MIGRATION TỰ ĐỘNG         │   │  WRANGLER D1 CLI (STAGING/PROD)│
│ • Quét & sắp xếp theo số tiền tố   │   │ • Đối chiếu bảng d1_migrations │
│ • Kiểm tra thứ tự liên tục         │   │ • Chỉ chạy các file mới nhất   │
│ • Tách câu lệnh & chạy từng file   │   └────────────────┬───────────────┘
│ • Hỗ trợ chạy đến mốc N bất kỳ     │                    │
└───────┬────────────────────┬───────┘                    ▼
        │                    │           ┌────────────────────────────────┐
        ▼                    ▼           │    WORKER READINESS CONTRACT   │
┌──────────────────┐ ┌────────────────┐  │ • Hợp đồng 27 bảng + triggers  │
│ BỘ TEST & DRILL  │ │ BỘ KIỂM ĐỊNH   │  │ • Kiểm tra cột/index trọng yếu │
│ • Unit & Int D1  │ │ SCHEMA GATE    │  │ • Phản hồi chính xác thiếu sót │
│ • E2E & Load     │ │ • Checksum     │  └────────────────────────────────┘
│ • Restore Drill  │ │   0001..0007   │
│   (Clean + Live  │ │ • Snapshot     │
│    Upgrade Path) │ │   Drift Check  │
└──────────────────┘ │ • FK Check = 0 │
                     └────────────────┘
```

---

## 4. Các Hạng Mục Triển Khai Chi Tiết

### Giai đoạn 1 — Bộ nạp Migration tự động & Hợp đồng Schema trung tâm

- [ ] **Tạo bộ nạp migration dùng chung** (ví dụ `scripts/d1MigrationLoader.ts`):
  - Tự động đọc thư mục `migrations/`, lọc file theo định dạng `^\d{4}_[a-z0-9_]+\.sql$`, sắp xếp tăng dần theo số tiền tố.
  - Xác thực tính liên tục (không trùng số, không nhảy cóc).
  - Cung cấp các hàm dùng chung: `listMigrations()`, `applyMigrations(db, { upTo?: number })`, `applyMigrationRange(db, fromVersion, toVersion)` để phục vụ cả cài mới và test nâng cấp từ mốc cũ (ví dụ `0001..0007` → seed dữ liệu cũ → áp `0008`).
- [ ] **Thay thế toàn bộ danh sách file migration khai báo cứng** ở ~10 file test/script sang dùng bộ nạp dùng chung.
- [ ] **Tập trung Hợp đồng Schema một nguồn duy nhất** (ví dụ `worker/db/schemaContract.ts`):
  - Khai báo đầy đủ 27 bảng (`EXPECTED_SCHEMA_TABLES`), thứ tự phục hồi theo phụ thuộc khóa ngoại (`TABLE_RESTORE_ORDER`), danh sách trigger bắt buộc (`EXPECTED_SCHEMA_TRIGGERS`), các cột và chỉ mục trọng yếu.
  - Cập nhật `checkDatabaseReadiness()` trong `worker/repositories/businessRepositoryShared.ts` và `scripts/restoreDrillLocal.ts` dùng chung hợp đồng này thay vì tự định nghĩa lại.

### Giai đoạn 2 — Migration nối tiếp `0008_schema_integrity_and_indexes.sql` (An toàn trên dữ liệu thật)

> **Nguyên tắc bắt buộc:** Tuyệt đối **KHÔNG** dùng `DROP TABLE` / đổi tên bảng trên các bảng đang có dữ liệu thật và khóa ngoại `RESTRICT` (`questions`, `audit_logs`, `attempt_results`). Mọi lệnh trong `0008` phải mang tính bổ sung và lũy đẳng.

- [ ] **Chuẩn hóa & điền bù dữ liệu lũy đẳng:**
  - Chuyển `questions.external_code` có giá trị rỗng/khoảng trắng về `NULL`.
  - Điền bù `questions.course_id` còn `NULL` từ `topics.course_id`.
  - Điền bù `questions.lesson_id` còn `NULL` từ `course_lessons.id` khớp `course_lessons.backing_topic_id = questions.topic_id`.
  - Điền bù `student_classes.linked_class_id` còn `NULL` khớp `upper(trim(classes.code))`.
  - Điền bù tách `last_name` / `first_name` cho các bản ghi chưa tách tên (`last_name = '' AND first_name = ''`) trong `app_users`, `email_allowlist`, `access_requests`, `student_class_members`, `section_enrollments` dựa trên `display_name` / `full_name`.
- [ ] **Chuẩn hóa chỉ mục duy nhất & bổ sung chỉ mục hiệu năng:**
  - Tạo lại `UQ_questions_topic_external_code` với điều kiện `WHERE external_code IS NOT NULL AND length(trim(external_code)) > 0`.
  - Bổ sung `CREATE INDEX IF NOT EXISTS`:
    - `IDX_questions_lesson_status` trên `questions (lesson_id, status)`
    - `IDX_topics_lesson_id` trên `topics (lesson_id)`
    - `IDX_topics_chapter_id` trên `topics (chapter_id)`
    - `IDX_attempts_topic_status` trên `attempts (topic_id, status)`
    - `IDX_attempt_results_topic_submitted` trên `attempt_results (topic_id, submitted_at DESC)`
    - `IDX_section_enrollments_member_id` trên `section_enrollments (student_member_id)`
    - `IDX_access_requests_class_status` trên `access_requests (requested_class_id, status, created_at DESC)`
    - `IDX_app_users_student_code` trên `app_users (student_code)`
    - `IDX_student_class_members_student_code` trên `student_class_members (student_code)`
- [ ] **Siết toàn vẹn tham chiếu trên `questions` bằng trigger nhẹ (không dựng lại bảng):**
  - `trg_questions_ref_integrity_insert` (`BEFORE INSERT ON questions`) và `trg_questions_ref_integrity_update` (`BEFORE UPDATE OF course_id, lesson_id ON questions`):
    - Khi `NEW.course_id IS NOT NULL`, xác nhận tồn tại trong `courses(id)`.
    - Khi `NEW.lesson_id IS NOT NULL`, xác nhận tồn tại trong `course_lessons(id)` và (nếu `NEW.course_id IS NOT NULL`) thuộc đúng `course_id` đó.

### Giai đoạn 3 — Ảnh chụp Schema chuẩn, Khóa Bất Biến & Tiện ích Tạo Migration Mới

- [ ] **Khóa băm bất biến lịch sử (Checksum Lock):**
  - Lưu tệp kê khai mã băm SHA-256 (ví dụ `migrations/checksums.json`) cho toàn bộ các file đã phát hành (`0001`–`0007`, và sau khi phát hành thì khóa tiếp `0008`).
- [ ] **Ảnh chụp Schema tổng hợp tự động (`docs/architecture/SCHEMA_SNAPSHOT.sql` hoặc `.json`):**
  - Script `npm run d1:schema:snapshot` khởi chạy Miniflare D1 sạch, áp `0001` → mới nhất, kết xuất toàn bộ DDL bảng, chỉ mục và trigger theo thứ tự chuẩn hóa.
  - Phục vụ 2 mục đích: (1) Tra cứu 1 file duy nhất để thấy toàn cảnh 27 bảng thay vì đọc 8 file rời, (2) So khớp tự động trong CI để phát hiện drift.
- [ ] **Lệnh kiểm định tự động (`npm run verify:migrations`):**
  - Kiểm tra thứ tự đánh số file trong `migrations/`.
  - Kiểm tra SHA-256 của các migration đã khóa không bị sửa đổi.
  - Chạy kịch bản **Cài mới (`0001` → mới nhất)** và kiểm tra khớp 100% với `SCHEMA_SNAPSHOT`.
  - Chạy kịch bản **Nâng cấp trực tiếp trên dữ liệu mẫu (`0001..0007` + dữ liệu legacy → `0008`)**, kiểm tra backfill đúng, `PRAGMA foreign_key_check = 0`, và toàn bộ trigger bất biến (`audit_logs`, `attempt_results`, `owner_bootstrapped`) hoạt động đúng.
- [ ] **Lệnh tạo khung migration mới (`npm run d1:migration:new -- <ten_slug>`):**
  - Tự tính số thứ tự kế tiếp (`0009_<ten_slug>.sql`), chèn header tiêu chuẩn và ghi chú quy tắc an toàn Cloudflare D1.

---

## 5. Quy Trình Triển Khai An Toàn Lên Staging & Production

Khi thực thi kế hoạch này trong tương lai, áp dụng đúng trình tự:

1. Chạy toàn bộ bộ kiểm định cục bộ:
   - `npm run verify:migrations`
   - `npm run restore:drill:local`
   - `npm test`
   - `npm run lint`
   - `npm run build:production` & `npm run verify:bundle:production`
2. Áp dụng lên **Staging** trước:
   - `npm run d1:migrate:staging`
   - Kiểm tra endpoint sức khỏe/readiness và luồng nghiệp vụ chính trên Staging.
3. Sao lưu **Production D1** (export snapshot) trước khi nâng cấp.
4. Áp dụng lên **Production**:
   - `npm run d1:migrate:remote`
   - Xác nhận trạng thái readiness trả về đủ 27 bảng, đủ trigger và không phát sinh lỗi khóa ngoại.
5. Cập nhật khóa checksum cho `0008` sau khi Production chạy ổn định.

---

## 6. Quy Ước Cho Mọi Migration Tương Lai (`0009+`)

- **Bất biến tuyệt đối:** Không bao giờ chỉnh sửa lại file đã chạy trên Staging/Production.
- **Một mục tiêu rõ ràng mỗi file:** Tên file dạng `NNNN_mo_ta_ngan_gon.sql` (chữ thường, dấu gạch dưới).
- **Ưu tiên lũy đẳng:** Luôn dùng `IF NOT EXISTS` / `IF EXISTS` và điều kiện `WHERE` an toàn cho `UPDATE` backfill.
- **Tránh dựng lại bảng trên bảng lõi có `ON DELETE RESTRICT`:** Ưu tiên bổ sung cột `NULL`/`DEFAULT`, partial index và trigger kiểm soát toàn vẹn.
- **Luôn cập nhật snapshot & chạy `verify:migrations`** trước khi merge/deploy.
