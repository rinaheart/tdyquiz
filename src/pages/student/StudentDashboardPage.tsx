import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpen, ChevronRight, PlayCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import {
  DemoModeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type { StudentDashboardSummary } from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

export function StudentDashboardPage() {
  const { user, dataService } = useAppServices();
  const [summary, setSummary] = useState<StudentDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    dataService
      .getStudentDashboard()
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Không thể tải bảng điều khiển.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataService]);

  const recommendedTopic = useMemo(() => {
    if (!summary || summary.activeTopics.length === 0) return null;
    return (
      summary.activeTopics.find((t) => !t.isStudied) ??
      [...summary.activeTopics].sort(
        (a, b) => (a.bestScorePercent ?? 0) - (b.bestScorePercent ?? 0),
      )[0] ??
      null
    );
  }, [summary]);

  return (
    <AppShell pageTitle="Tổng quan học tập">
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <DemoModeBanner compact />

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="break-words text-xs font-medium text-[#5A6B68]">
              Xin chào, {user?.displayName}
              {user?.studentCode ? ` · ${user.studentCode}` : ''}
            </p>
            <h1 className="mt-0.5 text-xl font-bold tracking-tight text-[#172422] sm:mt-1 sm:text-2xl">
              Tổng quan học tập
            </h1>
          </div>
          <Link
            to="/catalog"
            className="hidden min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#084741] active:bg-[#073B36] whitespace-nowrap sm:inline-flex"
          >
            <span>Khám phá chủ đề</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Đang tải số liệu học tập..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : summary ? (
          <>
            {/* Primary Mobile-First Action Card: Resume in-progress OR Continue Learning */}
            {summary.inProgressAttempts.length > 0 ? (
              <section
                aria-labelledby="resume-heading"
                className="min-w-0 rounded-xl border border-[#C6E4DC] bg-[#EBF5F3] p-4 sm:p-5"
              >
                <h2
                  id="resume-heading"
                  className="text-sm font-semibold text-[#0B5D56] sm:text-base"
                >
                  Bài làm đang dang dở
                </h2>
                <div className="mt-2.5 space-y-2.5">
                  {summary.inProgressAttempts.map((item) => {
                    const progressPercent =
                      item.totalQuestions > 0
                        ? Math.round(
                            (item.answeredCount / item.totalQuestions) * 100,
                          )
                        : 0;
                    return (
                      <div
                        key={item.attemptId}
                        className="flex min-w-0 flex-col gap-3 rounded-lg border border-[#D4E4E0] bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-[15px] font-semibold leading-snug text-[#172422]">
                            {item.topicTitle}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5A6B68]">
                            <span className="break-words">{item.courseTitle}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Đã trả lời {item.answeredCount}/{item.totalQuestions} câu
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDateTimeVi(item.startedAt)}</span>
                          </p>
                          <div className="mt-2.5 flex items-center gap-2">
                            <div
                              className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EBF0EE]"
                              role="progressbar"
                              aria-valuenow={progressPercent}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`Tiến độ ${item.topicTitle}`}
                            >
                              <div
                                className="h-full rounded-full bg-[#0B5D56] transition-all duration-300"
                                style={{ width: `${progressPercent}%` }}
                              />
                            </div>
                            <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-[#0B5D56]">
                              {progressPercent}%
                            </span>
                          </div>
                        </div>
                        <Link
                          to={`/attempt/${item.attemptId}`}
                          className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#084741] active:bg-[#073B36] whitespace-nowrap sm:w-auto"
                        >
                          <PlayCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          Tiếp tục làm bài
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : recommendedTopic ? (
              <section
                aria-labelledby="quick-start-heading"
                className="min-w-0 rounded-xl border border-[#C6E4DC] bg-[#EBF5F3] p-4 sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p
                      id="quick-start-heading"
                      className="text-xs font-semibold text-[#0B5D56]"
                    >
                      {recommendedTopic.isStudied
                        ? 'Gợi ý ôn tập củng cố'
                        : 'Gợi ý học tiếp theo'}
                    </p>
                    <h2 className="mt-0.5 break-words text-base font-semibold leading-snug text-[#172422]">
                      {recommendedTopic.title}
                    </h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#3A5A56] tabular-nums">
                      <span>{recommendedTopic.courseTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{recommendedTopic.questionCounts.total} câu hỏi</span>
                      {recommendedTopic.bestScorePercent !== null ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Cao nhất {recommendedTopic.bestScorePercent}%</span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <Link
                    to={`/topic/${recommendedTopic.id}`}
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#084741] active:bg-[#073B36] whitespace-nowrap sm:w-auto"
                  >
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Vào ôn tập ngay</span>
                  </Link>
                </div>
              </section>
            ) : null}

            {/* Compact 4-column KPI strip (2x2 compact on mobile, 4-col on desktop) */}
            <section
              aria-label="Thống kê học tập"
              className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4"
            >
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#DFE6E3] bg-white px-3.5 py-3 sm:p-5">
                <p className="text-[11px] leading-snug text-[#5A6B68] sm:text-xs">
                  Khóa học được phép
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#172422] sm:mt-2 sm:text-2xl">
                  {summary.accessibleCoursesCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#DFE6E3] bg-white px-3.5 py-3 sm:p-5">
                <p className="text-[11px] leading-snug text-[#5A6B68] sm:text-xs">
                  Chủ đề có thể học
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#172422] sm:mt-2 sm:text-2xl">
                  {summary.accessibleTopicsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#DFE6E3] bg-white px-3.5 py-3 sm:p-5">
                <p className="text-[11px] leading-snug text-[#5A6B68] sm:text-xs">
                  Bài đã hoàn thành
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#172422] sm:mt-2 sm:text-2xl">
                  {summary.completedAttemptsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#DFE6E3] bg-white px-3.5 py-3 sm:p-5">
                <p className="text-[11px] leading-snug text-[#5A6B68] sm:text-xs">
                  Điểm trung bình
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#0B5D56] sm:mt-2 sm:text-2xl">
                  {summary.averageScorePercent !== null
                    ? `${summary.averageScorePercent}%`
                    : '—'}
                </p>
              </div>
            </section>

            {/* Two-column content: Learning Topics + Recent Attempts */}
            <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-12">
              <section
                aria-labelledby="topics-heading"
                className="min-w-0 rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-5 lg:col-span-7"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#EBF0EE] pb-2">
                  <h2
                    id="topics-heading"
                    className="text-base font-semibold text-[#172422]"
                  >
                    Các chủ đề học tập
                  </h2>
                  <Link
                    to="/catalog"
                    className="inline-flex min-h-[44px] shrink-0 items-center px-1 text-xs font-medium text-[#0B5D56] hover:underline whitespace-nowrap"
                  >
                    Xem danh mục
                  </Link>
                </div>

                <div className="divide-y divide-[#EBF0EE]">
                  {summary.activeTopics.map((topic) => (
                    <Link
                      key={topic.id}
                      to={
                        topic.inProgressAttemptId
                          ? `/attempt/${topic.inProgressAttemptId}`
                          : `/topic/${topic.id}`
                      }
                      className="-mx-2 flex min-h-[68px] min-w-0 items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-[#F6F8F7] active:bg-[#EBF0EE]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs text-[#5A6B68]">
                          {topic.courseTitle}
                        </p>
                        <p className="mt-0.5 break-words text-sm font-semibold leading-snug text-[#172422]">
                          {topic.title}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5A6B68] tabular-nums">
                          <span>{topic.questionCounts.total} câu</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              topic.inProgressAttemptId
                                ? 'font-medium text-[#B45309]'
                                : topic.isStudied
                                  ? 'font-medium text-[#0B5D56]'
                                  : ''
                            }
                          >
                            {topic.inProgressAttemptId
                              ? 'Đang làm dở'
                              : topic.isStudied
                                ? 'Đã luyện tập'
                                : 'Chưa học'}
                          </span>
                          {topic.bestScorePercent !== null ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-medium text-[#0B5D56]">
                                Cao nhất {topic.bestScorePercent}%
                              </span>
                            </>
                          ) : null}
                        </p>
                        {topic.bestScorePercent !== null ? (
                          <div className="mt-2 max-w-[160px]">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EBF0EE]">
                              <div
                                className={`h-full rounded-full ${
                                  topic.bestScorePercent >= 70
                                    ? 'bg-[#0B5D56]'
                                    : 'bg-[#B45309]'
                                }`}
                                style={{
                                  width: `${Math.min(100, Math.max(0, topic.bestScorePercent))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ) : null}
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-[#0B5D56] whitespace-nowrap">
                        <span className="hidden sm:inline">
                          {topic.inProgressAttemptId ? 'Tiếp tục' : 'Vào chủ đề'}
                        </span>
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>

              <section
                aria-labelledby="recent-heading"
                className="min-w-0 rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-5 lg:col-span-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#EBF0EE] pb-2">
                  <h2
                    id="recent-heading"
                    className="text-base font-semibold text-[#172422]"
                  >
                    Bài làm gần đây
                  </h2>
                  <Link
                    to="/history"
                    className="inline-flex min-h-[44px] shrink-0 items-center px-1 text-xs font-medium text-[#0B5D56] hover:underline whitespace-nowrap"
                  >
                    Xem tất cả
                  </Link>
                </div>

                {summary.recentAttempts.length === 0 ? (
                  <div className="py-8 text-center">
                    <p className="text-sm text-[#5A6B68]">
                      Bạn chưa thực hiện bài trắc nghiệm nào.
                    </p>
                    <Link
                      to="/catalog"
                      className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#0B5D56] px-4 py-2 text-xs font-medium text-white hover:bg-[#084741]"
                    >
                      Bắt đầu luyện tập
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-[#EBF0EE]">
                    {summary.recentAttempts.map((row) => (
                      <Link
                        key={row.attemptId}
                        to={
                          row.status === 'submitted'
                            ? `/result/${row.attemptId}`
                            : `/attempt/${row.attemptId}`
                        }
                        className="-mx-2 flex min-h-[64px] min-w-0 items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-[#F6F8F7] active:bg-[#EBF0EE]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 break-words text-sm font-medium leading-snug text-[#172422]">
                            {row.topicTitle}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5A6B68] tabular-nums">
                            <span>{formatDateTimeVi(row.startedAt)}</span>
                            <span aria-hidden="true">·</span>
                            {row.status === 'submitted' ? (
                              <span
                                className={
                                  row.passed
                                    ? 'font-medium text-[#0B5D56]'
                                    : 'font-medium text-[#B91C1C]'
                                }
                              >
                                {row.scorePercent}% (
                                {row.passed ? 'Đạt' : 'Chưa đạt'})
                              </span>
                            ) : (
                              <span className="font-medium text-[#B45309]">
                                Đang làm ({row.answeredCount}/
                                {row.totalQuestions})
                              </span>
                            )}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-[#0B5D56] whitespace-nowrap">
                          <span>
                            {row.status === 'submitted' ? 'Kết quả' : 'Tiếp tục'}
                          </span>
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </span>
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
    </AppShell>
  );
}
