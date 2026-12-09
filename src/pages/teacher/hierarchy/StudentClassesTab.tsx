import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronRight,
  ClipboardPaste,
  FileUp,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { ModalDialog } from '../../../components/common/ModalDialog';
import { PaginationControls } from '../../../components/common/PaginationBar';
import { paginateItems } from '../../../utils/pagination';
import {
  matchesVietnameseSearch,
  sortByCodeAbc,
  sortStudentClassesAbc,
  sortStudentsAbc,
} from '../../../utils/setupSort';
import type {
  RosterImportInitialStatus,
  StudentClass,
  StudentClassMember,
  StudentMemberStatus,
} from '../../../types/domain';
import {
  normalizeStudentClassCode,
  validateAndParseStudentMemberLines,
  validateAndParseStudentRoster4Col,
} from '../../../utils/lessonParser';

const SAMPLE_ROSTER_UMS_TSV = [
  'ĐD 19A\t241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn',
  'ĐD 19A\t241010003\tPhạm Phong\tChương\t241010003@huemed-univ.edu.vn',
].join('\n');

const SAMPLE_ROSTER_CSV_FULLNAME = [
  'Lớp SV, Họ Tên, Mã SV, email',
  'ĐD 19A, Nguyễn Văn An, 241010005, nguyenvanan.dd19a@gmail.com',
  'ĐD 19A, "Trần Thị, Bình", 241010006, tranthibinh.dd19a@gmail.com',
].join('\n');

type MemberStatusFilter = 'all' | StudentMemberStatus;
type AddMemberModalTab = 'single' | 'paste';

