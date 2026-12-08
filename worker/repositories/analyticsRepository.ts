import {
  classifyStudentStatusBucket,
  computeRatePercent,
  computeWeightedAccuracy,
  roundPercent1,
} from '../../shared/domain/analytics';
import { normalizeEmail } from '../../shared/domain/email';
import type {
  AnalyticsFilterOptions,
  AnalyticsFilterParams,
  AnalyticsKpiSummary,
  AnalyticsModeFilter,
  AnalyticsStudentQueryParams,
  AnalyticsStudentSortField,
  AnalyticsStudentStatusFilter,
  CourseAnalyticsRow,
  LessonAnalyticsRow,
  SectionAnalyticsRow,
  StudentAnalyticsRow,
  StudentClassAnalyticsRow,
  StudentLessonProgressItem,
  TeacherAnalyticsLessonsResponse,
  TeacherAnalyticsOverviewResponse,
  TeacherAnalyticsStudentDetailResponse,
  TeacherAnalyticsStudentsResponse,
} from '../../shared/types';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';
import {
  assertTeacherOrOwner,
  resolveTeacherAuthorizedSectionIds,
} from './businessRepositoryShared';

interface SectionRecord {
  id: string;
  code: string;
  name: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  declaredSize: number;
  status: string;
}

interface CourseRecord {
  id: string;
  code: string;
  title: string;
}

interface StudentClassRecord {
  id: string;
  code: string;
  name: string;
  declaredSize: number;
}

interface TopicRecord {
  topicId: string;
  courseId: string;
  courseCode: string;
  courseTitle: string;
  lessonCode: string;
  lessonName: string;
  sortOrder: number;
}

interface ScopedStudentRecord {
  email: string;
  userId: string | null;
  studentCode: string;
  fullName: string;
  studentClassId: string | null;
  studentClassCode: string;
  studentClassName: string;
  sectionIds: Set<string>;
  sectionCodes: string[];
  courseIds: Set<string>;
}

interface AttemptResultRow {
  attemptId: string;
  email: string;
  userId: string;
  topicId: string;
  courseId: string;
  mode: 'practice' | 'exam';
  totalQuestions: number;
  correctCount: number;
  scorePercent: number;
  submittedAt: string;
}

interface InProgressAttemptRow {
  email: string;
  courseId: string;
  mode: 'practice' | 'exam';
}

interface ResolvedAnalyticsContext {
  scopeRole: 'teacher' | 'owner';
  mode: AnalyticsModeFilter;
  days: number | null;
  appliedFilter: {
    courseId: string | null;
    sectionId: string | null;
    studentClassId: string | null;
    mode: AnalyticsModeFilter;
    days: number | null;
  };
  filterOptions: AnalyticsFilterOptions;
  filteredSections: SectionRecord[];
  filteredCourses: CourseRecord[];
  filteredTopics: TopicRecord[];
  scopedStudents: ScopedStudentRecord[];
  studentByEmail: Map<string, ScopedStudentRecord>;
  scopedResults: AttemptResultRow[];
  inProgressAttemptsCount: number;
  studentClassDeclaredSizeMap: Map<string, number>;
  sevenDaysCutoffIso: string;
}

function normalizeModeFilter(raw: unknown): AnalyticsModeFilter {
  if (raw === 'exam' || raw === 'all' || raw === 'practice') {
    return raw;
  }
  return 'practice';
}

function normalizeDaysFilter(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (n === 7 || n === 30) {
    return n;
  }
  return null;
}

