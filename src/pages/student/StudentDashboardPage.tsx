import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  ClipboardList,
  Lock,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import {
  DemoModeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { StudentWorkflowAuditPanel } from '../../components/common/StudentWorkflowAuditPanel';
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
    <AppShell pageTitle="Tổng quan học tập">
      <div className="min-w-0 space-y-6">
        <DemoModeBanner compact />

        {/* Greeting & Page Heading */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-[#3F4947]">
              Xin chào, {user?.displayName}
              {user?.studentCode ? (
                <span className="font-mono"> · {user.studentCode}</span>
              ) : null}
            </p>
            <h1 className="mt-1 text-[26px] font-bold leading-tight tracking-[-0.02em] text-[#191C1C] sm:text-[32px]">
              Tổng quan học tập
            </h1>
          </div>
          <Link
            to="/catalog"
            className="hidden min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:inline-flex"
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
            {/* Hero Next Action Card: Resume in-progress OR Continue Learning */}
            {summary.inProgressAttempts.length > 0 ? (
              <section
                aria-labelledby="resume-heading"
                className="min-w-0 rounded-[28px] border border-[#00443E]/20 bg-white p-5 shadow-xs sm:p-7"
              >
                <p
                  id="resume-heading"
                  className="text-xs font-semibold uppercase tracking-[0.06em] text-[#00443E]"
                >
                  Bài làm đang dang dở
                </p>
                <div className="mt-3.5 space-y-3">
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
                        className="flex min-w-0 flex-col gap-4 rounded-[20px] border border-[#BEC9C6]/55 bg-[#F8FAF8] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-base font-bold leading-snug text-[#191C1C] sm:text-lg">
                            {item.topicTitle}
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#3F4947]">
                            <span className="break-words">{item.courseTitle}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-medium tabular-nums text-[#191C1C]">
                              {item.answeredCount}/{item.totalQuestions} câu
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDateTimeVi(item.startedAt)}</span>
                          </p>
                          <div className="mt-3 flex items-center gap-2.5">
                            <div
                              className="h-2 flex-1 overflow-hidden rounded-full bg-[#ECEEED]"
                              role="progressbar"
                              aria-valuenow={progressPercent}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`Tiến độ ${item.topicTitle}`}
                            >
                              <div
                                className="h-full rounded-full bg-[#00443E] transition-all duration-300"
                                style={{ width: `${progressPercent}%` }}
                              />
                            </div>
                            <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#00443E]">
                              {progressPercent}%
                            </span>
                          </div>
                        </div>
                        <Link
                          to={`/attempt/${item.attemptId}`}
                          className="inline-flex min-h-[48px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#00443E] px-6 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:w-auto"
                        >
                          <PlayCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Tiếp tục làm bài</span>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : recommendedTopic ? (
              <section
                aria-labelledby="quick-start-heading"
                className="min-w-0 rounded-[28px] border border-[#BEC9C6]/65 bg-white p-5 shadow-xs sm:p-7"
              >
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p
                      id="quick-start-heading"
                      className="text-xs font-semibold uppercase tracking-[0.06em] text-[#00443E]"
                    >
                      {recommendedTopic.isStudied
                        ? 'Gợi ý ôn tập củng cố'
                        : 'Gợi ý học tiếp theo'}
                    </p>
                    <h2 className="mt-1.5 break-words text-xl font-bold leading-snug tracking-tight text-[#191C1C] sm:text-2xl">
                      {recommendedTopic.title}
                    </h2>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[#3F4947] tabular-nums">
                      <span>{recommendedTopic.courseTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-xs font-semibold text-[#191C1C]">
                        {recommendedTopic.questionCounts.total} câu hỏi
                      </span>
                      {recommendedTopic.bestScorePercent !== null ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-xs font-semibold text-[#00443E]">
                            Cao nhất {recommendedTopic.bestScorePercent}%
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <Link
                    to={`/topic/${recommendedTopic.id}`}
                    className="inline-flex min-h-[50px] w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#00443E] px-6 py-3 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:w-auto"
                  >
                    <span>Vào ôn tập ngay</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </section>
            ) : null}

            {/* 4-Column KPI Metrics Grid (2x2 on mobile, 4-col on desktop) */}
            <section
              aria-label="Thống kê học tập"
              className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
            >
              <div className="flex min-w-0 flex-col justify-between rounded-[20px] border border-[#BEC9C6]/60 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium leading-snug text-[#3F4947]">
                  Khóa học được phép
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#191C1C] sm:text-[28px]">
                  {summary.accessibleCoursesCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-[20px] border border-[#BEC9C6]/60 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium leading-snug text-[#3F4947]">
                  Chủ đề có thể học
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#191C1C] sm:text-[28px]">
                  {summary.accessibleTopicsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-[20px] border border-[#BEC9C6]/60 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium leading-snug text-[#3F4947]">
                  Bài đã hoàn thành
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#191C1C] sm:text-[28px]">
                  {summary.completedAttemptsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-[20px] border border-[#BEC9C6]/60 bg-white p-4 sm:p-5">
                <p className="text-xs font-medium leading-snug text-[#3F4947]">
                  Điểm trung bình
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#00443E] sm:text-[28px]">
                  {summary.averageScorePercent !== null
                    ? `${summary.averageScorePercent}%`
                    : '—'}
                </p>
              </div>
            </section>

            {/* Quick CTA: Tự tạo đề kiểm tra tổng hợp theo học phần (20 / 30 câu) */}
            <section className="flex flex-col gap-3 rounded-[24px] border border-[#00443E]/25 bg-gradient-to-r from-[#EBF5F3] via-white to-[#F2F4F2] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 rounded-md bg-[#00443E] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tính năng mới: Đề kiểm tra tổng hợp 20 / 30 câu</span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-[#191C1C] sm:text-lg">
                  Tự tạo đề kiểm tra tổng hợp theo Học phần
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[#3F4947]">
                  Tổng hợp ngẫu nhiên 20 hoặc 30 câu hỏi từ tất cả các bài học đã được giảng viên duyệt mở khóa trong học phần.
                </p>
              </div>
              <Link
                to="/catalog"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#00443E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#0B5D56] sm:text-sm"
              >
                <span>Mở Học phần &amp; Tạo đề tổng hợp</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <StudentWorkflowAuditPanel defaultExpanded={false} compact />

            {/* Two-column content: Learning Topics + Recent Attempts */}
            <div className="grid min-w-0 gap-6 lg:grid-cols-12">
              <section
                aria-labelledby="topics-heading"
                className="min-w-0 lg:col-span-7"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2
                    id="topics-heading"
                    className="text-lg font-bold tracking-tight text-[#191C1C]"
                  >
                    Các chủ đề học tập
                  </h2>
                  <Link
                    to="/catalog"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-0.5 px-1 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                  >
                    <span>Xem danh mục</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="space-y-3">
                  {summary.activeTopics.map((topic) => (
                    <Link
                      key={topic.id}
                      to={
                        topic.inProgressAttemptId
                          ? `/attempt/${topic.inProgressAttemptId}`
                          : `/topic/${topic.id}`
                      }
                      className="group flex min-h-[76px] min-w-0 items-center justify-between gap-3 rounded-[20px] border border-[#BEC9C6]/60 bg-white p-4 transition-colors duration-100 hover:border-[#00443E]/40 hover:bg-[#F2F4F2]/50 active:bg-[#ECEEED]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[#3F4947]">
                          {topic.courseTitle}
                        </p>
                        <p className="mt-1 break-words text-[15px] font-bold leading-snug text-[#191C1C] group-hover:text-[#00443E]">
                          {topic.title}
                        </p>
                        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#3F4947] tabular-nums">
                          <span className="font-semibold text-[#191C1C]">
                            {topic.questionCounts.total} câu
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              topic.isLocked
                                ? 'inline-flex items-center gap-1 font-semibold text-[#B91C1C]'
                                : topic.inProgressAttemptId
                                  ? 'font-semibold text-[#B45309]'
                                  : topic.isStudied
                                    ? 'font-semibold text-[#00443E]'
                                    : ''
                            }
                          >
                            {topic.isLocked ? (
                              <>
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                <span>Chưa mở khóa</span>
                              </>
                            ) : topic.inProgressAttemptId ? (
                              'Đang làm dở'
                            ) : topic.isStudied ? (
                              'Đã luyện tập'
                            ) : (
                              'Chưa học'
                            )}
                          </span>
                          {topic.bestScorePercent !== null ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[#00443E]">
                                Cao nhất {topic.bestScorePercent}%
                              </span>
                            </>
                          ) : null}
                        </p>
                        {topic.bestScorePercent !== null ? (
                          <div className="mt-2.5 max-w-[180px]">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEED]">
                              <div
                                className={`h-full rounded-full ${
                                  topic.bestScorePercent >= 70
                                    ? 'bg-[#00443E]'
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
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F4F2] text-[#00443E] transition-colors duration-100 group-hover:bg-[#CAE5E0]"
                        aria-hidden="true"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>

              <section
                aria-labelledby="recent-heading"
                className="min-w-0 lg:col-span-5"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2
                    id="recent-heading"
                    className="text-lg font-bold tracking-tight text-[#191C1C]"
                  >
                    Bài làm gần đây
                  </h2>
                  <Link
                    to="/history"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-0.5 px-1 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                  >
                    <span>Xem tất cả</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {summary.recentAttempts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-[28px] border border-[#BEC9C6]/60 bg-white px-6 py-10 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F2F4F2] text-[#3F4947]">
                      <ClipboardList className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-4 text-sm font-medium text-[#3F4947]">
                      Bạn chưa thực hiện bài trắc nghiệm nào.
                    </p>
                    <Link
                      to="/catalog"
                      className="mt-5 inline-flex min-h-[46px] items-center justify-center rounded-full border border-[#BEC9C6]/80 bg-white px-6 py-2 text-sm font-semibold text-[#00443E] transition-colors duration-100 hover:border-[#00443E]/40 hover:bg-[#CAE5E0]/35"
                    >
                      Bắt đầu luyện tập
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {summary.recentAttempts.map((row) => (
                      <Link
                        key={row.attemptId}
                        to={
                          row.status === 'submitted'
                            ? `/result/${row.attemptId}`
                            : `/attempt/${row.attemptId}`
                        }
                        className="group flex min-h-[72px] min-w-0 items-center justify-between gap-3 rounded-[20px] border border-[#BEC9C6]/60 bg-white p-4 transition-colors duration-100 hover:border-[#00443E]/40 hover:bg-[#F2F4F2]/50 active:bg-[#ECEEED]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 break-words text-sm font-semibold leading-snug text-[#191C1C] group-hover:text-[#00443E]">
                            {row.topicTitle}
                          </p>
                          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#3F4947] tabular-nums">
                            <span>{formatDateTimeVi(row.startedAt)}</span>
                            <span aria-hidden="true">·</span>
                            {row.status === 'submitted' ? (
                              <span
                                className={
                                  row.passed
                                    ? 'font-semibold text-[#00443E]'
                                    : 'font-semibold text-[#BA1A1A]'
                                }
                              >
                                {row.scorePercent}% (
                                {row.passed ? 'Đạt' : 'Chưa đạt'})
                              </span>
                            ) : (
                              <span className="font-semibold text-[#B45309]">
                                Đang làm ({row.answeredCount}/
                                {row.totalQuestions})
                              </span>
                            )}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#00443E] whitespace-nowrap">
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
