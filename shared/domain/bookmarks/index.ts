import type {
  AttemptMode,
  Difficulty,
  ImmediateAnswerFeedback,
  Question,
} from '../../types';
import { shuffleArray } from '../quiz';

export const BOOKMARKED_REVIEW_TOPIC_PREFIX = 'topic-bookmarked-review-';
export const BOOKMARK_NOTE_MAX_LENGTH = 200;
export const BOOKMARKED_REVIEW_MAX_QUESTIONS = 50;
export const BOOKMARKED_REVIEW_DEFAULT_COUNT = 20;

export function isBookmarkedReviewTopicId(
  topicId: string | null | undefined,
): boolean {
  return (
    typeof topicId === 'string' &&
    topicId.startsWith(BOOKMARKED_REVIEW_TOPIC_PREFIX)
  );
}

export function buildBookmarkedReviewSyntheticTopicId(courseId: string): string {
  return `${BOOKMARKED_REVIEW_TOPIC_PREFIX}${courseId.trim()}`;
}

export function extractBookmarkedReviewCourseId(
  topicId: string | null | undefined,
): string | null {
  if (!isBookmarkedReviewTopicId(topicId) || !topicId) return null;
  const courseId = topicId.slice(BOOKMARKED_REVIEW_TOPIC_PREFIX.length).trim();
  return courseId || null;
}

/**
 * Enforces server-side security invariant:
 * exam mode ALWAYS forces immediateFeedback = false regardless of client payload.
 */
export function resolveEffectiveImmediateFeedback(
  mode: AttemptMode | undefined,
  requested: unknown,
): boolean {
  if (mode === 'exam') return false;
  return requested === true;
}

export type BookmarkNoteValidationResult =
  | { ok: true; note: string }
  | { ok: false; error: string };

export function normalizeAndValidateBookmarkNote(
  rawNote: unknown,
): BookmarkNoteValidationResult {
  if (rawNote === undefined || rawNote === null) {
    return { ok: true, note: '' };
  }
  if (typeof rawNote !== 'string') {
    return {
      ok: false,
      error: 'Ghi chú câu hỏi lưu phải là chuỗi văn bản hợp lệ.',
    };
  }
  const trimmed = rawNote.trim();
  if (trimmed.length > BOOKMARK_NOTE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Ghi chú không được vượt quá ${BOOKMARK_NOTE_MAX_LENGTH} ký tự.`,
    };
  }
  return { ok: true, note: trimmed };
}

export interface ImmediateFeedbackDecision {
  /** True when the question was already answered in immediateFeedback mode and cannot be overwritten. */
  lockedConflict: boolean;
  /** The effective option ID to persist / return (preserves first answer on lockedConflict). */
  effectiveSelectedOptionId: string | null;
  /** Feedback payload when applicable; undefined when unanswered, standard practice, or exam mode. */
  feedback?: ImmediateAnswerFeedback;
}

/**
 * Pure server-side decision for saving a response when immediateFeedback may be enabled:
 * - In exam mode or when immediateFeedback !== true: never locks, never emits feedback.
 * - In practice mode with immediateFeedback === true:
 *   - If an existing non-null answer is already stored and incoming differs (or is null):
 *     do NOT overwrite; return lockedConflict=true with feedback for the FIRST answer.
 *   - If incomingSelectedOptionId !== null (first answer or idempotent repeat of same option):
 *     emit feedback { isCorrect, correctOptionId, explanation, locked: true }.
 *   - If incomingSelectedOptionId === null and no prior answer exists:
 *     never emit feedback or leak correctOptionId/explanation.
 */
export function evaluateImmediateFeedbackResponse(params: {
  mode: AttemptMode;
  immediateFeedback: boolean;
  existingSelectedOptionId: string | null;
  incomingSelectedOptionId: string | null;
  correctOptionId: string;
  explanation: string;
}): ImmediateFeedbackDecision {
  const active = resolveEffectiveImmediateFeedback(
    params.mode,
    params.immediateFeedback,
  );
  if (!active) {
    return {
      lockedConflict: false,
      effectiveSelectedOptionId: params.incomingSelectedOptionId,
    };
  }

  if (
    params.existingSelectedOptionId !== null &&
    params.incomingSelectedOptionId !== params.existingSelectedOptionId
  ) {
    return {
      lockedConflict: true,
      effectiveSelectedOptionId: params.existingSelectedOptionId,
      feedback: {
        isCorrect: params.existingSelectedOptionId === params.correctOptionId,
        correctOptionId: params.correctOptionId,
        explanation: params.explanation,
        locked: true,
      },
    };
  }

  if (params.incomingSelectedOptionId !== null) {
    return {
      lockedConflict: false,
      effectiveSelectedOptionId: params.incomingSelectedOptionId,
      feedback: {
        isCorrect: params.incomingSelectedOptionId === params.correctOptionId,
        correctOptionId: params.correctOptionId,
        explanation: params.explanation,
        locked: true,
      },
    };
  }

  return {
    lockedConflict: false,
    effectiveSelectedOptionId: null,
  };
}

export interface BookmarkedReviewBlueprintResult {
  questionIds: string[];
  optionOrders: Record<string, string[]>;
  ratios: Record<Difficulty, number>;
}

/**
 * Builds a practice attempt blueprint from bookmarked questions:
 * - Deduplicates by question ID
 * - Caps at min(50, requestedCount, unique.length)
 * - Shuffles presentation order and per-question option order
 * - Computes exact difficulty ratios summing to 100
 */
export function buildBookmarkedReviewBlueprint(
  bookmarkedQuestions: readonly Question[],
  requestedCount: number,
  rng: () => number = Math.random,
): BookmarkedReviewBlueprintResult {
  const unique: Question[] = [];
  const seen = new Set<string>();
  for (const q of bookmarkedQuestions) {
    if (!seen.has(q.id)) {
      seen.add(q.id);
      unique.push(q);
    }
  }

  const boundedLimit = Math.max(
    1,
    Math.min(
      BOOKMARKED_REVIEW_MAX_QUESTIONS,
      Math.floor(requestedCount),
      unique.length,
    ),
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
