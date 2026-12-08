import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  ClipboardCheck,
  HelpCircle,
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
            to="/catalog?mode=practice"
            className="hidden min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:inline-flex"
          >
            <span>Khám phá bài học</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Đang tải số liệu học tập..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : summary ? (
          <>
            {/* Hero Next Action Card + 2x2 Metrics Grid (Stitch sv_01) */}
            <div className="grid min-w-0 grid-cols-1 items-stretch gap-6 lg:grid-cols-[1.2fr_1fr]">
              {summary.inProgressAttempts.length > 0 ? (
                <section
                  aria-labelledby="resume-heading"
                  className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-[#00443E]/25 bg-white p-5 shadow-xs sm:p-6"
                >
                  <p
                    id="resume-heading"
                    className="self-start inline-flex items-center gap-1.5 rounded-full bg-[#CAE5E0] px-3 py-1 text-xs font-semibold text-[#223C39]"
                  >
                    <PlayCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Bài làm đang dang dở
                  </p>
                  <div className="space-y-3">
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
                          className="flex min-w-0 flex-col gap-4 rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] p-4"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-display text-base font-bold leading-snug text-[#191C1C] sm:text-lg">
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
                            className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap"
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
                  className="flex min-w-0 flex-col justify-between gap-4 rounded-xl border border-[#BEC9C6]/70 bg-white p-6 shadow-xs"
                >
                  <div className="flex flex-col gap-2">
                    <span
                      id="quick-start-heading"
                      className="self-start inline-flex items-center gap-1.5 rounded-full bg-[#CAE5E0] px-3 py-1 text-[13px] font-medium text-[#223C39]"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {recommendedTopic.isStudied
                          ? 'Gợi ý ôn tập củng cố'
                          : 'Gợi ý học tiếp theo'}
                      </span>
                    </span>
                    <h2 className="pt-1 break-words font-display text-[22px] font-semibold leading-snug tracking-tight text-[#191C1C]">
                      {recommendedTopic.title}
                    </h2>
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[#3F4947] tabular-nums">
                      <span>{recommendedTopic.courseTitle}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#191C1C]">
                        {recommendedTopic.questionCounts.total} câu hỏi
                      </span>
                      {recommendedTopic.bestScorePercent !== null ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#00443E]">
                            Cao nhất {recommendedTopic.bestScorePercent}%
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <Link
                    to={`/topic/${recommendedTopic.id}`}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-6 py-2.5 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap"
                  >
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Vào ôn tập ngay</span>
                  </Link>
                </section>
              ) : null}

              {/* 2x2 KPI Metrics Grid */}
              <section
                aria-label="Thống kê học tập"
                className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-3"
              >
                <div className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border border-[#BEC9C6]/60 bg-white p-4">
                  <p className="text-[13px] font-medium leading-snug text-[#3F4947]">
                    Khóa học được phép
                  </p>
                  <p className="font-display text-[28px] font-bold leading-tight tabular-nums text-[#191C1C] sm:text-[30px]">
                    {summary.accessibleCoursesCount}
                  </p>
                </div>
                <div className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border border-[#BEC9C6]/60 bg-white p-4">
                  <p className="text-[13px] font-medium leading-snug text-[#3F4947]">
                    Chủ đề có thể học
                  </p>
                  <p className="font-display text-[28px] font-bold leading-tight tabular-nums text-[#191C1C] sm:text-[30px]">
                    {summary.accessibleTopicsCount}
                  </p>
                </div>
                <div className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border border-[#BEC9C6]/60 bg-white p-4">
                  <p className="text-[13px] font-medium leading-snug text-[#3F4947]">
                    Bài đã hoàn thành
                  </p>
                  <p className="font-display text-[28px] font-bold leading-tight tabular-nums text-[#191C1C] sm:text-[30px]">
                    {summary.completedAttemptsCount}
                  </p>
                </div>
                <div className="flex min-w-0 flex-col justify-between gap-1 rounded-xl border border-[#BEC9C6]/60 bg-white p-4">
                  <p className="text-[13px] font-medium leading-snug text-[#3F4947]">
                    Điểm trung bình
                  </p>
                  <p className="font-display text-[28px] font-bold leading-tight tabular-nums text-[#00443E] sm:text-[30px]">
                    {summary.averageScorePercent !== null
                      ? `${summary.averageScorePercent}%`
                      : '—'}
                  </p>
                </div>
              </section>
            </div>

            {/* Quick CTA: Tự tạo đề kiểm tra tổng hợp theo học phần (20 / 30 câu) */}
            <section className="flex flex-col gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#CAE5E0] px-3 py-1 text-[11px] font-semibold text-[#223C39]">
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kiểm tra tổng hợp (20 / 30 câu)</span>
                </div>
                <h2 className="mt-2 font-display text-base font-bold text-[#191C1C] sm:text-lg">
                  Tự tạo đề kiểm tra tổng hợp theo Học phần
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[#3F4947]">
                  Tổng hợp ngẫu nhiên 20 hoặc 30 câu hỏi từ tất cả các bài học đã được giảng viên duyệt mở khóa trong học phần.
                </p>
              </div>
              <Link
                to="/catalog?mode=exam"
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] sm:text-sm"
              >
                <span>Mở mục Kiểm tra</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </section>

            <StudentWorkflowAuditPanel defaultExpanded={false} compact />

            {/* Two-column content: Learning Topics + Recent Attempts */}
            <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
              <section
                aria-labelledby="topics-heading"
                className="min-w-0"
              >
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h2
                    id="topics-heading"
                    className="font-display text-lg font-semibold tracking-tight text-[#191C1C]"
                  >
                    Các chủ đề học tập
                  </h2>
                  <Link
                    to="/catalog?mode=practice"
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-0.5 px-1 text-[13px] font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                  >
                    <span>Xem danh mục</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="space-y-2.5">
                  {summary.activeTopics.map((topic) => (
                    <Link
                      key={topic.id}
                      to={
                        topic.inProgressAttemptId
                          ? `/attempt/${topic.inProgressAttemptId}`
                          : `/topic/${topic.id}`
                      }
                      className="group flex min-h-[76px] min-w-0 items-center justify-between gap-3 rounded-lg border border-[#BEC9C6]/60 bg-white p-4 transition-colors duration-100 hover:bg-[#F2F4F2] active:bg-[#ECEEED]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-[11px] font-medium text-[#3F4947]">
                          {topic.courseTitle} · {topic.questionCounts.total} câu
                        </p>
                        <p className="mt-1 break-words font-display text-base font-semibold leading-snug text-[#191C1C] group-hover:text-[#00443E]">
                          {topic.title}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#3F4947] tabular-nums">
                          <span
                            className={
                              topic.isLocked
                                ? 'inline-flex items-center gap-1 font-semibold text-[#A30E0E]'
                                : topic.inProgressAttemptId
                                  ? 'font-semibold text-[#602E19]'
                                  : topic.isStudied
                                    ? 'font-semibold text-[#00443E]'
                                    : 'font-medium text-[#00443E]'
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
                          <div className="mt-2 max-w-[180px]">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEED]">
                              <div
                                className={`h-full rounded-full ${topic.bestScorePercent >= 70
                                    ? 'bg-[#00443E]'
                                    : 'bg-[#602E19]'
                                  }`}
                                style={{
                                  width: `${Math.min(100, Math.max(0, topic.bestScorePercent))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ) : null}
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </div>
              </section>

              <section
                aria-labelledby="recent-heading"
                className="min-w-0"
              >
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h2
                    id="recent-heading"
                    className="font-display text-lg font-semibold tracking-tight text-[#191C1C]"
                  >
                    Bài làm gần đây
                  </h2>
                  <Link
                    to="/history"
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-0.5 px-1 text-[13px] font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                  >
                    <span>Xem tất cả</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {summary.recentAttempts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-[#BEC9C6]/70 bg-white px-6 py-8 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#BEC9C6]/60 bg-[#F2F4F2] text-[#00443E]">
                      <HelpCircle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="mt-4 text-sm font-medium text-[#3F4947]">
                      Bạn chưa thực hiện bài trắc nghiệm nào.
                    </p>
                    <Link
                      to="/catalog?mode=practice"
                      className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#BEC9C6]/60 bg-[#F2F4F2] px-5 py-2 text-[13px] font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#ECEEED]"
                    >
                      Bắt đầu luyện tập
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {summary.recentAttempts.map((row) => (
                      <Link
                        key={row.attemptId}
                        to={
                          row.status === 'submitted'
                            ? `/result/${row.attemptId}`
                            : `/attempt/${row.attemptId}`
                        }
                        className="group flex min-h-[72px] min-w-0 items-center justify-between gap-3 rounded-lg border border-[#BEC9C6]/60 bg-white p-4 transition-colors duration-100 hover:bg-[#F2F4F2] active:bg-[#ECEEED]"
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
                                    : 'font-semibold text-[#A30E0E]'
                                }
                              >
                                {row.scorePercent}% (
                                {row.passed ? 'Đạt' : 'Chưa đạt'})
                              </span>
                            ) : (
                              <span className="font-semibold text-[#602E19]">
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
