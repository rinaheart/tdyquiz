import type {
  AcceptStudentClassMembersResult,
  AccessStatus,
  BulkStudentClassMembersResult,
  BulkStudentRosterClassSummary,
  BulkStudentRosterImportInput,
  BulkStudentRosterImportResult,
  Course,
  CourseBankPermissionAssignment,
  CourseBankPermissionInput,
  CourseBankPermissionRole,
  CourseLesson,
  CourseLessonsSyncResult,
  CourseSection,
  CourseSectionInput,
  CourseSectionStatus,
  CourseSetupInput,
  EnrollFromClassInput,
  EnrollFromClassResult,
  RosterImportInitialStatus,
  SectionEnrollment,
  SectionTeacherAssignment,
  SectionTeacherAssignmentInput,
  SectionTeacherRole,
  StudentClass,
  StudentClassInput,
  StudentClassMember,
  StudentClassMemberInput,
  StudentMemberStatus,
} from '../../shared/types';
import { isValidEmail, normalizeEmail } from '../../shared/domain/email';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike, D1PreparedStatement } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';
import {
  normalizeStudentClassCode,
  parseLessonLinesOrThrow,
  parseStudentRoster4ColOrThrow,
  resolveVietnameseNameParts,
  validateAndParseStudentMemberLines,
} from '../utils/lessonParser';
import {
  assertOwnerOnly,
  assertTeacherCourseManagePermission,
  assertTeacherOrOwner,
  assertTeacherSectionManagePermission,
  assertTeacherSectionReadPermission,
  buildAuditLogStatement,
  readCourseLockedTopicIdsMap,
  readEnrollmentUnlockedTopicIdsMap,
  readSectionUnlockedTopicIdsMap,
  resolveTeacherCourseBankRoleMap,
  resolveTeacherQuestionVisibleCourseIds,
  resolveTeacherSectionRoleMap,
  writeCourseLessonLock,
  writeEnrollmentUnlockedTopicIds,
  writeSectionUnlockedTopicIds,
} from './businessRepositoryShared';

function validateNonEmptyString(
  raw: unknown,
  label: string,
  maxLength: number,
  minLength = 1,
): string {
  if (typeof raw !== 'string') {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', `${label} phải là chuỗi hợp lệ.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      `${label} phải từ ${minLength} đến ${maxLength} ký tự.`,
    );
  }
  return trimmed;
}

function validateDeclaredSize(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > 10_000) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Sĩ số dự kiến phải là số nguyên từ 0 đến 10.000.',
    );
  }
  return raw;
}

/**
 * Recomputes a student's `app_users.account_status` safely from the union of
 * legacy `class_memberships`/`email_allowlist` and active `section_enrollments`.
 * Respects `block_scope = 'global'` so Owner global blocks are never bypassed.
 */
export async function syncStudentAccountStatusFromAllSources(
  db: D1DatabaseLike,
  rawEmail: string,
  nowIso: string,
): Promise<void> {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) {
    return;
  }

  const user = await db
    .prepare(
      `SELECT id, system_role, account_status, block_scope
       FROM app_users
       WHERE email = ?1
       LIMIT 1`,
    )
    .bind(email)
    .first<{
      id: string;
      system_role: 'owner' | 'teacher' | 'student';
      account_status: AccessStatus;
      block_scope: string | null;
    }>();

  if (!user || user.system_role !== 'student') {
    return;
  }
  if (user.account_status === 'blocked' && user.block_scope === 'global') {
    return;
  }

  const [
    legacyActiveRow,
    activeCourseClassRow,
    sectionActiveRow,
    studentMemberActiveRow,
    blockedAllowRow,
    blockedSectionRow,
    blockedStudentMemberRow,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT 1 AS ok
         FROM class_memberships cm
         INNER JOIN classes c ON c.id = cm.class_id
         WHERE cm.user_id = ?1
           AND cm.membership_status = 'active'
           AND c.is_archived = 0
         LIMIT 1`,
      )
      .bind(user.id)
      .first<{ ok: number }>(),
    db
      .prepare(
        `SELECT 1 AS ok
         FROM class_memberships cm
         INNER JOIN classes c ON c.id = cm.class_id
         INNER JOIN course_classes cc ON cc.class_id = c.id
         INNER JOIN courses crs ON crs.id = cc.course_id
         WHERE cm.user_id = ?1
           AND cm.membership_status = 'active'
           AND c.is_archived = 0
           AND crs.is_published = 1
           AND crs.is_archived = 0
         LIMIT 1`,
      )
      .bind(user.id)
      .first<{ ok: number }>(),
    db
      .prepare(
        `SELECT 1 AS ok
         FROM section_enrollments se
         INNER JOIN course_sections cs ON cs.id = se.section_id
         WHERE se.email = ?1
           AND se.status = 'active'
           AND cs.status = 'active'
         LIMIT 1`,
      )
      .bind(email)
      .first<{ ok: number }>(),
    db
      .prepare(
        `SELECT 1 AS ok
         FROM student_class_members
         WHERE email = ?1
           AND status = 'active'
         LIMIT 1`,
      )
      .bind(email)
      .first<{ ok: number }>(),
    db
      .prepare(
        `SELECT 1 AS ok
         FROM email_allowlist
         WHERE email = ?1 AND status = 'blocked'
         LIMIT 1`,
      )
      .bind(email)
      .first<{ ok: number }>(),
    db
      .prepare(
        `SELECT 1 AS ok
         FROM section_enrollments se
         INNER JOIN course_sections cs ON cs.id = se.section_id
         WHERE se.email = ?1
           AND se.status = 'blocked'
           AND cs.status = 'active'
         LIMIT 1`,
      )
      .bind(email)
      .first<{ ok: number }>(),
    db
      .prepare(
        `SELECT 1 AS ok
         FROM student_class_members
         WHERE email = ?1
           AND status = 'blocked'
         LIMIT 1`,
      )
      .bind(email)
      .first<{ ok: number }>(),
  ]);

  let nextStatus: AccessStatus = 'pending';
  let nextBlockScope: string | null = null;

  if (blockedSectionRow && !sectionActiveRow && !activeCourseClassRow) {
    nextStatus = 'blocked';
    nextBlockScope = 'allowlist';
  } else if (legacyActiveRow || sectionActiveRow || studentMemberActiveRow) {
    nextStatus = 'active';
    nextBlockScope = null;
  } else if (blockedAllowRow || blockedSectionRow || blockedStudentMemberRow) {
    nextStatus = 'blocked';
    nextBlockScope = 'allowlist';
  }

  await db
    .prepare(
      `UPDATE app_users
       SET account_status = ?2,
           block_scope = CASE
             WHEN block_scope = 'global' THEN 'global'
             ELSE ?3
           END,
           updated_at = ?4
       WHERE id = ?1
         AND system_role = 'student'
         AND NOT (account_status = 'blocked' AND block_scope = 'global')`,
    )
    .bind(user.id, nextStatus, nextBlockScope, nowIso)
    .run();
}

function buildSafeCodeSlug(code: string): string {
  const ascii = code
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return ascii || 'cls';
}

async function ensureLinkedAllowlistClassForStudentClass(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClass: {
    id: string;
    code: string;
    name: string;
    linked_class_id: string | null;
  },
  nowIso: string,
): Promise<string> {
  await assertStudentClassAccessPermission(db, principal, studentClass);

  if (studentClass.linked_class_id) {
    const existingById = await db
      .prepare(`SELECT id FROM classes WHERE id = ?1 LIMIT 1`)
      .bind(studentClass.linked_class_id)
      .first<{ id: string }>();
    if (existingById) {
      return existingById.id;
    }
  }

  const existingByCode = await db
    .prepare(`SELECT id FROM classes WHERE upper(trim(code)) = upper(trim(?1)) LIMIT 1`)
    .bind(studentClass.code)
    .first<{ id: string }>();
  if (existingByCode) {
    await db
      .prepare(`UPDATE student_classes SET linked_class_id = ?2, updated_at = ?3 WHERE id = ?1`)
      .bind(studentClass.id, existingByCode.id, nowIso)
      .run();
    return existingByCode.id;
  }

  const classId = `cls-${buildSafeCodeSlug(studentClass.code)}-${crypto.randomUUID().slice(0, 6)}`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO classes (
           id, code, name, academic_year, description, owner_teacher_id, is_archived, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, '2026-2027', ?4, ?5, 0, ?6, ?6)`,
      )
      .bind(
        classId,
        studentClass.code,
        studentClass.name,
        `Lớp đồng bộ từ Lớp SV ${studentClass.code}`,
        principal.userId,
        nowIso,
      ),
    db
      .prepare(`UPDATE student_classes SET linked_class_id = ?2, updated_at = ?3 WHERE id = ?1`)
      .bind(studentClass.id, classId, nowIso),
  ]);

  return classId;
}

async function syncRosterMemberAllowlistAndUser(
  db: D1DatabaseLike,
  params: {
    linkedClassId: string;
    email: string;
    lastName?: string;
    firstName?: string;
    fullName: string;
    studentCode: string;
    status: StudentMemberStatus;
    actorUserId: string;
    nowIso: string;
    preserveExistingBlockedAllowlist?: boolean;
  },
): Promise<void> {
  const {
    linkedClassId,
    email,
    studentCode,
    status,
    actorUserId,
    nowIso,
    preserveExistingBlockedAllowlist,
  } = params;
  const nameParts = resolveVietnameseNameParts({
    lastName: params.lastName,
    firstName: params.firstName,
    fullName: params.fullName,
  });
  const fullName = nameParts.fullName || params.fullName;

  const allowId = crypto.randomUUID();
  const approvedAt = status === 'active' ? nowIso : null;
  const allowlistUpsertSql = preserveExistingBlockedAllowlist
    ? `INSERT INTO email_allowlist (
         id, email, last_name, first_name, display_name, student_code, class_id, status, created_at, updated_at, approved_at, added_by_user_id
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11)
       ON CONFLICT (email, class_id) DO UPDATE SET
         last_name = excluded.last_name,
         first_name = excluded.first_name,
         display_name = excluded.display_name,
         student_code = excluded.student_code,
         status = CASE
           WHEN email_allowlist.status = 'blocked' THEN 'blocked'
           ELSE excluded.status
         END,
         approved_at = CASE
           WHEN email_allowlist.status = 'blocked' THEN email_allowlist.approved_at
           WHEN excluded.status = 'active' THEN COALESCE(email_allowlist.approved_at, excluded.approved_at)
           ELSE email_allowlist.approved_at
         END,
         updated_at = excluded.updated_at`
    : `INSERT INTO email_allowlist (
         id, email, last_name, first_name, display_name, student_code, class_id, status, created_at, updated_at, approved_at, added_by_user_id
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11)
       ON CONFLICT (email, class_id) DO UPDATE SET
         last_name = excluded.last_name,
         first_name = excluded.first_name,
         display_name = excluded.display_name,
         student_code = excluded.student_code,
         status = excluded.status,
         approved_at = CASE
           WHEN excluded.status = 'active' THEN COALESCE(email_allowlist.approved_at, excluded.approved_at)
           ELSE email_allowlist.approved_at
         END,
         updated_at = excluded.updated_at`;

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(allowlistUpsertSql)
      .bind(
        allowId,
        email,
        nameParts.lastName,
        nameParts.firstName,
        fullName,
        studentCode,
        linkedClassId,
        status,
        nowIso,
        approvedAt,
        actorUserId,
      ),
  ];

  const userRow = await db
    .prepare(
      `SELECT id, system_role, account_status, block_scope
       FROM app_users
       WHERE email = ?1
       LIMIT 1`,
    )
    .bind(email)
    .first<{
      id: string;
      system_role: 'owner' | 'teacher' | 'student';
      account_status: AccessStatus;
      block_scope: string | null;
    }>();

  if (
    userRow &&
    userRow.system_role === 'student' &&
    !(userRow.account_status === 'blocked' && userRow.block_scope === 'global')
  ) {
    if (status === 'active') {
      stmts.push(
        db
          .prepare(
            `INSERT INTO class_memberships (
               id, user_id, class_id, membership_role, membership_status, source, joined_at, updated_at, approved_by_user_id
             )
             VALUES (?1, ?2, ?3, 'student', 'active', 'allowlist_auto', ?4, ?4, ?5)
             ON CONFLICT (user_id, class_id) DO UPDATE SET
               membership_status = 'active',
               updated_at = excluded.updated_at,
               approved_by_user_id = excluded.approved_by_user_id`,
          )
          .bind(crypto.randomUUID(), userRow.id, linkedClassId, nowIso, actorUserId),
        db
          .prepare(
            `UPDATE app_users
             SET account_status = 'active',
                 block_scope = NULL,
                 last_name = ?2,
                 first_name = ?3,
                 display_name = ?4,
                 student_code = ?5,
                 updated_at = ?6
             WHERE id = ?1
               AND system_role = 'student'
               AND NOT (account_status = 'blocked' AND block_scope = 'global')`,
          )
          .bind(userRow.id, nameParts.lastName, nameParts.firstName, fullName, studentCode, nowIso),
      );
    } else {
      stmts.push(
        db
          .prepare(
            `UPDATE class_memberships
             SET membership_status = 'suspended',
                 updated_at = ?3
             WHERE user_id = ?1 AND class_id = ?2`,
          )
          .bind(userRow.id, linkedClassId, nowIso),
      );
      if (status === 'pending') {
        stmts.push(
          db
            .prepare(
              `UPDATE app_users
               SET last_name = ?2,
                   first_name = ?3,
                   display_name = ?4,
                   student_code = ?5,
                   updated_at = ?6
               WHERE id = ?1
                 AND system_role = 'student'
                 AND account_status = 'pending'`,
            )
            .bind(userRow.id, nameParts.lastName, nameParts.firstName, fullName, studentCode, nowIso),
        );
      }
    }
  }

  await db.batch(stmts);
  if (userRow && status !== 'active') {
    await syncStudentAccountStatusFromAllSources(db, email, nowIso);
  }
}

