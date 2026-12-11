import type {
  CourseBankPermissionRole,
  Difficulty,
  QuestionOption,
  SectionTeacherRole,
} from '../../shared/types';
import {
  type EnrollmentLessonAccessScope,
  type TopicAccessEvaluation,
  evaluateThreeLevelTopicAccess,
} from '../../shared/domain/quiz';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike, D1PreparedStatement } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';

export { evaluateThreeLevelTopicAccess };

export type AuditTargetType =
  | 'system'
  | 'user'
  | 'allowlist'
  | 'access_request'
  | 'class'
  | 'question';

export const EXPECTED_SCHEMA_TABLES: readonly string[] = [
  'system_settings',
  'app_users',
  'user_identities',
  'audit_logs',
  'classes',
  'email_allowlist',
  'class_memberships',
  'access_requests',
  'courses',
  'course_classes',
  'chapters',
  'lessons',
  'topics',
  'questions',
  'question_options',
  'exam_sessions',
  'attempts',
  'attempt_items',
  'attempt_responses',
  'attempt_results',
  'question_import_jobs',
  'question_import_job_chunks',
];

export const EXPECTED_SCHEMA_TRIGGERS: readonly string[] = [
  'trg_system_settings_owner_bootstrap_guard',
  'trg_system_settings_no_delete_bootstrap_marker',
  'trg_system_settings_no_update_bootstrap_marker',
  'trg_audit_logs_no_update',
  'trg_audit_logs_no_delete',
  'trg_attempt_results_no_update',
  'trg_attempt_results_no_delete',
];

export const MAX_QUESTIONS_PER_COMMIT_REQUEST = 40;
export const MAX_BULK_ALLOWLIST_EMAILS = 500;
export const CANONICAL_SBA_OPTION_IDS = new Set(['A', 'B', 'C', 'D']);

export interface FrozenQuestionSnapshot {
  id: string;
  topicId: string;
  version: number;
  difficulty: Difficulty;
  stem: string;
  options: QuestionOption[];
  correctOptionId: string;
  explanation: string;
}

