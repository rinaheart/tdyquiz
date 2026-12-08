import type {
  Difficulty,
  DifficultyAllocation,
  DifficultyShortage,
  Question,
  QuestionOption,
  QuizConfig,
  StudentQuestionPayload,
} from '../../types';

export const DEFAULT_QUIZ_CONFIG: QuizConfig = {
  questionCount: 10,
  ratios: {
    easy: 30,
    medium: 50,
    hard: 20,
  },
  passThresholdPercent: 80,
};

export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'medium', 'hard'];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Dễ',
  medium: 'Trung bình',
  hard: 'Khó',
};

export class InsufficientQuestionsError extends Error {
  public readonly shortages: DifficultyShortage[];

  constructor(shortages: DifficultyShortage[]) {
    const details = shortages
      .map(
        (s) =>
          `${DIFFICULTY_LABELS[s.difficulty]}: cần ${s.required}, hiện có ${s.available}`
      )
      .join('; ');
    super(`Không đủ câu hỏi theo tỷ lệ độ khó (${details}).`);
    this.name = 'InsufficientQuestionsError';
    this.shortages = shortages;
  }
}

/**
 * Calculates integer question counts per difficulty from percentages using the largest-remainder method.
 * Throws if ratios do not sum to 100 or contain negatives.
 */
export function allocateQuestionsByDifficulty(
  totalQuestions: number,
  ratios: Record<Difficulty, number>
): DifficultyAllocation {
  if (!Number.isInteger(totalQuestions) || totalQuestions <= 0) {
    throw new Error('Số lượng câu hỏi phải là số nguyên dương.');
  }

  const ratioSum = ratios.easy + ratios.medium + ratios.hard;
  if (
    ratios.easy < 0 ||
    ratios.medium < 0 ||
    ratios.hard < 0 ||
    Math.abs(ratioSum - 100) > 0.001
  ) {
    throw new Error('Tổng tỷ lệ độ khó phải bằng 100% và không âm.');
  }

  const exact = DIFFICULTY_ORDER.map((difficulty) => {
    const raw = (totalQuestions * ratios[difficulty]) / 100;
    const base = Math.floor(raw);
    return {
      difficulty,
      base,
      remainder: raw - base,
    };
  });

  let remaining = totalQuestions - exact.reduce((sum, item) => sum + item.base, 0);

  const sortedByRemainder = [...exact].sort((a, b) => {
    if (b.remainder !== a.remainder) {
      return b.remainder - a.remainder;
    }
    return DIFFICULTY_ORDER.indexOf(a.difficulty) - DIFFICULTY_ORDER.indexOf(b.difficulty);
  });

  for (let i = 0; i < remaining; i += 1) {
    sortedByRemainder[i % sortedByRemainder.length].base += 1;
  }

  const result: DifficultyAllocation = { easy: 0, medium: 0, hard: 0 };
  for (const item of exact) {
    result[item.difficulty] = item.base;
  }

  return result;
}

/**
 * Checks whether the available question pool satisfies the required difficulty allocation.
 * Never silently alters ratios.
 */
export function detectQuestionShortages(
  questions: Question[],
  allocation: DifficultyAllocation
): DifficultyShortage[] {
  const counts: Record<Difficulty, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };

  for (const question of questions) {
    counts[question.difficulty] += 1;
  }

  const shortages: DifficultyShortage[] = [];
  for (const difficulty of DIFFICULTY_ORDER) {
    const required = allocation[difficulty];
    const available = counts[difficulty];
    if (available < required) {
      shortages.push({
        difficulty,
        required,
        available,
      });
    }
  }

  return shortages;
}

export interface FeasibleQuizConfigInput {
  availableCounts: Record<Difficulty, number>;
  preferredQuestionCount?: number;
  preferredRatios?: Record<Difficulty, number>;
}

export interface FeasibleQuizConfigResult {
  questionCount: number;
  ratios: Record<Difficulty, number>;
  allocation: DifficultyAllocation;
  isAdjusted: boolean;
  totalAvailable: number;
}

/**
 * Converts integer question counts per difficulty (summing to totalQuestions)
 * into integer percentages (summing to 100%) using largest-remainder rounding,
 * and nudges by 1% if needed so allocateQuestionsByDifficulty(totalQuestions, ratios)
 * never exceeds availableCounts.
 */
