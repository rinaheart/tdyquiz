import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Play,
  PlayCircle,
  RotateCcw,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { WRONG_REVIEW_MASTERY_STREAK } from '../../../shared/domain/wrongReview';
import { useAppServices } from '../../app/providers';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import { PracticeModeToggle } from '../../components/student/PracticeModeToggle';
import type {
  StudentWrongQuestionsSummary,
  WrongQuestionFilter,
} from '../../types/domain';
import { clearAttemptPendingResponses } from '../../utils/autosaveQueue';
import { formatDateTimeVi } from '../../utils/format';
import { DIFFICULTY_LABELS } from '../../utils/quiz';

type ReviewCountPreset = 10 | 15 | 20 | 'all';

const COUNT_PRESETS: Array<{ value: ReviewCountPreset; label: string }> = [
  { value: 10, label: '10 câu' },
  { value: 15, label: '15 câu' },
  { value: 20, label: '20 câu' },
  { value: 'all', label: 'Tất cả' },
];

export function WrongQuestionsPage() {
  const { user, dataService } = useAppServices();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const selectedCourseId = searchParams.get('courseId') ?? 'all';
  const [activeFilter, setActiveFilter] =
    useState<WrongQuestionFilter>('need_review');
  const [countPreset, setCountPreset] = useState<ReviewCountPreset>(15);
  const [immediateFeedback, setImmediateFeedback] = useState(false);

  const [summary, setSummary] = useState<StudentWrongQuestionsSummary | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [discardOpen, setDiscardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await dataService.getStudentWrongQuestions({
        courseId: selectedCourseId === 'all' ? undefined : selectedCourseId,
        filter: activeFilter,
        limit: 100,
      });
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách câu hay sai.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, selectedCourseId, activeFilter]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleSelectCourse = (courseId: string) => {
    setStartError(null);
    const next = new URLSearchParams(searchParams);
    if (courseId === 'all') {
      next.delete('courseId');
    } else {
      next.set('courseId', courseId);
    }
    setSearchParams(next, { replace: true });
  };

  const effectiveLaunchCount = useMemo(() => {
    const available = summary?.totalNeedReviewCount ?? 0;
    if (available <= 0) return 0;
    if (countPreset === 'all') return Math.min(50, available);
    return Math.min(countPreset, available);
  }, [summary?.totalNeedReviewCount, countPreset]);

  const handleStartReview = async (forceNew = false) => {
    if (starting || !summary || summary.totalNeedReviewCount === 0) return;
    setStarting(true);
    setStartError(null);
    try {
      const payload = await dataService.startWrongQuestionsReview({
        courseId: selectedCourseId === 'all' ? undefined : selectedCourseId,
        questionCount: effectiveLaunchCount || undefined,
        immediateFeedback,
        forceNew,
      });
      navigate(`/attempt/${payload.attempt.id}`);
    } catch (err) {
      setStartError(
        err instanceof Error
          ? err.message
          : 'Không thể khởi tạo phiên ôn tập câu hay sai.',
      );
    } finally {
      setStarting(false);
    }
  };

  const handleConfirmDiscard = async () => {
    const inProgressId = summary?.inProgressAttemptId;
    if (!inProgressId || discarding) return;
    setDiscarding(true);
    setDiscardError(null);
    try {
      await dataService.discardPracticeAttempt(inProgressId);
      if (user?.id) {
        await clearAttemptPendingResponses(user.id, inProgressId);
      }
      setDiscardOpen(false);
      await loadSummary();
    } catch (err) {
      setDiscardError(
        err instanceof Error
          ? err.message
          : 'Không thể hủy phiên ôn tập đang làm dở.',
      );
    } finally {
      setDiscarding(false);
    }
  };

  const inProgressAttemptId = summary?.inProgressAttemptId ?? null;

  return (
    <AppShell
      pageTitle="Ôn tập câu hay sai"
      compactMainPadding
      mobileBackTo="/student"
      mobileBackLabel="Quay lại tổng quan"
    >
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <div className="hidden items-center justify-between lg:flex">
          <Link
            to="/student"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Quay lại tổng quan</span>
          </Link>
        </div>

        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#191C1C] sm:text-2xl">
              Ôn tập câu hay sai
            </h1>
            <p className="mt-0.5 text-xs text-[#3F4947]">
              Trả lời đúng {WRONG_REVIEW_MASTERY_STREAK} lần liên tiếp để đánh dấu
              câu hỏi đã khắc phục.
            </p>
          </div>
        </header>

        {loading ? (
          <LoadingState label="Đang tổng hợp các câu hay sai…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : summary ? (
          <>
            {/* Compact 3-column KPI Strip */}
            <section
              aria-label="Tổng quan câu hay sai"
              className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3"
              data-testid="wrong-questions-kpi-strip"
            >
              <div className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-3 sm:p-4">
                <p className="truncate text-[11px] font-medium text-[#3F4947] sm:text-xs">
                  Cần ôn lại
                </p>
                <p
                  className="mt-1 font-mono text-xl font-bold tabular-nums text-[#602E19] sm:text-2xl"
                  data-testid="wrong-kpi-need-review"
                >
                  {summary.totalNeedReviewCount}
                </p>
              </div>
              <div className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-3 sm:p-4">
                <p className="truncate text-[11px] font-medium text-[#3F4947] sm:text-xs">
                  Sai gần nhất
                </p>
                <p
                  className="mt-1 font-mono text-xl font-bold tabular-nums text-[#A30E0E] sm:text-2xl"
                  data-testid="wrong-kpi-last-wrong"
                >
                  {summary.lastWrongCount}
                </p>
              </div>
              <div className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-3 sm:p-4">
                <p className="truncate text-[11px] font-medium text-[#3F4947] sm:text-xs">
                  Đã khắc phục
                </p>
                <p
                  className="mt-1 font-mono text-xl font-bold tabular-nums text-[#00443E] sm:text-2xl"
                  data-testid="wrong-kpi-mastered"
                >
                  {summary.masteredCount}
                </p>
              </div>
            </section>

            {/* Course filter pills when multiple courses have history */}
            {summary.courses.length > 0 ? (
              <div
                className="no-scrollbar flex w-full max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:inline-flex sm:w-auto"
                role="group"
                aria-label="Lọc câu hay sai theo học phần"
              >
                <button
                  type="button"
                  aria-pressed={selectedCourseId === 'all'}
                  onClick={() => handleSelectCourse('all')}
                  className={`min-h-[44px] shrink-0 rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    selectedCourseId === 'all'
                      ? 'bg-white text-[#00443E]'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  Tất cả
                </button>
                {summary.courses.map((course) => (
                  <button
                    key={course.courseId}
                    type="button"
                    aria-pressed={selectedCourseId === course.courseId}
                    onClick={() => handleSelectCourse(course.courseId)}
                    className={`min-h-[44px] shrink-0 rounded-md px-3.5 font-mono text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                      selectedCourseId === course.courseId
                        ? 'bg-white text-[#00443E]'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    {course.courseCode} ({course.needReviewCount})
                  </button>
                ))}
              </div>
            ) : null}

            {/* Resume Banner if an in-progress wrong-review attempt exists */}
            {inProgressAttemptId ? (
              <section
                aria-label="Phiên ôn tập đang làm dở"
                data-testid="wrong-review-in-progress-banner"
                className="rounded-xl border border-[#00443E]/35 bg-white p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF3EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#602E19]">
                      <PlayCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      Đang ôn tập dở
                    </span>
                    <p className="mt-1.5 font-display text-sm font-bold text-[#191C1C]">
                      Bạn có phiên ôn tập câu hay sai chưa hoàn thành
                    </p>
                    <p className="mt-0.5 text-xs text-[#3F4947]">
                      Tiếp tục làm phần còn lại hoặc hủy lượt để tạo đề ôn mới.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <Link
                      to={`/attempt/${inProgressAttemptId}`}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56] whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Tiếp tục phiên ôn</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscardError(null);
                        setDiscardOpen(true);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/45 bg-white px-3.5 text-xs font-semibold text-[#A30E0E] transition-colors hover:bg-[#FFDAD6]/45 whitespace-nowrap"
                    >
                      <RotateCcw
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Hủy lượt</span>
                    </button>
                  </div>
                </div>
              </section>
            ) : null}

            {/* Launch Bar (only when there are questions needing review) */}
            {summary.totalNeedReviewCount > 0 ? (
              <section
                aria-label="Tạo phiên ôn tập câu hay sai"
                className="rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
              >
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#191C1C]">
                        Số câu cho phiên ôn tập
                      </p>
                      <div
                        className="mt-2 grid grid-cols-4 gap-1 rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:inline-flex"
                        role="group"
                        aria-label="Chọn số câu ôn tập"
                      >
                        {COUNT_PRESETS.map((preset) => {
                          const active = countPreset === preset.value;
                          return (
                            <button
                              key={String(preset.value)}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setCountPreset(preset.value)}
                              className={`min-h-[44px] rounded-md px-3 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-[#00443E] text-white'
                                  : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <PracticeModeToggle
                      immediateFeedback={immediateFeedback}
                      onChange={setImmediateFeedback}
                      disabled={starting}
                      testIdPrefix="wrong-review-mode"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={starting || effectiveLaunchCount === 0}
                      onClick={() =>
                        void handleStartReview(Boolean(inProgressAttemptId))
                      }
                      data-testid="start-wrong-review-btn"
                      className="inline-flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    >
                      <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {starting
                          ? 'Đang tạo phiên ôn…'
                          : inProgressAttemptId
                            ? `Tạo phiên mới (${effectiveLaunchCount} câu)`
                            : `Bắt đầu ôn tập (${effectiveLaunchCount} câu)`}
                      </span>
                    </button>
                  </div>
                </div>

                {startError ? (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3 py-2 text-xs text-[#93000A]"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{startError}</span>
                  </div>
                ) : null}
              </section>
            ) : null}

            {/* Filter Tabs: Cần ôn lại | Đã khắc phục */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="grid w-full grid-cols-2 gap-1 rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] p-1 sm:inline-flex sm:w-auto"
                role="tablist"
                aria-label="Trạng thái ôn tập câu hay sai"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === 'need_review'}
                  onClick={() => setActiveFilter('need_review')}
                  data-testid="wrong-tab-need-review"
                  className={`min-h-[44px] rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                    activeFilter === 'need_review'
                      ? 'bg-[#00443E] text-white'
                      : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                  }`}
                >
                  Cần ôn lại ({summary.totalNeedReviewCount})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === 'mastered'}
                  onClick={() => setActiveFilter('mastered')}
                  data-testid="wrong-tab-mastered"
                  className={`min-h-[44px] rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                    activeFilter === 'mastered'
                      ? 'bg-[#00443E] text-white'
                      : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                  }`}
                >
                  Đã khắc phục ({summary.masteredCount})
                </button>
              </div>
            </div>

            {/* Question List or Empty State */}
            {summary.items.length === 0 ? (
              <EmptyState
                title={
                  activeFilter === 'need_review'
                    ? 'Không còn câu hay sai nào cần ôn'
                    : 'Chưa có câu nào đạt mức khắc phục'
                }
                description={
                  activeFilter === 'need_review'
                    ? 'Bạn chưa có câu hỏi sai nào cần luyện lại trong phạm vi hiện tại. Tiếp tục ôn tập bài mới để củng cố kiến thức.'
                    : `Trả lời đúng ${WRONG_REVIEW_MASTERY_STREAK} lần liên tiếp một câu từng sai để câu đó chuyển sang danh sách đã khắc phục.`
                }
                action={
                  <Link
                    to="/catalog?mode=practice"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56]"
                  >
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Về danh mục ôn tập</span>
                  </Link>
                }
              />
            ) : (
              <section
                aria-label="Danh sách câu hỏi hay sai"
                className="space-y-2.5"
                data-testid="wrong-questions-list"
              >
                {summary.items.map((item) => (
                  <article
                    key={item.questionId}
                    data-testid={`wrong-question-card-${item.questionId}`}
                    className="rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 sm:p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded bg-[#CAE5E0]/75 px-2 py-0.5 font-mono text-[11px] font-bold text-[#223C39]">
                          {item.courseCode}
                        </span>
                        <span className="truncate text-[#3F4947]">
                          {item.topicTitle}
                        </span>
                      </div>

                      {item.isMastered ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#223C39]">
                          <CheckCircle2
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                          Đã khắc phục
                        </span>
                      ) : !item.lastIsCorrect ? (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-[#FFDAD6] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#93000A]">
                          Sai {item.wrongCount} lần
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-[#FFF3EE] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#602E19]">
                          Đúng {item.consecutiveCorrect}/{WRONG_REVIEW_MASTERY_STREAK} liên tiếp
                        </span>
                      )}
                    </div>

                    <p className="mt-2 line-clamp-2 text-sm font-medium leading-relaxed text-[#191C1C]">
                      {item.stemPreview}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#3F4947] tabular-nums">
                      <span>{DIFFICULTY_LABELS[item.difficulty]}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Đã làm <strong className="font-mono font-semibold text-[#191C1C]">{item.seenCount}</strong> lần (đúng{' '}
                        <span className="font-mono font-semibold text-[#00443E]">{item.correctCount}</span>, sai{' '}
                        <span className="font-mono font-semibold text-[#A30E0E]">{item.wrongCount}</span>)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Gần nhất: {formatDateTimeVi(item.lastAnsweredAt)}</span>
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        ) : null}
      </div>

      <ConfirmDialog
        open={discardOpen}
        title="Hủy phiên ôn tập câu hay sai đang làm dở?"
        description="Các đáp án tạm trong phiên ôn tập này sẽ bị xóa vĩnh viễn và không ảnh hưởng thống kê câu hay sai."
        confirmLabel="Xác nhận hủy lượt"
        cancelLabel="Giữ lại phiên cũ"
        tone="danger"
        busy={discarding}
        onConfirm={() => void handleConfirmDiscard()}
        onCancel={() => {
          if (!discarding) {
            setDiscardOpen(false);
            setDiscardError(null);
          }
        }}
      >
        {discardError ? (
          <div
            role="alert"
            className="rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 p-3 text-xs text-[#93000A]"
          >
            {discardError}
          </div>
        ) : null}
      </ConfirmDialog>
    </AppShell>
  );
}
