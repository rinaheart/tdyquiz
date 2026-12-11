import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import {
  normalizeStudentClassCode,
  splitVietnameseFullName,
  validateAndParseLessonLines,
  validateAndParseStudentMemberLines,
  validateAndParseStudentRoster,
  validateAndParseStudentRoster4Col,
} from '../../src/utils/lessonParser';
import { MockAuthService } from '../../src/services/mock/mockAuthService';
import { MockDataService } from '../../src/services/mock/mockDataService';
import { MockDemoStore } from '../../src/services/mock/mockStore';
import { createMemoryStorage } from '../../src/utils/persistence';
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

test('1. Lesson & Student Member Parsers handle Bxx syntax, duplicates, and same B01 across courses', () => {
  const valid = validateAndParseLessonLines(
    '\n  b01 - Đại cương Dịch tễ học  \nB02 – Chỉ số đo lường bệnh tật\nb03: Điều tra dịch\n\n',
  );
  assert.equal(valid.errors.length, 0);
  assert.deepEqual(
    valid.lessons.map((l) => [l.lessonCode, l.lessonName, l.sortOrder]),
    [
      ['B01', 'Đại cương Dịch tễ học', 1],
      ['B02', 'Chỉ số đo lường bệnh tật', 2],
      ['B03', 'Điều tra dịch', 3],
    ],
  );

  const syntaxErr = validateAndParseLessonLines('B01 - OK\nBai 02 khong dung chuan\n');
  assert.equal(syntaxErr.errors.length, 1);
  assert.equal(syntaxErr.errors[0].lineNumber, 2);

  const dupErr = validateAndParseLessonLines('B01 - Bài 1\nb01 - Trùng mã\n');
  assert.equal(dupErr.errors.length, 1);
  assert.equal(dupErr.errors[0].lineNumber, 2);

  const parsedMembers = validateAndParseStudentMemberLines(
    'Mã SV, Họ tên, Email\nDD25001, Nguyễn Văn A, NVA@GMAIL.COM\nDD25002; Trần Thị B; ttb@gmail.com',
  );
  assert.equal(parsedMembers.errors.length, 0);
  assert.equal(parsedMembers.members.length, 2);
  assert.equal(parsedMembers.members[0].email, 'nva@gmail.com');
});

