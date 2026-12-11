-- Migration 0012: Wave S3 — Persistent Student Question Bookmarks (user_question_bookmarks)
-- Zero-downtime additive schema; preserves immutable attempt_results & audit_logs constraints.

CREATE TABLE IF NOT EXISTS user_question_bookmarks (
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  PRIMARY KEY (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS IDX_user_question_bookmarks_user_course
  ON user_question_bookmarks (user_id, course_id, created_at DESC);

CREATE INDEX IF NOT EXISTS IDX_user_question_bookmarks_user_created
  ON user_question_bookmarks (user_id, created_at DESC);
