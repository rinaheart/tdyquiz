-- ============================================================================
-- TdyQuiz Migration 0007: Student Roster CSV/TSV Import, Unified Họ/Tên & Accept List Sync
-- Scope:
--   1. Link student_classes -> classes via linked_class_id for unified Accept List sync
--   2. Allow 'pending' status in student_class_members alongside 'active' and 'blocked'
--   3. Store unified last_name (Họ + chữ lót) and first_name (Tên) across student tables
-- ============================================================================

PRAGMA foreign_keys = OFF;

ALTER TABLE student_classes
  ADD COLUMN linked_class_id TEXT NULL REFERENCES classes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS IDX_student_classes_linked_class
  ON student_classes (linked_class_id);

UPDATE student_classes
SET linked_class_id = (
  SELECT c.id
  FROM classes c
  WHERE upper(trim(c.code)) = upper(trim(student_classes.code))
  LIMIT 1
)
WHERE linked_class_id IS NULL;

ALTER TABLE app_users
  ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE app_users
  ADD COLUMN first_name TEXT NOT NULL DEFAULT '';

ALTER TABLE email_allowlist
  ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE email_allowlist
  ADD COLUMN first_name TEXT NOT NULL DEFAULT '';

ALTER TABLE access_requests
  ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE access_requests
  ADD COLUMN first_name TEXT NOT NULL DEFAULT '';

ALTER TABLE section_enrollments
  ADD COLUMN last_name TEXT NOT NULL DEFAULT '';
ALTER TABLE section_enrollments
  ADD COLUMN first_name TEXT NOT NULL DEFAULT '';

CREATE TABLE student_class_members_new (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  student_class_id TEXT NOT NULL,
  student_code TEXT NOT NULL CHECK (length(trim(student_code)) > 0),
  last_name TEXT NOT NULL DEFAULT '',
  first_name TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  email TEXT NOT NULL CHECK (length(trim(email)) > 0 AND email = lower(trim(email))),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'blocked')),
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  CONSTRAINT UQ_student_class_members_code UNIQUE (student_class_id, student_code),
  CONSTRAINT UQ_student_class_members_email UNIQUE (student_class_id, email),
  CONSTRAINT FK_student_class_members_class FOREIGN KEY (student_class_id) REFERENCES student_classes(id) ON DELETE CASCADE
);

INSERT INTO student_class_members_new (
  id, student_class_id, student_code, last_name, first_name, full_name, email, status, created_at, updated_at
)
SELECT
  id, student_class_id, student_code, '', '', full_name, email, status, created_at, updated_at
FROM student_class_members;

DROP TABLE student_class_members;

ALTER TABLE student_class_members_new RENAME TO student_class_members;

CREATE INDEX IF NOT EXISTS IDX_student_class_members_class_status
  ON student_class_members (student_class_id, status);

CREATE INDEX IF NOT EXISTS IDX_student_class_members_email
  ON student_class_members (email);

CREATE INDEX IF NOT EXISTS IDX_student_class_members_email_status
  ON student_class_members (email, status);

PRAGMA foreign_keys = ON;