test('2-4. D1 4-Tier Academic Hierarchy: 32 SV -> 2 LHP (16/nhóm), 100-question 11-col JSON upsert + atomic Bxx check, Catalog isolation & Owner/Teacher RBAC', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `hier-v2-${crypto.randomUUID()}` },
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
      FIREBASE_PROJECT_ID: 'tdyquiz-v2',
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
    tokens.set('tok-owner', {
      uid: 'uid-owner',
      email: 'owner@tdy.local',
      emailVerified: true,
      authTime: nowSec,
    });
    tokens.set('tok-teacher', {
      uid: 'uid-teacher',
      email: 'gv@tdy.local',
      emailVerified: true,
      authTime: nowSec,
    });
    tokens.set('tok-sv1', {
      uid: 'uid-sv1',
      email: 'sv01@gmail.com',
      emailVerified: true,
      authTime: nowSec,
    });
    tokens.set('tok-sv-other', {
      uid: 'uid-sv-other',
      email: 'sv17@gmail.com',
      emailVerified: true,
      authTime: nowSec,
    });

    // Bootstrap Owner & assign Teacher
    assert.equal(
      (
        await callApi('/api/auth/bootstrap-owner', {
          method: 'POST',
          token: 'tok-owner',
          body: { confirmBootstrap: true, displayName: 'Owner Chính' },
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
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-teacher',
          body: { displayName: 'Giảng viên A' },
        })
      ).status,
      200,
    );

    // RBAC: Teacher CANNOT create Lớp SV, Học phần, or LHP
    assert.equal(
      (
        await callApi('/api/teacher/student-classes', {
          method: 'POST',
          token: 'tok-teacher',
          body: { code: 'FORBID', name: 'Blocked Class', declaredSize: 10 },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await callApi('/api/teacher/courses', {
          method: 'POST',
          token: 'tok-teacher',
          body: { code: 'FORBID', title: 'Blocked Course' },
        })
      ).status,
      403,
    );

    // Tier 1: Owner creates Lớp SV DD25A with 32 students
    const scRes = await callApi('/api/teacher/student-classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'DD25A', name: 'Điều dưỡng K25A', declaredSize: 32 },
    });
    assert.equal(scRes.status, 201);
    const studentClassId = (scRes.json.studentClass as { id: string }).id;

    const bulkLines = Array.from({ length: 32 }, (_, idx) => {
      const n = String(idx + 1).padStart(2, '0');
      return `DD250${n}, Sinh viên ${n}, sv${n}@gmail.com`;
    }).join('\n');

    const bulkRes = await callApi(`/api/teacher/student-classes/${studentClassId}/members/bulk`, {
      method: 'POST',
      token: 'tok-owner',
      body: { rawText: bulkLines },
    });
    assert.equal(bulkRes.status, 200);
    assert.equal((bulkRes.json.added as unknown[]).length, 32);

    const scListRes = await callApi('/api/teacher/student-classes', { token: 'tok-owner' });
    const scRecord = (scListRes.json.studentClasses as Array<{ declaredSize: number; accountCount: number }>)[0];
    assert.equal(scRecord.declaredSize, 32);
    assert.equal(scRecord.accountCount, 32);

    const membersRes = await callApi(`/api/teacher/student-classes/${studentClassId}/members`, {
      token: 'tok-teacher',
    });
    assert.equal(membersRes.status, 200);
    const members = membersRes.json.members as Array<{ id: string; email: string }>;
    assert.equal(members.length, 32);

    // Tier 2: Owner delegates course management via a teacher-owned management class & creates 2 Courses
    const gvClassRes = await callApi('/api/classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'GV-DTH', name: 'Quản lý học phần DTH', academicYear: '2026-2027' },
    });
    assert.equal(gvClassRes.status, 201);
    const gvClassId = (gvClassRes.json.class as { id: string }).id;
    const teacherAssignRes = await callApi('/api/owner/teachers', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        email: 'gv@tdy.local',
        displayName: 'Giảng viên A',
        assignClassIds: [gvClassId],
      },
    });
    assert.equal(teacherAssignRes.status, 200);
    const teacherUserId = (teacherAssignRes.json.teacher as { id: string }).id;

    const cMainRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'DTH-THNCKH',
        title: 'Dịch tễ học & THNCKH',
        plannedLessonCount: 8,
        classIds: [gvClassId],
      },
    });
    assert.equal(cMainRes.status, 201);
    const courseMainId = (cMainRes.json.course as { id: string }).id;

    const cOtherRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'OTHER-HP',
        title: 'Học phần Khác',
        plannedLessonCount: 1,
        classIds: [gvClassId],
      },
    });
    assert.equal(cOtherRes.status, 201);
    const courseOtherId = (cOtherRes.json.course as { id: string }).id;

    // Declare ONLY B01..B07 first on DTH-THNCKH to test atomic missing-lesson rejection
    const partialLessonsText = [
      'B01 - Đại cương Dịch tễ học',
      'B02 - Chỉ số đo lường bệnh tật',
      'B03 - Điều tra và xử lý dịch',
      'B04 - Nghiên cứu mô tả',
      'B05 - Nghiên cứu bệnh chứng',
      'B06 - Nghiên cứu thuần tập',
      'B07 - Nghiên cứu can thiệp',
    ].join('\n');
    const sync7Res = await callApi(`/api/teacher/courses/${courseMainId}/lessons`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { rawLines: partialLessonsText },
    });
    assert.equal(sync7Res.status, 200);
    assert.equal((sync7Res.json.lessons as unknown[]).length, 7);

    // Sync B01 on OTHER-HP too (verifies B01 code reuse across courses)
    assert.equal(
      (
        await callApi(`/api/teacher/courses/${courseOtherId}/lessons`, {
          method: 'PUT',
          token: 'tok-owner',
          body: { rawLines: 'B01 - Bài mở đầu môn khác' },
        })
      ).status,
      200,
    );

    // Tier 3: Split 32 students into 2 LHP sections (16 each) with declaredSize = 20
    const sec1Res = await callApi('/api/teacher/sections', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'LHP-DTH-N1',
        name: 'DTH Nhóm 1',
        courseId: courseMainId,
        declaredSize: 20,
      },
    });
    assert.equal(sec1Res.status, 201);
    const sec1Id = (sec1Res.json.section as { id: string }).id;

    const sec2Res = await callApi('/api/teacher/sections', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'LHP-OTHER-N2',
        name: 'Học phần khác Nhóm 2',
        courseId: courseOtherId,
        declaredSize: 20,
      },
    });
    assert.equal(sec2Res.status, 201);
    const sec2Id = (sec2Res.json.section as { id: string }).id;

    const group1Ids = members.slice(0, 16).map((m) => m.id);
    const group2Ids = members.slice(16, 32).map((m) => m.id);

    const enroll1Res = await callApi(`/api/teacher/sections/${sec1Id}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId, mode: 'selected', memberIds: group1Ids },
    });
    assert.equal(enroll1Res.status, 200);
    assert.equal((enroll1Res.json.enrolled as unknown[]).length, 16);

    const enroll2Res = await callApi(`/api/teacher/sections/${sec2Id}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId, mode: 'selected', memberIds: group2Ids },
    });
    assert.equal(enroll2Res.status, 200);
    assert.equal((enroll2Res.json.enrolled as unknown[]).length, 16);

    // ADR-002 (AD-3/AD-4): Explicitly assign Teacher A to sec1/sec2 (lead) & courseMain/courseOther (reviewer)
    await callApi(`/api/owner/sections/${sec1Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { assignments: [{ teacherUserId, sectionRole: 'lead' }] },
    });
    await callApi(`/api/owner/sections/${sec2Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { assignments: [{ teacherUserId, sectionRole: 'lead' }] },
    });
    await callApi(`/api/owner/courses/${courseMainId}/bank-permissions`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { assignments: [{ teacherUserId, permissionRole: 'reviewer' }] },
    });
    await callApi(`/api/owner/courses/${courseOtherId}/bank-permissions`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { assignments: [{ teacherUserId, permissionRole: 'reviewer' }] },
    });

    const secListRes = await callApi('/api/teacher/sections', { token: 'tok-teacher' });
    const secList = secListRes.json.sections as Array<{ id: string; declaredSize: number; accountCount: number }>;
    const sec1Info = secList.find((s) => s.id === sec1Id)!;
    const sec2Info = secList.find((s) => s.id === sec2Id)!;
    assert.equal(sec1Info.declaredSize, 20);
    assert.equal(sec1Info.accountCount, 16);
    assert.equal(sec2Info.accountCount, 16);

    // Tier 4: Build 100 questions across B01..B08 matching TdyQuiz_PUB_DTH_40.json schema
    const lessonsCodes = ['B01', 'B02', 'B03', 'B04', 'B05', 'B06', 'B07', 'B08'];
    const questions100 = Array.from({ length: 100 }, (_, i) => {
      const bCode = lessonsCodes[i % 8];
      const seq = String(i + 1).padStart(3, '0');
      const diff = i % 3 === 0 ? 'easy' : i % 3 === 1 ? 'medium' : 'hard';
      return {
        external_code: `DTH-${bCode}-${seq}`,
        question_text: `Câu hỏi ${seq} (${bCode}): Nội dung câu hỏi dịch tễ học chuẩn 11 cột?`,
        option_a: `Phương án A của ${seq}`,
        option_b: `Phương án B của ${seq}`,
        option_c: `Phương án C của ${seq}`,
        option_d: `Phương án D của ${seq}`,
        correct_option: 'B',
        explanation: `Đúng (B): Giải thích chi tiết cho câu ${seq}.`,
        difficulty: diff,
        topic: bCode,
        tags: `mon-dth;mon-thnckh;${i % 5 === 0 ? 'bang-so-lieu' : 'ly-thuyet'}`,
      };
    });

    // 3a. Missing B08 -> atomic rejection returning missingLessons
    const rejectImport = await callApi('/api/teacher/questions/import/commit', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        format: 'json',
        courseId: courseMainId,
        content: JSON.stringify(questions100),
      },
    });
    assert.equal(rejectImport.status, 422);
    const errDetails = ((rejectImport.json.error as { details?: { missingLessons?: Array<{ externalCode: string; topic: string }> } })?.details);
    assert.ok((errDetails?.missingLessons?.length ?? 0) > 0);
    assert.equal(errDetails?.missingLessons?.[0].topic, 'B08');

    // Verify 0 questions written after atomic rejection
    const zeroCheck = await callApi(`/api/teacher/questions?courseId=${courseMainId}`, {
      token: 'tok-owner',
    });
    assert.equal((zeroCheck.json.questions as unknown[]).length, 0);

    // 3b. Add B08 -> commit all 100 questions directly -> 100 inserted across 8 lessons
    const fullLessonsText = `${partialLessonsText}\nB08 - Nghiên cứu định tính và sai số`;
    assert.equal(
      (
        await callApi(`/api/teacher/courses/${courseMainId}/lessons`, {
          method: 'PUT',
          token: 'tok-owner',
          body: { rawLines: fullLessonsText },
        })
      ).status,
      200,
    );

    const commit100Res = await callApi('/api/teacher/questions/import/commit', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        format: 'json',
        courseId: courseMainId,
        content: JSON.stringify(questions100),
      },
    });
    assert.equal(commit100Res.status, 201);
    assert.equal(commit100Res.json.insertedCount, 100);
    assert.equal(commit100Res.json.updatedCount, 0);
    assert.equal((commit100Res.json.lessonStats as unknown[]).length, 8);

    // 3c. Re-import same 100 questions (edited stem) -> upsert updates 100 rows without duplicating!
    const updated100 = questions100.map((q) => ({
      ...q,
      question_text: `${q.question_text} [Cập nhật v2]`,
    }));
    const reimportRes = await callApi('/api/teacher/questions/import/commit', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        format: 'json',
        courseId: courseMainId,
        content: JSON.stringify(updated100),
      },
    });
    assert.equal(reimportRes.status, 201);
    assert.equal(reimportRes.json.insertedCount, 0);
    assert.equal(reimportRes.json.updatedCount, 100);

    const allMainQuestionsRes = await callApi(
      `/api/teacher/questions?courseId=${courseMainId}`,
      { token: 'tok-owner' },
    );
    const allMainQuestions = allMainQuestionsRes.json.questions as Array<{ id: string; externalCode?: string }>;
    assert.equal(allMainQuestions.length, 100);

    // RBAC: Teacher CANNOT delete Owner-uploaded question
    const ownerQuestionId = allMainQuestions[0].id;
    assert.equal(
      (
        await callApi(`/api/teacher/questions/${ownerQuestionId}`, {
          method: 'DELETE',
          token: 'tok-teacher',
        })
      ).status,
      403,
    );

    // 4. Student catalog isolation + active attempt via section_enrollments (zero legacy classes)
    const sv1Init = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv1',
      body: { displayName: 'Sinh viên 01' },
    });
    assert.equal(sv1Init.status, 200);
    assert.equal(sv1Init.json.status, 'active');
    const sv1UserId = (sv1Init.json.user as { id: string }).id;

    const sv1Catalog = await callApi('/api/catalog', { token: 'tok-sv1' });
    assert.equal(sv1Catalog.status, 200);
    const visibleCourses = sv1Catalog.json.courses as Array<{ id: string; code: string }>;
    assert.deepEqual(
      visibleCourses.map((c) => c.code),
      ['DTH-THNCKH'],
    );

    // Teacher can block SV1 in section -> SV1 becomes blocked & cannot access /api/catalog
    const enrList = await callApi(`/api/teacher/sections/${sec1Id}/enrollments`, {
      token: 'tok-teacher',
    });
    const sv1Enrollment = (enrList.json.enrollments as Array<{ id: string; email: string }>).find(
      (e) => e.email === 'sv01@gmail.com',
    )!;
    assert.equal(
      (
        await callApi(`/api/teacher/sections/${sec1Id}/enrollments/${sv1Enrollment.id}`, {
          method: 'PATCH',
          token: 'tok-teacher',
          body: { status: 'blocked' },
        })
      ).status,
      200,
    );
    assert.equal((await callApi('/api/catalog', { token: 'tok-sv1' })).status, 403);

    // Teacher accepts SV1 back -> SV1 regains catalog access
    assert.equal(
      (
        await callApi(`/api/teacher/sections/${sec1Id}/enrollments/${sv1Enrollment.id}`, {
          method: 'PATCH',
          token: 'tok-teacher',
          body: { status: 'active' },
        })
      ).status,
      200,
    );
    assert.equal((await callApi('/api/catalog', { token: 'tok-sv1' })).status, 200);

    // 4b. Per-lesson access control (Course lock, Section unlockedTopicIds, Enrollment unlockedTopicIds)
    // and Comprehensive Course Exam Generator (20 or 30 questions from approved lessons)
    const lessonsRes = await callApi(`/api/teacher/courses/${courseMainId}/lessons`, {
      token: 'tok-teacher',
    });
    assert.equal(lessonsRes.status, 200);
    const syncedLessons = lessonsRes.json.lessons as Array<{
      lessonCode: string;
      backingTopicId: string;
      isLocked?: boolean;
    }>;
    assert.equal(syncedLessons.length, 8);
    const b01TopicId = syncedLessons.find((l) => l.lessonCode === 'B01')!.backingTopicId;
    const b02TopicId = syncedLessons.find((l) => l.lessonCode === 'B02')!.backingTopicId;
    const b08TopicId = syncedLessons.find((l) => l.lessonCode === 'B08')!.backingTopicId;

    // Lock B08 at the Course level
    const lockB08Res = await callApi(
      `/api/teacher/courses/${courseMainId}/lessons/${b08TopicId}/lock`,
      {
        method: 'PATCH',
        token: 'tok-teacher',
        body: { isLocked: true },
      },
    );
    assert.equal(lockB08Res.status, 200);
    assert.deepEqual(lockB08Res.json.lockedTopicIds, [b08TopicId]);

    // SV1 attempting to start practice on locked B08 gets 403 FORBIDDEN
    const lockedAttemptRes = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sv1',
      body: { topicId: b08TopicId },
    });
    assert.equal(lockedAttemptRes.status, 403);

    // SV1 can start 20-question and 30-question comprehensive course exams pooling across unlocked B01..B07
    const exam20Res = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-sv1',
      body: { courseId: courseMainId, questionCount: 20, forceNew: true },
    });
    assert.equal(exam20Res.status, 201);
    assert.equal((exam20Res.json.questions as unknown[]).length, 20);

    const exam30Res = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-sv1',
      body: { courseId: courseMainId, questionCount: 30, forceNew: true },
    });
    assert.equal(exam30Res.status, 201);
    assert.equal((exam30Res.json.questions as unknown[]).length, 30);

    // Restrict SV1's individual enrollment in LHP to ONLY B01 and B02
    const restrictSv1Res = await callApi(
      `/api/teacher/sections/${sec1Id}/enrollments/${sv1Enrollment.id}`,
      {
        method: 'PATCH',
        token: 'tok-teacher',
        body: { status: 'active', unlockedTopicIds: [b01TopicId, b02TopicId] },
      },
    );
    assert.equal(restrictSv1Res.status, 200);
    assert.deepEqual(
      (restrictSv1Res.json.enrollment as { unlockedTopicIds?: string[] }).unlockedTopicIds,
      [b01TopicId, b02TopicId],
    );

    // Now B03 is locked for SV1, while B01 is unlocked
    const b03TopicId = syncedLessons.find((l) => l.lessonCode === 'B03')!.backingTopicId;
    assert.equal(
      (
        await callApi('/api/attempts/start', {
          method: 'POST',
          token: 'tok-sv1',
          body: { topicId: b03TopicId },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await callApi('/api/attempts/start', {
          method: 'POST',
          token: 'tok-sv1',
          body: { topicId: b01TopicId },
        })
      ).status,
      201,
    );

    // RBAC: Teacher CANNOT delete user account; Owner gets 409 if user has attempts, and 200 on user without attempts
    const svOtherInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-other',
      body: { displayName: 'Sinh viên 17' },
    });
    const svOtherUserId = (svOtherInit.json.user as { id: string }).id;
    assert.equal(
      (
        await callApi(`/api/owner/users/${svOtherUserId}`, {
          method: 'DELETE',
          token: 'tok-teacher',
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await callApi(`/api/owner/users/${sv1UserId}`, {
          method: 'DELETE',
          token: 'tok-owner',
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await callApi(`/api/owner/users/${svOtherUserId}`, {
          method: 'DELETE',
          token: 'tok-owner',
        })
      ).status,
      200,
    );
  } finally {
    await mf.dispose();
  }
});

test('5. Roster CSV/TSV Parser handles UMS 5-col TSV, Họ/Tên split, 4-col Họ Tên auto-split, BOM, RFC-4180 quotes, and validation errors', () => {
  assert.equal(normalizeStudentClassCode('  đd   19a '), 'ĐD 19A');
  assert.deepEqual(splitVietnameseFullName('Nguyễn Văn An'), {
    lastName: 'Nguyễn Văn',
    firstName: 'An',
    fullName: 'Nguyễn Văn An',
  });
  assert.deepEqual(splitVietnameseFullName('Nguyễn Văn, An'), {
    lastName: 'Nguyễn Văn',
    firstName: 'An',
    fullName: 'Nguyễn Văn An',
  });

  // Exact UMS 5-column TSV (Lớp SV | Mã SV | Họ lót | Tên | email)
  const umsTsv = [
    'ĐD 19A\t241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn',
    'ĐD 19A\t241010003\tPhạm Phong\tChương\t241010003@huemed-univ.edu.vn',
  ].join('\n');
  const parsedUms = validateAndParseStudentRoster(umsTsv);
  assert.equal(parsedUms.errors.length, 0);
  assert.deepEqual(parsedUms.classCodes, ['ĐD 19A']);
  assert.deepEqual(
    parsedUms.rows.map((r) => [r.classCode, r.studentCode, r.lastName, r.firstName, r.fullName, r.email]),
    [
      ['ĐD 19A', '241010001', 'Nguyễn Thị Kim', 'Ân', 'Nguyễn Thị Kim Ân', '241010001@huemed-univ.edu.vn'],
      ['ĐD 19A', '241010003', 'Phạm Phong', 'Chương', 'Phạm Phong Chương', '241010003@huemed-univ.edu.vn'],
    ],
  );

  // Mixed BOM, RFC-4180 quotes ("Nguyễn Văn, An"), 5-col CSV (Họ, Tên), 4-col Họ Tên auto-split, and 4-col code-first TSV
  const csvWithBomAndQuotes =
    '\uFEFFLớp SV, Họ Tên, Mã SV, email\r\n' +
    '"đd  19a", "Nguyễn Văn, An", 241010001, NVA@GMAIL.COM\r\n' +
    'ĐD 19A; Trần Thị B; 241010002; ttb@school.edu.vn\r\n' +
    'YHDP 20A, Lê Văn, Cường, 241010003, lvc@gmail.com\r\n' +
    'YHDP 20A\t241010004\tHoàng Minh Đức\thmd@gmail.com\r\n';

  const parsed = validateAndParseStudentRoster4Col(csvWithBomAndQuotes);
  assert.equal(parsed.errors.length, 0);
  assert.deepEqual(parsed.classCodes, ['ĐD 19A', 'YHDP 20A']);
  assert.equal(parsed.rows.length, 4);
  assert.deepEqual(
    parsed.rows.map((r) => [r.classCode, r.lastName, r.firstName, r.fullName, r.studentCode, r.email]),
    [
      ['ĐD 19A', 'Nguyễn Văn', 'An', 'Nguyễn Văn An', '241010001', 'nva@gmail.com'],
      ['ĐD 19A', 'Trần Thị', 'B', 'Trần Thị B', '241010002', 'ttb@school.edu.vn'],
      ['YHDP 20A', 'Lê Văn', 'Cường', 'Lê Văn Cường', '241010003', 'lvc@gmail.com'],
      ['YHDP 20A', 'Hoàng Minh', 'Đức', 'Hoàng Minh Đức', '241010004', 'hmd@gmail.com'],
    ],
  );

  // Selected-class member parser supports 4-col UMS TSV (Mã SV | Họ lót | Tên | email) and 4-col CSV (Họ, Tên, Mã SV, email)
  const selectedMembers = validateAndParseStudentMemberLines(
    [
      '241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn',
      'Phạm Phong, Chương, 241010003, 241010003@huemed-univ.edu.vn',
      '241010005, Nguyễn Văn An, 241010005@huemed-univ.edu.vn',
    ].join('\n'),
  );
  assert.equal(selectedMembers.errors.length, 0);
  assert.deepEqual(
    selectedMembers.members.map((m) => [m.studentCode, m.lastName, m.firstName, m.fullName, m.email]),
    [
      ['241010001', 'Nguyễn Thị Kim', 'Ân', 'Nguyễn Thị Kim Ân', '241010001@huemed-univ.edu.vn'],
      ['241010003', 'Phạm Phong', 'Chương', 'Phạm Phong Chương', '241010003@huemed-univ.edu.vn'],
      ['241010005', 'Nguyễn Văn', 'An', 'Nguyễn Văn An', '241010005@huemed-univ.edu.vn'],
    ],
  );

  // Headerless 4-column input should NOT skip first data row
  const noHeader = validateAndParseStudentRoster4Col(
    'ĐD 19A, Nguyễn Văn A, 241010001, email@gmail.com',
  );
  assert.equal(noHeader.errors.length, 0);
  assert.equal(noHeader.rows.length, 1);
  assert.equal(noHeader.rows[0].lastName, 'Nguyễn Văn');
  assert.equal(noHeader.rows[0].firstName, 'A');

  // Duplicate email, duplicate student code within same class, wrong col count, invalid email
  const badCsv = [
    'ĐD 19A, Nguyễn Văn A, 241010001, a@gmail.com',
    'ĐD 19A, Nguyễn Văn A2, 241010002, a@gmail.com',
    'ĐD 19A, Trần Thị B, 241010001, b@gmail.com',
    'ĐD 19A, Thiếu Cột, 241010004',
    'ĐD 19A, Sai Email, 241010005, not-an-email',
  ].join('\n');
  const badResult = validateAndParseStudentRoster4Col(badCsv);
  assert.equal(badResult.rows.length, 1);
  assert.equal(badResult.errors.length, 4);
  assert.deepEqual(
    badResult.errors.map((e) => e.lineNumber),
    [2, 3, 4, 5],
  );
});

test('6. D1 4-Col Roster Import -> Auto-create Lớp SV -> Accept List Sync -> Authoritative Name/MSSV Overwrite, RBAC & Global Block Guard', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `roster-sync-${crypto.randomUUID()}` },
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
      FIREBASE_PROJECT_ID: 'tdyquiz-roster-sync',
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

    const nowSec = Math.floor(Date.now() / 1000) - 20;
    tokens.set('tok-owner', {
      uid: 'uid-owner',
      email: 'owner@tdy.local',
      emailVerified: true,
      authTime: nowSec,
      displayName: 'Owner',
    });
    tokens.set('tok-teacher', {
      uid: 'uid-teacher',
      email: 'gv@tdy.local',
      emailVerified: true,
      authTime: nowSec,
      displayName: 'GV',
    });
    tokens.set('tok-sva', {
      uid: 'uid-sva',
      email: '241010001@huemed-univ.edu.vn',
      emailVerified: true,
      authTime: nowSec,
      displayName: 'Google Raw Name A',
    });
    tokens.set('tok-svb', {
      uid: 'uid-svb',
      email: 'ttb@gmail.com',
      emailVerified: true,
      authTime: nowSec,
      displayName: 'Google Raw Name B',
    });
    tokens.set('tok-sv-blocked', {
      uid: 'uid-sv-blocked',
      email: 'blocked@gmail.com',
      emailVerified: true,
      authTime: nowSec,
      displayName: 'Global Blocked SV',
    });
    tokens.set('tok-sv-bulk', {
      uid: 'uid-sv-bulk',
      email: 'realgoogle@gmail.com',
      emailVerified: true,
      authTime: nowSec,
      displayName: 'Real Google Display Name',
    });
    tokens.set('tok-sv-mobile', {
      uid: 'uid-sv-mobile',
      email: 'mobile.student@gmail.com',
      emailVerified: true,
      authTime: nowSec,
      displayName: 'Mobile Google Account',
    });

    assert.equal(
      (
        await callApi('/api/auth/bootstrap-owner', {
          method: 'POST',
          token: 'tok-owner',
          body: { confirmBootstrap: true, displayName: 'Owner Chính' },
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
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-teacher',
          body: { displayName: 'Giảng viên A' },
        })
      ).status,
      200,
    );

    // Mix UMS 5-column TSV (Họ lót + Tên separated) and 4-column CSV (Họ Tên single phrase)
    const rosterCsv = [
      'đd 19a\t241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn',
      'ĐD 19A, Trần Thị B, 241010002, ttb@gmail.com',
      'ĐD 19A, Lê Văn Khóa, 241010003, blocked@gmail.com',
    ].join('\n');

    // RBAC: Teacher CANNOT bulk import roster CSV/TSV (403)
    assert.equal(
      (
        await callApi('/api/teacher/student-classes/bulk-import-csv', {
          method: 'POST',
          token: 'tok-teacher',
          body: { rawText: rosterCsv, initialStatus: 'pending' },
        })
      ).status,
      403,
    );

    // Owner imports UMS TSV + CSV with initialStatus: 'pending' (ĐD 19A does NOT exist yet)
    const importRes = await callApi('/api/teacher/student-classes/bulk-import-csv', {
      method: 'POST',
      token: 'tok-owner',
      body: { rawText: rosterCsv, initialStatus: 'pending' },
    });
    assert.equal(importRes.status, 200);
    assert.equal(importRes.json.totalProcessed, 3);
    assert.equal(importRes.json.initialStatus, 'pending');
    const createdClasses = importRes.json.classSummaries as Array<{
      studentClassId: string;
      linkedClassId: string;
      code: string;
      createdNew: boolean;
      addedCount: number;
    }>;
    assert.equal(createdClasses.length, 1);
    assert.equal(createdClasses[0].code, 'ĐD 19A');
    assert.equal(createdClasses[0].createdNew, true);
    assert.equal(createdClasses[0].addedCount, 3);
    const dd19aStudentClassId = createdClasses[0].studentClassId;
    const dd19aLinkedClassId = createdClasses[0].linkedClassId;
    assert.ok(dd19aLinkedClassId);

    // Verify unified last_name / first_name persisted in student_class_members & email_allowlist
    const dbMemberA = await db
      .prepare(
        `SELECT last_name, first_name, full_name FROM student_class_members WHERE email = '241010001@huemed-univ.edu.vn' LIMIT 1`,
      )
      .first<{ last_name: string; first_name: string; full_name: string }>();
    assert.deepEqual(dbMemberA, {
      last_name: 'Nguyễn Thị Kim',
      first_name: 'Ân',
      full_name: 'Nguyễn Thị Kim Ân',
    });

    const dbMemberB = await db
      .prepare(
        `SELECT last_name, first_name, full_name FROM student_class_members WHERE email = 'ttb@gmail.com' LIMIT 1`,
      )
      .first<{ last_name: string; first_name: string; full_name: string }>();
    assert.deepEqual(dbMemberB, {
      last_name: 'Trần Thị',
      first_name: 'B',
      full_name: 'Trần Thị B',
    });

    // Verify synced into Accept List as 'pending' with unified lastName + firstName
    const allowlistPendingRes = await callApi('/api/teacher/allowlist', { token: 'tok-owner' });
    assert.equal(allowlistPendingRes.status, 200);
    const allowlistPending = allowlistPendingRes.json.entries as Array<{
      id: string;
      email: string;
      status: string;
      classId: string;
      studentCode?: string;
      lastName?: string;
      firstName?: string;
      displayName: string;
    }>;
    const nvaAllow = allowlistPending.find((e) => e.email === '241010001@huemed-univ.edu.vn');
    assert.equal(nvaAllow?.status, 'pending');
    assert.equal(nvaAllow?.classId, dd19aLinkedClassId);
    assert.equal(nvaAllow?.studentCode, '241010001');
    assert.equal(nvaAllow?.lastName, 'Nguyễn Thị Kim');
    assert.equal(nvaAllow?.firstName, 'Ân');
    assert.equal(nvaAllow?.displayName, 'Nguyễn Thị Kim Ân');

    // Student A logs in BEFORE Accept -> must be 'pending' (NOT 'unregistered')
    const svaPreInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sva',
      body: { displayName: 'Google Raw Name A' },
    });
    assert.equal(svaPreInit.status, 200);
    assert.equal(svaPreInit.json.status, 'pending');
    assert.equal((svaPreInit.json.user as { displayName: string }).displayName, 'Google Raw Name A');
    assert.deepEqual((svaPreInit.json.user as { classIds: string[] }).classIds, []);

    // Block member 3 ('blocked@gmail.com') individually and set global block on app_users after init
    const membersListRes = await callApi(
      `/api/teacher/student-classes/${dd19aStudentClassId}/members`,
      { token: 'tok-teacher' },
    );
    const membersList = membersListRes.json.members as Array<{
      id: string;
      email: string;
      status: string;
    }>;
    const blockedMember = membersList.find((m) => m.email === 'blocked@gmail.com')!;
    assert.equal(
      (
        await callApi(
          `/api/teacher/student-classes/${dd19aStudentClassId}/members/${blockedMember.id}`,
          {
            method: 'PATCH',
            token: 'tok-teacher',
            body: { status: 'blocked' },
          },
        )
      ).status,
      200,
    );

    // Log in blocked@gmail.com and globally block via Owner API to verify global block guard
    const blockedInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-blocked',
      body: { displayName: 'Global Blocked SV' },
    });
    assert.equal(blockedInit.status, 200);
    assert.equal(blockedInit.json.status, 'blocked');
    const blockedRow = await db
      .prepare(`SELECT id FROM app_users WHERE email = 'blocked@gmail.com' LIMIT 1`)
      .first<{ id: string }>();
    assert.ok(blockedRow?.id);
    assert.equal(
      (
        await callApi(`/api/owner/users/${blockedRow.id}/block`, {
          method: 'POST',
          token: 'tok-owner',
          body: { blocked: true },
        })
      ).status,
      200,
    );

    // Teacher triggers "Accept cả lớp" -> accepts pending members (nva, ttb), keeps blockedMember blocked
    const acceptAllRes = await callApi(
      `/api/teacher/student-classes/${dd19aStudentClassId}/members/accept-all`,
      {
        method: 'POST',
        token: 'tok-teacher',
      },
    );
    assert.equal(acceptAllRes.status, 200);
    assert.equal(acceptAllRes.json.acceptedCount, 2);

    // Student A (previously initialized with Google Raw Name A) re-initializes -> now active + overwritten name/MSSV + classIds
    const svaPostInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sva',
      body: { displayName: 'Google Raw Name A' },
    });
    assert.equal(svaPostInit.status, 200);
    assert.equal(svaPostInit.json.status, 'active');
    const svaUser = svaPostInit.json.user as {
      displayName: string;
      lastName?: string;
      firstName?: string;
      studentCode?: string;
      classIds: string[];
    };
    assert.equal(svaUser.displayName, 'Nguyễn Thị Kim Ân');
    assert.equal(svaUser.lastName, 'Nguyễn Thị Kim');
    assert.equal(svaUser.firstName, 'Ân');
    assert.equal(svaUser.studentCode, '241010001');
    assert.equal(svaUser.classIds.includes(dd19aLinkedClassId), true);

    // Student B logs in for the FIRST TIME after Accept -> roster name/MSSV wins over Google Raw Name B
    const svbFirstInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-svb',
      body: { displayName: 'Google Raw Name B' },
    });
    assert.equal(svbFirstInit.status, 200);
    assert.equal(svbFirstInit.json.status, 'active');
    const svbUser = svbFirstInit.json.user as {
      displayName: string;
      lastName?: string;
      firstName?: string;
      studentCode?: string;
      classIds: string[];
    };
    assert.equal(svbUser.displayName, 'Trần Thị B');
    assert.equal(svbUser.lastName, 'Trần Thị');
    assert.equal(svbUser.firstName, 'B');
    assert.equal(svbUser.studentCode, '241010002');
    assert.equal(svbUser.classIds.includes(dd19aLinkedClassId), true);

    // Mobile single-field access request auto-splits Họ Tên into last_name + first_name in D1
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-sv-mobile',
          body: { displayName: 'Mobile Google Account' },
        })
      ).status,
      200,
    );
    const mobileReqRes = await callApi('/api/access-requests', {
      method: 'POST',
      token: 'tok-sv-mobile',
      body: {
        displayName: 'Trần Minh Tuấn',
        studentCode: '241010099',
        requestedClassId: dd19aLinkedClassId,
      },
    });
    assert.equal(mobileReqRes.status, 201);
    const dbAccessReq = await db
      .prepare(
        `SELECT last_name, first_name, display_name FROM access_requests WHERE email = 'mobile.student@gmail.com' LIMIT 1`,
      )
      .first<{ last_name: string; first_name: string; display_name: string }>();
    assert.deepEqual(dbAccessReq, {
      last_name: 'Trần Minh',
      first_name: 'Tuấn',
      display_name: 'Trần Minh Tuấn',
    });
    const dbMobileUser = await db
      .prepare(
        `SELECT last_name, first_name, display_name FROM app_users WHERE email = 'mobile.student@gmail.com' LIMIT 1`,
      )
      .first<{ last_name: string; first_name: string; display_name: string }>();
    assert.deepEqual(dbMobileUser, {
      last_name: 'Trần Minh',
      first_name: 'Tuấn',
      display_name: 'Trần Minh Tuấn',
    });

    // Global block guard: Owner re-importing with initialStatus: 'active' must NOT unblock global-blocked user
    const bypassAttempt = await callApi('/api/teacher/student-classes/bulk-import-csv', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        rawText: 'ĐD 19A, Lê Văn Khóa, 241010003, blocked@gmail.com',
        initialStatus: 'active',
      },
    });
    assert.equal(bypassAttempt.status, 200);
    const blockedAfterImport = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-blocked',
      body: { displayName: 'Global Blocked SV' },
    });
    assert.equal(blockedAfterImport.json.status, 'blocked');

    // Email-prefix protection: plain bulk email add via /api/allowlist/bulk must NOT overwrite existing Google name
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-sv-bulk',
          body: { displayName: 'Real Google Display Name' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/allowlist/bulk', {
          method: 'POST',
          token: 'tok-owner',
          body: { classId: dd19aLinkedClassId, rawEmails: ['realgoogle@gmail.com'] },
        })
      ).status,
      200,
    );
    const bulkReInit = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-bulk',
      body: { displayName: 'Real Google Display Name' },
    });
    assert.equal(
      (bulkReInit.json.user as { displayName: string }).displayName,
      'Real Google Display Name',
    );
  } finally {
    await mf.dispose();
  }
});

