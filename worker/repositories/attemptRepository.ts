import type {
  ActiveAttemptPayload,
  Attempt,
  AttemptHistoryRow,
  AttemptMode,
  AttemptResponse,
  AttemptResultPayload,
  Difficulty,
  GradedQuestionItem,
  Question,
  QuestionOption,
  QuizConfig,
  SaveResponseInput,
  SaveResponseResult,
  StartAttemptInput,
  StartCourseExamInput,
  StudentDashboardSummary,
  StudentQuestionPayload,
  TeacherDashboardSummary,
} from '../../shared/types';
import {
  DEFAULT_QUIZ_CONFIG,
  InsufficientQuestionsError,
  generateAttemptBlueprint,
  generateCourseExamBlueprint,
  resolveFeasibleQuizConfig,
} from '../../shared/domain/quiz';
import {
  applyAttemptResultReviewPolicy,
  gradeAttempt,
} from '../../shared/domain/scoring';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike, D1PreparedStatement } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';
import {
  type FrozenQuestionSnapshot,
  assertTeacherOrOwner,
  buildTopicAccessResolverForPrincipal,
  resolveAccessibleCourseIds,
  resolveTeacherManagedCourseIds,
} from './businessRepositoryShared';
import {
  listAllowlistEntries,
  listClassesForPrincipal,
  listTeacherAccessRequestRecords,
} from './classAccessRepository';
import { listTopicsWithStatsForPrincipal } from './questionBankRepository';

// ============================================================================
// SLICES 5–8: ATTEMPTS, FROZEN SNAPSHOT, MONOTONIC AUTOSAVE, SUBMIT & RESULTS
// ============================================================================

