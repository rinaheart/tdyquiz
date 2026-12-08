import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, CheckCircle2, RefreshCcw, X } from 'lucide-react';
import { useAppServices } from '../../app/providers';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AccessRequest,
  AccessRequestStatus,
  DemoClass,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

export function AccessRequestsPage() {
  const { dataService } = useAppServices();
  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    'pending' | 'all' | AccessRequestStatus
  >('pending');
  const [classSelections, setClassSelections] = useState<
    Record<string, string>
  >({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allReqs, classList] = await Promise.all([
        dataService.listAllRequests(),
        dataService.listClasses(),
      ]);
      setRequests(allReqs);
      setClasses(classList);
      setClassSelections((prev) => {
        const next = { ...prev };
        for (const req of allReqs) {
          if (!next[req.id]) {
            next[req.id] = req.requestedClassId || classList[0]?.id || '';
          }
        }
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách yêu cầu truy cập.'
      );
    } finally {
      setLoading(false);
    }
  }, [dataService]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const classMap = useMemo(
    () => new Map(classes.map((c) => [c.id, c])),
    [classes]
  );

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests]
  );

  const handleApprove = async (req: AccessRequest) => {
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      const assignedClass = classSelections[req.id] || req.requestedClassId;
      await dataService.approveRequest(req.id, assignedClass);
      setFeedback(
        `Đã chấp nhận ${req.email} và gán vào lớp ${classMap.get(assignedClass)?.code ?? assignedClass
        }.`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể duyệt yêu cầu.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: AccessRequest) => {
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      await dataService.rejectRequest(req.id);
      setFeedback(`Đã từ chối yêu cầu truy cập của ${req.email}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể từ chối yêu cầu.'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell pageTitle="Yêu cầu chờ duyệt">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#191C1C]">
            Yêu cầu quyền truy cập
          </h1>
          <p className="mt-1 text-sm text-[#3F4947]">
            Kiểm tra thông tin sinh viên đăng ký trước, chọn lớp phù hợp và phê
            duyệt để kích hoạt tài khoản.
          </p>
        </div>

        {feedback ? (
          <div
            className="flex items-center gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-sm text-[#00443E]"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        ) : null}

        {error ? <ErrorState message={error} /> : null}

        <div className="flex items-start gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-[#F2F4F2] px-4 py-3 text-xs leading-relaxed text-[#3F4947]">
          <RefreshCcw
            className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
            aria-hidden="true"
          />
          <span>
            Khi phê duyệt yêu cầu, sinh viên sẽ tự động được thêm vào danh sách Lớp SV liên kết và Accept List hệ thống.
          </span>
        </div>

        <div
          className="flex w-full items-center gap-1 rounded-lg bg-[#F2F4F2] p-1 sm:inline-flex sm:w-auto"
          role="tablist"
          aria-label="Lọc trạng thái yêu cầu"
        >
          {(
            [
              ['pending', `Chờ duyệt (${pendingCount})`],
              ['approved', 'Đã duyệt'],
              ['rejected', 'Đã từ chối'],
              ['all', 'Tất cả'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              role="tab"
              aria-selected={statusFilter === val}
              onClick={() => setStatusFilter(val)}
              className={`min-h-[40px] flex-auto rounded-sm px-2 text-[11px] font-semibold tabular-nums transition-colors whitespace-nowrap sm:flex-initial sm:px-3.5 sm:text-xs ${statusFilter === val
                  ? 'bg-white text-[#191C1C] shadow-xs'
                  : 'text-[#3F4947] hover:text-[#191C1C]'
                }`}
            >
              {label}
            </button>
          ))}
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh sách yêu cầu…" />
        ) : filteredRequests.length === 0 ? (
          <EmptyState
            title="Không có yêu cầu nào trong mục này"
            description={
              statusFilter === 'pending'
                ? 'Tất cả yêu cầu đăng ký quyền truy cập đã được xử lý.'
                : 'Chưa có dữ liệu yêu cầu tương ứng với bộ lọc đã chọn.'
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredRequests.map((req) => {
              const isPending = req.status === 'pending';
              const isBusy = busyId === req.id;
              const selectedClass =
                classSelections[req.id] ?? req.requestedClassId;

              return (
                <article
                  key={req.id}
                  className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5"
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-bold text-[#191C1C]">
                          {req.displayName}
                        </h2>
                        <span className="max-w-full rounded-full bg-[#F2F4F2] px-2.5 py-0.5 font-mono text-xs text-[#3F4947] break-all sm:break-normal">
                          {req.email}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${req.status === 'approved'
                              ? 'bg-[#CAE5E0] text-[#00443E]'
                              : req.status === 'rejected'
                                ? 'bg-[#FFDAD6] text-[#93000A]'
                                : 'bg-[#FFF3EE] text-[#602E19]'
                            }`}
                        >
                          {req.status === 'pending'
                            ? 'Đang chờ duyệt'
                            : req.status === 'approved'
                              ? 'Đã duyệt'
                              : 'Đã từ chối'}
                        </span>
                      </div>

                      <p className="mt-1.5 text-xs text-[#3F4947] tabular-nums">
                        <span>
                          Mã SV: {req.studentCode ?? 'Không cung cấp'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>
                          Gửi lúc {formatDateTimeVi(req.createdAt)}
                        </span>
                        {req.reviewedAt ? (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>Xử lý lúc {formatDateTimeVi(req.reviewedAt)}</span>
                          </>
                        ) : null}
                      </p>

                      {req.note ? (
                        <p className="mt-2 rounded-lg bg-[#F2F4F2] px-3 py-2 text-xs text-[#3F4947]">
                          Ghi chú: {req.note}
                        </p>
                      ) : null}
                    </div>

                    {isPending ? (
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <div>
                          <label
                            htmlFor={`assign-class-${req.id}`}
                            className="sr-only"
                          >
                            Gán lớp cho {req.email}
                          </label>
                          <select
                            id={`assign-class-${req.id}`}
                            value={selectedClass}
                            disabled={isBusy}
                            onChange={(e) =>
                              setClassSelections((prev) => ({
                                ...prev,
                                [req.id]: e.target.value,
                              }))
                            }
                            className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base font-medium text-[#191C1C] sm:w-48 sm:text-xs"
                          >
                            {classes.map((cls) => (
                              <option key={cls.id} value={cls.id}>
                                {cls.code} — {cls.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApprove(req)}
                            aria-label={`Chấp nhận ${req.email}`}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56] disabled:opacity-50 whitespace-nowrap sm:flex-none"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Chấp nhận
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReject(req)}
                            aria-label={`Từ chối ${req.email}`}
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E] bg-white px-4 text-xs font-semibold text-[#A30E0E] transition-colors hover:bg-[#FFDAD6] disabled:opacity-50 whitespace-nowrap sm:flex-none"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Từ chối
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs text-[#3F4947]">
                        Lớp:{' '}
                        <span className="font-semibold text-[#191C1C]">
                          {classMap.get(req.requestedClassId)?.code ??
                            req.requestedClassId}
                        </span>
                        {req.reviewedBy ? (
                          <p className="mt-0.5">Người xử lý: {req.reviewedBy}</p>
                        ) : null}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