// ============================================================================
// 1. Lớp SV (Student Classes) & Members
// ============================================================================

export async function listStudentClasses(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<StudentClass[]> {
  assertTeacherOrOwner(principal);
  const teacherUserIdFilter = principal.role === 'teacher' ? principal.userId : null;
  const res = await db
    .prepare(
      `SELECT
         sc.id,
         sc.code,
         sc.name,
         sc.declared_size,
         sc.linked_class_id,
         COUNT(CASE WHEN m.status = 'active' THEN 1 END) AS account_count,
         sc.created_by,
         sc.created_at,
         sc.updated_at
       FROM student_classes sc
       LEFT JOIN student_class_members m ON m.student_class_id = sc.id
       LEFT JOIN classes cl ON cl.id = COALESCE(
         sc.linked_class_id,
         (SELECT c2.id FROM classes c2 WHERE upper(trim(c2.code)) = upper(trim(sc.code)) LIMIT 1)
       )
       LEFT JOIN app_users au ON au.id = cl.owner_teacher_id
       WHERE (
         ?1 IS NULL
         OR cl.id IS NULL
         OR cl.owner_teacher_id IS NULL
         OR cl.owner_teacher_id = ?1
         OR au.system_role = 'owner'
       )
       GROUP BY sc.id
       ORDER BY sc.created_at DESC, sc.code ASC`,
    )
    .bind(teacherUserIdFilter)
    .all<{
      id: string;
      code: string;
      name: string;
      declared_size: number;
      linked_class_id: string | null;
      account_count: number;
      created_by: string | null;
      created_at: string;
      updated_at: string;
    }>();

  return (res.results ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    declaredSize: Number(row.declared_size ?? 0),
    accountCount: Number(row.account_count ?? 0),
    linkedClassId: row.linked_class_id ?? null,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function createStudentClass(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: StudentClassInput,
): Promise<StudentClass> {
  assertOwnerOnly(principal);
  const code = normalizeStudentClassCode(validateNonEmptyString(input?.code, 'Mã Lớp SV', 32));
  const name = validateNonEmptyString(input?.name, 'Tên Lớp SV', 120, 2);
  const declaredSize = validateDeclaredSize(input?.declaredSize);

  const dup = await db
    .prepare(`SELECT id FROM student_classes WHERE upper(trim(code)) = ?1 LIMIT 1`)
    .bind(code)
    .first<{ id: string }>();
  if (dup) {
    throw new ApiHttpError(409, 'CONFLICT', `Mã Lớp SV "${code}" đã tồn tại.`);
  }

  const id = `sc-${buildSafeCodeSlug(code)}-${crypto.randomUUID().slice(0, 6)}`;
  const nowIso = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT INTO student_classes (id, code, name, declared_size, linked_class_id, created_by, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?6)`,
      )
      .bind(id, code, name, declaredSize, principal.userId, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'STUDENT_CLASS_CREATED',
      targetType: 'class',
      targetId: id,
      metadata: { entityType: 'student_class', code, name, declaredSize },
      createdAt: nowIso,
    }),
  ]);

  const linkedClassId = await ensureLinkedAllowlistClassForStudentClass(
    db,
    principal,
    { id, code, name, linked_class_id: null },
    nowIso,
  );

  return {
    id,
    code,
    name,
    declaredSize,
    accountCount: 0,
    linkedClassId,
    createdBy: principal.userId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateStudentClass(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
  input: Partial<StudentClassInput>,
): Promise<StudentClass> {
  assertOwnerOnly(principal);
  const existing = await db
    .prepare(
      `SELECT id, code, name, declared_size, linked_class_id, created_by, created_at
       FROM student_classes
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(studentClassId)
    .first<{
      id: string;
      code: string;
      name: string;
      declared_size: number;
      linked_class_id: string | null;
      created_by: string | null;
      created_at: string;
    }>();

  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp SV.');
  }

  const nextCode =
    input.code !== undefined
      ? normalizeStudentClassCode(validateNonEmptyString(input.code, 'Mã Lớp SV', 32))
      : existing.code;
  const nextName =
    input.name !== undefined
      ? validateNonEmptyString(input.name, 'Tên Lớp SV', 120, 2)
      : existing.name;
  const nextDeclaredSize =
    input.declaredSize !== undefined
      ? validateDeclaredSize(input.declaredSize)
      : Number(existing.declared_size);

  if (nextCode !== existing.code) {
    const dup = await db
      .prepare(`SELECT id FROM student_classes WHERE upper(trim(code)) = ?1 AND id != ?2 LIMIT 1`)
      .bind(nextCode, studentClassId)
      .first<{ id: string }>();
    if (dup) {
      throw new ApiHttpError(409, 'CONFLICT', `Mã Lớp SV "${nextCode}" đã tồn tại.`);
    }
  }

  const nowIso = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE student_classes
         SET code = ?2, name = ?3, declared_size = ?4, updated_at = ?5
         WHERE id = ?1`,
      )
      .bind(studentClassId, nextCode, nextName, nextDeclaredSize, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'STUDENT_CLASS_UPDATED',
      targetType: 'class',
      targetId: studentClassId,
      metadata: { entityType: 'student_class', code: nextCode, name: nextName, declaredSize: nextDeclaredSize },
      createdAt: nowIso,
    }),
  ];

  if (existing.linked_class_id) {
    const clsConflict =
      nextCode !== existing.code
        ? await db
            .prepare(`SELECT id FROM classes WHERE upper(trim(code)) = ?1 AND id != ?2 LIMIT 1`)
            .bind(nextCode, existing.linked_class_id)
            .first<{ id: string }>()
        : null;
    if (!clsConflict) {
      stmts.push(
        db
          .prepare(`UPDATE classes SET code = ?2, name = ?3, updated_at = ?4 WHERE id = ?1`)
          .bind(existing.linked_class_id, nextCode, nextName, nowIso),
      );
    }
  }

  await db.batch(stmts);

  const countRow = await db
    .prepare(
      `SELECT COUNT(CASE WHEN status = 'active' THEN 1 END) AS cnt
       FROM student_class_members
       WHERE student_class_id = ?1`,
    )
    .bind(studentClassId)
    .first<{ cnt: number }>();

  return {
    id: studentClassId,
    code: nextCode,
    name: nextName,
    declaredSize: nextDeclaredSize,
    accountCount: Number(countRow?.cnt ?? 0),
    linkedClassId: existing.linked_class_id,
    createdBy: existing.created_by,
    createdAt: existing.created_at,
    updatedAt: nowIso,
  };
}

export async function deleteStudentClass(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
): Promise<void> {
  assertOwnerOnly(principal);
  const existing = await db
    .prepare(`SELECT id, code, linked_class_id FROM student_classes WHERE id = ?1 LIMIT 1`)
    .bind(studentClassId)
    .first<{ id: string; code: string; linked_class_id: string | null }>();
  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp SV.');
  }

  const memberEmailsRes = await db
    .prepare(`SELECT email FROM student_class_members WHERE student_class_id = ?1`)
    .bind(studentClassId)
    .all<{ email: string }>();
  const memberEmails = (memberEmailsRes.results ?? []).map((r) => r.email);

  const nowIso = new Date().toISOString();
  await db.batch([
    db.prepare(`DELETE FROM student_classes WHERE id = ?1`).bind(studentClassId),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'STUDENT_CLASS_DELETED',
      targetType: 'class',
      targetId: studentClassId,
      metadata: { entityType: 'student_class', code: existing.code },
      createdAt: nowIso,
    }),
  ]);

  for (const email of memberEmails) {
    await syncStudentAccountStatusFromAllSources(db, email, nowIso);
  }
}

async function assertStudentClassExists(
  db: D1DatabaseLike,
  studentClassId: string,
): Promise<{ id: string; code: string; name: string; linked_class_id: string | null }> {
  const row = await db
    .prepare(`SELECT id, code, name, linked_class_id FROM student_classes WHERE id = ?1 LIMIT 1`)
    .bind(studentClassId)
    .first<{ id: string; code: string; name: string; linked_class_id: string | null }>();
  if (!row) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp SV.');
  }
  return row;
}

async function assertStudentClassAccessPermission(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  scRow: { id: string; code: string; linked_class_id: string | null },
): Promise<void> {
  if (principal.role === 'owner') {
    return;
  }
  assertTeacherOrOwner(principal);

  const targetClassId =
    scRow.linked_class_id ??
    (
      await db
        .prepare(`SELECT id FROM classes WHERE upper(trim(code)) = upper(trim(?1)) LIMIT 1`)
        .bind(scRow.code)
        .first<{ id: string }>()
    )?.id ??
    null;

  if (!targetClassId) {
    return;
  }

  const clsRow = await db
    .prepare(
      `SELECT c.id, c.owner_teacher_id, au.system_role AS owner_role
       FROM classes c
       LEFT JOIN app_users au ON au.id = c.owner_teacher_id
       WHERE c.id = ?1
       LIMIT 1`,
    )
    .bind(targetClassId)
    .first<{
      id: string;
      owner_teacher_id: string | null;
      owner_role: string | null;
    }>();

  if (!clsRow) {
    return;
  }

  if (
    clsRow.owner_teacher_id !== null &&
    clsRow.owner_role !== 'owner' &&
    clsRow.owner_teacher_id !== principal.userId
  ) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn chỉ có quyền quản lý các lớp học được phân công phụ trách.',
    );
  }
}

export async function listStudentClassMembers(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
): Promise<StudentClassMember[]> {
  assertTeacherOrOwner(principal);
  const scRow = await assertStudentClassExists(db, studentClassId);
  await assertStudentClassAccessPermission(db, principal, scRow);

  const res = await db
    .prepare(
      `SELECT id, student_class_id, student_code, last_name, first_name, full_name, email, status, created_at, updated_at
       FROM student_class_members
       WHERE student_class_id = ?1
       ORDER BY student_code ASC, email ASC`,
    )
    .bind(studentClassId)
    .all<{
      id: string;
      student_class_id: string;
      student_code: string;
      last_name: string | null;
      first_name: string | null;
      full_name: string;
      email: string;
      status: StudentMemberStatus;
      created_at: string;
      updated_at: string;
    }>();

  return (res.results ?? []).map((row) => {
    const parts = resolveVietnameseNameParts({
      lastName: row.last_name,
      firstName: row.first_name,
      fullName: row.full_name,
    });
    return {
      id: row.id,
      studentClassId: row.student_class_id,
      studentCode: row.student_code,
      lastName: parts.lastName,
      firstName: parts.firstName,
      fullName: parts.fullName || row.full_name,
      email: row.email,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export async function addStudentClassMember(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
  input: StudentClassMemberInput,
): Promise<StudentClassMember> {
  assertOwnerOnly(principal);
  const scRow = await assertStudentClassExists(db, studentClassId);

  const studentCode = validateNonEmptyString(input?.studentCode, 'Mã sinh viên', 32);
  const resolvedName = resolveVietnameseNameParts({
    lastName: input?.lastName,
    firstName: input?.firstName,
    fullName: input?.fullName,
  });
  const fullName = validateNonEmptyString(resolvedName.fullName, 'Họ và tên', 120, 2);
  const rawEmail = validateNonEmptyString(input?.email, 'Email sinh viên', 254, 5);
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Email sinh viên không đúng định dạng.');
  }
  const status: StudentMemberStatus =
    input?.status === 'blocked'
      ? 'blocked'
      : input?.status === 'pending'
        ? 'pending'
        : 'active';

  const existing = await db
    .prepare(
      `SELECT id FROM student_class_members
       WHERE student_class_id = ?1
         AND (email = ?2 OR upper(student_code) = upper(?3))
       LIMIT 1`,
    )
    .bind(studentClassId, email, studentCode)
    .first<{ id: string }>();
  if (existing) {
    throw new ApiHttpError(
      409,
      'CONFLICT',
      `Sinh viên "${studentCode}" hoặc email "${email}" đã có trong Lớp SV này.`,
    );
  }

  const id = `scm-${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT INTO student_class_members (
           id, student_class_id, student_code, last_name, first_name, full_name, email, status, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)`,
      )
      .bind(
        id,
        studentClassId,
        studentCode,
        resolvedName.lastName,
        resolvedName.firstName,
        fullName,
        email,
        status,
        nowIso,
      ),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'STUDENT_MEMBER_ADDED',
      targetType: 'allowlist',
      targetId: id,
      metadata: { entityType: 'student_member', studentClassId, studentCode, email, status },
      createdAt: nowIso,
    }),
  ]);

  const linkedClassId = await ensureLinkedAllowlistClassForStudentClass(db, principal, scRow, nowIso);
  await syncRosterMemberAllowlistAndUser(db, {
    linkedClassId,
    email,
    lastName: resolvedName.lastName,
    firstName: resolvedName.firstName,
    fullName,
    studentCode,
    status,
    actorUserId: principal.userId,
    nowIso,
    preserveExistingBlockedAllowlist: true,
  });

  return {
    id,
    studentClassId,
    studentCode,
    lastName: resolvedName.lastName,
    firstName: resolvedName.firstName,
    fullName,
    email,
    status,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function bulkAddStudentClassMembers(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
  rawText: string,
): Promise<BulkStudentClassMembersResult> {
  assertOwnerOnly(principal);
  const scRow = await assertStudentClassExists(db, studentClassId);

  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Danh sách sinh viên dán vào đang trống.');
  }

  const parsed = validateAndParseStudentMemberLines(rawText);
  if (parsed.members.length > 500) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Tối đa 500 sinh viên mỗi lần dán hàng loạt.');
  }

  const existingRes = await db
    .prepare(
      `SELECT student_code, email
       FROM student_class_members
       WHERE student_class_id = ?1`,
    )
    .bind(studentClassId)
    .all<{ student_code: string; email: string }>();

  const existingEmails = new Set((existingRes.results ?? []).map((r) => r.email.toLowerCase()));
  const existingCodes = new Set((existingRes.results ?? []).map((r) => r.student_code.toUpperCase()));

  const nowIso = new Date().toISOString();
  const linkedClassId = await ensureLinkedAllowlistClassForStudentClass(db, principal, scRow, nowIso);
  const added: StudentClassMember[] = [];
  const skippedDuplicates: string[] = [];
  const stmts: D1PreparedStatement[] = [];

  for (const row of parsed.members) {
    if (existingEmails.has(row.email) || existingCodes.has(row.studentCode.toUpperCase())) {
      skippedDuplicates.push(`${row.studentCode} (${row.email})`);
      continue;
    }

    existingEmails.add(row.email);
    existingCodes.add(row.studentCode.toUpperCase());
    const id = `scm-${crypto.randomUUID()}`;
    stmts.push(
      db
        .prepare(
          `INSERT INTO student_class_members (
             id, student_class_id, student_code, last_name, first_name, full_name, email, status, created_at, updated_at
           )
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'active', ?8, ?8)`,
        )
        .bind(id, studentClassId, row.studentCode, row.lastName, row.firstName, row.fullName, row.email, nowIso),
    );
    added.push({
      id,
      studentClassId,
      studentCode: row.studentCode,
      lastName: row.lastName,
      firstName: row.firstName,
      fullName: row.fullName,
      email: row.email,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  if (stmts.length > 0) {
    stmts.push(
      buildAuditLogStatement(db, {
        actorUserId: principal.userId,
        actorEmail: principal.email,
        action: 'STUDENT_MEMBERS_BULK_ADDED',
        targetType: 'class',
        targetId: studentClassId,
        metadata: { entityType: 'student_class', addedCount: added.length, skippedCount: skippedDuplicates.length },
        createdAt: nowIso,
      }),
    );
    // Chunk D1 batch cleanly to <= 80 statements per call
    for (let i = 0; i < stmts.length; i += 80) {
      await db.batch(stmts.slice(i, i + 80));
    }
    for (const m of added) {
      await syncRosterMemberAllowlistAndUser(db, {
        linkedClassId,
        email: m.email,
        lastName: m.lastName,
        firstName: m.firstName,
        fullName: m.fullName,
        studentCode: m.studentCode,
        status: 'active',
        actorUserId: principal.userId,
        nowIso,
        preserveExistingBlockedAllowlist: true,
      });
    }
  }

  return {
    added,
    skippedDuplicates,
    errors: parsed.errors,
  };
}

export async function bulkImportStudentRosterCsv(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: BulkStudentRosterImportInput,
): Promise<BulkStudentRosterImportResult> {
  assertOwnerOnly(principal);

  if (typeof input?.rawText !== 'string' || !input.rawText.trim()) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Nội dung CSV / danh sách 4 cột đang trống.');
  }

  const initialStatus: RosterImportInitialStatus =
    input.initialStatus === 'active' ? 'active' : 'pending';
  const parsed = parseStudentRoster4ColOrThrow(input.rawText);

  if (parsed.rows.length > 500) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Mỗi lần import chỉ hỗ trợ tối đa 500 sinh viên.',
    );
  }

  const rowsByClassCode = new Map<string, typeof parsed.rows>();
  for (const row of parsed.rows) {
    const arr = rowsByClassCode.get(row.classCode) ?? [];
    arr.push(row);
    rowsByClassCode.set(row.classCode, arr);
  }

  const existingClassesRes = await db
    .prepare(`SELECT id, code, name, declared_size, linked_class_id, created_by, created_at, updated_at FROM student_classes`)
    .all<{
      id: string;
      code: string;
      name: string;
      declared_size: number;
      linked_class_id: string | null;
      created_by: string | null;
      created_at: string;
      updated_at: string;
    }>();

  const existingByCode = new Map<
    string,
    {
      id: string;
      code: string;
      name: string;
      declared_size: number;
      linked_class_id: string | null;
    }
  >();
  for (const sc of existingClassesRes.results ?? []) {
    existingByCode.set(normalizeStudentClassCode(sc.code), sc);
  }

  const nowIso = new Date().toISOString();
  const createdClasses: StudentClass[] = [];
  const classSummaries: BulkStudentRosterClassSummary[] = [];
  const skippedDuplicates: string[] = [];
  let addedCount = 0;

  for (const [classCode, classRows] of rowsByClassCode.entries()) {
    let sc = existingByCode.get(classCode);
    let createdNew = false;

    if (!sc) {
      const scId = `sc-${buildSafeCodeSlug(classCode)}-${crypto.randomUUID().slice(0, 6)}`;
      await db
        .prepare(
          `INSERT INTO student_classes (id, code, name, declared_size, linked_class_id, created_by, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?6)`,
        )
        .bind(scId, classCode, classCode, classRows.length, principal.userId, nowIso)
        .run();
      sc = {
        id: scId,
        code: classCode,
        name: classCode,
        declared_size: classRows.length,
        linked_class_id: null,
      };
      existingByCode.set(classCode, sc);
      createdNew = true;
    }

    const linkedClassId = await ensureLinkedAllowlistClassForStudentClass(db, principal, sc, nowIso);
    sc.linked_class_id = linkedClassId;

    if (createdNew) {
      createdClasses.push({
        id: sc.id,
        code: sc.code,
        name: sc.name,
        declaredSize: sc.declared_size,
        accountCount: initialStatus === 'active' ? classRows.length : 0,
        linkedClassId,
        createdBy: principal.userId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    const existingMembersRes = await db
      .prepare(
        `SELECT student_code, email
         FROM student_class_members
         WHERE student_class_id = ?1`,
      )
      .bind(sc.id)
      .all<{ student_code: string; email: string }>();

    const existingEmails = new Set((existingMembersRes.results ?? []).map((r) => r.email.toLowerCase()));
    const existingCodes = new Set((existingMembersRes.results ?? []).map((r) => r.student_code.toUpperCase()));

    const insertStmts: D1PreparedStatement[] = [];
    const addedForClass: typeof classRows = [];
    let classSkippedCount = 0;

    for (const row of classRows) {
      if (existingEmails.has(row.email) || existingCodes.has(row.studentCode.toUpperCase())) {
        skippedDuplicates.push(`${classCode}: ${row.studentCode} (${row.email})`);
        classSkippedCount += 1;
        continue;
      }
      existingEmails.add(row.email);
      existingCodes.add(row.studentCode.toUpperCase());
      const memberId = `scm-${crypto.randomUUID()}`;
      insertStmts.push(
        db
          .prepare(
            `INSERT INTO student_class_members (
               id, student_class_id, student_code, last_name, first_name, full_name, email, status, created_at, updated_at
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)`,
          )
          .bind(
            memberId,
            sc.id,
            row.studentCode,
            row.lastName,
            row.firstName,
            row.fullName,
            row.email,
            initialStatus,
            nowIso,
          ),
      );
      addedForClass.push(row);
    }

    if (insertStmts.length > 0) {
      for (let i = 0; i < insertStmts.length; i += 80) {
        await db.batch(insertStmts.slice(i, i + 80));
      }

      // Batch sync allowlist entries + existing app_users
      const allowStmts: D1PreparedStatement[] = [];
      for (const row of addedForClass) {
        allowStmts.push(
          db
            .prepare(
              `INSERT INTO email_allowlist (
                 id, email, last_name, first_name, display_name, student_code, class_id, status, created_at, updated_at, approved_at, added_by_user_id
               )
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11)
               ON CONFLICT (email, class_id) DO UPDATE SET
                 last_name = excluded.last_name,
                 first_name = excluded.first_name,
                 display_name = excluded.display_name,
                 student_code = excluded.student_code,
                 status = CASE
                   WHEN email_allowlist.status = 'blocked' THEN 'blocked'
                   ELSE excluded.status
                 END,
                 approved_at = CASE
                   WHEN email_allowlist.status = 'blocked' THEN email_allowlist.approved_at
                   WHEN excluded.status = 'active' THEN COALESCE(email_allowlist.approved_at, excluded.approved_at)
                   ELSE email_allowlist.approved_at
                 END,
                 updated_at = excluded.updated_at`,
            )
            .bind(
              crypto.randomUUID(),
              row.email,
              row.lastName,
              row.firstName,
              row.fullName,
              row.studentCode,
              linkedClassId,
              initialStatus,
              nowIso,
              initialStatus === 'active' ? nowIso : null,
              principal.userId,
            ),
        );
      }
      for (let i = 0; i < allowStmts.length; i += 80) {
        await db.batch(allowStmts.slice(i, i + 80));
      }

      // Sync existing app_users in chunks of 60 emails
      for (let offset = 0; offset < addedForClass.length; offset += 60) {
        const chunk = addedForClass.slice(offset, offset + 60);
        const placeholders = chunk.map((_, idx) => `?${idx + 1}`).join(', ');
        const usersRes = await db
          .prepare(
            `SELECT id, email, system_role, account_status, block_scope
             FROM app_users
             WHERE email IN (${placeholders})`,
          )
          .bind(...chunk.map((r) => r.email))
          .all<{
            id: string;
            email: string;
            system_role: 'owner' | 'teacher' | 'student';
            account_status: AccessStatus;
            block_scope: string | null;
          }>();
        const userByEmail = new Map((usersRes.results ?? []).map((u) => [u.email.toLowerCase(), u]));
        const userSyncStmts: D1PreparedStatement[] = [];
        for (const row of chunk) {
          const u = userByEmail.get(row.email);
          if (
            !u ||
            u.system_role !== 'student' ||
            (u.account_status === 'blocked' && u.block_scope === 'global')
          ) {
            continue;
          }
          if (initialStatus === 'active') {
            userSyncStmts.push(
              db
                .prepare(
                  `INSERT INTO class_memberships (
                     id, user_id, class_id, membership_role, membership_status, source, joined_at, updated_at, approved_by_user_id
                   )
                   VALUES (?1, ?2, ?3, 'student', 'active', 'allowlist_auto', ?4, ?4, ?5)
                   ON CONFLICT (user_id, class_id) DO UPDATE SET
                     membership_status = 'active',
                     updated_at = excluded.updated_at,
                     approved_by_user_id = excluded.approved_by_user_id`,
                )
                .bind(crypto.randomUUID(), u.id, linkedClassId, nowIso, principal.userId),
              db
                .prepare(
                  `UPDATE app_users
                   SET account_status = 'active',
                       block_scope = NULL,
                       last_name = ?2,
                       first_name = ?3,
                       display_name = ?4,
                       student_code = ?5,
                       updated_at = ?6
                   WHERE id = ?1
                     AND system_role = 'student'
                     AND NOT (account_status = 'blocked' AND block_scope = 'global')`,
                )
                .bind(u.id, row.lastName, row.firstName, row.fullName, row.studentCode, nowIso),
            );
          } else if (u.account_status === 'pending') {
            userSyncStmts.push(
              db
                .prepare(
                  `UPDATE app_users
                   SET last_name = ?2,
                       first_name = ?3,
                       display_name = ?4,
                       student_code = ?5,
                       updated_at = ?6
                   WHERE id = ?1
                     AND system_role = 'student'
                     AND account_status = 'pending'`,
                )
                .bind(u.id, row.lastName, row.firstName, row.fullName, row.studentCode, nowIso),
            );
          }
        }
        for (let i = 0; i < userSyncStmts.length; i += 80) {
          await db.batch(userSyncStmts.slice(i, i + 80));
        }
      }
    }

    addedCount += addedForClass.length;
    classSummaries.push({
      studentClassId: sc.id,
      linkedClassId,
      code: sc.code,
      name: sc.name,
      createdNew,
      addedCount: addedForClass.length,
      updatedCount: 0,
      skippedCount: classSkippedCount,
    });
  }

  await buildAuditLogStatement(db, {
    actorUserId: principal.userId,
    actorEmail: principal.email,
    action: 'STUDENT_ROSTER_CSV_IMPORTED',
    targetType: 'class',
    targetId: classSummaries[0]?.studentClassId ?? 'bulk-roster',
    metadata: {
      initialStatus,
      totalProcessed: parsed.rows.length,
      addedCount,
      skippedCount: skippedDuplicates.length,
      createdClassCodes: createdClasses.map((c) => c.code),
    },
    createdAt: nowIso,
  }).run();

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

export async function acceptAllPendingStudentClassMembers(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
): Promise<AcceptStudentClassMembersResult> {
  assertTeacherOrOwner(principal);
  const scRow = await assertStudentClassExists(db, studentClassId);
  await assertStudentClassAccessPermission(db, principal, scRow);

  const pendingRes = await db
    .prepare(
      `SELECT id, student_code, last_name, first_name, full_name, email, status, created_at
       FROM student_class_members
       WHERE student_class_id = ?1 AND status = 'pending'
       ORDER BY student_code ASC, email ASC`,
    )
    .bind(studentClassId)
    .all<{
      id: string;
      student_code: string;
      last_name: string | null;
      first_name: string | null;
      full_name: string;
      email: string;
      status: StudentMemberStatus;
      created_at: string;
    }>();

  const pendingRows = pendingRes.results ?? [];
  const nowIso = new Date().toISOString();
  const linkedClassId = await ensureLinkedAllowlistClassForStudentClass(db, principal, scRow, nowIso);

  if (pendingRows.length > 0) {
    await db.batch([
      db
        .prepare(
          `UPDATE student_class_members
           SET status = 'active', updated_at = ?2
           WHERE student_class_id = ?1 AND status = 'pending'`,
        )
        .bind(studentClassId, nowIso),
      buildAuditLogStatement(db, {
        actorUserId: principal.userId,
        actorEmail: principal.email,
        action: 'STUDENT_CLASS_BULK_ACCEPTED',
        targetType: 'class',
        targetId: studentClassId,
        metadata: { entityType: 'student_class', acceptedCount: pendingRows.length },
        createdAt: nowIso,
      }),
    ]);

    for (const row of pendingRows) {
      const parts = resolveVietnameseNameParts({
        lastName: row.last_name,
        firstName: row.first_name,
        fullName: row.full_name,
      });
      await syncRosterMemberAllowlistAndUser(db, {
        linkedClassId,
        email: row.email,
        lastName: parts.lastName,
        firstName: parts.firstName,
        fullName: parts.fullName || row.full_name,
        studentCode: row.student_code,
        status: 'active',
        actorUserId: principal.userId,
        nowIso,
      });
    }
  }

  const allMembers = await listStudentClassMembers(db, principal, studentClassId);
  return {
    studentClassId,
    acceptedCount: pendingRows.length,
    members: allMembers,
  };
}

export async function updateStudentClassMember(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
  memberId: string,
  input: Partial<StudentClassMemberInput>,
): Promise<StudentClassMember> {
  assertTeacherOrOwner(principal);
  if (
    principal.role === 'teacher' &&
    (input.studentCode !== undefined ||
      input.fullName !== undefined ||
      input.lastName !== undefined ||
      input.firstName !== undefined ||
      input.email !== undefined)
  ) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Chỉ Owner mới được sửa Mã SV, Họ tên hoặc Email trong Lớp SV. Giảng viên chỉ có quyền chấp nhận hoặc cấm trạng thái tài khoản.',
    );
  }

  const scRow = await assertStudentClassExists(db, studentClassId);
  await assertStudentClassAccessPermission(db, principal, scRow);
  const existing = await db
    .prepare(
      `SELECT id, student_class_id, student_code, last_name, first_name, full_name, email, status, created_at
       FROM student_class_members
       WHERE id = ?1 AND student_class_id = ?2
       LIMIT 1`,
    )
    .bind(memberId, studentClassId)
    .first<{
      id: string;
      student_class_id: string;
      student_code: string;
      last_name: string | null;
      first_name: string | null;
      full_name: string;
      email: string;
      status: StudentMemberStatus;
      created_at: string;
    }>();

  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy sinh viên trong Lớp SV.');
  }

  const nextCode =
    input.studentCode !== undefined
      ? validateNonEmptyString(input.studentCode, 'Mã sinh viên', 32)
      : existing.student_code;
  const hasNameUpdate =
    input.lastName !== undefined || input.firstName !== undefined || input.fullName !== undefined;
  const resolvedName = hasNameUpdate
    ? resolveVietnameseNameParts({
        lastName: input.lastName,
        firstName: input.firstName,
        fullName: input.fullName,
      })
    : resolveVietnameseNameParts({
        lastName: existing.last_name,
        firstName: existing.first_name,
        fullName: existing.full_name,
      });
  const nextName = validateNonEmptyString(resolvedName.fullName, 'Họ và tên', 120, 2);
  const nextEmail =
    input.email !== undefined
      ? normalizeEmail(validateNonEmptyString(input.email, 'Email sinh viên', 254, 5))
      : existing.email;
  if (!isValidEmail(nextEmail)) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Email sinh viên không đúng định dạng.');
  }
  const nextStatus: StudentMemberStatus =
    input.status === 'blocked' || input.status === 'active' || input.status === 'pending'
      ? input.status
      : existing.status;

  if (nextEmail !== existing.email || nextCode.toUpperCase() !== existing.student_code.toUpperCase()) {
    const dup = await db
      .prepare(
        `SELECT id FROM student_class_members
         WHERE student_class_id = ?1
           AND id != ?2
           AND (email = ?3 OR upper(student_code) = upper(?4))
         LIMIT 1`,
      )
      .bind(studentClassId, memberId, nextEmail, nextCode)
      .first<{ id: string }>();
    if (dup) {
      throw new ApiHttpError(409, 'CONFLICT', 'Mã SV hoặc Email bị trùng trong Lớp SV.');
    }
  }

  const nowIso = new Date().toISOString();
  const linkedClassId = await ensureLinkedAllowlistClassForStudentClass(db, principal, scRow, nowIso);
  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE student_class_members
         SET student_code = ?2, last_name = ?3, first_name = ?4, full_name = ?5, email = ?6, status = ?7, updated_at = ?8
         WHERE id = ?1`,
      )
      .bind(
        memberId,
        nextCode,
        resolvedName.lastName,
        resolvedName.firstName,
        nextName,
        nextEmail,
        nextStatus,
        nowIso,
      ),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'STUDENT_MEMBER_UPDATED',
      targetType: 'allowlist',
      targetId: memberId,
      metadata: { entityType: 'student_member', studentClassId, status: nextStatus, email: nextEmail },
      createdAt: nowIso,
    }),
  ];
  if (nextEmail !== existing.email) {
    stmts.push(
      db
        .prepare(`DELETE FROM email_allowlist WHERE email = ?1 AND class_id = ?2`)
        .bind(existing.email, linkedClassId),
    );
  }

  await db.batch(stmts);

  if (nextEmail !== existing.email) {
    await syncStudentAccountStatusFromAllSources(db, existing.email, nowIso);
  }

  await syncRosterMemberAllowlistAndUser(db, {
    linkedClassId,
    email: nextEmail,
    lastName: resolvedName.lastName,
    firstName: resolvedName.firstName,
    fullName: nextName,
    studentCode: nextCode,
    status: nextStatus,
    actorUserId: principal.userId,
    nowIso,
  });

  return {
    id: memberId,
    studentClassId,
    studentCode: nextCode,
    lastName: resolvedName.lastName,
    firstName: resolvedName.firstName,
    fullName: nextName,
    email: nextEmail,
    status: nextStatus,
    createdAt: existing.created_at,
    updatedAt: nowIso,
  };
}

