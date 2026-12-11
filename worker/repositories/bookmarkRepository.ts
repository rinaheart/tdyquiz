import type {
  ActiveAttemptPayload,
  AttemptMode,
  Difficulty,
  Question,
  QuestionOption,
  QuizConfig,
  RemoveBookmarkResult,
  StartBookmarkedReviewInput,
  StudentBookmarkItem,
  StudentBookmarksCourseSummary,
  StudentBookmarksSummary,
  UpsertBookmarkInput,
  UpsertBookmarkResult,
} from '../../shared/types';
import {
  BOOKMARKED_REVIEW_DEFAULT_COUNT,
  BOOKMARKED_REVIEW_MAX_QUESTIONS,
  buildBookmarkedReviewBlueprint,
  buildBookmarkedReviewSyntheticTopicId,
  normalizeAndValidateBookmarkNote,
  resolveEffectiveImmediateFeedback,
} from '../../shared/domain/bookmarks';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike, D1PreparedStatement } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';
import {
  type FrozenQuestionSnapshot,
  buildTopicAccessResolverForPrincipal,
  resolveAccessibleCourseIds,
} from './businessRepositoryShared';
import {
  buildSanitizedActiveAttemptPayload,
  discardPracticeAttempt,
} from './attemptRepository';

export async function listStudentBookmarks(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  options?: { courseId?: string },
): Promise<StudentBookmarksSummary> {
  const selectedCourseId =
    typeof options?.courseId === 'string' && options.courseId.trim().length > 0
      ? options.courseId.trim()
      : undefined;

  const [accessibleCourses, resolveTopicAccess, rowsRes] = await Promise.all([
    resolveAccessibleCourseIds(db, principal),
    buildTopicAccessResolverForPrincipal(db, principal),
    db
      .prepare(
        `SELECT
           b.question_id,
           b.course_id,
           b.topic_id,
           b.note,
           b.created_at,
           b.updated_at,
           q.difficulty,
           q.stem,
           c.code AS course_code,
           c.title AS course_title,
           t.title AS topic_title
         FROM user_question_bookmarks b
         INNER JOIN questions q ON q.id = b.question_id
         INNER JOIN topics t ON t.id = b.topic_id
         INNER JOIN courses c ON c.id = b.course_id
         WHERE b.user_id = ?1
           AND q.status = 'published'
           AND t.is_published = 1
           AND t.is_archived = 0
           AND c.is_archived = 0
         ORDER BY b.created_at DESC`,
      )
      .bind(principal.userId)
      .all<{
        question_id: string;
        course_id: string;
        topic_id: string;
        note: string;
        created_at: string;
        updated_at: string;
        difficulty: Difficulty;
        stem: string;
        course_code: string;
        course_title: string;
        topic_title: string;
      }>(),
  ]);

  if (selectedCourseId && !accessibleCourses.has(selectedCourseId)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn chưa được cấp quyền truy cập học phần này.',
    );
  }

  const courseCounts = new Map<string, StudentBookmarksCourseSummary>();
  const allAccessibleItems: StudentBookmarkItem[] = [];

  for (const row of rowsRes.results ?? []) {
    if (!accessibleCourses.has(row.course_id)) continue;
    const access = resolveTopicAccess(row.course_id, row.topic_id);
    if (access.isLocked) continue;

    const existingCourse = courseCounts.get(row.course_id) ?? {
      courseId: row.course_id,
      courseCode: row.course_code,
      courseTitle: row.course_title,
      count: 0,
    };
    existingCourse.count += 1;
    courseCounts.set(row.course_id, existingCourse);

    allAccessibleItems.push({
      questionId: row.question_id,
      courseId: row.course_id,
      courseCode: row.course_code,
      courseTitle: row.course_title,
      topicId: row.topic_id,
      topicTitle: row.topic_title,
      difficulty: row.difficulty,
      stemPreview: row.stem.slice(0, 200),
      note: row.note ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  const items = selectedCourseId
    ? allAccessibleItems.filter((item) => item.courseId === selectedCourseId)
    : allAccessibleItems;

  const byCourse = Array.from(courseCounts.values()).sort((a, b) =>
    a.courseTitle.localeCompare(b.courseTitle, 'vi', { sensitivity: 'base' }),
  );

  return {
    totalCount: items.length,
    byCourse,
    items,
  };
}

export async function upsertStudentBookmark(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
  input?: UpsertBookmarkInput,
): Promise<UpsertBookmarkResult> {
  const trimmedQid = typeof questionId === 'string' ? questionId.trim() : '';
  if (!trimmedQid) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Thiếu mã câu hỏi (questionId).',
    );
  }

  const noteValidation = normalizeAndValidateBookmarkNote(input?.note);
  if (!noteValidation.ok) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', noteValidation.error);
  }

  const [accessibleCourses, resolveTopicAccess, questionRow] = await Promise.all([
    resolveAccessibleCourseIds(db, principal),
    buildTopicAccessResolverForPrincipal(db, principal),
    db
      .prepare(
        `SELECT q.id, q.topic_id, t.course_id
         FROM questions q
         INNER JOIN topics t ON t.id = q.topic_id
         INNER JOIN courses c ON c.id = t.course_id
         WHERE q.id = ?1
           AND q.status = 'published'
           AND t.is_published = 1
           AND t.is_archived = 0
           AND c.is_archived = 0
         LIMIT 1`,
      )
      .bind(trimmedQid)
      .first<{ id: string; topic_id: string; course_id: string }>(),
  ]);

  if (!questionRow) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy câu hỏi khả dụng để lưu.',
    );
  }

  if (!accessibleCourses.has(questionRow.course_id)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn chưa được cấp quyền truy cập học phần chứa câu hỏi này.',
    );
  }

  const lessonAccess = resolveTopicAccess(
    questionRow.course_id,
    questionRow.topic_id,
  );
  if (lessonAccess.isLocked) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      lessonAccess.lockReason ??
        'Bài học chứa câu hỏi này đang bị khóa quyền truy cập.',
    );
  }

  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO user_question_bookmarks (
         user_id, question_id, course_id, topic_id, note, created_at, updated_at
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
       ON CONFLICT (user_id, question_id) DO UPDATE SET
         course_id = excluded.course_id,
         topic_id = excluded.topic_id,
         note = excluded.note,
         updated_at = excluded.updated_at`,
    )
    .bind(
      principal.userId,
      questionRow.id,
      questionRow.course_id,
      questionRow.topic_id,
      noteValidation.note,
      nowIso,
    )
    .run();

  return {
    bookmarked: true,
    questionId: questionRow.id,
    note: noteValidation.note,
    updatedAt: nowIso,
  };
}

export async function deleteStudentBookmark(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  questionId: string,
): Promise<RemoveBookmarkResult> {
  const trimmedQid = typeof questionId === 'string' ? questionId.trim() : '';
  if (!trimmedQid) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Thiếu mã câu hỏi (questionId).',
    );
  }

  await db
    .prepare(
      `DELETE FROM user_question_bookmarks
       WHERE user_id = ?1
         AND question_id = ?2`,
    )
    .bind(principal.userId, trimmedQid)
    .run();

  return {
    bookmarked: false,
    questionId: trimmedQid,
  };
}

export async function startBookmarkedQuestionsPracticeAttempt(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: StartBookmarkedReviewInput,
): Promise<ActiveAttemptPayload> {
  const courseId =
    typeof input?.courseId === 'string' ? input.courseId.trim() : '';
  if (!courseId || courseId.length > 128) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Thiếu mã học phần (courseId) hợp lệ để ôn tập câu đã lưu.',
    );
  }

  let requestedCount = BOOKMARKED_REVIEW_DEFAULT_COUNT;
  if (input?.questionCount !== undefined) {
    const rawCount = input.questionCount;
    if (
      typeof rawCount !== 'number' ||
      !Number.isFinite(rawCount) ||
      !Number.isInteger(rawCount) ||
      rawCount < 1 ||
      rawCount > BOOKMARKED_REVIEW_MAX_QUESTIONS
    ) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        `Số lượng câu ôn tập phải là số nguyên từ 1 đến ${BOOKMARKED_REVIEW_MAX_QUESTIONS}.`,
      );
    }
    requestedCount = rawCount;
  }

  const [accessibleCourses, resolveTopicAccess, courseRow] = await Promise.all([
    resolveAccessibleCourseIds(db, principal),
    buildTopicAccessResolverForPrincipal(db, principal),
    db
      .prepare(`SELECT id, title, is_archived FROM courses WHERE id = ?1 LIMIT 1`)
      .bind(courseId)
      .first<{ id: string; title: string; is_archived: number }>(),
  ]);

  if (!courseRow || courseRow.is_archived === 1) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy học phần.');
  }

  if (!accessibleCourses.has(courseId)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn chưa được cấp quyền truy cập học phần này.',
    );
  }

  const syntheticTopicId = buildBookmarkedReviewSyntheticTopicId(courseId);

  const existingInProgress = await db
    .prepare(
      `SELECT id, user_id, topic_id, mode, status, config_json, started_at, submitted_at
       FROM attempts
       WHERE user_id = ?1
         AND topic_id = ?2
         AND mode = 'practice'
         AND status = 'in_progress'
       LIMIT 1`,
    )
    .bind(principal.userId, syntheticTopicId)
    .first<{
      id: string;
      user_id: string;
      topic_id: string;
      mode: AttemptMode;
      status: 'in_progress' | 'submitted';
      config_json: string;
      started_at: string;
      submitted_at: string | null;
    }>();

  if (existingInProgress && !input?.forceNew) {
    return buildSanitizedActiveAttemptPayload(db, existingInProgress);
  }

  const candidatesRes = await db
    .prepare(
      `SELECT
         b.question_id,
         b.course_id,
         b.topic_id,
         q.difficulty,
         q.stem,
         q.correct_option_id,
         q.explanation,
         q.version,
         t.chapter_id,
         t.lesson_id,
         t.default_pass_threshold_percent
       FROM user_question_bookmarks b
       INNER JOIN questions q ON q.id = b.question_id
       INNER JOIN topics t ON t.id = b.topic_id
       INNER JOIN courses c ON c.id = b.course_id
       WHERE b.user_id = ?1
         AND b.course_id = ?2
         AND q.status = 'published'
         AND t.is_published = 1
         AND t.is_archived = 0
         AND c.is_archived = 0
       ORDER BY b.created_at DESC`,
    )
    .bind(principal.userId, courseId)
    .all<{
      question_id: string;
      course_id: string;
      topic_id: string;
      difficulty: Difficulty;
      stem: string;
      correct_option_id: string;
      explanation: string;
      version: number;
      chapter_id: string;
      lesson_id: string;
      default_pass_threshold_percent: number;
    }>();

  const eligibleRows = (candidatesRes.results ?? []).filter(
    (row) => !resolveTopicAccess(row.course_id, row.topic_id).isLocked,
  );

  if (eligibleRows.length === 0) {
    throw new ApiHttpError(
      409,
      'INSUFFICIENT_QUESTIONS',
      'Bạn chưa lưu câu hỏi nào trong học phần này.',
    );
  }

  const questionIds = eligibleRows.map((r) => r.question_id);
  const placeholders = questionIds.map((_, idx) => `?${idx + 1}`).join(', ');
  const optionsRes = await db
    .prepare(
      `SELECT question_id, option_id, option_text
       FROM question_options
       WHERE question_id IN (${placeholders})
       ORDER BY sort_order ASC`,
    )
    .bind(...questionIds)
    .all<{ question_id: string; option_id: string; option_text: string }>();

  const optionsByQuestion = new Map<string, QuestionOption[]>();
  for (const opt of optionsRes.results ?? []) {
    const arr = optionsByQuestion.get(opt.question_id) ?? [];
    arr.push({ id: opt.option_id, text: opt.option_text });
    optionsByQuestion.set(opt.question_id, arr);
  }

  const questionPool: Array<Question & { version: number }> = eligibleRows
    .map((row) => ({
      id: row.question_id,
      topicId: row.topic_id,
      difficulty: row.difficulty,
      stem: row.stem,
      options: optionsByQuestion.get(row.question_id) ?? [],
      correctOptionId: row.correct_option_id,
      explanation: row.explanation,
      version: row.version,
    }))
    .filter((q) => q.options.length >= 2);

  if (questionPool.length === 0) {
    throw new ApiHttpError(
      409,
      'INSUFFICIENT_QUESTIONS',
      'Bạn chưa lưu câu hỏi nào trong học phần này.',
    );
  }

  const blueprint = buildBookmarkedReviewBlueprint(questionPool, requestedCount);
  const anchor = eligibleRows[0];
  const nowIso = new Date().toISOString();
  const syntheticTitle = `Ôn tập câu đã lưu · ${courseRow.title}`;

  // Ensure backing synthetic topic exists (hidden from normal catalog with is_published = 0)
  await db
    .prepare(
      `INSERT INTO topics (
         id, course_id, chapter_id, lesson_id, title, description,
         estimated_minutes, default_question_count,
         default_easy_ratio, default_medium_ratio, default_hard_ratio,
         default_pass_threshold_percent, is_published, is_archived, created_at, updated_at
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 30, 50, 20, ?9, 0, 0, ?10, ?10)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         is_published = 0,
         is_archived = 0,
         updated_at = excluded.updated_at`,
    )
    .bind(
      syntheticTopicId,
      courseId,
      anchor.chapter_id,
      anchor.lesson_id,
      syntheticTitle,
      'Phiên ôn tập tự động tạo từ các câu hỏi đã lưu trong sổ tay của sinh viên.',
      Math.max(5, blueprint.questionIds.length),
      blueprint.questionIds.length,
      anchor.default_pass_threshold_percent || 80,
      nowIso,
    )
    .run();

  if (existingInProgress && input?.forceNew) {
    await discardPracticeAttempt(db, principal, existingInProgress.id);
  }

  const config: QuizConfig = {
    questionCount: blueprint.questionIds.length,
    ratios: blueprint.ratios,
    passThresholdPercent: anchor.default_pass_threshold_percent || 80,
    immediateFeedback: resolveEffectiveImmediateFeedback(
      'practice',
      input?.immediateFeedback,
    ),
    reviewType: 'bookmarked_review',
  };
  const configJson = JSON.stringify(config);
  const poolById = new Map(questionPool.map((q) => [q.id, q]));
  const attemptId = `att-bmk-${crypto.randomUUID()}`;

  const batchStmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO attempts (
           id, user_id, topic_id, exam_session_id, mode, status, config_json, started_at, expires_at, submitted_at
         )
         VALUES (?1, ?2, ?3, NULL, 'practice', 'in_progress', ?4, ?5, NULL, NULL)`,
      )
      .bind(attemptId, principal.userId, syntheticTopicId, configJson, nowIso),
  ];

  blueprint.questionIds.forEach((qid, index) => {
    const q = poolById.get(qid)!;
    const frozenSnapshot: FrozenQuestionSnapshot = {
      id: q.id,
      topicId: q.topicId,
      version: q.version,
      difficulty: q.difficulty,
      stem: q.stem,
      options: q.options,
      correctOptionId: q.correctOptionId,
      explanation: q.explanation,
    };
    const optionOrder = blueprint.optionOrders[qid] ?? q.options.map((o) => o.id);

    batchStmts.push(
      db
        .prepare(
          `INSERT INTO attempt_items (
             attempt_id, question_id, display_order, question_version, option_order_json, is_flagged, question_snapshot_json
           )
           VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)`,
        )
        .bind(
          attemptId,
          qid,
          index + 1,
          q.version,
          JSON.stringify(optionOrder),
          JSON.stringify(frozenSnapshot),
        ),
    );
  });

  try {
    await db.batch(batchStmts);
  } catch {
    const racedRow = await db
      .prepare(
        `SELECT id, user_id, topic_id, mode, status, config_json, started_at, submitted_at
         FROM attempts
         WHERE user_id = ?1
           AND topic_id = ?2
           AND mode = 'practice'
           AND status = 'in_progress'
         LIMIT 1`,
      )
      .bind(principal.userId, syntheticTopicId)
      .first<{
        id: string;
        user_id: string;
        topic_id: string;
        mode: AttemptMode;
        status: 'in_progress' | 'submitted';
        config_json: string;
        started_at: string;
        submitted_at: string | null;
      }>();
    if (racedRow) {
      return buildSanitizedActiveAttemptPayload(db, racedRow);
    }
    throw new ApiHttpError(
      500,
      'INTERNAL_ERROR',
      'Không thể khởi tạo lượt ôn tập câu đã lưu.',
    );
  }

  return buildSanitizedActiveAttemptPayload(db, {
    id: attemptId,
    user_id: principal.userId,
    topic_id: syntheticTopicId,
    mode: 'practice',
    status: 'in_progress',
    config_json: configJson,
    started_at: nowIso,
    submitted_at: null,
  });
}
