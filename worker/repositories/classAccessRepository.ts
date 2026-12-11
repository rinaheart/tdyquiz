import type {
  AccessRequest,
  AccessStatus,
  AllowlistEntry,
  AllowlistInput,
  ApproveAccessRequestOptions,
  AppUser,
  AssignTeacherInput,
  AuditLogPageResponse,
  AuditLogQueryParams,
  AuditLogRecord,
  AuditLogTargetType,
  BulkAddAllowlistResult,
  ClassInput,
  CreateAccessRequestInput,
  ExistingStudentCodeActivity,
  ExistingStudentCodeProfile,
  ExistingStudentCodeSection,
  ManagedClass,
  StudentCodeConflictDetails,
  TeacherAccountSummary,
  UserRole,
} from '../../shared/types';
import { isValidEmail, normalizeEmail, parseBulkEmails } from '../../shared/domain/email';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike, D1PreparedStatement } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';
import { resolveVietnameseNameParts } from '../utils/lessonParser';
import {
  MAX_BULK_ALLOWLIST_EMAILS,
  assertClassManagePermission,
  assertOwnerOnly,
  assertTeacherOrOwner,
  buildAuditLogStatement,
  resolveTeacherAuthorizedClassIdsForRequests,
} from './businessRepositoryShared';

// ============================================================================
// SLICE 2: CLASSES, TEACHERS, ALLOWLIST & ACCESS REQUESTS
// ============================================================================

export async function listClassesForPrincipal(
  db: D1DatabaseLike,
  principal?: VerifiedPrincipal,
): Promise<ManagedClass[]> {
  const includeArchived = principal?.role === 'owner' || principal?.role === 'teacher';
  const sql = includeArchived
    ? `SELECT
         c.id,
         c.code,
         c.name,
         c.academic_year,
         c.description,
         c.owner_teacher_id,
         u.email AS owner_teacher_email,
         c.is_archived,
         c.created_at
       FROM classes c
       LEFT JOIN app_users u ON u.id = c.owner_teacher_id
       ORDER BY c.is_archived ASC, c.code ASC`
    : `SELECT
         c.id,
         c.code,
         c.name,
         c.academic_year,
         c.description,
         c.owner_teacher_id,
         u.email AS owner_teacher_email,
         c.is_archived,
         c.created_at
       FROM classes c
       LEFT JOIN app_users u ON u.id = c.owner_teacher_id
       WHERE c.is_archived = 0
       ORDER BY c.code ASC`;

  const res = await db.prepare(sql).all<{
    id: string;
    code: string;
    name: string;
    academic_year: string;
    description: string;
    owner_teacher_id: string | null;
    owner_teacher_email: string | null;
    is_archived: number;
    created_at: string;
  }>();

  const includeTeacherMeta =
    principal?.role === 'owner' || principal?.role === 'teacher';

  return (res.results ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    academicYear: row.academic_year,
    description: row.description,
    ownerTeacherId: includeTeacherMeta ? row.owner_teacher_id : null,
    ownerTeacherEmail: includeTeacherMeta ? row.owner_teacher_email : null,
    isArchived: row.is_archived === 1,
    createdAt: row.created_at,
  }));
}

export async function createClassRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: ClassInput,
): Promise<ManagedClass> {
  assertTeacherOrOwner(principal);

  const code = (input.code ?? '').trim().toUpperCase();
  const name = (input.name ?? '').trim();
  const academicYear = (input.academicYear ?? '').trim();
  const description = (input.description ?? '').trim();

  if (!code || code.length < 2 || code.length > 32) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Mã lớp (code) phải từ 2 đến 32 ký tự.');
  }
  if (!name || name.length < 2 || name.length > 120) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Tên lớp (name) phải từ 2 đến 120 ký tự.');
  }
  if (!academicYear || academicYear.length > 40) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Năm học (academicYear) không hợp lệ hoặc vượt quá 40 ký tự.');
  }
  if (description.length > 1000) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Mô tả lớp học vượt quá 1000 ký tự.');
  }

  const existingCode = await db
    .prepare(`SELECT id FROM classes WHERE upper(code) = ?1 LIMIT 1`)
    .bind(code)
    .first<{ id: string }>();
  if (existingCode) {
    throw new ApiHttpError(409, 'CONFLICT', `Mã lớp "${code}" đã tồn tại trong hệ thống.`);
  }

  let ownerTeacherId: string | null = principal.userId;
  if (principal.role === 'owner' && input.ownerTeacherId !== undefined) {
    ownerTeacherId = input.ownerTeacherId ? input.ownerTeacherId.trim() : null;
    if (ownerTeacherId) {
      const targetUser = await db
        .prepare(`SELECT id, system_role FROM app_users WHERE id = ?1 LIMIT 1`)
        .bind(ownerTeacherId)
        .first<{ id: string; system_role: string }>();
      if (!targetUser || (targetUser.system_role !== 'teacher' && targetUser.system_role !== 'owner')) {
        throw new ApiHttpError(
          400,
          'VALIDATION_ERROR',
          'Giảng viên phụ trách được chọn không tồn tại hoặc chưa có quyền giảng viên.',
        );
      }
    }
  }

  const nowIso = new Date().toISOString();
  const classId = `cls-${code.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomUUID().slice(0, 6)}`;

  await db.batch([
    db
      .prepare(
        `INSERT INTO classes (
           id, code, name, academic_year, description, owner_teacher_id, is_archived, created_at, updated_at
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?7)`,
      )
      .bind(classId, code, name, academicYear, description, ownerTeacherId, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'CLASS_CREATED',
      targetType: 'class',
      targetId: classId,
      metadata: { code, name, academicYear, ownerTeacherId },
      createdAt: nowIso,
    }),
  ]);

  return {
    id: classId,
    code,
    name,
    academicYear,
    description,
    ownerTeacherId,
    isArchived: false,
    createdAt: nowIso,
  };
}

export async function updateClassRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  classId: string,
  input: Partial<ClassInput>,
): Promise<ManagedClass> {
  const existing = await assertClassManagePermission(db, principal, classId);

  if (
    (input.code !== undefined && typeof input.code !== 'string') ||
    (input.name !== undefined && typeof input.name !== 'string') ||
    (input.academicYear !== undefined && typeof input.academicYear !== 'string') ||
    (input.description !== undefined && typeof input.description !== 'string') ||
    (input.ownerTeacherId !== undefined &&
      input.ownerTeacherId !== null &&
      typeof input.ownerTeacherId !== 'string')
  ) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Kiểu dữ liệu cập nhật lớp học không hợp lệ.');
  }

  const nextCode = input.code !== undefined ? input.code.trim().toUpperCase() : existing.code;
  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  const nextYear =
    input.academicYear !== undefined ? input.academicYear.trim() : existing.academic_year;
  const nextDesc =
    input.description !== undefined ? input.description.trim() : existing.description;

  if (!nextCode || !nextName || !nextYear) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Thông tin mã lớp, tên lớp và năm học không được rỗng.');
  }
  if (nextCode.length > 32 || nextName.length > 120 || nextYear.length > 32 || nextDesc.length > 1000) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Thông tin lớp học vượt quá độ dài cho phép.');
  }

  if (nextCode !== existing.code) {
    const codeCollision = await db
      .prepare(`SELECT id FROM classes WHERE upper(code) = ?1 AND id != ?2 LIMIT 1`)
      .bind(nextCode, classId)
      .first<{ id: string }>();
    if (codeCollision) {
      throw new ApiHttpError(409, 'CONFLICT', `Mã lớp "${nextCode}" đã tồn tại.`);
    }
  }

  let nextOwnerTeacherId = existing.owner_teacher_id;
  if (input.ownerTeacherId !== undefined) {
    if (principal.role !== 'owner') {
      throw new ApiHttpError(
        403,
        'FORBIDDEN',
        'Chỉ quản trị viên hệ thống (Owner) mới có quyền phân công lại giảng viên phụ trách lớp.',
      );
    }
    nextOwnerTeacherId = input.ownerTeacherId ? input.ownerTeacherId.trim() : null;
    if (nextOwnerTeacherId) {
      const staffRow = await db
        .prepare(`SELECT id, system_role FROM app_users WHERE id = ?1 LIMIT 1`)
        .bind(nextOwnerTeacherId)
        .first<{ id: string; system_role: string }>();
      if (!staffRow || (staffRow.system_role !== 'teacher' && staffRow.system_role !== 'owner')) {
        throw new ApiHttpError(
          400,
          'VALIDATION_ERROR',
          'Giảng viên phụ trách lớp phải là tài khoản teacher hoặc owner hợp lệ.',
        );
      }
    }
  }

  const nowIso = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `UPDATE classes
         SET code = ?2,
             name = ?3,
             academic_year = ?4,
             description = ?5,
             owner_teacher_id = ?6,
             updated_at = ?7
         WHERE id = ?1`,
      )
      .bind(classId, nextCode, nextName, nextYear, nextDesc, nextOwnerTeacherId, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'CLASS_UPDATED',
      targetType: 'class',
      targetId: classId,
      metadata: { code: nextCode, name: nextName, ownerTeacherId: nextOwnerTeacherId },
      createdAt: nowIso,
    }),
  ]);

  return {
    id: classId,
    code: nextCode,
    name: nextName,
    academicYear: nextYear,
    description: nextDesc,
    ownerTeacherId: nextOwnerTeacherId,
    isArchived: existing.is_archived === 1,
    createdAt: existing.created_at,
  };
}

export async function archiveClassRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  classId: string,
): Promise<ManagedClass> {
  const existing = await assertClassManagePermission(db, principal, classId);
  const nowIso = new Date().toISOString();

  await db.batch([
    db
      .prepare(`UPDATE classes SET is_archived = 1, updated_at = ?2 WHERE id = ?1`)
      .bind(classId, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'CLASS_ARCHIVED',
      targetType: 'class',
      targetId: classId,
      metadata: { code: existing.code },
      createdAt: nowIso,
    }),
  ]);

  return {
    id: existing.id,
    code: existing.code,
    name: existing.name,
    academicYear: existing.academic_year,
    description: existing.description,
    ownerTeacherId: existing.owner_teacher_id,
    isArchived: true,
    createdAt: existing.created_at,
  };
}

