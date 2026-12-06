import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { AutosaveCoordinator } from '../../src/utils/autosave';
import { parseCsvMatrix } from '../../src/utils/csvParser';
import { isSafeMarkdownHref } from '../../src/utils/markdown';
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

test('AutosaveCoordinator advances local revision watermark on stale:true server response', async () => {
  const sentRevisions: number[] = [];
  let callIndex = 0;

  const coordinator = new AutosaveCoordinator({
    attemptId: 'att-stale-1',
    initialRevisions: { q1: 0 },
    debounceMs: 5,
    saveFn: async (input) => {
      sentRevisions.push(input.clientRevision);
      callIndex += 1;
      if (callIndex === 1) {
        return {
          applied: false,
          stale: true,
          response: {
            attemptId: input.attemptId,
            questionId: input.questionId,
            selectedOptionId: 'opt-server',
            revision: 5,
            savedAt: new Date().toISOString(),
          },
        };
      }
      return {
        applied: true,
        stale: false,
        response: {
          attemptId: input.attemptId,
          questionId: input.questionId,
          selectedOptionId: input.selectedOptionId,
          revision: input.clientRevision,
          savedAt: new Date().toISOString(),
        },
      };
    },
  });

  coordinator.scheduleSave('q1', 'opt-1');
  const firstFlush = await coordinator.flushAll();
  assert.equal(firstFlush.ok, true);

  const nextRev = coordinator.scheduleSave('q1', 'opt-2');
  assert.equal(nextRev, 6);

  const secondFlush = await coordinator.flushAll();
  assert.equal(secondFlush.ok, true);
  assert.deepEqual(sentRevisions, [1, 6]);
  coordinator.dispose();
});

test('parseCsvMatrix rejects oversized columns and rows before memory amplification', () => {
  const wideHeader = Array.from({ length: 101 }, (_, i) => `c${i}`).join(',');
  assert.throws(() => parseCsvMatrix(wideHeader), /100/);

  const tooManyRows = ['a,b', ...Array.from({ length: 2001 }, () => '1,2')].join('\n');
  assert.throws(() => parseCsvMatrix(tooManyRows), /2000/);
});

test('isSafeMarkdownHref blocks backslash and control chars in relative paths', () => {
  assert.equal(isSafeMarkdownHref('/courses/1'), true);
  assert.equal(isSafeMarkdownHref('#section-1'), true);
  assert.equal(isSafeMarkdownHref('https://example.com/path'), true);
  assert.equal(isSafeMarkdownHref('/\\evil.com'), false);
  assert.equal(isSafeMarkdownHref('//evil.com'), false);
  assert.equal(isSafeMarkdownHref('/path\x00evil'), false);
  assert.equal(isSafeMarkdownHref('javascript:alert(1)'), false);
});