function cleanOptionalId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function resolveAnalyticsContext(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  params: AnalyticsFilterParams,
): Promise<ResolvedAnalyticsContext> {
  assertTeacherOrOwner(principal);
  const scopeRole: 'teacher' | 'owner' = principal.role === 'owner' ? 'owner' : 'teacher';

  const mode = normalizeModeFilter(params.mode);
  const days = normalizeDaysFilter(params.days);
  const requestedCourseId = cleanOptionalId(params.courseId);
  const requestedSectionId = cleanOptionalId(params.sectionId);
  const requestedStudentClassId = cleanOptionalId(params.studentClassId);

  const [authorizedSectionIds, allCoursesRes, allSectionsRes, allStudentClassesRes] =
    await Promise.all([
      resolveTeacherAuthorizedSectionIds(db, principal),
      db
        .prepare(
          `SELECT id, code, title
           FROM courses
           WHERE is_archived = 0
           ORDER BY code ASC, title ASC`,
        )
        .all<{ id: string; code: string; title: string }>(),
      db
        .prepare(
          `SELECT
             cs.id, cs.code, cs.name, cs.course_id,
             c.code AS course_code, c.title AS course_title,
             cs.declared_size, cs.status
           FROM course_sections cs
           INNER JOIN courses c ON c.id = cs.course_id
           WHERE c.is_archived = 0
           ORDER BY cs.created_at DESC, cs.code ASC`,
        )
        .all<{
          id: string;
          code: string;
          name: string;
          course_id: string;
          course_code: string;
          course_title: string;
          declared_size: number;
          status: string;
        }>(),
      db
        .prepare(
          `SELECT id, code, name, declared_size
           FROM student_classes
           ORDER BY code ASC, name ASC`,
        )
        .all<{ id: string; code: string; name: string; declared_size: number }>(),
    ]);

  const allCourses: CourseRecord[] = (allCoursesRes.results ?? []).map((r) => ({
    id: r.id,
    code: r.code,
    title: r.title,
  }));

  const allSections: SectionRecord[] = (allSectionsRes.results ?? []).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    courseId: r.course_id,
    courseCode: r.course_code,
    courseTitle: r.course_title,
    declaredSize: Number(r.declared_size ?? 0),
    status: r.status,
  }));

  const allStudentClasses: StudentClassRecord[] = (allStudentClassesRes.results ?? []).map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    declaredSize: Number(r.declared_size ?? 0),
  }));

  const studentClassDeclaredSizeMap = new Map<string, number>();
  for (const sc of allStudentClasses) {
    studentClassDeclaredSizeMap.set(sc.id, sc.declaredSize);
  }

  // Filter sections and courses to authorized principal scope
  const visibleSections =
    authorizedSectionIds === null
      ? allSections
      : allSections.filter((s) => authorizedSectionIds.has(s.id));

  const visibleCourseIdSet = new Set(visibleSections.map((s) => s.courseId));
  const visibleCourses =
    authorizedSectionIds === null
      ? allCourses
      : allCourses.filter((c) => visibleCourseIdSet.has(c.id));

  // Explicit RBAC enforcement on requested sectionId / courseId
  if (requestedSectionId) {
    const existsAnywhere = allSections.some((s) => s.id === requestedSectionId);
    const existsVisible = visibleSections.some((s) => s.id === requestedSectionId);
    if (!existsAnywhere) {
      throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp học phần.');
    }
    if (!existsVisible) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN',
        'Bạn chỉ có quyền xem thống kê của các Lớp học phần được phân công phụ trách.',
      );
    }
  }

  if (requestedCourseId) {
    const existsAnywhere = allCourses.some((c) => c.id === requestedCourseId);
    const existsVisible = visibleCourses.some((c) => c.id === requestedCourseId);
    if (!existsAnywhere) {
      throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần.');
    }
    if (!existsVisible) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền xem thống kê của Học phần này.',
      );
    }
  }

  let filteredSections = visibleSections;
  if (requestedCourseId) {
    filteredSections = filteredSections.filter((s) => s.courseId === requestedCourseId);
  }
  if (requestedSectionId) {
    filteredSections = filteredSections.filter((s) => s.id === requestedSectionId);
  }

  const filteredCourseIds = new Set<string>();
  if (requestedSectionId) {
    for (const s of filteredSections) {
      filteredCourseIds.add(s.courseId);
    }
  } else if (requestedCourseId) {
    filteredCourseIds.add(requestedCourseId);
  } else {
    for (const c of visibleCourses) {
      filteredCourseIds.add(c.id);
    }
  }

  const filteredCourses = visibleCourses.filter((c) => filteredCourseIds.has(c.id));

  // Load section enrollments for ALL visible sections (for filterOptions.studentClasses)
  const visibleSectionIds = visibleSections.map((s) => s.id);
  const filteredSectionIdSet = new Set(filteredSections.map((s) => s.id));

  interface RawEnrollmentRow {
    section_id: string;
    section_code: string;
    course_id: string;
    email: string;
    student_code: string;
    full_name: string;
    user_id: string | null;
    member_class_id: string | null;
    member_class_code: string | null;
    member_class_name: string | null;
  }

  let allVisibleEnrollments: RawEnrollmentRow[] = [];
  if (visibleSectionIds.length > 0) {
    const placeholders = visibleSectionIds.map((_, idx) => `?${idx + 1}`).join(', ');
    const enrollRes = await db
      .prepare(
        `SELECT
           se.section_id,
           cs.code AS section_code,
           cs.course_id,
           se.email,
           se.student_code,
           se.full_name,
           u.id AS user_id,
           sc.id AS member_class_id,
           sc.code AS member_class_code,
           sc.name AS member_class_name
         FROM section_enrollments se
         INNER JOIN course_sections cs ON cs.id = se.section_id
         LEFT JOIN app_users u ON u.email = se.email
         LEFT JOIN student_class_members scm ON scm.id = se.student_member_id
         LEFT JOIN student_classes sc ON sc.id = scm.student_class_id
         WHERE se.status = 'active'
           AND se.section_id IN (${placeholders})
         ORDER BY se.student_code ASC, se.email ASC`,
      )
      .bind(...visibleSectionIds)
      .all<RawEnrollmentRow>();
    allVisibleEnrollments = enrollRes.results ?? [];
  }

  // Fallback class lookup by email when student_member_id is null
  const missingClassEmails = Array.from(
    new Set(
      allVisibleEnrollments
        .filter((e) => !e.member_class_id)
        .map((e) => normalizeEmail(e.email)),
    ),
  );
  const emailToClassFallback = new Map<
    string,
    { id: string; code: string; name: string; studentCode: string; fullName: string }
  >();
  if (missingClassEmails.length > 0) {
    // Batch lookup in chunks of 200 to stay comfortably under D1 bind variable limits
    for (let i = 0; i < missingClassEmails.length; i += 200) {
      const chunk = missingClassEmails.slice(i, i + 200);
      const ph = chunk.map((_, idx) => `?${idx + 1}`).join(', ');
      const fallbackClassRes = await db
        .prepare(
          `SELECT scm.email, scm.student_code, scm.full_name, sc.id, sc.code, sc.name
           FROM student_class_members scm
           INNER JOIN student_classes sc ON sc.id = scm.student_class_id
           WHERE scm.email IN (${ph})
             AND scm.status = 'active'`,
        )
        .bind(...chunk)
        .all<{
          email: string;
          student_code: string;
          full_name: string;
          id: string;
          code: string;
          name: string;
        }>();
      for (const row of fallbackClassRes.results ?? []) {
        const normEmail = normalizeEmail(row.email);
        if (!emailToClassFallback.has(normEmail)) {
          emailToClassFallback.set(normEmail, {
            id: row.id,
            code: row.code,
            name: row.name,
            studentCode: row.student_code,
            fullName: row.full_name,
          });
        }
      }
    }
  }

  // Build visibleStudentClasses for filter dropdown
  const visibleStudentClassIdSet = new Set<string>();
  for (const row of allVisibleEnrollments) {
    const classId = row.member_class_id ?? emailToClassFallback.get(normalizeEmail(row.email))?.id;
    if (classId) {
      visibleStudentClassIdSet.add(classId);
    }
  }
  const visibleStudentClasses =
    scopeRole === 'owner'
      ? allStudentClasses
      : allStudentClasses.filter((sc) => visibleStudentClassIdSet.has(sc.id));

  // Build scoped students map deduplicated by normalized email
  const studentByEmail = new Map<string, ScopedStudentRecord>();

  for (const row of allVisibleEnrollments) {
    if (!filteredSectionIdSet.has(row.section_id)) {
      continue;
    }
    const email = normalizeEmail(row.email);
    const fallbackClass = emailToClassFallback.get(email);
    const classId = row.member_class_id ?? fallbackClass?.id ?? null;
    const classCode = row.member_class_code ?? fallbackClass?.code ?? 'Chưa gán lớp';
    const className = row.member_class_name ?? fallbackClass?.name ?? 'Chưa gán lớp SV';

    if (requestedStudentClassId && classId !== requestedStudentClassId) {
      continue;
    }

    let existing = studentByEmail.get(email);
    if (!existing) {
      existing = {
        email,
        userId: row.user_id ?? null,
        studentCode: row.student_code || fallbackClass?.studentCode || '',
        fullName: row.full_name || fallbackClass?.fullName || email,
        studentClassId: classId,
        studentClassCode: classCode,
        studentClassName: className,
        sectionIds: new Set<string>(),
        sectionCodes: [],
        courseIds: new Set<string>(),
      };
      studentByEmail.set(email, existing);
    }

    if (!existing.sectionIds.has(row.section_id)) {
      existing.sectionIds.add(row.section_id);
      existing.sectionCodes.push(row.section_code);
    }
    existing.courseIds.add(row.course_id);
  }

  // Owner special case: when filtering by studentClassId without sectionId,
  // include active members of that studentClass even if not yet enrolled in a section.
  if (scopeRole === 'owner' && requestedStudentClassId && !requestedSectionId) {
    const membersRes = await db
      .prepare(
        `SELECT
           scm.email, scm.student_code, scm.full_name,
           u.id AS user_id,
           sc.id AS class_id, sc.code AS class_code, sc.name AS class_name
         FROM student_class_members scm
         INNER JOIN student_classes sc ON sc.id = scm.student_class_id
         LEFT JOIN app_users u ON u.email = scm.email
         WHERE scm.student_class_id = ?1
           AND scm.status = 'active'
         ORDER BY scm.student_code ASC, scm.email ASC`,
      )
      .bind(requestedStudentClassId)
      .all<{
        email: string;
        student_code: string;
        full_name: string;
        user_id: string | null;
        class_id: string;
        class_code: string;
        class_name: string;
      }>();

    for (const m of membersRes.results ?? []) {
      const email = normalizeEmail(m.email);
      if (!studentByEmail.has(email)) {
        studentByEmail.set(email, {
          email,
          userId: m.user_id ?? null,
          studentCode: m.student_code,
          fullName: m.full_name,
          studentClassId: m.class_id,
          studentClassCode: m.class_code,
          studentClassName: m.class_name,
          sectionIds: new Set<string>(),
          sectionCodes: [],
          courseIds: new Set<string>(filteredCourseIds),
        });
      }
    }
  }

  const scopedStudents = Array.from(studentByEmail.values());

  // Load topics/lessons in filtered courses
  let filteredTopics: TopicRecord[] = [];
  const filteredCourseIdList = Array.from(filteredCourseIds);
  if (filteredCourseIdList.length > 0) {
    const ph = filteredCourseIdList.map((_, idx) => `?${idx + 1}`).join(', ');
    const topicsRes = await db
      .prepare(
        `SELECT
           t.id AS topic_id,
           t.course_id,
           c.code AS course_code,
           c.title AS course_title,
           COALESCE(cl.lesson_code, '') AS lesson_code,
           COALESCE(cl.lesson_name, t.title) AS lesson_name,
           COALESCE(cl.sort_order, t.sort_order) AS sort_order
         FROM topics t
         INNER JOIN courses c ON c.id = t.course_id
         LEFT JOIN course_lessons cl ON cl.backing_topic_id = t.id
         WHERE t.is_archived = 0
           AND t.is_published = 1
           AND c.is_archived = 0
           AND t.course_id IN (${ph})
         ORDER BY c.code ASC, COALESCE(cl.sort_order, t.sort_order) ASC, t.title ASC`,
      )
      .bind(...filteredCourseIdList)
      .all<{
        topic_id: string;
        course_id: string;
        course_code: string;
        course_title: string;
        lesson_code: string;
        lesson_name: string;
        sort_order: number;
      }>();

    filteredTopics = (topicsRes.results ?? []).map((r) => ({
      topicId: r.topic_id,
      courseId: r.course_id,
      courseCode: r.course_code,
      courseTitle: r.course_title,
      lessonCode: r.lesson_code || '-',
      lessonName: r.lesson_name,
      sortOrder: Number(r.sort_order ?? 1),
    }));
  }

  const nowMs = Date.now();
  const cutoffIso =
    days !== null ? new Date(nowMs - days * 24 * 60 * 60 * 1000).toISOString() : null;
  const sevenDaysCutoffIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();

  // Query attempt_results (NEVER selecting graded_items_json) + in_progress attempts
  let rawResults: AttemptResultRow[] = [];
  let inProgressAttemptsCount = 0;

  if (filteredCourseIdList.length > 0 && scopedStudents.length > 0) {
    const coursePlaceholders = filteredCourseIdList.map((_, idx) => `?${idx + 1}`).join(', ');
    const sqlParams: unknown[] = [...filteredCourseIdList];
    let whereMode = '';
    if (mode !== 'all') {
      sqlParams.push(mode);
      whereMode = ` AND a.mode = ?${sqlParams.length}`;
    }

    let whereDate = '';
    if (cutoffIso) {
      sqlParams.push(cutoffIso);
      whereDate = ` AND ar.submitted_at >= ?${sqlParams.length}`;
    }

    const [resultsRes, inProgressRes] = await Promise.all([
      db
        .prepare(
          `SELECT
             ar.attempt_id,
             u.email,
             ar.user_id,
             ar.topic_id,
             t.course_id,
             a.mode,
             ar.total_questions,
             ar.correct_count,
             ar.score_percent,
             ar.submitted_at
           FROM attempt_results ar
           INNER JOIN attempts a ON a.id = ar.attempt_id
           INNER JOIN topics t ON t.id = ar.topic_id
           INNER JOIN app_users u ON u.id = ar.user_id
           WHERE t.is_archived = 0
             AND t.course_id IN (${coursePlaceholders})${whereMode}${whereDate}
           ORDER BY ar.submitted_at DESC`,
        )
        .bind(...sqlParams)
        .all<{
          attempt_id: string;
          email: string;
          user_id: string;
          topic_id: string;
          course_id: string;
          mode: 'practice' | 'exam';
          total_questions: number;
          correct_count: number;
          score_percent: number;
          submitted_at: string;
        }>(),
      db
        .prepare(
          `SELECT
             u.email,
             t.course_id,
             a.mode
           FROM attempts a
           INNER JOIN topics t ON t.id = a.topic_id
           INNER JOIN app_users u ON u.id = a.user_id
           WHERE a.status = 'in_progress'
             AND t.is_archived = 0
             AND t.course_id IN (${coursePlaceholders})`,
        )
        .bind(...filteredCourseIdList)
        .all<{ email: string; course_id: string; mode: 'practice' | 'exam' }>(),
    ]);

    for (const r of resultsRes.results ?? []) {
      const email = normalizeEmail(r.email);
      const student = studentByEmail.get(email);
      if (!student || !student.courseIds.has(r.course_id)) {
        continue;
      }
      rawResults.push({
        attemptId: r.attempt_id,
        email,
        userId: r.user_id,
        topicId: r.topic_id,
        courseId: r.course_id,
        mode: r.mode,
        totalQuestions: Number(r.total_questions ?? 0),
        correctCount: Number(r.correct_count ?? 0),
        scorePercent: Number(r.score_percent ?? 0),
        submittedAt: r.submitted_at,
      });
    }

    const inProgRows: InProgressAttemptRow[] = (inProgressRes.results ?? []).map((r) => ({
      email: normalizeEmail(r.email),
      courseId: r.course_id,
      mode: r.mode,
    }));
    for (const ip of inProgRows) {
      if (mode !== 'all' && ip.mode !== mode) continue;
      const student = studentByEmail.get(ip.email);
      if (!student || !student.courseIds.has(ip.courseId)) continue;
      inProgressAttemptsCount += 1;
    }
  }

  return {
    scopeRole,
    mode,
    days,
    appliedFilter: {
      courseId: requestedCourseId,
      sectionId: requestedSectionId,
      studentClassId: requestedStudentClassId,
      mode,
      days,
    },
    filterOptions: {
      courses: visibleCourses.map((c) => ({ id: c.id, code: c.code, title: c.title })),
      sections: visibleSections.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        courseId: s.courseId,
      })),
      studentClasses: visibleStudentClasses.map((sc) => ({
        id: sc.id,
        code: sc.code,
        name: sc.name,
      })),
    },
    filteredSections,
    filteredCourses,
    filteredTopics,
    scopedStudents,
    studentByEmail,
    scopedResults: rawResults,
    inProgressAttemptsCount,
    studentClassDeclaredSizeMap,
    sevenDaysCutoffIso,
  };
}

