import type { Difficulty, Question } from '../../types';
import { shuffleArray } from '../quiz';

export const WRONG_REVIEW_TOPIC_PREFIX = 'topic-wrong-review-';
export const WRONG_REVIEW_ALL_TOPIC_ID = 'topic-wrong-review-all';
export const WRONG_REVIEW_MASTERY_STREAK = 2;
export const WRONG_REVIEW_MAX_QUESTIONS = 50;
export const WRONG_REVIEW_DEFAULT_COUNT = 15;

export function isWrongReviewTopicId(topicId: string | null | undefined): boolean {
  return typeof topicId === 'string' && topicId.startsWith(WRONG_REVIEW_TOPIC_PREFIX);
}

export function buildWrongReviewSyntheticTopicId(courseId?: string | null): string {
  const trimmed = typeof courseId === 'string' ? courseId.trim() : '';
  return trimmed ? `${WRONG_REVIEW_TOPIC_PREFIX}${trimmed}` : WRONG_REVIEW_ALL_TOPIC_ID;
}

export interface UserQuestionStatSnapshot {
  questionId: string;
  courseId: string;
  topicId: string;
  seenCount: number;
  correctCount: number;
  wrongCount: number;
  consecutiveCorrect: number;
  lastIsCorrect: boolean;
  lastAnsweredAt: string;
}

/**
 * A previously missed question graduates to "mastered" once the student
 * answers it correctly on the latest attempt AND reaches the consecutive streak (>= 2).
 */
export function isWrongQuestionMastered(stat: {
  wrongCount: number;
  consecutiveCorrect: number;
  lastIsCorrect: boolean;
}): boolean {
  return (
    stat.wrongCount > 0 &&
    stat.lastIsCorrect &&
    stat.consecutiveCorrect >= WRONG_REVIEW_MASTERY_STREAK
  );
}

/**
 * A question belongs in the student's active "Cần ôn lại" pool when it has
 * at least one wrong answer and has not yet been mastered.
 */
export function isQuestionNeedReview(stat: {
  wrongCount: number;
  consecutiveCorrect: number;
  lastIsCorrect: boolean;
}): boolean {
  return stat.wrongCount > 0 && !isWrongQuestionMastered(stat);
}

/**
 * Pure state transition matching the SQL UPSERT on user_question_stats at attempt submission.
 */
export function computeUpdatedQuestionStat(
  prev: UserQuestionStatSnapshot | null,
  event: {
    questionId: string;
    courseId: string;
    topicId: string;
    isCorrect: boolean;
    answeredAt: string;
  },
): UserQuestionStatSnapshot {
  const seenCount = (prev?.seenCount ?? 0) + 1;
  const correctCount = (prev?.correctCount ?? 0) + (event.isCorrect ? 1 : 0);
  const wrongCount = (prev?.wrongCount ?? 0) + (event.isCorrect ? 0 : 1);
  const consecutiveCorrect = event.isCorrect
    ? (prev?.consecutiveCorrect ?? 0) + 1
    : 0;

  return {
    questionId: event.questionId,
    courseId: event.courseId,
    topicId: event.topicId,
    seenCount,
    correctCount,
    wrongCount,
    consecutiveCorrect,
    lastIsCorrect: event.isCorrect,
    lastAnsweredAt: event.answeredAt,
  };
}

/**
 * Sorts wrong-question candidates by review priority matching index
 * IDX_user_question_stats_user_course_wrong:
 *   1) lastIsCorrect ASC (false / 0 first: still wrong on latest attempt)
 *   2) wrongCount DESC (most frequently missed first)
 *   3) lastAnsweredAt DESC (most recently missed first)
 *   4) questionId ASC (deterministic tie-breaker)
 */
export function sortWrongQuestionCandidates<
  T extends {
    questionId: string;
    wrongCount: number;
    lastIsCorrect: boolean;
    lastAnsweredAt: string;
  },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const aLast = a.lastIsCorrect ? 1 : 0;
    const bLast = b.lastIsCorrect ? 1 : 0;
    if (aLast !== bLast) return aLast - bLast;
    if (b.wrongCount !== a.wrongCount) return b.wrongCount - a.wrongCount;
    if (b.lastAnsweredAt !== a.lastAnsweredAt) {
      return b.lastAnsweredAt.localeCompare(a.lastAnsweredAt);
    }
    return a.questionId.localeCompare(b.questionId);
  });
}

export interface WrongReviewBlueprintResult {
  questionIds: string[];
  optionOrders: Record<string, string[]>;
  ratios: Record<Difficulty, number>;
}

/**
 * Builds a practice attempt blueprint from prioritized wrong-question candidates:
 * - Deduplicates by question id
 * - Takes the top `limit` highest-priority questions (preserving priority selection)
 * - Shuffles presentation order and per-question option order so students don't memorize positions
 * - Computes exact difficulty ratios summing to 100 for config_json compatibility
 */
export function buildWrongReviewBlueprint(
  prioritizedQuestions: readonly Question[],
  requestedCount: number,
  rng: () => number = Math.random,
): WrongReviewBlueprintResult {
  const unique: Question[] = [];
  const seen = new Set<string>();
  for (const q of prioritizedQuestions) {
    if (!seen.has(q.id)) {
      seen.add(q.id);
      unique.push(q);
    }
  }

  const boundedLimit = Math.max(
    1,
    Math.min(WRONG_REVIEW_MAX_QUESTIONS, Math.floor(requestedCount), unique.length),
  );
  const picked = unique.slice(0, boundedLimit);
  const ordered = shuffleArray(picked, rng);

  const counts: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
  const optionOrders: Record<string, string[]> = {};
  for (const q of ordered) {
    counts[q.difficulty] += 1;
    optionOrders[q.id] = shuffleArray(q.options, rng).map((opt) => opt.id);
  }

  const total = ordered.length;
  const easyPct = total > 0 ? Math.round((counts.easy * 100) / total) : 30;
  const mediumPct = total > 0 ? Math.round((counts.medium * 100) / total) : 50;
  const hardPct = Math.max(0, 100 - easyPct - mediumPct);
  const adjustedMedium =
    easyPct + mediumPct + hardPct === 100
      ? mediumPct
      : Math.max(0, 100 - easyPct - hardPct);

  return {
    questionIds: ordered.map((q) => q.id),
    optionOrders,
    ratios: {
      easy: easyPct,
      medium: adjustedMedium,
      hard: 100 - easyPct - adjustedMedium,
    },
  };
}