export async function deleteStudentClassMember(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  studentClassId: string,
  memberId: string,
): Promise<void> {
  assertOwnerOnly(principal);
  const scRow = await assertStudentClassExists(db, studentClassId);
  await assertStudentClassAccessPermission(db, principal, scRow);
  const existing = await db
    .prepare(
      `SELECT id, email FROM student_class_members WHERE id = ?1 AND student_class_id = ?2 LIMIT 1`,
    )
    .bind(memberId, studentClassId)
    .first<{ id: string; email: string }>();
  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy sinh viên trong Lớp SV.');
  }

  const nowIso = new Date().toISOString();
  const stmts: D1PreparedStatement[] = [
    db.prepare(`DELETE FROM student_class_members WHERE id = ?1`).bind(memberId),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'STUDENT_MEMBER_DELETED',
      targetType: 'allowlist',
      targetId: memberId,
      metadata: { entityType: 'student_member', studentClassId, email: existing.email },
      createdAt: nowIso,
    }),
  ];

  if (scRow.linked_class_id) {
    stmts.push(
      db
        .prepare(`DELETE FROM email_allowlist WHERE email = ?1 AND class_id = ?2`)
        .bind(existing.email, scRow.linked_class_id),
    );
    const userRow = await db
      .prepare(`SELECT id FROM app_users WHERE email = ?1 LIMIT 1`)
      .bind(existing.email)
      .first<{ id: string }>();
    if (userRow) {
      stmts.push(
        db
          .prepare(`DELETE FROM class_memberships WHERE user_id = ?1 AND class_id = ?2`)
          .bind(userRow.id, scRow.linked_class_id),
      );
    }
  }

  await db.batch(stmts);
  await syncStudentAccountStatusFromAllSources(db, existing.email, nowIso);
}

