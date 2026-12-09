import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Lock,
  LockOpen,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../../app/providers';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { ModalDialog } from '../../../components/common/ModalDialog';
import { PaginationControls } from '../../../components/common/PaginationBar';
import { paginateItems } from '../../../utils/pagination';
import {
  matchesVietnameseSearch,
  sortCourseLessonsAbc,
  sortCourseSectionsAbc,
  sortCoursesAbc,
  sortStudentClassesAbc,
  sortStudentsAbc,
  sortTeachersAbc,
} from '../../../utils/setupSort';
import type {
  Course,
  CourseSection,
  SectionEnrollment,
  SectionTeacherAssignmentInput,
  SectionTeacherRole,
  StudentClass,
  StudentClassMember,
  TeacherAccountSummary,
} from '../../../types/domain';

interface TeacherRoleDraft {
  assigned: boolean;
  sectionRole: SectionTeacherRole;
  expiresDate: string;
}

type SectionDetailTab = 'students' | 'lessons' | 'teachers';

export function CourseSectionsTab({
  initialUnassignedOnly = false,
}: {
  initialUnassignedOnly?: boolean;
} = {}) {
  const { user, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';
  const [unassignedOnly, setUnassignedOnly] = useState(initialUnassignedOnly);
  useEffect(() => {
    setUnassignedOnly(initialUnassignedOnly);
  }, [initialUnassignedOnly]);

  const [sections, setSections] = useState<CourseSection[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [studentClasses, setStudentClasses] = useState<StudentClass[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const [detailTab, setDetailTab] = useState<SectionDetailTab>('students');
  const [sectionSearch, setSectionSearch] = useState('');
  const [enrollSearch, setEnrollSearch] = useState('');
  const [enrollments, setEnrollments] = useState<SectionEnrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrollLoading, setEnrollLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Section modal (Owner only)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [secCode, setSecCode] = useState('');
  const [secName, setSecName] = useState('');
  const [secCourseId, setSecCourseId] = useState('');
  const [secSize, setSecSize] = useState('32');
  const [creatingSec, setCreatingSec] = useState(false);
  const [createFormError, setCreateFormError] = useState<string | null>(null);

  // Enroll from Lớp SV modal (Owner only)
  const [enrollModalOpen, setEnrollModalOpen] = useState(false);
  const [sourceClassId, setSourceClassId] = useState('');
  const [sourceMembers, setSourceMembers] = useState<StudentClassMember[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [enrolling, setEnrolling] = useState(false);

  // Confirm delete & pagination state
  const [pendingDeleteSection, setPendingDeleteSection] =
    useState<CourseSection | null>(null);
  const [pendingDeleteEnrollment, setPendingDeleteEnrollment] =
    useState<SectionEnrollment | null>(null);
  const [deletingTarget, setDeletingTarget] = useState(false);
  const [enrollPage, setEnrollPage] = useState(1);
  const enrollPageSize = 20;

  // Section-level Teacher RBAC v2 assignment (Owner only)
  const [teachers, setTeachers] = useState<TeacherAccountSummary[]>([]);
  const [teacherDrafts, setTeacherDrafts] = useState<
    Record<string, TeacherRoleDraft>
  >({});
  const [savingTeachers, setSavingTeachers] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rawSecList, rawCourseList, rawScList, rawTeacherList] =
        await Promise.all([
          dataService.listCourseSections(),
          dataService.listTeacherCourses(),
          dataService.listStudentClasses(),
          isOwner
            ? dataService.listTeachers()
            : Promise.resolve<TeacherAccountSummary[]>([]),
        ]);
      const secList = sortCourseSectionsAbc(rawSecList);
      const courseList = sortCoursesAbc(rawCourseList);
      const scList = sortStudentClassesAbc(rawScList);
      setSections(secList);
      setCourses(courseList);
      setStudentClasses(scList);
      if (isOwner) {
        setTeachers(
          sortTeachersAbc(
            rawTeacherList.filter((t) => t.accessStatus === 'active'),
          ),
        );
      }
      setSecCourseId((prev) => prev || courseList[0]?.id || '');
      setSourceClassId((prev) => prev || scList[0]?.id || '');
      setSelectedSectionId((prev) =>
        prev && secList.some((s) => s.id === prev) ? prev : (secList[0]?.id ?? ''),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách Lớp học phần.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, isOwner]);

  const loadEnrollments = useCallback(
    async (sectionId: string) => {
      if (!sectionId) {
        setEnrollments([]);
        return;
      }
      setEnrollLoading(true);
      try {
        const list = sortStudentsAbc(
          await dataService.listSectionEnrollments(sectionId),
        );
        setEnrollments(list);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách sinh viên LHP.',
        );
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
    let active = true;
    void dataService
      .listStudentClassMembers(sourceClassId)
      .then((list) => {
        if (!active) return;
        setSourceMembers(sortStudentsAbc(list));
        setSelectedMemberIds([]);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách sinh viên của Lớp SV nguồn.',
        );
      });
    return () => {
      active = false;
    };
  }, [enrollModalOpen, sourceClassId, dataService]);

  const sortedSections = useMemo(
    () => sortCourseSectionsAbc(sections),
    [sections],
  );
  const sortedCourses = useMemo(() => sortCoursesAbc(courses), [courses]);
  const sortedStudentClasses = useMemo(
    () => sortStudentClassesAbc(studentClasses),
    [studentClasses],
  );
  const sortedTeachers = useMemo(() => sortTeachersAbc(teachers), [teachers]);
  const sortedEnrollments = useMemo(
    () => sortStudentsAbc(enrollments),
    [enrollments],
  );
  const sortedSourceMembers = useMemo(
    () => sortStudentsAbc(sourceMembers),
    [sourceMembers],
  );

  const filteredEnrollments = useMemo(
    () =>
      sortedEnrollments.filter((enr) =>
        matchesVietnameseSearch(
          [enr.fullName, enr.firstName, enr.lastName, enr.studentCode, enr.email],
          enrollSearch,
        ),
      ),
    [sortedEnrollments, enrollSearch],
  );

  const pagedEnrollments = useMemo(
    () => paginateItems(filteredEnrollments, enrollPage, enrollPageSize),
    [filteredEnrollments, enrollPage],
  );
  useEffect(() => {
    setEnrollPage(1);
  }, [selectedSectionId, enrollSearch]);

  const unassignedSectionsCount = useMemo(() => {
    const nowIso = new Date().toISOString();
    return sortedSections.filter((sec) => {
      const activeAssigned = (sec.assignedTeachers ?? []).filter(
        (t) => !t.expiresAt || t.expiresAt > nowIso,
      );
      return activeAssigned.length === 0;
    }).length;
  }, [sortedSections]);

  const visibleSections = useMemo(() => {
    const nowIso = new Date().toISOString();
    return sortedSections.filter((sec) => {
      if (unassignedOnly) {
        const activeAssigned = (sec.assignedTeachers ?? []).filter(
          (t) => !t.expiresAt || t.expiresAt > nowIso,
        );
        if (activeAssigned.length > 0) return false;
      }
      return matchesVietnameseSearch(
        [sec.code, sec.name, sec.courseCode, sec.courseTitle],
        sectionSearch,
      );
    });
  }, [sortedSections, unassignedOnly, sectionSearch]);

  const selectedSection =
    sortedSections.find((s) => s.id === selectedSectionId) ?? null;

  useEffect(() => {
    const next: Record<string, TeacherRoleDraft> = {};
    const assignedMap = new Map(
      (selectedSection?.assignedTeachers ?? []).map((t) => [
        t.teacherUserId,
        t,
      ]),
    );
    for (const t of sortedTeachers) {
      const existing = assignedMap.get(t.id);
      next[t.id] = {
        assigned: Boolean(existing),
        sectionRole: existing?.sectionRole ?? 'lead',
        expiresDate: existing?.expiresAt ? existing.expiresAt.slice(0, 10) : '',
      };
    }
    setTeacherDrafts(next);
  }, [selectedSection?.id, selectedSection?.assignedTeachers, sortedTeachers]);

  const selectedCourse = selectedSection
    ? (sortedCourses.find((c) => c.id === selectedSection.courseId) ?? null)
    : null;
  const courseLessons = useMemo(
    () => sortCourseLessonsAbc(selectedCourse?.courseLessons ?? []),
    [selectedCourse],
  );
  const allCourseTopicIds = useMemo(
    () => courseLessons.map((l) => l.backingTopicId),
    [courseLessons],
  );

  const unlockedLessonsCount = useMemo(() => {
    if (!selectedSection) return 0;
    return courseLessons.filter((lesson) => {
      if (lesson.isLocked) return false;
      if (Array.isArray(selectedSection.unlockedTopicIds)) {
        return selectedSection.unlockedTopicIds.includes(lesson.backingTopicId);
      }
      return true;
    }).length;
  }, [courseLessons, selectedSection]);

  const assignedSectionTeachersCount = useMemo(
    () => (selectedSection?.assignedTeachers ?? []).length,
    [selectedSection],
  );

  const sortedAssignedSectionTeachers = useMemo(
    () => sortTeachersAbc(selectedSection?.assignedTeachers ?? []),
    [selectedSection],
  );

  const handleSelectSection = (sectionId: string) => {
    setSelectedSectionId(sectionId);
    setEnrollSearch('');
    setMobileView('detail');
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateFormError(null);
    setError(null);
    setNotice(null);
    const declaredSize = Number(secSize);
    if (!secCode.trim() || !secName.trim() || !secCourseId) {
      setCreateFormError('Vui lòng nhập Mã LHP, Tên LHP và chọn Học phần.');
      return;
    }
    try {
      setCreatingSec(true);
      const created = await dataService.createCourseSection({
        code: secCode.trim(),
        name: secName.trim(),
        courseId: secCourseId,
        declaredSize:
          Number.isInteger(declaredSize) && declaredSize >= 0
            ? declaredSize
            : 0,
      });
      setSecCode('');
      setSecName('');
      setSecSize('32');
      setCreateModalOpen(false);
      setSelectedSectionId(created.id);
      setDetailTab('students');
      setMobileView('detail');
      setNotice(`Đã tạo Lớp học phần ${created.code} · ${created.name}.`);
      await loadOverview();
    } catch (err) {
      setCreateFormError(
        err instanceof Error ? err.message : 'Không thể tạo Lớp học phần.',
      );
    } finally {
      setCreatingSec(false);
    }
  };

  const handleDeleteSection = async (sec: CourseSection) => {
    setError(null);
    setNotice(null);
    setDeletingTarget(true);
    try {
      await dataService.deleteCourseSection(sec.id);
      setNotice(`Đã xóa Lớp học phần ${sec.code}.`);
      setPendingDeleteSection(null);
      if (selectedSectionId === sec.id) {
        setMobileView('list');
      }
      await loadOverview();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể xóa Lớp học phần.',
      );
    } finally {
      setDeletingTarget(false);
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
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể gán sinh viên từ Lớp SV.',
      );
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
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật trạng thái ghi danh.',
      );
    }
  };

  const handleDeleteEnrollment = async (enr: SectionEnrollment) => {
    if (!selectedSectionId) return;
    setError(null);
    setNotice(null);
    setDeletingTarget(true);
    try {
      await dataService.deleteSectionEnrollment(selectedSectionId, enr.id);
      setNotice(`Đã xóa ${enr.email} khỏi LHP.`);
      setPendingDeleteEnrollment(null);
      await Promise.all([loadOverview(), loadEnrollments(selectedSectionId)]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể xóa sinh viên khỏi LHP.',
      );
    } finally {
      setDeletingTarget(false);
    }
  };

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
      const updated = await dataService.updateCourseSection(
        selectedSection.id,
        {
          unlockedTopicIds: normalizedUnlocked,
        },
      );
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
        sortStudentsAbc(
          prev.map((item) => (item.id === updated.id ? updated : item)),
        ),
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
        sortStudentsAbc(
          prev.map((item) => (item.id === updated.id ? updated : item)),
        ),
      );
      setNotice(
        `Đã đặt lại quyền bài học của ${enr.fullName} theo mặc định LHP.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đặt lại quyền bài học cho sinh viên.',
      );
    }
  };

  const handleSaveSectionTeachers = () => {
    if (!selectedSection) return;
    setError(null);
    setNotice(null);
    setSavingTeachers(true);
    const payload: SectionTeacherAssignmentInput[] = Object.entries(
      teacherDrafts,
    )
      .filter(([, draft]) => draft.assigned)
      .map(([teacherUserId, draft]) => ({
        teacherUserId,
        sectionRole: draft.sectionRole,
        expiresAt: draft.expiresDate
          ? `${draft.expiresDate}T23:59:59.999Z`
          : null,
      }));
    void dataService
      .setSectionTeachers(selectedSection.id, payload)
      .then((updatedTeachers) => {
        setSections((prev) =>
          prev.map((s) =>
            s.id === selectedSection.id
              ? { ...s, assignedTeachers: updatedTeachers }
              : s,
          ),
        );
        setNotice(
          `Đã cập nhật ${updatedTeachers.length} giảng viên phụ trách cho LHP ${selectedSection.code}.`,
        );
      })
      .catch((err) => {
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể lưu phân quyền giảng viên.',
        );
      })
      .finally(() => setSavingTeachers(false));
  };

  return (
    <div className="space-y-4">
      {notice ? (
        <div
          className="flex items-center gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-sm text-[#00443E]"
          role="status"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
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

      {!isOwner ? (
        <div className="rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-4 py-3 text-xs text-[#3F4947]">
          Chỉ <strong>Owner</strong> mới được tạo/xóa LHP và gán danh sách SV. Giảng viên có quyền chấp nhận hoặc cấm Gmail SV trong LHP.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Searchable, ABC-sorted Danh sách LHP */}
        <div
          className={`min-w-0 lg:col-span-4 lg:block ${
            mobileView === 'list' ? 'block' : 'hidden'
          }`}
        >
          <div className="space-y-3 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-[#191C1C] tabular-nums sm:text-base">
                  Lớp HP ({visibleSections.length}/{sortedSections.length})
                </h2>
                <p className="text-[11px] text-[#3F4947]">Tự động xếp A–Z</p>
              </div>
              {isOwner ? (
                <button
                  type="button"
                  onClick={() => {
                    setCreateFormError(null);
                    setCreateModalOpen(true);
                  }}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#00443E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:min-h-[36px]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Tạo LHP
                </button>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                  aria-hidden="true"
                />
                <label htmlFor="cs-section-search" className="sr-only">
                  Tìm kiếm Lớp học phần theo mã, tên hoặc học phần
                </label>
                <input
                  id="cs-section-search"
                  type="search"
                  value={sectionSearch}
                  onChange={(e) => setSectionSearch(e.target.value)}
                  placeholder="Tìm mã LHP, tên hoặc học phần..."
                  className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pr-9 pl-9 text-base text-[#191C1C] placeholder:text-[#3F4947] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-xs"
                />
                {sectionSearch ? (
                  <button
                    type="button"
                    onClick={() => setSectionSearch('')}
                    aria-label="Xóa từ khóa tìm Lớp học phần"
                    className="absolute top-1/2 right-1 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#ECEEED]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              {isOwner ? (
                <button
                  type="button"
                  onClick={() => setUnassignedOnly((prev) => !prev)}
                  className={`inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors tabular-nums sm:min-h-[34px] ${
                    unassignedOnly
                      ? 'border-[#602E19] bg-[#FFF3EE] text-[#602E19]'
                      : 'border-[#BEC9C6] bg-[#F8FAF8] text-[#3F4947] hover:bg-[#F2F4F2]'
                  }`}
                >
                  {unassignedOnly
                    ? `Đang lọc: Chưa gán GV (${unassignedSectionsCount})`
                    : `Lọc LHP chưa gán GV (${unassignedSectionsCount})`}
                </button>
              ) : null}
            </div>

            {loading ? (
              <p className="py-4 text-center text-xs text-[#3F4947]">
                Đang tải danh sách LHP...
              </p>
            ) : visibleSections.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#3F4947]">
                {unassignedOnly
                  ? 'Tất cả Lớp học phần hiện đã được phân công giảng viên.'
                  : sectionSearch
                    ? 'Không tìm thấy Lớp học phần phù hợp.'
                    : 'Chưa có Lớp học phần nào.'}
              </p>
            ) : (
              <div className="space-y-2">
                {visibleSections.map((sec) => {
                  const selected = sec.id === selectedSectionId;
                  const teacherCount = (sec.assignedTeachers ?? []).length;
                  return (
                    <div
                      key={sec.id}
                      className={`flex items-center justify-between gap-1.5 rounded-lg border p-2.5 transition-colors ${
                        selected
                          ? 'border-[#00443E] bg-[#CAE5E0]'
                          : 'border-[#ECEEED] bg-white hover:bg-[#F8FAF8]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectSection(sec.id)}
                        className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:outline-[#00443E]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-bold text-[#00443E]">
                              {sec.code}
                            </span>
                            <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] text-[#3F4947]">
                              {sec.courseCode}
                            </span>
                            {teacherCount === 0 ? (
                              <span className="rounded-full bg-[#FFF3EE] px-2 py-0.5 text-[10px] font-semibold text-[#602E19]">
                                Chưa gán GV
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 break-words text-sm font-medium text-[#191C1C]">
                            {sec.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#3F4947] tabular-nums">
                            SV:{' '}
                            <strong className="text-[#00443E]">
                              {sec.accountCount}
                            </strong>
                            /{sec.declaredSize} · GV: <strong>{teacherCount}</strong>
                          </p>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#3F4947] lg:hidden"
                          aria-hidden="true"
                        />
                      </button>
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteSection(sec)}
                          aria-label={`Xóa ${sec.code}`}
                          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#A30E0E] hover:bg-white sm:inline-flex"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Selected LHP Detail with 3 Focused Sub-tabs */}
        <div
          className={`min-w-0 lg:col-span-8 lg:block ${
            mobileView === 'detail' ? 'block' : 'hidden'
          }`}
        >
          {selectedSection ? (
            <div className="space-y-4 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
              {/* Mobile back bar */}
              <div className="flex items-center justify-between gap-2 border-b border-[#ECEEED] pb-3 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileView('list')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 text-xs font-semibold text-[#191C1C] hover:bg-[#ECEEED]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Danh sách LHP
                </button>
                {isOwner ? (
                  <button
                    type="button"
                    onClick={() => setPendingDeleteSection(selectedSection)}
                    aria-label={`Xóa ${selectedSection.code}`}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#A30E0E]/60 bg-white text-[#A30E0E]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              {/* Compact LHP Header */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#CAE5E0] px-2 py-0.5 font-mono text-xs font-bold text-[#00443E]">
                      {selectedSection.code}
                    </span>
                    <h2 className="font-display text-base font-semibold text-[#191C1C]">
                      {selectedSection.name}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[#3F4947]">
                    Học phần:{' '}
                    <strong className="font-mono text-[#191C1C]">
                      {selectedSection.courseCode}
                    </strong>{' '}
                    ({selectedSection.courseTitle})
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/teacher/sections/${encodeURIComponent(selectedSection.id)}`}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-1.5 text-xs font-semibold text-[#191C1C] hover:bg-[#F2F4F2] whitespace-nowrap sm:min-h-[36px] sm:flex-initial"
                  >
                    Section Hub
                  </Link>
                  <Link
                    to={`/teacher/analytics?sectionId=${encodeURIComponent(selectedSection.id)}`}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#00443E]/40 bg-white px-3 py-1.5 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]/50 whitespace-nowrap sm:min-h-[36px] sm:flex-initial"
                  >
                    <BarChart3
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    Tiến độ
                  </Link>
                </div>
              </div>

              {/* 3-Tab Sub-Navigation inside LHP Detail */}
              <div
                className="grid grid-cols-3 gap-1 rounded-lg bg-[#F2F4F2] p-1"
                role="tablist"
                aria-label="Mục quản lý Lớp học phần"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'students'}
                  onClick={() => setDetailTab('students')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors tabular-nums sm:min-h-[38px] sm:gap-1.5 sm:px-3 ${
                    detailTab === 'students'
                      ? 'bg-white text-[#00443E] shadow-xs'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    SV ({sortedEnrollments.length})
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'lessons'}
                  onClick={() => setDetailTab('lessons')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors tabular-nums sm:min-h-[38px] sm:gap-1.5 sm:px-3 ${
                    detailTab === 'lessons'
                      ? 'bg-white text-[#00443E] shadow-xs'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  <BookOpen
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    Bài ({unlockedLessonsCount}/{courseLessons.length})
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'teachers'}
                  onClick={() => setDetailTab('teachers')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-md px-2 text-xs font-semibold transition-colors tabular-nums sm:min-h-[38px] sm:gap-1.5 sm:px-3 ${
                    detailTab === 'teachers'
                      ? 'bg-white text-[#00443E] shadow-xs'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  <ShieldCheck
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    GV ({assignedSectionTeachersCount})
                  </span>
                </button>
              </div>

              {/* Sub-tab 1: Enrolled Students */}
              {detailTab === 'students' ? (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="relative flex-1">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                        aria-hidden="true"
                      />
                      <label htmlFor="cs-enroll-search" className="sr-only">
                        Tìm kiếm sinh viên trong LHP
                      </label>
                      <input
                        id="cs-enroll-search"
                        type="search"
                        value={enrollSearch}
                        onChange={(e) => setEnrollSearch(e.target.value)}
                        placeholder="Tìm sinh viên theo tên, mã SV, email..."
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pr-9 pl-9 text-base text-[#191C1C] placeholder:text-[#3F4947] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-xs"
                      />
                      {enrollSearch ? (
                        <button
                          type="button"
                          onClick={() => setEnrollSearch('')}
                          aria-label="Xóa từ khóa tìm sinh viên LHP"
                          className="absolute top-1/2 right-1 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#ECEEED]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                    {isOwner ? (
                      <button
                        type="button"
                        onClick={() => setEnrollModalOpen(true)}
                        className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] whitespace-nowrap sm:min-h-[38px]"
                      >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        Gán SV từ Lớp SV
                      </button>
                    ) : null}
                  </div>

                  {enrollLoading ? (
                    <p className="py-6 text-center text-xs text-[#3F4947]">
                      Đang tải danh sách sinh viên...
                    </p>
                  ) : filteredEnrollments.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#3F4947]">
                      {enrollSearch
                        ? 'Không tìm thấy sinh viên phù hợp.'
                        : 'LHP chưa có sinh viên nào. Nhấn "Gán SV từ Lớp SV" để nạp toàn bộ lớp hoặc chia nhóm.'}
                    </p>
                  ) : (
                    <>
                      {/* Mobile Cards */}
                      <div className="divide-y divide-[#ECEEED] md:hidden">
                        {pagedEnrollments.items.map((enr) => {
                          const baseSectionList = Array.isArray(
                            selectedSection.unlockedTopicIds,
                          )
                            ? selectedSection.unlockedTopicIds
                            : allCourseTopicIds;
                          const effectiveList = Array.isArray(
                            enr.unlockedTopicIds,
                          )
                            ? enr.unlockedTopicIds
                            : baseSectionList;
                          const hasCustomOverride = Array.isArray(
                            enr.unlockedTopicIds,
                          );

                          return (
                            <div
                              key={enr.id}
                              className="space-y-3 py-3.5 first:pt-1 last:pb-1"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-semibold text-[#191C1C]">
                                    {enr.fullName}
                                    {enr.studentCode ? (
                                      <>
                                        {' · '}
                                        <span className="font-mono text-xs font-medium text-[#3F4947] tabular-nums">
                                          {enr.studentCode}
                                        </span>
                                      </>
                                    ) : null}
                                  </p>
                                  <p className="mt-0.5 break-all font-mono text-xs text-[#3F4947]">
                                    {enr.email}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                                    enr.status === 'active'
                                      ? 'bg-[#CAE5E0] text-[#223C39]'
                                      : enr.status === 'blocked'
                                        ? 'bg-[#FFDAD6] text-[#93000A]'
                                        : 'bg-[#FFF3EE] text-[#602E19]'
                                  }`}
                                >
                                  {enr.status === 'active'
                                    ? 'Đang học'
                                    : enr.status === 'blocked'
                                      ? 'Đã cấm'
                                      : 'Chờ duyệt'}
                                </span>
                              </div>

                              {courseLessons.length > 0 ? (
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-medium text-[#3F4947]">
                                      Quyền theo từng bài
                                    </span>
                                    {hasCustomOverride ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleResetEnrollmentTopicAccess(
                                            enr,
                                          )
                                        }
                                        className="inline-flex min-h-[44px] items-center rounded-md px-2 text-[11px] font-semibold text-[#00443E] underline sm:min-h-[32px]"
                                      >
                                        Đặt lại mặc định LHP
                                      </button>
                                    ) : null}
                                  </div>

                                  <div className="grid grid-cols-4 gap-2">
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
                                      const lockLabel = lesson.isLocked
                                        ? 'Khóa HP'
                                        : !sectionAllowed
                                          ? 'Khóa LHP'
                                          : null;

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
                                          aria-label={`${lesson.lessonCode} ${blockedByParent ? lockLabel : isTopicUnlocked ? 'đang mở' : 'đang khóa'}`}
                                          className={`flex min-h-[44px] flex-col items-start justify-center rounded-lg border px-2 py-1.5 text-left transition-colors ${
                                            blockedByParent
                                              ? lesson.isLocked
                                                ? 'cursor-not-allowed border-[#FFDAD6] bg-[#FFDAD6]/60 text-[#93000A]'
                                                : 'cursor-not-allowed border-[#BEC9C6] bg-[#F2F4F2] text-[#3F4947]'
                                              : isTopicUnlocked
                                                ? 'border-[#00443E]/20 bg-[#CAE5E0] text-[#223C39]'
                                                : 'border-[#BEC9C6] bg-[#F2F4F2] text-[#3F4947]'
                                          }`}
                                        >
                                          <div className="flex w-full items-center justify-between gap-1">
                                            <span className="font-mono text-xs font-semibold">
                                              {lesson.lessonCode}
                                            </span>
                                            {isTopicUnlocked ? (
                                              <Check
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                              />
                                            ) : (
                                              <Lock
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                              />
                                            )}
                                          </div>
                                          {lockLabel ? (
                                            <span className="mt-0.5 text-[10px] font-medium whitespace-nowrap">
                                              {lockLabel}
                                            </span>
                                          ) : null}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : null}

                              <div className="flex flex-wrap gap-2 pt-0.5">
                                {enr.status !== 'active' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateEnrollmentStatus(
                                        enr,
                                        'active',
                                      )
                                    }
                                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]"
                                  >
                                    <ShieldCheck
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />{' '}
                                    Accept
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateEnrollmentStatus(
                                        enr,
                                        'blocked',
                                      )
                                    }
                                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E] bg-white px-3 text-xs font-semibold text-[#A30E0E] hover:bg-[#FFDAD6]"
                                  >
                                    <Ban
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />{' '}
                                    Cấm Gmail
                                  </button>
                                )}
                                {isOwner ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPendingDeleteEnrollment(enr)
                                    }
                                    aria-label={`Xóa ${enr.email}`}
                                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/60 px-3.5 text-xs font-semibold text-[#A30E0E] hover:bg-[#FFDAD6]"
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
                          );
                        })}
                      </div>

                      {/* Desktop Table */}
                      <div className="hidden overflow-x-auto md:block">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[#ECEEED] text-[#3F4947]">
                            <tr>
                              <th className="py-2 pr-3 font-medium">Mã SV</th>
                              <th className="py-2 pr-3 font-medium">
                                Họ tên (A–Z)
                              </th>
                              <th className="py-2 pr-3 font-medium">
                                Email Gmail
                              </th>
                              <th className="py-2 pr-3 font-medium">
                                Quyền theo từng bài
                              </th>
                              <th className="py-2 pr-3 font-medium">
                                Trạng thái
                              </th>
                              <th className="py-2 text-right font-medium">
                                Thao tác
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECEEED]">
                            {pagedEnrollments.items.map((enr) => {
                              const baseSectionList = Array.isArray(
                                selectedSection.unlockedTopicIds,
                              )
                                ? selectedSection.unlockedTopicIds
                                : allCourseTopicIds;
                              const effectiveList = Array.isArray(
                                enr.unlockedTopicIds,
                              )
                                ? enr.unlockedTopicIds
                                : baseSectionList;
                              const hasCustomOverride = Array.isArray(
                                enr.unlockedTopicIds,
                              );

                              return (
                                <tr key={enr.id}>
                                  <td className="py-2.5 pr-3 font-mono font-medium text-[#191C1C] tabular-nums">
                                    {enr.studentCode || '—'}
                                  </td>
                                  <td className="py-2.5 pr-3 font-medium text-[#191C1C]">
                                    {enr.fullName}
                                  </td>
                                  <td className="py-2.5 pr-3 font-mono text-[#3F4947]">
                                    {enr.email}
                                  </td>
                                  <td className="py-2.5 pr-3">
                                    {courseLessons.length === 0 ? (
                                      <span className="text-[11px] text-[#3F4947]">
                                        Mặc định
                                      </span>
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
                                            !blockedByParent &&
                                            enrollmentAllowed;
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
                                                    : `${
                                                        isTopicUnlocked
                                                          ? 'Đang mở'
                                                          : 'Đang khóa'
                                                      }: ${lesson.lessonCode} - ${lesson.lessonName} (Nhấn để bật/tắt riêng cho ${enr.fullName})`
                                              }
                                              className={`inline-flex min-h-[26px] items-center rounded px-2 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                                                blockedByParent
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
                                              void handleResetEnrollmentTopicAccess(
                                                enr,
                                              )
                                            }
                                            className="ml-1 inline-flex min-h-[26px] items-center px-1.5 text-[11px] font-medium text-[#3F4947] underline hover:text-[#191C1C]"
                                            title="Đặt lại theo quyền chung của LHP"
                                          >
                                            Mặc định
                                          </button>
                                        ) : null}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 pr-3 whitespace-nowrap">
                                    <span
                                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                        enr.status === 'active'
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
                                  <td className="py-2.5 text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      {enr.status !== 'active' ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleUpdateEnrollmentStatus(
                                              enr,
                                              'active',
                                            )
                                          }
                                          className="inline-flex min-h-[32px] items-center gap-1 rounded border border-[#BEC9C6] px-2.5 py-1 text-[11px] font-medium text-[#00443E] hover:bg-[#CAE5E0]"
                                        >
                                          <ShieldCheck
                                            className="h-3 w-3"
                                            aria-hidden="true"
                                          />{' '}
                                          Accept
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleUpdateEnrollmentStatus(
                                              enr,
                                              'blocked',
                                            )
                                          }
                                          className="inline-flex min-h-[32px] items-center gap-1 rounded border border-[#A30E0E] px-2.5 py-1 text-[11px] font-medium text-[#A30E0E] hover:bg-[#FFDAD6]"
                                        >
                                          <Ban
                                            className="h-3 w-3"
                                            aria-hidden="true"
                                          />{' '}
                                          Cấm
                                        </button>
                                      )}
                                      {isOwner ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPendingDeleteEnrollment(enr)
                                          }
                                          aria-label={`Xóa ${enr.email}`}
                                          className="inline-flex h-8 w-8 items-center justify-center rounded text-[#A30E0E] hover:bg-[#FFDAD6]"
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
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {pagedEnrollments.totalPages > 1 ? (
                        <div className="pt-2">
                          <PaginationControls
                            page={pagedEnrollments.page}
                            totalPages={pagedEnrollments.totalPages}
                            totalItems={pagedEnrollments.totalItems}
                            startIndex={pagedEnrollments.startIndex}
                            endIndex={pagedEnrollments.endIndex}
                            onPageChange={setEnrollPage}
                            itemLabel="sinh viên"
                          />
                        </div>
                      ) : null}
                    </>
                  )}
                </div>
              ) : detailTab === 'lessons' ? (
                /* Sub-tab 2: Section-level Lesson Unlocking */
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#3F4947]">
                      Chạm từng bài để bật/tắt quyền truy cập cho cả LHP{' '}
                      <strong className="font-mono text-[#191C1C]">
                        {selectedSection.code}
                      </strong>
                      .
                    </p>
                    {courseLessons.length > 0 ? (
                      Array.isArray(selectedSection.unlockedTopicIds) ? (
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
                          className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg border border-[#00443E] bg-white px-3 py-1.5 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0] whitespace-nowrap sm:min-h-[34px]"
                        >
                          Mở tất cả bài
                        </button>
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-xs font-semibold text-[#00443E] whitespace-nowrap">
                          Đang mở tất cả
                        </span>
                      )
                    ) : null}
                  </div>

                  {courseLessons.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#3F4947]">
                      Học phần {selectedSection.courseCode} chưa khai báo danh sách bài học.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                            className={`flex min-h-[48px] w-full min-w-0 items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs transition-colors ${
                              courseLocked
                                ? 'cursor-not-allowed border-[#BEC9C6]/70 bg-[#F2F4F2] text-[#3F4947] opacity-70'
                                : unlocked
                                  ? 'border-[#00443E] bg-[#CAE5E0]/55 text-[#191C1C] hover:bg-[#CAE5E0]'
                                  : 'border-[#BEC9C6] bg-white text-[#3F4947] hover:border-[#00443E]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="shrink-0 font-mono font-bold text-[#00443E]">
                                  {lesson.lessonCode}
                                </span>
                                <span className="truncate font-medium text-[#191C1C]">
                                  {lesson.lessonName}
                                </span>
                              </div>
                              {courseLocked ? (
                                <p className="mt-0.5 text-[11px] font-medium text-[#93000A]">
                                  Đang khóa ở cấp Học phần
                                </p>
                              ) : null}
                            </div>
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                                courseLocked
                                  ? 'bg-[#FFDAD6] text-[#93000A]'
                                  : unlocked
                                    ? 'bg-[#00443E] text-white'
                                    : 'bg-[#ECEEED] text-[#3F4947]'
                              }`}
                            >
                              {unlocked ? (
                                <>
                                  <LockOpen
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Mở
                                </>
                              ) : (
                                <>
                                  <Lock
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  Khóa
                                </>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                /* Sub-tab 3: Section Teacher RBAC v2 */
                <div className="space-y-3">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-snug text-[#3F4947]">
                      {isOwner
                        ? 'Chọn giảng viên phụ trách (xếp A–Z), vai trò và ngày hết hạn nếu có.'
                        : 'Danh sách giảng viên được phân công phụ trách LHP.'}
                    </p>
                    {isOwner ? (
                      <button
                        type="button"
                        disabled={savingTeachers}
                        onClick={handleSaveSectionTeachers}
                        className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-lg bg-[#00443E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[38px] sm:w-auto"
                      >
                        {savingTeachers ? 'Đang lưu...' : 'Lưu phân quyền GV'}
                      </button>
                    ) : null}
                  </div>

                  {isOwner ? (
                    sortedTeachers.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[#3F4947]">
                        Chưa có tài khoản Giảng viên hoạt động nào trong hệ thống.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {sortedTeachers.map((t) => {
                          const draft = teacherDrafts[t.id] ?? {
                            assigned: false,
                            sectionRole: 'lead' as const,
                            expiresDate: '',
                          };
                          return (
                            <div
                              key={t.id}
                              className={`flex flex-col gap-2.5 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${
                                draft.assigned
                                  ? 'border-[#00443E]/40 bg-[#F8FAF8]'
                                  : 'border-[#ECEEED] bg-white'
                              }`}
                            >
                              <label className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-2.5 sm:min-h-[36px]">
                                <input
                                  type="checkbox"
                                  checked={draft.assigned}
                                  onChange={(e) =>
                                    setTeacherDrafts((prev) => ({
                                      ...prev,
                                      [t.id]: {
                                        ...draft,
                                        assigned: e.target.checked,
                                      },
                                    }))
                                  }
                                  className="h-5 w-5 shrink-0 rounded border-[#BEC9C6] text-[#00443E] sm:h-4 sm:w-4"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-[#191C1C]">
                                    {t.displayName}
                                  </p>
                                  <p className="truncate font-mono text-[11px] text-[#3F4947]">
                                    {t.email}
                                  </p>
                                </div>
                              </label>

                              {draft.assigned ? (
                                <div className="grid grid-cols-1 gap-2 border-t border-[#ECEEED] pt-2.5 sm:flex sm:flex-wrap sm:items-center sm:border-t-0 sm:pt-0">
                                  <select
                                    aria-label={`Vai trò LHP cho ${t.displayName}`}
                                    value={draft.sectionRole}
                                    onChange={(e) =>
                                      setTeacherDrafts((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...draft,
                                          sectionRole: e.target
                                            .value as SectionTeacherRole,
                                        },
                                      }))
                                    }
                                    className="min-h-[44px] w-full rounded-md border border-[#BEC9C6] bg-white px-3 py-1.5 text-xs font-medium text-[#191C1C] sm:min-h-[36px] sm:w-auto sm:px-2.5 sm:py-1"
                                  >
                                    <option value="lead">
                                      Phụ trách chính (Lead)
                                    </option>
                                    <option value="assistant">
                                      Trợ giảng (Assistant)
                                    </option>
                                    <option value="viewer">
                                      Chỉ xem (Viewer)
                                    </option>
                                  </select>
                                  <input
                                    type="date"
                                    aria-label={`Ngày hết hạn cho ${t.displayName}`}
                                    value={draft.expiresDate}
                                    onChange={(e) =>
                                      setTeacherDrafts((prev) => ({
                                        ...prev,
                                        [t.id]: {
                                          ...draft,
                                          expiresDate: e.target.value,
                                        },
                                      }))
                                    }
                                    title="Để trống nếu không giới hạn thời hạn"
                                    className="min-h-[44px] w-full rounded-md border border-[#BEC9C6] bg-white px-3 py-1.5 text-xs text-[#191C1C] sm:min-h-[36px] sm:w-auto sm:px-2 sm:py-1"
                                  />
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : sortedAssignedSectionTeachers.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#3F4947]">
                      Chưa gán giảng viên nào cho LHP này.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {sortedAssignedSectionTeachers.map((t) => (
                        <span
                          key={t.teacherUserId}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#BEC9C6]/80 bg-[#F8FAF8] px-3 py-1 text-xs font-medium text-[#191C1C]"
                        >
                          <span>{t.displayName}</span>
                          <span className="rounded bg-[#CAE5E0] px-1.5 py-0.5 text-[10px] font-semibold text-[#223C39]">
                            {t.sectionRole === 'viewer'
                              ? 'Chỉ xem'
                              : t.sectionRole === 'assistant'
                                ? 'Trợ giảng'
                                : 'Phụ trách chính'}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#BEC9C6] bg-white p-6 text-sm text-[#3F4947]">
              Chọn hoặc tạo một Lớp học phần (LHP) để quản lý sinh viên, mở bài và phân công giảng viên.
            </div>
          )}
        </div>
      </div>

      {/* Modal: Tạo Lớp học phần mới */}
      <ModalDialog
        open={createModalOpen}
        title="Tạo Lớp học phần (LHP) mới"
        onClose={() => setCreateModalOpen(false)}
        busy={creatingSec}
        maxWidthClass="max-w-lg"
        closeLabel="Đóng biểu mẫu tạo Lớp học phần"
      >
        <form onSubmit={(e) => void handleCreateSection(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cs-sec-code"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Mã LHP *
              </label>
              <input
                id="cs-sec-code"
                name="sectionCode"
                type="text"
                spellCheck={false}
                autoComplete="off"
                value={secCode}
                onChange={(e) => setSecCode(e.target.value)}
                placeholder="LHP-DTH-N1"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                required
              />
            </div>
            <div>
              <label
                htmlFor="cs-sec-size"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Sĩ số *
              </label>
              <input
                id="cs-sec-size"
                name="declaredSize"
                type="number"
                inputMode="numeric"
                min={0}
                max={10000}
                value={secSize}
                onChange={(e) => setSecSize(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base tabular-nums focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                required
              />
            </div>
          </div>
          <div>
            <label
              htmlFor="cs-sec-name"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Tên Lớp học phần *
            </label>
            <input
              id="cs-sec-name"
              name="sectionName"
              type="text"
              value={secName}
              onChange={(e) => setSecName(e.target.value)}
              placeholder="Dịch tễ học & THNCKH - Nhóm 1"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              required
            />
          </div>
          <div>
            <label
              htmlFor="cs-sec-course"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Thuộc Học phần * (xếp A–Z)
            </label>
            <select
              id="cs-sec-course"
              name="courseId"
              value={secCourseId}
              onChange={(e) => setSecCourseId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              required
            >
              <option value="">Chọn Học phần</option>
              {sortedCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
          </div>
          {createFormError ? (
            <p
              className="rounded-lg border border-[#A30E0E] bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]"
              role="alert"
            >
              {createFormError}
            </p>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateModalOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm text-[#191C1C] sm:min-h-[40px]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creatingSec}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {creatingSec ? 'Đang tạo...' : 'Tạo Lớp học phần'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Chọn Lớp SV nguồn (Gán toàn bộ hoặc Tick nhóm con) */}
      <ModalDialog
        open={Boolean(enrollModalOpen && selectedSection)}
        title={
          selectedSection
            ? `Gán sinh viên vào ${selectedSection.code}`
            : 'Gán sinh viên từ Lớp SV'
        }
        onClose={() => setEnrollModalOpen(false)}
        busy={enrolling}
        maxWidthClass="max-w-2xl"
        closeLabel="Đóng hộp thoại gán sinh viên"
      >
        <div className="space-y-3">
          <div>
            <label
              htmlFor="cs-source-class"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Chọn Lớp SV nguồn (xếp A–Z)
            </label>
            <select
              id="cs-source-class"
              name="sourceClassId"
              value={sourceClassId}
              onChange={(e) => setSourceClassId(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
            >
              {sortedStudentClasses.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.code} · {sc.name} ({sc.accountCount} SV)
                </option>
              ))}
            </select>
          </div>

          <div className="max-h-64 space-y-1 overflow-y-auto overscroll-contain rounded-lg border border-[#BEC9C6] p-2">
            {sortedSourceMembers.length === 0 ? (
              <p className="p-3 text-xs text-[#3F4947]">
                Lớp SV nguồn chưa có sinh viên.
              </p>
            ) : (
              sortedSourceMembers.map((m) => {
                const checked = selectedMemberIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded px-2 py-1.5 text-xs hover:bg-[#F8FAF8] sm:min-h-[38px]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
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
                        className="h-5 w-5 shrink-0 rounded border-[#BEC9C6] text-[#00443E]"
                      />
                      <span className="shrink-0 font-mono font-medium tabular-nums">
                        {m.studentCode}
                      </span>
                      <span className="truncate">{m.fullName}</span>
                    </span>
                    <span
                      className="max-w-[42%] shrink-0 truncate font-mono text-[#3F4947]"
                      title={m.email}
                    >
                      {m.email}
                    </span>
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
            className="min-h-[44px] rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm text-[#191C1C] sm:min-h-[40px]"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={enrolling || selectedMemberIds.length === 0}
            onClick={() => void handleEnrollFromClass('selected')}
            className="min-h-[44px] rounded-lg border border-[#00443E] bg-white px-4 py-2 text-sm font-medium text-[#00443E] hover:bg-[#CAE5E0] disabled:opacity-50 sm:min-h-[40px]"
          >
            Gán nhóm đã tick ({selectedMemberIds.length})
          </button>
          <button
            type="button"
            disabled={enrolling || sortedSourceMembers.length === 0}
            onClick={() => void handleEnrollFromClass('all')}
            className="min-h-[44px] rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
          >
            Gán toàn bộ lớp
          </button>
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(pendingDeleteSection)}
        title="Xác nhận xóa Lớp học phần?"
        description={
          pendingDeleteSection
            ? `Thao tác này sẽ xóa Lớp học phần ${pendingDeleteSection.code} · ${pendingDeleteSection.name} và danh sách ghi danh liên quan.`
            : ''
        }
        confirmLabel="Xóa LHP"
        tone="danger"
        busy={deletingTarget}
        onConfirm={() => {
          if (pendingDeleteSection)
            void handleDeleteSection(pendingDeleteSection);
        }}
        onCancel={() => setPendingDeleteSection(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteEnrollment)}
        title="Xóa sinh viên khỏi LHP?"
        description={
          pendingDeleteEnrollment
            ? `Xác nhận xóa ${pendingDeleteEnrollment.fullName} (${pendingDeleteEnrollment.email}) khỏi Lớp học phần này.`
            : ''
        }
        confirmLabel="Xóa khỏi LHP"
        tone="danger"
        busy={deletingTarget}
        onConfirm={() => {
          if (pendingDeleteEnrollment)
            void handleDeleteEnrollment(pendingDeleteEnrollment);
        }}
        onCancel={() => setPendingDeleteEnrollment(null)}
      />
    </div>
  );
}