async function buildSanitizedActiveAttemptPayload(
  db: D1DatabaseLike,
  attemptRow: {
    id: string;
    user_id: string;
    topic_id: string;
    mode?: AttemptMode;
    status: 'in_progress' | 'submitted';
    config_json: string;
    started_at: string;
    submitted_at: string | null;
  },
): Promise<ActiveAttemptPayload> {
  const [topicRow, itemsRes, responsesRes] = await Promise.all([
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
           c.title AS course_title
         FROM topics t
         INNER JOIN courses c ON c.id = t.course_id
         WHERE t.id = ?1
         LIMIT 1`,
      )
      .bind(attemptRow.topic_id)
      .first<{
        id: string;
        course_id: string;
        chapter_id: string;
        lesson_id: string;
        title: string;
        description: string;
        estimated_minutes: number;
        course_title: string;
      }>(),
    db
      .prepare(
        `SELECT
           question_id,
           display_order,
           option_order_json,
           is_flagged,
           question_snapshot_json
         FROM attempt_items
         WHERE attempt_id = ?1
         ORDER BY display_order ASC`,
      )
      .bind(attemptRow.id)
      .all<{
        question_id: string;
        display_order: number;
        option_order_json: string;
        is_flagged: number;
        question_snapshot_json: string;
      }>(),
    db
      .prepare(
        `SELECT question_id, selected_option_id, revision, saved_at
         FROM attempt_responses
         WHERE attempt_id = ?1`,
      )
      .bind(attemptRow.id)
      .all<{
        question_id: string;
        selected_option_id: string | null;
        revision: number;
        saved_at: string;
      }>(),
  ]);

  if (!topicRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy chủ đề của bài làm.');
  }

  const questionIds: string[] = [];
  const optionOrders: Record<string, string[]> = {};
  const flaggedQuestionIds: string[] = [];
  const sanitizedQuestions: StudentQuestionPayload[] = [];

  for (const item of itemsRes.results ?? []) {
    const snapshot = JSON.parse(item.question_snapshot_json) as FrozenQuestionSnapshot;
    const optionOrder = JSON.parse(item.option_order_json) as string[];

    questionIds.push(item.question_id);
    optionOrders[item.question_id] = optionOrder;
    if (item.is_flagged === 1) {
      flaggedQuestionIds.push(item.question_id);
    }

    const optById = new Map(snapshot.options.map((o) => [o.id, o]));
    const orderedOptions: QuestionOption[] = optionOrder
      .map((oid) => optById.get(oid))
      .filter((o): o is QuestionOption => Boolean(o))
      .map((o) => ({ id: o.id, text: o.text }));

    // Strictly sanitize: NO correctOptionId, NO explanation, NO question_snapshot_json
    sanitizedQuestions.push({
      id: snapshot.id,
      topicId: snapshot.topicId,
      difficulty: snapshot.difficulty,
      stem: snapshot.stem,
      options: orderedOptions.length === snapshot.options.length ? orderedOptions : snapshot.options.map((o) => ({ id: o.id, text: o.text })),
    });
  }

  const responses: Record<string, AttemptResponse> = {};
  for (const resp of responsesRes.results ?? []) {
    responses[resp.question_id] = {
      attemptId: attemptRow.id,
      questionId: resp.question_id,
      selectedOptionId: resp.selected_option_id,
      revision: resp.revision,
      savedAt: resp.saved_at,
    };
  }

  const config = JSON.parse(attemptRow.config_json) as QuizConfig;
  const attempt: Attempt = {
    id: attemptRow.id,
    userId: attemptRow.user_id,
    topicId: attemptRow.topic_id,
    mode: attemptRow.mode === 'exam' ? 'exam' : 'practice',
    questionIds,
    optionOrders,
    flaggedQuestionIds,
    config,
    status: attemptRow.status,
    startedAt: attemptRow.started_at,
    submittedAt: attemptRow.submitted_at,
  };

  return {
    attempt,
    topic: {
      id: topicRow.id,
      courseId: topicRow.course_id,
      chapterId: topicRow.chapter_id,
      lessonId: topicRow.lesson_id,
      title: topicRow.title,
      description: topicRow.description,
      estimatedMinutes: topicRow.estimated_minutes,
    },
    courseTitle: topicRow.course_title,
    questions: sanitizedQuestions,
    responses,
  };
}

export async function startPracticeAttempt(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: StartAttemptInput,
): Promise<ActiveAttemptPayload> {
  if (!input.topicId || !input.topicId.trim()) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Thiếu mã chủ đề (topicId).');
  }

  // Verify access to topic
  const topicRow = await db
    .prepare(
      `SELECT
         id,
         course_id,
         default_question_count,
         default_easy_ratio,
         default_medium_ratio,
         default_hard_ratio,
         default_pass_threshold_percent,
         is_published,
         is_archived
       FROM topics
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(input.topicId)
    .first<{
      id: string;
      course_id: string;
      default_question_count: number;
      default_easy_ratio: number;
      default_medium_ratio: number;
      default_hard_ratio: number;
      default_pass_threshold_percent: number;
      is_published: number;
      is_archived: number;
    }>();

  if (!topicRow || topicRow.is_archived === 1 || topicRow.is_published === 0) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy chủ đề luyện tập.');
  }

  const [accessibleCourses, resolveTopicAccess] = await Promise.all([
    resolveAccessibleCourseIds(db, principal),
    buildTopicAccessResolverForPrincipal(db, principal),
  ]);
  if (!accessibleCourses.has(topicRow.course_id)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn chưa được cấp quyền truy cập khóa học/chủ đề này.',
    );
  }

  const lessonAccess = resolveTopicAccess(topicRow.course_id, topicRow.id);
  if (lessonAccess.isLocked) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      lessonAccess.lockReason ?? 'Bài học này đang tạm khóa, chưa được cấp quyền làm bài.',
    );
  }

  // Check existing in_progress attempt for this user + topic
  const existingInProgress = await db
    .prepare(
      `SELECT id, user_id, topic_id, status, config_json, started_at, submitted_at
       FROM attempts
       WHERE user_id = ?1
         AND topic_id = ?2
         AND status = 'in_progress'
         AND mode = 'practice'
       LIMIT 1`,
    )
    .bind(principal.userId, input.topicId)
    .first<{
      id: string;
      user_id: string;
      topic_id: string;
      status: 'in_progress' | 'submitted';
      config_json: string;
      started_at: string;
      submitted_at: string | null;
    }>();

  if (existingInProgress && !input.forceNew) {
    return buildSanitizedActiveAttemptPayload(db, existingInProgress);
  }

  // Validate config and question pool BEFORE submitting any existing attempt on forceNew
  const rawConfig = input.config as Record<string, unknown> | undefined;
  if (rawConfig !== undefined) {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
      throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Cấu hình bài luyện tập (config) không hợp lệ.');
    }
    if (
      'passThresholdPercent' in rawConfig &&
      rawConfig.passThresholdPercent !== undefined
    ) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        'Ngưỡng điểm đạt (passThresholdPercent) được kiểm soát bởi hệ thống và chủ đề, không cho phép ghi đè từ client.',
      );
    }
  }

  let boundedQuestionCount =
    topicRow.default_question_count || DEFAULT_QUIZ_CONFIG.questionCount;
  if (rawConfig && rawConfig.questionCount !== undefined) {
    const requestedCount = rawConfig.questionCount;
    if (
      typeof requestedCount !== 'number' ||
      !Number.isFinite(requestedCount) ||
      !Number.isInteger(requestedCount) ||
      requestedCount < 1 ||
      requestedCount > 50
    ) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        'Số lượng câu hỏi (questionCount) phải là số nguyên từ 1 đến 50.',
      );
    }
    boundedQuestionCount = requestedCount;
  }

  let finalRatios = {
    easy: topicRow.default_easy_ratio,
    medium: topicRow.default_medium_ratio,
    hard: topicRow.default_hard_ratio,
  };
  if (rawConfig && rawConfig.ratios !== undefined) {
    const reqRatios = rawConfig.ratios as Record<string, unknown> | null;
    if (
      !reqRatios ||
      typeof reqRatios !== 'object' ||
      Array.isArray(reqRatios) ||
      typeof reqRatios.easy !== 'number' ||
      typeof reqRatios.medium !== 'number' ||
      typeof reqRatios.hard !== 'number' ||
      !Number.isFinite(reqRatios.easy) ||
      !Number.isFinite(reqRatios.medium) ||
      !Number.isFinite(reqRatios.hard) ||
      !Number.isInteger(reqRatios.easy) ||
      !Number.isInteger(reqRatios.medium) ||
      !Number.isInteger(reqRatios.hard) ||
      reqRatios.easy < 0 ||
      reqRatios.medium < 0 ||
      reqRatios.hard < 0 ||
      reqRatios.easy + reqRatios.medium + reqRatios.hard !== 100
    ) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        'Tỷ lệ phân bố độ khó (ratios) phải gồm 3 số nguyên không âm (easy, medium, hard) có tổng đúng bằng 100.',
      );
    }
    finalRatios = {
      easy: reqRatios.easy,
      medium: reqRatios.medium,
      hard: reqRatios.hard,
    };
  }

  // Load published questions + options for topic
  const [questionsRes, optionsRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, topic_id, difficulty, stem, correct_option_id, explanation, version
         FROM questions
         WHERE topic_id = ?1
           AND status = 'published'`,
      )
      .bind(input.topicId)
      .all<{
        id: string;
        topic_id: string;
        difficulty: Difficulty;
        stem: string;
        correct_option_id: string;
        explanation: string;
        version: number;
      }>(),
    db
      .prepare(
        `SELECT qo.question_id, qo.option_id, qo.option_text
         FROM question_options qo
         INNER JOIN questions q ON q.id = qo.question_id
         WHERE q.topic_id = ?1
           AND q.status = 'published'
         ORDER BY qo.sort_order ASC`,
      )
      .bind(input.topicId)
      .all<{ question_id: string; option_id: string; option_text: string }>(),
  ]);

  const optionsByQuestion = new Map<string, QuestionOption[]>();
  for (const opt of optionsRes.results ?? []) {
    const arr = optionsByQuestion.get(opt.question_id) ?? [];
    arr.push({ id: opt.option_id, text: opt.option_text });
    optionsByQuestion.set(opt.question_id, arr);
  }

  const questionPool: Array<Question & { version: number }> = (questionsRes.results ?? []).map(
    (q) => ({
      id: q.id,
      topicId: q.topic_id,
      difficulty: q.difficulty,
      stem: q.stem,
      options: optionsByQuestion.get(q.id) ?? [],
      correctOptionId: q.correct_option_id,
      explanation: q.explanation,
      version: q.version,
    }),
  );

  const hasExplicitCount = Boolean(rawConfig && rawConfig.questionCount !== undefined);
  const hasExplicitRatios = Boolean(rawConfig && rawConfig.ratios !== undefined);

  if ((!hasExplicitCount || !hasExplicitRatios) && questionPool.length > 0) {
    const availableCounts: Record<Difficulty, number> = {
      easy: 0,
      medium: 0,
      hard: 0,
    };
    for (const q of questionPool) {
      availableCounts[q.difficulty] += 1;
    }
    const autoFeasible = resolveFeasibleQuizConfig({
      availableCounts,
      preferredQuestionCount: boundedQuestionCount,
      preferredRatios: finalRatios,
    });
    if (!hasExplicitCount) {
      boundedQuestionCount = autoFeasible.questionCount;
    }
    if (!hasExplicitRatios) {
      finalRatios = autoFeasible.ratios;
    }
  }

  const config: QuizConfig = {
    questionCount: boundedQuestionCount,
    ratios: finalRatios,
    // Official institutional threshold comes STRICTLY from topics.default_pass_threshold_percent
    passThresholdPercent: topicRow.default_pass_threshold_percent,
  };

  let blueprint;
  try {
    blueprint = generateAttemptBlueprint(questionPool, config);
  } catch (err) {
    if (err instanceof InsufficientQuestionsError) {
      throw new ApiHttpError(409, 'INSUFFICIENT_QUESTIONS', err.message, {
        details: { shortages: err.shortages },
      });
    }
    throw err;
  }

  if (existingInProgress && input.forceNew) {
    // Submit the previous in_progress attempt cleanly ONLY after validating new config & blueprint
    await submitPracticeAttempt(db, principal, existingInProgress.id);
  }

  const poolById = new Map(questionPool.map((q) => [q.id, q]));
  const attemptId = `att-${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const configJson = JSON.stringify(config);

  const batchStmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO attempts (
           id, user_id, topic_id, exam_session_id, mode, status, config_json, started_at, expires_at, submitted_at
         )
         VALUES (?1, ?2, ?3, NULL, 'practice', 'in_progress', ?4, ?5, NULL, NULL)`,
      )
      .bind(attemptId, principal.userId, input.topicId, configJson, nowIso),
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
    // Handle concurrent UNIQUE constraint race on UQ_attempts_active_practice gracefully
    const racedRow = await db
      .prepare(
        `SELECT id, user_id, topic_id, status, config_json, started_at, submitted_at
         FROM attempts
         WHERE user_id = ?1
           AND topic_id = ?2
           AND status = 'in_progress'
           AND mode = 'practice'
         LIMIT 1`,
      )
      .bind(principal.userId, input.topicId)
      .first<{
        id: string;
        user_id: string;
        topic_id: string;
        status: 'in_progress' | 'submitted';
        config_json: string;
        started_at: string;
        submitted_at: string | null;
      }>();

    if (racedRow) {
      return buildSanitizedActiveAttemptPayload(db, racedRow);
    }
    throw new ApiHttpError(500, 'INTERNAL_ERROR', 'Không thể khởi tạo bài làm mới.');
  }

  return buildSanitizedActiveAttemptPayload(db, {
    id: attemptId,
    user_id: principal.userId,
    topic_id: input.topicId,
    mode: 'practice',
    status: 'in_progress',
    config_json: configJson,
    started_at: nowIso,
    submitted_at: null,
  });
}

export async function startCourseExamAttempt(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: StartCourseExamInput,
): Promise<ActiveAttemptPayload> {
  const courseId = typeof input?.courseId === 'string' ? input.courseId.trim() : '';
  if (!courseId) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Thiếu mã học phần (courseId).');
  }
  const requestedCount = input?.questionCount;
  if (requestedCount !== 20 && requestedCount !== 30) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Đề kiểm tra tổng hợp học phần chỉ hỗ trợ tùy chọn 20 câu hoặc 30 câu.',
    );
  }

  const courseRow = await db
    .prepare(
      `SELECT id, code, title, is_archived
       FROM courses
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(courseId)
    .first<{ id: string; code: string; title: string; is_archived: number }>();

  if (!courseRow || courseRow.is_archived === 1) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy học phần.');
  }

  const [accessibleCourses, resolveTopicAccess, topicsRes] = await Promise.all([
    resolveAccessibleCourseIds(db, principal),
    buildTopicAccessResolverForPrincipal(db, principal),
    db
      .prepare(
        `SELECT id, chapter_id, lesson_id, default_pass_threshold_percent
         FROM topics
         WHERE course_id = ?1
           AND is_archived = 0
           AND is_published = 1
         ORDER BY sort_order ASC, created_at ASC`,
      )
      .bind(courseId)
      .all<{
        id: string;
        chapter_id: string;
        lesson_id: string;
        default_pass_threshold_percent: number;
      }>(),
  ]);

  if (!accessibleCourses.has(courseId)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn chưa được cấp quyền truy cập học phần này.',
    );
  }

  const approvedTopics = (topicsRes.results ?? []).filter(
    (t) => !resolveTopicAccess(courseId, t.id).isLocked,
  );

  if (approvedTopics.length === 0) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Chưa có bài học nào trong học phần này được mở quyền truy cập để tạo đề tổng hợp.',
    );
  }

  // Ensure stable backing synthetic topic for course-level comprehensive exam
  // (is_published = 0 so it never pollutes regular lesson lists; stable title avoids mutating prior attempts)
  const syntheticTopicId = `topic-course-exam-${courseId}`;
  const syntheticTitle = `Đề kiểm tra tổng hợp · ${courseRow.title}`;
  const firstApproved = approvedTopics[0];
  const nowIso = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO topics (
         id, course_id, chapter_id, lesson_id, title, description, estimated_minutes,
         default_question_count, default_easy_ratio, default_medium_ratio, default_hard_ratio,
         default_pass_threshold_percent, sort_order, is_published, is_archived, created_at, updated_at
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 30, 50, 20, ?9, 999, 0, 0, ?10, ?10)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         updated_at = excluded.updated_at`,
    )
    .bind(
      syntheticTopicId,
      courseId,
      firstApproved.chapter_id,
      firstApproved.lesson_id,
      syntheticTitle,
      `Đề kiểm tra tổng hợp các bài học đã mở quyền trong học phần ${courseRow.title}.`,
      30,
      20,
      firstApproved.default_pass_threshold_percent || 80,
      nowIso,
    )
    .run();

  const existingInProgress = await db
    .prepare(
      `SELECT id, user_id, topic_id, mode, status, config_json, started_at, submitted_at
       FROM attempts
       WHERE user_id = ?1
         AND topic_id = ?2
         AND status = 'in_progress'
         AND mode = 'exam'
       ORDER BY started_at DESC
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

  if (existingInProgress && !input.forceNew) {
    const existingCfg = JSON.parse(existingInProgress.config_json) as QuizConfig;
    if (existingCfg.questionCount === requestedCount) {
      return buildSanitizedActiveAttemptPayload(db, existingInProgress);
    }
  }

  const approvedTopicIds = approvedTopics.map((t) => t.id);
  const placeholders = approvedTopicIds.map((_, idx) => `?${idx + 1}`).join(', ');

  const [questionsRes, optionsRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, topic_id, difficulty, stem, correct_option_id, explanation, version
         FROM questions
         WHERE topic_id IN (${placeholders})
           AND status = 'published'`,
      )
      .bind(...approvedTopicIds)
      .all<{
        id: string;
        topic_id: string;
        difficulty: Difficulty;
        stem: string;
        correct_option_id: string;
        explanation: string;
        version: number;
      }>(),
    db
      .prepare(
        `SELECT qo.question_id, qo.option_id, qo.option_text
         FROM question_options qo
         INNER JOIN questions q ON q.id = qo.question_id
         WHERE q.topic_id IN (${placeholders})
           AND q.status = 'published'
         ORDER BY qo.sort_order ASC`,
      )
      .bind(...approvedTopicIds)
      .all<{ question_id: string; option_id: string; option_text: string }>(),
  ]);

  const optionsByQuestion = new Map<string, QuestionOption[]>();
  for (const opt of optionsRes.results ?? []) {
    const arr = optionsByQuestion.get(opt.question_id) ?? [];
    arr.push({ id: opt.option_id, text: opt.option_text });
    optionsByQuestion.set(opt.question_id, arr);
  }

  const questionPool: Array<Question & { version: number }> = (questionsRes.results ?? []).map(
    (q) => ({
      id: q.id,
      topicId: q.topic_id,
      difficulty: q.difficulty,
      stem: q.stem,
      options: optionsByQuestion.get(q.id) ?? [],
      correctOptionId: q.correct_option_id,
      explanation: q.explanation,
      version: q.version,
    }),
  );

  if (questionPool.length < requestedCount) {
    throw new ApiHttpError(
      409,
      'INSUFFICIENT_QUESTIONS',
      `Tổng số câu hỏi trong ${approvedTopics.length} bài đã được duyệt hiện có ${questionPool.length} câu, chưa đủ để tạo đề kiểm tra tổng hợp ${requestedCount} câu.`,
    );
  }

  const availableCounts: Record<Difficulty, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };
  for (const q of questionPool) {
    availableCounts[q.difficulty] += 1;
  }

  const preferredRatios =
    input.ratios &&
    typeof input.ratios.easy === 'number' &&
    typeof input.ratios.medium === 'number' &&
    typeof input.ratios.hard === 'number' &&
    input.ratios.easy + input.ratios.medium + input.ratios.hard === 100
      ? input.ratios
      : DEFAULT_QUIZ_CONFIG.ratios;

  const autoFeasible = resolveFeasibleQuizConfig({
    availableCounts,
    preferredQuestionCount: requestedCount,
    preferredRatios,
  });

  const config: QuizConfig = {
    questionCount: requestedCount,
    ratios: autoFeasible.ratios,
    passThresholdPercent: firstApproved.default_pass_threshold_percent || 80,
  };

  let blueprint;
  try {
    blueprint = generateCourseExamBlueprint(questionPool, config);
  } catch (err) {
    if (err instanceof InsufficientQuestionsError) {
      throw new ApiHttpError(409, 'INSUFFICIENT_QUESTIONS', err.message, {
        details: { shortages: err.shortages },
      });
    }
    throw err;
  }

  if (existingInProgress) {
    await submitPracticeAttempt(db, principal, existingInProgress.id);
  }

  const poolById = new Map(questionPool.map((q) => [q.id, q]));
  const attemptId = `att-exam-${crypto.randomUUID()}`;
  const configJson = JSON.stringify(config);

  const batchStmts: D1PreparedStatement[] = [
    db
      .prepare(
        `INSERT INTO attempts (
           id, user_id, topic_id, exam_session_id, mode, status, config_json, started_at, expires_at, submitted_at
         )
         VALUES (?1, ?2, ?3, NULL, 'exam', 'in_progress', ?4, ?5, NULL, NULL)`,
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

  await db.batch(batchStmts);

  return buildSanitizedActiveAttemptPayload(db, {
    id: attemptId,
    user_id: principal.userId,
    topic_id: syntheticTopicId,
    mode: 'exam',
    status: 'in_progress',
    config_json: configJson,
    started_at: nowIso,
    submitted_at: null,
  });
}

async function assertAttemptCourseEntitlement(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  topicId: string,
  mode: AttemptMode = 'practice',
): Promise<void> {
  const topicRow = await db
    .prepare(`SELECT course_id FROM topics WHERE id = ?1 LIMIT 1`)
    .bind(topicId)
    .first<{ course_id: string }>();
  if (!topicRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy chủ đề của bài làm.');
  }
  const [accessibleCourses, resolveTopicAccess] = await Promise.all([
    resolveAccessibleCourseIds(db, principal),
    mode === 'practice'
      ? buildTopicAccessResolverForPrincipal(db, principal)
      : Promise.resolve(null),
  ]);
  if (!accessibleCourses.has(topicRow.course_id)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không còn quyền truy cập khóa học của bài làm này.',
    );
  }
  if (mode === 'practice' && resolveTopicAccess) {
    const lessonAccess = resolveTopicAccess(topicRow.course_id, topicId);
    if (lessonAccess.isLocked) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN',
        lessonAccess.lockReason ?? 'Bài học này đã bị khóa quyền truy cập.',
      );
    }
  }
}

export async function getActiveAttemptForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  attemptId: string,
): Promise<ActiveAttemptPayload> {
  const attemptRow = await db
    .prepare(
      `SELECT id, user_id, topic_id, mode, status, config_json, started_at, submitted_at
       FROM attempts
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(attemptId)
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

  if (!attemptRow) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy bài làm.',
    );
  }

  if (attemptRow.user_id !== principal.userId) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền truy cập bài làm của sinh viên khác.',
    );
  }

  if (attemptRow.status === 'in_progress') {
    await assertAttemptCourseEntitlement(db, principal, attemptRow.topic_id, attemptRow.mode);
  }

  return buildSanitizedActiveAttemptPayload(db, attemptRow);
}