test('D1 regression: SEC-01, SEC-02, SEC-08, SEC-11, SEC-13 enforced end-to-end', async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      d1Databases: { DB: `sec-reg-${crypto.randomUUID()}` },
    }),
  );

  try {
    const db = (await mf.getD1Database('DB')) as unknown as D1DatabaseLike;
    await applyMigrations(db);

    const tokens = new Map<string, VerifiedTokenIdentity>();
    const verifier: TokenVerifier = {
      async verifyIdToken(token: string): Promise<VerifiedTokenIdentity> {
        const found = tokens.get(token);
        if (!found) {
          throw new Error('Invalid token');
        }
        return found;
      },
    };

    const env: WorkerEnv = {
      DB: db,
      FIREBASE_PROJECT_ID: 'tdyquiz-reg',
      INITIAL_OWNER_EMAIL: 'owner@example.edu.vn',
    };

    const callApi = async (
      pathAndQuery: string,
      options?: { method?: string; token?: string; body?: unknown },
    ): Promise<{ status: number; json: Record<string, unknown> }> => {
      const headers = new Headers();
      if (options?.token) {
        headers.set('Authorization', `Bearer ${options.token}`);
      }
      if (options?.body !== undefined) {
        headers.set('Content-Type', 'application/json');
      }
      const req = new Request(`https://app.example.com${pathAndQuery}`, {
        method: options?.method ?? 'GET',
        headers,
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      const res = await handleApiRequest(req, env, { tokenVerifier: verifier });
      const json = (await res.json()) as Record<string, unknown>;
      return { status: res.status, json };
    };

    const baseAuthTime = Math.floor(Date.now() / 1000) - 60;
    tokens.set('tok-owner', {
      uid: 'uid-owner',
      email: 'owner@example.edu.vn',
      emailVerified: true,
      authTime: baseAuthTime,
    });
    tokens.set('tok-t1', {
      uid: 'uid-t1',
      email: 't1@example.edu.vn',
      emailVerified: true,
      authTime: baseAuthTime,
    });
    tokens.set('tok-t2', {
      uid: 'uid-t2',
      email: 't2@example.edu.vn',
      emailVerified: true,
      authTime: baseAuthTime,
    });
    tokens.set('tok-sv-old', {
      uid: 'uid-sv',
      email: 'sv@example.edu.vn',
      emailVerified: true,
      authTime: baseAuthTime,
    });

    // Bootstrap owner & provision two teachers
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
    assert.equal(
      (
        await callApi('/api/owner/teachers', {
          method: 'POST',
          token: 'tok-owner',
          body: { email: 't1@example.edu.vn', displayName: 'Teacher 1' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/owner/teachers', {
          method: 'POST',
          token: 'tok-owner',
          body: { email: 't2@example.edu.vn', displayName: 'Teacher 2' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-t1',
          body: { displayName: 'Teacher 1' },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi('/api/auth/initialize', {
          method: 'POST',
          token: 'tok-t2',
          body: { displayName: 'Teacher 2' },
        })
      ).status,
      200,
    );

    // SEC-13: Teacher cannot list owner teacher accounts
    assert.equal((await callApi('/api/owner/teachers', { token: 'tok-t1' })).status, 403);
    assert.equal((await callApi('/api/owner/teachers', { token: 'tok-owner' })).status, 200);

    // Create classes owned by T1 and T2, plus a shared course
    const c1Res = await callApi('/api/teacher/classes', {
      method: 'POST',
      token: 'tok-t1',
      body: { code: 'CLS-T1', name: 'Class T1', academicYear: '2026-2027' },
    });
    assert.equal(c1Res.status, 201);
    const c1Id = (c1Res.json.class as { id: string }).id;

    const c2Res = await callApi('/api/teacher/classes', {
      method: 'POST',
      token: 'tok-t2',
      body: { code: 'CLS-T2', name: 'Class T2', academicYear: '2026-2027' },
    });
    assert.equal(c2Res.status, 201);
    const c2Id = (c2Res.json.class as { id: string }).id;

    const courseRes = await callApi('/api/owner/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'CRS-1',
        title: 'Course 1',
        instructorName: 'Owner',
        description: 'Regression Course 1',
        classIds: [c1Id, c2Id],
      },
    });
    assert.equal(courseRes.status, 201);
    const courseId = (courseRes.json.course as { id: string }).id;

    // SEC-01: Teacher T1 cannot wipe mappings with [] or delete T2's class mapping
    assert.equal(
      (
        await callApi(`/api/owner/courses/${courseId}/classes`, {
          method: 'PUT',
          token: 'tok-t1',
          body: { classIds: [] },
        })
      ).status,
      400,
    );
    const t1Update = await callApi(`/api/owner/courses/${courseId}/classes`, {
      method: 'PUT',
      token: 'tok-t1',
      body: { classIds: [c1Id] },
    });
    assert.equal(t1Update.status, 200);
    const mappedAfterT1 = await db
      .prepare('SELECT class_id FROM course_classes WHERE course_id = ?1 ORDER BY class_id')
      .bind(courseId)
      .all<{ class_id: string }>();
    assert.deepEqual(
      (mappedAfterT1.results ?? []).map((r) => r.class_id).sort(),
      [c1Id, c2Id].sort(),
    );

    // SEC-08: Topic creation rejects mismatched course/chapter/lesson hierarchy
    const otherCourseRes = await callApi('/api/owner/courses', {
      method: 'POST',
      token: 'tok-owner',
      body: {
        code: 'CRS-2',
        title: 'Course 2',
        instructorName: 'Owner',
        description: 'Regression Course 2',
        classIds: [c1Id],
      },
    });
    const otherCourseId = (otherCourseRes.json.course as { id: string }).id;
    const ch1Res = await callApi('/api/owner/chapters', {
      method: 'POST',
      token: 'tok-owner',
      body: { courseId, title: 'Ch 1' },
    });
    const ch1Id = (ch1Res.json.chapter as { id: string }).id;
    const l1Res = await callApi('/api/owner/lessons', {
      method: 'POST',
      token: 'tok-owner',
      body: { chapterId: ch1Id, title: 'Lesson 1' },
    });
    const l1Id = (l1Res.json.lesson as { id: string }).id;

    assert.equal(
      (
        await callApi('/api/owner/topics', {
          method: 'POST',
          token: 'tok-owner',
          body: { courseId: otherCourseId, chapterId: ch1Id, lessonId: l1Id, title: 'Bad Topic' },
        })
      ).status,
      400,
    );

    // SEC-02 & SEC-11: Student allowlist block keeps allowlist scope; revoke-sessions survives block+unblock
    await callApi('/api/teacher/allowlist', {
      method: 'POST',
      token: 'tok-t1',
      body: { email: 'sv@example.edu.vn', classId: c1Id },
    });
    const svSync = await callApi('/api/auth/initialize', {
      method: 'POST',
      token: 'tok-sv-old',
      body: { displayName: 'Student SV' },
    });
    assert.equal(svSync.status, 200);
    const svUserId = (svSync.json.user as { id: string }).id;

    // Remove allowlist entry -> allowlist-scoped block; /api/auth/session remains readable as non-active
    const allowList = await callApi(`/api/teacher/allowlist?classId=${c1Id}`, { token: 'tok-t1' });
    const allowId = ((allowList.json.entries as Array<{ id: string }>)[0]).id;
    assert.equal(
      (await callApi(`/api/teacher/allowlist/${allowId}`, { method: 'DELETE', token: 'tok-t1' })).status,
      200,
    );
    const sessAfterAllowDel = await callApi('/api/auth/session', { token: 'tok-sv-old' });
    assert.equal(sessAfterAllowDel.status, 200);

    // Re-add allowlist -> student becomes active again
    assert.equal(
      [200, 201].includes(
        (
          await callApi('/api/teacher/allowlist', {
            method: 'POST',
            token: 'tok-t1',
            body: { email: 'sv@example.edu.vn', classId: c1Id },
          })
        ).status,
      ),
      true,
    );
    assert.equal((await callApi('/api/catalog', { token: 'tok-sv-old' })).status, 200);

    // Revoke sessions -> block -> unblock: old token MUST stay 401
    assert.equal(
      (
        await callApi(`/api/owner/users/${svUserId}/revoke-sessions`, {
          method: 'POST',
          token: 'tok-owner',
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi(`/api/owner/users/${svUserId}/block`, {
          method: 'POST',
          token: 'tok-owner',
          body: { blocked: true },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await callApi(`/api/owner/users/${svUserId}/block`, {
          method: 'POST',
          token: 'tok-owner',
          body: { blocked: false },
        })
      ).status,
      200,
    );
    assert.equal((await callApi('/api/catalog', { token: 'tok-sv-old' })).status, 401);
  } finally {
    await mf.dispose();
  }
});