function buildStudentAnalyticsRows(ctx: ResolvedAnalyticsContext): StudentAnalyticsRow[] {
  const topicsCountByCourse = new Map<string, number>();
  for (const t of ctx.filteredTopics) {
    topicsCountByCourse.set(t.courseId, (topicsCountByCourse.get(t.courseId) ?? 0) + 1);
  }

  const resultsByEmail = new Map<string, AttemptResultRow[]>();
  for (const r of ctx.scopedResults) {
    const arr = resultsByEmail.get(r.email) ?? [];
    arr.push(r);
    resultsByEmail.set(r.email, arr);
  }

  return ctx.scopedStudents.map((student) => {
    const attempts = resultsByEmail.get(student.email) ?? [];
    let totalQuestionsAnswered = 0;
    let totalCorrectAnswers = 0;
    let practiceAttemptsCount = 0;
    let examAttemptsCount = 0;
    let bestScorePercent: number | null = null;
    let lastAttemptAt: string | null = null;
    const studiedTopicIds = new Set<string>();

    for (const att of attempts) {
      totalQuestionsAnswered += att.totalQuestions;
      totalCorrectAnswers += att.correctCount;
      if (att.mode === 'practice') practiceAttemptsCount += 1;
      else if (att.mode === 'exam') examAttemptsCount += 1;
      studiedTopicIds.add(att.topicId);

      const roundedScore = roundPercent1(att.scorePercent);
      if (bestScorePercent === null || roundedScore > bestScorePercent) {
        bestScorePercent = roundedScore;
      }
      if (lastAttemptAt === null || att.submittedAt > lastAttemptAt) {
        lastAttemptAt = att.submittedAt;
      }
    }

    let totalScopeTopicsCount = 0;
    for (const cId of student.courseIds) {
      totalScopeTopicsCount += topicsCountByCourse.get(cId) ?? 0;
    }

    const weightedAccuracyPercent = computeWeightedAccuracy(
      totalCorrectAnswers,
      totalQuestionsAnswered,
    );
    const statusBucket = classifyStudentStatusBucket(
      attempts.length,
      weightedAccuracyPercent,
      bestScorePercent,
    );

    return {
      email: student.email,
      userId: student.userId,
      studentCode: student.studentCode,
      fullName: student.fullName,
      studentClassCode: student.studentClassCode,
      studentClassName: student.studentClassName,
      sectionCodes: [...student.sectionCodes],
      studiedTopicsCount: studiedTopicIds.size,
      totalScopeTopicsCount,
      submittedAttemptsCount: attempts.length,
      practiceAttemptsCount,
      examAttemptsCount,
      totalQuestionsAnswered,
      totalCorrectAnswers,
      weightedAccuracyPercent,
      bestScorePercent,
      lastAttemptAt,
      statusBucket,
    };
  });
}

