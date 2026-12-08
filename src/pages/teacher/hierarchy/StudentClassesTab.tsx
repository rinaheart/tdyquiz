import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ClipboardPaste,
  FileUp,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { PaginationControls } from '../../../components/common/PaginationBar';
import { paginateItems } from '../../../utils/pagination';
import type {
  RosterImportInitialStatus,
  StudentClass,
  StudentClassMember,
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

export function StudentClassesTab() {
  const { user, isDemoMode, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';
  const canManageRoster = isOwner || isDemoMode;

  const [classes, setClasses] = useState<StudentClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [members, setMembers] = useState<StudentClassMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [membersLoading, setMembersLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncedToAllowlist, setSyncedToAllowlist] = useState(false);

  // Bulk 4-column CSV / Paste import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvText, setCsvText] = useState('');
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [initialStatus, setInitialStatus] = useState<RosterImportInitialStatus>('pending');
  const [importingCsv, setImportingCsv] = useState(false);

  // Create / Edit Lớp SV state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [clsCode, setClsCode] = useState('');
  const [clsName, setClsName] = useState('');
  const [clsSize, setClsSize] = useState('32');
  const [savingClass, setSavingClass] = useState(false);

  // Add 1 member state
  const [mCode, setMCode] = useState('');
  const [mName, setMName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Legacy 3-col quick paste for selected class
  const [bulkText, setBulkText] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  // Accept-all state
  const [acceptingAll, setAcceptingAll] = useState(false);

  // Confirm delete & pagination state
  const [pendingDeleteClass, setPendingDeleteClass] = useState<StudentClass | null>(null);
  const [pendingDeleteMember, setPendingDeleteMember] = useState<StudentClassMember | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [memberPage, setMemberPage] = useState(1);
  const memberPageSize = 20;

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await dataService.listStudentClasses();
      setClasses(list);
      setSelectedClassId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ''),
      );
      return list;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Lớp SV.');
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
        const list = await dataService.listStudentClassMembers(classId);
        setMembers(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách sinh viên.');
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

  const existingClassCodeSet = useMemo(
    () => new Set(classes.map((c) => normalizeStudentClassCode(c.code))),
    [classes],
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
    return Array.from(counts.entries()).map(([code, count]) => ({
      code,
      count,
      isNew: !existingClassCodeSet.has(code),
    }));
  }, [rosterPreview, existingClassCodeSet]);

  const bulkPreview = bulkText.trim()
    ? validateAndParseStudentMemberLines(bulkText)
    : null;

  const pendingCount = useMemo(
    () => members.filter((m) => m.status === 'pending').length,
    [members],
  );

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
    if (!rosterPreview || rosterPreview.rows.length === 0 || rosterPreview.errors.length > 0) {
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
      await loadClasses();
      const targetClassId = res.classSummaries[0]?.studentClassId;
      if (targetClassId) {
        setSelectedClassId(targetClassId);
        await loadMembers(targetClassId);
      }
      const createdInfo =
        res.createdClasses.length > 0
          ? ` Tự động tạo ${res.createdClasses.length} Lớp SV mới (${res.createdClasses.map((c) => c.code).join(', ')}).`
          : '';
      const statusText = res.initialStatus === 'pending' ? 'Chờ duyệt' : 'Hoạt động';
      setNotice(
        `Đã import ${res.addedCount} sinh viên (${statusText}) và đồng bộ sang Accept List.${createdInfo}${res.skippedDuplicates.length > 0
          ? ` Bỏ qua ${res.skippedDuplicates.length} dòng trùng.`
          : ''
        }`,
      );
      setSyncedToAllowlist(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể import danh sách lớp từ CSV.');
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
      const res = await dataService.acceptAllPendingStudentClassMembers(selectedClassId);
      setMembers(res.members);
      await loadClasses();
      setNotice(
        `Đã Accept ${res.acceptedCount} sinh viên chờ duyệt và đồng bộ họ tên, mã SV sang Accept List.`,
      );
      setSyncedToAllowlist(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể Accept cả lớp.');
    } finally {
      setAcceptingAll(false);
    }
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSyncedToAllowlist(false);
    const declaredSize = Number(clsSize);
    if (!clsCode.trim() || !clsName.trim() || !Number.isInteger(declaredSize) || declaredSize < 0) {
      setError('Vui lòng nhập Mã Lớp SV, Tên Lớp SV và Sĩ số nguyên >= 0.');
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
        setNotice(`Đã tạo Lớp SV ${created.code} và đồng bộ lớp sang Accept List.`);
        setSyncedToAllowlist(true);
      }
      setEditingId(null);
      setClsCode('');
      setClsName('');
      setClsSize('32');
      await loadClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu Lớp SV.');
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
      await loadClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa Lớp SV.');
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
      setNotice(`Đã thêm sinh viên ${created.studentCode} (${created.email}) và đồng bộ Accept List.`);
      setSyncedToAllowlist(true);
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thêm sinh viên.');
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
      const res = await dataService.bulkAddStudentClassMembers(selectedClassId, bulkText);
      setBulkText('');
      setNotice(
        `Đã nạp ${res.added.length} sinh viên và đồng bộ Accept List (bỏ qua ${res.skippedDuplicates.length} trùng lặp, ${res.errors.length} dòng lỗi).`,
      );
      setSyncedToAllowlist(true);
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nạp hàng loạt sinh viên.');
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
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái sinh viên.');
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
      setError(err instanceof Error ? err.message : 'Không thể xóa sinh viên.');
    } finally {
      setDeletingTarget(false);
    }
  };

  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? null;
  const pagedMembers = useMemo(
    () => paginateItems(members, memberPage, memberPageSize),
    [members, memberPage],
  );
  useEffect(() => {
    setMemberPage(1);
  }, [selectedClassId]);

  return (
    <div className="space-y-6">
      {notice ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-sm text-[#00443E]"
          role="status"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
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
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {canManageRoster ? (
        <section
          aria-labelledby="roster-4col-heading"
          className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <h2
              id="roster-4col-heading"
              className="flex items-center gap-2 text-base font-semibold text-[#191C1C]"
            >
              <FileUp className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
              Import / Dán danh sách cả lớp (CSV / TSV từ UMS)
            </h2>
            <p className="text-xs leading-relaxed text-[#3F4947]">
              Hỗ trợ dán trực tiếp từ UMS (<span className="font-mono text-[#191C1C]">Lớp SV · Mã SV · Họ lót · Tên · Email</span>) hoặc CSV (<span className="font-mono text-[#191C1C]">Lớp SV, Họ Tên, Mã SV, Email</span> / <span className="font-mono text-[#191C1C]">Họ, Tên</span>). Tự động tách <strong className="text-[#191C1C]">Họ (+ chữ lót)</strong> &amp; <strong className="text-[#191C1C]">Tên</strong> thống nhất, tạo Lớp SV mới nếu chưa có và đồng bộ sang Accept List.
            </p>
          </div>

          <div className="flex flex-col gap-3 border-t border-[#ECEEED] pt-3 lg:flex-row lg:items-center lg:justify-between">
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
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#191C1C] hover:bg-[#F8FAF8] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                Chọn tệp CSV / TSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_ROSTER_UMS_TSV);
                  setCsvFileName(null);
                  setError(null);
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#00443E] hover:bg-[#CAE5E0] whitespace-nowrap"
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
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#3F4947] hover:bg-[#F8FAF8] hover:text-[#191C1C] whitespace-nowrap"
              >
                Mẫu CSV (Họ Tên)
              </button>
              {csvFileName ? (
                <span className="text-xs text-[#3F4947]">
                  Tệp: <strong className="text-[#191C1C]">{csvFileName}</strong>
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <span className="text-xs font-medium text-[#191C1C]">
                Trạng thái ban đầu:
              </span>
              <div
                className="inline-flex items-center gap-1 rounded-lg bg-[#ECEEED] p-1"
                role="group"
                aria-label="Trạng thái ban đầu khi import danh sách lớp"
              >
                <button
                  type="button"
                  onClick={() => setInitialStatus('pending')}
                  className={`min-h-[44px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${initialStatus === 'pending'
                      ? 'bg-white text-[#602E19]'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                >
                  Chờ duyệt
                </button>
                <button
                  type="button"
                  onClick={() => setInitialStatus('active')}
                  className={`min-h-[44px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${initialStatus === 'active'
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
              Nội dung CSV hoặc TSV danh sách sinh viên (UMS hoặc 4/5 cột)
            </label>
            <textarea
              id="roster-4col-textarea"
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={`${SAMPLE_ROSTER_UMS_TSV}\nĐD 19A, Nguyễn Văn An, 241010005, nguyenvanan@gmail.com`}
              className="w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-3 font-mono text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-xs"
            />
          </div>

          {rosterPreview ? (
            <div className="space-y-3 border-t border-[#ECEEED] pt-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#3F4947] tabular-nums">
                <span>
                  <strong className="text-[#00443E]">{rosterPreview.rows.length}</strong> dòng hợp lệ
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className={rosterPreview.errors.length > 0 ? 'text-[#A30E0E]' : 'text-[#191C1C]'}>
                    {rosterPreview.errors.length}
                  </strong>{' '}
                  dòng lỗi
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-[#191C1C]">{rosterClassStats.length}</strong> Lớp SV
                </span>
              </div>

              {rosterClassStats.length > 0 ? (
                <div className="flex flex-wrap gap-2 text-xs">
                  {rosterClassStats.map((cls) => (
                    <div
                      key={cls.code}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#BEC9C6] bg-[#F8FAF8] px-2.5 py-1 text-[#191C1C] tabular-nums"
                    >
                      <span className="font-mono font-semibold text-[#00443E]">{cls.code}</span>
                      <span aria-hidden="true" className="text-[#6F7977]">·</span>
                      <span>{cls.count} SV</span>
                      <span aria-hidden="true" className="text-[#6F7977]">·</span>
                      <span className={cls.isNew ? 'font-medium text-[#602E19]' : 'text-[#3F4947]'}>
                        {cls.isNew ? 'Sẽ tạo lớp mới' : 'Lớp đã tồn tại'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {rosterPreview.errors.length > 0 ? (
                <div
                  className="rounded-lg border border-[#A30E0E] bg-[#FFDAD6] p-3 text-xs text-[#93000A] space-y-1"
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
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Lớp SV</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Mã SV</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Họ (+ chữ lót)</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Tên</th>
                        <th className="px-3 py-2 font-medium">Email</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEEED]">
                      {rosterPreview.rows.slice(0, 8).map((row) => (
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
                          <td className="px-3 py-2 font-mono text-[#3F4947]">{row.email}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rosterPreview.rows.length > 8 ? (
                    <p className="border-t border-[#ECEEED] bg-[#F8FAF8] px-3 py-1.5 text-[11px] text-[#3F4947]">
                      Hiển thị 8/{rosterPreview.rows.length} dòng đầu tiên.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-[#3F4947]">
              Tự nhận diện CSV (phẩy/chấm phẩy) &amp; TSV (Tab từ UMS), 4 hoặc 5 cột; tối đa 500 dòng/lần.
            </span>
            <button
              type="button"
              disabled={
                importingCsv ||
                !rosterPreview ||
                rosterPreview.rows.length === 0 ||
                rosterPreview.errors.length > 0
              }
              onClick={() => void handleImportRoster4Col()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50"
            >
              {importingCsv
                ? 'Đang import...'
                : `Import ${rosterPreview?.rows.length ?? 0} sinh viên`}
            </button>
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Danh sách & Form Lớp SV */}
        <div className="min-w-0 space-y-4 lg:col-span-4">
          {canManageRoster ? (
            <form
              onSubmit={(e) => void handleSaveClass(e)}
              className="rounded-lg border border-[#BEC9C6] bg-white p-5 space-y-3"
            >
              <h2 className="text-base font-semibold text-[#191C1C]">
                {editingId ? 'Cập nhật Lớp SV' : 'Tạo Lớp SV mới'}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sc-cls-code"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Mã Lớp SV
                  </label>
                  <input
                    id="sc-cls-code"
                    type="text"
                    value={clsCode}
                    onChange={(e) => setClsCode(e.target.value)}
                    placeholder="ĐD 19A"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base uppercase focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-sm"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="sc-cls-size"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Sĩ số
                  </label>
                  <input
                    id="sc-cls-size"
                    type="number"
                    min={0}
                    max={10000}
                    value={clsSize}
                    onChange={(e) => setClsSize(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base tabular-nums focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-sm"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label
                    htmlFor="sc-cls-name"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Tên Lớp SV
                  </label>
                  <input
                    id="sc-cls-name"
                    type="text"
                    value={clsName}
                    onChange={(e) => setClsName(e.target.value)}
                    placeholder="Điều dưỡng 19A"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-sm"
                    required
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingClass}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {savingClass ? 'Đang lưu...' : editingId ? 'Lưu cập nhật' : 'Tạo Lớp SV'}
                </button>
                {editingId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setClsCode('');
                      setClsName('');
                      setClsSize('32');
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-3.5 py-2 text-sm text-[#3F4947]"
                  >
                    Hủy
                  </button>
                ) : null}
              </div>
            </form>
          ) : (
            <div className="rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-4 text-xs text-[#3F4947]">
              Chỉ tài khoản <strong>Owner</strong> mới được import CSV/TSV hoặc tạo/sửa/xóa Lớp SV gốc. Giảng viên có quyền Accept hoặc cấm tài khoản sinh viên.
            </div>
          )}

          <div className="rounded-lg border border-[#BEC9C6] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#191C1C] tabular-nums">
              Danh sách Lớp SV ({classes.length})
            </h2>
            {loading ? (
              <p className="mt-3 text-xs text-[#3F4947]">Đang tải...</p>
            ) : classes.length === 0 ? (
              <p className="mt-3 text-xs text-[#3F4947]">Chưa có Lớp SV nào.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {classes.map((sc) => {
                  const selected = sc.id === selectedClassId;
                  return (
                    <div
                      key={sc.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border p-3 transition-colors ${selected
                          ? 'border-[#00443E] bg-[#CAE5E0]'
                          : 'border-[#ECEEED] bg-white hover:bg-[#F8FAF8]'
                        }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedClassId(sc.id)}
                        className="min-h-[44px] min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#00443E]">
                            {sc.code}
                          </span>
                          <span className="truncate text-sm font-medium text-[#191C1C]">
                            {sc.name}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#3F4947] tabular-nums">
                          Sĩ số: <strong>{sc.declaredSize}</strong> · Hoạt động:{' '}
                          <strong className="text-[#00443E]">{sc.accountCount}</strong>
                        </p>
                      </button>
                      {canManageRoster ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(sc.id);
                              setClsCode(sc.code);
                              setClsName(sc.name);
                              setClsSize(String(sc.declaredSize));
                            }}
                            aria-label={`Sửa ${sc.code}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#3F4947] hover:bg-white hover:text-[#191C1C]"
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteClass(sc)}
                            aria-label={`Xóa ${sc.code}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#A30E0E] hover:bg-white"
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

        {/* Right: Thành viên Lớp SV & Paste nhanh */}
        <div className="min-w-0 space-y-4 lg:col-span-8">
          {selectedClass ? (
            <>
              {canManageRoster ? (
                <div className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#191C1C]">
                      Lớp {selectedClass.code} — {selectedClass.name}
                    </h2>
                    <span className="text-xs font-medium text-[#3F4947] tabular-nums">
                      <strong className="text-[#00443E]">{selectedClass.accountCount}</strong>/{selectedClass.declaredSize} hoạt động
                      {pendingCount > 0 ? (
                        <>
                          {' '}· <strong className="text-[#602E19]">{pendingCount} chờ duyệt</strong>
                        </>
                      ) : null}
                    </span>
                  </div>

                  {/* Single Add */}
                  <form onSubmit={(e) => void handleAddMember(e)} className="grid gap-2 sm:grid-cols-4">
                    <input
                      type="text"
                      aria-label="Mã sinh viên"
                      value={mCode}
                      onChange={(e) => setMCode(e.target.value)}
                      placeholder="Mã SV (VD: 241010001)"
                      className="min-h-[44px] rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-sm"
                      required
                    />
                    <input
                      type="text"
                      aria-label="Họ và tên sinh viên"
                      value={mName}
                      onChange={(e) => setMName(e.target.value)}
                      placeholder="Họ Tên hoặc Họ, Tên"
                      className="min-h-[44px] rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-sm"
                      required
                    />
                    <input
                      type="email"
                      aria-label="Email Google sinh viên"
                      value={mEmail}
                      onChange={(e) => setMEmail(e.target.value)}
                      placeholder="Email Google"
                      className="min-h-[44px] rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-sm"
                      required
                    />
                    <button
                      type="submit"
                      disabled={addingMember}
                      className="min-h-[44px] rounded-lg bg-[#00443E] px-3 text-sm font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50"
                    >
                      {addingMember ? 'Đang thêm...' : '+ Thêm 1 SV'}
                    </button>
                  </form>

                  {/* Quick paste for selected class (3-col or 4-col UMS TSV/CSV) */}
                  <div className="border-t border-[#ECEEED] pt-3 space-y-2">
                    <label
                      htmlFor="sc-bulk-paste"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#191C1C]"
                    >
                      <ClipboardPaste className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                      Dán nhanh vào lớp {selectedClass.code} (Mã SV · Họ lót · Tên · Email hoặc Mã SV, Họ Tên, Email)
                    </label>
                    <textarea
                      id="sc-bulk-paste"
                      rows={3}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={'241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn\n241010005, Nguyễn Văn An, nguyenvanan@gmail.com'}
                      className="w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-2.5 font-mono text-base focus:border-[#00443E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00443E]/20 sm:text-xs"
                    />
                    {bulkPreview && bulkPreview.errors.length > 0 ? (
                      <div className="rounded-md border border-[#A30E0E] bg-[#FFDAD6] p-2 text-xs text-[#93000A]">
                        {bulkPreview.errors.slice(0, 5).map((err) => (
                          <p key={err.lineNumber}>{err.message}</p>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-[#3F4947] tabular-nums">
                        {bulkPreview
                          ? `Nhận diện ${bulkPreview.members.length} dòng hợp lệ, ${bulkPreview.errors.length} dòng lỗi.`
                          : 'Hỗ trợ ngăn cách dấu phẩy (,), chấm phẩy (;) hoặc Tab.'}
                      </span>
                      <button
                        type="button"
                        disabled={
                          bulkSaving ||
                          !bulkPreview ||
                          bulkPreview.members.length === 0 ||
                          bulkPreview.errors.length > 0
                        }
                        onClick={() => void handleBulkPaste()}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#00443E] bg-white px-3.5 py-2 text-xs font-medium text-[#00443E] hover:bg-[#CAE5E0] disabled:opacity-50"
                      >
                        {bulkSaving ? 'Đang nạp...' : `Nạp ${bulkPreview?.members.length ?? 0} sinh viên`}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="rounded-lg border border-[#BEC9C6] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#191C1C] tabular-nums">
                    Thành viên lớp {selectedClass.code} ({members.length})
                  </h3>

                  {pendingCount > 0 ? (
                    <button
                      type="button"
                      disabled={acceptingAll}
                      onClick={() => void handleAcceptAllPending()}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      {acceptingAll ? 'Đang duyệt...' : `Accept cả lớp (${pendingCount})`}
                    </button>
                  ) : null}
                </div>

                {membersLoading ? (
                  <p className="mt-3 text-xs text-[#3F4947]">Đang tải danh sách...</p>
                ) : members.length === 0 ? (
                  <p className="mt-3 text-xs text-[#3F4947]">
                    Chưa có sinh viên nào trong Lớp SV này.
                  </p>
                ) : (
                  <>
                    {/* Desktop table */}
                    <div className="mt-3 hidden overflow-x-auto md:block" data-testid="student-class-members-table-wrap">
                      <table className="w-full text-left text-xs tabular-nums">
                        <thead className="border-b border-[#ECEEED] text-[#3F4947]">
                          <tr>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Mã SV</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Họ (+ chữ lót)</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Tên</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Email</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Trạng thái</th>
                            <th className="py-2 text-right font-medium whitespace-nowrap">Thao tác</th>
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
                              <td className="max-w-[140px] truncate py-2.5 pr-2 font-mono text-[#3F4947]" title={m.email}>
                                {m.email}
                              </td>
                              <td className="py-2.5 pr-2 whitespace-nowrap">
                                <span
                                  className={`font-semibold ${m.status === 'active'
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
                                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${m.status === 'active'
                                        ? 'border-[#A30E0E] text-[#A30E0E] hover:bg-[#FFDAD6]'
                                        : 'border-[#BEC9C6] text-[#00443E] hover:bg-[#CAE5E0]'
                                      }`}
                                  >
                                    {m.status === 'active' ? (
                                      <>
                                        <Ban className="h-3 w-3" aria-hidden="true" /> Cấm
                                      </>
                                    ) : (
                                      <>
                                        <ShieldCheck className="h-3 w-3" aria-hidden="true" /> Accept
                                      </>
                                    )}
                                  </button>
                                  {canManageRoster ? (
                                    <button
                                      type="button"
                                      onClick={() => setPendingDeleteMember(m)}
                                      aria-label={`Xóa ${m.studentCode}`}
                                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#A30E0E] hover:bg-[#FFDAD6]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile list */}
                    <div className="mt-3 divide-y divide-[#ECEEED] md:hidden">
                      {pagedMembers.items.map((m) => (
                        <div key={m.id} className="py-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#191C1C]">{m.fullName}</p>
                              <p className="font-mono text-xs text-[#3F4947] tabular-nums">
                                {m.studentCode} · <span className="break-all">{m.email}</span>
                              </p>
                            </div>
                            <span
                              className={`shrink-0 text-xs font-semibold ${m.status === 'active'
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
                              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium ${m.status === 'active'
                                  ? 'border-[#A30E0E] text-[#A30E0E]'
                                  : 'border-[#BEC9C6] text-[#00443E]'
                                }`}
                            >
                              {m.status === 'active' ? (
                                <>
                                  <Ban className="h-3.5 w-3.5" aria-hidden="true" /> Cấm
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Accept
                                </>
                              )}
                            </button>
                            {canManageRoster ? (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteMember(m)}
                                aria-label={`Xóa ${m.studentCode}`}
                                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#A30E0E] px-3.5 text-xs font-medium text-[#A30E0E]"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Xóa
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>

                    {pagedMembers.totalPages > 1 ? (
                      <div className="mt-4">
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
            </>
          ) : (
            <div className="rounded-lg border border-[#BEC9C6] bg-white p-6 text-sm text-[#3F4947]">
              Chọn, tạo mới hoặc import CSV một Lớp SV để quản lý danh sách sinh viên.
            </div>
          )}
        </div>
      </div>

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
