import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, FileClock, Filter, RefreshCw, Search } from 'lucide-react';
import { useAppServices } from '../../app/providers';
import { PaginationControls } from '../../components/common/PaginationBar';
import {
  DemoModeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AuditLogPageResponse,
  AuditLogTargetType,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

const TARGET_TYPE_OPTIONS: Array<{ value: '' | AuditLogTargetType; label: string }> = [
  { value: '', label: 'Tất cả đối tượng' },
  { value: 'system', label: 'Hệ thống (system)' },
  { value: 'user', label: 'Người dùng (user)' },
  { value: 'allowlist', label: 'Accept List (allowlist)' },
  { value: 'access_request', label: 'Yêu cầu truy cập' },
  { value: 'class', label: 'Lớp / Học phần / LHP' },
  { value: 'question', label: 'Câu hỏi & Báo lỗi' },
];

function getTargetBadgeStyle(targetType: AuditLogTargetType): string {
  switch (targetType) {
    case 'question':
      return 'bg-[#FFF3EE] text-[#602E19]';
    case 'class':
      return 'bg-[#CAE5E0] text-[#223C39]';
    case 'system':
      return 'bg-[#00443E] text-white';
    case 'access_request':
      return 'bg-[#FFDAD6] text-[#93000A]';
    default:
      return 'bg-[#F2F4F2] text-[#3F4947]';
  }
}

export function AuditLogPage() {
  const { dataService } = useAppServices();

  const [targetType, setTargetType] = useState<'' | AuditLogTargetType>('');
  const [actionFilter, setActionFilter] = useState('');
  const [actorEmail, setActorEmail] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [data, setData] = useState<AuditLogPageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await dataService.listAuditLogs({
        targetType: targetType || undefined,
        action: actionFilter.trim() || undefined,
        actorEmail: actorEmail.trim() || undefined,
        from: fromDate || undefined,
        to: toDate || undefined,
        page,
        pageSize: 20,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải Nhật ký quản trị hệ thống.',
      );
    } finally {
      setLoading(false);
    }
  }, [actionFilter, actorEmail, dataService, fromDate, page, targetType, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLogs();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadLogs]);

  const handleResetFilters = () => {
    setTargetType('');
    setActionFilter('');
    setActorEmail('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const activeAdvancedFilterCount =
    (targetType ? 1 : 0) +
    (actorEmail.trim() ? 1 : 0) +
    (fromDate ? 1 : 0) +
    (toDate ? 1 : 0);

  return (
    <AppShell
      pageTitle="Nhật ký quản trị"
      mobileBackTo="/owner"
      mobileBackLabel="Hệ thống"
      compactMainPadding
    >
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <DemoModeBanner compact />

        <header className="flex items-start justify-between gap-2.5 sm:items-end">
          <div className="min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00443E]">
              <FileClock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Owner-only · Append-only Audit Trail</span>
            </div>
            <h1 className="mt-0.5 font-display text-xl font-bold tracking-tight text-[#191C1C] sm:mt-1 sm:text-2xl">
              Nhật ký quản trị hệ thống
            </h1>
            <p className="mt-1 hidden text-sm text-[#3F4947] sm:block">
              Theo dõi lịch sử phân quyền LHP, ngân hàng câu hỏi, phê duyệt tài khoản và xử lý báo lỗi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3.5 py-2 text-xs font-semibold text-[#191C1C] hover:bg-[#F2F4F2] sm:min-h-[42px] sm:px-4"
          >
            <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Làm mới</span>
          </button>
        </header>

        {/* Compact Search & Filter Cluster */}
        <section
          aria-label="Bộ lọc nhật ký"
          className="rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 sm:p-4"
        >
          {/* Row 1 on mobile: Action search + Filter toggle button */}
          <div className="flex items-center gap-2 lg:hidden">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6F7977]"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Tìm nhanh theo mã hành động"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm hành động (vd: question.flag)…"
                className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] py-2 pr-3 pl-9 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                mobileFiltersOpen || activeAdvancedFilterCount > 0
                  ? 'border-[#00443E] bg-[#CAE5E0] text-[#00443E]'
                  : 'border-[#BEC9C6] bg-white text-[#191C1C] hover:bg-[#F8FAF8]'
              }`}
            >
              <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Bộ lọc{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
              </span>
              {mobileFiltersOpen ? (
                <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>

          <div
            className={`${
              mobileFiltersOpen ? 'mt-3 block' : 'hidden'
            } lg:block`}
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3F4947]">
                <Filter className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                Lọc chi tiết bản ghi
              </span>
              {(targetType || actionFilter || actorEmail || fromDate || toDate) ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex min-h-[44px] items-center rounded-md px-2 text-xs font-semibold text-[#00443E] hover:underline lg:min-h-[36px]"
                >
                  Xóa bộ lọc
                </button>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <select
                aria-label="Loại đối tượng"
                value={targetType}
                onChange={(e) => {
                  setTargetType(e.target.value as '' | AuditLogTargetType);
                  setPage(1);
                }}
                className="min-h-[44px] rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-2 text-sm text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] lg:min-h-[42px]"
              >
                {TARGET_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="relative hidden lg:block">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6F7977]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Lọc theo mã hành động"
                  value={actionFilter}
                  onChange={(e) => {
                    setActionFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Hành động (vd: question.flag)"
                  className="min-h-[42px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] py-2 pr-3 pl-9 text-sm text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E]"
                />
              </div>

              <input
                type="text"
                aria-label="Lọc theo email người thực hiện"
                value={actorEmail}
                onChange={(e) => {
                  setActorEmail(e.target.value);
                  setPage(1);
                }}
                placeholder="Email người thực hiện…"
                className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-2 text-sm text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] lg:min-h-[42px]"
              />

              <input
                type="date"
                aria-label="Từ ngày"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-2 text-sm text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] lg:min-h-[42px]"
              />

              <input
                type="date"
                aria-label="Đến ngày"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-2 text-sm text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] lg:min-h-[42px]"
              />
            </div>
          </div>
        </section>

        {/* Results */}
        <section className="rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 sm:p-5">
          {loading ? (
            <LoadingState label="Đang tải nhật ký quản trị…" />
          ) : error ? (
            <ErrorState message={error} />
          ) : !data || data.items.length === 0 ? (
            <EmptyState
              title="Chưa có bản ghi nhật ký phù hợp"
              description="Thử nới rộng khoảng thời gian hoặc xóa bộ lọc đang áp dụng."
            />
          ) : (
            <div className="space-y-4">
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#BEC9C6]/70 text-xs font-semibold text-[#3F4947]">
                    <tr>
                      <th className="py-2.5 pr-3">Thời gian</th>
                      <th className="px-3 py-2.5">Người thực hiện</th>
                      <th className="px-3 py-2.5">Hành động</th>
                      <th className="px-3 py-2.5">Đối tượng</th>
                      <th className="py-2.5 pl-3">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEED]">
                    {data.items.map((log) => (
                      <tr key={log.id} className="align-top hover:bg-[#F8FAF8]">
                        <td className="py-3 pr-3 font-mono text-xs tabular-nums text-[#3F4947] whitespace-nowrap">
                          {formatDateTimeVi(log.createdAt)}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs text-[#191C1C] break-all">
                          {log.actorEmail ?? log.actorUserId ?? 'system'}
                        </td>
                        <td className="px-3 py-3 font-mono text-xs font-semibold text-[#00443E]">
                          {log.action}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${getTargetBadgeStyle(
                              log.targetType,
                            )}`}
                          >
                            {log.targetType}
                          </span>
                          <p className="mt-1 font-mono text-[11px] text-[#6F7977]">
                            {log.targetId}
                          </p>
                        </td>
                        <td className="py-3 pl-3">
                          {log.metadata ? (
                            <code className="block max-w-xs break-words rounded bg-[#F2F4F2] px-2 py-1 font-mono text-[11px] text-[#3F4947]">
                              {JSON.stringify(log.metadata)}
                            </code>
                          ) : (
                            <span className="text-xs text-[#6F7977]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked 2-3 Line Cards */}
              <div className="space-y-2.5 md:hidden">
                {data.items.map((log) => (
                  <article
                    key={log.id}
                    className="rounded-xl border border-[#BEC9C6]/75 bg-[#F8FAF8] p-3 space-y-1.5"
                  >
                    {/* Line 1: Target Badge + Action + Timestamp */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${getTargetBadgeStyle(
                            log.targetType,
                          )}`}
                        >
                          {log.targetType}
                        </span>
                        <span className="truncate font-mono text-xs font-bold text-[#00443E]">
                          {log.action}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#3F4947]">
                        {formatDateTimeVi(log.createdAt)}
                      </span>
                    </div>

                    {/* Line 2: Actor + Target ID */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
                      <p className="min-w-0 truncate font-mono text-[#191C1C]">
                        <span className="font-sans text-[11px] text-[#3F4947]">Người thao tác: </span>
                        {log.actorEmail ?? log.actorUserId ?? 'system'}
                      </p>
                      <p className="shrink-0 font-mono text-[11px] text-[#3F4947]">
                        ID: <span className="text-[#191C1C]">{log.targetId}</span>
                      </p>
                    </div>

                    {/* Line 3 (optional): Compact Metadata */}
                    {log.metadata ? (
                      <code className="block truncate rounded bg-white px-2 py-1 font-mono text-[11px] text-[#3F4947]">
                        {JSON.stringify(log.metadata)}
                      </code>
                    ) : null}
                  </article>
                ))}
              </div>

              <PaginationControls
                page={data.page}
                totalPages={Math.max(1, Math.ceil(data.total / Math.max(1, data.pageSize)))}
                totalItems={data.total}
                startIndex={data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1}
                endIndex={Math.min(data.total, data.page * data.pageSize)}
                onPageChange={(next) => setPage(next)}
                itemLabel="bản ghi"
              />
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
