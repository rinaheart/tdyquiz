import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ClipboardPaste,
  Edit3,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
import type { StudentClass, StudentClassMember } from '../../../types/domain';
import { validateAndParseStudentMemberLines } from '../../../utils/lessonParser';

export function StudentClassesTab() {
  const { user, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';

  const [classes, setClasses] = useState<StudentClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [members, setMembers] = useState<StudentClassMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [membersLoading, setMembersLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create / Edit Lớp SV state (Owner only)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [clsCode, setClsCode] = useState('');
  const [clsName, setClsName] = useState('');
  const [clsSize, setClsSize] = useState('32');
  const [savingClass, setSavingClass] = useState(false);

  // Add 1 member state (Owner only)
  const [mCode, setMCode] = useState('');
  const [mName, setMName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  // Bulk paste state (Owner only)
  const [bulkText, setBulkText] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);

  const loadClasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await dataService.listStudentClasses();
      setClasses(list);
      setSelectedClassId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Lớp SV.');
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

  const bulkPreview = bulkText.trim()
    ? validateAndParseStudentMemberLines(bulkText)
    : null;

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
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
        setNotice(`Đã cập nhật Lớp SV ${clsCode.trim().toUpperCase()}.`);
      } else {
        const created = await dataService.createStudentClass({
          code: clsCode.trim(),
          name: clsName.trim(),
          declaredSize,
        });
        setSelectedClassId(created.id);
        setNotice(`Đã tạo Lớp SV ${created.code}.`);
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
      setNotice(`Đã thêm sinh viên ${created.studentCode} (${created.email}).`);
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
    try {
      setBulkSaving(true);
      const res = await dataService.bulkAddStudentClassMembers(selectedClassId, bulkText);
      setBulkText('');
      setNotice(
        `Đã nạp ${res.added.length} sinh viên (bỏ qua ${res.skippedDuplicates.length} trùng lặp, ${res.errors.length} dòng lỗi).`,
      );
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
    const nextStatus = member.status === 'active' ? 'blocked' : 'active';
    try {
      await dataService.updateStudentClassMember(selectedClassId, member.id, {
        status: nextStatus,
      });
      setNotice(
        nextStatus === 'blocked'
          ? `Đã cấm Gmail ${member.email} trong Lớp SV.`
          : `Đã kích hoạt Gmail ${member.email} trong Lớp SV.`,
      );
      await Promise.all([loadClasses(), loadMembers(selectedClassId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái sinh viên.');
    }
  };

  const handleDeleteMember = async (member: StudentClassMember) => {
    if (!selectedClassId) return;
    setError(null);
    setNotice(null);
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
          className="flex items-center gap-2 rounded-lg border border-[#C6E4DC] bg-[#EBF5F3] px-4 py-3 text-sm text-[#0B5D56]"
          role="status"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Danh sách & Form Lớp SV */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          {isOwner ? (
            <form
              onSubmit={(e) => void handleSaveClass(e)}
              className="rounded-xl border border-[#DFE6E3] bg-white p-5 space-y-3"
            >
              <h2 className="text-base font-semibold text-[#172422]">
                {editingId ? 'Cập nhật Lớp SV' : 'Tạo Lớp SV mới (Owner)'}
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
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
                    placeholder="DD25A"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DFE6E3] px-3 text-sm uppercase focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                    required
                  />
                </div>
                <div>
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
                    placeholder="Điều dưỡng K25A"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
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
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                    required
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingClass}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B5D56] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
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
                    className="inline-flex min-h-[38px] items-center rounded-lg border border-[#DFE6E3] px-3 py-1.5 text-sm text-[#5A6B68]"
                  >
                    Hủy
                  </button>
                ) : null}
              </div>
            </form>
          ) : (
            <div className="rounded-xl border border-[#DFE6E3] bg-[#F6F8F7] p-4 text-xs text-[#5A6B68]">
              Chỉ tài khoản <strong>Owner</strong> mới được tạo/sửa/xóa Lớp SV gốc. Giảng viên có quyền chấp nhận hoặc cấm Gmail sinh viên.
            </div>
          )}

          <div className="rounded-xl border border-[#DFE6E3] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#172422]">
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
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#0B5D56]">
                            {sc.code}
                          </span>
                          <span className="text-sm font-medium text-[#172422]">{sc.name}</span>
                        </div>
                        <p className="mt-1 text-xs text-[#5A6B68]">
                          Sĩ số: <strong>{sc.declaredSize}</strong> · Số tài khoản:{' '}
                          <strong className="text-[#0B5D56]">{sc.accountCount}</strong>
                        </p>
                      </button>
                      {isOwner ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(sc.id);
                              setClsCode(sc.code);
                              setClsName(sc.name);
                              setClsSize(String(sc.declaredSize));
                            }}
                            aria-label={`Sửa ${sc.code}`}
                            className="rounded p-1.5 text-[#5A6B68] hover:bg-white hover:text-[#172422]"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteClass(sc)}
                            aria-label={`Xóa ${sc.code}`}
                            className="rounded p-1.5 text-[#B91C1C] hover:bg-white"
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
        <div className="min-w-0 space-y-4 lg:col-span-7">
          {selectedClass ? (
            <>
              {isOwner ? (
                <div className="rounded-xl border border-[#DFE6E3] bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#172422]">
                      Danh sách SV lớp {selectedClass.code} — {selectedClass.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#EBF5F3] px-2.5 py-0.5 text-xs font-medium text-[#0B5D56]">
                      <Users className="h-3.5 w-3.5" aria-hidden="true" />
                      {selectedClass.accountCount}/{selectedClass.declaredSize} tài khoản
                    </span>
                  </div>

                  {/* Single Add */}
                  <form onSubmit={(e) => void handleAddMember(e)} className="grid gap-2 sm:grid-cols-4">
                    <input
                      type="text"
                      aria-label="Mã sinh viên"
                      value={mCode}
                      onChange={(e) => setMCode(e.target.value)}
                      placeholder="Mã SV (VD: DD25001)"
                      className="min-h-[38px] rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                      required
                    />
                    <input
                      type="text"
                      aria-label="Họ và tên sinh viên"
                      value={mName}
                      onChange={(e) => setMName(e.target.value)}
                      placeholder="Họ và tên"
                      className="min-h-[38px] rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                      required
                    />
                    <input
                      type="email"
                      aria-label="Email Google sinh viên"
                      value={mEmail}
                      onChange={(e) => setMEmail(e.target.value)}
                      placeholder="Email Google"
                      className="min-h-[38px] rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                      required
                    />
                    <button
                      type="submit"
                      disabled={addingMember}
                      className="min-h-[38px] rounded-lg bg-[#0B5D56] px-3 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
                    >
                      {addingMember ? 'Đang thêm...' : '+ Thêm 1 SV'}
                    </button>
                  </form>

                  {/* Bulk Paste */}
                  <div className="border-t border-[#EBF0EE] pt-3 space-y-2">
                    <label
                      htmlFor="sc-bulk-paste"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#172422]"
                    >
                      <ClipboardPaste className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                      Dán nhanh hàng loạt (mỗi dòng: Mã SV, Họ tên, Email)
                    </label>
                    <textarea
                      id="sc-bulk-paste"
                      rows={4}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={'DD25001, Nguyễn Văn A, nva@gmail.com\nDD25002, Trần Thị B, ttb@gmail.com'}
                      className="w-full rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-2.5 font-mono text-xs focus:border-[#0B5D56] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                    />
                    {bulkPreview && bulkPreview.errors.length > 0 ? (
                      <div className="rounded-md border border-[#F5C6C6] bg-[#FEF2F2] p-2 text-xs text-[#991B1B]">
                        {bulkPreview.errors.slice(0, 5).map((err) => (
                          <p key={err.lineNumber}>{err.message}</p>
                        ))}
                      </div>
                    ) : null}
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-[#5A6B68]">
                        {bulkPreview
                          ? `Nhận diện ${bulkPreview.members.length} dòng hợp lệ, ${bulkPreview.errors.length} dòng lỗi.`
                          : 'Hỗ trợ ngăn cách dấu phẩy (,), chấm phẩy (;) hoặc Tab.'}
                      </span>
                      <button
                        type="button"
                        disabled={bulkSaving || !bulkPreview || bulkPreview.members.length === 0 || bulkPreview.errors.length > 0}
                        onClick={() => void handleBulkPaste()}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#0B5D56] bg-white px-3 py-1 text-xs font-medium text-[#0B5D56] hover:bg-[#EBF5F3] disabled:opacity-50"
                      >
                        {bulkSaving ? 'Đang nạp...' : `Nạp ${bulkPreview?.members.length ?? 0} sinh viên`}
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="rounded-xl border border-[#DFE6E3] bg-white p-5">
                <h3 className="text-sm font-semibold text-[#172422]">
                  Thành viên lớp {selectedClass.code} ({members.length})
                </h3>
                {membersLoading ? (
                  <p className="mt-3 text-xs text-[#5A6B68]">Đang tải danh sách...</p>
                ) : members.length === 0 ? (
                  <p className="mt-3 text-xs text-[#5A6B68]">Chưa có sinh viên nào trong Lớp SV này.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#EBF0EE] text-[#5A6B68]">
                        <tr>
                          <th className="py-2 pr-3 font-medium">Mã SV</th>
                          <th className="py-2 pr-3 font-medium">Họ tên</th>
                          <th className="py-2 pr-3 font-medium">Email Gmail</th>
                          <th className="py-2 pr-3 font-medium">Trạng thái</th>
                          <th className="py-2 text-right font-medium">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBF0EE]">
                        {members.map((m) => (
                          <tr key={m.id}>
                            <td className="py-2 pr-3 font-mono font-medium text-[#172422]">
                              {m.studentCode}
                            </td>
                            <td className="py-2 pr-3 text-[#172422]">{m.fullName}</td>
                            <td className="py-2 pr-3 font-mono text-[#5A6B68]">{m.email}</td>
                            <td className="py-2 pr-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                  m.status === 'active'
                                    ? 'bg-[#EBF5F3] text-[#0B5D56]'
                                    : 'bg-[#FEF2F2] text-[#B91C1C]'
                                }`}
                              >
                                {m.status === 'active' ? 'Hoạt động' : 'Đã cấm'}
                              </span>
                            </td>
                            <td className="py-2 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleMemberStatus(m)}
                                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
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
                                {isOwner ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteMember(m)}
                                    aria-label={`Xóa ${m.studentCode}`}
                                    className="rounded p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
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
                )}
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-[#DFE6E3] bg-white p-6 text-sm text-[#5A6B68]">
              Chọn hoặc tạo một Lớp SV ở bên trái để quản lý danh sách sinh viên.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