export async function saveAttemptResponseMonotonic(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: SaveResponseInput,
  options?: {
    beforeMutationHook?: () => Promise<void>;
  },
): Promise<SaveResponseResult> {
  if (
    typeof input.attemptId !== 'string' ||
    !input.attemptId.trim() ||
    typeof input.questionId !== 'string' ||
    !input.questionId.trim() ||
    (input.selectedOptionId !== null && typeof input.selectedOptionId !== 'string')
  ) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Dữ liệu lưu câu trả lời không hợp lệ.');
  }

  if (
    typeof input.clientRevision !== 'number' ||
    !Number.isInteger(input.clientRevision) ||
    input.clientRevision < 1 ||
    input.clientRevision > 1_000_000_000
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Số thứ tự phiên bản lưu bài (revision) phải là số nguyên dương hợp lệ.',
    );
  }

  const attemptRow = await db
    .prepare(
      `SELECT id, user_id, topic_id, mode, status, submission_started_at
       FROM attempts
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(input.attemptId)
    .first<{
      id: string;
      user_id: string;
      topic_id: string;
      mode: AttemptMode;
      status: 'in_progress' | 'submitted';
      submission_started_at: string | null;
    }>();

  if (!attemptRow) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy bài làm.',
    );
  }

  if (attemptRow.user_id !== principal.userId) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền chỉnh sửa bài làm của sinh viên khác.',
    );
  }

  await assertAttemptCourseEntitlement(db, principal, attemptRow.topic_id, attemptRow.mode);

  if (attemptRow.status !== 'in_progress' || attemptRow.submission_started_at !== null) {
    throw new ApiHttpError(
      409,
      'ATTEMPT_NOT_IN_PROGRESS',
      'Bài làm đang được nộp hoặc đã hoàn tất, không thể thay đổi câu trả lời.',
    );
  }

  const itemRow = await db
    .prepare(
      `SELECT question_snapshot_json
       FROM attempt_items
       WHERE attempt_id = ?1
         AND question_id = ?2
       LIMIT 1`,
    )
    .bind(input.attemptId, input.questionId)
    .first<{ question_snapshot_json: string }>();

  if (!itemRow) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Câu hỏi không thuộc bài làm hiện tại.',
    );
  }

  const snapshot = JSON.parse(itemRow.question_snapshot_json) as FrozenQuestionSnapshot;
  let canonicalSelectedOptionId: string | null = null;
  if (input.selectedOptionId !== null) {
    const matchedOpt = snapshot.options.find(
      (opt) => opt.id.toLowerCase() === input.selectedOptionId!.trim().toLowerCase(),
    );
    if (!matchedOpt) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        'Phương án lựa chọn không tồn tại trong câu hỏi đã đóng băng của bài làm.',
      );
    }
    canonicalSelectedOptionId = matchedOpt.id;
  }

  if (options?.beforeMutationHook) {
    await options.beforeMutationHook();
  }

  const nowIso = new Date().toISOString();

  // SQL-level finalization lock gate: refuses inserts AND updates if submission_started_at IS NOT NULL or status != 'in_progress'
  const upsertRes = await db
    .prepare(
      `INSERT INTO attempt_responses (
         attempt_id, question_id, selected_option_id, revision, saved_at
       )
       SELECT ?1, ?2, ?3, ?4, ?5
       FROM attempts a
       WHERE a.id = ?1
         AND a.user_id = ?6
         AND a.status = 'in_progress'
         AND a.submission_started_at IS NULL
       ON CONFLICT (attempt_id, question_id) DO UPDATE SET
         selected_option_id = excluded.selected_option_id,
         revision = excluded.revision,
         saved_at = excluded.saved_at
       WHERE excluded.revision > attempt_responses.revision
         AND EXISTS (
           SELECT 1 FROM attempts a2
           WHERE a2.id = ?1
             AND a2.user_id = ?6
             AND a2.status = 'in_progress'
             AND a2.submission_started_at IS NULL
         )`,
    )
    .bind(
      input.attemptId,
      input.questionId,
      canonicalSelectedOptionId,
      input.clientRevision,
      nowIso,
      principal.userId,
    )
    .run();

  const changesCount = Number(upsertRes.meta?.changes ?? 0);

  if (changesCount === 0) {
    const postAttempt = await db
      .prepare(
        `SELECT status, submission_started_at
         FROM attempts
         WHERE id = ?1 AND user_id = ?2
         LIMIT 1`,
      )
      .bind(input.attemptId, principal.userId)
      .first<{ status: 'in_progress' | 'submitted'; submission_started_at: string | null }>();

    if (
      !postAttempt ||
      postAttempt.status !== 'in_progress' ||
      postAttempt.submission_started_at !== null
    ) {
      throw new ApiHttpError(
        409,
        'ATTEMPT_NOT_IN_PROGRESS',
        'Bài làm đã khóa để nộp hoặc đã hoàn tất, câu trả lời gửi sau không được ghi nhận.',
      );
    }

    const storedAfter = await db
      .prepare(
        `SELECT selected_option_id, revision, saved_at
         FROM attempt_responses
         WHERE attempt_id = ?1 AND question_id = ?2
         LIMIT 1`,
      )
      .bind(input.attemptId, input.questionId)
      .first<{ selected_option_id: string | null; revision: number; saved_at: string }>();

    return {
      applied: false,
      stale: true,
      response: {
        attemptId: input.attemptId,
        questionId: input.questionId,
        selectedOptionId: storedAfter?.selected_option_id ?? null,
        revision: storedAfter?.revision ?? input.clientRevision,
        savedAt: storedAfter?.saved_at ?? nowIso,
      },
    };
  }

  return {
    applied: true,
    stale: false,
    response: {
      attemptId: input.attemptId,
      questionId: input.questionId,
      selectedOptionId: canonicalSelectedOptionId,
      revision: input.clientRevision,
      savedAt: nowIso,
    },
  };
}

export async function toggleAttemptQuestionFlag(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  attemptId: string,
  questionId: string,
  options?: {
    beforeMutationHook?: () => Promise<void>;
  },
): Promise<string[]> {
  const attemptRow = await db
    .prepare(
      `SELECT id, user_id, topic_id, mode, status, submission_started_at
       FROM attempts
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(attemptId)
    .first<{
      id: string;
      user_id: string;
      topic_id: string;
      mode: AttemptMode;
      status: 'in_progress' | 'submitted';
      submission_started_at: string | null;
    }>();

  if (!attemptRow) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy bài làm.',
    );
  }

  if (attemptRow.user_id !== principal.userId) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền chỉnh sửa bài làm của sinh viên khác.',
    );
  }

  await assertAttemptCourseEntitlement(db, principal, attemptRow.topic_id, attemptRow.mode);

  if (attemptRow.status !== 'in_progress' || attemptRow.submission_started_at !== null) {
    throw new ApiHttpError(
      409,
      'ATTEMPT_NOT_IN_PROGRESS',
      'Bài làm đang được nộp hoặc đã hoàn tất, không thể thay đổi đánh dấu câu hỏi.',
    );
  }

  const itemExists = await db
    .prepare(
      `SELECT is_flagged
       FROM attempt_items
       WHERE attempt_id = ?1 AND question_id = ?2
       LIMIT 1`,
    )
    .bind(attemptId, questionId)
    .first<{ is_flagged: number }>();

  if (!itemExists) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Câu hỏi không thuộc bài làm hiện tại.');
  }

  if (options?.beforeMutationHook) {
    await options.beforeMutationHook();
  }

  const updateRes = await db
    .prepare(
      `UPDATE attempt_items
       SET is_flagged = CASE WHEN is_flagged = 1 THEN 0 ELSE 1 END
       WHERE attempt_id = ?1
         AND question_id = ?2
         AND EXISTS (
           SELECT 1 FROM attempts a
           WHERE a.id = ?1
             AND a.user_id = ?3
             AND a.status = 'in_progress'
             AND a.submission_started_at IS NULL
         )`,
    )
    .bind(attemptId, questionId, principal.userId)
    .run();

  if (Number(updateRes.meta?.changes ?? 0) === 0) {
    throw new ApiHttpError(
      409,
      'ATTEMPT_NOT_IN_PROGRESS',
      'Bài làm đã khóa để nộp hoặc đã hoàn tất, không thể cập nhật đánh dấu câu hỏi.',
    );
  }

  const flaggedRes = await db
    .prepare(
      `SELECT question_id
       FROM attempt_items
       WHERE attempt_id = ?1
         AND is_flagged = 1
       ORDER BY display_order ASC`,
    )
    .bind(attemptId)
    .all<{ question_id: string }>();

  return (flaggedRes.results ?? []).map((r) => r.question_id);
}

