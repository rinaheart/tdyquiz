import type {
  AccessStatus,
  AnalyticsFilterParams,
  AnalyticsModeFilter,
  AnalyticsStudentQueryParams,
  AnalyticsStudentSortField,
  AnalyticsStudentStatusFilter,
  AssignTeacherInput,
  AuditLogTargetType,
  BulkStudentRosterImportInput,
  ChapterSetupInput,
  ClassInput,
  CourseBankPermissionInput,
  CourseSectionInput,
  CourseSetupInput,
  CreateProfileChangeRequestInput,
  CreateQuestionFlagInput,
  Difficulty,
  EnrollFromClassInput,
  LessonSetupInput,
  ProfileChangeRequestStatus,
  QuestionFlagStatus,
  QuestionInput,
  QuestionStatus,
  ResolveQuestionFlagInput,
  ReviewProfileChangeRequestInput,
  SectionTeacherAssignmentInput,
  StartAttemptInput,
  StartBookmarkedReviewInput,
  StartCourseExamInput,
  StartWrongReviewAttemptInput,
  StudentClassInput,
  StudentClassMemberInput,
  TopicSetupInput,
  UpsertBookmarkInput,
  UserRole,
  WrongQuestionFilter,
} from '../../shared/types';
import type {
  NormalizedTokenIdentity,
  TokenVerifier,
} from '../auth/authSession';
import {
  initializeAccountSession,
  synchronizeAccountEmail,
} from '../auth/accountLifecycle';
import type { D1DatabaseLike } from '../auth/d1Types';
import {
  authenticatePrincipal,
  verifyBearerTokenIdentity,
} from '../middleware/authMiddleware';
import {
  addAllowlistEntryRecord,
  archiveClassRecord,
  archiveQuestionRecord,
  approveAccessRequestRecord,
  approveProfileChangeRequest,
  assignTeacherAccount,
  bulkAddAllowlistRecords,
  checkDatabaseReadiness,
  commitQuestionsImport,
  createChapterRecord,
  createClassRecord,
  createCourseRecord,
  createLessonRecord,
  createProfileChangeRequest,
  createQuestionFlagRecord,
  createQuestionRecord,
  createStudentAccessRequest,
  createTopicRecord,
  deleteQuestionRecord,
  deleteStudentBookmark,
  discardPracticeAttempt,
  EXPECTED_SCHEMA_TABLES,
  EXPECTED_SCHEMA_TRIGGERS,
  getActiveAttemptForPrincipal,
  getAttemptResultForPrincipal,
  getCatalogForPrincipal,
  getQuestionForTeacher,
  getStudentDashboardForPrincipal,
  getStudentWrongQuestionsSummary,
  getTeacherDashboardForPrincipal,
  getTopicDetailForPrincipal,
  listAllowlistEntries,
  listAttemptHistoryForPrincipal,
  listAuditLogRecords,
  listClassesForPrincipal,
  listMyAccessRequestRecords,
  listMyProfileChangeRequests,
  listMyQuestionFlagRecords,
  listQuestionFlagRecords,
  listQuestionsForTeacher,
  listStudentBookmarks,
  listTeacherAccessRequestRecords,
  listTeacherAccounts,
  listTeacherProfileChangeRequests,
  listTopicsWithStatsForPrincipal,
  previewQuestionsImport,
  publishQuestionRecord,
  rejectAccessRequestRecord,
  rejectProfileChangeRequest,
  removeAllowlistEntryRecord,
  resolveQuestionFlagRecord,
  revokeUserSessions,
  saveAttemptResponseMonotonic,
  setCourseClassMappings,
  setUserGlobalBlockStatus,
  startBookmarkedQuestionsPracticeAttempt,
  startCourseExamAttempt,
  startPracticeAttempt,
  startWrongQuestionsPracticeAttempt,
  submitPracticeAttempt,
  toggleAttemptQuestionFlag,
  updateAllowlistEntryRecord,
  updateClassRecord,
  updateQuestionRecord,
  upsertStudentBookmark,
} from '../repositories/businessRepository';
import {
  acceptAllPendingStudentClassMembers,
  addStudentClassMember,
  bulkAddStudentClassMembers,
  bulkImportStudentRosterCsv,
  createCourseSection,
  createStudentClass,
  deleteCourseSection,
  deleteSectionEnrollment,
  deleteStudentClass,
  deleteStudentClassMember,
  deleteUserAccountRecord,
  enrollSectionFromClass,
  getCourseLessons,
  listCourseBankPermissions,
  listCourseSections,
  listSectionEnrollments,
  listSectionTeachers,
  listStudentClasses,
  listStudentClassMembers,
  listTeacherCourses,
  setCourseBankPermissions,
  setSectionTeachers,
  syncCourseLessons,
  updateCourseLessonLockRecord,
  updateCourseSection,
  updateSectionEnrollmentStatus,
  updateStudentClass,
  updateStudentClassMember,
  updateTeacherCourse,
} from '../repositories/academicHierarchyRepository';
import {
  getTeacherAnalyticsLessons,
  getTeacherAnalyticsOverview,
  getTeacherAnalyticsStudentDetail,
  getTeacherAnalyticsStudents,
} from '../repositories/analyticsRepository';
import {
  ApiHttpError,
  apiErrorResponse,
  jsonApiResponse,
} from './httpError';
import {
  enforceRateLimit,
  resolveClientIpKey,
  type RateLimitBindings,
} from './rateLimit';
import {
  DEFAULT_MAX_JSON_BODY_BYTES,
  IMPORT_MAX_JSON_BODY_BYTES,
  readJsonBodyWithLimit,
} from './requestBody';

export interface BusinessRouteContext {
  request: Request;
  pathname: string;
  searchParams: URLSearchParams;
  db?: D1DatabaseLike;
  tokenVerifier: TokenVerifier;
  firebaseProjectId?: string;
  initialOwnerEmail?: string;
  rateLimits?: RateLimitBindings;
}

async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BODY_BYTES,
): Promise<T> {
  return readJsonBodyWithLimit<T>(request, { maxBytes });
}

function requireConfiguredDb(db?: D1DatabaseLike): D1DatabaseLike {
  if (!db) {
    throw new ApiHttpError(
      503,
      'SERVICE_UNAVAILABLE',
      'Cơ sở dữ liệu D1 chưa được cấu hình.',
    );
  }
  return db;
}

function safeDecodePathParam(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Tham số đường dẫn URL không hợp lệ.',
    );
  }
}

async function verifyTokenWithRateLimit(
  request: Request,
  tokenVerifier: TokenVerifier,
  rateLimits: RateLimitBindings | undefined,
  unauthKeyPrefix: string,
): Promise<NormalizedTokenIdentity> {
  try {
    return await verifyBearerTokenIdentity(request, tokenVerifier);
  } catch (err) {
    if (
      (err instanceof ApiHttpError && (err.status === 401 || err.status === 500)) ||
      !(err instanceof ApiHttpError)
    ) {
      await enforceRateLimit(
        rateLimits?.RL_AUTH,
        `${unauthKeyPrefix}:${resolveClientIpKey(request)}`,
      );
    }
    throw err;
  }
}

