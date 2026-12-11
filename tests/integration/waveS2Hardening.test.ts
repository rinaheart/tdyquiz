import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import type {
  ActiveAttemptPayload,
  StudentDashboardSummary,
  StudentQuestionFlagPageResponse,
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

test('Wave S2: Migration 0011 readiness, atomic user_question_stats, wrong-questions review graduation & 3-level lock, and student question-flags isolation', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `wave-s2-${crypto.randomUUID()}` },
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
      FIREBASE_PROJECT_ID: 'tdyquiz-waves2-test',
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

    // 1. /api/ready verifies schema0011
    const readyRes = await callApi('/api/ready');
    assert.equal(readyRes.status, 200);
    assert.equal(readyRes.json.ready, true);
    const checks = readyRes.json.checks as Record<string, boolean>;
    assert.equal(checks.schema0011, true);

    // 2. Bootstrap owner + create class, course, 2 lessons/topics, 3 published questions, and 2 students
    tokens.set('tok-owner', {
      uid: 'uid-owner',
      email: 'owner@tdy.local',
      emailVerified: true,
      authTime: 1_700_000_500,
    });
    const initOwner = await callApi('/api/auth/bootstrap-owner', {
      method: 'POST',
      token: 'tok-owner',
      body: { confirmBootstrap: true, displayName: 'Owner S2' },
    });
    assert.equal(initOwner.status, 200);

    const createClass = await callApi('/api/classes', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'YK25S2',
        name: 'Y khoa K25 S2',
        academicYear: '2026-2027',
        description: 'Wave S2 integration class',
      },
    });
    assert.equal(createClass.status, 201);
    const classId = (createClass.json.class as { id: string }).id;

    const createCourse = await callApi('/api/owner/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'BIO-S2',
        title: 'Sinh học phân tử S2',
        description: 'Học phần kiểm thử Wave S2',
        instructorName: 'PGS.TS. Owner S2',
        classIds: [classId],
      },
    });
    assert.equal(createCourse.status, 201);
    const courseId = (createCourse.json.course as { id: string }).id;

    // Sync 2 lessons (creates 2 backing topics automatically)
    const syncLessons = await callApi(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons`,
      {
        method: 'PUT',
        token: 'tok-owner',
        body: {
          rawLines: 'B01 - Cấu trúc DNA\nB02 - Phiên mã và dịch mã',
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

    // Create 2 published questions in topic1 and 1 published question in topic2
    const createQuestion = async (
      topicId: string,
      extCode: string,
      stem: string,
      correctIndex: number,
    ) => {
      const options = [
        { id: 'A', text: 'Phương án A' },
        { id: 'B', text: 'Phương án B' },
        { id: 'C', text: 'Phương án C' },
        { id: 'D', text: 'Phương án D' },
      ];
      const res = await callApi('/api/teacher/questions', {
        method: 'POST',
        token: 'tok-owner',
        body: {
          topicId,
          externalCode: extCode,
          difficulty: 'medium',
          stem,
          options,
          correctOptionId: options[correctIndex].id,
          explanation: 'Giải thích chuẩn bí mật.',
          status: 'published',
        },
      });
      assert.equal(res.status, 201);
      return (res.json.question as { id: string; correctOptionId: string });
    };

    const q1 = await createQuestion(topic1Id, 'S2-Q1', 'Câu hỏi S2 số 1 về DNA?', 0);
    const q2 = await createQuestion(topic1Id, 'S2-Q2', 'Câu hỏi S2 số 2 về RNA?', 1);
    const q3 = await createQuestion(topic2Id, 'S2-Q3', 'Câu hỏi S2 số 3 về Ribosome?', 2);

    // Allowlist Student A & Student B
    for (const st of [
      { email: 'sva@tdy.local', name: 'Sinh viên A', code: 'S2A001' },
      { email: 'svb@tdy.local', name: 'Sinh viên B', code: 'S2B002' },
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

    // 3. Student A starts practice on Topic 1, answers Q1 wrong and Q2 right, submits twice (idempotent)
    const start1 = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sva',
      body: {
        topicId: topic1Id,
        config: { questionCount: 2, ratios: { easy: 0, medium: 100, hard: 0 } },
      },
    });
    assert.equal(start1.status, 201);
    const att1 = start1.json as unknown as ActiveAttemptPayload;
    assert.equal(att1.questions.length, 2);

    const optIdByText = (qId: string, optText: string) => {
      const q = att1.questions.find((item) => item.id === qId);
      assert.ok(q);
      const opt = q.options.find((o) => o.text === optText);
      assert.ok(opt);
      return opt.id;
    };

    // Q1 correct is Phương án A -> pick Phương án B (wrong)
    assert.equal(
      (
        await callApi(`/api/attempts/${att1.attempt.id}/responses`, {
          method: 'PUT',
          token: 'tok-sva',
          body: {
            questionId: q1.id,
            selectedOptionId: optIdByText(q1.id, 'Phương án B'),
            clientRevision: 1,
          },
        })
      ).status,
      200,
    );
    // Q2 correct is Phương án B -> pick Phương án B (correct)
    assert.equal(
      (
        await callApi(`/api/attempts/${att1.attempt.id}/responses`, {
          method: 'PUT',
          token: 'tok-sva',
          body: {
            questionId: q2.id,
            selectedOptionId: optIdByText(q2.id, 'Phương án B'),
            clientRevision: 1,
          },
        })
      ).status,
      200,
    );

    const submit1a = await callApi(`/api/attempts/${att1.attempt.id}/submit`, {
      method: 'POST',
      token: 'tok-sva',
      body: {},
    });
    assert.equal(submit1a.status, 200);

    // Idempotent repeat submit must NOT double-count user_question_stats
    const submit1b = await callApi(`/api/attempts/${att1.attempt.id}/submit`, {
      method: 'POST',
      token: 'tok-sva',
      body: {},
    });
    assert.equal(submit1b.status, 200);

    // Also answer Q3 wrong on Topic 2 so we have wrong questions across 2 topics
    const start2 = await callApi('/api/attempts/start', {
      method: 'POST',
      token: 'tok-sva',
      body: {
        topicId: topic2Id,
        config: { questionCount: 1, ratios: { easy: 0, medium: 100, hard: 0 } },
      },
    });
    assert.equal(start2.status, 201);
    const att2 = start2.json as unknown as ActiveAttemptPayload;
    // Leave Q3 unanswered -> counts as wrong on submit
    assert.equal(
      (
        await callApi(`/api/attempts/${att2.attempt.id}/submit`, {
          method: 'POST',
          token: 'tok-sva',
          body: {},
        })
      ).status,
      200,
    );

    // Verify dashboard badge count === 2 (Q1 + Q3)
    const dashRes = await callApi('/api/student/dashboard', { token: 'tok-sva' });
    assert.equal(dashRes.status, 200);
    const dash = dashRes.json as unknown as StudentDashboardSummary;
    assert.equal(dash.wrongQuestionsNeedReviewCount, 2);

    // Verify GET /api/student/wrong-questions returns Q1 & Q3 with exact non-doubled counters and ZERO answer-key leakage
    const wrongRes = await callApi('/api/student/wrong-questions?filter=need_review', {
      token: 'tok-sva',
    });
    assert.equal(wrongRes.status, 200);
    assert.equal(wrongRes.rawText.includes('correctOptionId'), false);
    assert.equal(wrongRes.rawText.includes('Giải thích chuẩn bí mật'), false);
    const wrongSummary = wrongRes.json as unknown as StudentWrongQuestionsSummary;
    assert.equal(wrongSummary.totalNeedReviewCount, 2);
    assert.equal(wrongSummary.masteredCount, 0);
    assert.equal(wrongSummary.lastWrongCount, 2);
    const q1Stat = wrongSummary.items.find((item) => item.questionId === q1.id);
    assert.ok(q1Stat);
    assert.equal(q1Stat.seenCount, 1);
    assert.equal(q1Stat.wrongCount, 1);
    assert.equal(q1Stat.correctCount, 0);

    // 4. Enforce 3-level topic lock: lock Topic 2 -> Q3 disappears from wrong-questions and start-wrong-review!
    const lockTopic2 = await callApi(
      `/api/teacher/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(topic2Id)}/lock`,
      {
        method: 'PATCH',
        token: 'tok-owner',
        body: { isLocked: true },
      },
    );
    assert.equal(lockTopic2.status, 200);

    const wrongAfterLock = await callApi('/api/student/wrong-questions', {
      token: 'tok-sva',
    });
    assert.equal(wrongAfterLock.status, 200);
    const lockedSummary = wrongAfterLock.json as unknown as StudentWrongQuestionsSummary;
    assert.equal(lockedSummary.totalNeedReviewCount, 1);
    assert.deepEqual(
      lockedSummary.items.map((item) => item.questionId),
      [q1.id],
    );

    // 5. Start wrong-review attempt -> verify synthetic topic, no answer key leak, and discard works cleanly
    const startWrong1 = await callApi('/api/attempts/start-wrong-review', {
      method: 'POST',
      token: 'tok-sva',
      body: { courseId, questionCount: 10 },
    });
    assert.equal(startWrong1.status, 201);
    assert.equal(startWrong1.rawText.includes('correctOptionId'), false);
    assert.equal(startWrong1.rawText.includes('Giải thích chuẩn bí mật'), false);
    const wrongAtt1 = startWrong1.json as unknown as ActiveAttemptPayload;
    assert.equal(wrongAtt1.attempt.mode, 'practice');
    assert.equal(wrongAtt1.attempt.topicId, `topic-wrong-review-${courseId}`);
    assert.deepEqual(
      wrongAtt1.questions.map((q) => q.id),
      [q1.id],
    );

    // Discard in-progress wrong-review attempt -> does not alter stats
    const discardRes = await callApi(
      `/api/attempts/${wrongAtt1.attempt.id}/discard`,
      { method: 'DELETE', token: 'tok-sva' },
    );
    assert.equal(discardRes.status, 200);

    // 6. Answer Q1 right TWICE in wrong-review sessions -> graduates to mastered!
    for (let round = 1; round <= 2; round += 1) {
      const startRound = await callApi('/api/attempts/start-wrong-review', {
        method: 'POST',
        token: 'tok-sva',
        body: { courseId, questionCount: 5, forceNew: true },
      });
      assert.equal(startRound.status, 201);
      const roundAtt = startRound.json as unknown as ActiveAttemptPayload;
      const qObj = roundAtt.questions[0];
      assert.equal(qObj.id, q1.id);
      const correctOpt = qObj.options.find((o) => o.text === 'Phương án A');
      assert.ok(correctOpt);

      assert.equal(
        (
          await callApi(`/api/attempts/${roundAtt.attempt.id}/responses`, {
            method: 'PUT',
            token: 'tok-sva',
            body: {
              questionId: q1.id,
              selectedOptionId: correctOpt.id,
              clientRevision: 1,
            },
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await callApi(`/api/attempts/${roundAtt.attempt.id}/submit`, {
            method: 'POST',
            token: 'tok-sva',
            body: {},
          })
        ).status,
        200,
      );
    }

    const afterMastery = await callApi(
      '/api/student/wrong-questions?filter=mastered',
      { token: 'tok-sva' },
    );
    assert.equal(afterMastery.status, 200);
    const masteredSummary = afterMastery.json as unknown as StudentWrongQuestionsSummary;
    assert.equal(masteredSummary.totalNeedReviewCount, 0);
    assert.equal(masteredSummary.masteredCount, 1);
    assert.equal(masteredSummary.items[0].questionId, q1.id);
    assert.equal(masteredSummary.items[0].isMastered, true);
    assert.equal(masteredSummary.items[0].consecutiveCorrect, 2);

    // 7. Student Question Flags: create, reporter isolation, teacher resolution note visibility
    const createFlagA = await callApi(
      `/api/questions/${encodeURIComponent(q1.id)}/flags`,
      {
        method: 'POST',
        token: 'tok-sva',
        body: {
          reasonCode: 'ambiguous_stem',
          note: 'Cần bổ sung rõ loại axit nucleic.',
        },
      },
    );
    assert.equal(createFlagA.status, 201);
    const flagAId = (createFlagA.json.flag as { id: string }).id;

    // Student B must NOT see Student A's flags
    const flagsB = await callApi('/api/student/question-flags/me', {
      token: 'tok-svb',
    });
    assert.equal(flagsB.status, 200);
    const flagsBPage = flagsB.json as unknown as StudentQuestionFlagPageResponse;
    assert.equal(flagsBPage.total, 0);
    assert.equal(flagsBPage.openCount, 0);

    // Owner resolves Student A's flag with resolutionNote
    const resolveFlag = await callApi(
      `/api/teacher/question-flags/${encodeURIComponent(flagAId)}`,
      {
        method: 'PATCH',
        token: 'tok-owner',
        body: {
          status: 'resolved',
          resolutionNote: 'Đã bổ sung rõ bối cảnh DNA kép trong câu dẫn.',
        },
      },
    );
    assert.equal(resolveFlag.status, 200);

    // Student A fetches /api/student/question-flags/me?status=resolved and sees teacher feedback without answer-key leak
    const flagsA = await callApi(
      '/api/student/question-flags/me?status=resolved',
      { token: 'tok-sva' },
    );
    assert.equal(flagsA.status, 200);
    assert.equal(flagsA.rawText.includes('correctOptionId'), false);
    assert.equal(flagsA.rawText.includes('Giải thích chuẩn bí mật'), false);
    const flagsAPage = flagsA.json as unknown as StudentQuestionFlagPageResponse;
    assert.equal(flagsAPage.total, 1);
    assert.equal(flagsAPage.openCount, 0);
    assert.equal(flagsAPage.resolvedCount, 1);
    assert.equal(flagsAPage.items[0].id, flagAId);
    assert.equal(
      flagsAPage.items[0].resolutionNote,
      'Đã bổ sung rõ bối cảnh DNA kép trong câu dẫn.',
    );
    assert.equal(flagsAPage.items[0].resolvedByName, 'Owner S2');
    assert.ok(flagsAPage.items[0].resolvedAt);

    // Alias endpoint /api/question-flags/me works identically
    const aliasFlagsA = await callApi('/api/question-flags/me', {
      token: 'tok-sva',
    });
    assert.equal(aliasFlagsA.status, 200);
    assert.equal(
      (aliasFlagsA.json as unknown as StudentQuestionFlagPageResponse).total,
      1,
    );
  } finally {
    await mf.dispose();
  }
});
