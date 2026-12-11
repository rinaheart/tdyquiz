import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  RefreshCcw,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { useAppServices } from '../../app/providers';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import { StudentCodeConflictModal } from '../../components/teacher/StudentCodeConflictModal';
import { ApiClientError } from '../../services/production/apiClient';
import type {
  AccessRequest,
  AccessRequestStatus,
  DemoClass,
  ProfileChangeRequest,
  ProfileChangeRequestStatus,
  StudentCodeConflictDetails,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

type RequestsTab = 'access' | 'profile';

interface ConflictModalState {
  request: AccessRequest;
  assignedClassId: string;
  details: StudentCodeConflictDetails;
}

export function AccessRequestsPage() {
  const { dataService } = useAppServices();
  const [activeTab, setActiveTab] = useState<RequestsTab>('access');

  const [requests, setRequests] = useState<AccessRequest[]>([]);
  const [profileRequests, setProfileRequests] = useState<ProfileChangeRequest[]>(
    [],
  );
  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [statusFilter, setStatusFilter] = useState<
    'pending' | 'all' | AccessRequestStatus
  >('pending');
  const [profileStatusFilter, setProfileStatusFilter] = useState<
    'pending' | 'all' | ProfileChangeRequestStatus
  >('pending');
  const [classSelections, setClassSelections] = useState<
    Record<string, string>
  >({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [conflictModal, setConflictModal] = useState<ConflictModalState | null>(
    null,
  );
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [replacingConflict, setReplacingConflict] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allReqs, classList, allProfileReqs] = await Promise.all([
        dataService.listAllRequests(),
        dataService.listClasses(),
        dataService
          .listTeacherProfileChangeRequests()
          .catch(() => [] as ProfileChangeRequest[]),
      ]);
      setRequests(allReqs);
      setClasses(classList);
      setProfileRequests(allProfileReqs);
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
          : 'Không thể tải danh sách yêu cầu truy cập.',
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
    [classes],
  );

  const filteredRequests = useMemo(() => {
    if (statusFilter === 'all') return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const filteredProfileRequests = useMemo(() => {
    if (profileStatusFilter === 'all') return profileRequests;
    return profileRequests.filter((r) => r.status === profileStatusFilter);
  }, [profileRequests, profileStatusFilter]);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'pending').length,
    [requests],
  );

  const pendingProfileCount = useMemo(
    () => profileRequests.filter((r) => r.status === 'pending').length,
    [profileRequests],
  );

  const handleApprove = async (req: AccessRequest) => {
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    const assignedClass = classSelections[req.id] || req.requestedClassId;
    try {
      await dataService.approveRequest(req.id, assignedClass);
      setFeedback(
        `Đã phê duyệt ${req.email} và gán vào lớp ${
          classMap.get(assignedClass)?.code ?? assignedClass
        }.`,
      );
      await loadData();
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.code === 'STUDENT_CODE_CONFLICT' &&
        err.details &&
        typeof err.details === 'object'
      ) {
        setConflictError(null);
        setConflictModal({
          request: req,
          assignedClassId: assignedClass,
          details: err.details as StudentCodeConflictDetails,
        });
      } else {
        setError(
          err instanceof Error ? err.message : 'Không thể duyệt yêu cầu.',
        );
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReplaceConflict = async () => {
    if (!conflictModal) return;
    setReplacingConflict(true);
    setConflictError(null);
    try {
      await dataService.approveRequest(
        conflictModal.request.id,
        conflictModal.assignedClassId,
        { replaceEmailForCode: true },
      );
      const classLabel =
        classMap.get(conflictModal.assignedClassId)?.code ??
        conflictModal.assignedClassId;
      setFeedback(
        `Đã thay thế hồ sơ MSSV ${conflictModal.details.existingProfile.studentCode} sang email ${conflictModal.request.email} (lớp ${classLabel}).`,
      );
      setConflictModal(null);
      await loadData();
    } catch (err) {
      setConflictError(
        err instanceof Error
          ? err.message
          : 'Không thể hoàn tất thay thế email cho MSSV trùng.',
      );
    } finally {
      setReplacingConflict(false);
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
        err instanceof Error ? err.message : 'Không thể từ chối yêu cầu.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveProfileChange = async (req: ProfileChangeRequest) => {
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      const note = reviewNotes[req.id]?.trim();
      await dataService.approveProfileChangeRequest(
        req.id,
        note ? { reviewNote: note } : undefined,
      );
      setFeedback(`Đã phê duyệt cập nhật hồ sơ cho ${req.userEmail}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể phê duyệt yêu cầu cập nhật hồ sơ.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectProfileChange = async (req: ProfileChangeRequest) => {
    setBusyId(req.id);
    setError(null);
    setFeedback(null);
    try {
      const note = reviewNotes[req.id]?.trim();
      await dataService.rejectProfileChangeRequest(
        req.id,
        note ? { reviewNote: note } : undefined,
      );
      setFeedback(`Đã từ chối yêu cầu cập nhật hồ sơ của ${req.userEmail}.`);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể từ chối yêu cầu cập nhật hồ sơ.',
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell pageTitle="Yêu cầu chờ duyệt" compactMainPadding>
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <header className="min-w-0">
          <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-[#191C1C] sm:text-2xl">
            Yêu cầu chờ duyệt
          </h1>
          <p className="mt-1 text-xs text-[#3F4947] sm:text-sm">
            Phê duyệt sinh viên đăng ký vào lớp và kiểm duyệt yêu cầu chỉnh sửa
            thông tin cá nhân.
          </p>
        </header>

        {/* Primary 2-Tab Segmented Control */}
        <div
          className="grid w-full grid-cols-2 gap-1 rounded-xl border border-[#BEC9C6]/75 bg-[#F2F4F2] p-1 sm:inline-grid sm:w-auto"
          role="tablist"
          aria-label="Phân loại yêu cầu chờ duyệt"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'access'}
            data-testid="tab-access-requests"
            onClick={() => {
              setActiveTab('access');
              setError(null);
              setFeedback(null);
            }}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-[#00443E] sm:px-4 ${
              activeTab === 'access'
                ? 'bg-white text-[#00443E] shadow-xs'
                : 'text-[#3F4947] hover:text-[#191C1C]'
            }`}
          >
            <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Yêu cầu vào lớp</span>
            <span
              className={`inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                pendingCount > 0
                  ? 'bg-[#FFF3EE] text-[#602E19]'
                  : 'bg-[#ECEEED] text-[#3F4947]'
              }`}
            >
              {pendingCount}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            data-testid="tab-profile-change-requests"
            onClick={() => {
              setActiveTab('profile');
              setError(null);
              setFeedback(null);
            }}
            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-[#00443E] sm:px-4 ${
              activeTab === 'profile'
                ? 'bg-white text-[#00443E] shadow-xs'
                : 'text-[#3F4947] hover:text-[#191C1C]'
            }`}
          >
            <UserCog className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Sửa thông tin SV</span>
            <span
              className={`inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                pendingProfileCount > 0
                  ? 'bg-[#FFF3EE] text-[#602E19]'
                  : 'bg-[#ECEEED] text-[#3F4947]'
              }`}
            >
              {pendingProfileCount}
            </span>
          </button>
        </div>

        {feedback ? (
          <div
            className="flex items-center gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0] px-3.5 py-2.5 text-xs font-medium text-[#00443E] sm:text-sm"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{feedback}</span>
          </div>
        ) : null}

        {error ? <ErrorState message={error} /> : null}

        {activeTab === 'access' ? (
          <>
            {/* Preserve Class & Allowlist Sync Notice */}
            <div className="flex items-start gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#3F4947]">
              <RefreshCcw
                className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
                aria-hidden="true"
              />
              <span>
                Khi phê duyệt yêu cầu, sinh viên sẽ tự động được thêm vào danh
                sách Lớp SV liên kết và Accept List hệ thống. Nếu MSSV đã tồn
                tại với email khác, hệ thống sẽ mở bảng đối chiếu hồ sơ cũ.
              </span>
            </div>

            {/* Horizontal Scrollable Status Filter Tabs */}
            <div
              className="flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
              role="tablist"
              aria-label="Lọc trạng thái yêu cầu vào lớp"
            >
              {(
                [
                  ['pending', `Chờ duyệt (${pendingCount})`],
                  ['approved', 'Đã duyệt'],
                  ['rejected', 'Đã từ chối'],
                  ['all', 'Tất cả'],
                ] as const
              ).map(([val, label]) => {
                const active = statusFilter === val;
                return (
                  <button
                    key={val}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(val)}
                    className={`min-h-[44px] shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold tabular-nums transition-colors duration-100 whitespace-nowrap sm:min-h-[40px] ${
                      active
                        ? 'bg-[#00443E] text-white'
                        : 'border border-[#BEC9C6]/80 bg-white text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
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
              <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
                {filteredRequests.map((req) => {
                  const isPending = req.status === 'pending';
                  const isBusy = busyId === req.id;
                  const selectedClass =
                    classSelections[req.id] ?? req.requestedClassId;
                  const requestedClassObj = classMap.get(req.requestedClassId);
                  const requestedClassLabel = requestedClassObj
                    ? `${requestedClassObj.code}${requestedClassObj.name ? ` · ${requestedClassObj.name}` : ''}`
                    : req.requestedClassId;

                  return (
                    <article
                      key={req.id}
                      className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h2 className="truncate font-display text-base font-bold leading-snug text-[#191C1C]">
                              {req.displayName}
                            </h2>
                            <p className="mt-0.5 break-all font-mono text-xs text-[#3F4947]">
                              {req.email}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                              req.status === 'approved'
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

                        <dl className="mt-3 grid min-w-0 grid-cols-2 gap-2 rounded-lg bg-[#F8FAF8] p-2.5">
                          <div className="min-w-0">
                            <dt className="text-[11px] font-medium text-[#3F4947]">
                              MSSV
                            </dt>
                            <dd className="mt-0.5 truncate font-mono text-xs font-bold tabular-nums text-[#191C1C]">
                              {req.studentCode ?? 'Chưa cung cấp'}
                            </dd>
                          </div>
                          <div className="min-w-0">
                            <dt className="text-[11px] font-medium text-[#3F4947]">
                              Lớp yêu cầu
                            </dt>
                            <dd
                              className="mt-0.5 truncate font-mono text-xs font-bold text-[#00443E]"
                              title={requestedClassLabel}
                            >
                              {requestedClassObj?.code ?? req.requestedClassId}
                            </dd>
                          </div>
                        </dl>

                        <p className="mt-2.5 text-[11px] text-[#3F4947] tabular-nums">
                          <span>Gửi lúc {formatDateTimeVi(req.createdAt)}</span>
                          {req.reviewedAt ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>
                                Xử lý lúc {formatDateTimeVi(req.reviewedAt)}
                              </span>
                            </>
                          ) : null}
                          {req.reviewedBy ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Bởi {req.reviewedBy}</span>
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
                        <div className="mt-3.5 space-y-2.5 border-t border-[#ECEEED] pt-3.5">
                          <div>
                            <label
                              htmlFor={`assign-class-${req.id}`}
                              className="mb-1 block text-[11px] font-semibold text-[#3F4947]"
                            >
                              Gán vào Lớp SV khi duyệt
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
                              className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base font-medium text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-xs"
                            >
                              {classes.map((cls) => (
                                <option key={cls.id} value={cls.id}>
                                  {cls.code} · {cls.name}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApprove(req)}
                              aria-label={`Phê duyệt ${req.email}`}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] active:bg-[#0B5D56] disabled:opacity-50 whitespace-nowrap"
                            >
                              <Check
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{isBusy ? 'Đang xử lý…' : 'Phê duyệt'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReject(req)}
                              aria-label={`Từ chối ${req.email}`}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/60 bg-white px-4 text-xs font-semibold text-[#A30E0E] transition-colors duration-100 hover:bg-[#FFDAD6]/45 active:bg-[#FFDAD6]/60 disabled:opacity-50 whitespace-nowrap"
                            >
                              <X
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Từ chối</span>
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-start gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#3F4947]">
              <RefreshCcw
                className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
                aria-hidden="true"
              />
              <span>
                Khi phê duyệt yêu cầu sửa thông tin, họ tên, MSSV và lớp sinh
                hoạt sẽ được đồng bộ trên tài khoản sinh viên, Accept List và
                danh sách Lớp SV.
              </span>
            </div>

            <div
              className="flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
              role="tablist"
              aria-label="Lọc trạng thái yêu cầu sửa thông tin"
            >
              {(
                [
                  ['pending', `Chờ duyệt (${pendingProfileCount})`],
                  ['approved', 'Đã duyệt'],
                  ['rejected', 'Đã từ chối'],
                  ['all', 'Tất cả'],
                ] as const
              ).map(([val, label]) => {
                const active = profileStatusFilter === val;
                return (
                  <button
                    key={val}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setProfileStatusFilter(val)}
                    className={`min-h-[44px] shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold tabular-nums transition-colors duration-100 whitespace-nowrap sm:min-h-[40px] ${
                      active
                        ? 'bg-[#00443E] text-white'
                        : 'border border-[#BEC9C6]/80 bg-white text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {loading ? (
              <LoadingState label="Đang tải yêu cầu sửa thông tin…" />
            ) : filteredProfileRequests.length === 0 ? (
              <EmptyState
                title="Không có yêu cầu sửa thông tin nào"
                description={
                  profileStatusFilter === 'pending'
                    ? 'Hiện chưa có sinh viên nào gửi yêu cầu chỉnh sửa họ tên, MSSV hoặc lớp.'
                    : 'Không tìm thấy yêu cầu phù hợp với trạng thái đã chọn.'
                }
              />
            ) : (
              <div className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
                {filteredProfileRequests.map((req) => {
                  const isPending = req.status === 'pending';
                  const isBusy = busyId === req.id;

                  const diffs: Array<{
                    label: string;
                    oldVal: string;
                    newVal: string;
                    mono?: boolean;
                  }> = [];

                  if (
                    req.requestedFullName &&
                    req.requestedFullName !== req.currentFullName
                  ) {
                    diffs.push({
                      label: 'Họ và tên',
                      oldVal: req.currentFullName || 'Chưa có',
                      newVal: req.requestedFullName,
                    });
                  }
                  if (
                    req.requestedStudentCode &&
                    req.requestedStudentCode !== (req.currentStudentCode ?? '')
                  ) {
                    diffs.push({
                      label: 'Mã sinh viên',
                      oldVal: req.currentStudentCode || 'Chưa có',
                      newVal: req.requestedStudentCode,
                      mono: true,
                    });
                  }
                  if (
                    req.requestedClassId &&
                    req.requestedClassId !== (req.currentClassId ?? '')
                  ) {
                    diffs.push({
                      label: 'Lớp sinh hoạt',
                      oldVal:
                        req.currentClassCode ??
                        req.currentClassName ??
                        'Chưa gán lớp',
                      newVal:
                        req.requestedClassCode ??
                        req.requestedClassName ??
                        req.requestedClassId,
                      mono: true,
                    });
                  }

                  return (
                    <article
                      key={req.id}
                      data-testid={`profile-change-card-${req.id}`}
                      className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <h2 className="truncate font-display text-base font-bold leading-snug text-[#191C1C]">
                              {req.currentFullName}
                            </h2>
                            <p className="mt-0.5 break-all font-mono text-xs text-[#3F4947]">
                              {req.userEmail}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                              req.status === 'approved'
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

                        {/* Field Diffs: Old -> New */}
                        <div className="mt-3 space-y-2 rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] p-3">
                          {diffs.map((item) => (
                            <div
                              key={item.label}
                              className="min-w-0 space-y-1 text-xs"
                            >
                              <p className="text-[11px] font-semibold text-[#3F4947]">
                                {item.label}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`rounded bg-[#ECEEED] px-2 py-0.5 text-[#3F4947] line-through ${
                                    item.mono ? 'font-mono tabular-nums' : ''
                                  }`}
                                >
                                  {item.oldVal}
                                </span>
                                <ArrowRight
                                  className="h-3.5 w-3.5 shrink-0 text-[#00443E]"
                                  aria-hidden="true"
                                />
                                <span
                                  className={`rounded bg-[#CAE5E0] px-2 py-0.5 font-semibold text-[#00443E] ${
                                    item.mono ? 'font-mono tabular-nums' : ''
                                  }`}
                                >
                                  {item.newVal}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        {req.reason ? (
                          <p className="mt-2.5 rounded-lg bg-[#F2F4F2] px-3 py-2 text-xs text-[#191C1C]">
                            <span className="font-semibold text-[#3F4947]">
                              Lý do SV:
                            </span>{' '}
                            {req.reason}
                          </p>
                        ) : null}

                        <p className="mt-2.5 text-[11px] text-[#3F4947] tabular-nums">
                          <span>Gửi lúc {formatDateTimeVi(req.createdAt)}</span>
                          {req.reviewedAt ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>
                                Xử lý lúc {formatDateTimeVi(req.reviewedAt)}
                              </span>
                            </>
                          ) : null}
                          {req.reviewedByEmail ? (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>Bởi {req.reviewedByEmail}</span>
                            </>
                          ) : null}
                        </p>

                        {!isPending && req.reviewNote ? (
                          <p className="mt-2 rounded-lg border border-[#BEC9C6]/65 bg-white px-3 py-2 text-xs text-[#3F4947]">
                            <span className="font-semibold text-[#191C1C]">
                              Phản hồi duyệt:
                            </span>{' '}
                            {req.reviewNote}
                          </p>
                        ) : null}
                      </div>

                      {isPending ? (
                        <div className="mt-3.5 space-y-2.5 border-t border-[#ECEEED] pt-3.5">
                          <div>
                            <label
                              htmlFor={`profile-review-note-${req.id}`}
                              className="mb-1 block text-[11px] font-semibold text-[#3F4947]"
                            >
                              Ghi chú phản hồi (tùy chọn)
                            </label>
                            <input
                              id={`profile-review-note-${req.id}`}
                              type="text"
                              maxLength={300}
                              disabled={isBusy}
                              value={reviewNotes[req.id] ?? ''}
                              onChange={(e) =>
                                setReviewNotes((prev) => ({
                                  ...prev,
                                  [req.id]: e.target.value,
                                }))
                              }
                              placeholder="Nhập lý do duyệt hoặc từ chối..."
                              className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] placeholder:text-[#6F7977] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-xs"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApproveProfileChange(req)}
                              aria-label={`Phê duyệt sửa thông tin ${req.userEmail}`}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] active:bg-[#0B5D56] disabled:opacity-50 whitespace-nowrap"
                            >
                              <Check
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>{isBusy ? 'Đang xử lý…' : 'Phê duyệt'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRejectProfileChange(req)}
                              aria-label={`Từ chối sửa thông tin ${req.userEmail}`}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/60 bg-white px-4 text-xs font-semibold text-[#A30E0E] transition-colors duration-100 hover:bg-[#FFDAD6]/45 active:bg-[#FFDAD6]/60 disabled:opacity-50 whitespace-nowrap"
                            >
                              <X
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Từ chối</span>
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <StudentCodeConflictModal
        open={Boolean(conflictModal)}
        details={conflictModal?.details ?? null}
        targetClassLabel={
          conflictModal
            ? (classMap.get(conflictModal.assignedClassId)?.code ??
              conflictModal.assignedClassId)
            : ''
        }
        busy={replacingConflict}
        error={conflictError}
        onCancel={() => {
          if (!replacingConflict) {
            setConflictModal(null);
            setConflictError(null);
          }
        }}
        onConfirmReplace={() => void handleConfirmReplaceConflict()}
      />
    </AppShell>
  );
}