export function buildAuditLogStatement(
  db: D1DatabaseLike,
  params: {
    actorUserId: string | null;
    actorEmail: string;
    action: string;
    targetType: AuditTargetType;
    targetId: string;
    metadata?: Record<string, unknown>;
    createdAt?: string;
  },
): D1PreparedStatement {
  const nowIso = params.createdAt ?? new Date().toISOString();
  return db
    .prepare(
      `INSERT INTO audit_logs (
         id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    )
    .bind(
      crypto.randomUUID(),
      params.actorUserId,
      params.actorEmail,
      params.action,
      params.targetType,
      params.targetId,
      params.metadata ? JSON.stringify(params.metadata) : null,
      nowIso,
    );
}

export async function checkDatabaseReadiness(db: D1DatabaseLike): Promise<{
  ready: boolean;
  tableCount: number;
  expectedTableCount: number;
  missingTables: string[];
  triggerCount: number;
  expectedTriggerCount: number;
  missingTriggers: string[];
  schema0003Ready: boolean;
  schema0004Ready: boolean;
  schema0006Ready: boolean;
  schema0007Ready: boolean;
  schema0008Ready: boolean;
  schema0009Ready: boolean;
  schema0010Ready: boolean;
  schema0011Ready: boolean;
  schema0012Ready: boolean;
  ownerBootstrapped: boolean;
}> {
  try {
    const [
      tablesRes,
      triggersRes,
      attemptsInfo,
      reqInfo,
      usersInfo,
      importChunksInfo,
      coursesInfo,
      questionsInfo,
      studentClassesInfo,
      sectionTeachersInfo,
      studentMembersSqlRow,
      bootstrapRow,
    ] = await Promise.all([
      db
        .prepare(
          `SELECT name
           FROM sqlite_master
           WHERE type = 'table'
             AND name NOT LIKE 'sqlite_%'
             AND name NOT LIKE '_cf_%'
             AND name != 'd1_migrations'`,
        )
        .all<{ name: string }>(),
      db
        .prepare(
          `SELECT name
           FROM sqlite_master
           WHERE type = 'trigger'`,
        )
        .all<{ name: string }>(),
      db.prepare(`PRAGMA table_info(attempts)`).all<{ name: string }>(),
      db.prepare(`PRAGMA table_info(access_requests)`).all<{ name: string }>(),
      db.prepare(`PRAGMA table_info(app_users)`).all<{ name: string }>(),
      db
        .prepare(`PRAGMA table_info(question_import_job_chunks)`)
        .all<{ name: string }>(),
      db.prepare(`PRAGMA table_info(courses)`).all<{ name: string }>(),
      db.prepare(`PRAGMA table_info(questions)`).all<{ name: string }>(),
      db.prepare(`PRAGMA table_info(student_classes)`).all<{ name: string }>(),
      db.prepare(`PRAGMA table_info(section_teachers)`).all<{ name: string }>(),
      db
        .prepare(
          `SELECT sql
           FROM sqlite_master
           WHERE type = 'table'
             AND name = 'student_class_members'
           LIMIT 1`,
        )
        .first<{ sql: string | null }>(),
      db
        .prepare(
          `SELECT
             EXISTS (SELECT 1 FROM system_settings WHERE key = 'owner_bootstrapped') AS has_marker,
             EXISTS (SELECT 1 FROM app_users WHERE system_role = 'owner' AND account_status = 'active') AS has_owner`,
        )
        .first<{ has_marker: number; has_owner: number }>(),
    ]);

    const presentSet = new Set((tablesRes.results ?? []).map((r) => r.name));
    const missingTables = EXPECTED_SCHEMA_TABLES.filter((t) => !presentSet.has(t));

    const presentTriggers = new Set((triggersRes.results ?? []).map((r) => r.name));
    const missingTriggers = EXPECTED_SCHEMA_TRIGGERS.filter(
      (trg) => !presentTriggers.has(trg),
    );

    const attemptCols = new Set((attemptsInfo.results ?? []).map((r) => r.name));
    const reqCols = new Set((reqInfo.results ?? []).map((r) => r.name));
    const userCols = new Set((usersInfo.results ?? []).map((r) => r.name));
    const importChunkCols = new Set((importChunksInfo.results ?? []).map((r) => r.name));
    const courseCols = new Set((coursesInfo.results ?? []).map((r) => r.name));
    const questionCols = new Set((questionsInfo.results ?? []).map((r) => r.name));
    const studentClassCols = new Set((studentClassesInfo.results ?? []).map((r) => r.name));
    const sectionTeacherCols = new Set((sectionTeachersInfo.results ?? []).map((r) => r.name));

    const schema0003Ready =
      presentSet.has('question_import_jobs') &&
      attemptCols.has('submission_started_at') &&
      attemptCols.has('submission_lease_token') &&
      attemptCols.has('submission_lease_expires_at') &&
      reqCols.has('decision_nonce') &&
      userCols.has('block_scope');

    const schema0004Ready =
      presentSet.has('question_import_job_chunks') &&
      importChunkCols.has('payload_sha256') &&
      importChunkCols.has('claim_token') &&
      importChunkCols.has('claim_expires_at') &&
      importChunkCols.has('committed_row_indices_json');

    const schema0006Ready =
      presentSet.has('student_classes') &&
      presentSet.has('student_class_members') &&
      presentSet.has('course_lessons') &&
      presentSet.has('course_sections') &&
      presentSet.has('section_enrollments') &&
      courseCols.has('planned_lesson_count') &&
      questionCols.has('course_id') &&
      questionCols.has('lesson_id') &&
      questionCols.has('tags');

    const schema0007Ready =
      schema0006Ready &&
      studentClassCols.has('linked_class_id') &&
      userCols.has('last_name') &&
      userCols.has('first_name') &&
      Boolean(
        studentMembersSqlRow?.sql &&
          studentMembersSqlRow.sql.includes("'pending'") &&
          studentMembersSqlRow.sql.includes('first_name'),
      );

    const schema0008Ready =
      schema0007Ready && presentSet.has('section_teachers');

    const schema0009Ready =
      schema0008Ready &&
      sectionTeacherCols.has('section_role') &&
      sectionTeacherCols.has('expires_at') &&
      presentSet.has('course_bank_permissions') &&
      presentSet.has('question_flags');

    const schema0010Ready =
      schema0009Ready && presentSet.has('profile_change_requests');

    const schema0011Ready =
      schema0010Ready && presentSet.has('user_question_stats');

    const schema0012Ready =
      schema0011Ready && presentSet.has('user_question_bookmarks');

    const ownerBootstrapped =
      Number(bootstrapRow?.has_marker ?? 0) === 1 ||
      Number(bootstrapRow?.has_owner ?? 0) === 1;

    const ready =
      missingTables.length === 0 &&
      missingTriggers.length === 0 &&
      schema0003Ready &&
      schema0004Ready &&
      schema0006Ready &&
      schema0007Ready &&
      schema0008Ready &&
      schema0009Ready &&
      schema0010Ready &&
      schema0011Ready &&
      schema0012Ready;

    return {
      ready,
      tableCount: EXPECTED_SCHEMA_TABLES.length - missingTables.length,
      expectedTableCount: EXPECTED_SCHEMA_TABLES.length,
      missingTables,
      triggerCount: EXPECTED_SCHEMA_TRIGGERS.length - missingTriggers.length,
      expectedTriggerCount: EXPECTED_SCHEMA_TRIGGERS.length,
      missingTriggers,
      schema0003Ready,
      schema0004Ready,
      schema0006Ready,
      schema0007Ready,
      schema0008Ready,
      schema0009Ready,
      schema0010Ready,
      schema0011Ready,
      schema0012Ready,
      ownerBootstrapped,
    };
  } catch {
    return {
      ready: false,
      tableCount: 0,
      expectedTableCount: EXPECTED_SCHEMA_TABLES.length,
      missingTables: [...EXPECTED_SCHEMA_TABLES],
      triggerCount: 0,
      expectedTriggerCount: EXPECTED_SCHEMA_TRIGGERS.length,
      missingTriggers: [...EXPECTED_SCHEMA_TRIGGERS],
      schema0003Ready: false,
      schema0004Ready: false,
      schema0006Ready: false,
      schema0007Ready: false,
      schema0008Ready: false,
      schema0009Ready: false,
      schema0010Ready: false,
      schema0011Ready: false,
      schema0012Ready: false,
      ownerBootstrapped: false,
    };
  }
}

export function assertTeacherOrOwner(principal: VerifiedPrincipal): void {
  if (principal.role !== 'teacher' && principal.role !== 'owner') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Chỉ giảng viên hoặc quản trị viên hệ thống (Owner) mới có quyền thực hiện thao tác này.',
    );
  }
}

export function assertOwnerOnly(principal: VerifiedPrincipal): void {
  if (principal.role !== 'owner') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Chỉ quản trị viên hệ thống (Owner) mới có quyền thực hiện thao tác này.',
    );
  }
}

export async function resolveTeacherSectionRoleMap(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  nowIso = new Date().toISOString(),
): Promise<Map<string, SectionTeacherRole> | null> {
  if (principal.role === 'owner') {
    return null;
  }
  if (principal.role !== 'teacher') {
    return new Map();
  }

  // ADR-002 (AD-4): Strictly rely on explicit active `section_teachers` assignments
  // (no legacy fallback from `classes.owner_teacher_id` or `course_sections.created_by`).
  const res = await db
    .prepare(
      `SELECT st.section_id, st.section_role
       FROM section_teachers st
       INNER JOIN course_sections cs ON cs.id = st.section_id
       WHERE st.teacher_user_id = ?1
         AND (st.expires_at IS NULL OR st.expires_at > ?2)`,
    )
    .bind(principal.userId, nowIso)
    .all<{ section_id: string; section_role: SectionTeacherRole }>();

  const map = new Map<string, SectionTeacherRole>();
  for (const row of res.results ?? []) {
    const role: SectionTeacherRole =
      row.section_role === 'assistant' || row.section_role === 'viewer'
        ? row.section_role
        : 'lead';
    map.set(row.section_id, role);
  }
  return map;
}

export async function resolveTeacherAuthorizedSectionIds(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<Set<string> | null> {
  const roleMap = await resolveTeacherSectionRoleMap(db, principal);
  if (roleMap === null) {
    return null;
  }
  return new Set(roleMap.keys());
}

export async function resolveTeacherCourseBankRoleMap(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  nowIso = new Date().toISOString(),
): Promise<Map<string, CourseBankPermissionRole> | null> {
  if (principal.role === 'owner') {
    return null;
  }
  if (principal.role !== 'teacher') {
    return new Map();
  }

  const res = await db
    .prepare(
      `SELECT cbp.course_id, cbp.permission_role
       FROM course_bank_permissions cbp
       INNER JOIN courses co ON co.id = cbp.course_id
       WHERE cbp.teacher_user_id = ?1
         AND co.is_archived = 0
         AND (cbp.expires_at IS NULL OR cbp.expires_at > ?2)`,
    )
    .bind(principal.userId, nowIso)
    .all<{ course_id: string; permission_role: CourseBankPermissionRole }>();

  const map = new Map<string, CourseBankPermissionRole>();
  for (const row of res.results ?? []) {
    const role: CourseBankPermissionRole =
      row.permission_role === 'reviewer' ? 'reviewer' : 'contributor';
    map.set(row.course_id, role);
  }
  return map;
}

export async function resolveTeacherSectionCourseIds(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  nowIso = new Date().toISOString(),
): Promise<Set<string> | null> {
  if (principal.role === 'owner') {
    return null;
  }
  if (principal.role !== 'teacher') {
    return new Set();
  }

  const res = await db
    .prepare(
      `SELECT DISTINCT cs.course_id
       FROM section_teachers st
       INNER JOIN course_sections cs ON cs.id = st.section_id
       INNER JOIN courses co ON co.id = cs.course_id
       WHERE st.teacher_user_id = ?1
         AND co.is_archived = 0
         AND (st.expires_at IS NULL OR st.expires_at > ?2)`,
    )
    .bind(principal.userId, nowIso)
    .all<{ course_id: string }>();

  return new Set((res.results ?? []).map((r) => r.course_id));
}

export async function resolveTeacherQuestionVisibleCourseIds(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<Set<string> | null> {
  if (principal.role === 'owner') {
    return null;
  }
  if (principal.role !== 'teacher') {
    return new Set();
  }

  const [bankRoleMap, sectionCourseIds] = await Promise.all([
    resolveTeacherCourseBankRoleMap(db, principal),
    resolveTeacherSectionCourseIds(db, principal),
  ]);

  const combined = new Set<string>();
  if (bankRoleMap) {
    for (const cid of bankRoleMap.keys()) {
      combined.add(cid);
    }
  }
  if (sectionCourseIds) {
    for (const cid of sectionCourseIds) {
      combined.add(cid);
    }
  }
  return combined;
}

export async function resolveTeacherAuthorizedClassIdsForRequests(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  mode: 'read' | 'manage',
  nowIso = new Date().toISOString(),
): Promise<Set<string> | null> {
  if (principal.role === 'owner') {
    return null;
  }
  if (principal.role !== 'teacher') {
    return new Set();
  }

  const roleFilter =
    mode === 'manage' ? `AND st.section_role IN ('lead', 'assistant')` : '';

  const [ownedRes, sectionLinkedRes, courseLinkedRes] = await Promise.all([
    db
      .prepare(
        `SELECT id AS class_id
         FROM classes
         WHERE owner_teacher_id = ?1`,
      )
      .bind(principal.userId)
      .all<{ class_id: string }>(),
    db
      .prepare(
        `SELECT DISTINCT sc.linked_class_id AS class_id
         FROM section_teachers st
         INNER JOIN section_enrollments se ON se.section_id = st.section_id
         INNER JOIN student_class_members scm ON scm.id = se.student_member_id
         INNER JOIN student_classes sc ON sc.id = scm.student_class_id
         WHERE st.teacher_user_id = ?1
           AND (st.expires_at IS NULL OR st.expires_at > ?2)
           ${roleFilter}
           AND sc.linked_class_id IS NOT NULL`,
      )
      .bind(principal.userId, nowIso)
      .all<{ class_id: string }>(),
    db
      .prepare(
        `SELECT DISTINCT cc.class_id AS class_id
         FROM section_teachers st
         INNER JOIN course_sections cs ON cs.id = st.section_id
         INNER JOIN course_classes cc ON cc.course_id = cs.course_id
         WHERE st.teacher_user_id = ?1
           AND (st.expires_at IS NULL OR st.expires_at > ?2)
           ${roleFilter}`,
      )
      .bind(principal.userId, nowIso)
      .all<{ class_id: string }>(),
  ]);

  const set = new Set<string>();
  for (const r of ownedRes.results ?? []) set.add(r.class_id);
  for (const r of sectionLinkedRes.results ?? []) set.add(r.class_id);
  for (const r of courseLinkedRes.results ?? []) set.add(r.class_id);
  return set;
}

export async function assertClassManagePermission(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  classId: string,
): Promise<{
  id: string;
  code: string;
  name: string;
  academic_year: string;
  description: string;
  owner_teacher_id: string | null;
  is_archived: number;
  created_at: string;
}> {
  assertTeacherOrOwner(principal);

  const cls = await db
    .prepare(
      `SELECT id, code, name, academic_year, description, owner_teacher_id, is_archived, created_at
       FROM classes
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(classId)
    .first<{
      id: string;
      code: string;
      name: string;
      academic_year: string;
      description: string;
      owner_teacher_id: string | null;
      is_archived: number;
      created_at: string;
    }>();

  if (!cls) {
    throw new ApiHttpError(404, 'NOT_FOUND', `Không tìm thấy lớp học "${classId}".`);
  }

  if (principal.role !== 'owner' && cls.owner_teacher_id !== principal.userId) {
    const allowedClasses = await resolveTeacherAuthorizedClassIdsForRequests(
      db,
      principal,
      'manage',
    );
    if (!allowedClasses || !allowedClasses.has(classId)) {
      throw new ApiHttpError(
        403,
        'FORBIDDEN',
        'Bạn chỉ có quyền quản lý các lớp học được phân công phụ trách (vai trò Phụ trách chính hoặc Trợ giảng).',
      );
    }
  }

  return cls;
}

export async function resolveTeacherManagedCourseIds(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<Set<string> | null> {
  if (principal.role === 'owner') {
    return null;
  }
  if (principal.role !== 'teacher') {
    return new Set();
  }

  const res = await db
    .prepare(
      `SELECT DISTINCT co.id AS course_id
       FROM courses co
       INNER JOIN course_classes cc ON cc.course_id = co.id
       INNER JOIN classes c ON c.id = cc.class_id AND c.is_archived = 0
       WHERE co.is_archived = 0
         AND c.owner_teacher_id = ?1`,
    )
    .bind(principal.userId)
    .all<{ course_id: string }>();

  return new Set((res.results ?? []).map((r) => r.course_id));
}

export async function assertTeacherSectionReadPermission(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
): Promise<{ id: string; course_id: string; sectionRole: SectionTeacherRole | 'owner' }> {
  assertTeacherOrOwner(principal);
  const sec = await db
    .prepare(`SELECT id, course_id FROM course_sections WHERE id = ?1 LIMIT 1`)
    .bind(sectionId)
    .first<{ id: string; course_id: string }>();
  if (!sec) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp học phần.');
  }
  if (principal.role === 'owner') {
    return { ...sec, sectionRole: 'owner' };
  }

  const roleMap = await resolveTeacherSectionRoleMap(db, principal);
  const sectionRole = roleMap?.get(sectionId);
  if (!sectionRole) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền truy cập Lớp học phần này (chưa được phân công hoặc quyền đã hết hạn).',
    );
  }
  return { ...sec, sectionRole };
}