async function readStoredAttemptResultPayload(
  db: D1DatabaseLike,
  attemptId: string,
  userId: string,
  viewerRole: 'owner' | 'teacher' | 'student' = 'student',
): Promise<AttemptResultPayload | null> {
  const row = await db
    .prepare(
      `SELECT
         ar.attempt_id,
         ar.user_id,
         ar.topic_id,
         ar.total_questions,
         ar.correct_count,
         ar.incorrect_count,
         ar.unanswered_count,
         ar.score_percent,
         ar.pass_threshold_percent,
         ar.passed,
         ar.graded_items_json,
         ar.submitted_at,
         a.mode AS attempt_mode,
         a.started_at,
         t.title AS topic_title,
         c.title AS course_title
       FROM attempt_results ar
       INNER JOIN attempts a ON a.id = ar.attempt_id
       INNER JOIN topics t ON t.id = ar.topic_id
       INNER JOIN courses c ON c.id = t.course_id
       WHERE ar.attempt_id = ?1
         AND ar.user_id = ?2
       LIMIT 1`,
    )
    .bind(attemptId, userId)
    .first<{
      attempt_id: string;
      user_id: string;
      topic_id: string;
      total_questions: number;
      correct_count: number;
      incorrect_count: number;
      unanswered_count: number;
      score_percent: number;
      pass_threshold_percent: number;
      passed: number;
      graded_items_json: string;
      submitted_at: string;
      attempt_mode: AttemptMode;
      started_at: string;
      topic_title: string;
      course_title: string;
    }>();

  if (!row) {
    return null;
  }

  const rawPayload: AttemptResultPayload = {
    attemptId: row.attempt_id,
    userId: row.user_id,
    topicId: row.topic_id,
    topicTitle: row.topic_title,
    courseTitle: row.course_title,
    attemptMode: row.attempt_mode === 'exam' ? 'exam' : 'practice',
    totalQuestions: row.total_questions,
    correctCount: row.correct_count,
    incorrectCount: row.incorrect_count,
    unansweredCount: row.unanswered_count,
    scorePercent: row.score_percent,
    passThresholdPercent: row.pass_threshold_percent,
    passed: row.passed === 1,
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    items: JSON.parse(row.graded_items_json) as GradedQuestionItem[],
  };

  return applyAttemptResultReviewPolicy(
    rawPayload,
    row.attempt_mode === 'exam' ? 'exam' : 'practice',
    viewerRole,
  );
}

