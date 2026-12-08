import type {
  Chapter,
  ChapterSetupInput,
  Course,
  CourseSetupInput,
  Difficulty,
  Lesson,
  LessonSetupInput,
  ManagedQuestion,
  Question,
  QuestionImportCommitInput,
  QuestionImportCommitResult,
  QuestionImportPreview,
  QuestionInput,
  QuestionListFilter,
  QuestionOption,
  QuestionStatus,
  Topic,
  TopicSetupInput,
  TopicWithStats,
  UserRole,
} from '../../shared/types';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike, D1PreparedStatement } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';
import { parseSemicolonTags } from '../../shared/domain/csv';
import {
  validateAndBuildQuestionImportPreview,
  type CourseLessonLookupInfo,
  type TopicLookupInfo,
} from '../services/questionImportService';
import {
  CANONICAL_SBA_OPTION_IDS,
  MAX_QUESTIONS_PER_COMMIT_REQUEST,
  assertClassManagePermission,
  assertOwnerOnly,
  assertTeacherCourseManagePermission,
  assertTeacherOrOwner,
  assertTeacherTopicManagePermission,
  buildAuditLogStatement,
  buildTopicAccessResolverForPrincipal,
  readCourseLockedTopicIdsMap,
  resolveAccessibleCourseIds,
  resolveTeacherManagedCourseIds,
} from './businessRepositoryShared';

export async function getCatalogForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<Course[]> {
  const accessibleIds = await resolveAccessibleCourseIds(db, principal);
  if (accessibleIds.size === 0) {
    return [];
  }

  const [
    coursesRes,
    courseClassesRes,
    chaptersRes,
    lessonsRes,
    topicsRes,
    courseLessonsRes,
    resolveTopicAccess,
    courseLocksMap,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT id, code, title, description, instructor_name
         FROM courses
         WHERE is_archived = 0
         ORDER BY created_at ASC`,
      )
      .all<{
        id: string;
        code: string;
        title: string;
        description: string;
        instructor_name: string;
      }>(),
    db
      .prepare(`SELECT course_id, class_id FROM course_classes`)
      .all<{ course_id: string; class_id: string }>(),
    db
      .prepare(
        `SELECT id, course_id, title, sort_order
         FROM chapters
         ORDER BY sort_order ASC, created_at ASC`,
      )
      .all<{ id: string; course_id: string; title: string; sort_order: number }>(),
    db
      .prepare(
        `SELECT id, chapter_id, title, summary, sort_order
         FROM lessons
         ORDER BY sort_order ASC, created_at ASC`,
      )
      .all<{ id: string; chapter_id: string; title: string; summary: string; sort_order: number }>(),
    db
      .prepare(
        `SELECT
           id, course_id, chapter_id, lesson_id, title, description, estimated_minutes,
           default_question_count, default_easy_ratio, default_medium_ratio, default_hard_ratio,
           default_pass_threshold_percent, sort_order
         FROM topics
         WHERE is_archived = 0 AND is_published = 1
         ORDER BY sort_order ASC, created_at ASC`,
      )
      .all<{
        id: string;
        course_id: string;
        chapter_id: string;
        lesson_id: string;
        title: string;
        description: string;
        estimated_minutes: number;
        default_question_count: number;
        default_easy_ratio: number;
        default_medium_ratio: number;
        default_hard_ratio: number;
        default_pass_threshold_percent: number;
        sort_order: number;
      }>(),
    db
      .prepare(
        `SELECT backing_topic_id, lesson_code
         FROM course_lessons`,
      )
      .all<{ backing_topic_id: string; lesson_code: string }>(),
    buildTopicAccessResolverForPrincipal(db, principal),
    readCourseLockedTopicIdsMap(db),
  ]);

  const lessonCodeByTopicId = new Map<string, string>();
  for (const cl of courseLessonsRes.results ?? []) {
    lessonCodeByTopicId.set(cl.backing_topic_id, cl.lesson_code);
  }

  const classIdsByCourse = new Map<string, string[]>();
  for (const cc of courseClassesRes.results ?? []) {
    const arr = classIdsByCourse.get(cc.course_id) ?? [];
    arr.push(cc.class_id);
    classIdsByCourse.set(cc.course_id, arr);
  }

  const chapterCourseById = new Map<string, string>();
  for (const ch of chaptersRes.results ?? []) {
    chapterCourseById.set(ch.id, ch.course_id);
  }
  const lessonHierarchyById = new Map<string, { chapterId: string; courseId: string }>();
  for (const l of lessonsRes.results ?? []) {
    const courseId = chapterCourseById.get(l.chapter_id);
    if (courseId) {
      lessonHierarchyById.set(l.id, { chapterId: l.chapter_id, courseId });
    }
  }

  const topicsByLesson = new Map<string, Topic[]>();
  for (const t of topicsRes.results ?? []) {
    const parent = lessonHierarchyById.get(t.lesson_id);
    if (
      !accessibleIds.has(t.course_id) ||
      !parent ||
      parent.chapterId !== t.chapter_id ||
      parent.courseId !== t.course_id
    ) {
      continue;
    }
    const accessInfo = resolveTopicAccess(t.course_id, t.id);
    const lessonCode = lessonCodeByTopicId.get(t.id);
    const arr = topicsByLesson.get(t.lesson_id) ?? [];
    arr.push({
      id: t.id,
      courseId: t.course_id,
      chapterId: t.chapter_id,
      lessonId: t.lesson_id,
      title: t.title,
      description: t.description,
      estimatedMinutes: t.estimated_minutes,
      defaultQuestionCount: t.default_question_count,
      defaultRatios: {
        easy: t.default_easy_ratio,
        medium: t.default_medium_ratio,
        hard: t.default_hard_ratio,
      },
      defaultPassThresholdPercent: t.default_pass_threshold_percent,
      isLocked: accessInfo.isLocked,
      ...(accessInfo.lockReason ? { lockReason: accessInfo.lockReason } : {}),
      ...(lessonCode ? { lessonCode } : {}),
    });
    topicsByLesson.set(t.lesson_id, arr);
  }

  const lessonsByChapter = new Map<string, Lesson[]>();
  for (const l of lessonsRes.results ?? []) {
    const lessonTopics = topicsByLesson.get(l.id) ?? [];
    const allTopicsLocked =
      lessonTopics.length > 0 && lessonTopics.every((tp) => tp.isLocked === true);
    const firstCode = lessonTopics.find((tp) => tp.lessonCode)?.lessonCode;
    const arr = lessonsByChapter.get(l.chapter_id) ?? [];
    arr.push({
      id: l.id,
      title: l.title,
      summary: l.summary,
      topics: lessonTopics,
      isLocked: allTopicsLocked,
      ...(firstCode ? { lessonCode: firstCode } : {}),
    });
    lessonsByChapter.set(l.chapter_id, arr);
  }

  const chaptersByCourse = new Map<string, Chapter[]>();
  for (const ch of chaptersRes.results ?? []) {
    const arr = chaptersByCourse.get(ch.course_id) ?? [];
    arr.push({
      id: ch.id,
      title: ch.title,
      order: ch.sort_order,
      lessons: lessonsByChapter.get(ch.id) ?? [],
    });
    chaptersByCourse.set(ch.course_id, arr);
  }

  return (coursesRes.results ?? [])
    .filter((c) => accessibleIds.has(c.id))
    .map((c) => {
      const lockedSet = courseLocksMap.get(c.id);
      return {
        id: c.id,
        code: c.code,
        title: c.title,
        description: c.description,
        instructorName: c.instructor_name,
        allowedClassIds: classIdsByCourse.get(c.id) ?? [],
        chapters: chaptersByCourse.get(c.id) ?? [],
        ...(lockedSet && lockedSet.size > 0
          ? { lockedTopicIds: Array.from(lockedSet) }
          : {}),
      };
    });
}

export async function listTopicsWithStatsForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId?: string,
): Promise<TopicWithStats[]> {
  const accessibleIds = await resolveAccessibleCourseIds(db, principal);
  if (accessibleIds.size === 0) {
    return [];
  }

  const [
    topicsRes,
    questionCountsRes,
    attemptsRes,
    resultsRes,
    courseLessonsRes,
    resolveTopicAccess,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT
           t.id,
           t.course_id,
           t.chapter_id,
           t.lesson_id,
           t.title,
           t.description,
           t.estimated_minutes,
           t.default_question_count,
           t.default_easy_ratio,
           t.default_medium_ratio,
           t.default_hard_ratio,
           t.default_pass_threshold_percent,
           c.title AS course_title,
           ch.title AS chapter_title,
           l.title AS lesson_title
         FROM topics t
         INNER JOIN courses c ON c.id = t.course_id
         INNER JOIN chapters ch ON ch.id = t.chapter_id
         INNER JOIN lessons l ON l.id = t.lesson_id
         WHERE t.is_archived = 0
           AND t.is_published = 1
           AND c.is_archived = 0
         ORDER BY ch.sort_order ASC, l.sort_order ASC, t.sort_order ASC`,
      )
      .all<{
        id: string;
        course_id: string;
        chapter_id: string;
        lesson_id: string;
        title: string;
        description: string;
        estimated_minutes: number;
        default_question_count: number;
        default_easy_ratio: number;
        default_medium_ratio: number;
        default_hard_ratio: number;
        default_pass_threshold_percent: number;
        course_title: string;
        chapter_title: string;
        lesson_title: string;
      }>(),
    db
      .prepare(
        `SELECT topic_id, difficulty, COUNT(*) AS cnt
         FROM questions
         WHERE status = 'published'
         GROUP BY topic_id, difficulty`,
      )
      .all<{ topic_id: string; difficulty: Difficulty; cnt: number }>(),
    db
      .prepare(
        `SELECT id, topic_id
         FROM attempts
         WHERE user_id = ?1
           AND status = 'in_progress'
           AND mode = 'practice'`,
      )
      .bind(principal.userId)
      .all<{ id: string; topic_id: string }>(),
    db
      .prepare(
        `SELECT topic_id, COUNT(*) AS completed_cnt, MAX(score_percent) AS best_score
         FROM attempt_results
         WHERE user_id = ?1
         GROUP BY topic_id`,
      )
      .bind(principal.userId)
      .all<{ topic_id: string; completed_cnt: number; best_score: number | null }>(),
    db
      .prepare(
        `SELECT backing_topic_id, lesson_code
         FROM course_lessons`,
      )
      .all<{ backing_topic_id: string; lesson_code: string }>(),
    buildTopicAccessResolverForPrincipal(db, principal),
  ]);

  const lessonCodeByTopicId = new Map<string, string>();
  for (const cl of courseLessonsRes.results ?? []) {
    lessonCodeByTopicId.set(cl.backing_topic_id, cl.lesson_code);
  }

  const countsMap = new Map<
    string,
    { total: number; easy: number; medium: number; hard: number }
  >();
  for (const row of questionCountsRes.results ?? []) {
    const entry = countsMap.get(row.topic_id) ?? { total: 0, easy: 0, medium: 0, hard: 0 };
    const n = Number(row.cnt) || 0;
    if (row.difficulty === 'easy') entry.easy += n;
    if (row.difficulty === 'medium') entry.medium += n;
    if (row.difficulty === 'hard') entry.hard += n;
    entry.total += n;
    countsMap.set(row.topic_id, entry);
  }

  const inProgressByTopic = new Map<string, string>();
  for (const att of attemptsRes.results ?? []) {
    inProgressByTopic.set(att.topic_id, att.id);
  }

  const statsByTopic = new Map<string, { completedCount: number; bestScore: number | null }>();
  for (const r of resultsRes.results ?? []) {
    statsByTopic.set(r.topic_id, {
      completedCount: Number(r.completed_cnt) || 0,
      bestScore: r.best_score !== null && r.best_score !== undefined ? Number(r.best_score) : null,
    });
  }

  return (topicsRes.results ?? [])
    .filter((t) => accessibleIds.has(t.course_id))
    .filter((t) => !courseId || t.course_id === courseId)
    .map((t) => {
      const qCounts = countsMap.get(t.id) ?? { total: 0, easy: 0, medium: 0, hard: 0 };
      const inProgressId = inProgressByTopic.get(t.id) ?? null;
      const st = statsByTopic.get(t.id) ?? { completedCount: 0, bestScore: null };
      const accessInfo = resolveTopicAccess(t.course_id, t.id);
      const lessonCode = lessonCodeByTopicId.get(t.id);

      return {
        id: t.id,
        courseId: t.course_id,
        chapterId: t.chapter_id,
        lessonId: t.lesson_id,
        title: t.title,
        description: t.description,
        estimatedMinutes: t.estimated_minutes,
        defaultQuestionCount: t.default_question_count,
        defaultRatios: {
          easy: t.default_easy_ratio,
          medium: t.default_medium_ratio,
          hard: t.default_hard_ratio,
        },
        defaultPassThresholdPercent: t.default_pass_threshold_percent,
        isLocked: accessInfo.isLocked,
        ...(accessInfo.lockReason ? { lockReason: accessInfo.lockReason } : {}),
        ...(lessonCode ? { lessonCode } : {}),
        courseTitle: t.course_title,
        chapterTitle: t.chapter_title,
        lessonTitle: t.lesson_title,
        questionCounts: qCounts,
        completedAttemptsCount: st.completedCount,
        bestScorePercent: st.bestScore,
        inProgressAttemptId: inProgressId,
        isStudied: st.completedCount > 0 || Boolean(inProgressId),
      };
    });
}

