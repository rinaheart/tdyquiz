-- TdyQuiz Migration 0005: Scope question external_code uniqueness per topic
-- Prevents cross-teacher external_code existence probing and namespace squatting.

DROP INDEX IF EXISTS UQ_questions_external_code;

CREATE UNIQUE INDEX IF NOT EXISTS UQ_questions_topic_external_code
  ON questions (topic_id, external_code)
  WHERE external_code IS NOT NULL;