async function authenticateWithRateLimit(
  request: Request,
  db: D1DatabaseLike,
  tokenVerifier: TokenVerifier,
  rateLimits: RateLimitBindings | undefined,
  options?: { allowPending?: boolean },
) {
  try {
    return await authenticatePrincipal(request, db, tokenVerifier, options);
  } catch (err) {
    if (
      (err instanceof ApiHttpError && (err.status === 401 || err.status === 500)) ||
      !(err instanceof ApiHttpError)
    ) {
      await enforceRateLimit(
        rateLimits?.RL_AUTH,
        `auth-api-unauth:${resolveClientIpKey(request)}`,
      );
    }
    throw err;
  }
}

export async function dispatchBusinessApiRoute(
  ctx: BusinessRouteContext,
): Promise<Response | null> {
  const { request, pathname, searchParams, tokenVerifier } = ctx;
  const method = request.method.toUpperCase();

  try {
    // ------------------------------------------------------------------
    // 1. GET /api/ready (Readiness probe checking all 22 D1 tables & 7 triggers)
    // ------------------------------------------------------------------
    if (pathname === '/api/ready') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'GET' },
        });
      }

      await enforceRateLimit(
        ctx.rateLimits?.RL_AUTH,
        `ready-ip:${resolveClientIpKey(request)}`,
      );

      const hasProjectId =
        typeof ctx.firebaseProjectId === 'string' &&
        ctx.firebaseProjectId.trim().length > 0;
      const hasOwnerEmail =
        typeof ctx.initialOwnerEmail === 'string' &&
        ctx.initialOwnerEmail.trim().length > 0;

      if (!ctx.db) {
        return jsonApiResponse(
          {
            ok: false,
            ready: false,
            status: 'not_ready',
            infrastructureReady: false,
            applicationSetup: {
              ownerConfigured: hasOwnerEmail,
              ownerBootstrapped: false,
            },
            presentTablesCount: 0,
            expectedTablesCount: EXPECTED_SCHEMA_TABLES.length,
            presentTriggersCount: 0,
            expectedTriggersCount: EXPECTED_SCHEMA_TRIGGERS.length,
            checks: {
              db: false,
              schemaTables: false,
              schemaTriggers: false,
              schema0003: false,
              schema0004: false,
              schema0006: false,
              schema0007: false,
              schema0008: false,
              schema0009: false,
              schema0010: false,
              schema0011: false,
              schema0012: false,
              firebaseProjectId: hasProjectId,
              initialOwnerEmail: hasOwnerEmail,
              ownerBootstrapped: false,
              ownerConfigured: hasOwnerEmail,
            },
          },
          503,
        );
      }

      const readiness = await checkDatabaseReadiness(ctx.db);
      const infrastructureReady = readiness.ready && hasProjectId;
      const ownerConfigured = readiness.ownerBootstrapped || hasOwnerEmail;
      const ready = infrastructureReady && ownerConfigured;
      return jsonApiResponse(
        {
          ok: ready,
          ready,
          status: ready ? 'ready' : 'not_ready',
          infrastructureReady,
          applicationSetup: {
            ownerConfigured,
            ownerBootstrapped: readiness.ownerBootstrapped,
          },
          presentTablesCount: readiness.tableCount,
          expectedTablesCount: readiness.expectedTableCount,
          presentTriggersCount: readiness.triggerCount,
          expectedTriggersCount: readiness.expectedTriggerCount,
          checks: {
            db: readiness.ready,
            schemaTables: readiness.missingTables.length === 0,
            schemaTriggers: readiness.missingTriggers.length === 0,
            schema0003: readiness.schema0003Ready,
            schema0004: readiness.schema0004Ready,
            schema0006: readiness.schema0006Ready,
            schema0007: readiness.schema0007Ready,
            schema0008: readiness.schema0008Ready,
            schema0009: readiness.schema0009Ready,
            schema0010: readiness.schema0010Ready,
            schema0011: readiness.schema0011Ready,
            schema0012: readiness.schema0012Ready,
            firebaseProjectId: hasProjectId,
            initialOwnerEmail: hasOwnerEmail,
            ownerBootstrapped: readiness.ownerBootstrapped,
            ownerConfigured,
          },
        },
        ready ? 200 : 503,
      );
    }

    // ------------------------------------------------------------------
    // 2. Auth Lifecycle (Slice 1B)
    // ------------------------------------------------------------------
    if (pathname === '/api/auth/initialize') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'POST' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const identity = await verifyTokenWithRateLimit(
        request,
        tokenVerifier,
        ctx.rateLimits,
        'auth-init-unauth',
      );
      await enforceRateLimit(
        ctx.rateLimits?.RL_AUTH,
        `auth-init:user:${identity.firebaseUid}`,
      );
      const body = await readJsonBody<{ displayName?: string }>(request);
      const result = await initializeAccountSession(db, {
        identity,
        initialOwnerEmail: ctx.initialOwnerEmail,
        displayName:
          typeof body.displayName === 'string' ? body.displayName : undefined,
      });
      return jsonApiResponse(result, 200);
    }

    if (
      pathname === '/api/auth/sync-profile' ||
      pathname === '/api/auth/sync-email'
    ) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'POST' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const identity = await verifyTokenWithRateLimit(
        request,
        tokenVerifier,
        ctx.rateLimits,
        'auth-sync-unauth',
      );
      await enforceRateLimit(
        ctx.rateLimits?.RL_AUTH,
        `auth-sync:user:${identity.firebaseUid}`,
      );
      const result = await synchronizeAccountEmail(db, identity);
      return jsonApiResponse(result, 200);
    }

    // ------------------------------------------------------------------
    // 3. Classes & Owner Setup (Slice 2 & 3)
    // ------------------------------------------------------------------
    if (pathname === '/api/classes' || pathname === '/api/teacher/classes') {
      const db = requireConfiguredDb(ctx.db);
      if (method === 'GET') {
        const principal = await authenticateWithRateLimit(
          request,
          db,
          tokenVerifier,
          ctx.rateLimits,
          { allowPending: true },
        );
        await enforceRateLimit(
          ctx.rateLimits?.RL_ATTEMPTS,
          `read:user:${principal.userId}`,
        );
        const classes = await listClassesForPrincipal(db, principal);
        return jsonApiResponse({ classes }, 200);
      }
      if (method === 'POST') {
        const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
        await enforceRateLimit(
          ctx.rateLimits?.RL_TEACHER_ADMIN,
          `teacher-admin:user:${principal.userId}`,
        );
        const body = await readJsonBody<ClassInput>(request);
        const created = await createClassRecord(db, principal, body);
        return jsonApiResponse({ class: created }, 201);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const archiveClassMatch =
      /^\/api\/(?:teacher\/)?classes\/([^/]+)\/archive$/.exec(pathname);
    if (archiveClassMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const updated = await archiveClassRecord(
        db,
        principal,
        safeDecodePathParam(archiveClassMatch[1]),
      );
      return jsonApiResponse({ class: updated }, 200);
    }

    const classDetailMatch = /^\/api\/(?:teacher\/)?classes\/([^/]+)$/.exec(
      pathname,
    );
    if (classDetailMatch) {
      if (method !== 'PATCH') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<Partial<ClassInput>>(request);
      const updated = await updateClassRecord(
        db,
        principal,
        safeDecodePathParam(classDetailMatch[1]),
        body,
      );
      return jsonApiResponse({ class: updated }, 200);
    }

    if (pathname === '/api/owner/teachers') {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      if (method === 'GET') {
        const teachers = await listTeacherAccounts(db, principal);
        return jsonApiResponse({ teachers }, 200);
      }
      if (method === 'POST') {
        const body = await readJsonBody<AssignTeacherInput>(request);
        const teacher = await assignTeacherAccount(db, principal, body);
        return jsonApiResponse({ teacher }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const ownerUserBlockMatch = /^\/api\/owner\/users\/([^/]+)\/block$/.exec(
      pathname,
    );
    if (ownerUserBlockMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<{ blocked?: boolean }>(request);
      const user = await setUserGlobalBlockStatus(
        db,
        principal,
        safeDecodePathParam(ownerUserBlockMatch[1]),
        body.blocked !== false,
      );
      return jsonApiResponse({ user }, 200);
    }

    const ownerUserRevokeMatch = /^\/api\/owner\/users\/([^/]+)\/revoke-sessions$/.exec(
      pathname,
    );
    if (ownerUserRevokeMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'POST' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      await readJsonBody(request);
      const result = await revokeUserSessions(
        db,
        principal,
        safeDecodePathParam(ownerUserRevokeMatch[1]),
      );
      return jsonApiResponse(result, 200);
    }

    const ownerUserDeleteMatch = /^\/api\/owner\/users\/([^/]+)$/.exec(pathname);
    if (ownerUserDeleteMatch) {
      if (method !== 'DELETE') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'DELETE' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      await deleteUserAccountRecord(
        db,
        principal,
        safeDecodePathParam(ownerUserDeleteMatch[1]),
      );
      return jsonApiResponse({ ok: true }, 200);
    }

    // ------------------------------------------------------------------
    // 4B. 4-Tier Academic Hierarchy v2 (Lớp SV, Học phần/Bài, LHP)
    // ------------------------------------------------------------------
    if (pathname === '/api/teacher/student-classes/bulk-import-csv') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<BulkStudentRosterImportInput>(
        request,
        IMPORT_MAX_JSON_BODY_BYTES,
      );
      const result = await bulkImportStudentRosterCsv(db, principal, {
        rawText: String(body.rawText ?? ''),
        initialStatus: body.initialStatus === 'active' ? 'active' : 'pending',
      });
      return jsonApiResponse(result, 200);
    }

    const studentClassAcceptAllMatch =
      /^\/api\/teacher\/student-classes\/([^/]+)\/members\/accept-all$/.exec(pathname);
    if (studentClassAcceptAllMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const result = await acceptAllPendingStudentClassMembers(
        db,
        principal,
        safeDecodePathParam(studentClassAcceptAllMatch[1]),
      );
      return jsonApiResponse(result, 200);
    }

    const studentClassBulkMatch =
      /^\/api\/teacher\/student-classes\/([^/]+)\/members\/bulk$/.exec(pathname);
    if (studentClassBulkMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<{ rawText?: string }>(request);
      const result = await bulkAddStudentClassMembers(
        db,
        principal,
        safeDecodePathParam(studentClassBulkMatch[1]),
        String(body.rawText ?? ''),
      );
      return jsonApiResponse(result, 200);
    }

    const studentClassMemberItemMatch =
      /^\/api\/teacher\/student-classes\/([^/]+)\/members\/([^/]+)$/.exec(pathname);
    if (studentClassMemberItemMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const studentClassId = safeDecodePathParam(studentClassMemberItemMatch[1]);
      const memberId = safeDecodePathParam(studentClassMemberItemMatch[2]);
      if (method === 'PATCH') {
        const body = await readJsonBody<Partial<StudentClassMemberInput>>(request);
        const member = await updateStudentClassMember(
          db,
          principal,
          studentClassId,
          memberId,
          body,
        );
        return jsonApiResponse({ member }, 200);
      }
      if (method === 'DELETE') {
        await deleteStudentClassMember(db, principal, studentClassId, memberId);
        return jsonApiResponse({ ok: true }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const studentClassMembersMatch =
      /^\/api\/teacher\/student-classes\/([^/]+)\/members$/.exec(pathname);
    if (studentClassMembersMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const studentClassId = safeDecodePathParam(studentClassMembersMatch[1]);
      if (method === 'GET') {
        const members = await listStudentClassMembers(db, principal, studentClassId);
        return jsonApiResponse({ members }, 200);
      }
      if (method === 'POST') {
        const body = await readJsonBody<StudentClassMemberInput>(request);
        const member = await addStudentClassMember(db, principal, studentClassId, body);
        return jsonApiResponse({ member }, 201);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const studentClassItemMatch = /^\/api\/teacher\/student-classes\/([^/]+)$/.exec(pathname);
    if (studentClassItemMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const studentClassId = safeDecodePathParam(studentClassItemMatch[1]);
      if (method === 'PATCH') {
        const body = await readJsonBody<Partial<StudentClassInput>>(request);
        const studentClass = await updateStudentClass(db, principal, studentClassId, body);
        return jsonApiResponse({ studentClass }, 200);
      }
      if (method === 'DELETE') {
        await deleteStudentClass(db, principal, studentClassId);
        return jsonApiResponse({ ok: true }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    if (pathname === '/api/teacher/student-classes') {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      if (method === 'GET') {
        const studentClasses = await listStudentClasses(db, principal);
        return jsonApiResponse({ studentClasses }, 200);
      }
      if (method === 'POST') {
        const body = await readJsonBody<StudentClassInput>(request);
        const studentClass = await createStudentClass(db, principal, body);
        return jsonApiResponse({ studentClass }, 201);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const teacherCourseLessonsMatch =
      /^\/api\/teacher\/courses\/([^/]+)\/lessons$/.exec(pathname);
    if (teacherCourseLessonsMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const courseId = safeDecodePathParam(teacherCourseLessonsMatch[1]);
      if (method === 'GET') {
        const lessons = await getCourseLessons(db, principal, courseId);
        return jsonApiResponse({ lessons }, 200);
      }
      if (method === 'PUT') {
        const body = await readJsonBody<{ rawLines?: string; linesText?: string }>(request);
        const rawLines =
          typeof body.rawLines === 'string'
            ? body.rawLines
            : typeof body.linesText === 'string'
              ? body.linesText
              : '';
        const result = await syncCourseLessons(db, principal, courseId, rawLines);
        return jsonApiResponse(result, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const teacherCourseLessonLockMatch =
      /^\/api\/teacher\/courses\/([^/]+)\/lessons\/([^/]+)\/lock$/.exec(pathname);
    if (teacherCourseLessonLockMatch) {
      if (method !== 'PATCH') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const courseId = safeDecodePathParam(teacherCourseLessonLockMatch[1]);
      const topicId = safeDecodePathParam(teacherCourseLessonLockMatch[2]);
      const body = await readJsonBody<{ isLocked?: boolean }>(request);
      const result = await updateCourseLessonLockRecord(
        db,
        principal,
        courseId,
        topicId,
        Boolean(body.isLocked),
      );
      return jsonApiResponse(result, 200);
    }

    const teacherCourseItemMatch = /^\/api\/teacher\/courses\/([^/]+)$/.exec(pathname);
    if (teacherCourseItemMatch) {
      if (method !== 'PATCH') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<Partial<CourseSetupInput>>(request);
      const course = await updateTeacherCourse(
        db,
        principal,
        safeDecodePathParam(teacherCourseItemMatch[1]),
        body,
      );
      return jsonApiResponse({ course }, 200);
    }

    if (pathname === '/api/teacher/courses') {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      if (method === 'GET') {
        const courses = await listTeacherCourses(db, principal);
        return jsonApiResponse({ courses }, 200);
      }
      if (method === 'POST') {
        if (principal.role !== 'owner') {
          throw new ApiHttpError(
            403,
            'FORBIDDEN',
            'Chỉ quản trị viên hệ thống (Owner) mới có quyền tạo Học phần mới.',
          );
        }
        const body = await readJsonBody<CourseSetupInput>(request);
        const course = await createCourseRecord(db, principal, body);
        return jsonApiResponse({ course }, 201);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const sectionEnrollFromClassMatch =
      /^\/api\/teacher\/sections\/([^/]+)\/enroll-from-class$/.exec(pathname);
    if (sectionEnrollFromClassMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<EnrollFromClassInput>(request);
      const result = await enrollSectionFromClass(
        db,
        principal,
        safeDecodePathParam(sectionEnrollFromClassMatch[1]),
        body,
      );
      return jsonApiResponse(result, 200);
    }

    const sectionEnrollmentItemMatch =
      /^\/api\/teacher\/sections\/([^/]+)\/enrollments\/([^/]+)$/.exec(pathname);
    if (sectionEnrollmentItemMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const sectionId = safeDecodePathParam(sectionEnrollmentItemMatch[1]);
      const enrollmentId = safeDecodePathParam(sectionEnrollmentItemMatch[2]);
      if (method === 'PATCH') {
        const body = await readJsonBody<{
          status?: AccessStatus;
          unlockedTopicIds?: string[] | null;
        }>(request);
        const enrollment = await updateSectionEnrollmentStatus(
          db,
          principal,
          sectionId,
          enrollmentId,
          body.status,
          body.unlockedTopicIds,
        );
        return jsonApiResponse({ enrollment }, 200);
      }
      if (method === 'DELETE') {
        await deleteSectionEnrollment(db, principal, sectionId, enrollmentId);
        return jsonApiResponse({ ok: true }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const ownerSectionTeachersMatch =
      /^\/api\/owner\/sections\/([^/]+)\/teachers$/.exec(pathname);
    if (ownerSectionTeachersMatch) {
      if (method !== 'PUT') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<{
        assignments?: SectionTeacherAssignmentInput[];
        teacherUserIds?: string[];
      }>(request);
      const payload = Array.isArray(body.assignments)
        ? body.assignments
        : Array.isArray(body.teacherUserIds)
          ? body.teacherUserIds
          : [];
      const teachers = await setSectionTeachers(
        db,
        principal,
        safeDecodePathParam(ownerSectionTeachersMatch[1]),
        payload,
      );
      return jsonApiResponse({ teachers }, 200);
    }

    const ownerCourseBankPermsMatch =
      /^\/api\/owner\/courses\/([^/]+)\/bank-permissions$/.exec(pathname);
    if (ownerCourseBankPermsMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const courseId = safeDecodePathParam(ownerCourseBankPermsMatch[1]);
      if (method === 'GET') {
        const permissions = await listCourseBankPermissions(db, principal, courseId);
        return jsonApiResponse({ permissions }, 200);
      }
      if (method === 'PUT') {
        const body = await readJsonBody<{
          assignments?: CourseBankPermissionInput[];
        }>(request);
        const permissions = await setCourseBankPermissions(
          db,
          principal,
          courseId,
          Array.isArray(body.assignments) ? body.assignments : [],
        );
        return jsonApiResponse({ permissions }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    if (pathname === '/api/owner/audit-logs') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const rawTarget = searchParams.get('targetType')?.trim() || undefined;
      const page = Number(searchParams.get('page') ?? '1');
      const pageSize = Number(searchParams.get('pageSize') ?? '20');
      const result = await listAuditLogRecords(db, principal, {
        action: searchParams.get('action')?.trim() || undefined,
        actorEmail: searchParams.get('actorEmail')?.trim() || undefined,
        targetType: rawTarget as AuditLogTargetType | 'all' | undefined,
        from: searchParams.get('from')?.trim() || undefined,
        to: searchParams.get('to')?.trim() || undefined,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      return jsonApiResponse(result, 200);
    }

    const sectionTeachersMatch =
      /^\/api\/teacher\/sections\/([^/]+)\/teachers$/.exec(pathname);
    if (sectionTeachersMatch) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const teachers = await listSectionTeachers(
        db,
        principal,
        safeDecodePathParam(sectionTeachersMatch[1]),
      );
      return jsonApiResponse({ teachers }, 200);
    }

    const sectionEnrollmentsMatch =
      /^\/api\/teacher\/sections\/([^/]+)\/enrollments$/.exec(pathname);
    if (sectionEnrollmentsMatch) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const enrollments = await listSectionEnrollments(
        db,
        principal,
        safeDecodePathParam(sectionEnrollmentsMatch[1]),
      );
      return jsonApiResponse({ enrollments }, 200);
    }

    const sectionItemMatch = /^\/api\/teacher\/sections\/([^/]+)$/.exec(pathname);
    if (sectionItemMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const sectionId = safeDecodePathParam(sectionItemMatch[1]);
      if (method === 'PATCH') {
        const body = await readJsonBody<Partial<CourseSectionInput>>(request);
        const section = await updateCourseSection(db, principal, sectionId, body);
        return jsonApiResponse({ section }, 200);
      }
      if (method === 'DELETE') {
        await deleteCourseSection(db, principal, sectionId);
        return jsonApiResponse({ ok: true }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    if (pathname === '/api/teacher/sections') {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      if (method === 'GET') {
        const sections = await listCourseSections(db, principal);
        return jsonApiResponse({ sections }, 200);
      }
      if (method === 'POST') {
        const body = await readJsonBody<CourseSectionInput>(request);
        const section = await createCourseSection(db, principal, body);
        return jsonApiResponse({ section }, 201);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    if (pathname === '/api/owner/courses') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      if (principal.role !== 'owner') {
        throw new ApiHttpError(
          403,
          'FORBIDDEN',
          'Chỉ quản trị viên hệ thống (Owner) mới có quyền tạo Học phần mới.',
        );
      }
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<CourseSetupInput>(request);
      const course = await createCourseRecord(db, principal, body);
      return jsonApiResponse({ course }, 201);
    }

    const courseClassesMatch = /^\/api\/owner\/courses\/([^/]+)\/classes$/.exec(
      pathname,
    );
    if (courseClassesMatch) {
      if (method !== 'PUT') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<{ classIds?: string[] }>(request);
      const courseId = safeDecodePathParam(courseClassesMatch[1]);
      const classIds = await setCourseClassMappings(
        db,
        principal,
        courseId,
        Array.isArray(body.classIds) ? body.classIds : [],
      );
      return jsonApiResponse({ courseId, classIds }, 200);
    }

    if (pathname === '/api/owner/chapters') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<
        ChapterSetupInput & { sortOrder?: number }
      >(request);
      const chapter = await createChapterRecord(db, principal, {
        courseId: body.courseId,
        title: body.title,
        order: body.order ?? body.sortOrder,
      });
      return jsonApiResponse({ chapter }, 201);
    }

    if (pathname === '/api/owner/lessons') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<
        LessonSetupInput & { sortOrder?: number }
      >(request);
      const lesson = await createLessonRecord(db, principal, {
        chapterId: body.chapterId,
        title: body.title,
        summary: body.summary,
        order: body.order ?? body.sortOrder,
      });
      return jsonApiResponse({ lesson }, 201);
    }

    if (pathname === '/api/owner/topics') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<TopicSetupInput & { sortOrder?: number }>(
        request,
      );
      const topic = await createTopicRecord(db, principal, {
        courseId: body.courseId,
        chapterId: body.chapterId,
        lessonId: body.lessonId,
        title: body.title,
        description: body.description,
        estimatedMinutes: body.estimatedMinutes,
        order: body.order ?? body.sortOrder,
        defaultQuestionCount: body.defaultQuestionCount,
        defaultEasyRatio: body.defaultEasyRatio,
        defaultMediumRatio: body.defaultMediumRatio,
        defaultHardRatio: body.defaultHardRatio,
        defaultPassThresholdPercent: body.defaultPassThresholdPercent,
      });
      return jsonApiResponse({ topic }, 201);
    }

    // ------------------------------------------------------------------
    // 4. Allowlist CRUD & Bulk Add (Slice 2)
    // ------------------------------------------------------------------
    if (
      pathname === '/api/allowlist/bulk' ||
      pathname === '/api/teacher/allowlist/bulk'
    ) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<{
        rawEmails?: string[];
        emails?: string[];
        classId?: string;
      }>(request);
      const rawEmails = Array.isArray(body.rawEmails)
        ? body.rawEmails
        : Array.isArray(body.emails)
          ? body.emails
          : [];
      const result = await bulkAddAllowlistRecords(
        db,
        principal,
        rawEmails,
        String(body.classId ?? ''),
      );
      return jsonApiResponse(result, 200);
    }

    if (pathname === '/api/allowlist' || pathname === '/api/teacher/allowlist') {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      if (method === 'GET') {
        const classId = searchParams.get('classId') ?? undefined;
        const status = (searchParams.get('status') as AccessStatus | null) ?? undefined;
        const search = searchParams.get('search') ?? undefined;
        const entries = await listAllowlistEntries(db, principal, {
          classId,
          status,
          search,
        });
        return jsonApiResponse({ entries }, 200);
      }
      if (method === 'POST') {
        const body = await readJsonBody<{
          email: string;
          displayName: string;
          studentCode?: string;
          classId: string;
          role?: UserRole;
          status?: AccessStatus;
        }>(request);
        const entry = await addAllowlistEntryRecord(db, principal, body);
        return jsonApiResponse({ entry }, 201);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    const allowlistItemMatch = /^\/api\/(?:teacher\/)?allowlist\/([^/]+)$/.exec(
      pathname,
    );
    if (allowlistItemMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const id = safeDecodePathParam(allowlistItemMatch[1]);
      if (method === 'PATCH') {
        const body = await readJsonBody<Record<string, unknown>>(request);
        const entry = await updateAllowlistEntryRecord(db, principal, id, body);
        return jsonApiResponse({ entry }, 200);
      }
      if (method === 'DELETE') {
        await removeAllowlistEntryRecord(db, principal, id);
        return jsonApiResponse({ ok: true }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    // ------------------------------------------------------------------
    // 5. Access Requests (Slice 2)
    // ------------------------------------------------------------------
    if (
      pathname === '/api/access-requests/me' ||
      pathname === '/api/access-requests/mine'
    ) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(
        request,
        db,
        tokenVerifier,
        ctx.rateLimits,
        { allowPending: true },
      );
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const requests = await listMyAccessRequestRecords(db, principal);
      return jsonApiResponse(
        {
          requests,
          request: requests[0] ?? null,
        },
        200,
      );
    }

    const approveReqMatch =
      /^\/api\/(?:teacher\/)?access-requests\/([^/]+)\/approve$/.exec(pathname);
    if (approveReqMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<{
        classId?: string;
        reviewNote?: string;
        replaceEmailForCode?: boolean;
      }>(request);
      const entry = await approveAccessRequestRecord(
        db,
        principal,
        safeDecodePathParam(approveReqMatch[1]),
        body.classId,
        body.reviewNote,
        {
          replaceEmailForCode: body.replaceEmailForCode === true,
          reviewNote: body.reviewNote,
        },
      );
      return jsonApiResponse({ entry }, 200);
    }

    const rejectReqMatch =
      /^\/api\/(?:teacher\/)?access-requests\/([^/]+)\/reject$/.exec(pathname);
    if (rejectReqMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<{ reviewNote?: string }>(request);
      const rejected = await rejectAccessRequestRecord(
        db,
        principal,
        safeDecodePathParam(rejectReqMatch[1]),
        body.reviewNote,
      );
      return jsonApiResponse({ request: rejected }, 200);
    }

    if (pathname === '/api/teacher/access-requests') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const status =
        (searchParams.get('status') as 'pending' | 'approved' | 'rejected' | null) ??
        undefined;
      const requests = await listTeacherAccessRequestRecords(
        db,
        principal,
        status,
      );
      return jsonApiResponse({ requests }, 200);
    }

    if (pathname === '/api/access-requests') {
      const db = requireConfiguredDb(ctx.db);
      if (method === 'POST') {
        const principal = await authenticateWithRateLimit(
          request,
          db,
          tokenVerifier,
          ctx.rateLimits,
          { allowPending: true },
        );
        await enforceRateLimit(
          ctx.rateLimits?.RL_ACCESS_REQUESTS,
          `access-req:user:${principal.userId}`,
        );
        const body = await readJsonBody<{
          displayName?: string;
          studentCode?: string;
          requestedClassId?: string;
          note?: string;
        }>(request);
        const created = await createStudentAccessRequest(db, principal, {
          displayName: String(body.displayName ?? ''),
          studentCode: body.studentCode,
          requestedClassId: String(body.requestedClassId ?? ''),
          note: body.note,
        });
        return jsonApiResponse({ request: created }, 201);
      }
      if (method === 'GET') {
        const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
        await enforceRateLimit(
          ctx.rateLimits?.RL_TEACHER_ADMIN,
          `teacher-admin:user:${principal.userId}`,
        );
        const status =
          (searchParams.get('status') as 'pending' | 'approved' | 'rejected' | null) ??
          undefined;
        const requests = await listTeacherAccessRequestRecords(
          db,
          principal,
          status,
        );
        return jsonApiResponse({ requests }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    // ------------------------------------------------------------------
    // 5B. Student Profile Change Requests (Wave S1)
    // ------------------------------------------------------------------
    if (pathname === '/api/student/profile-change-requests/me') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const requests = await listMyProfileChangeRequests(db, principal);
      return jsonApiResponse({ requests }, 200);
    }

    if (pathname === '/api/student/profile-change-requests') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ACCESS_REQUESTS,
        `profile-change:user:${principal.userId}`,
      );
      const body = await readJsonBody<CreateProfileChangeRequestInput>(request);
      const created = await createProfileChangeRequest(db, principal, body);
      return jsonApiResponse({ request: created }, 201);
    }

    const approveProfileChangeMatch =
      /^\/api\/teacher\/profile-change-requests\/([^/]+)\/approve$/.exec(pathname);
    if (approveProfileChangeMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<ReviewProfileChangeRequestInput>(request);
      const updated = await approveProfileChangeRequest(
        db,
        principal,
        safeDecodePathParam(approveProfileChangeMatch[1]),
        body.reviewNote,
      );
      return jsonApiResponse({ request: updated }, 200);
    }

    const rejectProfileChangeMatch =
      /^\/api\/teacher\/profile-change-requests\/([^/]+)\/reject$/.exec(pathname);
    if (rejectProfileChangeMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<ReviewProfileChangeRequestInput>(request);
      const updated = await rejectProfileChangeRequest(
        db,
        principal,
        safeDecodePathParam(rejectProfileChangeMatch[1]),
        body.reviewNote,
      );
      return jsonApiResponse({ request: updated }, 200);
    }

    if (pathname === '/api/teacher/profile-change-requests') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const rawStatus = searchParams.get('status')?.trim();
      const status: ProfileChangeRequestStatus | undefined =
        rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'rejected'
          ? rawStatus
          : undefined;
      const requests = await listTeacherProfileChangeRequests(db, principal, status);
      return jsonApiResponse({ requests }, 200);
    }

    // ------------------------------------------------------------------
    // 6. Catalog, Topics & Dashboards (Slice 3 & 8)
    // ------------------------------------------------------------------
    if (pathname === '/api/catalog') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const courses = await getCatalogForPrincipal(db, principal);
      return jsonApiResponse({ courses }, 200);
    }

    if (pathname === '/api/topics') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const courseId = searchParams.get('courseId') ?? undefined;
      const topics = await listTopicsWithStatsForPrincipal(
        db,
        principal,
        courseId,
      );
      return jsonApiResponse({ topics }, 200);
    }

    const topicMatch = /^\/api\/topics\/([^/]+)$/.exec(pathname);
    if (topicMatch) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const topic = await getTopicDetailForPrincipal(
        db,
        principal,
        safeDecodePathParam(topicMatch[1]),
      );
      return jsonApiResponse({ topic }, 200);
    }

    if (
      pathname === '/api/student/dashboard' ||
      pathname === '/api/dashboard/student'
    ) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const summary = await getStudentDashboardForPrincipal(db, principal);
      return jsonApiResponse(summary, 200);
    }

    if (pathname === '/api/student/wrong-questions') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'GET' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const rawFilter = searchParams.get('filter')?.trim();
      const filter: WrongQuestionFilter =
        rawFilter === 'mastered' || rawFilter === 'all'
          ? rawFilter
          : 'need_review';
      const limit = Number(searchParams.get('limit') ?? '100');
      const summary = await getStudentWrongQuestionsSummary(db, principal, {
        courseId: searchParams.get('courseId')?.trim() || undefined,
        filter,
        limit: Number.isFinite(limit) ? limit : 100,
      });
      return jsonApiResponse(summary, 200);
    }

    if (pathname === '/api/student/bookmarks') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'GET' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const summary = await listStudentBookmarks(db, principal, {
        courseId: searchParams.get('courseId')?.trim() || undefined,
      });
      return jsonApiResponse(summary, 200);
    }

    const studentBookmarkItemMatch =
      /^\/api\/student\/bookmarks\/([^/]+)$/.exec(pathname);
    if (studentBookmarkItemMatch) {
      if (method !== 'PUT' && method !== 'DELETE') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'PUT, DELETE' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `bookmark:user:${principal.userId}`,
      );
      const questionId = safeDecodePathParam(studentBookmarkItemMatch[1]);
      if (method === 'PUT') {
        const body = await readJsonBody<UpsertBookmarkInput>(request);
        const result = await upsertStudentBookmark(db, principal, questionId, body);
        return jsonApiResponse(result, 200);
      }
      const result = await deleteStudentBookmark(db, principal, questionId);
      return jsonApiResponse(result, 200);
    }

    if (
      pathname === '/api/teacher/dashboard' ||
      pathname === '/api/dashboard/teacher'
    ) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const summary = await getTeacherDashboardForPrincipal(db, principal);
      return jsonApiResponse(summary, 200);
    }

    // ------------------------------------------------------------------
    // 6B. Teacher & Owner Analytics (Read-Only Progress & Weighted Accuracy)
    // ------------------------------------------------------------------
    if (pathname.startsWith('/api/teacher/analytics/')) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );

      const rawMode = searchParams.get('mode')?.trim().toLowerCase();
      const mode: AnalyticsModeFilter =
        rawMode === 'exam' || rawMode === 'all' || rawMode === 'practice'
          ? rawMode
          : 'practice';
      const rawDays = searchParams.get('days')?.trim();
      const days =
        rawDays === '7' ? 7 : rawDays === '30' ? 30 : null;
      const baseFilter: AnalyticsFilterParams = {
        courseId: searchParams.get('courseId')?.trim() || undefined,
        sectionId: searchParams.get('sectionId')?.trim() || undefined,
        studentClassId: searchParams.get('studentClassId')?.trim() || undefined,
        mode,
        days,
      };

      if (pathname === '/api/teacher/analytics/overview') {
        const overview = await getTeacherAnalyticsOverview(db, principal, baseFilter);
        return jsonApiResponse(overview, 200);
      }

      if (pathname === '/api/teacher/analytics/lessons') {
        const lessons = await getTeacherAnalyticsLessons(db, principal, baseFilter);
        return jsonApiResponse(lessons, 200);
      }

      if (pathname === '/api/teacher/analytics/students') {
        const rawStatus = searchParams.get('status')?.trim();
        const status: AnalyticsStudentStatusFilter =
          rawStatus === 'not_started' ||
          rawStatus === 'at_risk' ||
          rawStatus === 'progressing' ||
          rawStatus === 'passed'
            ? rawStatus
            : 'all';
        const rawSortBy = searchParams.get('sortBy')?.trim();
        const sortBy: AnalyticsStudentSortField =
          rawSortBy === 'accuracy' ||
          rawSortBy === 'bestScore' ||
          rawSortBy === 'attempts' ||
          rawSortBy === 'lastAttemptAt' ||
          rawSortBy === 'name' ||
          rawSortBy === 'studentCode'
            ? rawSortBy
            : 'studentCode';
        const rawSortDir = searchParams.get('sortDir')?.trim();
        const sortDir: 'asc' | 'desc' = rawSortDir === 'desc' ? 'desc' : 'asc';
        const page = Number(searchParams.get('page') ?? '1');
        const pageSize = Number(searchParams.get('pageSize') ?? '25');
        const studentParams: AnalyticsStudentQueryParams = {
          ...baseFilter,
          status,
          search: searchParams.get('search')?.trim() || undefined,
          sortBy,
          sortDir,
          page: Number.isFinite(page) ? page : 1,
          pageSize: Number.isFinite(pageSize) ? pageSize : 25,
        };
        const students = await getTeacherAnalyticsStudents(db, principal, studentParams);
        return jsonApiResponse(students, 200);
      }

      const studentDetailMatch = /^\/api\/teacher\/analytics\/students\/([^/]+)$/.exec(pathname);
      if (studentDetailMatch) {
        const email = safeDecodePathParam(studentDetailMatch[1]);
        const detail = await getTeacherAnalyticsStudentDetail(db, principal, email, baseFilter);
        return jsonApiResponse(detail, 200);
      }
    }

    // ------------------------------------------------------------------
    // 7. Teacher Question Bank CRUD & Import (Slice 4)
    // ------------------------------------------------------------------
    if (pathname === '/api/teacher/questions/import/preview') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_QUESTION_IMPORT,
        `q-import:user:${principal.userId}`,
      );
      const body = await readJsonBody<{
        format?: 'csv' | 'json';
        content?: string;
        courseId?: string;
        defaultTopicId?: string;
      }>(request, IMPORT_MAX_JSON_BODY_BYTES);
      if (body.defaultTopicId !== undefined) {
        if (typeof body.defaultTopicId !== 'string' || body.defaultTopicId.trim().length > 128) {
          throw new ApiHttpError(
            400,
            'VALIDATION_ERROR',
            'Mã chủ đề mặc định (defaultTopicId) phải là chuỗi không vượt quá 128 ký tự.',
          );
        }
      }
      const preview = await previewQuestionsImport(db, principal, {
        format: body.format === 'json' ? 'json' : 'csv',
        content: String(body.content ?? ''),
        courseId: typeof body.courseId === 'string' ? body.courseId : undefined,
        defaultTopicId: typeof body.defaultTopicId === 'string' ? body.defaultTopicId : undefined,
      });
      return jsonApiResponse(preview, 200);
    }

    if (pathname === '/api/teacher/questions/import/commit') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_QUESTION_IMPORT,
        `q-import:user:${principal.userId}`,
      );
      const body = await readJsonBody<{
        format?: 'csv' | 'json';
        content?: string;
        courseId?: string;
        defaultTopicId?: string;
        idempotencyKey?: string;
        chunkIndex?: number;
        totalChunks?: number;
        totalRows?: number;
      }>(request, IMPORT_MAX_JSON_BODY_BYTES);
      if (body.defaultTopicId !== undefined) {
        if (typeof body.defaultTopicId !== 'string' || body.defaultTopicId.trim().length > 128) {
          throw new ApiHttpError(
            400,
            'VALIDATION_ERROR',
            'Mã chủ đề mặc định (defaultTopicId) phải là chuỗi không vượt quá 128 ký tự.',
          );
        }
      }
      const result = await commitQuestionsImport(db, principal, {
        format: body.format === 'json' ? 'json' : 'csv',
        content: String(body.content ?? ''),
        courseId: typeof body.courseId === 'string' ? body.courseId : undefined,
        defaultTopicId: typeof body.defaultTopicId === 'string' ? body.defaultTopicId : undefined,
        idempotencyKey:
          typeof body.idempotencyKey === 'string'
            ? body.idempotencyKey
            : undefined,
        chunkIndex:
          typeof body.chunkIndex === 'number' ? body.chunkIndex : undefined,
        totalChunks:
          typeof body.totalChunks === 'number' ? body.totalChunks : undefined,
        totalRows:
          typeof body.totalRows === 'number' ? body.totalRows : undefined,
      });
      return jsonApiResponse(result, 201);
    }

    const publishQuestionMatch =
      /^\/api\/teacher\/questions\/([^/]+)\/publish$/.exec(pathname);
    if (publishQuestionMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const question = await publishQuestionRecord(
        db,
        principal,
        safeDecodePathParam(publishQuestionMatch[1]),
      );
      return jsonApiResponse({ question }, 200);
    }

    const archiveQuestionMatch =
      /^\/api\/teacher\/questions\/([^/]+)\/archive$/.exec(pathname);
    if (archiveQuestionMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const question = await archiveQuestionRecord(
        db,
        principal,
        safeDecodePathParam(archiveQuestionMatch[1]),
      );
      return jsonApiResponse({ question }, 200);
    }

    const questionItemMatch = /^\/api\/teacher\/questions\/([^/]+)$/.exec(
      pathname,
    );
    if (questionItemMatch) {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const questionId = safeDecodePathParam(questionItemMatch[1]);
      if (method === 'GET') {
        const question = await getQuestionForTeacher(db, principal, questionId);
        return jsonApiResponse({ question }, 200);
      }
      if (method === 'PATCH') {
        const body = await readJsonBody<Partial<QuestionInput>>(request);
        const question = await updateQuestionRecord(
          db,
          principal,
          questionId,
          body,
        );
        return jsonApiResponse({ question }, 200);
      }
      if (method === 'DELETE') {
        await deleteQuestionRecord(db, principal, questionId);
        return jsonApiResponse({ ok: true }, 200);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    if (pathname === '/api/teacher/questions') {
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      if (method === 'GET') {
        const rawFlagStatus = searchParams.get('flagStatus')?.trim();
        const questions = await listQuestionsForTeacher(db, principal, {
          courseId: searchParams.get('courseId') ?? undefined,
          lessonId: searchParams.get('lessonId') ?? undefined,
          topicId: searchParams.get('topicId') ?? undefined,
          difficulty:
            (searchParams.get('difficulty') as Difficulty | null) ?? undefined,
          status:
            (searchParams.get('status') as QuestionStatus | null) ?? undefined,
          flagStatus: rawFlagStatus === 'open' ? 'open' : undefined,
          tag: searchParams.get('tag') ?? undefined,
          search: searchParams.get('search') ?? undefined,
        });
        return jsonApiResponse({ questions }, 200);
      }
      if (method === 'POST') {
        const body = await readJsonBody<QuestionInput>(request);
        const question = await createQuestionRecord(db, principal, body);
        return jsonApiResponse({ question }, 201);
      }
      throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
    }

    // ------------------------------------------------------------------
    // 7B. Question Flags (ADR-002 AD-5 & Wave S2 Student Feedback Tracking)
    // ------------------------------------------------------------------
    if (
      pathname === '/api/student/question-flags/me' ||
      pathname === '/api/question-flags/me'
    ) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'GET' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const rawStatus = searchParams.get('status')?.trim();
      const status: QuestionFlagStatus | 'all' | undefined =
        rawStatus === 'open' ||
        rawStatus === 'resolved' ||
        rawStatus === 'dismissed' ||
        rawStatus === 'all'
          ? rawStatus
          : undefined;
      const page = Number(searchParams.get('page') ?? '1');
      const pageSize = Number(searchParams.get('pageSize') ?? '20');
      const result = await listMyQuestionFlagRecords(db, principal, {
        status,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      return jsonApiResponse(result, 200);
    }

    const createQuestionFlagMatch = /^\/api\/questions\/([^/]+)\/flags$/.exec(pathname);
    if (createQuestionFlagMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ACCESS_REQUESTS,
        `q-flag:user:${principal.userId}`,
      );
      const body = await readJsonBody<CreateQuestionFlagInput>(request);
      const flag = await createQuestionFlagRecord(
        db,
        principal,
        safeDecodePathParam(createQuestionFlagMatch[1]),
        body,
      );
      return jsonApiResponse({ flag }, 201);
    }

    const teacherQuestionFlagItemMatch =
      /^\/api\/teacher\/question-flags\/([^/]+)$/.exec(pathname);
    if (teacherQuestionFlagItemMatch) {
      if (method !== 'PATCH') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const body = await readJsonBody<ResolveQuestionFlagInput>(request);
      const flag = await resolveQuestionFlagRecord(
        db,
        principal,
        safeDecodePathParam(teacherQuestionFlagItemMatch[1]),
        body,
      );
      return jsonApiResponse({ flag }, 200);
    }

    if (pathname === '/api/teacher/question-flags') {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_TEACHER_ADMIN,
        `teacher-admin:user:${principal.userId}`,
      );
      const rawStatus = searchParams.get('status')?.trim();
      const status: QuestionFlagStatus | 'all' | undefined =
        rawStatus === 'open' || rawStatus === 'resolved' || rawStatus === 'dismissed' || rawStatus === 'all'
          ? rawStatus
          : undefined;
      const page = Number(searchParams.get('page') ?? '1');
      const pageSize = Number(searchParams.get('pageSize') ?? '20');
      const result = await listQuestionFlagRecords(db, principal, {
        status,
        courseId: searchParams.get('courseId')?.trim() || undefined,
        questionId: searchParams.get('questionId')?.trim() || undefined,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      return jsonApiResponse(result, 200);
    }

    // ------------------------------------------------------------------
    // 8. Attempts, Autosave, Flagging, Grading & History (Slices 5–7)
    // ------------------------------------------------------------------
    if (
      pathname === '/api/attempts/history' ||
      pathname === '/api/history'
    ) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const attempts = await listAttemptHistoryForPrincipal(db, principal);
      return jsonApiResponse({ attempts }, 200);
    }

    if (
      pathname === '/api/attempts/start' ||
      pathname === '/api/attempts'
    ) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      await enforceRateLimit(
        ctx.rateLimits?.RL_ACCESS_REQUESTS,
        `attempt-start:user:${principal.userId}`,
      );
      const body = await readJsonBody<StartAttemptInput>(request);
      const payload = await startPracticeAttempt(db, principal, body);
      return jsonApiResponse(payload, 201);
    }

    if (pathname === '/api/attempts/start-course-exam') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      await enforceRateLimit(
        ctx.rateLimits?.RL_ACCESS_REQUESTS,
        `attempt-start:user:${principal.userId}`,
      );
      const body = await readJsonBody<StartCourseExamInput>(request);
      const payload = await startCourseExamAttempt(db, principal, body);
      return jsonApiResponse(payload, 201);
    }

    if (pathname === '/api/attempts/start-wrong-review') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'POST' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      await enforceRateLimit(
        ctx.rateLimits?.RL_ACCESS_REQUESTS,
        `attempt-start:user:${principal.userId}`,
      );
      const body = await readJsonBody<StartWrongReviewAttemptInput>(request);
      const payload = await startWrongQuestionsPracticeAttempt(db, principal, body);
      return jsonApiResponse(payload, 201);
    }

    if (pathname === '/api/attempts/start-bookmarked-review') {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'POST' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      await enforceRateLimit(
        ctx.rateLimits?.RL_ACCESS_REQUESTS,
        `attempt-start:user:${principal.userId}`,
      );
      const body = await readJsonBody<StartBookmarkedReviewInput>(request);
      const payload = await startBookmarkedQuestionsPracticeAttempt(
        db,
        principal,
        body,
      );
      return jsonApiResponse(payload, 201);
    }

    const attemptResponseWithQMatch =
      /^\/api\/attempts\/([^/]+)\/responses\/([^/]+)$/.exec(pathname);
    if (attemptResponseWithQMatch) {
      if (method !== 'PUT') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      const body = await readJsonBody<{
        selectedOptionId?: string | null;
        clientRevision?: number;
      }>(request);
      const result = await saveAttemptResponseMonotonic(db, principal, {
        attemptId: safeDecodePathParam(attemptResponseWithQMatch[1]),
        questionId: safeDecodePathParam(attemptResponseWithQMatch[2]),
        selectedOptionId:
          body.selectedOptionId === undefined ? null : body.selectedOptionId,
        clientRevision: Number(body.clientRevision),
      });
      return jsonApiResponse(result, 200);
    }

    const attemptResponseMatch =
      /^\/api\/attempts\/([^/]+)\/responses$/.exec(pathname);
    if (attemptResponseMatch) {
      if (method !== 'PUT') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      const body = await readJsonBody<{
        questionId?: string;
        selectedOptionId?: string | null;
        clientRevision?: number;
      }>(request);
      const result = await saveAttemptResponseMonotonic(db, principal, {
        attemptId: safeDecodePathParam(attemptResponseMatch[1]),
        questionId: String(body.questionId ?? ''),
        selectedOptionId:
          body.selectedOptionId === undefined ? null : body.selectedOptionId,
        clientRevision: Number(body.clientRevision),
      });
      return jsonApiResponse(result, 200);
    }

    const attemptFlagWithQMatch =
      /^\/api\/attempts\/([^/]+)\/flags\/([^/]+)$/.exec(pathname);
    if (attemptFlagWithQMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      const flaggedQuestionIds = await toggleAttemptQuestionFlag(
        db,
        principal,
        safeDecodePathParam(attemptFlagWithQMatch[1]),
        safeDecodePathParam(attemptFlagWithQMatch[2]),
      );
      return jsonApiResponse({ flaggedQuestionIds }, 200);
    }

    const attemptFlagMatch = /^\/api\/attempts\/([^/]+)\/flag$/.exec(pathname);
    if (attemptFlagMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      const body = await readJsonBody<{ questionId?: string }>(request);
      const flaggedQuestionIds = await toggleAttemptQuestionFlag(
        db,
        principal,
        safeDecodePathParam(attemptFlagMatch[1]),
        String(body.questionId ?? ''),
      );
      return jsonApiResponse({ flaggedQuestionIds }, 200);
    }

    const attemptSubmitMatch = /^\/api\/attempts\/([^/]+)\/submit$/.exec(
      pathname,
    );
    if (attemptSubmitMatch) {
      if (method !== 'POST') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      const result = await submitPracticeAttempt(
        db,
        principal,
        safeDecodePathParam(attemptSubmitMatch[1]),
      );
      return jsonApiResponse(result, 200);
    }

    const attemptResultMatch =
      /^\/api\/(?:attempts\/([^/]+)\/result|results\/([^/]+))$/.exec(pathname);
    if (attemptResultMatch) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const attemptId = safeDecodePathParam(
        attemptResultMatch[1] ?? attemptResultMatch[2] ?? '',
      );
      const result = await getAttemptResultForPrincipal(db, principal, attemptId);
      return jsonApiResponse(result, 200);
    }

    const attemptDiscardMatch = /^\/api\/attempts\/([^/]+)\/discard$/.exec(
      pathname,
    );
    if (attemptDiscardMatch) {
      if (method !== 'DELETE') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed', {
          headers: { allow: 'DELETE' },
        });
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `attempt:user:${principal.userId}`,
      );
      const result = await discardPracticeAttempt(
        db,
        principal,
        safeDecodePathParam(attemptDiscardMatch[1]),
      );
      return jsonApiResponse(result, 200);
    }

    const attemptGetMatch = /^\/api\/attempts\/([^/]+)$/.exec(pathname);
    if (attemptGetMatch) {
      if (method !== 'GET') {
        throw new ApiHttpError(405, 'METHOD_NOT_ALLOWED', 'Method Not Allowed');
      }
      const db = requireConfiguredDb(ctx.db);
      const principal = await authenticateWithRateLimit(request, db, tokenVerifier, ctx.rateLimits);
      await enforceRateLimit(
        ctx.rateLimits?.RL_ATTEMPTS,
        `read:user:${principal.userId}`,
      );
      const payload = await getActiveAttemptForPrincipal(
        db,
        principal,
        safeDecodePathParam(attemptGetMatch[1]),
      );
      return jsonApiResponse(payload, 200);
    }

    return null;
  } catch (err) {
    return apiErrorResponse(err);
  }
}