export async function getTopicDetailForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  topicId: string,
): Promise<TopicWithStats> {
  const topicRow = await db
    .prepare(
      `SELECT id, course_id, is_archived, is_published
       FROM topics
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(topicId)
    .first<{ id: string; course_id: string; is_archived: number; is_published: number }>();

  if (!topicRow || topicRow.is_archived === 1 || topicRow.is_published === 0) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy chủ đề học tập.');
  }

  const accessibleIds = await resolveAccessibleCourseIds(db, principal);
  if (!accessibleIds.has(topicRow.course_id)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không thuộc lớp học được cấp quyền truy cập chủ đề này.',
    );
  }

  const allTopics = await listTopicsWithStatsForPrincipal(db, principal, topicRow.course_id);
  const found = allTopics.find((t) => t.id === topicId);
  if (!found) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy chủ đề học tập.');
  }
  return found;
}

export async function createCourseRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: CourseSetupInput,
): Promise<Course> {
  assertOwnerOnly(principal);

  const code = (input.code ?? '').trim().toUpperCase();
  const title = (input.title ?? '').trim();
  const description = (input.description ?? '').trim();
  const instructorName = (input.instructorName ?? '').trim() || principal.displayName;

  if (!code || !title) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Mã môn học và tên môn học không được để trống.');
  }

  const validClassIds = Array.isArray(input.classIds)
    ? Array.from(
        new Set(
          input.classIds
            .filter((cid): cid is string => typeof cid === 'string' && cid.trim().length > 0)
            .map((cid) => cid.trim()),
        ),
      )
    : [];

  if (principal.role === 'teacher') {
    if (validClassIds.length === 0) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN',
        'Giảng viên phải gắn khóa học mới vào ít nhất một lớp mình phụ trách.',
      );
    }
    for (const cid of validClassIds) {
      await assertClassManagePermission(db, principal, cid);
    }
  }

  const existing = await db
    .prepare(`SELECT id FROM courses WHERE upper(code) = ?1 LIMIT 1`)
    .bind(code)
    .first<{ id: string }>();
  if (existing) {
    throw new ApiHttpError(409, 'CONFLICT', `Mã môn học "${code}" đã tồn tại.`);
  }

  const courseId = `course-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomUUID().slice(0, 6)}`;
  const nowIso = new Date().toISOString();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO courses (
           id, code, title, description, instructor_name, planned_lesson_count,
           is_published, is_archived, created_by_user_id, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, 0, ?7, ?8, ?8)`,
      )
      .bind(
        courseId,
        code,
        title,
        description,
        instructorName,
        typeof input.plannedLessonCount === 'number' &&
          Number.isInteger(input.plannedLessonCount) &&
          input.plannedLessonCount >= 0
          ? input.plannedLessonCount
          : 0,
        principal.userId,
        nowIso,
      ),
  ];

  for (const cid of validClassIds) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO course_classes (course_id, class_id, created_at)
           VALUES (?1, ?2, ?3)
           ON CONFLICT (course_id, class_id) DO NOTHING`,
        )
        .bind(courseId, cid, nowIso),
    );
  }

  stmts.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'COURSE_CREATED',
      targetType: 'system',
      targetId: courseId,
      metadata: { code, title, classIds: validClassIds },
      createdAt: nowIso,
    }),
  );

  await db.batch(stmts);

  return {
    id: courseId,
    code,
    title,
    description,
    instructorName,
    allowedClassIds: validClassIds,
    chapters: [],
  };
}

export async function setCourseClassMappings(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
  classIds: string[],
): Promise<string[]> {
  await assertTeacherCourseManagePermission(db, principal, courseId);

  if (!Array.isArray(classIds)) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Danh sách classIds phải là mảng hợp lệ.');
  }

  const nowIso = new Date().toISOString();
  const normalizedIds: string[] = [];
  for (const rawId of classIds) {
    if (typeof rawId !== 'string') {
      throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Mỗi phần tử trong classIds phải là chuỗi.');
    }
    const trimmed = rawId.trim();
    if (trimmed.length > 0) {
      normalizedIds.push(trimmed);
    }
  }
  const deduped = Array.from(new Set(normalizedIds));

  if (principal.role === 'teacher') {
    if (deduped.length === 0) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        'Giảng viên phải giữ lại ít nhất 1 lớp do mình quản lý cho học phần này.',
      );
    }
    for (const cid of deduped) {
      await assertClassManagePermission(db, principal, cid);
    }
  } else {
    for (const cid of deduped) {
      const cls = await db
        .prepare(`SELECT id FROM classes WHERE id = ?1 LIMIT 1`)
        .bind(cid)
        .first<{ id: string }>();
      if (!cls) {
        throw new ApiHttpError(404, 'NOT_FOUND', `Không tìm thấy lớp học "${cid}".`);
      }
    }
  }

  const stmts: D1PreparedStatement[] = [
    principal.role === 'teacher'
      ? db
          .prepare(
            `DELETE FROM course_classes
             WHERE course_id = ?1
               AND class_id IN (SELECT id FROM classes WHERE owner_teacher_id = ?2)`,
          )
          .bind(courseId, principal.userId)
      : db.prepare(`DELETE FROM course_classes WHERE course_id = ?1`).bind(courseId),
  ];

  for (const cid of deduped) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO course_classes (course_id, class_id, created_at)
           VALUES (?1, ?2, ?3)
           ON CONFLICT (course_id, class_id) DO NOTHING`,
        )
        .bind(courseId, cid, nowIso),
    );
  }

  stmts.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'COURSE_CLASSES_UPDATED',
      targetType: 'class',
      targetId: courseId,
      metadata: { courseId, classIds: deduped, scopedTeacher: principal.role === 'teacher' },
      createdAt: nowIso,
    }),
  );

  await db.batch(stmts);
  const currentMappings = await db
    .prepare(
      `SELECT class_id
       FROM course_classes
       WHERE course_id = ?1
       ORDER BY created_at ASC, class_id ASC`,
    )
    .bind(courseId)
    .all<{ class_id: string }>();
  return (currentMappings.results ?? []).map((row) => row.class_id);
}

export async function createChapterRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: ChapterSetupInput,
): Promise<Chapter> {
  assertTeacherOrOwner(principal);

  const title = (input.title ?? '').trim();
  if (!input.courseId || !title) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Thiếu mã khóa học hoặc tên chương.');
  }

  await assertTeacherCourseManagePermission(db, principal, input.courseId);

  const chapterId = `chap-${crypto.randomUUID().slice(0, 8)}`;
  const order = input.order && input.order >= 1 ? Math.floor(input.order) : 1;
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO chapters (id, course_id, title, sort_order, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?5)`,
    )
    .bind(chapterId, input.courseId, title, order, nowIso)
    .run();

  return {
    id: chapterId,
    title,
    order,
    lessons: [],
  };
}

export async function createLessonRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: LessonSetupInput,
): Promise<Lesson> {
  assertTeacherOrOwner(principal);

  const title = (input.title ?? '').trim();
  const summary = (input.summary ?? '').trim();
  if (!input.chapterId || !title) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Thiếu mã chương hoặc tên bài học.');
  }

  const chapterRow = await db
    .prepare(`SELECT course_id FROM chapters WHERE id = ?1 LIMIT 1`)
    .bind(input.chapterId)
    .first<{ course_id: string }>();
  if (!chapterRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy chương học.');
  }
  await assertTeacherCourseManagePermission(db, principal, chapterRow.course_id);

  const lessonId = `les-${crypto.randomUUID().slice(0, 8)}`;
  const order = input.order && input.order >= 1 ? Math.floor(input.order) : 1;
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO lessons (id, chapter_id, title, summary, sort_order, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
    )
    .bind(lessonId, input.chapterId, title, summary, order, nowIso)
    .run();

  return {
    id: lessonId,
    title,
    summary,
    topics: [],
  };
}

export async function createTopicRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: TopicSetupInput,
): Promise<Topic> {
  assertTeacherOrOwner(principal);

  const title = (input.title ?? '').trim();
  const description = (input.description ?? '').trim();
  const estimatedMinutes =
    input.estimatedMinutes && input.estimatedMinutes >= 1
      ? Math.floor(input.estimatedMinutes)
      : 15;
  const order = input.order && input.order >= 1 ? Math.floor(input.order) : 1;

  if (!input.courseId || !input.chapterId || !input.lessonId || !title) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Thiếu thông tin khóa học, chương, bài học hoặc tiêu đề chủ đề.',
    );
  }

  await assertTeacherCourseManagePermission(db, principal, input.courseId);

  const hierarchyRow = await db
    .prepare(
      `SELECT l.chapter_id AS chapter_id, ch.course_id AS course_id
       FROM lessons l
       INNER JOIN chapters ch ON ch.id = l.chapter_id
       WHERE l.id = ?1
       LIMIT 1`,
    )
    .bind(input.lessonId)
    .first<{ chapter_id: string; course_id: string }>();

  if (
    !hierarchyRow ||
    hierarchyRow.chapter_id !== input.chapterId ||
    hierarchyRow.course_id !== input.courseId
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Bài học (lessonId) không thuộc chương (chapterId) và học phần (courseId) đã chọn.',
    );
  }

  const defaultQuestionCount =
    input.defaultQuestionCount !== undefined ? input.defaultQuestionCount : 10;
  if (
    !Number.isInteger(defaultQuestionCount) ||
    defaultQuestionCount < 1 ||
    defaultQuestionCount > 50
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Số câu mặc định của chủ đề phải là số nguyên từ 1 đến 50.',
    );
  }

  const defaultEasyRatio =
    input.defaultEasyRatio !== undefined ? input.defaultEasyRatio : 30;
  const defaultMediumRatio =
    input.defaultMediumRatio !== undefined ? input.defaultMediumRatio : 50;
  const defaultHardRatio =
    input.defaultHardRatio !== undefined ? input.defaultHardRatio : 20;
  if (
    !Number.isInteger(defaultEasyRatio) ||
    !Number.isInteger(defaultMediumRatio) ||
    !Number.isInteger(defaultHardRatio) ||
    defaultEasyRatio < 0 ||
    defaultMediumRatio < 0 ||
    defaultHardRatio < 0 ||
    defaultEasyRatio + defaultMediumRatio + defaultHardRatio !== 100
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Tỷ lệ dễ/trung bình/khó mặc định của chủ đề phải là số nguyên >= 0 và có tổng bằng 100.',
    );
  }

  const defaultPassThresholdPercent =
    input.defaultPassThresholdPercent !== undefined
      ? input.defaultPassThresholdPercent
      : 80;
  if (
    !Number.isInteger(defaultPassThresholdPercent) ||
    defaultPassThresholdPercent < 1 ||
    defaultPassThresholdPercent > 100
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Ngưỡng điểm đạt mặc định của chủ đề phải là số nguyên từ 1 đến 100.',
    );
  }

  const topicId = `topic-${crypto.randomUUID().slice(0, 8)}`;
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO topics (
         id, course_id, chapter_id, lesson_id, title, description, estimated_minutes,
         default_question_count, default_easy_ratio, default_medium_ratio, default_hard_ratio,
         default_pass_threshold_percent, sort_order, is_published, is_archived, created_at, updated_at
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 1, 0, ?14, ?14)`,
    )
    .bind(
      topicId,
      input.courseId,
      input.chapterId,
      input.lessonId,
      title,
      description,
      estimatedMinutes,
      defaultQuestionCount,
      defaultEasyRatio,
      defaultMediumRatio,
      defaultHardRatio,
      defaultPassThresholdPercent,
      order,
      nowIso,
    )
    .run();

  return {
    id: topicId,
    courseId: input.courseId,
    chapterId: input.chapterId,
    lessonId: input.lessonId,
    title,
    description,
    estimatedMinutes,
    defaultQuestionCount,
    defaultRatios: {
      easy: defaultEasyRatio,
      medium: defaultMediumRatio,
      hard: defaultHardRatio,
    },
    defaultPassThresholdPercent,
  };
}

