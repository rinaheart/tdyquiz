import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import type {
  CourseSection,
  TeacherAnalyticsOverviewResponse,
  TeacherAnalyticsStudentDetailResponse,
  TeacherAnalyticsStudentsResponse,
} from '../../shared/types';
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

test('Section-level Teacher RBAC & Teacher/Owner Weighted Analytics Integration', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `analytics-rbac-${crypto.randomUUID()}` },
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
      FIREBASE_PROJECT_ID: 'tdyquiz-analytics-test',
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
    tokens.set('tok-t1', {
      uid: 'uid-t1',
      email: 'gv1@tdy.local',
      emailVerified: true,
      authTime: nowSec,
    });
    tokens.set('tok-t2', {
      uid: 'uid-t2',
      email: 'gv2@tdy.local',
      emailVerified: true,
      authTime: nowSec,
    });
    tokens.set('tok-sv1', {
      uid: 'uid-sv1',
      email: 'sv1@tdy.local',
      emailVerified: true,
      authTime: nowSec,
    });
    tokens.set('tok-sv2', {
      uid: 'uid-sv2',
      email: 'sv2@tdy.local',
      emailVerified: true,
      authTime: nowSec,
    });
    tokens.set('tok-sv3', {
      uid: 'uid-sv3',
      email: 'sv3@tdy.local',
      emailVerified: true,
      authTime: nowSec,
    });

    // 1. Bootstrap owner + create Teachers T1, T2
    assert.equal(
      (
        await callApi('/api/auth/bootstrap-owner', {
          method: 'POST',
          token: 'tok-owner',
          body: { confirmBootstrap: true, displayName: 'Owner Hệ Thống' },
        })
      ).status,
      200,
    );

    const t1Assign = await callApi('/api/owner/teachers', {
      method: 'POST',
      token: 'tok-owner',
      body: { email: 'gv1@tdy.local', displayName: 'Giảng viên 1' },
    });
    assert.equal(t1Assign.status, 200);
    const t2Assign = await callApi('/api/owner/teachers', {
      method: 'POST',
      token: 'tok-owner',
      body: { email: 'gv2@tdy.local', displayName: 'Giảng viên 2' },
    });
    assert.equal(t2Assign.status, 200);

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

    const teachersListRes = await callApi('/api/owner/teachers', { token: 'tok-owner' });
    const teachersList = teachersListRes.json.teachers as Array<{ id: string; email: string }>;
    const t1UserId = teachersList.find((t) => t.email === 'gv1@tdy.local')!.id;
    const t2UserId = teachersList.find((t) => t.email === 'gv2@tdy.local')!.id;

    // 2. Owner creates 2 Student Classes & adds 3 students (sv1 & sv2 in Class A, sv3 in Class B)
    const scARes = await callApi('/api/teacher/student-classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'DD25A', name: 'Điều dưỡng 25A', declaredSize: 20 },
    });
    const scAId = (scARes.json.studentClass as { id: string }).id;
    await callApi(`/api/teacher/student-classes/${scAId}/members/bulk`, {
      method: 'POST',
      token: 'tok-owner',
      body: {
        rawText: 'SV01, Nguyễn Văn Một, sv1@tdy.local\nSV02, Trần Thị Hai, sv2@tdy.local',
      },
    });

    const scBRes = await callApi('/api/teacher/student-classes', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'DD25B', name: 'Điều dưỡng 25B', declaredSize: 20 },
    });
    const scBId = (scBRes.json.studentClass as { id: string }).id;
    await callApi(`/api/teacher/student-classes/${scBId}/members/bulk`, {
      method: 'POST',
      token: 'tok-owner',
      body: {
        rawText: 'SV03, Lê Văn Ba, sv3@tdy.local',
      },
    });

    // 3. Owner creates Course + B01, B02 + 30 published questions (15 B01, 15 B02)
    const courseRes = await callApi('/api/teacher/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'DTH', title: 'Dịch tễ học', description: 'Môn test' },
    });
    assert.equal(courseRes.status, 201);
    const courseId = (courseRes.json.course as { id: string }).id;

    const syncRes = await callApi(`/api/teacher/courses/${courseId}/lessons`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { rawLines: 'B01 - Đại cương\nB02 - Đo lường bệnh tật' },
    });
    assert.equal(syncRes.status, 200);
    const lessons = syncRes.json.lessons as Array<{
      lessonCode: string;
      backingTopicId: string;
    }>;
    const b01TopicId = lessons.find((l) => l.lessonCode === 'B01')!.backingTopicId;
    const b02TopicId = lessons.find((l) => l.lessonCode === 'B02')!.backingTopicId;

    const questionsPayload = Array.from({ length: 30 }, (_, idx) => {
      const bCode = idx < 15 ? 'B01' : 'B02';
      const seq = String(idx + 1).padStart(3, '0');
      const diff = idx % 3 === 0 ? 'easy' : idx % 3 === 1 ? 'medium' : 'hard';
      return {
        external_code: `DTH-${bCode}-${seq}`,
        question_text: `Câu ${seq} (${bCode})?`,
        option_a: 'Đáp án A',
        option_b: 'Đáp án B',
        option_c: 'Đáp án C',
        option_d: 'Đáp án D',
        correct_option: 'A',
        explanation: 'Giải thích chuẩn A.',
        difficulty: diff,
        topic: bCode,
      };
    });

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

    // 4. Owner creates 2 LHP sections: LHP1 (Class A) and LHP2 (Class B)
    const lhp1Res = await callApi('/api/teacher/sections', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'LHP-DTH-01', name: 'Dịch tễ Nhóm 1', courseId, declaredSize: 20 },
    });
    const lhp1Id = (lhp1Res.json.section as { id: string }).id;
    const lhp2Res = await callApi('/api/teacher/sections', {
      method: 'POST',
      token: 'tok-owner',
      body: { code: 'LHP-DTH-02', name: 'Dịch tễ Nhóm 2', courseId, declaredSize: 20 },
    });
    const lhp2Id = (lhp2Res.json.section as { id: string }).id;

    await callApi(`/api/teacher/sections/${lhp1Id}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId: scAId, mode: 'all' },
    });
    await callApi(`/api/teacher/sections/${lhp2Id}/enroll-from-class`, {
      method: 'POST',
      token: 'tok-owner',
      body: { studentClassId: scBId, mode: 'all' },
    });

    // 5. Assign T1 -> LHP1, T2 -> LHP2; Teacher CANNOT call PUT /api/owner/sections/:id/teachers
    assert.equal(
      (
        await callApi(`/api/owner/sections/${lhp1Id}/teachers`, {
          method: 'PUT',
          token: 'tok-t1',
          body: { teacherUserIds: [t1UserId] },
        })
      ).status,
      403,
    );

    const assignLhp1 = await callApi(`/api/owner/sections/${lhp1Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { teacherUserIds: [t1UserId] },
    });
    assert.equal(assignLhp1.status, 200);

    const assignLhp2 = await callApi(`/api/owner/sections/${lhp2Id}/teachers`, {
      method: 'PUT',
      token: 'tok-owner',
      body: { teacherUserIds: [t2UserId] },
    });
    assert.equal(assignLhp2.status, 200);

    // T1 only sees LHP1 in /api/teacher/sections
    const t1SectionsRes = await callApi('/api/teacher/sections', { token: 'tok-t1' });
    assert.equal(t1SectionsRes.status, 200);
    const t1Sections = t1SectionsRes.json.sections as CourseSection[];
    assert.deepEqual(
      t1Sections.map((s) => s.id),
      [lhp1Id],
    );
    assert.equal(t1Sections[0].assignedTeachers?.[0]?.teacherUserId, t1UserId);

    // Owner sees BOTH LHP1 & LHP2
    const ownerSectionsRes = await callApi('/api/teacher/sections', { token: 'tok-owner' });
    assert.equal((ownerSectionsRes.json.sections as CourseSection[]).length, 2);

    // T1 gets 403 when querying LHP2 analytics
    assert.equal(
      (
        await callApi(`/api/teacher/analytics/overview?sectionId=${lhp2Id}`, {
          token: 'tok-t1',
        })
      ).status,
      403,
    );

    // 6. Initialize SV1 & SV3, and simulate exact weighted attempts:
    //    SV1 (in LHP1):
    //      - Practice attempt on B01 (10 questions): 10/10 correct (100%)
    //      - Exam attempt across course (20 questions): 10/20 correct (50%)
    //      -> mode=practice: 10/10 = 100%, bestScore = 100%
    //      -> mode=all: (10+10)/(10+20) = 20/30 = 66.7%, bestScore = 100%
    //    SV2 (in LHP1): 0 attempts (not_started)
    //    SV3 (in LHP2): Practice attempt on B02 (10 questions): 4/10 correct (40%, at_risk)
    await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv1',
      body: { displayName: 'Nguyễn Văn Một' },
    });
    await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv3',
      body: { displayName: 'Lê Văn Ba' },
    });

    // SV1 Practice 10q -> 10/10 correct
    const sv1PracStart = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sv1',
      body: {
        topicId: b01TopicId,
        questionCount: 10,
        easyRatio: 30,
        mediumRatio: 40,
        hardRatio: 30,
      },
    });
    assert.equal(sv1PracStart.status, 201);
    const sv1PracId = (sv1PracStart.json.attempt as { id: string }).id;
    const sv1PracQs = sv1PracStart.json.questions as Array<{ id: string }>;
    assert.equal(sv1PracQs.length, 10);
    for (const q of sv1PracQs) {
      await callApi(`/api/attempts/${sv1PracId}/responses/${q.id}`, {
        method: 'PUT',
        token: 'tok-sv1',
        body: { selectedOptionId: 'A', clientRevision: 1 },
      });
    }
    assert.equal(
      (
        await callApi(`/api/attempts/${sv1PracId}/submit`, {
          method: 'POST',
          token: 'tok-sv1',
        })
      ).status,
      200,
    );

    // SV1 Exam 20q -> 10/20 correct (first 10 'A', next 10 'B')
    const sv1ExamStart = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-sv1',
      body: { courseId, questionCount: 20, forceNew: true },
    });
    assert.equal(sv1ExamStart.status, 201);
    const sv1ExamId = (sv1ExamStart.json.attempt as { id: string }).id;
    const sv1ExamQs = sv1ExamStart.json.questions as Array<{ id: string }>;
    assert.equal(sv1ExamQs.length, 20);
    for (let i = 0; i < sv1ExamQs.length; i++) {
      await callApi(`/api/attempts/${sv1ExamId}/responses/${sv1ExamQs[i].id}`, {
        method: 'PUT',
        token: 'tok-sv1',
        body: { selectedOptionId: i < 10 ? 'A' : 'B', clientRevision: 1 },
      });
    }
    assert.equal(
      (
        await callApi(`/api/attempts/${sv1ExamId}/submit`, {
          method: 'POST',
          token: 'tok-sv1',
        })
      ).status,
      200,
    );

    // SV3 Practice 10q -> 4/10 correct
    const sv3PracStart = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sv3',
      body: {
        topicId: b02TopicId,
        questionCount: 10,
        easyRatio: 30,
        mediumRatio: 40,
        hardRatio: 30,
      },
    });
    assert.equal(sv3PracStart.status, 201);
    const sv3PracId = (sv3PracStart.json.attempt as { id: string }).id;
    const sv3PracQs = sv3PracStart.json.questions as Array<{ id: string }>;
    for (let i = 0; i < sv3PracQs.length; i++) {
      await callApi(`/api/attempts/${sv3PracId}/responses/${sv3PracQs[i].id}`, {
        method: 'PUT',
        token: 'tok-sv3',
        body: { selectedOptionId: i < 4 ? 'A' : 'C', clientRevision: 1 },
      });
    }
    assert.equal(
      (
        await callApi(`/api/attempts/${sv3PracId}/submit`, {
          method: 'POST',
          token: 'tok-sv3',
        })
      ).status,
      200,
    );

    // 7. Verify T1 Analytics Overview (default mode=practice -> excludes SV1's exam & excludes LHP2/SV3)
    const t1OverviewRes = await callApi('/api/teacher/analytics/overview', {
      token: 'tok-t1',
    });
    assert.equal(t1OverviewRes.status, 200);
    const t1Overview = t1OverviewRes.json as unknown as TeacherAnalyticsOverviewResponse;
    assert.equal(t1Overview.appliedFilter.mode, 'practice');
    assert.equal(t1Overview.kpi.totalStudents, 2); // SV1 + SV2
    assert.equal(t1Overview.kpi.participatedStudents, 1);
    assert.equal(t1Overview.kpi.notStartedStudents, 1);
    assert.equal(t1Overview.kpi.totalSubmittedAttempts, 1); // Only SV1 practice
    assert.equal(t1Overview.kpi.weightedAccuracyPercent, 100);
    assert.equal(t1Overview.kpi.avgBestScorePercent, 100);
    assert.deepEqual(
      t1Overview.bySection.map((s) => s.sectionId),
      [lhp1Id],
    );

    // 8. Verify T1 Analytics Overview with mode=all -> weighted accuracy (10+10)/(10+20) = 66.7%, bestScore = 100%
    const t1AllRes = await callApi('/api/teacher/analytics/overview?mode=all', {
      token: 'tok-t1',
    });
    assert.equal(t1AllRes.status, 200);
    const t1All = t1AllRes.json as unknown as TeacherAnalyticsOverviewResponse;
    assert.equal(t1All.kpi.totalSubmittedAttempts, 2);
    assert.equal(t1All.kpi.totalQuestionsAnswered, 30);
    assert.equal(t1All.kpi.totalCorrectAnswers, 20);
    assert.equal(t1All.kpi.weightedAccuracyPercent, 66.7);
    assert.equal(t1All.kpi.avgBestScorePercent, 100);

    // 9. Verify Owner Overview sees ALL 3 students across both LHP1 & LHP2
    const ownerOverviewRes = await callApi('/api/teacher/analytics/overview?mode=practice', {
      token: 'tok-owner',
    });
    assert.equal(ownerOverviewRes.status, 200);
    const ownerOv = ownerOverviewRes.json as unknown as TeacherAnalyticsOverviewResponse;
    assert.equal(ownerOv.kpi.totalStudents, 3);
    assert.equal(ownerOv.kpi.participatedStudents, 2);
    assert.equal(ownerOv.kpi.notStartedStudents, 1);
    assert.equal(ownerOv.kpi.totalCorrectAnswers, 14); // 10 + 4
    assert.equal(ownerOv.kpi.totalQuestionsAnswered, 20); // 10 + 10
    assert.equal(ownerOv.kpi.weightedAccuracyPercent, 70);
    assert.equal(ownerOv.bySection.length, 2);
    assert.equal(ownerOv.byStudentClass.length, 2);

    // 10. Verify Student list buckets & Student Detail per-lesson breakdown
    const t1StudentsRes = await callApi('/api/teacher/analytics/students?mode=all', {
      token: 'tok-t1',
    });
    assert.equal(t1StudentsRes.status, 200);
    const t1Students = t1StudentsRes.json as unknown as TeacherAnalyticsStudentsResponse;
    assert.equal(t1Students.summaryCounts.all, 2);
    assert.equal(t1Students.summaryCounts.not_started, 1);
    assert.equal(t1Students.summaryCounts.passed, 1); // SV1 bestScore = 100 -> passed

    // T1 CANNOT access SV3 detail (404 outside scope)
    assert.equal(
      (
        await callApi('/api/teacher/analytics/students/sv3%40tdy.local', {
          token: 'tok-t1',
        })
      ).status,
      404,
    );

    // T1 CAN access SV1 detail & sees B01 + B02 lesson rows
    const sv1DetailRes = await callApi(
      '/api/teacher/analytics/students/sv1%40tdy.local?mode=practice',
      { token: 'tok-t1' },
    );
    assert.equal(sv1DetailRes.status, 200);
    const sv1Detail = sv1DetailRes.json as unknown as TeacherAnalyticsStudentDetailResponse;
    assert.equal(sv1Detail.student.email, 'sv1@tdy.local');
    assert.equal(sv1Detail.lessons.length, 2);
    const b01Item = sv1Detail.lessons.find((l) => l.lessonCode === 'B01')!;
    const b02Item = sv1Detail.lessons.find((l) => l.lessonCode === 'B02')!;
    assert.equal(b01Item.weightedAccuracyPercent, 100);
    assert.equal(b02Item.submittedAttemptsCount, 0);
  } finally {
    await mf.dispose();
  }
});
