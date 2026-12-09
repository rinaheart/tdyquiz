import type { AttemptStatus, Topic } from '../types/domain';

export interface AccountMetricAttemptInput {
  topicId: string;
  status: AttemptStatus;
  scorePct?: number | null;
  correctCount?: number | null;
  totalQuestions: number;
  startedAt: string;
  submittedAt?: string | null;
}

export interface AccountLearningSummary {
  totalAccessibleTopics: number;
  studiedTopicsCount: number;
  completionRatePct: number;
  submittedAttemptsCount: number;
  inProgressAttemptsCount: number;
  averageScore10: number | null;
  averageScorePct: number | null;
  totalQuestionsAnswered: number;
  totalCorrectAnswers: number;
  studyStreakDays: number;
}

/**
 * Extracts a single Vietnamese-friendly avatar initial from a student's name.
 * Vietnamese names put the given name last (e.g. "Nguyễn Thị Kim Ân" -> "Â").
 */
export function getVietnameseAvatarInitial(
  displayName?: string | null,
  firstName?: string | null,
): string {
  const preferred = firstName?.trim();
  if (preferred) {
    const firstChar = Array.from(preferred)[0];
    return firstChar ? firstChar.toLocaleUpperCase('vi-VN') : 'T';
  }

  const cleaned = displayName
    ?.replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s*\[[^\]]*\]\s*/g, ' ')
    .trim();
  const normalized = cleaned || displayName?.trim();
  if (!normalized) {
    return 'T';
  }

  const parts = normalized.split(/\s+/).filter(Boolean);
  const lastWord = (parts[parts.length - 1] ?? normalized).replace(/^[^\p{L}\p{N}]+/u, '');
  const firstChar = Array.from(lastWord || normalized)[0];
  return firstChar ? firstChar.toLocaleUpperCase('vi-VN') : 'T';
}

function toLocalDayKey(isoOrDate: string | Date): string | null {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Counts consecutive active study days up to today (or yesterday if no session yet today).
 */
export function calculateStudyStreakDays(
  activityDates: Array<string | undefined | null>,
  now: Date = new Date(),
): number {
  const activeDayKeys = new Set<string>();
  for (const raw of activityDates) {
    if (!raw) continue;
    const key = toLocalDayKey(raw);
    if (key) {
      activeDayKeys.add(key);
    }
  }

  if (activeDayKeys.size === 0) {
    return 0;
  }

  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = toLocalDayKey(cursor);
  if (!todayKey) return 0;

  if (!activeDayKeys.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    const yesterdayKey = toLocalDayKey(cursor);
    if (!yesterdayKey || !activeDayKeys.has(yesterdayKey)) {
      return 0;
    }
  }

  let streak = 0;
  while (true) {
    const key = toLocalDayKey(cursor);
    if (!key || !activeDayKeys.has(key)) {
      break;
    }
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

/**
 * Computes account-level learning metrics from accessible topics and the user's real quiz attempts.
 */
export function computeAccountLearningSummary(
  topics: Pick<Topic, 'id'>[],
  attempts: AccountMetricAttemptInput[],
  now: Date = new Date(),
): AccountLearningSummary {
  const accessibleTopicIds = new Set(topics.map((t) => t.id));
  const submitted = attempts.filter((a) => a.status === 'submitted');
  const inProgress = attempts.filter((a) => a.status === 'in_progress');

  const studiedTopicIds = new Set<string>();
  for (const attempt of submitted) {
    if (accessibleTopicIds.size === 0 || accessibleTopicIds.has(attempt.topicId)) {
      studiedTopicIds.add(attempt.topicId);
    }
  }

  const totalAccessibleTopics = topics.length;
  const studiedTopicsCount = studiedTopicIds.size;
  const completionRatePct =
    totalAccessibleTopics > 0
      ? Math.round((studiedTopicsCount / totalAccessibleTopics) * 100)
      : 0;

  const scored = submitted.filter((a) => typeof a.scorePct === 'number');
  const averageScorePct =
    scored.length > 0
      ? Math.round(
          scored.reduce((sum, a) => sum + (a.scorePct ?? 0), 0) / scored.length,
        )
      : null;

  const averageScore10 =
    averageScorePct !== null ? Math.round((averageScorePct / 10) * 10) / 10 : null;

  const totalQuestionsAnswered = submitted.reduce(
    (sum, a) => sum + a.totalQuestions,
    0,
  );
  const totalCorrectAnswers = submitted.reduce(
    (sum, a) => sum + (a.correctCount ?? 0),
    0,
  );

  const studyStreakDays = calculateStudyStreakDays(
    attempts.map((a) => a.submittedAt ?? a.startedAt),
    now,
  );

  return {
    totalAccessibleTopics,
    studiedTopicsCount,
    completionRatePct,
    submittedAttemptsCount: submitted.length,
    inProgressAttemptsCount: inProgress.length,
    averageScore10,
    averageScorePct,
    totalQuestionsAnswered,
    totalCorrectAnswers,
    studyStreakDays,
  };
}
