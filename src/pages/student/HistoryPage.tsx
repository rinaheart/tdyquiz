import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { PaginationControls } from '../../components/common/PaginationBar';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type { AttemptHistoryRow, AttemptStatus } from '../../types/domain';
import { formatDateTimeVi, getAttemptStatusLabel } from '../../utils/format';
import { paginateItems } from '../../utils/pagination';

const HISTORY_PAGE_SIZE = 20;

type HistoryModeFilter = 'all' | 'practice' | 'exam';

function isExamAttempt(row: AttemptHistoryRow): boolean {
  return (
    row.mode === 'exam' ||
    row.topicId.startsWith('topic-course-exam-') ||
    row.topicId.startsWith('course-exam:')
  );
}

export function HistoryPage() {
  const { user, dataService } = useAppServices();
  const [rows, setRows] = useState<AttemptHistoryRow[]>([]);
  const [modeFilter, setModeFilter] = useState<HistoryModeFilter>('all');
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AttemptStatus>(
    'all',
  );
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    dataService
      .listMyAttempts()
      .then((data) => {
        if (active) setRows(data);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải lịch sử bài làm.',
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

  const topicOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.topicId, row.topicTitle);
    }
    return Array.from(map.entries());
  }, [rows]);

  const filteredRows = useMemo(() => {
    return rows.filter((row) => {
      if (modeFilter === 'exam' && !isExamAttempt(row)) return false;
      if (modeFilter === 'practice' && isExamAttempt(row)) return false;
      if (topicFilter !== 'all' && row.topicId !== topicFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      return true;
    });
  }, [rows, modeFilter, topicFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [modeFilter, topicFilter, statusFilter]);

  const pagedHistory = useMemo(
    () => paginateItems(filteredRows, page, HISTORY_PAGE_SIZE),
    [filteredRows, page],
  );

  return (
    <AppShell pageTitle="Lịch sử làm bài" compactMainPadding>
      <div className="min-w-0 space-y-4 sm:space-y-5">
        {/* Compact Header */}
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-[#191C1C] sm:text-2xl">
              Lịch sử làm bài
            </h1>
            <p className="mt-0.5 truncate font-mono text-xs text-[#3F4947]">
              {user?.email}
            </p>
          </div>
          {!loading && !error ? (
            <span className="font-mono text-xs font-medium text-[#3F4947] tabular-nums">
              {filteredRows.length} lượt
            </span>
          ) : null}
        </header>

        {/* Filter Bar: 1-row Mode Segmented Pills + Status & Topic Selects */}
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="grid w-full grid-cols-3 gap-1 rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] p-1 lg:inline-flex lg:w-auto"
            role="group"
            aria-label="Lọc theo chế độ làm bài"
          >
            {(
              [
                ['all', 'Tất cả'],
                ['practice', 'Ôn tập'],
                ['exam', 'Kiểm tra'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={modeFilter === val}
                onClick={() => setModeFilter(val)}
                className={`min-h-[44px] rounded-md px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                  modeFilter === val
                    ? 'bg-[#00443E] text-white'
                    : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <div className="relative min-w-0 sm:w-40">
              <label htmlFor="history-status-filter" className="sr-only">
                Lọc theo trạng thái
              </label>
              <select
                id="history-status-filter"
                name="statusFilter"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | AttemptStatus)
                }
                className="min-h-[44px] w-full appearance-none rounded-lg border border-[#BEC9C6]/75 bg-white pl-3 pr-8 text-xs font-medium text-[#191C1C] focus:border-[#00443E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/20 sm:text-sm"
              >
                <option value="all">Mọi trạng thái</option>
                <option value="submitted">Đã nộp</option>
                <option value="in_progress">Đang làm</option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                aria-hidden="true"
              />
            </div>

            <div className="relative min-w-0 sm:w-56">
              <label htmlFor="history-topic-filter" className="sr-only">
                Lọc theo chủ đề
              </label>
              <select
                id="history-topic-filter"
                name="topicFilter"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value)}
                className="min-h-[44px] w-full appearance-none rounded-lg border border-[#BEC9C6]/75 bg-white pl-3 pr-8 text-xs font-medium text-[#191C1C] focus:border-[#00443E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/20 sm:text-sm"
              >
                <option value="all">Tất cả chủ đề</option>
                {topicOptions.map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Đang tải lịch sử bài làm…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            title="Chưa có bài làm nào phù hợp"
            description="Hãy chọn một chủ đề trong danh mục khóa học hoặc thay đổi bộ lọc."
            action={
              <Link
                to="/catalog?mode=practice"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#00443E] px-5 py-2 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
              >
                Đi tới khóa học
              </Link>
            }
          />
        ) : (
          <>
            {/* Desktop Table (md+) */}
            <div className="hidden overflow-hidden rounded-xl border border-[#BEC9C6]/75 bg-white md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#BEC9C6]/70 bg-[#F2F4F2] text-[11px] font-semibold uppercase tracking-wider text-[#3F4947]">
                      <th className="px-5 py-3">Chủ đề</th>
                      <th className="px-4 py-3">Thời điểm</th>
                      <th className="px-4 py-3 text-right">Số câu</th>
                      <th className="px-4 py-3 text-right">Điểm</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-5 py-3 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEED]">
                    {pagedHistory.items.map((row) => {
                      const exam = isExamAttempt(row);
                      return (
                        <tr
                          key={row.attemptId}
                          className="transition-colors duration-100 hover:bg-[#F2F4F2]/50"
                        >
                          <td className="px-5 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  exam
                                    ? 'bg-[#CAE5E0] text-[#223C39]'
                                    : 'bg-[#F2F4F2] text-[#3F4947]'
                                }`}
                              >
                                {exam ? 'Kiểm tra' : 'Ôn tập'}
                              </span>
                              <p className="font-display font-semibold text-[#191C1C]">
                                {row.topicTitle}
                              </p>
                            </div>
                            <p className="mt-0.5 text-xs text-[#3F4947]">
                              {row.courseTitle}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#3F4947]">
                            {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs font-medium tabular-nums text-[#191C1C]">
                            {row.status === 'submitted'
                              ? `${row.correctCount ?? 0}/${row.totalQuestions}`
                              : `${row.answeredCount}/${row.totalQuestions}`}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-sm font-bold tabular-nums">
                            {row.scorePercent !== null ? (
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                  row.passed
                                    ? 'bg-[#CAE5E0] text-[#223C39]'
                                    : 'bg-[#FFDAD6] text-[#93000A]'
                                }`}
                              >
                                {row.scorePercent}%
                              </span>
                            ) : (
                              <span className="text-[#3F4947]">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-xs font-semibold">
                            {row.status === 'submitted' ? (
                              <span
                                className={
                                  row.passed
                                    ? 'text-[#00443E]'
                                    : 'text-[#A30E0E]'
                                }
                              >
                                {getAttemptStatusLabel(row.status)} ·{' '}
                                {row.passed ? 'Đạt' : 'Chưa đạt'}
                              </span>
                            ) : (
                              <span className="text-[#602E19]">Đang làm</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <Link
                              to={
                                row.status === 'submitted'
                                  ? `/result/${row.attemptId}`
                                  : `/attempt/${row.attemptId}`
                              }
                              className="inline-flex min-h-[44px] items-center gap-0.5 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                            >
                              <span>
                                {row.status === 'submitted'
                                  ? 'Xem kết quả'
                                  : 'Tiếp tục'}
                              </span>
                              <ChevronRight
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Compact 2-Line History Cards (< md) */}
            <div className="space-y-2 md:hidden">
              {pagedHistory.items.map((row) => {
                const exam = isExamAttempt(row);
                return (
                  <Link
                    key={row.attemptId}
                    to={
                      row.status === 'submitted'
                        ? `/result/${row.attemptId}`
                        : `/attempt/${row.attemptId}`
                    }
                    className="group flex min-h-[64px] items-center justify-between gap-2.5 rounded-xl border border-[#BEC9C6]/75 bg-white px-3.5 py-2.5 transition-colors duration-100 hover:border-[#00443E]/45 active:bg-[#F2F4F2]"
                  >
                    <div className="min-w-0 flex-1">
                      {/* Line 1: Topic Title + Mode Badge + Score */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              exam
                                ? 'bg-[#CAE5E0] text-[#223C39]'
                                : 'bg-[#F2F4F2] text-[#3F4947]'
                            }`}
                          >
                            {exam ? 'Kiểm tra' : 'Ôn tập'}
                          </span>
                          <p className="min-w-0 truncate text-sm font-semibold text-[#191C1C] group-hover:text-[#00443E]">
                            {row.topicTitle}
                          </p>
                        </div>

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

                      {/* Line 2: Date/time + Correct/Answered Count */}
                      <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#3F4947] tabular-nums">
                        <span className="truncate font-mono text-[11px]">
                          {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0 font-medium text-[#191C1C]">
                          {row.status === 'submitted'
                            ? `${row.correctCount ?? 0}/${row.totalQuestions} đúng`
                            : `${row.answeredCount}/${row.totalQuestions} câu`}
                        </span>
                      </p>
                    </div>

                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[#00443E] transition-transform duration-100 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </Link>
                );
              })}
            </div>

            {pagedHistory.totalPages > 1 ? (
              <PaginationControls
                page={pagedHistory.page}
                totalPages={pagedHistory.totalPages}
                totalItems={pagedHistory.totalItems}
                startIndex={pagedHistory.startIndex}
                endIndex={pagedHistory.endIndex}
                onPageChange={setPage}
                itemLabel="bài làm"
              />
            ) : null}
          </>
        )}
      </div>
    </AppShell>
  );
}