// ============================================================================
// SLICE 4: TEACHER QUESTION BANK CRUD & CSV/JSON IMPORT
// ============================================================================

function validateQuestionPayloadForPublishOrSave(input: {
  topicId: string;
  difficulty: Difficulty;
  stem: string;
  options: QuestionOption[];
  correctOptionId: string;
  explanation: string;
  externalCode?: string;
}): void {
  if (!input.topicId || !input.topicId.trim()) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Phải chọn chủ đề (topicId) cho câu hỏi.');
  }
  if (
    input.difficulty !== 'easy' &&
    input.difficulty !== 'medium' &&
    input.difficulty !== 'hard'
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Độ khó của câu hỏi phải là easy, medium hoặc hard.',
    );
  }
  const stem = (input.stem ?? '').trim();
  if (!stem || stem.length > 4000) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Nội dung câu hỏi (stem) không được rỗng và không vượt quá 4000 ký tự.',
    );
  }
  if (!Array.isArray(input.options) || input.options.length !== 4) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Mỗi câu hỏi bắt buộc có đúng 4 phương án trả lời.',
    );
  }

  const seenIds = new Set<string>();
  for (const opt of input.options) {
    const oid = (opt.id ?? '').trim().toUpperCase();
    const otext = (opt.text ?? '').trim();
    if (!oid || !CANONICAL_SBA_OPTION_IDS.has(oid) || seenIds.has(oid)) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        'Mã phương án trả lời phải gồm đủ và không trùng lặp 4 mã A, B, C, D.',
      );
    }
    if (!otext || otext.length > 1000) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        `Nội dung phương án "${oid}" không được để trống và không vượt quá 1000 ký tự.`,
      );
    }
    seenIds.add(oid);
  }

  const correctId = (input.correctOptionId ?? '').trim().toUpperCase();
  if (!seenIds.has(correctId)) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Phương án đúng (correctOptionId) phải trùng với một trong 4 phương án A, B, C, D.',
    );
  }

  const explanation = (input.explanation ?? '').trim();
  if (!explanation || explanation.length > 4000) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Giải thích đáp án (explanation) không được rỗng và không vượt quá 4000 ký tự.',
    );
  }

  if (input.externalCode && input.externalCode.trim().length > 80) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Mã câu hỏi (externalCode) không được vượt quá 80 ký tự.',
    );
  }
}

export async function listQuestionsForTeacher(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  filter?: QuestionListFilter,
): Promise<ManagedQuestion[]> {
  assertTeacherOrOwner(principal);
  const managedCourseIds = await resolveTeacherManagedCourseIds(db, principal);
  if (managedCourseIds && managedCourseIds.size === 0) {
    return [];
  }

  const conditions: string[] = [];
  const binds: unknown[] = [];
  if (managedCourseIds) {
    const courseList = Array.from(managedCourseIds);
    const placeholders = courseList.map((_, idx) => `?${binds.length + idx + 1}`).join(', ');
    binds.push(...courseList);
    conditions.push(`t.course_id IN (${placeholders})`);
  }
  if (filter?.courseId) {
    binds.push(filter.courseId);
    conditions.push(`t.course_id = ?${binds.length}`);
  }
  if (filter?.lessonId) {
    binds.push(filter.lessonId);
    conditions.push(`q.lesson_id = ?${binds.length}`);
  }
  if (filter?.topicId) {
    binds.push(filter.topicId);
    conditions.push(`q.topic_id = ?${binds.length}`);
  }
  if (filter?.difficulty) {
    binds.push(filter.difficulty);
    conditions.push(`q.difficulty = ?${binds.length}`);
  }
  if (filter?.status) {
    binds.push(filter.status);
    conditions.push(`q.status = ?${binds.length}`);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [questionsRes, optionsRes] = await Promise.all([
    db
      .prepare(
        `SELECT
           q.id,
           q.topic_id,
           COALESCE(q.course_id, t.course_id) AS course_id,
           q.lesson_id,
           cl.lesson_code,
           q.tags,
           q.difficulty,
           q.stem,
           q.correct_option_id,
           q.explanation,
           q.status,
           q.version,
           q.external_code,
           q.created_by_user_id,
           au.system_role AS created_by_role,
           q.created_at,
           q.updated_at
         FROM questions q
         INNER JOIN topics t ON t.id = q.topic_id
         LEFT JOIN course_lessons cl ON cl.id = q.lesson_id
         LEFT JOIN app_users au ON au.id = q.created_by_user_id
         ${whereClause}
         ORDER BY q.created_at DESC`,
      )
      .bind(...binds)
      .all<{
        id: string;
        topic_id: string;
        course_id: string;
        lesson_id: string | null;
        lesson_code: string | null;
        tags: string | null;
        difficulty: Difficulty;
        stem: string;
        correct_option_id: string;
        explanation: string;
        status: QuestionStatus;
        version: number;
        external_code: string | null;
        created_by_user_id: string | null;
        created_by_role: UserRole | null;
        created_at: string;
        updated_at: string;
      }>(),
    db
      .prepare(
        `SELECT qo.question_id, qo.option_id, qo.option_text
         FROM question_options qo
         INNER JOIN questions q ON q.id = qo.question_id
         INNER JOIN topics t ON t.id = q.topic_id
         ${whereClause}
         ORDER BY qo.sort_order ASC`,
      )
      .bind(...binds)
      .all<{ question_id: string; option_id: string; option_text: string }>(),
  ]);

  const optionsByQuestion = new Map<string, QuestionOption[]>();
  for (const opt of optionsRes.results ?? []) {
    const arr = optionsByQuestion.get(opt.question_id) ?? [];
    arr.push({ id: opt.option_id, text: opt.option_text });
    optionsByQuestion.set(opt.question_id, arr);
  }

  const searchLower = filter?.search?.trim().toLowerCase() ?? '';
  const tagLower = filter?.tag?.trim().toLowerCase() ?? '';

  return (questionsRes.results ?? [])
    .filter((q) => {
      if (managedCourseIds && !managedCourseIds.has(q.course_id)) return false;
      if (filter?.courseId && q.course_id !== filter.courseId) return false;
      if (filter?.lessonId && q.lesson_id !== filter.lessonId) return false;
      if (filter?.topicId && q.topic_id !== filter.topicId) return false;
      if (filter?.difficulty && q.difficulty !== filter.difficulty) return false;
      if (filter?.status && q.status !== filter.status) return false;
      const parsedTags = parseSemicolonTags(q.tags ?? '');
      if (tagLower && !parsedTags.some((tg) => tg.toLowerCase() === tagLower)) return false;
      if (searchLower) {
        const hay = `${q.stem} ${q.explanation} ${q.external_code ?? ''} ${q.tags ?? ''}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    })
    .map((q) => {
      const parsedTags = parseSemicolonTags(q.tags ?? '');
      return {
        id: q.id,
        topicId: q.topic_id,
        courseId: q.course_id,
        ...(q.lesson_id ? { lessonId: q.lesson_id } : {}),
        ...(q.lesson_code ? { lessonCode: q.lesson_code } : {}),
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
        difficulty: q.difficulty,
        stem: q.stem,
        options: optionsByQuestion.get(q.id) ?? [],
        correctOptionId: q.correct_option_id,
        explanation: q.explanation,
        status: q.status,
        version: q.version,
        ...(q.external_code ? { externalCode: q.external_code } : {}),
        ...(q.created_by_user_id ? { createdByUserId: q.created_by_user_id } : {}),
        ...(q.created_by_role ? { createdByRole: q.created_by_role } : {}),
        createdAt: q.created_at,
        updatedAt: q.updated_at,
      };
    });
}

export async function getQuestionForTeacher(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
): Promise<ManagedQuestion> {
  assertTeacherOrOwner(principal);

  const q = await db
    .prepare(
      `SELECT
         q.id, q.topic_id, t.course_id, q.difficulty, q.stem, q.correct_option_id, q.explanation,
         q.status, q.version, q.external_code, q.created_at, q.updated_at
       FROM questions q
       INNER JOIN topics t ON t.id = q.topic_id
       WHERE q.id = ?1
       LIMIT 1`,
    )
    .bind(questionId)
    .first<{
      id: string;
      topic_id: string;
      course_id: string;
      difficulty: Difficulty;
      stem: string;
      correct_option_id: string;
      explanation: string;
      status: QuestionStatus;
      version: number;
      external_code: string | null;
      created_at: string;
      updated_at: string;
    }>();

  if (!q) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy câu hỏi.');
  }

  if (principal.role === 'teacher') {
    const managedCourseIds = await resolveTeacherManagedCourseIds(db, principal);
    if (!managedCourseIds || !managedCourseIds.has(q.course_id)) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền truy cập câu hỏi thuộc khóa học do giảng viên khác phụ trách.',
      );
    }
  }

  const optsRes = await db
    .prepare(
      `SELECT option_id, option_text
       FROM question_options
       WHERE question_id = ?1
       ORDER BY sort_order ASC`,
    )
    .bind(questionId)
    .all<{ option_id: string; option_text: string }>();

  return {
    id: q.id,
    topicId: q.topic_id,
    difficulty: q.difficulty,
    stem: q.stem,
    options: (optsRes.results ?? []).map((o) => ({ id: o.option_id, text: o.option_text })),
    correctOptionId: q.correct_option_id,
    explanation: q.explanation,
    status: q.status,
    version: q.version,
    ...(q.external_code ? { externalCode: q.external_code } : {}),
    createdAt: q.created_at,
    updatedAt: q.updated_at,
  };
}

export async function createQuestionRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: QuestionInput,
): Promise<ManagedQuestion> {
  assertTeacherOrOwner(principal);
  validateQuestionPayloadForPublishOrSave(input);
  await assertTeacherTopicManagePermission(db, principal, input.topicId.trim());

  const externalCode = input.externalCode?.trim() || undefined;
  const trimmedTopicId = input.topicId.trim();
  if (externalCode) {
    const dup = await db
      .prepare(`SELECT id FROM questions WHERE topic_id = ?1 AND external_code = ?2 LIMIT 1`)
      .bind(trimmedTopicId, externalCode)
      .first<{ id: string }>();
    if (dup) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        `Mã câu hỏi "${externalCode}" đã tồn tại trong chủ đề này.`,
      );
    }
  }

  const topicMeta = await db
    .prepare(
      `SELECT t.course_id, cl.id AS lesson_id
       FROM topics t
       LEFT JOIN course_lessons cl ON cl.backing_topic_id = t.id
       WHERE t.id = ?1
       LIMIT 1`,
    )
    .bind(trimmedTopicId)
    .first<{ course_id: string; lesson_id: string | null }>();

  const status: QuestionStatus =
    input.status === 'draft' || input.status === 'archived' ? input.status : 'published';
  const questionId = `q-${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const normalizedOptions = input.options.map((o) => ({
    id: o.id.trim().toUpperCase(),
    text: o.text.trim(),
  }));
  const correctOptionId = input.correctOptionId.trim().toUpperCase();
  const normalizedTags = parseSemicolonTags(input.tags ?? []);
  const serializedTags = normalizedTags.join(';');

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO questions (
           id, topic_id, course_id, lesson_id, tags, difficulty, stem, correct_option_id, explanation,
           status, version, external_code, created_by_user_id, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 1, ?11, ?12, ?13, ?13)`,
      )
      .bind(
        questionId,
        input.topicId.trim(),
        topicMeta?.course_id ?? null,
        topicMeta?.lesson_id ?? null,
        serializedTags,
        input.difficulty,
        input.stem.trim(),
        correctOptionId,
        input.explanation.trim(),
        status,
        externalCode ?? null,
        principal.userId,
        nowIso,
      ),
  ];

  normalizedOptions.forEach((opt, idx) => {
    stmts.push(
      db
        .prepare(
          `INSERT INTO question_options (question_id, option_id, option_text, sort_order)
           VALUES (?1, ?2, ?3, ?4)`,
        )
        .bind(questionId, opt.id, opt.text, idx + 1),
    );
  });

  stmts.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'QUESTION_CREATED',
      targetType: 'question',
      targetId: questionId,
      metadata: {
        topicId: input.topicId.trim(),
        difficulty: input.difficulty,
        status,
        externalCode,
      },
      createdAt: nowIso,
    }),
  );

  await db.batch(stmts);

  return {
    id: questionId,
    topicId: input.topicId.trim(),
    difficulty: input.difficulty,
    stem: input.stem.trim(),
    options: normalizedOptions,
    correctOptionId,
    explanation: input.explanation.trim(),
    status,
    version: 1,
    ...(externalCode ? { externalCode } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

async function assertTeacherCanMutateQuestion(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
  actionVerb = 'chỉnh sửa hoặc thay đổi trạng thái',
): Promise<{ external_code: string | null }> {
  const authorRow = await db
    .prepare(
      `SELECT q.id, q.external_code, au.system_role AS author_role
       FROM questions q
       LEFT JOIN app_users au ON au.id = q.created_by_user_id
       WHERE q.id = ?1
       LIMIT 1`,
    )
    .bind(questionId)
    .first<{
      id: string;
      external_code: string | null;
      author_role: UserRole | null;
    }>();

  if (!authorRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy câu hỏi.');
  }

  if (principal.role === 'teacher' && authorRow.author_role === 'owner') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      `Giảng viên không được phép ${actionVerb} câu hỏi do Owner đưa lên.`,
    );
  }

  return { external_code: authorRow.external_code };
}

export async function updateQuestionRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
  input: Partial<QuestionInput>,
): Promise<ManagedQuestion> {
  const current = await getQuestionForTeacher(db, principal, questionId);
  await assertTeacherCanMutateQuestion(db, principal, questionId);

  if (
    (input.topicId !== undefined && typeof input.topicId !== 'string') ||
    (input.stem !== undefined && typeof input.stem !== 'string') ||
    (input.correctOptionId !== undefined && typeof input.correctOptionId !== 'string') ||
    (input.explanation !== undefined && typeof input.explanation !== 'string') ||
    (input.externalCode !== undefined &&
      input.externalCode !== null &&
      typeof input.externalCode !== 'string') ||
    (input.options !== undefined &&
      (!Array.isArray(input.options) ||
        input.options.some(
          (o) => !o || typeof o.id !== 'string' || typeof o.text !== 'string',
        )))
  ) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Dữ liệu cập nhật câu hỏi không hợp lệ.');
  }

  const nextTopicId = input.topicId !== undefined ? input.topicId.trim() : current.topicId;
  const nextDifficulty = input.difficulty ?? current.difficulty;
  const nextStem = input.stem !== undefined ? input.stem.trim() : current.stem;
  const nextOptions =
    input.options !== undefined
      ? input.options.map((o) => ({ id: o.id.trim().toUpperCase(), text: o.text.trim() }))
      : current.options;
  const nextCorrect =
    input.correctOptionId !== undefined
      ? input.correctOptionId.trim().toUpperCase()
      : current.correctOptionId;
  const nextExplanation =
    input.explanation !== undefined ? input.explanation.trim() : current.explanation;
  const nextStatus = input.status ?? current.status;
  const nextExternalCode =
    input.externalCode !== undefined
      ? input.externalCode.trim() || undefined
      : current.externalCode;

  validateQuestionPayloadForPublishOrSave({
    topicId: nextTopicId,
    difficulty: nextDifficulty,
    stem: nextStem,
    options: nextOptions,
    correctOptionId: nextCorrect,
    explanation: nextExplanation,
    externalCode: nextExternalCode,
  });

  if (nextTopicId !== current.topicId) {
    await assertTeacherTopicManagePermission(db, principal, nextTopicId);
  }

  if (nextExternalCode && (nextExternalCode !== current.externalCode || nextTopicId !== current.topicId)) {
    const dup = await db
      .prepare(`SELECT id FROM questions WHERE topic_id = ?1 AND external_code = ?2 AND id != ?3 LIMIT 1`)
      .bind(nextTopicId, nextExternalCode, questionId)
      .first<{ id: string }>();
    if (dup) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        `Mã câu hỏi "${nextExternalCode}" đã tồn tại trong chủ đề đích.`,
      );
    }
  }

  const nextVersion = current.version + 1;
  const nowIso = new Date().toISOString();

  const topicMeta = await db
    .prepare(
      `SELECT t.course_id, cl.id AS lesson_id
       FROM topics t
       LEFT JOIN course_lessons cl ON cl.backing_topic_id = t.id
       WHERE t.id = ?1
       LIMIT 1`,
    )
    .bind(nextTopicId)
    .first<{ course_id: string; lesson_id: string | null }>();

  const nextTags =
    input.tags !== undefined
      ? parseSemicolonTags(input.tags)
      : (current.tags ?? []);

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE questions
         SET topic_id = ?2,
             course_id = COALESCE(?10, course_id),
             lesson_id = ?11,
             tags = ?12,
             difficulty = ?3,
             stem = ?4,
             correct_option_id = ?5,
             explanation = ?6,
             status = ?7,
             version = version + 1,
             external_code = ?8,
             updated_at = ?9
         WHERE id = ?1`,
      )
      .bind(
        questionId,
        nextTopicId,
        nextDifficulty,
        nextStem,
        nextCorrect,
        nextExplanation,
        nextStatus,
        nextExternalCode ?? null,
        nowIso,
        topicMeta?.course_id ?? null,
        topicMeta?.lesson_id ?? null,
        nextTags.join(';'),
      ),
    db.prepare(`DELETE FROM question_options WHERE question_id = ?1`).bind(questionId),
  ];

  nextOptions.forEach((opt, idx) => {
    stmts.push(
      db
        .prepare(
          `INSERT INTO question_options (question_id, option_id, option_text, sort_order)
           VALUES (?1, ?2, ?3, ?4)`,
        )
        .bind(questionId, opt.id, opt.text, idx + 1),
    );
  });

  stmts.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'QUESTION_UPDATED',
      targetType: 'question',
      targetId: questionId,
      metadata: {
        previousVersion: current.version,
        newVersion: nextVersion,
        status: nextStatus,
      },
      createdAt: nowIso,
    }),
  );

  await db.batch(stmts);

  return {
    id: questionId,
    topicId: nextTopicId,
    difficulty: nextDifficulty,
    stem: nextStem,
    options: nextOptions,
    correctOptionId: nextCorrect,
    explanation: nextExplanation,
    status: nextStatus,
    version: nextVersion,
    ...(nextExternalCode ? { externalCode: nextExternalCode } : {}),
    createdAt: current.createdAt,
    updatedAt: nowIso,
  };
}

