-- ============================================================================
-- Migration 0011: Per-User Question Stats (Wrong-Question Review) & Flag Indexes
-- Additive-only migration (preserves immutable attempt_results & audit_logs)
-- ============================================================================

CREATE TABLE IF NOT EXISTS user_question_stats (
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  seen_count INTEGER NOT NULL DEFAULT 0 CHECK (seen_count >= 0),
  correct_count INTEGER NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  wrong_count INTEGER NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
  consecutive_correct INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_correct >= 0),
  last_is_correct INTEGER NOT NULL DEFAULT 0 CHECK (last_is_correct IN (0, 1)),
  last_answered_at TEXT NOT NULL CHECK (length(trim(last_answered_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  PRIMARY KEY (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS IDX_user_question_stats_user_course_wrong
  ON user_question_stats (user_id, course_id, last_is_correct, wrong_count DESC, last_answered_at DESC);

CREATE INDEX IF NOT EXISTS IDX_user_question_stats_user_wrong
  ON user_question_stats (user_id, wrong_count DESC, last_answered_at DESC);

CREATE INDEX IF NOT EXISTS IDX_question_flags_reporter_created
  ON question_flags (reported_by_user_id, created_at DESC);