function buildLessonAnalyticsRows(ctx: ResolvedAnalyticsContext): LessonAnalyticsRow[] {
  const resultsByTopic = new Map<string, AttemptResultRow[]>();
  for (const r of ctx.scopedResults) {
    const arr = resultsByTopic.get(r.topicId) ?? [];
    arr.push(r);
    resultsByTopic.set(r.topicId, arr);
  }

  return ctx.filteredTopics.map((topic) => {
    const eligibleStudents = ctx.scopedStudents.filter((s) => s.courseIds.has(topic.courseId));
    const totalStudents = eligibleStudents.length;
    const topicResults = resultsByTopic.get(topic.topicId) ?? [];

    let totalQuestionsAnswered = 0;
    let totalCorrectAnswers = 0;
    const studentBestScore = new Map<string, number>();

    for (const r of topicResults) {
      totalQuestionsAnswered += r.totalQuestions;
      totalCorrectAnswers += r.correctCount;
      const prev = studentBestScore.get(r.email);
      const score = roundPercent1(r.scorePercent);
      if (prev === undefined || score > prev) {
        studentBestScore.set(r.email, score);
      }
    }

    const participatedStudents = studentBestScore.size;
    let avgBestScorePercent: number | null = null;
    let passRatePercent: number | null = null;
    if (participatedStudents > 0) {
      let bestSum = 0;
      let passedCount = 0;
      for (const best of studentBestScore.values()) {
        bestSum += best;
        if (best >= 80) passedCount += 1;
      }
      avgBestScorePercent = roundPercent1(bestSum / participatedStudents);
      passRatePercent = computeRatePercent(passedCount, participatedStudents);
    }

    return {
      topicId: topic.topicId,
      courseId: topic.courseId,
      courseCode: topic.courseCode,
      courseTitle: topic.courseTitle,
      lessonCode: topic.lessonCode,
      lessonName: topic.lessonName,
      sortOrder: topic.sortOrder,
      totalStudents,
      participatedStudents,
      participationRatePercent: computeRatePercent(participatedStudents, totalStudents),
      submittedAttemptsCount: topicResults.length,
      totalQuestionsAnswered,
      totalCorrectAnswers,
      weightedAccuracyPercent: computeWeightedAccuracy(
        totalCorrectAnswers,
        totalQuestionsAnswered,
      ),
      avgBestScorePercent,
      passRatePercent,
    };
  });
}

