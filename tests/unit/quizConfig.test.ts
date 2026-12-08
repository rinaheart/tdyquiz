import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_QUIZ_CONFIG,
  InsufficientQuestionsError,
  allocateQuestionsByDifficulty,
  evaluateThreeLevelTopicAccess,
  generateCourseExamBlueprint,
  resolveFeasibleQuizConfig,
} from '../../src/utils/quiz';
import type { Question } from '../../src/types/domain';

describe('resolveFeasibleQuizConfig', () => {
  it('preserves default 10 questions at 30/50/20 when the bank has plenty of questions', () => {
    const res = resolveFeasibleQuizConfig({
      availableCounts: { easy: 8, medium: 10, hard: 4 },
      preferredQuestionCount: 10,
      preferredRatios: DEFAULT_QUIZ_CONFIG.ratios,
    });

    assert.equal(res.questionCount, 10);
    assert.deepEqual(res.ratios, { easy: 30, medium: 50, hard: 20 });
    assert.deepEqual(res.allocation, { easy: 3, medium: 5, hard: 2 });
    assert.equal(res.isAdjusted, false);
  });

  it('auto-adjusts topic-research-ethics (4 easy, 3 medium, 1 hard) from 10 to 8 feasible questions with zero shortages', () => {
    const avail = { easy: 4, medium: 3, hard: 1 };
    const res = resolveFeasibleQuizConfig({
      availableCounts: avail,
      preferredQuestionCount: 10,
      preferredRatios: { easy: 30, medium: 50, hard: 20 },
    });

    assert.equal(res.questionCount, 8);
    assert.equal(res.ratios.easy + res.ratios.medium + res.ratios.hard, 100);
    assert.deepEqual(res.allocation, { easy: 4, medium: 3, hard: 1 });
    assert.equal(res.isAdjusted, true);

    const verifyAlloc = allocateQuestionsByDifficulty(res.questionCount, res.ratios);
    assert.ok(verifyAlloc.easy <= avail.easy);
    assert.ok(verifyAlloc.medium <= avail.medium);
    assert.ok(verifyAlloc.hard <= avail.hard);
  });

  it('keeps 30/50/20 when requesting 5 questions from (4 easy, 3 medium, 1 hard)', () => {
    const avail = { easy: 4, medium: 3, hard: 1 };
    const res = resolveFeasibleQuizConfig({
      availableCounts: avail,
      preferredQuestionCount: 5,
      preferredRatios: { easy: 30, medium: 50, hard: 20 },
    });

    assert.equal(res.questionCount, 5);
    assert.deepEqual(res.ratios, { easy: 30, medium: 50, hard: 20 });
    assert.equal(res.isAdjusted, false);
    assert.ok(res.allocation.easy <= avail.easy);
    assert.ok(res.allocation.medium <= avail.medium);
    assert.ok(res.allocation.hard <= avail.hard);
  });

  it('rebalances cleanly when one or two difficulty buckets have 0 questions', () => {
    const onlyEasyAndMedium = { easy: 12, medium: 8, hard: 0 };
    const res = resolveFeasibleQuizConfig({
      availableCounts: onlyEasyAndMedium,
      preferredQuestionCount: 10,
      preferredRatios: { easy: 30, medium: 50, hard: 20 },
    });

    assert.equal(res.questionCount, 10);
    assert.equal(res.ratios.hard, 0);
    assert.equal(res.allocation.hard, 0);
    assert.equal(res.ratios.easy + res.ratios.medium + res.ratios.hard, 100);
    assert.ok(res.allocation.easy <= onlyEasyAndMedium.easy);
    assert.ok(res.allocation.medium <= onlyEasyAndMedium.medium);
    assert.equal(res.isAdjusted, true);

    const onlyEasy = { easy: 15, medium: 0, hard: 0 };
    const resSingle = resolveFeasibleQuizConfig({
      availableCounts: onlyEasy,
      preferredQuestionCount: 10,
    });
    assert.equal(resSingle.questionCount, 10);
    assert.deepEqual(resSingle.ratios, { easy: 100, medium: 0, hard: 0 });
    assert.deepEqual(resSingle.allocation, { easy: 10, medium: 0, hard: 0 });
  });

  it('guarantees zero shortages across arbitrary skewed bank distributions', () => {
    const cases = [
      { avail: { easy: 1, medium: 1, hard: 8 }, target: 10 },
      { avail: { easy: 7, medium: 2, hard: 0 }, target: 9 },
      { avail: { easy: 2, medium: 2, hard: 2 }, target: 5 },
      { avail: { easy: 0, medium: 1, hard: 2 }, target: 3 },
      { avail: { easy: 14, medium: 3, hard: 1 }, target: 15 },
      { avail: { easy: 1, medium: 0, hard: 0 }, target: 10 },
    ];

    for (const c of cases) {
      const res = resolveFeasibleQuizConfig({
        availableCounts: c.avail,
        preferredQuestionCount: c.target,
      });
      const totalAvail = c.avail.easy + c.avail.medium + c.avail.hard;
      assert.equal(res.questionCount, Math.min(c.target, totalAvail));
      assert.equal(res.ratios.easy + res.ratios.medium + res.ratios.hard, 100);

      const alloc = allocateQuestionsByDifficulty(res.questionCount, res.ratios);
      assert.ok(
        alloc.easy <= c.avail.easy,
        `easy ${alloc.easy} > ${c.avail.easy} for ${JSON.stringify(c)}`,
      );
      assert.ok(
        alloc.medium <= c.avail.medium,
        `medium ${alloc.medium} > ${c.avail.medium} for ${JSON.stringify(c)}`,
      );
      assert.ok(
        alloc.hard <= c.avail.hard,
        `hard ${alloc.hard} > ${c.avail.hard} for ${JSON.stringify(c)}`,
      );
    }
  });
});