// ============================================================================
// 2. Học phần (Courses) & Bài học (course_lessons <-> backing topics)
// ============================================================================

export async function listTeacherCourses(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<Course[]> {
  assertTeacherOrOwner(principal);

  const [
    visibleCourseIds,
    bankRoleMap,
    coursesRes,
    lessonsRes,
    questionCountsRes,
    courseLocksMap,
  ] = await Promise.all([
    resolveTeacherQuestionVisibleCourseIds(db, principal),
    resolveTeacherCourseBankRoleMap(db, principal),
    db
      .prepare(
        `SELECT
           c.id, c.code, c.title, c.description, c.instructor_name, c.planned_lesson_count,
           COUNT(q.id) AS question_count
         FROM courses c
         LEFT JOIN topics t ON t.course_id = c.id
         LEFT JOIN questions q ON q.topic_id = t.id
         WHERE c.is_archived = 0
         GROUP BY c.id
         ORDER BY c.created_at DESC, c.code ASC`,
      )
      .all<{
        id: string;
        code: string;
        title: string;
        description: string;
        instructor_name: string;
        planned_lesson_count: number;
        question_count: number;
      }>(),
    db
      .prepare(
        `SELECT
           cl.id, cl.course_id, cl.lesson_code, cl.lesson_name, cl.sort_order,
           cl.backing_topic_id, cl.created_at, cl.updated_at,
           COUNT(q.id) AS question_count
         FROM course_lessons cl
         LEFT JOIN questions q ON (q.lesson_id = cl.id OR (q.lesson_id IS NULL AND q.topic_id = cl.backing_topic_id))
         GROUP BY cl.id
         ORDER BY cl.sort_order ASC, cl.lesson_code ASC`,
      )
      .all<{
        id: string;
        course_id: string;
        lesson_code: string;
        lesson_name: string;
        sort_order: number;
        backing_topic_id: string;
        question_count: number;
        created_at: string;
        updated_at: string;
      }>(),
    db
      .prepare(`SELECT course_id, class_id FROM course_classes`)
      .all<{ course_id: string; class_id: string }>(),
    readCourseLockedTopicIdsMap(db),
  ]);

  const classIdsByCourse = new Map<string, string[]>();
  for (const cc of questionCountsRes.results ?? []) {
    const arr = classIdsByCourse.get(cc.course_id) ?? [];
    arr.push(cc.class_id);
    classIdsByCourse.set(cc.course_id, arr);
  }

  const lessonsByCourse = new Map<string, CourseLesson[]>();
  for (const row of lessonsRes.results ?? []) {
    const lockedSet = courseLocksMap.get(row.course_id);
    const arr = lessonsByCourse.get(row.course_id) ?? [];
    arr.push({
      id: row.id,
      courseId: row.course_id,
      lessonCode: row.lesson_code,
      lessonName: row.lesson_name,
      sortOrder: Number(row.sort_order),
      backingTopicId: row.backing_topic_id,
      questionCount: Number(row.question_count ?? 0),
      isLocked: Boolean(lockedSet && lockedSet.has(row.backing_topic_id)),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
    lessonsByCourse.set(row.course_id, arr);
  }

  return (coursesRes.results ?? [])
    .filter((c) => visibleCourseIds === null || visibleCourseIds.has(c.id))
    .map((c) => {
      const lockedSet = courseLocksMap.get(c.id);
      const bankPermissionRole: CourseBankPermissionRole | null =
        bankRoleMap === null ? null : (bankRoleMap.get(c.id) ?? null);
      return {
        id: c.id,
        code: c.code,
        title: c.title,
        description: c.description,
        instructorName: c.instructor_name,
        plannedLessonCount: Number(c.planned_lesson_count ?? 0),
        questionCount: Number(c.question_count ?? 0),
        allowedClassIds: classIdsByCourse.get(c.id) ?? [],
        chapters: [],
        courseLessons: lessonsByCourse.get(c.id) ?? [],
        bankPermissionRole,
        ...(lockedSet && lockedSet.size > 0
          ? { lockedTopicIds: Array.from(lockedSet) }
          : {}),
      };
    });
}

export async function updateTeacherCourse(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
  input: Partial<CourseSetupInput>,
): Promise<Course> {
  assertOwnerOnly(principal);
  const existing = await db
    .prepare(
      `SELECT id, code, title, description, instructor_name, planned_lesson_count
       FROM courses
       WHERE id = ?1 AND is_archived = 0
       LIMIT 1`,
    )
    .bind(courseId)
    .first<{
      id: string;
      code: string;
      title: string;
      description: string;
      instructor_name: string;
      planned_lesson_count: number;
    }>();

  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần.');
  }

  const nextCode =
    input.code !== undefined
      ? validateNonEmptyString(input.code, 'Mã học phần', 32).toUpperCase()
      : existing.code;
  const nextTitle =
    input.title !== undefined
      ? validateNonEmptyString(input.title, 'Tên học phần', 160, 2)
      : existing.title;
  const nextDesc =
    input.description !== undefined
      ? typeof input.description === 'string'
        ? input.description.trim().slice(0, 1000)
        : existing.description
      : existing.description;
  const nextInstructor =
    input.instructorName !== undefined
      ? typeof input.instructorName === 'string'
        ? input.instructorName.trim().slice(0, 120)
        : existing.instructor_name
      : existing.instructor_name;
  const nextPlannedCount =
    input.plannedLessonCount !== undefined
      ? validateDeclaredSize(input.plannedLessonCount)
      : Number(existing.planned_lesson_count ?? 0);

  if (nextCode !== existing.code) {
    const dup = await db
      .prepare(`SELECT id FROM courses WHERE upper(code) = ?1 AND id != ?2 LIMIT 1`)
      .bind(nextCode, courseId)
      .first<{ id: string }>();
    if (dup) {
      throw new ApiHttpError(409, 'CONFLICT', `Mã học phần "${nextCode}" đã tồn tại.`);
    }
  }

  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `UPDATE courses
       SET code = ?2, title = ?3, description = ?4, instructor_name = ?5, planned_lesson_count = ?6, updated_at = ?7
       WHERE id = ?1`,
    )
    .bind(courseId, nextCode, nextTitle, nextDesc, nextInstructor, nextPlannedCount, nowIso)
    .run();

  const all = await listTeacherCourses(db, principal);
  const found = all.find((c) => c.id === courseId);
  if (!found) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần sau khi cập nhật.');
  }
  return found;
}

