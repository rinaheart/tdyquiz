import type {
  CreateProfileChangeRequestInput,
  ProfileChangeRequest,
  ProfileChangeRequestStatus,
} from '../../shared/types';
import { ApiHttpError } from '../api/httpError';
import type { D1DatabaseLike, D1PreparedStatement } from '../auth/d1Types';
import type { VerifiedPrincipal } from '../middleware/authMiddleware';
import { resolveVietnameseNameParts } from '../utils/lessonParser';
import {
  assertTeacherOrOwner,
  buildAuditLogStatement,
  resolveTeacherAuthorizedClassIdsForRequests,
} from './businessRepositoryShared';

interface RawProfileChangeRow {
  id: string;
  user_id: string;
  user_email: string;
  current_full_name: string;
  current_student_code: string | null;
  current_class_id: string | null;
  current_class_code: string | null;
  current_class_name: string | null;
  requested_full_name: string | null;
  requested_student_code: string | null;
  requested_class_id: string | null;
  requested_class_code: string | null;
  requested_class_name: string | null;
  reason: string;
  status: ProfileChangeRequestStatus;
  review_note: string | null;
  reviewed_by_email: string | null;
  created_at: string;
  reviewed_at: string | null;
}

function mapProfileChangeRow(row: RawProfileChangeRow): ProfileChangeRequest {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: row.user_email,
    currentFullName: row.current_full_name,
    currentStudentCode: row.current_student_code,
    currentClassId: row.current_class_id,
    currentClassCode: row.current_class_code,
    currentClassName: row.current_class_name,
    requestedFullName: row.requested_full_name,
    requestedStudentCode: row.requested_student_code,
    requestedClassId: row.requested_class_id,
    requestedClassCode: row.requested_class_code,
    requestedClassName: row.requested_class_name,
    reason: row.reason,
    status: row.status,
    reviewNote: row.review_note,
    reviewedByEmail: row.reviewed_by_email,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  };
}

const SELECT_PROFILE_CHANGE_FIELDS = `
  SELECT
    pcr.id,
    pcr.user_id,
    u.email AS user_email,
    pcr.current_full_name,
    pcr.current_student_code,
    pcr.current_class_id,
    cc.code AS current_class_code,
    cc.name AS current_class_name,
    pcr.requested_full_name,
    pcr.requested_student_code,
    pcr.requested_class_id,
    rc.code AS requested_class_code,
    rc.name AS requested_class_name,
    pcr.reason,
    pcr.status,
    pcr.review_note,
    rev.email AS reviewed_by_email,
    pcr.created_at,
    pcr.reviewed_at
  FROM profile_change_requests pcr
  INNER JOIN app_users u ON u.id = pcr.user_id
  LEFT JOIN classes cc ON cc.id = pcr.current_class_id
  LEFT JOIN classes rc ON rc.id = pcr.requested_class_id
  LEFT JOIN app_users rev ON rev.id = pcr.reviewed_by_user_id
`;

