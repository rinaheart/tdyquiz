import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildAnalyticsStudentsCsv,
  classifyStudentStatusBucket,
  computeRatePercent,
  computeWeightedAccuracy,
  roundPercent1,
} from '../../shared/domain/analytics';
import type { StudentAnalyticsRow } from '../../shared/types';

test('computeWeightedAccuracy weights by total questions rather than unweighted attempt mean', () => {
  // Attempt 1: 10/10 (100%), Attempt 2: 15/30 (50%)
  // Unweighted avg = 75%, Weighted accuracy = 25/40 = 62.5%
  assert.equal(computeWeightedAccuracy(25, 40), 62.5);
  assert.equal(computeWeightedAccuracy(0, 0), null);
  assert.equal(computeWeightedAccuracy(7, 9), 77.8);
  assert.equal(roundPercent1(83.3333), 83.3);
  assert.equal(computeRatePercent(3, 8), 37.5);
  assert.equal(computeRatePercent(0, 0), 0);
});

test('classifyStudentStatusBucket categorizes not_started, at_risk, progressing, and passed', () => {
  assert.equal(classifyStudentStatusBucket(0, null, null), 'not_started');
  assert.equal(classifyStudentStatusBucket(2, 59.9, 70), 'at_risk');
  assert.equal(classifyStudentStatusBucket(2, 65, 75), 'progressing');
  assert.equal(classifyStudentStatusBucket(2, 72, 80), 'passed');
  assert.equal(classifyStudentStatusBucket(1, 80, 80), 'passed');
});

test('buildAnalyticsStudentsCsv includes UTF-8 BOM and RFC-4180 quotes', () => {
  const rows: StudentAnalyticsRow[] = [
    {
      email: 'sv01@tdy.local',
      userId: 'u-1',
      studentCode: 'DD25001',
      fullName: 'Nguyễn, "Minh" An',
      studentClassCode: 'DD25A',
      studentClassName: 'Điều dưỡng 25A',
      sectionCodes: ['LHP-01', 'LHP-02'],
      studiedTopicsCount: 2,
      totalScopeTopicsCount: 4,
      submittedAttemptsCount: 3,
      practiceAttemptsCount: 2,
      examAttemptsCount: 1,
      totalQuestionsAnswered: 40,
      totalCorrectAnswers: 32,
      weightedAccuracyPercent: 80,
      bestScorePercent: 90,
      lastAttemptAt: '2026-12-08T10:00:00.000Z',
      statusBucket: 'passed',
    },
  ];

  const csv = buildAnalyticsStudentsCsv(rows, {
    scopeLabel: 'DTH / LHP-01',
    modeLabel: 'Ôn tập',
  });

  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.equal(csv.includes('"Nguyễn, ""Minh"" An"'), true);
  assert.equal(csv.includes('LHP-01; LHP-02'), true);
  assert.equal(csv.includes('80%'), true);
  assert.equal(csv.includes('90%'), true);
});
