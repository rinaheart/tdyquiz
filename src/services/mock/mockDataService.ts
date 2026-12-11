import { SEED_COURSES } from '../../data/seed/courses';
import { SEED_QUESTIONS } from '../../data/seed/questions';
import { SEED_CLASSES } from '../../data/seed/users';
import type {
  AcceptStudentClassMembersResult,
  AccessRequest,
  ActiveAttemptPayload,
  AllowlistEntry,
  AllowlistInput,
  AnalyticsFilterParams,
  AnalyticsModeFilter,
  AnalyticsStudentQueryParams,
  ApproveAccessRequestOptions,
  AppUser,
  AssignTeacherInput,
  Attempt,
  AttemptHistoryRow,
  AttemptResponse,
  AttemptResultPayload,
  AuditLogPageResponse,
  AuditLogQueryParams,
  AuditLogRecord,
  BulkStudentClassMembersResult,
  BulkStudentRosterClassSummary,
  BulkStudentRosterImportInput,
  BulkStudentRosterImportResult,
  ChapterSetupInput,
  ClassInput,
  Course,
  CourseAnalyticsRow,
  CourseBankPermissionAssignment,
  CourseBankPermissionInput,
  CourseBankPermissionRole,
  CourseLesson,
  CourseLessonsSyncResult,
  CourseSection,
  CourseSectionInput,
  CourseSetupInput,
  CreateAccessRequestInput,
  CreateProfileChangeRequestInput,
  CreateQuestionFlagInput,
  DemoClass,
  Difficulty,
  DiscardPracticeAttemptResult,
  EnrollFromClassInput,
  EnrollFromClassResult,
  ExistingStudentCodeActivity,
  ExistingStudentCodeProfile,
  ImmediateAnswerFeedback,
  ImportLessonStat,
  LessonAnalyticsRow,
  LessonSetupInput,
  ManagedClass,
  ManagedQuestion,
  MissingImportLessonError,
  ProfileChangeRequest,
  ProfileChangeRequestStatus,
  Question,
  QuestionFlagPageResponse,
  QuestionFlagQueryParams,
  QuestionFlagRecord,
  QuestionFlagStatus,
  QuestionImportCommitInput,
  QuestionImportCommitResult,
  QuestionImportPreview,
  QuestionImportPreviewRow,
  QuestionInput,
  QuestionStatus,
  QuizConfig,
  RemoveBookmarkResult,
  ResolveQuestionFlagInput,
  ReviewProfileChangeRequestInput,
  RosterImportInitialStatus,
  SaveResponseInput,
  SaveResponseResult,
  SectionAnalyticsRow,
  SectionEnrollment,
  SectionTeacherAssignment,
  SectionTeacherAssignmentInput,
  SectionTeacherRole,
  StartAttemptInput,
  StartBookmarkedReviewInput,
  StartCourseExamInput,
  StartWrongReviewAttemptInput,
  StudentAnalyticsRow,
  StudentBookmarkItem,
  StudentBookmarksCourseSummary,
  StudentBookmarksSummary,
  StudentClass,
  StudentClassAnalyticsRow,
  StudentClassInput,
  StudentClassMember,
  StudentClassMemberInput,
  StudentCodeConflictDetails,
  StudentDashboardSummary,
  StudentLessonProgressItem,
  StudentMemberStatus,
  StudentQuestionFlagPageResponse,
  StudentWrongQuestionsSummary,
  TeacherAccountSummary,
  TeacherAnalyticsLessonsResponse,
  TeacherAnalyticsOverviewResponse,
  TeacherAnalyticsStudentDetailResponse,
  TeacherAnalyticsStudentsResponse,
  TeacherDashboardSummary,
  Topic,
  TopicSetupInput,
  TopicWithStats,
  UpsertBookmarkInput,
  UpsertBookmarkResult,
  WrongQuestionFilter,
  WrongQuestionStatItem,
  WrongQuestionsCourseSummary,
} from '../../types/domain';
import {
  classifyStudentStatusBucket,
  computeRatePercent,
  computeWeightedAccuracy,
  roundPercent1,
} from '../../../shared/domain/analytics';
import {
  buildBookmarkedReviewBlueprint,
  buildBookmarkedReviewSyntheticTopicId,
  evaluateImmediateFeedbackResponse,
  extractBookmarkedReviewCourseId,
  isBookmarkedReviewTopicId,
  normalizeAndValidateBookmarkNote,
  resolveEffectiveImmediateFeedback,
} from '../../../shared/domain/bookmarks';
import {
  buildWrongReviewBlueprint,
  buildWrongReviewSyntheticTopicId,
  computeUpdatedQuestionStat,
  isQuestionNeedReview,
  isWrongQuestionMastered,
  isWrongReviewTopicId,
  sortWrongQuestionCandidates,
  WRONG_REVIEW_TOPIC_PREFIX,
} from '../../../shared/domain/wrongReview';
import {
  normalizeEscapedNewlines,
  parseCsvMatrix,
  parseSemicolonTags,
} from '../../utils/csvParser';
import {
  normalizeStudentClassCode,
  resolveVietnameseNameParts,
  validateAndParseLessonLines,
  validateAndParseStudentMemberLines,
  validateAndParseStudentRoster4Col,
} from '../../utils/lessonParser';
import {
  hasDuplicateEmail,
  isValidEmail,
  normalizeEmail,
  parseBulkEmails,
} from '../../utils/email';
import {
  DEFAULT_QUIZ_CONFIG,
  evaluateThreeLevelTopicAccess,
  generateAttemptBlueprint,
  generateCourseExamBlueprint,
  resolveFeasibleQuizConfig,
  toStudentQuestionPayload,
} from '../../utils/quiz';
import {
  applyAttemptResultReviewPolicy,
  applyResponseRevision,
  gradeAttempt,
} from '../../utils/scoring';
import type { IAuthService } from '../interfaces/authService';
import type {
  BulkAddAllowlistResult,
  IDataService,
  QuestionListFilter,
} from '../interfaces/dataService';
import { ApiClientError } from '../production/apiClient';
import type { MockDemoStore } from './mockStore';

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

interface TopicLookup {
  course: Course;
  chapterTitle: string;
  lessonTitle: string;
  topic: Topic;
}

export class MockDataService implements IDataService {
  private readonly store: MockDemoStore;
  private readonly authService: IAuthService;
  private readonly rng: () => number;
  private demoClasses: ManagedClass[];
  private demoCourses: Course[];
  private demoQuestions: ManagedQuestion[];
  private demoStudentClasses: StudentClass[] = [];
  private demoStudentMembers: StudentClassMember[] = [];
  private demoCourseLessons: CourseLesson[] = [];
  private demoSections: CourseSection[] = [];
  private demoSectionEnrollments: SectionEnrollment[] = [];
  private demoSectionTeachers = new Map<string, SectionTeacherAssignment[]>();
  private demoCourseBankPermissions = new Map<string, CourseBankPermissionAssignment[]>();
  private demoQuestionFlags: QuestionFlagRecord[] = [];
  private demoAuditLogs: AuditLogRecord[] = [];
  private demoProfileChangeRequests: ProfileChangeRequest[] = [];
  private demoCourseLockedTopicIds: Record<string, string[]> = {};
  private demoSyntheticExamTopics = new Map<string, TopicLookup>();
  private demoUserQuestionStats = new Map<
    string,
    {
      userId: string;
      questionId: string;
      courseId: string;
      topicId: string;
      seenCount: number;
      correctCount: number;
      wrongCount: number;
      consecutiveCorrect: number;
      lastIsCorrect: boolean;
      lastAnsweredAt: string;
    }
  >();
  private demoUserQuestionBookmarks = new Map<
    string,
    {
      userId: string;
      questionId: string;
      courseId: string;
      topicId: string;
      note: string;
      createdAt: string;
      updatedAt: string;
    }
  >();

  constructor(
    store: MockDemoStore,
    authService: IAuthService,
    rng: () => number = Math.random
  ) {
    this.store = store;
    this.authService = authService;
    this.rng = rng;
    this.demoClasses = this.buildInitialDemoClasses();
    this.demoCourses = JSON.parse(JSON.stringify(SEED_COURSES)) as Course[];
    this.demoQuestions = this.buildInitialDemoQuestions();
    this.initDemoHierarchy();
  }