export async function listTeacherAccounts(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<TeacherAccountSummary[]> {
  assertOwnerOnly(principal);

  const usersRes = await db
    .prepare(
      `SELECT id, email, display_name, system_role, account_status
       FROM app_users
       WHERE system_role IN ('owner', 'teacher')
       ORDER BY system_role ASC, email ASC`,
    )
    .all<{
      id: string;
      email: string;
      display_name: string;
      system_role: UserRole;
      account_status: AccessStatus;
    }>();

  const classesRes = await db
    .prepare(`SELECT id, owner_teacher_id FROM classes WHERE is_archived = 0`)
    .all<{ id: string; owner_teacher_id: string | null }>();

  const classMap = new Map<string, string[]>();
  for (const cls of classesRes.results ?? []) {
    if (cls.owner_teacher_id) {
      const list = classMap.get(cls.owner_teacher_id) ?? [];
      list.push(cls.id);
      classMap.set(cls.owner_teacher_id, list);
    }
  }

  return (usersRes.results ?? []).map((u) => ({
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.system_role,
    accessStatus: u.account_status,
    assignedClassIds: classMap.get(u.id) ?? [],
  }));
}

export async function assignTeacherAccount(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: AssignTeacherInput,
): Promise<TeacherAccountSummary> {
  assertOwnerOnly(principal);

  const email = normalizeEmail(input.email ?? '');
  if (!isValidEmail(email)) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Địa chỉ email giảng viên không hợp lệ.');
  }

  if (email === principal.storedProfileEmail || email === principal.email) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Owner không thể tự hạ quyền hoặc thay đổi vai trò của chính mình.',
    );
  }

  const targetRole = input.role === 'student' ? 'student' : 'teacher';
  const displayName =
    input.displayName && input.displayName.trim().length > 0
      ? input.displayName.trim()
      : email.split('@')[0];
  const nowIso = new Date().toISOString();

  const existing = await db
    .prepare(
      `SELECT id, email, display_name, system_role, account_status
       FROM app_users
       WHERE email = ?1
       LIMIT 1`,
    )
    .bind(email)
    .first<{
      id: string;
      email: string;
      display_name: string;
      system_role: UserRole;
      account_status: AccessStatus;
    }>();

  if (existing?.system_role === 'owner') {
    throw new ApiHttpError(403, 'FORBIDDEN', 'Không thể thay đổi vai trò của tài khoản Owner.');
  }

  const userId = existing?.id ?? crypto.randomUUID();
  const nextStatus: AccessStatus =
    existing?.account_status === 'blocked' ? 'blocked' : 'active';

  const stmts: D1PreparedStatement[] = [];
  if (existing) {
    stmts.push(
      db
        .prepare(
          `UPDATE app_users
           SET system_role = ?2,
               account_status = ?3,
               display_name = ?4,
               updated_at = ?5
           WHERE id = ?1`,
        )
        .bind(
          userId,
          targetRole,
          nextStatus,
          input.displayName?.trim() || existing.display_name,
          nowIso,
        ),
    );
  } else {
    stmts.push(
      db
        .prepare(
          `INSERT INTO app_users (
             id, email, display_name, system_role, account_status, created_at, updated_at
           )
           VALUES (?1, ?2, ?3, ?4, 'active', ?5, ?5)`,
        )
        .bind(userId, email, displayName, targetRole, nowIso),
    );
  }

  if (Array.isArray(input.assignClassIds) && targetRole === 'teacher') {
    for (const classId of input.assignClassIds) {
      stmts.push(
        db
          .prepare(`UPDATE classes SET owner_teacher_id = ?2, updated_at = ?3 WHERE id = ?1`)
          .bind(classId, userId, nowIso),
      );
    }
  } else if (targetRole === 'student') {
    stmts.push(
      db
        .prepare(
          `UPDATE classes SET owner_teacher_id = NULL, updated_at = ?2 WHERE owner_teacher_id = ?1`,
        )
        .bind(userId, nowIso),
    );
  }

  stmts.push(
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: targetRole === 'teacher' ? 'TEACHER_ASSIGNED' : 'TEACHER_REVOKED',
      targetType: 'user',
      targetId: userId,
      metadata: {
        email,
        role: targetRole,
        assignClassIds: input.assignClassIds ?? [],
      },
      createdAt: nowIso,
    }),
  );

  await db.batch(stmts);

  const assignedClassesRes = await db
    .prepare(`SELECT id FROM classes WHERE owner_teacher_id = ?1 AND is_archived = 0`)
    .bind(userId)
    .all<{ id: string }>();

  return {
    id: userId,
    email,
    displayName: input.displayName?.trim() || existing?.display_name || displayName,
    role: targetRole,
    accessStatus: nextStatus,
    assignedClassIds: (assignedClassesRes.results ?? []).map((c) => c.id),
  };
}