function countsToFeasibleRatios(
  targetCounts: DifficultyAllocation,
  totalQuestions: number,
  availableCounts: Record<Difficulty, number>,
): Record<Difficulty, number> {
  if (totalQuestions <= 0) {
    return { ...DEFAULT_QUIZ_CONFIG.ratios };
  }

  const exact = DIFFICULTY_ORDER.map((difficulty) => {
    const raw = (targetCounts[difficulty] * 100) / totalQuestions;
    const base = Math.floor(raw);
    return {
      difficulty,
      base,
      remainder: raw - base,
    };
  });

  let remaining = 100 - exact.reduce((sum, item) => sum + item.base, 0);
  const sorted = [...exact].sort((a, b) => {
    if (b.remainder !== a.remainder) {
      return b.remainder - a.remainder;
    }
    return (
      DIFFICULTY_ORDER.indexOf(a.difficulty) -
      DIFFICULTY_ORDER.indexOf(b.difficulty)
    );
  });

  for (let i = 0; i < remaining; i += 1) {
    sorted[i % sorted.length].base += 1;
  }

  const ratios: Record<Difficulty, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };
  for (const item of exact) {
    ratios[item.difficulty] = item.base;
  }

  // Verify round-trip through allocateQuestionsByDifficulty; if tie-breaking
  // nudged 1 question into a bucket that exceeds availableCounts, shift 1%
  // from the overflowing bucket to the under-allocated bucket.
  for (let guard = 0; guard < 10; guard += 1) {
    const alloc = allocateQuestionsByDifficulty(totalQuestions, ratios);
    const overBucket = DIFFICULTY_ORDER.find(
      (d) => alloc[d] > availableCounts[d],
    );
    if (!overBucket) {
      break;
    }
    const underBucket = DIFFICULTY_ORDER.find(
      (d) => alloc[d] < targetCounts[d] && alloc[d] < availableCounts[d],
    );
    if (!underBucket || ratios[overBucket] <= 0) {
      break;
    }
    ratios[overBucket] -= 1;
    ratios[underBucket] += 1;
  }

  return ratios;
}

/**
 * Automatically computes a feasible quiz configuration (questionCount + ratios summing to 100%)
 * that fits within the topic's actual available question bank (easy/medium/hard counts).
 * Preserves preferredQuestionCount and preferredRatios whenever possible, and proportionally
 * rebalances across available difficulty buckets when any bucket has insufficient questions.
 */