export async function assertTeacherSectionManagePermission(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
): Promise<{ id: string; course_id: string; sectionRole: SectionTeacherRole | 'owner' }> {
  const access = await assertTeacherSectionReadPermission(db, principal, sectionId);
  if (access.sectionRole === 'viewer') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Tài khoản có vai trò Chỉ xem (Viewer) tại Lớp học phần này không được phép thay đổi dữ liệu.',
    );
  }
  return access;
}

export async function assertTeacherCourseBankPermission(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
  requiredLevel: 'any' | 'reviewer' = 'any',
): Promise<CourseBankPermissionRole | 'owner'> {
  assertTeacherOrOwner(principal);
  const courseRow = await db
    .prepare(`SELECT id, is_archived FROM courses WHERE id = ?1 LIMIT 1`)
    .bind(courseId)
    .first<{ id: string; is_archived: number }>();

  if (!courseRow || courseRow.is_archived === 1) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy môn học.');
  }

  if (principal.role === 'owner') {
    return 'owner';
  }

  const bankRoleMap = await resolveTeacherCourseBankRoleMap(db, principal);
  const role = bankRoleMap?.get(courseId);
  if (!role) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền biên soạn hoặc quản trị Ngân hàng câu hỏi cho học phần này.',
    );
  }
  if (requiredLevel === 'reviewer' && role !== 'reviewer') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Thao tác này yêu cầu quyền Phản biện (Reviewer) hoặc Quản trị viên hệ thống (Owner) đối với học phần này.',
    );
  }
  return role;
}