export async function listAllowlistEntries(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  filters?: { classId?: string; status?: AccessStatus; search?: string },
): Promise<AllowlistEntry[]> {
  assertTeacherOrOwner(principal);

  const conditions: string[] = [];
  const binds: unknown[] = [];
  if (principal.role !== 'owner') {
    binds.push(principal.userId);
    conditions.push(`c.owner_teacher_id = ?${binds.length}`);
  }
  if (filters?.classId) {
    binds.push(filters.classId);
    conditions.push(`ea.class_id = ?${binds.length}`);
  }
  if (filters?.status) {
    binds.push(filters.status);
    conditions.push(`ea.status = ?${binds.length}`);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await db
    .prepare(
      `SELECT
         ea.id,
         ea.email,
         ea.last_name,
         ea.first_name,
         ea.display_name,
         ea.student_code,
         ea.class_id,
         ea.status,
         ea.created_at,
         ea.approved_at,
         u.email AS added_by_email,
         c.owner_teacher_id
       FROM email_allowlist ea
       INNER JOIN classes c ON c.id = ea.class_id
       LEFT JOIN app_users u ON u.id = ea.added_by_user_id
       ${whereClause}
       ORDER BY ea.created_at DESC`,
    )
    .bind(...binds)
    .all<{
      id: string;
      email: string;
      last_name: string | null;
      first_name: string | null;
      display_name: string;
      student_code: string | null;
      class_id: string;
      status: AccessStatus;
      created_at: string;
      approved_at: string | null;
      added_by_email: string | null;
      owner_teacher_id: string | null;
    }>();

  const searchLower = filters?.search?.trim().toLowerCase() ?? '';

  return (res.results ?? [])
    .filter((row) => {
      if (principal.role !== 'owner' && row.owner_teacher_id !== principal.userId) {
        return false;
      }
      if (searchLower) {
        const hay = `${row.email} ${row.display_name} ${row.last_name ?? ''} ${row.first_name ?? ''} ${row.student_code ?? ''}`.toLowerCase();
        if (!hay.includes(searchLower)) {
          return false;
        }
      }
      return true;
    })
    .map((row) => {
      const parts = resolveVietnameseNameParts({
        lastName: row.last_name,
        firstName: row.first_name,
        fullName: row.display_name,
      });
      return {
        id: row.id,
        email: row.email,
        ...(parts.lastName ? { lastName: parts.lastName } : {}),
        ...(parts.firstName ? { firstName: parts.firstName } : {}),
        displayName: parts.fullName || row.display_name,
        ...(row.student_code ? { studentCode: row.student_code } : {}),
        classId: row.class_id,
        role: 'student',
        status: row.status,
        createdAt: row.created_at,
        approvedAt: row.approved_at,
        approvedBy: row.added_by_email,
      };
    });
}

async function hasOtherActiveClassMembership(
  db: D1DatabaseLike,
  userId: string,
  excludedClassIds: string[],
): Promise<boolean> {
  const activeRows = await db
    .prepare(
      `SELECT cm.class_id
       FROM class_memberships cm
       INNER JOIN classes c ON c.id = cm.class_id
       WHERE cm.user_id = ?1
         AND cm.membership_status = 'active'
         AND c.is_archived = 0`,
    )
    .bind(userId)
    .all<{ class_id: string }>();

  const excluded = new Set(excludedClassIds);
  return (activeRows.results ?? []).some((r) => !excluded.has(r.class_id));
}

async function reconcileOldAllowlistMembership(
  db: D1DatabaseLike,
  params: {
    oldEmail: string;
    oldClassId: string;
    willActivateAnotherClassForSameUser: boolean;
    willBlockAccountDirectly: boolean;
    excludedClassIdsForActiveCheck: string[];
    nowIso: string;
  },
): Promise<D1PreparedStatement[]> {
  const userRow = await db
    .prepare(
      `SELECT id, account_status, block_scope, system_role
       FROM app_users
       WHERE email = ?1
       LIMIT 1`,
    )
    .bind(params.oldEmail)
    .first<{
      id: string;
      account_status: AccessStatus;
      block_scope: string | null;
      system_role: UserRole;
    }>();

  if (!userRow) {
    return [];
  }

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE class_memberships
         SET membership_status = 'suspended',
             updated_at = ?3
         WHERE user_id = ?1 AND class_id = ?2`,
      )
      .bind(userRow.id, params.oldClassId, params.nowIso),
  ];

  if (
    userRow.system_role === 'student' &&
    userRow.account_status !== 'blocked' &&
    !params.willActivateAnotherClassForSameUser &&
    !params.willBlockAccountDirectly
  ) {
    const stillHasActive = await hasOtherActiveClassMembership(
      db,
      userRow.id,
      params.excludedClassIdsForActiveCheck,
    );
    if (!stillHasActive) {
      stmts.push(
        db
          .prepare(
            `UPDATE app_users
             SET account_status = 'pending',
                 updated_at = ?2
             WHERE id = ?1
               AND system_role = 'student'
               AND account_status = 'active'
               AND NOT EXISTS (
                 SELECT 1
                 FROM class_memberships cm
                 INNER JOIN classes c ON c.id = cm.class_id
                 WHERE cm.user_id = app_users.id
                   AND cm.membership_status = 'active'
                   AND c.is_archived = 0
                   AND cm.class_id != ?3
               )`,
          )
          .bind(userRow.id, params.nowIso, params.oldClassId),
      );
    }
  }

  return stmts;
}

async function syncUserMembershipFromAllowlistChange(
  db: D1DatabaseLike,
  params: {
    email: string;
    classId: string;
    allowlistStatus: AccessStatus;
    lastName?: string;
    firstName?: string;
    displayName: string;
    studentCode?: string;
    actorUserId: string;
    nowIso: string;
    allowReactivateBlocked?: boolean;
    additionalExcludedClassIds?: string[];
  },
): Promise<D1PreparedStatement[]> {
  const userRow = await db
    .prepare(
      `SELECT id, account_status, block_scope, system_role
       FROM app_users
       WHERE email = ?1
       LIMIT 1`,
    )
    .bind(params.email)
    .first<{
      id: string;
      account_status: AccessStatus;
      block_scope: string | null;
      system_role: UserRole;
    }>();

  if (!userRow) {
    return [];
  }

  // Global blocks (block_scope === 'global' or legacy NULL when blocked) CANNOT be bypassed by allowlist actions
  const isGloballyBlocked =
    userRow.account_status === 'blocked' && userRow.block_scope !== 'allowlist';
  if (isGloballyBlocked) {
    return [];
  }

  if (userRow.account_status === 'blocked' && !params.allowReactivateBlocked) {
    return [];
  }

  const stmts: D1PreparedStatement[] = [];

  if (params.allowlistStatus === 'active') {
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
        .bind(crypto.randomUUID(), userRow.id, params.classId, params.nowIso, params.actorUserId),
    );
    const resolvedName = resolveVietnameseNameParts({
      lastName: params.lastName,
      firstName: params.firstName,
      fullName: params.displayName,
    });
    const trimmedDisplayName = (resolvedName.fullName || params.displayName || '').trim();
    const emailPrefix = params.email.split('@')[0]?.toLowerCase() ?? '';
    const hasAuthoritativeName =
      trimmedDisplayName.length > 0 && trimmedDisplayName.toLowerCase() !== emailPrefix;
    const trimmedStudentCode = (params.studentCode ?? '').trim();
    const canReactivateAllowlistBlock =
      userRow.account_status === 'blocked' &&
      userRow.block_scope === 'allowlist' &&
      params.allowReactivateBlocked;

    if (
      userRow.system_role === 'student' &&
      (userRow.account_status === 'pending' ||
        canReactivateAllowlistBlock ||
        hasAuthoritativeName ||
        trimmedStudentCode.length > 0)
    ) {
      stmts.push(
        db
          .prepare(
            `UPDATE app_users
             SET account_status = CASE
                   WHEN account_status = 'pending'
                     OR (account_status = 'blocked' AND block_scope = 'allowlist' AND ?5 = 1)
                   THEN 'active'
                   ELSE account_status
                 END,
                 block_scope = CASE
                   WHEN account_status = 'pending'
                     OR (account_status = 'blocked' AND block_scope = 'allowlist' AND ?5 = 1)
                   THEN NULL
                   ELSE block_scope
                 END,
                 last_name = CASE
                   WHEN ?6 = 1 THEN ?7
                   ELSE last_name
                 END,
                 first_name = CASE
                   WHEN ?6 = 1 THEN ?8
                   ELSE first_name
                 END,
                 display_name = CASE
                   WHEN ?6 = 1 THEN ?2
                   ELSE display_name
                 END,
                 student_code = COALESCE(NULLIF(?3, ''), student_code),
                 updated_at = ?4
             WHERE id = ?1
               AND system_role = 'student'
               AND NOT (account_status = 'blocked' AND block_scope = 'global')`,
          )
          .bind(
            userRow.id,
            trimmedDisplayName,
            trimmedStudentCode,
            params.nowIso,
            canReactivateAllowlistBlock ? 1 : 0,
            hasAuthoritativeName ? 1 : 0,
            resolvedName.lastName,
            resolvedName.firstName,
          ),
      );
    }
  } else if (params.allowlistStatus === 'pending') {
    stmts.push(
      db
        .prepare(
          `UPDATE class_memberships
           SET membership_status = 'suspended',
               updated_at = ?3
           WHERE user_id = ?1 AND class_id = ?2`,
        )
        .bind(userRow.id, params.classId, params.nowIso),
    );

    if (userRow.system_role === 'student' && userRow.account_status === 'active') {
      const otherActive = await hasOtherActiveClassMembership(db, userRow.id, [
        params.classId,
        ...(params.additionalExcludedClassIds ?? []),
      ]);
      if (!otherActive) {
        stmts.push(
          db
            .prepare(
              `UPDATE app_users
               SET account_status = 'pending',
                   updated_at = ?2
               WHERE id = ?1
                 AND system_role = 'student'
                 AND account_status = 'active'
                 AND NOT EXISTS (
                   SELECT 1
                   FROM class_memberships cm
                   INNER JOIN classes c ON c.id = cm.class_id
                   WHERE cm.user_id = app_users.id
                     AND cm.membership_status = 'active'
                     AND c.is_archived = 0
                     AND cm.class_id != ?3
                 )`,
            )
            .bind(userRow.id, params.nowIso, params.classId),
        );
      }
    }
  } else if (params.allowlistStatus === 'blocked') {
    // Suspend membership in this specific class
    stmts.push(
      db
        .prepare(
          `UPDATE class_memberships
           SET membership_status = 'suspended',
               updated_at = ?3
           WHERE user_id = ?1 AND class_id = ?2`,
        )
        .bind(userRow.id, params.classId, params.nowIso),
    );

    // If a student has no remaining active memberships in other classes, enforce allowlist-scoped block
    if (userRow.system_role === 'student') {
      const otherActive = await hasOtherActiveClassMembership(db, userRow.id, [
        params.classId,
        ...(params.additionalExcludedClassIds ?? []),
      ]);

      if (!otherActive) {
        stmts.push(
          db
            .prepare(
              `UPDATE app_users
               SET account_status = 'blocked',
                   block_scope = CASE
                     WHEN block_scope = 'global' THEN 'global'
                     ELSE 'allowlist'
                   END,
                   updated_at = ?2
               WHERE id = ?1
                 AND system_role = 'student'
                 AND NOT EXISTS (
                   SELECT 1
                   FROM class_memberships cm
                   INNER JOIN classes c ON c.id = cm.class_id
                   WHERE cm.user_id = app_users.id
                     AND cm.membership_status = 'active'
                     AND c.is_archived = 0
                     AND cm.class_id != ?3
                 )`,
            )
            .bind(userRow.id, params.nowIso, params.classId),
        );
      }
    }
  }

  return stmts;
}

export async function setUserGlobalBlockStatus(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  targetUserId: string,
  blocked: boolean,
): Promise<AppUser> {
  assertOwnerOnly(principal);
  if (targetUserId === principal.userId) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Owner không thể tự khóa tài khoản của chính mình.',
    );
  }

  const target = await db
    .prepare(
      `SELECT id, email, display_name, student_code, system_role, account_status, block_scope
       FROM app_users
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(targetUserId)
    .first<{
      id: string;
      email: string;
      display_name: string;
      student_code: string | null;
      system_role: UserRole;
      account_status: AccessStatus;
      block_scope: string | null;
    }>();

  if (!target) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
  }
  if (target.system_role === 'owner') {
    throw new ApiHttpError(403, 'FORBIDDEN', 'Không thể khóa tài khoản Owner.');
  }

  const nowIso = new Date().toISOString();
  if (blocked) {
    await db.batch([
      db
        .prepare(
          `UPDATE app_users
           SET account_status = 'blocked',
               block_scope = 'global',
               updated_at = ?2
           WHERE id = ?1`,
        )
        .bind(targetUserId, nowIso),
      buildAuditLogStatement(db, {
        actorUserId: principal.userId,
        actorEmail: principal.email,
        action: 'USER_GLOBALLY_BLOCKED',
        targetType: 'user',
        targetId: targetUserId,
        metadata: { email: target.email, blockScope: 'global' },
        createdAt: nowIso,
      }),
    ]);
  } else {
    await db.batch([
      db
        .prepare(
          `UPDATE app_users
           SET account_status = CASE
                 WHEN system_role IN ('owner', 'teacher')
                   OR EXISTS (
                     SELECT 1
                     FROM class_memberships cm
                     INNER JOIN classes c ON c.id = cm.class_id
                     WHERE cm.user_id = app_users.id
                       AND cm.membership_status = 'active'
                       AND c.is_archived = 0
                   )
                 THEN 'active'
                 ELSE 'pending'
               END,
               block_scope = NULL,
               updated_at = ?2
           WHERE id = ?1`,
        )
        .bind(targetUserId, nowIso),
      buildAuditLogStatement(db, {
        actorUserId: principal.userId,
        actorEmail: principal.email,
        action: 'USER_GLOBALLY_UNBLOCKED',
        targetType: 'user',
        targetId: targetUserId,
        metadata: { email: target.email },
        createdAt: nowIso,
      }),
    ]);
  }

  const [updatedUser, membershipsRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, email, display_name, student_code, system_role, account_status
         FROM app_users
         WHERE id = ?1
         LIMIT 1`,
      )
      .bind(targetUserId)
      .first<{
        id: string;
        email: string;
        display_name: string;
        student_code: string | null;
        system_role: UserRole;
        account_status: AccessStatus;
      }>(),
    db
      .prepare(
        `SELECT cm.class_id
         FROM class_memberships cm
         INNER JOIN classes c ON c.id = cm.class_id
         WHERE cm.user_id = ?1 AND cm.membership_status = 'active' AND c.is_archived = 0
         ORDER BY cm.joined_at ASC`,
      )
      .bind(targetUserId)
      .all<{ class_id: string }>(),
  ]);

  const row = updatedUser ?? target;
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    ...(row.student_code ? { studentCode: row.student_code } : {}),
    role: row.system_role,
    accessStatus: row.account_status,
    classIds: (membershipsRes.results ?? []).map((r) => r.class_id),
  };
}

export async function revokeUserSessions(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  targetUserId: string,
): Promise<{ ok: true; userId: string; minValidAuthTime: number }> {
  assertOwnerOnly(principal);
  if (targetUserId === principal.userId) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Owner không thể tự thu hồi phiên làm việc hiện tại của chính mình từ màn hình này.',
    );
  }

  const target = await db
    .prepare(
      `SELECT id, email, system_role, min_valid_auth_time
       FROM app_users
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(targetUserId)
    .first<{
      id: string;
      email: string;
      system_role: UserRole;
      min_valid_auth_time: number | null;
    }>();

  if (!target) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy tài khoản người dùng.');
  }
  if (target.system_role === 'owner') {
    throw new ApiHttpError(403, 'FORBIDDEN', 'Không thể thu hồi phiên của tài khoản Owner.');
  }

  const nowIso = new Date().toISOString();
  const minValidAuthTime = Math.max(
    Math.floor(Date.now() / 1000) + 1,
    (target.min_valid_auth_time ?? 0) + 1,
  );

  await db.batch([
    db
      .prepare(
        `UPDATE app_users
         SET min_valid_auth_time = ?2,
             updated_at = ?3
         WHERE id = ?1`,
      )
      .bind(targetUserId, minValidAuthTime, nowIso),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'USER_SESSIONS_REVOKED',
      targetType: 'user',
      targetId: targetUserId,
      metadata: {
        email: target.email,
        minValidAuthTime,
      },
      createdAt: nowIso,
    }),
  ]);

  return {
    ok: true,
    userId: targetUserId,
    minValidAuthTime,
  };
}

export async function addAllowlistEntryRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: AllowlistInput,
): Promise<AllowlistEntry> {
  await assertClassManagePermission(db, principal, input.classId);

  if (input.role && input.role !== 'student') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Không được phép cấp quyền Giảng viên hoặc Owner thông qua danh sách Accept List sinh viên.',
    );
  }

  const email = normalizeEmail(input.email ?? '');
  if (!isValidEmail(email)) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Địa chỉ email không hợp lệ.');
  }

  const existing = await db
    .prepare(`SELECT id FROM email_allowlist WHERE email = ?1 AND class_id = ?2 LIMIT 1`)
    .bind(email, input.classId)
    .first<{ id: string }>();

  if (existing) {
    throw new ApiHttpError(
      409,
      'CONFLICT',
      `Email "${email}" đã tồn tại trong Accept List của lớp này.`,
    );
  }

  const nameParts = resolveVietnameseNameParts({
    lastName: input.lastName,
    firstName: input.firstName,
    fullName: (input.displayName ?? '').trim() || email.split('@')[0],
  });
  const displayName = nameParts.fullName || email.split('@')[0];
  const studentCode = input.studentCode?.trim() || undefined;
  const status: AccessStatus =
    input.status === 'pending' || input.status === 'blocked' ? input.status : 'active';
  const nowIso = new Date().toISOString();
  const id = crypto.randomUUID();

  const membershipStmts = await syncUserMembershipFromAllowlistChange(db, {
    email,
    classId: input.classId,
    allowlistStatus: status,
    lastName: nameParts.lastName,
    firstName: nameParts.firstName,
    displayName,
    studentCode,
    actorUserId: principal.userId,
    nowIso,
    allowReactivateBlocked: status === 'active',
  });

  await db.batch([
    db
      .prepare(
        `INSERT INTO email_allowlist (
           id, email, last_name, first_name, display_name, student_code, class_id, status, created_at, updated_at, approved_at, added_by_user_id
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11)`,
      )
      .bind(
        id,
        email,
        nameParts.lastName,
        nameParts.firstName,
        displayName,
        studentCode ?? null,
        input.classId,
        status,
        nowIso,
        status === 'active' ? nowIso : null,
        principal.userId,
      ),
    ...membershipStmts,
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'ALLOWLIST_ADDED',
      targetType: 'allowlist',
      targetId: id,
      metadata: { email, classId: input.classId, status },
      createdAt: nowIso,
    }),
  ]);

  return {
    id,
    email,
    ...(nameParts.lastName ? { lastName: nameParts.lastName } : {}),
    ...(nameParts.firstName ? { firstName: nameParts.firstName } : {}),
    displayName,
    ...(studentCode ? { studentCode } : {}),
    classId: input.classId,
    role: 'student',
    status,
    createdAt: nowIso,
    approvedAt: status === 'active' ? nowIso : null,
    approvedBy: status === 'active' ? principal.email : null,
  };
}