describe('evaluateThreeLevelTopicAccess', () => {
  it('enforces CourseAllowed AND SectionAllowed AND EnrollmentAllowed without bypass', () => {
    // Course lock overrides everything
    assert.equal(
      evaluateThreeLevelTopicAccess({
        topicId: 't1',
        isCourseLocked: true,
        isStaff: false,
        enrollments: [{ sectionUnlockedTopicIds: ['t1'], enrollmentUnlockedTopicIds: ['t1'] }],
      }).isLocked,
      true,
    );

    // Section lock overrides enrollment list (cannot bypass Section!)
    assert.equal(
      evaluateThreeLevelTopicAccess({
        topicId: 't2',
        isCourseLocked: false,
        isStaff: false,
        enrollments: [{ sectionUnlockedTopicIds: ['t1'], enrollmentUnlockedTopicIds: ['t1', 't2'] }],
      }).isLocked,
      true,
    );

    // Enrollment null inherits Section
    assert.equal(
      evaluateThreeLevelTopicAccess({
        topicId: 't1',
        isCourseLocked: false,
        isStaff: false,
        enrollments: [{ sectionUnlockedTopicIds: ['t1'], enrollmentUnlockedTopicIds: null }],
      }).isLocked,
      false,
    );

    // Enrollment can restrict further within Section
    assert.equal(
      evaluateThreeLevelTopicAccess({
        topicId: 't2',
        isCourseLocked: false,
        isStaff: false,
        enrollments: [{ sectionUnlockedTopicIds: ['t1', 't2'], enrollmentUnlockedTopicIds: ['t1'] }],
      }).isLocked,
      true,
    );

    // Multi-LHP union grants access if at least one LHP allows all 3 levels
    assert.equal(
      evaluateThreeLevelTopicAccess({
        topicId: 't2',
        isCourseLocked: false,
        isStaff: false,
        enrollments: [
          { sectionUnlockedTopicIds: ['t1'], enrollmentUnlockedTopicIds: null },
          { sectionUnlockedTopicIds: ['t1', 't2'], enrollmentUnlockedTopicIds: null },
        ],
      }).isLocked,
      false,
    );

    // Legacy course without active LHP sections allows empty enrollments unless course-locked
    assert.equal(
      evaluateThreeLevelTopicAccess({
        topicId: 't1',
        isCourseLocked: false,
        isStaff: false,
        enrollments: [],
        hasActiveSections: false,
      }).isLocked,
      false,
    );

    // Course governed by active LHP sections fails closed when student has 0 active enrollments
    assert.equal(
      evaluateThreeLevelTopicAccess({
        topicId: 't1',
        isCourseLocked: false,
        isStaff: false,
        enrollments: [],
        hasActiveSections: true,
      }).isLocked,
      true,
    );
  });
});

describe('generateCourseExamBlueprint', () => {
  const makePool = (): Question[] => {
    const diffs = [
      'easy',
      'easy',
      'easy',
      'medium',
      'medium',
      'medium',
      'medium',
      'medium',
      'hard',
      'hard',
    ] as const;
    const topics = ['b01', 'b02', 'b03', 'b04'];
    const pool: Question[] = [];
    let idx = 1;
    for (const tid of topics) {
      for (let i = 0; i < 10; i += 1) {
        pool.push({
          id: `q-${idx}`,
          topicId: tid,
          difficulty: diffs[i],
          stem: `Question ${idx}`,
          options: [
            { id: 'A', text: 'A' },
            { id: 'B', text: 'B' },
            { id: 'C', text: 'C' },
            { id: 'D', text: 'D' },
          ],
          correctOptionId: 'A',
          explanation: 'Exp',
        });
        idx += 1;
      }
    }
    return pool;
  };

  it('distributes 20 and 30 questions fairly across all unlocked lessons without duplicates', () => {
    const pool = makePool();
    const bp20 = generateCourseExamBlueprint(pool, {
      questionCount: 20,
      ratios: { easy: 30, medium: 50, hard: 20 },
      passThresholdPercent: 80,
    });
    assert.equal(bp20.questionIds.length, 20);
    assert.equal(new Set(bp20.questionIds).size, 20);

    const byId = new Map(pool.map((q) => [q.id, q]));
    const topicCounts = new Map<string, number>();
    for (const qid of bp20.questionIds) {
      const tid = byId.get(qid)!.topicId;
      topicCounts.set(tid, (topicCounts.get(tid) ?? 0) + 1);
    }
    assert.equal(topicCounts.size, 4);
    for (const count of topicCounts.values()) {
      assert.ok(count >= 4 && count <= 6, `Expected balanced quota per lesson, got ${count}`);
    }

    const bp30 = generateCourseExamBlueprint(pool, {
      questionCount: 30,
      ratios: { easy: 30, medium: 50, hard: 20 },
      passThresholdPercent: 80,
    });
    assert.equal(bp30.questionIds.length, 30);
    assert.equal(new Set(bp30.questionIds).size, 30);
  });

  it('throws InsufficientQuestionsError when pool is smaller than requested count', () => {
    const smallPool = makePool().slice(0, 15);
    assert.throws(
      () =>
        generateCourseExamBlueprint(smallPool, {
          questionCount: 20,
          ratios: { easy: 30, medium: 50, hard: 20 },
          passThresholdPercent: 80,
        }),
      InsufficientQuestionsError,
    );
  });
});
