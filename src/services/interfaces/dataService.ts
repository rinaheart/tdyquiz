import type {
  AcceptStudentClassMembersResult,
  AccessRequest,
  ActiveAttemptPayload,
  AllowlistEntry,
  AllowlistInput,
  AnalyticsFilterParams,
  AnalyticsStudentQueryParams,
  ApproveAccessRequestOptions,
  AssignTeacherInput,
  AttemptHistoryRow,
  AttemptResultPayload,
  AuditLogPageResponse,
  AuditLogQueryParams,
  BulkAddAllowlistResult,
  BulkStudentClassMembersResult,
  BulkStudentRosterImportInput,
  BulkStudentRosterImportResult,
  ChapterSetupInput,
  ClassInput,
  Course,
  CourseBankPermissionAssignment,
  CourseBankPermissionInput,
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
  LessonSetupInput,
  ManagedClass,
  ManagedQuestion,
  ProfileChangeRequest,
  ProfileChangeRequestStatus,
  QuestionFlagPageResponse,
  QuestionFlagQueryParams,
  QuestionFlagRecord,
  QuestionFlagStatus,
  QuestionImportCommitInput,
  QuestionImportCommitResult,
  QuestionImportPreview,
  QuestionInput,
  QuestionListFilter,
  QuestionStatus,
  RemoveBookmarkResult,
  ResolveQuestionFlagInput,
  ReviewProfileChangeRequestInput,
  SaveResponseInput,
  SaveResponseResult,
  SectionEnrollment,
  SectionTeacherAssignment,
  SectionTeacherAssignmentInput,
  StartAttemptInput,
  StartBookmarkedReviewInput,
  StartCourseExamInput,
  StartWrongReviewAttemptInput,
  StudentBookmarksSummary,
  StudentClass,
  StudentClassInput,
  StudentClassMember,
  StudentClassMemberInput,
  StudentDashboardSummary,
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
} from '../../../shared/types';

export type { BulkAddAllowlistResult, QuestionListFilter };

export interface IDataService {
  listClasses(): Promise<DemoClass[]>;
  listCatalog(): Promise<Course[]>;
  listTopics(courseId?: string): Promise<TopicWithStats[]>;
  getTopicById(topicId: string): Promise<TopicWithStats | null>;

  getStudentDashboard(): Promise<StudentDashboardSummary>;
  getStudentWrongQuestions(params?: {
    courseId?: string;
    filter?: WrongQuestionFilter;
    limit?: number;
  }): Promise<StudentWrongQuestionsSummary>;

  listStudentBookmarks(courseId?: string): Promise<StudentBookmarksSummary>;
  upsertStudentBookmark(
    questionId: string,
    input?: UpsertBookmarkInput,
  ): Promise<UpsertBookmarkResult>;
  removeStudentBookmark(questionId: string): Promise<RemoveBookmarkResult>;

  startAttempt(input: StartAttemptInput): Promise<ActiveAttemptPayload>;
  startCourseExam(input: StartCourseExamInput): Promise<ActiveAttemptPayload>;
  startWrongQuestionsReview(
    input?: StartWrongReviewAttemptInput,
  ): Promise<ActiveAttemptPayload>;
  startBookmarkedQuestionsReview(
    input: StartBookmarkedReviewInput,
  ): Promise<ActiveAttemptPayload>;
  getAttempt(attemptId: string): Promise<ActiveAttemptPayload>;
  saveResponse(input: SaveResponseInput): Promise<SaveResponseResult>;
  toggleFlagQuestion(attemptId: string, questionId: string): Promise<string[]>;
  submitAttempt(attemptId: string): Promise<AttemptResultPayload>;
  discardPracticeAttempt(attemptId: string): Promise<DiscardPracticeAttemptResult>;
  getAttemptResult(attemptId: string): Promise<AttemptResultPayload>;
  listMyAttempts(): Promise<AttemptHistoryRow[]>;

