import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  ListPlus,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppServices } from '../../app/providers';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { ModalDialog } from '../../components/common/ModalDialog';
import { PaginationControls } from '../../components/common/PaginationBar';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AccessStatus,
  AllowlistEntry,
  DemoClass,
} from '../../types/domain';
import { parseBulkEmails } from '../../utils/email';
import { formatDateTimeVi, getAccessStatusLabel } from '../../utils/format';
import { paginateItems } from '../../utils/pagination';

const MAX_BULK_ALLOWLIST_EMAILS = 500;
const ALLOWLIST_PAGE_SIZE = 20;

export function AllowlistPage() {
  const { user, dataService } = useAppServices();
  const [entries, setEntries] = useState<AllowlistEntry[]>([]);
  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AccessStatus>('all');
  const [page, setPage] = useState(1);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Single Add / Edit Modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AllowlistEntry | null>(null);
  const [formEmail, setFormEmail] = useState('');
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formStatus, setFormStatus] = useState<AccessStatus>('active');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

  // Bulk Add Modal state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRawText, setBulkRawText] = useState('');
  const [bulkClassId, setBulkClassId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Delete confirmation state
  const [deleteTarget, setDeleteTarget] = useState<AllowlistEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [allowlist, classList] = await Promise.all([
        dataService.listAllowlist(),
        dataService.listClasses(),
      ]);
      setEntries(allowlist);
      setClasses(classList);
      setBulkClassId((prev) => prev || classList[0]?.id || '');
      setFormClassId((prev) => prev || classList[0]?.id || '');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tải danh sách Accept List.'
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

  const filteredEntries = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (classFilter !== 'all' && entry.classId !== classFilter) return false;
      if (statusFilter !== 'all' && entry.status !== statusFilter) return false;
      if (!query) return true;
      return (
        entry.email.toLowerCase().includes(query) ||
        entry.displayName.toLowerCase().includes(query) ||
        (entry.studentCode ?? '').toLowerCase().includes(query)
      );
    });
  }, [entries, searchQuery, classFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, classFilter, statusFilter]);

  const pagedAllowlist = useMemo(
    () => paginateItems(filteredEntries, page, ALLOWLIST_PAGE_SIZE),
    [filteredEntries, page],
  );

  const bulkPreview = useMemo(
    () =>
      parseBulkEmails(
        bulkRawText,
        entries.filter((entry) => !bulkClassId || entry.classId === bulkClassId),
      ),
    [bulkRawText, entries, bulkClassId]
  );

  const openAddModal = () => {
    setEditingEntry(null);
    setFormEmail('');
    setFormName('');
    setFormCode('');
    setFormClassId(classes[0]?.id ?? '');
    setFormStatus('active');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (entry: AllowlistEntry) => {
    setEditingEntry(entry);
    setFormEmail(entry.email);
    setFormName(entry.displayName);
    setFormCode(entry.studentCode ?? '');
    setFormClassId(entry.classId);
    setFormStatus(entry.status);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formEmail.trim()) {
      setFormError('Vui lòng nhập email.');
      return;
    }
    if (!formName.trim()) {
      setFormError('Vui lòng nhập họ tên.');
      return;
    }

    try {
      setSavingForm(true);
      if (editingEntry) {
        await dataService.updateAllowlist(editingEntry.id, {
          email: formEmail,
          displayName: formName,
          studentCode: formCode,
          classId: formClassId,
          status: formStatus,
        });
        setFeedback(`Đã cập nhật thông tin cho ${formEmail.trim().toLowerCase()}.`);
      } else {
        await dataService.addAllowlist({
          email: formEmail,
          displayName: formName,
          studentCode: formCode || undefined,
          classId: formClassId,
          role: 'student',
          status: formStatus,
        });
        setFeedback(`Đã thêm ${formEmail.trim().toLowerCase()} vào Accept List.`);
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể lưu bản ghi.'
      );
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleBlock = async (entry: AllowlistEntry) => {
    setFeedback(null);
    setError(null);
    const nextStatus: AccessStatus =
      entry.status === 'active' ? 'blocked' : 'active';
    try {
      await dataService.updateAllowlist(entry.id, { status: nextStatus });
      setFeedback(
        nextStatus === 'blocked'
          ? `Đã khóa quyền truy cập tài khoản ${entry.email}.`
          : entry.status === 'pending'
            ? `Đã duyệt tài khoản ${entry.email}.`
            : `Đã kích hoạt lại tài khoản ${entry.email}.`
      );
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể thay đổi trạng thái tài khoản.'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await dataService.removeAllowlist(deleteTarget.id);
      setFeedback(`Đã xóa ${deleteTarget.email} khỏi Accept List.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể xóa tài khoản.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const bulkExceedsLimit =
    bulkPreview.validEmails.length > MAX_BULK_ALLOWLIST_EMAILS;

  const handleConfirmBulkAdd = async () => {
    if (
      bulkPreview.validEmails.length === 0 ||
      bulkExceedsLimit ||
      !bulkClassId
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      const result = await dataService.bulkAddAllowlist(
        bulkPreview.validEmails,
        bulkClassId
      );
      setFeedback(
        `Đã thêm ${result.added.length} email hợp lệ vào lớp ${classMap.get(bulkClassId)?.code ?? bulkClassId
        }.`
      );
      setBulkRawText('');
      setBulkOpen(false);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể thêm danh sách email.'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const activeFilterCount =
    (classFilter !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);

  return (
    <AppShell
      pageTitle="Accept List"
      mobileBackTo={user?.role === 'owner' ? '/owner' : '/teacher'}
      mobileBackLabel={user?.role === 'owner' ? 'Hệ thống' : 'Bảng điều khiển'}
      compactMainPadding
    >
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#191C1C] sm:text-2xl">
              Quản lý Accept List
            </h1>
            <p className="mt-1 hidden text-sm text-[#3F4947] sm:block">
              Email được chuẩn hóa (trim + lowercase) trước khi kiểm tra trùng
              lặp. Hỗ trợ Gmail và Google Workspace.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:flex-nowrap">
            <button
              type="button"
              onClick={() => {
                setBulkRawText('');
                setBulkOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-xs font-medium text-[#191C1C] hover:bg-[#F8FAF8] whitespace-nowrap sm:gap-2 sm:px-4 sm:text-sm"
            >
              <ListPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Thêm nhiều email
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] whitespace-nowrap sm:gap-2 sm:px-4 sm:text-sm"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              Thêm email
            </button>
          </div>
        </div>

        {feedback ? (
          <div
            className="flex items-center gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-sm text-[#00443E]"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{feedback}</span>
          </div>
        ) : null}

        {error ? <ErrorState message={error} /> : null}

        {/* Search & Filter Controls — Compact 1-row on mobile with collapsible filter panel */}
        <div className="rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2 lg:flex-1 lg:max-w-sm">
              <div className="relative min-w-0 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                  aria-hidden="true"
                />
                <label htmlFor="allowlist-search" className="sr-only">
                  Tìm theo email, họ tên hoặc mã sinh viên
                </label>
                <input
                  id="allowlist-search"
                  name="search"
                  type="search"
                  spellCheck={false}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm email, họ tên, mã sinh viên…"
                  className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pl-9 pr-3 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
                />
              </div>

              <button
                type="button"
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                aria-expanded={mobileFiltersOpen}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap sm:hidden ${
                  mobileFiltersOpen || activeFilterCount > 0
                    ? 'border-[#00443E] bg-[#CAE5E0] text-[#00443E]'
                    : 'border-[#BEC9C6] bg-white text-[#191C1C] hover:bg-[#F8FAF8]'
                }`}
              >
                <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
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
                mobileFiltersOpen ? 'flex' : 'hidden'
              } flex-col gap-2.5 sm:flex sm:flex-row sm:flex-wrap sm:items-center`}
            >
              <label htmlFor="allowlist-class-filter" className="sr-only">
                Lọc theo lớp
              </label>
              <select
                id="allowlist-class-filter"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:w-auto sm:text-sm"
              >
                <option value="all">Tất cả lớp</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.code} · {cls.name}
                  </option>
                ))}
              </select>

              <div
                className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-lg bg-[#F2F4F2] p-1 sm:w-auto"
                role="group"
                aria-label="Lọc theo trạng thái tài khoản"
              >
                {(
                  [
                    ['all', 'Tất cả'],
                    ['active', 'Hoạt động'],
                    ['pending', 'Chờ duyệt'],
                    ['blocked', 'Bị khóa'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setStatusFilter(val)}
                    className={`min-h-[44px] shrink-0 snap-start rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] ${statusFilter === val
                        ? 'bg-[#00443E] text-white shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                      }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh sách Accept List…" />
        ) : filteredEntries.length === 0 ? (
          <EmptyState
            title="Không có tài khoản nào khớp bộ lọc"
            description="Thử xóa từ khóa tìm kiếm hoặc thêm email sinh viên mới vào danh sách."
          />
        ) : (
          <>
          <div className="overflow-hidden rounded-xl border border-[#BEC9C6]/70 bg-white">
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#BEC9C6]/60 bg-[#F8FAF8] text-xs font-semibold text-[#3F4947]">
                    <th className="px-5 py-3">Tài khoản</th>
                    <th className="px-4 py-3">Lớp / Mã SV</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Duyệt lúc</th>
                    <th className="px-5 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEED]">
                  {pagedAllowlist.items.map((entry) => {
                    const isSelf = entry.email === user?.email;
                    const cls = classMap.get(entry.classId);
                    return (
                      <tr
                        key={entry.id}
                        className="transition-colors hover:bg-[#F8FAF8]/60"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-[#191C1C]">
                            {entry.displayName}
                          </p>
                          <p className="font-mono text-xs text-[#3F4947]">
                            {entry.email}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#191C1C]">
                          <p className="font-medium">
                            {cls?.code ?? entry.classId}
                          </p>
                          <p className="font-mono text-[#3F4947]">
                            {entry.studentCode ?? '—'}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#3F4947]">
                          {entry.role === 'owner'
                            ? 'Owner'
                            : entry.role === 'teacher'
                              ? 'Giảng viên'
                              : 'Sinh viên'}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 ${entry.status === 'active'
                                ? 'bg-[#CAE5E0] text-[#00443E]'
                                : entry.status === 'pending'
                                  ? 'bg-[#FFF3EE] text-[#602E19]'
                                  : 'bg-[#FFDAD6] text-[#93000A]'
                              }`}
                          >
                            {getAccessStatusLabel(entry.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#3F4947] tabular-nums">
                          <p>{formatDateTimeVi(entry.approvedAt)}</p>
                          {entry.approvedBy ? (
                            <p className="truncate max-w-[160px] text-[11px]">
                              {entry.approvedBy}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(entry)}
                              aria-label={`Sửa ${entry.email}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#3F4947] hover:bg-[#ECEEED] hover:text-[#191C1C]"
                            >
                              <Pencil className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => void handleToggleBlock(entry)}
                              aria-label={
                                entry.status === 'active'
                                  ? `Khóa ${entry.email}`
                                  : entry.status === 'pending'
                                    ? `Duyệt ${entry.email}`
                                    : `Kích hoạt lại ${entry.email}`
                              }
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#3F4947] hover:bg-[#ECEEED] hover:text-[#191C1C] disabled:opacity-30"
                            >
                              {entry.status === 'active' ? (
                                <Lock className="h-4 w-4 text-[#602E19]" aria-hidden="true" />
                              ) : (
                                <LockOpen className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => setDeleteTarget(entry)}
                              aria-label={`Xóa ${entry.email}`}
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#3F4947] hover:bg-[#FFDAD6] hover:text-[#A30E0E] disabled:opacity-30"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List — Clean 3-Line Cards */}
            <div className="divide-y divide-[#ECEEED] md:hidden">
              {pagedAllowlist.items.map((entry) => {
                const isSelf = entry.email === user?.email;
                const cls = classMap.get(entry.classId);
                return (
                  <div key={entry.id} className="p-3.5 space-y-2">
                    {/* Line 1: Name/Email + Colored Status Badge */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[#191C1C]">
                          {entry.displayName}
                        </p>
                        <p className="truncate font-mono text-xs text-[#3F4947]">
                          {entry.email}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                          entry.status === 'active'
                            ? 'bg-[#CAE5E0] text-[#00443E]'
                            : entry.status === 'pending'
                              ? 'bg-[#FFF3EE] text-[#602E19]'
                              : 'bg-[#FFDAD6] text-[#93000A]'
                        }`}
                      >
                        {getAccessStatusLabel(entry.status)}
                      </span>
                    </div>

                    {/* Line 2: Class · Student Code · Role · Approved Date */}
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-[#3F4947]">
                      <span className="font-medium text-[#191C1C]">
                        {cls?.code ?? entry.classId}
                        {entry.studentCode ? (
                          <>
                            {' · '}
                            <span className="font-mono text-[#3F4947] tabular-nums">
                              {entry.studentCode}
                            </span>
                          </>
                        ) : null}
                        {' · '}
                        <span className="text-[#3F4947]">
                          {entry.role === 'owner'
                            ? 'Owner'
                            : entry.role === 'teacher'
                              ? 'Giảng viên'
                              : 'Sinh viên'}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#3F4947]">
                        {formatDateTimeVi(entry.approvedAt)}
                      </span>
                    </div>

                    {/* Line 3: Compact 44px Action Buttons */}
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(entry)}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3.5 text-xs font-semibold text-[#191C1C] hover:bg-[#F8FAF8]"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[#3F4947]" aria-hidden="true" />
                        Sửa
                      </button>
                      {!isSelf ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleToggleBlock(entry)}
                            className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border bg-white px-3.5 text-xs font-semibold ${
                              entry.status === 'active'
                                ? 'border-[#602E19]/40 text-[#602E19] hover:bg-[#FFF3EE]'
                                : 'border-[#00443E]/40 text-[#00443E] hover:bg-[#CAE5E0]'
                            }`}
                          >
                            {entry.status === 'active' ? (
                              <>
                                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                                Khóa
                              </>
                            ) : (
                              <>
                                <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                {entry.status === 'pending' ? 'Duyệt' : 'Kích hoạt lại'}
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(entry)}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/60 bg-white px-3.5 text-xs font-semibold text-[#A30E0E] hover:bg-[#FFDAD6]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Xóa
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {pagedAllowlist.totalPages > 1 ? (
            <PaginationControls
              page={pagedAllowlist.page}
              totalPages={pagedAllowlist.totalPages}
              totalItems={pagedAllowlist.totalItems}
              startIndex={pagedAllowlist.startIndex}
              endIndex={pagedAllowlist.endIndex}
              onPageChange={setPage}
              itemLabel="tài khoản"
            />
          ) : null}
        </>
        )}
      </div>

      {/* Add / Edit Modal */}
      <ModalDialog
        open={formOpen}
        title={editingEntry ? 'Chỉnh sửa tài khoản' : 'Thêm email vào Accept List'}
        onClose={() => setFormOpen(false)}
        busy={savingForm}
        maxWidthClass="max-w-md"
        closeLabel="Đóng biểu mẫu"
      >
        <form
          onSubmit={(e) => void handleSaveForm(e)}
          className="space-y-3.5"
          noValidate
        >
          <div>
            <label
              htmlFor="al-email"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Email Google / Google Workspace *
            </label>
            <input
              id="al-email"
              name="email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              required
              value={formEmail}
              onChange={(e) => setFormEmail(e.target.value)}
              placeholder="sinhvien@campus.edu.vn"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="al-name"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Họ và tên *
            </label>
            <input
              id="al-name"
              name="displayName"
              type="text"
              autoComplete="name"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Nhập họ và tên đầy đủ"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="al-class"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Lớp
              </label>
              <select
                id="al-class"
                name="classId"
                value={formClassId}
                onChange={(e) => setFormClassId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
              >
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.code} · {cls.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="al-code"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Mã sinh viên
              </label>
              <input
                id="al-code"
                name="studentCode"
                type="text"
                spellCheck={false}
                value={formCode}
                onChange={(e) => setFormCode(e.target.value)}
                placeholder="YK24088"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="al-status"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Trạng thái truy cập
            </label>
            <select
              id="al-status"
              name="status"
              value={formStatus}
              onChange={(e) => setFormStatus(e.target.value as AccessStatus)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
            >
              <option value="active">Đang hoạt động (active)</option>
              <option value="pending">Chờ duyệt (pending)</option>
              <option value="blocked">Bị khóa (blocked)</option>
            </select>
          </div>

          {formError ? (
            <div
              className="flex items-start gap-2 rounded-lg border border-[#A30E0E] bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-4 text-sm font-medium text-[#191C1C] sm:w-auto"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingForm}
              className="min-h-[44px] w-full rounded-lg bg-[#00443E] px-4 text-sm font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:w-auto"
            >
              {savingForm ? 'Đang lưu…' : 'Lưu thông tin'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk Add Modal */}
      <ModalDialog
        open={bulkOpen}
        title="Thêm nhiều email cùng lúc (Bulk Add)"
        onClose={() => setBulkOpen(false)}
        busy={bulkBusy}
        maxWidthClass="max-w-lg"
        closeLabel="Đóng hộp thoại thêm nhiều email"
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="bulk-class"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Gán vào lớp
            </label>
            <select
              id="bulk-class"
              value={bulkClassId}
              onChange={(e) => setBulkClassId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.code} · {cls.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="bulk-emails-textarea"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Danh sách email (mỗi dòng một email)
            </label>
            <textarea
              id="bulk-emails-textarea"
              rows={6}
              value={bulkRawText}
              onChange={(e) => setBulkRawText(e.target.value)}
              placeholder={
                'sv10@campus.edu.vn\nsv11@gmail.com\nSV12@Example.test'
              }
              className="mt-1 w-full rounded-lg border border-[#BEC9C6] p-3 font-mono text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-xs"
            />
          </div>

          {/* Validation & Duplicate Preview */}
          <div className="rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-3.5 text-xs tabular-nums">
            <p className="font-semibold text-[#191C1C]">
              Kết quả kiểm tra trước khi thêm:
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              <div>
                <p className="text-[#3F4947]">Hợp lệ sẽ thêm</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#00443E]">
                  {bulkPreview.validEmails.length}
                </p>
              </div>
              <div>
                <p className="text-[#3F4947]">Trùng lặp bỏ qua</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#602E19]">
                  {bulkPreview.duplicateInInput.length +
                    bulkPreview.duplicateInAllowlist.length}
                </p>
              </div>
              <div>
                <p className="text-[#3F4947]">Không hợp lệ</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-[#A30E0E]">
                  {bulkPreview.invalidLines.length}
                </p>
              </div>
            </div>

            {bulkPreview.invalidLines.length > 0 ? (
              <p className="mt-2 text-[#A30E0E]">
                Dòng sai định dạng: {bulkPreview.invalidLines.join(', ')}
              </p>
            ) : null}
            {bulkPreview.duplicateInAllowlist.length > 0 ? (
              <p className="mt-1 text-[#602E19]">
                Đã có trong Accept List:{' '}
                {bulkPreview.duplicateInAllowlist.join(', ')}
              </p>
            ) : null}
            {bulkExceedsLimit ? (
              <p className="mt-2 font-medium text-[#A30E0E]" role="alert">
                Mỗi lần thêm tối đa {MAX_BULK_ALLOWLIST_EMAILS} email (hiện có{' '}
                {bulkPreview.validEmails.length} email hợp lệ). Vui lòng chia nhỏ
                danh sách trước khi gửi.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setBulkOpen(false)}
              className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-4 text-sm font-medium text-[#191C1C] sm:w-auto"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={
                bulkPreview.validEmails.length === 0 ||
                bulkExceedsLimit ||
                bulkBusy
              }
              onClick={() => void handleConfirmBulkAdd()}
              className="min-h-[44px] w-full rounded-lg bg-[#00443E] px-4 text-sm font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:w-auto"
            >
              {bulkBusy
                ? 'Đang thêm…'
                : `Xác nhận thêm (${bulkPreview.validEmails.length} email)`}
            </button>
          </div>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Xóa tài khoản khỏi Accept List?"
        description={
          deleteTarget
            ? `Email ${deleteTarget.email} sẽ bị gỡ khỏi danh sách được phép truy cập. Người dùng sẽ không còn quyền vào khu vực học tập.`
            : ''
        }
        confirmLabel="Xác nhận xóa"
        tone="danger"
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </AppShell>
  );
}
