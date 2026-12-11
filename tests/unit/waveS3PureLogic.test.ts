import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOKMARK_NOTE_MAX_LENGTH,
  buildBookmarkedReviewBlueprint,
  buildBookmarkedReviewSyntheticTopicId,
  evaluateImmediateFeedbackResponse,
  extractBookmarkedReviewCourseId,
  isBookmarkedReviewTopicId,
  normalizeAndValidateBookmarkNote,
  resolveEffectiveImmediateFeedback,
} from '../../shared/domain/bookmarks';
import type { Question } from '../../shared/types';

test('bookmarked-review synthetic topic ID helpers build, detect, and extract courseId', () => {
  const tid = buildBookmarkedReviewSyntheticTopicId('course-bio-101');
  assert.equal(tid, 'topic-bookmarked-review-course-bio-101');
  assert.equal(isBookmarkedReviewTopicId(tid), true);
  assert.equal(extractBookmarkedReviewCourseId(tid), 'course-bio-101');
  assert.equal(isBookmarkedReviewTopicId('topic-wrong-review-course-bio-101'), false);
  assert.equal(isBookmarkedReviewTopicId('topic-1'), false);
  assert.equal(extractBookmarkedReviewCourseId('topic-1'), null);
});

test('resolveEffectiveImmediateFeedback strictly forces false in exam mode regardless of input', () => {
  assert.equal(resolveEffectiveImmediateFeedback('exam', true), false);
  assert.equal(resolveEffectiveImmediateFeedback('exam', 'true'), false);
  assert.equal(resolveEffectiveImmediateFeedback('practice', true), true);
  assert.equal(resolveEffectiveImmediateFeedback('practice', false), false);
  assert.equal(resolveEffectiveImmediateFeedback('practice', undefined), false);
});

test('normalizeAndValidateBookmarkNote trims valid text and rejects > 200 chars or non-strings', () => {
  assert.deepEqual(normalizeAndValidateBookmarkNote(undefined), {
    ok: true,
    note: '',
  });
  assert.deepEqual(normalizeAndValidateBookmarkNote('  Cần nhớ định luật Hardy-Weinberg  '), {
    ok: true,
    note: 'Cần nhớ định luật Hardy-Weinberg',
  });
  const exact200 = 'a'.repeat(BOOKMARK_NOTE_MAX_LENGTH);
  assert.deepEqual(normalizeAndValidateBookmarkNote(exact200), {
    ok: true,
    note: exact200,
  });
  const over200 = 'a'.repeat(BOOKMARK_NOTE_MAX_LENGTH + 1);
  const rejected = normalizeAndValidateBookmarkNote(over200);
  assert.equal(rejected.ok, false);
  assert.equal(normalizeAndValidateBookmarkNote(12345).ok, false);
});

test('evaluateImmediateFeedbackResponse locks first answer, hides feedback when unanswered, and blocks exam mode', () => {
  // 1. Exam mode: never emits feedback and never locks even if flag mistakenly passed true
  const examRes = evaluateImmediateFeedbackResponse({
    mode: 'exam',
    immediateFeedback: true,
    existingSelectedOptionId: 'A',
    incomingSelectedOptionId: 'B',
    correctOptionId: 'A',
    explanation: 'Secret explanation',
  });
  assert.equal(examRes.lockedConflict, false);
  assert.equal(examRes.effectiveSelectedOptionId, 'B');
  assert.equal(examRes.feedback, undefined);

  // 2. Practice with immediateFeedback=true, unanswered (null) -> NEVER leaks feedback
  const unansweredRes = evaluateImmediateFeedbackResponse({
    mode: 'practice',
    immediateFeedback: true,
    existingSelectedOptionId: null,
    incomingSelectedOptionId: null,
    correctOptionId: 'A',
    explanation: 'Secret explanation',
  });
  assert.equal(unansweredRes.lockedConflict, false);
  assert.equal(unansweredRes.effectiveSelectedOptionId, null);
  assert.equal(unansweredRes.feedback, undefined);

  // 3. Practice with immediateFeedback=true, first wrong answer -> returns locked feedback
  const firstWrong = evaluateImmediateFeedbackResponse({
    mode: 'practice',
    immediateFeedback: true,
    existingSelectedOptionId: null,
    incomingSelectedOptionId: 'B',
    correctOptionId: 'A',
    explanation: 'A mới đúng.',
  });
  assert.equal(firstWrong.lockedConflict, false);
  assert.equal(firstWrong.effectiveSelectedOptionId, 'B');
  assert.deepEqual(firstWrong.feedback, {
    isCorrect: false,
    correctOptionId: 'A',
    explanation: 'A mới đúng.',
    locked: true,
  });

  // 4. Attempting to overwrite first answer B -> A (or null) -> lockedConflict=true, keeps B
  const overwriteAttempt = evaluateImmediateFeedbackResponse({
    mode: 'practice',
    immediateFeedback: true,
    existingSelectedOptionId: 'B',
    incomingSelectedOptionId: 'A',
    correctOptionId: 'A',
    explanation: 'A mới đúng.',
  });
  assert.equal(overwriteAttempt.lockedConflict, true);
  assert.equal(overwriteAttempt.effectiveSelectedOptionId, 'B');
  assert.equal(overwriteAttempt.feedback?.isCorrect, false);
  assert.equal(overwriteAttempt.feedback?.locked, true);

  const clearAttempt = evaluateImmediateFeedbackResponse({
    mode: 'practice',
    immediateFeedback: true,
    existingSelectedOptionId: 'B',
    incomingSelectedOptionId: null,
    correctOptionId: 'A',
    explanation: 'A mới đúng.',
  });
  assert.equal(clearAttempt.lockedConflict, true);
  assert.equal(clearAttempt.effectiveSelectedOptionId, 'B');
  assert.equal(clearAttempt.feedback?.isCorrect, false);
});

test('buildBookmarkedReviewBlueprint deduplicates, shuffles options, and yields ratios summing to 100', () => {
  const sampleQuestions: Question[] = ['q1', 'q2', 'q3', 'q1'].map((id, idx) => ({
    id,
    topicId: 'topic-1',
    difficulty: idx % 3 === 0 ? 'easy' : idx % 3 === 1 ? 'medium' : 'hard',
    stem: `Question ${id}`,
    options: [
      { id: 'A', text: 'Opt A' },
      { id: 'B', text: 'Opt B' },
      { id: 'C', text: 'Opt C' },
      { id: 'D', text: 'Opt D' },
    ],
    correctOptionId: 'A',
    explanation: 'Exp',
  }));

  const bp = buildBookmarkedReviewBlueprint(sampleQuestions, 10, () => 0.42);
  assert.equal(bp.questionIds.length, 3);
  assert.equal(new Set(bp.questionIds).size, 3);
  assert.equal(bp.ratios.easy + bp.ratios.medium + bp.ratios.hard, 100);
  for (const qid of bp.questionIds) {
    assert.equal(bp.optionOrders[qid]?.length, 4);
  }
});
