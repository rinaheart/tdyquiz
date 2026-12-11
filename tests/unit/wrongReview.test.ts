import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WRONG_REVIEW_ALL_TOPIC_ID,
  buildWrongReviewBlueprint,
  buildWrongReviewSyntheticTopicId,
  computeUpdatedQuestionStat,
  isQuestionNeedReview,
  isWrongQuestionMastered,
  isWrongReviewTopicId,
  sortWrongQuestionCandidates,
} from '../../shared/domain/wrongReview';
import type { Question } from '../../shared/types';

function makeQuestion(id: string, difficulty: Question['difficulty']): Question {
  return {
    id,
    topicId: 'topic-1',
    difficulty,
    stem: `Stem for ${id}`,
    options: [
      { id: 'A', text: 'Option A' },
      { id: 'B', text: 'Option B' },
      { id: 'C', text: 'Option C' },
      { id: 'D', text: 'Option D' },
    ],
    correctOptionId: 'A',
    explanation: 'Explanation',
  };
}

test('synthetic topic ID helpers detect and build wrong-review IDs cleanly', () => {
  assert.equal(buildWrongReviewSyntheticTopicId('course-bio'), 'topic-wrong-review-course-bio');
  assert.equal(buildWrongReviewSyntheticTopicId('  '), WRONG_REVIEW_ALL_TOPIC_ID);
  assert.equal(buildWrongReviewSyntheticTopicId(undefined), WRONG_REVIEW_ALL_TOPIC_ID);
  assert.equal(isWrongReviewTopicId('topic-wrong-review-course-bio'), true);
  assert.equal(isWrongReviewTopicId('topic-wrong-review-all'), true);
  assert.equal(isWrongReviewTopicId('topic-course-exam-course-bio'), false);
  assert.equal(isWrongReviewTopicId('topic-normal-1'), false);
});

test('computeUpdatedQuestionStat tracks wrong streak, consecutive correct, and mastery graduation at 2', () => {
  // Miss 1: enters need_review
  const s1 = computeUpdatedQuestionStat(null, {
    questionId: 'q1',
    courseId: 'c1',
    topicId: 't1',
    isCorrect: false,
    answeredAt: '2026-12-09T10:00:00.000Z',
  });
  assert.equal(s1.seenCount, 1);
  assert.equal(s1.wrongCount, 1);
  assert.equal(s1.correctCount, 0);
  assert.equal(s1.consecutiveCorrect, 0);
  assert.equal(s1.lastIsCorrect, false);
  assert.equal(isQuestionNeedReview(s1), true);
  assert.equal(isWrongQuestionMastered(s1), false);

  // Correct 1: still needs 1 more consecutive correct to graduate
  const s2 = computeUpdatedQuestionStat(s1, {
    questionId: 'q1',
    courseId: 'c1',
    topicId: 't1',
    isCorrect: true,
    answeredAt: '2026-12-09T10:05:00.000Z',
  });
  assert.equal(s2.seenCount, 2);
  assert.equal(s2.wrongCount, 1);
  assert.equal(s2.correctCount, 1);
  assert.equal(s2.consecutiveCorrect, 1);
  assert.equal(s2.lastIsCorrect, true);
  assert.equal(isQuestionNeedReview(s2), true);
  assert.equal(isWrongQuestionMastered(s2), false);

  // Correct 2: graduates to mastered
  const s3 = computeUpdatedQuestionStat(s2, {
    questionId: 'q1',
    courseId: 'c1',
    topicId: 't1',
    isCorrect: true,
    answeredAt: '2026-12-09T10:10:00.000Z',
  });
  assert.equal(s3.consecutiveCorrect, 2);
  assert.equal(isQuestionNeedReview(s3), false);
  assert.equal(isWrongQuestionMastered(s3), true);

  // Miss again: resets consecutiveCorrect to 0 and returns to need_review
  const s4 = computeUpdatedQuestionStat(s3, {
    questionId: 'q1',
    courseId: 'c1',
    topicId: 't1',
    isCorrect: false,
    answeredAt: '2026-12-09T10:15:00.000Z',
  });
  assert.equal(s4.wrongCount, 2);
  assert.equal(s4.consecutiveCorrect, 0);
  assert.equal(s4.lastIsCorrect, false);
  assert.equal(isQuestionNeedReview(s4), true);
  assert.equal(isWrongQuestionMastered(s4), false);

  // Never missed question: neither need_review nor mastered
  const clean = computeUpdatedQuestionStat(null, {
    questionId: 'q2',
    courseId: 'c1',
    topicId: 't1',
    isCorrect: true,
    answeredAt: '2026-12-09T10:20:00.000Z',
  });
  assert.equal(isQuestionNeedReview(clean), false);
  assert.equal(isWrongQuestionMastered(clean), false);
});

test('sortWrongQuestionCandidates prioritizes lastIsCorrect=false, then wrongCount DESC, then lastAnsweredAt DESC', () => {
  const sorted = sortWrongQuestionCandidates([
    {
      questionId: 'q-recovered-once',
      wrongCount: 5,
      lastIsCorrect: true,
      lastAnsweredAt: '2026-12-09T12:00:00.000Z',
    },
    {
      questionId: 'q-wrong-older',
      wrongCount: 2,
      lastIsCorrect: false,
      lastAnsweredAt: '2026-12-09T09:00:00.000Z',
    },
    {
      questionId: 'q-wrong-most',
      wrongCount: 4,
      lastIsCorrect: false,
      lastAnsweredAt: '2026-12-09T08:00:00.000Z',
    },
    {
      questionId: 'q-wrong-newer',
      wrongCount: 2,
      lastIsCorrect: false,
      lastAnsweredAt: '2026-12-09T11:00:00.000Z',
    },
  ]);

  assert.deepEqual(
    sorted.map((item) => item.questionId),
    ['q-wrong-most', 'q-wrong-newer', 'q-wrong-older', 'q-recovered-once'],
  );
});

test('buildWrongReviewBlueprint deduplicates, respects limit, shuffles options, and produces valid ratios summing to 100', () => {
  const pool = [
    makeQuestion('q1', 'easy'),
    makeQuestion('q2', 'medium'),
    makeQuestion('q2', 'medium'), // duplicate defensively ignored
    makeQuestion('q3', 'hard'),
    makeQuestion('q4', 'easy'),
  ];

  // Deterministic PRNG
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const bp = buildWrongReviewBlueprint(pool, 3, rng);
  assert.equal(bp.questionIds.length, 3);
  // Selected top 3 prioritized questions (q1, q2, q3) — not q4
  assert.deepEqual([...bp.questionIds].sort(), ['q1', 'q2', 'q3']);
  assert.equal(bp.ratios.easy + bp.ratios.medium + bp.ratios.hard, 100);
  for (const qid of bp.questionIds) {
    assert.deepEqual([...bp.optionOrders[qid]].sort(), ['A', 'B', 'C', 'D']);
  }
});