export function resolveFeasibleQuizConfig(
  input: FeasibleQuizConfigInput,
): FeasibleQuizConfigResult {
  const avail: Record<Difficulty, number> = {
    easy: Math.max(0, Math.floor(input.availableCounts.easy || 0)),
    medium: Math.max(0, Math.floor(input.availableCounts.medium || 0)),
    hard: Math.max(0, Math.floor(input.availableCounts.hard || 0)),
  };
  const totalAvailable = avail.easy + avail.medium + avail.hard;

  const prefCountRaw =
    input.preferredQuestionCount ?? DEFAULT_QUIZ_CONFIG.questionCount;
  const preferredCount = Math.max(1, Math.round(prefCountRaw));

  const prefRatiosRaw = input.preferredRatios ?? DEFAULT_QUIZ_CONFIG.ratios;
  const prefRatioSum =
    prefRatiosRaw.easy + prefRatiosRaw.medium + prefRatiosRaw.hard;
  const preferredRatios: Record<Difficulty, number> =
    prefRatiosRaw.easy >= 0 &&
    prefRatiosRaw.medium >= 0 &&
    prefRatiosRaw.hard >= 0 &&
    Math.abs(prefRatioSum - 100) <= 0.001
      ? {
          easy: Math.round(prefRatiosRaw.easy),
          medium: Math.round(prefRatiosRaw.medium),
          hard: Math.round(prefRatiosRaw.hard),
        }
      : { ...DEFAULT_QUIZ_CONFIG.ratios };

  if (totalAvailable <= 0) {
    return {
      questionCount: preferredCount,
      ratios: preferredRatios,
      allocation: { easy: 0, medium: 0, hard: 0 },
      isAdjusted: false,
      totalAvailable: 0,
    };
  }

  const questionCount = Math.min(preferredCount, totalAvailable);

  // Fast path: check if preferredRatios is already feasible for questionCount
  try {
    const directAllocation = allocateQuestionsByDifficulty(
      questionCount,
      preferredRatios,
    );
    const hasShortage = DIFFICULTY_ORDER.some(
      (d) => directAllocation[d] > avail[d],
    );
    if (!hasShortage) {
      return {
        questionCount,
        ratios: preferredRatios,
        allocation: directAllocation,
        isAdjusted: questionCount !== preferredCount,
        totalAvailable,
      };
    }
  } catch {
    // Fall through to constrained water-filling allocation
  }

  // Constrained water-filling: distribute questionCount across buckets bounded by avail[d]
  const targetCounts: DifficultyAllocation = { easy: 0, medium: 0, hard: 0 };
  const remainingCap: Record<Difficulty, number> = { ...avail };
  let remainingToAllocate = questionCount;

  while (remainingToAllocate > 0) {
    const activeBuckets = DIFFICULTY_ORDER.filter((d) => remainingCap[d] > 0);
    if (activeBuckets.length === 0) {
      break;
    }

    let weightSum = activeBuckets.reduce(
      (sum, d) => sum + Math.max(0, preferredRatios[d]),
      0,
    );
    const getWeight = (d: Difficulty) =>
      weightSum > 0 ? Math.max(0, preferredRatios[d]) : remainingCap[d];
    if (weightSum <= 0) {
      weightSum = activeBuckets.reduce((sum, d) => sum + remainingCap[d], 0);
    }

    const quotas = activeBuckets.map((d) => ({
      difficulty: d,
      quota: (remainingToAllocate * getWeight(d)) / weightSum,
    }));

    const saturated = quotas.filter(
      (item) => item.quota >= remainingCap[item.difficulty],
    );

    if (saturated.length > 0) {
      for (const item of saturated) {
        const d = item.difficulty;
        const take = remainingCap[d];
        targetCounts[d] += take;
        remainingToAllocate -= take;
        remainingCap[d] = 0;
      }
      continue;
    }

    // No bucket exceeds its remaining capacity; use largest-remainder
    const exact = quotas.map((item) => {
      const base = Math.floor(item.quota);
      return {
        difficulty: item.difficulty,
        base,
        remainder: item.quota - base,
      };
    });

    for (const item of exact) {
      targetCounts[item.difficulty] += item.base;
      remainingCap[item.difficulty] -= item.base;
      remainingToAllocate -= item.base;
    }

    const sortedByRem = [...exact].sort((a, b) => {
      if (b.remainder !== a.remainder) {
        return b.remainder - a.remainder;
      }
      return (
        DIFFICULTY_ORDER.indexOf(a.difficulty) -
        DIFFICULTY_ORDER.indexOf(b.difficulty)
      );
    });

    for (const item of sortedByRem) {
      if (remainingToAllocate <= 0) break;
      if (remainingCap[item.difficulty] > 0) {
        targetCounts[item.difficulty] += 1;
        remainingCap[item.difficulty] -= 1;
        remainingToAllocate -= 1;
      }
    }
    break;
  }

  const ratios = countsToFeasibleRatios(targetCounts, questionCount, avail);
  const allocation = allocateQuestionsByDifficulty(questionCount, ratios);

  const isAdjusted =
    questionCount !== preferredCount ||
    ratios.easy !== preferredRatios.easy ||
    ratios.medium !== preferredRatios.medium ||
    ratios.hard !== preferredRatios.hard;

  return {
    questionCount,
    ratios,
    allocation,
    isAdjusted,
    totalAvailable,
  };
}

/**
 * Fisher-Yates shuffle with injectable PRNG (deterministic in unit tests).
 */
export function shuffleArray<T>(
  items: readonly T[],
  rng: () => number = Math.random
): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface GeneratedAttemptBlueprint {
  questionIds: string[];
  optionOrders: Record<string, string[]>;
  allocation: DifficultyAllocation;
}

/**
 * Generates an attempt question list and per-question option ordering.
 * Guarantees no duplicate questions and throws InsufficientQuestionsError if any bucket lacks items.
 */
