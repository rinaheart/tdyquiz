import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  calculateStudyStreakDays,
  computeAccountLearningSummary,
  getVietnameseAvatarInitial,
} from '../../src/utils/accountMetrics';

describe('getVietnameseAvatarInitial', () => {
  it('picks the Vietnamese given name initial with diacritics preserved', () => {
    assert.equal(getVietnameseAvatarInitial('Nguyễn Thị Kim Ân'), 'Â');
    assert.equal(getVietnameseAvatarInitial('Trần Minh Đức'), 'Đ');
    assert.equal(getVietnameseAvatarInitial('Lê Hoàng Anh', 'Anh'), 'A');
  });

  it('ignores parenthetical role suffixes when extracting the initial', () => {
    assert.equal(getVietnameseAvatarInitial('PGS.TS. Nguyễn Minh Khôi (Owner)'), 'K');
    assert.equal(getVietnameseAvatarInitial('TS. Trần Minh Quân [GV]'), 'Q');
  });

  it('falls back cleanly when displayName is empty or whitespace', () => {
    assert.equal(getVietnameseAvatarInitial('   '), 'T');
    assert.equal(getVietnameseAvatarInitial(undefined, null), 'T');
  });
});

describe('calculateStudyStreakDays', () => {
  it('counts consecutive active days ending today', () => {
    const now = new Date(2026, 3, 18, 14, 0, 0);
    const dates = [
      new Date(2026, 3, 18, 9, 15).toISOString(),
      new Date(2026, 3, 18, 11, 30).toISOString(),
      new Date(2026, 3, 17, 19, 0).toISOString(),
      new Date(2026, 3, 16, 8, 45).toISOString(),
      new Date(2026, 3, 14, 10, 0).toISOString(), // gap on 15th
    ];
    assert.equal(calculateStudyStreakDays(dates, now), 3);
  });

  it('preserves streak when last activity was yesterday', () => {
    const now = new Date(2026, 3, 18, 10, 0, 0);
    const dates = [
      new Date(2026, 3, 17, 20, 0).toISOString(),
      new Date(2026, 3, 16, 15, 0).toISOString(),
    ];
    assert.equal(calculateStudyStreakDays(dates, now), 2);
  });

  it('returns 0 when no recent activity exists or dates are empty', () => {
    const now = new Date(2026, 3, 18, 10, 0, 0);
    assert.equal(calculateStudyStreakDays([], now), 0);
    assert.equal(
      calculateStudyStreakDays([new Date(2026, 3, 15, 10, 0).toISOString()], now),
      0,
    );
  });
});

describe('computeAccountLearningSummary', () => {
  it('calculates completion rate, 10-point average score, and streak accurately', () => {
    const now = new Date(2026, 3, 18, 12, 0, 0);
    const topics = [{ id: 't1' }, { id: 't2' }, { id: 't3' }, { id: 't4' }];
    const attempts = [
      {
        topicId: 't1',
        status: 'submitted' as const,
        scorePct: 90,
        correctCount: 9,
        totalQuestions: 10,
        startedAt: new Date(2026, 3, 18, 8, 0).toISOString(),
        submittedAt: new Date(2026, 3, 18, 8, 10).toISOString(),
      },
      {
        topicId: 't2',
        status: 'submitted' as const,
        scorePct: 80,
        correctCount: 8,
        totalQuestions: 10,
        startedAt: new Date(2026, 3, 17, 8, 0).toISOString(),
        submittedAt: new Date(2026, 3, 17, 8, 12).toISOString(),
      },
      {
        topicId: 't3',
        status: 'in_progress' as const,
        totalQuestions: 10,
        startedAt: new Date(2026, 3, 18, 11, 0).toISOString(),
      },
    ];

    const summary = computeAccountLearningSummary(topics, attempts, now);
    assert.equal(summary.totalAccessibleTopics, 4);
    assert.equal(summary.studiedTopicsCount, 2);
    assert.equal(summary.completionRatePct, 50);
    assert.equal(summary.submittedAttemptsCount, 2);
    assert.equal(summary.inProgressAttemptsCount, 1);
    assert.equal(summary.averageScorePct, 85);
    assert.equal(summary.averageScore10, 8.5);
    assert.equal(summary.totalQuestionsAnswered, 20);
    assert.equal(summary.totalCorrectAnswers, 17);
    assert.equal(summary.studyStreakDays, 2);
  });

  it('handles zero-attempt new student cleanly', () => {
    const summary = computeAccountLearningSummary([{ id: 't1' }], []);
    assert.equal(summary.completionRatePct, 0);
    assert.equal(summary.averageScorePct, null);
    assert.equal(summary.averageScore10, null);
    assert.equal(summary.studyStreakDays, 0);
  });
});