export const DEFAULT_SUBMISSION_LEASE_TTL_MS = 30_000;

export async function submitPracticeAttemptWithOptions(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  attemptId: string,
  options?: {
    leaseTtlMs?: number;
    maxWaitPolls?: number;
    pollIntervalMs?: number;
    failAfterLeaseAcquire?: boolean;
    beforeFinalizeHook?: (leaseToken: string) => Promise<void>;
    nowMs?: () => number;
  },
): Promise<AttemptResultPayload> {
  const getNowMs = options?.nowMs ?? (() => Date.now());
  const leaseTtlMs = options?.leaseTtlMs ?? DEFAULT_SUBMISSION_LEASE_TTL_MS;
  const maxWaitPolls = options?.maxWaitPolls ?? 10;
  const pollIntervalMs = options?.pollIntervalMs ?? 25;

  const attemptMeta = await db
    .prepare(
      `SELECT
         a.id,
         a.user_id,
         a.topic_id,
         a.mode,
         a.status,
         a.config_json,
         a.started_at,
         a.submitted_at,
         t.title AS topic_title,
         c.title AS course_title
       FROM attempts a
       INNER JOIN topics t ON t.id = a.topic_id
       INNER JOIN courses c ON c.id = t.course_id
       WHERE a.id = ?1
       LIMIT 1`,
    )
    .bind(attemptId)
    .first<{
      id: string;
      user_id: string;
      topic_id: string;
      mode: AttemptMode;
      status: 'in_progress' | 'submitted';
      config_json: string;
      started_at: string;
      submitted_at: string | null;
      topic_title: string;
      course_title: string;
    }>();

  if (!attemptMeta) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy bài làm.',
    );
  }

  if (attemptMeta.user_id !== principal.userId) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền nộp bài làm của sinh viên khác.',
    );
  }

  if (attemptMeta.status === 'submitted') {
    const existingResult = await readStoredAttemptResultPayload(
      db,
      attemptId,
      principal.userId,
      principal.role,
    );
    if (existingResult) {
      return existingResult;
    }
  }

  await assertAttemptCourseEntitlement(
    db,
    principal,
    attemptMeta.topic_id,
    attemptMeta.mode,
  );

  // Acquire exclusive finalization lease BEFORE reading attempt_items/attempt_responses
  let acquiredLeaseToken: string | null = null;
  for (let poll = 0; poll <= maxWaitPolls; poll += 1) {
    const nowMs = getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const leaseExpiresIso = new Date(nowMs + leaseTtlMs).toISOString();
    const candidateToken = crypto.randomUUID();

    const claimRes = await db
      .prepare(
        `UPDATE attempts
         SET submission_started_at = COALESCE(submission_started_at, ?3),
             submission_lease_token = ?4,
             submission_lease_expires_at = ?5
         WHERE id = ?1
           AND user_id = ?2
           AND status = 'in_progress'
           AND (
             submission_started_at IS NULL
             OR submission_lease_expires_at IS NULL
             OR submission_lease_expires_at <= ?3
           )
         RETURNING id, submission_lease_token`,
      )
      .bind(attemptId, principal.userId, nowIso, candidateToken, leaseExpiresIso)
      .all<{ id: string; submission_lease_token: string }>();

    if (claimRes.results && claimRes.results.length > 0) {
      acquiredLeaseToken = candidateToken;
      break;
    }

    const existingResult = await readStoredAttemptResultPayload(
      db,
      attemptId,
      principal.userId,
      principal.role,
    );
    if (existingResult) {
      return existingResult;
    }

    if (poll < maxWaitPolls && pollIntervalMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }

  if (!acquiredLeaseToken) {
    const lateResult = await readStoredAttemptResultPayload(
      db,
      attemptId,
      principal.userId,
      principal.role,
    );
    if (lateResult) {
      return lateResult;
    }
    const leaseTtlSeconds = Math.max(1, Math.ceil(leaseTtlMs / 1000));
    throw new ApiHttpError(
      409,
      'ATTEMPT_FINALIZING',
      `Bài làm đang được hệ thống chấm và hoàn tất, vui lòng thử lại sau vài giây (tự động khôi phục sau tối đa ${leaseTtlSeconds} giây nếu gặp gián đoạn).`,
      {
        headers: { 'retry-after': '3' },
        details: {
          leaseTtlSeconds,
          retryAfterSeconds: 3,
        },
      },
    );
  }

  if (options?.failAfterLeaseAcquire) {
    throw new Error('SIMULATED_FINALIZATION_CRASH_AFTER_LEASE');
  }

  // Lease is active and submission_started_at IS NOT NULL: no new responses/flags can write now.
  const [itemsRes, responsesRes] = await Promise.all([
    db
      .prepare(
        `SELECT
           question_id,
           display_order,
           option_order_json,
           is_flagged,
           question_snapshot_json
         FROM attempt_items
         WHERE attempt_id = ?1
         ORDER BY display_order ASC`,
      )
      .bind(attemptId)
      .all<{
        question_id: string;
        display_order: number;
        option_order_json: string;
        is_flagged: number;
        question_snapshot_json: string;
      }>(),
    db
      .prepare(
        `SELECT question_id, selected_option_id, revision, saved_at
         FROM attempt_responses
         WHERE attempt_id = ?1`,
      )
      .bind(attemptId)
      .all<{
        question_id: string;
        selected_option_id: string | null;
        revision: number;
        saved_at: string;
      }>(),
  ]);

  const questionIds: string[] = [];
  const optionOrders: Record<string, string[]> = {};
  const flaggedQuestionIds: string[] = [];
  const frozenQuestionBank: Array<Question & { version?: number }> = [];

  for (const item of itemsRes.results ?? []) {
    const snap = JSON.parse(item.question_snapshot_json) as FrozenQuestionSnapshot;
    const optionOrder = JSON.parse(item.option_order_json) as string[];

    questionIds.push(item.question_id);
    optionOrders[item.question_id] = optionOrder;
    if (item.is_flagged === 1) {
      flaggedQuestionIds.push(item.question_id);
    }

    frozenQuestionBank.push({
      id: snap.id,
      topicId: snap.topicId,
      version: snap.version,
      difficulty: snap.difficulty,
      stem: snap.stem,
      options: snap.options,
      correctOptionId: snap.correctOptionId,
      explanation: snap.explanation,
    });
  }

  const responses: AttemptResponse[] = (responsesRes.results ?? []).map((r) => ({
    attemptId,
    questionId: r.question_id,
    selectedOptionId: r.selected_option_id,
    revision: r.revision,
    savedAt: r.saved_at,
  }));

  const config = JSON.parse(attemptMeta.config_json) as QuizConfig;
  const submittedAt = new Date(getNowMs()).toISOString();

  const graded = gradeAttempt({
    attempt: {
      id: attemptMeta.id,
      userId: attemptMeta.user_id,
      topicId: attemptMeta.topic_id,
      mode: attemptMeta.mode === 'exam' ? 'exam' : 'practice',
      questionIds,
      optionOrders,
      flaggedQuestionIds,
      config,
      status: 'in_progress',
      startedAt: attemptMeta.started_at,
      submittedAt: null,
    },
    topicTitle: attemptMeta.topic_title,
    courseTitle: attemptMeta.course_title,
    // Grade strictly against the frozen question snapshots, NEVER live mutable questions table
    questionBank: frozenQuestionBank,
    responses,
    submittedAt,
  });

  if (options?.beforeFinalizeHook) {
    await options.beforeFinalizeHook(acquiredLeaseToken);
  }

  // Conditional atomic transition guarded by submission_lease_token + status='in_progress'
  const [finalizeRes] = await db.batch([
    db
      .prepare(
        `UPDATE attempts
         SET status = 'submitted',
             submitted_at = ?3
         WHERE id = ?1
           AND user_id = ?2
           AND status = 'in_progress'
           AND submission_lease_token = ?4
         RETURNING id`,
      )
      .bind(attemptId, principal.userId, submittedAt, acquiredLeaseToken),
    db
      .prepare(
        `INSERT INTO attempt_results (
           attempt_id,
           user_id,
           topic_id,
           total_questions,
           correct_count,
           incorrect_count,
           unanswered_count,
           score_percent,
           pass_threshold_percent,
           passed,
           graded_items_json,
           submitted_at
         )
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12
         FROM attempts a
         WHERE a.id = ?1
           AND a.user_id = ?2
           AND a.status = 'submitted'
           AND a.submission_lease_token = ?13
         ON CONFLICT (attempt_id) DO NOTHING`,
      )
      .bind(
        attemptId,
        principal.userId,
        attemptMeta.topic_id,
        graded.totalQuestions,
        graded.correctCount,
        graded.incorrectCount,
        graded.unansweredCount,
        graded.scorePercent,
        graded.passThresholdPercent,
        graded.passed ? 1 : 0,
        JSON.stringify(graded.items),
        submittedAt,
        acquiredLeaseToken,
      ),
  ]);

  const storedResult = await readStoredAttemptResultPayload(
    db,
    attemptId,
    principal.userId,
    principal.role,
  );
  if (storedResult) {
    return storedResult;
  }

  if (!finalizeRes.results || finalizeRes.results.length === 0) {
    const leaseTtlSeconds = Math.max(1, Math.ceil(leaseTtlMs / 1000));
    throw new ApiHttpError(
      409,
      'ATTEMPT_FINALIZING',
      'Phiên nộp bài vừa bị thay thế bởi yêu cầu khôi phục mới hơn, vui lòng tải lại kết quả.',
      {
        headers: { 'retry-after': '2' },
        details: {
          leaseTtlSeconds,
          retryAfterSeconds: 2,
          reason: 'LEASE_TOKEN_SUPERSEDED',
        },
      },
    );
  }

  throw new ApiHttpError(500, 'INTERNAL_ERROR', 'Không thể lưu kết quả chấm điểm bài làm.');
}