export function generateAttemptBlueprint(
  topicQuestions: Question[],
  config: QuizConfig = DEFAULT_QUIZ_CONFIG,
  rng: () => number = Math.random
): GeneratedAttemptBlueprint {
  // Deduplicate source pool by id defensively
  const uniqueById = new Map<string, Question>();
  for (const q of topicQuestions) {
    if (!uniqueById.has(q.id)) {
      uniqueById.set(q.id, q);
    }
  }
  const pool = Array.from(uniqueById.values());

  const allocation = allocateQuestionsByDifficulty(
    config.questionCount,
    config.ratios
  );
  const shortages = detectQuestionShortages(pool, allocation);

  if (shortages.length > 0) {
    throw new InsufficientQuestionsError(shortages);
  }

  const selected: Question[] = [];
  for (const difficulty of DIFFICULTY_ORDER) {
    const bucket = pool.filter((q) => q.difficulty === difficulty);
    const shuffledBucket = shuffleArray(bucket, rng);
    selected.push(...shuffledBucket.slice(0, allocation[difficulty]));
  }

  const orderedQuestions = shuffleArray(selected, rng);
  const questionIds = orderedQuestions.map((q) => q.id);
  const optionOrders: Record<string, string[]> = {};

  for (const q of orderedQuestions) {
    const shuffledOptions = shuffleArray(q.options, rng);
    optionOrders[q.id] = shuffledOptions.map((opt) => opt.id);
  }

  return {
    questionIds,
    optionOrders,
    allocation,
  };
}

/**
 * Reconstructs ordered options for a question using the saved option order array.
 */
export function orderQuestionOptions(
  options: QuestionOption[],
  savedOrder?: string[]
): QuestionOption[] {
  if (!savedOrder || savedOrder.length === 0) {
    return [...options];
  }
  const byId = new Map(options.map((opt) => [opt.id, opt]));
  const ordered: QuestionOption[] = [];

  for (const id of savedOrder) {
    const found = byId.get(id);
    if (found) {
      ordered.push(found);
      byId.delete(id);
    }
  }

  for (const leftover of byId.values()) {
    ordered.push(leftover);
  }

  return ordered;
}

/**
 * Converts a bank Question into a sanitized StudentQuestionPayload without answer key or explanation.
 */
export function toStudentQuestionPayload(
  question: Question,
  savedOptionOrder?: string[]
): StudentQuestionPayload {
  return {
    id: question.id,
    topicId: question.topicId,
    difficulty: question.difficulty,
    stem: question.stem,
    options: orderQuestionOptions(question.options, savedOptionOrder),
  };
}

export interface EnrollmentLessonAccessScope {
  sectionUnlockedTopicIds: string[] | null;
  enrollmentUnlockedTopicIds: string[] | null;
}

export interface TopicAccessEvaluation {
  isLocked: boolean;
  lockReason?: string;
}

/**
 * Single Source of Truth for 3-level lesson access control:
 * Access = CourseAllowed AND SectionAllowed AND EnrollmentAllowed.
 *
 * - Course lock ALWAYS overrides Section and Enrollment.
 * - Section lock ALWAYS overrides Enrollment (an individual override can only
 *   further restrict or stay within Section-allowed lessons, never bypass Section).
 * - If a student is enrolled in multiple active LHP sections of the same course,
 *   access is granted if AT LEAST ONE active enrollment satisfies
 *   CourseAllowed AND SectionAllowed AND EnrollmentAllowed.
 */
export function evaluateThreeLevelTopicAccess(params: {
  topicId: string;
  isCourseLocked: boolean;
  isStaff: boolean;
  enrollments: EnrollmentLessonAccessScope[];
  hasActiveSections?: boolean;
}): TopicAccessEvaluation {
  const { topicId, isCourseLocked, isStaff, enrollments, hasActiveSections } = params;

  if (isCourseLocked) {
    return {
      isLocked: true,
      lockReason: 'Bài học đang được giảng viên tạm khóa ở cấp Học phần.',
    };
  }

  if (isStaff) {
    return { isLocked: false };
  }

  if (enrollments.length === 0) {
    if (hasActiveSections) {
      return {
        isLocked: true,
        lockReason: 'Chưa được mở quyền truy cập bài học này trong Lớp học phần (LHP).',
      };
    }
    // Student accessed course via legacy course_classes -> unlocked unless course-locked
    return { isLocked: false };
  }

  let deniedBySection = false;
  let deniedByEnrollment = false;

  for (const enr of enrollments) {
    const sectionAllowed =
      enr.sectionUnlockedTopicIds === null ||
      enr.sectionUnlockedTopicIds.includes(topicId);
    const enrollmentAllowed =
      enr.enrollmentUnlockedTopicIds === null ||
      enr.enrollmentUnlockedTopicIds.includes(topicId);

    if (sectionAllowed && enrollmentAllowed) {
      return { isLocked: false };
    }

    if (!sectionAllowed) {
      deniedBySection = true;
    } else if (!enrollmentAllowed) {
      deniedByEnrollment = true;
    }
  }

  if (deniedByEnrollment && !deniedBySection) {
    return {
      isLocked: true,
      lockReason:
        'Bài học này đang bị giới hạn ở cấp quyền cá nhân trong Lớp học phần.',
    };
  }

  return {
    isLocked: true,
    lockReason: 'Chưa được mở quyền truy cập bài học này trong Lớp học phần (LHP).',
  };
}