function summarizeGroupMetrics(
  students: ScopedStudentRecord[],
  results: AttemptResultRow[],
): {
  totalStudents: number;
  participatedStudents: number;
  notStartedStudents: number;
  participationRatePercent: number;
  submittedAttemptsCount: number;
  avgAttemptsPerStudent: number;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  weightedAccuracyPercent: number | null;
  avgBestScorePercent: number | null;
  passRatePercent: number | null;
  atRiskStudentsCount: number;
  passedStudentsCount: number;
} {
  const totalStudents = students.length;
  const resultsByStudent = new Map<string, AttemptResultRow[]>();
  for (const r of results) {
    const arr = resultsByStudent.get(r.email) ?? [];
    arr.push(r);
    resultsByStudent.set(r.email, arr);
  }

  let participatedStudents = 0;
  let totalQuestionsAnswered = 0;
  let totalCorrectAnswers = 0;
  let bestScoreSum = 0;
  let passedStudentsCount = 0;
  let atRiskStudentsCount = 0;

  for (const s of students) {
    const sResults = resultsByStudent.get(s.email) ?? [];
    if (sResults.length === 0) continue;
    participatedStudents += 1;

    let sTotalQ = 0;
    let sCorrectQ = 0;
    let sBest = 0;
    for (const r of sResults) {
      sTotalQ += r.totalQuestions;
      sCorrectQ += r.correctCount;
      if (r.scorePercent > sBest) sBest = r.scorePercent;
    }
    totalQuestionsAnswered += sTotalQ;
    totalCorrectAnswers += sCorrectQ;
    const sAcc = computeWeightedAccuracy(sCorrectQ, sTotalQ);
    const sBestRounded = roundPercent1(sBest);
    bestScoreSum += sBestRounded;

    const bucket = classifyStudentStatusBucket(sResults.length, sAcc, sBestRounded);
    if (bucket === 'passed') passedStudentsCount += 1;
    if (bucket === 'at_risk') atRiskStudentsCount += 1;
  }

  const notStartedStudents = Math.max(0, totalStudents - participatedStudents);
  const submittedAttemptsCount = results.length;

  return {
    totalStudents,
    participatedStudents,
    notStartedStudents,
    participationRatePercent: computeRatePercent(participatedStudents, totalStudents),
    submittedAttemptsCount,
    avgAttemptsPerStudent:
      totalStudents > 0 ? roundPercent1(submittedAttemptsCount / totalStudents) : 0,
    totalQuestionsAnswered,
    totalCorrectAnswers,
    weightedAccuracyPercent: computeWeightedAccuracy(totalCorrectAnswers, totalQuestionsAnswered),
    avgBestScorePercent:
      participatedStudents > 0 ? roundPercent1(bestScoreSum / participatedStudents) : null,
    passRatePercent:
      participatedStudents > 0
        ? computeRatePercent(passedStudentsCount, participatedStudents)
        : null,
    atRiskStudentsCount,
    passedStudentsCount,
  };
}