export async function submitPracticeAttempt(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  attemptId: string,
): Promise<AttemptResultPayload> {
  return submitPracticeAttemptWithOptions(db, principal, attemptId);
}

export async function getAttemptResultForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  attemptId: string,
): Promise<AttemptResultPayload> {
  const attemptRow = await db
    .prepare(
      `SELECT id, user_id, status
       FROM attempts
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(attemptId)
    .first<{ id: string; user_id: string; status: 'in_progress' | 'submitted' }>();

  if (!attemptRow) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy kết quả bài làm.',
    );
  }

  if (attemptRow.user_id !== principal.userId) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền xem kết quả bài làm của sinh viên khác.',
    );
  }

  if (attemptRow.status !== 'submitted') {
    throw new ApiHttpError(
      409,
      'ATTEMPT_NOT_SUBMITTED',
      'Bài làm chưa được nộp nên chưa có kết quả chấm điểm.',
    );
  }

  const stored = await readStoredAttemptResultPayload(
    db,
    attemptId,
    principal.userId,
    principal.role,
  );
  if (!stored) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy bản ghi kết quả chấm điểm.');
  }

  return stored;
}

export async function listAttemptHistoryForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<AttemptHistoryRow[]> {
  const res = await db
    .prepare(
      `SELECT
         a.id AS attempt_id,
         a.user_id,
         a.topic_id,
         a.mode,
         a.status,
         a.started_at,
         a.submitted_at,
         t.title AS topic_title,
         c.title AS course_title,
         (SELECT COUNT(*) FROM attempt_items ai WHERE ai.attempt_id = a.id) AS total_questions,
         (SELECT COUNT(*) FROM attempt_responses arsp WHERE arsp.attempt_id = a.id AND arsp.selected_option_id IS NOT NULL) AS answered_count,
         ar.correct_count,
         ar.score_percent,
         ar.passed
       FROM attempts a
       INNER JOIN topics t ON t.id = a.topic_id
       INNER JOIN courses c ON c.id = t.course_id
       LEFT JOIN attempt_results ar ON ar.attempt_id = a.id
       WHERE a.user_id = ?1
       ORDER BY a.started_at DESC
       LIMIT 100`,
    )
    .bind(principal.userId)
    .all<{
      attempt_id: string;
      user_id: string;
      topic_id: string;
      mode: AttemptMode;
      status: 'in_progress' | 'submitted';
      started_at: string;
      submitted_at: string | null;
      topic_title: string;
      course_title: string;
      total_questions: number;
      answered_count: number;
      correct_count: number | null;
      score_percent: number | null;
      passed: number | null;
    }>();

  return (res.results ?? []).map((row) => ({
    attemptId: row.attempt_id,
    userId: row.user_id,
    topicId: row.topic_id,
    topicTitle: row.topic_title,
    courseTitle: row.course_title,
    mode: row.mode === 'exam' ? 'exam' : 'practice',
    status: row.status,
    totalQuestions: Number(row.total_questions) || 0,
    answeredCount: Number(row.answered_count) || 0,
    correctCount:
      row.correct_count !== null && row.correct_count !== undefined
        ? Number(row.correct_count)
        : null,
    scorePercent:
      row.score_percent !== null && row.score_percent !== undefined
        ? Number(row.score_percent)
        : null,
    passed:
      row.passed !== null && row.passed !== undefined ? row.passed === 1 : null,
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
  }));
}

export async function getStudentDashboardForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<StudentDashboardSummary> {
  const [accessibleCourses, topics, historyRows] = await Promise.all([
    resolveAccessibleCourseIds(db, principal),
    listTopicsWithStatsForPrincipal(db, principal),
    listAttemptHistoryForPrincipal(db, principal),
  ]);

  const submittedRows = historyRows.filter(
    (r) => r.status === 'submitted' && r.scorePercent !== null,
  );
  const inProgressAttempts = historyRows.filter((r) => r.status === 'in_progress');
  const averageScorePercent =
    submittedRows.length > 0
      ? Math.round(
          submittedRows.reduce((acc, r) => acc + (r.scorePercent ?? 0), 0) /
            submittedRows.length,
        )
      : null;

  return {
    accessibleCoursesCount: accessibleCourses.size,
    accessibleTopicsCount: topics.length,
    completedAttemptsCount: submittedRows.length,
    averageScorePercent,
    inProgressAttempts,
    recentAttempts: historyRows.slice(0, 5),
    activeTopics: topics,
  };
}

export async function getTeacherDashboardForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<TeacherDashboardSummary> {
  assertTeacherOrOwner(principal);

  const nowIso = new Date().toISOString();
  const [classes, allowlist, pendingReqs, managedCourseIds] = await Promise.all([
    listClassesForPrincipal(db, principal),
    listAllowlistEntries(db, principal),
    listTeacherAccessRequestRecords(db, principal, 'pending'),
    resolveTeacherManagedCourseIds(db, principal),
  ]);

  let topicsCount = 0;
  let totalAttemptsCount = 0;
  let submittedAttemptsCount = 0;
  let publishedQuestionsCount = 0;
  let activeSectionsCount = 0;
  let unassignedSectionsCount = 0;
  let openFlagsCount = 0;

  if (managedCourseIds === null) {
    const [topicsRes, attemptsStats, publishedQRes, sectionStatsRes, openFlagsRes] =
      await Promise.all([
        db
          .prepare(`SELECT COUNT(*) AS cnt FROM topics WHERE is_archived = 0`)
          .first<{ cnt: number }>(),
        db
          .prepare(
            `SELECT
               COUNT(*) AS total_cnt,
               SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted_cnt
             FROM attempts`,
          )
          .first<{ total_cnt: number; submitted_cnt: number | null }>(),
        db
          .prepare(`SELECT COUNT(*) AS cnt FROM questions WHERE status = 'published'`)
          .first<{ cnt: number }>(),
        db
          .prepare(
            `SELECT
               COUNT(*) AS active_cnt,
               SUM(
                 CASE WHEN NOT EXISTS (
                   SELECT 1 FROM section_teachers st
                   WHERE st.section_id = cs.id
                     AND (st.expires_at IS NULL OR st.expires_at > ?1)
                 ) THEN 1 ELSE 0 END
               ) AS unassigned_cnt
             FROM course_sections cs
             WHERE cs.status = 'active'`,
          )
          .bind(nowIso)
          .first<{ active_cnt: number; unassigned_cnt: number | null }>(),
        db
          .prepare(`SELECT COUNT(*) AS cnt FROM question_flags WHERE status = 'open'`)
          .first<{ cnt: number }>(),
      ]);
    topicsCount = Number(topicsRes?.cnt) || 0;
    totalAttemptsCount = Number(attemptsStats?.total_cnt) || 0;
    submittedAttemptsCount = Number(attemptsStats?.submitted_cnt) || 0;
    publishedQuestionsCount = Number(publishedQRes?.cnt) || 0;
    activeSectionsCount = Number(sectionStatsRes?.active_cnt) || 0;
    unassignedSectionsCount = Number(sectionStatsRes?.unassigned_cnt) || 0;
    openFlagsCount = Number(openFlagsRes?.cnt) || 0;
  } else if (managedCourseIds.size > 0) {
    const courseList = Array.from(managedCourseIds);
    const placeholders = courseList.map((_, idx) => `?${idx + 1}`).join(', ');
    const [topicsRes, attemptsStats, publishedQRes, openFlagsRes] = await Promise.all([
      db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM topics
           WHERE is_archived = 0 AND course_id IN (${placeholders})`,
        )
        .bind(...courseList)
        .first<{ cnt: number }>(),
      db
        .prepare(
          `SELECT
             COUNT(*) AS total_cnt,
             SUM(CASE WHEN a.status = 'submitted' THEN 1 ELSE 0 END) AS submitted_cnt
           FROM attempts a
           INNER JOIN topics t ON t.id = a.topic_id
           WHERE t.course_id IN (${placeholders})`,
        )
        .bind(...courseList)
        .first<{ total_cnt: number; submitted_cnt: number | null }>(),
      db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM questions q
           INNER JOIN topics t ON t.id = q.topic_id
           WHERE q.status = 'published' AND COALESCE(q.course_id, t.course_id) IN (${placeholders})`,
        )
        .bind(...courseList)
        .first<{ cnt: number }>(),
      db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM question_flags qf
           INNER JOIN questions q ON q.id = qf.question_id
           INNER JOIN topics t ON t.id = q.topic_id
           WHERE qf.status = 'open' AND COALESCE(q.course_id, t.course_id) IN (${placeholders})`,
        )
        .bind(...courseList)
        .first<{ cnt: number }>(),
    ]);
    topicsCount = Number(topicsRes?.cnt) || 0;
    totalAttemptsCount = Number(attemptsStats?.total_cnt) || 0;
    submittedAttemptsCount = Number(attemptsStats?.submitted_cnt) || 0;
    publishedQuestionsCount = Number(publishedQRes?.cnt) || 0;
    openFlagsCount = Number(openFlagsRes?.cnt) || 0;
  }

  const scopedClasses =
    principal.role === 'owner'
      ? classes.filter((c) => !c.isArchived)
      : classes.filter(
          (c) => !c.isArchived && c.ownerTeacherId === principal.userId,
        );

  return {
    classesCount: scopedClasses.length,
    totalStudentsCount: allowlist.length,
    activeAccountsCount: allowlist.filter((a) => a.status === 'active').length,
    blockedAccountsCount: allowlist.filter((a) => a.status === 'blocked').length,
    pendingRequestsCount: pendingReqs.length,
    topicsCount,
    totalDemoAttemptsCount: totalAttemptsCount,
    submittedDemoAttemptsCount: submittedAttemptsCount,
    publishedQuestionsCount,
    activeSectionsCount,
    unassignedSectionsCount,
    openFlagsCount,
  };
}