export async function publishQuestionRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
): Promise<ManagedQuestion> {
  const current = await getQuestionForTeacher(db, principal, questionId);
  await assertTeacherCanMutateQuestion(db, principal, questionId);
  validateQuestionPayloadForPublishOrSave(current);

  const nowIso = new Date().toISOString();
  await db.batch([
    db
      .prepare(`UPDATE questions SET status = 'published', updated_at = ?2 WHERE id = ?1`)
      .bind(questionId, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'QUESTION_PUBLISHED',
      targetType: 'question',
      targetId: questionId,
      metadata: { version: current.version },
      createdAt: nowIso,
    }),
  ]);

  return {
    ...current,
    status: 'published',
    updatedAt: nowIso,
  };
}

export async function archiveQuestionRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
): Promise<ManagedQuestion> {
  const current = await getQuestionForTeacher(db, principal, questionId);
  await assertTeacherCanMutateQuestion(db, principal, questionId);
  const nowIso = new Date().toISOString();

  await db.batch([
    db
      .prepare(`UPDATE questions SET status = 'archived', updated_at = ?2 WHERE id = ?1`)
      .bind(questionId, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'QUESTION_ARCHIVED',
      targetType: 'question',
      targetId: questionId,
      metadata: { version: current.version },
      createdAt: nowIso,
    }),
  ]);

  return {
    ...current,
    status: 'archived',
    updatedAt: nowIso,
  };
}

export async function deleteQuestionRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
): Promise<void> {
  await getQuestionForTeacher(db, principal, questionId);
  const authorRow = await assertTeacherCanMutateQuestion(
    db,
    principal,
    questionId,
    'xóa',
  );

  const usedInAttempts = await db
    .prepare(`SELECT 1 FROM attempt_items WHERE question_id = ?1 LIMIT 1`)
    .bind(questionId)
    .first<{ 1: number }>();

  if (usedInAttempts) {
    throw new ApiHttpError(
      409,
      'QUESTION_IN_USE',
      'Câu hỏi đã xuất hiện trong bài làm của sinh viên; hãy dùng Lưu trữ (Archive) thay vì xóa.',
    );
  }

  const nowIso = new Date().toISOString();
  await db.batch([
    db.prepare(`DELETE FROM questions WHERE id = ?1`).bind(questionId),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'QUESTION_DELETED',
      targetType: 'question',
      targetId: questionId,
      metadata: { externalCode: authorRow.external_code },
      createdAt: nowIso,
    }),
  ]);
}