export async function assertTeacherCourseManagePermission(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
): Promise<void> {
  assertTeacherOrOwner(principal);
  const courseRow = await db
    .prepare(`SELECT id, is_archived FROM courses WHERE id = ?1 LIMIT 1`)
    .bind(courseId)
    .first<{ id: string; is_archived: number }>();

  if (!courseRow || courseRow.is_archived === 1) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy môn học.');
  }

  if (principal.role === 'owner') {
    return;
  }

  const [managedCourseIds, visibleCourseIds] = await Promise.all([
    resolveTeacherManagedCourseIds(db, principal),
    resolveTeacherQuestionVisibleCourseIds(db, principal),
  ]);
  const allowed =
    Boolean(managedCourseIds && managedCourseIds.has(courseId)) ||
    Boolean(visibleCourseIds && visibleCourseIds.has(courseId));
  if (!allowed) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn chỉ có quyền truy cập học phần được phân công phụ trách.',
    );
  }
}

export async function assertTeacherTopicManagePermission(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  topicId: string,
): Promise<{ courseId: string; bankRole: CourseBankPermissionRole | 'owner' }> {
  assertTeacherOrOwner(principal);
  const topicRow = await db
    .prepare(`SELECT id, course_id, is_archived FROM topics WHERE id = ?1 LIMIT 1`)
    .bind(topicId)
    .first<{ id: string; course_id: string; is_archived: number }>();

  if (!topicRow || topicRow.is_archived === 1) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Chủ đề được chọn không tồn tại.');
  }

  const bankRole = await assertTeacherCourseBankPermission(
    db,
    principal,
    topicRow.course_id,
    'any',
  );
  return { courseId: topicRow.course_id, bankRole };
}