export async function bulkAddAllowlistRecords(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  rawEmails: string[],
  classId: string,
): Promise<BulkAddAllowlistResult> {
  await assertClassManagePermission(db, principal, classId);

  if (!Array.isArray(rawEmails)) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Danh sách email phải là một mảng hợp lệ.');
  }

  const flattenedTokens = rawEmails
    .flatMap((item) => String(item ?? '').split(/[\n\r,;]+/))
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (flattenedTokens.length > MAX_BULK_ALLOWLIST_EMAILS) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      `Mỗi lần thêm hàng loạt chỉ hỗ trợ tối đa ${MAX_BULK_ALLOWLIST_EMAILS} email.`,
    );
  }

  const existingRes = await db
    .prepare(`SELECT email FROM email_allowlist WHERE class_id = ?1`)
    .bind(classId)
    .all<{ email: string }>();

  const existingForClass = (existingRes.results ?? []).map((r) => ({ email: r.email }));
  const parsed = parseBulkEmails(rawEmails.join('\n'), existingForClass);
  const nowIso = new Date().toISOString();

  const added: AllowlistEntry[] = [];
  const CHUNK_SIZE = 25;

  for (let offset = 0; offset < parsed.validEmails.length; offset += CHUNK_SIZE) {
    const slice = parsed.validEmails.slice(offset, offset + CHUNK_SIZE);
    const placeholders = slice.map((_, idx) => `?${idx + 1}`).join(', ');
    const existingUsersRes = await db
      .prepare(`SELECT email FROM app_users WHERE email IN (${placeholders})`)
      .bind(...slice)
      .all<{ email: string }>();
    const existingUserEmails = new Set(
      (existingUsersRes.results ?? []).map((row) => row.email),
    );
    const batchStmts: D1PreparedStatement[] = [];

    for (const email of slice) {
      const id = crypto.randomUUID();
      const displayName = email.split('@')[0];
      added.push({
        id,
        email,
        displayName,
        classId,
        role: 'student',
        status: 'active',
        createdAt: nowIso,
        approvedAt: nowIso,
        approvedBy: principal.email,
      });

      batchStmts.push(
        db
          .prepare(
            `INSERT INTO email_allowlist (
               id, email, display_name, student_code, class_id, status, created_at, updated_at, approved_at, added_by_user_id
             )
             VALUES (?1, ?2, ?3, NULL, ?4, 'active', ?5, ?5, ?5, ?6)
             ON CONFLICT (email, class_id) DO NOTHING`,
          )
          .bind(id, email, displayName, classId, nowIso, principal.userId),
      );

      if (existingUserEmails.has(email)) {
        const syncStmts = await syncUserMembershipFromAllowlistChange(db, {
          email,
          classId,
          allowlistStatus: 'active',
          displayName,
          actorUserId: principal.userId,
          nowIso,
          allowReactivateBlocked: true,
        });
        batchStmts.push(...syncStmts);
      }
    }

    if (batchStmts.length > 0) {
      await db.batch(batchStmts);
    }
  }

  if (added.length > 0) {
    await buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'ALLOWLIST_BULK_ADDED',
      targetType: 'allowlist',
      targetId: classId,
      metadata: {
        classId,
        addedCount: added.length,
        skippedDuplicatesCount:
          parsed.duplicateInInput.length + parsed.duplicateInAllowlist.length,
        invalidCount: parsed.invalidLines.length,
      },
      createdAt: nowIso,
    }).run();
  }

  return {
    added,
    skippedDuplicates: [...parsed.duplicateInInput, ...parsed.duplicateInAllowlist],
    invalidEmails: parsed.invalidLines,
  };
}

export async function updateAllowlistEntryRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  id: string,
  input: Partial<AllowlistInput>,
): Promise<AllowlistEntry> {
  assertTeacherOrOwner(principal);

  const current = await db
    .prepare(
      `SELECT
         ea.id,
         ea.email,
         ea.last_name,
         ea.first_name,
         ea.display_name,
         ea.student_code,
         ea.class_id,
         ea.status,
         ea.created_at,
         ea.approved_at,
         u.email AS added_by_email
       FROM email_allowlist ea
       LEFT JOIN app_users u ON u.id = ea.added_by_user_id
       WHERE ea.id = ?1
       LIMIT 1`,
    )
    .bind(id)
    .first<{
      id: string;
      email: string;
      last_name: string | null;
      first_name: string | null;
      display_name: string;
      student_code: string | null;
      class_id: string;
      status: AccessStatus;
      created_at: string;
      approved_at: string | null;
      added_by_email: string | null;
    }>();

  if (!current) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy dòng Accept List cần cập nhật.');
  }

  await assertClassManagePermission(db, principal, current.class_id);

  if (input.role !== undefined && input.role !== 'student') {
    throw new ApiHttpError(403, 'FORBIDDEN', 'Không được phép nâng quyền vai trò trong Accept List.');
  }

  const nextClassId = input.classId ?? current.class_id;
  if (nextClassId !== current.class_id) {
    await assertClassManagePermission(db, principal, nextClassId);
  }

  const nextEmail =
    input.email !== undefined ? normalizeEmail(input.email) : current.email;
  if (!isValidEmail(nextEmail)) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Địa chỉ email không hợp lệ.');
  }

  if (
    (nextEmail === principal.email || nextEmail === principal.storedProfileEmail) &&
    input.status &&
    input.status !== 'active'
  ) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Không thể tự khóa tài khoản đang đăng nhập của chính mình.',
    );
  }

  if (nextEmail !== current.email || nextClassId !== current.class_id) {
    const duplicate = await db
      .prepare(
        `SELECT id FROM email_allowlist WHERE email = ?1 AND class_id = ?2 AND id != ?3 LIMIT 1`,
      )
      .bind(nextEmail, nextClassId, id)
      .first<{ id: string }>();
    if (duplicate) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        `Email "${nextEmail}" đã tồn tại trong Accept List của lớp mục tiêu.`,
      );
    }
  }

  const hasNameUpdate =
    input.lastName !== undefined || input.firstName !== undefined || input.displayName !== undefined;
  const resolvedName = hasNameUpdate
    ? resolveVietnameseNameParts({
        lastName: input.lastName,
        firstName: input.firstName,
        fullName: input.displayName?.trim() || current.display_name,
      })
    : resolveVietnameseNameParts({
        lastName: current.last_name,
        firstName: current.first_name,
        fullName: current.display_name,
      });
  const nextDisplayName = resolvedName.fullName || current.display_name;
  const nextStudentCode =
    input.studentCode !== undefined
      ? input.studentCode.trim() || null
      : current.student_code;
  const nextStatus: AccessStatus = input.status ?? current.status;
  const nowIso = new Date().toISOString();
  const nextApprovedAt =
    nextStatus === 'active' ? current.approved_at ?? nowIso : current.approved_at;

  const emailChanged = nextEmail !== current.email;
  const classChanged = nextClassId !== current.class_id;

  const oldReconcileStmts =
    emailChanged || classChanged
      ? await reconcileOldAllowlistMembership(db, {
          oldEmail: current.email,
          oldClassId: current.class_id,
          willActivateAnotherClassForSameUser: !emailChanged && nextStatus === 'active',
          willBlockAccountDirectly: !emailChanged && nextStatus === 'blocked',
          excludedClassIdsForActiveCheck: [current.class_id, nextClassId],
          nowIso,
        })
      : [];

  const syncStmts = await syncUserMembershipFromAllowlistChange(db, {
    email: nextEmail,
    classId: nextClassId,
    allowlistStatus: nextStatus,
    lastName: resolvedName.lastName,
    firstName: resolvedName.firstName,
    displayName: nextDisplayName,
    studentCode: nextStudentCode ?? undefined,
    actorUserId: principal.userId,
    nowIso,
    allowReactivateBlocked:
      nextStatus === 'active' &&
      (current.status === 'blocked' || emailChanged || classChanged),
    additionalExcludedClassIds: classChanged && !emailChanged ? [current.class_id] : [],
  });

  const auditAction =
    nextStatus === 'blocked' && current.status !== 'blocked'
      ? 'ALLOWLIST_BLOCKED'
      : 'ALLOWLIST_UPDATED';

  await db.batch([
    db
      .prepare(
        `UPDATE email_allowlist
         SET email = ?2,
             last_name = ?3,
             first_name = ?4,
             display_name = ?5,
             student_code = ?6,
             class_id = ?7,
             status = ?8,
             approved_at = ?9,
             updated_at = ?10
         WHERE id = ?1`,
      )
      .bind(
        id,
        nextEmail,
        resolvedName.lastName,
        resolvedName.firstName,
        nextDisplayName,
        nextStudentCode,
        nextClassId,
        nextStatus,
        nextApprovedAt,
        nowIso,
      ),
    ...oldReconcileStmts,
    ...syncStmts,
    db
      .prepare(
        `UPDATE student_class_members
         SET last_name = ?3,
             first_name = ?4,
             full_name = ?5,
             student_code = COALESCE(NULLIF(?6, ''), student_code),
             status = ?7,
             updated_at = ?8
         WHERE email = ?2
           AND student_class_id IN (
             SELECT id FROM student_classes WHERE linked_class_id = ?1
           )`,
      )
      .bind(
        nextClassId,
        nextEmail,
        resolvedName.lastName,
        resolvedName.firstName,
        nextDisplayName,
        nextStudentCode ?? '',
        nextStatus,
        nowIso,
      ),
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: auditAction,
      targetType: 'allowlist',
      targetId: id,
      metadata: {
        previousEmail: current.email,
        email: nextEmail,
        previousClassId: current.class_id,
        classId: nextClassId,
        previousStatus: current.status,
        nextStatus,
      },
      createdAt: nowIso,
    }),
  ]);

  return {
    id,
    email: nextEmail,
    ...(resolvedName.lastName ? { lastName: resolvedName.lastName } : {}),
    ...(resolvedName.firstName ? { firstName: resolvedName.firstName } : {}),
    displayName: nextDisplayName,
    ...(nextStudentCode ? { studentCode: nextStudentCode } : {}),
    classId: nextClassId,
    role: 'student',
    status: nextStatus,
    createdAt: current.created_at,
    approvedAt: nextApprovedAt,
    approvedBy: current.added_by_email ?? principal.email,
  };
}

