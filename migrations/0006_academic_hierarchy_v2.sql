-- ============================================================================
-- TdyQuiz Migration 0006: Academic Hierarchy v2 (4-Tier Architecture)
-- Scope:
--   1. Lớp SV: student_classes + student_class_members
--   2. Học phần & Bài học: courses.planned_lesson_count + course_lessons (1-1 backing topics)
--   3. Lớp học phần (LHP): course_sections + section_enrollments
--   4. Ngân hàng câu hỏi: questions.course_id, questions.lesson_id, questions.tags + UQ(course_id, external_code)
-- Additive & backward-compatible with migrations 0001..0005.
-- ============================================================================

PRAGMA foreign_keys = ON;

-- ----------------------------------------------------------------------------
-- 1. Lớp SV (Student Classes) & Danh sách SV gốc
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_classes (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  code TEXT NOT NULL CHECK (length(trim(code)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  declared_size INTEGER NOT NULL DEFAULT 0 CHECK (declared_size >= 0),
  created_by TEXT NULL,
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  CONSTRAINT UQ_student_classes_code UNIQUE (code),
  CONSTRAINT FK_student_classes_created_by FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS IDX_student_classes_created_by ON student_classes (created_by);

CREATE TABLE IF NOT EXISTS student_class_members (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  student_class_id TEXT NOT NULL,
  student_code TEXT NOT NULL CHECK (length(trim(student_code)) > 0),
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  email TEXT NOT NULL CHECK (length(trim(email)) > 0 AND email = lower(trim(email))),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked')),
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  CONSTRAINT UQ_student_class_members_code UNIQUE (student_class_id, student_code),
  CONSTRAINT UQ_student_class_members_email UNIQUE (student_class_id, email),
  CONSTRAINT FK_student_class_members_class FOREIGN KEY (student_class_id) REFERENCES student_classes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS IDX_student_class_members_class_status ON student_class_members (student_class_id, status);
CREATE INDEX IF NOT EXISTS IDX_student_class_members_email ON student_class_members (email);

-- ----------------------------------------------------------------------------
-- 2. Học phần & Bài học (B01..Bxx <-> backing_topic_id)
-- ----------------------------------------------------------------------------
ALTER TABLE courses ADD COLUMN planned_lesson_count INTEGER NOT NULL DEFAULT 0 CHECK (planned_lesson_count >= 0);

CREATE TABLE IF NOT EXISTS course_lessons (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  course_id TEXT NOT NULL,
  lesson_code TEXT NOT NULL CHECK (length(trim(lesson_code)) > 0),
  lesson_name TEXT NOT NULL CHECK (length(trim(lesson_name)) > 0),
  sort_order INTEGER NOT NULL DEFAULT 1 CHECK (sort_order >= 1),
  backing_topic_id TEXT NOT NULL,
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  CONSTRAINT UQ_course_lessons_course_code UNIQUE (course_id, lesson_code),
  CONSTRAINT FK_course_lessons_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT FK_course_lessons_backing_topic FOREIGN KEY (backing_topic_id) REFERENCES topics(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS IDX_course_lessons_course_order ON course_lessons (course_id, sort_order ASC);
CREATE INDEX IF NOT EXISTS IDX_course_lessons_backing_topic ON course_lessons (backing_topic_id);

-- ----------------------------------------------------------------------------
-- 3. Lớp học phần (Course Sections / LHP) & Ghi danh SV
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS course_sections (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  code TEXT NOT NULL CHECK (length(trim(code)) > 0),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  course_id TEXT NOT NULL,
  declared_size INTEGER NOT NULL DEFAULT 0 CHECK (declared_size >= 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by TEXT NULL,
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  CONSTRAINT UQ_course_sections_code UNIQUE (code),
  CONSTRAINT FK_course_sections_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
  CONSTRAINT FK_course_sections_created_by FOREIGN KEY (created_by) REFERENCES app_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS IDX_course_sections_course_status ON course_sections (course_id, status);

CREATE TABLE IF NOT EXISTS section_enrollments (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  section_id TEXT NOT NULL,
  student_member_id TEXT NULL,
  email TEXT NOT NULL CHECK (length(trim(email)) > 0 AND email = lower(trim(email))),
  student_code TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'active', 'blocked')),
  created_at TEXT NOT NULL CHECK (length(trim(created_at)) > 0),
  updated_at TEXT NOT NULL CHECK (length(trim(updated_at)) > 0),
  CONSTRAINT UQ_section_enrollments_section_email UNIQUE (section_id, email),
  CONSTRAINT FK_section_enrollments_section FOREIGN KEY (section_id) REFERENCES course_sections(id) ON DELETE CASCADE,
  CONSTRAINT FK_section_enrollments_member FOREIGN KEY (student_member_id) REFERENCES student_class_members(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS IDX_section_enrollments_email_status ON section_enrollments (email, status);
CREATE INDEX IF NOT EXISTS IDX_section_enrollments_section_status ON section_enrollments (section_id, status);

-- ----------------------------------------------------------------------------
-- 4. Mở rộng ngân hàng câu hỏi (course_id, lesson_id, tags)
-- ----------------------------------------------------------------------------
ALTER TABLE questions ADD COLUMN course_id TEXT NULL;
ALTER TABLE questions ADD COLUMN lesson_id TEXT NULL;
ALTER TABLE questions ADD COLUMN tags TEXT NOT NULL DEFAULT '';

UPDATE questions
SET course_id = (
  SELECT t.course_id
  FROM topics t
  WHERE t.id = questions.topic_id
)
WHERE course_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS UQ_questions_course_external_code
  ON questions (course_id, external_code)
  WHERE course_id IS NOT NULL
    AND external_code IS NOT NULL
    AND length(trim(external_code)) > 0;

CREATE INDEX IF NOT EXISTS IDX_questions_course_lesson
  ON questions (course_id, lesson_id, status, difficulty);
