import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import type {
  ProfileChangeRequest,
  StudentCodeConflictDetails,
} from '../../shared/types';
import type {
  TokenVerifier,
  VerifiedTokenIdentity,
} from '../../worker/auth/authSession';
import type { D1DatabaseLike } from '../../worker/auth/d1Types';
import { handleApiRequest, type WorkerEnv } from '../../worker/index';

const MIGRATION_PATHS = [
  '0001_auth_core.sql',
  '0002_business_schema.sql',
  '0003_phase_c0_hardening.sql',
  '0004_question_import_chunk_idempotency.sql',
  '0005_scope_external_code_per_topic.sql',
  '0006_academic_hierarchy_v2.sql',
  '0007_student_roster_import_sync.sql',
  '0008_section_teachers_and_analytics_indexes.sql',
  '0009_section_rbac_v2_and_question_flags.sql',
  '0010_student_profile_change_requests.sql',
  '0011_user_question_stats_and_flag_indexes.sql',
  '0012_user_question_bookmarks.sql',
].map((name) => path.resolve(process.cwd(), 'migrations', name));

async function applyMigrations(db: D1DatabaseLike): Promise<void> {
  for (const filePath of MIGRATION_PATHS) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const statements = unstable_splitSqlQuery(raw)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (statements.length > 0) {
      await db.batch(statements.map((sql) => db.prepare(sql)));
    }
  }
}