export async function removeAllowlistEntryRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  id: string,
): Promise<void> {
  assertTeacherOrOwner(principal);

  const current = await db
    .prepare(`SELECT id, email, class_id FROM email_allowlist WHERE id = ?1 LIMIT 1`)
    .bind(id)
    .first<{ id: string; email: string; class_id: string }>();

  if (!current) {
    return;
  }

  await assertClassManagePermission(db, principal, current.class_id);

  if (current.email === principal.email || current.email === principal.storedProfileEmail) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Không thể xóa email của tài khoản giảng viên đang đăng nhập.',
    );
  }

  const nowIso = new Date().toISOString();
  const reconcileStmts = await reconcileOldAllowlistMembership(db, {
    oldEmail: current.email,
    oldClassId: current.class_id,
    willActivateAnotherClassForSameUser: false,
    willBlockAccountDirectly: false,
    excludedClassIdsForActiveCheck: [current.class_id],
    nowIso,
  });

  await db.batch([
    db.prepare(`DELETE FROM email_allowlist WHERE id = ?1`).bind(id),
    ...reconcileStmts,
    buildAuditLogStatement(db, {
      actorUserId: principal.userId,
      actorEmail: principal.email,
      action: 'ALLOWLIST_REMOVED',
      targetType: 'allowlist',
      targetId: id,
      metadata: {
        email: current.email,
        classId: current.class_id,
        membershipSuspended: reconcileStmts.length > 0,
      },
      createdAt: nowIso,
    }),
  ]);
}

export async function createStudentAccessRequest(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: {
    lastName?: string;
    firstName?: string;
    displayName: string;
    studentCode?: string;
    requestedClassId: string;
    note?: string;
  },
): Promise<AccessRequest> {
  if (
    typeof input.displayName !== 'string' ||
    typeof input.requestedClassId !== 'string' ||
    (input.lastName !== undefined && typeof input.lastName !== 'string') ||
    (input.firstName !== undefined && typeof input.firstName !== 'string') ||
    (input.studentCode !== undefined && typeof input.studentCode !== 'string') ||
    (input.note !== undefined && typeof input.note !== 'string')
  ) {
    throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Dữ liệu yêu cầu cấp quyền không hợp lệ.');
  }
  const nameParts = resolveVietnameseNameParts({
    lastName: input.lastName,
    firstName: input.firstName,
    fullName: input.displayName,
  });
  const displayName = nameParts.fullName;
  if (displayName.length < 2 || displayName.length > 120) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Họ và tên phải từ 2 đến 120 ký tự.',
    );
  }
  if (input.studentCode && input.studentCode.trim().length > 32) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Mã sinh viên không được vượt quá 32 ký tự.',
    );
  }
  if (input.note && input.note.trim().length > 1000) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Ghi chú không được vượt quá 1000 ký tự.',
    );
  }

  const classRow = await db
    .prepare(`SELECT id, is_archived FROM classes WHERE id = ?1 LIMIT 1`)
    .bind(input.requestedClassId)
    .first<{ id: string; is_archived: number }>();

  if (!classRow || classRow.is_archived === 1) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Lớp học bạn yêu cầu không tồn tại hoặc đã đóng.');
  }

  // Check if blocked in allowlist OR linked student_class_members for that class
  const [allowEntry, rosterBlockedEntry] = await Promise.all([
    db
      .prepare(
        `SELECT status FROM email_allowlist WHERE email = ?1 AND class_id = ?2 LIMIT 1`,
      )
      .bind(principal.storedProfileEmail, input.requestedClassId)
      .first<{ status: AccessStatus }>(),
    db
      .prepare(
        `SELECT scm.status
         FROM student_class_members scm
         INNER JOIN student_classes sc ON sc.id = scm.student_class_id
         WHERE scm.email = ?1
           AND sc.linked_class_id = ?2
           AND scm.status = 'blocked'
         LIMIT 1`,
      )
      .bind(principal.storedProfileEmail, input.requestedClassId)
      .first<{ status: AccessStatus }>(),
  ]);

  if (allowEntry?.status === 'blocked' || rosterBlockedEntry?.status === 'blocked') {
    throw new ApiHttpError(
      403,
      'ACCOUNT_BLOCKED',
      'Email của bạn đang bị khóa quyền truy cập tại lớp học này.',
    );
  }

  const existingPending = await db
    .prepare(
      `SELECT id, created_at
       FROM access_requests
       WHERE user_id = ?1
         AND requested_class_id = ?2
         AND status = 'pending'
       LIMIT 1`,
    )
    .bind(principal.userId, input.requestedClassId)
    .first<{ id: string; created_at: string }>();

  const studentCode = input.studentCode?.trim() || undefined;
  const studentNote = input.note?.trim() || undefined;
  const nowIso = new Date().toISOString();

  if (existingPending) {
    await db.batch([
      db
        .prepare(
          `UPDATE access_requests
           SET last_name = ?2,
               first_name = ?3,
               display_name = ?4,
               student_code = ?5,
               student_note = ?6
           WHERE id = ?1 AND status = 'pending'`,
        )
        .bind(
          existingPending.id,
          nameParts.lastName,
          nameParts.firstName,
          displayName,
          studentCode ?? null,
          studentNote ?? null,
        ),
      db
        .prepare(
          `UPDATE app_users
           SET last_name = ?2,
               first_name = ?3,
               display_name = ?4,
               student_code = COALESCE(?5, student_code),
               updated_at = ?6
           WHERE id = ?1`,
        )
        .bind(
          principal.userId,
          nameParts.lastName,
          nameParts.firstName,
          displayName,
          studentCode ?? null,
          nowIso,
        ),
    ]);

    return {
      id: existingPending.id,
      email: principal.storedProfileEmail,
      ...(nameParts.lastName ? { lastName: nameParts.lastName } : {}),
      ...(nameParts.firstName ? { firstName: nameParts.firstName } : {}),
      displayName,
      ...(studentCode ? { studentCode } : {}),
      requestedClassId: input.requestedClassId,
      status: 'pending',
      createdAt: existingPending.created_at,
      reviewedAt: null,
      reviewedBy: null,
      ...(studentNote ? { note: studentNote } : {}),
    };
  }

  const reqId = crypto.randomUUID();
  await db.batch([
    db
      .prepare(
        `INSERT INTO access_requests (
           id, user_id, email, last_name, first_name, display_name, student_code, requested_class_id, status, student_note, created_at
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'pending', ?9, ?10)`,
      )
      .bind(
        reqId,
        principal.userId,
        principal.storedProfileEmail,
        nameParts.lastName,
        nameParts.firstName,
        displayName,
        studentCode ?? null,
        input.requestedClassId,
        studentNote ?? null,
        nowIso,
      ),
    db
      .prepare(
        `UPDATE app_users
         SET last_name = ?2,
             first_name = ?3,
             display_name = ?4,
             student_code = COALESCE(?5, student_code),
             updated_at = ?6
         WHERE id = ?1`,
      )
      .bind(
        principal.userId,
        nameParts.lastName,
        nameParts.firstName,
        displayName,
        studentCode ?? null,
        nowIso,
      ),
  ]);

  return {
    id: reqId,
    email: principal.storedProfileEmail,
    ...(nameParts.lastName ? { lastName: nameParts.lastName } : {}),
    ...(nameParts.firstName ? { firstName: nameParts.firstName } : {}),
    displayName,
    ...(studentCode ? { studentCode } : {}),
    requestedClassId: input.requestedClassId,
    status: 'pending',
    createdAt: nowIso,
    reviewedAt: null,
    reviewedBy: null,
    ...(studentNote ? { note: studentNote } : {}),
  };
}

