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
  DiscardPracticeAttemptResult,
  EnrollFromClassInput,
  EnrollFromClassResult,
  ImportLessonStat,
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
} from '../../types/domain';
import type {
  BulkAddAllowlistResult,
  IDataService,
  QuestionListFilter,
} from '../interfaces/dataService';
import { ApiClient, ApiClientError } from './apiClient';
import { splitCsvLogicalLines } from '../../utils/csvParser';

export { splitCsvLogicalLines };

export const CLIENT_MAX_IMPORT_ROWS_PER_CHUNK = 40;

export function splitImportContentIntoChunks(
  format: 'csv' | 'json',
  content: string,
  maxRowsPerChunk = CLIENT_MAX_IMPORT_ROWS_PER_CHUNK,
): { chunks: string[]; totalRows: number } {
  const chunkLimit = Math.max(1, Math.floor(maxRowsPerChunk));
  if (format === 'json') {
    try {
      const parsed = JSON.parse(content.replace(/^\uFEFF/, '')) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { questions?: unknown[] }).questions)
          ? (parsed as { questions: unknown[] }).questions
          : null;
      if (!list) {
        return { chunks: [content], totalRows: 0 };
      }
      if (list.length <= chunkLimit) {
        return { chunks: [content], totalRows: list.length };
      }
      const chunks: string[] = [];
      for (let i = 0; i < list.length; i += chunkLimit) {
        chunks.push(JSON.stringify({ questions: list.slice(i, i + chunkLimit) }));
      }
      return { chunks, totalRows: list.length };
    } catch {
      return { chunks: [content], totalRows: 0 };
    }
  }

  const lines = splitCsvLogicalLines(content);
  if (lines.length <= 1) {
    return { chunks: [content], totalRows: 0 };
  }
  const header = lines[0];
  const dataLines = lines.slice(1);
  if (dataLines.length <= chunkLimit) {
    return { chunks: [content], totalRows: dataLines.length };
  }
  const chunks: string[] = [];
  for (let i = 0; i < dataLines.length; i += chunkLimit) {
    chunks.push([header, ...dataLines.slice(i, i + chunkLimit)].join('\n'));
  }
  return { chunks, totalRows: dataLines.length };
}

export class ApiDataService implements IDataService {
  private readonly client: ApiClient;

  constructor(client: ApiClient) {
    this.client = client;
  }

  public async listClasses(): Promise<DemoClass[]> {
    const res = await this.client.get<{ classes: DemoClass[] }>('/api/classes');
    return res.classes;
  }

  public async listCatalog(): Promise<Course[]> {
    const res = await this.client.get<{ courses: Course[] }>('/api/catalog');
    return res.courses;
  }

  public async listTopics(courseId?: string): Promise<TopicWithStats[]> {
    const query = courseId
      ? `?courseId=${encodeURIComponent(courseId)}`
      : '';
    const res = await this.client.get<{ topics: TopicWithStats[] }>(
      `/api/topics${query}`,
    );
    return res.topics;
  }