export async function getCourseLessons(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
): Promise<CourseLesson[]> {
  await assertTeacherCourseManagePermission(db, principal, courseId);

  const [res, courseLocksMap] = await Promise.all([
    db
      .prepare(
        `SELECT
           cl.id, cl.course_id, cl.lesson_code, cl.lesson_name, cl.sort_order,
           cl.backing_topic_id, cl.created_at, cl.updated_at,
           COUNT(q.id) AS question_count
         FROM course_lessons cl
         LEFT JOIN questions q ON (q.lesson_id = cl.id OR (q.lesson_id IS NULL AND q.topic_id = cl.backing_topic_id))
         WHERE cl.course_id = ?1
         GROUP BY cl.id
         ORDER BY cl.sort_order ASC, cl.lesson_code ASC`,
      )
      .bind(courseId)
      .all<{
        id: string;
        course_id: string;
        lesson_code: string;
        lesson_name: string;
        sort_order: number;
        backing_topic_id: string;
        question_count: number;
        created_at: string;
        updated_at: string;
      }>(),
    readCourseLockedTopicIdsMap(db),
  ]);

  const lockedSet = courseLocksMap.get(courseId);

  return (res.results ?? []).map((row) => ({
    id: row.id,
    courseId: row.course_id,
    lessonCode: row.lesson_code,
    lessonName: row.lesson_name,
    sortOrder: Number(row.sort_order),
    backingTopicId: row.backing_topic_id,
    questionCount: Number(row.question_count ?? 0),
    isLocked: Boolean(lockedSet && lockedSet.has(row.backing_topic_id)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function updateCourseLessonLockRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
  topicId: string,
  isLocked: boolean,
): Promise<{ courseId: string; lockedTopicIds: string[] }> {
  await assertTeacherCourseManagePermission(db, principal, courseId);
  const topicRow = await db
    .prepare(
      `SELECT id, course_id FROM topics WHERE id = ?1 AND course_id = ?2 AND is_archived = 0 LIMIT 1`,
    )
    .bind(topicId, courseId)
    .first<{ id: string; course_id: string }>();

  if (!topicRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy bài học trong học phần này.');
  }

  const lockedTopicIds = await writeCourseLessonLock(db, courseId, topicId, Boolean(isLocked));
  const nowIso = new Date().toISOString();
  await buildAuditLogStatement(db, {
    actorUserId: principal.userId,
    actorEmail: principal.email,
    action: isLocked ? 'COURSE_LESSON_LOCKED' : 'COURSE_LESSON_UNLOCKED',
    targetType: 'system',
    targetId: topicId,
    metadata: { courseId, topicId, isLocked: Boolean(isLocked) },
    createdAt: nowIso,
  }).run();

  return { courseId, lockedTopicIds };
}

async function ensureBackingChapterAndLesson(
  db: D1DatabaseLike,
  courseId: string,
  courseTitle: string,
  nowIso: string,
): Promise<{ chapterId: string; lessonId: string }> {
  let chapter = await db
    .prepare(`SELECT id FROM chapters WHERE course_id = ?1 ORDER BY sort_order ASC LIMIT 1`)
    .bind(courseId)
    .first<{ id: string }>();

  if (!chapter) {
    const newChapterId = `chp-${crypto.randomUUID()}`;
    await db
      .prepare(
        `INSERT INTO chapters (id, course_id, title, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, 1, ?4, ?4)`,
      )
      .bind(newChapterId, courseId, `Nội dung ${courseTitle}`, nowIso)
      .run();
    chapter = { id: newChapterId };
  }

  let lesson = await db
    .prepare(`SELECT id FROM lessons WHERE chapter_id = ?1 ORDER BY sort_order ASC LIMIT 1`)
    .bind(chapter.id)
    .first<{ id: string }>();

  if (!lesson) {
    const newLessonId = `les-${crypto.randomUUID()}`;
    await db
      .prepare(
        `INSERT INTO lessons (id, chapter_id, title, summary, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, '', 1, ?4, ?4)`,
      )
      .bind(newLessonId, chapter.id, 'Danh sách bài học', nowIso)
      .run();
    lesson = { id: newLessonId };
  }

  return { chapterId: chapter.id, lessonId: lesson.id };
}

export async function syncCourseLessons(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
  rawLines: string,
): Promise<CourseLessonsSyncResult> {
  assertOwnerOnly(principal);
  const course = await db
    .prepare(`SELECT id, code, title FROM courses WHERE id = ?1 AND is_archived = 0 LIMIT 1`)
    .bind(courseId)
    .first<{ id: string; code: string; title: string }>();
  if (!course) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần.');
  }

  const parsedLessons = parseLessonLinesOrThrow(rawLines);
  const nowIso = new Date().toISOString();
  const backingContainer = await ensureBackingChapterAndLesson(db, courseId, course.title, nowIso);

  const existingRes = await db
    .prepare(
      `SELECT id, lesson_code, lesson_name, sort_order, backing_topic_id
       FROM course_lessons
       WHERE course_id = ?1`,
    )
    .bind(courseId)
    .all<{
      id: string;
      lesson_code: string;
      lesson_name: string;
      sort_order: number;
      backing_topic_id: string;
    }>();

  const existingByCode = new Map(
    (existingRes.results ?? []).map((r) => [r.lesson_code.toUpperCase(), r]),
  );
  const nextCodes = new Set(parsedLessons.map((l) => l.lessonCode));

  const removedRows = (existingRes.results ?? []).filter(
    (r) => !nextCodes.has(r.lesson_code.toUpperCase()),
  );
  for (const removed of removedRows) {
    const usedQuestion = await db
      .prepare(
        `SELECT 1 FROM questions WHERE lesson_id = ?1 OR topic_id = ?2 LIMIT 1`,
      )
      .bind(removed.id, removed.backing_topic_id)
      .first<{ 1: number }>();
    const usedAttempt = await db
      .prepare(`SELECT 1 FROM attempts WHERE topic_id = ?1 LIMIT 1`)
      .bind(removed.backing_topic_id)
      .first<{ 1: number }>();
    if (usedQuestion || usedAttempt) {
      throw new ApiHttpError(
        409,
        'LESSON_IN_USE',
        `Không thể xóa bài "${removed.lesson_code} - ${removed.lesson_name}" vì đã có câu hỏi hoặc lịch sử làm bài gắn vào bài này.`,
      );
    }
  }

  const stmts: D1PreparedStatement[] = [];

  for (const removed of removedRows) {
    stmts.push(db.prepare(`DELETE FROM course_lessons WHERE id = ?1`).bind(removed.id));
    stmts.push(db.prepare(`DELETE FROM topics WHERE id = ?1`).bind(removed.backing_topic_id));
  }

  for (const parsed of parsedLessons) {
    const existing = existingByCode.get(parsed.lessonCode);
    const topicTitle = `${parsed.lessonCode} - ${parsed.lessonName}`;

    if (existing) {
      stmts.push(
        db
          .prepare(
            `UPDATE topics
             SET title = ?2, sort_order = ?3, updated_at = ?4
             WHERE id = ?1`,
          )
          .bind(existing.backing_topic_id, topicTitle, parsed.sortOrder, nowIso),
      );
      stmts.push(
        db
          .prepare(
            `UPDATE course_lessons
             SET lesson_name = ?2, sort_order = ?3, updated_at = ?4
             WHERE id = ?1`,
          )
          .bind(existing.id, parsed.lessonName, parsed.sortOrder, nowIso),
      );
    } else {
      const topicId = `top-${course.code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${parsed.lessonCode.toLowerCase()}-${crypto.randomUUID().slice(0, 6)}`;
      const lessonRowId = `cl-${crypto.randomUUID()}`;
      stmts.push(
        db
          .prepare(
            `INSERT INTO topics (
               id, course_id, chapter_id, lesson_id, title, description, estimated_minutes,
               default_question_count, default_easy_ratio, default_medium_ratio, default_hard_ratio,
               default_pass_threshold_percent, sort_order, is_published, is_archived, created_at, updated_at
             )
             VALUES (?1, ?2, ?3, ?4, ?5, '', 15, 10, 30, 50, 20, 80, ?6, 1, 0, ?7, ?7)`,
          )
          .bind(
            topicId,
            courseId,
            backingContainer.chapterId,
            backingContainer.lessonId,
            topicTitle,
            parsed.sortOrder,
            nowIso,
          ),
      );
      stmts.push(
        db
          .prepare(
            `INSERT INTO course_lessons (
               id, course_id, lesson_code, lesson_name, sort_order, backing_topic_id, created_at, updated_at
             )
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`,
          )
          .bind(
            lessonRowId,
            courseId,
            parsed.lessonCode,
            parsed.lessonName,
            parsed.sortOrder,
            topicId,
            nowIso,
          ),
      );
    }
  }

  stmts.push(
    db
      .prepare(
        `UPDATE courses SET planned_lesson_count = ?2, updated_at = ?3 WHERE id = ?1`,
      )
      .bind(courseId, parsedLessons.length, nowIso),
  );
  stmts.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'COURSE_LESSONS_SYNCED',
      targetType: 'system',
      targetId: courseId,
      metadata: {
        entityType: 'course_lesson',
        courseCode: course.code,
        lessonCount: parsedLessons.length,
        lessonCodes: parsedLessons.map((l) => l.lessonCode),
      },
      createdAt: nowIso,
    }),
  );

  for (let i = 0; i < stmts.length; i += 80) {
    await db.batch(stmts.slice(i, i + 80));
  }

  const lessons = await getCourseLessons(db, principal, courseId);
  return {
    courseId,
    plannedLessonCount: parsedLessons.length,
    lessons,
  };
}

