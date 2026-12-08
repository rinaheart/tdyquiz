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

export function HistoryPage() {
  const { user, dataService } = useAppServices();
  const [rows, setRows] = useState<AttemptHistoryRow[]>([]);
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AttemptStatus>('all');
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
      if (topicFilter !== 'all' && row.topicId !== topicFilter) return false;
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      return true;
    });
  }, [rows, topicFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [topicFilter, statusFilter]);

  const pagedHistory = useMemo(
    () => paginateItems(filteredRows, page, HISTORY_PAGE_SIZE),
    [filteredRows, page],
  );

  return (
    <AppShell pageTitle="Lịch sử làm bài">
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div>
          <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-[#191C1C] sm:text-[32px]">
            Lịch sử bài làm
          </h1>
          <p className="mt-1.5 break-words text-sm text-[#3F4947]">
            Chỉ hiển thị bài làm thuộc tài khoản{' '}
            <span className="font-mono font-medium text-[#191C1C]">
              {user?.email}
            </span>
            .
          </p>
        </div>

        {/* Filter bar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="grid w-full grid-cols-3 gap-1 rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:inline-flex sm:w-auto"
            role="group"
            aria-label="Lọc theo trạng thái bài làm"
          >
            {(
              [
                ['all', 'Tất cả'],
                ['submitted', 'Đã nộp'],
                ['in_progress', 'Đang làm'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`min-h-[38px] rounded-md px-4 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${statusFilter === val
                    ? 'bg-white text-[#191C1C] shadow-xs'
                    : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <label htmlFor="history-topic-filter" className="sr-only">
              Lọc theo chủ đề
            </label>
            <select
              id="history-topic-filter"
              name="topicFilter"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="min-h-[42px] w-full appearance-none rounded-lg border border-[#BEC9C6]/75 bg-white pl-3.5 pr-10 text-base text-[#191C1C] focus:border-[#00443E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/25 sm:text-sm"
            >
              <option value="all">Tất cả chủ đề</option>
              {topicOptions.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
              aria-hidden="true"
            />
          </div>
        </div>

        {loading ? (
          <LoadingState label="Đang tải lịch sử bài làm…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            title="Chưa có bài làm nào phù hợp"
            description="Hãy chọn một chủ đề trong danh mục khóa học để bắt đầu bài luyện tập đầu tiên."
            action={
              <Link
                to="/catalog?mode=practice"
                className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-[#00443E] px-5 py-2 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
              >
                Đi tới khóa học
              </Link>
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-xl border border-[#BEC9C6]/70 bg-white shadow-xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#BEC9C6]/70 bg-[#F2F4F2] text-[11px] font-semibold uppercase tracking-wider text-[#3F4947]">
                      <th className="px-6 py-3.5">Chủ đề</th>
                      <th className="px-4 py-3.5">Thời điểm</th>
                      <th className="px-4 py-3.5 text-right">Số câu</th>
                      <th className="px-4 py-3.5 text-right">Điểm</th>
                      <th className="px-4 py-3.5">Trạng thái</th>
                      <th className="px-6 py-3.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEED]">
                    {pagedHistory.items.map((row) => (
                      <tr
                        key={row.attemptId}
                        className="transition-colors duration-100 hover:bg-[#F2F4F2]/50"
                      >
                        <td className="px-6 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${row.mode === 'exam' ||
                                  row.topicId.startsWith('topic-course-exam-')
                                  ? 'bg-[#CAE5E0] text-[#223C39]'
                                  : 'bg-[#F2F4F2] text-[#3F4947]'
                                }`}
                            >
                              {row.mode === 'exam' ||
                                row.topicId.startsWith('topic-course-exam-')
                                ? 'Kiểm tra'
                                : 'Ôn tập'}
                            </span>
                            <p className="font-display font-semibold text-[#191C1C]">
                              {row.topicTitle}
                            </p>
                          </div>
                          <p className="mt-0.5 text-xs text-[#3F4947]">
                            {row.courseTitle}
                          </p>
                        </td>
                        <td className="px-4 py-4 font-mono text-xs tabular-nums text-[#3F4947]">
                          {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                        </td>
                        <td className="px-4 py-4 text-right font-mono text-xs font-medium tabular-nums text-[#191C1C]">
                          {row.status === 'submitted'
                            ? `${row.correctCount ?? 0}/${row.totalQuestions}`
                            : `${row.answeredCount}/${row.totalQuestions}`}
                        </td>
                        <td className="px-4 py-4 text-right font-mono text-sm font-bold tabular-nums">
                          {row.scorePercent !== null ? (
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${row.passed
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
                        <td className="px-4 py-4 text-xs font-semibold">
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
                        <td className="px-6 py-4 text-right">
                          <Link
                            to={
                              row.status === 'submitted'
                                ? `/result/${row.attemptId}`
                                : `/attempt/${row.attemptId}`
                            }
                            className="inline-flex min-h-[34px] items-center gap-0.5 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                          >
                            <span>
                              {row.status === 'submitted'
                                ? 'Xem kết quả'
                                : 'Tiếp tục'}
                            </span>
                            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile Individual Elevated Cards (Stitch sv_10) */}
            <div className="space-y-3 md:hidden">
              {pagedHistory.items.map((row) => {
                const progressPct = Math.min(
                  100,
                  Math.max(
                    0,
                    row.status === 'submitted'
                      ? (row.scorePercent ?? 0)
                      : Math.round(
                        (row.answeredCount / Math.max(1, row.totalQuestions)) *
                        100,
                      ),
                  ),
                );
                return (
                  <Link
                    key={row.attemptId}
                    to={
                      row.status === 'submitted'
                        ? `/result/${row.attemptId}`
                        : `/attempt/${row.attemptId}`
                    }
                    className="block rounded-xl border border-[#BEC9C6]/70 bg-white p-4 transition-colors duration-100 hover:border-[#00443E]/45 active:bg-[#F2F4F2]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${row.mode === 'exam' ||
                              row.topicId.startsWith('topic-course-exam-')
                              ? 'bg-[#CAE5E0] text-[#223C39]'
                              : 'bg-[#F2F4F2] text-[#3F4947]'
                            }`}
                        >
                          {row.mode === 'exam' ||
                            row.topicId.startsWith('topic-course-exam-')
                            ? 'Kiểm tra'
                            : 'Ôn tập'}
                        </span>
                        <p className="mt-1.5 break-words font-display text-base font-bold leading-snug text-[#191C1C]">
                          {row.topicTitle}
                        </p>
                        <p className="mt-1 text-xs text-[#3F4947]">
                          {row.courseTitle} ·{' '}
                          {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                        </p>
                      </div>
                      {row.scorePercent !== null ? (
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-sm font-bold tabular-nums ${row.passed
                              ? 'bg-[#CAE5E0] text-[#223C39]'
                              : 'bg-[#FFDAD6] text-[#93000A]'
                            }`}
                        >
                          {row.scorePercent}%
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-[#ECEEED]">
                      <div
                        className={`h-full rounded-full ${row.status === 'submitted'
                            ? row.passed
                              ? 'bg-[#00443E]'
                              : 'bg-[#A30E0E]'
                            : 'bg-[#602E19]'
                          }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>

                    <div className="mt-3.5 flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`tabular-nums ${row.status === 'submitted'
                            ? row.passed
                              ? 'font-semibold text-[#00443E]'
                              : 'font-semibold text-[#A30E0E]'
                            : 'font-semibold text-[#602E19]'
                          }`}
                      >
                        {row.status === 'submitted'
                          ? `Đúng ${row.correctCount ?? 0}/${row.totalQuestions} · ${row.passed ? 'Đạt' : 'Chưa đạt'}`
                          : `Đang làm (${row.answeredCount}/${row.totalQuestions})`}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#00443E] whitespace-nowrap">
                        <span>
                          {row.status === 'submitted' ? 'Xem kết quả' : 'Tiếp tục'}
                        </span>
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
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
