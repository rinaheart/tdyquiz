import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Lock,
  LockOpen,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
import { ModalDialog } from '../../../components/common/ModalDialog';
import type {
  Course,
  CourseSection,
  SectionEnrollment,
  StudentClass,
  StudentClassMember,
} from '../../../types/domain';

export function CourseSectionsTab() {
  const { user, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';

  const [sections, setSections] = useState<CourseSection[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [studentClasses, setStudentClasses] = useState<StudentClass[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [enrollments, setEnrollments] = useState<SectionEnrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrollLoading, setEnrollLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Section form (Owner only)
  const [secCode, setSecCode] = useState('');
  const [secName, setSecName] = useState('');
  const [secCourseId, setSecCourseId] = useState('');
  const [secSize, setSecSize] = useState('32');
  const [creatingSec, setCreatingSec] = useState(false);

  // Enroll from Lớp SV modal (Owner only)
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [sourceClassId, setSourceClassId] = useState('');
  const [sourceMembers, setSourceMembers] = useState<StudentClassMember[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [enrolling, setEnrolling] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [secList, courseList, scList] = await Promise.all([
        dataService.listCourseSections(),
        dataService.listTeacherCourses(),
        dataService.listStudentClasses(),
      ]);
      setSections(secList);
      setCourses(courseList);
      setStudentClasses(scList);
      setSecCourseId((prev) => prev || courseList[0]?.id || '');
      setSourceClassId((prev) => prev || scList[0]?.id || '');
      setSelectedSectionId((prev) =>
        prev && secList.some((s) => s.id === prev) ? prev : (secList[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Lớp học phần.');
    } finally {
      setLoading(false);
    }
  }, [dataService]);

  const loadEnrollments = useCallback(
    async (sectionId: string) => {
      if (!sectionId) {
        setEnrollments([]);
        return;
      }
      setEnrollLoading(true);
      try {
        const list = await dataService.listSectionEnrollments(sectionId);
        setEnrollments(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách sinh viên LHP.');
      } finally {
        setEnrollLoading(false);
      }
    },
    [dataService],
  );

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (selectedSectionId) {
      void loadEnrollments(selectedSectionId);
    } else {
      setEnrollments([]);
    }
  }, [selectedSectionId, loadEnrollments]);

  useEffect(() => {
    if (!enrollModalOpen || !sourceClassId) {
      setSourceMembers([]);
      setSelectedMemberIds([]);
      return;
    }
    void dataService.listStudentClassMembers(sourceClassId).then((list) => {
      setSourceMembers(list);
      setSelectedMemberIds([]);
    });
  }, [enrollModalOpen, sourceClassId, dataService]);

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const declaredSize = Number(secSize);
    if (!secCode.trim() || !secName.trim() || !secCourseId) {
      setError('Vui lòng nhập Mã LHP, Tên LHP và chọn Học phần.');
      return;
    }
    try {
      setCreatingSec(true);
      const created = await dataService.createCourseSection({
        code: secCode.trim(),
        name: secName.trim(),
        courseId: secCourseId,
        declaredSize: Number.isInteger(declaredSize) && declaredSize >= 0 ? declaredSize : 0,
      });
      setSecCode('');
      setSecName('');
      setSecSize('32');
      setSelectedSectionId(created.id);
      setNotice(`Đã tạo Lớp học phần ${created.code} — ${created.name}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo Lớp học phần.');
    } finally {
      setCreatingSec(false);
    }
  };

  const handleDeleteSection = async (sec: CourseSection) => {
    setError(null);
    setNotice(null);
    try {
      await dataService.deleteCourseSection(sec.id);
      setNotice(`Đã xóa Lớp học phần ${sec.code}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa Lớp học phần.');
    }
  };

  const handleEnrollFromClass = async (mode: 'all' | 'selected') => {
    if (!selectedSectionId || !sourceClassId) return;
    setError(null);
    setNotice(null);
    try {
      setEnrolling(true);
      const res = await dataService.enrollSectionFromClass(selectedSectionId, {
        studentClassId: sourceClassId,
        mode,
        ...(mode === 'selected' ? { memberIds: selectedMemberIds } : {}),
      });
      setEnrollModalOpen(false);
      setNotice(
        `Đã gán ${res.enrolled.length} sinh viên vào LHP (bỏ qua ${res.skippedDuplicates.length} trùng email).`,
      );
      await Promise.all([loadOverview(), loadEnrollments(selectedSectionId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gán sinh viên từ Lớp SV.');
    } finally {
      setEnrolling(false);
    }
  };

  const handleUpdateEnrollmentStatus = async (
    enr: SectionEnrollment,
    nextStatus: SectionEnrollment['status'],
  ) => {
    if (!selectedSectionId) return;
    setError(null);
    setNotice(null);
    try {
      await dataService.updateSectionEnrollment(selectedSectionId, enr.id, {
        status: nextStatus,
      });
      setNotice(
        nextStatus === 'active'
          ? `Đã chấp nhận Gmail ${enr.email}.`
          : `Đã cấm Gmail ${enr.email} khỏi LHP.`,
      );
      await Promise.all([loadOverview(), loadEnrollments(selectedSectionId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái ghi danh.');
    }
  };

  const handleDeleteEnrollment = async (enr: SectionEnrollment) => {
    if (!selectedSectionId) return;
    setError(null);
    setNotice(null);
    try {
      await dataService.deleteSectionEnrollment(selectedSectionId, enr.id);
      setNotice(`Đã xóa ${enr.email} khỏi LHP.`);
      await Promise.all([loadOverview(), loadEnrollments(selectedSectionId)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa sinh viên khỏi LHP.');
    }
  };

  const selectedSection = sections.find((s) => s.id === selectedSectionId) ?? null;
  const selectedCourse = selectedSection
    ? courses.find((c) => c.id === selectedSection.courseId) ?? null
    : null;
  const courseLessons = selectedCourse?.courseLessons ?? [];
  const allCourseTopicIds = courseLessons.map((l) => l.backingTopicId);

  const handleToggleSectionTopicAccess = async (topicId: string) => {
    if (!selectedSection) return;
    setError(null);
    setNotice(null);
    const currentList = Array.isArray(selectedSection.unlockedTopicIds)
      ? selectedSection.unlockedTopicIds
      : allCourseTopicIds;
    const exists = currentList.includes(topicId);
    const nextList = exists
      ? currentList.filter((id) => id !== topicId)
      : [...currentList, topicId];
    const normalizedUnlocked =
      nextList.length === allCourseTopicIds.length ? null : nextList;
    try {
      const updated = await dataService.updateCourseSection(selectedSection.id, {
        unlockedTopicIds: normalizedUnlocked,
      });
      setSections((prev) =>
        prev.map((s) => (s.id === updated.id ? updated : s)),
      );
      setNotice(
        normalizedUnlocked === null
          ? `Đã mở quyền toàn bộ bài học cho LHP ${selectedSection.code}.`
          : `Đã cập nhật phân quyền từng bài (${nextList.length}/${allCourseTopicIds.length} bài) cho LHP ${selectedSection.code}.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật quyền bài học cho LHP.',
      );
    }
  };

  const handleToggleEnrollmentTopicAccess = async (
    enr: SectionEnrollment,
    topicId: string,
  ) => {
    if (!selectedSection) return;
    setError(null);
    setNotice(null);
    const lesson = courseLessons.find((l) => l.backingTopicId === topicId);
    const sectionAllowed = Array.isArray(selectedSection.unlockedTopicIds)
      ? selectedSection.unlockedTopicIds.includes(topicId)
      : true;
    if (lesson?.isLocked || !sectionAllowed) {
      setError(
        lesson?.isLocked
          ? 'Bài học này đang bị khóa ở cấp Học phần; quyền cá nhân không thể vượt cấp trên.'
          : 'Bài học này đang bị khóa ở cấp Lớp học phần (LHP); hãy mở ở cấp LHP trước khi cấp cho từng sinh viên.',
      );
      return;
    }
    const baseSectionList = Array.isArray(selectedSection.unlockedTopicIds)
      ? selectedSection.unlockedTopicIds
      : allCourseTopicIds;
    const currentList = Array.isArray(enr.unlockedTopicIds)
      ? enr.unlockedTopicIds.filter((id) => baseSectionList.includes(id))
      : baseSectionList;
    const exists = currentList.includes(topicId);
    const nextList = exists
      ? currentList.filter((id) => id !== topicId)
      : [...currentList, topicId];
    try {
      const updated = await dataService.updateSectionEnrollment(
        selectedSection.id,
        enr.id,
        {
          status: enr.status,
          unlockedTopicIds: nextList,
        },
      );
      setEnrollments((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setNotice(
        `Đã cập nhật quyền truy cập bài học cho SV ${enr.fullName} (${nextList.length}/${allCourseTopicIds.length} bài).`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật phân quyền bài học cho sinh viên.',
      );
    }
  };

  const handleResetEnrollmentTopicAccess = async (enr: SectionEnrollment) => {
    if (!selectedSection) return;
    setError(null);
    setNotice(null);
    try {
      const updated = await dataService.updateSectionEnrollment(
        selectedSection.id,
        enr.id,
        {
          status: enr.status,
          unlockedTopicIds: null,
        },
      );
      setEnrollments((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setNotice(`Đã đặt lại quyền bài học của ${enr.fullName} theo mặc định LHP.`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đặt lại quyền bài học cho sinh viên.',
      );
    }
  };

  return (
    <div className="space-y-6">
      {notice ? (
        <div
          className="flex items-center gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-sm text-[#00443E]"
          role="status"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Form + Danh sách LHP */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          {isOwner ? (
            <form
              onSubmit={(e) => void handleCreateSection(e)}
              className="rounded-lg border border-[#BEC9C6] bg-white p-5 space-y-3"
            >
              <h2 className="text-base font-semibold text-[#191C1C]">
                Tạo Lớp học phần (LHP) mới (Owner)
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cs-sec-code"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Mã LHP
                  </label>
                  <input
                    id="cs-sec-code"
                    type="text"
                    value={secCode}
                    onChange={(e) => setSecCode(e.target.value)}
                    placeholder="LHP-DTH-N1"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#BEC9C6] px-3 text-sm uppercase focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20"
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="cs-sec-size"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Sĩ số
                  </label>
                  <input
                    id="cs-sec-size"
                    type="number"
                    min={0}
                    max={10000}
                    value={secSize}
                    onChange={(e) => setSecSize(e.target.value)}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#BEC9C6] px-3 text-sm focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20"
                    required
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="cs-sec-name"
                  className="block text-xs font-medium text-[#3F4947]"
                >
                  Tên Lớp học phần
                </label>
                <input
                  id="cs-sec-name"
                  type="text"
                  value={secName}
                  onChange={(e) => setSecName(e.target.value)}
                  placeholder="Dịch tễ học & THNCKH - Nhóm 1"
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-[#BEC9C6] px-3 text-sm focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20"
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="cs-sec-course"
                  className="block text-xs font-medium text-[#3F4947]"
                >
                  Thuộc Học phần
                </label>
                <select
                  id="cs-sec-course"
                  value={secCourseId}
                  onChange={(e) => setSecCourseId(e.target.value)}
                  className="mt-1 min-h-[38px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-sm focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20"
                  required
                >
                  <option value="">-- Chọn Học phần --</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingSec}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {creatingSec ? 'Đang tạo...' : 'Tạo Lớp học phần'}
              </button>
            </form>
          ) : (
            <div className="rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-4 text-xs text-[#3F4947]">
              Chỉ <strong>Owner</strong> mới được tạo/xóa LHP và gán danh sách SV. Giảng viên có quyền chấp nhận hoặc cấm Gmail SV trong LHP.
            </div>
          )}

          <div className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5">
            <h2 className="text-sm font-semibold text-[#191C1C]">
              Danh sách Lớp học phần ({sections.length})
            </h2>
            {loading ? (
              <p className="mt-3 text-xs text-[#3F4947]">Đang tải...</p>
            ) : sections.length === 0 ? (
              <p className="mt-3 text-xs text-[#3F4947]">Chưa có Lớp học phần nào.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {sections.map((sec) => {
                  const selected = sec.id === selectedSectionId;
                  return (
                    <div
                      key={sec.id}
                      className={`flex items-center justify-between gap-2 rounded-lg border p-3 transition-colors ${selected
                        ? 'border-[#00443E] bg-[#CAE5E0]'
                        : 'border-[#ECEEED] bg-white hover:bg-[#F8FAF8]'
                        }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedSectionId(sec.id)}
                        className="flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#00443E]">
                            {sec.code}
                          </span>
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#3F4947]">
                            {sec.courseCode}
                          </span>
                        </div>
                        <p className="mt-0.5 text-sm font-medium text-[#191C1C]">{sec.name}</p>
                        <p className="mt-1 text-xs text-[#3F4947]">
                          Sĩ số: <strong>{sec.declaredSize}</strong> · Số tài khoản:{' '}
                          <strong className="text-[#00443E]">{sec.accountCount}</strong>
                        </p>
                      </button>
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteSection(sec)}
                          aria-label={`Xóa ${sec.code}`}
                          className="rounded p-1.5 text-[#A30E0E] hover:bg-white"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Ghi danh & Chọn Lớp SV nguồn */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          {selectedSection ? (
            <div className="rounded-lg border border-[#BEC9C6] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#191C1C]">
                    {selectedSection.code} — {selectedSection.name}
                  </h2>
                  <p className="text-xs text-[#3F4947]">
                    Học phần: <strong>{selectedSection.courseCode}</strong> ({selectedSection.courseTitle})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#CAE5E0] px-2.5 py-1 text-xs font-medium text-[#00443E]">
                    <Users className="h-3.5 w-3.5" />
                    {selectedSection.accountCount}/{selectedSection.declaredSize} tài khoản
                  </span>
                  {isOwner ? (
                    <button
                      type="button"
                      onClick={() => setEnrollModalOpen(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#00443E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0B5D56]"
                    >
                      <UserPlus className="h-4 w-4" />
                      Gán SV từ Lớp SV
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Phân quyền bài học B01..Bxx cấp Lớp học phần (LHP) */}
              {courseLessons.length > 0 ? (
                <div className="rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[#00443E]">
                        Phân quyền truy cập theo từng Bài học cho cả LHP ({courseLessons.length} bài)
                      </p>
                      <p className="text-[11px] text-[#3F4947]">
                        Bấm vào từng mã bài (<code className="font-mono">B01..Bxx</code>) để cấp hoặc thu hồi quyền làm bài cho toàn bộ sinh viên trong LHP này.
                      </p>
                    </div>
                    {Array.isArray(selectedSection.unlockedTopicIds) ? (
                      <button
                        type="button"
                        onClick={() =>
                          void dataService
                            .updateCourseSection(selectedSection.id, {
                              unlockedTopicIds: null,
                            })
                            .then((updated) => {
                              setSections((prev) =>
                                prev.map((s) =>
                                  s.id === updated.id ? updated : s,
                                ),
                              );
                              setNotice(
                                `Đã mở tất cả bài học cho LHP ${selectedSection.code}.`,
                              );
                            })
                        }
                        className="rounded-lg border border-[#00443E] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#00443E] hover:bg-[#CAE5E0]"
                      >
                        Mở tất cả bài
                      </button>
                    ) : (
                      <span className="rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#00443E]">
                        Đang mở tất cả bài học
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {courseLessons.map((lesson) => {
                      const courseLocked = Boolean(lesson.isLocked);
                      const sectionAllowed = Array.isArray(
                        selectedSection.unlockedTopicIds,
                      )
                        ? selectedSection.unlockedTopicIds.includes(
                          lesson.backingTopicId,
                        )
                        : true;
                      const unlocked = !courseLocked && sectionAllowed;
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          disabled={courseLocked}
                          data-testid={`section-lesson-chip-${lesson.lessonCode}`}
                          onClick={() =>
                            void handleToggleSectionTopicAccess(
                              lesson.backingTopicId,
                            )
                          }
                          title={
                            courseLocked
                              ? `${lesson.lessonCode} - ${lesson.lessonName} (Đang khóa ở cấp Học phần)`
                              : `${lesson.lessonCode} - ${lesson.lessonName}`
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${courseLocked
                            ? 'cursor-not-allowed border-[#BEC9C6]/70 bg-[#F2F4F2] text-[#3F4947] opacity-65'
                            : unlocked
                              ? 'border-[#00443E] bg-[#00443E] text-white'
                              : 'border-[#BEC9C6]/85 bg-white text-[#3F4947] hover:border-[#A30E0E] hover:text-[#A30E0E]'
                            }`}
                        >
                          {unlocked ? (
                            <LockOpen className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <Lock className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span className="font-mono">{lesson.lessonCode}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {enrollLoading ? (
                <p className="text-xs text-[#3F4947]">Đang tải danh sách sinh viên...</p>
              ) : enrollments.length === 0 ? (
                <p className="text-xs text-[#3F4947]">
                  LHP chưa có sinh viên nào. Nhấn &quot;Gán SV từ Lớp SV&quot; để nạp toàn bộ lớp hoặc chia nhóm.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#ECEEED] text-[#3F4947]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Mã SV</th>
                        <th className="py-2 pr-3 font-medium">Họ tên</th>
                        <th className="py-2 pr-3 font-medium">Email Gmail</th>
                        <th className="py-2 pr-3 font-medium">Quyền theo từng bài</th>
                        <th className="py-2 pr-3 font-medium">Trạng thái</th>
                        <th className="py-2 text-right font-medium">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEEED]">
                      {enrollments.map((enr) => {
                        const baseSectionList = Array.isArray(
                          selectedSection.unlockedTopicIds,
                        )
                          ? selectedSection.unlockedTopicIds
                          : allCourseTopicIds;
                        const effectiveList = Array.isArray(enr.unlockedTopicIds)
                          ? enr.unlockedTopicIds
                          : baseSectionList;
                        const hasCustomOverride = Array.isArray(
                          enr.unlockedTopicIds,
                        );

                        return (
                          <tr key={enr.id}>
                            <td className="py-2.5 pr-3 font-mono font-medium text-[#191C1C]">
                              {enr.studentCode || '—'}
                            </td>
                            <td className="py-2.5 pr-3 text-[#191C1C]">{enr.fullName}</td>
                            <td className="py-2.5 pr-3 font-mono text-[#3F4947]">{enr.email}</td>
                            <td className="py-2.5 pr-3">
                              {courseLessons.length === 0 ? (
                                <span className="text-[11px] text-[#3F4947]">Mặc định</span>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1">
                                  {courseLessons.map((lesson) => {
                                    const sectionAllowed =
                                      baseSectionList.includes(
                                        lesson.backingTopicId,
                                      );
                                    const enrollmentAllowed =
                                      effectiveList.includes(
                                        lesson.backingTopicId,
                                      );
                                    const blockedByParent =
                                      Boolean(lesson.isLocked) ||
                                      !sectionAllowed;
                                    const isTopicUnlocked =
                                      !blockedByParent && enrollmentAllowed;
                                    return (
                                      <button
                                        key={lesson.id}
                                        type="button"
                                        disabled={blockedByParent}
                                        data-testid={`enrollment-lesson-chip-${enr.id}-${lesson.lessonCode}`}
                                        onClick={() =>
                                          void handleToggleEnrollmentTopicAccess(
                                            enr,
                                            lesson.backingTopicId,
                                          )
                                        }
                                        title={
                                          lesson.isLocked
                                            ? `Khóa ở cấp Học phần: ${lesson.lessonCode} - ${lesson.lessonName}`
                                            : !sectionAllowed
                                              ? `Khóa ở cấp LHP: ${lesson.lessonCode} - ${lesson.lessonName}`
                                              : `${isTopicUnlocked
                                                ? 'Đang mở'
                                                : 'Đang khóa'
                                              }: ${lesson.lessonCode} - ${lesson.lessonName} (Nhấn để bật/tắt riêng cho ${enr.fullName})`
                                        }
                                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors ${blockedByParent
                                          ? 'cursor-not-allowed bg-[#F2F4F2] text-[#3F4947] line-through opacity-60'
                                          : isTopicUnlocked
                                            ? 'bg-[#CAE5E0]/75 text-[#00443E] hover:bg-[#CAE5E0]'
                                            : 'bg-[#FFDAD6]/55 text-[#A30E0E] line-through hover:bg-[#FFDAD6]'
                                          }`}
                                      >
                                        {lesson.lessonCode}
                                      </button>
                                    );
                                  })}
                                  {hasCustomOverride ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleResetEnrollmentTopicAccess(enr)
                                      }
                                      className="ml-1 text-[10px] font-medium text-[#3F4947] underline hover:text-[#191C1C]"
                                      title="Đặt lại theo quyền chung của LHP"
                                    >
                                      Mặc định
                                    </button>
                                  ) : null}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${enr.status === 'active'
                                  ? 'bg-[#CAE5E0] text-[#00443E]'
                                  : enr.status === 'blocked'
                                    ? 'bg-[#FFDAD6] text-[#A30E0E]'
                                    : 'bg-[#FFF3EE] text-[#602E19]'
                                  }`}
                              >
                                {enr.status === 'active'
                                  ? 'Được phép'
                                  : enr.status === 'blocked'
                                    ? 'Đã cấm'
                                    : 'Chờ duyệt'}
                              </span>
                            </td>
                            <td className="py-2.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {enr.status !== 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateEnrollmentStatus(enr, 'active')}
                                    className="inline-flex items-center gap-1 rounded border border-[#BEC9C6] px-2 py-1 text-[11px] font-medium text-[#00443E] hover:bg-[#CAE5E0]"
                                  >
                                    <ShieldCheck className="h-3 w-3" /> Accept
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateEnrollmentStatus(enr, 'blocked')}
                                    className="inline-flex items-center gap-1 rounded border border-[#A30E0E] px-2 py-1 text-[11px] font-medium text-[#A30E0E] hover:bg-[#FFDAD6]"
                                  >
                                    <Ban className="h-3 w-3" /> Cấm
                                  </button>
                                )}
                                {isOwner ? (
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteEnrollment(enr)}
                                    aria-label={`Xóa ${enr.email}`}
                                    className="rounded p-1 text-[#A30E0E] hover:bg-[#FFDAD6]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-[#BEC9C6] bg-white p-6 text-sm text-[#3F4947]">
              Chọn hoặc tạo một Lớp học phần (LHP) ở bên trái để gán sinh viên.
            </div>
          )}
        </div>
      </div>

      {/* Modal: Chọn Lớp SV nguồn (Gán toàn bộ hoặc Tick nhóm con) */}
      <ModalDialog
        open={Boolean(enrollModalOpen && selectedSection)}
        title={selectedSection ? `Gán sinh viên vào ${selectedSection.code}` : 'Gán sinh viên từ Lớp SV'}
        onClose={() => setEnrollModalOpen(false)}
        busy={enrolling}
        maxWidthClass="max-w-2xl"
        closeLabel="Đóng hộp thoại gán sinh viên"
      >
        <div className="space-y-3">
          <div>
            <label
              htmlFor="cs-source-class"
              className="block text-xs font-medium text-[#3F4947]"
            >
              Chọn Lớp SV nguồn
            </label>
            <select
              id="cs-source-class"
              value={sourceClassId}
              onChange={(e) => setSourceClassId(e.target.value)}
              className="mt-1 min-h-[38px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-sm focus:border-[#00443E] focus:outline-none focus:ring-2 focus:ring-[#00443E]/20"
            >
              {studentClasses.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.code} — {sc.name} ({sc.accountCount} SV)
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-64 overflow-y-auto rounded-lg border border-[#BEC9C6] p-2 space-y-1">
            {sourceMembers.length === 0 ? (
              <p className="p-3 text-xs text-[#3F4947]">Lớp SV nguồn chưa có sinh viên.</p>
            ) : (
              sourceMembers.map((m) => {
                const checked = selectedMemberIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5 text-xs hover:bg-[#F8FAF8]"
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setSelectedMemberIds((prev) =>
                            e.target.checked
                              ? [...prev, m.id]
                              : prev.filter((id) => id !== m.id),
                          );
                        }}
                      />
                      <span className="font-mono font-medium">{m.studentCode}</span>
                      <span>{m.fullName}</span>
                    </span>
                    <span className="font-mono text-[#3F4947]">{m.email}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => setEnrollModalOpen(false)}
            className="min-h-[40px] rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm text-[#191C1C]"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={enrolling || selectedMemberIds.length === 0}
            onClick={() => void handleEnrollFromClass('selected')}
            className="min-h-[40px] rounded-lg border border-[#00443E] bg-white px-4 py-2 text-sm font-medium text-[#00443E] hover:bg-[#CAE5E0] disabled:opacity-50"
          >
            Gán nhóm đã tick ({selectedMemberIds.length})
          </button>
          <button
            type="button"
            disabled={enrolling || sourceMembers.length === 0}
            onClick={() => void handleEnrollFromClass('all')}
            className="min-h-[40px] rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50"
          >
            Gán toàn bộ lớp
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