async function resolveTeacherManageableStudentScope(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<{
  allowedClassIds: Set<string> | null;
  allowedStudentEmails: Set<string> | null;
}> {
  if (principal.role === 'owner') {
    return { allowedClassIds: null, allowedStudentEmails: null };
  }

  const nowIso = new Date().toISOString();
  const [allowedClassIds, sectionEmailsRes] = await Promise.all([
    resolveTeacherAuthorizedClassIdsForRequests(db, principal, 'manage'),
    db
      .prepare(
        `SELECT DISTINCT lower(se.email) AS email
         FROM section_enrollments se
         INNER JOIN section_teachers st ON st.section_id = se.section_id
         WHERE st.teacher_user_id = ?1
           AND st.section_role IN ('lead', 'assistant')
           AND (st.expires_at IS NULL OR st.expires_at > ?2)`,
      )
      .bind(principal.userId, nowIso)
      .all<{ email: string }>(),
  ]);

  const allowedStudentEmails = new Set<string>(
    (sectionEmailsRes.results ?? []).map((r) => r.email.toLowerCase()),
  );

  return {
    allowedClassIds: allowedClassIds ?? new Set<string>(),
    allowedStudentEmails,
  };
}

function isRequestInTeacherScope(
  row: {
    user_email: string;
    current_class_id: string | null;
    requested_class_id: string | null;
  },
  scope: {
    allowedClassIds: Set<string> | null;
    allowedStudentEmails: Set<string> | null;
  },
): boolean {
  if (scope.allowedClassIds === null) {
    return true;
  }
  if (row.current_class_id && scope.allowedClassIds.has(row.current_class_id)) {
    return true;
  }
  if (row.requested_class_id && scope.allowedClassIds.has(row.requested_class_id)) {
    return true;
  }
  if (scope.allowedStudentEmails?.has(row.user_email.toLowerCase())) {
    return true;
  }
  return false;
}

export async function listMyProfileChangeRequests(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
): Promise<ProfileChangeRequest[]> {
  const res = await db
    .prepare(
      `${SELECT_PROFILE_CHANGE_FIELDS}
       WHERE pcr.user_id = ?1
       ORDER BY pcr.created_at DESC`,
    )
    .bind(principal.userId)
    .all<RawProfileChangeRow>();

  return (res.results ?? []).map(mapProfileChangeRow);
}

export async function createProfileChangeRequest(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  input: CreateProfileChangeRequestInput,
): Promise<ProfileChangeRequest> {
  if (principal.role !== 'student') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Chỉ tài khoản sinh viên mới có thể gửi yêu cầu cập nhật thông tin cá nhân.',
    );
  }
  if (principal.accessStatus !== 'active') {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Tài khoản cần được kích hoạt trước khi gửi yêu cầu cập nhật thông tin cá nhân.',
    );
  }

  const [userRow, primaryMembership, existingPending] = await Promise.all([
    db
      .prepare(
        `SELECT id, email, display_name, student_code
         FROM app_users
         WHERE id = ?1
         LIMIT 1`,
      )
      .bind(principal.userId)
      .first<{
        id: string;
        email: string;
        display_name: string;
        student_code: string | null;
      }>(),
    db
      .prepare(
        `SELECT cm.class_id, c.code AS class_code, c.name AS class_name
         FROM class_memberships cm
         INNER JOIN classes c ON c.id = cm.class_id
         WHERE cm.user_id = ?1
           AND cm.membership_status = 'active'
           AND c.is_archived = 0
         ORDER BY cm.joined_at ASC
         LIMIT 1`,
      )
      .bind(principal.userId)
      .first<{ class_id: string; class_code: string; class_name: string }>(),
    db
      .prepare(
        `SELECT id FROM profile_change_requests
         WHERE user_id = ?1 AND status = 'pending'
         LIMIT 1`,
      )
      .bind(principal.userId)
      .first<{ id: string }>(),
  ]);

  if (!userRow) {
    throw new ApiHttpError(404, 'NOT_FOUND', 'Không tìm thấy thông tin tài khoản.');
  }

  if (existingPending) {
    throw new ApiHttpError(
      409,
      'CONFLICT',
      'Bạn đang có một yêu cầu cập nhật thông tin đang chờ duyệt. Vui lòng đợi giảng viên xử lý trước khi gửi yêu cầu mới.',
    );
  }

  const currentFullName = userRow.display_name.trim();
  const currentStudentCode = userRow.student_code?.trim() || null;
  const currentClassId = primaryMembership?.class_id ?? null;

  let requestedFullName: string | null = null;
  if (typeof input.requestedFullName === 'string') {
    const trimmed = input.requestedFullName.trim();
    if (trimmed.length > 0 && trimmed !== currentFullName) {
      if (trimmed.length < 2 || trimmed.length > 120) {
        throw new ApiHttpError(
          400,
          'VALIDATION_ERROR',
          'Họ và tên yêu cầu cập nhật phải từ 2 đến 120 ký tự.',
        );
      }
      requestedFullName = trimmed;
    }
  }

  let requestedStudentCode: string | null = null;
  if (typeof input.requestedStudentCode === 'string') {
    const trimmed = input.requestedStudentCode.trim();
    if (
      trimmed.length > 0 &&
      trimmed.toLowerCase() !== (currentStudentCode ?? '').toLowerCase()
    ) {
      if (trimmed.length > 32) {
        throw new ApiHttpError(
          400,
          'VALIDATION_ERROR',
          'Mã sinh viên không được vượt quá 32 ký tự.',
        );
      }
      requestedStudentCode = trimmed;
    }
  }

  let requestedClassId: string | null = null;
  let requestedClassMeta: { code: string; name: string } | null = null;
  if (typeof input.requestedClassId === 'string') {
    const trimmed = input.requestedClassId.trim();
    if (trimmed.length > 0 && trimmed !== currentClassId) {
      const targetClass = await db
        .prepare(
          `SELECT id, code, name, is_archived
           FROM classes
           WHERE id = ?1
           LIMIT 1`,
        )
        .bind(trimmed)
        .first<{ id: string; code: string; name: string; is_archived: number }>();

      if (!targetClass || targetClass.is_archived === 1) {
        throw new ApiHttpError(
          400,
          'VALIDATION_ERROR',
          'Lớp sinh hoạt được chọn không tồn tại hoặc đã lưu trữ.',
        );
      }
      requestedClassId = targetClass.id;
      requestedClassMeta = { code: targetClass.code, name: targetClass.name };
    }
  }

  if (!requestedFullName && !requestedStudentCode && !requestedClassId) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Vui lòng thay đổi ít nhất một thông tin (Họ tên, Mã sinh viên hoặc Lớp) khác với hồ sơ hiện tại.',
    );
  }

  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (reason.length > 300) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Lý do yêu cầu chỉnh sửa không được vượt quá 300 ký tự.',
    );
  }

  const requestId = `pcr-${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();

  try {
    await db.batch([
      db
        .prepare(
          `INSERT INTO profile_change_requests (
             id, user_id, current_full_name, current_student_code, current_class_id,
             requested_full_name, requested_student_code, requested_class_id,
             reason, status, created_at
           )
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'pending', ?10)`,
        )
        .bind(
          requestId,
          principal.userId,
          currentFullName,
          currentStudentCode,
          currentClassId,
          requestedFullName,
          requestedStudentCode,
          requestedClassId,
          reason,
          nowIso,
        ),
      buildAuditLogStatement(db, {
        actorUserId: principal.userId,
        actorEmail: principal.email,
        action: 'PROFILE_CHANGE_REQUESTED',
        targetType: 'user',
        targetId: principal.userId,
        metadata: {
          entityType: 'profile_change_request',
          requestId,
          requestedFullName,
          requestedStudentCode,
          requestedClassId,
        },
        createdAt: nowIso,
      }),
    ]);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (message.includes('UNIQUE') || message.includes('UQ_profile_change_requests_user_pending')) {
      throw new ApiHttpError(
        409,
        'CONFLICT',
        'Bạn đang có một yêu cầu cập nhật thông tin đang chờ duyệt.',
      );
    }
    throw err;
  }

  return {
    id: requestId,
    userId: principal.userId,
    userEmail: userRow.email,
    currentFullName,
    currentStudentCode,
    currentClassId,
    currentClassCode: primaryMembership?.class_code ?? null,
    currentClassName: primaryMembership?.class_name ?? null,
    requestedFullName,
    requestedStudentCode,
    requestedClassId,
    requestedClassCode: requestedClassMeta?.code ?? null,
    requestedClassName: requestedClassMeta?.name ?? null,
    reason,
    status: 'pending',
    reviewNote: null,
    reviewedByEmail: null,
    createdAt: nowIso,
    reviewedAt: null,
  };
}

export async function listTeacherProfileChangeRequests(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  statusFilter?: ProfileChangeRequestStatus,
): Promise<ProfileChangeRequest[]> {
  assertTeacherOrOwner(principal);

  const scope = await resolveTeacherManageableStudentScope(db, principal);

  const binds: unknown[] = [];
  const whereClause = statusFilter ? 'WHERE pcr.status = ?1' : '';
  if (statusFilter) {
    binds.push(statusFilter);
  }

  const res = await db
    .prepare(
      `${SELECT_PROFILE_CHANGE_FIELDS}
       ${whereClause}
       ORDER BY pcr.created_at DESC`,
    )
    .bind(...binds)
    .all<RawProfileChangeRow>();

  return (res.results ?? [])
    .filter((row) => isRequestInTeacherScope(row, scope))
    .map(mapProfileChangeRow);
}

export async function approveProfileChangeRequest(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  requestId: string,
  reviewNote?: string,
): Promise<ProfileChangeRequest> {
  assertTeacherOrOwner(principal);

  const reqRow = await db
    .prepare(
      `${SELECT_PROFILE_CHANGE_FIELDS}
       WHERE pcr.id = ?1
       LIMIT 1`,
    )
    .bind(requestId)
    .first<RawProfileChangeRow>();

  if (!reqRow) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy yêu cầu sửa thông tin sinh viên.',
    );
  }

  const scope = await resolveTeacherManageableStudentScope(db, principal);
  if (!isRequestInTeacherScope(reqRow, scope)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền phê duyệt yêu cầu chỉnh sửa thông tin của sinh viên ngoài phạm vi phụ trách.',
    );
  }

  if (reqRow.status !== 'pending') {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu sửa thông tin này đã được xử lý trước đó.',
    );
  }

  const nextFullName = reqRow.requested_full_name?.trim() || reqRow.current_full_name;
  const nextStudentCode = reqRow.requested_student_code?.trim() || reqRow.current_student_code;
  const nextClassId = reqRow.requested_class_id || reqRow.current_class_id;
  const classChanged =
    Boolean(reqRow.requested_class_id) && reqRow.requested_class_id !== reqRow.current_class_id;

  // Validate no duplicate student_code belongs to another email in the target class
  if (nextStudentCode && nextClassId) {
    const duplicateMember = await db
      .prepare(
        `SELECT scm.email, scm.full_name, sc.name AS student_class_name
         FROM student_class_members scm
         INNER JOIN student_classes sc ON sc.id = scm.student_class_id
         WHERE sc.linked_class_id = ?1
           AND lower(trim(scm.student_code)) = lower(?2)
           AND lower(trim(scm.email)) != lower(?3)
         LIMIT 1`,
      )
      .bind(nextClassId, nextStudentCode, reqRow.user_email)
      .first<{ email: string; full_name: string; student_class_name: string }>();

    if (duplicateMember) {
      throw new ApiHttpError(
        409,
        'STUDENT_CODE_CONFLICT',
        `Mã sinh viên "${nextStudentCode}" đã thuộc về sinh viên ${duplicateMember.full_name} (${duplicateMember.email}) trong lớp ${duplicateMember.student_class_name}.`,
        {
          details: {
            studentCode: nextStudentCode,
            existingEmail: duplicateMember.email,
            existingFullName: duplicateMember.full_name,
            studentClassName: duplicateMember.student_class_name,
          },
        },
      );
    }
  }

  const resolvedName = resolveVietnameseNameParts({ fullName: nextFullName });
  const finalFullName = resolvedName.fullName || nextFullName;
  const trimmedNote = reviewNote?.trim() || null;
  if (trimmedNote && trimmedNote.length > 300) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Ghi chú duyệt không được vượt quá 300 ký tự.',
    );
  }

  const nowIso = new Date().toISOString();
  const decisionNonce = crypto.randomUUID();
  const auditMetadataJson = JSON.stringify({
    entityType: 'profile_change_request',
    requestId,
    before: {
      fullName: reqRow.current_full_name,
      studentCode: reqRow.current_student_code,
      classId: reqRow.current_class_id,
    },
    after: {
      fullName: finalFullName,
      studentCode: nextStudentCode,
      classId: nextClassId,
    },
    reviewNote: trimmedNote,
  });

  const stmts: D1PreparedStatement[] = [
    // 1. Atomic single-winner claim on profile_change_requests
    db
      .prepare(
        `UPDATE profile_change_requests
         SET status = 'approved',
             review_note = ?2,
             reviewed_by_user_id = ?3,
             reviewed_at = ?4,
             decision_nonce = ?5
         WHERE id = ?1
           AND status = 'pending'
         RETURNING id`,
      )
      .bind(requestId, trimmedNote, principal.userId, nowIso, decisionNonce),
    // 2. Sync app_users
    db
      .prepare(
        `UPDATE app_users
         SET last_name = ?2,
             first_name = ?3,
             display_name = ?4,
             student_code = COALESCE(?5, student_code),
             updated_at = ?6
         WHERE id = ?1
           AND EXISTS (
             SELECT 1 FROM profile_change_requests pcr
             WHERE pcr.id = ?7
               AND pcr.status = 'approved'
               AND pcr.decision_nonce = ?8
           )`,
      )
      .bind(
        reqRow.user_id,
        resolvedName.lastName,
        resolvedName.firstName,
        finalFullName,
        nextStudentCode,
        nowIso,
        requestId,
        decisionNonce,
      ),
    // 3. Sync existing email_allowlist entries for this email
    db
      .prepare(
        `UPDATE email_allowlist
         SET last_name = ?2,
             first_name = ?3,
             display_name = ?4,
             student_code = COALESCE(?5, student_code),
             updated_at = ?6
         WHERE lower(email) = lower(?1)
           AND EXISTS (
             SELECT 1 FROM profile_change_requests pcr
             WHERE pcr.id = ?7
               AND pcr.status = 'approved'
               AND pcr.decision_nonce = ?8
           )`,
      )
      .bind(
        reqRow.user_email,
        resolvedName.lastName,
        resolvedName.firstName,
        finalFullName,
        nextStudentCode,
        nowIso,
        requestId,
        decisionNonce,
      ),
    // 4. Sync existing student_class_members rows for this email
    db
      .prepare(
        `UPDATE student_class_members
         SET last_name = ?2,
             first_name = ?3,
             full_name = ?4,
             student_code = CASE
               WHEN ?5 IS NOT NULL AND length(trim(?5)) > 0 THEN ?5
               ELSE student_code
             END,
             updated_at = ?6
         WHERE lower(email) = lower(?1)
           AND EXISTS (
             SELECT 1 FROM profile_change_requests pcr
             WHERE pcr.id = ?7
               AND pcr.status = 'approved'
               AND pcr.decision_nonce = ?8
           )`,
      )
      .bind(
        reqRow.user_email,
        resolvedName.lastName,
        resolvedName.firstName,
        finalFullName,
        nextStudentCode,
        nowIso,
        requestId,
        decisionNonce,
      ),
    // 5. Sync section_enrollments rows for this email
    db
      .prepare(
        `UPDATE section_enrollments
         SET last_name = ?2,
             first_name = ?3,
             full_name = ?4,
             student_code = CASE
               WHEN ?5 IS NOT NULL AND length(trim(?5)) > 0 THEN ?5
               ELSE student_code
             END,
             updated_at = ?6
         WHERE lower(email) = lower(?1)
           AND EXISTS (
             SELECT 1 FROM profile_change_requests pcr
             WHERE pcr.id = ?7
               AND pcr.status = 'approved'
               AND pcr.decision_nonce = ?8
           )`,
      )
      .bind(
        reqRow.user_email,
        resolvedName.lastName,
        resolvedName.firstName,
        finalFullName,
        nextStudentCode,
        nowIso,
        requestId,
        decisionNonce,
      ),
  ];

  // 6. If class changed: suspend old class membership & activate new class membership + allowlist + student_class_members
  if (classChanged && nextClassId) {
    if (reqRow.current_class_id) {
      stmts.push(
        db
          .prepare(
            `UPDATE class_memberships
             SET membership_status = 'suspended',
                 updated_at = ?3
             WHERE user_id = ?1
               AND class_id = ?2
               AND EXISTS (
                 SELECT 1 FROM profile_change_requests pcr
                 WHERE pcr.id = ?4
                   AND pcr.status = 'approved'
                   AND pcr.decision_nonce = ?5
               )`,
          )
          .bind(reqRow.user_id, reqRow.current_class_id, nowIso, requestId, decisionNonce),
        db
          .prepare(
            `UPDATE email_allowlist
             SET status = 'pending',
                 updated_at = ?3
             WHERE lower(email) = lower(?1)
               AND class_id = ?2
               AND EXISTS (
                 SELECT 1 FROM profile_change_requests pcr
                 WHERE pcr.id = ?4
                   AND pcr.status = 'approved'
                   AND pcr.decision_nonce = ?5
               )`,
          )
          .bind(reqRow.user_email, reqRow.current_class_id, nowIso, requestId, decisionNonce),
        db
          .prepare(
            `UPDATE student_class_members
             SET status = 'blocked',
                 updated_at = ?3
             WHERE lower(email) = lower(?1)
               AND student_class_id IN (
                 SELECT id FROM student_classes WHERE linked_class_id = ?2
               )
               AND EXISTS (
                 SELECT 1 FROM profile_change_requests pcr
                 WHERE pcr.id = ?4
                   AND pcr.status = 'approved'
                   AND pcr.decision_nonce = ?5
               )`,
          )
          .bind(reqRow.user_email, reqRow.current_class_id, nowIso, requestId, decisionNonce),
      );
    }

    const fallbackCode =
      nextStudentCode ||
      `SV-${reqRow.user_id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase()}`;

    stmts.push(
      db
        .prepare(
          `INSERT INTO class_memberships (
             id, user_id, class_id, membership_role, membership_status, source, joined_at, updated_at, approved_by_user_id
           )
           SELECT ?1, ?2, ?3, 'student', 'active', 'request_approved', ?4, ?4, ?5
           FROM profile_change_requests pcr
           WHERE pcr.id = ?6
             AND pcr.status = 'approved'
             AND pcr.decision_nonce = ?7
           ON CONFLICT (user_id, class_id) DO UPDATE SET
             membership_status = 'active',
             updated_at = excluded.updated_at,
             approved_by_user_id = excluded.approved_by_user_id
           WHERE EXISTS (
             SELECT 1 FROM profile_change_requests pcr2
             WHERE pcr2.id = ?6
               AND pcr2.status = 'approved'
               AND pcr2.decision_nonce = ?7
           )`,
        )
        .bind(
          crypto.randomUUID(),
          reqRow.user_id,
          nextClassId,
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
           FROM profile_change_requests pcr
           WHERE pcr.id = ?10
             AND pcr.status = 'approved'
             AND pcr.decision_nonce = ?11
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
             SELECT 1 FROM profile_change_requests pcr2
             WHERE pcr2.id = ?10
               AND pcr2.status = 'approved'
               AND pcr2.decision_nonce = ?11
           )`,
        )
        .bind(
          crypto.randomUUID(),
          reqRow.user_email,
          resolvedName.lastName,
          resolvedName.firstName,
          finalFullName,
          nextStudentCode,
          nextClassId,
          nowIso,
          principal.userId,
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
           INNER JOIN profile_change_requests pcr ON pcr.id = ?8
           WHERE sc.linked_class_id = ?9
             AND pcr.status = 'approved'
             AND pcr.decision_nonce = ?10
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
             SELECT 1 FROM profile_change_requests pcr2
             WHERE pcr2.id = ?8
               AND pcr2.status = 'approved'
               AND pcr2.decision_nonce = ?10
           )`,
        )
        .bind(
          crypto.randomUUID(),
          reqRow.user_email,
          fallbackCode,
          resolvedName.lastName,
          resolvedName.firstName,
          finalFullName,
          nowIso,
          requestId,
          nextClassId,
          decisionNonce,
          nextStudentCode ?? '',
        ),
    );
  }

  // 7. Audit log (target_type = 'user' per audit_logs CHECK constraint)
  stmts.push(
    db
      .prepare(
        `INSERT INTO audit_logs (
           id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at
         )
         SELECT ?1, ?2, ?3, 'PROFILE_CHANGE_APPROVED', 'user', ?4, ?5, ?6
         FROM profile_change_requests pcr
         WHERE pcr.id = ?7
           AND pcr.status = 'approved'
           AND pcr.decision_nonce = ?8`,
      )
      .bind(
        crypto.randomUUID(),
        principal.userId,
        principal.email,
        reqRow.user_id,
        auditMetadataJson,
        nowIso,
        requestId,
        decisionNonce,
      ),
  );

  const [claimRes] = await db.batch(stmts);
  if (!claimRes.results || claimRes.results.length === 0) {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu sửa thông tin này vừa được xử lý bởi một thao tác đồng thời khác.',
    );
  }

  return mapProfileChangeRow({
    ...reqRow,
    status: 'approved',
    review_note: trimmedNote,
    reviewed_by_email: principal.email,
    reviewed_at: nowIso,
  });
}

export async function rejectProfileChangeRequest(
  db: D1DatabaseLike,
  principal: VerifiedPrincipal,
  requestId: string,
  reviewNote?: string,
): Promise<ProfileChangeRequest> {
  assertTeacherOrOwner(principal);

  const reqRow = await db
    .prepare(
      `${SELECT_PROFILE_CHANGE_FIELDS}
       WHERE pcr.id = ?1
       LIMIT 1`,
    )
    .bind(requestId)
    .first<RawProfileChangeRow>();

  if (!reqRow) {
    throw new ApiHttpError(
      404,
      'NOT_FOUND',
      'Không tìm thấy yêu cầu sửa thông tin sinh viên.',
    );
  }

  const scope = await resolveTeacherManageableStudentScope(db, principal);
  if (!isRequestInTeacherScope(reqRow, scope)) {
    throw new ApiHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền từ chối yêu cầu chỉnh sửa thông tin của sinh viên ngoài phạm vi phụ trách.',
    );
  }

  if (reqRow.status !== 'pending') {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu sửa thông tin này đã được xử lý trước đó.',
    );
  }

  const trimmedNote = reviewNote?.trim() || null;
  if (trimmedNote && trimmedNote.length > 300) {
    throw new ApiHttpError(
      400,
      'VALIDATION_ERROR',
      'Lý do từ chối không được vượt quá 300 ký tự.',
    );
  }

  const nowIso = new Date().toISOString();
  const decisionNonce = crypto.randomUUID();
  const auditMetadataJson = JSON.stringify({
    entityType: 'profile_change_request',
    requestId,
    reviewNote: trimmedNote,
  });

  const [claimRes] = await db.batch([
    db
      .prepare(
        `UPDATE profile_change_requests
         SET status = 'rejected',
             review_note = ?2,
             reviewed_by_user_id = ?3,
             reviewed_at = ?4,
             decision_nonce = ?5
         WHERE id = ?1
           AND status = 'pending'
         RETURNING id`,
      )
      .bind(requestId, trimmedNote, principal.userId, nowIso, decisionNonce),
    db
      .prepare(
        `INSERT INTO audit_logs (
           id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at
         )
         SELECT ?1, ?2, ?3, 'PROFILE_CHANGE_REJECTED', 'user', ?4, ?5, ?6
         FROM profile_change_requests pcr
         WHERE pcr.id = ?7
           AND pcr.status = 'rejected'
           AND pcr.decision_nonce = ?8`,
      )
      .bind(
        crypto.randomUUID(),
        principal.userId,
        principal.email,
        reqRow.user_id,
        auditMetadataJson,
        nowIso,
        requestId,
        decisionNonce,
      ),
  ]);

  if (!claimRes.results || claimRes.results.length === 0) {
    throw new ApiHttpError(
      409,
      'REQUEST_ALREADY_REVIEWED',
      'Yêu cầu sửa thông tin này vừa được xử lý bởi một thao tác đồng thời khác.',
    );
  }

  return mapProfileChangeRow({
    ...reqRow,
    status: 'rejected',
    review_note: trimmedNote,
    reviewed_by_email: principal.email,
    reviewed_at: nowIso,
  });
}