export async function listMyAccessRequestRecords(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<AccessRequest[]> {
  const res = await db
    .prepare(
      `SELECT
         ar.id,
         ar.email,
         ar.last_name,
         ar.first_name,
         ar.display_name,
         ar.student_code,
         ar.requested_class_id,
         ar.status,
         ar.student_note,
         ar.review_note,
         ar.created_at,
         ar.reviewed_at,
         u.email AS reviewed_by_email
       FROM access_requests ar
       LEFT JOIN app_users u ON u.id = ar.reviewed_by_user_id
       WHERE ar.user_id = ?1
       ORDER BY ar.created_at DESC`,
    )
    .bind(principal.userId)
    .all<{
      id: string;
      email: string;
      last_name: string | null;
      first_name: string | null;
      display_name: string;
      student_code: string | null;
      requested_class_id: string;
      status: 'pending' | 'approved' | 'rejected';
      student_note: string | null;
      review_note: string | null;
      created_at: string;
      reviewed_at: string | null;
      reviewed_by_email: string | null;
    }>();

  return (res.results ?? []).map((row) => {
    const parts = resolveVietnameseNameParts({
      lastName: row.last_name,
      firstName: row.first_name,
      fullName: row.display_name,
    });
    return {
      id: row.id,
      email: row.email,
      ...(parts.lastName ? { lastName: parts.lastName } : {}),
      ...(parts.firstName ? { firstName: parts.firstName } : {}),
      displayName: parts.fullName || row.display_name,
      ...(row.student_code ? { studentCode: row.student_code } : {}),
      requestedClassId: row.requested_class_id,
      status: row.status,
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at,
      reviewedBy: row.reviewed_by_email,
      ...(row.student_note ? { note: row.student_note } : {}),
    };
  });
}

export async function listTeacherAccessRequestRecords(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  statusFilter?: 'pending' | 'approved' | 'rejected',
): Promise<AccessRequest[]> {
  assertTeacherOrOwner(principal);

  const allowedClassIds = await resolveTeacherAuthorizedClassIdsForRequests(
    db,
    principal,
    'read',
  );
  if (allowedClassIds && allowedClassIds.size === 0) {
    return [];
  }

  const conditions: string[] = [];
  const binds: unknown[] = [];
  if (allowedClassIds) {
    const classList = Array.from(allowedClassIds);
    const placeholders = classList.map((_, idx) => `?${binds.length + idx + 1}`).join(', ');
    binds.push(...classList);
    conditions.push(`ar.requested_class_id IN (${placeholders})`);
  }
  if (statusFilter) {
    binds.push(statusFilter);
    conditions.push(`ar.status = ?${binds.length}`);
  }
  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const res = await db
    .prepare(
      `SELECT
         ar.id,
         ar.email,
         ar.last_name,
         ar.first_name,
         ar.display_name,
         ar.student_code,
         ar.requested_class_id,
         ar.status,
         ar.student_note,
         ar.review_note,
         ar.created_at,
         ar.reviewed_at,
         u.email AS reviewed_by_email,
         c.owner_teacher_id
       FROM access_requests ar
       INNER JOIN classes c ON c.id = ar.requested_class_id
       LEFT JOIN app_users u ON u.id = ar.reviewed_by_user_id
       ${whereClause}
       ORDER BY ar.created_at DESC`,
    )
    .bind(...binds)
    .all<{
      id: string;
      email: string;
      last_name: string | null;
      first_name: string | null;
      display_name: string;
      student_code: string | null;
      requested_class_id: string;
      status: 'pending' | 'approved' | 'rejected';
      student_note: string | null;
      review_note: string | null;
      created_at: string;
      reviewed_at: string | null;
      reviewed_by_email: string | null;
      owner_teacher_id: string | null;
    }>();

  return (res.results ?? [])
    .filter((row) => allowedClassIds === null || allowedClassIds.has(row.requested_class_id))
    .map((row) => {
      const parts = resolveVietnameseNameParts({
        lastName: row.last_name,
        firstName: row.first_name,
        fullName: row.display_name,
      });
      return {
        id: row.id,
        email: row.email,
        ...(parts.lastName ? { lastName: parts.lastName } : {}),
        ...(parts.firstName ? { firstName: parts.firstName } : {}),
        displayName: parts.fullName || row.display_name,
        ...(row.student_code ? { studentCode: row.student_code } : {}),
        requestedClassId: row.requested_class_id,
        status: row.status,
        createdAt: row.created_at,
        reviewedAt: row.reviewed_at,
        reviewedBy: row.reviewed_by_email,
        ...(row.student_note ? { note: row.student_note } : {}),
      };
    });
}

async function loadExistingStudentCodeProfile(
  db: D1DatabaseLike,
  conflictRow: {
    member_id: string;
    student_class_id: string;
    student_class_name: string;
    student_code: string;
    full_name: string;
    email: string;
    member_status: AccessStatus;
    member_created_at: string;
  },
): Promise<ExistingStudentCodeProfile> {
  const [userRow, sectionsRes] = await Promise.all([
    db
      .prepare(
        `SELECT id, account_status, last_login_at, created_at
         FROM app_users
         WHERE lower(email) = lower(?1)
         LIMIT 1`,
      )
      .bind(conflictRow.email)
      .first<{
        id: string;
        account_status: AccessStatus;
        last_login_at: string | null;
        created_at: string;
      }>(),
    db
      .prepare(
        `SELECT
           cs.id AS section_id,
           cs.code AS section_code,
           cs.name AS section_name,
           c.title AS course_title,
           se.status AS enrollment_status
         FROM section_enrollments se
         INNER JOIN course_sections cs ON cs.id = se.section_id
         INNER JOIN courses c ON c.id = cs.course_id
         WHERE lower(se.email) = lower(?1)
         ORDER BY cs.code ASC`,
      )
      .bind(conflictRow.email)
      .all<{
        section_id: string;
        section_code: string;
        section_name: string;
        course_title: string;
        enrollment_status: AccessStatus;
      }>(),
  ]);

  const enrolledSections: ExistingStudentCodeSection[] = (sectionsRes.results ?? []).map(
    (row) => ({
      sectionId: row.section_id,
      sectionCode: row.section_code,
      sectionName: row.section_name,
      courseTitle: row.course_title,
      enrollmentStatus: row.enrollment_status,
    }),
  );

  let practiceAttemptsCount = 0;
  let examAttemptsCount = 0;
  let inProgressAttemptsCount = 0;
  let avgExamScorePercent: number | null = null;
  let lastActivityAt: string | null = null;
  let recentActivities: ExistingStudentCodeActivity[] = [];

  if (userRow?.id) {
    const [statsRow, recentRes] = await Promise.all([
      db
        .prepare(
          `SELECT
             SUM(CASE WHEN a.mode = 'practice' AND a.status = 'submitted' THEN 1 ELSE 0 END) AS practice_cnt,
             SUM(CASE WHEN a.mode = 'exam' AND a.status = 'submitted' THEN 1 ELSE 0 END) AS exam_cnt,
             SUM(CASE WHEN a.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_cnt,
             AVG(CASE WHEN a.mode = 'exam' AND a.status = 'submitted' THEN ar.score_percent ELSE NULL END) AS avg_exam_score,
             MAX(COALESCE(a.submitted_at, a.started_at)) AS last_activity_at
           FROM attempts a
           LEFT JOIN attempt_results ar ON ar.attempt_id = a.id
           WHERE a.user_id = ?1`,
        )
        .bind(userRow.id)
        .first<{
          practice_cnt: number | null;
          exam_cnt: number | null;
          in_progress_cnt: number | null;
          avg_exam_score: number | null;
          last_activity_at: string | null;
        }>(),
      db
        .prepare(
          `SELECT
             a.id AS attempt_id,
             a.mode,
             t.title AS topic_title,
             a.status,
             ar.score_percent,
             a.started_at,
             a.submitted_at
           FROM attempts a
           INNER JOIN topics t ON t.id = a.topic_id
           LEFT JOIN attempt_results ar ON ar.attempt_id = a.id
           WHERE a.user_id = ?1
           ORDER BY COALESCE(a.submitted_at, a.started_at) DESC
           LIMIT 3`,
        )
        .bind(userRow.id)
        .all<{
          attempt_id: string;
          mode: 'practice' | 'exam';
          topic_title: string;
          status: 'in_progress' | 'submitted';
          score_percent: number | null;
          started_at: string;
          submitted_at: string | null;
        }>(),
    ]);

    practiceAttemptsCount = Number(statsRow?.practice_cnt ?? 0);
    examAttemptsCount = Number(statsRow?.exam_cnt ?? 0);
    inProgressAttemptsCount = Number(statsRow?.in_progress_cnt ?? 0);
    if (
      statsRow?.avg_exam_score !== null &&
      statsRow?.avg_exam_score !== undefined &&
      Number.isFinite(Number(statsRow.avg_exam_score))
    ) {
      avgExamScorePercent = Math.round(Number(statsRow.avg_exam_score) * 10) / 10;
    }
    lastActivityAt = statsRow?.last_activity_at ?? null;

    recentActivities = (recentRes.results ?? []).map((row) => ({
      attemptId: row.attempt_id,
      mode: row.mode === 'exam' ? 'exam' : 'practice',
      topicTitle: row.topic_title,
      status: row.status,
      scorePercent:
        row.score_percent !== null && row.score_percent !== undefined
          ? Number(row.score_percent)
          : null,
      startedAt: row.started_at,
      submittedAt: row.submitted_at,
    }));
  }

  const hasLearningHistory =
    practiceAttemptsCount > 0 || examAttemptsCount > 0 || inProgressAttemptsCount > 0;

  return {
    memberId: conflictRow.member_id,
    studentClassId: conflictRow.student_class_id,
    studentClassName: conflictRow.student_class_name,
    studentCode: conflictRow.student_code,
    fullName: conflictRow.full_name,
    email: conflictRow.email,
    memberStatus: conflictRow.member_status,
    memberCreatedAt: conflictRow.member_created_at,
    userId: userRow?.id ?? null,
    accountStatus: userRow?.account_status ?? null,
    lastLoginAt: userRow?.last_login_at ?? null,
    accountCreatedAt: userRow?.created_at ?? null,
    enrolledSections,
    practiceAttemptsCount,
    examAttemptsCount,
    inProgressAttemptsCount,
    avgExamScorePercent,
    lastActivityAt,
    recentActivities,
    hasLearningHistory,
  };
}

export async function approveAccessRequestRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  requestId: string,
  overrideClassId?: string,
  reviewNote?: string,
  options?: ApproveAccessRequestOptions,
): Promise<AllowlistEntry> {
  assertTeacherOrOwner(principal);

  const reqRow = await db
    .prepare(
      `SELECT
         id,
         user_id,
         email,
         last_name,
         first_name,
         display_name,
         student_code,
         requested_class_id,
         status,
         created_at
       FROM access_requests
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(requestId)
    .first<{
      id: string;
      user_id: string;
      email: string;
      last_name: string | null;
      first_name: string | null;
      display_name: string;
      student_code: string | null;
      requested_class_id: string;
      status: 'pending' | 'approved' | 'rejected';
      created_at: string;
    }>();

  if (!reqRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy yêu cầu truy cập.');
  }

  // Must authorize BOTH the original requested class AND any override target class
  await assertClassManagePermission(db, principal, reqRow.requested_class_id);

  const targetClassId = overrideClassId?.trim() || reqRow.requested_class_id;
  if (targetClassId !== reqRow.requested_class_id) {
    await assertClassManagePermission(db, principal, targetClassId);
  }

  if (reqRow.status !== 'pending') {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu truy cập này đã được xử lý trước đó, không thể duyệt lại.',
    );
  }

  const targetUser = await db
    .prepare(`SELECT account_status, block_scope FROM app_users WHERE id = ?1 LIMIT 1`)
    .bind(reqRow.user_id)
    .first<{ account_status: AccessStatus; block_scope: string | null }>();

  if (targetUser?.account_status === 'blocked' && targetUser.block_scope !== 'allowlist') {
    throw new ApiHttpError(
      409,
      'CONFLICT',
      'Tài khoản sinh viên này đang bị khóa toàn cục (blocked), không thể phê duyệt yêu cầu.',
    );
  }

  const resolvedName = resolveVietnameseNameParts({
    lastName: reqRow.last_name,
    firstName: reqRow.first_name,
    fullName: reqRow.display_name,
  });
  const finalDisplayName = resolvedName.fullName || reqRow.display_name;
  const normalizedStudentCode = (reqRow.student_code ?? '').trim();

  // Check duplicate student_code with a different email in student_classes linked to targetClassId
  let conflictRow: {
    member_id: string;
    student_class_id: string;
    student_class_name: string;
    student_code: string;
    full_name: string;
    email: string;
    member_status: AccessStatus;
    member_created_at: string;
  } | null = null;

  if (normalizedStudentCode.length > 0) {
    conflictRow = await db
      .prepare(
        `SELECT
           scm.id AS member_id,
           scm.student_class_id,
           sc.name AS student_class_name,
           scm.student_code,
           scm.full_name,
           scm.email,
           scm.status AS member_status,
           scm.created_at AS member_created_at
         FROM student_class_members scm
         INNER JOIN student_classes sc ON sc.id = scm.student_class_id
         WHERE sc.linked_class_id = ?1
           AND lower(trim(scm.student_code)) = lower(?2)
           AND lower(trim(scm.email)) != lower(?3)
         LIMIT 1`,
      )
      .bind(targetClassId, normalizedStudentCode, reqRow.email)
      .first<{
        member_id: string;
        student_class_id: string;
        student_class_name: string;
        student_code: string;
        full_name: string;
        email: string;
        member_status: AccessStatus;
        member_created_at: string;
      }>();
  }

  const nowIso = new Date().toISOString();
  const allowlistId = crypto.randomUUID();
  const decisionNonce = crypto.randomUUID();

  if (conflictRow) {
    const existingProfile = await loadExistingStudentCodeProfile(db, conflictRow);

    if (options?.replaceEmailForCode !== true) {
      const conflictDetails: StudentCodeConflictDetails = {
        existingProfile,
        incomingRequest: {
          requestId: reqRow.id,
          email: reqRow.email,
          displayName: finalDisplayName,
          studentCode: normalizedStudentCode,
          requestedClassId: reqRow.requested_class_id,
          targetClassId,
          createdAt: reqRow.created_at,
        },
      };
      throw new ApiHttpError(
        409,
        'STUDENT_CODE_CONFLICT',
        `Mã sinh viên "${normalizedStudentCode}" đã tồn tại với email ${conflictRow.email}. Vui lòng đối chiếu hồ sơ cũ trước khi xác nhận thay thế.`,
        { details: conflictDetails },
      );
    }

    const replaceAuditMetadataJson = JSON.stringify({
      userId: reqRow.user_id,
      oldEmail: conflictRow.email,
      newEmail: reqRow.email,
      studentCode: normalizedStudentCode,
      studentClassId: conflictRow.student_class_id,
      requestedClassId: reqRow.requested_class_id,
      classId: targetClassId,
      transferred: targetClassId !== reqRow.requested_class_id,
      oldUserId: existingProfile.userId,
      oldHasLearningHistory: existingProfile.hasLearningHistory,
    });

    const replaceStmts: D1PreparedStatement[] = [
      // 1. Atomic single-winner claim on access_requests
      db
        .prepare(
          `UPDATE access_requests
           SET status = 'approved',
               requested_class_id = ?2,
               review_note = ?3,
               reviewed_by_user_id = ?4,
               reviewed_at = ?5,
               decision_nonce = ?6
           WHERE id = ?1
             AND status = 'pending'
           RETURNING id`,
        )
        .bind(
          requestId,
          targetClassId,
          reviewNote?.trim() ?? null,
          principal.userId,
          nowIso,
          decisionNonce,
        ),
      // 2. Remove any duplicate student_class_members row already holding the new email in the same student class
      db
        .prepare(
          `DELETE FROM student_class_members
           WHERE student_class_id = ?1
             AND lower(email) = lower(?2)
             AND id != ?3
             AND EXISTS (
               SELECT 1 FROM access_requests ar
               WHERE ar.id = ?4
                 AND ar.status = 'approved'
                 AND ar.decision_nonce = ?5
             )`,
        )
        .bind(
          conflictRow.student_class_id,
          reqRow.email,
          conflictRow.member_id,
          requestId,
          decisionNonce,
        ),
      // 3. Replace email & profile on the existing student_class_members row
      db
        .prepare(
          `UPDATE student_class_members
           SET email = ?2,
               last_name = ?3,
               first_name = ?4,
               full_name = ?5,
               status = 'active',
               updated_at = ?6
           WHERE id = ?1
             AND EXISTS (
               SELECT 1 FROM access_requests ar
               WHERE ar.id = ?7
                 AND ar.status = 'approved'
                 AND ar.decision_nonce = ?8
             )`,
        )
        .bind(
          conflictRow.member_id,
          reqRow.email,
          resolvedName.lastName,
          resolvedName.firstName,
          finalDisplayName,
          nowIso,
          requestId,
          decisionNonce,
        ),
      // 4. Deduplicate section_enrollments where new email is already enrolled in the same section
      db
        .prepare(
          `DELETE FROM section_enrollments
           WHERE lower(email) = lower(?1)
             AND section_id IN (
               SELECT section_id FROM section_enrollments WHERE lower(email) = lower(?2)
             )
             AND EXISTS (
               SELECT 1 FROM access_requests ar
               WHERE ar.id = ?3
                 AND ar.status = 'approved'
                 AND ar.decision_nonce = ?4
             )`,
        )
        .bind(conflictRow.email, reqRow.email, requestId, decisionNonce),
      // 5. Transfer remaining section_enrollments from old email to new email
      db
        .prepare(
          `UPDATE section_enrollments
           SET email = ?2,
               student_member_id = ?3,
               last_name = ?4,
               first_name = ?5,
               full_name = ?6,
               student_code = ?7,
               status = 'active',
               updated_at = ?8
           WHERE lower(email) = lower(?1)
             AND EXISTS (
               SELECT 1 FROM access_requests ar
               WHERE ar.id = ?9
                 AND ar.status = 'approved'
                 AND ar.decision_nonce = ?10
             )`,
        )
        .bind(
          conflictRow.email,
          reqRow.email,
          conflictRow.member_id,
          resolvedName.lastName,
          resolvedName.firstName,
          finalDisplayName,
          normalizedStudentCode,
          nowIso,
          requestId,
          decisionNonce,
        ),
      // 6. Block old email in email_allowlist for targetClassId
      db
        .prepare(
          `UPDATE email_allowlist
           SET status = 'blocked',
               updated_at = ?3
           WHERE lower(email) = lower(?1)
             AND class_id = ?2
             AND EXISTS (
               SELECT 1 FROM access_requests ar
               WHERE ar.id = ?4
                 AND ar.status = 'approved'
                 AND ar.decision_nonce = ?5
             )`,
        )
        .bind(conflictRow.email, targetClassId, nowIso, requestId, decisionNonce),
    ];

    // 7. Suspend old user's class_memberships (never touching attempts/attempt_results)
    if (existingProfile.userId) {
      replaceStmts.push(
        db
          .prepare(
            `UPDATE class_memberships
             SET membership_status = 'suspended',
                 updated_at = ?3
             WHERE user_id = ?1
               AND class_id = ?2
               AND EXISTS (
                 SELECT 1 FROM access_requests ar
                 WHERE ar.id = ?4
                   AND ar.status = 'approved'
                   AND ar.decision_nonce = ?5
               )`,
          )
          .bind(existingProfile.userId, targetClassId, nowIso, requestId, decisionNonce),
      );
    }

    // 8. Activate new user's class_memberships, email_allowlist, app_users, and write audit log
    replaceStmts.push(
      db
        .prepare(
          `INSERT INTO class_memberships (
             id, user_id, class_id, membership_role, membership_status, source, joined_at, updated_at, approved_by_user_id
           )
           SELECT ?1, ?2, ?3, 'student', 'active', 'request_approved', ?4, ?4, ?5
           FROM access_requests ar
           WHERE ar.id = ?6
             AND ar.status = 'approved'
             AND ar.decision_nonce = ?7
           ON CONFLICT (user_id, class_id) DO UPDATE SET
             membership_status = 'active',
             source = 'request_approved',
             updated_at = excluded.updated_at,
             approved_by_user_id = excluded.approved_by_user_id
           WHERE EXISTS (
             SELECT 1 FROM access_requests ar2
             WHERE ar2.id = ?6
               AND ar2.status = 'approved'
               AND ar2.decision_nonce = ?7
           )`,
        )
        .bind(
          crypto.randomUUID(),
          reqRow.user_id,
          targetClassId,
          nowIso,
          principal.userId,
          requestId,
          decisionNonce,
        ),
      db
        .prepare(
          `INSERT INTO email_allowlist (
             id, email, last_name, first_name, display_name, student_code, class_id, status, created_at, updated_at, approved_at, added_by_user_id
           )
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 'active', ?8, ?8, ?8, ?9
           FROM access_requests ar
           WHERE ar.id = ?10
             AND ar.status = 'approved'
             AND ar.decision_nonce = ?11
           ON CONFLICT (email, class_id) DO UPDATE SET
             last_name = excluded.last_name,
             first_name = excluded.first_name,
             display_name = excluded.display_name,
             student_code = COALESCE(excluded.student_code, email_allowlist.student_code),
             status = 'active',
             updated_at = excluded.updated_at,
             approved_at = excluded.approved_at,
             added_by_user_id = excluded.added_by_user_id
           WHERE EXISTS (
             SELECT 1 FROM access_requests ar2
             WHERE ar2.id = ?10
               AND ar2.status = 'approved'
               AND ar2.decision_nonce = ?11
           )`,
        )
        .bind(
          allowlistId,
          reqRow.email,
          resolvedName.lastName,
          resolvedName.firstName,
          finalDisplayName,
          normalizedStudentCode,
          targetClassId,
          nowIso,
          principal.userId,
          requestId,
          decisionNonce,
        ),
      db
        .prepare(
          `UPDATE app_users
           SET account_status = 'active',
               block_scope = NULL,
               last_name = ?2,
               first_name = ?3,
               display_name = ?4,
               student_code = COALESCE(?5, student_code),
               updated_at = ?6
           WHERE id = ?1
             AND (
               account_status = 'pending'
               OR (account_status = 'blocked' AND block_scope = 'allowlist')
             )
             AND EXISTS (
               SELECT 1 FROM access_requests ar
               WHERE ar.id = ?7
                 AND ar.status = 'approved'
                 AND ar.decision_nonce = ?8
             )`,
        )
        .bind(
          reqRow.user_id,
          resolvedName.lastName,
          resolvedName.firstName,
          finalDisplayName,
          normalizedStudentCode,
          nowIso,
          requestId,
          decisionNonce,
        ),
      db
        .prepare(
          `INSERT INTO audit_logs (
             id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at
           )
           SELECT ?1, ?2, ?3, 'ACCESS_REQUEST_APPROVED_CODE_REPLACED', 'access_request', ?4, ?5, ?6
           FROM access_requests ar
           WHERE ar.id = ?4
             AND ar.status = 'approved'
             AND ar.decision_nonce = ?7`,
        )
        .bind(
          crypto.randomUUID(),
          principal.userId,
          principal.email,
          requestId,
          replaceAuditMetadataJson,
          nowIso,
          decisionNonce,
        ),
    );

    const [replaceUpdateRes] = await db.batch(replaceStmts);
    if (!replaceUpdateRes.results || replaceUpdateRes.results.length === 0) {
      throw new ApiHttpError(
        409,
        'REQUEST_ALREADY_REVIEWED',
        'Yêu cầu truy cập này vừa được xử lý bởi một yêu cầu đồng thời khác.',
      );
    }

    const finalAllowRow = await db
      .prepare(
        `SELECT id, created_at, approved_at
         FROM email_allowlist
         WHERE email = ?1 AND class_id = ?2
         LIMIT 1`,
      )
      .bind(reqRow.email, targetClassId)
      .first<{ id: string; created_at: string; approved_at: string | null }>();

    return {
      id: finalAllowRow?.id ?? allowlistId,
      email: reqRow.email,
      ...(resolvedName.lastName ? { lastName: resolvedName.lastName } : {}),
      ...(resolvedName.firstName ? { firstName: resolvedName.firstName } : {}),
      displayName: finalDisplayName,
      studentCode: normalizedStudentCode,
      classId: targetClassId,
      role: 'student',
      status: 'active',
      createdAt: finalAllowRow?.created_at ?? reqRow.created_at,
      approvedAt: finalAllowRow?.approved_at ?? nowIso,
      approvedBy: principal.email,
    };
  }

  const fallbackRosterCode =
    normalizedStudentCode ||
    `SV-${reqRow.user_id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;

  const auditMetadataJson = JSON.stringify({
    userId: reqRow.user_id,
    email: reqRow.email,
    requestedClassId: reqRow.requested_class_id,
    classId: targetClassId,
    transferred: targetClassId !== reqRow.requested_class_id,
  });

  // Single-winner decision_nonce claim: EVERY dependent statement checks ar.decision_nonce
  const [updateReqRes] = await db.batch([
    db
      .prepare(
        `UPDATE access_requests
         SET status = 'approved',
             requested_class_id = ?2,
             review_note = ?3,
             reviewed_by_user_id = ?4,
             reviewed_at = ?5,
             decision_nonce = ?6
         WHERE id = ?1
           AND status = 'pending'
         RETURNING id`,
      )
      .bind(
        requestId,
        targetClassId,
        reviewNote?.trim() ?? null,
        principal.userId,
        nowIso,
        decisionNonce,
      ),
    db
      .prepare(
        `INSERT INTO class_memberships (
           id, user_id, class_id, membership_role, membership_status, source, joined_at, updated_at, approved_by_user_id
         )
         SELECT ?1, ?2, ?3, 'student', 'active', 'request_approved', ?4, ?4, ?5
         FROM access_requests ar
         WHERE ar.id = ?6
           AND ar.status = 'approved'
           AND ar.decision_nonce = ?7
         ON CONFLICT (user_id, class_id) DO UPDATE SET
           membership_status = 'active',
           source = 'request_approved',
           updated_at = excluded.updated_at,
           approved_by_user_id = excluded.approved_by_user_id
         WHERE EXISTS (
           SELECT 1 FROM access_requests ar2
           WHERE ar2.id = ?6
             AND ar2.status = 'approved'
             AND ar2.decision_nonce = ?7
         )`,
      )
      .bind(
        crypto.randomUUID(),
        reqRow.user_id,
        targetClassId,
        nowIso,
        principal.userId,
        requestId,
        decisionNonce,
      ),
    db
      .prepare(
        `INSERT INTO email_allowlist (
           id, email, last_name, first_name, display_name, student_code, class_id, status, created_at, updated_at, approved_at, added_by_user_id
         )
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 'active', ?8, ?8, ?8, ?9
         FROM access_requests ar
         WHERE ar.id = ?10
           AND ar.status = 'approved'
           AND ar.decision_nonce = ?11
         ON CONFLICT (email, class_id) DO UPDATE SET
           last_name = excluded.last_name,
           first_name = excluded.first_name,
           display_name = excluded.display_name,
           student_code = COALESCE(excluded.student_code, email_allowlist.student_code),
           status = 'active',
           updated_at = excluded.updated_at,
           approved_at = excluded.approved_at,
           added_by_user_id = excluded.added_by_user_id
         WHERE EXISTS (
           SELECT 1 FROM access_requests ar2
           WHERE ar2.id = ?10
             AND ar2.status = 'approved'
             AND ar2.decision_nonce = ?11
         )`,
      )
      .bind(
        allowlistId,
        reqRow.email,
        resolvedName.lastName,
        resolvedName.firstName,
        finalDisplayName,
        reqRow.student_code,
        targetClassId,
        nowIso,
        principal.userId,
        requestId,
        decisionNonce,
      ),
    db
      .prepare(
        `UPDATE app_users
         SET account_status = 'active',
             block_scope = NULL,
             last_name = ?2,
             first_name = ?3,
             display_name = ?4,
             student_code = COALESCE(?5, student_code),
             updated_at = ?6
         WHERE id = ?1
           AND (
             account_status = 'pending'
             OR (account_status = 'blocked' AND block_scope = 'allowlist')
           )
           AND EXISTS (
             SELECT 1 FROM access_requests ar
             WHERE ar.id = ?7
               AND ar.status = 'approved'
               AND ar.decision_nonce = ?8
           )`,
      )
      .bind(
        reqRow.user_id,
        resolvedName.lastName,
        resolvedName.firstName,
        finalDisplayName,
        reqRow.student_code,
        nowIso,
        requestId,
        decisionNonce,
      ),
    db
      .prepare(
        `INSERT INTO student_class_members (
           id, student_class_id, student_code, last_name, first_name, full_name, email, status, created_at, updated_at
         )
         SELECT ?1, sc.id, ?3, ?4, ?5, ?6, ?2, 'active', ?7, ?7
         FROM student_classes sc
         INNER JOIN access_requests ar ON ar.id = ?8
         WHERE sc.linked_class_id = ?9
           AND ar.status = 'approved'
           AND ar.decision_nonce = ?10
         ON CONFLICT (student_class_id, email) DO UPDATE SET
           student_code = CASE
             WHEN length(trim(?11)) > 0 THEN ?11
             ELSE student_class_members.student_code
           END,
           last_name = excluded.last_name,
           first_name = excluded.first_name,
           full_name = excluded.full_name,
           status = 'active',
           updated_at = excluded.updated_at
         WHERE EXISTS (
           SELECT 1 FROM access_requests ar2
           WHERE ar2.id = ?8
             AND ar2.status = 'approved'
             AND ar2.decision_nonce = ?10
         )`,
      )
      .bind(
        crypto.randomUUID(),
        reqRow.email,
        fallbackRosterCode,
        resolvedName.lastName,
        resolvedName.firstName,
        finalDisplayName,
        nowIso,
        requestId,
        targetClassId,
        decisionNonce,
        normalizedStudentCode,
      ),
    db
      .prepare(
        `INSERT INTO audit_logs (
           id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at
         )
         SELECT ?1, ?2, ?3, 'ACCESS_REQUEST_APPROVED', 'access_request', ?4, ?5, ?6
         FROM access_requests ar
         WHERE ar.id = ?4
           AND ar.status = 'approved'
           AND ar.decision_nonce = ?7`,
      )
      .bind(
        crypto.randomUUID(),
        principal.userId,
        principal.email,
        requestId,
        auditMetadataJson,
        nowIso,
        decisionNonce,
      ),
  ]);

  if (!updateReqRes.results || updateReqRes.results.length === 0) {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu truy cập này vừa được xử lý bởi một yêu cầu đồng thời khác.',
    );
  }

  const finalAllowRow = await db
    .prepare(
      `SELECT id, created_at, approved_at
       FROM email_allowlist
       WHERE email = ?1 AND class_id = ?2
       LIMIT 1`,
    )
    .bind(reqRow.email, targetClassId)
    .first<{ id: string; created_at: string; approved_at: string | null }>();

  return {
    id: finalAllowRow?.id ?? allowlistId,
    email: reqRow.email,
    ...(resolvedName.lastName ? { lastName: resolvedName.lastName } : {}),
    ...(resolvedName.firstName ? { firstName: resolvedName.firstName } : {}),
    displayName: finalDisplayName,
    ...(reqRow.student_code ? { studentCode: reqRow.student_code } : {}),
    classId: targetClassId,
    role: 'student',
    status: 'active',
    createdAt: finalAllowRow?.created_at ?? reqRow.created_at,
    approvedAt: finalAllowRow?.approved_at ?? nowIso,
    approvedBy: principal.email,
  };
}

export async function rejectAccessRequestRecord(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  requestId: string,
  reviewNote?: string,
): Promise<AccessRequest> {
  assertTeacherOrOwner(principal);

  const reqRow = await db
    .prepare(
      `SELECT
         id,
         user_id,
         email,
         last_name,
         first_name,
         display_name,
         student_code,
         requested_class_id,
         status,
         student_note,
         created_at
       FROM access_requests
       WHERE id = ?1
       LIMIT 1`,
    )
    .bind(requestId)
    .first<{
      id: string;
      user_id: string;
      email: string;
      last_name: string | null;
      first_name: string | null;
      display_name: string;
      student_code: string | null;
      requested_class_id: string;
      status: 'pending' | 'approved' | 'rejected';
      student_note: string | null;
      created_at: string;
    }>();

  if (!reqRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy yêu cầu truy cập.');
  }

  await assertClassManagePermission(db, principal, reqRow.requested_class_id);

  if (reqRow.status !== 'pending') {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu truy cập này đã được xử lý trước đó, không thể từ chối lại.',
    );
  }

  const nowIso = new Date().toISOString();
  const decisionNonce = crypto.randomUUID();
  const auditMetadataJson = JSON.stringify({
    userId: reqRow.user_id,
    email: reqRow.email,
    classId: reqRow.requested_class_id,
  });

  const [updateRes] = await db.batch([
    db
      .prepare(
        `UPDATE access_requests
         SET status = 'rejected',
             review_note = ?2,
             reviewed_by_user_id = ?3,
             reviewed_at = ?4,
             decision_nonce = ?5
         WHERE id = ?1
           AND status = 'pending'
         RETURNING id`,
      )
      .bind(requestId, reviewNote?.trim() ?? null, principal.userId, nowIso, decisionNonce),
    db
      .prepare(
        `INSERT INTO audit_logs (
           id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at
         )
         SELECT ?1, ?2, ?3, 'ACCESS_REQUEST_REJECTED', 'access_request', ?4, ?5, ?6
         FROM access_requests ar
         WHERE ar.id = ?4
           AND ar.status = 'rejected'
           AND ar.decision_nonce = ?7`,
      )
      .bind(
        crypto.randomUUID(),
        principal.userId,
        principal.email,
        requestId,
        auditMetadataJson,
        nowIso,
        decisionNonce,
      ),
  ]);

  if (!updateRes.results || updateRes.results.length === 0) {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu truy cập này vừa được xử lý bởi một thao tác đồng thời khác.',
    );
  }

  const parts = resolveVietnameseNameParts({
    lastName: reqRow.last_name,
    firstName: reqRow.first_name,
    fullName: reqRow.display_name,
  });

  return {
    id: reqRow.id,
    email: reqRow.email,
    ...(parts.lastName ? { lastName: parts.lastName } : {}),
    ...(parts.firstName ? { firstName: parts.firstName } : {}),
    displayName: parts.fullName || reqRow.display_name,
    ...(reqRow.student_code ? { studentCode: reqRow.student_code } : {}),
    requestedClassId: reqRow.requested_class_id,
    status: 'rejected',
    createdAt: reqRow.created_at,
    reviewedAt: nowIso,
    reviewedBy: principal.email,
    ...(reqRow.student_note ? { note: reqRow.student_note } : {}),
  };
}