export async function resolveAccessibleCourseIds(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<Set<string>> {
  if (principal.role === 'owner') {
    const res = await db
      .prepare(`SELECT id FROM courses WHERE is_archived = 0`)
      .all<{ id: string }>();
    return new Set((res.results ?? []).map((r) => r.id));
  }

  if (principal.role === 'teacher') {
    const [managed, visibleCourses] = await Promise.all([
      resolveTeacherManagedCourseIds(db, principal),
      resolveTeacherQuestionVisibleCourseIds(db, principal),
    ]);
    const accessible = new Set<string>(managed ?? []);
    if (visibleCourses) {
      for (const cid of visibleCourses) {
        accessible.add(cid);
      }
    }
    const sectionRes = await db
      .prepare(
        `SELECT DISTINCT cs.course_id
         FROM section_enrollments se
         INNER JOIN course_sections cs ON cs.id = se.section_id
         INNER JOIN courses c ON c.id = cs.course_id
         WHERE se.email = ?1
           AND se.status = 'active'
           AND cs.status = 'active'
           AND c.is_published = 1
           AND c.is_archived = 0`,
      )
      .bind(principal.email)
      .all<{ course_id: string }>();
    for (const row of sectionRes.results ?? []) {
      accessible.add(row.course_id);
    }
    if (principal.activeClassIds.length > 0) {
      const enrolledRes = await db
        .prepare(
          `SELECT DISTINCT cc.course_id
           FROM course_classes cc
           INNER JOIN courses c ON c.id = cc.course_id
           INNER JOIN class_memberships cm ON cm.class_id = cc.class_id
           INNER JOIN classes cl ON cl.id = cm.class_id
           WHERE cm.user_id = ?1
             AND cm.membership_status = 'active'
             AND cl.is_archived = 0
             AND c.is_published = 1
             AND c.is_archived = 0`,
        )
        .bind(principal.userId)
        .all<{ course_id: string }>();
      for (const row of enrolledRes.results ?? []) {
        accessible.add(row.course_id);
      }
    }
    return accessible;
  }

  const accessibleCourses = new Set<string>();

  if (principal.activeClassIds.length > 0) {
    const res = await db
      .prepare(
        `SELECT DISTINCT cc.course_id
         FROM course_classes cc
         INNER JOIN courses c ON c.id = cc.course_id
         INNER JOIN class_memberships cm ON cm.class_id = cc.class_id
         INNER JOIN classes cl ON cl.id = cm.class_id
         WHERE cm.user_id = ?1
           AND cm.membership_status = 'active'
           AND cl.is_archived = 0
           AND c.is_published = 1
           AND c.is_archived = 0
           AND NOT EXISTS (
             SELECT 1
             FROM course_sections cs_act
             WHERE cs_act.course_id = c.id
               AND cs_act.status = 'active'
           )`,
      )
      .bind(principal.userId)
      .all<{ course_id: string }>();
    for (const r of res.results ?? []) {
      accessibleCourses.add(r.course_id);
    }
  }

  const sectionRes = await db
    .prepare(
      `SELECT DISTINCT cs.course_id
       FROM section_enrollments se
       INNER JOIN course_sections cs ON cs.id = se.section_id
       INNER JOIN courses c ON c.id = cs.course_id
       WHERE se.email = ?1
         AND se.status = 'active'
         AND cs.status = 'active'
         AND c.is_published = 1
         AND c.is_archived = 0`,
    )
    .bind(principal.email)
    .all<{ course_id: string }>();
  for (const r of sectionRes.results ?? []) {
    accessibleCourses.add(r.course_id);
  }

  return accessibleCourses;
}

// ============================================================================
// PER-LESSON ACCESS CONTROL HELPERS (Course / LHP Section / Student Enrollment)
// Stored in system_settings keys:
//   - lesson_access:course:<courseId>                    -> legacy { lockedTopicIds: string[] }
//   - lesson_access:course_topic:<encCourse>:<encTopic>  -> atomic { courseId, topicId, isLocked }
//   - lesson_access:section:<sectionId>                  -> { unlockedTopicIds: string[] | null }
//   - lesson_access:enrollment:<enrollId>                -> { unlockedTopicIds: string[] | null }
// ============================================================================

function buildCourseTopicLockKey(courseId: string, topicId: string): string {
  return `lesson_access:course_topic:${encodeURIComponent(courseId)}:${encodeURIComponent(topicId)}`;
}

export async function readCourseLockedTopicIdsMap(
  db: D1DatabaseLike,
): Promise<Map<string, Set<string>>> {
  const [legacyRes, atomicRes] = await Promise.all([
    db
      .prepare(
        `SELECT key, value_json
         FROM system_settings
         WHERE key LIKE 'lesson_access:course:%'`,
      )
      .all<{ key: string; value_json: string }>(),
    db
      .prepare(
        `SELECT key, value_json
         FROM system_settings
         WHERE key LIKE 'lesson_access:course_topic:%'`,
      )
      .all<{ key: string; value_json: string }>(),
  ]);

  const map = new Map<string, Set<string>>();
  for (const row of legacyRes.results ?? []) {
    const courseId = row.key.slice('lesson_access:course:'.length);
    try {
      const parsed = JSON.parse(row.value_json) as { lockedTopicIds?: unknown };
      if (Array.isArray(parsed.lockedTopicIds)) {
        map.set(
          courseId,
          new Set(
            parsed.lockedTopicIds.filter((id): id is string => typeof id === 'string' && id.length > 0),
          ),
        );
      }
    } catch {
      // ignore malformed
    }
  }

  for (const row of atomicRes.results ?? []) {
    try {
      const parsed = JSON.parse(row.value_json) as {
        courseId?: unknown;
        topicId?: unknown;
        isLocked?: unknown;
      };
      if (
        typeof parsed.courseId !== 'string' ||
        !parsed.courseId ||
        typeof parsed.topicId !== 'string' ||
        !parsed.topicId ||
        typeof parsed.isLocked !== 'boolean'
      ) {
        continue;
      }
      const set = map.get(parsed.courseId) ?? new Set<string>();
      if (parsed.isLocked) {
        set.add(parsed.topicId);
      } else {
        set.delete(parsed.topicId);
      }
      if (set.size > 0) {
        map.set(parsed.courseId, set);
      } else {
        map.delete(parsed.courseId);
      }
    } catch {
      // ignore malformed
    }
  }
  return map;
}

export async function writeCourseLessonLock(
  db: D1DatabaseLike,
  courseId: string,
  topicId: string,
  isLocked: boolean,
): Promise<string[]> {
  const key = buildCourseTopicLockKey(courseId, topicId);
  const nowIso = new Date().toISOString();
  // Atomic single-key UPSERT eliminates concurrent read-modify-write lost updates across lessons
  await db
    .prepare(
      `INSERT INTO system_settings (key, value_json, updated_at)
       VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at`,
    )
    .bind(
      key,
      JSON.stringify({ courseId, topicId, isLocked: Boolean(isLocked) }),
      nowIso,
    )
    .run();

  const mergedMap = await readCourseLockedTopicIdsMap(db);
  return Array.from(mergedMap.get(courseId) ?? []);
}

export async function readSectionUnlockedTopicIdsMap(
  db: D1DatabaseLike,
): Promise<Map<string, string[] | null>> {
  const res = await db
    .prepare(
      `SELECT key, value_json
       FROM system_settings
       WHERE key LIKE 'lesson_access:section:%'`,
    )
    .all<{ key: string; value_json: string }>();

  const map = new Map<string, string[] | null>();
  for (const row of res.results ?? []) {
    const sectionId = row.key.slice('lesson_access:section:'.length);
    try {
      const parsed = JSON.parse(row.value_json) as { unlockedTopicIds?: unknown };
      if (Array.isArray(parsed.unlockedTopicIds)) {
        map.set(
          sectionId,
          parsed.unlockedTopicIds.filter((id): id is string => typeof id === 'string' && id.length > 0),
        );
      } else {
        map.set(sectionId, null);
      }
    } catch {
      // ignore
    }
  }
  return map;
}

export async function writeSectionUnlockedTopicIds(
  db: D1DatabaseLike,
  sectionId: string,
  unlockedTopicIds: string[] | null,
): Promise<void> {
  const key = `lesson_access:section:${sectionId}`;
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO system_settings (key, value_json, updated_at)
       VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at`,
    )
    .bind(key, JSON.stringify({ unlockedTopicIds }), nowIso)
    .run();
}

export async function readEnrollmentUnlockedTopicIdsMap(
  db: D1DatabaseLike,
): Promise<Map<string, string[] | null>> {
  const res = await db
    .prepare(
      `SELECT key, value_json
       FROM system_settings
       WHERE key LIKE 'lesson_access:enrollment:%'`,
    )
    .all<{ key: string; value_json: string }>();

  const map = new Map<string, string[] | null>();
  for (const row of res.results ?? []) {
    const enrollmentId = row.key.slice('lesson_access:enrollment:'.length);
    try {
      const parsed = JSON.parse(row.value_json) as { unlockedTopicIds?: unknown };
      if (Array.isArray(parsed.unlockedTopicIds)) {
        map.set(
          enrollmentId,
          parsed.unlockedTopicIds.filter((id): id is string => typeof id === 'string' && id.length > 0),
        );
      } else {
        map.set(enrollmentId, null);
      }
    } catch {
      // ignore
    }
  }
  return map;
}

export async function writeEnrollmentUnlockedTopicIds(
  db: D1DatabaseLike,
  enrollmentId: string,
  unlockedTopicIds: string[] | null,
): Promise<void> {
  const key = `lesson_access:enrollment:${enrollmentId}`;
  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO system_settings (key, value_json, updated_at)
       VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = excluded.updated_at`,
    )
    .bind(key, JSON.stringify({ unlockedTopicIds }), nowIso)
    .run();
}

