import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import type { D1DatabaseLike } from '../../worker/auth/d1Types';
import type { TokenVerifier, VerifiedTokenIdentity } from '../../worker/auth/authSession';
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

test('Architecture Audit Regression: 18 mandatory workflow, 3-level authorization, exam policy & concurrency scenarios', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `arch-audit-${crypto.randomUUID()}` },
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
      FIREBASE_PROJECT_ID: 'tdyquiz-audit',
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
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const res = await handleApiRequest(req, env, { tokenVerifier: verifier });
      return { status: res.status, json: (await res.json()) as Record<string, unknown> };
    };

    const nowSec = Math.floor(Date.now() / 1000) - 30;
    const registerToken = (key: string, uid: string, email: string, displayName: string) => {
      tokens.set(key, { uid, email, emailVerified: true, authTime: nowSec, displayName });
    };

    registerToken('tok-owner', 'uid-owner', 'owner@tdy.local', 'Owner Admin');
    registerToken('tok-teacher', 'uid-teacher', 'gv@tdy.local', 'Giảng viên A');
    registerToken('tok-sv-new', 'uid-sv-new', 'sv.new@gmail.com', 'Nguyễn Minh Mới');
    registerToken('tok-sv-blocked', 'uid-sv-blocked', 'sv.blocked@gmail.com', 'Trần Bị Khóa');
    registerToken('tok-sv-nolhp', 'uid-sv-nolhp', 'sv.nolhp@gmail.com', 'Lê Chưa LHP');
    registerToken('tok-sv-multi', 'uid-sv-multi', 'sv.multi@gmail.com', 'Phạm Đa LHP');
    registerToken('tok-sv-other', 'uid-sv-other', 'sv.other@gmail.com', 'Vũ LHP Khác');

    // Bootstrap Owner + Teacher
    assert.equal(
      (
        await callApi('/api/auth/bootstrap-owner', {
          method: 'POST',
          token: 'tok-owner',
          body: { confirmBootstrap: true, displayName: 'Owner Admin' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/owner/teachers', {
          method: 'POST',
          token: 'tok-owner',
          body: { email: 'gv@tdy.local', displayName: 'Giảng viên A' },
        })
      ).status,
      200,
    );
    assert.equal(
      (await callApi('/api/auth/initialize', { method: 'POST', token: 'tok-teacher', body: {} })).status,
      200,
    );

    // Owner creates Lớp SV YK25A (auto-creates linked classes row) + 2 Courses + 3 LHP Sections
    const scRes = await callApi('/api/teacher/student-classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'YK25A', name: 'Y khoa K25A', declaredSize: 40 },
    });
    assert.equal(scRes.status, 201);
    const scId = (scRes.json.studentClass as { id: string; linkedClassId: string }).id;
    const linkedClassId = (scRes.json.studentClass as { linkedClassId: string }).linkedClassId;
    assert.ok(linkedClassId);

    // Assign Giảng viên A to manage the linked class + a dedicated teaching management class
    const gvMgmtClassRes = await callApi('/api/classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'GV-YK-MGMT', name: 'Phụ trách Học phần YK', academicYear: '2026-2027' },
    });
    assert.equal(gvMgmtClassRes.status, 201);
    const gvMgmtClassId = (gvMgmtClassRes.json.class as { id: string }).id;
    const teacherAssignRes = await callApi('/api/owner/teachers', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        email: 'gv@tdy.local',
        displayName: 'Giảng viên A',
        assignClassIds: [linkedClassId, gvMgmtClassId],
      },
    });
    assert.equal(teacherAssignRes.status, 200);
    const teacherUserId = (teacherAssignRes.json.teacher as { id: string }).id;

    const bulkMembersRes = await callApi(`/api/teacher/student-classes/${scId}/members/bulk`, {
      method: 'POST',
      token: 'tok-owner',
      body: {
        rawText: [
          'YK25001, Lê Chưa LHP, sv.nolhp@gmail.com',
          'YK25002, Phạm Đa LHP, sv.multi@gmail.com',
          'YK25003, Vũ LHP Khác, sv.other@gmail.com',
          'YK25004, Trần Bị Khóa, sv.blocked@gmail.com',
        ].join('\n'),
      },
    });
    assert.equal(bulkMembersRes.status, 200);
    const createdMembers = bulkMembersRes.json.added as Array<{ id: string; email: string }>;
    const memberMulti = createdMembers.find((m) => m.email === 'sv.multi@gmail.com')!;
    const memberOther = createdMembers.find((m) => m.email === 'sv.other@gmail.com')!;
    const memberBlocked = createdMembers.find((m) => m.email === 'sv.blocked@gmail.com')!;

    // Scenario 4 setup: Block sv.blocked globally & in allowlist
    await callApi(`/api/teacher/student-classes/${scId}/members/${memberBlocked.id}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { status: 'blocked' },
    });

    // Courses: DTH (B01..B04 with 40 questions = 10 per lesson), SMALL (B01 with 5 questions)
    const cMainRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'DTH101',
        title: 'Dịch tễ học',
        plannedLessonCount: 4,
        classIds: [gvMgmtClassId],
      },
    });
    const cMainId = (cMainRes.json.course as { id: string }).id;
    await callApi(`/api/teacher/courses/${cMainId}/lessons`, {
      method: 'PUT',
      token: 'tok-owner',
      body: {
        rawLines: [
          'B01 - Đại cương',
          'B02 - Đo lường',
          'B03 - Dịch bệnh',
          'B04 - Thiết kế NC',
        ].join('\n'),
      },
    });
    const mainLessonsRes = await callApi(`/api/teacher/courses/${cMainId}/lessons`, {
      token: 'tok-teacher',
    });
    const mainLessons = mainLessonsRes.json.lessons as Array<{
      lessonCode: string;
      backingTopicId: string;
    }>;
    const b01Id = mainLessons.find((l) => l.lessonCode === 'B01')!.backingTopicId;
    const b02Id = mainLessons.find((l) => l.lessonCode === 'B02')!.backingTopicId;
    const b03Id = mainLessons.find((l) => l.lessonCode === 'B03')!.backingTopicId;
    const b04Id = mainLessons.find((l) => l.lessonCode === 'B04')!.backingTopicId;

    const questions40 = Array.from({ length: 40 }, (_, idx) => {
      const bCode = ['B01', 'B02', 'B03', 'B04'][idx % 4];
      const seq = String(idx + 1).padStart(3, '0');
      const diff = idx % 3 === 0 ? 'easy' : idx % 3 === 1 ? 'medium' : 'hard';
      return {
        external_code: `DTH-${seq}`,
        question_text: `Câu ${seq} (${bCode})?`,
        option_a: `A-${seq}`,
        option_b: `B-${seq}`,
        option_c: `C-${seq}`,
        option_d: `D-${seq}`,
        correct_option: 'A',
        explanation: `Giải thích mật của câu ${seq}`,
        difficulty: diff,
        topic: bCode,
        tags: 'dth',
      };
    });
    assert.equal(
      (
        await callApi('/api/teacher/questions/import/commit', {
          method: 'POST',
          token: 'tok-owner',
          body: { format: 'json', courseId: cMainId, content: JSON.stringify(questions40) },
        })
      ).status,
      201,
    );

    const cSmallRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'SMALL101',
        title: 'Môn ít câu',
        plannedLessonCount: 1,
        classIds: [gvMgmtClassId],
      },
    });
    const cSmallId = (cSmallRes.json.course as { id: string }).id;
    await callApi(`/api/teacher/courses/${cSmallId}/lessons`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { rawLines: 'B01 - Bài duy nhất' },
    });
    const questions5 = Array.from({ length: 5 }, (_, idx) => ({
      external_code: `SM-${idx + 1}`,
      question_text: `Small Q${idx + 1}`,
      option_a: 'A',
      option_b: 'B',
      option_c: 'C',
      option_d: 'D',
      correct_option: 'B',
      explanation: 'Exp',
      difficulty: 'easy',
      topic: 'B01',
      tags: 'small',
    }));
    assert.equal(
      (
        await callApi('/api/teacher/questions/import/commit', {
          method: 'POST',
          token: 'tok-owner',
          body: { format: 'json', courseId: cSmallId, content: JSON.stringify(questions5) },
        })
      ).status,
      201,
    );

    // Create 3 LHP Sections:
    // - secMain1 (DTH101, group 1)
    // - secMain2 (DTH101, group 2)
    // - secSmall (SMALL101)
    const secMain1Id = (
      (
        await callApi('/api/teacher/sections', {
          method: 'POST',
          token: 'tok-owner',
          body: { code: 'LHP-DTH-1', name: 'DTH Nhóm 1', courseId: cMainId, declaredSize: 20 },
        })
      ).json.section as { id: string }
    ).id;
    const secMain2Id = (
      (
        await callApi('/api/teacher/sections', {
          method: 'POST',
          token: 'tok-owner',
          body: { code: 'LHP-DTH-2', name: 'DTH Nhóm 2', courseId: cMainId, declaredSize: 20 },
        })
      ).json.section as { id: string }
    ).id;
    const secSmallId = (
      (
        await callApi('/api/teacher/sections', {
          method: 'POST',
          token: 'tok-owner',
          body: { code: 'LHP-SM-1', name: 'Small Nhóm 1', courseId: cSmallId, declaredSize: 20 },
        })
      ).json.section as { id: string }
    ).id;

    // Enroll sv.multi in secMain1 AND secSmall (multi-LHP!); sv.other in secMain2 only
    await callApi(`/api/teacher/sections/${secMain1Id}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId: scId, mode: 'selected', memberIds: [memberMulti.id] },
    });
    await callApi(`/api/teacher/sections/${secSmallId}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId: scId, mode: 'selected', memberIds: [memberMulti.id] },
    });
    await callApi(`/api/teacher/sections/${secMain2Id}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId: scId, mode: 'selected', memberIds: [memberOther.id] },
    });

    // ------------------------------------------------------------------------
    // Scenario 1 & 2: New student unregistered -> reads classes -> cannot create class -> registers Pending
    // ------------------------------------------------------------------------
    const newInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-new',
      body: { displayName: 'Nguyễn Minh Mới' },
    });
    assert.equal(newInit.status, 200);
    assert.equal(newInit.json.status, 'unregistered');

    // Can read existing classes for pending selection, CANNOT create class (403)
    const pendingClassesRes = await callApi('/api/classes', { token: 'tok-sv-new' });
    assert.equal(pendingClassesRes.status, 200);
    assert.ok((pendingClassesRes.json.classes as Array<{ id: string }>).some((c) => c.id === linkedClassId));
    assert.equal(
      (
        await callApi('/api/classes', {
          method: 'POST',
          token: 'tok-sv-new',
          body: { code: 'HACK', name: 'Self Created', academicYear: '2026-2027' },
        })
      ).status,
      403,
    );

    const reqSubmit = await callApi('/api/access-requests', {
      method: 'POST',
      token: 'tok-sv-new',
      body: { displayName: 'Nguyễn Minh Mới', studentCode: 'YK25099', requestedClassId: linkedClassId },
    });
    assert.equal(reqSubmit.status, 201);
    const reqId = (reqSubmit.json.request as { id: string }).id;

    // Now status is pending and catalog is forbidden (403)
    const pendingSession = await callApi('/api/auth/session', { token: 'tok-sv-new' });
    assert.equal(pendingSession.json.status, 'pending');
    assert.equal((await callApi('/api/catalog', { token: 'tok-sv-new' })).status, 403);

    // ------------------------------------------------------------------------
    // Scenario 3: Approve student -> becomes active AND synced into student_class_members
    // ------------------------------------------------------------------------
    const approveRes = await callApi(`/api/access-requests/${reqId}/approve`, {
      method: 'POST',
      token: 'tok-teacher',
      body: { classId: linkedClassId },
    });
    assert.equal(approveRes.status, 200);

    const activeNewInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-new',
      body: {},
    });
    assert.equal(activeNewInit.json.status, 'active');

    const syncedMembersRes = await callApi(`/api/teacher/student-classes/${scId}/members`, {
      token: 'tok-teacher',
    });
    const syncedNewMember = (syncedMembersRes.json.members as Array<{ email: string; status: string }>).find(
      (m) => m.email === 'sv.new@gmail.com',
    );
    assert.equal(syncedNewMember?.status, 'active');

    // ------------------------------------------------------------------------
    // Scenario 4: Blocked student rejected on catalog & access-requests (403)
    // ------------------------------------------------------------------------
    const blockedInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-blocked',
      body: {},
    });
    assert.equal(blockedInit.json.status, 'blocked');
    assert.equal((await callApi('/api/catalog', { token: 'tok-sv-blocked' })).status, 403);
    assert.equal(
      (
        await callApi('/api/access-requests', {
          method: 'POST',
          token: 'tok-sv-blocked',
          body: { displayName: 'Trần Bị Khóa', requestedClassId: linkedClassId },
        })
      ).status,
      403,
    );

    // ------------------------------------------------------------------------
    // Scenario 5: Student in Lớp SV (active) WITHOUT LHP enrollment -> 0 courses in catalog
    // ------------------------------------------------------------------------
    await callApi('/api/auth/initialize', { method: 'POST', token: 'tok-sv-nolhp', body: {} });
    const noLhpCatalog = await callApi('/api/catalog', { token: 'tok-sv-nolhp' });
    assert.equal(noLhpCatalog.status, 200);
    assert.equal((noLhpCatalog.json.courses as unknown[]).length, 0);

    // ------------------------------------------------------------------------
    // Scenario 6: Student in MULTIPLE LHPs sees both DTH101 and SMALL101
    // ------------------------------------------------------------------------
    await callApi('/api/auth/initialize', { method: 'POST', token: 'tok-sv-multi', body: {} });
    const multiCatalog = await callApi('/api/catalog', { token: 'tok-sv-multi' });
    assert.equal(multiCatalog.status, 200);
    assert.deepEqual(
      (multiCatalog.json.courses as Array<{ code: string }>).map((c) => c.code).sort(),
      ['DTH101', 'SMALL101'],
    );

    // ------------------------------------------------------------------------
    // Scenarios 7, 8, 9, 10: 3-level authorization (Course AND Section AND Enrollment)
    // ------------------------------------------------------------------------
    // ADR-002 (AD-4): Explicitly assign Giảng viên A to secMain1Id & secMain2Id (lead)
    await callApi(`/api/owner/sections/${secMain1Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { assignments: [{ teacherUserId, sectionRole: 'lead' }] },
    });
    await callApi(`/api/owner/sections/${secMain2Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { assignments: [{ teacherUserId, sectionRole: 'lead' }] },
    });
    const enrList1 = await callApi(`/api/teacher/sections/${secMain1Id}/enrollments`, {
      token: 'tok-teacher',
    });
    const multiEnrId = (enrList1.json.enrollments as Array<{ id: string; email: string }>).find(
      (e) => e.email === 'sv.multi@gmail.com',
    )!.id;

    // Scenario 8 + CRITICAL P0 CHECK: Section locks B02 (only allows B01,B03,B04),
    // while Enrollment explicitly attempts to include B02 ([B01,B02,B03,B04]).
    // Access MUST STILL BE DENIED for B02 because SectionAllowed = false!
    await callApi(`/api/teacher/sections/${secMain1Id}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { unlockedTopicIds: [b01Id, b03Id, b04Id] },
    });
    await callApi(`/api/teacher/sections/${secMain1Id}/enrollments/${multiEnrId}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { status: 'active', unlockedTopicIds: [b01Id, b02Id, b03Id, b04Id] },
    });
    assert.equal(
      (
        await callApi('/api/attempts/start', {
          method: 'POST',
          token: 'tok-sv-multi',
          body: { topicId: b02Id },
        })
      ).status,
      403,
    );

    // Scenario 9: Enrollment locks B03 (allows only B01,B04) while Section allows B01,B03,B04 -> B03 denied (403)
    await callApi(`/api/teacher/sections/${secMain1Id}/enrollments/${multiEnrId}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { status: 'active', unlockedTopicIds: [b01Id, b04Id] },
    });
    assert.equal(
      (
        await callApi('/api/attempts/start', {
          method: 'POST',
          token: 'tok-sv-multi',
          body: { topicId: b03Id },
        })
      ).status,
      403,
    );

    // Scenario 7: Course locks B01 while Section & Enrollment allow B01 -> B01 denied (403)
    await callApi(`/api/teacher/courses/${cMainId}/lessons/${b01Id}/lock`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { isLocked: true },
    });
    assert.equal(
      (
        await callApi('/api/attempts/start', {
          method: 'POST',
          token: 'tok-sv-multi',
          body: { topicId: b01Id },
        })
      ).status,
      403,
    );

    // Unlock Course B01 & restore Section/Enrollment full access for exam scenarios
    await callApi(`/api/teacher/courses/${cMainId}/lessons/${b01Id}/lock`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { isLocked: false },
    });
    await callApi(`/api/teacher/sections/${secMain1Id}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { unlockedTopicIds: null },
    });
    await callApi(`/api/teacher/sections/${secMain1Id}/enrollments/${multiEnrId}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { status: 'active', unlockedTopicIds: null },
    });

    // ------------------------------------------------------------------------
    // Scenario 11: Student tries to access attempt/topics belonging to another LHP/student -> 403
    // ------------------------------------------------------------------------
    await callApi('/api/auth/initialize', { method: 'POST', token: 'tok-sv-other', body: {} });
    // sv.other is ONLY in secMain2 (DTH101), NOT in SMALL101 -> cannot start SMALL101 exam or practice
    assert.equal(
      (
        await callApi('/api/attempts/start-course-exam', {
          method: 'POST',
          token: 'tok-sv-other',
          body: { courseId: cSmallId, questionCount: 20 },
        })
      ).status,
      403,
    );
    // Lock B01 on secMain2 ONLY -> sv.other blocked on B01 (403), while sv.multi in secMain1 still allowed (201)
    await callApi(`/api/teacher/sections/${secMain2Id}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { unlockedTopicIds: [b02Id, b03Id, b04Id] },
    });
    assert.equal(
      (
        await callApi('/api/attempts/start', {
          method: 'POST',
          token: 'tok-sv-other',
          body: { topicId: b01Id },
        })
      ).status,
      403,
    );

    // ------------------------------------------------------------------------
    // Scenarios 12, 13, 14: Comprehensive Course Exam (20, 30, insufficient, and exam review policy)
    // ------------------------------------------------------------------------
    // Scenario 14: SMALL101 has only 5 questions -> requesting 20 returns 409 INSUFFICIENT_QUESTIONS
    const insufficientRes = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-sv-multi',
      body: { courseId: cSmallId, questionCount: 20 },
    });
    assert.equal(insufficientRes.status, 409);

    // Scenario 12: DTH101 20-question exam -> balanced across B01..B04, no duplicates, no correctOptionId pre-submit
    const exam20Res = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-sv-multi',
      body: { courseId: cMainId, questionCount: 20, forceNew: true },
    });
    assert.equal(exam20Res.status, 201);
    const exam20Attempt = exam20Res.json.attempt as { id: string; mode: string; questionIds: string[] };
    const exam20Questions = exam20Res.json.questions as Array<{
      id: string;
      topicId: string;
      correctOptionId?: string;
      explanation?: string;
    }>;
    assert.equal(exam20Attempt.mode, 'exam');
    assert.equal(exam20Questions.length, 20);
    assert.equal(new Set(exam20Questions.map((q) => q.id)).size, 20);
    for (const q of exam20Questions) {
      assert.equal(q.correctOptionId, undefined);
      assert.equal(q.explanation, undefined);
    }
    const examTopicsCovered = new Set(exam20Questions.map((q) => q.topicId));
    assert.equal(examTopicsCovered.size, 4);

    // Submit 20-question exam -> student receives exam_summary_only (correctOptionId=null, explanation='')
    const exam20Submit = await callApi(`/api/attempts/${exam20Attempt.id}/submit`, {
      method: 'POST',
      token: 'tok-sv-multi',
    });
    assert.equal(exam20Submit.status, 200);
    assert.equal(exam20Submit.json.attemptMode, 'exam');
    assert.equal(exam20Submit.json.reviewPolicy, 'exam_summary_only');
    const exam20Items = exam20Submit.json.items as Array<{
      correctOptionId: string | null;
      explanation: string;
    }>;
    assert.equal(exam20Items.length, 20);
    for (const item of exam20Items) {
      assert.equal(item.correctOptionId, null);
      assert.equal(item.explanation, '');
    }

    // Scenario 13: DTH101 30-question exam
    const exam30Res = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-sv-multi',
      body: { courseId: cMainId, questionCount: 30, forceNew: true },
    });
    assert.equal(exam30Res.status, 201);
    assert.equal((exam30Res.json.questions as unknown[]).length, 30);

    // ------------------------------------------------------------------------
    // Scenario 15 & 16: Mid-flight Lesson Lock & Question Edit Snapshot Immutability
    // ------------------------------------------------------------------------
    const practiceRes = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sv-multi',
      body: { topicId: b01Id, forceNew: true },
    });
    assert.equal(practiceRes.status, 201);
    const practiceAttemptId = (practiceRes.json.attempt as { id: string }).id;
    const practiceQ0 = (practiceRes.json.questions as Array<{ id: string }>)[0];

    // Save answer 'A' (the original correct answer) before teacher edits question
    assert.equal(
      (
        await callApi(`/api/attempts/${practiceAttemptId}/responses/${practiceQ0.id}`, {
          method: 'PUT',
          token: 'tok-sv-multi',
          body: { selectedOptionId: 'A', clientRevision: 1 },
        })
      ).status,
      200,
    );

    // Scenario 16: Teacher mutates question's stem & changes correctOptionId A -> D
    assert.equal(
      (
        await callApi(`/api/teacher/questions/${practiceQ0.id}`, {
          method: 'PATCH',
          token: 'tok-owner',
          body: {
            stem: 'MUTATED QUESTION STEM',
            correctOptionId: 'D',
            explanation: 'MUTATED EXPLANATION',
          },
        })
      ).status,
      200,
    );

    // Reload active attempt -> frozen snapshot STILL shows original stem, NOT mutated stem
    const reloadPractice = await callApi(`/api/attempts/${practiceAttemptId}`, {
      token: 'tok-sv-multi',
    });
    assert.equal(reloadPractice.status, 200);
    const reloadedQ0 = (reloadPractice.json.questions as Array<{ id: string; stem: string }>).find(
      (q) => q.id === practiceQ0.id,
    )!;
    assert.equal(reloadedQ0.stem.includes('MUTATED'), false);

    // Scenario 15: Teacher locks B01 mid-attempt -> GET/PUT/POST submit return 403 FORBIDDEN
    await callApi(`/api/teacher/courses/${cMainId}/lessons/${b01Id}/lock`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { isLocked: true },
    });
    assert.equal(
      (await callApi(`/api/attempts/${practiceAttemptId}`, { token: 'tok-sv-multi' })).status,
      403,
    );
    assert.equal(
      (
        await callApi(`/api/attempts/${practiceAttemptId}/responses/${practiceQ0.id}`, {
          method: 'PUT',
          token: 'tok-sv-multi',
          body: { selectedOptionId: 'B', clientRevision: 2 },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await callApi(`/api/attempts/${practiceAttemptId}/submit`, {
          method: 'POST',
          token: 'tok-sv-multi',
        })
      ).status,
      403,
    );

    // Unlock B01 -> submit succeeds -> grades against frozen snapshot (A is still correct, full_review shows explanation)
    await callApi(`/api/teacher/courses/${cMainId}/lessons/${b01Id}/lock`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { isLocked: false },
    });
    const practiceSubmit = await callApi(`/api/attempts/${practiceAttemptId}/submit`, {
      method: 'POST',
      token: 'tok-sv-multi',
    });
    assert.equal(practiceSubmit.status, 200);
    assert.equal(practiceSubmit.json.reviewPolicy, 'full_review');
    const gradedQ0 = (
      practiceSubmit.json.items as Array<{
        questionId: string;
        isCorrect: boolean;
        correctOptionId: string | null;
        explanation: string;
      }>
    ).find((i) => i.questionId === practiceQ0.id)!;
    assert.equal(gradedQ0.isCorrect, true);
    assert.equal(gradedQ0.correctOptionId, 'A');
    assert.equal(gradedQ0.explanation.includes('MUTATED'), false);

    // ------------------------------------------------------------------------
    // Scenario 17: Student access revoked from LHP mid-attempt -> 403 on active attempt
    // ------------------------------------------------------------------------
    const b04Practice = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sv-multi',
      body: { topicId: b04Id, forceNew: true },
    });
    assert.equal(b04Practice.status, 201);
    const b04AttemptId = (b04Practice.json.attempt as { id: string }).id;

    // Suspend sv.multi's enrollment in secMain1
    await callApi(`/api/teacher/sections/${secMain1Id}/enrollments/${multiEnrId}`, {
      method: 'PATCH',
      token: 'tok-teacher',
      body: { status: 'pending' },
    });
    assert.equal(
      (await callApi(`/api/attempts/${b04AttemptId}`, { token: 'tok-sv-multi' })).status,
      403,
    );
    assert.equal(
      (await callApi(`/api/attempts/${b04AttemptId}/submit`, { method: 'POST', token: 'tok-sv-multi' })).status,
      403,
    );

    // ------------------------------------------------------------------------
    // Scenario 18: Concurrent authorization mutations do NOT lose updates
    // ------------------------------------------------------------------------
    const [lock1, lock2] = await Promise.all([
      callApi(`/api/teacher/courses/${cMainId}/lessons/${b01Id}/lock`, {
        method: 'PATCH',
        token: 'tok-teacher',
        body: { isLocked: true },
      }),
      callApi(`/api/teacher/courses/${cMainId}/lessons/${b02Id}/lock`, {
        method: 'PATCH',
        token: 'tok-teacher',
        body: { isLocked: true },
      }),
    ]);
    assert.equal(lock1.status, 200);
    assert.equal(lock2.status, 200);

    const lessonsAfterConcurrent = await callApi(`/api/teacher/courses/${cMainId}/lessons`, {
      token: 'tok-teacher',
    });
    const afterList = lessonsAfterConcurrent.json.lessons as Array<{
      lessonCode: string;
      isLocked?: boolean;
    }>;
    assert.equal(afterList.find((l) => l.lessonCode === 'B01')?.isLocked, true);
    assert.equal(afterList.find((l) => l.lessonCode === 'B02')?.isLocked, true);
  } finally {
    await mf.dispose();
  }
});
