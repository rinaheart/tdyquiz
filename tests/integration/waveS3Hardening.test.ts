import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import type {
  ActiveAttemptPayload,
  AttemptResultPayload,
  SaveResponseResult,
  StudentBookmarksSummary,
  StudentDashboardSummary,
  StudentWrongQuestionsSummary,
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

test('Wave S3: Migration 0012 readiness, immediateFeedback atomic lock & anti-leakage, exam enforcement, bookmarks CRUD/isolation/3-level lock, and bookmarked-review attempts', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `wave-s3-${crypto.randomUUID()}` },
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
      FIREBASE_PROJECT_ID: 'tdyquiz-waves3-test',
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
          options?.body !== undefined
            ? JSON.stringify(options.body)
            : undefined,
      });
      const res = await handleApiRequest(req, env, { tokenVerifier: verifier, db });
      const text = await res.text();
      const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      return { status: res.status, json, rawText: text };
    };

    // 1. /api/ready verifies schema0012
    const readyRes = await callApi('/api/ready');
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.json.ready, true);
    const checks = readyRes.json.checks as Record<string, boolean>;
    assert.equal(checks.schema0012, true);

    // 2. Bootstrap owner + create class, course, 2 lessons/topics, 20 published questions, and 2 students
    tokens.set('tok-owner', {
      uid: 'uid-owner',
      email: 'owner@tdy.local',
      emailVerified: true,
      authTime: 1_700_000_500,
    });
    assert.equal(
      (
        await callApi('/api/auth/bootstrap-owner', {
          method: 'POST',
          token: 'tok-owner',
          body: { confirmBootstrap: true, displayName: 'Owner S3' },
        })
      ).status,
      200,
    );

    const createClass = await callApi('/api/classes', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'YK25S3',
        name: 'Y khoa K25 S3',
        academicYear: '2026-2027',
        description: 'Wave S3 integration class',
      },
    });
    assert.equal(createClass.status, 201);
    const classId = (createClass.json.class as { id: string }).id;

    const createCourse = await callApi('/api/owner/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'BIO-S3',
        title: 'Sinh lý học S3',
        description: 'Học phần kiểm thử Wave S3',
        instructorName: 'PGS.TS. Owner S3',
        classIds: [classId],
      },
    });
    assert.equal(createCourse.status, 201);
    const courseId = (createCourse.json.course as { id: string }).id;

    const syncLessons = await callApi(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons`,
      {
        method: 'PUT',
        token: 'tok-owner',
        body: {
          rawLines: 'B01 - Sinh lý màng tế bào\nB02 - Sinh lý hô hấp',
        },
      },
    );
    assert.equal(syncLessons.status, 200);

    const lessonsRes = await callApi(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons`,
      { token: 'tok-owner' },
    );
    assert.equal(lessonsRes.status, 200);
    const lessons = lessonsRes.json.lessons as Array<{
      id: string;
      lessonCode: string;
      backingTopicId: string;
    }>;
    assert.equal(lessons.length, 2);
    const topic1Id = lessons[0].backingTopicId;
    const topic2Id = lessons[1].backingTopicId;

    const createQuestion = async (
      topicId: string,
      extCode: string,
      stem: string,
      correctOptionId: 'A' | 'B' | 'C' | 'D',
      explanation: string,
    ) => {
      const res = await callApi('/api/teacher/questions', {
        method: 'POST',
        token: 'tok-owner',
        body: {
          topicId,
          externalCode: extCode,
          difficulty: 'medium',
          stem,
          options: [
            { id: 'A', text: 'Phương án A' },
            { id: 'B', text: 'Phương án B' },
            { id: 'C', text: 'Phương án C' },
            { id: 'D', text: 'Phương án D' },
          ],
          correctOptionId,
          explanation,
          status: 'published',
        },
      });
      assert.equal(res.status, 201);
      return res.json.question as { id: string; correctOptionId: string };
    };

    const q1 = await createQuestion(
      topic1Id,
      'S3-Q01',
      'Câu hỏi S3 số 1 về kênh natri?',
      'A',
      'SECRET_EXPL_Q01_UNIQUE',
    );
    const q2 = await createQuestion(
      topic1Id,
      'S3-Q02',
      'Câu hỏi S3 số 2 về bơm Na/K ATPase?',
      'B',
      'SECRET_EXPL_Q02_UNIQUE',
    );
    const q3 = await createQuestion(
      topic2Id,
      'S3-Q03',
      'Câu hỏi S3 số 3 về surfactant phế nang?',
      'C',
      'SECRET_EXPL_Q03_UNIQUE',
    );

    // Add 18 more questions in topic1 so exam mode (20 questions) has >= 20 available questions
    for (let i = 4; i <= 21; i += 1) {
      await createQuestion(
        topic1Id,
        `S3-Q${String(i).padStart(2, '0')}`,
        `Câu hỏi bổ sung S3 số ${i}?`,
        'A',
        `SECRET_EXPL_Q${String(i).padStart(2, '0')}_UNIQUE`,
      );
    }

    for (const st of [
      { email: 'sva@tdy.local', name: 'Sinh viên A', code: 'S3A001' },
      { email: 'svb@tdy.local', name: 'Sinh viên B', code: 'S3B002' },
    ]) {
      const addAl = await callApi('/api/teacher/allowlist', {
        method: 'POST',
        token: 'tok-owner',
        body: {
          email: st.email,
          displayName: st.name,
          studentCode: st.code,
          classId,
          role: 'student',
          status: 'active',
        },
      });
      assert.equal(addAl.status, 201);
    }

    tokens.set('tok-sva', {
      uid: 'uid-sva',
      email: 'sva@tdy.local',
      emailVerified: true,
      authTime: 1_700_000_510,
    });
    tokens.set('tok-svb', {
      uid: 'uid-svb',
      email: 'svb@tdy.local',
      emailVerified: true,
      authTime: 1_700_000_520,
    });

    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-sva',
          body: { displayName: 'Sinh viên A' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-svb',
          body: { displayName: 'Sinh viên B' },
        })
      ).status,
      200,
    );

    // ------------------------------------------------------------------
    // 3. Practice immediateFeedback: true — zero leak before answering,
    //    atomic lock on first answer, reload only returns answered feedback
    // ------------------------------------------------------------------
    const startPractice = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sva',
      body: {
        topicId: topic1Id,
        config: {
          questionCount: 2,
          ratios: { easy: 0, medium: 100, hard: 0 },
          immediateFeedback: true,
        },
      },
    });
    assert.equal(startPractice.status, 201);
    assert.equal(startPractice.rawText.includes('correctOptionId'), false);
    assert.equal(startPractice.rawText.includes('SECRET_EXPL_'), false);

    const practiceAtt = startPractice.json as unknown as ActiveAttemptPayload;
    assert.equal(practiceAtt.attempt.mode, 'practice');
    assert.equal(practiceAtt.attempt.config.immediateFeedback, true);
    assert.equal(practiceAtt.questions.length, 2);
    assert.deepEqual(practiceAtt.feedbackByQuestionId ?? {}, {});

    const firstQ = practiceAtt.questions[0];
    const secondQ = practiceAtt.questions[1];

    // Before answering, GET /api/attempts/:id must NOT leak any answer key or explanation
    const getBeforeAnswer = await callApi(`/api/attempts/${practiceAtt.attempt.id}`, {
      token: 'tok-sva',
    });
    assert.equal(getBeforeAnswer.status, 200);
    assert.equal(getBeforeAnswer.rawText.includes('correctOptionId'), false);
    assert.equal(getBeforeAnswer.rawText.includes('SECRET_EXPL_'), false);

    // Pick first option on firstQ
    const chosenFirstOpt = firstQ.options[0].id;
    const altFirstOpt = firstQ.options[1].id;
    const save1 = await callApi(`/api/attempts/${practiceAtt.attempt.id}/responses`, {
      method: 'PUT',
      token: 'tok-sva',
      body: {
        questionId: firstQ.id,
        selectedOptionId: chosenFirstOpt,
        clientRevision: 1,
      },
    });
    assert.equal(save1.status, 200);
    const save1Result = save1.json as unknown as SaveResponseResult;
    assert.equal(save1Result.applied, true);
    assert.equal(save1Result.locked, true);
    assert.equal(save1Result.response.selectedOptionId, chosenFirstOpt);
    assert.ok(save1Result.feedback, 'immediateFeedback must return feedback on first answer');
    assert.equal(save1Result.feedback.locked, true);
    assert.ok(save1Result.feedback.correctOptionId);
    assert.ok(save1Result.feedback.explanation.includes('SECRET_EXPL_'));

    // Reloading GET /api/attempts/:id returns feedback ONLY for firstQ, NEVER for unanswered secondQ
    const getAfterFirst = await callApi(`/api/attempts/${practiceAtt.attempt.id}`, {
      token: 'tok-sva',
    });
    assert.equal(getAfterFirst.status, 200);
    const reloadedAtt = getAfterFirst.json as unknown as ActiveAttemptPayload;
    assert.ok(reloadedAtt.feedbackByQuestionId?.[firstQ.id]);
    assert.equal(reloadedAtt.feedbackByQuestionId?.[firstQ.id]?.locked, true);
    assert.equal(reloadedAtt.feedbackByQuestionId?.[secondQ.id], undefined);

    // Attempt to overwrite firstQ with a different option MUST be rejected by atomic lock
    const overwriteAttempt = await callApi(
      `/api/attempts/${practiceAtt.attempt.id}/responses`,
      {
        method: 'PUT',
        token: 'tok-sva',
        body: {
          questionId: firstQ.id,
          selectedOptionId: altFirstOpt,
          clientRevision: 2,
        },
      },
    );
    assert.equal(overwriteAttempt.status, 200);
    const overwriteRes = overwriteAttempt.json as unknown as SaveResponseResult;
    assert.equal(overwriteRes.applied, false);
    assert.equal(overwriteRes.locked, true);
    assert.equal(overwriteRes.response.selectedOptionId, chosenFirstOpt);
    assert.equal(
      overwriteRes.feedback?.correctOptionId,
      save1Result.feedback.correctOptionId,
    );

    // Submit practice attempt and confirm graded selection matches locked first choice
    const submitPractice = await callApi(
      `/api/attempts/${practiceAtt.attempt.id}/submit`,
      {
        method: 'POST',
        token: 'tok-sva',
        body: {},
      },
    );
    assert.equal(submitPractice.status, 200);
    const practiceResult = submitPractice.json as unknown as AttemptResultPayload;
    const gradedFirst = practiceResult.items.find(
      (item) => item.questionId === firstQ.id,
    );
    assert.ok(gradedFirst);
    assert.equal(gradedFirst.selectedOptionId, chosenFirstOpt);

    // ------------------------------------------------------------------
    // 4. Exam mode hard-forces immediateFeedback = false (even if client sends true!)
    // ------------------------------------------------------------------
    const startExam = await callApi('/api/attempts/start-course-exam', {
      method: 'POST',
      token: 'tok-sva',
      body: {
        courseId,
        questionCount: 20,
        immediateFeedback: true,
      },
    });
    assert.equal(startExam.status, 201);
    assert.equal(startExam.rawText.includes('correctOptionId'), false);
    assert.equal(startExam.rawText.includes('SECRET_EXPL_'), false);

    const examAtt = startExam.json as unknown as ActiveAttemptPayload;
    assert.equal(examAtt.attempt.mode, 'exam');
    assert.equal(examAtt.attempt.config.immediateFeedback, false);

    const examQ = examAtt.questions[0];
    const examSave1 = await callApi(`/api/attempts/${examAtt.attempt.id}/responses`, {
      method: 'PUT',
      token: 'tok-sva',
      body: {
        questionId: examQ.id,
        selectedOptionId: examQ.options[0].id,
        clientRevision: 1,
      },
    });
    assert.equal(examSave1.status, 200);
    assert.equal(examSave1.rawText.includes('correctOptionId'), false);
    assert.equal(examSave1.rawText.includes('SECRET_EXPL_'), false);
    const examSave1Res = examSave1.json as unknown as SaveResponseResult;
    assert.equal(examSave1Res.feedback, undefined);
    assert.equal(examSave1Res.locked, undefined);

    // Student CAN change answer in exam mode before submit
    const examSave2 = await callApi(`/api/attempts/${examAtt.attempt.id}/responses`, {
      method: 'PUT',
      token: 'tok-sva',
      body: {
        questionId: examQ.id,
        selectedOptionId: examQ.options[1].id,
        clientRevision: 2,
      },
    });
    assert.equal(examSave2.status, 200);
    const examSave2Res = examSave2.json as unknown as SaveResponseResult;
    assert.equal(examSave2Res.applied, true);
    assert.equal(examSave2Res.response.selectedOptionId, examQ.options[1].id);
    assert.equal(examSave2Res.feedback, undefined);

    // Submit exam to clean up active exam attempt
    assert.equal(
      (
        await callApi(`/api/attempts/${examAtt.attempt.id}/submit`, {
          method: 'POST',
          token: 'tok-sva',
          body: {},
        })
      ).status,
      200,
    );

    // ------------------------------------------------------------------
    // 5. Bookmarks CRUD, note <= 200 validation, zero answer leakage,
    //    user isolation, and 3-level topic lock enforcement
    // ------------------------------------------------------------------
    // Empty bookmarked review must return 409 INSUFFICIENT_QUESTIONS
    const emptyBookmarkedStart = await callApi('/api/attempts/start-bookmarked-review', {
      method: 'POST',
      token: 'tok-sva',
      body: { courseId, questionCount: 10 },
    });
    assert.equal(emptyBookmarkedStart.status, 409);
    const emptyErr = emptyBookmarkedStart.json.error as {
      code?: string;
      message?: string;
    };
    assert.equal(emptyErr.code, 'INSUFFICIENT_QUESTIONS');
    assert.equal(
      emptyErr.message,
      'Bạn chưa lưu câu hỏi nào trong học phần này.',
    );

    // Reject note > 200 chars with HTTP 400
    const tooLongNoteRes = await callApi(
      `/api/student/bookmarks/${encodeURIComponent(q1.id)}`,
      {
        method: 'PUT',
        token: 'tok-sva',
        body: { note: 'x'.repeat(201) },
      },
    );
    assert.equal(tooLongNoteRes.status, 400);

    // Save Q1 (with note <= 200) and Q3 (in topic2)
    const putB1 = await callApi(
      `/api/student/bookmarks/${encodeURIComponent(q1.id)}`,
      {
        method: 'PUT',
        token: 'tok-sva',
        body: { note: 'Cần ôn kỹ cơ chế khử cực kênh Na+.' },
      },
    );
    assert.equal(putB1.status, 200);
    assert.equal(putB1.rawText.includes('correctOptionId'), false);
    assert.equal(putB1.rawText.includes('SECRET_EXPL_'), false);

    const putB3 = await callApi(
      `/api/student/bookmarks/${encodeURIComponent(q3.id)}`,
      {
        method: 'PUT',
        token: 'tok-sva',
        body: { note: 'Surfactant giảm sức căng bề mặt.' },
      },
    );
    assert.equal(putB3.status, 200);

    // Dashboard reports bookmarkedQuestionsCount === 2
    const dashA = await callApi('/api/student/dashboard', { token: 'tok-sva' });
    assert.equal(dashA.status, 200);
    assert.equal(
      (dashA.json as unknown as StudentDashboardSummary).bookmarkedQuestionsCount,
      2,
    );

    // GET /api/student/bookmarks lists Q1 & Q3 with zero answer-key leakage
    const listA = await callApi('/api/student/bookmarks', { token: 'tok-sva' });
    assert.equal(listA.status, 200);
    assert.equal(listA.rawText.includes('correctOptionId'), false);
    assert.equal(listA.rawText.includes('SECRET_EXPL_'), false);
    const bookmarksA = listA.json as unknown as StudentBookmarksSummary;
    assert.equal(bookmarksA.totalCount, 2);
    assert.equal(bookmarksA.byCourse.length, 1);
    assert.equal(bookmarksA.byCourse[0].count, 2);

    // User isolation: Student B sees 0 bookmarks, and deleting Q1 as SV B does NOT touch SV A
    const listB = await callApi('/api/student/bookmarks', { token: 'tok-svb' });
    assert.equal(listB.status, 200);
    assert.equal((listB.json as unknown as StudentBookmarksSummary).totalCount, 0);

    const deleteB = await callApi(
      `/api/student/bookmarks/${encodeURIComponent(q1.id)}`,
      { method: 'DELETE', token: 'tok-svb' },
    );
    assert.equal(deleteB.status, 200);

    const listAAfterBDelete = await callApi('/api/student/bookmarks', {
      token: 'tok-sva',
    });
    assert.equal(
      (listAAfterBDelete.json as unknown as StudentBookmarksSummary).totalCount,
      2,
    );

    // 3-level topic lock: lock topic2 -> Q3 disappears from SV A's bookmarks and PUT Q3 returns 403
    const lockTopic2 = await callApi(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(topic2Id)}/lock`,
      {
        method: 'PATCH',
        token: 'tok-owner',
        body: { isLocked: true },
      },
    );
    assert.equal(lockTopic2.status, 200);

    const listAAfterLock = await callApi('/api/student/bookmarks', {
      token: 'tok-sva',
    });
    assert.equal(listAAfterLock.status, 200);
    const lockedBookmarksA = listAAfterLock.json as unknown as StudentBookmarksSummary;
    assert.equal(lockedBookmarksA.totalCount, 1);
    assert.deepEqual(
      lockedBookmarksA.items.map((item) => item.questionId),
      [q1.id],
    );

    const putLockedQ3 = await callApi(
      `/api/student/bookmarks/${encodeURIComponent(q3.id)}`,
      {
        method: 'PUT',
        token: 'tok-sva',
        body: { note: 'Không được phép lưu câu bị khóa' },
      },
    );
    assert.equal(putLockedQ3.status, 403);

    // ------------------------------------------------------------------
    // 6. Bookmarked review attempt + immediateFeedback + Wave S1 discard + Wave S2 stats
    // ------------------------------------------------------------------
    const startBm1 = await callApi('/api/attempts/start-bookmarked-review', {
      method: 'POST',
      token: 'tok-sva',
      body: { courseId, questionCount: 10, immediateFeedback: true },
    });
    assert.equal(startBm1.status, 201);
    assert.equal(startBm1.rawText.includes('correctOptionId'), false);
    assert.equal(startBm1.rawText.includes('SECRET_EXPL_Q01_UNIQUE'), false);
    const bmAtt1 = startBm1.json as unknown as ActiveAttemptPayload;
    assert.equal(bmAtt1.attempt.mode, 'practice');
    assert.equal(bmAtt1.attempt.topicId, `topic-bookmarked-review-${courseId}`);
    assert.equal(bmAtt1.attempt.config.immediateFeedback, true);
    assert.equal(bmAtt1.attempt.config.reviewType, 'bookmarked_review');
    assert.deepEqual(
      bmAtt1.questions.map((q) => q.id),
      [q1.id],
    );

    // Discard bookmarked review attempt cleanly (Wave S1 compatibility)
    const discardBm1 = await callApi(
      `/api/attempts/${bmAtt1.attempt.id}/discard`,
      { method: 'DELETE', token: 'tok-sva' },
    );
    assert.equal(discardBm1.status, 200);

    // Start new bookmarked review attempt, answer Q1 wrong, submit -> updates Wave S2 user_question_stats
    const startBm2 = await callApi('/api/attempts/start-bookmarked-review', {
      method: 'POST',
      token: 'tok-sva',
      body: { courseId, questionCount: 10, immediateFeedback: true, forceNew: true },
    });
    assert.equal(startBm2.status, 201);
    const bmAtt2 = startBm2.json as unknown as ActiveAttemptPayload;
    const bmQ1 = bmAtt2.questions[0];
    const wrongOpt = bmQ1.options.find((o) => o.text === 'Phương án B');
    assert.ok(wrongOpt);

    const bmSave = await callApi(`/api/attempts/${bmAtt2.attempt.id}/responses`, {
      method: 'PUT',
      token: 'tok-sva',
      body: {
        questionId: bmQ1.id,
        selectedOptionId: wrongOpt.id,
        clientRevision: 1,
      },
    });
    assert.equal(bmSave.status, 200);
    const bmSaveRes = bmSave.json as unknown as SaveResponseResult;
    assert.equal(bmSaveRes.locked, true);
    assert.equal(bmSaveRes.feedback?.isCorrect, false);
    assert.equal(bmSaveRes.feedback?.explanation, 'SECRET_EXPL_Q01_UNIQUE');

    const bmSubmit = await callApi(`/api/attempts/${bmAtt2.attempt.id}/submit`, {
      method: 'POST',
      token: 'tok-sva',
      body: {},
    });
    assert.equal(bmSubmit.status, 200);

    // Wave S2 wrong-questions reflects Q1 wrong answer
    const wrongAfterBm = await callApi('/api/student/wrong-questions', {
      token: 'tok-sva',
    });
    assert.equal(wrongAfterBm.status, 200);
    const wrongSummary = wrongAfterBm.json as unknown as StudentWrongQuestionsSummary;
    assert.ok(wrongSummary.items.some((item) => item.questionId === q1.id));

    // DELETE bookmark is idempotent
    const del1 = await callApi(
      `/api/student/bookmarks/${encodeURIComponent(q1.id)}`,
      { method: 'DELETE', token: 'tok-sva' },
    );
    assert.equal(del1.status, 200);
    const del2 = await callApi(
      `/api/student/bookmarks/${encodeURIComponent(q1.id)}`,
      { method: 'DELETE', token: 'tok-sva' },
    );
    assert.equal(del2.status, 200);

    const listFinal = await callApi('/api/student/bookmarks', { token: 'tok-sva' });
    assert.equal((listFinal.json as unknown as StudentBookmarksSummary).totalCount, 0);
  } finally {
    await mf.dispose();
  }
});
