import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BadgeCheck,
  CheckCircle2,
  Flag,
  PlusCircle,
  RotateCcw,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { ModalDialog } from '../../components/common/ModalDialog';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AttemptResultPayload,
  QuestionFlagReasonCode,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';
import { DIFFICULTY_LABELS } from '../../utils/quiz';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const STUDENT_FLAG_REASONS: Array<{ value: QuestionFlagReasonCode; label: string }> = [
  { value: 'wrong_answer', label: 'Đáp án đúng có thể chưa chính xác' },
  { value: 'ambiguous_stem', label: 'Câu hỏi chưa rõ nghĩa / gây nhầm lẫn' },
  { value: 'typo_formatting', label: 'Lỗi chính tả / hiển thị công thức' },
  { value: 'outdated_content', label: 'Nội dung chưa cập nhật' },
  { value: 'other', label: 'Lý do khác' },
];

type ReviewFilter = 'all' | 'correct' | 'incorrect' | 'unanswered';

export function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { dataService } = useAppServices();

  const [result, setResult] = useState<AttemptResultPayload | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Student Question Flag modal state
  const [flagTarget, setFlagTarget] = useState<{
    questionId: string;
    index: number;
  } | null>(null);
  const [flagReason, setFlagReason] =
    useState<QuestionFlagReasonCode>('wrong_answer');
  const [flagNote, setFlagNote] = useState('');
  const [flagSubmitting, setFlagSubmitting] = useState(false);
  const [flagError, setFlagError] = useState<string | null>(null);
  const [flaggedQuestionIds, setFlaggedQuestionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [flagNotice, setFlagNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    let active = true;
    dataService
      .getAttemptResult(attemptId)
      .then((data) => {
        if (active) setResult(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải kết quả bài làm.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attemptId, dataService]);

  const filteredItems = useMemo(() => {
    if (!result) return [];
    if (filter === 'correct') return result.items.filter((i) => i.isCorrect);
    if (filter === 'incorrect') {
      return result.items.filter(
        (i) => !i.isCorrect && i.selectedOptionId !== null
      );
    }
    if (filter === 'unanswered') {
      return result.items.filter((i) => i.selectedOptionId === null);
    }
    return result.items;
  }, [result, filter]);

  const handleJumpToQuestion = (questionId: string, questionIndex: number) => {
    const targetVisible = filteredItems.some(
      (item) => item.questionId === questionId,
    );
    if (!targetVisible) {
      setFilter('all');
    }
    requestAnimationFrame(() => {
      const el = document.getElementById(`result-q-${questionIndex}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const openFlagModal = (questionId: string, index: number) => {
    setFlagTarget({ questionId, index });
    setFlagReason('wrong_answer');
    setFlagNote('');
    setFlagError(null);
  };

  const handleSubmitFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!flagTarget) return;
    setFlagSubmitting(true);
    setFlagError(null);
    setFlagNotice(null);
    try {
      await dataService.createQuestionFlag(flagTarget.questionId, {
        reasonCode: flagReason,
        note: flagNote.trim() || undefined,
      });
      setFlaggedQuestionIds((prev) => {
        const next = new Set(prev);
        next.add(flagTarget.questionId);
        return next;
      });
      setFlagNotice(
        `Đã gửi báo lỗi cho Câu ${flagTarget.index}. Giảng viên phụ trách ngân hàng câu hỏi sẽ kiểm tra và phản hồi.`,
      );
      setFlagTarget(null);
    } catch (err) {
      setFlagError(
        err instanceof Error ? err.message : 'Không thể gửi báo lỗi câu hỏi.',
      );
    } finally {
      setFlagSubmitting(false);
    }
  };

  return (
    <AppShell
      pageTitle="Kết quả bài làm"
      mobileBackTo="/history"
      mobileBackLabel="Quay lại lịch sử làm bài"
    >
      <div className="space-y-5 sm:space-y-6">
        <Link
          to="/history"
          className="hidden min-h-[42px] items-center gap-2 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E] lg:inline-flex"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại lịch sử làm bài
        </Link>

        {loading ? (
          <LoadingState label="Đang tải kết quả và lời giải..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : result ? (() => {
          const isExamMode =
            result.attemptMode === 'exam' ||
            result.topicId.startsWith('topic-course-exam-') ||
            result.topicId.startsWith('course-exam:');
          const isExamSummaryOnly =
            result.reviewPolicy === 'exam_summary_only' ||
            (isExamMode && result.items.some((item) => item.correctOptionId === null));

          const difficultyStats = (['easy', 'medium', 'hard'] as const).map(
            (level) => {
              const itemsAtLevel = result.items.filter(
                (item) => item.difficulty === level,
              );
              const correctAtLevel = itemsAtLevel.filter(
                (item) => item.isCorrect,
              ).length;
              return {
                level,
                label: DIFFICULTY_LABELS[level],
                correct: correctAtLevel,
                total: itemsAtLevel.length,
              };
            },
          );

          return (
            <div className="space-y-6">
              {/* Contextual Page Header */}
              <header className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#3F4947]">
                    <span className="rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#223C39]">
                      {isExamMode ? 'Kiểm tra tổng hợp' : 'Ôn tập theo bài'}
                    </span>
                    <span className="font-semibold text-[#00443E]">
                      {result.courseTitle}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {formatDateTimeVi(result.submittedAt)}
                    </span>
                  </div>
                  <h1 className="mt-1.5 font-display text-2xl font-bold leading-snug tracking-[-0.02em] text-[#191C1C] sm:text-[30px]">
                    {result.topicTitle}
                  </h1>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${result.passed
                      ? 'bg-[#CAE5E0] text-[#223C39]'
                      : 'bg-[#FFDAD6] text-[#93000A]'
                    }`}
                >
                  {result.passed ? (
                    <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {result.passed
                      ? `Đạt yêu cầu (≥ ${result.passThresholdPercent}%)`
                      : `Chưa đạt (cần ${result.passThresholdPercent}%)`}
                  </span>
                </span>
              </header>

              {/* 2-Column Desktop Result Workspace (Stitch sv_08 / sv_09) */}
              <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-[340px_1fr]">
                {/* Left Sticky Summary Column */}
                <aside className="flex flex-col gap-4 lg:sticky lg:top-8">
                  <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs sm:p-6">
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <p className="text-xs font-medium text-[#3F4947]">
                          Điểm tổng kết
                        </p>
                        <p className="mt-1 text-xs text-[#3F4947] tabular-nums">
                          Đúng {result.correctCount}/{result.totalQuestions} câu
                        </p>
                      </div>
                      <span
                        className={`font-display text-4xl font-bold leading-none tabular-nums ${result.passed ? 'text-[#00443E]' : 'text-[#A30E0E]'
                          }`}
                        data-testid="result-score"
                      >
                        {result.scorePercent}%
                      </span>
                    </div>

                    {/* Visual score bar with pass threshold tick */}
                    <div className="mt-4">
                      <div
                        className="relative h-2.5 w-full overflow-visible rounded-full bg-[#ECEEED]"
                        role="progressbar"
                        aria-valuenow={result.scorePercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label="Tỷ lệ điểm đạt được"
                      >
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ${result.passed ? 'bg-[#00443E]' : 'bg-[#A30E0E]'
                            }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, result.scorePercent))}%`,
                          }}
                        />
                        <div
                          className="absolute -top-1 -bottom-1 w-0.5 bg-[#191C1C]"
                          style={{ left: `${result.passThresholdPercent}%` }}
                          aria-hidden="true"
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-[#3F4947] tabular-nums">
                        <span>0%</span>
                        <span className="font-medium text-[#191C1C]">
                          Ngưỡng {result.passThresholdPercent}%
                        </span>
                        <span>100%</span>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-4 gap-2 border-t border-[#ECEEED] pt-4 text-center">
                      <div>
                        <p className="text-[11px] font-medium text-[#3F4947]">Tổng</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#191C1C]">
                          {result.totalQuestions}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#3F4947]">Đúng</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#00443E]">
                          {result.correctCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#3F4947]">Sai</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#A30E0E]">
                          {result.incorrectCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#3F4947]">Trống</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#3F4947]">
                          {result.unansweredCount}
                        </p>
                      </div>
                    </div>

                    {/* Per-difficulty score breakdown */}
                    <div
                      className="mt-4 grid grid-cols-3 gap-2 border-t border-[#ECEEED] pt-4 text-center"
                      data-testid="result-difficulty-breakdown"
                    >
                      {difficultyStats.map((stat) => (
                        <div
                          key={stat.level}
                          className="rounded-lg bg-[#F2F4F2] px-2.5 py-2"
                        >
                          <p className="text-[11px] font-medium text-[#3F4947]">
                            {stat.label}
                          </p>
                          <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#191C1C]">
                            {stat.correct}/{stat.total}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Action buttons */}
                  <div className="flex flex-col gap-2.5">
                    <Link
                      to={
                        isExamMode
                          ? '/catalog?mode=exam'
                          : `/topic/${result.topicId}`
                      }
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
                    >
                      {isExamMode ? (
                        <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {isExamMode
                          ? 'Tạo đề kiểm tra tổng hợp mới'
                          : 'Luyện tập lại chủ đề này'}
                      </span>
                    </Link>

                    {result.incorrectCount > 0 || result.unansweredCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setFilter(
                            result.incorrectCount > 0 ? 'incorrect' : 'unanswered',
                          );
                          requestAnimationFrame(() => {
                            document
                              .getElementById('result-review-section')
                              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          });
                        }}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#A30E0E]/35 bg-[#FFDAD6]/45 px-5 py-2.5 text-sm font-semibold text-[#93000A] transition-colors duration-100 hover:bg-[#FFDAD6]/75"
                      >
                        <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          Ôn nhanh{' '}
                          {result.incorrectCount > 0
                            ? `${result.incorrectCount} câu sai`
                            : `${result.unansweredCount} câu bỏ trống`}
                        </span>
                      </button>
                    ) : null}

                    <Link
                      to={isExamMode ? '/history' : '/catalog?mode=practice'}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#BEC9C6]/60 bg-[#F2F4F2] px-5 py-2.5 text-sm font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#ECEEED]"
                    >
                      <span>{isExamMode ? 'Về lịch sử' : 'Về khóa học'}</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  </div>
                </aside>

                {/* Right Column: Jump Strip + Policy Banner + Detailed Review */}
                <div className="min-w-0 space-y-5">
                  {result.items.length > 1 ? (
                    <section
                      aria-label="Chuyển nhanh đến câu hỏi"
                      className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5"
                    >
                      <p className="text-xs font-semibold text-[#3F4947]">
                        Chuyển nhanh đến câu hỏi
                      </p>
                      <div className="relative mt-3">
                        <div className="no-scrollbar flex snap-x gap-2 overflow-x-auto pb-0.5">
                          {result.items.map((item, idx) => {
                            const isUnanswered = item.selectedOptionId === null;
                            const tileStyle = item.isCorrect
                              ? 'border-[#00443E]/25 bg-[#CAE5E0]/55 text-[#00443E]'
                              : isUnanswered
                                ? 'border-[#BEC9C6]/75 bg-[#F2F4F2] text-[#3F4947]'
                                : 'border-[#A30E0E]/30 bg-[#FFDAD6]/50 text-[#A30E0E]';
                            const statusLabel = item.isCorrect
                              ? 'đúng'
                              : isUnanswered
                                ? 'chưa trả lời'
                                : 'sai';
                            return (
                              <button
                                key={item.questionId}
                                type="button"
                                onClick={() =>
                                  handleJumpToQuestion(item.questionId, idx + 1)
                                }
                                aria-label={`Đến câu ${idx + 1}, ${statusLabel}`}
                                className={`flex h-10 w-10 shrink-0 snap-start items-center justify-center rounded-lg border font-mono text-xs font-bold tabular-nums transition-opacity active:opacity-75 ${tileStyle}`}
                              >
                                {idx + 1}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </section>
                  ) : null}

                  {/* Exam Review Policy Banner */}
                  {isExamSummaryOnly ? (
                    <div
                      className="flex items-start gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-[#F2F4F2] p-4 text-xs leading-relaxed text-[#3F4947]"
                      role="status"
                      data-testid="exam-review-policy-banner"
                    >
                      <Shield
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-[#191C1C]">
                          Chế độ Kiểm tra tổng hợp: Ẩn đáp án đúng &amp; giải thích chi tiết
                        </p>
                        <p className="mt-0.5">
                          Hệ thống hiển thị điểm tổng hợp và trạng thái Đúng/Sai đối với phương án bạn đã chọn. Để xem giải thích chi tiết từng câu, vui lòng luyện tập ở mục <strong>Ôn tập</strong>.
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* Detailed Question-by-Question Review */}
                  <section id="result-review-section" className="scroll-mt-16 space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <h2 className="font-display text-lg font-semibold tracking-tight text-[#191C1C]">
                        {isExamSummaryOnly
                          ? 'Tổng quan các câu đã làm'
                          : 'Xem lại đáp án'}
                      </h2>

                      <div
                        className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:w-auto"
                        role="group"
                        aria-label="Lọc câu hỏi đã làm"
                      >
                        <button
                          type="button"
                          onClick={() => setFilter('all')}
                          className={`min-h-[36px] shrink-0 snap-start rounded-md px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${filter === 'all'
                              ? 'bg-white text-[#191C1C] shadow-xs'
                              : 'text-[#3F4947] hover:text-[#191C1C]'
                            }`}
                        >
                          Tất cả ({result.totalQuestions})
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilter('correct')}
                          className={`min-h-[36px] shrink-0 snap-start rounded-md px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${filter === 'correct'
                              ? 'bg-white text-[#191C1C] shadow-xs'
                              : 'text-[#3F4947] hover:text-[#191C1C]'
                            }`}
                        >
                          Đúng ({result.correctCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => setFilter('incorrect')}
                          className={`min-h-[36px] shrink-0 snap-start rounded-md px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${filter === 'incorrect'
                              ? 'bg-white text-[#191C1C] shadow-xs'
                              : 'text-[#3F4947] hover:text-[#191C1C]'
                            }`}
                        >
                          Làm sai ({result.incorrectCount})
                        </button>
                        {result.unansweredCount > 0 ? (
                          <button
                            type="button"
                            onClick={() => setFilter('unanswered')}
                            className={`min-h-[36px] shrink-0 snap-start rounded-md px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${filter === 'unanswered'
                                ? 'bg-white text-[#191C1C] shadow-xs'
                                : 'text-[#3F4947] hover:text-[#191C1C]'
                              }`}
                          >
                            Bỏ trống ({result.unansweredCount})
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {flagNotice ? (
                      <div
                        role="status"
                        className="flex items-center gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-xs font-medium text-[#00443E]"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{flagNotice}</span>
                      </div>
                    ) : null}

                    <div className="space-y-4">
                      {filteredItems.map((item) => {
                        const originalIndex =
                          result.items.findIndex(
                            (orig) => orig.questionId === item.questionId,
                          ) + 1;

                        return (
                          <article
                            key={item.questionId}
                            id={`result-q-${originalIndex}`}
                            data-testid="result-question-card"
                            data-question-id={item.questionId}
                            className="scroll-mt-16 min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-5 sm:p-6"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-mono font-medium text-[#3F4947] tabular-nums">
                                Câu {originalIndex} ·{' '}
                                {DIFFICULTY_LABELS[item.difficulty]}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${item.isCorrect
                                    ? 'bg-[#CAE5E0] text-[#223C39]'
                                    : 'bg-[#FFDAD6] text-[#93000A]'
                                  }`}
                              >
                                {item.isCorrect ? (
                                  <>
                                    <CheckCircle2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Chính xác
                                  </>
                                ) : (
                                  <>
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    {item.selectedOptionId === null
                                      ? 'Chưa trả lời'
                                      : 'Chưa đúng'}
                                  </>
                                )}
                              </span>
                            </div>

                            <div className="mt-3 font-display text-[15px] font-semibold leading-relaxed text-[#191C1C] sm:text-base">
                              <MarkdownContent content={item.stem} />
                            </div>

                            <div className="mt-4 space-y-2">
                              {item.options.map((option, optIdx) => {
                                const isCorrectOpt =
                                  !isExamSummaryOnly &&
                                  item.correctOptionId !== null &&
                                  option.id === item.correctOptionId;
                                const isSelectedOpt =
                                  option.id === item.selectedOptionId;
                                const letter =
                                  OPTION_LETTERS[optIdx] ?? String(optIdx + 1);

                                let borderClass = 'border-[#BEC9C6]/50 bg-white';
                                if (isExamSummaryOnly) {
                                  if (isSelectedOpt) {
                                    borderClass = item.isCorrect
                                      ? 'border-[#00443E]/40 bg-[#CAE5E0]/45'
                                      : 'border-[#A30E0E]/40 bg-[#FFDAD6]/45';
                                  }
                                } else if (isCorrectOpt) {
                                  borderClass = 'border-[#00443E]/40 bg-[#CAE5E0]/50';
                                } else if (isSelectedOpt && !isCorrectOpt) {
                                  borderClass = 'border-[#A30E0E]/40 bg-[#FFDAD6]/45';
                                }

                                const statusTag = isExamSummaryOnly ? (
                                  isSelectedOpt ? (
                                    <span
                                      className={
                                        item.isCorrect
                                          ? 'text-[#00443E]'
                                          : 'text-[#A30E0E]'
                                      }
                                    >
                                      {item.isCorrect
                                        ? 'Bạn chọn · Chính xác'
                                        : 'Bạn chọn · Chưa đúng'}
                                    </span>
                                  ) : null
                                ) : isCorrectOpt && isSelectedOpt ? (
                                  <span className="text-[#00443E]">
                                    Bạn chọn · Đáp án đúng
                                  </span>
                                ) : isCorrectOpt ? (
                                  <span className="text-[#00443E]">
                                    Đáp án đúng
                                  </span>
                                ) : isSelectedOpt ? (
                                  <span className="text-[#A30E0E]">Bạn chọn</span>
                                ) : null;

                                return (
                                  <div
                                    key={option.id}
                                    className={`flex flex-col gap-1.5 rounded-lg border px-3.5 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${borderClass}`}
                                  >
                                    <div className="flex min-w-0 items-start gap-2.5">
                                      <span
                                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${isSelectedOpt && !item.isCorrect
                                            ? 'bg-[#A30E0E] text-white'
                                            : 'bg-[#00443E] text-white'
                                          }`}
                                      >
                                        {letter}
                                      </span>
                                      <span className="min-w-0 flex-1 break-words leading-relaxed text-[#191C1C]">
                                        {option.text}
                                      </span>
                                    </div>
                                    {statusTag ? (
                                      <span className="pl-8 text-xs font-semibold sm:shrink-0 sm:pl-0 sm:whitespace-nowrap">
                                        {statusTag}
                                      </span>
                                    ) : null}
                                  </div>
                                );
                              })}
                            </div>

                            {!isExamSummaryOnly && item.explanation ? (
                              <div className="mt-4 rounded-lg bg-[#F2F4F2] p-4 text-sm">
                                <p className="font-display text-[13px] font-semibold text-[#00443E]">
                                  Giải thích chi tiết
                                </p>
                                <div className="mt-1 leading-relaxed text-[#3F4947]">
                                  <MarkdownContent content={item.explanation} compact />
                                </div>
                              </div>
                            ) : null}

                            {!isExamSummaryOnly ? (
                              <div className="mt-3 flex justify-end border-t border-[#ECEEED] pt-3">
                                {flaggedQuestionIds.has(item.questionId) ? (
                                  <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#F2F4F2] px-3 py-1.5 text-xs font-medium text-[#00443E]">
                                    <CheckCircle2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Đã gửi báo lỗi
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openFlagModal(item.questionId, originalIndex)
                                    }
                                    data-testid="student-report-flag-btn"
                                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#3F4947] transition-colors hover:bg-[#FFF3EE] hover:text-[#602E19]"
                                  >
                                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                                    Báo lỗi câu hỏi
                                  </button>
                                )}
                              </div>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>

                    {filteredItems.length >= 3 ? (
                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                          }
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6]/85 bg-white px-4 text-xs font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2]"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          Về đầu trang
                        </button>
                      </div>
                    ) : null}
                  </section>
                </div>
              </div>
            </div>
          );
        })() : null}
      </div>

      <ModalDialog
        open={Boolean(flagTarget)}
        title={flagTarget ? `Báo lỗi Câu ${flagTarget.index}` : 'Báo lỗi câu hỏi'}
        onClose={() => setFlagTarget(null)}
        busy={flagSubmitting}
        maxWidthClass="max-w-md"
        closeLabel="Đóng hộp thoại báo lỗi câu hỏi"
      >
        <form onSubmit={(e) => void handleSubmitFlag(e)} className="space-y-4">
          <p className="text-xs leading-relaxed text-[#3F4947]">
            Nếu bạn phát hiện đáp án, câu dẫn hoặc lời giải có điểm chưa hợp lý, hãy chọn lý do và gửi về cho giảng viên phụ trách ngân hàng câu hỏi rà soát.
          </p>

          <div>
            <label
              htmlFor="student-flag-reason"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Lý do báo lỗi *
            </label>
            <select
              id="student-flag-reason"
              value={flagReason}
              onChange={(e) =>
                setFlagReason(e.target.value as QuestionFlagReasonCode)
              }
              className="mt-1 min-h-[42px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-sm focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20"
            >
              {STUDENT_FLAG_REASONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="student-flag-note"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Ghi chú thêm (tùy chọn)
            </label>
            <textarea
              id="student-flag-note"
              rows={3}
              maxLength={1000}
              value={flagNote}
              onChange={(e) => setFlagNote(e.target.value)}
              placeholder="VD: Theo giáo trình trang 42, phương án B mới chính xác..."
              className="mt-1 w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20"
            />
          </div>

          {flagError ? (
            <div
              className="flex items-start gap-2 rounded-lg border border-[#A30E0E] bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{flagError}</span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFlagTarget(null)}
              className="inline-flex min-h-[42px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm font-medium text-[#191C1C] hover:bg-[#F8FAF8]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={flagSubmitting}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#602E19] px-4 py-2 text-sm font-semibold text-white hover:bg-[#7C442E] disabled:opacity-60"
            >
              <Flag className="h-4 w-4" aria-hidden="true" />
              {flagSubmitting ? 'Đang gửi…' : 'Gửi báo lỗi'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </AppShell>
  );
}