  private initDemoHierarchy(): void {
    const nowIso = '2026-09-01T00:00:00.000Z';
    this.demoStudentClasses = this.demoClasses.map((cls) => ({
      id: `sc-${cls.id}`,
      code: cls.code,
      name: cls.name,
      declaredSize: 30,
      accountCount: 0,
      linkedClassId: cls.id,
      createdBy: 'al-teacher-01',
      createdAt: nowIso,
      updatedAt: nowIso,
    }));
    this.demoStudentMembers = this.store
      .getAllowlist()
      .filter((e: AllowlistEntry) => e.role === 'student')
      .map((e: AllowlistEntry, idx: number) => {
        const parts = resolveVietnameseNameParts({
          lastName: e.lastName,
          firstName: e.firstName,
          fullName: e.displayName,
        });
        return {
          id: `scm-demo-${idx + 1}`,
          studentClassId: `sc-${e.classId}`,
          studentCode: e.studentCode || `SV${String(idx + 1).padStart(3, '0')}`,
          lastName: parts.lastName,
          firstName: parts.firstName,
          fullName: parts.fullName || e.displayName,
          email: e.email.toLowerCase(),
          status: e.status === 'blocked' ? 'blocked' : e.status === 'pending' ? 'pending' : 'active',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      });
    this.demoProfileChangeRequests = [];
    const sampleStudent = this.demoStudentMembers[0];
    if (sampleStudent) {
      const cls = this.demoClasses.find(
        (c) => `sc-${c.id}` === sampleStudent.studentClassId,
      );
      this.demoProfileChangeRequests = [
        {
          id: 'pcr-demo-01',
          userId: 'usr-student-01',
          userEmail: sampleStudent.email,
          currentFullName: sampleStudent.fullName,
          currentStudentCode: sampleStudent.studentCode,
          currentClassId: cls?.id ?? null,
          currentClassCode: cls?.code ?? null,
          currentClassName: cls?.name ?? null,
          requestedFullName: `${sampleStudent.fullName} (Đính chính dấu)`,
          requestedStudentCode: null,
          requestedClassId: null,
          requestedClassCode: null,
          requestedClassName: null,
          reason: 'Cập nhật lại họ tên đúng theo thẻ sinh viên.',
          status: 'pending',
          reviewNote: null,
          reviewedByEmail: null,
          createdAt: new Date(Date.now() - 3600_000).toISOString(),
          reviewedAt: null,
        },
      ];
    }
    this.demoCourseLessons = [];
    for (const c of this.demoCourses) {
      let order = 1;
      for (const ch of c.chapters) {
        for (const les of ch.lessons) {
          for (const t of les.topics) {
            const lessonCode = `B${String(order).padStart(2, '0')}`;
            this.demoCourseLessons.push({
              id: `cl-${t.id}`,
              courseId: c.id,
              lessonCode,
              lessonName: t.title,
              sortOrder: order,
              backingTopicId: t.id,
              questionCount: this.demoQuestions.filter((q) => q.topicId === t.id).length,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
            order += 1;
          }
        }
      }
      c.plannedLessonCount = order - 1;
    }
    this.demoSections = [];
    this.demoSectionEnrollments = [];
    this.demoSectionTeachers.clear();
    this.demoCourseBankPermissions.clear();
    const demoTeacherEntry = this.store
      .getAllowlist()
      .find((e) => e.role === 'teacher' && e.status === 'active');

    this.demoCourses.forEach((c, courseIdx) => {
      const secId = `sec-${c.id}`;
      const secCode = `LHP-${c.code}-01`;
      this.demoSections.push({
        id: secId,
        code: secCode,
        name: `${c.title} — Nhóm 01`,
        courseId: c.id,
        courseCode: c.code,
        courseTitle: c.title,
        declaredSize: 30,
        accountCount: 0,
        status: 'active',
        unlockedTopicIds: null,
        createdBy: 'al-owner-01',
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      // Assign Demo Teacher to the first 2 sections (leave 3rd unassigned if >= 3 courses so Owner sees unassigned KPI)
      if (demoTeacherEntry && (this.demoCourses.length < 3 || courseIdx < 2)) {
        this.demoSectionTeachers.set(secId, [
          {
            teacherUserId: demoTeacherEntry.id,
            email: demoTeacherEntry.email,
            displayName: demoTeacherEntry.displayName,
            sectionRole: courseIdx === 0 ? 'lead' : 'assistant',
            expiresAt: null,
            assignedAt: nowIso,
          },
        ]);
      }

      // Grant Demo Teacher 'reviewer' bank permission on first course only (second course stays section-only read-only + flag)
      if (demoTeacherEntry && courseIdx === 0) {
        this.demoCourseBankPermissions.set(c.id, [
          {
            courseId: c.id,
            teacherUserId: demoTeacherEntry.id,
            email: demoTeacherEntry.email,
            displayName: demoTeacherEntry.displayName,
            permissionRole: 'reviewer',
            expiresAt: null,
            assignedAt: nowIso,
            updatedAt: nowIso,
          },
        ]);
      }

      const allowedScIds = new Set(c.allowedClassIds.map((id) => `sc-${id}`));
      for (const m of this.demoStudentMembers) {
        if (m.status === 'active' && allowedScIds.has(m.studentClassId)) {
          this.demoSectionEnrollments.push({
            id: `se-${secId}-${m.id}`,
            sectionId: secId,
            studentMemberId: m.id,
            email: m.email,
            studentCode: m.studentCode,
            lastName: m.lastName,
            firstName: m.firstName,
            fullName: m.fullName,
            status: 'active',
            unlockedTopicIds: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }
      }
    });

    const firstQ = this.demoQuestions[0];
    const secondQ = this.demoQuestions[1];
    const thirdQ = this.demoQuestions[2];
    this.demoQuestionFlags = [];
    if (firstQ) {
      const lookup = this.findTopicLookup(firstQ.topicId);
      const lessonMeta = this.demoCourseLessons.find(
        (l) => l.backingTopicId === firstQ.topicId,
      );
      this.demoQuestionFlags.push({
        id: 'qf-demo-01',
        questionId: firstQ.id,
        courseId: lookup?.course.id ?? this.demoCourses[0]?.id ?? 'course-research',
        courseCode: lookup?.course.code ?? this.demoCourses[0]?.code ?? undefined,
        courseTitle: lookup?.course.title ?? this.demoCourses[0]?.title ?? undefined,
        lessonCode: lessonMeta?.lessonCode ?? null,
        topicId: firstQ.topicId,
        topicTitle: lookup?.topic.title ?? undefined,
        sectionId: null,
        reportedByUserId: 'al-sv-01',
        reporterEmail: 'sv01@example.test',
        reporterName: 'Nguyễn Thảo Linh',
        reporterRole: 'student',
        reasonCode: 'wrong_answer',
        note: 'Nhờ giảng viên kiểm tra lại đáp án chuẩn theo giáo trình mới 2026.',
        status: 'open',
        resolvedByUserId: null,
        resolvedByEmail: null,
        resolvedByName: null,
        resolutionNote: null,
        createdAt: '2026-12-06T09:15:00.000Z',
        resolvedAt: null,
        questionStemPreview: firstQ.stem.slice(0, 180),
        questionExternalCode: firstQ.externalCode ?? null,
      });
    }
    if (secondQ) {
      const lookup = this.findTopicLookup(secondQ.topicId);
      const lessonMeta = this.demoCourseLessons.find(
        (l) => l.backingTopicId === secondQ.topicId,
      );
      this.demoQuestionFlags.push({
        id: 'qf-demo-02',
        questionId: secondQ.id,
        courseId: lookup?.course.id ?? this.demoCourses[0]?.id ?? 'course-research',
        courseCode: lookup?.course.code ?? this.demoCourses[0]?.code ?? undefined,
        courseTitle: lookup?.course.title ?? this.demoCourses[0]?.title ?? undefined,
        lessonCode: lessonMeta?.lessonCode ?? null,
        topicId: secondQ.topicId,
        topicTitle: lookup?.topic.title ?? undefined,
        sectionId: null,
        reportedByUserId: 'al-teacher-01',
        reporterEmail: 'teacher@example.test',
        reporterName: 'TS. Trần Minh Quân',
        reporterRole: 'teacher',
        reasonCode: 'typo_formatting',
        note: 'Thiếu dấu phẩy ở phương án C trong phần diễn giải.',
        status: 'open',
        resolvedByUserId: null,
        resolvedByEmail: null,
        resolvedByName: null,
        resolutionNote: null,
        createdAt: '2026-12-07T14:20:00.000Z',
        resolvedAt: null,
        questionStemPreview: secondQ.stem.slice(0, 180),
        questionExternalCode: secondQ.externalCode ?? null,
      });
    }
    if (thirdQ) {
      const lookup = this.findTopicLookup(thirdQ.topicId);
      const lessonMeta = this.demoCourseLessons.find(
        (l) => l.backingTopicId === thirdQ.topicId,
      );
      this.demoQuestionFlags.push({
        id: 'qf-demo-03',
        questionId: thirdQ.id,
        courseId: lookup?.course.id ?? this.demoCourses[0]?.id ?? 'course-research',
        courseCode: lookup?.course.code ?? this.demoCourses[0]?.code ?? undefined,
        courseTitle: lookup?.course.title ?? this.demoCourses[0]?.title ?? undefined,
        lessonCode: lessonMeta?.lessonCode ?? null,
        topicId: thirdQ.topicId,
        topicTitle: lookup?.topic.title ?? undefined,
        sectionId: null,
        reportedByUserId: 'al-sv-01',
        reporterEmail: 'sv01@example.test',
        reporterName: 'Nguyễn Thảo Linh',
        reporterRole: 'student',
        reasonCode: 'ambiguous_stem',
        note: 'Câu dẫn chưa ghi rõ bối cảnh nghiên cứu cắt ngang hay bệnh chứng.',
        status: 'resolved',
        resolvedByUserId: 'al-teacher-01',
        resolvedByEmail: 'teacher@example.test',
        resolvedByName: 'TS. Trần Minh Quân',
        resolutionNote: 'Cảm ơn em đã góp ý. Giảng viên đã bổ sung rõ bối cảnh thiết kế nghiên cứu trong câu dẫn và cập nhật giải thích.',
        createdAt: '2026-12-04T08:10:00.000Z',
        resolvedAt: '2026-12-05T15:30:00.000Z',
        questionStemPreview: thirdQ.stem.slice(0, 180),
        questionExternalCode: thirdQ.externalCode ?? null,
      });
    }

    this.demoUserQuestionStats.clear();
    const demoSeedWrongDefs: Array<{
      index: number;
      seenCount: number;
      correctCount: number;
      wrongCount: number;
      consecutiveCorrect: number;
      lastIsCorrect: boolean;
      lastAnsweredAt: string;
    }> = [
      {
        index: 0,
        seenCount: 3,
        correctCount: 0,
        wrongCount: 3,
        consecutiveCorrect: 0,
        lastIsCorrect: false,
        lastAnsweredAt: '2026-12-08T09:15:00.000Z',
      },
      {
        index: 1,
        seenCount: 2,
        correctCount: 0,
        wrongCount: 2,
        consecutiveCorrect: 0,
        lastIsCorrect: false,
        lastAnsweredAt: '2026-12-08T08:40:00.000Z',
      },
      {
        index: 4,
        seenCount: 2,
        correctCount: 1,
        wrongCount: 1,
        consecutiveCorrect: 1,
        lastIsCorrect: true,
        lastAnsweredAt: '2026-12-07T16:10:00.000Z',
      },
      {
        index: 12,
        seenCount: 2,
        correctCount: 0,
        wrongCount: 2,
        consecutiveCorrect: 0,
        lastIsCorrect: false,
        lastAnsweredAt: '2026-12-07T14:20:00.000Z',
      },
      {
        index: 2,
        seenCount: 3,
        correctCount: 2,
        wrongCount: 1,
        consecutiveCorrect: 2,
        lastIsCorrect: true,
        lastAnsweredAt: '2026-12-06T11:00:00.000Z',
      },
    ];
    for (const def of demoSeedWrongDefs) {
      const q = this.demoQuestions[def.index];
      if (!q) continue;
      const lookup = this.findTopicLookup(q.topicId);
      const cid = lookup?.course.id ?? q.courseId ?? this.demoCourses[0]?.id ?? 'course-research';
      this.demoUserQuestionStats.set(`al-sv-01::${q.id}`, {
        userId: 'al-sv-01',
        questionId: q.id,
        courseId: cid,
        topicId: q.topicId,
        seenCount: def.seenCount,
        correctCount: def.correctCount,
        wrongCount: def.wrongCount,
        consecutiveCorrect: def.consecutiveCorrect,
        lastIsCorrect: def.lastIsCorrect,
        lastAnsweredAt: def.lastAnsweredAt,
      });
    }

    this.demoUserQuestionBookmarks.clear();
    const demoSeedBookmarkDefs: Array<{
      index: number;
      note: string;
      createdAt: string;
    }> = [
      {
        index: 0,
        note: 'Cần nhớ kỹ tiêu chí phân biệt thiết kế nghiên cứu cắt ngang và bệnh chứng.',
        createdAt: '2026-12-08T09:20:00.000Z',
      },
      {
        index: 3,
        note: 'Hay nhầm giữa sai số hệ thống và yếu tố gây nhiễu.',
        createdAt: '2026-12-07T15:10:00.000Z',
      },
      {
        index: 12,
        note: 'Ôn lại trước buổi kiểm tra cuối kỳ.',
        createdAt: '2026-12-06T19:45:00.000Z',
      },
    ];
    for (const def of demoSeedBookmarkDefs) {
      const q = this.demoQuestions[def.index];
      if (!q) continue;
      const lookup = this.findTopicLookup(q.topicId);
      const cid =
        lookup?.course.id ?? q.courseId ?? this.demoCourses[0]?.id ?? 'course-research';
      this.demoUserQuestionBookmarks.set(`al-sv-01::${q.id}`, {
        userId: 'al-sv-01',
        questionId: q.id,
        courseId: cid,
        topicId: q.topicId,
        note: def.note,
        createdAt: def.createdAt,
        updatedAt: def.createdAt,
      });
    }

    this.demoAuditLogs = [
      {
        id: 'audit-demo-05',
        actorUserId: 'al-teacher-01',
        actorEmail: 'teacher@example.test',
        action: 'question.flag.created',
        targetType: 'question',
        targetId: secondQ?.id ?? 'q-demo',
        metadata: { flagId: 'qf-demo-02', reasonCode: 'typo_formatting', reporterRole: 'teacher' },
        createdAt: '2026-12-07T14:20:00.000Z',
      },
      {
        id: 'audit-demo-04',
        actorUserId: 'al-owner-01',
        actorEmail: 'owner@example.test',
        action: 'course.bank_permissions.updated',
        targetType: 'class',
        targetId: this.demoCourses[0]?.id ?? 'course-01',
        metadata: { entityType: 'course_bank_permissions', count: 1 },
        createdAt: '2026-12-05T10:30:00.000Z',
      },
      {
        id: 'audit-demo-03',
        actorUserId: 'al-owner-01',
        actorEmail: 'owner@example.test',
        action: 'section.teachers.updated',
        targetType: 'class',
        targetId: this.demoSections[0]?.id ?? 'sec-01',
        metadata: { entityType: 'course_section', teacherCount: 1 },
        createdAt: '2026-12-04T08:45:00.000Z',
      },
      {
        id: 'audit-demo-02',
        actorUserId: 'al-owner-01',
        actorEmail: 'owner@example.test',
        action: 'allowlist.approved',
        targetType: 'access_request',
        targetId: 'req-seed-01',
        metadata: { email: 'sv01@example.test', classId: 'cls-yk24a' },
        createdAt: '2026-12-02T11:10:00.000Z',
      },
      {
        id: 'audit-demo-01',
        actorUserId: 'al-owner-01',
        actorEmail: 'owner@example.test',
        action: 'system.owner_bootstrapped',
        targetType: 'system',
        targetId: 'al-owner-01',
        metadata: { mode: 'demo' },
        createdAt: '2026-09-01T07:30:00.000Z',
      },
    ];

    this.demoCourseLockedTopicIds = {};
    this.demoSyntheticExamTopics.clear();
  }

  private buildInitialDemoClasses(): ManagedClass[] {
    const nowIso = '2026-09-01T00:00:00.000Z';
    return SEED_CLASSES.map((cls) => ({
      ...cls,
      ownerTeacherId: 'al-teacher-01',
      ownerTeacherEmail: 'teacher@example.test',
      isArchived: false,
      createdAt: nowIso,
    }));
  }

  private buildInitialDemoQuestions(): ManagedQuestion[] {
    const nowIso = '2026-09-01T00:00:00.000Z';
    return (JSON.parse(JSON.stringify(SEED_QUESTIONS)) as Question[]).map(
      (q) => ({
        ...q,
        status: 'published' as QuestionStatus,
        version: 1,
        externalCode: q.externalCode ?? q.id.toUpperCase(),
        ...(q.tags && q.tags.length > 0 ? { tags: q.tags } : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      })
    );
  }

  private async requireActiveUser(): Promise<AppUser> {
    const session = await this.authService.getCurrentSession();
    if (!session || !session.user) {
      throw new Error('Bạn chưa đăng nhập hoặc tài khoản chưa được cấp quyền.');
    }
    if (session.user.accessStatus !== 'active') {
      throw new Error(
        session.user.accessStatus === 'blocked'
          ? 'Tài khoản của bạn đang bị khóa quyền truy cập.'
          : 'Tài khoản của bạn đang chờ giảng viên phê duyệt.'
      );
    }
    return session.user;
  }

  private async requireTeacher(): Promise<AppUser> {
    const user = await this.requireActiveUser();
    if (user.role !== 'teacher' && user.role !== 'owner') {
      throw new Error('Chỉ giảng viên mới có quyền thực hiện thao tác này.');
    }
    return user;
  }

  private requireValidClassId(classId: string): DemoClass {
    const found = this.demoClasses.find(
      (cls) => cls.id === classId && !cls.isArchived
    );
    if (!found) {
      throw new Error(`Mã lớp "${classId}" không tồn tại trong hệ thống.`);
    }
    return found;
  }

  private getAllTopicLookups(): TopicLookup[] {
    const list: TopicLookup[] = [];
    for (const course of this.demoCourses) {
      for (const chapter of course.chapters) {
        for (const lesson of chapter.lessons) {
          for (const topic of lesson.topics) {
            list.push({
              course,
              chapterTitle: chapter.title,
              lessonTitle: lesson.title,
              topic,
            });
          }
        }
      }
    }
    return list;
  }

  private buildSyntheticWrongReviewLookup(topicId: string): TopicLookup | undefined {
    if (!isWrongReviewTopicId(topicId)) {
      return undefined;
    }
    const suffix = topicId.slice(WRONG_REVIEW_TOPIC_PREFIX.length);
    const matchedCourse =
      suffix !== 'all'
        ? this.demoCourses.find((c) => c.id === suffix)
        : undefined;
    const baseCourse = matchedCourse ?? this.demoCourses[0];
    if (!baseCourse) return undefined;
    const title = matchedCourse
      ? `Ôn tập câu hay sai · ${matchedCourse.title}`
      : 'Ôn tập câu hay sai · Tất cả học phần';
    return {
      course: matchedCourse
        ? matchedCourse
        : {
            ...baseCourse,
            id: 'all',
            code: 'ALL',
            title: 'Tổng hợp học phần',
          },
      chapterTitle: 'Ôn tập chuyên sâu',
      lessonTitle: 'Luyện lại các câu đã làm sai',
      topic: {
        id: topicId,
        courseId: matchedCourse?.id ?? baseCourse.id,
        chapterId: baseCourse.chapters[0]?.id ?? `ch-${baseCourse.id}`,
        lessonId: baseCourse.chapters[0]?.lessons[0]?.id ?? `les-${baseCourse.id}`,
        title,
        description:
          'Luyện tập lại các câu hỏi bạn từng trả lời sai hoặc bỏ trống để củng cố kiến thức.',
        estimatedMinutes: 15,
        defaultQuestionCount: 15,
        defaultPassThresholdPercent: 80,
        defaultRatios: DEFAULT_QUIZ_CONFIG.ratios,
      },
    };
  }

  private buildSyntheticBookmarkedReviewLookup(
    topicId: string,
  ): TopicLookup | undefined {
    const courseId = extractBookmarkedReviewCourseId(topicId);
    if (!courseId) {
      return undefined;
    }
    const matchedCourse = this.demoCourses.find((c) => c.id === courseId);
    if (!matchedCourse) {
      return undefined;
    }
    return {
      course: matchedCourse,
      chapterTitle: 'Sổ tay lưu câu hỏi',
      lessonTitle: 'Ôn tập câu đã lưu',
      topic: {
        id: topicId,
        courseId: matchedCourse.id,
        chapterId: matchedCourse.chapters[0]?.id ?? `ch-${matchedCourse.id}`,
        lessonId:
          matchedCourse.chapters[0]?.lessons[0]?.id ?? `les-${matchedCourse.id}`,
        title: `Ôn tập câu đã lưu · ${matchedCourse.title}`,
        description: `Ôn tập lại các câu hỏi bạn đã lưu trong học phần ${matchedCourse.title}.`,
        estimatedMinutes: 15,
        defaultQuestionCount: 20,
        defaultPassThresholdPercent: 80,
        defaultRatios: DEFAULT_QUIZ_CONFIG.ratios,
      },
    };
  }

  private findTopicLookup(topicId: string): TopicLookup | undefined {
    const synthetic = this.demoSyntheticExamTopics.get(topicId);
    if (synthetic) {
      return synthetic;
    }
    if (isWrongReviewTopicId(topicId)) {
      const rebuilt = this.buildSyntheticWrongReviewLookup(topicId);
      if (rebuilt) {
        this.demoSyntheticExamTopics.set(topicId, rebuilt);
        return rebuilt;
      }
    }
    if (isBookmarkedReviewTopicId(topicId)) {
      const rebuilt = this.buildSyntheticBookmarkedReviewLookup(topicId);
      if (rebuilt) {
        this.demoSyntheticExamTopics.set(topicId, rebuilt);
        return rebuilt;
      }
    }
    return this.getAllTopicLookups().find((item) => item.topic.id === topicId);
  }

  private resolveTopicAccessForUser(
    user: AppUser,
    course: Course,
    topicId: string,
  ): { isLocked: boolean; lockReason?: string; lessonCode?: string } {
    const cl = this.demoCourseLessons.find(
      (l) => l.courseId === course.id && l.backingTopicId === topicId,
    );
    const lessonCode = cl?.lessonCode;
    const courseLocked = this.demoCourseLockedTopicIds[course.id] ?? [];
    const isCourseLocked = courseLocked.includes(topicId) || Boolean(cl?.isLocked);
    const isStaff = user.role === 'teacher' || user.role === 'owner';

    const activeCourseSections = this.demoSections.filter(
      (s) => s.courseId === course.id && s.status === 'active',
    );
    const userEnrollments = this.demoSectionEnrollments.filter(
      (e) =>
        activeCourseSections.some((s) => s.id === e.sectionId) &&
        normalizeEmail(e.email) === normalizeEmail(user.email) &&
        e.status === 'active',
    );

    const evaluation = evaluateThreeLevelTopicAccess({
      topicId,
      isCourseLocked,
      isStaff,
      hasActiveSections: activeCourseSections.length > 0,
      enrollments: userEnrollments.map((enr) => {
        const sec = activeCourseSections.find((s) => s.id === enr.sectionId);
        return {
          sectionUnlockedTopicIds: Array.isArray(sec?.unlockedTopicIds)
            ? sec.unlockedTopicIds
            : null,
          enrollmentUnlockedTopicIds: Array.isArray(enr.unlockedTopicIds)
            ? enr.unlockedTopicIds
            : null,
        };
      }),
    });

    return {
      isLocked: evaluation.isLocked,
      ...(evaluation.lockReason ? { lockReason: evaluation.lockReason } : {}),
      ...(lessonCode ? { lessonCode } : {}),
    };
  }

  private assertDemoAttemptEntitlement(
    user: AppUser,
    attempt: Attempt,
    lookup: TopicLookup,
  ): void {
    const accessibleCourseIds = new Set(
      this.getAccessibleCoursesForUser(user).map((c) => c.id),
    );
    if (isWrongReviewTopicId(attempt.topicId)) {
      if (lookup.course.id !== 'all' && !accessibleCourseIds.has(lookup.course.id)) {
        throw new Error('Bạn không còn quyền truy cập khóa học của bài làm này.');
      }
      if (accessibleCourseIds.size === 0) {
        throw new Error('Bạn chưa có quyền truy cập học phần nào.');
      }
      return;
    }
    if (isBookmarkedReviewTopicId(attempt.topicId)) {
      if (!accessibleCourseIds.has(lookup.course.id)) {
        throw new Error('Bạn không còn quyền truy cập khóa học của bài làm này.');
      }
      return;
    }
    if (!accessibleCourseIds.has(lookup.course.id)) {
      throw new Error('Bạn không còn quyền truy cập khóa học của bài làm này.');
    }
    const mode = attempt.mode === 'exam' ? 'exam' : 'practice';
    if (mode === 'practice') {
      const access = this.resolveTopicAccessForUser(
        user,
        lookup.course,
        attempt.topicId,
      );
      if (access.isLocked) {
        throw new Error(
          access.lockReason ?? 'Bài học này đã bị khóa quyền truy cập.',
        );
      }
    }
  }

  private getQuestionsForTopic(topicId: string): Question[] {
    return this.demoQuestions.filter(
      (q) => q.topicId === topicId && q.status === 'published'
    );
  }

  private buildTopicWithStats(
    lookup: TopicLookup,
    userId: string
  ): TopicWithStats {
    const questions = this.getQuestionsForTopic(lookup.topic.id);
    const easy = questions.filter((q) => q.difficulty === 'easy').length;
    const medium = questions.filter((q) => q.difficulty === 'medium').length;
    const hard = questions.filter((q) => q.difficulty === 'hard').length;

    const attempts = this.store
      .getAttempts()
      .filter((a) => a.userId === userId && a.topicId === lookup.topic.id);
    const results = this.store
      .getHistoryResults()
      .filter((r) => r.userId === userId && r.topicId === lookup.topic.id);

    const inProgress = attempts
      .filter((a) => a.status === 'in_progress')
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

    const bestScorePercent =
      results.length > 0
        ? Math.max(...results.map((r) => r.scorePercent))
        : null;

    return {
      ...lookup.topic,
      courseTitle: lookup.course.title,
      chapterTitle: lookup.chapterTitle,
      lessonTitle: lookup.lessonTitle,
      questionCounts: {
        total: questions.length,
        easy,
        medium,
        hard,
      },
      completedAttemptsCount: results.length,
      bestScorePercent,
      inProgressAttemptId: inProgress?.id ?? null,
      isStudied: results.length > 0 || Boolean(inProgress),
    };
  }

  private getAccessibleCoursesForUser(user: AppUser): Course[] {
    if (user.role === 'teacher' || user.role === 'owner') {
      return this.demoCourses;
    }
    const enrolledCourseIds = new Set(
      this.demoSectionEnrollments
        .filter(
          (e) =>
            normalizeEmail(e.email) === normalizeEmail(user.email) &&
            e.status === 'active',
        )
        .map((e) => this.demoSections.find((s) => s.id === e.sectionId))
        .filter((s): s is CourseSection => Boolean(s && s.status === 'active'))
        .map((s) => s.courseId),
    );
    return this.demoCourses.filter(
      (course) =>
        course.allowedClassIds.some((cid) => user.classIds.includes(cid)) ||
        enrolledCourseIds.has(course.id),
    );
  }

  private buildActivePayload(
    attempt: Attempt,
    lookup: TopicLookup
  ): ActiveAttemptPayload {
    const effectiveMode = attempt.mode === 'exam' ? 'exam' : 'practice';
    const effectiveImmediateFeedback = resolveEffectiveImmediateFeedback(
      effectiveMode,
      attempt.config.immediateFeedback,
    );
    const questionMap = new Map(this.demoQuestions.map((q) => [q.id, q]));
    const questions = attempt.questionIds
      .map((qid) => {
        const question = questionMap.get(qid);
        if (!question) {
          return null;
        }
        return toStudentQuestionPayload(question, attempt.optionOrders[qid]);
      })
      .filter((q): q is NonNullable<typeof q> => q !== null);

    const responseRecords = this.store
      .getResponses()
      .filter((r) => r.attemptId === attempt.id);
    const responses: Record<string, AttemptResponse> = {};
    const feedbackByQuestionId: Record<string, ImmediateAnswerFeedback> = {};

    for (const resp of responseRecords) {
      let feedback: ImmediateAnswerFeedback | undefined;
      if (effectiveImmediateFeedback && resp.selectedOptionId !== null) {
        const question = questionMap.get(resp.questionId);
        if (question) {
          const decision = evaluateImmediateFeedbackResponse({
            mode: effectiveMode,
            immediateFeedback: effectiveImmediateFeedback,
            existingSelectedOptionId: null,
            incomingSelectedOptionId: resp.selectedOptionId,
            correctOptionId: question.correctOptionId,
            explanation: question.explanation,
          });
          feedback = decision.feedback;
          if (feedback) {
            feedbackByQuestionId[resp.questionId] = feedback;
          }
        }
      }
      responses[resp.questionId] = feedback
        ? { ...resp, feedback }
        : {
            attemptId: resp.attemptId,
            questionId: resp.questionId,
            selectedOptionId: resp.selectedOptionId,
            revision: resp.revision,
            savedAt: resp.savedAt,
          };
    }

    const sanitizedAttempt: Attempt = {
      ...attempt,
      mode: effectiveMode,
      config: {
        ...attempt.config,
        immediateFeedback: effectiveImmediateFeedback,
      },
    };

    return {
      attempt: sanitizedAttempt,
      topic: lookup.topic,
      courseTitle: lookup.course.title,
      questions,
      responses,
      ...(effectiveImmediateFeedback ? { feedbackByQuestionId } : {}),
    };
  }

  private buildHistoryRowsForUser(userId: string): AttemptHistoryRow[] {
    const attempts = this.store
      .getAttempts()
      .filter((a) => a.userId === userId);
    const responses = this.store.getResponses();
    const results = this.store.getHistoryResults();
    const resultByAttemptId = new Map(results.map((r) => [r.attemptId, r]));

    return attempts
      .map((attempt): AttemptHistoryRow => {
        const lookup = this.findTopicLookup(attempt.topicId);
        const result = resultByAttemptId.get(attempt.id);
        const answeredCount = responses.filter(
          (r) => r.attemptId === attempt.id && r.selectedOptionId !== null
        ).length;

        return {
          attemptId: attempt.id,
          userId: attempt.userId,
          topicId: attempt.topicId,
          topicTitle: lookup?.topic.title ?? 'Chủ đề không xác định',
          courseTitle: lookup?.course.title ?? 'Khóa học',
          mode:
            attempt.mode === 'exam' || attempt.topicId.startsWith('topic-course-exam-')
              ? 'exam'
              : 'practice',
          status: attempt.status,
          totalQuestions: attempt.questionIds.length,
          answeredCount,
          correctCount: result ? result.correctCount : null,
          scorePercent: result ? result.scorePercent : null,
          passed: result ? result.passed : null,
          startedAt: attempt.startedAt,
          submittedAt: attempt.submittedAt,
        };
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  public async listClasses(): Promise<DemoClass[]> {
    return this.demoClasses
      .filter((cls) => !cls.isArchived)
      .map(({ id, code, name, academicYear, description }) => ({
        id,
        code,
        name,
        academicYear,
        description,
      }));
  }

  public async listCatalog(): Promise<Course[]> {
    const user = await this.requireActiveUser();
    const courses = this.getAccessibleCoursesForUser(user);
    return courses.map((course) => ({
      ...course,
      lockedTopicIds: this.demoCourseLockedTopicIds[course.id] ?? [],
      chapters: course.chapters.map((chapter) => ({
        ...chapter,
        lessons: chapter.lessons.map((lesson) => ({
          ...lesson,
          topics: lesson.topics.map((topic) => {
            const access = this.resolveTopicAccessForUser(user, course, topic.id);
            return {
              ...topic,
              isLocked: access.isLocked,
              ...(access.lockReason ? { lockReason: access.lockReason } : {}),
              ...(access.lessonCode ? { lessonCode: access.lessonCode } : {}),
            };
          }),
        })),
      })),
    }));
  }

  public async listTopics(courseId?: string): Promise<TopicWithStats[]> {
    const user = await this.requireActiveUser();
    const accessibleCourseIds = new Set(
      this.getAccessibleCoursesForUser(user).map((c) => c.id)
    );

    return this.getAllTopicLookups()
      .filter((lookup) => accessibleCourseIds.has(lookup.course.id))
      .filter((lookup) => !courseId || lookup.course.id === courseId)
      .map((lookup) => {
        const stats = this.buildTopicWithStats(lookup, user.id);
        const access = this.resolveTopicAccessForUser(
          user,
          lookup.course,
          lookup.topic.id,
        );
        return {
          ...stats,
          isLocked: access.isLocked,
          ...(access.lockReason ? { lockReason: access.lockReason } : {}),
          ...(access.lessonCode ? { lessonCode: access.lessonCode } : {}),
        };
      });
  }

  public async getTopicById(topicId: string): Promise<TopicWithStats | null> {
    const user = await this.requireActiveUser();
    const lookup = this.findTopicLookup(topicId);
    if (!lookup) {
      return null;
    }
    const accessibleCourseIds = new Set(
      this.getAccessibleCoursesForUser(user).map((c) => c.id)
    );
    if (!accessibleCourseIds.has(lookup.course.id)) {
      throw new Error('Bạn không có quyền truy cập chủ đề này.');
    }
    const stats = this.buildTopicWithStats(lookup, user.id);
    const access = this.resolveTopicAccessForUser(
      user,
      lookup.course,
      lookup.topic.id,
    );
    return {
      ...stats,
      isLocked: access.isLocked,
      ...(access.lockReason ? { lockReason: access.lockReason } : {}),
      ...(access.lessonCode ? { lessonCode: access.lessonCode } : {}),
    };
  }

  public async getStudentDashboard(): Promise<StudentDashboardSummary> {
    const user = await this.requireActiveUser();
    const courses = this.getAccessibleCoursesForUser(user);
    const topics = await this.listTopics();
    const historyRows = this.buildHistoryRowsForUser(user.id);

    const submittedRows = historyRows.filter(
      (row) => row.status === 'submitted' && row.scorePercent !== null
    );
    const inProgressAttempts = historyRows.filter(
      (row) => row.status === 'in_progress'
    );

    const averageScorePercent =
      submittedRows.length > 0
        ? Math.round(
            submittedRows.reduce((sum, row) => sum + (row.scorePercent ?? 0), 0) /
              submittedRows.length
          )
        : null;

    const wrongItems = this.collectAccessibleWrongQuestionStats(user);
    const wrongQuestionsNeedReviewCount = wrongItems.filter((item) =>
      isQuestionNeedReview(item),
    ).length;
    const bookmarkedQuestionsCount = this.collectAccessibleBookmarks(user).length;

    return {
      accessibleCoursesCount: courses.length,
      accessibleTopicsCount: topics.length,
      completedAttemptsCount: submittedRows.length,
      averageScorePercent,
      inProgressAttempts,
      recentAttempts: historyRows.slice(0, 5),
      activeTopics: topics,
      wrongQuestionsNeedReviewCount,
      bookmarkedQuestionsCount,
    };
  }

  private collectAccessibleWrongQuestionStats(
    user: AppUser,
    courseIdFilter?: string,
  ): WrongQuestionStatItem[] {
    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    const accessibleCourseMap = new Map(accessibleCourses.map((c) => [c.id, c]));
    const questionMap = new Map(this.demoQuestions.map((q) => [q.id, q]));
    const items: WrongQuestionStatItem[] = [];

    for (const stat of this.demoUserQuestionStats.values()) {
      if (stat.userId !== user.id || stat.wrongCount <= 0) continue;
      const q = questionMap.get(stat.questionId);
      if (!q || q.status !== 'published') continue;
      const lookup = this.findTopicLookup(q.topicId);
      const cid = lookup?.course.id ?? stat.courseId;
      const course = accessibleCourseMap.get(cid);
      if (!course) continue;
      if (courseIdFilter && cid !== courseIdFilter) continue;
      const access = this.resolveTopicAccessForUser(user, course, q.topicId);
      if (access.isLocked) continue;

      items.push({
        questionId: q.id,
        courseId: course.id,
        courseCode: course.code,
        courseTitle: course.title,
        topicId: q.topicId,
        topicTitle: lookup?.topic.title ?? 'Chủ đề',
        stemPreview: q.stem.slice(0, 200),
        difficulty: q.difficulty,
        seenCount: stat.seenCount,
        correctCount: stat.correctCount,
        wrongCount: stat.wrongCount,
        consecutiveCorrect: stat.consecutiveCorrect,
        lastIsCorrect: stat.lastIsCorrect,
        isMastered: isWrongQuestionMastered(stat),
        lastAnsweredAt: stat.lastAnsweredAt,
      });
    }

    return sortWrongQuestionCandidates(items);
  }

  public async getStudentWrongQuestions(params?: {
    courseId?: string;
    filter?: WrongQuestionFilter;
    limit?: number;
  }): Promise<StudentWrongQuestionsSummary> {
    const user = await this.requireActiveUser();
    const courseIdFilter = params?.courseId?.trim() || undefined;
    const filter: WrongQuestionFilter =
      params?.filter === 'mastered' || params?.filter === 'all'
        ? params.filter
        : 'need_review';
    const limit = Math.min(200, Math.max(1, Math.floor(Number(params?.limit) || 100)));

    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    if (
      courseIdFilter &&
      !accessibleCourses.some((c) => c.id === courseIdFilter)
    ) {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'Bạn chưa có quyền truy cập học phần này.',
      );
    }

    const historyRows = this.buildHistoryRowsForUser(user.id);
    const inProgressByTopic = new Map<string, string>();
    for (const row of historyRows) {
      if (
        row.status === 'in_progress' &&
        row.mode === 'practice' &&
        isWrongReviewTopicId(row.topicId) &&
        !inProgressByTopic.has(row.topicId)
      ) {
        inProgressByTopic.set(row.topicId, row.attemptId);
      }
    }

    const allAccessible = this.collectAccessibleWrongQuestionStats(user);
    const byCourseMap = new Map<string, WrongQuestionsCourseSummary>();
    for (const item of allAccessible) {
      const existing = byCourseMap.get(item.courseId) ?? {
        courseId: item.courseId,
        courseCode: item.courseCode,
        courseTitle: item.courseTitle,
        needReviewCount: 0,
        lastWrongCount: 0,
        masteredCount: 0,
        inProgressAttemptId:
          inProgressByTopic.get(buildWrongReviewSyntheticTopicId(item.courseId)) ??
          null,
      };
      if (item.isMastered) {
        existing.masteredCount += 1;
      } else {
        existing.needReviewCount += 1;
        if (!item.lastIsCorrect) {
          existing.lastWrongCount += 1;
        }
      }
      byCourseMap.set(item.courseId, existing);
    }

    const scopedItems = courseIdFilter
      ? allAccessible.filter((item) => item.courseId === courseIdFilter)
      : allAccessible;
    const totalNeedReviewCount = scopedItems.filter((item) => !item.isMastered).length;
    const masteredCount = scopedItems.filter((item) => item.isMastered).length;
    const lastWrongCount = scopedItems.filter(
      (item) => !item.isMastered && !item.lastIsCorrect,
    ).length;

    const filteredItems =
      filter === 'need_review'
        ? scopedItems.filter((item) => !item.isMastered)
        : filter === 'mastered'
          ? scopedItems.filter((item) => item.isMastered)
          : scopedItems;

    const syntheticTopicId = buildWrongReviewSyntheticTopicId(courseIdFilter);
    const inProgressAttemptId =
      inProgressByTopic.get(syntheticTopicId) ??
      (!courseIdFilter
        ? (historyRows.find(
            (row) =>
              row.status === 'in_progress' &&
              row.mode === 'practice' &&
              isWrongReviewTopicId(row.topicId),
          )?.attemptId ?? null)
        : null);

    return {
      totalNeedReviewCount,
      lastWrongCount,
      masteredCount,
      inProgressAttemptId,
      courses: Array.from(byCourseMap.values()).sort((a, b) =>
        a.courseTitle.localeCompare(b.courseTitle, 'vi', { sensitivity: 'base' }),
      ),
      items: filteredItems.slice(0, limit),
    };
  }

  public async startWrongQuestionsReview(
    input?: StartWrongReviewAttemptInput,
  ): Promise<ActiveAttemptPayload> {
    const user = await this.requireActiveUser();
    const courseIdFilter = input?.courseId?.trim() || undefined;
    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    const matchedCourse = courseIdFilter
      ? accessibleCourses.find((c) => c.id === courseIdFilter)
      : undefined;
    if (courseIdFilter && !matchedCourse) {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'Bạn chưa có quyền truy cập học phần này.',
      );
    }

    const syntheticTopicId = buildWrongReviewSyntheticTopicId(courseIdFilter);
    const syntheticLookup = this.buildSyntheticWrongReviewLookup(syntheticTopicId);
    if (!syntheticLookup) {
      throw new ApiClientError(
        400,
        'NO_ACCESSIBLE_COURSE',
        'Hiện chưa có học phần khả dụng để tạo phiên ôn tập.',
      );
    }
    this.demoSyntheticExamTopics.set(syntheticTopicId, syntheticLookup);

    const existingAttempts = this.store.getAttempts();
    const existingInProgress = existingAttempts
      .filter(
        (a) =>
          a.userId === user.id &&
          a.topicId === syntheticTopicId &&
          a.status === 'in_progress',
      )
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

    if (existingInProgress && !input?.forceNew) {
      return this.buildActivePayload(existingInProgress, syntheticLookup);
    }
    if (existingInProgress && input?.forceNew) {
      await this.discardPracticeAttempt(existingInProgress.id);
    }

    const needReviewItems = this.collectAccessibleWrongQuestionStats(
      user,
      courseIdFilter,
    ).filter((item) => !item.isMastered);

    if (needReviewItems.length === 0) {
      throw new ApiClientError(
        400,
        'NO_WRONG_QUESTIONS',
        'Bạn hiện không còn câu hay sai nào cần ôn tập trong phạm vi đã chọn.',
      );
    }

    const requestedCount =
      input?.questionCount !== undefined
        ? Math.floor(Number(input.questionCount))
        : Math.min(20, needReviewItems.length);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 50) {
      throw new ApiClientError(
        400,
        'INVALID_QUESTION_COUNT',
        'Số câu ôn tập phải là số nguyên từ 1 đến 50.',
      );
    }

    const questionMap = new Map(this.demoQuestions.map((q) => [q.id, q]));
    const candidateQuestions = needReviewItems
      .map((item) => questionMap.get(item.questionId))
      .filter((q): q is ManagedQuestion => Boolean(q));

    const blueprint = buildWrongReviewBlueprint(
      candidateQuestions,
      Math.min(requestedCount, candidateQuestions.length),
      this.rng,
    );

    const selectedQuestions = blueprint.questionIds
      .map((id) => questionMap.get(id))
      .filter((q): q is ManagedQuestion => Boolean(q));
    const totalSelected = selectedQuestions.length;
    const easyPct = Math.round(
      (selectedQuestions.filter((q) => q.difficulty === 'easy').length / totalSelected) * 100,
    );
    const mediumPct = Math.round(
      (selectedQuestions.filter((q) => q.difficulty === 'medium').length / totalSelected) * 100,
    );
    const hardPct = Math.max(0, 100 - easyPct - mediumPct);
    const immediateFeedback = resolveEffectiveImmediateFeedback(
      'practice',
      input?.immediateFeedback,
    );
    const config: QuizConfig = {
      questionCount: totalSelected,
      ratios: {
        easy: easyPct,
        medium: mediumPct,
        hard: hardPct,
      },
      passThresholdPercent: 80,
      immediateFeedback,
      reviewType: 'wrong_review',
    };

    const newAttempt: Attempt = {
      id: createId('att-wrong'),
      userId: user.id,
      topicId: syntheticTopicId,
      mode: 'practice',
      questionIds: blueprint.questionIds,
      optionOrders: blueprint.optionOrders,
      flaggedQuestionIds: [],
      config,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      submittedAt: null,
    };

    this.store.saveAttempts([newAttempt, ...this.store.getAttempts()]);
    return this.buildActivePayload(newAttempt, syntheticLookup);
  }

  private collectAccessibleBookmarks(
    user: AppUser,
    courseIdFilter?: string,
  ): StudentBookmarkItem[] {
    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    const accessibleCourseMap = new Map(accessibleCourses.map((c) => [c.id, c]));
    const questionMap = new Map(this.demoQuestions.map((q) => [q.id, q]));
    const items: StudentBookmarkItem[] = [];

    for (const bm of this.demoUserQuestionBookmarks.values()) {
      if (bm.userId !== user.id) continue;
      const q = questionMap.get(bm.questionId);
      if (!q || q.status !== 'published') continue;
      const lookup = this.findTopicLookup(q.topicId);
      const cid = lookup?.course.id ?? bm.courseId;
      const course = accessibleCourseMap.get(cid);
      if (!course) continue;
      if (courseIdFilter && cid !== courseIdFilter) continue;
      const access = this.resolveTopicAccessForUser(user, course, q.topicId);
      if (access.isLocked) continue;

      items.push({
        questionId: q.id,
        courseId: course.id,
        courseCode: course.code,
        courseTitle: course.title,
        topicId: q.topicId,
        topicTitle: lookup?.topic.title ?? 'Chủ đề',
        difficulty: q.difficulty,
        stemPreview: q.stem.slice(0, 220),
        note: bm.note,
        createdAt: bm.createdAt,
        updatedAt: bm.updatedAt,
      });
    }

    return items.sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) ||
        a.questionId.localeCompare(b.questionId),
    );
  }

  public async listStudentBookmarks(
    courseId?: string,
  ): Promise<StudentBookmarksSummary> {
    const user = await this.requireActiveUser();
    const courseIdFilter = courseId?.trim() || undefined;
    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    if (
      courseIdFilter &&
      !accessibleCourses.some((c) => c.id === courseIdFilter)
    ) {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'Bạn chưa có quyền truy cập học phần này.',
      );
    }

    const allAccessible = this.collectAccessibleBookmarks(user);
    const byCourseMap = new Map<string, StudentBookmarksCourseSummary>();
    for (const item of allAccessible) {
      const existing = byCourseMap.get(item.courseId) ?? {
        courseId: item.courseId,
        courseCode: item.courseCode,
        courseTitle: item.courseTitle,
        count: 0,
      };
      existing.count += 1;
      byCourseMap.set(item.courseId, existing);
    }

    const items = courseIdFilter
      ? allAccessible.filter((item) => item.courseId === courseIdFilter)
      : allAccessible;

    return {
      totalCount: items.length,
      byCourse: Array.from(byCourseMap.values()).sort((a, b) =>
        a.courseTitle.localeCompare(b.courseTitle, 'vi', { sensitivity: 'base' }),
      ),
      items,
    };
  }

  public async upsertStudentBookmark(
    questionId: string,
    input?: UpsertBookmarkInput,
  ): Promise<UpsertBookmarkResult> {
    const user = await this.requireActiveUser();
    const qId = questionId.trim();
    const question = this.demoQuestions.find(
      (q) => q.id === qId && q.status === 'published',
    );
    if (!question) {
      throw new ApiClientError(
        404,
        'NOT_FOUND',
        'Không tìm thấy câu hỏi khả dụng để lưu.',
      );
    }
    const lookup = this.findTopicLookup(question.topicId);
    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    const course = accessibleCourses.find(
      (c) => c.id === (lookup?.course.id ?? question.courseId),
    );
    if (!course) {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'Bạn chưa có quyền truy cập học phần chứa câu hỏi này.',
      );
    }
    const access = this.resolveTopicAccessForUser(user, course, question.topicId);
    if (access.isLocked) {
      throw new ApiClientError(
        403,
        'TOPIC_LOCKED',
        access.lockReason ?? 'Bài học chứa câu hỏi này hiện đang bị khóa.',
      );
    }

    const key = `${user.id}::${question.id}`;
    const existing = this.demoUserQuestionBookmarks.get(key);
    let note = existing?.note ?? '';
    if (input && input.note !== undefined) {
      const normalized = normalizeAndValidateBookmarkNote(input.note);
      if (!normalized.ok) {
        throw new ApiClientError(400, 'VALIDATION_ERROR', normalized.error);
      }
      note = normalized.note;
    }

    const nowIso = new Date().toISOString();
    this.demoUserQuestionBookmarks.set(key, {
      userId: user.id,
      questionId: question.id,
      courseId: course.id,
      topicId: question.topicId,
      note,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });

    return {
      bookmarked: true,
      questionId: question.id,
      note,
      updatedAt: nowIso,
    };
  }

  public async removeStudentBookmark(
    questionId: string,
  ): Promise<RemoveBookmarkResult> {
    const user = await this.requireActiveUser();
    const qId = questionId.trim();
    this.demoUserQuestionBookmarks.delete(`${user.id}::${qId}`);
    return {
      bookmarked: false,
      questionId: qId,
    };
  }

  public async startBookmarkedQuestionsReview(
    input: StartBookmarkedReviewInput,
  ): Promise<ActiveAttemptPayload> {
    const user = await this.requireActiveUser();
    const courseId = String(input.courseId ?? '').trim();
    if (!courseId) {
      throw new ApiClientError(
        400,
        'VALIDATION_ERROR',
        'Vui lòng chọn học phần để ôn tập các câu đã lưu.',
      );
    }
    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    const course = accessibleCourses.find((c) => c.id === courseId);
    if (!course) {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'Bạn chưa có quyền truy cập học phần này.',
      );
    }

    const syntheticTopicId = buildBookmarkedReviewSyntheticTopicId(course.id);
    const syntheticLookup =
      this.buildSyntheticBookmarkedReviewLookup(syntheticTopicId);
    if (!syntheticLookup) {
      throw new ApiClientError(
        404,
        'NOT_FOUND',
        'Không tìm thấy học phần yêu cầu.',
      );
    }
    this.demoSyntheticExamTopics.set(syntheticTopicId, syntheticLookup);

    const existingAttempts = this.store.getAttempts();
    const existingInProgress = existingAttempts
      .filter(
        (a) =>
          a.userId === user.id &&
          a.topicId === syntheticTopicId &&
          a.status === 'in_progress',
      )
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

    if (existingInProgress && !input.forceNew) {
      return this.buildActivePayload(existingInProgress, syntheticLookup);
    }
    if (existingInProgress && input.forceNew) {
      await this.discardPracticeAttempt(existingInProgress.id);
    }

    const bookmarkedItems = this.collectAccessibleBookmarks(user, course.id);
    if (bookmarkedItems.length === 0) {
      throw new ApiClientError(
        409,
        'INSUFFICIENT_QUESTIONS',
        'Bạn chưa lưu câu hỏi nào trong học phần này.',
      );
    }

    const requestedCount =
      input.questionCount !== undefined
        ? Math.floor(Number(input.questionCount))
        : Math.min(20, bookmarkedItems.length);
    if (
      !Number.isInteger(requestedCount) ||
      requestedCount < 1 ||
      requestedCount > 50
    ) {
      throw new ApiClientError(
        400,
        'INVALID_QUESTION_COUNT',
        'Số câu ôn tập phải là số nguyên từ 1 đến 50.',
      );
    }

    const questionMap = new Map(this.demoQuestions.map((q) => [q.id, q]));
    const candidateQuestions = bookmarkedItems
      .map((item) => questionMap.get(item.questionId))
      .filter((q): q is ManagedQuestion => Boolean(q));

    const blueprint = buildBookmarkedReviewBlueprint(
      candidateQuestions,
      Math.min(requestedCount, candidateQuestions.length),
      this.rng,
    );
    const selectedQuestions = blueprint.questionIds
      .map((id) => questionMap.get(id))
      .filter((q): q is ManagedQuestion => Boolean(q));
    const totalSelected = selectedQuestions.length;
    const easyPct = Math.round(
      (selectedQuestions.filter((q) => q.difficulty === 'easy').length /
        totalSelected) *
        100,
    );
    const mediumPct = Math.round(
      (selectedQuestions.filter((q) => q.difficulty === 'medium').length /
        totalSelected) *
        100,
    );
    const hardPct = Math.max(0, 100 - easyPct - mediumPct);
    const immediateFeedback = resolveEffectiveImmediateFeedback(
      'practice',
      input.immediateFeedback,
    );

    const config: QuizConfig = {
      questionCount: totalSelected,
      ratios: {
        easy: easyPct,
        medium: mediumPct,
        hard: hardPct,
      },
      passThresholdPercent: 80,
      immediateFeedback,
      reviewType: 'bookmarked_review',
    };

    const newAttempt: Attempt = {
      id: createId('att-bm'),
      userId: user.id,
      topicId: syntheticTopicId,
      mode: 'practice',
      questionIds: blueprint.questionIds,
      optionOrders: blueprint.optionOrders,
      flaggedQuestionIds: [],
      config,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      submittedAt: null,
    };

    this.store.saveAttempts([newAttempt, ...this.store.getAttempts()]);
    return this.buildActivePayload(newAttempt, syntheticLookup);
  }

  public async startAttempt(
    input: StartAttemptInput
  ): Promise<ActiveAttemptPayload> {
    const user = await this.requireActiveUser();
    const lookup = this.findTopicLookup(input.topicId);
    if (!lookup) {
      throw new Error('Không tìm thấy chủ đề yêu cầu.');
    }

    const accessibleCourseIds = new Set(
      this.getAccessibleCoursesForUser(user).map((c) => c.id)
    );
    if (!accessibleCourseIds.has(lookup.course.id)) {
      throw new Error('Bạn chưa được cấp quyền học chủ đề này.');
    }
    const access = this.resolveTopicAccessForUser(
      user,
      lookup.course,
      lookup.topic.id,
    );
    if (access.isLocked) {
      throw new Error(
        access.lockReason ?? 'Bài học này hiện đang bị khóa quyền truy cập.',
      );
    }

    const existingAttempts = this.store.getAttempts();
    if (!input.forceNew) {
      const existingInProgress = existingAttempts
        .filter(
          (a) =>
            a.userId === user.id &&
            a.topicId === input.topicId &&
            a.status === 'in_progress'
        )
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

      if (existingInProgress) {
        return this.buildActivePayload(existingInProgress, lookup);
      }
    }

    const rawConfig = input.config as Record<string, unknown> | undefined;
    if (rawConfig && rawConfig.passThresholdPercent !== undefined) {
      throw new Error(
        'Ngưỡng đạt do hệ thống quy định theo chủ đề, client không được phép ghi đè passThresholdPercent.',
      );
    }

    const topicQuestions = this.getQuestionsForTopic(input.topicId);
    const availableCounts: Record<Difficulty, number> = {
      easy: 0,
      medium: 0,
      hard: 0,
    };
    for (const q of topicQuestions) {
      availableCounts[q.difficulty] += 1;
    }

    const defaultFeasible = resolveFeasibleQuizConfig({
      availableCounts,
      preferredQuestionCount:
        input.config?.questionCount ??
        lookup.topic.defaultQuestionCount ??
        DEFAULT_QUIZ_CONFIG.questionCount,
      preferredRatios: {
        easy: lookup.topic.defaultRatios?.easy ?? DEFAULT_QUIZ_CONFIG.ratios.easy,
        medium:
          lookup.topic.defaultRatios?.medium ?? DEFAULT_QUIZ_CONFIG.ratios.medium,
        hard: lookup.topic.defaultRatios?.hard ?? DEFAULT_QUIZ_CONFIG.ratios.hard,
      },
    });

    const questionCount =
      input.config?.questionCount ?? defaultFeasible.questionCount;
    const ratios = input.config?.ratios ?? defaultFeasible.ratios;

    if (
      !Number.isInteger(questionCount) ||
      questionCount < 1 ||
      questionCount > 100
    ) {
      throw new Error('Số lượng câu hỏi phải là số nguyên từ 1 đến 100.');
    }
    if (
      !Number.isInteger(ratios.easy) ||
      !Number.isInteger(ratios.medium) ||
      !Number.isInteger(ratios.hard) ||
      ratios.easy < 0 ||
      ratios.medium < 0 ||
      ratios.hard < 0 ||
      ratios.easy + ratios.medium + ratios.hard !== 100
    ) {
      throw new Error(
        'Tỷ lệ độ khó Dễ / Trung bình / Khó phải là số nguyên không âm có tổng bằng 100%.',
      );
    }

    const immediateFeedback = resolveEffectiveImmediateFeedback(
      'practice',
      input.immediateFeedback ?? input.config?.immediateFeedback,
    );
    const config: QuizConfig = {
      questionCount,
      ratios,
      passThresholdPercent:
        lookup.topic.defaultPassThresholdPercent ??
        DEFAULT_QUIZ_CONFIG.passThresholdPercent,
      immediateFeedback,
    };

    const blueprint = generateAttemptBlueprint(topicQuestions, config, this.rng);

    const newAttempt: Attempt = {
      id: createId('att'),
      userId: user.id,
      topicId: input.topicId,
      mode: 'practice',
      questionIds: blueprint.questionIds,
      optionOrders: blueprint.optionOrders,
      flaggedQuestionIds: [],
      config,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      submittedAt: null,
    };

    this.store.saveAttempts([newAttempt, ...existingAttempts]);
    return this.buildActivePayload(newAttempt, lookup);
  }

  public async startCourseExam(
    input: StartCourseExamInput,
  ): Promise<ActiveAttemptPayload> {
    const user = await this.requireActiveUser();
    const courseId = String(input.courseId ?? '').trim();
    if (!courseId) {
      throw new Error('Vui lòng chọn học phần để tạo đề kiểm tra tổng hợp.');
    }
    const requestedQuestionCount = Number(input.questionCount);
    if (requestedQuestionCount !== 20 && requestedQuestionCount !== 30) {
      throw new Error(
        'Đề kiểm tra tổng hợp học phần chỉ hỗ trợ tùy chọn 20 hoặc 30 câu hỏi.',
      );
    }
    const accessibleCourses = this.getAccessibleCoursesForUser(user);
    const course = accessibleCourses.find((c) => c.id === courseId);
    if (!course) {
      throw new Error('Bạn chưa được cấp quyền truy cập học phần này.');
    }

    const courseTopicLookups = this.getAllTopicLookups().filter(
      (item) => item.course.id === courseId,
    );
    const unlockedLookups = courseTopicLookups.filter(
      (item) =>
        !this.resolveTopicAccessForUser(user, course, item.topic.id).isLocked,
    );
    if (unlockedLookups.length === 0) {
      throw new Error(
        'Học phần này hiện chưa có bài học nào được mở khóa cho bạn.',
      );
    }

    const unlockedTopicIds = new Set(unlockedLookups.map((l) => l.topic.id));
    const pooledQuestions = this.demoQuestions.filter(
      (q) => unlockedTopicIds.has(q.topicId) && q.status === 'published',
    );
    if (pooledQuestions.length < requestedQuestionCount) {
      throw new Error(
        `Tổng số câu hỏi trong ${unlockedLookups.length} bài đã mở khóa hiện có ${pooledQuestions.length} câu, chưa đủ để tạo đề kiểm tra tổng hợp ${requestedQuestionCount} câu.`,
      );
    }

    const firstUnlockedThreshold =
      unlockedLookups[0]?.topic.defaultPassThresholdPercent ?? 80;
    const examTopicId = `topic-course-exam-${course.id}`;
    const examTitle = `Đề kiểm tra tổng hợp · ${course.title}`;
    const syntheticLookup: TopicLookup = {
      course,
      chapterTitle: 'Đề kiểm tra tổng hợp học phần',
      lessonTitle: `Tổng hợp ${unlockedLookups.length} bài học đã duyệt`,
      topic: {
        id: examTopicId,
        courseId: course.id,
        chapterId: course.chapters[0]?.id ?? `ch-${course.id}`,
        lessonId: course.chapters[0]?.lessons[0]?.id ?? `les-${course.id}`,
        title: examTitle,
        description: `Đề kiểm tra tổng hợp từ ${unlockedLookups.length} bài học đã được cấp quyền trong học phần ${course.title}.`,
        estimatedMinutes: requestedQuestionCount === 30 ? 35 : 25,
        defaultQuestionCount: requestedQuestionCount,
        defaultPassThresholdPercent: firstUnlockedThreshold,
        defaultRatios: DEFAULT_QUIZ_CONFIG.ratios,
      },
    };
    this.demoSyntheticExamTopics.set(examTopicId, syntheticLookup);

    const existingAttempts = this.store.getAttempts();
    if (!input.forceNew) {
      const existingInProgress = existingAttempts
        .filter(
          (a) =>
            a.userId === user.id &&
            a.topicId === examTopicId &&
            a.status === 'in_progress' &&
            a.questionIds.length === requestedQuestionCount,
        )
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
      if (existingInProgress) {
        return this.buildActivePayload(existingInProgress, syntheticLookup);
      }
    }

    const availableCounts: Record<Difficulty, number> = {
      easy: 0,
      medium: 0,
      hard: 0,
    };
    for (const q of pooledQuestions) {
      availableCounts[q.difficulty] += 1;
    }

    const feasible = resolveFeasibleQuizConfig({
      availableCounts,
      preferredQuestionCount: requestedQuestionCount,
      preferredRatios: input.ratios ?? DEFAULT_QUIZ_CONFIG.ratios,
    });

    const config: QuizConfig = {
      questionCount: requestedQuestionCount,
      ratios: feasible.ratios,
      passThresholdPercent: firstUnlockedThreshold,
      immediateFeedback: false,
    };

    const blueprint = generateCourseExamBlueprint(
      pooledQuestions,
      config,
      this.rng,
    );

    const newAttempt: Attempt = {
      id: createId('att-exam'),
      userId: user.id,
      topicId: examTopicId,
      mode: 'exam',
      questionIds: blueprint.questionIds,
      optionOrders: blueprint.optionOrders,
      flaggedQuestionIds: [],
      config,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      submittedAt: null,
    };

    this.store.saveAttempts([newAttempt, ...existingAttempts]);
    return this.buildActivePayload(newAttempt, syntheticLookup);
  }

  public async getAttempt(attemptId: string): Promise<ActiveAttemptPayload> {
    const user = await this.requireActiveUser();
    const attempt = this.store.getAttempts().find((a) => a.id === attemptId);
    if (!attempt) {
      throw new Error('Không tìm thấy bài làm yêu cầu.');
    }
    if (attempt.userId !== user.id) {
      throw new Error('Bạn không có quyền truy cập bài làm của tài khoản khác.');
    }
    const lookup = this.findTopicLookup(attempt.topicId);
    if (!lookup) {
      throw new Error('Không tìm thấy thông tin chủ đề của bài làm.');
    }
    if (attempt.status === 'in_progress') {
      this.assertDemoAttemptEntitlement(user, attempt, lookup);
    }
    return this.buildActivePayload(attempt, lookup);
  }

  public async saveResponse(
    input: SaveResponseInput
  ): Promise<SaveResponseResult> {
    const user = await this.requireActiveUser();
    const attempt = this.store
      .getAttempts()
      .find((a) => a.id === input.attemptId);

    if (!attempt) {
      throw new Error('Không tìm thấy bài làm để lưu câu trả lời.');
    }
    if (attempt.userId !== user.id) {
      throw new Error('Bạn không có quyền chỉnh sửa bài làm này.');
    }
    const lookup = this.findTopicLookup(attempt.topicId);
    if (lookup) {
      this.assertDemoAttemptEntitlement(user, attempt, lookup);
    }
    if (attempt.status !== 'in_progress') {
      throw new Error('Bài làm đã nộp, không thể chỉnh sửa đáp án.');
    }
    if (!attempt.questionIds.includes(input.questionId)) {
      throw new Error('Câu hỏi không thuộc bài làm hiện tại.');
    }
    if (
      !Number.isInteger(input.clientRevision) ||
      input.clientRevision < 1
    ) {
      throw new Error('Số revision không hợp lệ.');
    }

    const question = this.demoQuestions.find((q) => q.id === input.questionId);
    if (!question) {
      throw new Error('Không tìm thấy dữ liệu câu hỏi trong ngân hàng.');
    }
    if (
      input.selectedOptionId !== null &&
      !question.options.some((opt) => opt.id === input.selectedOptionId)
    ) {
      throw new Error('Đáp án đã chọn không thuộc câu hỏi này.');
    }

    const allResponses = this.store.getResponses();
    const existingIndex = allResponses.findIndex(
      (r) =>
        r.attemptId === input.attemptId && r.questionId === input.questionId
    );
    const existing = existingIndex >= 0 ? allResponses[existingIndex] : undefined;

    const effectiveMode = attempt.mode === 'exam' ? 'exam' : 'practice';
    const immediateFeedbackActive = resolveEffectiveImmediateFeedback(
      effectiveMode,
      attempt.config.immediateFeedback,
    );

    if (immediateFeedbackActive && existing && existing.selectedOptionId !== null) {
      const decision = evaluateImmediateFeedbackResponse({
        mode: effectiveMode,
        immediateFeedback: true,
        existingSelectedOptionId: existing.selectedOptionId,
        incomingSelectedOptionId: input.selectedOptionId,
        correctOptionId: question.correctOptionId,
        explanation: question.explanation,
      });
      return {
        applied: false,
        stale: false,
        locked: true,
        response: decision.feedback
          ? { ...existing, feedback: decision.feedback }
          : existing,
        feedback: decision.feedback,
      };
    }

    const result = applyResponseRevision(existing, {
      attemptId: input.attemptId,
      questionId: input.questionId,
      selectedOptionId: input.selectedOptionId,
      clientRevision: input.clientRevision,
      savedAt: new Date().toISOString(),
    });

    if (result.applied) {
      if (existingIndex >= 0) {
        allResponses[existingIndex] = result.response;
      } else {
        allResponses.push(result.response);
      }
      this.store.saveResponses(allResponses);
    }

    if (immediateFeedbackActive && result.response.selectedOptionId !== null) {
      const decision = evaluateImmediateFeedbackResponse({
        mode: effectiveMode,
        immediateFeedback: true,
        existingSelectedOptionId: null,
        incomingSelectedOptionId: result.response.selectedOptionId,
        correctOptionId: question.correctOptionId,
        explanation: question.explanation,
      });
      return {
        ...result,
        locked: true,
        response: decision.feedback
          ? { ...result.response, feedback: decision.feedback }
          : result.response,
        feedback: decision.feedback,
      };
    }

    return result;
  }

  public async toggleFlagQuestion(
    attemptId: string,
    questionId: string
  ): Promise<string[]> {
    const user = await this.requireActiveUser();
    const attempts = this.store.getAttempts();
    const index = attempts.findIndex((a) => a.id === attemptId);
    if (index < 0) {
      throw new Error('Không tìm thấy bài làm.');
    }
    const attempt = attempts[index];
    if (attempt.userId !== user.id) {
      throw new Error('Bạn không có quyền chỉnh sửa bài làm này.');
    }
    const lookup = this.findTopicLookup(attempt.topicId);
    if (lookup) {
      this.assertDemoAttemptEntitlement(user, attempt, lookup);
    }
    if (attempt.status !== 'in_progress') {
      throw new Error('Bài làm đã nộp, không thể thay đổi đánh dấu câu hỏi.');
    }
    if (!attempt.questionIds.includes(questionId)) {
      throw new Error('Câu hỏi không thuộc bài làm hiện tại.');
    }

    const validQuestionSet = new Set(attempt.questionIds);
    const currentValidFlags = attempt.flaggedQuestionIds.filter((id) =>
      validQuestionSet.has(id)
    );
    const exists = currentValidFlags.includes(questionId);
    const updatedFlags = exists
      ? currentValidFlags.filter((id) => id !== questionId)
      : [...currentValidFlags, questionId];

    attempts[index] = {
      ...attempt,
      flaggedQuestionIds: updatedFlags,
    };
    this.store.saveAttempts(attempts);
    return updatedFlags;
  }

  public async submitAttempt(attemptId: string): Promise<AttemptResultPayload> {
    const user = await this.requireActiveUser();
    const attempts = this.store.getAttempts();
    const attemptIndex = attempts.findIndex((a) => a.id === attemptId);
    if (attemptIndex < 0) {
      throw new Error('Không tìm thấy bài làm cần nộp.');
    }
    const attempt = attempts[attemptIndex];
    if (attempt.userId !== user.id) {
      throw new Error('Bạn không có quyền nộp bài làm này.');
    }
    const lookup = this.findTopicLookup(attempt.topicId);
    const effectiveMode =
      attempt.mode === 'exam' || attempt.topicId.startsWith('topic-course-exam-')
        ? 'exam'
        : 'practice';

    // Idempotent check: if already submitted, return existing result without duplicating
    const existingResults = this.store.getHistoryResults();
    const existingResult = existingResults.find(
      (r) => r.attemptId === attemptId
    );
    if (attempt.status === 'submitted' && existingResult) {
      return applyAttemptResultReviewPolicy(
        existingResult,
        effectiveMode,
        user.role,
      );
    }

    if (lookup) {
      this.assertDemoAttemptEntitlement(user, attempt, lookup);
    }

    const responses = this.store
      .getResponses()
      .filter((r) => r.attemptId === attempt.id);
    const submittedAt = attempt.submittedAt ?? new Date().toISOString();

    const graded = gradeAttempt({
      attempt: { ...attempt, mode: effectiveMode },
      topicTitle: lookup?.topic.title ?? 'Chủ đề',
      courseTitle: lookup?.course.title ?? 'Khóa học',
      questionBank: this.demoQuestions,
      responses,
      submittedAt,
    });

    attempts[attemptIndex] = {
      ...attempt,
      mode: effectiveMode,
      status: 'submitted',
      submittedAt,
    };
    this.store.saveAttempts(attempts);

    const dedupedResults = existingResults.filter(
      (r) => r.attemptId !== attemptId
    );
    this.store.saveHistoryResults([graded, ...dedupedResults]);

    // Update Demo Mode user_question_stats atomically on first submit
    const questionMap = new Map(this.demoQuestions.map((q) => [q.id, q]));
    for (const reviewItem of graded.items) {
      const q = questionMap.get(reviewItem.questionId);
      if (!q) continue;
      const qLookup = this.findTopicLookup(q.topicId);
      const courseId =
        qLookup?.course.id ??
        q.courseId ??
        this.demoCourses[0]?.id ??
        'course-research';
      const key = `${user.id}::${q.id}`;
      const prev = this.demoUserQuestionStats.get(key) ?? null;
      const next = computeUpdatedQuestionStat(prev, {
        questionId: q.id,
        courseId,
        topicId: q.topicId,
        isCorrect: reviewItem.isCorrect,
        answeredAt: submittedAt,
      });
      this.demoUserQuestionStats.set(key, {
        userId: user.id,
        ...next,
      });
    }

    return applyAttemptResultReviewPolicy(graded, effectiveMode, user.role);
  }

  public async getAttemptResult(
    attemptId: string
  ): Promise<AttemptResultPayload> {
    const user = await this.requireActiveUser();
    const result = this.store
      .getHistoryResults()
      .find((r) => r.attemptId === attemptId);

    if (!result) {
      throw new Error('Không tìm thấy kết quả bài làm.');
    }
    if (
      result.userId !== user.id &&
      user.role !== 'teacher' &&
      user.role !== 'owner'
    ) {
      throw new Error('Bạn không có quyền xem kết quả bài làm của người khác.');
    }
    const attempt = this.store.getAttempts().find((a) => a.id === attemptId);
    const effectiveMode =
      attempt?.mode === 'exam' ||
      result.attemptMode === 'exam' ||
      result.topicId.startsWith('topic-course-exam-')
        ? 'exam'
        : 'practice';
    return applyAttemptResultReviewPolicy(result, effectiveMode, user.role);
  }

  public async listMyAttempts(): Promise<AttemptHistoryRow[]> {
    const user = await this.requireActiveUser();
    return this.buildHistoryRowsForUser(user.id);
  }

  public async submitAccessRequest(
    input: CreateAccessRequestInput
  ): Promise<AccessRequest> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      throw new Error('Địa chỉ email không hợp lệ.');
    }
    const nameParts = resolveVietnameseNameParts({
      lastName: input.lastName,
      firstName: input.firstName,
      fullName: input.displayName,
    });
    const displayName = nameParts.fullName;
    if (displayName.length < 2) {
      throw new Error('Vui lòng nhập họ tên đầy đủ (tối thiểu 2 ký tự).');
    }
    this.requireValidClassId(input.requestedClassId);

    const allowlist = this.store.getAllowlist();
    const existingAllow = allowlist.find(
      (entry) => normalizeEmail(entry.email) === email
    );
    if (existingAllow?.status === 'blocked') {
      throw new Error(
        'Email này đang bị khóa truy cập. Vui lòng liên hệ giảng viên.'
      );
    }
    if (existingAllow?.status === 'active') {
      throw new Error('Email này đã được duyệt truy cập.');
    }

    const requests = this.store.getRequests();
    const existingPendingIndex = requests.findIndex(
      (req) => normalizeEmail(req.email) === email && req.status === 'pending'
    );

    if (existingPendingIndex >= 0) {
      const updated: AccessRequest = {
        ...requests[existingPendingIndex],
        lastName: nameParts.lastName,
        firstName: nameParts.firstName,
        displayName,
        studentCode: input.studentCode?.trim() || undefined,
        requestedClassId: input.requestedClassId,
        note: input.note?.trim() || undefined,
      };
      requests[existingPendingIndex] = updated;
      this.store.saveRequests(requests);
      await this.authService.refreshSession();
      return updated;
    }

    const created: AccessRequest = {
      id: createId('req'),
      email,
      lastName: nameParts.lastName,
      firstName: nameParts.firstName,
      displayName,
      studentCode: input.studentCode?.trim() || undefined,
      requestedClassId: input.requestedClassId,
      status: 'pending',
      createdAt: new Date().toISOString(),
      reviewedAt: null,
      reviewedBy: null,
      note: input.note?.trim() || undefined,
    };

    this.store.saveRequests([created, ...requests]);
    await this.authService.refreshSession();
    return created;
  }

  public async getAccessRequestByEmail(
    rawEmail: string
  ): Promise<AccessRequest | null> {
    const email = normalizeEmail(rawEmail);
    const requests = this.store
      .getRequests()
      .filter((r) => normalizeEmail(r.email) === email)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return requests[0] ?? null;
  }

  // =========================================================================
  // TEACHER OPERATIONS
  // =========================================================================

  public async getTeacherDashboard(): Promise<TeacherDashboardSummary> {
    await this.requireTeacher();
    const allowlist = this.store.getAllowlist();
    const requests = this.store.getRequests();
    const attempts = this.store.getAttempts();
    const topics = this.getAllTopicLookups();

    const students = allowlist.filter((e) => e.role === 'student');
    const nowIso = new Date().toISOString();
    const activeSections = this.demoSections.filter((s) => s.status === 'active');
    const unassignedSectionsCount = activeSections.filter((s) => {
      const assigned = (this.demoSectionTeachers.get(s.id) ?? []).filter(
        (t) => !t.expiresAt || t.expiresAt > nowIso,
      );
      return assigned.length === 0;
    }).length;

    return {
      classesCount: this.demoClasses.filter((c) => !c.isArchived).length,
      totalStudentsCount: students.length,
      activeAccountsCount: students.filter((s) => s.status === 'active').length,
      blockedAccountsCount: students.filter((s) => s.status === 'blocked')
        .length,
      pendingRequestsCount: requests.filter((r) => r.status === 'pending')
        .length,
      topicsCount: topics.length,
      totalDemoAttemptsCount: attempts.length,
      submittedDemoAttemptsCount: attempts.filter(
        (a) => a.status === 'submitted'
      ).length,
      publishedQuestionsCount: this.demoQuestions.filter((q) => q.status === 'published').length,
      activeSectionsCount: activeSections.length,
      unassignedSectionsCount,
      openFlagsCount: this.demoQuestionFlags.filter((f) => f.status === 'open').length,
    };
  }

  public async listAllowlist(): Promise<AllowlistEntry[]> {
    await this.requireTeacher();
    return this.store
      .getAllowlist()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async addAllowlist(input: AllowlistInput): Promise<AllowlistEntry> {
    const teacher = await this.requireTeacher();
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      throw new Error('Địa chỉ email không hợp lệ.');
    }
    this.requireValidClassId(input.classId);

    if (input.role === 'teacher') {
      throw new Error(
        'Không thể tự tạo thêm tài khoản Giảng viên từ Accept List sinh viên.'
      );
    }

    const entries = this.store.getAllowlist();
    if (hasDuplicateEmail(entries, email)) {
      throw new Error(`Email "${email}" đã tồn tại trong Accept List.`);
    }

    const now = new Date().toISOString();
    const status = input.status ?? 'active';
    const nameParts = resolveVietnameseNameParts({
      lastName: input.lastName,
      firstName: input.firstName,
      fullName: input.displayName.trim() || email.split('@')[0],
    });
    const entry: AllowlistEntry = {
      id: createId('al'),
      email,
      lastName: nameParts.lastName,
      firstName: nameParts.firstName,
      displayName: nameParts.fullName || email.split('@')[0],
      studentCode: input.studentCode?.trim() || undefined,
      classId: input.classId,
      role: 'student',
      status,
      createdAt: now,
      approvedAt: status === 'active' ? now : null,
      approvedBy: status === 'active' ? teacher.email : null,
    };

    this.store.saveAllowlist([entry, ...entries]);

    // Keep pending access requests consistent with newly added active/blocked allowlist entry
    if (status === 'active' || status === 'blocked') {
      const requests = this.store.getRequests();
      let changed = false;
      const updatedRequests = requests.map((req) => {
        if (normalizeEmail(req.email) === email && req.status === 'pending') {
          changed = true;
          return {
            ...req,
            requestedClassId: input.classId,
            status: status === 'active' ? ('approved' as const) : ('rejected' as const),
            reviewedAt: now,
            reviewedBy: teacher.email,
          };
        }
        return req;
      });
      if (changed) {
        this.store.saveRequests(updatedRequests);
      }
    }

    return entry;
  }

  public async bulkAddAllowlist(
    rawEmails: string[],
    classId: string
  ): Promise<BulkAddAllowlistResult> {
    const teacher = await this.requireTeacher();
    this.requireValidClassId(classId);

    const entries = this.store.getAllowlist();
    const parsed = parseBulkEmails(rawEmails.join('\n'), entries);
    const now = new Date().toISOString();

    const added: AllowlistEntry[] = parsed.validEmails.map((email) => ({
      id: createId('al'),
      email,
      displayName: email.split('@')[0],
      classId,
      role: 'student',
      status: 'active',
      createdAt: now,
      approvedAt: now,
      approvedBy: teacher.email,
    }));

    if (added.length > 0) {
      this.store.saveAllowlist([...added, ...entries]);
      const addedSet = new Set(added.map((e) => e.email));
      const requests = this.store.getRequests();
      const updatedRequests = requests.map((req) =>
        req.status === 'pending' && addedSet.has(normalizeEmail(req.email))
          ? {
              ...req,
              requestedClassId: classId,
              status: 'approved' as const,
              reviewedAt: now,
              reviewedBy: teacher.email,
            }
          : req
      );
      this.store.saveRequests(updatedRequests);
    }

    return {
      added,
      skippedDuplicates: [
        ...parsed.duplicateInInput,
        ...parsed.duplicateInAllowlist,
      ],
      invalidEmails: parsed.invalidLines,
    };
  }

  public async updateAllowlist(
    id: string,
    input: Partial<AllowlistInput>
  ): Promise<AllowlistEntry> {
    const teacher = await this.requireTeacher();
    const entries = this.store.getAllowlist();
    const index = entries.findIndex((e) => e.id === id);
    if (index < 0) {
      throw new Error('Không tìm thấy tài khoản trong Accept List.');
    }

    const current = entries[index];

    if (input.role !== undefined && input.role !== current.role) {
      throw new Error('Không được phép thay đổi vai trò tài khoản tùy tiện.');
    }

    if (
      normalizeEmail(current.email) === normalizeEmail(teacher.email) &&
      input.status &&
      input.status !== 'active'
    ) {
      throw new Error('Không thể tự khóa tài khoản giảng viên đang đăng nhập.');
    }

    if (input.classId !== undefined) {
      this.requireValidClassId(input.classId);
    }

    let nextEmail = current.email;
    if (input.email !== undefined) {
      const normalized = normalizeEmail(input.email);
      if (!isValidEmail(normalized)) {
        throw new Error('Địa chỉ email không hợp lệ.');
      }
      if (
        normalizeEmail(current.email) === normalizeEmail(teacher.email) &&
        normalized !== normalizeEmail(current.email)
      ) {
        throw new Error(
          'Không thể đổi email của tài khoản giảng viên đang đăng nhập.'
        );
      }
      if (hasDuplicateEmail(entries, normalized, id)) {
        throw new Error(`Email "${normalized}" đã tồn tại trong Accept List.`);
      }
      nextEmail = normalized;
    }

    const nextStatus = input.status ?? current.status;
    const nextClassId = input.classId ?? current.classId;
    const now = new Date().toISOString();
    const hasNameUpdate =
      input.lastName !== undefined ||
      input.firstName !== undefined ||
      input.displayName !== undefined;
    const resolvedName = hasNameUpdate
      ? resolveVietnameseNameParts({
          lastName: input.lastName,
          firstName: input.firstName,
          fullName: input.displayName?.trim() || current.displayName,
        })
      : resolveVietnameseNameParts({
          lastName: current.lastName,
          firstName: current.firstName,
          fullName: current.displayName,
        });
    const updated: AllowlistEntry = {
      ...current,
      email: nextEmail,
      lastName: resolvedName.lastName,
      firstName: resolvedName.firstName,
      displayName: resolvedName.fullName || current.displayName,
      studentCode:
        input.studentCode !== undefined
          ? input.studentCode.trim() || undefined
          : current.studentCode,
      classId: nextClassId,
      role: current.role,
      status: nextStatus,
      approvedAt:
        nextStatus === 'active'
          ? current.approvedAt ?? now
          : current.approvedAt,
      approvedBy:
        nextStatus === 'active'
          ? current.approvedBy ?? teacher.email
          : current.approvedBy,
    };

    entries[index] = updated;
    this.store.saveAllowlist(entries);

    // Sync matching student_class_members in Demo Lớp SV
    const linkedStudentClassIds = new Set(
      this.demoStudentClasses
        .filter((sc) => sc.linkedClassId === nextClassId || sc.id === `sc-${nextClassId}`)
        .map((sc) => sc.id),
    );
    if (linkedStudentClassIds.size > 0) {
      this.demoStudentMembers = this.demoStudentMembers.map((m) =>
        linkedStudentClassIds.has(m.studentClassId) &&
        normalizeEmail(m.email) === normalizeEmail(updated.email)
          ? {
              ...m,
              lastName: resolvedName.lastName,
              firstName: resolvedName.firstName,
              fullName: updated.displayName,
              studentCode: updated.studentCode || m.studentCode,
              status: updated.status,
              updatedAt: now,
            }
          : m,
      );
    }

    // Keep any pending request for this email synchronized when activated/blocked
    if (nextStatus === 'active' || nextStatus === 'blocked') {
      const requests = this.store.getRequests();
      let changed = false;
      const updatedRequests = requests.map((req) => {
        if (
          normalizeEmail(req.email) === normalizeEmail(nextEmail) &&
          req.status === 'pending'
        ) {
          changed = true;
          return {
            ...req,
            requestedClassId: nextClassId,
            status:
              nextStatus === 'active'
                ? ('approved' as const)
                : ('rejected' as const),
            reviewedAt: now,
            reviewedBy: teacher.email,
          };
        }
        return req;
      });
      if (changed) {
        this.store.saveRequests(updatedRequests);
      }
    }

    return updated;
  }

  public async removeAllowlist(id: string): Promise<void> {
    const teacher = await this.requireTeacher();
    const entries = this.store.getAllowlist();
    const target = entries.find((e) => e.id === id);
    if (!target) {
      return;
    }
    if (normalizeEmail(target.email) === normalizeEmail(teacher.email)) {
      throw new Error('Không thể xóa tài khoản giảng viên đang đăng nhập.');
    }
    if (target.role === 'teacher') {
      throw new Error('Không thể xóa tài khoản Giảng viên từ Accept List.');
    }
    this.store.saveAllowlist(entries.filter((e) => e.id !== id));
  }

  public async listPendingRequests(): Promise<AccessRequest[]> {
    await this.requireTeacher();
    return this.store
      .getRequests()
      .filter((r) => r.status === 'pending')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async listAllRequests(): Promise<AccessRequest[]> {
    await this.requireTeacher();
    return this.store
      .getRequests()
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async approveRequest(
    id: string,
    classId: string,
    options?: ApproveAccessRequestOptions,
  ): Promise<AllowlistEntry> {
    const teacher = await this.requireTeacher();
    this.requireValidClassId(classId);

    const requests = this.store.getRequests();
    const reqIndex = requests.findIndex((r) => r.id === id);
    if (reqIndex < 0) {
      throw new Error('Không tìm thấy yêu cầu truy cập.');
    }

    const request = requests[reqIndex];
    if (request.status !== 'pending') {
      throw new Error('Yêu cầu này đã được xử lý trước đó, không thể duyệt lại.');
    }

    const allowlist = this.store.getAllowlist();
    const normalizedEmail = normalizeEmail(request.email);
    const existingIndex = allowlist.findIndex(
      (e) => normalizeEmail(e.email) === normalizedEmail
    );

    if (
      existingIndex >= 0 &&
      allowlist[existingIndex].status === 'blocked'
    ) {
      throw new Error(
        'Tài khoản này đang bị khóa trong Accept List. Hãy kích hoạt lại trực tiếp tại mục Accept List nếu cần.'
      );
    }

    const linkedStudentClasses = this.demoStudentClasses.filter(
      (sc) => sc.linkedClassId === classId || sc.id === `sc-${classId}`,
    );
    const linkedStudentClassIds = new Set(linkedStudentClasses.map((sc) => sc.id));
    const normalizedStudentCode = (request.studentCode ?? '').trim();

    // Detect duplicate studentCode with a different email in linked student_classes
    const conflictingMember =
      normalizedStudentCode.length > 0
        ? this.demoStudentMembers.find(
            (m) =>
              linkedStudentClassIds.has(m.studentClassId) &&
              m.studentCode.trim().toLowerCase() === normalizedStudentCode.toLowerCase() &&
              normalizeEmail(m.email) !== normalizedEmail,
          )
        : undefined;

    if (conflictingMember) {
      const sc = this.demoStudentClasses.find(
        (item) => item.id === conflictingMember.studentClassId,
      );
      const oldEmailNorm = normalizeEmail(conflictingMember.email);
      const oldAllowEntry = allowlist.find((e) => normalizeEmail(e.email) === oldEmailNorm);
      const oldUserId = oldAllowEntry ? `usr-${oldAllowEntry.id}` : null;
      const oldAttempts = this.store
        .getAttempts()
        .filter((a) => a.userId === oldUserId || a.userId === oldEmailNorm);
      const oldResults = this.store
        .getHistoryResults()
        .filter((r) => r.userId === oldUserId || r.userId === oldEmailNorm);
      const practiceAttemptsCount = oldAttempts.filter(
        (a) => (a.mode ?? 'practice') === 'practice' && a.status === 'submitted',
      ).length;
      const examAttemptsCount = oldAttempts.filter(
        (a) => a.mode === 'exam' && a.status === 'submitted',
      ).length;
      const inProgressAttemptsCount = oldAttempts.filter(
        (a) => a.status === 'in_progress',
      ).length;
      const examResults = oldResults.filter((r) => r.attemptMode === 'exam');
      const avgExamScorePercent =
        examResults.length > 0
          ? Math.round(
              (examResults.reduce((sum, r) => sum + r.scorePercent, 0) /
                examResults.length) *
                10,
            ) / 10
          : null;
      const recentActivities: ExistingStudentCodeActivity[] = oldAttempts
        .slice()
        .sort((a, b) =>
          (b.submittedAt ?? b.startedAt).localeCompare(a.submittedAt ?? a.startedAt),
        )
        .slice(0, 3)
        .map((a) => {
          const res = oldResults.find((r) => r.attemptId === a.id);
          const lookup = this.findTopicLookup(a.topicId);
          return {
            attemptId: a.id,
            mode: a.mode === 'exam' ? 'exam' : 'practice',
            topicTitle: lookup?.topic.title ?? a.topicId,
            status: a.status,
            scorePercent: res ? res.scorePercent : null,
            startedAt: a.startedAt,
            submittedAt: a.submittedAt,
          };
        });
      const enrolledSections = this.demoSectionEnrollments
        .filter((se) => normalizeEmail(se.email) === oldEmailNorm)
        .map((se) => {
          const sec = this.demoSections.find((s) => s.id === se.sectionId);
          return {
            sectionId: se.sectionId,
            sectionCode: sec?.code ?? se.sectionId,
            sectionName: sec?.name ?? 'Lớp học phần',
            courseTitle: sec?.courseTitle ?? 'Học phần',
            enrollmentStatus: se.status,
          };
        });
      const existingProfile: ExistingStudentCodeProfile = {
        memberId: conflictingMember.id,
        studentClassId: conflictingMember.studentClassId,
        studentClassName: sc?.name ?? conflictingMember.studentClassId,
        studentCode: conflictingMember.studentCode,
        fullName: conflictingMember.fullName,
        email: conflictingMember.email,
        memberStatus: conflictingMember.status,
        memberCreatedAt: conflictingMember.createdAt,
        userId: oldUserId,
        accountStatus: oldAllowEntry?.status ?? null,
        lastLoginAt: oldAttempts[0]?.startedAt ?? null,
        accountCreatedAt: oldAllowEntry?.createdAt ?? null,
        enrolledSections,
        practiceAttemptsCount,
        examAttemptsCount,
        inProgressAttemptsCount,
        avgExamScorePercent,
        lastActivityAt: recentActivities[0]?.submittedAt ?? recentActivities[0]?.startedAt ?? null,
        recentActivities,
        hasLearningHistory:
          practiceAttemptsCount > 0 ||
          examAttemptsCount > 0 ||
          inProgressAttemptsCount > 0,
      };

      if (options?.replaceEmailForCode !== true) {
        const details: StudentCodeConflictDetails = {
          existingProfile,
          incomingRequest: {
            requestId: request.id,
            email: normalizedEmail,
            displayName: request.displayName,
            studentCode: normalizedStudentCode,
            requestedClassId: request.requestedClassId,
            targetClassId: classId,
            createdAt: request.createdAt,
          },
        };
        throw new ApiClientError(
          409,
          'STUDENT_CODE_CONFLICT',
          `Mã sinh viên "${normalizedStudentCode}" đã tồn tại với email ${conflictingMember.email}. Vui lòng đối chiếu hồ sơ cũ trước khi xác nhận thay thế.`,
          details,
        );
      }

      // Confirmed replacement in Demo Mode
      const nowReplace = new Date().toISOString();
      const reqNameParts = resolveVietnameseNameParts({
        lastName: request.lastName,
        firstName: request.firstName,
        fullName: request.displayName,
      });
      const finalName = reqNameParts.fullName || request.displayName;
      conflictingMember.email = normalizedEmail;
      conflictingMember.lastName = reqNameParts.lastName;
      conflictingMember.firstName = reqNameParts.firstName;
      conflictingMember.fullName = finalName;
      conflictingMember.status = 'active';
      conflictingMember.updatedAt = nowReplace;

      // Transfer section enrollments & deduplicate
      const existingNewEmailSections = new Set(
        this.demoSectionEnrollments
          .filter((se) => normalizeEmail(se.email) === normalizedEmail)
          .map((se) => se.sectionId),
      );
      this.demoSectionEnrollments = this.demoSectionEnrollments
        .filter(
          (se) =>
            !(
              normalizeEmail(se.email) === oldEmailNorm &&
              existingNewEmailSections.has(se.sectionId)
            ),
        )
        .map((se) =>
          normalizeEmail(se.email) === oldEmailNorm
            ? {
                ...se,
                email: normalizedEmail,
                studentMemberId: conflictingMember.id,
                lastName: reqNameParts.lastName,
                firstName: reqNameParts.firstName,
                fullName: finalName,
                studentCode: normalizedStudentCode,
                status: 'active',
                updatedAt: nowReplace,
              }
            : se,
        );

      // Block old email in allowlist
      for (let i = 0; i < allowlist.length; i += 1) {
        if (
          normalizeEmail(allowlist[i].email) === oldEmailNorm &&
          allowlist[i].classId === classId
        ) {
          allowlist[i] = { ...allowlist[i], status: 'blocked' };
        }
      }
    }

    const now = new Date().toISOString();
    requests[reqIndex] = {
      ...request,
      email: normalizedEmail,
      requestedClassId: classId,
      status: 'approved',
      reviewedAt: now,
      reviewedBy: teacher.email,
    };

    const reqNameParts = resolveVietnameseNameParts({
      lastName: request.lastName,
      firstName: request.firstName,
      fullName: request.displayName,
    });
    let resultEntry: AllowlistEntry;
    if (existingIndex >= 0) {
      resultEntry = {
        ...allowlist[existingIndex],
        email: normalizedEmail,
        lastName: reqNameParts.lastName,
        firstName: reqNameParts.firstName,
        displayName: reqNameParts.fullName || request.displayName,
        studentCode: request.studentCode ?? allowlist[existingIndex].studentCode,
        classId,
        status: 'active',
        approvedAt: now,
        approvedBy: teacher.email,
      };
      allowlist[existingIndex] = resultEntry;
      this.store.saveAllowlist(allowlist);
    } else {
      resultEntry = {
        id: createId('al'),
        email: normalizedEmail,
        lastName: reqNameParts.lastName,
        firstName: reqNameParts.firstName,
        displayName: reqNameParts.fullName || request.displayName,
        studentCode: request.studentCode,
        classId,
        role: 'student',
        status: 'active',
        createdAt: request.createdAt,
        approvedAt: now,
        approvedBy: teacher.email,
      };
      this.store.saveAllowlist([resultEntry, ...allowlist]);
    }

    this.store.saveRequests(requests);
    if (linkedStudentClassIds.size > 0) {
      for (const scId of linkedStudentClassIds) {
        const existingIdx = this.demoStudentMembers.findIndex(
          (m) =>
            m.studentClassId === scId &&
            normalizeEmail(m.email) === normalizedEmail,
        );
        if (existingIdx >= 0) {
          this.demoStudentMembers[existingIdx] = {
            ...this.demoStudentMembers[existingIdx],
            lastName: reqNameParts.lastName,
            firstName: reqNameParts.firstName,
            fullName: reqNameParts.fullName || request.displayName,
            studentCode:
              request.studentCode?.trim() ||
              this.demoStudentMembers[existingIdx].studentCode,
            status: 'active',
            updatedAt: now,
          };
        } else {
          this.demoStudentMembers.push({
            id: createId('scm'),
            studentClassId: scId,
            studentCode:
              request.studentCode?.trim() ||
              `SV-${request.id.slice(-6).toUpperCase()}`,
            lastName: reqNameParts.lastName,
            firstName: reqNameParts.firstName,
            fullName: reqNameParts.fullName || request.displayName,
            email: normalizedEmail,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          });
        }
      }
    }
    return resultEntry;
  }

  public async rejectRequest(id: string): Promise<AccessRequest> {
    const teacher = await this.requireTeacher();
    const requests = this.store.getRequests();
    const reqIndex = requests.findIndex((r) => r.id === id);
    if (reqIndex < 0) {
      throw new Error('Không tìm thấy yêu cầu truy cập.');
    }

    const current = requests[reqIndex];
    if (current.status !== 'pending') {
      throw new Error('Yêu cầu này đã được xử lý trước đó, không thể từ chối lại.');
    }

    const now = new Date().toISOString();
    const normalizedEmail = normalizeEmail(current.email);
    const updated: AccessRequest = {
      ...current,
      email: normalizedEmail,
      status: 'rejected',
      reviewedAt: now,
      reviewedBy: teacher.email,
    };
    requests[reqIndex] = updated;
    this.store.saveRequests(requests);

    // Keep Allowlist consistent: remove any stale pending student entry for the rejected email
    const allowlist = this.store.getAllowlist();
    const filteredAllowlist = allowlist.filter(
      (entry) =>
        !(
          normalizeEmail(entry.email) === normalizedEmail &&
          entry.role === 'student' &&
          entry.status === 'pending'
        )
    );
    if (filteredAllowlist.length !== allowlist.length) {
      this.store.saveAllowlist(filteredAllowlist);
    }

    return updated;
  }

  public async listTeacherQuestions(
    filters?: QuestionListFilter
  ): Promise<ManagedQuestion[]> {
    const actor = await this.requireTeacher();
    const searchLower = filters?.search?.trim().toLowerCase() ?? '';
    const tagLower = filters?.tag?.trim().toLowerCase() ?? '';
    const lessonByTopic = new Map(this.demoCourseLessons.map((l) => [l.backingTopicId, l]));
    const courseByTopic = new Map(this.getAllTopicLookups().map((t) => [t.topic.id, t.course.id]));
    const openFlagCountByQuestion = new Map<string, number>();
    for (const f of this.demoQuestionFlags) {
      if (f.status === 'open') {
        openFlagCountByQuestion.set(
          f.questionId,
          (openFlagCountByQuestion.get(f.questionId) ?? 0) + 1,
        );
      }
    }

    const bankPermMap = this.getDemoCourseBankRoleMap(actor);
    const sectionCourseIds = this.getDemoSectionCourseIds(actor);

    return this.demoQuestions
      .map((q) => {
        const lesson = lessonByTopic.get(q.topicId);
        const courseId = q.courseId ?? courseByTopic.get(q.topicId);
        return {
          ...q,
          ...(courseId ? { courseId } : {}),
          ...(lesson ? { lessonId: lesson.id, lessonCode: lesson.lessonCode } : {}),
          openFlagsCount: openFlagCountByQuestion.get(q.id) ?? 0,
        };
      })
      .filter((q) => {
        if (actor.role !== 'owner') {
          const cid = q.courseId ?? '';
          const bankRole = bankPermMap.get(cid);
          const hasSection = sectionCourseIds.has(cid);
          if (!bankRole && !hasSection) return false;
          if (!bankRole && q.status !== 'published') return false;
        }
        if (filters?.courseId && q.courseId !== filters.courseId) return false;
        if (filters?.lessonId && q.lessonId !== filters.lessonId) return false;
        if (filters?.topicId && q.topicId !== filters.topicId) return false;
        if (filters?.difficulty && q.difficulty !== filters.difficulty) {
          return false;
        }
        if (filters?.status && q.status !== filters.status) return false;
        if (filters?.flagStatus === 'open' && (q.openFlagsCount ?? 0) === 0) return false;
        if (tagLower && !(q.tags ?? []).some((tg) => tg.toLowerCase() === tagLower)) {
          return false;
        }
        if (searchLower) {
          const hay = `${q.stem} ${q.explanation} ${q.externalCode ?? ''} ${(q.tags ?? []).join(' ')}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });
  }

  public async createQuestion(input: QuestionInput): Promise<ManagedQuestion> {
    await this.requireTeacher();
    if (!this.findTopicLookup(input.topicId)) {
      throw new Error('Chủ đề được chọn không tồn tại.');
    }
    const nowIso = new Date().toISOString();
    const created: ManagedQuestion = {
      id: createId('q'),
      topicId: input.topicId.trim(),
      difficulty: input.difficulty,
      stem: normalizeEscapedNewlines(input.stem).trim(),
      options: input.options.map((o) => ({
        id: o.id.trim().toUpperCase(),
        text: normalizeEscapedNewlines(o.text).trim(),
      })),
      correctOptionId: input.correctOptionId.trim().toUpperCase(),
      explanation: normalizeEscapedNewlines(input.explanation).trim(),
      status: input.status ?? 'published',
      version: 1,
      externalCode: input.externalCode?.trim() || undefined,
      ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.demoQuestions = [created, ...this.demoQuestions];
    return created;
  }

  public async updateQuestion(
    id: string,
    input: Partial<QuestionInput>
  ): Promise<ManagedQuestion> {
    await this.requireTeacher();
    const idx = this.demoQuestions.findIndex((q) => q.id === id);
    if (idx < 0) {
      throw new Error('Không tìm thấy câu hỏi.');
    }
    const cur = this.demoQuestions[idx];
    const updated: ManagedQuestion = {
      ...cur,
      topicId: input.topicId !== undefined ? input.topicId.trim() : cur.topicId,
      difficulty: input.difficulty ?? cur.difficulty,
      stem:
        input.stem !== undefined
          ? normalizeEscapedNewlines(input.stem).trim()
          : cur.stem,
      options:
        input.options !== undefined
          ? input.options.map((o) => ({
              id: o.id.trim().toUpperCase(),
              text: normalizeEscapedNewlines(o.text).trim(),
            }))
          : cur.options,
      correctOptionId:
        input.correctOptionId !== undefined
          ? input.correctOptionId.trim().toUpperCase()
          : cur.correctOptionId,
      explanation:
        input.explanation !== undefined
          ? normalizeEscapedNewlines(input.explanation).trim()
          : cur.explanation,
      status: input.status ?? cur.status,
      externalCode:
        input.externalCode !== undefined
          ? input.externalCode.trim() || undefined
          : cur.externalCode,
      tags: input.tags !== undefined ? input.tags : cur.tags,
      version: cur.version + 1,
      updatedAt: new Date().toISOString(),
    };
    this.demoQuestions[idx] = updated;
    return updated;
  }

  public async publishQuestion(id: string): Promise<ManagedQuestion> {
    return this.updateQuestion(id, { status: 'published' });
  }

  public async archiveQuestion(id: string): Promise<ManagedQuestion> {
    return this.updateQuestion(id, { status: 'archived' });
  }

  public async deleteQuestion(id: string): Promise<void> {
    await this.requireTeacher();
    const idx = this.demoQuestions.findIndex((q) => q.id === id);
    if (idx < 0) {
      throw new Error('Không tìm thấy câu hỏi.');
    }
    this.demoQuestions = this.demoQuestions.filter((q) => q.id !== id);
  }

  private parseDemoImportItems(input: {
    format: 'csv' | 'json';
    content: string;
    courseId?: string;
    defaultTopicId?: string;
  }): {
    preview: QuestionImportPreview;
    validInputs: Array<QuestionInput & { lessonCode?: string }>;
  } {
    const validTopics = new Set(this.getAllTopicLookups().map((t) => t.topic.id));
    const courseLessons = input.courseId
      ? this.demoCourseLessons.filter((l) => l.courseId === input.courseId)
      : [];
    const courseLessonsByCode = new Map(
      courseLessons.map((l) => [l.lessonCode.toUpperCase(), l]),
    );
    const useCourseMode = Boolean(input.courseId);
    const missingLessons: MissingImportLessonError[] = [];

    const resolveTopicId = (
      rowNumber: number,
      explicitTopicId: string,
      topicCode: string,
      externalCode?: string,
    ): { topicId: string; lessonCode?: string; missing?: boolean } => {
      if (useCourseMode) {
        const normalized = topicCode.trim().toUpperCase();
        const found = normalized ? courseLessonsByCode.get(normalized) : undefined;
        if (!found) {
          missingLessons.push({
            rowNumber,
            externalCode: externalCode || '(no code)',
            topic: normalized || '(empty)',
          });
          return { topicId: '', lessonCode: normalized, missing: true };
        }
        return { topicId: found.backingTopicId, lessonCode: found.lessonCode };
      }
      if (explicitTopicId) return { topicId: explicitTopicId };
      if (topicCode) {
        if (validTopics.has(topicCode)) return { topicId: topicCode };
        if (input.defaultTopicId?.trim()) return { topicId: input.defaultTopicId.trim() };
        return { topicId: topicCode };
      }
      return { topicId: (input.defaultTopicId ?? '').trim() };
    };

    const existingExternalCodes = new Set(
      this.demoQuestions
        .map((q) => q.externalCode?.trim())
        .filter((code): code is string => Boolean(code)),
    );
    const seenExternalCodes = new Set<string>();
    const rows: QuestionImportPreviewRow[] = [];
    const validInputs: Array<QuestionInput & { lessonCode?: string }> = [];

    const pushValidatedRow = (params: {
      rowNumber: number;
      topicId: string;
      topicCode?: string;
      missingLesson?: boolean;
      difficulty: Difficulty;
      stem: string;
      options: { id: string; text: string }[];
      correctOptionId: string;
      explanation: string;
      externalCode?: string;
      status: QuestionStatus;
      tags: string[];
    }) => {
      const errors: string[] = [];
      if (params.missingLesson) {
        errors.push(`Học phần chưa khai báo bài "${params.topicCode || '(trống)'}"`);
      } else if (!params.topicId || !validTopics.has(params.topicId)) {
        errors.push(`Topic "${params.topicId}" không tồn tại`);
      }
      if (
        params.difficulty !== 'easy' &&
        params.difficulty !== 'medium' &&
        params.difficulty !== 'hard'
      ) {
        errors.push('Độ khó không hợp lệ');
      }
      if (params.stem.length < 3) {
        errors.push('Nội dung câu hỏi quá ngắn');
      }
      if (params.options.length !== 4 || params.options.some((o) => !o.id || !o.text)) {
        errors.push('Mỗi câu hỏi cần đủ 4 phương án A, B, C, D');
      }
      if (!params.options.some((o) => o.id === params.correctOptionId)) {
        errors.push('Đáp án đúng không khớp phương án');
      }
      if (params.externalCode) {
        if (!useCourseMode && existingExternalCodes.has(params.externalCode)) {
          errors.push(`Mã external_code "${params.externalCode}" đã tồn tại`);
        } else if (seenExternalCodes.has(params.externalCode)) {
          errors.push(`Mã external_code "${params.externalCode}" bị trùng trong tệp nhập`);
        }
      }

      const isValid = errors.length === 0;
      if (isValid && params.externalCode) {
        seenExternalCodes.add(params.externalCode);
      }
      rows.push({
        rowNumber: params.rowNumber,
        externalCode: params.externalCode,
        topicId: params.topicId,
        ...(params.topicCode ? { topicCode: params.topicCode } : {}),
        difficulty: params.difficulty,
        stemPreview: params.stem.replace(/\s+/g, ' ').trim().slice(0, 90),
        ...(params.tags.length > 0 ? { tags: params.tags } : {}),
        isValid,
        errors,
      });
      if (isValid) {
        validInputs.push({
          topicId: params.topicId,
          ...(params.topicCode ? { lessonCode: params.topicCode } : {}),
          difficulty: params.difficulty,
          stem: params.stem,
          options: params.options,
          correctOptionId: params.correctOptionId,
          explanation: params.explanation || 'Đáp án đúng đã được xác nhận.',
          status: params.status,
          externalCode: params.externalCode,
          ...(params.tags.length > 0 ? { tags: params.tags } : {}),
        });
      }
    };

    if (input.format === 'json') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(input.content.replace(/^\uFEFF/, ''));
      } catch {
        throw new Error('Nội dung JSON không hợp lệ.');
      }
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { questions?: unknown[] }).questions)
          ? (parsed as { questions: unknown[] }).questions
          : [];
      list.forEach((raw, idx) => {
        const rec = (raw ?? {}) as Record<string, unknown>;
        const explicitTopicId = String(rec.topicId ?? rec.topic_id ?? '').trim();
        const topicCode = String(rec.topic ?? rec.lesson_code ?? '').trim();
        const rawCode = rec.externalCode ?? rec.external_code;
        const externalCode =
          rawCode !== undefined && rawCode !== null
            ? String(rawCode).trim() || undefined
            : undefined;
        const resolved = resolveTopicId(idx + 1, explicitTopicId, topicCode, externalCode);
        const difficulty = String(rec.difficulty ?? '').trim().toLowerCase() as Difficulty;
        const stem = normalizeEscapedNewlines(
          String(rec.stem ?? rec.question_text ?? rec.questionText ?? ''),
        ).trim();
        const options = Array.isArray(rec.options)
          ? rec.options.map((o, optIdx) => {
              const opt = (o ?? {}) as Record<string, unknown>;
              const fallbackId = ['A', 'B', 'C', 'D'][optIdx] ?? `O${optIdx + 1}`;
              return {
                id: String(opt.id ?? fallbackId).trim().toUpperCase(),
                text: normalizeEscapedNewlines(String(opt.text ?? '')).trim(),
              };
            })
          : [
              { id: 'A', text: normalizeEscapedNewlines(String(rec.option_a ?? rec.optionA ?? '')).trim() },
              { id: 'B', text: normalizeEscapedNewlines(String(rec.option_b ?? rec.optionB ?? '')).trim() },
              { id: 'C', text: normalizeEscapedNewlines(String(rec.option_c ?? rec.optionC ?? '')).trim() },
              { id: 'D', text: normalizeEscapedNewlines(String(rec.option_d ?? rec.optionD ?? '')).trim() },
            ].filter((o) => o.text.length > 0);
        const correctOptionId = String(
          rec.correctOptionId ??
            rec.correct_option_id ??
            rec.correct_option ??
            rec.correctOption ??
            '',
        )
          .trim()
          .toUpperCase();
        const explanation = normalizeEscapedNewlines(String(rec.explanation ?? '')).trim();
        const status = (
          rec.status === 'draft' || rec.status === 'archived'
            ? rec.status
            : 'published'
        ) as QuestionStatus;
        const tags = parseSemicolonTags(rec.tags);

        pushValidatedRow({
          rowNumber: idx + 1,
          topicId: resolved.topicId,
          topicCode: resolved.lessonCode ?? (topicCode || undefined),
          missingLesson: resolved.missing,
          difficulty,
          stem,
          options,
          correctOptionId,
          explanation,
          externalCode,
          status,
          tags,
        });
      });
    } else {
      const matrix = parseCsvMatrix(input.content);
      if (matrix.length < 2) {
        return {
          preview: {
            format: 'csv',
            totalRows: 0,
            validCount: 0,
            invalidCount: 0,
            rows: [],
          },
          validInputs: [],
        };
      }

      const headers = matrix[0].map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
      for (let i = 1; i < matrix.length; i += 1) {
        const cols = matrix[i];
        const rowMap: Record<string, string> = {};
        headers.forEach((h, idx) => {
          rowMap[h] = (cols[idx] ?? '').trim();
        });
        const explicitTopicId = (rowMap.topic_id || rowMap.topicid || '').trim();
        const topicCode = (rowMap.topic || rowMap.lesson_code || '').trim();
        const externalCode = (rowMap.external_code || rowMap.externalcode || '').trim() || undefined;
        const resolved = resolveTopicId(i, explicitTopicId, topicCode, externalCode);
        const difficulty = (rowMap.difficulty ?? '').trim().toLowerCase() as Difficulty;
        const stem = normalizeEscapedNewlines(
          rowMap.stem || rowMap.question_text || rowMap.questiontext || '',
        ).trim();
        const options = [
          { id: 'A', text: normalizeEscapedNewlines(rowMap.option_a || rowMap.optiona || '').trim() },
          { id: 'B', text: normalizeEscapedNewlines(rowMap.option_b || rowMap.optionb || '').trim() },
          { id: 'C', text: normalizeEscapedNewlines(rowMap.option_c || rowMap.optionc || '').trim() },
          { id: 'D', text: normalizeEscapedNewlines(rowMap.option_d || rowMap.optiond || '').trim() },
        ].filter((o) => o.text.length > 0);
        const correctOptionId = (
          rowMap.correct_option_id ||
          rowMap.correct_option ||
          rowMap.correctoptionid ||
          rowMap.correctoption ||
          ''
        )
          .trim()
          .toUpperCase();
        const explanation = normalizeEscapedNewlines(rowMap.explanation ?? '').trim();
        const status = (
          rowMap.status === 'draft' || rowMap.status === 'archived'
            ? rowMap.status
            : 'published'
        ) as QuestionStatus;
        const tags = parseSemicolonTags(rowMap.tags);

        pushValidatedRow({
          rowNumber: i,
          topicId: resolved.topicId,
          topicCode: resolved.lessonCode ?? (topicCode || undefined),
          missingLesson: resolved.missing,
          difficulty,
          stem,
          options,
          correctOptionId,
          explanation,
          externalCode,
          status,
          tags,
        });
      }
    }

    const validCount = rows.filter((r) => r.isValid).length;
    return {
      preview: {
        format: input.format,
        totalRows: rows.length,
        validCount,
        invalidCount: rows.length - validCount,
        ...(missingLessons.length > 0 ? { missingLessons } : {}),
        rows,
      },
      validInputs,
    };
  }

  public async previewQuestionImport(input: {
    format: 'csv' | 'json';
    content: string;
    courseId?: string;
    defaultTopicId?: string;
  }): Promise<QuestionImportPreview> {
    await this.requireTeacher();
    return this.parseDemoImportItems(input).preview;
  }

  public async commitQuestionImport(
    input: QuestionImportCommitInput,
    options?: {
      onProgress?: (progress: {
        chunkIndex: number;
        totalChunks: number;
        importedSoFar: number;
        totalRows: number;
      }) => void;
    },
  ): Promise<QuestionImportCommitResult> {
    await this.requireTeacher();
    const { preview, validInputs } = this.parseDemoImportItems(input);
    if (input.courseId && (preview.missingLessons?.length ?? 0) > 0) {
      throw new Error(
        `Tệp nhập có ${preview.missingLessons!.length} câu hỏi chưa khớp bài học của Học phần.`,
      );
    }

    let insertedCount = 0;
    let updatedCount = 0;
    const statsMap = new Map<string, ImportLessonStat>();
    const lessonsByCode = new Map(
      this.demoCourseLessons
        .filter((l) => !input.courseId || l.courseId === input.courseId)
        .map((l) => [l.lessonCode, l]),
    );

    for (const item of validInputs) {
      const existing =
        input.courseId && item.externalCode
          ? this.demoQuestions.find(
              (q) =>
                q.externalCode === item.externalCode &&
                (q.courseId === input.courseId ||
                  this.findTopicLookup(q.topicId)?.course.id === input.courseId),
            )
          : undefined;
      if (existing) {
        await this.updateQuestion(existing.id, item);
        updatedCount += 1;
      } else {
        await this.createQuestion(item);
        insertedCount += 1;
      }
      if (item.lessonCode) {
        const lInfo = lessonsByCode.get(item.lessonCode);
        const cur = statsMap.get(item.lessonCode) ?? {
          lessonCode: item.lessonCode,
          lessonName: lInfo?.lessonName ?? item.lessonCode,
          insertedCount: 0,
          updatedCount: 0,
        };
        if (existing) cur.updatedCount += 1;
        else cur.insertedCount += 1;
        statsMap.set(item.lessonCode, cur);
      }
    }

    options?.onProgress?.({
      chunkIndex: 1,
      totalChunks: 1,
      importedSoFar: validInputs.length,
      totalRows: preview.totalRows,
    });
    return {
      format: input.format,
      totalRows: preview.totalRows,
      importedCount: validInputs.length,
      insertedCount,
      updatedCount,
      skippedInvalidCount: preview.invalidCount,
      chunksCommitted: validInputs.length > 0 ? 1 : 0,
      idempotencyKey: input.idempotencyKey,
      totalChunks: 1,
      chunkIndex: 0,
      chunkImportedCount: validInputs.length,
      ...(statsMap.size > 0
        ? {
            lessonStats: Array.from(statsMap.values()).sort((a, b) =>
              a.lessonCode.localeCompare(b.lessonCode),
            ),
          }
        : {}),
    };
  }

  public async createClass(input: ClassInput): Promise<ManagedClass> {
    const teacher = await this.requireTeacher();
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    const academicYear = input.academicYear.trim();
    const description = (input.description ?? '').trim();
    if (!code || !name || !academicYear) {
      throw new Error('Mã lớp, tên lớp và năm học không được để trống.');
    }
    if (
      this.demoClasses.some((c) => c.code.toUpperCase() === code)
    ) {
      throw new Error(`Mã lớp "${code}" đã tồn tại.`);
    }
    const created: ManagedClass = {
      id: createId('cls'),
      code,
      name,
      academicYear,
      description,
      ownerTeacherId: input.ownerTeacherId ?? teacher.id,
      ownerTeacherEmail: teacher.email,
      isArchived: false,
      createdAt: new Date().toISOString(),
    };
    this.demoClasses = [...this.demoClasses, created];
    return created;
  }

  public async updateClass(
    id: string,
    input: Partial<ClassInput>
  ): Promise<ManagedClass> {
    await this.requireTeacher();
    const idx = this.demoClasses.findIndex((c) => c.id === id);
    if (idx < 0) {
      throw new Error('Không tìm thấy lớp học.');
    }
    const cur = this.demoClasses[idx];
    const updated: ManagedClass = {
      ...cur,
      code: input.code !== undefined ? input.code.trim().toUpperCase() : cur.code,
      name: input.name !== undefined ? input.name.trim() : cur.name,
      academicYear:
        input.academicYear !== undefined
          ? input.academicYear.trim()
          : cur.academicYear,
      description:
        input.description !== undefined
          ? input.description.trim()
          : cur.description,
      ownerTeacherId:
        input.ownerTeacherId !== undefined
          ? input.ownerTeacherId
          : cur.ownerTeacherId,
    };
    this.demoClasses[idx] = updated;
    return updated;
  }

  public async archiveClass(id: string): Promise<ManagedClass> {
    await this.requireTeacher();
    const idx = this.demoClasses.findIndex((c) => c.id === id);
    if (idx < 0) {
      throw new Error('Không tìm thấy lớp học.');
    }
    this.demoClasses[idx] = { ...this.demoClasses[idx], isArchived: true };
    return this.demoClasses[idx];
  }

  public async listTeachers(): Promise<TeacherAccountSummary[]> {
    await this.requireTeacher();
    return this.store
      .getAllowlist()
      .filter((e) => e.role === 'teacher' || e.role === 'owner')
      .map((e) => ({
        id: e.id,
        email: e.email,
        displayName: e.displayName,
        role: e.role,
        accessStatus: e.status,
        assignedClassIds: e.classId ? [e.classId] : [],
      }));
  }

  public async assignTeacher(
    input: AssignTeacherInput
  ): Promise<TeacherAccountSummary> {
    const current = await this.requireTeacher();
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      throw new Error('Địa chỉ email giảng viên không hợp lệ.');
    }
    const allowlist = this.store.getAllowlist();
    const idx = allowlist.findIndex((e) => normalizeEmail(e.email) === email);
    const now = new Date().toISOString();
    const targetRole = input.role === 'student' ? 'student' : 'teacher';
    const classId =
      input.assignClassIds?.[0] ?? this.demoClasses[0]?.id ?? 'cls-yk24a';

    let savedEntry: AllowlistEntry;
    if (idx >= 0) {
      savedEntry = {
        ...allowlist[idx],
        role: targetRole,
        status: 'active',
        displayName: input.displayName?.trim() || allowlist[idx].displayName,
        classId,
      };
      allowlist[idx] = savedEntry;
      this.store.saveAllowlist(allowlist);
    } else {
      savedEntry = {
        id: createId('al'),
        email,
        displayName: input.displayName?.trim() || email.split('@')[0],
        classId,
        role: targetRole,
        status: 'active',
        createdAt: now,
        approvedAt: now,
        approvedBy: current.email,
      };
      this.store.saveAllowlist([savedEntry, ...allowlist]);
    }
    return {
      id: savedEntry.id,
      email: savedEntry.email,
      displayName: savedEntry.displayName,
      role: savedEntry.role,
      accessStatus: savedEntry.status,
      assignedClassIds: input.assignClassIds ?? [classId],
    };
  }

  public async createCourse(input: CourseSetupInput): Promise<Course> {
    const teacher = await this.requireTeacher();
    const created: Course = {
      id: createId('course'),
      code: input.code.trim().toUpperCase(),
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      instructorName: input.instructorName?.trim() || teacher.displayName,
      allowedClassIds: input.classIds ?? [],
      chapters: [],
    };
    this.demoCourses = [...this.demoCourses, created];
    return created;
  }

  public async setCourseClasses(
    courseId: string,
    classIds: string[]
  ): Promise<void> {
    await this.requireTeacher();
    const course = this.demoCourses.find((c) => c.id === courseId);
    if (!course) {
      throw new Error('Không tìm thấy khóa học.');
    }
    course.allowedClassIds = [...classIds];
  }

  public async createChapter(
    input: ChapterSetupInput
  ): Promise<{ id: string; title: string; order: number }> {
    await this.requireTeacher();
    const course = this.demoCourses.find((c) => c.id === input.courseId);
    if (!course) {
      throw new Error('Không tìm thấy khóa học.');
    }
    const chapter = {
      id: createId('chap'),
      title: input.title.trim(),
      order: input.order ?? course.chapters.length + 1,
      lessons: [],
    };
    course.chapters = [...course.chapters, chapter];
    return {
      id: chapter.id,
      title: chapter.title,
      order: chapter.order,
    };
  }

  public async createLesson(
    input: LessonSetupInput
  ): Promise<{ id: string; title: string; summary: string }> {
    await this.requireTeacher();
    for (const course of this.demoCourses) {
      const ch = course.chapters.find((c) => c.id === input.chapterId);
      if (ch) {
        const lesson = {
          id: createId('les'),
          title: input.title.trim(),
          summary: (input.summary ?? '').trim(),
          topics: [],
        };
        ch.lessons = [...ch.lessons, lesson];
        return {
          id: lesson.id,
          title: lesson.title,
          summary: lesson.summary,
        };
      }
    }
    throw new Error('Không tìm thấy chương học.');
  }

  public async createTopic(input: TopicSetupInput): Promise<Topic> {
    await this.requireTeacher();
    const course = this.demoCourses.find((c) => c.id === input.courseId);
    const ch = course?.chapters.find((c) => c.id === input.chapterId);
    const les = ch?.lessons.find((l) => l.id === input.lessonId);
    if (!course || !ch || !les) {
      throw new Error('Không tìm thấy bài học hoặc chương học.');
    }
    const topic: Topic = {
      id: createId('topic'),
      courseId: course.id,
      chapterId: ch.id,
      lessonId: les.id,
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      estimatedMinutes: input.estimatedMinutes ?? 15,
      defaultQuestionCount: input.defaultQuestionCount,
      ...(input.defaultEasyRatio !== undefined &&
      input.defaultMediumRatio !== undefined &&
      input.defaultHardRatio !== undefined
        ? {
            defaultRatios: {
              easy: input.defaultEasyRatio,
              medium: input.defaultMediumRatio,
              hard: input.defaultHardRatio,
            },
          }
        : {}),
      defaultPassThresholdPercent: input.defaultPassThresholdPercent,
    };
    les.topics = [...les.topics, topic];
    return topic;
  }

  private ensureLinkedDemoClassForStudentClass(
    sc: StudentClass,
    actor: AppUser,
    nowIso: string,
  ): string {
    if (sc.linkedClassId) {
      const byId = this.demoClasses.find((c) => c.id === sc.linkedClassId);
      if (byId) return byId.id;
    }
    const normalizedCode = normalizeStudentClassCode(sc.code);
    const byCode = this.demoClasses.find(
      (c) => normalizeStudentClassCode(c.code) === normalizedCode,
    );
    if (byCode) {
      sc.linkedClassId = byCode.id;
      return byCode.id;
    }
    const slug = normalizedCode
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cls';
    const created: ManagedClass = {
      id: createId(`cls-${slug}`),
      code: sc.code,
      name: sc.name,
      academicYear: '2026-2027',
      description: `Lớp đồng bộ từ Lớp SV ${sc.code}`,
      ownerTeacherId: actor.id,
      ownerTeacherEmail: actor.email,
      isArchived: false,
      createdAt: nowIso,
    };
    this.demoClasses = [...this.demoClasses, created];
    sc.linkedClassId = created.id;
    return created.id;
  }

  private syncMockMemberToAllowlist(params: {
    linkedClassId: string;
    email: string;
    lastName?: string;
    firstName?: string;
    fullName: string;
    studentCode: string;
    status: StudentMemberStatus;
    actorEmail: string;
    nowIso: string;
    preserveExistingBlockedAllowlist?: boolean;
  }): void {
    const entries = this.store.getAllowlist();
    const normEmail = normalizeEmail(params.email);
    const parts = resolveVietnameseNameParts({
      lastName: params.lastName,
      firstName: params.firstName,
      fullName: params.fullName,
    });
    const fullName = parts.fullName || params.fullName;
    const idx = entries.findIndex(
      (e) => normalizeEmail(e.email) === normEmail && e.classId === params.linkedClassId,
    );
    if (idx >= 0) {
      const cur = entries[idx];
      const nextStatus: StudentMemberStatus =
        params.preserveExistingBlockedAllowlist && cur.status === 'blocked'
          ? 'blocked'
          : params.status;
      entries[idx] = {
        ...cur,
        lastName: parts.lastName,
        firstName: parts.firstName,
        displayName: fullName,
        studentCode: params.studentCode,
        status: nextStatus,
        approvedAt:
          nextStatus === 'active' ? cur.approvedAt ?? params.nowIso : cur.approvedAt,
        approvedBy:
          nextStatus === 'active' ? cur.approvedBy ?? params.actorEmail : cur.approvedBy,
      };
      this.store.saveAllowlist([...entries]);
    } else {
      const entry: AllowlistEntry = {
        id: createId('al'),
        email: normEmail,
        lastName: parts.lastName,
        firstName: parts.firstName,
        displayName: fullName,
        studentCode: params.studentCode,
        classId: params.linkedClassId,
        role: 'student',
        status: params.status,
        createdAt: params.nowIso,
        approvedAt: params.status === 'active' ? params.nowIso : null,
        approvedBy: params.status === 'active' ? params.actorEmail : null,
      };
      this.store.saveAllowlist([entry, ...entries]);
    }
  }

  public async listStudentClasses(): Promise<StudentClass[]> {
    await this.requireTeacher();
    return this.demoStudentClasses.map((sc) => ({
      ...sc,
      accountCount: this.demoStudentMembers.filter(
        (m) => m.studentClassId === sc.id && m.status === 'active',
      ).length,
    }));
  }

  public async createStudentClass(input: StudentClassInput): Promise<StudentClass> {
    const actor = await this.requireTeacher();
    const nowIso = new Date().toISOString();
    const code = normalizeStudentClassCode(input.code);
    const name = input.name.trim();
    const created: StudentClass = {
      id: createId('sc'),
      code,
      name,
      declaredSize: input.declaredSize,
      accountCount: 0,
      createdBy: actor.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.ensureLinkedDemoClassForStudentClass(created, actor, nowIso);
    this.demoStudentClasses = [created, ...this.demoStudentClasses];
    return created;
  }

  public async updateStudentClass(
    id: string,
    input: Partial<StudentClassInput>,
  ): Promise<StudentClass> {
    await this.requireTeacher();
    const idx = this.demoStudentClasses.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error('Không tìm thấy Lớp SV.');
    const cur = this.demoStudentClasses[idx];
    const updated: StudentClass = {
      ...cur,
      code: input.code ? normalizeStudentClassCode(input.code) : cur.code,
      name: input.name ? input.name.trim() : cur.name,
      declaredSize: input.declaredSize ?? cur.declaredSize,
      updatedAt: new Date().toISOString(),
    };
    this.demoStudentClasses[idx] = updated;
    if (updated.linkedClassId) {
      this.demoClasses = this.demoClasses.map((c) =>
        c.id === updated.linkedClassId
          ? { ...c, code: updated.code, name: updated.name }
          : c,
      );
    }
    return updated;
  }

  public async deleteStudentClass(id: string): Promise<void> {
    await this.requireTeacher();
    const target = this.demoStudentClasses.find((c) => c.id === id);
    this.demoStudentClasses = this.demoStudentClasses.filter((c) => c.id !== id);
    this.demoStudentMembers = this.demoStudentMembers.filter((m) => m.studentClassId !== id);
    if (target?.linkedClassId) {
      const remaining = this.store
        .getAllowlist()
        .filter((e) => !(e.classId === target.linkedClassId && e.role === 'student'));
      this.store.saveAllowlist(remaining);
    }
  }

  public async listStudentClassMembers(studentClassId: string): Promise<StudentClassMember[]> {
    await this.requireTeacher();
    return this.demoStudentMembers.filter((m) => m.studentClassId === studentClassId);
  }

  public async addStudentClassMember(
    studentClassId: string,
    input: StudentClassMemberInput,
  ): Promise<StudentClassMember> {
    const actor = await this.requireTeacher();
    const sc = this.demoStudentClasses.find((c) => c.id === studentClassId);
    if (!sc) throw new Error('Không tìm thấy Lớp SV.');
    const nowIso = new Date().toISOString();
    const linkedClassId = this.ensureLinkedDemoClassForStudentClass(sc, actor, nowIso);
    const status: StudentMemberStatus =
      input.status === 'blocked'
        ? 'blocked'
        : input.status === 'pending'
          ? 'pending'
          : 'active';
    const nameParts = resolveVietnameseNameParts({
      lastName: input.lastName,
      firstName: input.firstName,
      fullName: input.fullName,
    });
    const member: StudentClassMember = {
      id: createId('scm'),
      studentClassId,
      studentCode: input.studentCode.trim(),
      lastName: nameParts.lastName,
      firstName: nameParts.firstName,
      fullName: nameParts.fullName || input.fullName.trim(),
      email: normalizeEmail(input.email),
      status,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.demoStudentMembers = [...this.demoStudentMembers, member];
    this.syncMockMemberToAllowlist({
      linkedClassId,
      email: member.email,
      lastName: member.lastName,
      firstName: member.firstName,
      fullName: member.fullName,
      studentCode: member.studentCode,
      status: member.status,
      actorEmail: actor.email,
      nowIso,
    });
    return member;
  }

  public async bulkAddStudentClassMembers(
    studentClassId: string,
    rawText: string,
  ): Promise<BulkStudentClassMembersResult> {
    const actor = await this.requireTeacher();
    const sc = this.demoStudentClasses.find((c) => c.id === studentClassId);
    if (!sc) throw new Error('Không tìm thấy Lớp SV.');
    const parsed = validateAndParseStudentMemberLines(rawText);
    const added: StudentClassMember[] = [];
    const skippedDuplicates: string[] = [];
    const existingEmails = new Set(
      this.demoStudentMembers
        .filter((m) => m.studentClassId === studentClassId)
        .map((m) => m.email),
    );
    const nowIso = new Date().toISOString();
    const linkedClassId = this.ensureLinkedDemoClassForStudentClass(sc, actor, nowIso);
    for (const row of parsed.members) {
      if (existingEmails.has(row.email)) {
        skippedDuplicates.push(row.email);
        continue;
      }
      existingEmails.add(row.email);
      const member: StudentClassMember = {
        id: createId('scm'),
        studentClassId,
        studentCode: row.studentCode,
        lastName: row.lastName,
        firstName: row.firstName,
        fullName: row.fullName,
        email: row.email,
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      added.push(member);
      this.syncMockMemberToAllowlist({
        linkedClassId,
        email: member.email,
        lastName: member.lastName,
        firstName: member.firstName,
        fullName: member.fullName,
        studentCode: member.studentCode,
        status: 'active',
        actorEmail: actor.email,
        nowIso,
        preserveExistingBlockedAllowlist: true,
      });
    }
    this.demoStudentMembers = [...this.demoStudentMembers, ...added];
    return { added, skippedDuplicates, errors: parsed.errors };
  }

  public async bulkImportStudentRosterCsv(
    input: BulkStudentRosterImportInput,
  ): Promise<BulkStudentRosterImportResult> {
    const actor = await this.requireTeacher();
    const initialStatus: RosterImportInitialStatus =
      input.initialStatus === 'active' ? 'active' : 'pending';
    const parsed = validateAndParseStudentRoster4Col(input.rawText);
    if (parsed.errors.length > 0) {
      throw new Error(parsed.errors.map((e) => e.message).join(' | '));
    }
    if (parsed.rows.length === 0) {
      throw new Error('Không tìm thấy dòng sinh viên hợp lệ để nhập.');
    }

    const nowIso = new Date().toISOString();
    const rowsByClassCode = new Map<string, typeof parsed.rows>();
    for (const row of parsed.rows) {
      const list = rowsByClassCode.get(row.classCode) ?? [];
      list.push(row);
      rowsByClassCode.set(row.classCode, list);
    }

    const createdClasses: StudentClass[] = [];
    const classSummaries: BulkStudentRosterClassSummary[] = [];
    const skippedDuplicates: string[] = [];
    let addedCount = 0;

    for (const [classCode, classRows] of rowsByClassCode.entries()) {
      let sc = this.demoStudentClasses.find(
        (c) => normalizeStudentClassCode(c.code) === classCode,
      );
      let createdNew = false;
      if (!sc) {
        sc = {
          id: createId('sc'),
          code: classCode,
          name: classCode,
          declaredSize: classRows.length,
          accountCount: 0,
          createdBy: actor.id,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.demoStudentClasses = [sc, ...this.demoStudentClasses];
        createdNew = true;
      }
      const linkedClassId = this.ensureLinkedDemoClassForStudentClass(sc, actor, nowIso);
      if (createdNew) {
        createdClasses.push({
          ...sc,
          accountCount: initialStatus === 'active' ? classRows.length : 0,
          linkedClassId,
        });
      }

      const existingEmails = new Set(
        this.demoStudentMembers
          .filter((m) => m.studentClassId === sc.id)
          .map((m) => m.email.toLowerCase()),
      );
      const existingCodes = new Set(
        this.demoStudentMembers
          .filter((m) => m.studentClassId === sc.id)
          .map((m) => m.studentCode.toUpperCase()),
      );

      let classAddedCount = 0;
      let classSkippedCount = 0;
      for (const row of classRows) {
        if (existingEmails.has(row.email) || existingCodes.has(row.studentCode.toUpperCase())) {
          skippedDuplicates.push(`${classCode}: ${row.studentCode} (${row.email})`);
          classSkippedCount += 1;
          continue;
        }
        existingEmails.add(row.email);
        existingCodes.add(row.studentCode.toUpperCase());
        const member: StudentClassMember = {
          id: createId('scm'),
          studentClassId: sc.id,
          studentCode: row.studentCode,
          lastName: row.lastName,
          firstName: row.firstName,
          fullName: row.fullName,
          email: row.email,
          status: initialStatus,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.demoStudentMembers = [...this.demoStudentMembers, member];
        this.syncMockMemberToAllowlist({
          linkedClassId,
          email: row.email,
          lastName: row.lastName,
          firstName: row.firstName,
          fullName: row.fullName,
          studentCode: row.studentCode,
          status: initialStatus,
          actorEmail: actor.email,
          nowIso,
          preserveExistingBlockedAllowlist: true,
        });
        classAddedCount += 1;
      }

      addedCount += classAddedCount;
      classSummaries.push({
        studentClassId: sc.id,
        linkedClassId,
        code: sc.code,
        name: sc.name,
        createdNew,
        addedCount: classAddedCount,
        updatedCount: 0,
        skippedCount: classSkippedCount,
      });
    }

    return {
      initialStatus,
      totalProcessed: parsed.rows.length,
      addedCount,
      updatedCount: 0,
      skippedDuplicates,
      createdClasses,
      classSummaries,
      errors: parsed.errors,
    };
  }

  public async acceptAllPendingStudentClassMembers(
    studentClassId: string,
  ): Promise<AcceptStudentClassMembersResult> {
    const actor = await this.requireTeacher();
    const sc = this.demoStudentClasses.find((c) => c.id === studentClassId);
    if (!sc) throw new Error('Không tìm thấy Lớp SV.');
    const nowIso = new Date().toISOString();
    const linkedClassId = this.ensureLinkedDemoClassForStudentClass(sc, actor, nowIso);
    let acceptedCount = 0;
    this.demoStudentMembers = this.demoStudentMembers.map((m) => {
      if (m.studentClassId === studentClassId && m.status === 'pending') {
        acceptedCount += 1;
        this.syncMockMemberToAllowlist({
          linkedClassId,
          email: m.email,
          lastName: m.lastName,
          firstName: m.firstName,
          fullName: m.fullName,
          studentCode: m.studentCode,
          status: 'active',
          actorEmail: actor.email,
          nowIso,
        });
        return { ...m, status: 'active' as const, updatedAt: nowIso };
      }
      return m;
    });
    return {
      studentClassId,
      acceptedCount,
      members: this.demoStudentMembers.filter((m) => m.studentClassId === studentClassId),
    };
  }

  public async updateStudentClassMember(
    studentClassId: string,
    memberId: string,
    input: Partial<StudentClassMemberInput>,
  ): Promise<StudentClassMember> {
    const actor = await this.requireTeacher();
    const sc = this.demoStudentClasses.find((c) => c.id === studentClassId);
    if (!sc) throw new Error('Không tìm thấy Lớp SV.');
    const idx = this.demoStudentMembers.findIndex(
      (m) => m.id === memberId && m.studentClassId === studentClassId,
    );
    if (idx < 0) throw new Error('Không tìm thấy sinh viên.');
    const cur = this.demoStudentMembers[idx];
    const nowIso = new Date().toISOString();
    const linkedClassId = this.ensureLinkedDemoClassForStudentClass(sc, actor, nowIso);
    const hasNameUpdate =
      input.lastName !== undefined || input.firstName !== undefined || input.fullName !== undefined;
    const resolvedName = hasNameUpdate
      ? resolveVietnameseNameParts({
          lastName: input.lastName,
          firstName: input.firstName,
          fullName: input.fullName?.trim() || cur.fullName,
        })
      : { lastName: cur.lastName, firstName: cur.firstName, fullName: cur.fullName };
    const updated: StudentClassMember = {
      ...cur,
      studentCode: input.studentCode?.trim() || cur.studentCode,
      lastName: resolvedName.lastName,
      firstName: resolvedName.firstName,
      fullName: resolvedName.fullName || cur.fullName,
      email: input.email ? normalizeEmail(input.email) : cur.email,
      status: input.status ?? cur.status,
      updatedAt: nowIso,
    };
    this.demoStudentMembers[idx] = updated;
    if (updated.email !== cur.email) {
      this.store.saveAllowlist(
        this.store
          .getAllowlist()
          .filter(
            (e) =>
              !(
                normalizeEmail(e.email) === normalizeEmail(cur.email) &&
                e.classId === linkedClassId
              ),
          ),
      );
    }
    this.syncMockMemberToAllowlist({
      linkedClassId,
      email: updated.email,
      lastName: updated.lastName,
      firstName: updated.firstName,
      fullName: updated.fullName,
      studentCode: updated.studentCode,
      status: updated.status,
      actorEmail: actor.email,
      nowIso,
    });
    return updated;
  }

  public async deleteStudentClassMember(studentClassId: string, memberId: string): Promise<void> {
    await this.requireTeacher();
    const sc = this.demoStudentClasses.find((c) => c.id === studentClassId);
    const target = this.demoStudentMembers.find(
      (m) => m.id === memberId && m.studentClassId === studentClassId,
    );
    this.demoStudentMembers = this.demoStudentMembers.filter(
      (m) => !(m.id === memberId && m.studentClassId === studentClassId),
    );
    if (target && sc?.linkedClassId) {
      this.store.saveAllowlist(
        this.store
          .getAllowlist()
          .filter(
            (e) =>
              !(
                normalizeEmail(e.email) === normalizeEmail(target.email) &&
                e.classId === sc.linkedClassId
              ),
          ),
      );
    }
  }

  public async listTeacherCourses(): Promise<Course[]> {
    const actor = await this.requireTeacher();
    const bankRoleMap = this.getDemoCourseBankRoleMap(actor);
    const sectionCourseIds = this.getDemoSectionCourseIds(actor);
    return this.demoCourses
      .filter(
        (c) =>
          actor.role === 'owner' ||
          bankRoleMap.has(c.id) ||
          sectionCourseIds.has(c.id),
      )
      .map((c) => {
        const lockedSet = new Set(this.demoCourseLockedTopicIds[c.id] ?? []);
        const courseLessons = this.demoCourseLessons
          .filter((l) => l.courseId === c.id)
          .map((l) => ({
            ...l,
            isLocked: lockedSet.has(l.backingTopicId) || Boolean(l.isLocked),
            questionCount: this.demoQuestions.filter((q) => q.topicId === l.backingTopicId).length,
          }));
        const topicIds = new Set(
          c.chapters.flatMap((ch) => ch.lessons.flatMap((les) => les.topics.map((t) => t.id))),
        );
        return {
          ...c,
          lockedTopicIds: Array.from(lockedSet),
          courseLessons,
          questionCount: this.demoQuestions.filter((q) => topicIds.has(q.topicId)).length,
          bankPermissionRole:
            actor.role === 'owner' ? 'reviewer' : (bankRoleMap.get(c.id) ?? null),
        };
      });
  }

  public async updateCourse(id: string, input: Partial<CourseSetupInput>): Promise<Course> {
    await this.requireTeacher();
    const idx = this.demoCourses.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error('Không tìm thấy Học phần.');
    const cur = this.demoCourses[idx];
    const updated: Course = {
      ...cur,
      code: input.code ? input.code.trim().toUpperCase() : cur.code,
      title: input.title ? input.title.trim() : cur.title,
      description: input.description !== undefined ? input.description.trim() : cur.description,
      instructorName:
        input.instructorName !== undefined ? input.instructorName.trim() : cur.instructorName,
      plannedLessonCount: input.plannedLessonCount ?? cur.plannedLessonCount,
    };
    this.demoCourses[idx] = updated;
    return updated;
  }

  public async getCourseLessons(courseId: string): Promise<CourseLesson[]> {
    await this.requireTeacher();
    const lockedSet = new Set(this.demoCourseLockedTopicIds[courseId] ?? []);
    return this.demoCourseLessons
      .filter((l) => l.courseId === courseId)
      .map((l) => ({
        ...l,
        isLocked: lockedSet.has(l.backingTopicId) || Boolean(l.isLocked),
        questionCount: this.demoQuestions.filter((q) => q.topicId === l.backingTopicId).length,
      }));
  }

  public async updateCourseLessonLock(
    courseId: string,
    topicId: string,
    isLocked: boolean,
  ): Promise<{ courseId: string; lockedTopicIds: string[] }> {
    await this.requireTeacher();
    const course = this.demoCourses.find((c) => c.id === courseId);
    if (!course) throw new Error('Không tìm thấy Học phần.');
    const current = new Set(this.demoCourseLockedTopicIds[courseId] ?? []);
    if (isLocked) {
      current.add(topicId);
    } else {
      current.delete(topicId);
    }
    const lockedTopicIds = Array.from(current);
    this.demoCourseLockedTopicIds[courseId] = lockedTopicIds;
    this.demoCourseLessons = this.demoCourseLessons.map((l) =>
      l.courseId === courseId && l.backingTopicId === topicId
        ? { ...l, isLocked }
        : l,
    );
    return { courseId, lockedTopicIds };
  }

  public async syncCourseLessons(
    courseId: string,
    rawLines: string,
  ): Promise<CourseLessonsSyncResult> {
    await this.requireTeacher();
    const course = this.demoCourses.find((c) => c.id === courseId);
    if (!course) throw new Error('Không tìm thấy Học phần.');
    const parsed = validateAndParseLessonLines(rawLines);
    if (parsed.errors.length > 0) {
      throw new Error(parsed.errors.map((e) => e.message).join(' | '));
    }
    const nowIso = new Date().toISOString();
    if (course.chapters.length === 0) {
      course.chapters.push({
        id: createId('ch'),
        title: `Nội dung ${course.title}`,
        order: 1,
        lessons: [{ id: createId('les'), title: 'Danh sách bài học', summary: '', topics: [] }],
      });
    } else if (course.chapters[0].lessons.length === 0) {
      course.chapters[0].lessons.push({
        id: createId('les'),
        title: 'Danh sách bài học',
        summary: '',
        topics: [],
      });
    }
    const containerChapter = course.chapters[0];
    const containerLesson = containerChapter.lessons[0];
    const existingByCode = new Map(
      this.demoCourseLessons.filter((l) => l.courseId === courseId).map((l) => [l.lessonCode, l]),
    );
    const nextList: CourseLesson[] = [];
    for (const item of parsed.lessons) {
      const existing = existingByCode.get(item.lessonCode);
      if (existing) {
        const t = this.findTopicLookup(existing.backingTopicId)?.topic;
        if (t) t.title = `${item.lessonCode} - ${item.lessonName}`;
        nextList.push({
          ...existing,
          lessonName: item.lessonName,
          sortOrder: item.sortOrder,
          updatedAt: nowIso,
        });
      } else {
        const backingTopicId = createId('topic');
        containerLesson.topics.push({
          id: backingTopicId,
          courseId,
          chapterId: containerChapter.id,
          lessonId: containerLesson.id,
          title: `${item.lessonCode} - ${item.lessonName}`,
          description: '',
          estimatedMinutes: 15,
        });
        nextList.push({
          id: createId('cl'),
          courseId,
          lessonCode: item.lessonCode,
          lessonName: item.lessonName,
          sortOrder: item.sortOrder,
          backingTopicId,
          questionCount: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
    this.demoCourseLessons = [
      ...this.demoCourseLessons.filter((l) => l.courseId !== courseId),
      ...nextList,
    ];
    course.plannedLessonCount = nextList.length;
    return {
      courseId,
      plannedLessonCount: nextList.length,
      lessons: await this.getCourseLessons(courseId),
    };
  }

  private getDemoSectionRoleMap(actor: AppUser): Map<string, SectionTeacherRole> {
    const nowIso = new Date().toISOString();
    const map = new Map<string, SectionTeacherRole>();
    for (const sec of this.demoSections) {
      const assigned = this.demoSectionTeachers.get(sec.id) ?? [];
      const match = assigned.find(
        (t) =>
          (t.teacherUserId === actor.id || t.email.toLowerCase() === actor.email.toLowerCase()) &&
          (!t.expiresAt || t.expiresAt > nowIso),
      );
      if (match) {
        map.set(sec.id, match.sectionRole ?? 'lead');
      }
    }
    return map;
  }

  private getDemoCourseBankRoleMap(actor: AppUser): Map<string, CourseBankPermissionRole> {
    const nowIso = new Date().toISOString();
    const map = new Map<string, CourseBankPermissionRole>();
    for (const [courseId, perms] of this.demoCourseBankPermissions.entries()) {
      const match = perms.find(
        (p) =>
          (p.teacherUserId === actor.id || p.email.toLowerCase() === actor.email.toLowerCase()) &&
          (!p.expiresAt || p.expiresAt > nowIso),
      );
      if (match) {
        map.set(courseId, match.permissionRole);
      }
    }
    return map;
  }

  private getDemoSectionCourseIds(actor: AppUser): Set<string> {
    const roleMap = this.getDemoSectionRoleMap(actor);
    const set = new Set<string>();
    for (const sec of this.demoSections) {
      if (roleMap.has(sec.id)) {
        set.add(sec.courseId);
      }
    }
    return set;
  }

  private getDemoAuthorizedSectionIds(actor: AppUser): Set<string> | null {
    if (actor.role === 'owner') {
      return null;
    }
    return new Set(this.getDemoSectionRoleMap(actor).keys());
  }

  private assertDemoSectionManage(actor: AppUser, sectionId: string): void {
    if (actor.role === 'owner') return;
    const role = this.getDemoSectionRoleMap(actor).get(sectionId);
    if (!role) {
      throw new Error('Bạn chỉ có quyền thao tác với Lớp học phần được phân công.');
    }
    if (role === 'viewer') {
      throw new Error('Tài khoản của bạn chỉ có quyền xem (Viewer) tại Lớp học phần này.');
    }
  }

  private recordDemoAudit(
    actor: AppUser,
    action: string,
    targetType: AuditLogRecord['targetType'],
    targetId: string,
    metadata?: Record<string, unknown>,
  ): void {
    this.demoAuditLogs.unshift({
      id: createId('audit'),
      actorUserId: actor.id,
      actorEmail: actor.email,
      action,
      targetType,
      targetId,
      metadata: metadata ?? null,
      createdAt: new Date().toISOString(),
    });
  }

  public async listCourseSections(): Promise<CourseSection[]> {
    const actor = await this.requireTeacher();
    const roleMap = actor.role === 'owner' ? null : this.getDemoSectionRoleMap(actor);
    return this.demoSections
      .filter((sec) => roleMap === null || roleMap.has(sec.id))
      .map((sec) => {
        const course = this.demoCourses.find((c) => c.id === sec.courseId);
        return {
          ...sec,
          courseCode: course?.code,
          courseTitle: course?.title,
          assignedTeachers: [...(this.demoSectionTeachers.get(sec.id) ?? [])],
          currentUserSectionRole:
            actor.role === 'owner' ? 'owner' : (roleMap?.get(sec.id) ?? null),
          accountCount: this.demoSectionEnrollments.filter(
            (e) => e.sectionId === sec.id && e.status === 'active',
          ).length,
        };
      });
  }

  public async createCourseSection(input: CourseSectionInput): Promise<CourseSection> {
    const actor = await this.requireTeacher();
    const course = this.demoCourses.find((c) => c.id === input.courseId);
    if (!course) throw new Error('Không tìm thấy Học phần.');
    const nowIso = new Date().toISOString();
    const created: CourseSection = {
      id: createId('sec'),
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      courseId: input.courseId,
      courseCode: course.code,
      courseTitle: course.title,
      declaredSize: input.declaredSize,
      accountCount: 0,
      status: input.status ?? 'active',
      unlockedTopicIds:
        input.unlockedTopicIds !== undefined ? input.unlockedTopicIds : null,
      createdBy: actor.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.demoSections = [created, ...this.demoSections];
    return created;
  }

  public async updateCourseSection(
    id: string,
    input: Partial<CourseSectionInput>,
  ): Promise<CourseSection> {
    const actor = await this.requireTeacher();
    this.assertDemoSectionManage(actor, id);
    const idx = this.demoSections.findIndex((s) => s.id === id);
    if (idx < 0) throw new Error('Không tìm thấy Lớp học phần.');
    const cur = this.demoSections[idx];
    const updated: CourseSection = {
      ...cur,
      code: input.code ? input.code.trim().toUpperCase() : cur.code,
      name: input.name ? input.name.trim() : cur.name,
      courseId: input.courseId ?? cur.courseId,
      declaredSize: input.declaredSize ?? cur.declaredSize,
      status: input.status ?? cur.status,
      unlockedTopicIds:
        input.unlockedTopicIds !== undefined
          ? input.unlockedTopicIds
          : cur.unlockedTopicIds ?? null,
      updatedAt: new Date().toISOString(),
    };
    this.demoSections[idx] = updated;
    return updated;
  }

  public async deleteCourseSection(id: string): Promise<void> {
    const actor = await this.requireTeacher();
    this.assertDemoSectionManage(actor, id);
    this.demoSections = this.demoSections.filter((s) => s.id !== id);
    this.demoSectionEnrollments = this.demoSectionEnrollments.filter((e) => e.sectionId !== id);
    this.demoSectionTeachers.delete(id);
  }

  public async listSectionEnrollments(sectionId: string): Promise<SectionEnrollment[]> {
    const actor = await this.requireTeacher();
    const authorized = this.getDemoAuthorizedSectionIds(actor);
    if (authorized !== null && !authorized.has(sectionId)) {
      throw new Error('Bạn chỉ có quyền xem Lớp học phần được phân công.');
    }
    return this.demoSectionEnrollments.filter((e) => e.sectionId === sectionId);
  }

  public async enrollSectionFromClass(
    sectionId: string,
    input: EnrollFromClassInput,
  ): Promise<EnrollFromClassResult> {
    const actor = await this.requireTeacher();
    this.assertDemoSectionManage(actor, sectionId);
    const candidates = this.demoStudentMembers.filter((m) => {
      if (m.studentClassId !== input.studentClassId) return false;
      if (input.mode === 'selected') {
        return (input.memberIds ?? []).includes(m.id);
      }
      return m.status === 'active';
    });
    const existingEmails = new Set(
      this.demoSectionEnrollments
        .filter((e) => e.sectionId === sectionId)
        .map((e) => e.email),
    );
    const enrolled: SectionEnrollment[] = [];
    const skippedDuplicates: string[] = [];
    const nowIso = new Date().toISOString();
    for (const m of candidates) {
      if (existingEmails.has(m.email)) {
        skippedDuplicates.push(m.email);
        continue;
      }
      existingEmails.add(m.email);
      enrolled.push({
        id: createId('se'),
        sectionId,
        studentMemberId: m.id,
        email: m.email,
        studentCode: m.studentCode,
        lastName: m.lastName,
        firstName: m.firstName,
        fullName: m.fullName,
        status: m.status === 'blocked' ? 'blocked' : 'active',
        unlockedTopicIds: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    this.demoSectionEnrollments = [...this.demoSectionEnrollments, ...enrolled];
    return { enrolled, skippedDuplicates };
  }

  public async updateSectionEnrollment(
    sectionId: string,
    enrollmentId: string,
    input: {
      status?: SectionEnrollment['status'];
      unlockedTopicIds?: string[] | null;
    },
  ): Promise<SectionEnrollment> {
    const actor = await this.requireTeacher();
    this.assertDemoSectionManage(actor, sectionId);
    const idx = this.demoSectionEnrollments.findIndex(
      (e) => e.id === enrollmentId && e.sectionId === sectionId,
    );
    if (idx < 0) throw new Error('Không tìm thấy sinh viên trong LHP.');
    const cur = this.demoSectionEnrollments[idx];
    const updated: SectionEnrollment = {
      ...cur,
      status: input.status ?? cur.status,
      unlockedTopicIds:
        input.unlockedTopicIds !== undefined
          ? input.unlockedTopicIds
          : cur.unlockedTopicIds ?? null,
      updatedAt: new Date().toISOString(),
    };
    this.demoSectionEnrollments[idx] = updated;
    return updated;
  }

  public async deleteSectionEnrollment(sectionId: string, enrollmentId: string): Promise<void> {
    const actor = await this.requireTeacher();
    this.assertDemoSectionManage(actor, sectionId);
    this.demoSectionEnrollments = this.demoSectionEnrollments.filter(
      (e) => !(e.id === enrollmentId && e.sectionId === sectionId),
    );
  }

  public async listSectionTeachers(sectionId: string): Promise<SectionTeacherAssignment[]> {
    const actor = await this.requireTeacher();
    const authorized = this.getDemoAuthorizedSectionIds(actor);
    if (authorized !== null && !authorized.has(sectionId)) {
      throw new Error('Bạn chỉ có quyền xem Lớp học phần được phân công.');
    }
    return [...(this.demoSectionTeachers.get(sectionId) ?? [])];
  }

  public async setSectionTeachers(
    sectionId: string,
    assignments: Array<string | SectionTeacherAssignmentInput>,
  ): Promise<SectionTeacherAssignment[]> {
    const actor = await this.requireTeacher();
    if (actor.role !== 'owner') {
      throw new Error('Chỉ Owner mới có quyền gán giảng viên cho Lớp học phần.');
    }
    const sec = this.demoSections.find((s) => s.id === sectionId);
    if (!sec) throw new Error('Không tìm thấy Lớp học phần.');
    const allowlist = this.store.getAllowlist();
    const nowIso = new Date().toISOString();
    const seen = new Set<string>();
    const next: SectionTeacherAssignment[] = [];
    for (const raw of assignments) {
      const normalized: SectionTeacherAssignmentInput =
        typeof raw === 'string'
          ? { teacherUserId: raw, sectionRole: 'lead', expiresAt: null }
          : raw;
      if (seen.has(normalized.teacherUserId)) continue;
      seen.add(normalized.teacherUserId);
      const found = allowlist.find(
        (a) =>
          a.id === normalized.teacherUserId &&
          (a.role === 'teacher' || a.role === 'owner') &&
          a.status === 'active',
      );
      if (found) {
        next.push({
          teacherUserId: found.id,
          email: found.email,
          displayName: found.displayName,
          sectionRole: normalized.sectionRole ?? 'lead',
          expiresAt: normalized.expiresAt ?? null,
          assignedAt: nowIso,
        });
      }
    }
    this.demoSectionTeachers.set(sectionId, next);
    this.recordDemoAudit(actor, 'section.teachers.updated', 'class', sectionId, {
      entityType: 'course_section',
      teacherCount: next.length,
    });
    return next;
  }

  public async listCourseBankPermissions(
    courseId: string,
  ): Promise<CourseBankPermissionAssignment[]> {
    const actor = await this.requireTeacher();
    if (actor.role !== 'owner') {
      throw new Error('Chỉ Owner mới có quyền xem phân quyền Ngân hàng câu hỏi.');
    }
    return [...(this.demoCourseBankPermissions.get(courseId) ?? [])];
  }

  public async setCourseBankPermissions(
    courseId: string,
    assignments: CourseBankPermissionInput[],
  ): Promise<CourseBankPermissionAssignment[]> {
    const actor = await this.requireTeacher();
    if (actor.role !== 'owner') {
      throw new Error('Chỉ Owner mới có quyền cập nhật phân quyền Ngân hàng câu hỏi.');
    }
    const course = this.demoCourses.find((c) => c.id === courseId);
    if (!course) throw new Error('Không tìm thấy Học phần.');
    const allowlist = this.store.getAllowlist();
    const nowIso = new Date().toISOString();
    const seen = new Set<string>();
    const next: CourseBankPermissionAssignment[] = [];
    for (const item of assignments) {
      if (seen.has(item.teacherUserId)) continue;
      seen.add(item.teacherUserId);
      const found = allowlist.find(
        (a) =>
          a.id === item.teacherUserId &&
          (a.role === 'teacher' || a.role === 'owner') &&
          a.status === 'active',
      );
      if (found) {
        next.push({
          courseId,
          teacherUserId: found.id,
          email: found.email,
          displayName: found.displayName,
          permissionRole: item.permissionRole === 'reviewer' ? 'reviewer' : 'contributor',
          expiresAt: item.expiresAt ?? null,
          assignedAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
    this.demoCourseBankPermissions.set(courseId, next);
    this.recordDemoAudit(actor, 'course.bank_permissions.updated', 'class', courseId, {
      entityType: 'course_bank_permissions',
      count: next.length,
    });
    return next;
  }

  public async createQuestionFlag(
    questionId: string,
    input: CreateQuestionFlagInput,
  ): Promise<QuestionFlagRecord> {
    const actor = await this.requireActiveUser();
    const q = this.demoQuestions.find((item) => item.id === questionId);
    if (!q) {
      throw new Error('Không tìm thấy câu hỏi cần báo lỗi.');
    }
    const lookup = this.findTopicLookup(q.topicId);
    const lessonMeta = this.demoCourseLessons.find(
      (l) => l.backingTopicId === q.topicId,
    );
    const created: QuestionFlagRecord = {
      id: createId('qf'),
      questionId: q.id,
      courseId: lookup?.course.id ?? q.courseId ?? this.demoCourses[0]?.id ?? 'course-research',
      courseCode: lookup?.course.code ?? undefined,
      courseTitle: lookup?.course.title ?? undefined,
      lessonCode: lessonMeta?.lessonCode ?? null,
      topicId: q.topicId,
      topicTitle: lookup?.topic.title ?? undefined,
      sectionId: input.sectionId ?? null,
      reportedByUserId: actor.id,
      reporterEmail: actor.email,
      reporterName: actor.displayName,
      reporterRole: actor.role,
      reasonCode: input.reasonCode,
      note: input.note?.trim() ?? '',
      status: 'open',
      resolvedByUserId: null,
      resolvedByEmail: null,
      resolvedByName: null,
      resolutionNote: null,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
      questionStemPreview: q.stem.slice(0, 180),
      questionExternalCode: q.externalCode ?? null,
    };
    this.demoQuestionFlags = [created, ...this.demoQuestionFlags];
    this.recordDemoAudit(actor, 'question.flag.created', 'question', q.id, {
      flagId: created.id,
      reasonCode: created.reasonCode,
      reporterRole: actor.role,
    });
    return created;
  }

  public async listMyQuestionFlags(params?: {
    status?: QuestionFlagStatus | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<StudentQuestionFlagPageResponse> {
    const actor = await this.requireActiveUser();
    const normActorEmail = normalizeEmail(actor.email);
    const ownFlags = this.demoQuestionFlags
      .filter(
        (f) =>
          f.reportedByUserId === actor.id ||
          normalizeEmail(f.reporterEmail ?? '') === normActorEmail,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const openCount = ownFlags.filter((f) => f.status === 'open').length;
    const resolvedCount = ownFlags.filter((f) => f.status === 'resolved').length;
    const dismissedCount = ownFlags.filter((f) => f.status === 'dismissed').length;

    const filtered =
      params?.status && params.status !== 'all'
        ? ownFlags.filter((f) => f.status === params.status)
        : ownFlags;

    const pageSize = Math.min(50, Math.max(1, Math.floor(Number(params?.pageSize) || 20)));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Math.floor(Number(params?.page) || 1)));

    return {
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
      total,
      openCount,
      resolvedCount,
      dismissedCount,
      page,
      pageSize,
    };
  }

  public async listQuestionFlags(
    params?: QuestionFlagQueryParams,
  ): Promise<QuestionFlagPageResponse> {
    const actor = await this.requireTeacher();
    const bankRoleMap = this.getDemoCourseBankRoleMap(actor);
    const sectionCourseIds = this.getDemoSectionCourseIds(actor);

    const visibleFlags = this.demoQuestionFlags.filter((f) => {
      if (actor.role !== 'owner') {
        const cid = f.courseId ?? '';
        if (!bankRoleMap.has(cid) && !sectionCourseIds.has(cid)) return false;
      }
      if (params?.courseId && f.courseId !== params.courseId) return false;
      if (params?.questionId && f.questionId !== params.questionId) return false;
      return true;
    });

    const openCount = visibleFlags.filter((f) => f.status === 'open').length;

    let rows = visibleFlags.filter((f) => {
      if (params?.status && params.status !== 'all' && f.status !== params.status) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params?.pageSize) || 20)));
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Math.floor(Number(params?.page) || 1)));
    return {
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      total,
      page,
      pageSize,
      openCount,
    };
  }

  public async resolveQuestionFlag(
    flagId: string,
    input: ResolveQuestionFlagInput,
  ): Promise<QuestionFlagRecord> {
    const actor = await this.requireTeacher();
    const idx = this.demoQuestionFlags.findIndex((f) => f.id === flagId);
    if (idx < 0) throw new Error('Không tìm thấy báo lỗi câu hỏi.');
    const cur = this.demoQuestionFlags[idx];
    if (actor.role !== 'owner') {
      const bankRole = cur.courseId ? this.getDemoCourseBankRoleMap(actor).get(cur.courseId) : null;
      if (bankRole !== 'reviewer') {
        throw new Error('Chỉ Owner hoặc Reviewer của học phần mới có quyền xử lý báo lỗi.');
      }
    }
    const nowIso = new Date().toISOString();
    const updated: QuestionFlagRecord = {
      ...cur,
      status: input.status,
      resolvedByUserId: actor.id,
      resolvedByEmail: actor.email,
      resolvedByName: actor.displayName,
      resolutionNote: input.resolutionNote?.trim() || null,
      resolvedAt: nowIso,
    };
    this.demoQuestionFlags[idx] = updated;
    this.recordDemoAudit(actor, 'question.flag.resolved', 'question', cur.questionId, {
      flagId,
      status: input.status,
    });
    return updated;
  }

  public async listAuditLogs(
    params?: AuditLogQueryParams,
  ): Promise<AuditLogPageResponse> {
    const actor = await this.requireTeacher();
    if (actor.role !== 'owner') {
      throw new Error('Chỉ Owner mới có quyền xem Nhật ký quản trị.');
    }
    const actionFilter = params?.action?.trim().toLowerCase() ?? '';
    const emailFilter = params?.actorEmail?.trim().toLowerCase() ?? '';
    let rows = this.demoAuditLogs.filter((log) => {
      if (params?.targetType && log.targetType !== params.targetType) return false;
      if (actionFilter && !log.action.toLowerCase().includes(actionFilter)) return false;
      if (emailFilter && !(log.actorEmail ?? '').toLowerCase().includes(emailFilter)) return false;
      if (params?.from && log.createdAt < params.from) return false;
      if (params?.to && log.createdAt > `${params.to}T23:59:59.999Z`) return false;
      return true;
    });
    rows = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params?.pageSize) || 20)));
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Math.floor(Number(params?.page) || 1)));
    return {
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      total,
      page,
      pageSize,
    };
  }

  private buildDemoAnalyticsContext(actor: AppUser, params: AnalyticsFilterParams = {}) {
    const scopeRole: 'teacher' | 'owner' = actor.role === 'owner' ? 'owner' : 'teacher';
    const mode: AnalyticsModeFilter =
      params.mode === 'exam' || params.mode === 'all' || params.mode === 'practice'
        ? params.mode
        : 'practice';
    const days = params.days === 7 || params.days === 30 ? params.days : null;
    const requestedCourseId = params.courseId?.trim() || null;
    const requestedSectionId = params.sectionId?.trim() || null;
    const requestedStudentClassId = params.studentClassId?.trim() || null;

    const authorized = this.getDemoAuthorizedSectionIds(actor);
    const visibleSections = this.demoSections.filter(
      (s) => authorized === null || authorized.has(s.id),
    );
    const visibleCourseIds = new Set(visibleSections.map((s) => s.courseId));
    const visibleCourses =
      authorized === null
        ? this.demoCourses
        : this.demoCourses.filter((c) => visibleCourseIds.has(c.id));

    if (requestedSectionId && !visibleSections.some((s) => s.id === requestedSectionId)) {
      throw new Error('Bạn không có quyền xem thống kê Lớp học phần này.');
    }
    if (requestedCourseId && !visibleCourses.some((c) => c.id === requestedCourseId)) {
      throw new Error('Bạn không có quyền xem thống kê Học phần này.');
    }

    let filteredSections = visibleSections;
    if (requestedCourseId) {
      filteredSections = filteredSections.filter((s) => s.courseId === requestedCourseId);
    }
    if (requestedSectionId) {
      filteredSections = filteredSections.filter((s) => s.id === requestedSectionId);
    }

    const filteredCourseIds = new Set<string>(
      requestedSectionId
        ? filteredSections.map((s) => s.courseId)
        : requestedCourseId
          ? [requestedCourseId]
          : visibleCourses.map((c) => c.id),
    );
    const filteredCourses = visibleCourses.filter((c) => filteredCourseIds.has(c.id));
    const filteredSectionIds = new Set(filteredSections.map((s) => s.id));

    const allowlist = this.store.getAllowlist();
    const userByEmail = new Map(allowlist.map((u) => [u.email.toLowerCase(), u]));
    const userById = new Map(allowlist.map((u) => [u.id, u]));
    const scById = new Map(this.demoStudentClasses.map((sc) => [sc.id, sc]));
    const memberById = new Map(this.demoStudentMembers.map((m) => [m.id, m]));
    const memberByEmail = new Map(this.demoStudentMembers.map((m) => [m.email.toLowerCase(), m]));

    const visibleClassIds = new Set<string>();
    for (const enr of this.demoSectionEnrollments) {
      if (enr.status !== 'active' || !visibleSections.some((s) => s.id === enr.sectionId)) continue;
      const member = (enr.studentMemberId && memberById.get(enr.studentMemberId)) || memberByEmail.get(enr.email.toLowerCase());
      if (member) visibleClassIds.add(member.studentClassId);
    }
    const visibleStudentClasses =
      scopeRole === 'owner'
        ? this.demoStudentClasses
        : this.demoStudentClasses.filter((sc) => visibleClassIds.has(sc.id));

    interface DemoStudent {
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

    const studentByEmail = new Map<string, DemoStudent>();
    const sectionById = new Map(filteredSections.map((s) => [s.id, s]));

    for (const enr of this.demoSectionEnrollments) {
      if (enr.status !== 'active' || !filteredSectionIds.has(enr.sectionId)) continue;
      const sec = sectionById.get(enr.sectionId);
      if (!sec) continue;
      const email = enr.email.toLowerCase();
      const member = (enr.studentMemberId && memberById.get(enr.studentMemberId)) || memberByEmail.get(email);
      const sc = member ? scById.get(member.studentClassId) : undefined;
      if (requestedStudentClassId && sc?.id !== requestedStudentClassId) continue;

      let existing = studentByEmail.get(email);
      if (!existing) {
        const userEntry = userByEmail.get(email);
        existing = {
          email,
          userId: userEntry?.id ?? null,
          studentCode: enr.studentCode || member?.studentCode || '',
          fullName: enr.fullName || member?.fullName || email,
          studentClassId: sc?.id ?? null,
          studentClassCode: sc?.code ?? 'Chưa gán lớp',
          studentClassName: sc?.name ?? 'Chưa gán lớp SV',
          sectionIds: new Set(),
          sectionCodes: [],
          courseIds: new Set(),
        };
        studentByEmail.set(email, existing);
      }
      if (!existing.sectionIds.has(sec.id)) {
        existing.sectionIds.add(sec.id);
        existing.sectionCodes.push(sec.code);
      }
      existing.courseIds.add(sec.courseId);
    }

    const scopedStudents = Array.from(studentByEmail.values());
    const filteredTopics = this.demoCourseLessons
      .filter((l) => filteredCourseIds.has(l.courseId))
      .map((l) => {
        const c = filteredCourses.find((cr) => cr.id === l.courseId)!;
        return {
          topicId: l.backingTopicId,
          courseId: l.courseId,
          courseCode: c?.code ?? '',
          courseTitle: c?.title ?? '',
          lessonCode: l.lessonCode,
          lessonName: l.lessonName,
          sortOrder: l.sortOrder,
        };
      });

    const topicToCourse = new Map(filteredTopics.map((t) => [t.topicId, t.courseId]));
    for (const c of filteredCourses) {
      topicToCourse.set(`topic-course-exam-${c.id}`, c.id);
    }
    const nowMs = Date.now();
    const cutoffIso = days !== null ? new Date(nowMs - days * 86_400_000).toISOString() : null;
    const sevenDaysCutoffIso = new Date(nowMs - 7 * 86_400_000).toISOString();

    const attempts = this.store.getAttempts();
    const attemptById = new Map(attempts.map((a) => [a.id, a]));
    const historyResults = this.store.getHistoryResults();

    interface DemoResultItem {
      attemptId: string;
      email: string;
      topicId: string;
      courseId: string;
      mode: 'practice' | 'exam';
      totalQuestions: number;
      correctCount: number;
      scorePercent: number;
      submittedAt: string;
    }

    const scopedResults: DemoResultItem[] = [];
    for (const res of historyResults) {
      const att = attemptById.get(res.attemptId);
      const attMode: 'practice' | 'exam' = att?.mode === 'exam' ? 'exam' : 'practice';
      if (mode !== 'all' && attMode !== mode) continue;
      if (cutoffIso && res.submittedAt < cutoffIso) continue;
      const userEntry = userById.get(res.userId);
      if (!userEntry) continue;
      const email = userEntry.email.toLowerCase();
      const student = studentByEmail.get(email);
      const courseId = topicToCourse.get(res.topicId);
      if (!student || !courseId || !student.courseIds.has(courseId)) continue;
      scopedResults.push({
        attemptId: res.attemptId,
        email,
        topicId: res.topicId,
        courseId,
        mode: attMode,
        totalQuestions: res.totalQuestions,
        correctCount: res.correctCount,
        scorePercent: res.scorePercent,
        submittedAt: res.submittedAt,
      });
    }

    let inProgressAttemptsCount = 0;
    for (const att of attempts) {
      if (att.status !== 'in_progress') continue;
      const attMode: 'practice' | 'exam' = att.mode === 'exam' ? 'exam' : 'practice';
      if (mode !== 'all' && attMode !== mode) continue;
      const userEntry = userById.get(att.userId);
      if (!userEntry) continue;
      const student = studentByEmail.get(userEntry.email.toLowerCase());
      const courseId = topicToCourse.get(att.topicId);
      if (!student || !courseId || !student.courseIds.has(courseId)) continue;
      inProgressAttemptsCount += 1;
    }

    const buildStudentRows = (): StudentAnalyticsRow[] => {
      const topicsPerCourse = new Map<string, number>();
      for (const t of filteredTopics) {
        topicsPerCourse.set(t.courseId, (topicsPerCourse.get(t.courseId) ?? 0) + 1);
      }
      return scopedStudents.map((s) => {
        const sRes = scopedResults.filter((r) => r.email === s.email);
        let totalQ = 0;
        let totalCorrect = 0;
        let pCnt = 0;
        let eCnt = 0;
        let best: number | null = null;
        let lastAt: string | null = null;
        const studied = new Set<string>();
        for (const r of sRes) {
          totalQ += r.totalQuestions;
          totalCorrect += r.correctCount;
          if (r.mode === 'practice') pCnt += 1;
          else eCnt += 1;
          studied.add(r.topicId);
          const sc = roundPercent1(r.scorePercent);
          if (best === null || sc > best) best = sc;
          if (lastAt === null || r.submittedAt > lastAt) lastAt = r.submittedAt;
        }
        let scopeTopics = 0;
        for (const cid of s.courseIds) scopeTopics += topicsPerCourse.get(cid) ?? 0;
        const acc = computeWeightedAccuracy(totalCorrect, totalQ);
        return {
          email: s.email,
          userId: s.userId,
          studentCode: s.studentCode,
          fullName: s.fullName,
          studentClassCode: s.studentClassCode,
          studentClassName: s.studentClassName,
          sectionCodes: [...s.sectionCodes],
          studiedTopicsCount: studied.size,
          totalScopeTopicsCount: scopeTopics,
          submittedAttemptsCount: sRes.length,
          practiceAttemptsCount: pCnt,
          examAttemptsCount: eCnt,
          totalQuestionsAnswered: totalQ,
          totalCorrectAnswers: totalCorrect,
          weightedAccuracyPercent: acc,
          bestScorePercent: best,
          lastAttemptAt: lastAt,
          statusBucket: classifyStudentStatusBucket(sRes.length, acc, best),
        };
      });
    };

    const buildLessonRows = (): LessonAnalyticsRow[] =>
      filteredTopics.map((t) => {
        const eligible = scopedStudents.filter((s) => s.courseIds.has(t.courseId));
        const tRes = scopedResults.filter((r) => r.topicId === t.topicId);
        let totalQ = 0;
        let totalC = 0;
        const bestMap = new Map<string, number>();
        for (const r of tRes) {
          totalQ += r.totalQuestions;
          totalC += r.correctCount;
          const sc = roundPercent1(r.scorePercent);
          const prev = bestMap.get(r.email);
          if (prev === undefined || sc > prev) bestMap.set(r.email, sc);
        }
        const participated = bestMap.size;
        let avgBest: number | null = null;
        let passRate: number | null = null;
        if (participated > 0) {
          let sum = 0;
          let pass = 0;
          for (const b of bestMap.values()) {
            sum += b;
            if (b >= 80) pass += 1;
          }
          avgBest = roundPercent1(sum / participated);
          passRate = computeRatePercent(pass, participated);
        }
        return {
          topicId: t.topicId,
          courseId: t.courseId,
          courseCode: t.courseCode,
          courseTitle: t.courseTitle,
          lessonCode: t.lessonCode,
          lessonName: t.lessonName,
          sortOrder: t.sortOrder,
          totalStudents: eligible.length,
          participatedStudents: participated,
          participationRatePercent: computeRatePercent(participated, eligible.length),
          submittedAttemptsCount: tRes.length,
          totalQuestionsAnswered: totalQ,
          totalCorrectAnswers: totalC,
          weightedAccuracyPercent: computeWeightedAccuracy(totalC, totalQ),
          avgBestScorePercent: avgBest,
          passRatePercent: passRate,
        };
      });

    return {
      scopeRole,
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
      filteredCourses,
      filteredSections,
      filteredTopics,
      scopedStudents,
      studentByEmail,
      scopedResults,
      inProgressAttemptsCount,
      sevenDaysCutoffIso,
      scById,
      buildStudentRows,
      buildLessonRows,
    };
  }

  public async getTeacherAnalyticsOverview(
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsOverviewResponse> {
    const actor = await this.requireTeacher();
    const ctx = this.buildDemoAnalyticsContext(actor, params);
    const studentRows = ctx.buildStudentRows();
    const participated = studentRows.filter((s) => s.submittedAttemptsCount > 0);
    const totalQ = ctx.scopedResults.reduce((acc, r) => acc + r.totalQuestions, 0);
    const totalC = ctx.scopedResults.reduce((acc, r) => acc + r.correctCount, 0);
    const avgBest =
      participated.length > 0
        ? roundPercent1(
            participated.reduce((acc, s) => acc + (s.bestScorePercent ?? 0), 0) /
              participated.length,
          )
        : null;
    const passedCount = participated.filter((s) => s.statusBucket === 'passed').length;
    const atRiskCount = participated.filter((s) => s.statusBucket === 'at_risk').length;
    const active7dEmails = new Set(
      ctx.scopedResults
        .filter((r) => r.submittedAt >= ctx.sevenDaysCutoffIso)
        .map((r) => r.email),
    );

    const summarizeGroup = (
      students: typeof ctx.scopedStudents,
      results: typeof ctx.scopedResults,
    ) => {
      const total = students.length;
      const byEmail = new Set(results.map((r) => r.email));
      const pCount = students.filter((s) => byEmail.has(s.email)).length;
      const qSum = results.reduce((a, r) => a + r.totalQuestions, 0);
      const cSum = results.reduce((a, r) => a + r.correctCount, 0);
      let bestSum = 0;
      let passCnt = 0;
      let riskCnt = 0;
      for (const s of students) {
        const sr = results.filter((r) => r.email === s.email);
        if (sr.length === 0) continue;
        const sq = sr.reduce((a, r) => a + r.totalQuestions, 0);
        const sc = sr.reduce((a, r) => a + r.correctCount, 0);
        const best = roundPercent1(Math.max(...sr.map((r) => r.scorePercent)));
        bestSum += best;
        const bucket = classifyStudentStatusBucket(sr.length, computeWeightedAccuracy(sc, sq), best);
        if (bucket === 'passed') passCnt += 1;
        if (bucket === 'at_risk') riskCnt += 1;
      }
      return {
        totalStudents: total,
        participatedStudents: pCount,
        notStartedStudents: Math.max(0, total - pCount),
        participationRatePercent: computeRatePercent(pCount, total),
        submittedAttemptsCount: results.length,
        avgAttemptsPerStudent: total > 0 ? roundPercent1(results.length / total) : 0,
        totalQuestionsAnswered: qSum,
        totalCorrectAnswers: cSum,
        weightedAccuracyPercent: computeWeightedAccuracy(cSum, qSum),
        avgBestScorePercent: pCount > 0 ? roundPercent1(bestSum / pCount) : null,
        passRatePercent: pCount > 0 ? computeRatePercent(passCnt, pCount) : null,
        atRiskStudentsCount: riskCnt,
      };
    };

    const byCourse: CourseAnalyticsRow[] = ctx.filteredCourses.map((c) => {
      const stus = ctx.scopedStudents.filter((s) => s.courseIds.has(c.id));
      const res = ctx.scopedResults.filter((r) => r.courseId === c.id);
      const m = summarizeGroup(stus, res);
      return {
        courseId: c.id,
        courseCode: c.code,
        courseTitle: c.title,
        sectionsCount: ctx.filteredSections.filter((s) => s.courseId === c.id).length,
        lessonsCount: ctx.filteredTopics.filter((t) => t.courseId === c.id).length,
        totalStudents: m.totalStudents,
        participatedStudents: m.participatedStudents,
        participationRatePercent: m.participationRatePercent,
        submittedAttemptsCount: m.submittedAttemptsCount,
        totalQuestionsAnswered: m.totalQuestionsAnswered,
        totalCorrectAnswers: m.totalCorrectAnswers,
        weightedAccuracyPercent: m.weightedAccuracyPercent,
        avgBestScorePercent: m.avgBestScorePercent,
        passRatePercent: m.passRatePercent,
      };
    });

    const bySection: SectionAnalyticsRow[] = ctx.filteredSections.map((sec) => {
      const stus = ctx.scopedStudents.filter((s) => s.sectionIds.has(sec.id));
      const res = ctx.scopedResults.filter(
        (r) => r.courseId === sec.courseId && ctx.studentByEmail.get(r.email)?.sectionIds.has(sec.id),
      );
      const m = summarizeGroup(stus, res);
      return {
        sectionId: sec.id,
        sectionCode: sec.code,
        sectionName: sec.name,
        courseId: sec.courseId,
        courseCode: sec.courseCode ?? '',
        courseTitle: sec.courseTitle ?? '',
        declaredSize: sec.declaredSize,
        ...m,
      };
    });

    const byClassGroup = new Map<string, { id: string; code: string; name: string; students: typeof ctx.scopedStudents }>();
    for (const s of ctx.scopedStudents) {
      const key = s.studentClassId ?? '__unassigned__';
      const g = byClassGroup.get(key) ?? {
        id: key,
        code: s.studentClassCode,
        name: s.studentClassName,
        students: [],
      };
      g.students.push(s);
      byClassGroup.set(key, g);
    }
    const byStudentClass: StudentClassAnalyticsRow[] = Array.from(byClassGroup.values()).map((g) => {
      const emails = new Set(g.students.map((s) => s.email));
      const res = ctx.scopedResults.filter((r) => emails.has(r.email));
      const m = summarizeGroup(g.students, res);
      return {
        studentClassId: g.id,
        studentClassCode: g.code,
        studentClassName: g.name,
        declaredSize: ctx.scById.get(g.id)?.declaredSize ?? g.students.length,
        ...m,
      };
    });

    const attentionLessons = ctx
      .buildLessonRows()
      .filter((l) => l.submittedAttemptsCount > 0 && l.weightedAccuracyPercent !== null)
      .sort((a, b) => (a.weightedAccuracyPercent ?? 0) - (b.weightedAccuracyPercent ?? 0))
      .slice(0, 5);

    return {
      scopeRole: ctx.scopeRole,
      appliedFilter: ctx.appliedFilter,
      filterOptions: ctx.filterOptions,
      kpi: {
        totalStudents: studentRows.length,
        participatedStudents: participated.length,
        notStartedStudents: Math.max(0, studentRows.length - participated.length),
        participationRatePercent: computeRatePercent(participated.length, studentRows.length),
        totalSubmittedAttempts: ctx.scopedResults.length,
        practiceAttemptsCount: ctx.scopedResults.filter((r) => r.mode === 'practice').length,
        examAttemptsCount: ctx.scopedResults.filter((r) => r.mode === 'exam').length,
        inProgressAttemptsCount: ctx.inProgressAttemptsCount,
        totalQuestionsAnswered: totalQ,
        totalCorrectAnswers: totalC,
        weightedAccuracyPercent: computeWeightedAccuracy(totalC, totalQ),
        avgBestScorePercent: avgBest,
        passedStudentsCount: passedCount,
        passRatePercent:
          participated.length > 0
            ? computeRatePercent(passedCount, participated.length)
            : null,
        atRiskStudentsCount: atRiskCount,
        activeLast7DaysStudents: active7dEmails.size,
        attemptsLast7DaysCount: ctx.scopedResults.filter(
          (r) => r.submittedAt >= ctx.sevenDaysCutoffIso,
        ).length,
      },
      byCourse,
      bySection,
      byStudentClass,
      attentionLessons,
    };
  }

  public async getTeacherAnalyticsLessons(
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsLessonsResponse> {
    const actor = await this.requireTeacher();
    const ctx = this.buildDemoAnalyticsContext(actor, params);
    return { lessons: ctx.buildLessonRows() };
  }

  public async getTeacherAnalyticsStudents(
    params?: AnalyticsStudentQueryParams,
  ): Promise<TeacherAnalyticsStudentsResponse> {
    const actor = await this.requireTeacher();
    const ctx = this.buildDemoAnalyticsContext(actor, params);
    let rows = ctx.buildStudentRows();
    const search = params?.search?.trim().toLowerCase() ?? '';
    if (search) {
      rows = rows.filter(
        (r) =>
          r.fullName.toLowerCase().includes(search) ||
          r.studentCode.toLowerCase().includes(search) ||
          r.email.toLowerCase().includes(search),
      );
    }
    const summaryCounts = {
      all: rows.length,
      not_started: rows.filter((r) => r.statusBucket === 'not_started').length,
      at_risk: rows.filter((r) => r.statusBucket === 'at_risk').length,
      progressing: rows.filter((r) => r.statusBucket === 'progressing').length,
      passed: rows.filter((r) => r.statusBucket === 'passed').length,
    };
    const status = params?.status ?? 'all';
    if (status !== 'all') {
      rows = rows.filter((r) => r.statusBucket === status);
    }
    const sortBy = params?.sortBy ?? 'studentCode';
    const mult = params?.sortDir === 'desc' ? -1 : 1;
    rows = [...rows].sort((a, b) => {
      if (sortBy === 'accuracy') return ((a.weightedAccuracyPercent ?? -1) - (b.weightedAccuracyPercent ?? -1)) * mult;
      if (sortBy === 'bestScore') return ((a.bestScorePercent ?? -1) - (b.bestScorePercent ?? -1)) * mult;
      if (sortBy === 'attempts') return (a.submittedAttemptsCount - b.submittedAttemptsCount) * mult;
      if (sortBy === 'lastAttemptAt') return (a.lastAttemptAt ?? '').localeCompare(b.lastAttemptAt ?? '') * mult;
      if (sortBy === 'name') return a.fullName.localeCompare(b.fullName, 'vi') * mult;
      return a.studentCode.localeCompare(b.studentCode, 'vi') * mult;
    });
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params?.pageSize) || 25)));
    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, Math.floor(Number(params?.page) || 1)));
    const items = rows.slice((page - 1) * pageSize, page * pageSize);
    return { items, total, page, pageSize, totalPages, summaryCounts };
  }

  public async getTeacherAnalyticsStudentDetail(
    email: string,
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsStudentDetailResponse> {
    const actor = await this.requireTeacher();
    const ctx = this.buildDemoAnalyticsContext(actor, params);
    const normEmail = email.trim().toLowerCase();
    const scopedStudent = ctx.studentByEmail.get(normEmail);
    if (!scopedStudent) {
      throw new Error('Không tìm thấy sinh viên trong phạm vi lớp học phần.');
    }
    const studentRow = ctx.buildStudentRows().find((s) => s.email === normEmail)!;
    const lessons: StudentLessonProgressItem[] = ctx.filteredTopics
      .filter((t) => scopedStudent.courseIds.has(t.courseId))
      .map((t) => {
        const res = ctx.scopedResults.filter((r) => r.email === normEmail && r.topicId === t.topicId);
        const totalQ = res.reduce((a, r) => a + r.totalQuestions, 0);
        const totalC = res.reduce((a, r) => a + r.correctCount, 0);
        let best: number | null = null;
        let lastScore: number | null = null;
        let lastAt: string | null = null;
        for (const r of res) {
          const sc = roundPercent1(r.scorePercent);
          if (best === null || sc > best) best = sc;
          if (lastAt === null || r.submittedAt > lastAt) {
            lastAt = r.submittedAt;
            lastScore = sc;
          }
        }
        return {
          topicId: t.topicId,
          courseId: t.courseId,
          courseCode: t.courseCode,
          lessonCode: t.lessonCode,
          lessonName: t.lessonName,
          sortOrder: t.sortOrder,
          submittedAttemptsCount: res.length,
          totalQuestionsAnswered: totalQ,
          totalCorrectAnswers: totalC,
          weightedAccuracyPercent: computeWeightedAccuracy(totalC, totalQ),
          bestScorePercent: best,
          lastScorePercent: lastScore,
          lastAttemptAt: lastAt,
        };
      });
    return { student: studentRow, lessons };
  }

  public async discardPracticeAttempt(
    attemptId: string,
  ): Promise<DiscardPracticeAttemptResult> {
    const user = await this.requireActiveUser();
    const attempts = this.store.getAttempts();
    const target = attempts.find((a) => a.id === attemptId);
    if (!target) {
      throw new ApiClientError(404, 'NOT_FOUND', 'Không tìm thấy lượt làm bài.');
    }
    if (target.userId !== user.id) {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền hủy lượt làm bài của sinh viên khác.',
      );
    }
    if ((target.mode ?? 'practice') !== 'practice' || target.status !== 'in_progress') {
      throw new ApiClientError(
        409,
        'ATTEMPT_NOT_IN_PROGRESS',
        'Chỉ có thể hủy lượt ôn tập đang làm dở.',
      );
    }
    this.store.saveAttempts(attempts.filter((a) => a.id !== attemptId));
    this.store.saveResponses(
      this.store.getResponses().filter((r) => r.attemptId !== attemptId),
    );
    return { discarded: true, attemptId };
  }

  public async listMyProfileChangeRequests(): Promise<ProfileChangeRequest[]> {
    const user = await this.requireActiveUser();
    const normEmail = normalizeEmail(user.email);
    return this.demoProfileChangeRequests
      .filter((r) => r.userId === user.id || normalizeEmail(r.userEmail) === normEmail)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async createProfileChangeRequest(
    input: CreateProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest> {
    const user = await this.requireActiveUser();
    if (user.role !== 'student') {
      throw new ApiClientError(
        403,
        'FORBIDDEN',
        'Chỉ tài khoản sinh viên mới có thể gửi yêu cầu cập nhật thông tin cá nhân.',
      );
    }
    const normEmail = normalizeEmail(user.email);
    const hasPending = this.demoProfileChangeRequests.some(
      (r) =>
        (r.userId === user.id || normalizeEmail(r.userEmail) === normEmail) &&
        r.status === 'pending',
    );
    if (hasPending) {
      throw new ApiClientError(
        409,
        'CONFLICT',
        'Bạn đang có một yêu cầu cập nhật thông tin đang chờ duyệt.',
      );
    }

    const currentClassId = user.classIds[0] ?? null;
    const currentCls = this.demoClasses.find((c) => c.id === currentClassId);
    const reqFullName =
      typeof input.requestedFullName === 'string' &&
      input.requestedFullName.trim().length > 0 &&
      input.requestedFullName.trim() !== user.displayName.trim()
        ? input.requestedFullName.trim()
        : null;
    const reqStudentCode =
      typeof input.requestedStudentCode === 'string' &&
      input.requestedStudentCode.trim().length > 0 &&
      input.requestedStudentCode.trim().toLowerCase() !==
        (user.studentCode ?? '').trim().toLowerCase()
        ? input.requestedStudentCode.trim()
        : null;
    const reqClassId =
      typeof input.requestedClassId === 'string' &&
      input.requestedClassId.trim().length > 0 &&
      input.requestedClassId.trim() !== currentClassId
        ? input.requestedClassId.trim()
        : null;

    if (!reqFullName && !reqStudentCode && !reqClassId) {
      throw new ApiClientError(
        400,
        'VALIDATION_ERROR',
        'Vui lòng thay đổi ít nhất một thông tin khác với hồ sơ hiện tại.',
      );
    }
    const reason = (input.reason ?? '').trim();
    if (reason.length > 300) {
      throw new ApiClientError(
        400,
        'VALIDATION_ERROR',
        'Lý do không được vượt quá 300 ký tự.',
      );
    }

    const reqCls = reqClassId
      ? this.demoClasses.find((c) => c.id === reqClassId)
      : undefined;

    const created: ProfileChangeRequest = {
      id: createId('pcr'),
      userId: user.id,
      userEmail: user.email,
      currentFullName: user.displayName,
      currentStudentCode: user.studentCode ?? null,
      currentClassId,
      currentClassCode: currentCls?.code ?? null,
      currentClassName: currentCls?.name ?? null,
      requestedFullName: reqFullName,
      requestedStudentCode: reqStudentCode,
      requestedClassId: reqClassId,
      requestedClassCode: reqCls?.code ?? null,
      requestedClassName: reqCls?.name ?? null,
      reason,
      status: 'pending',
      reviewNote: null,
      reviewedByEmail: null,
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    this.demoProfileChangeRequests = [created, ...this.demoProfileChangeRequests];
    return created;
  }

  public async listTeacherProfileChangeRequests(
    status?: ProfileChangeRequestStatus,
  ): Promise<ProfileChangeRequest[]> {
    await this.requireTeacher();
    return this.demoProfileChangeRequests
      .filter((r) => !status || r.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async approveProfileChangeRequest(
    id: string,
    input?: ReviewProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest> {
    const teacher = await this.requireTeacher();
    const idx = this.demoProfileChangeRequests.findIndex((r) => r.id === id);
    if (idx < 0) {
      throw new ApiClientError(
        404,
        'NOT_FOUND',
        'Không tìm thấy yêu cầu sửa thông tin sinh viên.',
      );
    }
    const current = this.demoProfileChangeRequests[idx];
    if (current.status !== 'pending') {
      throw new ApiClientError(
        409,
        'REQUEST_ALREADY_REVIEWED',
        'Yêu cầu sửa thông tin này đã được xử lý trước đó.',
      );
    }
    const nextFullName = current.requestedFullName || current.currentFullName;
    const nextStudentCode = current.requestedStudentCode || current.currentStudentCode;
    const nextClassId = current.requestedClassId || current.currentClassId;
    const normEmail = normalizeEmail(current.userEmail);

    if (nextStudentCode && nextClassId) {
      const linkedScIds = new Set(
        this.demoStudentClasses
          .filter((sc) => sc.linkedClassId === nextClassId || sc.id === `sc-${nextClassId}`)
          .map((sc) => sc.id),
      );
      const conflict = this.demoStudentMembers.find(
        (m) =>
          linkedScIds.has(m.studentClassId) &&
          m.studentCode.trim().toLowerCase() === nextStudentCode.trim().toLowerCase() &&
          normalizeEmail(m.email) !== normEmail,
      );
      if (conflict) {
        throw new ApiClientError(
          409,
          'STUDENT_CODE_CONFLICT',
          `Mã sinh viên "${nextStudentCode}" đã thuộc về ${conflict.fullName} (${conflict.email}).`,
        );
      }
    }

    const nowIso = new Date().toISOString();
    const nameParts = resolveVietnameseNameParts({ fullName: nextFullName });
    const allowlist = this.store.getAllowlist().map((entry) =>
      normalizeEmail(entry.email) === normEmail
        ? {
            ...entry,
            displayName: nameParts.fullName || nextFullName,
            lastName: nameParts.lastName,
            firstName: nameParts.firstName,
            ...(nextStudentCode ? { studentCode: nextStudentCode } : {}),
            ...(nextClassId ? { classId: nextClassId } : {}),
          }
        : entry,
    );
    this.store.saveAllowlist(allowlist);

    this.demoStudentMembers = this.demoStudentMembers.map((m) =>
      normalizeEmail(m.email) === normEmail
        ? {
            ...m,
            lastName: nameParts.lastName,
            firstName: nameParts.firstName,
            fullName: nameParts.fullName || nextFullName,
            ...(nextStudentCode ? { studentCode: nextStudentCode } : {}),
            updatedAt: nowIso,
          }
        : m,
    );
    this.demoSectionEnrollments = this.demoSectionEnrollments.map((se) =>
      normalizeEmail(se.email) === normEmail
        ? {
            ...se,
            lastName: nameParts.lastName,
            firstName: nameParts.firstName,
            fullName: nameParts.fullName || nextFullName,
            ...(nextStudentCode ? { studentCode: nextStudentCode } : {}),
            updatedAt: nowIso,
          }
        : se,
    );

    const updated: ProfileChangeRequest = {
      ...current,
      status: 'approved',
      reviewNote: input?.reviewNote?.trim() || null,
      reviewedByEmail: teacher.email,
      reviewedAt: nowIso,
    };
    this.demoProfileChangeRequests[idx] = updated;
    return updated;
  }

  public async rejectProfileChangeRequest(
    id: string,
    input?: ReviewProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest> {
    const teacher = await this.requireTeacher();
    const idx = this.demoProfileChangeRequests.findIndex((r) => r.id === id);
    if (idx < 0) {
      throw new ApiClientError(
        404,
        'NOT_FOUND',
        'Không tìm thấy yêu cầu sửa thông tin sinh viên.',
      );
    }
    const current = this.demoProfileChangeRequests[idx];
    if (current.status !== 'pending') {
      throw new ApiClientError(
        409,
        'REQUEST_ALREADY_REVIEWED',
        'Yêu cầu sửa thông tin này đã được xử lý trước đó.',
      );
    }
    const updated: ProfileChangeRequest = {
      ...current,
      status: 'rejected',
      reviewNote: input?.reviewNote?.trim() || null,
      reviewedByEmail: teacher.email,
      reviewedAt: new Date().toISOString(),
    };
    this.demoProfileChangeRequests[idx] = updated;
    return updated;
  }

  public async deleteUserAccount(): Promise<void> {
    await this.requireTeacher();
    throw new Error('Demo Mode không hỗ trợ xóa tài khoản vĩnh viễn.');
  }

  public async resetDemoData(): Promise<void> {
    this.store.resetAll();
    this.demoClasses = this.buildInitialDemoClasses();
    this.demoCourses = JSON.parse(JSON.stringify(SEED_COURSES)) as Course[];
    this.demoQuestions = this.buildInitialDemoQuestions();
    this.initDemoHierarchy();
    await this.authService.refreshSession();
  }
}