/**
 * Resolves whether each topic in a course is locked or unlocked for the current principal.
 * Enforces strict 3-level hierarchy: CourseAllowed AND SectionAllowed AND EnrollmentAllowed.
 */
export async function buildTopicAccessResolverForPrincipal(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<(courseId: string, topicId: string) => TopicAccessEvaluation> {
  const [
    courseLocksMap,
    sectionUnlocksMap,
    enrollmentUnlocksMap,
    activeEnrollmentsRes,
    activeSectionCoursesRes,
  ] = await Promise.all([
    readCourseLockedTopicIdsMap(db),
    readSectionUnlockedTopicIdsMap(db),
    readEnrollmentUnlockedTopicIdsMap(db),
    db
      .prepare(
        `SELECT se.id AS enrollment_id, se.section_id, cs.course_id
         FROM section_enrollments se
         INNER JOIN course_sections cs ON cs.id = se.section_id
         WHERE se.email = ?1
           AND se.status = 'active'
           AND cs.status = 'active'`,
      )
      .bind(principal.email)
      .all<{ enrollment_id: string; section_id: string; course_id: string }>(),
    db
      .prepare(
        `SELECT DISTINCT course_id
         FROM course_sections
         WHERE status = 'active'`,
      )
      .all<{ course_id: string }>(),
  ]);

  const enrollmentsByCourse = new Map<
    string,
    EnrollmentLessonAccessScope[]
  >();
  for (const row of activeEnrollmentsRes.results ?? []) {
    const arr = enrollmentsByCourse.get(row.course_id) ?? [];
    arr.push({
      sectionUnlockedTopicIds: sectionUnlocksMap.get(row.section_id) ?? null,
      enrollmentUnlockedTopicIds: enrollmentUnlocksMap.get(row.enrollment_id) ?? null,
    });
    enrollmentsByCourse.set(row.course_id, arr);
  }

  const activeSectionCourseIds = new Set(
    (activeSectionCoursesRes.results ?? []).map((row) => row.course_id),
  );
  const isStaff = principal.role === 'owner' || principal.role === 'teacher';

  return (courseId: string, topicId: string) => {
    const courseLocked = courseLocksMap.get(courseId);
    const isCourseLocked = Boolean(courseLocked && courseLocked.has(topicId));
    const enrollments = enrollmentsByCourse.get(courseId) ?? [];

    return evaluateThreeLevelTopicAccess({
      topicId,
      isCourseLocked,
      isStaff,
      enrollments,
      hasActiveSections: activeSectionCourseIds.has(courseId),
    });
  };
}