function parseOptionalExpiryIso(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Ngày hết hạn phân quyền không hợp lệ.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Ngày hết hạn phân quyền phải là chuỗi thời gian ISO-8601 hợp lệ.',
    );
  }
  return new Date(parsed).toISOString();
}

export async function listCourseBankPermissions(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
): Promise<CourseBankPermissionAssignment[]> {
  assertOwnerOnly(principal);
  const course = await db
    .prepare(`SELECT id FROM courses WHERE id = ?1 AND is_archived = 0 LIMIT 1`)
    .bind(courseId)
    .first<{ id: string }>();
  if (!course) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần.');
  }

  const res = await db
    .prepare(
      `SELECT
         cbp.course_id,
         cbp.teacher_user_id,
         u.email,
         u.display_name,
         cbp.permission_role,
         cbp.expires_at,
         cbp.created_at,
         cbp.updated_at
       FROM course_bank_permissions cbp
       INNER JOIN app_users u ON u.id = cbp.teacher_user_id
       WHERE cbp.course_id = ?1
       ORDER BY u.display_name ASC, u.email ASC`,
    )
    .bind(courseId)
    .all<{
      course_id: string;
      teacher_user_id: string;
      email: string;
      display_name: string;
      permission_role: CourseBankPermissionRole;
      expires_at: string | null;
      created_at: string;
      updated_at: string | null;
    }>();

  return (res.results ?? []).map((row) => ({
    courseId: row.course_id,
    teacherUserId: row.teacher_user_id,
    email: row.email,
    displayName: row.display_name,
    permissionRole: row.permission_role === 'reviewer' ? 'reviewer' : 'contributor',
    expiresAt: row.expires_at ?? null,
    assignedAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  }));
}

export async function setCourseBankPermissions(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  courseId: string,
  assignments: CourseBankPermissionInput[],
): Promise<CourseBankPermissionAssignment[]> {
  assertOwnerOnly(principal);
  const course = await db
    .prepare(`SELECT id, code, title FROM courses WHERE id = ?1 AND is_archived = 0 LIMIT 1`)
    .bind(courseId)
    .first<{ id: string; code: string; title: string }>();
  if (!course) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần.');
  }

  const deduped = new Map<
    string,
    { teacherUserId: string; permissionRole: CourseBankPermissionRole; expiresAt: string | null }
  >();
  for (const rawItem of Array.isArray(assignments) ? assignments : []) {
    if (!rawItem || typeof rawItem.teacherUserId !== 'string') continue;
    const teacherUserId = rawItem.teacherUserId.trim();
    if (!teacherUserId) continue;
    const permissionRole: CourseBankPermissionRole =
      rawItem.permissionRole === 'reviewer'
        ? 'reviewer'
        : rawItem.permissionRole === 'contributor'
          ? 'contributor'
          : (() => {
              throw new ApiHttpError(
                400,
                'VALIDATION_ERROR',
                `Vai trò phân quyền ngân hàng câu hỏi không hợp lệ: "${String(rawItem.permissionRole)}".`,
              );
            })();
    const expiresAt = parseOptionalExpiryIso(rawItem.expiresAt);
    deduped.set(teacherUserId, { teacherUserId, permissionRole, expiresAt });
  }

  const normalizedList = Array.from(deduped.values());
  const normalizedIds = normalizedList.map((a) => a.teacherUserId);

  if (normalizedIds.length > 0) {
    const placeholders = normalizedIds.map((_, idx) => `?${idx + 1}`).join(', ');
    const validRes = await db
      .prepare(
        `SELECT id
         FROM app_users
         WHERE id IN (${placeholders})
           AND system_role IN ('teacher', 'owner')
           AND account_status = 'active'`,
      )
      .bind(...normalizedIds)
      .all<{ id: string }>();
    const validSet = new Set((validRes.results ?? []).map((r) => r.id));
    const invalidIds = normalizedIds.filter((id) => !validSet.has(id));
    if (invalidIds.length > 0) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        `Tài khoản giảng viên không hợp lệ hoặc chưa được kích hoạt: ${invalidIds.join(', ')}.`,
      );
    }
  }

  const nowIso = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    db.prepare(`DELETE FROM course_bank_permissions WHERE course_id = ?1`).bind(courseId),
  ];

  for (const item of normalizedList) {
    statements.push(
      db
        .prepare(
          `INSERT INTO course_bank_permissions (
             course_id, teacher_user_id, permission_role, assigned_by_user_id, expires_at, created_at, updated_at
           )
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
        )
        .bind(
          courseId,
          item.teacherUserId,
          item.permissionRole,
          principal.userId,
          item.expiresAt,
          nowIso,
          nowIso,
        ),
    );
  }

  statements.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'course.bank_permissions.updated',
      targetType: 'class',
      targetId: courseId,
      metadata: {
        entityType: 'course_bank_permission',
        courseCode: course.code,
        courseTitle: course.title,
        assignments: normalizedList,
      },
      createdAt: nowIso,
    }),
  );

  await db.batch(statements);
  return listCourseBankPermissions(db, principal, courseId);
}

// ============================================================================
// 3. Lớp học phần (Course Sections / LHP) & Enrollments
// ============================================================================

async function readSectionTeachersMap(
  db: D1DatabaseLike,
  sectionId?: string,
): Promise<Map<string, SectionTeacherAssignment[]>> {
  const map = new Map<string, SectionTeacherAssignment[]>();
  const stmt = sectionId
    ? db
        .prepare(
          `SELECT st.section_id, st.teacher_user_id, u.email, u.display_name, st.section_role, st.expires_at, st.created_at
           FROM section_teachers st
           INNER JOIN app_users u ON u.id = st.teacher_user_id
           WHERE st.section_id = ?1
           ORDER BY u.display_name ASC, u.email ASC`,
        )
        .bind(sectionId)
    : db.prepare(
        `SELECT st.section_id, st.teacher_user_id, u.email, u.display_name, st.section_role, st.expires_at, st.created_at
         FROM section_teachers st
         INNER JOIN app_users u ON u.id = st.teacher_user_id
         ORDER BY u.display_name ASC, u.email ASC`,
      );

  const res = await stmt.all<{
    section_id: string;
    teacher_user_id: string;
    email: string;
    display_name: string;
    section_role: SectionTeacherRole | null;
    expires_at: string | null;
    created_at: string;
  }>();

  for (const row of res.results ?? []) {
    const list = map.get(row.section_id) ?? [];
    const sectionRole: SectionTeacherRole =
      row.section_role === 'assistant' || row.section_role === 'viewer'
        ? row.section_role
        : 'lead';
    list.push({
      teacherUserId: row.teacher_user_id,
      email: row.email,
      displayName: row.display_name,
      sectionRole,
      expiresAt: row.expires_at ?? null,
      assignedAt: row.created_at,
    });
    map.set(row.section_id, list);
  }
  return map;
}

export async function listCourseSections(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<CourseSection[]> {
  assertTeacherOrOwner(principal);
  const [roleMap, res, sectionUnlocksMap, sectionTeachersMap] = await Promise.all([
    resolveTeacherSectionRoleMap(db, principal),
    db
      .prepare(
        `SELECT
           cs.id, cs.code, cs.name, cs.course_id, c.code AS course_code, c.title AS course_title,
           cs.declared_size,
           COUNT(CASE WHEN se.status = 'active' THEN 1 END) AS account_count,
           cs.status, cs.created_by, cs.created_at, cs.updated_at
         FROM course_sections cs
         INNER JOIN courses c ON c.id = cs.course_id
         LEFT JOIN section_enrollments se ON se.section_id = cs.id
         GROUP BY cs.id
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
        account_count: number;
        status: CourseSectionStatus;
        created_by: string | null;
        created_at: string;
        updated_at: string;
      }>(),
    readSectionUnlockedTopicIdsMap(db),
    readSectionTeachersMap(db),
  ]);

  return (res.results ?? [])
    .filter((row) => roleMap === null || roleMap.has(row.id))
    .map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      courseId: row.course_id,
      courseCode: row.course_code,
      courseTitle: row.course_title,
      declaredSize: Number(row.declared_size ?? 0),
      accountCount: Number(row.account_count ?? 0),
      unlockedTopicIds: sectionUnlocksMap.get(row.id) ?? null,
      assignedTeachers: sectionTeachersMap.get(row.id) ?? [],
      currentUserSectionRole:
        principal.role === 'owner' ? 'owner' : (roleMap?.get(row.id) ?? null),
      status: row.status,
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
}

