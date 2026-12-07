import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ClipboardPaste,
  Edit3,
  FileSpreadsheet,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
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
        `Đã import ${res.addedCount} sinh viên (${statusText}) và đồng bộ sang Accept List.${createdInfo}${
          res.skippedDuplicates.length > 0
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
    try {
      await dataService.deleteStudentClass(sc.id);
      setNotice(`Đã xóa Lớp SV ${sc.code}.`);
      await loadClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa Lớp SV.');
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
    try {
      await dataService.deleteStudentClassMember(selectedClassId, member.id);
      setNotice(`Đã xóa sinh viên ${member.studentCode} khỏi Lớp SV.`);
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa sinh viên.');
    }
  };

  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? null;

  return (
    <div className="space-y-6">
      {notice ? (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#C6E4DC] bg-[#EBF5F3] px-4 py-3 text-sm text-[#0B5D56]"
          role="status"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          {syncedToAllowlist ? (
            <Link
              to="/teacher/allowlist"
              className="text-xs font-semibold underline underline-offset-2 hover:text-[#084741]"
            >
              Mở Accept List
            </Link>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div
          className="flex items-center gap-2 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {canManageRoster ? (
        <section
          aria-labelledby="roster-4col-heading"
          className="rounded-xl border border-[#DFE6E3] bg-white p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <h2
              id="roster-4col-heading"
              className="flex items-center gap-2 text-base font-semibold text-[#172422]"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
              Import / Dán danh sách cả lớp (CSV / TSV từ UMS)
            </h2>
            <p className="text-xs leading-relaxed text-[#5A6B68]">
              Hỗ trợ dán trực tiếp từ UMS (<span className="font-mono text-[#172422]">Lớp SV · Mã SV · Họ lót · Tên · Email</span>) hoặc CSV (<span className="font-mono text-[#172422]">Lớp SV, Họ Tên, Mã SV, Email</span> / <span className="font-mono text-[#172422]">Họ, Tên</span>). Tự động tách <strong className="text-[#172422]">Họ (+ chữ lót)</strong> &amp; <strong className="text-[#172422]">Tên</strong> thống nhất, tạo Lớp SV mới nếu chưa có và đồng bộ sang Accept List.
            </p>
          </div>

          <div className="flex flex-col gap-3 border-t border-[#EBF0EE] pt-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                id="roster-csv-file-input"
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onChange={handleSelectCsvFile}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DFE6E3] bg-white px-3 text-xs font-medium text-[#172422] hover:bg-[#F6F8F7] whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5 text-[#0B5D56]" aria-hidden="true" />
                Chọn tệp CSV / TSV
              </button>
              <button
                type="button"
                onClick={() => {
                  setCsvText(SAMPLE_ROSTER_UMS_TSV);
                  setCsvFileName(null);
                  setError(null);
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#DFE6E3] bg-white px-3 text-xs font-medium text-[#0B5D56] hover:bg-[#EBF5F3] whitespace-nowrap"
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
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#DFE6E3] bg-white px-3 text-xs font-medium text-[#5A6B68] hover:bg-[#F6F8F7] hover:text-[#172422] whitespace-nowrap"
              >
                Mẫu CSV (Họ Tên)
              </button>
              {csvFileName ? (
                <span className="text-xs text-[#5A6B68]">
                  Tệp: <strong className="text-[#172422]">{csvFileName}</strong>
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <span className="text-xs font-medium text-[#172422]">
                Trạng thái ban đầu:
              </span>
              <div
                className="inline-flex items-center gap-1 rounded-lg bg-[#EBF0EE] p-1"
                role="group"
                aria-label="Trạng thái ban đầu khi import danh sách lớp"
              >
                <button
                  type="button"
                  onClick={() => setInitialStatus('pending')}
                  className={`min-h-[44px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    initialStatus === 'pending'
                      ? 'bg-white text-[#B45309]'
                      : 'text-[#5A6B68] hover:text-[#172422]'
                  }`}
                >
                  Chờ duyệt
                </button>
                <button
                  type="button"
                  onClick={() => setInitialStatus('active')}
                  className={`min-h-[44px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    initialStatus === 'active'
                      ? 'bg-white text-[#0B5D56]'
                      : 'text-[#5A6B68] hover:text-[#172422]'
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
              className="w-full rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-3 font-mono text-base text-[#172422] focus:border-[#0B5D56] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-xs"
            />
          </div>

          {rosterPreview ? (
            <div className="space-y-3 border-t border-[#EBF0EE] pt-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A6B68] tabular-nums">
                <span>
                  <strong className="text-[#0B5D56]">{rosterPreview.rows.length}</strong> dòng hợp lệ
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className={rosterPreview.errors.length > 0 ? 'text-[#B91C1C]' : 'text-[#172422]'}>
                    {rosterPreview.errors.length}
                  </strong>{' '}
                  dòng lỗi
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-[#172422]">{rosterClassStats.length}</strong> Lớp SV
                </span>
              </div>

              {rosterClassStats.length > 0 ? (
                <div className="flex flex-wrap gap-2 text-xs">
                  {rosterClassStats.map((cls) => (
                    <div
                      key={cls.code}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#DFE6E3] bg-[#F6F8F7] px-2.5 py-1 text-[#172422] tabular-nums"
                    >
                      <span className="font-mono font-semibold text-[#0B5D56]">{cls.code}</span>
                      <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                      <span>{cls.count} SV</span>
                      <span aria-hidden="true" className="text-[#94A3B8]">·</span>
                      <span className={cls.isNew ? 'font-medium text-[#B45309]' : 'text-[#5A6B68]'}>
                        {cls.isNew ? 'Sẽ tạo lớp mới' : 'Lớp đã tồn tại'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {rosterPreview.errors.length > 0 ? (
                <div
                  className="rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] space-y-1"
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
                <div className="overflow-x-auto rounded-lg border border-[#EBF0EE]">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead className="border-b border-[#EBF0EE] bg-[#F6F8F7] text-[#5A6B68]">
                      <tr>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Lớp SV</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Mã SV</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Họ (+ chữ lót)</th>
                        <th className="px-3 py-2 font-medium whitespace-nowrap">Tên</th>
                        <th className="px-3 py-2 font-medium">Email</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EBF0EE]">
                      {rosterPreview.rows.slice(0, 8).map((row) => (
                        <tr key={`${row.lineNumber}-${row.email}`}>
                          <td className="px-3 py-2 font-mono font-semibold text-[#0B5D56] whitespace-nowrap">
                            {row.classCode}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#172422] whitespace-nowrap">
                            {row.studentCode}
                          </td>
                          <td className="px-3 py-2 text-[#172422] whitespace-nowrap">
                            {row.lastName || '—'}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#172422] whitespace-nowrap">
                            {row.firstName}
                          </td>
                          <td className="px-3 py-2 font-mono text-[#5A6B68]">{row.email}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {rosterPreview.rows.length > 8 ? (
                    <p className="border-t border-[#EBF0EE] bg-[#F6F8F7] px-3 py-1.5 text-[11px] text-[#5A6B68]">
                      Hiển thị 8/{rosterPreview.rows.length} dòng đầu tiên.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-[#5A6B68]">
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
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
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
              className="rounded-xl border border-[#DFE6E3] bg-white p-5 space-y-3"
            >
              <h2 className="text-base font-semibold text-[#172422]">
                {editingId ? 'Cập nhật Lớp SV' : 'Tạo Lớp SV mới'}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="sc-cls-code"
                    className="block text-xs font-medium text-[#5A6B68]"
                  >
                    Mã Lớp SV
                  </label>
                  <input
                    id="sc-cls-code"
                    type="text"
                    value={clsCode}
                    onChange={(e) => setClsCode(e.target.value)}
                    placeholder="ĐD 19A"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] px-3 text-base uppercase focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="sc-cls-size"
                    className="block text-xs font-medium text-[#5A6B68]"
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
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] px-3 text-base tabular-nums focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <label
                    htmlFor="sc-cls-name"
                    className="block text-xs font-medium text-[#5A6B68]"
                  >
                    Tên Lớp SV
                  </label>
                  <input
                    id="sc-cls-name"
                    type="text"
                    value={clsName}
                    onChange={(e) => setClsName(e.target.value)}
                    placeholder="Điều dưỡng 19A"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] px-3 text-base focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
                    required
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingClass}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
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
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-[#DFE6E3] px-3.5 py-2 text-sm text-[#5A6B68]"
                  >
                    Hủy
                  </button>
                ) : null}
              </div>
            </form>
          ) : (
            <div className="rounded-xl border border-[#DFE6E3] bg-[#F6F8F7] p-4 text-xs text-[#5A6B68]">
              Chỉ tài khoản <strong>Owner</strong> mới được import CSV/TSV hoặc tạo/sửa/xóa Lớp SV gốc. Giảng viên có quyền Accept hoặc cấm tài khoản sinh viên.
            </div>
          )}

          <div className="rounded-xl border border-[#DFE6E3] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#172422] tabular-nums">
              Danh sách Lớp SV ({classes.length})
            </h2>
            {loading ? (
              <p className="mt-3 text-xs text-[#5A6B68]">Đang tải...</p>
            ) : classes.length === 0 ? (
              <p className="mt-3 text-xs text-[#5A6B68]">Chưa có Lớp SV nào.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {classes.map((sc) => {
                  const selected = sc.id === selectedClassId;
                  return (
                    <div
                      key={sc.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border p-3 transition-colors ${
                        selected
                          ? 'border-[#0B5D56] bg-[#EBF5F3]'
                          : 'border-[#EBF0EE] bg-white hover:bg-[#F6F8F7]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedClassId(sc.id)}
                        className="min-h-[44px] min-w-0 flex-1 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#0B5D56]">
                            {sc.code}
                          </span>
                          <span className="truncate text-sm font-medium text-[#172422]">
                            {sc.name}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#5A6B68] tabular-nums">
                          Sĩ số: <strong>{sc.declaredSize}</strong> · Hoạt động:{' '}
                          <strong className="text-[#0B5D56]">{sc.accountCount}</strong>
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
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#5A6B68] hover:bg-white hover:text-[#172422]"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteClass(sc)}
                            aria-label={`Xóa ${sc.code}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[#B91C1C] hover:bg-white"
                          >
                            <Trash2 className="h-4 w-4" />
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
                <div className="rounded-xl border border-[#DFE6E3] bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#172422]">
                      Lớp {selectedClass.code} — {selectedClass.name}
                    </h2>
                    <span className="text-xs font-medium text-[#5A6B68] tabular-nums">
                      <strong className="text-[#0B5D56]">{selectedClass.accountCount}</strong>/{selectedClass.declaredSize} hoạt động
                      {pendingCount > 0 ? (
                        <>
                          {' '}· <strong className="text-[#B45309]">{pendingCount} chờ duyệt</strong>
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
                      className="min-h-[44px] rounded-lg border border-[#DFE6E3] px-3 text-base focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
                      required
                    />
                    <input
                      type="text"
                      aria-label="Họ và tên sinh viên"
                      value={mName}
                      onChange={(e) => setMName(e.target.value)}
                      placeholder="Họ Tên hoặc Họ, Tên"
                      className="min-h-[44px] rounded-lg border border-[#DFE6E3] px-3 text-base focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
                      required
                    />
                    <input
                      type="email"
                      aria-label="Email Google sinh viên"
                      value={mEmail}
                      onChange={(e) => setMEmail(e.target.value)}
                      placeholder="Email Google"
                      className="min-h-[44px] rounded-lg border border-[#DFE6E3] px-3 text-base focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
                      required
                    />
                    <button
                      type="submit"
                      disabled={addingMember}
                      className="min-h-[44px] rounded-lg bg-[#0B5D56] px-3 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
                    >
                      {addingMember ? 'Đang thêm...' : '+ Thêm 1 SV'}
                    </button>
                  </form>

                  {/* Quick paste for selected class (3-col or 4-col UMS TSV/CSV) */}
                  <div className="border-t border-[#EBF0EE] pt-3 space-y-2">
                    <label
                      htmlFor="sc-bulk-paste"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#172422]"
                    >
                      <ClipboardPaste className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                      Dán nhanh vào lớp {selectedClass.code} (Mã SV · Họ lót · Tên · Email hoặc Mã SV, Họ Tên, Email)
                    </label>
                    <textarea
                      id="sc-bulk-paste"
                      rows={3}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={'241010001\tNguyễn Thị Kim\tÂn\t241010001@huemed-univ.edu.vn\n241010005, Nguyễn Văn An, nguyenvanan@gmail.com'}
                      className="w-full rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-2.5 font-mono text-base focus:border-[#0B5D56] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-xs"
                    />
                    {bulkPreview && bulkPreview.errors.length > 0 ? (
                      <div className="rounded-md border border-[#F5C6C6] bg-[#FEF2F2] p-2 text-xs text-[#991B1B]">
                        {bulkPreview.errors.slice(0, 5).map((err) => (
                          <p key={err.lineNumber}>{err.message}</p>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-[#5A6B68] tabular-nums">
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
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#0B5D56] bg-white px-3.5 py-2 text-xs font-medium text-[#0B5D56] hover:bg-[#EBF5F3] disabled:opacity-50"
                      >
                        {bulkSaving ? 'Đang nạp...' : `Nạp ${bulkPreview?.members.length ?? 0} sinh viên`}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="rounded-xl border border-[#DFE6E3] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-[#172422] tabular-nums">
                    Thành viên lớp {selectedClass.code} ({members.length})
                  </h3>

                  {pendingCount > 0 ? (
                    <button
                      type="button"
                      disabled={acceptingAll}
                      onClick={() => void handleAcceptAllPending()}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#0B5D56] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#084741] disabled:opacity-50"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      {acceptingAll ? 'Đang duyệt...' : `Accept cả lớp (${pendingCount})`}
                    </button>
                  ) : null}
                </div>

                {membersLoading ? (
                  <p className="mt-3 text-xs text-[#5A6B68]">Đang tải danh sách...</p>
                ) : members.length === 0 ? (
                  <p className="mt-3 text-xs text-[#5A6B68]">
                    Chưa có sinh viên nào trong Lớp SV này.
                  </p>
                ) : (
                  <>
                    {/* Desktop table */}
                    <div className="mt-3 hidden overflow-x-auto md:block" data-testid="student-class-members-table-wrap">
                      <table className="w-full text-left text-xs tabular-nums">
                        <thead className="border-b border-[#EBF0EE] text-[#5A6B68]">
                          <tr>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Mã SV</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Họ (+ chữ lót)</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Tên</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Email</th>
                            <th className="py-2 pr-2 font-medium whitespace-nowrap">Trạng thái</th>
                            <th className="py-2 text-right font-medium whitespace-nowrap">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EBF0EE]">
                          {members.map((m) => (
                            <tr key={m.id}>
                              <td className="py-2.5 pr-2 font-mono font-medium text-[#172422] whitespace-nowrap">
                                {m.studentCode}
                              </td>
                              <td className="py-2.5 pr-2 text-[#5A6B68] whitespace-nowrap">
                                {m.lastName || '—'}
                              </td>
                              <td className="py-2.5 pr-2 font-medium text-[#172422] whitespace-nowrap">
                                {m.firstName || m.fullName}
                              </td>
                              <td className="max-w-[140px] truncate py-2.5 pr-2 font-mono text-[#5A6B68]" title={m.email}>
                                {m.email}
                              </td>
                              <td className="py-2.5 pr-2 whitespace-nowrap">
                                <span
                                  className={`font-semibold ${
                                    m.status === 'active'
                                      ? 'text-[#0B5D56]'
                                      : m.status === 'pending'
                                        ? 'text-[#B45309]'
                                        : 'text-[#B91C1C]'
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
                                    className={`inline-flex min-h-[32px] items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                                      m.status === 'active'
                                        ? 'border-[#F5C6C6] text-[#B91C1C] hover:bg-[#FEF2F2]'
                                        : 'border-[#C6E4DC] text-[#0B5D56] hover:bg-[#EBF5F3]'
                                    }`}
                                  >
                                    {m.status === 'active' ? (
                                      <>
                                        <Ban className="h-3 w-3" /> Cấm
                                      </>
                                    ) : (
                                      <>
                                        <ShieldCheck className="h-3 w-3" /> Accept
                                      </>
                                    )}
                                  </button>
                                  {canManageRoster ? (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteMember(m)}
                                      aria-label={`Xóa ${m.studentCode}`}
                                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#B91C1C] hover:bg-[#FEF2F2]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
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
                    <div className="mt-3 divide-y divide-[#EBF0EE] md:hidden">
                      {members.map((m) => (
                        <div key={m.id} className="py-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#172422]">{m.fullName}</p>
                              <p className="font-mono text-xs text-[#5A6B68] tabular-nums">
                                {m.studentCode} · <span className="break-all">{m.email}</span>
                              </p>
                            </div>
                            <span
                              className={`shrink-0 text-xs font-semibold ${
                                m.status === 'active'
                                  ? 'text-[#0B5D56]'
                                  : m.status === 'pending'
                                    ? 'text-[#B45309]'
                                    : 'text-[#B91C1C]'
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
                              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium ${
                                m.status === 'active'
                                  ? 'border-[#F5C6C6] text-[#B91C1C]'
                                  : 'border-[#C6E4DC] text-[#0B5D56]'
                              }`}
                            >
                              {m.status === 'active' ? (
                                <>
                                  <Ban className="h-3.5 w-3.5" /> Cấm
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="h-3.5 w-3.5" /> Accept
                                </>
                              )}
                            </button>
                            {canManageRoster ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteMember(m)}
                                aria-label={`Xóa ${m.studentCode}`}
                                className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#F5C6C6] px-3.5 text-xs font-medium text-[#B91C1C]"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Xóa
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-[#DFE6E3] bg-white p-6 text-sm text-[#5A6B68]">
              Chọn, tạo mới hoặc import CSV một Lớp SV để quản lý danh sách sinh viên.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
