-- ============================================================================
-- TdyQuiz Migration 0008: Section-Level Teacher Assignments & Analytics Indexes
-- Scope:
--   1. section_teachers table: Owner assigns specific teachers to Course Sections (LHP)
--   2. Composite analytics indexes on attempt_results & attempts (non-destructive)
-- ============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS section_teachers (
  section_id TEXT NOT NULL,
  teacher_user_id TEXT NOT NULL,
  assigned_by_user_id TEXT NULL,
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  PRIMARY KEY (section_id, teacher_user_id),
  CONSTRAINT FK_section_teachers_section
    FOREIGN KEY (section_id) REFERENCES course_sections(id) ON DELETE CASCADE,
  CONSTRAINT FK_section_teachers_teacher
    FOREIGN KEY (teacher_user_id) REFERENCES app_users(id) ON DELETE CASCADE,
  CONSTRAINT FK_section_teachers_assigned_by
    FOREIGN KEY (assigned_by_user_id) REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS IDX_section_teachers_teacher
  ON section_teachers (teacher_user_id, section_id);

CREATE INDEX IF NOT EXISTS IDX_attempt_results_topic_submitted
  ON attempt_results (topic_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS IDX_attempts_topic_status_mode
  ON attempts (topic_id, status, mode);
