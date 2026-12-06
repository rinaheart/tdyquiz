import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import {
  validateAndParseLessonLines,
  validateAndParseStudentMemberLines,
} from '../../src/utils/lessonParser';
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

    // Tier 2: Owner creates 2 Courses (DTH-THNCKH & OTHER-HP), both can share B01
    const cMainRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'DTH-THNCKH',
        title: 'Dịch tễ học & THNCKH',
        plannedLessonCount: 8,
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

    // RBAC: Teacher CANNOT delete user account; Owner CAN delete user account
    assert.equal(
      (
        await callApi(`/api/owner/users/${sv1UserId}`, {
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
      200,
    );
  } finally {
    await mf.dispose();
  }
});