test('7. Demo Mode UMS TSV + CSV Import & Accept All syncs unified lastName/firstName across StudentClasses -> Allowlist -> signInDemo', async () => {
  const store = new MockDemoStore(createMemoryStorage());
  const auth = new MockAuthService(store);
  const data = new MockDataService(store, auth);

  await auth.signInDemo('teacher@example.test');

  const importRes = await data.bulkImportStudentRosterCsv({
    rawText: [
      'ĐD 19A\t241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn',
      'ĐD 19A, Trần Thị Bình, 241010002, demo.sv2@gmail.com',
    ].join('\n'),
    initialStatus: 'pending',
  });
  assert.equal(importRes.totalProcessed, 2);
  assert.equal(importRes.classSummaries[0].code, 'ĐD 19A');
  assert.equal(importRes.classSummaries[0].createdNew, true);

  const studentClasses = await data.listStudentClasses();
  const dd19a = studentClasses.find((sc) => sc.code === 'ĐD 19A');
  assert.ok(dd19a);
  assert.ok(dd19a.linkedClassId);

  // Student signs in BEFORE Accept -> pending
  const preSession = await auth.signInDemo('241010001@huemed-univ.edu.vn');
  assert.equal(preSession.status, 'pending');

  // Teacher runs Accept cả lớp
  await auth.signInDemo('teacher@example.test');
  const acceptRes = await data.acceptAllPendingStudentClassMembers(dd19a.id);
  assert.equal(acceptRes.acceptedCount, 2);

  // Verify Allowlist reflects active status + linkedClassId + studentCode + unified lastName/firstName
  const allowlist = await data.listAllowlist();
  const sv1Allow = allowlist.find((e) => e.email === '241010001@huemed-univ.edu.vn');
  assert.equal(sv1Allow?.status, 'active');
  assert.equal(sv1Allow?.classId, dd19a.linkedClassId);
  assert.equal(sv1Allow?.studentCode, '241010001');
  assert.equal(sv1Allow?.lastName, 'Nguyễn Thị Kim');
  assert.equal(sv1Allow?.firstName, 'Ân');
  assert.equal(sv1Allow?.displayName, 'Nguyễn Thị Kim Ân');

  const sv2Allow = allowlist.find((e) => e.email === 'demo.sv2@gmail.com');
  assert.equal(sv2Allow?.lastName, 'Trần Thị');
  assert.equal(sv2Allow?.firstName, 'Bình');
  assert.equal(sv2Allow?.displayName, 'Trần Thị Bình');

  // Student signs in AFTER Accept -> active with unified lastName/firstName/displayName & ĐD 19A classId
  const postSession = await auth.signInDemo('241010001@huemed-univ.edu.vn');
  assert.equal(postSession.status, 'active');
  assert.equal(postSession.user?.lastName, 'Nguyễn Thị Kim');
  assert.equal(postSession.user?.firstName, 'Ân');
  assert.equal(postSession.user?.displayName, 'Nguyễn Thị Kim Ân');
  assert.equal(postSession.user?.studentCode, '241010001');
  assert.equal(postSession.user?.classIds.includes(dd19a.linkedClassId!), true);
});

