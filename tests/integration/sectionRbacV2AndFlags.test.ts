import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import type {
  AuditLogPageResponse,
  CourseBankPermissionAssignment,
  CourseSection,
  ManagedQuestion,
  QuestionFlagPageResponse,
  QuestionFlagRecord,
} from '../../shared/types';
import type { D1DatabaseLike } from '../../worker/auth/d1Types';
import type {
  TokenVerifier,
  VerifiedTokenIdentity,
} from '../../worker/auth/authSession';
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

test('ADR-002 RBAC v2 (strict section_teachers, viewer read-only, expiry, course_bank_permissions, question_flags, owner audit-logs)', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `rbac-v2-flags-${crypto.randomUUID()}` },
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
      FIREBASE_PROJECT_ID: 'tdyquiz-rbac-v2-test',
      INITIAL_OWNER_EMAIL: 'owner@tdy.local',
    };

    const callApi = async (
      pathAndQuery: string,
      options?: { method?: string; token?: string; body?: unknown },
    ) => {
      const headers = new Headers();
      if (options?.token) headers.set('Authorization', `Bearer ${options.token}`);
      if (options?.body !== undefined) headers.set('Content-Type', 'application/json');
      const req = new Request(`https://quiz.tdy.io.vn${pathAndQuery}`, {
        method: options?.method ?? 'GET',
        headers,
        body:
          options?.body !== undefined
            ? JSON.stringify(options.body)
            : undefined,
      });
      const res = await handleApiRequest(req, env, { tokenVerifier: verifier });
      return {
        status: res.status,
        json: (await res.json()) as Record<string, unknown>,
      };
    };

    const nowSec = Math.floor(Date.now() / 1000) - 30;
    const registerToken = (token: string, uid: string, email: string) => {
      tokens.set(token, { uid, email, emailVerified: true, authTime: nowSec });
    };

    registerToken('tok-owner', 'uid-owner', 'owner@tdy.local');
    registerToken('tok-unassigned', 'uid-t-unassigned', 'unassigned@tdy.local');
    registerToken('tok-viewer', 'uid-t-viewer', 'viewer@tdy.local');
    registerToken('tok-expired', 'uid-t-expired', 'expired@tdy.local');
    registerToken('tok-section-only', 'uid-t-seconly', 'seconly@tdy.local');
    registerToken('tok-contrib', 'uid-t-contrib', 'contrib@tdy.local');
    registerToken('tok-reviewer', 'uid-t-reviewer', 'reviewer@tdy.local');
    registerToken('tok-sv1', 'uid-sv1', 'sv1@tdy.local');

    // Bootstrap owner
    assert.equal(
      (
        await callApi('/api/auth/bootstrap-owner', {
          method: 'POST',
          token: 'tok-owner',
          body: { confirmBootstrap: true, displayName: 'Owner' },
        })
      ).status,
      200,
    );

    // Create 6 teacher accounts
    const teacherSpecs = [
      { tok: 'tok-unassigned', email: 'unassigned@tdy.local', name: 'GV Chưa gán' },
      { tok: 'tok-viewer', email: 'viewer@tdy.local', name: 'GV Viewer' },
      { tok: 'tok-expired', email: 'expired@tdy.local', name: 'GV Hết hạn' },
      { tok: 'tok-section-only', email: 'seconly@tdy.local', name: 'GV Chỉ dạy LHP' },
      { tok: 'tok-contrib', email: 'contrib@tdy.local', name: 'GV Contributor' },
      { tok: 'tok-reviewer', email: 'reviewer@tdy.local', name: 'GV Reviewer' },
    ];
    for (const spec of teacherSpecs) {
      assert.equal(
        (
          await callApi('/api/owner/teachers', {
            method: 'POST',
            token: 'tok-owner',
            body: { email: spec.email, displayName: spec.name },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await callApi('/api/auth/initialize', {
            method: 'POST',
            token: spec.tok,
            body: { displayName: spec.name },
          })
        ).status,
        200,
      );
    }

    const teachersRes = await callApi('/api/owner/teachers', { token: 'tok-owner' });
    const teachersList = teachersRes.json.teachers as Array<{
      id: string;
      email: string;
    }>;
    const teacherId = (email: string) => {
      const found = teachersList.find((t) => t.email === email);
      assert.ok(found, `Missing teacher ${email}`);
      return found.id;
    };

    // Setup Student Class + Student sv1
    const scRes = await callApi('/api/teacher/student-classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'Y25A', name: 'Y khoa 25A', declaredSize: 30 },
    });
    assert.equal(scRes.status, 201);
    const studentClassId = (scRes.json.studentClass as { id: string }).id;
    const linkedClassId = (
      scRes.json.studentClass as { linkedClassId?: string | null }
    ).linkedClassId;
    assert.ok(linkedClassId);

    // Explicitly set legacy classes.owner_teacher_id to unassigned teacher
    // to prove AD-4 eliminates legacy fallback!
    await db
      .prepare(`UPDATE classes SET owner_teacher_id = ?1 WHERE id = ?2`)
      .bind(teacherId('unassigned@tdy.local'), linkedClassId)
      .run();

    await callApi(`/api/teacher/student-classes/${studentClassId}/members/bulk`, {
      method: 'POST',
      token: 'tok-owner',
      body: { rawText: 'SV01, Nguyễn Văn Một, sv1@tdy.local' },
    });

    // Setup Course + 2 lessons (B01, B02)
    const courseRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'SINHLY',
        title: 'Sinh lý học',
        plannedLessonCount: 2,
      },
    });
    assert.equal(courseRes.status, 201);
    const courseId = (courseRes.json.course as { id: string }).id;
    const lessonsRes = await callApi(`/api/teacher/courses/${courseId}/lessons`, {
      method: 'PUT',
      token: 'tok-owner',
      body: {
        rawLines: 'B01 - Sinh lý màng\nB02 - Sinh lý hô hấp',
      },
    });
    assert.equal(lessonsRes.status, 200);
    const lessons = lessonsRes.json.lessons as Array<{
      id: string;
      lessonCode: string;
      backingTopicId: string;
    }>;
    const b01TopicId = lessons[0].backingTopicId;
    const b02TopicId = lessons[1].backingTopicId;

    // Create 1 published + 1 draft question by Owner
    const pubQRes = await callApi('/api/teacher/questions', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        topicId: b01TopicId,
        difficulty: 'easy',
        stem: 'Câu hỏi đã xuất bản (Owner)?',
        options: [
          { id: 'A', text: 'Đáp án A' },
          { id: 'B', text: 'Đáp án B' },
          { id: 'C', text: 'Đáp án C' },
          { id: 'D', text: 'Đáp án D' },
        ],
        correctOptionId: 'A',
        explanation: 'Giải thích câu published.',
        status: 'published',
        externalCode: 'SL-PUB-01',
      },
    });
    assert.equal(pubQRes.status, 201);
    const publishedQuestionId = (pubQRes.json.question as ManagedQuestion).id;

    const draftQRes = await callApi('/api/teacher/questions', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        topicId: b01TopicId,
        difficulty: 'medium',
        stem: 'Câu hỏi bản nháp (Owner)?',
        options: [
          { id: 'A', text: 'A' },
          { id: 'B', text: 'B' },
          { id: 'C', text: 'C' },
          { id: 'D', text: 'D' },
        ],
        correctOptionId: 'B',
        explanation: 'Giải thích câu draft.',
        status: 'draft',
        externalCode: 'SL-DRAFT-01',
      },
    });
    assert.equal(draftQRes.status, 201);
    const ownerDraftQuestionId = (draftQRes.json.question as ManagedQuestion).id;

    // Create Section & enroll sv1
    const secRes = await callApi('/api/teacher/sections', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'SL-Y25A',
        name: 'Sinh lý Y25A',
        courseId,
        declaredSize: 30,
      },
    });
    assert.equal(secRes.status, 201);
    const sectionId = (secRes.json.section as CourseSection).id;

    // Also set course_sections.created_by to unassigned teacher to prove AD-4 ignores created_by fallback
    await db
      .prepare(`UPDATE course_sections SET created_by = ?1 WHERE id = ?2`)
      .bind(teacherId('unassigned@tdy.local'), sectionId)
      .run();

    const enrollRes = await callApi(
      `/api/teacher/sections/${sectionId}/enroll-from-class`,
      {
        method: 'POST',
        token: 'tok-owner',
        body: { studentClassId, mode: 'all' },
      },
    );
    assert.equal(enrollRes.status, 200);
    const enrollmentId = (
      (enrollRes.json.enrolled as Array<{ id: string }>)[0]
    ).id;

    // Initialize student sv1
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-sv1',
          body: { displayName: 'Nguyễn Văn Một' },
        })
      ).status,
      200,
    );

    // Assign section_teachers:
    // - viewer -> sectionRole: 'viewer'
    // - expired -> sectionRole: 'lead', expiresAt in the past
    // - section-only -> sectionRole: 'lead' (no course_bank_permissions)
    const pastIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const assignSecRes = await callApi(
      `/api/owner/sections/${sectionId}/teachers`,
      {
        method: 'PUT',
        token: 'tok-owner',
        body: {
          assignments: [
            {
              teacherUserId: teacherId('viewer@tdy.local'),
              sectionRole: 'viewer',
            },
            {
              teacherUserId: teacherId('expired@tdy.local'),
              sectionRole: 'lead',
              expiresAt: pastIso,
            },
            {
              teacherUserId: teacherId('seconly@tdy.local'),
              sectionRole: 'lead',
            },
          ],
        },
      },
    );
    assert.equal(assignSecRes.status, 200);

    // Assign course_bank_permissions:
    // - contrib -> 'contributor'
    // - reviewer -> 'reviewer'
    const assignBankRes = await callApi(
      `/api/owner/courses/${courseId}/bank-permissions`,
      {
        method: 'PUT',
        token: 'tok-owner',
        body: {
          assignments: [
            {
              teacherUserId: teacherId('contrib@tdy.local'),
              permissionRole: 'contributor',
            },
            {
              teacherUserId: teacherId('reviewer@tdy.local'),
              permissionRole: 'reviewer',
            },
          ],
        },
      },
    );
    assert.equal(assignBankRes.status, 200);
    const bankPerms = assignBankRes.json
      .permissions as CourseBankPermissionAssignment[];
    assert.equal(bankPerms.length, 2);

    // -----------------------------------------------------------------------
    // SCENARIO 1: Unassigned Teacher (even with classes.owner_teacher_id and
    // course_sections.created_by set) gets [] sections and 403 on section endpoints
    // -----------------------------------------------------------------------
    const unassignedSecs = await callApi('/api/teacher/sections', {
      token: 'tok-unassigned',
    });
    assert.equal(unassignedSecs.status, 200);
    assert.deepEqual(unassignedSecs.json.sections, []);

    assert.equal(
      (
        await callApi(`/api/teacher/sections/${sectionId}/enrollments`, {
          token: 'tok-unassigned',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await callApi(
          `/api/teacher/analytics/overview?sectionId=${encodeURIComponent(sectionId)}`,
          { token: 'tok-unassigned' },
        )
      ).status,
      403,
    );

    // -----------------------------------------------------------------------
    // SCENARIO 2: section_role = 'viewer' can GET enrollments & analytics (200),
    // but gets 403 on section mutations (enrollment PATCH, section PATCH unlock)
    // -----------------------------------------------------------------------
    const viewerSecs = await callApi('/api/teacher/sections', {
      token: 'tok-viewer',
    });
    assert.equal(viewerSecs.status, 200);
    assert.equal((viewerSecs.json.sections as CourseSection[]).length, 1);
    assert.equal(
      (viewerSecs.json.sections as CourseSection[])[0].currentUserSectionRole,
      'viewer',
    );

    assert.equal(
      (
        await callApi(`/api/teacher/sections/${sectionId}/enrollments`, {
          token: 'tok-viewer',
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi(
          `/api/teacher/analytics/overview?sectionId=${encodeURIComponent(sectionId)}`,
          { token: 'tok-viewer' },
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi(
          `/api/teacher/sections/${sectionId}/enrollments/${enrollmentId}`,
          {
            method: 'PATCH',
            token: 'tok-viewer',
            body: { unlockedTopicIds: [b01TopicId] },
          },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await callApi(`/api/teacher/sections/${sectionId}`, {
          method: 'PATCH',
          token: 'tok-viewer',
          body: { unlockedTopicIds: [b01TopicId, b02TopicId] },
        })
      ).status,
      403,
    );

    // -----------------------------------------------------------------------
    // SCENARIO 3: Expired section_teachers.expires_at excludes Teacher from
    // /api/teacher/sections and returns 403 on section endpoints
    // -----------------------------------------------------------------------
    const expiredSecs = await callApi('/api/teacher/sections', {
      token: 'tok-expired',
    });
    assert.equal(expiredSecs.status, 200);
    assert.deepEqual(expiredSecs.json.sections, []);
    assert.equal(
      (
        await callApi(`/api/teacher/sections/${sectionId}/enrollments`, {
          token: 'tok-expired',
        })
      ).status,
      403,
    );

    // -----------------------------------------------------------------------
    // SCENARIO 4: Section-only Teacher (no course_bank_permissions) sees ONLY
    // published questions, gets 403 on POST/PATCH/DELETE, and CAN flag (201)
    // -----------------------------------------------------------------------
    const secOnlyQs = await callApi('/api/teacher/questions', {
      token: 'tok-section-only',
    });
    assert.equal(secOnlyQs.status, 200);
    const secOnlyList = secOnlyQs.json.questions as ManagedQuestion[];
    assert.equal(secOnlyList.length, 1);
    assert.equal(secOnlyList[0].id, publishedQuestionId);
    assert.equal(secOnlyList[0].status, 'published');

    // Cannot create
    assert.equal(
      (
        await callApi('/api/teacher/questions', {
          method: 'POST',
          token: 'tok-section-only',
          body: {
            topicId: b01TopicId,
            difficulty: 'easy',
            stem: 'Unauthorized question',
            options: [
              { id: 'A', text: 'A' },
              { id: 'B', text: 'B' },
              { id: 'C', text: 'C' },
              { id: 'D', text: 'D' },
            ],
            correctOptionId: 'A',
            explanation: 'Exp',
          },
        })
      ).status,
      403,
    );

    // Cannot update or delete
    assert.equal(
      (
        await callApi(`/api/teacher/questions/${publishedQuestionId}`, {
          method: 'PATCH',
          token: 'tok-section-only',
          body: { stem: 'Tampered' },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await callApi(`/api/teacher/questions/${publishedQuestionId}`, {
          method: 'DELETE',
          token: 'tok-section-only',
        })
      ).status,
      403,
    );

    // CAN report question flag (201)
    const teacherFlagRes = await callApi(
      `/api/questions/${publishedQuestionId}/flags`,
      {
        method: 'POST',
        token: 'tok-section-only',
        body: {
          reasonCode: 'wrong_answer',
          note: 'Đáp án B mới khớp giáo trình.',
        },
      },
    );
    assert.equal(teacherFlagRes.status, 201);
    const teacherFlag = teacherFlagRes.json.flag as QuestionFlagRecord;
    assert.equal(teacherFlag.status, 'open');

    // Student sv1 CAN also flag a question (201)
    const studentFlagRes = await callApi(
      `/api/questions/${publishedQuestionId}/flags`,
      {
        method: 'POST',
        token: 'tok-sv1',
        body: {
          reasonCode: 'typo_formatting',
          note: 'Thiếu đơn vị mmHg ở phương án A.',
        },
      },
    );
    assert.equal(studentFlagRes.status, 201);

    // -----------------------------------------------------------------------
    // SCENARIO 5: course_bank_permissions contributor vs. reviewer + flag
    // resolution + audit_logs target_type = 'question'
    // -----------------------------------------------------------------------
    // Contributor CANNOT create a published question directly (403)
    assert.equal(
      (
        await callApi('/api/teacher/questions', {
          method: 'POST',
          token: 'tok-contrib',
          body: {
            topicId: b01TopicId,
            difficulty: 'easy',
            stem: 'Attempt publish directly',
            options: [
              { id: 'A', text: 'A1' },
              { id: 'B', text: 'B1' },
              { id: 'C', text: 'C1' },
              { id: 'D', text: 'D1' },
            ],
            correctOptionId: 'A',
            explanation: 'Exp',
            status: 'published',
          },
        })
      ).status,
      403,
    );

    // Contributor creates draft question (201)
    const contribCreateRes = await callApi('/api/teacher/questions', {
      method: 'POST',
      token: 'tok-contrib',
      body: {
        topicId: b01TopicId,
        difficulty: 'easy',
        stem: 'Câu hỏi nháp của Contributor',
        options: [
          { id: 'A', text: 'A1' },
          { id: 'B', text: 'B1' },
          { id: 'C', text: 'C1' },
          { id: 'D', text: 'D1' },
        ],
        correctOptionId: 'A',
        explanation: 'Giải thích của Contributor.',
        status: 'draft',
      },
    });
    assert.equal(contribCreateRes.status, 201);
    const contribQuestion = contribCreateRes.json.question as ManagedQuestion;
    assert.equal(contribQuestion.status, 'draft');

    // Contributor can edit own draft (200)
    assert.equal(
      (
        await callApi(`/api/teacher/questions/${contribQuestion.id}`, {
          method: 'PATCH',
          token: 'tok-contrib',
          body: { stem: 'Câu hỏi nháp của Contributor (đã sửa)' },
        })
      ).status,
      200,
    );

    // Contributor CANNOT publish own draft (403)
    assert.equal(
      (
        await callApi(`/api/teacher/questions/${contribQuestion.id}/publish`, {
          method: 'POST',
          token: 'tok-contrib',
        })
      ).status,
      403,
    );

    // Contributor CANNOT edit Owner's draft (403)
    assert.equal(
      (
        await callApi(`/api/teacher/questions/${ownerDraftQuestionId}`, {
          method: 'PATCH',
          token: 'tok-contrib',
          body: { stem: 'Attempt to edit others draft' },
        })
      ).status,
      403,
    );

    // Contributor CANNOT resolve flags (403)
    assert.equal(
      (
        await callApi(`/api/teacher/question-flags/${teacherFlag.id}`, {
          method: 'PATCH',
          token: 'tok-contrib',
          body: { status: 'resolved', resolutionNote: 'Trying to resolve' },
        })
      ).status,
      403,
    );

    // Reviewer CAN publish Contributor's draft (200)
    const reviewerPubRes = await callApi(
      `/api/teacher/questions/${contribQuestion.id}/publish`,
      {
        method: 'POST',
        token: 'tok-reviewer',
      },
    );
    assert.equal(reviewerPubRes.status, 200);
    assert.equal(
      (reviewerPubRes.json.question as ManagedQuestion).status,
      'published',
    );

    // Reviewer CAN list flags filtered by question & open status
    const flagsListRes = await callApi(
      `/api/teacher/question-flags?status=open&questionId=${encodeURIComponent(publishedQuestionId)}`,
      { token: 'tok-reviewer' },
    );
    assert.equal(flagsListRes.status, 200);
    const flagsPayload = flagsListRes.json as unknown as QuestionFlagPageResponse;
    assert.equal(flagsPayload.items.length, 2);

    // Reviewer CAN resolve flag (200) + writes audit_logs with target_type = 'question'
    const resolveRes = await callApi(
      `/api/teacher/question-flags/${teacherFlag.id}`,
      {
        method: 'PATCH',
        token: 'tok-reviewer',
        body: {
          status: 'resolved',
          resolutionNote: 'Đã kiểm tra và xác nhận cập nhật đáp án.',
        },
      },
    );
    assert.equal(resolveRes.status, 200);
    assert.equal((resolveRes.json.flag as QuestionFlagRecord).status, 'resolved');

    // Verify openFlagsCount dropped from 2 to 1 on /api/teacher/questions?flagStatus=open
    const flaggedQsRes = await callApi(
      '/api/teacher/questions?flagStatus=open',
      { token: 'tok-reviewer' },
    );
    assert.equal(flaggedQsRes.status, 200);
    const flaggedQs = flaggedQsRes.json.questions as ManagedQuestion[];
    assert.equal(flaggedQs.length, 1);
    assert.equal(flaggedQs[0].id, publishedQuestionId);
    assert.equal(flaggedQs[0].openFlagsCount, 1);

    // -----------------------------------------------------------------------
    // SCENARIO 6: GET /api/owner/audit-logs -> owner 200 with filters/pagination,
    // teacher and student receive 403
    // -----------------------------------------------------------------------
    assert.equal(
      (
        await callApi('/api/owner/audit-logs', { token: 'tok-reviewer' })
      ).status,
      403,
    );
    assert.equal(
      (await callApi('/api/owner/audit-logs', { token: 'tok-sv1' })).status,
      403,
    );

    const auditOwnerRes = await callApi(
      '/api/owner/audit-logs?targetType=question&page=1&pageSize=20',
      { token: 'tok-owner' },
    );
    assert.equal(auditOwnerRes.status, 200);
    const auditPage = auditOwnerRes.json as unknown as AuditLogPageResponse;
    assert.ok(auditPage.total >= 2);
    assert.ok(
      auditPage.items.some(
        (log) =>
          log.action === 'question.flag.resolved' &&
          log.targetType === 'question',
      ),
    );
    assert.ok(
      auditPage.items.some(
        (log) =>
          log.action === 'question.flag.created' &&
          log.targetType === 'question',
      ),
    );

    // Verify class target_type audit logs for section teacher & bank permission assignments
    const classAuditRes = await callApi(
      '/api/owner/audit-logs?targetType=class&page=1&pageSize=30',
      { token: 'tok-owner' },
    );
    assert.equal(classAuditRes.status, 200);
    const classAuditPage = classAuditRes.json as unknown as AuditLogPageResponse;
    assert.ok(
      classAuditPage.items.some(
        (log) =>
          log.action === 'course.bank_permissions.updated' &&
          log.targetType === 'class',
      ),
    );
  } finally {
    await mf.dispose();
  }
});