export async function getTeacherAnalyticsOverview(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  params: AnalyticsFilterParams = {},
): Promise<TeacherAnalyticsOverviewResponse> {
  const ctx = await resolveAnalyticsContext(db, principal, params);

  const studentRows = buildStudentAnalyticsRows(ctx);
  const overallSummary = summarizeGroupMetrics(ctx.scopedStudents, ctx.scopedResults);

  let practiceAttemptsCount = 0;
  let examAttemptsCount = 0;
  let attemptsLast7DaysCount = 0;
  const activeLast7DaysEmails = new Set<string>();
  for (const r of ctx.scopedResults) {
    if (r.mode === 'practice') practiceAttemptsCount += 1;
    else if (r.mode === 'exam') examAttemptsCount += 1;
    if (r.submittedAt >= ctx.sevenDaysCutoffIso) {
      attemptsLast7DaysCount += 1;
      activeLast7DaysEmails.add(r.email);
    }
  }

  const kpi: AnalyticsKpiSummary = {
    totalStudents: overallSummary.totalStudents,
    participatedStudents: overallSummary.participatedStudents,
    notStartedStudents: overallSummary.notStartedStudents,
    participationRatePercent: overallSummary.participationRatePercent,
    totalSubmittedAttempts: overallSummary.submittedAttemptsCount,
    practiceAttemptsCount,
    examAttemptsCount,
    inProgressAttemptsCount: ctx.inProgressAttemptsCount,
    totalQuestionsAnswered: overallSummary.totalQuestionsAnswered,
    totalCorrectAnswers: overallSummary.totalCorrectAnswers,
    weightedAccuracyPercent: overallSummary.weightedAccuracyPercent,
    avgBestScorePercent: overallSummary.avgBestScorePercent,
    passedStudentsCount: studentRows.filter((s) => s.statusBucket === 'passed').length,
    passRatePercent: overallSummary.passRatePercent,
    atRiskStudentsCount: overallSummary.atRiskStudentsCount,
    activeLast7DaysStudents: activeLast7DaysEmails.size,
    attemptsLast7DaysCount,
  };

  // By Course
  const byCourse: CourseAnalyticsRow[] = ctx.filteredCourses.map((course) => {
    const courseStudents = ctx.scopedStudents.filter((s) => s.courseIds.has(course.id));
    const courseResults = ctx.scopedResults.filter((r) => r.courseId === course.id);
    const metrics = summarizeGroupMetrics(courseStudents, courseResults);
    const sectionsCount = ctx.filteredSections.filter((s) => s.courseId === course.id).length;
    const lessonsCount = ctx.filteredTopics.filter((t) => t.courseId === course.id).length;

    return {
      courseId: course.id,
      courseCode: course.code,
      courseTitle: course.title,
      sectionsCount,
      lessonsCount,
      totalStudents: metrics.totalStudents,
      participatedStudents: metrics.participatedStudents,
      participationRatePercent: metrics.participationRatePercent,
      submittedAttemptsCount: metrics.submittedAttemptsCount,
      totalQuestionsAnswered: metrics.totalQuestionsAnswered,
      totalCorrectAnswers: metrics.totalCorrectAnswers,
      weightedAccuracyPercent: metrics.weightedAccuracyPercent,
      avgBestScorePercent: metrics.avgBestScorePercent,
      passRatePercent: metrics.passRatePercent,
    };
  });

  // By Course Section (LHP)
  const bySection: SectionAnalyticsRow[] = ctx.filteredSections.map((sec) => {
    const secStudents = ctx.scopedStudents.filter((s) => s.sectionIds.has(sec.id));
    const secResults = ctx.scopedResults.filter(
      (r) => r.courseId === sec.courseId && ctx.studentByEmail.get(r.email)?.sectionIds.has(sec.id),
    );
    const metrics = summarizeGroupMetrics(secStudents, secResults);

    return {
      sectionId: sec.id,
      sectionCode: sec.code,
      sectionName: sec.name,
      courseId: sec.courseId,
      courseCode: sec.courseCode,
      courseTitle: sec.courseTitle,
      declaredSize: sec.declaredSize,
      totalStudents: metrics.totalStudents,
      participatedStudents: metrics.participatedStudents,
      notStartedStudents: metrics.notStartedStudents,
      participationRatePercent: metrics.participationRatePercent,
      submittedAttemptsCount: metrics.submittedAttemptsCount,
      avgAttemptsPerStudent: metrics.avgAttemptsPerStudent,
      totalQuestionsAnswered: metrics.totalQuestionsAnswered,
      totalCorrectAnswers: metrics.totalCorrectAnswers,
      weightedAccuracyPercent: metrics.weightedAccuracyPercent,
      avgBestScorePercent: metrics.avgBestScorePercent,
      passRatePercent: metrics.passRatePercent,
      atRiskStudentsCount: metrics.atRiskStudentsCount,
    };
  });

  // By Student Class (Lớp SV)
  const studentsByClassKey = new Map<
    string,
    { id: string; code: string; name: string; students: ScopedStudentRecord[] }
  >();
  for (const s of ctx.scopedStudents) {
    const key = s.studentClassId ?? '__unassigned__';
    let group = studentsByClassKey.get(key);
    if (!group) {
      group = {
        id: key,
        code: s.studentClassCode,
        name: s.studentClassName,
        students: [],
      };
      studentsByClassKey.set(key, group);
    }
    group.students.push(s);
  }

  const byStudentClass: StudentClassAnalyticsRow[] = Array.from(studentsByClassKey.values())
    .sort((a, b) => a.code.localeCompare(b.code, 'vi'))
    .map((group) => {
      const emailSet = new Set(group.students.map((s) => s.email));
      const classResults = ctx.scopedResults.filter((r) => emailSet.has(r.email));
      const metrics = summarizeGroupMetrics(group.students, classResults);
      return {
        studentClassId: group.id,
        studentClassCode: group.code,
        studentClassName: group.name,
        declaredSize: ctx.studentClassDeclaredSizeMap.get(group.id) ?? group.students.length,
        totalStudents: metrics.totalStudents,
        participatedStudents: metrics.participatedStudents,
        notStartedStudents: metrics.notStartedStudents,
        participationRatePercent: metrics.participationRatePercent,
        submittedAttemptsCount: metrics.submittedAttemptsCount,
        avgAttemptsPerStudent: metrics.avgAttemptsPerStudent,
        totalQuestionsAnswered: metrics.totalQuestionsAnswered,
        totalCorrectAnswers: metrics.totalCorrectAnswers,
        weightedAccuracyPercent: metrics.weightedAccuracyPercent,
        avgBestScorePercent: metrics.avgBestScorePercent,
        passRatePercent: metrics.passRatePercent,
        atRiskStudentsCount: metrics.atRiskStudentsCount,
      };
    });

  // Top Attention Lessons (sorted lowest weightedAccuracyPercent first, only lessons with attempts)
  const allLessons = buildLessonAnalyticsRows(ctx);
  const attentionLessons = allLessons
    .filter((l) => l.submittedAttemptsCount > 0 && l.weightedAccuracyPercent !== null)
    .sort((a, b) => {
      const diff = (a.weightedAccuracyPercent ?? 0) - (b.weightedAccuracyPercent ?? 0);
      if (diff !== 0) return diff;
      return b.submittedAttemptsCount - a.submittedAttemptsCount;
    })
    .slice(0, 5);

  return {
    scopeRole: ctx.scopeRole,
    appliedFilter: ctx.appliedFilter,
    filterOptions: ctx.filterOptions,
    kpi,
    byCourse,
    bySection,
    byStudentClass,
    attentionLessons,
  };
}

