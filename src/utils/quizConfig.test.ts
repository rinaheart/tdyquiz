import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DEFAULT_QUIZ_CONFIG,
  allocateQuestionsByDifficulty,
  resolveFeasibleQuizConfig,
} from './quiz';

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