async function loadQuestionImportValidationContext(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<{
  topicsById: Map<string, TopicLookupInfo>;
  unauthorizedTopicIds: Set<string>;
  existingExternalCodesByTopic: Map<string, Set<string>>;
}> {
  const managedCourseIds = await resolveTeacherManagedCourseIds(db, principal);

  const topicsRes = await db
    .prepare(`SELECT id, title, course_id FROM topics WHERE is_archived = 0`)
    .all<{ id: string; title: string; course_id: string }>();

  const topicsById = new Map<string, TopicLookupInfo>();
  const unauthorizedTopicIds = new Set<string>();
  const authorizedTopicIds: string[] = [];
  for (const t of topicsRes.results ?? []) {
    if (managedCourseIds !== null && !managedCourseIds.has(t.course_id)) {
      unauthorizedTopicIds.add(t.id);
    } else {
      topicsById.set(t.id, { id: t.id, title: t.title });
      authorizedTopicIds.push(t.id);
    }
  }

  const existingExternalCodesByTopic = new Map<string, Set<string>>();
  if (managedCourseIds === null) {
    const codesRes = await db
      .prepare(`SELECT topic_id, external_code FROM questions WHERE external_code IS NOT NULL`)
      .all<{ topic_id: string; external_code: string }>();
    for (const c of codesRes.results ?? []) {
      if (!c.external_code) continue;
      let set = existingExternalCodesByTopic.get(c.topic_id);
      if (!set) {
        set = new Set<string>();
        existingExternalCodesByTopic.set(c.topic_id, set);
      }
      set.add(c.external_code);
    }
  } else if (authorizedTopicIds.length > 0) {
    const courseList = Array.from(managedCourseIds);
    const placeholders = courseList.map((_, idx) => `?${idx + 1}`).join(', ');
    const codesRes = await db
      .prepare(
        `SELECT q.topic_id, q.external_code
         FROM questions q
         INNER JOIN topics t ON t.id = q.topic_id
         WHERE q.external_code IS NOT NULL
           AND t.course_id IN (${placeholders})`,
      )
      .bind(...courseList)
      .all<{ topic_id: string; external_code: string }>();
    for (const c of codesRes.results ?? []) {
      if (!c.external_code) continue;
      let set = existingExternalCodesByTopic.get(c.topic_id);
      if (!set) {
        set = new Set<string>();
        existingExternalCodesByTopic.set(c.topic_id, set);
      }
      set.add(c.external_code);
    }
  }

  return { topicsById, unauthorizedTopicIds, existingExternalCodesByTopic };
}

async function loadCourseImportLessonContext(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  rawCourseId: string,
): Promise<{
  courseId: string;
  courseLessonsByCode: Map<string, CourseLessonLookupInfo>;
  existingByExternalCode: Map<string, { id: string; authorRole: UserRole | null }>;
}> {
  const courseId = rawCourseId.trim();
  await assertTeacherCourseManagePermission(db, principal, courseId);

  const [lessonsRes, existingRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, course_id, lesson_code, lesson_name, backing_topic_id
         FROM course_lessons
         WHERE course_id = ?1
         ORDER BY sort_order ASC`,
      )
      .bind(courseId)
      .all<{
        id: string;
        course_id: string;
        lesson_code: string;
        lesson_name: string;
        backing_topic_id: string;
      }>(),
    db
      .prepare(
        `SELECT q.id, q.external_code, au.system_role AS author_role
         FROM questions q
         INNER JOIN topics t ON t.id = q.topic_id
         LEFT JOIN app_users au ON au.id = q.created_by_user_id
         WHERE COALESCE(q.course_id, t.course_id) = ?1
           AND q.external_code IS NOT NULL`,
      )
      .bind(courseId)
      .all<{ id: string; external_code: string; author_role: UserRole | null }>(),
  ]);

  const lessons = lessonsRes.results ?? [];
  if (lessons.length === 0) {
    throw new ApiHttpError(
      400,
      'MISSING_COURSE_LESSONS',
      'Học phần chưa khai báo danh sách Bài học (B01..Bxx). Vui lòng thiết lập bài học trước khi import câu hỏi.',
      { details: { courseId, missingLessons: [] } },
    );
  }

  const courseLessonsByCode = new Map<string, CourseLessonLookupInfo>();
  for (const row of lessons) {
    courseLessonsByCode.set(row.lesson_code.trim().toUpperCase(), {
      id: row.id,
      courseId: row.course_id,
      lessonCode: row.lesson_code.trim().toUpperCase(),
      lessonName: row.lesson_name,
      backingTopicId: row.backing_topic_id,
    });
  }

  const existingByExternalCode = new Map<string, { id: string; authorRole: UserRole | null }>();
  for (const row of existingRes.results ?? []) {
    if (row.external_code) {
      existingByExternalCode.set(row.external_code, {
        id: row.id,
        authorRole: row.author_role,
      });
    }
  }

  return { courseId, courseLessonsByCode, existingByExternalCode };
}

export async function previewQuestionsImport(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  params: {
    format: 'csv' | 'json';
    content: string;
    courseId?: string;
    defaultTopicId?: string;
  },
): Promise<QuestionImportPreview> {
  assertTeacherOrOwner(principal);
  const ctx = await loadQuestionImportValidationContext(db, principal);

  if (params.defaultTopicId && ctx.unauthorizedTopicIds.has(params.defaultTopicId.trim())) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền nhập câu hỏi vào chủ đề thuộc lớp do giảng viên khác phụ trách.',
    );
  }

  const courseCtx = params.courseId?.trim()
    ? await loadCourseImportLessonContext(db, principal, params.courseId)
    : null;

  const preview = validateAndBuildQuestionImportPreview({
    format: params.format,
    content: params.content,
    courseId: courseCtx?.courseId,
    defaultTopicId: params.defaultTopicId,
    topicsById: ctx.topicsById,
    courseLessonsByCode: courseCtx?.courseLessonsByCode,
    allowUpsertByCourseExternalCode: Boolean(courseCtx),
    existingExternalCodesByTopic: ctx.existingExternalCodesByTopic,
  });

  if (preview.rows.some((r) => r.topicId && ctx.unauthorizedTopicIds.has(r.topicId))) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Tệp nhập chứa câu hỏi trỏ đến chủ đề ngoài phạm vi lớp bạn phụ trách.',
    );
  }

  return {
    format: preview.format,
    totalRows: preview.totalRows,
    validCount: preview.validCount,
    invalidCount: preview.invalidCount,
    ...(preview.missingLessons.length > 0 ? { missingLessons: preview.missingLessons } : {}),
    rows: preview.rows.map((r) => ({
      rowNumber: r.rowNumber,
      ...(r.externalCode ? { externalCode: r.externalCode } : {}),
      ...(r.topicId ? { topicId: r.topicId } : {}),
      ...(r.topicCode ? { topicCode: r.topicCode } : {}),
      ...(r.difficulty ? { difficulty: r.difficulty } : {}),
      stemPreview: r.stemPreview,
      ...(r.tags ? { tags: r.tags } : {}),
      isValid: r.isValid,
      errors: r.errors,
    })),
  };
}

export const DEFAULT_IMPORT_CHUNK_CLAIM_TTL_MS = 30_000;

interface ImportJobLedgerRow {
  id: string;
  format: 'csv' | 'json';
  status: 'in_progress' | 'completed' | 'partial' | 'failed';
  total_rows: number;
  imported_count: number;
  skipped_invalid_count: number;
  chunks_committed: number;
  total_chunks: number;
  last_chunk_index: number;
  committed_chunk_keys_json: string;
}

interface ImportChunkLedgerRow {
  id: string;
  job_id: string;
  chunk_index: number;
  payload_sha256: string;
  status: 'in_progress' | 'committed' | 'partial' | 'failed';
  claim_token: string | null;
  claim_expires_at: string | null;
  total_rows: number;
  valid_rows_count: number;
  imported_count: number;
  skipped_invalid_count: number;
  committed_row_indices_json: string;
  error_message: string | null;
}

export async function computeQuestionImportChunkSha256(params: {
  format: 'csv' | 'json';
  courseId?: string;
  defaultTopicId?: string;
  content: string;
}): Promise<string> {
  const normalizedContent = (params.content ?? '').replace(/\r\n/g, '\n').trim();
  const trimmedCourseId = (params.courseId ?? '').trim();
  const canonical = JSON.stringify({
    format: params.format,
    ...(trimmedCourseId ? { courseId: trimmedCourseId } : {}),
    defaultTopicId: (params.defaultTopicId ?? '').trim(),
    content: normalizedContent,
  });
  const encoded = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readImportJobRow(
  db: D1DatabaseLike,
  userId: string,
  idempotencyKey: string,
): Promise<ImportJobLedgerRow | null> {
  return db
    .prepare(
      `SELECT
         id, format, status, total_rows, imported_count, skipped_invalid_count,
         chunks_committed, total_chunks, last_chunk_index, committed_chunk_keys_json
       FROM question_import_jobs
       WHERE created_by_user_id = ?1 AND idempotency_key = ?2
       LIMIT 1`,
    )
    .bind(userId, idempotencyKey)
    .first<ImportJobLedgerRow>();
}

async function readImportChunkRow(
  db: D1DatabaseLike,
  jobId: string,
  chunkIndex: number,
): Promise<ImportChunkLedgerRow | null> {
  return db
    .prepare(
      `SELECT
         id, job_id, chunk_index, payload_sha256, status, claim_token, claim_expires_at,
         total_rows, valid_rows_count, imported_count, skipped_invalid_count,
         committed_row_indices_json, error_message
       FROM question_import_job_chunks
       WHERE job_id = ?1 AND chunk_index = ?2
       LIMIT 1`,
    )
    .bind(jobId, chunkIndex)
    .first<ImportChunkLedgerRow>();
}

async function recomputeAndPersistImportJobSummary(
  db: D1DatabaseLike,
  jobId: string,
  lastChunkIndex: number,
  nowIso: string,
  errorRecordJson?: string,
  beforeSummaryUpdateHook?: (info: {
    jobId: string;
    chunkIndex: number;
  }) => Promise<void> | void,
): Promise<ImportJobLedgerRow> {
  if (beforeSummaryUpdateHook) {
    await beforeSummaryUpdateHook({ jobId, chunkIndex: lastChunkIndex });
  }

  // Single atomic SQL UPDATE computing every aggregate directly from the live
  // `question_import_job_chunks` ledger at execution time. Independent Worker
  // isolates can never overwrite a newer summary with a stale JS snapshot.
  const updated = await db
    .prepare(
      `UPDATE question_import_jobs
       SET imported_count = COALESCE(
             (SELECT SUM(c.imported_count) FROM question_import_job_chunks c WHERE c.job_id = ?1),
             0
           ),
           skipped_invalid_count = COALESCE(
             (SELECT SUM(c.skipped_invalid_count) FROM question_import_job_chunks c WHERE c.job_id = ?1),
             0
           ),
           chunks_committed = COALESCE(
             (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status = 'committed'),
             0
           ),
           committed_chunk_keys_json = COALESCE(
             (
               SELECT json_group_array(CAST(ordered.chunk_index AS TEXT))
               FROM (
                 SELECT c.chunk_index
                 FROM question_import_job_chunks c
                 WHERE c.job_id = ?1 AND c.status = 'committed'
                 ORDER BY c.chunk_index ASC
               ) ordered
             ),
             '[]'
           ),
           status = CASE
             WHEN COALESCE(
                    (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status = 'committed'),
                    0
                  ) >= question_import_jobs.total_chunks
               AND COALESCE(
                    (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status IN ('partial', 'failed', 'in_progress')),
                    0
                  ) = 0
               THEN 'completed'
             WHEN COALESCE(
                    (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status = 'partial'),
                    0
                  ) > 0
               OR (
                 COALESCE(
                   (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status = 'failed'),
                   0
                 ) > 0
                 AND COALESCE(
                   (SELECT SUM(c.imported_count) FROM question_import_job_chunks c WHERE c.job_id = ?1),
                   0
                 ) > 0
               )
               THEN 'partial'
             WHEN COALESCE(
                    (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status = 'failed'),
                    0
                  ) > 0
               AND COALESCE(
                    (SELECT SUM(c.imported_count) FROM question_import_job_chunks c WHERE c.job_id = ?1),
                    0
                  ) = 0
               AND COALESCE(
                    (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status = 'committed'),
                    0
                  ) = 0
               THEN 'failed'
             ELSE 'in_progress'
           END,
           last_chunk_index = CASE
             WHEN ?2 >= 0 AND ?2 > last_chunk_index THEN ?2
             ELSE last_chunk_index
           END,
           errors_json = CASE
             WHEN COALESCE(
                    (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status = 'committed'),
                    0
                  ) >= question_import_jobs.total_chunks
               AND COALESCE(
                    (SELECT COUNT(*) FROM question_import_job_chunks c WHERE c.job_id = ?1 AND c.status IN ('partial', 'failed', 'in_progress')),
                    0
                  ) = 0
               THEN '[]'
             WHEN ?3 IS NOT NULL THEN ?3
             ELSE errors_json
           END,
           updated_at = CASE
             WHEN updated_at > ?4 THEN updated_at
             ELSE ?4
           END
       WHERE id = ?1
       RETURNING
         id, format, status, total_rows, imported_count, skipped_invalid_count,
         chunks_committed, total_chunks, last_chunk_index, committed_chunk_keys_json`,
    )
    .bind(jobId, lastChunkIndex, errorRecordJson ?? null, nowIso)
    .first<ImportJobLedgerRow>();

  if (!updated) {
    throw new ApiHttpError(500, 'INTERNAL_ERROR', 'Không thể đọc trạng thái job nhập câu hỏi.');
  }
  return updated;
}

export interface CommitQuestionsImportOptions {
  claimTtlMs?: number;
  maxWaitPolls?: number;
  pollIntervalMs?: number;
  nowMs?: () => number;
  beforeSubBatchHook?: (info: {
    jobId: string;
    chunkIndex: number;
    batchIndex: number;
    offset: number;
    claimToken: string;
    committedRowIndices: number[];
  }) => Promise<void> | void;
  afterSubBatchHook?: (info: {
    jobId: string;
    chunkIndex: number;
    batchIndex: number;
    offset: number;
    claimToken: string;
    committedRowIndices: number[];
  }) => Promise<void> | void;
  beforeFinalizeChunkHook?: (info: {
    jobId: string;
    chunkIndex: number;
    claimToken: string;
  }) => Promise<void> | void;
  beforeSummaryUpdateHook?: (info: {
    jobId: string;
    chunkIndex: number;
  }) => Promise<void> | void;
}

function createClaimSupersededError(params: {
  jobId: string;
  idempotencyKey?: string;
  chunkIndex: number;
}): ApiHttpError {
  return new ApiHttpError(
    409,
    'CONFLICT',
    'Phiên xử lý chunk import đã hết hạn hoặc bị thay thế bởi một yêu cầu khôi phục mới hơn.',
    {
      headers: { 'retry-after': '2' },
      details: {
        reason: 'CHUNK_CLAIM_SUPERSEDED',
        recoverable: true,
        importJobId: params.jobId,
        ...(params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : {}),
        chunkIndex: params.chunkIndex,
      },
    },
  );
}

export async function commitQuestionsImport(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  params: QuestionImportCommitInput,
  options?: CommitQuestionsImportOptions,
): Promise<QuestionImportCommitResult> {
  assertTeacherOrOwner(principal);

  const chunkIndex = params.chunkIndex ?? 0;
  const totalChunks = params.totalChunks ?? 1;
  if (
    !Number.isInteger(chunkIndex) ||
    chunkIndex < 0 ||
    !Number.isInteger(totalChunks) ||
    totalChunks < 1 ||
    chunkIndex >= totalChunks ||
    totalChunks > 200
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Tham số phân đoạn import (chunkIndex / totalChunks) không hợp lệ.',
    );
  }

  const getNowMs = options?.nowMs ?? (() => Date.now());
  const claimTtlMs = options?.claimTtlMs ?? DEFAULT_IMPORT_CHUNK_CLAIM_TTL_MS;
  const maxWaitPolls = options?.maxWaitPolls ?? 10;
  const pollIntervalMs = options?.pollIntervalMs ?? 25;

  const trimmedIdempotencyKey = params.idempotencyKey?.trim() || undefined;
  const effectiveIdempotencyKey = trimmedIdempotencyKey ?? `single-${crypto.randomUUID()}`;
  const payloadSha256 = await computeQuestionImportChunkSha256({
    format: params.format,
    courseId: params.courseId,
    defaultTopicId: params.defaultTopicId,
    content: params.content,
  });

  // 1. Check durable job & chunk ledger FIRST so identical retries deduplicate cleanly
  //    and mismatched payloads on the same (idempotencyKey, chunkIndex) fail closed with 409 CONFLICT.
  let existingJob = trimmedIdempotencyKey
    ? await readImportJobRow(db, principal.userId, trimmedIdempotencyKey)
    : null;
  let existingChunk: ImportChunkLedgerRow | null = null;

  if (existingJob) {
    if (
      existingJob.format !== params.format ||
      existingJob.total_chunks !== totalChunks
    ) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        'Tham số job (format hoặc totalChunks) không khớp với idempotencyKey đã sử dụng trước đó.',
        {
          details: {
            reason: 'JOB_PARAMS_MISMATCH',
            importJobId: existingJob.id,
            idempotencyKey: trimmedIdempotencyKey,
            expectedFormat: existingJob.format,
            expectedTotalChunks: existingJob.total_chunks,
          },
        },
      );
    }

    existingChunk = await readImportChunkRow(db, existingJob.id, chunkIndex);
    if (existingChunk) {
      if (existingChunk.payload_sha256 !== payloadSha256) {
        throw new ApiHttpError(
          409,
          'CONFLICT',
          `Nội dung chunk ${chunkIndex + 1}/${totalChunks} không khớp với dữ liệu đã gửi trước đó cho cùng idempotencyKey. Tuyệt đối không thể dùng lại idempotencyKey + chunkIndex cho nội dung khác.`,
          {
            details: {
              reason: 'CHUNK_PAYLOAD_MISMATCH',
              importJobId: existingJob.id,
              idempotencyKey: trimmedIdempotencyKey,
              chunkIndex,
            },
          },
        );
      }

      if (existingChunk.status === 'committed') {
        return {
          format: existingJob.format,
          totalRows: existingJob.total_rows,
          importedCount: existingJob.imported_count,
          skippedInvalidCount: existingJob.skipped_invalid_count,
          chunksCommitted: existingJob.chunks_committed,
          importJobId: existingJob.id,
          idempotencyKey: trimmedIdempotencyKey,
          chunkIndex,
          chunkImportedCount: 0,
          totalChunks: existingJob.total_chunks,
          status: existingJob.status,
          deduplicated: true,
          partial: existingJob.status === 'partial',
        };
      }
    } else {
      const legacyCommittedKeys = JSON.parse(
        existingJob.committed_chunk_keys_json || '[]',
      ) as string[];
      if (legacyCommittedKeys.includes(String(chunkIndex))) {
        throw new ApiHttpError(
          409,
          'CONFLICT',
          'Chunk này đã được ghi trước migration 0004 nên không có hash đối chiếu nội dung; không thể tự động bỏ qua an toàn.',
          {
            details: {
              reason: 'LEGACY_CHUNK_HASH_UNAVAILABLE',
              importJobId: existingJob.id,
              idempotencyKey: trimmedIdempotencyKey,
              chunkIndex,
            },
          },
        );
      }
    }
  }

  // 2. Load authorization scope & existing external codes, validating chunk content
  const ctx = await loadQuestionImportValidationContext(db, principal);

  if (params.defaultTopicId && ctx.unauthorizedTopicIds.has(params.defaultTopicId.trim())) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền nhập câu hỏi vào chủ đề thuộc lớp do giảng viên khác phụ trách.',
    );
  }

  const courseCtx = params.courseId?.trim()
    ? await loadCourseImportLessonContext(db, principal, params.courseId)
    : null;

  const buildPreviewExcludingCommittedRows = (committedRows: Set<number>) => {
    let effectiveCodesByTopic = ctx.existingExternalCodesByTopic;
    if (!courseCtx && committedRows.size > 0) {
      const rawPreviewForCodes = validateAndBuildQuestionImportPreview({
        format: params.format,
        content: params.content,
        defaultTopicId: params.defaultTopicId,
        topicsById: ctx.topicsById,
        existingExternalCodesByTopic: new Map<string, Set<string>>(),
        maxRows: 100,
      });
      const clonedMap = new Map<string, Set<string>>();
      for (const [tid, set] of ctx.existingExternalCodesByTopic.entries()) {
        clonedMap.set(tid, new Set(set));
      }
      for (const row of rawPreviewForCodes.rows) {
        if (committedRows.has(row.rowNumber) && row.externalCode && row.topicId) {
          clonedMap.get(row.topicId)?.delete(row.externalCode);
        }
      }
      effectiveCodesByTopic = clonedMap;
    }

    return validateAndBuildQuestionImportPreview({
      format: params.format,
      content: params.content,
      courseId: courseCtx?.courseId,
      defaultTopicId: params.defaultTopicId,
      topicsById: ctx.topicsById,
      courseLessonsByCode: courseCtx?.courseLessonsByCode,
      allowUpsertByCourseExternalCode: Boolean(courseCtx),
      existingExternalCodesByTopic: effectiveCodesByTopic,
      maxRows: 100,
    });
  };

  const initialPreviouslyCommittedRowIndices = new Set<number>(
    existingChunk && existingChunk.payload_sha256 === payloadSha256
      ? (JSON.parse(existingChunk.committed_row_indices_json || '[]') as number[])
      : [],
  );

  let preview = buildPreviewExcludingCommittedRows(initialPreviouslyCommittedRowIndices);

  if (courseCtx && preview.missingLessons.length > 0) {
    throw new ApiHttpError(
      422,
      'MISSING_COURSE_LESSONS',
      `Tệp nhập có ${preview.missingLessons.length} câu hỏi trỏ tới mã bài học chưa khai báo trong Học phần. Đã từ chối toàn bộ batch.`,
      {
        details: {
          courseId: courseCtx.courseId,
          missingLessons: preview.missingLessons,
        },
      },
    );
  }

  if (preview.rows.some((r) => r.topicId && ctx.unauthorizedTopicIds.has(r.topicId))) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Tệp nhập chứa câu hỏi trỏ đến chủ đề ngoài phạm vi lớp bạn phụ trách.',
    );
  }

  let validRows = preview.rows.filter((r) => r.isValid && r.normalized);

  if (validRows.length === 0) {
    throw new ApiHttpError(
      422,
      'VALIDATION_ERROR',
      'Không có câu hỏi hợp lệ nào để nhập vào ngân hàng câu hỏi.',
      {
        details: {
          totalRows: preview.totalRows,
          invalidCount: preview.invalidCount,
        },
      },
    );
  }

  const maxCommitForRequest = courseCtx ? 100 : MAX_QUESTIONS_PER_COMMIT_REQUEST;
  if (validRows.length > maxCommitForRequest) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      `Mỗi lượt commit tối đa ${maxCommitForRequest} câu hỏi để đảm bảo giới hạn D1 Worker. Vui lòng chia nhỏ thành nhiều chunk với idempotencyKey.`,
      {
        details: {
          maxQuestionsPerRequest: maxCommitForRequest,
          receivedValidQuestions: validRows.length,
        },
      },
    );
  }

  const declaredTotalRows =
    typeof params.totalRows === 'number' &&
    Number.isInteger(params.totalRows) &&
    params.totalRows >= preview.totalRows
      ? params.totalRows
      : preview.totalRows;

  // 3. Race-safe upsert of parent question_import_jobs row (handles concurrent chunks for same idempotencyKey)
  const startNowIso = new Date(getNowMs()).toISOString();
  if (!existingJob) {
    const candidateJobId = `imp-${crypto.randomUUID()}`;
    await db
      .prepare(
        `INSERT INTO question_import_jobs (
           id, created_by_user_id, format, status, total_rows, imported_count, skipped_invalid_count,
           chunks_committed, total_chunks, last_chunk_index, idempotency_key, committed_chunk_keys_json,
           errors_json, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, 'in_progress', ?4, 0, 0, 0, ?5, -1, ?6, '[]', '[]', ?7, ?7)
         ON CONFLICT (created_by_user_id, idempotency_key) DO NOTHING`,
      )
      .bind(
        candidateJobId,
        principal.userId,
        params.format,
        declaredTotalRows,
        totalChunks,
        effectiveIdempotencyKey,
        startNowIso,
      )
      .run();

    existingJob = await readImportJobRow(db, principal.userId, effectiveIdempotencyKey);
    if (!existingJob) {
      throw new ApiHttpError(500, 'INTERNAL_ERROR', 'Không thể khởi tạo phiên nhập câu hỏi.');
    }
    if (
      existingJob.format !== params.format ||
      existingJob.total_chunks !== totalChunks
    ) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        'Tham số job (format hoặc totalChunks) không khớp với idempotencyKey đã sử dụng trước đó.',
        {
          details: {
            reason: 'JOB_PARAMS_MISMATCH',
            importJobId: existingJob.id,
            idempotencyKey: trimmedIdempotencyKey,
          },
        },
      );
    }
  }

  const jobId = existingJob.id;

  // 4. Atomically claim (job_id, chunk_index) in question_import_job_chunks
  let activeClaimToken: string | null = null;
  let committedRowIndices: number[] = [];

  for (let poll = 0; poll <= maxWaitPolls; poll += 1) {
    const nowMs = getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const claimExpiresIso = new Date(nowMs + claimTtlMs).toISOString();
    const candidateClaimToken = crypto.randomUUID();
    const candidateChunkRowId = `impchk-${crypto.randomUUID()}`;

    // Attempt initial atomic insert claim
    const insertedRes = await db
      .prepare(
        `INSERT INTO question_import_job_chunks (
           id, job_id, chunk_index, payload_sha256, status, claim_token, claim_expires_at,
           total_rows, valid_rows_count, imported_count, skipped_invalid_count,
           committed_row_indices_json, error_message, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, ?4, 'in_progress', ?5, ?6, ?7, ?8, 0, 0, '[]', NULL, ?9, ?9)
         ON CONFLICT (job_id, chunk_index) DO NOTHING
         RETURNING id, committed_row_indices_json`,
      )
      .bind(
        candidateChunkRowId,
        jobId,
        chunkIndex,
        payloadSha256,
        candidateClaimToken,
        claimExpiresIso,
        preview.totalRows,
        validRows.length,
        nowIso,
      )
      .all<{ id: string; committed_row_indices_json: string }>();

    if (insertedRes.results && insertedRes.results.length > 0) {
      activeClaimToken = candidateClaimToken;
      committedRowIndices = [];
      break;
    }

    // Row already exists: inspect hash and status
    const currentChunk = await readImportChunkRow(db, jobId, chunkIndex);
    if (!currentChunk) {
      continue;
    }

    if (currentChunk.payload_sha256 !== payloadSha256) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        `Nội dung chunk ${chunkIndex + 1}/${totalChunks} không khớp với dữ liệu đã gửi trước đó cho cùng idempotencyKey.`,
        {
          details: {
            reason: 'CHUNK_PAYLOAD_MISMATCH',
            importJobId: jobId,
            idempotencyKey: trimmedIdempotencyKey,
            chunkIndex,
          },
        },
      );
    }

    if (currentChunk.status === 'committed') {
      const freshJob = (await readImportJobRow(db, principal.userId, effectiveIdempotencyKey)) ?? existingJob;
      return {
        format: freshJob.format,
        totalRows: freshJob.total_rows,
        importedCount: freshJob.imported_count,
        skippedInvalidCount: freshJob.skipped_invalid_count,
        chunksCommitted: freshJob.chunks_committed,
        importJobId: freshJob.id,
        ...(trimmedIdempotencyKey ? { idempotencyKey: trimmedIdempotencyKey } : {}),
        chunkIndex,
        chunkImportedCount: 0,
        totalChunks: freshJob.total_chunks,
        status: freshJob.status,
        deduplicated: true,
        partial: freshJob.status === 'partial',
      };
    }

    // Reclaim if partial/failed OR expired in_progress claim
    const reclaimRes = await db
      .prepare(
        `UPDATE question_import_job_chunks
         SET status = 'in_progress',
             claim_token = ?4,
             claim_expires_at = ?5,
             updated_at = ?6
         WHERE job_id = ?1
           AND chunk_index = ?2
           AND payload_sha256 = ?3
           AND (
             status IN ('partial', 'failed')
             OR (
               status = 'in_progress'
               AND (claim_expires_at IS NULL OR claim_expires_at <= ?6)
             )
           )
         RETURNING id, committed_row_indices_json`,
      )
      .bind(jobId, chunkIndex, payloadSha256, candidateClaimToken, claimExpiresIso, nowIso)
      .all<{ id: string; committed_row_indices_json: string }>();

    if (reclaimRes.results && reclaimRes.results.length > 0) {
      activeClaimToken = candidateClaimToken;
      committedRowIndices = JSON.parse(
        reclaimRes.results[0].committed_row_indices_json || '[]',
      ) as number[];
      break;
    }

    if (poll < maxWaitPolls && pollIntervalMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }

  if (!activeClaimToken) {
    const finalChunk = await readImportChunkRow(db, jobId, chunkIndex);
    if (finalChunk && finalChunk.payload_sha256 !== payloadSha256) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        `Nội dung chunk ${chunkIndex + 1}/${totalChunks} không khớp với dữ liệu đã gửi trước đó cho cùng idempotencyKey.`,
        {
          details: {
            reason: 'CHUNK_PAYLOAD_MISMATCH',
            importJobId: jobId,
            idempotencyKey: trimmedIdempotencyKey,
            chunkIndex,
          },
        },
      );
    }
    if (finalChunk && finalChunk.status === 'committed') {
      const freshJob = (await readImportJobRow(db, principal.userId, effectiveIdempotencyKey)) ?? existingJob;
      return {
        format: freshJob.format,
        totalRows: freshJob.total_rows,
        importedCount: freshJob.imported_count,
        skippedInvalidCount: freshJob.skipped_invalid_count,
        chunksCommitted: freshJob.chunks_committed,
        importJobId: freshJob.id,
        ...(trimmedIdempotencyKey ? { idempotencyKey: trimmedIdempotencyKey } : {}),
        chunkIndex,
        chunkImportedCount: 0,
        totalChunks: freshJob.total_chunks,
        status: freshJob.status,
        deduplicated: true,
        partial: freshJob.status === 'partial',
      };
    }

    throw new ApiHttpError(
      409,
      'CONFLICT',
      `Chunk ${chunkIndex + 1}/${totalChunks} đang được xử lý đồng thời bởi một yêu cầu khác, vui lòng thử lại sau giây lát.`,
      {
        headers: { 'retry-after': '2' },
        details: {
          reason: 'CHUNK_IN_PROGRESS',
          recoverable: true,
          importJobId: jobId,
          idempotencyKey: trimmedIdempotencyKey,
          chunkIndex,
        },
      },
    );
  }

  // 5. Filter out rows already durably committed in an earlier partial attempt of THIS chunk.
  //    If additional rows were committed between initial read and claim takeover, rebuild
  //    the in-memory preview excluding those rows' external_codes so skipped_invalid_count stays exact.
  const committedIndexSet = new Set<number>(committedRowIndices);
  if (
    committedIndexSet.size !== initialPreviouslyCommittedRowIndices.size ||
    committedRowIndices.some((idx) => !initialPreviouslyCommittedRowIndices.has(idx))
  ) {
    preview = buildPreviewExcludingCommittedRows(committedIndexSet);
    validRows = preview.rows.filter((r) => r.isValid && r.normalized);
  }
  const remainingValidRows = validRows.filter((r) => !committedIndexSet.has(r.rowNumber));

  const QUESTIONS_PER_SUB_BATCH = courseCtx ? 6 : 8; // <= 37-41 stmts per atomic D1 batch
  let questionsCommittedInRequest = 0;
  let insertedCountInRequest = 0;
  let updatedCountInRequest = 0;
  const lessonStatsMap = new Map<
    string,
    { lessonCode: string; lessonName: string; insertedCount: number; updatedCount: number }
  >();
  const topicCourseCache = new Map<string, string>();
  if (courseCtx) {
    for (const lessonInfo of courseCtx.courseLessonsByCode.values()) {
      topicCourseCache.set(lessonInfo.backingTopicId, lessonInfo.courseId);
    }
  }

  try {
    let batchIndex = 0;
    for (let offset = 0; offset < remainingValidRows.length; offset += QUESTIONS_PER_SUB_BATCH) {
      if (options?.beforeSubBatchHook) {
        await options.beforeSubBatchHook({
          jobId,
          chunkIndex,
          batchIndex,
          offset,
          claimToken: activeClaimToken,
          committedRowIndices: Array.from(committedIndexSet).sort((a, b) => a - b),
        });
      }

      const batchRows = remainingValidRows.slice(offset, offset + QUESTIONS_PER_SUB_BATCH);
      const batchNowMs = getNowMs();
      const batchNowIso = new Date(batchNowMs).toISOString();
      const renewedExpiresIso = new Date(batchNowMs + claimTtlMs).toISOString();
      const stmts: D1PreparedStatement[] = [];
      const questionStmtIndices: number[] = [];
      const optionStmtIndices: number[] = [];
      let expectedOptionsCount = 0;
      let batchInsertedCount = 0;
      let batchUpdatedCount = 0;
      const batchLessonDeltas: Array<{ lessonCode: string; lessonName: string; isUpdate: boolean }> = [];

      const nextCommittedSet = new Set<number>(committedIndexSet);

      for (const row of batchRows) {
        const item = row.normalized!;
        const serializedTags = (item.tags ?? []).join(';');
        const existingCourseMatch =
          courseCtx && item.externalCode
            ? courseCtx.existingByExternalCode.get(item.externalCode)
            : undefined;

        if (existingCourseMatch) {
          if (principal.role === 'teacher' && existingCourseMatch.authorRole === 'owner') {
            throw new ApiHttpError(
              403,
              'FORBIDDEN',
              `Giảng viên không được phép ghi đè câu hỏi "${item.externalCode}" do Owner đưa lên.`,
            );
          }
        }

        const qId = existingCourseMatch ? existingCourseMatch.id : `q-${crypto.randomUUID()}`;
        nextCommittedSet.add(row.rowNumber);

        questionStmtIndices.push(stmts.length);
        if (existingCourseMatch) {
          batchUpdatedCount += 1;
          stmts.push(
            db
              .prepare(
                `UPDATE questions
                 SET topic_id = ?2,
                     course_id = ?3,
                     lesson_id = ?4,
                     tags = ?5,
                     difficulty = ?6,
                     stem = ?7,
                     correct_option_id = ?8,
                     explanation = ?9,
                     status = ?10,
                     version = version + 1,
                     updated_at = ?11
                 WHERE id = ?1
                   AND EXISTS (
                     SELECT 1
                     FROM question_import_job_chunks c
                     WHERE c.job_id = ?12
                       AND c.chunk_index = ?13
                       AND c.status = 'in_progress'
                       AND c.claim_token = ?14
                       AND c.payload_sha256 = ?15
                       AND (c.claim_expires_at IS NULL OR c.claim_expires_at > ?11)
                   )
                 RETURNING id`,
              )
              .bind(
                qId,
                item.topicId,
                item.courseId ?? courseCtx?.courseId ?? null,
                item.lessonId ?? null,
                serializedTags,
                item.difficulty,
                item.stem,
                item.correctOptionId,
                item.explanation,
                item.status,
                batchNowIso,
                jobId,
                chunkIndex,
                activeClaimToken,
                payloadSha256,
              ),
          );
          stmts.push(
            db
              .prepare(
                `DELETE FROM question_options
                 WHERE question_id = ?1
                   AND EXISTS (
                     SELECT 1
                     FROM question_import_job_chunks c
                     WHERE c.job_id = ?2
                       AND c.chunk_index = ?3
                       AND c.status = 'in_progress'
                       AND c.claim_token = ?4
                       AND c.payload_sha256 = ?5
                       AND (c.claim_expires_at IS NULL OR c.claim_expires_at > ?6)
                   )`,
              )
              .bind(qId, jobId, chunkIndex, activeClaimToken, payloadSha256, batchNowIso),
          );
        } else {
          batchInsertedCount += 1;
          let resolvedCourseId = item.courseId ?? courseCtx?.courseId ?? topicCourseCache.get(item.topicId) ?? null;
          if (!resolvedCourseId) {
            const topicCourseRow = await db
              .prepare(`SELECT course_id FROM topics WHERE id = ?1 LIMIT 1`)
              .bind(item.topicId)
              .first<{ course_id: string }>();
            if (topicCourseRow?.course_id) {
              resolvedCourseId = topicCourseRow.course_id;
              topicCourseCache.set(item.topicId, resolvedCourseId);
            }
          }

          // Lease-fenced INSERT: writes 0 rows if claim_token was superseded, chunk left
          // 'in_progress', payload_sha256 mismatched, or claim_expires_at already passed.
          stmts.push(
            db
              .prepare(
                `INSERT INTO questions (
                   id, topic_id, course_id, lesson_id, tags, difficulty, stem, correct_option_id, explanation,
                   status, version, external_code, created_by_user_id, created_at, updated_at
                 )
                 SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 1, ?11, ?12, ?13, ?13
                 WHERE EXISTS (
                   SELECT 1
                   FROM question_import_job_chunks c
                   WHERE c.job_id = ?14
                     AND c.chunk_index = ?15
                     AND c.status = 'in_progress'
                     AND c.claim_token = ?16
                     AND c.payload_sha256 = ?17
                     AND (c.claim_expires_at IS NULL OR c.claim_expires_at > ?13)
                 )
                 RETURNING id`,
              )
              .bind(
                qId,
                item.topicId,
                resolvedCourseId,
                item.lessonId ?? null,
                serializedTags,
                item.difficulty,
                item.stem,
                item.correctOptionId,
                item.explanation,
                item.status,
                item.externalCode ?? null,
                principal.userId,
                batchNowIso,
                jobId,
                chunkIndex,
                activeClaimToken,
                payloadSha256,
              ),
          );
        }

        if (courseCtx && item.lessonCode) {
          const lessonInfo = courseCtx.courseLessonsByCode.get(item.lessonCode);
          if (lessonInfo) {
            batchLessonDeltas.push({
              lessonCode: lessonInfo.lessonCode,
              lessonName: lessonInfo.lessonName,
              isUpdate: Boolean(existingCourseMatch),
            });
          }
        }

        item.options.forEach((opt, idx) => {
          expectedOptionsCount += 1;
          optionStmtIndices.push(stmts.length);
          stmts.push(
            db
              .prepare(
                `INSERT INTO question_options (question_id, option_id, option_text, sort_order)
                 SELECT ?1, ?2, ?3, ?4
                 WHERE EXISTS (
                   SELECT 1
                   FROM questions q
                   INNER JOIN question_import_job_chunks c
                     ON c.job_id = ?5
                    AND c.chunk_index = ?6
                    AND c.status = 'in_progress'
                    AND c.claim_token = ?7
                    AND c.payload_sha256 = ?8
                    AND (c.claim_expires_at IS NULL OR c.claim_expires_at > ?9)
                   WHERE q.id = ?1
                 )
                 RETURNING question_id`,
              )
              .bind(
                qId,
                opt.id,
                opt.text,
                idx + 1,
                jobId,
                chunkIndex,
                activeClaimToken,
                payloadSha256,
                batchNowIso,
              ),
          );
        });
      }

      const sortedNextCommitted = Array.from(nextCommittedSet).sort((a, b) => a - b);
      const ledgerStmtIndex = stmts.length;
      stmts.push(
        db
          .prepare(
            `UPDATE question_import_job_chunks
             SET committed_row_indices_json = ?4,
                 imported_count = ?5,
                 claim_expires_at = ?6,
                 updated_at = ?7
             WHERE job_id = ?1
               AND chunk_index = ?2
               AND status = 'in_progress'
               AND claim_token = ?3
               AND payload_sha256 = ?8
               AND (claim_expires_at IS NULL OR claim_expires_at > ?7)
             RETURNING id`,
          )
          .bind(
            jobId,
            chunkIndex,
            activeClaimToken,
            JSON.stringify(sortedNextCommitted),
            sortedNextCommitted.length,
            renewedExpiresIso,
            batchNowIso,
            payloadSha256,
          ),
      );

      const batchResults = await db.batch(stmts);
      const ledgerResult = batchResults[ledgerStmtIndex];
      const ledgerChanges =
        (ledgerResult?.results?.length ?? 0) > 0
          ? ledgerResult.results.length
          : Number(ledgerResult?.meta?.changes ?? 0);

      let insertedQuestionsCount = 0;
      for (const qStmtIdx of questionStmtIndices) {
        const res = batchResults[qStmtIdx];
        insertedQuestionsCount +=
          (res?.results?.length ?? 0) > 0 ? res.results.length : Number(res?.meta?.changes ?? 0);
      }

      let insertedOptionsCount = 0;
      for (const oStmtIdx of optionStmtIndices) {
        const res = batchResults[oStmtIdx];
        insertedOptionsCount +=
          (res?.results?.length ?? 0) > 0 ? res.results.length : Number(res?.meta?.changes ?? 0);
      }

      if (
        ledgerChanges !== 1 ||
        insertedQuestionsCount !== batchRows.length ||
        insertedOptionsCount !== expectedOptionsCount
      ) {
        // Because all INSERTs and the ledger UPDATE share the same SQL lease fence inside
        // one atomic D1 batch, a superseded/expired worker commits 0 questions, 0 options,
        // and 0 ledger changes, then aborts cleanly without touching summary or audit logs.
        throw createClaimSupersededError({
          jobId,
          idempotencyKey: trimmedIdempotencyKey,
          chunkIndex,
        });
      }

      for (const row of batchRows) {
        committedIndexSet.add(row.rowNumber);
      }
      questionsCommittedInRequest += batchRows.length;
      insertedCountInRequest += batchInsertedCount;
      updatedCountInRequest += batchUpdatedCount;
      for (const delta of batchLessonDeltas) {
        const entry = lessonStatsMap.get(delta.lessonCode) ?? {
          lessonCode: delta.lessonCode,
          lessonName: delta.lessonName,
          insertedCount: 0,
          updatedCount: 0,
        };
        if (delta.isUpdate) {
          entry.updatedCount += 1;
        } else {
          entry.insertedCount += 1;
        }
        lessonStatsMap.set(delta.lessonCode, entry);
      }

      if (options?.afterSubBatchHook) {
        await options.afterSubBatchHook({
          jobId,
          chunkIndex,
          batchIndex,
          offset,
          claimToken: activeClaimToken,
          committedRowIndices: Array.from(committedIndexSet).sort((a, b) => a - b),
        });
      }
      batchIndex += 1;
    }
  } catch (err) {
    // If lease was superseded/expired, never overwrite chunk/job state or emit false audit logs.
    if (err instanceof ApiHttpError) {
      throw err;
    }

    const failNowIso = new Date(getNowMs()).toISOString();
    const partialErrorMsg =
      err instanceof Error ? err.message : 'Lỗi ghi lô câu hỏi vào D1.';
    const chunkTotalImported = committedIndexSet.size;
    const chunkNextStatus: 'partial' | 'failed' =
      chunkTotalImported > 0 ? 'partial' : 'failed';

    const failChunkRes = await db
      .prepare(
        `UPDATE question_import_job_chunks
         SET status = ?4,
             claim_token = NULL,
             claim_expires_at = NULL,
             error_message = ?5,
             updated_at = ?6
         WHERE job_id = ?1
           AND chunk_index = ?2
           AND status = 'in_progress'
           AND claim_token = ?3
         RETURNING id`,
      )
      .bind(jobId, chunkIndex, activeClaimToken, chunkNextStatus, partialErrorMsg, failNowIso)
      .all<{ id: string }>();

    // Only transition summary & write partial audit if THIS worker still owned the claim.
    if (!failChunkRes.results || failChunkRes.results.length === 0) {
      throw createClaimSupersededError({
        jobId,
        idempotencyKey: trimmedIdempotencyKey,
        chunkIndex,
      });
    }

    const errorRecordJson = JSON.stringify([
      {
        chunkIndex,
        committedInChunk: chunkTotalImported,
        committedInRequest: questionsCommittedInRequest,
        message: partialErrorMsg,
      },
    ]);
    const updatedJob = await recomputeAndPersistImportJobSummary(
      db,
      jobId,
      chunkIndex,
      failNowIso,
      errorRecordJson,
      options?.beforeSummaryUpdateHook,
    );

    await buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'QUESTION_IMPORT_PARTIAL',
      targetType: 'question',
      targetId: jobId,
      metadata: {
        importJobId: jobId,
        idempotencyKey: effectiveIdempotencyKey,
        chunkIndex,
        totalChunks,
        committedInRequest: questionsCommittedInRequest,
        committedInChunk: chunkTotalImported,
        totalImportedSoFar: updatedJob.imported_count,
        status: updatedJob.status,
      },
      createdAt: failNowIso,
    }).run();

    throw new ApiHttpError(
      409,
      'CONFLICT',
      `Nhập dữ liệu gián đoạn ở chunk ${chunkIndex + 1}/${totalChunks}. Đã ghi nhận ${questionsCommittedInRequest} câu hợp lệ trong lượt này (tổng ${chunkTotalImported} câu trong chunk).`,
      {
        details: {
          recoverable: true,
          importJobId: jobId,
          idempotencyKey: effectiveIdempotencyKey,
          chunkIndex,
          totalChunks,
          committedInRequest: questionsCommittedInRequest,
          committedInChunk: chunkTotalImported,
          totalImportedSoFar: updatedJob.imported_count,
          chunksCommitted: updatedJob.chunks_committed,
          status: updatedJob.status,
        },
      },
    );
  }

  // 6. Finalize chunk row as 'committed' under strict claim fence and recompute authoritative job totals
  if (options?.beforeFinalizeChunkHook) {
    await options.beforeFinalizeChunkHook({
      jobId,
      chunkIndex,
      claimToken: activeClaimToken,
    });
  }

  const doneNowIso = new Date(getNowMs()).toISOString();
  const finalizeChunkRes = await db
    .prepare(
      `UPDATE question_import_job_chunks
       SET status = 'committed',
           claim_token = NULL,
           claim_expires_at = NULL,
           skipped_invalid_count = ?4,
           error_message = NULL,
           updated_at = ?5
       WHERE job_id = ?1
         AND chunk_index = ?2
         AND status = 'in_progress'
         AND claim_token = ?3
         AND payload_sha256 = ?6
         AND (claim_expires_at IS NULL OR claim_expires_at > ?5)
       RETURNING id`,
    )
    .bind(jobId, chunkIndex, activeClaimToken, preview.invalidCount, doneNowIso, payloadSha256)
    .all<{ id: string }>();

  if (!finalizeChunkRes.results || finalizeChunkRes.results.length === 0) {
    throw createClaimSupersededError({
      jobId,
      idempotencyKey: trimmedIdempotencyKey,
      chunkIndex,
    });
  }

  const finalJob = await recomputeAndPersistImportJobSummary(
    db,
    jobId,
    chunkIndex,
    doneNowIso,
    undefined,
    options?.beforeSummaryUpdateHook,
  );

  await buildAuditLogStatement(db, {
    actorUserId: principal.userId,
    actorEmail: principal.email,
    action: 'QUESTION_IMPORTED_CSV_JSON',
    targetType: 'question',
    targetId: params.defaultTopicId ?? jobId,
    metadata: {
      importJobId: jobId,
      idempotencyKey: trimmedIdempotencyKey,
      payloadSha256,
      format: params.format,
      chunkIndex,
      totalChunks: finalJob.total_chunks,
      chunkImportedCount: questionsCommittedInRequest,
      importedCount: finalJob.imported_count,
      skippedInvalidCount: finalJob.skipped_invalid_count,
      chunksCommitted: finalJob.chunks_committed,
      status: finalJob.status,
    },
    createdAt: doneNowIso,
  }).run();

  return {
    format: finalJob.format,
    totalRows: finalJob.total_rows,
    importedCount: finalJob.imported_count,
    insertedCount: insertedCountInRequest,
    updatedCount: updatedCountInRequest,
    skippedInvalidCount: finalJob.skipped_invalid_count,
    chunksCommitted: finalJob.chunks_committed,
    importJobId: jobId,
    ...(trimmedIdempotencyKey ? { idempotencyKey: trimmedIdempotencyKey } : {}),
    chunkIndex,
    chunkImportedCount: questionsCommittedInRequest,
    totalChunks: finalJob.total_chunks,
    status: finalJob.status,
    deduplicated: false,
    partial: finalJob.status === 'partial',
    ...(lessonStatsMap.size > 0
      ? {
          lessonStats: Array.from(lessonStatsMap.values()).sort((a, b) =>
            a.lessonCode.localeCompare(b.lessonCode),
          ),
        }
      : {}),
  };
}
