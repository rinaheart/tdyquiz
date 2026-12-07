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
        ) : result ? (
          <>
            {/* Result Summary Header */}
            <section className="rounded-lg border border-[#BEC9C6]/80 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#3F4947]">
                    <span className="font-semibold text-[#00443E]">
                      {result.courseTitle}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">
                      {formatDateTimeVi(result.submittedAt)}
                    </span>
                  </p>
                  <h1 className="mt-1.5 text-2xl font-bold leading-snug tracking-[-0.02em] text-[#191C1C] sm:text-[28px]">
                    {result.topicTitle}
                  </h1>
                  <div className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold sm:text-sm">
                    {result.passed ? (
                      <>
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[#00443E] sm:h-5 sm:w-5"
                          aria-hidden="true"
                        />
                        <span className="text-[#00443E]">
                          Đạt yêu cầu (ngưỡng {result.passThresholdPercent}%)
                        </span>
                      </>
                    ) : (
                      <>
                        <XCircle
                          className="h-4 w-4 shrink-0 text-[#BA1A1A] sm:h-5 sm:w-5"
                          aria-hidden="true"
                        />
                        <span className="text-[#BA1A1A]">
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
                      result.passed ? 'text-[#00443E]' : 'text-[#BA1A1A]'
                    }`}
                    data-testid="result-score"
                  >
                    {result.scorePercent}%
                  </span>
                </div>
              </div>

              {/* Visual score bar with pass threshold tick */}
              <div className="mt-5">
                <div
                  className="relative h-2.5 w-full overflow-hidden rounded-sm bg-[#ECEEED]"
                  role="progressbar"
                  aria-valuenow={result.scorePercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Tỷ lệ điểm đạt được"
                >
                  <div
                    className={`h-full rounded-sm transition-all duration-300 ${
                      result.passed ? 'bg-[#00443E]' : 'bg-[#BA1A1A]'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, result.scorePercent))}%`,
                    }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#191C1C]/45"
                    style={{ left: `${result.passThresholdPercent}%` }}
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#3F4947] tabular-nums">
                  <span>0%</span>
                  <span>Ngưỡng đạt {result.passThresholdPercent}%</span>
                  <span>100%</span>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-4 gap-2 border-t border-[#ECEEED] pt-4 sm:gap-4 sm:pt-5">
                <div>
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    <span className="sm:hidden">Tổng</span>
                    <span className="hidden sm:inline">Tổng số câu</span>
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#191C1C] sm:text-xl">
                    {result.totalQuestions}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    <span className="sm:hidden">Đúng</span>
                    <span className="hidden sm:inline">Số câu đúng</span>
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#00443E] sm:text-xl">
                    {result.correctCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    <span className="sm:hidden">Sai</span>
                    <span className="hidden sm:inline">Số câu sai</span>
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#BA1A1A] sm:text-xl">
                    {result.incorrectCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    <span className="sm:hidden">Trống</span>
                    <span className="hidden sm:inline">Chưa chọn đáp án</span>
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#3F4947] sm:text-xl">
                    {result.unansweredCount}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
                <Link
                  to={
                    result.topicId.startsWith('course-exam:')
                      ? '/catalog?mode=exam'
                      : `/topic/${result.topicId}`
                  }
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] sm:w-auto"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {result.topicId.startsWith('course-exam:')
                    ? 'Tạo đề kiểm tra tổng hợp mới'
                    : 'Luyện tập lại chủ đề này'}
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
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#BA1A1A]/35 bg-[#FFDAD6]/45 px-5 py-2.5 text-sm font-semibold text-[#93000A] transition-colors duration-100 hover:bg-[#FFDAD6]/75 sm:w-auto"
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
                  to="/catalog?mode=practice"
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md border border-[#BEC9C6]/85 bg-white px-5 py-2.5 text-sm font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2] sm:w-auto"
                >
                  Chọn chủ đề khác
                </Link>
              </div>
            </section>

            {/* Quick Question Jump Strip */}
            {result.items.length > 1 ? (
              <section
                aria-label="Chuyển nhanh đến câu hỏi"
                className="rounded-lg border border-[#BEC9C6]/80 bg-white p-4 sm:p-5"
              >
                <p className="text-xs font-semibold text-[#3F4947]">
                  Chuyển nhanh đến câu hỏi
                </p>
                <div className="relative mt-3">
                  <div className="no-scrollbar flex snap-x gap-2 overflow-x-auto pr-5 pb-0.5 sm:pr-0">
                    {result.items.map((item, idx) => {
                      const isUnanswered = item.selectedOptionId === null;
                      const tileStyle = item.isCorrect
                        ? 'border-[#00443E]/25 bg-[#CAE5E0]/55 text-[#00443E]'
                        : isUnanswered
                          ? 'border-[#BEC9C6]/75 bg-[#F2F4F2] text-[#3F4947]'
                          : 'border-[#BA1A1A]/30 bg-[#FFDAD6]/50 text-[#BA1A1A]';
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
                          className={`flex h-10 w-10 shrink-0 snap-start items-center justify-center rounded-md border font-mono text-xs font-bold tabular-nums transition-opacity active:opacity-75 ${tileStyle}`}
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
                <h2 className="text-lg font-bold tracking-tight text-[#191C1C]">
                  Chi tiết đáp án và giải thích
                </h2>

                <div
                  className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-md border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:w-auto"
                  role="group"
                  aria-label="Lọc câu hỏi đã làm"
                >
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`min-h-[38px] shrink-0 snap-start rounded px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                      filter === 'all'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    Tất cả ({result.totalQuestions})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('correct')}
                    className={`min-h-[38px] shrink-0 snap-start rounded px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                      filter === 'correct'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    Đúng ({result.correctCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('incorrect')}
                    className={`min-h-[38px] shrink-0 snap-start rounded px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                      filter === 'incorrect'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    Sai ({result.incorrectCount})
                  </button>
                  {result.unansweredCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setFilter('unanswered')}
                      className={`min-h-[38px] shrink-0 snap-start rounded px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                        filter === 'unanswered'
                          ? 'bg-white text-[#00443E] shadow-xs'
                          : 'text-[#3F4947] hover:text-[#191C1C]'
                      }`}
                    >
                      Bỏ trống ({result.unansweredCount})
                    </button>
                  ) : null}
                </div>
              </div>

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
                      className="scroll-mt-16 min-w-0 rounded-lg border border-[#BEC9C6]/80 bg-white p-5 sm:p-6"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#3F4947] tabular-nums">
                          Câu {originalIndex} ·{' '}
                          {DIFFICULTY_LABELS[item.difficulty]}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            item.isCorrect
                              ? 'text-[#00443E]'
                              : 'text-[#BA1A1A]'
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

                      <div className="mt-3 text-[15px] font-semibold leading-relaxed text-[#191C1C] sm:text-base">
                        <MarkdownContent content={item.stem} />
                      </div>

                      <div className="mt-4 space-y-2.5">
                        {item.options.map((option, optIdx) => {
                          const isCorrectOpt =
                            option.id === item.correctOptionId;
                          const isSelectedOpt =
                            option.id === item.selectedOptionId;
                          const letter =
                            OPTION_LETTERS[optIdx] ?? String(optIdx + 1);

                          let borderClass = 'border-[#ECEEED] bg-white';
                          if (isCorrectOpt) {
                            borderClass = 'border-[#00443E] bg-[#CAE5E0]/45';
                          } else if (isSelectedOpt && !isCorrectOpt) {
                            borderClass = 'border-[#BA1A1A]/40 bg-[#FFDAD6]/45';
                          }

                          const statusTag =
                            isCorrectOpt && isSelectedOpt ? (
                              <span className="text-[#00443E]">
                                Bạn chọn · Đáp án đúng
                              </span>
                            ) : isCorrectOpt ? (
                              <span className="text-[#00443E]">
                                Đáp án đúng
                              </span>
                            ) : isSelectedOpt ? (
                              <span className="text-[#BA1A1A]">Bạn chọn</span>
                            ) : null;

                          return (
                            <div
                              key={option.id}
                              className={`flex flex-col gap-1.5 rounded-md border px-4 py-3 text-sm sm:flex-row sm:items-start sm:justify-between sm:gap-3 ${borderClass}`}
                            >
                              <div className="flex min-w-0 items-start gap-2.5">
                                <span className="mt-0.5 shrink-0 font-mono text-xs font-bold text-[#3F4947]">
                                  {letter}.
                                </span>
                                <span className="min-w-0 flex-1 break-words leading-relaxed text-[#191C1C]">
                                  {option.text}
                                </span>
                              </div>
                              {statusTag ? (
                                <span className="pl-6 text-xs font-semibold sm:shrink-0 sm:pl-0 sm:whitespace-nowrap">
                                  {statusTag}
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-4 rounded-md border border-[#BEC9C6]/55 bg-[#F8FAF8] p-4 text-sm">
                        <p className="text-xs font-bold text-[#191C1C]">
                          Giải thích đáp án
                        </p>
                        <div className="mt-1.5 leading-relaxed text-[#3F4947]">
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
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border border-[#BEC9C6]/85 bg-white px-4 text-xs font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2]"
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