// ============================================================================
// Owner Audit Log Viewer (ADR-002 AD-5)
// ============================================================================

const VALID_AUDIT_TARGET_TYPES = new Set<AuditLogTargetType>([
  'system',
  'user',
  'allowlist',
  'access_request',
  'class',
  'question',
]);

export async function listAuditLogRecords(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  params?: AuditLogQueryParams,
): Promise<AuditLogPageResponse> {
  assertOwnerOnly(principal);

  const page = Math.max(1, Math.floor(Number(params?.page ?? 1) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params?.pageSize ?? 20) || 20)));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const binds: unknown[] = [];

  const actionFilter = params?.action?.trim();
  if (actionFilter) {
    binds.push(`%${actionFilter.toLowerCase()}%`);
    conditions.push(`lower(action) LIKE ?${binds.length}`);
  }

  const actorEmailFilter = params?.actorEmail?.trim();
  if (actorEmailFilter) {
    binds.push(`%${actorEmailFilter.toLowerCase()}%`);
    conditions.push(`lower(actor_email) LIKE ?${binds.length}`);
  }

  if (params?.targetType && params.targetType !== 'all') {
    if (!VALID_AUDIT_TARGET_TYPES.has(params.targetType)) {
      throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Loại đối tượng nhật ký không hợp lệ.');
    }
    binds.push(params.targetType);
    conditions.push(`target_type = ?${binds.length}`);
  }

  const fromFilter = params?.from?.trim();
  if (fromFilter) {
    const parsedFrom = Date.parse(fromFilter);
    if (Number.isNaN(parsedFrom)) {
      throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Tham số thời gian "from" không hợp lệ.');
    }
    binds.push(new Date(parsedFrom).toISOString());
    conditions.push(`created_at >= ?${binds.length}`);
  }

  const toFilter = params?.to?.trim();
  if (toFilter) {
    const parsedTo = Date.parse(toFilter);
    if (Number.isNaN(parsedTo)) {
      throw new ApiHttpError(400, 'VALIDATION_ERROR', 'Tham số thời gian "to" không hợp lệ.');
    }
    binds.push(new Date(parsedTo).toISOString());
    conditions.push(`created_at <= ?${binds.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limitParam = `?${binds.length + 1}`;
  const offsetParam = `?${binds.length + 2}`;

  const [countRow, rowsRes] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM audit_logs ${whereClause}`)
      .bind(...binds)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT
           id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at
         FROM audit_logs
         ${whereClause}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limitParam} OFFSET ${offsetParam}`,
      )
      .bind(...binds, pageSize, offset)
      .all<{
        id: string;
        actor_user_id: string | null;
        actor_email: string;
        action: string;
        target_type: AuditLogTargetType;
        target_id: string;
        metadata_json: string | null;
        created_at: string;
      }>(),
  ]);

  const items: AuditLogRecord[] = (rowsRes.results ?? []).map((row) => {
    let metadata: Record<string, unknown> | null = null;
    if (row.metadata_json) {
      try {
        const parsed = JSON.parse(row.metadata_json);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          metadata = parsed as Record<string, unknown>;
        }
      } catch {
        metadata = null;
      }
    }
    return {
      id: row.id,
      actorUserId: row.actor_user_id,
      actorEmail: row.actor_email,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      metadata,
      createdAt: row.created_at,
    };
  });

  return {
    items,
    total: Number(countRow?.cnt ?? 0),
    page,
    pageSize,
  };
}

