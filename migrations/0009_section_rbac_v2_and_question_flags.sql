-- ============================================================================
-- Migration 0009: Section RBAC v2, Course Bank Permissions & Question Flags
-- Additive-only migration (preserves append-only audit_logs & attempt_results)
-- ============================================================================

-- 1. Extend section_teachers with granular section_role & optional expires_at
ALTER TABLE section_teachers
  ADD COLUMN section_role TEXT NOT NULL DEFAULT 'lead'
  CHECK (section_role IN ('lead', 'assistant', 'viewer'));

ALTER TABLE section_teachers
  ADD COLUMN expires_at TEXT NULL
  CHECK (expires_at IS NULL OR length(trim(expires_at)) > 0);

CREATE INDEX IF NOT EXISTS IDX_section_teachers_teacher_expiry
  ON section_teachers (teacher_user_id, expires_at);

-- 2. Course-level Question Bank editing/reviewing permissions (decoupled from LHP)
CREATE TABLE IF NOT EXISTS course_bank_permissions (
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  teacher_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  permission_role TEXT NOT NULL CHECK (permission_role IN ('contributor', 'reviewer')),
  expires_at TEXT NULL CHECK (expires_at IS NULL OR length(trim(expires_at)) > 0),
  assigned_by_user_id TEXT NULL REFERENCES app_users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (course_id, teacher_user_id)
);

CREATE INDEX IF NOT EXISTS IDX_course_bank_perm_teacher
  ON course_bank_permissions (teacher_user_id, expires_at);

-- 3. Question quality feedback / error reporting loop (question_flags)
CREATE TABLE IF NOT EXISTS question_flags (
  id TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  section_id TEXT NULL REFERENCES course_sections(id) ON DELETE SET NULL,
  reported_by_user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  reporter_role TEXT NOT NULL CHECK (reporter_role IN ('student', 'teacher', 'owner')),
  reason_code TEXT NOT NULL CHECK (
    reason_code IN (
      'wrong_answer',
      'ambiguous_stem',
      'typo_formatting',
      'outdated_content',
      'other'
    )
  ),
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  resolved_by_user_id TEXT NULL REFERENCES app_users(id) ON DELETE SET NULL,
  resolution_note TEXT NULL,
  created_at TEXT NOT NULL,
  resolved_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS IDX_question_flags_status_created
  ON question_flags (status, created_at DESC);

CREATE INDEX IF NOT EXISTS IDX_question_flags_question_status
  ON question_flags (question_id, status);