test('Wave S1: Migration 0010 readiness, duplicate student_code reconciliation, profile change requests, and discard practice attempts', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `wave-s1-${crypto.randomUUID()}` },
    }),
  );

  try {
    const db = (await mf.getD1Database('DB')) as unknown as D1DatabaseLike;
    await applyMigrations(db);

    const tokens = new Map<string, VerifiedTokenIdentity>();
    const verifier: TokenVerifier = {
      async verifyIdToken(token: string): Promise<VerifiedTokenIdentity> {
        const found = tokens.get(token);
        if (!found) throw new Error('Invalid token');
        return found;
      },
    };

    const env: WorkerEnv = {
      DB: db,
      FIREBASE_PROJECT_ID: 'tdyquiz-waves1-test',
      INITIAL_OWNER_EMAIL: 'owner@tdy.local',
    };

    const callApi = async (
      pathAndQuery: string,
      options?: { method?: string; token?: string; body?: unknown },
    ) => {
      const headers = new Headers();
      if (options?.token) headers.set('Authorization', `Bearer ${options.token}`);
      if (options?.body !== undefined) {
        headers.set('Content-Type', 'application/json');
      }
      const req = new Request(`https://quiz.tdy.io.vn${pathAndQuery}`, {
        method: options?.method ?? 'GET',
        headers,
        body:
          options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const res = await handleApiRequest(req, env, { tokenVerifier: verifier });
      return {
        status: res.status,
        json: (await res.json()) as Record<string, unknown>,
      };
    };

    // ------------------------------------------------------------------
    // 1. /api/ready checks schema0010 === true
    // ------------------------------------------------------------------
    const readyRes = await callApi('/api/ready');
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.json.ready, true);
    const checks = readyRes.json.checks as Record<string, unknown>;
    assert.equal(checks.schema0010, true);

    // ------------------------------------------------------------------
    // Setup actors, student classes, course, questions, LHP sections
    // ------------------------------------------------------------------
    const nowSec = Math.floor(Date.now() / 1000) - 30;
    const registerToken = (tok: string, uid: string, email: string) => {
      tokens.set(tok, {
        uid,
        email,
        emailVerified: true,
        authTime: nowSec,
      });
    };

    registerToken('tok-owner', 'uid-owner', 'owner@tdy.local');
    registerToken('tok-t1', 'uid-t1', 'gv1@tdy.local');
    registerToken('tok-t2', 'uid-t2', 'gv2@tdy.local');
    registerToken('tok-old-sv', 'uid-old-sv', 'sv.old@tdy.local');
    registerToken('tok-new-sv', 'uid-new-sv', 'sv.new@tdy.local');
    registerToken('tok-other-sv', 'uid-other-sv', 'sv.other@tdy.local');

    assert.equal(
      (
        await callApi('/api/auth/bootstrap-owner', {
          method: 'POST',
          token: 'tok-owner',
          body: { confirmBootstrap: true, displayName: 'Owner S1' },
        })
      ).status,
      200,
    );

    assert.equal(
      (
        await callApi('/api/owner/teachers', {
          method: 'POST',
          token: 'tok-owner',
          body: { email: 'gv1@tdy.local', displayName: 'Giảng viên 1' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/owner/teachers', {
          method: 'POST',
          token: 'tok-owner',
          body: { email: 'gv2@tdy.local', displayName: 'Giảng viên 2' },
        })
      ).status,
      200,
    );
    await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-t1',
      body: { displayName: 'Giảng viên 1' },
    });
    await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-t2',
      body: { displayName: 'Giảng viên 2' },
    });

    const teachersListRes = await callApi('/api/owner/teachers', {
      token: 'tok-owner',
    });
    const teachersList = teachersListRes.json.teachers as Array<{
      id: string;
      email: string;
    }>;
    const t1UserId = teachersList.find((t) => t.email === 'gv1@tdy.local')!.id;
    const t2UserId = teachersList.find((t) => t.email === 'gv2@tdy.local')!.id;

    // Create 2 Student Classes: DD25A (linked class A) & DD25B (linked class B)
    const scARes = await callApi('/api/teacher/student-classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'DD25A', name: 'Điều dưỡng 25A', declaredSize: 30 },
    });
    assert.equal(scARes.status, 201);
    const scA = scARes.json.studentClass as {
      id: string;
      linkedClassId: string;
    };

    const scBRes = await callApi('/api/teacher/student-classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'DD25B', name: 'Điều dưỡng 25B', declaredSize: 30 },
    });
    assert.equal(scBRes.status, 201);
    const scB = scBRes.json.studentClass as {
      id: string;
      linkedClassId: string;
    };

    // Add old student (SV2025001) + other student (SV2025002) to Class A
    const bulkRes = await callApi(
      `/api/teacher/student-classes/${scA.id}/members/bulk`,
      {
        method: 'POST',
        token: 'tok-owner',
        body: {
          rawText:
            'SV2025001, Nguyễn Văn Cũ, sv.old@tdy.local\nSV2025002, Trần Thị Khác, sv.other@tdy.local',
        },
      },
    );
    assert.equal(bulkRes.status, 200);

    // Create Course + B01 + 25 questions
    const courseRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'DTH', title: 'Dịch tễ học', description: 'Wave S1 test' },
    });
    assert.equal(courseRes.status, 201);
    const courseId = (courseRes.json.course as { id: string }).id;

    const lessonsRes = await callApi(`/api/teacher/courses/${courseId}/lessons`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { rawLines: 'B01 - Đại cương Dịch tễ' },
    });
    assert.equal(lessonsRes.status, 200);
    const b01TopicId = (
      lessonsRes.json.lessons as Array<{
        lessonCode: string;
        backingTopicId: string;
      }>
    )[0].backingTopicId;

    const questionsPayload = Array.from({ length: 24 }, (_, idx) => ({
      external_code: `WS1-B01-${String(idx + 1).padStart(3, '0')}`,
      question_text: `Câu hỏi Wave S1 số ${idx + 1}?`,
      option_a: 'Đáp án A đúng',
      option_b: 'Đáp án B',
      option_c: 'Đáp án C',
      option_d: 'Đáp án D',
      correct_option: 'A',
      explanation: 'Giải thích chuẩn A.',
      difficulty: idx % 3 === 0 ? 'easy' : idx % 3 === 1 ? 'medium' : 'hard',
      topic: 'B01',
    }));

    const importRes = await callApi('/api/teacher/questions/import/commit', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        format: 'json',
        courseId,
        content: JSON.stringify(questionsPayload),
      },
    });
    assert.equal(importRes.status, 201);

    // Create LHP1 enrolled from scA & assign T1 as lead; LHP2 enrolled from scB & assign T2 as lead
    const lhp1Res = await callApi('/api/teacher/sections', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'LHP-WS1-01',
        name: 'Dịch tễ Nhóm 1',
        courseId,
        declaredSize: 30,
      },
    });
    assert.equal(lhp1Res.status, 201);
    const lhp1Id = (lhp1Res.json.section as { id: string }).id;

    const lhp2Res = await callApi('/api/teacher/sections', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'LHP-WS1-02',
        name: 'Dịch tễ Nhóm 2',
        courseId,
        declaredSize: 30,
      },
    });
    assert.equal(lhp2Res.status, 201);
    const lhp2Id = (lhp2Res.json.section as { id: string }).id;

    await callApi(`/api/teacher/sections/${lhp1Id}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId: scA.id, mode: 'all' },
    });
    await callApi(`/api/owner/sections/${lhp1Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: {
        assignments: [{ teacherUserId: t1UserId, sectionRole: 'lead' }],
      },
    });
    await callApi(`/api/owner/sections/${lhp2Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: {
        assignments: [{ teacherUserId: t2UserId, sectionRole: 'lead' }],
      },
    });

    // Initialize old student & other student
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-old-sv',
          body: { displayName: 'Nguyễn Văn Cũ' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-other-sv',
          body: { displayName: 'Trần Thị Khác' },
        })
      ).status,
      200,
    );

    // Old student completes 1 practice attempt so they have real learning history & immutable attempt_results
    const oldStartRes = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-old-sv',
      body: {
        topicId: b01TopicId,
        config: { questionCount: 5, ratios: { easy: 40, medium: 40, hard: 20 } },
      },
    });
    assert.equal(oldStartRes.status, 201);
    const oldAttemptPayload = oldStartRes.json as {
      attempt: { id: string };
      questions: Array<{ id: string; options: Array<{ id: string }> }>;
    };
    const oldAttemptId = oldAttemptPayload.attempt.id;

    for (const q of oldAttemptPayload.questions) {
      const saveRes = await callApi(`/api/attempts/${oldAttemptId}/responses`, {
        method: 'PUT',
        token: 'tok-old-sv',
        body: {
          questionId: q.id,
          selectedOptionId: q.options[0].id,
          clientRevision: 1,
        },
      });
      assert.equal(saveRes.status, 200);
    }

    const oldSubmitRes = await callApi(`/api/attempts/${oldAttemptId}/submit`, {
      method: 'POST',
      token: 'tok-old-sv',
    });
    assert.equal(oldSubmitRes.status, 200);

    // Also start 1 in-progress practice attempt for old student
    const oldInProgressRes = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-old-sv',
      body: {
        topicId: b01TopicId,
        config: { questionCount: 5, ratios: { easy: 40, medium: 40, hard: 20 } },
        forceNew: true,
      },
    });
    assert.equal(oldInProgressRes.status, 201);

    // ------------------------------------------------------------------
    // 2. P0 Duplicate student_code on Access Request Approval
    // ------------------------------------------------------------------
    // New student initializes pending session first, then submits access request with same MSSV (lowercase to verify case-insensitive match)
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-new-sv',
          body: { displayName: 'Nguyễn Văn Mới' },
        })
      ).status,
      200,
    );

    const createReqRes = await callApi('/api/access-requests', {
      method: 'POST',
      token: 'tok-new-sv',
      body: {
        displayName: 'Nguyễn Văn Mới',
        studentCode: 'sv2025001',
        requestedClassId: scA.linkedClassId,
        note: 'Đổi sang email trường mới',
      },
    });
    assert.equal(createReqRes.status, 201);
    const accessRequestId = (createReqRes.json.request as { id: string }).id;

    // Approve without replaceEmailForCode -> 409 STUDENT_CODE_CONFLICT with full reconciliation details
    const conflictRes = await callApi(
      `/api/teacher/access-requests/${accessRequestId}/approve`,
      {
        method: 'POST',
        token: 'tok-owner',
        body: { classId: scA.linkedClassId },
      },
    );
    assert.equal(conflictRes.status, 409);
    const conflictErr = conflictRes.json.error as {
      code: string;
      details: StudentCodeConflictDetails;
    };
    assert.equal(conflictErr.code, 'STUDENT_CODE_CONFLICT');
    assert.equal(conflictErr.details.existingProfile.email, 'sv.old@tdy.local');
    assert.equal(conflictErr.details.existingProfile.studentCode, 'SV2025001');
    assert.equal(conflictErr.details.existingProfile.practiceAttemptsCount, 1);
    assert.equal(
      conflictErr.details.existingProfile.inProgressAttemptsCount,
      1,
    );
    assert.equal(conflictErr.details.existingProfile.hasLearningHistory, true);
    assert.equal(
      conflictErr.details.existingProfile.enrolledSections.length,
      1,
    );
    assert.equal(
      conflictErr.details.existingProfile.enrolledSections[0].sectionCode,
      'LHP-WS1-01',
    );
    assert.ok(conflictErr.details.existingProfile.recentActivities.length >= 1);
    assert.equal(
      conflictErr.details.incomingRequest.email,
      'sv.new@tdy.local',
    );

    // Re-approve WITH replaceEmailForCode: true -> 200 atomic reconciliation
    const replaceRes = await callApi(
      `/api/teacher/access-requests/${accessRequestId}/approve`,
      {
        method: 'POST',
        token: 'tok-owner',
        body: { classId: scA.linkedClassId, replaceEmailForCode: true },
      },
    );
    assert.equal(replaceRes.status, 200);

    // Verify DB invariants after replacement:
    // a) student_class_members now points to sv.new@tdy.local
    const updatedMember = await db
      .prepare(
        `SELECT email, full_name, student_code, status FROM student_class_members WHERE student_class_id = ? AND UPPER(TRIM(student_code)) = 'SV2025001'`,
      )
      .bind(scA.id)
      .first<{
        email: string;
        full_name: string;
        student_code: string;
        status: string;
      }>();
    assert.equal(updatedMember?.email, 'sv.new@tdy.local');
    assert.equal(updatedMember?.full_name, 'Nguyễn Văn Mới');
    assert.equal(updatedMember?.status, 'active');

    // b) section_enrollments transferred cleanly to sv.new@tdy.local (and old removed)
    const transferredEnroll = await db
      .prepare(
        `SELECT email, status FROM section_enrollments WHERE section_id = ? AND email IN ('sv.old@tdy.local', 'sv.new@tdy.local')`,
      )
      .bind(lhp1Id)
      .all<{ email: string; status: string }>();
    assert.equal(transferredEnroll.results.length, 1);
    assert.equal(transferredEnroll.results[0].email, 'sv.new@tdy.local');
    assert.equal(transferredEnroll.results[0].status, 'active');

    // c) Old email_allowlist is blocked & old class_memberships is suspended
    const oldAllow = await db
      .prepare(`SELECT status FROM email_allowlist WHERE email = 'sv.old@tdy.local'`)
      .first<{ status: string }>();
    assert.equal(oldAllow?.status, 'blocked');

    const oldMembership = await db
      .prepare(
        `SELECT cm.membership_status
         FROM class_memberships cm
         INNER JOIN app_users u ON u.id = cm.user_id
         WHERE u.email = 'sv.old@tdy.local' AND cm.class_id = ?`,
      )
      .bind(scA.linkedClassId)
      .first<{ membership_status: string }>();
    assert.equal(oldMembership?.membership_status, 'suspended');

    // d) Old attempt_results MUST remain completely intact
    const preservedResult = await db
      .prepare(`SELECT attempt_id, score_percent FROM attempt_results WHERE attempt_id = ?`)
      .bind(oldAttemptId)
      .first<{ attempt_id: string; score_percent: number }>();
    assert.equal(preservedResult?.attempt_id, oldAttemptId);
    assert.equal(typeof preservedResult?.score_percent, 'number');

    // e) Audit log recorded with valid target_type = 'access_request'
    const replaceAudit = await db
      .prepare(
        `SELECT action, target_type, metadata_json FROM audit_logs WHERE action = 'ACCESS_REQUEST_APPROVED_CODE_REPLACED' AND target_id = ?`,
      )
      .bind(accessRequestId)
      .first<{ action: string; target_type: string; metadata_json: string }>();
    assert.equal(replaceAudit?.target_type, 'access_request');
    const replaceMeta = JSON.parse(replaceAudit?.metadata_json ?? '{}') as Record<
      string,
      unknown
    >;
    assert.equal(replaceMeta.oldEmail, 'sv.old@tdy.local');
    assert.equal(replaceMeta.newEmail, 'sv.new@tdy.local');

    // Initialize newly approved student so they have an active app_users record
    const initNewSv = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-new-sv',
      body: { displayName: 'Nguyễn Văn Mới' },
    });
    assert.equal(initNewSv.status, 200);

    // ------------------------------------------------------------------
    // 3. Student Profile Change Requests & Teacher/Owner Approval
    // ------------------------------------------------------------------
    // Validation: rejecting unchanged payload
    const noChangeRes = await callApi('/api/student/profile-change-requests', {
      method: 'POST',
      token: 'tok-new-sv',
      body: { requestedFullName: 'Nguyễn Văn Mới', reason: 'Không đổi gì' },
    });
    assert.equal(noChangeRes.status, 400);

    // Student creates a pending request requesting a conflicting studentCode (SV2025002 belongs to sv.other)
    const pcrConflictCreate = await callApi(
      '/api/student/profile-change-requests',
      {
        method: 'POST',
        token: 'tok-new-sv',
        body: {
          requestedFullName: 'Nguyễn Văn Mới Đã Sửa',
          requestedStudentCode: 'SV2025002',
          reason: 'Thử nhập trùng MSSV',
        },
      },
    );
    assert.equal(pcrConflictCreate.status, 201);
    const pcr1 = pcrConflictCreate.json.request as ProfileChangeRequest;
    assert.equal(pcr1.status, 'pending');

    // Duplicate pending request blocked with 409
    const dupPendingRes = await callApi('/api/student/profile-change-requests', {
      method: 'POST',
      token: 'tok-new-sv',
      body: {
        requestedFullName: 'Tên khác nữa',
        reason: 'Gửi đè khi đang pending',
      },
    });
    assert.equal(dupPendingRes.status, 409);

    // Student lists own requests
    const myReqsRes = await callApi('/api/student/profile-change-requests/me', {
      token: 'tok-new-sv',
    });
    assert.equal(myReqsRes.status, 200);
    assert.equal(
      (myReqsRes.json.requests as ProfileChangeRequest[]).length,
      1,
    );

    // Out-of-scope teacher (T2, assigned only to LHP2) cannot see or approve sv.new's request
    const t2ListRes = await callApi('/api/teacher/profile-change-requests', {
      token: 'tok-t2',
    });
    assert.equal(t2ListRes.status, 200);
    assert.equal(
      (t2ListRes.json.requests as ProfileChangeRequest[]).length,
      0,
    );
    const t2ApproveForbidden = await callApi(
      `/api/teacher/profile-change-requests/${pcr1.id}/approve`,
      {
        method: 'POST',
        token: 'tok-t2',
        body: { reviewNote: 'T2 không có quyền' },
      },
    );
    assert.equal(t2ApproveForbidden.status, 403);

    // In-scope teacher (T1, lead on LHP1 where sv.new is enrolled) sees pcr1
    const t1ListRes = await callApi(
      '/api/teacher/profile-change-requests?status=pending',
      { token: 'tok-t1' },
    );
    assert.equal(t1ListRes.status, 200);
    assert.equal(
      (t1ListRes.json.requests as ProfileChangeRequest[]).some(
        (r) => r.id === pcr1.id,
      ),
      true,
    );

    // Approving pcr1 fails with 409 STUDENT_CODE_CONFLICT because SV2025002 belongs to sv.other@tdy.local
    const pcrApproveConflict = await callApi(
      `/api/teacher/profile-change-requests/${pcr1.id}/approve`,
      {
        method: 'POST',
        token: 'tok-t1',
        body: { reviewNote: 'Kiểm tra trùng mã' },
      },
    );
    assert.equal(pcrApproveConflict.status, 409);
    assert.equal(
      (pcrApproveConflict.json.error as { code: string }).code,
      'STUDENT_CODE_CONFLICT',
    );

    // T1 rejects pcr1 with reviewNote
    const pcrRejectRes = await callApi(
      `/api/teacher/profile-change-requests/${pcr1.id}/reject`,
      {
        method: 'POST',
        token: 'tok-t1',
        body: { reviewNote: 'MSSV SV2025002 bị trùng với sinh viên khác' },
      },
    );
    assert.equal(pcrRejectRes.status, 200);
    const rejectedPcr = pcrRejectRes.json.request as ProfileChangeRequest;
    assert.equal(rejectedPcr.status, 'rejected');
    assert.equal(
      rejectedPcr.reviewNote,
      'MSSV SV2025002 bị trùng với sinh viên khác',
    );

    // Now student submits a valid profile change request (new name + unique MSSV + switch class to DD25B)
    const pcr2Create = await callApi('/api/student/profile-change-requests', {
      method: 'POST',
      token: 'tok-new-sv',
      body: {
        requestedFullName: 'Nguyễn Văn Chuẩn',
        requestedStudentCode: 'SV2025099',
        requestedClassId: scB.linkedClassId,
        reason: 'Chuyển lớp sang DD25B và cập nhật MSSV chính thức',
      },
    });
    assert.equal(pcr2Create.status, 201);
    const pcr2 = pcr2Create.json.request as ProfileChangeRequest;

    // T1 approves pcr2 -> syncs app_users, email_allowlist, student_class_members, class_memberships
    const pcr2Approve = await callApi(
      `/api/teacher/profile-change-requests/${pcr2.id}/approve`,
      {
        method: 'POST',
        token: 'tok-t1',
        body: { reviewNote: 'Đã xác minh danh sách phòng đào tạo' },
      },
    );
    assert.equal(pcr2Approve.status, 200);
    assert.equal(
      (pcr2Approve.json.request as ProfileChangeRequest).status,
      'approved',
    );

    // Verify synced rows across tables
    const syncedUser = await db
      .prepare(
        `SELECT display_name, student_code FROM app_users WHERE email = 'sv.new@tdy.local'`,
      )
      .first<{ display_name: string; student_code: string }>();
    assert.equal(syncedUser?.display_name, 'Nguyễn Văn Chuẩn');
    assert.equal(syncedUser?.student_code, 'SV2025099');

    const syncedAllow = await db
      .prepare(
        `SELECT display_name, student_code, class_id FROM email_allowlist WHERE email = 'sv.new@tdy.local' AND status = 'active'`,
      )
      .first<{ display_name: string; student_code: string; class_id: string }>();
    assert.equal(syncedAllow?.display_name, 'Nguyễn Văn Chuẩn');
    assert.equal(syncedAllow?.student_code, 'SV2025099');
    assert.equal(syncedAllow?.class_id, scB.linkedClassId);

    const syncedMember = await db
      .prepare(
        `SELECT student_class_id, full_name, student_code FROM student_class_members WHERE email = 'sv.new@tdy.local' AND status = 'active'`,
      )
      .first<{
        student_class_id: string;
        full_name: string;
        student_code: string;
      }>();
    assert.equal(syncedMember?.student_class_id, scB.id);
    assert.equal(syncedMember?.full_name, 'Nguyễn Văn Chuẩn');
    assert.equal(syncedMember?.student_code, 'SV2025099');

    const oldClassMembershipAfterSwitch = await db
      .prepare(
        `SELECT cm.membership_status
         FROM class_memberships cm
         INNER JOIN app_users u ON u.id = cm.user_id
         WHERE u.email = 'sv.new@tdy.local' AND cm.class_id = ?`,
      )
      .bind(scA.linkedClassId)
      .first<{ membership_status: string }>();
    assert.equal(oldClassMembershipAfterSwitch?.membership_status, 'suspended');

    // Verify audit logs for PROFILE_CHANGE_REQUESTED, REJECTED, APPROVED all use target_type = 'user'
    const pcrAudits = await db
      .prepare(
        `SELECT action, target_type FROM audit_logs WHERE action IN ('PROFILE_CHANGE_REQUESTED', 'PROFILE_CHANGE_REJECTED', 'PROFILE_CHANGE_APPROVED')`,
      )
      .all<{ action: string; target_type: string }>();
    const auditActions = new Set(pcrAudits.results.map((r) => r.action));
    assert.equal(auditActions.has('PROFILE_CHANGE_REQUESTED'), true);
    assert.equal(auditActions.has('PROFILE_CHANGE_REJECTED'), true);
    assert.equal(auditActions.has('PROFILE_CHANGE_APPROVED'), true);
    for (const row of pcrAudits.results) {
      assert.equal(row.target_type, 'user');
    }

    // ------------------------------------------------------------------
    // 4. Discard In-Progress Practice Attempt
    // ------------------------------------------------------------------
    // Start a practice attempt as sv.new
    const pracStartRes = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-new-sv',
      body: {
        topicId: b01TopicId,
        config: { questionCount: 5, ratios: { easy: 40, medium: 40, hard: 20 } },
      },
    });
    assert.equal(pracStartRes.status, 201);
    const pracPayload = pracStartRes.json as {
      attempt: { id: string };
      questions: Array<{ id: string; options: Array<{ id: string }> }>;
    };
    const pracAttemptId = pracPayload.attempt.id;

    // Save 1 response
    await callApi(`/api/attempts/${pracAttemptId}/responses`, {
      method: 'PUT',
      token: 'tok-new-sv',
      body: {
        questionId: pracPayload.questions[0].id,
        selectedOptionId: pracPayload.questions[0].options[0].id,
        clientRevision: 1,
      },
    });

    // Another student cannot discard sv.new's attempt -> 403
    const otherDiscardForbidden = await callApi(
      `/api/attempts/${pracAttemptId}/discard`,
      {
        method: 'DELETE',
        token: 'tok-other-sv',
      },
    );
    assert.equal(otherDiscardForbidden.status, 403);

    // sv.new discards own in-progress practice attempt -> 200
    const discardOk = await callApi(`/api/attempts/${pracAttemptId}/discard`, {
      method: 'DELETE',
      token: 'tok-new-sv',
    });
    assert.equal(discardOk.status, 200);
    assert.equal(discardOk.json.discarded, true);
    assert.equal(discardOk.json.attemptId, pracAttemptId);

    // Verify cascade delete in attempts, attempt_items, attempt_responses
    const attAfter = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM attempts WHERE id = ?`)
      .bind(pracAttemptId)
      .first<{ cnt: number }>();
    const itemsAfter = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM attempt_items WHERE attempt_id = ?`)
      .bind(pracAttemptId)
      .first<{ cnt: number }>();
    const respAfter = await db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM attempt_responses WHERE attempt_id = ?`,
      )
      .bind(pracAttemptId)
      .first<{ cnt: number }>();
    assert.equal(Number(attAfter?.cnt ?? -1), 0);
    assert.equal(Number(itemsAfter?.cnt ?? -1), 0);
    assert.equal(Number(respAfter?.cnt ?? -1), 0);

    // Start & submit a practice attempt, then try to discard -> 409 ATTEMPT_NOT_IN_PROGRESS
    const subStartRes = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-new-sv',
      body: {
        topicId: b01TopicId,
        config: { questionCount: 5, ratios: { easy: 40, medium: 40, hard: 20 } },
      },
    });
    assert.equal(subStartRes.status, 201);
    const subAttemptId = (subStartRes.json.attempt as { id: string }).id;
    assert.equal(
      (
        await callApi(`/api/attempts/${subAttemptId}/submit`, {
          method: 'POST',
          token: 'tok-new-sv',
        })
      ).status,
      200,
    );

    const discardSubmittedRes = await callApi(
      `/api/attempts/${subAttemptId}/discard`,
      {
        method: 'DELETE',
        token: 'tok-new-sv',
      },
    );
    assert.equal(discardSubmittedRes.status, 409);
    assert.equal(
      (discardSubmittedRes.json.error as { code: string }).code,
      'ATTEMPT_NOT_IN_PROGRESS',
    );

    // Start a course exam attempt (mode = 'exam') and try to discard -> 409 ATTEMPT_NOT_IN_PROGRESS
    const examStartRes = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-new-sv',
      body: {
        courseId,
        questionCount: 20,
      },
    });
    assert.equal(examStartRes.status, 201);
    const examAttemptId = (examStartRes.json.attempt as { id: string }).id;

    const discardExamRes = await callApi(
      `/api/attempts/${examAttemptId}/discard`,
      {
        method: 'DELETE',
        token: 'tok-new-sv',
      },
    );
    assert.equal(discardExamRes.status, 409);
    assert.equal(
      (discardExamRes.json.error as { code: string }).code,
      'ATTEMPT_NOT_IN_PROGRESS',
    );
  } finally {
    await mf.dispose();
  }
});