export function StudentClassesTab() {
  const { user, isDemoMode, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';
  const canManageRoster = isOwner || isDemoMode;

  const [classes, setClasses] = useState<StudentClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const [members, setMembers] = useState<StudentClassMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [membersLoading, setMembersLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncedToAllowlist, setSyncedToAllowlist] = useState(false);

  // Search & filter state
  const [classSearch, setClassSearch] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] =
    useState<MemberStatusFilter>('all');

  // Modals (Progressive disclosure)
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [addMemberModalOpen, setAddMemberModalOpen] = useState(false);
  const [addMemberTab, setAddMemberTab] = useState<AddMemberModalTab>('single');

  // Bulk 4-column CSV / Paste import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [initialStatus, setInitialStatus] =
    useState<RosterImportInitialStatus>('pending');
  const [importingCsv, setImportingCsv] = useState(false);

  // Create / Edit Lớp SV state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [clsCode, setClsCode] = useState('');
  const [clsName, setClsName] = useState('');
  const [clsSize, setClsSize] = useState('32');
  const [savingClass, setSavingClass] = useState(false);
  const [classFormError, setClassFormError] = useState<string | null>(null);

  // Add 1 member state
  const [mCode, setMCode] = useState('');
  const [mName, setMName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Quick paste for selected class
  const [bulkText, setBulkText] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  // Accept-all state
  const [acceptingAll, setAcceptingAll] = useState(false);

  // Confirm delete & pagination state
  const [pendingDeleteClass, setPendingDeleteClass] =
    useState<StudentClass | null>(null);
  const [pendingDeleteMember, setPendingDeleteMember] =
    useState<StudentClassMember | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [memberPage, setMemberPage] = useState(1);
  const memberPageSize = 20;

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = sortStudentClassesAbc(await dataService.listStudentClasses());
      setClasses(list);
      setSelectedClassId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ''),
      );
      return list;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách Lớp SV.',
      );
      return [];
    } finally {
      setLoading(false);
    }
  }, [dataService]);

  const loadMembers = useCallback(
    async (classId: string) => {
      if (!classId) {
        setMembers([]);
        return;
      }
      setMembersLoading(true);
      try {
        const list = sortStudentsAbc(
          await dataService.listStudentClassMembers(classId),
        );
        setMembers(list);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách sinh viên.',
        );
      } finally {
        setMembersLoading(false);
      }
    },
    [dataService],
  );

  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  useEffect(() => {
    if (selectedClassId) {
      void loadMembers(selectedClassId);
    } else {
      setMembers([]);
    }
  }, [selectedClassId, loadMembers]);

  const sortedClasses = useMemo(() => sortStudentClassesAbc(classes), [classes]);

  const filteredClasses = useMemo(
    () =>
      sortedClasses.filter((sc) =>
        matchesVietnameseSearch([sc.code, sc.name], classSearch),
      ),
    [sortedClasses, classSearch],
  );

  const sortedMembers = useMemo(() => sortStudentsAbc(members), [members]);

  const filteredMembers = useMemo(
    () =>
      sortedMembers.filter((m) => {
        if (memberStatusFilter !== 'all' && m.status !== memberStatusFilter) {
          return false;
        }
        return matchesVietnameseSearch(
          [m.fullName, m.firstName, m.lastName, m.studentCode, m.email],
          memberSearch,
        );
      }),
    [sortedMembers, memberSearch, memberStatusFilter],
  );

  const existingClassCodeSet = useMemo(
    () => new Set(sortedClasses.map((c) => normalizeStudentClassCode(c.code))),
    [sortedClasses],
  );

  const rosterPreview = useMemo(() => {
    if (!csvText.trim()) return null;
    return validateAndParseStudentRoster4Col(csvText);
  }, [csvText]);

  const rosterClassStats = useMemo(() => {
    if (!rosterPreview) return [];
    const counts = new Map<string, number>();
    for (const row of rosterPreview.rows) {
      counts.set(row.classCode, (counts.get(row.classCode) ?? 0) + 1);
    }
    return sortByCodeAbc(
      Array.from(counts.entries()).map(([code, count]) => ({
        code,
        count,
        isNew: !existingClassCodeSet.has(code),
      })),
    );
  }, [rosterPreview, existingClassCodeSet]);

  const bulkPreview = bulkText.trim()
    ? validateAndParseStudentMemberLines(bulkText)
    : null;

  const pendingCount = useMemo(
    () => sortedMembers.filter((m) => m.status === 'pending').length,
    [sortedMembers],
  );

  const openCreateClassModal = () => {
    setEditingId(null);
    setClsCode('');
    setClsName('');
    setClsSize('32');
    setClassFormError(null);
    setClassModalOpen(true);
  };

  const openEditClassModal = (sc: StudentClass) => {
    setEditingId(sc.id);
    setClsCode(sc.code);
    setClsName(sc.name);
    setClsSize(String(sc.declaredSize));
    setClassFormError(null);
    setClassModalOpen(true);
  };

  const handleSelectClass = (classId: string) => {
    setSelectedClassId(classId);
    setMemberSearch('');
    setMemberStatusFilter('all');
    setMobileView('detail');
  };

  const handleSelectCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(content);
    };
    reader.onerror = () => {
      setError('Không thể đọc tệp CSV/TSV. Vui lòng kiểm tra mã hóa UTF-8.');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleImportRoster4Col = async () => {
    if (
      !rosterPreview ||
      rosterPreview.rows.length === 0 ||
      rosterPreview.errors.length > 0
    ) {
      return;
    }
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    try {
      setImportingCsv(true);
      const res = await dataService.bulkImportStudentRosterCsv({
        rawText: csvText,
        initialStatus,
      });
      setCsvText('');
      setCsvFileName(null);
      setImportModalOpen(false);
      await loadClasses();
      const targetClassId = res.classSummaries[0]?.studentClassId;
      if (targetClassId) {
        setSelectedClassId(targetClassId);
        setMobileView('detail');
        await loadMembers(targetClassId);
      }
      const createdInfo =
        res.createdClasses.length > 0
          ? ` Tự động tạo ${res.createdClasses.length} Lớp SV mới (${res.createdClasses.map((c) => c.code).join(', ')}).`
          : '';
      const statusText =
        res.initialStatus === 'pending' ? 'Chờ duyệt' : 'Hoạt động';
      setNotice(
        `Đã import ${res.addedCount} sinh viên (${statusText}) và đồng bộ sang Accept List.${createdInfo}${
          res.skippedDuplicates.length > 0
            ? ` Bỏ qua ${res.skippedDuplicates.length} dòng trùng.`
            : ''
        }`,
      );
      setSyncedToAllowlist(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể import danh sách lớp từ CSV.',
      );
    } finally {
      setImportingCsv(false);
    }
  };

  const handleAcceptAllPending = async () => {
    if (!selectedClassId || pendingCount === 0) return;
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    try {
      setAcceptingAll(true);
      const res =
        await dataService.acceptAllPendingStudentClassMembers(selectedClassId);
      setMembers(sortStudentsAbc(res.members));
      await loadClasses();
      setNotice(
        `Đã Accept ${res.acceptedCount} sinh viên chờ duyệt và đồng bộ họ tên, mã SV sang Accept List.`,
      );
      setSyncedToAllowlist(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể Accept cả lớp.',
      );
    } finally {
      setAcceptingAll(false);
    }
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setClassFormError(null);
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    const declaredSize = Number(clsSize);
    if (
      !clsCode.trim() ||
      !clsName.trim() ||
      !Number.isInteger(declaredSize) ||
      declaredSize < 0
    ) {
      setClassFormError(
        'Vui lòng nhập Mã Lớp SV, Tên Lớp SV và Sĩ số nguyên >= 0.',
      );
      return;
    }
    try {
      setSavingClass(true);
      if (editingId) {
        await dataService.updateStudentClass(editingId, {
          code: clsCode.trim(),
          name: clsName.trim(),
          declaredSize,
        });
        setNotice(`Đã cập nhật Lớp SV ${normalizeStudentClassCode(clsCode)}.`);
      } else {
        const created = await dataService.createStudentClass({
          code: clsCode.trim(),
          name: clsName.trim(),
          declaredSize,
        });
        setSelectedClassId(created.id);
        setMobileView('detail');
        setNotice(
          `Đã tạo Lớp SV ${created.code} và đồng bộ lớp sang Accept List.`,
        );
        setSyncedToAllowlist(true);
      }
      setEditingId(null);
      setClsCode('');
      setClsName('');
      setClsSize('32');
      setClassModalOpen(false);
      await loadClasses();
    } catch (err) {
      setClassFormError(
        err instanceof Error ? err.message : 'Không thể lưu Lớp SV.',
      );
    } finally {
      setSavingClass(false);
    }
  };

  const handleDeleteClass = async (sc: StudentClass) => {
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    setDeletingTarget(true);
    try {
      await dataService.deleteStudentClass(sc.id);
      setNotice(`Đã xóa Lớp SV ${sc.code}.`);
      setPendingDeleteClass(null);
      if (selectedClassId === sc.id) {
        setMobileView('list');
      }
      await loadClasses();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể xóa Lớp SV.',
      );
    } finally {
      setDeletingTarget(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    try {
      setAddingMember(true);
      const created = await dataService.addStudentClassMember(selectedClassId, {
        studentCode: mCode.trim(),
        fullName: mName.trim(),
        email: mEmail.trim(),
      });
      setMCode('');
      setMName('');
      setMEmail('');
      setAddMemberModalOpen(false);
      setNotice(
        `Đã thêm sinh viên ${created.studentCode} (${created.email}) và đồng bộ Accept List.`,
      );
      setSyncedToAllowlist(true);
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể thêm sinh viên.',
      );
    } finally {
      setAddingMember(false);
    }
  };

  const handleBulkPaste = async () => {
    if (!selectedClassId || !bulkText.trim()) return;
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    try {
      setBulkSaving(true);
      const res = await dataService.bulkAddStudentClassMembers(
        selectedClassId,
        bulkText,
      );
      setBulkText('');
      setAddMemberModalOpen(false);
      setNotice(
        `Đã nạp ${res.added.length} sinh viên và đồng bộ Accept List (bỏ qua ${res.skippedDuplicates.length} trùng lặp, ${res.errors.length} dòng lỗi).`,
      );
      setSyncedToAllowlist(true);
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể nạp hàng loạt sinh viên.',
      );
    } finally {
      setBulkSaving(false);
    }
  };

  const handleToggleMemberStatus = async (member: StudentClassMember) => {
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    const nextStatus = member.status === 'active' ? 'blocked' : 'active';
    try {
      await dataService.updateStudentClassMember(selectedClassId, member.id, {
        status: nextStatus,
      });
      setNotice(
        nextStatus === 'blocked'
          ? `Đã cấm ${member.email} và đồng bộ khóa quyền ở Accept List.`
          : `Đã Accept ${member.fullName} (${member.email}) và đồng bộ sang Accept List.`,
      );
      setSyncedToAllowlist(true);
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật trạng thái sinh viên.',
      );
    }
  };

  const handleDeleteMember = async (member: StudentClassMember) => {
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    setDeletingTarget(true);
    try {
      await dataService.deleteStudentClassMember(selectedClassId, member.id);
      setNotice(`Đã xóa sinh viên ${member.studentCode} khỏi Lớp SV.`);
      setPendingDeleteMember(null);
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể xóa sinh viên.',
      );
    } finally {
      setDeletingTarget(false);
    }
  };

  const selectedClass =
    sortedClasses.find((c) => c.id === selectedClassId) ?? null;

  const pagedMembers = useMemo(
    () => paginateItems(filteredMembers, memberPage, memberPageSize),
    [filteredMembers, memberPage],
  );

  useEffect(() => {
    setMemberPage(1);
  }, [selectedClassId, memberSearch, memberStatusFilter]);

  return (
    <div className="space-y-4">
      {notice ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-sm text-[#00443E]"
          role="status"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          {syncedToAllowlist ? (
            <Link
              to="/teacher/allowlist"
              className="text-xs font-semibold underline underline-offset-2 hover:text-[#00443E]"
            >
              Mở Accept List
            </Link>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div
          className="flex items-center gap-2 rounded-lg border border-[#A30E0E] bg-[#FFDAD6] px-4 py-3 text-sm text-[#93000A]"
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {!canManageRoster ? (
        <div className="rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-4 py-3 text-xs text-[#3F4947]">
          Chỉ tài khoản <strong>Owner</strong> mới được import CSV/TSV hoặc tạo/sửa/xóa Lớp SV gốc. Giảng viên có quyền Accept hoặc cấm tài khoản sinh viên.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Searchable, ABC-sorted Danh sách Lớp SV (Mobile list view) */}
        <div
          className={`min-w-0 lg:col-span-4 lg:block ${
            mobileView === 'list' ? 'block' : 'hidden'
          }`}
        >
          <div className="space-y-3 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-[#191C1C] tabular-nums sm:text-base">
                  Lớp SV ({filteredClasses.length})
                </h2>
                <p className="text-[11px] text-[#3F4947]">Tự động xếp A–Z</p>
              </div>
              {canManageRoster ? (
                <button
                  type="button"
                  onClick={openCreateClassModal}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#00443E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:min-h-[36px]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Tạo Lớp SV
                </button>
              ) : null}
            </div>

            {canManageRoster ? (
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#00443E]/40 bg-[#F8FAF8] px-3 py-2 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]/50 focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px]"
              >
                <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                Import cả lớp từ UMS / CSV
              </button>
            ) : null}

            {/* Search Lớp SV */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                aria-hidden="true"
              />
              <label htmlFor="sc-class-search" className="sr-only">
                Tìm kiếm Lớp SV theo mã hoặc tên
              </label>
              <input
                id="sc-class-search"
                type="search"
                value={classSearch}
                onChange={(e) => setClassSearch(e.target.value)}
                placeholder="Tìm mã hoặc tên Lớp SV..."
                className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pr-9 pl-9 text-base text-[#191C1C] placeholder:text-[#3F4947] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-xs"
              />
              {classSearch ? (
                <button
                  type="button"
                  onClick={() => setClassSearch('')}
                  aria-label="Xóa từ khóa tìm Lớp SV"
                  className="absolute top-1/2 right-1 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#ECEEED]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {loading ? (
              <p className="py-4 text-center text-xs text-[#3F4947]">
                Đang tải danh sách Lớp SV...
              </p>
            ) : filteredClasses.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#3F4947]">
                {classSearch
                  ? 'Không tìm thấy Lớp SV phù hợp.'
                  : 'Chưa có Lớp SV nào. Nhấn "Tạo Lớp SV" hoặc Import từ UMS.'}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredClasses.map((sc) => {
                  const selected = sc.id === selectedClassId;
                  return (
                    <div
                      key={sc.id}
                      className={`flex items-center justify-between gap-1.5 rounded-lg border p-2.5 transition-colors ${
                        selected
                          ? 'border-[#00443E] bg-[#CAE5E0]'
                          : 'border-[#ECEEED] bg-white hover:bg-[#F8FAF8]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectClass(sc.id)}
                        className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:outline-[#00443E]"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#00443E]">
                              {sc.code}
                            </span>
                            <span className="truncate text-sm font-medium text-[#191C1C]">
                              {sc.name}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#3F4947] tabular-nums">
                            Hoạt động:{' '}
                            <strong className="text-[#00443E]">
                              {sc.accountCount}
                            </strong>
                            /{sc.declaredSize} SV
                          </p>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#3F4947] lg:hidden"
                          aria-hidden="true"
                        />
                      </button>
                      {canManageRoster ? (
                        <div className="hidden shrink-0 items-center gap-0.5 sm:flex">
                          <button
                            type="button"
                            onClick={() => openEditClassModal(sc)}
                            aria-label={`Sửa ${sc.code}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#3F4947] hover:bg-white hover:text-[#191C1C] sm:h-9 sm:w-9"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteClass(sc)}
                            aria-label={`Xóa ${sc.code}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#A30E0E] hover:bg-white sm:h-9 sm:w-9"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Chi tiết & Thành viên Lớp SV (Mobile detail view) */}
        <div
          className={`min-w-0 lg:col-span-8 lg:block ${
            mobileView === 'detail' ? 'block' : 'hidden'
          }`}
        >
          {selectedClass ? (
            <div className="space-y-4 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
              {/* Mobile back bar */}
              <div className="flex items-center justify-between gap-2 border-b border-[#ECEEED] pb-3 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileView('list')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 text-xs font-semibold text-[#191C1C] hover:bg-[#ECEEED]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Danh sách Lớp SV
                </button>
                {canManageRoster ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditClassModal(selectedClass)}
                      aria-label={`Sửa ${selectedClass.code}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#BEC9C6] bg-white text-[#191C1C]"
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteClass(selectedClass)}
                      aria-label={`Xóa ${selectedClass.code}`}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#A30E0E]/60 bg-white text-[#A30E0E]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Detail Header */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#CAE5E0] px-2 py-0.5 font-mono text-xs font-bold text-[#00443E]">
                      {selectedClass.code}
                    </span>
                    <h2 className="font-display text-base font-semibold text-[#191C1C]">
                      {selectedClass.name}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[#3F4947] tabular-nums">
                    Hoạt động:{' '}
                    <strong className="text-[#00443E]">
                      {selectedClass.accountCount}
                    </strong>
                    /{selectedClass.declaredSize} SV · Tổng danh sách:{' '}
                    <strong>{sortedMembers.length}</strong>
                    {pendingCount > 0 ? (
                      <>
                        {' '}
                        ·{' '}
                        <strong className="text-[#602E19]">
                          {pendingCount} chờ duyệt
                        </strong>
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {pendingCount > 0 ? (
                    <button
                      type="button"
                      disabled={acceptingAll}
                      onClick={() => void handleAcceptAllPending()}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 whitespace-nowrap sm:min-h-[38px] sm:flex-initial"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      {acceptingAll
                        ? 'Đang duyệt...'
                        : `Accept cả lớp (${pendingCount})`}
                    </button>
                  ) : null}
                  {canManageRoster ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAddMemberTab('single');
                        setAddMemberModalOpen(true);
                      }}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#00443E] bg-white px-3.5 py-2 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]/50 whitespace-nowrap sm:min-h-[38px] sm:flex-initial"
                    >
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      Thêm sinh viên
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Member Search & Status Filter */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                    aria-hidden="true"
                  />
                  <label htmlFor="sc-member-search" className="sr-only">
                    Tìm kiếm sinh viên theo tên, mã SV hoặc email
                  </label>
                  <input
                    id="sc-member-search"
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Tìm tên, mã SV hoặc email..."
                    className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pr-9 pl-9 text-base text-[#191C1C] placeholder:text-[#3F4947] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-xs"
                  />
                  {memberSearch ? (
                    <button
                      type="button"
                      onClick={() => setMemberSearch('')}
                      aria-label="Xóa từ khóa tìm sinh viên"
                      className="absolute top-1/2 right-1 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#ECEEED]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
                <select
                  aria-label="Lọc trạng thái sinh viên"
                  value={memberStatusFilter}
                  onChange={(e) =>
                    setMemberStatusFilter(e.target.value as MemberStatusFilter)
                  }
                  className="min-h-[44px] rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-xs"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Hoạt động</option>
                  <option value="pending">Chờ duyệt</option>
                  <option value="blocked">Đã cấm</option>
                </select>
              </div>

              {membersLoading ? (
                <p className="py-6 text-center text-xs text-[#3F4947]">
                  Đang tải danh sách sinh viên...
                </p>
              ) : filteredMembers.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#3F4947]">
                  {memberSearch || memberStatusFilter !== 'all'
                    ? 'Không có sinh viên nào khớp bộ lọc.'
                    : 'Chưa có sinh viên nào trong Lớp SV này. Nhấn "Thêm sinh viên" để nạp.'}
                </p>
              ) : (
                <>
                  {/* Desktop table */}
                  <div
                    className="hidden overflow-x-auto md:block"
                    data-testid="student-class-members-table-wrap"
                  >
                    <table className="w-full text-left text-xs tabular-nums">
                      <thead className="border-b border-[#ECEEED] text-[#3F4947]">
                        <tr>
                          <th className="py-2 pr-2 font-medium whitespace-nowrap">
                            Mã SV
                          </th>
                          <th className="py-2 pr-2 font-medium whitespace-nowrap">
                            Họ (+ chữ lót)
                          </th>
                          <th className="py-2 pr-2 font-medium whitespace-nowrap">
                            Tên (A–Z)
                          </th>
                          <th className="py-2 pr-2 font-medium whitespace-nowrap">
                            Email
                          </th>
                          <th className="py-2 pr-2 font-medium whitespace-nowrap">
                            Trạng thái
                          </th>
                          <th className="py-2 text-right font-medium whitespace-nowrap">
                            Thao tác
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECEEED]">
                        {pagedMembers.items.map((m) => (
                          <tr key={m.id}>
                            <td className="py-2.5 pr-2 font-mono font-medium text-[#191C1C] whitespace-nowrap">
                              {m.studentCode}
                            </td>
                            <td className="py-2.5 pr-2 text-[#3F4947] whitespace-nowrap">
                              {m.lastName || '—'}
                            </td>
                            <td className="py-2.5 pr-2 font-medium text-[#191C1C] whitespace-nowrap">
                              {m.firstName || m.fullName}
                            </td>
                            <td
                              className="max-w-[160px] truncate py-2.5 pr-2 font-mono text-[#3F4947]"
                              title={m.email}
                            >
                              {m.email}
                            </td>
                            <td className="py-2.5 pr-2 whitespace-nowrap">
                              <span
                                className={`font-semibold ${
                                  m.status === 'active'
                                    ? 'text-[#00443E]'
                                    : m.status === 'pending'
                                      ? 'text-[#602E19]'
                                      : 'text-[#A30E0E]'
                                }`}
                              >
                                {m.status === 'active'
                                  ? 'Hoạt động'
                                  : m.status === 'pending'
                                    ? 'Chờ duyệt'
                                    : 'Đã cấm'}
                              </span>
                            </td>
                            <td className="py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={
                                    m.status === 'active'
                                      ? `Cấm ${m.email}`
                                      : `Accept ${m.email}`
                                  }
                                  onClick={() => void handleToggleMemberStatus(m)}
                                  className={`inline-flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                                    m.status === 'active'
                                      ? 'border-[#A30E0E] text-[#A30E0E] hover:bg-[#FFDAD6]'
                                      : 'border-[#BEC9C6] text-[#00443E] hover:bg-[#CAE5E0]'
                                  }`}
                                >
                                  {m.status === 'active' ? (
                                    <>
                                      <Ban className="h-3 w-3" aria-hidden="true" />{' '}
                                      Cấm
                                    </>
                                  ) : (
                                    <>
                                      <ShieldCheck
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />{' '}
                                      Accept
                                    </>
                                  )}
                                </button>
                                {canManageRoster ? (
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteMember(m)}
                                    aria-label={`Xóa ${m.studentCode}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#A30E0E] hover:bg-[#FFDAD6]"
                                  >
                                    <Trash2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile cards */}
                  <div className="divide-y divide-[#ECEEED] md:hidden">
                    {pagedMembers.items.map((m) => (
                      <div key={m.id} className="space-y-2 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#191C1C]">
                              {m.fullName}
                            </p>
                            <p className="font-mono text-xs text-[#3F4947] tabular-nums">
                              {m.studentCode} ·{' '}
                              <span className="break-all">{m.email}</span>
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              m.status === 'active'
                                ? 'bg-[#CAE5E0] text-[#223C39]'
                                : m.status === 'pending'
                                  ? 'bg-[#FFF3EE] text-[#602E19]'
                                  : 'bg-[#FFDAD6] text-[#93000A]'
                            }`}
                          >
                            {m.status === 'active'
                              ? 'Hoạt động'
                              : m.status === 'pending'
                                ? 'Chờ duyệt'
                                : 'Đã cấm'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            aria-label={
                              m.status === 'active'
                                ? `Cấm ${m.email}`
                                : `Accept ${m.email}`
                            }
                            onClick={() => void handleToggleMemberStatus(m)}
                            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
                              m.status === 'active'
                                ? 'border-[#A30E0E] text-[#A30E0E]'
                                : 'border-[#BEC9C6] text-[#00443E]'
                            }`}
                          >
                            {m.status === 'active' ? (
                              <>
                                <Ban className="h-3.5 w-3.5" aria-hidden="true" />{' '}
                                Cấm
                              </>
                            ) : (
                              <>
                                <ShieldCheck
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />{' '}
                                Accept
                              </>
                            )}
                          </button>
                          {canManageRoster ? (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteMember(m)}
                              aria-label={`Xóa ${m.studentCode}`}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-lg border border-[#A30E0E]/60 px-3.5 text-xs font-semibold text-[#A30E0E]"
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />{' '}
                              Xóa
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>

                  {pagedMembers.totalPages > 1 ? (
                    <div className="pt-2">
                      <PaginationControls
                        page={pagedMembers.page}
                        totalPages={pagedMembers.totalPages}
                        totalItems={pagedMembers.totalItems}
                        startIndex={pagedMembers.startIndex}
                        endIndex={pagedMembers.endIndex}
                        onPageChange={setMemberPage}
                        itemLabel="sinh viên"
                      />
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#BEC9C6] bg-white p-6 text-sm text-[#3F4947]">
              Chọn, tạo mới hoặc import CSV một Lớp SV để quản lý danh sách sinh viên.
            </div>
          )}
        </div>
      </div>

      {/* Modal: Create / Edit Lớp SV */}
      <ModalDialog
        open={classModalOpen}
        title={editingId ? 'Cập nhật Lớp SV' : 'Tạo Lớp SV mới'}
        onClose={() => setClassModalOpen(false)}
        busy={savingClass}
        maxWidthClass="max-w-md"
        closeLabel="Đóng biểu mẫu Lớp SV"
      >
        <form onSubmit={(e) => void handleSaveClass(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sc-cls-code"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Mã Lớp SV *
              </label>
              <input
                id="sc-cls-code"
                type="text"
                value={clsCode}
                onChange={(e) => setClsCode(e.target.value)}
                placeholder="ĐD 19A"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                required
              />
            </div>
            <div>
              <label
                htmlFor="sc-cls-size"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Sĩ số *
              </label>
              <input
                id="sc-cls-size"
                type="number"
                min={0}
                max={10000}
                value={clsSize}
                onChange={(e) => setClsSize(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base tabular-nums focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                required
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="sc-cls-name"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Tên Lớp SV *
            </label>
            <input
              id="sc-cls-name"
              type="text"
              value={clsName}
              onChange={(e) => setClsName(e.target.value)}
              placeholder="Điều dưỡng 19A"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              required
            />
          </div>
          {classFormError ? (
            <p
              className="rounded-lg border border-[#A30E0E] bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]"
              role="alert"
            >
              {classFormError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm font-medium text-[#191C1C] hover:bg-[#F8FAF8] sm:min-h-[40px]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingClass}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
            >
              {savingClass
                ? 'Đang lưu...'
                : editingId
                  ? 'Lưu cập nhật'
                  : 'Tạo Lớp SV'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Import cả lớp từ UMS / CSV */}
      <ModalDialog
        open={importModalOpen}
        title="Import danh sách cả lớp (UMS / CSV)"
        onClose={() => setImportModalOpen(false)}
        busy={importingCsv}
        maxWidthClass="max-w-3xl"
        closeLabel="Đóng hộp thoại import danh sách lớp"
      >
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-[#3F4947]">
            Hỗ trợ dán trực tiếp từ UMS (
            <span className="font-mono text-[#191C1C]">
              Lớp SV · Mã SV · Họ lót · Tên · Email
            </span>
            ) hoặc CSV (
            <span className="font-mono text-[#191C1C]">
              Lớp SV, Họ Tên, Mã SV, Email
            </span>
            ). Tự động tạo Lớp SV mới nếu chưa có và đồng bộ sang Accept List.
          </p>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                id="roster-csv-file-input"
                type="file"
                aria-label="Chọn tệp CSV hoặc TSV danh sách sinh viên"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={handleSelectCsvFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#191C1C] hover:bg-[#F8FAF8] whitespace-nowrap sm:min-h-[36px]"
              >
                <Upload className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                Chọn tệp
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_ROSTER_UMS_TSV);
                  setCsvFileName(null);
                  setError(null);
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#00443E] hover:bg-[#CAE5E0] whitespace-nowrap sm:min-h-[36px]"
              >
                Mẫu UMS (TSV)
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_ROSTER_CSV_FULLNAME);
                  setCsvFileName(null);
                  setError(null);
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#3F4947] hover:bg-[#F8FAF8] whitespace-nowrap sm:min-h-[36px]"
              >
                Mẫu CSV
              </button>
              {csvFileName ? (
                <span className="text-xs text-[#3F4947]">
                  Tệp: <strong className="text-[#191C1C]">{csvFileName}</strong>
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#191C1C]">
                Trạng thái:
              </span>
              <div
                className="inline-flex items-center gap-1 rounded-lg bg-[#ECEEED] p-1"
                role="group"
                aria-label="Trạng thái ban đầu khi import danh sách lớp"
              >
                <button
                  type="button"
                  onClick={() => setInitialStatus('pending')}
                  className={`min-h-[40px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[32px] ${
                    initialStatus === 'pending'
                      ? 'bg-white text-[#602E19]'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  Chờ duyệt
                </button>
                <button
                  type="button"
                  onClick={() => setInitialStatus('active')}
                  className={`min-h-[40px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap sm:min-h-[32px] ${
                    initialStatus === 'active'
                      ? 'bg-white text-[#00443E]'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  Hoạt động
                </button>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="roster-4col-textarea" className="sr-only">
              Nội dung CSV hoặc TSV danh sách sinh viên
            </label>
            <textarea
              id="roster-4col-textarea"
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={`${SAMPLE_ROSTER_UMS_TSV}\nĐD 19A, Nguyễn Văn An, 241010005, nguyenvanan@gmail.com`}
              className="w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-3 font-mono text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-xs"
            />
          </div>

          {rosterPreview ? (
            <div className="space-y-3 border-t border-[#ECEEED] pt-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#3F4947] tabular-nums">
                <span>
                  <strong className="text-[#00443E]">
                    {rosterPreview.rows.length}
                  </strong>{' '}
                  dòng hợp lệ
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong
                    className={
                      rosterPreview.errors.length > 0
                        ? 'text-[#A30E0E]'
                        : 'text-[#191C1C]'
                    }
                  >
                    {rosterPreview.errors.length}
                  </strong>{' '}
                  dòng lỗi
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-[#191C1C]">
                    {rosterClassStats.length}
                  </strong>{' '}
                  Lớp SV
                </span>
              </div>

              {rosterClassStats.length > 0 ? (
                <div className="flex flex-wrap gap-2 text-xs">
                  {rosterClassStats.map((cls) => (
                    <div
                      key={cls.code}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#BEC9C6] bg-[#F8FAF8] px-2.5 py-1 text-[#191C1C] tabular-nums"
                    >
                      <span className="font-mono font-semibold text-[#00443E]">
                        {cls.code}
                      </span>
                      <span aria-hidden="true" className="text-[#6F7977]">
                        ·
                      </span>
                      <span>{cls.count} SV</span>
                      <span aria-hidden="true" className="text-[#6F7977]">
                        ·
                      </span>
                      <span
                        className={
                          cls.isNew
                            ? 'font-medium text-[#602E19]'
                            : 'text-[#3F4947]'
                        }
                      >
                        {cls.isNew ? 'Tạo mới' : 'Đã có'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {rosterPreview.errors.length > 0 ? (
                <div
                  className="space-y-1 rounded-lg border border-[#A30E0E] bg-[#FFDAD6] p-3 text-xs text-[#93000A]"
                  role="alert"
                >
                  {rosterPreview.errors.slice(0, 5).map((err) => (
                    <p key={err.lineNumber}>{err.message}</p>
                  ))}
                  {rosterPreview.errors.length > 5 ? (
                    <p>...và {rosterPreview.errors.length - 5} dòng lỗi khác.</p>
                  ) : null}
                </div>
              ) : null}

              {rosterPreview.rows.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-[#ECEEED]">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="border-b border-[#ECEEED] bg-[#F8FAF8] text-[#3F4947]">
                      <tr>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">
                          Lớp SV
                        </th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">
                          Mã SV
                        </th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">
                          Họ (+ chữ lót)
                        </th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">
                          Tên
                        </th>
                        <th className="px-3 py-2 font-medium">Email</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEEED]">
                      {rosterPreview.rows.slice(0, 6).map((row) => (
                        <tr key={`${row.lineNumber}-${row.email}`}>
                          <td className="px-3 py-2 font-mono font-semibold text-[#00443E] whitespace-nowrap">
                            {row.classCode}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#191C1C] whitespace-nowrap">
                            {row.studentCode}
                          </td>
                          <td className="px-3 py-2 text-[#191C1C] whitespace-nowrap">
                            {row.lastName || '—'}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#191C1C] whitespace-nowrap">
                            {row.firstName}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#3F4947]">
                            {row.email}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rosterPreview.rows.length > 6 ? (
                    <p className="border-t border-[#ECEEED] bg-[#F8FAF8] px-3 py-1.5 text-[11px] text-[#3F4947]">
                      Hiển thị 6/{rosterPreview.rows.length} dòng đầu tiên.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setImportModalOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm font-medium text-[#191C1C] hover:bg-[#F8FAF8] sm:min-h-[40px]"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={
                importingCsv ||
                !rosterPreview ||
                rosterPreview.rows.length === 0 ||
                rosterPreview.errors.length > 0
              }
              onClick={() => void handleImportRoster4Col()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
            >
              {importingCsv
                ? 'Đang import...'
                : `Import ${rosterPreview?.rows.length ?? 0} sinh viên`}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Modal: Thêm 1 SV / Dán nhanh vào lớp */}
      <ModalDialog
        open={Boolean(addMemberModalOpen && selectedClass)}
        title={
          selectedClass
            ? `Thêm sinh viên vào ${selectedClass.code}`
            : 'Thêm sinh viên'
        }
        onClose={() => setAddMemberModalOpen(false)}
        busy={addingMember || bulkSaving}
        maxWidthClass="max-w-lg"
        closeLabel="Đóng hộp thoại thêm sinh viên"
      >
        <div className="space-y-4">
          <div
            className="grid grid-cols-2 gap-1 rounded-lg bg-[#F2F4F2] p-1"
            role="tablist"
            aria-label="Cách thêm sinh viên"
          >
            <button
              type="button"
              role="tab"
              aria-selected={addMemberTab === 'single'}
              onClick={() => setAddMemberTab('single')}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors sm:min-h-[36px] ${
                addMemberTab === 'single'
                  ? 'bg-white text-[#00443E] shadow-xs'
                  : 'text-[#3F4947] hover:text-[#191C1C]'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              Thêm 1 SV
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={addMemberTab === 'paste'}
              onClick={() => setAddMemberTab('paste')}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors sm:min-h-[36px] ${
                addMemberTab === 'paste'
                  ? 'bg-white text-[#00443E] shadow-xs'
                  : 'text-[#3F4947] hover:text-[#191C1C]'
              }`}
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              Dán nhanh nhiều SV
            </button>
          </div>

          {addMemberTab === 'single' ? (
            <form
              onSubmit={(e) => void handleAddMember(e)}
              className="space-y-3"
            >
              <div>
                <label
                  htmlFor="sc-add-code"
                  className="block text-xs font-medium text-[#191C1C]"
                >
                  Mã sinh viên *
                </label>
                <input
                  id="sc-add-code"
                  type="text"
                  value={mCode}
                  onChange={(e) => setMCode(e.target.value)}
                  placeholder="VD: 241010001"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="sc-add-name"
                  className="block text-xs font-medium text-[#191C1C]"
                >
                  Họ và tên *
                </label>
                <input
                  id="sc-add-name"
                  type="text"
                  value={mName}
                  onChange={(e) => setMName(e.target.value)}
                  placeholder="Họ Tên hoặc Họ, Tên"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="sc-add-email"
                  className="block text-xs font-medium text-[#191C1C]"
                >
                  Email Google *
                </label>
                <input
                  id="sc-add-email"
                  type="email"
                  value={mEmail}
                  onChange={(e) => setMEmail(e.target.value)}
                  placeholder="sinhvien@gmail.com"
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddMemberModalOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm text-[#191C1C] sm:min-h-[40px]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={addingMember}
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                >
                  {addingMember ? 'Đang thêm...' : 'Thêm sinh viên'}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <label
                htmlFor="sc-bulk-paste"
                className="block text-xs text-[#3F4947]"
              >
                Mỗi dòng gồm{' '}
                <span className="font-mono text-[#191C1C]">
                  Mã SV · Họ lót · Tên · Email
                </span>{' '}
                hoặc{' '}
                <span className="font-mono text-[#191C1C]">
                  Mã SV, Họ Tên, Email
                </span>
                .
              </label>
              <textarea
                id="sc-bulk-paste"
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={
                  '241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn\n241010005, Nguyễn Văn An, nguyenvanan@gmail.com'
                }
                className="w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-2.5 font-mono text-base focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-xs"
              />
              {bulkPreview && bulkPreview.errors.length > 0 ? (
                <div className="rounded-md border border-[#A30E0E] bg-[#FFDAD6] p-2.5 text-xs text-[#93000A]">
                  {bulkPreview.errors.slice(0, 5).map((err) => (
                    <p key={err.lineNumber}>{err.message}</p>
                  ))}
                </div>
              ) : null}
              <p className="text-xs text-[#3F4947] tabular-nums">
                {bulkPreview
                  ? `Nhận diện ${bulkPreview.members.length} dòng hợp lệ, ${bulkPreview.errors.length} dòng lỗi.`
                  : 'Hỗ trợ ngăn cách dấu phẩy (,), chấm phẩy (;) hoặc Tab.'}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setAddMemberModalOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm text-[#191C1C] sm:min-h-[40px]"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={
                    bulkSaving ||
                    !bulkPreview ||
                    bulkPreview.members.length === 0 ||
                    bulkPreview.errors.length > 0
                  }
                  onClick={() => void handleBulkPaste()}
                  className="inline-flex min-h-[44px] items-center rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                >
                  {bulkSaving
                    ? 'Đang nạp...'
                    : `Nạp ${bulkPreview?.members.length ?? 0} sinh viên`}
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(pendingDeleteClass)}
        title="Xác nhận xóa Lớp SV?"
        description={
          pendingDeleteClass
            ? `Thao tác này sẽ xóa Lớp SV ${pendingDeleteClass.code} (${pendingDeleteClass.name}) khỏi danh sách quản lý.`
            : ''
        }
        confirmLabel="Xóa Lớp SV"
        tone="danger"
        busy={deletingTarget}
        onConfirm={() => {
          if (pendingDeleteClass) void handleDeleteClass(pendingDeleteClass);
        }}
        onCancel={() => setPendingDeleteClass(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteMember)}
        title="Xóa sinh viên khỏi Lớp SV?"
        description={
          pendingDeleteMember
            ? `Xác nhận xóa ${pendingDeleteMember.fullName} (${pendingDeleteMember.studentCode} · ${pendingDeleteMember.email}) khỏi Lớp SV.`
            : ''
        }
        confirmLabel="Xóa sinh viên"
        tone="danger"
        busy={deletingTarget}
        onConfirm={() => {
          if (pendingDeleteMember) void handleDeleteMember(pendingDeleteMember);
        }}
        onCancel={() => setPendingDeleteMember(null)}
      />
    </div>
  );
}