export async function getTeacherAnalyticsLessons(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  params: AnalyticsFilterParams = {},
): Promise<TeacherAnalyticsLessonsResponse> {
  const ctx = await resolveAnalyticsContext(db, principal, params);
  return {
    lessons: buildLessonAnalyticsRows(ctx),
  };
}

function sortStudentAnalyticsRows(
  rows: StudentAnalyticsRow[],
  sortBy: AnalyticsStudentSortField,
  sortDir: 'asc' | 'desc',
): StudentAnalyticsRow[] {
  const mult = sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    switch (sortBy) {
      case 'accuracy': {
        const av = a.weightedAccuracyPercent ?? -1;
        const bv = b.weightedAccuracyPercent ?? -1;
        if (av !== bv) return (av - bv) * mult;
        break;
      }
      case 'bestScore': {
        const av = a.bestScorePercent ?? -1;
        const bv = b.bestScorePercent ?? -1;
        if (av !== bv) return (av - bv) * mult;
        break;
      }
      case 'attempts': {
        if (a.submittedAttemptsCount !== b.submittedAttemptsCount) {
          return (a.submittedAttemptsCount - b.submittedAttemptsCount) * mult;
        }
        break;
      }
      case 'lastAttemptAt': {
        const av = a.lastAttemptAt ?? '';
        const bv = b.lastAttemptAt ?? '';
        if (av !== bv) return av.localeCompare(bv) * mult;
        break;
      }
      case 'name': {
        const cmp = a.fullName.localeCompare(b.fullName, 'vi');
        if (cmp !== 0) return cmp * mult;
        break;
      }
      case 'studentCode':
      default: {
        const cmp = a.studentCode.localeCompare(b.studentCode, 'vi');
        if (cmp !== 0) return cmp * mult;
        break;
      }
    }
    return a.studentCode.localeCompare(b.studentCode, 'vi') || a.email.localeCompare(b.email);
  });
}