test('8. Demo Mode per-lesson lock control & 20/30-question comprehensive course exam generator', async () => {
  const store = new MockDemoStore(createMemoryStorage());
  const auth = new MockAuthService(store);
  const data = new MockDataService(store, auth);

  // Teacher locks topic-research-ethics in course-research
  await auth.signInDemo('teacher@example.test');
  const lockRes = await data.updateCourseLessonLock(
    'course-research',
    'topic-research-ethics',
    true,
  );
  assert.deepEqual(lockRes.lockedTopicIds, ['topic-research-ethics']);

  // Student signs in and checks catalog
  await auth.signInDemo('sv01@example.test');
  const topics = await data.listTopics('course-research');
  const lockedTopic = topics.find((t) => t.id === 'topic-research-ethics');
  const unlockedTopic1 = topics.find((t) => t.id === 'topic-vars-design');
  const unlockedTopic3 = topics.find((t) => t.id === 'topic-research-sampling');
  assert.equal(lockedTopic?.isLocked, true);
  assert.equal(unlockedTopic1?.isLocked, false);
  assert.equal(unlockedTopic3?.isLocked, false);

  // Attempting to practice locked topic throws
  await assert.rejects(
    () => data.startAttempt({ topicId: 'topic-research-ethics' }),
    /tạm khóa/,
  );

  // Student generates 20-question and 30-question comprehensive course exam from unlocked topics (22 + 10 = 32 available questions)
  const exam20 = await data.startCourseExam({
    courseId: 'course-research',
    questionCount: 20,
    forceNew: true,
  });
  assert.equal(exam20.questions.length, 20);
  // None of the pooled questions come from locked topic-research-ethics
  assert.equal(
    exam20.questions.some((q) => q.topicId === 'topic-research-ethics'),
    false,
  );

  const exam30 = await data.startCourseExam({
    courseId: 'course-research',
    questionCount: 30,
    forceNew: true,
  });
  assert.equal(exam30.questions.length, 30);
  assert.equal(
    exam30.questions.some((q) => q.topicId === 'topic-research-ethics'),
    false,
  );
});


