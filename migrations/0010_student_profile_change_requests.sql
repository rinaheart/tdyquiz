-- ============================================================================
-- TdyQuiz Migration 0010: Student Profile Change Requests (Wave S1)
-- Additive-only migration (preserves append-only audit_logs & attempt_results)
-- ============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS profile_change_requests (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  current_full_name TEXT NOT NULL,
  current_student_code TEXT NULL,
  current_class_id TEXT NULL REFERENCES classes(id) ON DELETE SET NULL,
  requested_full_name TEXT NULL,
  requested_student_code TEXT NULL,
  requested_class_id TEXT NULL REFERENCES classes(id) ON DELETE SET NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_note TEXT NULL,
  reviewed_by_user_id TEXT NULL REFERENCES app_users(id) ON DELETE SET NULL,
  decision_nonce TEXT NULL,
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  reviewed_at TEXT NULL
);

CREATE INDEX IF NOT EXISTS IDX_profile_change_requests_status_created
  ON profile_change_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS IDX_profile_change_requests_user_status
  ON profile_change_requests (user_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS UQ_profile_change_requests_user_pending
  ON profile_change_requests (user_id)
  WHERE status = 'pending';
