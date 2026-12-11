import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bookmark,
  ChevronRight,
  ClipboardCheck,
  HelpCircle,
  Lock,
  PlayCircle,
  RotateCcw,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import {
  DemoModeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AttemptHistoryRow,
  StudentDashboardSummary,
} from '../../types/domain';
import { clearAttemptPendingResponses } from '../../utils/autosaveQueue';
import { formatDateTimeVi } from '../../utils/format';

export function StudentDashboardPage() {
  const { user, dataService } = useAppServices();
  const [summary, setSummary] = useState<StudentDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [discardTarget, setDiscardTarget] = useState<AttemptHistoryRow | null>(
    null,
  );
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await dataService.getStudentDashboard();
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải bảng điều khiển.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleConfirmDiscard = async () => {
    if (!discardTarget || discarding) return;
    setDiscarding(true);
    setDiscardError(null);
    try {
      await dataService.discardPracticeAttempt(discardTarget.attemptId);
      if (user?.id) {
        await clearAttemptPendingResponses(user.id, discardTarget.attemptId);
      }
      setDiscardTarget(null);
      await loadDashboard();
    } catch (err) {
      setDiscardError(
        err instanceof Error
          ? err.message
          : 'Không thể hủy lượt ôn tập đang làm dở.',
      );
    } finally {
      setDiscarding(false);
    }
  };

  const recommendedTopic = useMemo(() => {
    if (!summary || summary.activeTopics.length === 0) return null;
    const unlocked = summary.activeTopics.filter((t) => !t.isLocked);
    if (unlocked.length === 0) return null;
    return (
      unlocked.find((t) => !t.isStudied) ??
      [...unlocked].sort(
        (a, b) => (a.bestScorePercent ?? 0) - (b.bestScorePercent ?? 0),
      )[0] ??
      null
    );
  }, [summary]);

  return (
    <AppShell pageTitle="Tổng quan học tập" compactMainPadding>
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <DemoModeBanner compact />

        {/* Compact Greeting & Single H1 */}
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-[#191C1C] sm:text-2xl">
              Tổng quan học tập
            </h1>
            <p className="mt-0.5 truncate text-xs font-medium text-[#3F4947]">
              {user?.displayName}
              {user?.studentCode ? (
                <span className="font-mono"> · {user.studentCode}</span>
              ) : null}
            </p>
          </div>
          <Link
            to="/catalog?mode=practice"
            className="hidden min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:inline-flex sm:text-sm"
          >
            <span>Danh mục ôn tập</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </header>

        {loading ? (
          <LoadingState label="Đang tải số liệu học tập…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : summary ? (
          <>
            {/* Above-the-fold Primary Action Hero + 2x2 Interactive KPI Grid */}
            <div className="grid min-w-0 grid-cols-1 items-stretch gap-4 lg:grid-cols-[1.2fr_1fr] lg:gap-5">
              {summary.inProgressAttempts.length > 0 ? (
                <section
                  aria-label="Bài làm đang dang dở"
                  className="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-[#00443E]/30 bg-white p-4 sm:p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF3EE] px-2.5 py-0.5 text-xs font-semibold text-[#602E19]">
                      <PlayCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      Đang làm dở
                    </span>
                    <span className="font-mono text-xs text-[#3F4947] tabular-nums">
                      {summary.inProgressAttempts.length} bài
                    </span>
                  </div>

                  <div className="space-y-3">
                    {summary.inProgressAttempts.map((item) => {
                      const progressPercent =
                        item.totalQuestions > 0
                          ? Math.round(
                              (item.answeredCount / item.totalQuestions) * 100,
                            )
                          : 0;
                      const isPracticeAttempt =
                        (item.mode ?? 'practice') === 'practice' &&
                        !item.topicId.startsWith('topic-course-exam-');
                      return (
                        <div
                          key={item.attemptId}
                          className="space-y-3 rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] p-3.5"
                        >
                          <div className="min-w-0">
                            <h2 className="line-clamp-2 font-display text-base font-bold leading-snug text-[#191C1C]">
                              {item.topicTitle}
                            </h2>
                            <p className="mt-0.5 truncate text-xs text-[#3F4947] tabular-nums">
                              {item.courseTitle} · {item.answeredCount}/
                              {item.totalQuestions} câu
                            </p>
                            <div className="mt-2.5 flex items-center gap-2">
                              <div
                                className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#ECEEED]"
                                role="progressbar"
                                aria-valuenow={progressPercent}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`Tiến độ ${item.topicTitle}`}
                              >
                                <div
                                  className="h-full rounded-full bg-[#00443E] transition-[width] duration-300"
                                  style={{ width: `${progressPercent}%` }}
                                />
                              </div>
                              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#00443E]">
                                {progressPercent}%
                              </span>
                            </div>
                          </div>
                          <div
                            className={
                              isPracticeAttempt
                                ? 'flex flex-col gap-2 sm:flex-row sm:items-center'
                                : undefined
                            }
                          >
                            <Link
                              to={`/attempt/${item.attemptId}`}
                              className="inline-flex min-h-[46px] w-full flex-1 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] active:bg-[#0B5D56] whitespace-nowrap"
                            >
                              <PlayCircle
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Tiếp tục bài đang làm</span>
                            </Link>
                            {isPracticeAttempt ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setDiscardError(null);
                                  setDiscardTarget(item);
                                }}
                                data-testid={`dashboard-discard-${item.attemptId}`}
                                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/45 bg-white px-3.5 text-xs font-semibold text-[#A30E0E] transition-colors duration-100 hover:bg-[#FFDAD6]/45 whitespace-nowrap"
                              >
                                <RotateCcw
                                  className="h-3.5 w-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Làm lại từ đầu</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : (
                <section
                  aria-label="Hành động học tập tiếp theo"
                  className="flex min-w-0 flex-col justify-between gap-3.5 rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
                >
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-xs font-semibold text-[#223C39]">
                      <BookOpen
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {recommendedTopic
                          ? recommendedTopic.isStudied
                            ? 'Gợi ý củng cố'
                            : 'Gợi ý tiếp theo'
                          : 'Bắt đầu học'}
                      </span>
                    </span>

                    <h2 className="mt-2 line-clamp-2 font-display text-lg font-bold leading-snug text-[#191C1C] sm:text-xl">
                      {recommendedTopic
                        ? recommendedTopic.title
                        : 'Ôn tập theo bài học'}
                    </h2>

                    {recommendedTopic ? (
                      <p className="mt-1 truncate text-xs text-[#3F4947] tabular-nums">
                        {recommendedTopic.courseTitle} ·{' '}
                        <span className="font-semibold text-[#191C1C]">
                          {recommendedTopic.questionCounts.total} câu
                        </span>
                        {recommendedTopic.bestScorePercent !== null ? (
                          <>
                            {' · '}
                            <span className="font-semibold text-[#00443E]">
                              Cao nhất {recommendedTopic.bestScorePercent}%
                            </span>
                          </>
                        ) : null}
                      </p>
                    ) : null}
                  </div>

                  <Link
                    to={
                      recommendedTopic
                        ? `/topic/${recommendedTopic.id}`
                        : '/catalog?mode=practice'
                    }
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] active:bg-[#0B5D56] whitespace-nowrap"
                  >
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Bắt đầu ôn tập ngay</span>
                  </Link>
                </section>
              )}

              {/* Compact 2x2 Tappable KPI Grid (p-3.5, Red Hat Mono tabular-nums) */}
              <section
                aria-label="Thống kê học tập"
                className="grid min-w-0 grid-cols-2 gap-2.5"
              >
                <Link
                  to="/catalog?mode=practice"
                  className="group flex min-h-[84px] min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-medium text-[#3F4947]">
                      Học phần
                    </span>
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-[#191C1C]">
                    {summary.accessibleCoursesCount}
                  </p>
                </Link>

                <Link
                  to="/catalog?mode=practice"
                  className="group flex min-h-[84px] min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-medium text-[#3F4947]">
                      Bài học mở
                    </span>
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-[#191C1C]">
                    {summary.accessibleTopicsCount}
                  </p>
                </Link>

                <Link
                  to="/history"
                  className="group flex min-h-[84px] min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-medium text-[#3F4947]">
                      Đã hoàn thành
                    </span>
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-[#191C1C]">
                    {summary.completedAttemptsCount}
                  </p>
                </Link>

                <Link
                  to="/history"
                  className="group flex min-h-[84px] min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-medium text-[#3F4947]">
                      Điểm trung bình
                    </span>
                    <ChevronRight
                      className="h-3.5 w-3.5 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-[#00443E]">
                    {summary.averageScorePercent !== null
                      ? `${summary.averageScorePercent}%`
                      : '—'}
                  </p>
                </Link>
              </section>
            </div>

            {/* Slim Quick Action Banners: Kiểm tra tổng hợp + Ôn tập câu hay sai + Câu hỏi đã lưu */}
            <div className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
              <Link
                to="/catalog?mode=exam"
                className="group flex min-h-[60px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/75 bg-white px-4 py-3 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#CAE5E0] text-[#00443E]">
                    <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold text-[#191C1C] group-hover:text-[#00443E]">
                      Kiểm tra tổng hợp
                    </p>
                    <p className="truncate text-xs text-[#3F4947]">
                      Đề 20 hoặc 30 câu từ các bài đã mở
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-[#00443E] transition-transform duration-100 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>

              <Link
                to="/wrong-questions"
                data-testid="dashboard-wrong-questions-banner"
                className="group flex min-h-[60px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/75 bg-white px-4 py-3 transition-colors duration-100 hover:border-[#602E19]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#FFF3EE] text-[#602E19]">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-display text-sm font-bold text-[#191C1C] group-hover:text-[#602E19]">
                        Ôn tập câu hay sai
                      </p>
                      {(summary.wrongQuestionsNeedReviewCount ?? 0) > 0 ? (
                        <span
                          data-testid="dashboard-wrong-count-badge"
                          className="shrink-0 rounded-full bg-[#FFF3EE] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#602E19]"
                        >
                          {summary.wrongQuestionsNeedReviewCount} câu
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-[#3F4947]">
                      {(summary.wrongQuestionsNeedReviewCount ?? 0) > 0
                        ? 'Luyện lại câu đã làm sai để nhớ chắc'
                        : 'Chưa có câu sai cần ôn lại'}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-[#602E19] transition-transform duration-100 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>

              <Link
                to="/bookmarks"
                data-testid="dashboard-bookmarks-banner"
                className="group flex min-h-[60px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/75 bg-white px-4 py-3 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2] md:col-span-2 lg:col-span-1"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#CAE5E0] text-[#00443E]">
                    <Bookmark className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate font-display text-sm font-bold text-[#191C1C] group-hover:text-[#00443E]">
                        Câu hỏi đã lưu
                      </p>
                      {(summary.bookmarkedQuestionsCount ?? 0) > 0 ? (
                        <span
                          data-testid="dashboard-bookmarks-count-badge"
                          className="shrink-0 rounded-full bg-[#CAE5E0] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-[#223C39]"
                        >
                          {summary.bookmarkedQuestionsCount} câu
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-[#3F4947]">
                      {(summary.bookmarkedQuestionsCount ?? 0) > 0
                        ? 'Sổ tay ghi chú và ôn tập câu trọng tâm'
                        : 'Lưu câu hỏi khó khi ôn tập hoặc xem kết quả'}
                    </p>
                  </div>
                </div>
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-[#00443E] transition-transform duration-100 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </div>

            {/* Two-column content on Desktop, Stacked compact 2-line cards on Mobile */}
            <div className="grid min-w-0 grid-cols-1 items-start gap-5 lg:grid-cols-[1.35fr_1fr]">
              {/* Suggested / Active Learning Topics */}
              <section aria-labelledby="topics-heading" className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2
                    id="topics-heading"
                    className="font-display text-base font-bold tracking-tight text-[#191C1C]"
                  >
                    Bài học gợi ý ôn tập
                  </h2>
                  <Link
                    to="/catalog?mode=practice"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-0.5 px-1 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                  >
                    <span>Tất cả</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="space-y-2">
                  {summary.activeTopics.map((topic) => (
                    <Link
                      key={topic.id}
                      to={
                        topic.inProgressAttemptId
                          ? `/attempt/${topic.inProgressAttemptId}`
                          : `/topic/${topic.id}`
                      }
                      className="group flex min-h-[58px] min-w-0 items-center justify-between gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-white px-3.5 py-2.5 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                    >
                      <div className="min-w-0 flex-1">
                        {/* Line 1: Title + Status pill */}
                        <div className="flex items-center justify-between gap-2">
                          <p className="min-w-0 truncate text-sm font-semibold text-[#191C1C] group-hover:text-[#00443E]">
                            {topic.title}
                          </p>
                          <span
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              topic.isLocked
                                ? 'bg-[#FFDAD6] text-[#93000A]'
                                : topic.inProgressAttemptId
                                  ? 'bg-[#FFF3EE] text-[#602E19]'
                                  : topic.isStudied
                                    ? 'bg-[#CAE5E0] text-[#223C39]'
                                    : 'bg-[#F2F4F2] text-[#3F4947]'
                            }`}
                          >
                            {topic.isLocked ? (
                              <>
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                Khóa
                              </>
                            ) : topic.inProgressAttemptId ? (
                              'Đang làm'
                            ) : topic.isStudied ? (
                              'Đã ôn'
                            ) : (
                              'Chưa học'
                            )}
                          </span>
                        </div>

                        {/* Line 2: Course + Question Count + Best Score */}
                        <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#3F4947] tabular-nums">
                          <span className="truncate">{topic.courseTitle}</span>
                          <span aria-hidden="true">·</span>
                          <span className="shrink-0">
                            {topic.questionCounts.total} câu
                          </span>
                          {topic.bestScorePercent !== null ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0 font-mono font-semibold text-[#00443E]">
                                {topic.bestScorePercent}%
                              </span>
                            </>
                          ) : null}
                        </p>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </div>
              </section>

              {/* Recent Attempts */}
              <section aria-labelledby="recent-heading" className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h2
                    id="recent-heading"
                    className="font-display text-base font-bold tracking-tight text-[#191C1C]"
                  >
                    Bài làm gần đây
                  </h2>
                  <Link
                    to="/history"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-0.5 px-1 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                  >
                    <span>Lịch sử</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {summary.recentAttempts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-[#BEC9C6]/70 bg-white px-5 py-6 text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[#BEC9C6]/60 bg-[#F2F4F2] text-[#00443E]">
                      <HelpCircle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-3 text-xs font-medium text-[#3F4947]">
                      Bạn chưa hoàn thành bài trắc nghiệm nào.
                    </p>
                    <Link
                      to="/catalog?mode=practice"
                      className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#BEC9C6]/75 bg-[#F2F4F2] px-4 text-xs font-semibold text-[#00443E] transition-colors hover:bg-[#ECEEED]"
                    >
                      Bắt đầu ôn tập ngay
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {summary.recentAttempts.map((row) => (
                      <Link
                        key={row.attemptId}
                        to={
                          row.status === 'submitted'
                            ? `/result/${row.attemptId}`
                            : `/attempt/${row.attemptId}`
                        }
                        className="group flex min-h-[58px] min-w-0 items-center justify-between gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-white px-3.5 py-2.5 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                      >
                        <div className="min-w-0 flex-1">
                          {/* Line 1: Topic Title + Score Pill */}
                          <div className="flex items-center justify-between gap-2">
                            <p className="min-w-0 truncate text-sm font-semibold text-[#191C1C] group-hover:text-[#00443E]">
                              {row.topicTitle}
                            </p>
                            {row.status === 'submitted' &&
                            row.scorePercent !== null ? (
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                                  row.passed
                                    ? 'bg-[#CAE5E0] text-[#223C39]'
                                    : 'bg-[#FFDAD6] text-[#93000A]'
                                }`}
                              >
                                {row.scorePercent}%
                              </span>
                            ) : (
                              <span className="shrink-0 rounded-full bg-[#FFF3EE] px-2 py-0.5 text-[11px] font-semibold text-[#602E19]">
                                Đang làm
                              </span>
                            )}
                          </div>

                          {/* Line 2: Date + Correct/Answered count */}
                          <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#3F4947] tabular-nums">
                            <span className="truncate">
                              {formatDateTimeVi(row.startedAt)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0 font-mono">
                              {row.status === 'submitted'
                                ? `${row.correctCount ?? 0}/${row.totalQuestions} đúng`
                                : `${row.answeredCount}/${row.totalQuestions} câu`}
                            </span>
                          </p>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                          aria-hidden="true"
                        />
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        ) : (
          <EmptyState
            title="Chưa có dữ liệu học tập"
            description="Hãy chọn một chủ đề trong danh mục khóa học để bắt đầu."
          />
        )}
      </div>

      <ConfirmDialog
        open={Boolean(discardTarget)}
        title="Hủy bài ôn tập đang làm dở?"
        description={
          discardTarget
            ? `Lượt ôn tập "${discardTarget.topicTitle}" (${discardTarget.answeredCount}/${discardTarget.totalQuestions} câu đã chọn) sẽ bị xóa vĩnh viễn để bạn làm lại từ đầu.`
            : ''
        }
        confirmLabel="Xác nhận hủy lượt"
        cancelLabel="Giữ lại bài cũ"
        tone="danger"
        busy={discarding}
        onConfirm={() => void handleConfirmDiscard()}
        onCancel={() => {
          if (!discarding) {
            setDiscardTarget(null);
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