export async function getTeacherAnalyticsStudents(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  params: AnalyticsStudentQueryParams = {},
): Promise<TeacherAnalyticsStudentsResponse> {
  const ctx = await resolveAnalyticsContext(db, principal, params);
  let rows = buildStudentAnalyticsRows(ctx);

  const search = typeof params.search === 'string' ? params.search.trim().toLowerCase() : '';
  if (search) {
    rows = rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(search) ||
        r.studentCode.toLowerCase().includes(search) ||
        r.email.toLowerCase().includes(search) ||
        r.studentClassCode.toLowerCase().includes(search),
    );
  }

  const summaryCounts = {
    all: rows.length,
    not_started: 0,
    at_risk: 0,
    progressing: 0,
    passed: 0,
  };
  for (const r of rows) {
    summaryCounts[r.statusBucket] += 1;
  }

  const statusFilter: AnalyticsStudentStatusFilter = params.status ?? 'all';
  if (statusFilter !== 'all') {
    rows = rows.filter((r) => r.statusBucket === statusFilter);
  }

  const sortBy: AnalyticsStudentSortField = params.sortBy ?? 'studentCode';
  const sortDir: 'asc' | 'desc' = params.sortDir === 'desc' ? 'desc' : 'asc';
  const sorted = sortStudentAnalyticsRows(rows, sortBy, sortDir);

  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params.pageSize) || 25)));
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(totalPages, Math.max(1, Math.floor(Number(params.page) || 1)));
  const offset = (page - 1) * pageSize;
  const items = sorted.slice(offset, offset + pageSize);

  return {
    items,
    total,
    page,
    pageSize,
    totalPages,
    summaryCounts,
  };
}

export async function getTeacherAnalyticsStudentDetail(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  rawEmail: string,
  params: AnalyticsFilterParams = {},
): Promise<TeacherAnalyticsStudentDetailResponse> {
  const ctx = await resolveAnalyticsContext(db, principal, params);
  const targetEmail = normalizeEmail(rawEmail);
  const scopedStudent = ctx.studentByEmail.get(targetEmail);
  if (!scopedStudent) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy sinh viên trong phạm vi lớp học phần được phép theo dõi.',
    );
  }

  const studentRows = buildStudentAnalyticsRows(ctx);
  const studentRow = studentRows.find((s) => s.email === targetEmail);
  if (!studentRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy dữ liệu thống kê của sinh viên.');
  }

  const studentResults = ctx.scopedResults.filter((r) => r.email === targetEmail);
  const resultsByTopic = new Map<string, AttemptResultRow[]>();
  for (const r of studentResults) {
    const arr = resultsByTopic.get(r.topicId) ?? [];
    arr.push(r);
    resultsByTopic.set(r.topicId, arr);
  }

  const eligibleTopics = ctx.filteredTopics.filter((t) => scopedStudent.courseIds.has(t.courseId));
  const lessons: StudentLessonProgressItem[] = eligibleTopics.map((topic) => {
    const topicAttempts = resultsByTopic.get(topic.topicId) ?? [];
    let totalQ = 0;
    let totalCorrect = 0;
    let bestScore: number | null = null;
    let lastScore: number | null = null;
    let lastAt: string | null = null;

    for (const att of topicAttempts) {
      totalQ += att.totalQuestions;
      totalCorrect += att.correctCount;
      const rounded = roundPercent1(att.scorePercent);
      if (bestScore === null || rounded > bestScore) {
        bestScore = rounded;
      }
      if (lastAt === null || att.submittedAt > lastAt) {
        lastAt = att.submittedAt;
        lastScore = rounded;
      }
    }

    return {
      topicId: topic.topicId,
      courseId: topic.courseId,
      courseCode: topic.courseCode,
      lessonCode: topic.lessonCode,
      lessonName: topic.lessonName,
      sortOrder: topic.sortOrder,
      submittedAttemptsCount: topicAttempts.length,
      totalQuestionsAnswered: totalQ,
      totalCorrectAnswers: totalCorrect,
      weightedAccuracyPercent: computeWeightedAccuracy(totalCorrect, totalQ),
      bestScorePercent: bestScore,
      lastScorePercent: lastScore,
      lastAttemptAt: lastAt,
    };
  });

  return {
    student: studentRow,
    lessons,
  };
}
