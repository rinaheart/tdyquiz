import type {
  StudentAnalyticsBucket,
  StudentAnalyticsRow,
} from '../../types/analytics';

export function roundPercent1(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 10) / 10;
}

export function computeWeightedAccuracy(
  correctCount: number,
  totalQuestions: number,
): number | null {
  if (!Number.isFinite(totalQuestions) || totalQuestions <= 0) {
    return null;
  }
  const safeCorrect = Number.isFinite(correctCount) ? Math.max(0, correctCount) : 0;
  return roundPercent1((safeCorrect / totalQuestions) * 100);
}

export function computeRatePercent(
  numerator: number,
  denominator: number,
): number {
  if (!Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  const safeNum = Number.isFinite(numerator) ? Math.max(0, numerator) : 0;
  return roundPercent1((safeNum / denominator) * 100);
}

export function classifyStudentStatusBucket(
  attemptsCount: number,
  weightedAccuracy: number | null,
  bestScore: number | null,
): StudentAnalyticsBucket {
  if (!Number.isFinite(attemptsCount) || attemptsCount <= 0) {
    return 'not_started';
  }
  if (weightedAccuracy !== null && weightedAccuracy < 60) {
    return 'at_risk';
  }
  if (
    (weightedAccuracy !== null && weightedAccuracy >= 80) ||
    (bestScore !== null && bestScore >= 80)
  ) {
    return 'passed';
  }
  return 'progressing';
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

const STATUS_BUCKET_LABELS: Record<StudentAnalyticsBucket, string> = {
  not_started: 'Chưa ôn tập',
  at_risk: 'Cần chú ý (< 60%)',
  progressing: 'Đang tiến bộ (60-79%)',
  passed: 'Đạt chuẩn (>= 80%)',
};

export function buildAnalyticsStudentsCsv(
  rows: StudentAnalyticsRow[],
  meta: { scopeLabel: string; modeLabel: string },
): string {
  const header = [
    'Phạm vi',
    'Chế độ',
    'Mã SV',
    'Họ và tên',
    'Email',
    'Lớp SV',
    'LHP',
    'Số bài đã ôn',
    'Tổng bài trong phạm vi',
    'Tổng lượt nộp',
    'Lượt ôn tập',
    'Lượt kiểm tra',
    'Số câu đúng',
    'Tổng số câu đã làm',
    '% Đúng (theo tổng câu)',
    '% Điểm cao nhất',
    'Lần nộp gần nhất',
    'Trạng thái',
  ];

  const lines = [header.map(escapeCsvCell).join(',')];

  for (const row of rows) {
    const line = [
      meta.scopeLabel,
      meta.modeLabel,
      row.studentCode,
      row.fullName,
      row.email,
      row.studentClassCode,
      row.sectionCodes.join('; '),
      row.studiedTopicsCount,
      row.totalScopeTopicsCount,
      row.submittedAttemptsCount,
      row.practiceAttemptsCount,
      row.examAttemptsCount,
      row.totalCorrectAnswers,
      row.totalQuestionsAnswered,
      row.weightedAccuracyPercent !== null ? `${row.weightedAccuracyPercent}%` : '',
      row.bestScorePercent !== null ? `${row.bestScorePercent}%` : '',
      row.lastAttemptAt ?? '',
      STATUS_BUCKET_LABELS[row.statusBucket] ?? row.statusBucket,
    ];
    lines.push(line.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
