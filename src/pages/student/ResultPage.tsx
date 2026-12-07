import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type { AttemptResultPayload } from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';
import { DIFFICULTY_LABELS } from '../../utils/quiz';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

type ReviewFilter = 'all' | 'correct' | 'incorrect' | 'unanswered';

export function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { dataService } = useAppServices();

  const [result, setResult] = useState<AttemptResultPayload | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <AppShell
      pageTitle="Kết quả bài làm"
      mobileBackTo="/history"
      mobileBackLabel="Quay lại lịch sử làm bài"
    >
      <div className="space-y-4 sm:space-y-6">
        <Link
          to="/history"
          className="hidden min-h-[40px] items-center gap-1.5 text-sm font-medium text-[#5A6B68] hover:text-[#172422] lg:inline-flex"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại lịch sử làm bài
        </Link>

        {loading ? (
          <LoadingState label="Đang tải kết quả và lời giải..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : result ? (
          <>
            {/* Result Summary Header */}
            <section className="rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#5A6B68]">
                    <span>{result.courseTitle}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{formatDateTimeVi(result.submittedAt)}</span>
                  </p>
                  <h1 className="mt-1 text-xl font-bold tracking-tight text-[#172422] sm:text-2xl">
                    {result.topicTitle}
                  </h1>
                  <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold sm:mt-2.5 sm:text-sm">
                    {result.passed ? (
                      <>
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[#0B5D56] sm:h-5 sm:w-5"
                          aria-hidden="true"
                        />
                        <span className="text-[#0B5D56]">
                          Đạt yêu cầu (ngưỡng {result.passThresholdPercent}%)
                        </span>
                      </>
                    ) : (
                      <>
                        <XCircle
                          className="h-4 w-4 shrink-0 text-[#B91C1C] sm:h-5 sm:w-5"
                          aria-hidden="true"
                        />
                        <span className="text-[#B91C1C]">
                          Chưa đạt (cần tối thiểu {result.passThresholdPercent}
                          %)
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <span
                    className={`font-mono text-3xl font-bold tabular-nums sm:text-4xl ${
                      result.passed ? 'text-[#0B5D56]' : 'text-[#B91C1C]'
                    }`}
                    data-testid="result-score"
                  >
                    {result.scorePercent}%
                  </span>
                </div>
              </div>

              {/* Visual score bar with pass threshold tick */}
              <div className="mt-4">
                <div
                  className="relative h-2.5 w-full overflow-hidden rounded-full bg-[#EBF0EE]"
                  role="progressbar"
                  aria-valuenow={result.scorePercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Tỷ lệ điểm đạt được"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      result.passed ? 'bg-[#0B5D56]' : 'bg-[#B91C1C]'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, result.scorePercent))}%`,
                    }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#172422]/45"
                    style={{ left: `${result.passThresholdPercent}%` }}
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#5A6B68] tabular-nums">
                  <span>0%</span>
                  <span>Ngưỡng đạt {result.passThresholdPercent}%</span>
                  <span>100%</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-4 gap-2 border-t border-[#EBF0EE] pt-4 sm:mt-5 sm:gap-3 sm:pt-5">
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">Tổng</span>
                    <span className="hidden sm:inline">Tổng số câu</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#172422] sm:mt-1 sm:text-lg">
                    {result.totalQuestions}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">Đúng</span>
                    <span className="hidden sm:inline">Số câu đúng</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#0B5D56] sm:mt-1 sm:text-lg">
                    {result.correctCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">Sai</span>
                    <span className="hidden sm:inline">Số câu sai</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#B91C1C] sm:mt-1 sm:text-lg">
                    {result.incorrectCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">Trống</span>
                    <span className="hidden sm:inline">Chưa chọn đáp án</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#5A6B68] sm:mt-1 sm:text-lg">
                    {result.unansweredCount}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2.5 sm:mt-6 sm:flex-row sm:flex-wrap sm:gap-3">
                <Link
                  to={`/topic/${result.topicId}`}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741] active:bg-[#073B36] sm:w-auto"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Luyện tập lại chủ đề này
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
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] px-4 py-2 text-sm font-medium text-[#991B1B] hover:bg-[#FEE2E2] sm:w-auto"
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
                  to="/catalog"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#DFE6E3] bg-white px-4 py-2 text-sm font-medium text-[#172422] hover:bg-[#F6F8F7] active:bg-[#EBF0EE] sm:w-auto"
                >
                  Chọn chủ đề khác
                </Link>
              </div>
            </section>

            {/* Quick Question Jump Strip */}
            {result.items.length > 1 ? (
              <section
                aria-label="Chuyển nhanh đến câu hỏi"
                className="rounded-xl border border-[#DFE6E3] bg-white p-3.5 sm:p-4"
              >
                <p className="text-xs font-medium text-[#5A6B68]">
                  Chuyển nhanh đến câu hỏi
                </p>
                <div className="relative mt-2.5">
                  <div className="no-scrollbar flex snap-x gap-1.5 overflow-x-auto pr-5 pb-0.5 sm:pr-0">
                    {result.items.map((item, idx) => {
                      const isUnanswered = item.selectedOptionId === null;
                      const tileStyle = item.isCorrect
                        ? 'border-[#C6E4DC] bg-[#EBF5F3] text-[#0B5D56]'
                        : isUnanswered
                          ? 'border-[#DFE6E3] bg-[#F6F8F7] text-[#5A6B68]'
                          : 'border-[#F5C6C6] bg-[#FEF2F2] text-[#B91C1C]';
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
                          className={`flex h-11 w-11 shrink-0 snap-start items-center justify-center rounded-lg border font-mono text-xs font-semibold tabular-nums transition-opacity active:opacity-75 ${tileStyle}`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                  </div>
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-white to-transparent sm:hidden"
                    aria-hidden="true"
                  />
                </div>
              </section>
            ) : null}

            {/* Detailed Question-by-Question Review */}
            <section id="result-review-section" className="scroll-mt-16 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-base font-semibold text-[#172422] sm:text-lg">
                  Chi tiết đáp án và giải thích
                </h2>

                <div
                  className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-lg bg-[#EBF0EE] p-1 sm:w-auto"
                  role="group"
                  aria-label="Lọc câu hỏi đã làm"
                >
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`min-h-[44px] shrink-0 snap-start rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      filter === 'all'
                        ? 'bg-white text-[#172422] shadow-xs'
                        : 'text-[#5A6B68] hover:text-[#172422]'
                    }`}
                  >
                    Tất cả ({result.totalQuestions})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('correct')}
                    className={`min-h-[44px] shrink-0 snap-start rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      filter === 'correct'
                        ? 'bg-white text-[#172422] shadow-xs'
                        : 'text-[#5A6B68] hover:text-[#172422]'
                    }`}
                  >
                    Đúng ({result.correctCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('incorrect')}
                    className={`min-h-[44px] shrink-0 snap-start rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      filter === 'incorrect'
                        ? 'bg-white text-[#172422] shadow-xs'
                        : 'text-[#5A6B68] hover:text-[#172422]'
                    }`}
                  >
                    Sai ({result.incorrectCount})
                  </button>
                  {result.unansweredCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setFilter('unanswered')}
                      className={`min-h-[44px] shrink-0 snap-start rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                        filter === 'unanswered'
                          ? 'bg-white text-[#172422] shadow-xs'
                          : 'text-[#5A6B68] hover:text-[#172422]'
                      }`}
                    >
                      Bỏ trống ({result.unansweredCount})
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="space-y-3.5 sm:space-y-4">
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
                      className="scroll-mt-16 min-w-0 rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#5A6B68] tabular-nums">
                          Câu {originalIndex} ·{' '}
                          {DIFFICULTY_LABELS[item.difficulty]}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            item.isCorrect
                              ? 'text-[#0B5D56]'
                              : 'text-[#B91C1C]'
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
                              <XCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              {item.selectedOptionId === null
                                ? 'Chưa trả lời'
                                : 'Chưa chính xác'}
                            </>
                          )}
                        </span>
                      </div>

                      <div className="mt-2.5 text-[15px] font-medium leading-relaxed text-[#172422] sm:text-base">
                        <MarkdownContent content={item.stem} />
                      </div>

                      <div className="mt-3.5 space-y-2 sm:mt-4">
                        {item.options.map((option, optIdx) => {
                          const isCorrectOpt =
                            option.id === item.correctOptionId;
                          const isSelectedOpt =
                            option.id === item.selectedOptionId;
                          const letter =
                            OPTION_LETTERS[optIdx] ?? String(optIdx + 1);

                          let borderClass = 'border-[#EBF0EE] bg-white';
                          if (isCorrectOpt) {
                            borderClass = 'border-[#0B5D56] bg-[#EBF5F3]';
                          } else if (isSelectedOpt && !isCorrectOpt) {
                            borderClass = 'border-[#F5C6C6] bg-[#FEF2F2]';
                          }

                          const statusTag =
                            isCorrectOpt && isSelectedOpt ? (
                              <span className="text-[#0B5D56]">
                                Bạn chọn · Đáp án đúng
                              </span>
                            ) : isCorrectOpt ? (
                              <span className="text-[#0B5D56]">
                                Đáp án đúng
                              </span>
                            ) : isSelectedOpt ? (
                              <span className="text-[#B91C1C]">Bạn chọn</span>
                            ) : null;

                          return (
                            <div
                              key={option.id}
                              className={`flex flex-col gap-1.5 rounded-lg border px-3 py-2.5 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-3 sm:px-3.5 ${borderClass}`}
                            >
                              <div className="flex min-w-0 items-start gap-2.5">
                                <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-[#5A6B68]">
                                  {letter}.
                                </span>
                                <span className="min-w-0 flex-1 break-words leading-relaxed text-[#172422]">
                                  {option.text}
                                </span>
                              </div>
                              {statusTag ? (
                                <span className="pl-6 text-xs font-medium sm:shrink-0 sm:pl-0 sm:whitespace-nowrap">
                                  {statusTag}
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3.5 rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-3.5 text-sm sm:mt-4">
                        <p className="text-xs font-semibold text-[#172422]">
                          Giải thích đáp án
                        </p>
                        <div className="mt-1 leading-relaxed text-[#5A6B68]">
                          <MarkdownContent content={item.explanation} compact />
                        </div>
                      </div>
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
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#DFE6E3] bg-white px-4 text-xs font-medium text-[#172422] hover:bg-[#F6F8F7] active:bg-[#EBF0EE]"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    Về đầu trang
                  </button>
                </div>
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