  public async getTopicById(topicId: string): Promise<TopicWithStats | null> {
    try {
      const res = await this.client.get<{ topic: TopicWithStats }>(
        `/api/topics/${encodeURIComponent(topicId)}`,
      );
      return res.topic;
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  public getStudentDashboard(): Promise<StudentDashboardSummary> {
    return this.client.get<StudentDashboardSummary>('/api/student/dashboard');
  }

  public getStudentWrongQuestions(params?: {
    courseId?: string;
    filter?: WrongQuestionFilter;
    limit?: number;
  }): Promise<StudentWrongQuestionsSummary> {
    const qs = new URLSearchParams();
    if (params?.courseId) qs.set('courseId', params.courseId);
    if (params?.filter) qs.set('filter', params.filter);
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    const encoded = qs.toString();
    return this.client.get<StudentWrongQuestionsSummary>(
      `/api/student/wrong-questions${encoded ? `?${encoded}` : ''}`,
    );
  }

  public listStudentBookmarks(courseId?: string): Promise<StudentBookmarksSummary> {
    const query = courseId?.trim()
      ? `?courseId=${encodeURIComponent(courseId.trim())}`
      : '';
    return this.client.get<StudentBookmarksSummary>(`/api/student/bookmarks${query}`);
  }

  public upsertStudentBookmark(
    questionId: string,
    input?: UpsertBookmarkInput,
  ): Promise<UpsertBookmarkResult> {
    return this.client.put<UpsertBookmarkResult>(
      `/api/student/bookmarks/${encodeURIComponent(questionId)}`,
      input ?? {},
    );
  }

  public removeStudentBookmark(questionId: string): Promise<RemoveBookmarkResult> {
    return this.client.delete<RemoveBookmarkResult>(
      `/api/student/bookmarks/${encodeURIComponent(questionId)}`,
    );
  }

  public startAttempt(input: StartAttemptInput): Promise<ActiveAttemptPayload> {
    return this.client.post<ActiveAttemptPayload>('/api/attempts/start', input);
  }

  public startCourseExam(
    input: StartCourseExamInput,
  ): Promise<ActiveAttemptPayload> {
    return this.client.post<ActiveAttemptPayload>(
      '/api/attempts/start-course-exam',
      input,
    );
  }

  public startWrongQuestionsReview(
    input?: StartWrongReviewAttemptInput,
  ): Promise<ActiveAttemptPayload> {
    return this.client.post<ActiveAttemptPayload>(
      '/api/attempts/start-wrong-review',
      input ?? {},
    );
  }

  public startBookmarkedQuestionsReview(
    input: StartBookmarkedReviewInput,
  ): Promise<ActiveAttemptPayload> {
    return this.client.post<ActiveAttemptPayload>(
      '/api/attempts/start-bookmarked-review',
      input,
    );
  }

  public getAttempt(attemptId: string): Promise<ActiveAttemptPayload> {
    return this.client.get<ActiveAttemptPayload>(
      `/api/attempts/${encodeURIComponent(attemptId)}`,
    );
  }

  public saveResponse(input: SaveResponseInput): Promise<SaveResponseResult> {
    return this.client.put<SaveResponseResult>(
      `/api/attempts/${encodeURIComponent(input.attemptId)}/responses`,
      {
        questionId: input.questionId,
        selectedOptionId: input.selectedOptionId,
        clientRevision: input.clientRevision,
      },
    );
  }

  public async toggleFlagQuestion(
    attemptId: string,
    questionId: string,
  ): Promise<string[]> {
    const res = await this.client.post<{ flaggedQuestionIds: string[] }>(
      `/api/attempts/${encodeURIComponent(attemptId)}/flags/${encodeURIComponent(questionId)}`,
      {},
    );
    return res.flaggedQuestionIds;
  }

  public submitAttempt(attemptId: string): Promise<AttemptResultPayload> {
    return this.client.post<AttemptResultPayload>(
      `/api/attempts/${encodeURIComponent(attemptId)}/submit`,
      {},
    );
  }

  public discardPracticeAttempt(
    attemptId: string,
  ): Promise<DiscardPracticeAttemptResult> {
    return this.client.delete<DiscardPracticeAttemptResult>(
      `/api/attempts/${encodeURIComponent(attemptId)}/discard`,
    );
  }

  public getAttemptResult(attemptId: string): Promise<AttemptResultPayload> {
    return this.client.get<AttemptResultPayload>(
      `/api/attempts/${encodeURIComponent(attemptId)}/result`,
    );
  }

  public async listMyAttempts(): Promise<AttemptHistoryRow[]> {
    const res = await this.client.get<{ attempts: AttemptHistoryRow[] }>(
      '/api/attempts/history',
    );
    return res.attempts;
  }

  public async submitAccessRequest(
    input: CreateAccessRequestInput,
  ): Promise<AccessRequest> {
    const res = await this.client.post<{ request: AccessRequest }>(
      '/api/access-requests',
      input,
    );
    return res.request;
  }

  public async getAccessRequestByEmail(
    _email: string,
  ): Promise<AccessRequest | null> {
    const res = await this.client.get<{
      request: AccessRequest | null;
      requests?: AccessRequest[];
    }>('/api/access-requests/me');
    return res.request ?? res.requests?.[0] ?? null;
  }

  public async listMyProfileChangeRequests(): Promise<ProfileChangeRequest[]> {
    const res = await this.client.get<{ requests: ProfileChangeRequest[] }>(
      '/api/student/profile-change-requests/me',
    );
    return res.requests;
  }

  public async createProfileChangeRequest(
    input: CreateProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest> {
    const res = await this.client.post<{ request: ProfileChangeRequest }>(
      '/api/student/profile-change-requests',
      input,
    );
    return res.request;
  }

  public async listTeacherProfileChangeRequests(
    status?: ProfileChangeRequestStatus,
  ): Promise<ProfileChangeRequest[]> {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    const res = await this.client.get<{ requests: ProfileChangeRequest[] }>(
      `/api/teacher/profile-change-requests${qs}`,
    );
    return res.requests;
  }

  public async approveProfileChangeRequest(
    id: string,
    input?: ReviewProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest> {
    const res = await this.client.post<{ request: ProfileChangeRequest }>(
      `/api/teacher/profile-change-requests/${encodeURIComponent(id)}/approve`,
      input ?? {},
    );
    return res.request;
  }

  public async rejectProfileChangeRequest(
    id: string,
    input?: ReviewProfileChangeRequestInput,
  ): Promise<ProfileChangeRequest> {
    const res = await this.client.post<{ request: ProfileChangeRequest }>(
      `/api/teacher/profile-change-requests/${encodeURIComponent(id)}/reject`,
      input ?? {},
    );
    return res.request;
  }

  public getTeacherDashboard(): Promise<TeacherDashboardSummary> {
    return this.client.get<TeacherDashboardSummary>('/api/teacher/dashboard');
  }

  public async listAllowlist(): Promise<AllowlistEntry[]> {
    const res = await this.client.get<{ entries: AllowlistEntry[] }>(
      '/api/teacher/allowlist',
    );
    return res.entries;
  }

  public async addAllowlist(input: AllowlistInput): Promise<AllowlistEntry> {
    const res = await this.client.post<{ entry: AllowlistEntry }>(
      '/api/teacher/allowlist',
      input,
    );
    return res.entry;
  }

  public bulkAddAllowlist(
    rawEmails: string[],
    classId: string,
  ): Promise<BulkAddAllowlistResult> {
    return this.client.post<BulkAddAllowlistResult>(
      '/api/teacher/allowlist/bulk',
      {
        rawEmails,
        classId,
      },
    );
  }

  public async updateAllowlist(
    id: string,
    input: Partial<AllowlistInput>,
  ): Promise<AllowlistEntry> {
    const res = await this.client.patch<{ entry: AllowlistEntry }>(
      `/api/teacher/allowlist/${encodeURIComponent(id)}`,
      input,
    );
    return res.entry;
  }

  public async removeAllowlist(id: string): Promise<void> {
    await this.client.delete<{ ok: boolean }>(
      `/api/teacher/allowlist/${encodeURIComponent(id)}`,
    );
  }

  public async listPendingRequests(): Promise<AccessRequest[]> {
    const res = await this.client.get<{ requests: AccessRequest[] }>(
      '/api/teacher/access-requests?status=pending',
    );
    return res.requests;
  }

  public async listAllRequests(): Promise<AccessRequest[]> {
    const res = await this.client.get<{ requests: AccessRequest[] }>(
      '/api/teacher/access-requests',
    );
    return res.requests;
  }

  public async approveRequest(
    id: string,
    classId: string,
    options?: ApproveAccessRequestOptions,
  ): Promise<AllowlistEntry> {
    const res = await this.client.post<{ entry: AllowlistEntry }>(
      `/api/teacher/access-requests/${encodeURIComponent(id)}/approve`,
      {
        classId,
        ...(options?.reviewNote !== undefined ? { reviewNote: options.reviewNote } : {}),
        ...(options?.replaceEmailForCode === true ? { replaceEmailForCode: true } : {}),
      },
    );
    return res.entry;
  }

  public async rejectRequest(id: string): Promise<AccessRequest> {
    const res = await this.client.post<{ request: AccessRequest }>(
      `/api/teacher/access-requests/${encodeURIComponent(id)}/reject`,
      {},
    );
    return res.request;
  }

  public async listTeacherQuestions(
    filters?: QuestionListFilter,
  ): Promise<ManagedQuestion[]> {
    const params = new URLSearchParams();
    if (filters?.courseId) params.set('courseId', filters.courseId);
    if (filters?.lessonId) params.set('lessonId', filters.lessonId);
    if (filters?.topicId) params.set('topicId', filters.topicId);
    if (filters?.difficulty) params.set('difficulty', filters.difficulty);
    if (filters?.status) params.set('status', filters.status);
    if (filters?.flagStatus) params.set('flagStatus', filters.flagStatus);
    if (filters?.tag) params.set('tag', filters.tag);
    if (filters?.search) params.set('search', filters.search);
    const qs = params.toString();
    const res = await this.client.get<{ questions: ManagedQuestion[] }>(
      `/api/teacher/questions${qs ? `?${qs}` : ''}`,
    );
    return res.questions;
  }

  public async createQuestion(input: QuestionInput): Promise<ManagedQuestion> {
    const res = await this.client.post<{ question: ManagedQuestion }>(
      '/api/teacher/questions',
      input,
    );
    return res.question;
  }

  public async updateQuestion(
    id: string,
    input: Partial<QuestionInput>,
  ): Promise<ManagedQuestion> {
    const res = await this.client.patch<{ question: ManagedQuestion }>(
      `/api/teacher/questions/${encodeURIComponent(id)}`,
      input,
    );
    return res.question;
  }

  public async publishQuestion(id: string): Promise<ManagedQuestion> {
    const res = await this.client.post<{ question: ManagedQuestion }>(
      `/api/teacher/questions/${encodeURIComponent(id)}/publish`,
      {},
    );
    return res.question;
  }

  public async archiveQuestion(id: string): Promise<ManagedQuestion> {
    const res = await this.client.post<{ question: ManagedQuestion }>(
      `/api/teacher/questions/${encodeURIComponent(id)}/archive`,
      {},
    );
    return res.question;
  }

  public async deleteQuestion(id: string): Promise<void> {
    await this.client.delete<{ ok: boolean }>(
      `/api/teacher/questions/${encodeURIComponent(id)}`,
    );
  }

  public previewQuestionImport(input: {
    format: 'csv' | 'json';
    content: string;
    courseId?: string;
    defaultTopicId?: string;
  }): Promise<QuestionImportPreview> {
    return this.client.post<QuestionImportPreview>(
      '/api/teacher/questions/import/preview',
      input,
    );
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
    const idempotencyKey = input.idempotencyKey ?? crypto.randomUUID();
    const hasExplicitChunk = input.chunkIndex !== undefined;
    const { chunks, totalRows } = hasExplicitChunk
      ? {
          chunks: [input.content],
          totalRows: input.totalRows ?? 0,
        }
      : splitImportContentIntoChunks(input.format, input.content);

    const totalChunks = input.totalChunks ?? chunks.length;
    let totalImported = 0;
    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalBatches = 0;
    let importJobId: string | undefined;
    let allDeduplicated = chunks.length > 0;
    const mergedLessonStats = new Map<string, ImportLessonStat>();

    for (let idx = 0; idx < chunks.length; idx += 1) {
      const effectiveChunkIndex = hasExplicitChunk ? (input.chunkIndex ?? 0) : idx;
      let chunkResult: QuestionImportCommitResult | null = null;
      let lastError: unknown = null;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          chunkResult = await this.client.post<QuestionImportCommitResult>(
            '/api/teacher/questions/import/commit',
            {
              format: input.format,
              content: chunks[idx],
              ...(input.courseId ? { courseId: input.courseId } : {}),
              defaultTopicId: input.defaultTopicId,
              idempotencyKey,
              chunkIndex: effectiveChunkIndex,
              totalChunks,
              ...(totalRows > 0 ? { totalRows } : {}),
            },
          );
          break;
        } catch (err) {
          lastError = err;
          const details =
            err instanceof ApiClientError &&
            err.details &&
            typeof err.details === 'object'
              ? (err.details as Record<string, unknown>)
              : null;
          const isRecoverableConflict =
            err instanceof ApiClientError &&
            err.status === 409 &&
            (details?.recoverable === true || details?.reason === 'CHUNK_IN_PROGRESS');
          const isRateLimited =
            err instanceof ApiClientError && err.status === 429;
          const retryable =
            !(err instanceof ApiClientError) ||
            err.status >= 500 ||
            isRecoverableConflict ||
            isRateLimited;
          if (!retryable || attempt === 2) {
            break;
          }
          const retryAfterSec =
            typeof details?.retryAfterSeconds === 'number' &&
            Number.isFinite(details.retryAfterSeconds)
              ? Math.min(Math.max(details.retryAfterSeconds, 1), 65)
              : null;
          const backoffMs = isRateLimited && retryAfterSec !== null
            ? retryAfterSec * 1000
            : Math.min(300 * Math.pow(3, attempt), 3000);
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
        }
      }

      if (!chunkResult) {
        if (totalImported === 0 && lastError instanceof ApiClientError) {
          throw lastError;
        }
        const message =
          lastError instanceof Error
            ? lastError.message
            : 'Lỗi kết nối khi nhập dữ liệu.';
        throw new Error(
          totalImported > 0
            ? `Import bị gián đoạn tại phần ${effectiveChunkIndex + 1}/${totalChunks} (${message}). Đã lưu ${totalImported} câu ở các phần trước với idempotencyKey=${idempotencyKey}; thử lại sẽ tự bỏ qua phần đã lưu.`
            : message,
        );
      }

      importJobId = chunkResult.importJobId ?? importJobId;
      totalImported = chunkResult.importJobId
        ? chunkResult.importedCount
        : totalImported + (chunkResult.chunkImportedCount ?? chunkResult.importedCount);
      totalInserted += chunkResult.insertedCount ?? 0;
      totalUpdated += chunkResult.updatedCount ?? 0;
      totalSkipped = chunkResult.importJobId
        ? chunkResult.skippedInvalidCount
        : totalSkipped + chunkResult.skippedInvalidCount;
      totalBatches = chunkResult.importJobId
        ? chunkResult.chunksCommitted
        : totalBatches + chunkResult.chunksCommitted;
      if (!chunkResult.deduplicated) {
        allDeduplicated = false;
      }
      for (const ls of chunkResult.lessonStats ?? []) {
        const prev = mergedLessonStats.get(ls.lessonCode) ?? {
          lessonCode: ls.lessonCode,
          lessonName: ls.lessonName,
          insertedCount: 0,
          updatedCount: 0,
        };
        prev.insertedCount += ls.insertedCount;
        prev.updatedCount += ls.updatedCount;
        mergedLessonStats.set(ls.lessonCode, prev);
      }

      options?.onProgress?.({
        chunkIndex: effectiveChunkIndex + 1,
        totalChunks,
        importedSoFar: totalImported,
        totalRows: chunkResult.totalRows || totalRows,
      });
    }

    return {
      format: input.format,
      totalRows: totalRows || totalImported + totalSkipped,
      importedCount: totalImported,
      ...(totalInserted > 0 || totalUpdated > 0
        ? { insertedCount: totalInserted, updatedCount: totalUpdated }
        : {}),
      skippedInvalidCount: totalSkipped,
      chunksCommitted: totalBatches,
      importJobId,
      idempotencyKey,
      chunkIndex: chunks.length > 1 ? chunks.length - 1 : (input.chunkIndex ?? 0),
      totalChunks,
      chunkImportedCount: totalImported,
      status: 'completed',
      deduplicated: allDeduplicated,
      partial: false,
      ...(mergedLessonStats.size > 0
        ? {
            lessonStats: Array.from(mergedLessonStats.values()).sort((a, b) =>
              a.lessonCode.localeCompare(b.lessonCode),
            ),
          }
        : {}),
    };
  }

  public async createClass(input: ClassInput): Promise<ManagedClass> {
    const res = await this.client.post<{ class: ManagedClass }>(
      '/api/classes',
      input,
    );
    return res.class;
  }

  public async updateClass(
    id: string,
    input: Partial<ClassInput>,
  ): Promise<ManagedClass> {
    const res = await this.client.patch<{ class: ManagedClass }>(
      `/api/classes/${encodeURIComponent(id)}`,
      input,
    );
    return res.class;
  }

  public async archiveClass(id: string): Promise<ManagedClass> {
    const res = await this.client.post<{ class: ManagedClass }>(
      `/api/classes/${encodeURIComponent(id)}/archive`,
      {},
    );
    return res.class;
  }

  public async listTeachers(): Promise<TeacherAccountSummary[]> {
    const res = await this.client.get<{ teachers: TeacherAccountSummary[] }>(
      '/api/owner/teachers',
    );
    return res.teachers;
  }

  public async assignTeacher(
    input: AssignTeacherInput,
  ): Promise<TeacherAccountSummary> {
    const res = await this.client.post<{ teacher: TeacherAccountSummary }>(
      '/api/owner/teachers',
      input,
    );
    return res.teacher;
  }

  public async createCourse(input: CourseSetupInput): Promise<Course> {
    const res = await this.client.post<{ course: Course }>(
      '/api/owner/courses',
      input,
    );
    return res.course;
  }

  public async setCourseClasses(
    courseId: string,
    classIds: string[],
  ): Promise<void> {
    await this.client.put<{ courseId: string; classIds: string[] }>(
      `/api/owner/courses/${encodeURIComponent(courseId)}/classes`,
      { classIds },
    );
  }

  public async createChapter(
    input: ChapterSetupInput,
  ): Promise<{ id: string; title: string; order: number }> {
    const res = await this.client.post<{
      chapter: { id: string; title: string; order: number };
    }>('/api/owner/chapters', input);
    return res.chapter;
  }

  public async createLesson(
    input: LessonSetupInput,
  ): Promise<{ id: string; title: string; summary: string }> {
    const res = await this.client.post<{
      lesson: { id: string; title: string; summary: string };
    }>('/api/owner/lessons', input);
    return res.lesson;
  }

  public async createTopic(input: TopicSetupInput): Promise<Topic> {
    const res = await this.client.post<{ topic: Topic }>(
      '/api/owner/topics',
      input,
    );
    return res.topic;
  }

  public async listStudentClasses(): Promise<StudentClass[]> {
    const res = await this.client.get<{ studentClasses: StudentClass[] }>(
      '/api/teacher/student-classes',
    );
    return res.studentClasses;
  }

  public async createStudentClass(input: StudentClassInput): Promise<StudentClass> {
    const res = await this.client.post<{ studentClass: StudentClass }>(
      '/api/teacher/student-classes',
      input,
    );
    return res.studentClass;
  }

  public async updateStudentClass(
    id: string,
    input: Partial<StudentClassInput>,
  ): Promise<StudentClass> {
    const res = await this.client.patch<{ studentClass: StudentClass }>(
      `/api/teacher/student-classes/${encodeURIComponent(id)}`,
      input,
    );
    return res.studentClass;
  }

  public async deleteStudentClass(id: string): Promise<void> {
    await this.client.delete<{ ok: boolean }>(
      `/api/teacher/student-classes/${encodeURIComponent(id)}`,
    );
  }

  public async listStudentClassMembers(studentClassId: string): Promise<StudentClassMember[]> {
    const res = await this.client.get<{ members: StudentClassMember[] }>(
      `/api/teacher/student-classes/${encodeURIComponent(studentClassId)}/members`,
    );
    return res.members;
  }

  public async addStudentClassMember(
    studentClassId: string,
    input: StudentClassMemberInput,
  ): Promise<StudentClassMember> {
    const res = await this.client.post<{ member: StudentClassMember }>(
      `/api/teacher/student-classes/${encodeURIComponent(studentClassId)}/members`,
      input,
    );
    return res.member;
  }

  public async bulkAddStudentClassMembers(
    studentClassId: string,
    rawText: string,
  ): Promise<BulkStudentClassMembersResult> {
    return this.client.post<BulkStudentClassMembersResult>(
      `/api/teacher/student-classes/${encodeURIComponent(studentClassId)}/members/bulk`,
      { rawText },
    );
  }

  public async bulkImportStudentRosterCsv(
    input: BulkStudentRosterImportInput,
  ): Promise<BulkStudentRosterImportResult> {
    return this.client.post<BulkStudentRosterImportResult>(
      '/api/teacher/student-classes/bulk-import-csv',
      input,
    );
  }

  public async acceptAllPendingStudentClassMembers(
    studentClassId: string,
  ): Promise<AcceptStudentClassMembersResult> {
    return this.client.post<AcceptStudentClassMembersResult>(
      `/api/teacher/student-classes/${encodeURIComponent(studentClassId)}/members/accept-all`,
      {},
    );
  }

  public async updateStudentClassMember(
    studentClassId: string,
    memberId: string,
    input: Partial<StudentClassMemberInput>,
  ): Promise<StudentClassMember> {
    const res = await this.client.patch<{ member: StudentClassMember }>(
      `/api/teacher/student-classes/${encodeURIComponent(studentClassId)}/members/${encodeURIComponent(memberId)}`,
      input,
    );
    return res.member;
  }

  public async deleteStudentClassMember(studentClassId: string, memberId: string): Promise<void> {
    await this.client.delete<{ ok: boolean }>(
      `/api/teacher/student-classes/${encodeURIComponent(studentClassId)}/members/${encodeURIComponent(memberId)}`,
    );
  }

  public async listTeacherCourses(): Promise<Course[]> {
    const res = await this.client.get<{ courses: Course[] }>('/api/teacher/courses');
    return res.courses;
  }

  public async updateCourse(id: string, input: Partial<CourseSetupInput>): Promise<Course> {
    const res = await this.client.patch<{ course: Course }>(
      `/api/teacher/courses/${encodeURIComponent(id)}`,
      input,
    );
    return res.course;
  }

  public async getCourseLessons(courseId: string): Promise<CourseLesson[]> {
    const res = await this.client.get<{ lessons: CourseLesson[] }>(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons`,
    );
    return res.lessons;
  }

  public async syncCourseLessons(
    courseId: string,
    rawLines: string,
  ): Promise<CourseLessonsSyncResult> {
    return this.client.put<CourseLessonsSyncResult>(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons`,
      { rawLines },
    );
  }

  public async updateCourseLessonLock(
    courseId: string,
    topicId: string,
    isLocked: boolean,
  ): Promise<{ courseId: string; lockedTopicIds: string[] }> {
    return this.client.patch<{ courseId: string; lockedTopicIds: string[] }>(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(topicId)}/lock`,
      { isLocked },
    );
  }

  public async listCourseSections(): Promise<CourseSection[]> {
    const res = await this.client.get<{ sections: CourseSection[] }>('/api/teacher/sections');
    return res.sections;
  }

  public async createCourseSection(input: CourseSectionInput): Promise<CourseSection> {
    const res = await this.client.post<{ section: CourseSection }>('/api/teacher/sections', input);
    return res.section;
  }

  public async updateCourseSection(
    id: string,
    input: Partial<CourseSectionInput>,
  ): Promise<CourseSection> {
    const res = await this.client.patch<{ section: CourseSection }>(
      `/api/teacher/sections/${encodeURIComponent(id)}`,
      input,
    );
    return res.section;
  }

  public async deleteCourseSection(id: string): Promise<void> {
    await this.client.delete<{ ok: boolean }>(
      `/api/teacher/sections/${encodeURIComponent(id)}`,
    );
  }

  public async listSectionEnrollments(sectionId: string): Promise<SectionEnrollment[]> {
    const res = await this.client.get<{ enrollments: SectionEnrollment[] }>(
      `/api/teacher/sections/${encodeURIComponent(sectionId)}/enrollments`,
    );
    return res.enrollments;
  }

  public async enrollSectionFromClass(
    sectionId: string,
    input: EnrollFromClassInput,
  ): Promise<EnrollFromClassResult> {
    return this.client.post<EnrollFromClassResult>(
      `/api/teacher/sections/${encodeURIComponent(sectionId)}/enroll-from-class`,
      input,
    );
  }

  public async updateSectionEnrollment(
    sectionId: string,
    enrollmentId: string,
    input: {
      status?: SectionEnrollment['status'];
      unlockedTopicIds?: string[] | null;
    },
  ): Promise<SectionEnrollment> {
    const res = await this.client.patch<{ enrollment: SectionEnrollment }>(
      `/api/teacher/sections/${encodeURIComponent(sectionId)}/enrollments/${encodeURIComponent(enrollmentId)}`,
      input,
    );
    return res.enrollment;
  }

  public async deleteSectionEnrollment(sectionId: string, enrollmentId: string): Promise<void> {
    await this.client.delete<{ ok: boolean }>(
      `/api/teacher/sections/${encodeURIComponent(sectionId)}/enrollments/${encodeURIComponent(enrollmentId)}`,
    );
  }

  public async listSectionTeachers(sectionId: string): Promise<SectionTeacherAssignment[]> {
    const res = await this.client.get<{ teachers: SectionTeacherAssignment[] }>(
      `/api/teacher/sections/${encodeURIComponent(sectionId)}/teachers`,
    );
    return res.teachers;
  }

  public async setSectionTeachers(
    sectionId: string,
    assignments: Array<string | SectionTeacherAssignmentInput>,
  ): Promise<SectionTeacherAssignment[]> {
    const hasObjectEntries = assignments.some((item) => typeof item !== 'string');
    const body = hasObjectEntries
      ? {
          assignments: assignments.map((item) =>
            typeof item === 'string'
              ? { teacherUserId: item, sectionRole: 'lead' as const, expiresAt: null }
              : item,
          ),
        }
      : { teacherUserIds: assignments as string[] };
    const res = await this.client.put<{ teachers: SectionTeacherAssignment[] }>(
      `/api/owner/sections/${encodeURIComponent(sectionId)}/teachers`,
      body,
    );
    return res.teachers;
  }

  public async listCourseBankPermissions(
    courseId: string,
  ): Promise<CourseBankPermissionAssignment[]> {
    const res = await this.client.get<{ permissions: CourseBankPermissionAssignment[] }>(
      `/api/owner/courses/${encodeURIComponent(courseId)}/bank-permissions`,
    );
    return res.permissions;
  }

  public async setCourseBankPermissions(
    courseId: string,
    assignments: CourseBankPermissionInput[],
  ): Promise<CourseBankPermissionAssignment[]> {
    const res = await this.client.put<{ permissions: CourseBankPermissionAssignment[] }>(
      `/api/owner/courses/${encodeURIComponent(courseId)}/bank-permissions`,
      { assignments },
    );
    return res.permissions;
  }

  public async createQuestionFlag(
    questionId: string,
    input: CreateQuestionFlagInput,
  ): Promise<QuestionFlagRecord> {
    const res = await this.client.post<{ flag: QuestionFlagRecord }>(
      `/api/questions/${encodeURIComponent(questionId)}/flags`,
      input,
    );
    return res.flag;
  }

  public async listMyQuestionFlags(params?: {
    status?: QuestionFlagStatus | 'all';
    page?: number;
    pageSize?: number;
  }): Promise<StudentQuestionFlagPageResponse> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.page !== undefined) qs.set('page', String(params.page));
    if (params?.pageSize !== undefined) qs.set('pageSize', String(params.pageSize));
    const encoded = qs.toString();
    return this.client.get<StudentQuestionFlagPageResponse>(
      `/api/student/question-flags/me${encoded ? `?${encoded}` : ''}`,
    );
  }

  public async listQuestionFlags(
    params?: QuestionFlagQueryParams,
  ): Promise<QuestionFlagPageResponse> {
    const qs = new URLSearchParams();
    if (params?.courseId) qs.set('courseId', params.courseId);
    if (params?.questionId) qs.set('questionId', params.questionId);
    if (params?.status) qs.set('status', params.status);
    if (params?.page !== undefined) qs.set('page', String(params.page));
    if (params?.pageSize !== undefined) qs.set('pageSize', String(params.pageSize));
    const encoded = qs.toString();
    return this.client.get<QuestionFlagPageResponse>(
      `/api/teacher/question-flags${encoded ? `?${encoded}` : ''}`,
    );
  }

  public async resolveQuestionFlag(
    flagId: string,
    input: ResolveQuestionFlagInput,
  ): Promise<QuestionFlagRecord> {
    const res = await this.client.patch<{ flag: QuestionFlagRecord }>(
      `/api/teacher/question-flags/${encodeURIComponent(flagId)}`,
      input,
    );
    return res.flag;
  }

  public async listAuditLogs(
    params?: AuditLogQueryParams,
  ): Promise<AuditLogPageResponse> {
    const qs = new URLSearchParams();
    if (params?.action) qs.set('action', params.action);
    if (params?.actorEmail) qs.set('actorEmail', params.actorEmail);
    if (params?.targetType) qs.set('targetType', params.targetType);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (params?.page !== undefined) qs.set('page', String(params.page));
    if (params?.pageSize !== undefined) qs.set('pageSize', String(params.pageSize));
    const encoded = qs.toString();
    return this.client.get<AuditLogPageResponse>(
      `/api/owner/audit-logs${encoded ? `?${encoded}` : ''}`,
    );
  }

  private buildAnalyticsQueryString(params?: AnalyticsStudentQueryParams): string {
    if (!params) return '';
    const qs = new URLSearchParams();
    if (params.courseId) qs.set('courseId', params.courseId);
    if (params.sectionId) qs.set('sectionId', params.sectionId);
    if (params.studentClassId) qs.set('studentClassId', params.studentClassId);
    if (params.mode) qs.set('mode', params.mode);
    if (params.days !== undefined && params.days !== null) {
      qs.set('days', String(params.days));
    }
    if (params.status) qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    if (params.sortBy) qs.set('sortBy', params.sortBy);
    if (params.sortDir) qs.set('sortDir', params.sortDir);
    if (params.page !== undefined) qs.set('page', String(params.page));
    if (params.pageSize !== undefined) qs.set('pageSize', String(params.pageSize));
    const encoded = qs.toString();
    return encoded ? `?${encoded}` : '';
  }

  public async getTeacherAnalyticsOverview(
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsOverviewResponse> {
    const qs = this.buildAnalyticsQueryString(params);
    return this.client.get<TeacherAnalyticsOverviewResponse>(
      `/api/teacher/analytics/overview${qs}`,
    );
  }

  public async getTeacherAnalyticsLessons(
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsLessonsResponse> {
    const qs = this.buildAnalyticsQueryString(params);
    return this.client.get<TeacherAnalyticsLessonsResponse>(
      `/api/teacher/analytics/lessons${qs}`,
    );
  }

  public async getTeacherAnalyticsStudents(
    params?: AnalyticsStudentQueryParams,
  ): Promise<TeacherAnalyticsStudentsResponse> {
    const qs = this.buildAnalyticsQueryString(params);
    return this.client.get<TeacherAnalyticsStudentsResponse>(
      `/api/teacher/analytics/students${qs}`,
    );
  }

  public async getTeacherAnalyticsStudentDetail(
    email: string,
    params?: AnalyticsFilterParams,
  ): Promise<TeacherAnalyticsStudentDetailResponse> {
    const qs = this.buildAnalyticsQueryString(params);
    return this.client.get<TeacherAnalyticsStudentDetailResponse>(
      `/api/teacher/analytics/students/${encodeURIComponent(email)}${qs}`,
    );
  }

  public async deleteUserAccount(userId: string): Promise<void> {
    await this.client.delete<{ ok: boolean }>(
      `/api/owner/users/${encodeURIComponent(userId)}`,
    );
  }

  public async resetDemoData(): Promise<void> {
    throw new Error(
      'Chức năng Reset Demo Data không khả dụng trong chế độ Production.',
    );
  }
}