/**
 * Generates a comprehensive course exam blueprint stratified across all unlocked lessons
 * that contain published questions while also targeting the requested difficulty allocation.
 *
 * Strategy:
 * 1. Deduplicate source pool by question id and group by `topicId`.
 * 2. Compute balanced per-lesson quotas via water-filling so every unlocked lesson with
 *    questions receives a fair share (`floor(N/K)` + remainder up to each lesson's capacity).
 * 3. Within each lesson's quota, pull questions prioritizing the remaining global difficulty
 *    budget (`easy` / `medium` / `hard`) so overall difficulty ratios stay close to target
 *    without ever failing due to minor per-lesson difficulty skew or duplicating questions.
 */
export function generateCourseExamBlueprint(
  unlockedQuestions: Question[],
  config: QuizConfig = DEFAULT_QUIZ_CONFIG,
  rng: () => number = Math.random,
): GeneratedAttemptBlueprint {
  const uniqueById = new Map<string, Question>();
  for (const q of unlockedQuestions) {
    if (!uniqueById.has(q.id)) {
      uniqueById.set(q.id, q);
    }
  }
  const pool = Array.from(uniqueById.values());

  const targetAllocation = allocateQuestionsByDifficulty(
    config.questionCount,
    config.ratios,
  );
  const shortages = detectQuestionShortages(pool, targetAllocation);
  if (shortages.length > 0) {
    throw new InsufficientQuestionsError(shortages);
  }

  // Group shuffled questions by topicId -> difficulty
  const byTopic = new Map<string, Question[]>();
  for (const q of pool) {
    const arr = byTopic.get(q.topicId) ?? [];
    arr.push(q);
    byTopic.set(q.topicId, arr);
  }

  const topicIds = shuffleArray(Array.from(byTopic.keys()), rng);
  if (topicIds.length === 0) {
    throw new InsufficientQuestionsError([
      { difficulty: 'medium', required: config.questionCount, available: 0 },
    ]);
  }

  // Water-filling per-lesson quotas up to each lesson's total capacity
  const topicQuota = new Map<string, number>();
  const topicCap = new Map<string, number>();
  for (const tid of topicIds) {
    topicQuota.set(tid, 0);
    topicCap.set(tid, byTopic.get(tid)!.length);
  }

  let remainingToAssign = config.questionCount;
  while (remainingToAssign > 0) {
    const eligible = topicIds.filter(
      (tid) => (topicQuota.get(tid) ?? 0) < (topicCap.get(tid) ?? 0),
    );
    if (eligible.length === 0) {
      break;
    }
    const baseAdd = Math.floor(remainingToAssign / eligible.length);
    if (baseAdd > 0) {
      let progressed = false;
      for (const tid of eligible) {
        const cur = topicQuota.get(tid) ?? 0;
        const cap = topicCap.get(tid) ?? 0;
        const add = Math.min(baseAdd, cap - cur, remainingToAssign);
        if (add > 0) {
          topicQuota.set(tid, cur + add);
          remainingToAssign -= add;
          progressed = true;
        }
      }
      if (!progressed) break;
    } else {
      // Distribute remainder < eligible.length across lessons (preferring lessons with more questions first)
      const orderedEligible = [...eligible].sort(
        (a, b) => (topicCap.get(b) ?? 0) - (topicCap.get(a) ?? 0),
      );
      for (const tid of orderedEligible) {
        if (remainingToAssign <= 0) break;
        const cur = topicQuota.get(tid) ?? 0;
        const cap = topicCap.get(tid) ?? 0;
        if (cur < cap) {
          topicQuota.set(tid, cur + 1);
          remainingToAssign -= 1;
        }
      }
    }
  }

  // Prepare per-topic per-difficulty shuffled queues
  const topicDiffQueues = new Map<string, Record<Difficulty, Question[]>>();
  for (const tid of topicIds) {
    const items = byTopic.get(tid)!;
    topicDiffQueues.set(tid, {
      easy: shuffleArray(items.filter((q) => q.difficulty === 'easy'), rng),
      medium: shuffleArray(items.filter((q) => q.difficulty === 'medium'), rng),
      hard: shuffleArray(items.filter((q) => q.difficulty === 'hard'), rng),
    });
  }

  const remainingDiffNeed: DifficultyAllocation = { ...targetAllocation };
  const selected: Question[] = [];
  const selectedIds = new Set<string>();

  // First pass: satisfy each topic's quota respecting global difficulty needs
  // Process topics with fewer available items first so constrained lessons lock their slots cleanly.
  const topicsPickOrder = [...topicIds].sort(
    (a, b) => (topicCap.get(a) ?? 0) - (topicCap.get(b) ?? 0),
  );

  for (const tid of topicsPickOrder) {
    let need = topicQuota.get(tid) ?? 0;
    const queues = topicDiffQueues.get(tid)!;

    while (need > 0) {
      // Pick the difficulty with highest remaining global demand that this topic has available
      const candidateDiffs = DIFFICULTY_ORDER.filter(
        (d) => queues[d].length > 0,
      ).sort((a, b) => remainingDiffNeed[b] - remainingDiffNeed[a]);

      if (candidateDiffs.length === 0) break;

      const bestDiff = candidateDiffs[0];
      if (remainingDiffNeed[bestDiff] <= 0) {
        // Defer remaining slots from this topic to second pass if global difficulty demand can still be met elsewhere
        break;
      }

      const picked = queues[bestDiff].pop()!;
      selected.push(picked);
      selectedIds.add(picked.id);
      remainingDiffNeed[bestDiff] = Math.max(0, remainingDiffNeed[bestDiff] - 1);
      need -= 1;
    }
    topicQuota.set(tid, need);
  }

  // Second pass: fulfill any still-needed global difficulty counts from remaining topic quotas (or any unlocked topic)
  for (const d of DIFFICULTY_ORDER) {
    while (remainingDiffNeed[d] > 0) {
      // Prefer topics that still have unfilled lesson quota
      const tidWithQuota = topicsPickOrder.find(
        (tid) =>
          (topicQuota.get(tid) ?? 0) > 0 &&
          topicDiffQueues.get(tid)![d].length > 0,
      );
      const tidFallback =
        tidWithQuota ??
        topicsPickOrder.find((tid) => topicDiffQueues.get(tid)![d].length > 0);
      if (!tidFallback) {
        break;
      }
      const picked = topicDiffQueues.get(tidFallback)![d].pop()!;
      if (!selectedIds.has(picked.id)) {
        selected.push(picked);
        selectedIds.add(picked.id);
        remainingDiffNeed[d] -= 1;
        const q = topicQuota.get(tidFallback) ?? 0;
        if (q > 0) {
          topicQuota.set(tidFallback, q - 1);
        }
      }
    }
  }

  // Safety top-up if rounding left any slots short
  if (selected.length < config.questionCount) {
    for (const tid of topicsPickOrder) {
      const queues = topicDiffQueues.get(tid)!;
      for (const d of DIFFICULTY_ORDER) {
        while (selected.length < config.questionCount && queues[d].length > 0) {
          const picked = queues[d].pop()!;
          if (!selectedIds.has(picked.id)) {
            selected.push(picked);
            selectedIds.add(picked.id);
          }
        }
      }
    }
  }

  const orderedQuestions = shuffleArray(selected, rng);
  const questionIds = orderedQuestions.map((q) => q.id);
  const optionOrders: Record<string, string[]> = {};
  const actualAllocation: DifficultyAllocation = { easy: 0, medium: 0, hard: 0 };

  for (const q of orderedQuestions) {
    actualAllocation[q.difficulty] += 1;
    const shuffledOptions = shuffleArray(q.options, rng);
    optionOrders[q.id] = shuffledOptions.map((opt) => opt.id);
  }

  return {
    questionIds,
    optionOrders,
    allocation: actualAllocation,
  };
}