export async function listSectionTeachers(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
): Promise<SectionTeacherAssignment[]> {
  await assertTeacherSectionReadPermission(db, principal, sectionId);
  const map = await readSectionTeachersMap(db, sectionId);
  return map.get(sectionId) ?? [];
}

export async function setSectionTeachers(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
  input: Array<string | SectionTeacherAssignmentInput>,
): Promise<SectionTeacherAssignment[]> {
  assertOwnerOnly(principal);
  const sec = await db
    .prepare(`SELECT id, code, course_id FROM course_sections WHERE id = ?1 LIMIT 1`)
    .bind(sectionId)
    .first<{ id: string; code: string; course_id: string }>();
  if (!sec) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp học phần.');
  }

  const deduped = new Map<
    string,
    { teacherUserId: string; sectionRole: SectionTeacherRole; expiresAt: string | null }
  >();
  for (const item of Array.isArray(input) ? input : []) {
    if (typeof item === 'string') {
      const id = item.trim();
      if (!id) continue;
      deduped.set(id, { teacherUserId: id, sectionRole: 'lead', expiresAt: null });
    } else if (item && typeof item.teacherUserId === 'string') {
      const id = item.teacherUserId.trim();
      if (!id) continue;
      const rawRole = item.sectionRole ?? 'lead';
      if (rawRole !== 'lead' && rawRole !== 'assistant' && rawRole !== 'viewer') {
        throw new ApiHttpError(
          400,
          'VALIDATION_ERROR',
          `Vai trò giảng viên tại LHP không hợp lệ: "${String(rawRole)}".`,
        );
      }
      const expiresAt = parseOptionalExpiryIso(item.expiresAt);
      deduped.set(id, { teacherUserId: id, sectionRole: rawRole, expiresAt });
    }
  }

  const normalizedAssignments = Array.from(deduped.values());
  const normalizedIds = normalizedAssignments.map((a) => a.teacherUserId);

  if (normalizedIds.length > 0) {
    const placeholders = normalizedIds.map((_, idx) => `?${idx + 1}`).join(', ');
    const validRes = await db
      .prepare(
        `SELECT id
         FROM app_users
         WHERE id IN (${placeholders})
           AND system_role IN ('teacher', 'owner')
           AND account_status = 'active'`,
      )
      .bind(...normalizedIds)
      .all<{ id: string }>();
    const validSet = new Set((validRes.results ?? []).map((r) => r.id));
    const invalidIds = normalizedIds.filter((id) => !validSet.has(id));
    if (invalidIds.length > 0) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        `Tài khoản giảng viên không hợp lệ hoặc chưa được kích hoạt: ${invalidIds.join(', ')}.`,
      );
    }
  }

  const nowIso = new Date().toISOString();
  const statements: D1PreparedStatement[] = [
    db.prepare(`DELETE FROM section_teachers WHERE section_id = ?1`).bind(sectionId),
  ];

  for (const item of normalizedAssignments) {
    statements.push(
      db
        .prepare(
          `INSERT INTO section_teachers (
             section_id, teacher_user_id, section_role, assigned_by_user_id, expires_at, created_at
           )
           VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
        )
        .bind(
          sectionId,
          item.teacherUserId,
          item.sectionRole,
          principal.userId,
          item.expiresAt,
          nowIso,
        ),
    );
  }

  statements.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'section.teachers.updated',
      targetType: 'class',
      targetId: sectionId,
      metadata: {
        entityType: 'course_section',
        sectionCode: sec.code,
        courseId: sec.course_id,
        teacherUserIds: normalizedIds,
        assignments: normalizedAssignments,
      },
      createdAt: nowIso,
    }),
  );

  await db.batch(statements);
  const map = await readSectionTeachersMap(db, sectionId);
  return map.get(sectionId) ?? [];
}

export async function createCourseSection(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: CourseSectionInput,
): Promise<CourseSection> {
  assertOwnerOnly(principal);
  const code = validateNonEmptyString(input?.code, 'Mã Lớp học phần', 40).toUpperCase();
  const name = validateNonEmptyString(input?.name, 'Tên Lớp học phần', 160, 2);
  const courseId = validateNonEmptyString(input?.courseId, 'Học phần', 120);
  const declaredSize = validateDeclaredSize(input?.declaredSize);
  const status: CourseSectionStatus = input?.status === 'archived' ? 'archived' : 'active';

  const [courseRow, dupRow] = await Promise.all([
    db
      .prepare(`SELECT id, code, title FROM courses WHERE id = ?1 AND is_archived = 0 LIMIT 1`)
      .bind(courseId)
      .first<{ id: string; code: string; title: string }>(),
    db
      .prepare(`SELECT id FROM course_sections WHERE upper(code) = ?1 LIMIT 1`)
      .bind(code)
      .first<{ id: string }>(),
  ]);

  if (!courseRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần đích.');
  }
  if (dupRow) {
    throw new ApiHttpError(409, 'CONFLICT', `Mã Lớp học phần "${code}" đã tồn tại.`);
  }

  const id = `sec-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomUUID().slice(0, 6)}`;
  const nowIso = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT INTO course_sections (
           id, code, name, course_id, declared_size, status, created_by, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
      )
      .bind(id, code, name, courseId, declaredSize, status, principal.userId, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'COURSE_SECTION_CREATED',
      targetType: 'class',
      targetId: id,
      metadata: { entityType: 'course_section', code, name, courseId, declaredSize, status },
      createdAt: nowIso,
    }),
  ]);

  if (Array.isArray(input?.unlockedTopicIds)) {
    await writeSectionUnlockedTopicIds(db, id, input.unlockedTopicIds);
  }

  return {
    id,
    code,
    name,
    courseId,
    courseCode: courseRow.code,
    courseTitle: courseRow.title,
    declaredSize,
    accountCount: 0,
    unlockedTopicIds: Array.isArray(input?.unlockedTopicIds) ? input.unlockedTopicIds : null,
    status,
    createdBy: principal.userId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateCourseSection(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
  input: Partial<CourseSectionInput>,
): Promise<CourseSection> {
  assertTeacherOrOwner(principal);
  const isMetadataChange =
    input.code !== undefined ||
    input.name !== undefined ||
    input.courseId !== undefined ||
    input.declaredSize !== undefined ||
    input.status !== undefined;
  if (isMetadataChange) {
    assertOwnerOnly(principal);
  }

  const existing = await db
    .prepare(
      `SELECT id, code, name, course_id, declared_size, status, created_by, created_at
       FROM course_sections
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(sectionId)
    .first<{
      id: string;
      code: string;
      name: string;
      course_id: string;
      declared_size: number;
      status: CourseSectionStatus;
      created_by: string | null;
      created_at: string;
    }>();
  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp học phần.');
  }
  await assertTeacherSectionManagePermission(db, principal, sectionId);

  const nextCode =
    input.code !== undefined
      ? validateNonEmptyString(input.code, 'Mã Lớp học phần', 40).toUpperCase()
      : existing.code;
  const nextName =
    input.name !== undefined
      ? validateNonEmptyString(input.name, 'Tên Lớp học phần', 160, 2)
      : existing.name;
  const nextCourseId =
    input.courseId !== undefined
      ? validateNonEmptyString(input.courseId, 'Học phần', 120)
      : existing.course_id;
  const nextDeclaredSize =
    input.declaredSize !== undefined
      ? validateDeclaredSize(input.declaredSize)
      : Number(existing.declared_size);
  const nextStatus: CourseSectionStatus =
    input.status === 'archived' || input.status === 'active'
      ? input.status
      : existing.status;

  const courseRow = await db
    .prepare(`SELECT id, code, title FROM courses WHERE id = ?1 AND is_archived = 0 LIMIT 1`)
    .bind(nextCourseId)
    .first<{ id: string; code: string; title: string }>();
  if (!courseRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Học phần đích.');
  }

  if (nextCode !== existing.code) {
    const dup = await db
      .prepare(`SELECT id FROM course_sections WHERE upper(code) = ?1 AND id != ?2 LIMIT 1`)
      .bind(nextCode, sectionId)
      .first<{ id: string }>();
    if (dup) {
      throw new ApiHttpError(409, 'CONFLICT', `Mã Lớp học phần "${nextCode}" đã tồn tại.`);
    }
  }

  const nowIso = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `UPDATE course_sections
         SET code = ?2, name = ?3, course_id = ?4, declared_size = ?5, status = ?6, updated_at = ?7
         WHERE id = ?1`,
      )
      .bind(sectionId, nextCode, nextName, nextCourseId, nextDeclaredSize, nextStatus, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'COURSE_SECTION_UPDATED',
      targetType: 'class',
      targetId: sectionId,
      metadata: {
        entityType: 'course_section',
        code: nextCode,
        courseId: nextCourseId,
        status: nextStatus,
        ...(input.unlockedTopicIds !== undefined ? { unlockedTopicIds: input.unlockedTopicIds } : {}),
      },
      createdAt: nowIso,
    }),
  ]);

  if (input.unlockedTopicIds !== undefined) {
    const normalizedTopicIds = Array.isArray(input.unlockedTopicIds)
      ? Array.from(
          new Set(
            input.unlockedTopicIds
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              .map((id) => id.trim()),
          ),
        )
      : null;
    await writeSectionUnlockedTopicIds(db, sectionId, normalizedTopicIds);
  }

  if (nextStatus !== existing.status) {
    const enrolledRes = await db
      .prepare(`SELECT email FROM section_enrollments WHERE section_id = ?1`)
      .bind(sectionId)
      .all<{ email: string }>();
    for (const row of enrolledRes.results ?? []) {
      await syncStudentAccountStatusFromAllSources(db, row.email, nowIso);
    }
  }

  const [countRow, sectionUnlocksMap] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(CASE WHEN status = 'active' THEN 1 END) AS cnt
         FROM section_enrollments
         WHERE section_id = ?1`,
      )
      .bind(sectionId)
      .first<{ cnt: number }>(),
    readSectionUnlockedTopicIdsMap(db),
  ]);

  return {
    id: sectionId,
    code: nextCode,
    name: nextName,
    courseId: nextCourseId,
    courseCode: courseRow.code,
    courseTitle: courseRow.title,
    declaredSize: nextDeclaredSize,
    accountCount: Number(countRow?.cnt ?? 0),
    unlockedTopicIds: sectionUnlocksMap.get(sectionId) ?? null,
    status: nextStatus,
    createdBy: existing.created_by,
    createdAt: existing.created_at,
    updatedAt: nowIso,
  };
}

export async function deleteCourseSection(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
): Promise<void> {
  assertOwnerOnly(principal);
  const existing = await db
    .prepare(`SELECT id, code FROM course_sections WHERE id = ?1 LIMIT 1`)
    .bind(sectionId)
    .first<{ id: string; code: string }>();
  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp học phần.');
  }

  const enrolledRes = await db
    .prepare(`SELECT email FROM section_enrollments WHERE section_id = ?1`)
    .bind(sectionId)
    .all<{ email: string }>();

  const nowIso = new Date().toISOString();
  await db.batch([
    db.prepare(`DELETE FROM course_sections WHERE id = ?1`).bind(sectionId),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'COURSE_SECTION_DELETED',
      targetType: 'class',
      targetId: sectionId,
      metadata: { entityType: 'course_section', code: existing.code },
      createdAt: nowIso,
    }),
  ]);

  for (const row of enrolledRes.results ?? []) {
    await syncStudentAccountStatusFromAllSources(db, row.email, nowIso);
  }
}

export async function listSectionEnrollments(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
): Promise<SectionEnrollment[]> {
  await assertTeacherSectionReadPermission(db, principal, sectionId);

  const [res, enrollmentUnlocksMap] = await Promise.all([
    db
      .prepare(
        `SELECT id, section_id, student_member_id, email, student_code, last_name, first_name, full_name, status, created_at, updated_at
         FROM section_enrollments
         WHERE section_id = ?1
         ORDER BY student_code ASC, email ASC`,
      )
      .bind(sectionId)
      .all<{
        id: string;
        section_id: string;
        student_member_id: string | null;
        email: string;
        student_code: string;
        last_name: string | null;
        first_name: string | null;
        full_name: string;
        status: AccessStatus;
        created_at: string;
        updated_at: string;
      }>(),
    readEnrollmentUnlockedTopicIdsMap(db),
  ]);

  return (res.results ?? []).map((row) => {
    const parts = resolveVietnameseNameParts({
      lastName: row.last_name,
      firstName: row.first_name,
      fullName: row.full_name,
    });
    return {
      id: row.id,
      sectionId: row.section_id,
      studentMemberId: row.student_member_id,
      email: row.email,
      studentCode: row.student_code,
      lastName: parts.lastName,
      firstName: parts.firstName,
      fullName: parts.fullName || row.full_name,
      status: row.status,
      unlockedTopicIds: enrollmentUnlocksMap.get(row.id) ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

export async function enrollSectionFromClass(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
  input: EnrollFromClassInput,
): Promise<EnrollFromClassResult> {
  assertOwnerOnly(principal);
  const section = await db
    .prepare(`SELECT id, code FROM course_sections WHERE id = ?1 LIMIT 1`)
    .bind(sectionId)
    .first<{ id: string; code: string }>();
  if (!section) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy Lớp học phần.');
  }

  const studentClassId = validateNonEmptyString(input?.studentClassId, 'Lớp SV nguồn', 120);
  await assertStudentClassExists(db, studentClassId);

  const mode = input?.mode === 'selected' ? 'selected' : 'all';
  let members: Array<{
    id: string;
    student_code: string;
    last_name: string | null;
    first_name: string | null;
    full_name: string;
    email: string;
    status: StudentMemberStatus;
  }> = [];

  if (mode === 'all') {
    const membersRes = await db
      .prepare(
        `SELECT id, student_code, last_name, first_name, full_name, email, status
         FROM student_class_members
         WHERE student_class_id = ?1 AND status = 'active'
         ORDER BY student_code ASC`,
      )
      .bind(studentClassId)
      .all<{
        id: string;
        student_code: string;
        last_name: string | null;
        first_name: string | null;
        full_name: string;
        email: string;
        status: StudentMemberStatus;
      }>();
    members = membersRes.results ?? [];
  } else {
    const memberIds = Array.isArray(input.memberIds)
      ? Array.from(
          new Set(
            input.memberIds
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              .map((id) => id.trim()),
          ),
        )
      : [];
    if (memberIds.length === 0) {
      throw new ApiHttpError(
        400,
        'VALIDATION_ERROR',
        'Vui lòng chọn ít nhất một sinh viên để gán vào Lớp học phần.',
      );
    }
    if (memberIds.length > 500) {
      throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Tối đa 500 sinh viên mỗi lượt gán.');
    }

    const placeholders = memberIds.map((_, idx) => `?${idx + 2}`).join(', ');
    const membersRes = await db
      .prepare(
        `SELECT id, student_code, last_name, first_name, full_name, email, status
         FROM student_class_members
         WHERE student_class_id = ?1
           AND id IN (${placeholders})
         ORDER BY student_code ASC`,
      )
      .bind(studentClassId, ...memberIds)
      .all<{
        id: string;
        student_code: string;
        last_name: string | null;
        first_name: string | null;
        full_name: string;
        email: string;
        status: StudentMemberStatus;
      }>();
    members = membersRes.results ?? [];
  }

  const existingEnrollRes = await db
    .prepare(`SELECT email FROM section_enrollments WHERE section_id = ?1`)
    .bind(sectionId)
    .all<{ email: string }>();
  const existingEmails = new Set((existingEnrollRes.results ?? []).map((r) => r.email.toLowerCase()));

  const nowIso = new Date().toISOString();
  const enrolled: SectionEnrollment[] = [];
  const skippedDuplicates: string[] = [];
  const stmts: D1PreparedStatement[] = [];

  for (const m of members) {
    const email = m.email.toLowerCase();
    if (existingEmails.has(email)) {
      skippedDuplicates.push(email);
      continue;
    }
    existingEmails.add(email);
    const id = `se-${crypto.randomUUID()}`;
    const enrollStatus: AccessStatus = m.status === 'blocked' ? 'blocked' : 'active';
    const parts = resolveVietnameseNameParts({
      lastName: m.last_name,
      firstName: m.first_name,
      fullName: m.full_name,
    });
    const fullName = parts.fullName || m.full_name;
    stmts.push(
      db
        .prepare(
          `INSERT INTO section_enrollments (
             id, section_id, student_member_id, email, student_code, last_name, first_name, full_name, status, created_at, updated_at
           )
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)`,
        )
        .bind(id, sectionId, m.id, email, m.student_code, parts.lastName, parts.firstName, fullName, enrollStatus, nowIso),
    );
    enrolled.push({
      id,
      sectionId,
      studentMemberId: m.id,
      email,
      studentCode: m.student_code,
      lastName: parts.lastName,
      firstName: parts.firstName,
      fullName,
      status: enrollStatus,
      unlockedTopicIds: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  if (stmts.length > 0) {
    stmts.push(
      buildAuditLogStatement(db, {
        actorUserId: principal.userId,
        actorEmail: principal.email,
        action: 'SECTION_STUDENTS_ENROLLED',
        targetType: 'class',
        targetId: sectionId,
        metadata: {
          entityType: 'course_section',
          studentClassId,
          mode,
          enrolledCount: enrolled.length,
          skippedCount: skippedDuplicates.length,
        },
        createdAt: nowIso,
      }),
    );
    for (let i = 0; i < stmts.length; i += 80) {
      await db.batch(stmts.slice(i, i + 80));
    }
    for (const item of enrolled) {
      await syncStudentAccountStatusFromAllSources(db, item.email, nowIso);
    }
  }

  return { enrolled, skippedDuplicates };
}

export async function updateSectionEnrollmentStatus(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
  enrollmentId: string,
  status?: AccessStatus,
  unlockedTopicIds?: string[] | null,
): Promise<SectionEnrollment> {
  assertTeacherOrOwner(principal);
  if (
    status !== undefined &&
    status !== 'active' &&
    status !== 'pending' &&
    status !== 'blocked'
  ) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Trạng thái ghi danh không hợp lệ.');
  }

  const existing = await db
    .prepare(
      `SELECT se.id, se.section_id, se.student_member_id, se.email, se.student_code, se.last_name, se.first_name, se.full_name, se.status, se.created_at, cs.course_id
       FROM section_enrollments se
       INNER JOIN course_sections cs ON cs.id = se.section_id
       WHERE se.id = ?1 AND se.section_id = ?2
       LIMIT 1`,
    )
    .bind(enrollmentId, sectionId)
    .first<{
      id: string;
      section_id: string;
      student_member_id: string | null;
      email: string;
      student_code: string;
      last_name: string | null;
      first_name: string | null;
      full_name: string;
      status: AccessStatus;
      created_at: string;
      course_id: string;
    }>();

  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy sinh viên trong Lớp học phần.');
  }
  await assertTeacherSectionManagePermission(db, principal, sectionId);

  const nextStatus: AccessStatus = status ?? existing.status;
  const nowIso = new Date().toISOString();
  await db.batch([
    db
      .prepare(`UPDATE section_enrollments SET status = ?2, updated_at = ?3 WHERE id = ?1`)
      .bind(enrollmentId, nextStatus, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action:
        nextStatus === 'blocked'
          ? 'SECTION_ENROLLMENT_BLOCKED'
          : nextStatus === 'active'
            ? 'SECTION_ENROLLMENT_ACCEPTED'
            : 'SECTION_ENROLLMENT_SUSPENDED',
      targetType: 'allowlist',
      targetId: enrollmentId,
      metadata: {
        entityType: 'section_enrollment',
        sectionId,
        email: existing.email,
        status: nextStatus,
        ...(unlockedTopicIds !== undefined ? { unlockedTopicIds } : {}),
      },
      createdAt: nowIso,
    }),
  ]);

  if (unlockedTopicIds !== undefined) {
    const normalizedTopicIds = Array.isArray(unlockedTopicIds)
      ? Array.from(
          new Set(
            unlockedTopicIds
              .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
              .map((id) => id.trim()),
          ),
        )
      : null;
    await writeEnrollmentUnlockedTopicIds(db, enrollmentId, normalizedTopicIds);
  }

  await syncStudentAccountStatusFromAllSources(db, existing.email, nowIso);
  const enrollmentUnlocksMap = await readEnrollmentUnlockedTopicIdsMap(db);

  const parts = resolveVietnameseNameParts({
    lastName: existing.last_name,
    firstName: existing.first_name,
    fullName: existing.full_name,
  });

  return {
    id: existing.id,
    sectionId: existing.section_id,
    studentMemberId: existing.student_member_id,
    email: existing.email,
    studentCode: existing.student_code,
    lastName: parts.lastName,
    firstName: parts.firstName,
    fullName: parts.fullName || existing.full_name,
    status: nextStatus,
    unlockedTopicIds: enrollmentUnlocksMap.get(existing.id) ?? null,
    createdAt: existing.created_at,
    updatedAt: nowIso,
  };
}

export async function deleteSectionEnrollment(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  sectionId: string,
  enrollmentId: string,
): Promise<void> {
  assertOwnerOnly(principal);
  const existing = await db
    .prepare(
      `SELECT id, email FROM section_enrollments WHERE id = ?1 AND section_id = ?2 LIMIT 1`,
    )
    .bind(enrollmentId, sectionId)
    .first<{ id: string; email: string }>();

  if (!existing) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy sinh viên trong Lớp học phần.');
  }

  const nowIso = new Date().toISOString();
  await db.batch([
    db.prepare(`DELETE FROM section_enrollments WHERE id = ?1`).bind(enrollmentId),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'SECTION_ENROLLMENT_REMOVED',
      targetType: 'allowlist',
      targetId: enrollmentId,
      metadata: { entityType: 'section_enrollment', sectionId, email: existing.email },
      createdAt: nowIso,
    }),
  ]);

  await syncStudentAccountStatusFromAllSources(db, existing.email, nowIso);
}

// ============================================================================
// 4. Owner-Only Account Deletion
// ============================================================================

export async function deleteUserAccountRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  targetUserId: string,
): Promise<void> {
  assertOwnerOnly(principal);
  if (targetUserId === principal.userId) {
    throw new ApiHttpError(403, 'FORBIDDEN', 'Không thể tự xóa tài khoản Owner đang đăng nhập.');
  }

  const target = await db
    .prepare(`SELECT id, email, system_role FROM app_users WHERE id = ?1 LIMIT 1`)
    .bind(targetUserId)
    .first<{ id: string; email: string; system_role: 'owner' | 'teacher' | 'student' }>();

  if (!target) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
  }
  if (target.system_role === 'owner') {
    throw new ApiHttpError(403, 'FORBIDDEN', 'Không thể xóa tài khoản Owner.');
  }

  const [hasResults, hasAudits] = await Promise.all([
    db
      .prepare(`SELECT 1 FROM attempt_results WHERE user_id = ?1 LIMIT 1`)
      .bind(targetUserId)
      .first<{ 1: number }>(),
    db
      .prepare(`SELECT 1 FROM audit_logs WHERE actor_user_id = ?1 LIMIT 1`)
      .bind(targetUserId)
      .first<{ 1: number }>(),
  ]);

  if (hasResults || hasAudits) {
    throw new ApiHttpError(
      409,
      'USER_HAS_IMMUTABLE_HISTORY',
      'Tài khoản đã có kết quả thi hoặc nhật ký kiểm toán bất biến; hãy dùng Khóa toàn cục (Global Block) thay vì xóa.',
    );
  }

  const nowIso = new Date().toISOString();
  await db.batch([
    db.prepare(`DELETE FROM email_allowlist WHERE email = ?1`).bind(target.email),
    db.prepare(`DELETE FROM section_enrollments WHERE email = ?1`).bind(target.email),
    db.prepare(`DELETE FROM app_users WHERE id = ?1`).bind(targetUserId),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'USER_ACCOUNT_DELETED',
      targetType: 'user',
      targetId: targetUserId,
      metadata: { email: target.email, role: target.system_role },
      createdAt: nowIso,
    }),
  ]);
}