  submitAccessRequest(input: CreateAccessRequestInput): Promise<AccessRequest>;
  getAccessRequestByEmail(email: string): Promise<AccessRequest | null>;

  // Student Profile Change Requests (Wave S1)
  listMyProfileChangeRequests(): Promise<ProfileChangeRequest[]>;
  createProfileChangeRequest(
    input: CreateProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest>;
  listTeacherProfileChangeRequests(
    status?: ProfileChangeRequestStatus,
  ): Promise<ProfileChangeRequest[]>;
  approveProfileChangeRequest(
    id: string,
    input?: ReviewProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest>;
  rejectProfileChangeRequest(
    id: string,
    input?: ReviewProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest>;

  // Teacher operations
  getTeacherDashboard(): Promise<TeacherDashboardSummary>;
  listAllowlist(): Promise<AllowlistEntry[]>;
  addAllowlist(input: AllowlistInput): Promise<AllowlistEntry>;
  bulkAddAllowlist(
    rawEmails: string[],
    classId: string
  ): Promise<BulkAddAllowlistResult>;
  updateAllowlist(
    id: string,
    input: Partial<AllowlistInput>
  ): Promise<AllowlistEntry>;
  removeAllowlist(id: string): Promise<void>;

  listPendingRequests(): Promise<AccessRequest[]>;
  listAllRequests(): Promise<AccessRequest[]>;
  approveRequest(
    id: string,
    classId: string,
    options?: ApproveAccessRequestOptions,
  ): Promise<AllowlistEntry>;
  rejectRequest(id: string): Promise<AccessRequest>;

  // Question Bank CRUD & Import (Slice 4)
  listTeacherQuestions(filters?: QuestionListFilter): Promise<ManagedQuestion[]>;
  createQuestion(input: QuestionInput): Promise<ManagedQuestion>;
  updateQuestion(
    id: string,
    input: Partial<QuestionInput>
  ): Promise<ManagedQuestion>;
  publishQuestion(id: string): Promise<ManagedQuestion>;
  archiveQuestion(id: string): Promise<ManagedQuestion>;
  deleteQuestion(id: string): Promise<void>;
  previewQuestionImport(input: {
    format: 'csv' | 'json';
    content: string;
    courseId?: string;
    defaultTopicId?: string;
  }): Promise<QuestionImportPreview>;
  commitQuestionImport(
    input: QuestionImportCommitInput,
    options?: {
      onProgress?: (progress: {
        chunkIndex: number;
        totalChunks: number;
        importedSoFar: number;
        totalRows: number;
      }) => void;
    },
  ): Promise<QuestionImportCommitResult>;

  // Classes & Owner Setup (Slice 2 & 4)
  createClass(input: ClassInput): Promise<ManagedClass>;
  updateClass(id: string, input: Partial<ClassInput>): Promise<ManagedClass>;
  archiveClass(id: string): Promise<ManagedClass>;
  listTeachers(): Promise<TeacherAccountSummary[]>;
  assignTeacher(input: AssignTeacherInput): Promise<TeacherAccountSummary>;
  createCourse(input: CourseSetupInput): Promise<Course>;
  setCourseClasses(courseId: string, classIds: string[]): Promise<void>;
  createChapter(
    input: ChapterSetupInput
  ): Promise<{ id: string; title: string; order: number }>;
  createLesson(
    input: LessonSetupInput
  ): Promise<{ id: string; title: string; summary: string }>;
  createTopic(input: TopicSetupInput): Promise<Topic>;

  // 4-Tier Academic Hierarchy v2 (Lớp SV -> Học phần/Bài -> Lớp học phần -> Câu hỏi)
  listStudentClasses(): Promise<StudentClass[]>;
  createStudentClass(input: StudentClassInput): Promise<StudentClass>;
  updateStudentClass(id: string, input: Partial<StudentClassInput>): Promise<StudentClass>;
  deleteStudentClass(id: string): Promise<void>;
  listStudentClassMembers(studentClassId: string): Promise<StudentClassMember[]>;
  addStudentClassMember(
    studentClassId: string,
    input: StudentClassMemberInput,
  ): Promise<StudentClassMember>;
  bulkAddStudentClassMembers(
    studentClassId: string,
    rawText: string,
  ): Promise<BulkStudentClassMembersResult>;
  bulkImportStudentRosterCsv(
    input: BulkStudentRosterImportInput,
  ): Promise<BulkStudentRosterImportResult>;
  acceptAllPendingStudentClassMembers(
    studentClassId: string,
  ): Promise<AcceptStudentClassMembersResult>;
  updateStudentClassMember(
    studentClassId: string,
    memberId: string,
    input: Partial<StudentClassMemberInput>,
  ): Promise<StudentClassMember>;
  deleteStudentClassMember(studentClassId: string, memberId: string): Promise<void>;

  listTeacherCourses(): Promise<Course[]>;
  updateCourse(id: string, input: Partial<CourseSetupInput>): Promise<Course>;
  getCourseLessons(courseId: string): Promise<CourseLesson[]>;
  syncCourseLessons(courseId: string, rawLines: string): Promise<CourseLessonsSyncResult>;
  updateCourseLessonLock(
    courseId: string,
    topicId: string,
    isLocked: boolean,
  ): Promise<{ courseId: string; lockedTopicIds: string[] }>;

  listCourseSections(): Promise<CourseSection[]>;
  createCourseSection(input: CourseSectionInput): Promise<CourseSection>;
  updateCourseSection(id: string, input: Partial<CourseSectionInput>): Promise<CourseSection>;
  deleteCourseSection(id: string): Promise<void>;
  listSectionEnrollments(sectionId: string): Promise<SectionEnrollment[]>;
  enrollSectionFromClass(
    sectionId: string,
    input: EnrollFromClassInput,
  ): Promise<EnrollFromClassResult>;
  updateSectionEnrollment(
    sectionId: string,
    enrollmentId: string,
    input: { status?: SectionEnrollment['status']; unlockedTopicIds?: string[] | null },
  ): Promise<SectionEnrollment>;
  deleteSectionEnrollment(sectionId: string, enrollmentId: string): Promise<void>;
  listSectionTeachers(sectionId: string): Promise<SectionTeacherAssignment[]>;
  setSectionTeachers(
    sectionId: string,
    assignments: Array<string | SectionTeacherAssignmentInput>,
  ): Promise<SectionTeacherAssignment[]>;

  // ADR-002: Course Bank Permissions, Question Flags & Owner Audit Logs
  listCourseBankPermissions(
    courseId: string,
  ): Promise<CourseBankPermissionAssignment[]>;
  setCourseBankPermissions(
    courseId: string,
    assignments: CourseBankPermissionInput[],
  ): Promise<CourseBankPermissionAssignment[]>;

  createQuestionFlag(
    questionId: string,
    input: CreateQuestionFlagInput,
  ): Promise<QuestionFlagRecord>;
  listMyQuestionFlags(params?: {
    status?: QuestionFlagStatus | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<StudentQuestionFlagPageResponse>;
  listQuestionFlags(
    params?: QuestionFlagQueryParams,
  ): Promise<QuestionFlagPageResponse>;
  resolveQuestionFlag(
    flagId: string,
    input: ResolveQuestionFlagInput,
  ): Promise<QuestionFlagRecord>;

  listAuditLogs(params?: AuditLogQueryParams): Promise<AuditLogPageResponse>;

  getTeacherAnalyticsOverview(
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsOverviewResponse>;
  getTeacherAnalyticsLessons(
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsLessonsResponse>;
  getTeacherAnalyticsStudents(
    params?: AnalyticsStudentQueryParams,
  ): Promise<TeacherAnalyticsStudentsResponse>;
  getTeacherAnalyticsStudentDetail(
    email: string,
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsStudentDetailResponse>;

  deleteUserAccount(userId: string): Promise<void>;

  resetDemoData(): Promise<void>;
}
