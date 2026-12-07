import { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type { AttemptHistoryRow, AttemptStatus } from '../../types/domain';
import { formatDateTimeVi, getAttemptStatusLabel } from '../../utils/format';

export function HistoryPage() {
  const { user, dataService } = useAppServices();
  const [rows, setRows] = useState<AttemptHistoryRow[]>([]);
  const [topicFilter, setTopicFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AttemptStatus>('all');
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

  return (
    <AppShell pageTitle="Lịch sử làm bài">
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#172422] sm:text-2xl">
            Lịch sử bài làm
          </h1>
          <p className="mt-1 break-words text-sm text-[#5A6B68]">
            Chỉ hiển thị bài làm thuộc tài khoản{' '}
            <span className="font-mono font-medium text-[#172422]">
              {user?.email}
            </span>
            .
          </p>
        </div>

        {/* Filter bar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div
            className="grid w-full grid-cols-3 gap-1 rounded-lg bg-[#EBF0EE] p-1 sm:inline-flex sm:w-auto"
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
                className={`min-h-[44px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === val
                    ? 'bg-white text-[#172422] shadow-xs'
                    : 'text-[#5A6B68] hover:text-[#172422]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="w-full sm:w-64">
            <label htmlFor="history-topic-filter" className="sr-only">
              Lọc theo chủ đề
            </label>
            <select
              id="history-topic-filter"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 text-base text-[#172422] focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
            >
              <option value="all">Tất cả chủ đề</option>
              {topicOptions.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Đang tải lịch sử bài làm..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            title="Chưa có bài làm nào phù hợp"
            description="Hãy chọn một chủ đề trong danh mục khóa học để bắt đầu bài luyện tập đầu tiên."
            action={
              <Link
                to="/catalog"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741]"
              >
                Đi tới khóa học
              </Link>
            }
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-[#DFE6E3] bg-white">
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#DFE6E3] bg-[#F6F8F7] text-xs font-semibold text-[#5A6B68]">
                    <th className="px-5 py-3">Chủ đề</th>
                    <th className="px-4 py-3">Thời điểm</th>
                    <th className="px-4 py-3 text-right">Số câu</th>
                    <th className="px-4 py-3 text-right">Điểm</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBF0EE]">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.attemptId}
                      className="transition-colors hover:bg-[#F6F8F7]/60"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-[#172422]">
                          {row.topicTitle}
                        </p>
                        <p className="text-xs text-[#5A6B68]">
                          {row.courseTitle}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs tabular-nums text-[#5A6B68]">
                        {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#172422]">
                        {row.status === 'submitted'
                          ? `${row.correctCount ?? 0}/${row.totalQuestions}`
                          : `${row.answeredCount}/${row.totalQuestions}`}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-sm font-semibold tabular-nums">
                        {row.scorePercent !== null ? (
                          <span
                            className={
                              row.passed
                                ? 'text-[#0B5D56]'
                                : 'text-[#B91C1C]'
                            }
                          >
                            {row.scorePercent}%
                          </span>
                        ) : (
                          <span className="text-[#5A6B68]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium">
                        {row.status === 'submitted' ? (
                          <span
                            className={
                              row.passed
                                ? 'text-[#0B5D56]'
                                : 'text-[#B91C1C]'
                            }
                          >
                            {getAttemptStatusLabel(row.status)} ·{' '}
                            {row.passed ? 'Đạt' : 'Chưa đạt'}
                          </span>
                        ) : (
                          <span className="text-[#B45309]">Đang làm</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          to={
                            row.status === 'submitted'
                              ? `/result/${row.attemptId}`
                              : `/attempt/${row.attemptId}`
                          }
                          className="inline-flex min-h-[28px] items-center text-xs font-semibold text-[#0B5D56] hover:underline whitespace-nowrap"
                        >
                          {row.status === 'submitted'
                            ? 'Xem kết quả'
                            : 'Tiếp tục'}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Full-Row Tappable Card Rows */}
            <div className="divide-y divide-[#EBF0EE] md:hidden">
              {filteredRows.map((row) => (
                <Link
                  key={row.attemptId}
                  to={
                    row.status === 'submitted'
                      ? `/result/${row.attemptId}`
                      : `/attempt/${row.attemptId}`
                  }
                  className="block p-4 transition-colors active:bg-[#F6F8F7]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold leading-snug text-[#172422]">
                        {row.topicTitle}
                      </p>
                      <p className="mt-1 text-xs text-[#5A6B68]">
                        {row.courseTitle} ·{' '}
                        {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                      </p>
                    </div>
                    {row.scorePercent !== null ? (
                      <span
                        className={`shrink-0 font-mono text-base font-bold tabular-nums ${
                          row.passed ? 'text-[#0B5D56]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {row.scorePercent}%
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`tabular-nums ${
                        row.status === 'submitted'
                          ? row.passed
                            ? 'font-medium text-[#0B5D56]'
                            : 'font-medium text-[#B91C1C]'
                          : 'font-medium text-[#B45309]'
                      }`}
                    >
                      {row.status === 'submitted'
                        ? `Đúng ${row.correctCount ?? 0}/${row.totalQuestions} · ${row.passed ? 'Đạt' : 'Chưa đạt'}`
                        : `Đang làm (${row.answeredCount}/${row.totalQuestions})`}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#0B5D56] whitespace-nowrap">
                      <span>
                        {row.status === 'submitted' ? 'Xem kết quả' : 'Tiếp tục'}
                      </span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EBF0EE]">
                    <div
                      className={`h-full rounded-full ${
                        row.status === 'submitted'
                          ? row.passed
                            ? 'bg-[#0B5D56]'
                            : 'bg-[#B91C1C]'
                          : 'bg-[#B45309]'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            row.status === 'submitted'
                              ? (row.scorePercent ?? 0)
                              : Math.round(
                                  (row.answeredCount /
                                    Math.max(1, row.totalQuestions)) *
                                    100,
                                ),
                          ),
                        )}%`,
                      }}
                    />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
