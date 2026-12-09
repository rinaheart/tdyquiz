import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BookOpen,
  CheckCircle2,
  FolderPlus,
  Layers,
  Pencil,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { ModalDialog } from '../../components/common/ModalDialog';
import {
  DemoModeBanner,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { StudentWorkflowAuditPanel } from '../../components/common/StudentWorkflowAuditPanel';
import { AppShell } from '../../components/layout/AppShell';
import {
  compareViNatural,
  matchesVietnameseSearch,
  sortCoursesAbc,
  sortDemoClassesAbc,
  sortTeachersAbc,
} from '../../utils/setupSort';
import { CourseSectionsTab } from './hierarchy/CourseSectionsTab';
import { CoursesLessonsTab } from './hierarchy/CoursesLessonsTab';
import { StudentClassesTab } from './hierarchy/StudentClassesTab';
import type {
  Course,
  DemoClass,
  TeacherAccountSummary,
} from '../../types/domain';

type SetupTab =
  | 'student-classes'
  | 'courses-lessons'
  | 'sections'
  | 'classes'
  | 'teachers'
  | 'curriculum';

export function OwnerSetupPage() {
  const { user, isDemoMode, dataService } = useAppServices();
  const [searchParams] = useSearchParams();
  const isOwner = user?.role === 'owner';
  const canRevealLegacy = isOwner || isDemoMode;

  const requestedTab = searchParams.get('tab');
  const initialUnassignedOnly = searchParams.get('filter') === 'unassigned';
  const resolveValidTab = (raw: string | null): SetupTab => {
    if (
      raw === 'student-classes' ||
      raw === 'courses-lessons' ||
      raw === 'sections' ||
      raw === 'teachers'
    ) {
      return raw;
    }
    return 'student-classes';
  };

  const [activeTab, setActiveTab] = useState<SetupTab>(() =>
    resolveValidTab(requestedTab),
  );
  useEffect(() => {
    if (requestedTab) {
      setActiveTab(resolveValidTab(requestedTab));
    }
  }, [requestedTab]);

  const [showLegacyTabs, setShowLegacyTabs] = useState(false);
  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [teachers, setTeachers] = useState<TeacherAccountSummary[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Class create / edit state (Legacy tab)
  const [classModalOpen, setClassModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<DemoClass | null>(null);
  const [clsCode, setClsCode] = useState('');
  const [clsName, setClsName] = useState('');
  const [clsYear, setClsYear] = useState('2026-2027');
  const [clsDesc, setClsDesc] = useState('');
  const [clsSaving, setClsSaving] = useState(false);
  const [clsFormError, setClsFormError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<DemoClass | null>(null);
  const [archiving, setArchiving] = useState(false);

  // Teacher assign modal & search state (Owner only)
  const [teacherModalOpen, setTeacherModalOpen] = useState(false);
  const [editingTeacherEmail, setEditingTeacherEmail] = useState<string | null>(null);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherRole, setTeacherRole] = useState<'teacher' | 'student'>('teacher');
  const [teacherClassIds, setTeacherClassIds] = useState<string[]>([]);
  const [assigningTeacher, setAssigningTeacher] = useState(false);
  const [teacherFormError, setTeacherFormError] = useState<string | null>(null);

  // Course / Chapter / Lesson / Topic state (Legacy tab)
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseInstructor, setCourseInstructor] = useState('');
  const [courseDesc, setCourseDesc] = useState('');
  const [courseClassIds, setCourseClassIds] = useState<string[]>([]);
  const [creatingCourse, setCreatingCourse] = useState(false);

  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState('');
  const [selectedLessonId, setSelectedLessonId] = useState('');

  const [chapterTitle, setChapterTitle] = useState('');
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonSummary, setLessonSummary] = useState('');
  const [topicTitle, setTopicTitle] = useState('');
  const [topicDesc, setTopicDesc] = useState('');
  const [topicMinutes, setTopicMinutes] = useState(15);
  const [savingCurriculum, setSavingCurriculum] = useState(false);

  // Course class-mapping inline editor (Legacy tab)
  const [mappingCourseId, setMappingCourseId] = useState('');
  const [mappingClassIds, setMappingClassIds] = useState<string[]>([]);
  const [savingMappings, setSavingMappings] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [classList, courseList, teacherList] = await Promise.all([
        dataService.listClasses(),
        dataService.listCatalog(),
        isOwner
          ? dataService.listTeachers().catch(() => [])
          : Promise.resolve<TeacherAccountSummary[]>([]),
      ]);
      const sortedClassList = sortDemoClassesAbc(classList);
      const sortedCourseList = sortCoursesAbc(courseList);
      const sortedTeacherList = sortTeachersAbc(teacherList);
      setClasses(sortedClassList);
      setCourses(sortedCourseList);
      setTeachers(sortedTeacherList);

      const firstCourse = sortedCourseList[0];
      setSelectedCourseId((prev) =>
        sortedCourseList.some((c) => c.id === prev) ? prev : firstCourse?.id ?? '',
      );
      setMappingCourseId((prev) =>
        sortedCourseList.some((c) => c.id === prev) ? prev : firstCourse?.id ?? '',
      );
      if (firstCourse) {
        setMappingClassIds((prev) =>
          prev.length > 0 ? prev : firstCourse.allowedClassIds,
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu thiết lập lớp học và học phần.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, isOwner]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const sortedClasses = useMemo(() => sortDemoClassesAbc(classes), [classes]);
  const sortedCourses = useMemo(() => sortCoursesAbc(courses), [courses]);
  const sortedTeachers = useMemo(() => sortTeachersAbc(teachers), [teachers]);

  const filteredTeachers = useMemo(
    () =>
      sortedTeachers.filter((t) =>
        matchesVietnameseSearch([t.displayName, t.email, t.role], teacherSearch),
      ),
    [sortedTeachers, teacherSearch],
  );

  const activeCourse = useMemo(
    () => sortedCourses.find((c) => c.id === selectedCourseId) ?? null,
    [sortedCourses, selectedCourseId],
  );

  const availableChapters = useMemo(
    () => activeCourse?.chapters ?? [],
    [activeCourse],
  );

  useEffect(() => {
    if (!availableChapters.some((ch) => ch.id === selectedChapterId)) {
      setSelectedChapterId(availableChapters[0]?.id ?? '');
    }
  }, [availableChapters, selectedChapterId]);

  const activeChapter = useMemo(
    () => availableChapters.find((ch) => ch.id === selectedChapterId) ?? null,
    [availableChapters, selectedChapterId],
  );

  const availableLessons = useMemo(
    () => activeChapter?.lessons ?? [],
    [activeChapter],
  );

  useEffect(() => {
    if (!availableLessons.some((l) => l.id === selectedLessonId)) {
      setSelectedLessonId(availableLessons[0]?.id ?? '');
    }
  }, [availableLessons, selectedLessonId]);

  useEffect(() => {
    const target = sortedCourses.find((c) => c.id === mappingCourseId);
    if (target) {
      setMappingClassIds(target.allowedClassIds);
    }
  }, [sortedCourses, mappingCourseId]);

  const openCreateClass = () => {
    setEditingClass(null);
    setClsCode('');
    setClsName('');
    setClsYear('2026-2027');
    setClsDesc('');
    setClsFormError(null);
    setClassModalOpen(true);
  };

  const openEditClass = (cls: DemoClass) => {
    setEditingClass(cls);
    setClsCode(cls.code);
    setClsName(cls.name);
    setClsYear(cls.academicYear);
    setClsDesc(cls.description);
    setClsFormError(null);
    setClassModalOpen(true);
  };

  const openCreateTeacherModal = () => {
    setEditingTeacherEmail(null);
    setTeacherEmail('');
    setTeacherName('');
    setTeacherRole('teacher');
    setTeacherClassIds([]);
    setTeacherFormError(null);
    setTeacherModalOpen(true);
  };

  const openEditTeacherModal = (teacher: TeacherAccountSummary) => {
    setEditingTeacherEmail(teacher.email);
    setTeacherEmail(teacher.email);
    setTeacherName(teacher.displayName);
    setTeacherRole(teacher.role === 'student' ? 'student' : 'teacher');
    setTeacherClassIds(teacher.assignedClassIds);
    setTeacherFormError(null);
    setTeacherModalOpen(true);
  };

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setClsFormError(null);
    setNotice(null);
    if (!clsCode.trim() || !clsName.trim() || !clsYear.trim()) {
      setClsFormError('Vui lòng nhập đầy đủ mã lớp, tên lớp và năm học.');
      return;
    }
    try {
      setClsSaving(true);
      if (editingClass) {
        await dataService.updateClass(editingClass.id, {
          code: clsCode,
          name: clsName,
          academicYear: clsYear,
          description: clsDesc,
        });
        setNotice(`Đã cập nhật lớp học phần ${clsCode.trim().toUpperCase()}.`);
      } else {
        await dataService.createClass({
          code: clsCode,
          name: clsName,
          academicYear: clsYear,
          description: clsDesc,
        });
        setNotice(`Đã tạo lớp học phần ${clsCode.trim().toUpperCase()}.`);
      }
      setClassModalOpen(false);
      await loadData();
    } catch (err) {
      setClsFormError(
        err instanceof Error ? err.message : 'Không thể lưu thông tin lớp học.',
      );
    } finally {
      setClsSaving(false);
    }
  };

  const handleConfirmArchiveClass = async () => {
    if (!archiveTarget) return;
    try {
      setArchiving(true);
      await dataService.archiveClass(archiveTarget.id);
      setNotice(`Đã lưu trữ lớp ${archiveTarget.code}.`);
      setArchiveTarget(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể lưu trữ lớp học phần.',
      );
    } finally {
      setArchiving(false);
    }
  };

  const toggleSelection = (
    list: string[],
    id: string,
    setter: (next: string[]) => void,
  ) => {
    setter(
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
    );
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setTeacherFormError(null);
    if (!teacherEmail.trim()) {
      setTeacherFormError('Vui lòng nhập email giảng viên.');
      return;
    }
    try {
      setAssigningTeacher(true);
      const saved = await dataService.assignTeacher({
        email: teacherEmail,
        displayName: teacherName.trim() || undefined,
        role: teacherRole,
        assignClassIds: teacherRole === 'teacher' ? teacherClassIds : [],
      });
      setNotice(
        saved.role === 'teacher'
          ? `Đã cấp quyền giảng viên và phân lớp cho ${saved.email}.`
          : `Đã chuyển vai trò tài khoản ${saved.email} về sinh viên.`,
      );
      setTeacherEmail('');
      setTeacherName('');
      setTeacherClassIds([]);
      setEditingTeacherEmail(null);
      setTeacherModalOpen(false);
      await loadData();
    } catch (err) {
      setTeacherFormError(
        err instanceof Error ? err.message : 'Không thể phân quyền giảng viên.',
      );
    } finally {
      setAssigningTeacher(false);
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (!courseCode.trim() || !courseTitle.trim()) {
      setError('Vui lòng nhập mã học phần và tên học phần.');
      return;
    }
    try {
      setCreatingCourse(true);
      const created = await dataService.createCourse({
        code: courseCode,
        title: courseTitle,
        instructorName: courseInstructor.trim() || user?.displayName,
        description: courseDesc.trim(),
        classIds: courseClassIds,
      });
      setNotice(`Đã tạo học phần ${created.code} · ${created.title}.`);
      setCourseCode('');
      setCourseTitle('');
      setCourseInstructor('');
      setCourseDesc('');
      setCourseClassIds([]);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tạo học phần mới.',
      );
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleSaveCourseClasses = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mappingCourseId) return;
    setNotice(null);
    setError(null);
    try {
      setSavingMappings(true);
      await dataService.setCourseClasses(mappingCourseId, mappingClassIds);
      setNotice('Đã cập nhật danh sách lớp được phép học học phần.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật phân quyền lớp cho học phần.',
      );
    } finally {
      setSavingMappings(false);
    }
  };

  const handleCreateChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId || !chapterTitle.trim()) return;
    setNotice(null);
    setError(null);
    try {
      setSavingCurriculum(true);
      await dataService.createChapter({
        courseId: selectedCourseId,
        title: chapterTitle,
        order: availableChapters.length + 1,
      });
      setChapterTitle('');
      setNotice('Đã thêm chương học mới.');
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tạo chương học.',
      );
    } finally {
      setSavingCurriculum(false);
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChapterId || !lessonTitle.trim()) return;
    setNotice(null);
    setError(null);
    try {
      setSavingCurriculum(true);
      await dataService.createLesson({
        chapterId: selectedChapterId,
        title: lessonTitle,
        summary: lessonSummary.trim(),
        order: availableLessons.length + 1,
      });
      setLessonTitle('');
      setLessonSummary('');
      setNotice('Đã thêm bài học mới.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo bài học.');
    } finally {
      setSavingCurriculum(false);
    }
  };

  const handleCreateTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !selectedCourseId ||
      !selectedChapterId ||
      !selectedLessonId ||
      !topicTitle.trim()
    ) {
      return;
    }
    setNotice(null);
    setError(null);
    try {
      setSavingCurriculum(true);
      await dataService.createTopic({
        courseId: selectedCourseId,
        chapterId: selectedChapterId,
        lessonId: selectedLessonId,
        title: topicTitle,
        description: topicDesc.trim(),
        estimatedMinutes: Number(topicMinutes) || 15,
      });
      setTopicTitle('');
      setTopicDesc('');
      setNotice('Đã tạo chủ đề ôn tập mới.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo chủ đề.');
    } finally {
      setSavingCurriculum(false);
    }
  };

  const primaryTabs: Array<{
    id: SetupTab;
    mobileLabel: string;
    desktopLabel: string;
    icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  }> = [
    {
      id: 'student-classes',
      mobileLabel: 'Lớp SV',
      desktopLabel: 'Lớp SV',
      icon: Users,
    },
    {
      id: 'courses-lessons',
      mobileLabel: 'Học phần',
      desktopLabel: 'Học phần & Bài',
      icon: BookOpen,
    },
    {
      id: 'sections',
      mobileLabel: 'Lớp HP',
      desktopLabel: 'Lớp học phần',
      icon: Layers,
    },
    ...(isOwner
      ? [
          {
            id: 'teachers' as const,
            mobileLabel: 'Giảng viên',
            desktopLabel: 'Giảng viên',
            icon: UserPlus,
          },
        ]
      : []),
  ];

  return (
    <AppShell
      pageTitle="Thiết lập hệ thống"
      mobileBackTo={isOwner ? '/owner' : '/teacher'}
      mobileBackLabel={isOwner ? 'Hệ thống' : 'Bảng điều khiển'}
      compactMainPadding
    >
      <div className="min-w-0 space-y-3 sm:space-y-5">
        <DemoModeBanner compact />

        {/* Compact Page Header — sr-only H1 on <sm because AppShell already renders pageTitle in mobile top bar */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="sr-only font-display text-2xl font-bold tracking-tight text-[#191C1C] sm:not-sr-only">
              Thiết lập hệ thống
            </h1>
            <p className="hidden text-sm text-[#3F4947] sm:mt-0.5 sm:block">
              1. Lớp SV → 2. Học phần &amp; Bài → 3. Lớp học phần → 4. Giảng viên · Tự động xếp A–Z.
            </p>
          </div>
          {canRevealLegacy ? (
            <button
              type="button"
              onClick={() => {
                setShowLegacyTabs((prev) => {
                  const next = !prev;
                  if (
                    !next &&
                    (activeTab === 'classes' || activeTab === 'curriculum')
                  ) {
                    setActiveTab('student-classes');
                  }
                  return next;
                });
              }}
              className="hidden min-h-[38px] shrink-0 items-center rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#3F4947] hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:inline-flex"
            >
              {showLegacyTabs ? 'Ẩn dữ liệu cũ' : 'Dữ liệu cũ (Legacy)'}
            </button>
          ) : null}
        </div>

        {/* Mobile-friendly 2x2 grid tabs on < sm, single row segmented bar on sm+ */}
        <div
          className="grid grid-cols-2 gap-1 rounded-xl border border-[#BEC9C6]/60 bg-[#F2F4F2] p-1 sm:flex sm:flex-wrap sm:items-center"
          role="tablist"
          aria-label="Khu vực thiết lập"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            const tabButtons = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                '[role="tab"]',
              ),
            );
            const currentIdx = tabButtons.indexOf(
              event.target as HTMLButtonElement,
            );
            if (currentIdx === -1) return;
            event.preventDefault();
            const nextIdx =
              event.key === 'ArrowRight'
                ? (currentIdx + 1) % tabButtons.length
                : (currentIdx - 1 + tabButtons.length) % tabButtons.length;
            tabButtons[nextIdx]?.focus();
            tabButtons[nextIdx]?.click();
          }}
        >
          {primaryTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`setup-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="setup-panel-active"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:min-h-[40px] sm:justify-start sm:px-4 sm:text-sm ${
                  isActive
                    ? 'bg-[#00443E] text-white shadow-xs'
                    : 'text-[#3F4947] hover:bg-white/80 hover:text-[#191C1C]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                <span className="sm:hidden">{tab.mobileLabel}</span>
                <span className="hidden sm:inline">{tab.desktopLabel}</span>
              </button>
            );
          })}

          {showLegacyTabs ||
          activeTab === 'classes' ||
          activeTab === 'curriculum' ? (
            <>
              <button
                id="setup-tab-classes"
                type="button"
                role="tab"
                aria-selected={activeTab === 'classes'}
                aria-controls="setup-panel-active"
                onClick={() => setActiveTab('classes')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:min-h-[40px] sm:justify-start sm:px-4 sm:text-sm ${
                  activeTab === 'classes'
                    ? 'bg-[#00443E] text-white shadow-xs'
                    : 'text-[#3F4947] hover:bg-white/80 hover:text-[#191C1C]'
                }`}
              >
                <Layers className="h-4 w-4 shrink-0" aria-hidden={true} />
                <span>Lớp cũ ({sortedClasses.length})</span>
              </button>
              <button
                id="setup-tab-curriculum"
                type="button"
                role="tab"
                aria-selected={activeTab === 'curriculum'}
                aria-controls="setup-panel-active"
                onClick={() => setActiveTab('curriculum')}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:min-h-[40px] sm:justify-start sm:px-4 sm:text-sm ${
                  activeTab === 'curriculum'
                    ? 'bg-[#00443E] text-white shadow-xs'
                    : 'text-[#3F4947] hover:bg-white/80 hover:text-[#191C1C]'
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden={true} />
                <span>Cấu trúc cũ ({sortedCourses.length})</span>
              </button>
            </>
          ) : null}
        </div>

        <div
          id="setup-panel-active"
          role="tabpanel"
          aria-labelledby={`setup-tab-${activeTab}`}
          className="space-y-4 sm:space-y-5"
        >
          {activeTab === 'student-classes' ? (
            <StudentClassesTab />
          ) : activeTab === 'courses-lessons' ? (
            <CoursesLessonsTab />
          ) : activeTab === 'sections' ? (
            <CourseSectionsTab initialUnassignedOnly={initialUnassignedOnly} />
          ) : null}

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
              className="flex items-start gap-2 rounded-lg border border-[#A30E0E] bg-[#FFDAD6] px-4 py-3 text-sm text-[#93000A]"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {activeTab === 'classes' ||
          activeTab === 'curriculum' ||
          activeTab === 'teachers' ? (
            loading ? (
              <LoadingState label="Đang tải cấu hình lớp học và học phần..." />
            ) : activeTab === 'classes' ? (
              <section className="space-y-4 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-[#191C1C] tabular-nums">
                      Danh sách lớp cũ ({sortedClasses.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-[#3F4947]">
                      Đồng bộ 1-1 với tab Lớp SV. Nên ưu tiên tạo lớp mới tại tab Lớp SV hoặc Lớp học phần.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateClass}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:min-h-[40px]"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Tạo lớp cũ
                  </button>
                </div>

                {sortedClasses.length === 0 ? (
                  <p className="text-sm text-[#3F4947]">
                    Chưa có lớp học nào. Nhấn &quot;Tạo lớp cũ&quot; để khởi tạo.
                  </p>
                ) : (
                  <div className="divide-y divide-[#ECEEED]">
                    {sortedClasses.map((cls) => (
                      <div
                        key={cls.id}
                        className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-[#CAE5E0] px-2 py-0.5 font-mono text-xs font-semibold text-[#00443E]">
                              {cls.code}
                            </span>
                            <h3 className="text-sm font-semibold text-[#191C1C]">
                              {cls.name}
                            </h3>
                            <span className="text-xs text-[#3F4947] tabular-nums">
                              · {cls.academicYear}
                            </span>
                          </div>
                          {cls.description ? (
                            <p className="mt-1 text-xs text-[#3F4947]">
                              {cls.description}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditClass(cls)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3.5 py-2 text-xs font-medium text-[#191C1C] hover:bg-[#F8FAF8] sm:min-h-[36px]"
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            Sửa
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(cls)}
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#A30E0E] bg-white px-3.5 py-2 text-xs font-medium text-[#A30E0E] hover:bg-[#FFDAD6] sm:min-h-[36px]"
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                            Lưu trữ
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : activeTab === 'teachers' && isOwner ? (
              <section className="space-y-4 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-[#191C1C] tabular-nums">
                      Tài khoản Giảng viên &amp; Owner ({filteredTeachers.length})
                    </h2>
                    <p className="mt-0.5 text-xs text-[#3F4947]">
                      Tự động xếp A–Z theo tên. Cấp quyền hoặc sửa phân công lớp cho giảng viên.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openCreateTeacherModal}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap sm:min-h-[40px]"
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Cấp quyền GV
                  </button>
                </div>

                {/* Quick search bar */}
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                    aria-hidden="true"
                  />
                  <label htmlFor="setup-teacher-search" className="sr-only">
                    Tìm kiếm giảng viên theo tên hoặc email
                  </label>
                  <input
                    id="setup-teacher-search"
                    type="search"
                    value={teacherSearch}
                    onChange={(e) => setTeacherSearch(e.target.value)}
                    placeholder="Tìm tên hoặc email..."
                    className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pr-10 pl-9 text-base text-[#191C1C] placeholder:text-[#3F4947] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                  />
                  {teacherSearch ? (
                    <button
                      type="button"
                      onClick={() => setTeacherSearch('')}
                      aria-label="Xóa từ khóa tìm kiếm giảng viên"
                      className="absolute top-1/2 right-1 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#ECEEED]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>

                {filteredTeachers.length === 0 ? (
                  <p className="py-4 text-center text-sm text-[#3F4947]">
                    {teacherSearch
                      ? 'Không tìm thấy tài khoản giảng viên phù hợp.'
                      : 'Chưa có tài khoản giảng viên nào.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[#ECEEED]">
                    {filteredTeachers.map((t) => {
                      const assignedCodes = t.assignedClassIds
                        .map(
                          (id) =>
                            sortedClasses.find((c) => c.id === id)?.code ?? id,
                        )
                        .sort(compareViNatural);

                      return (
                        <div
                          key={t.id}
                          className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-[#191C1C]">
                                {t.displayName}
                              </p>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  t.role === 'owner'
                                    ? 'bg-[#00443E] text-white'
                                    : 'bg-[#CAE5E0] text-[#223C39]'
                                }`}
                              >
                                {t.role === 'owner' ? 'Owner' : 'Giảng viên'}
                              </span>
                            </div>
                            <p className="mt-0.5 break-all font-mono text-xs text-[#3F4947]">
                              {t.email}
                            </p>
                            <p className="mt-1 text-xs text-[#3F4947]">
                              Lớp phụ trách:{' '}
                              {assignedCodes.length > 0 ? (
                                <span className="font-mono font-medium text-[#191C1C]">
                                  {assignedCodes.join(', ')}
                                </span>
                              ) : (
                                'Chưa gán lớp riêng'
                              )}
                            </p>
                          </div>

                          {t.role !== 'owner' ? (
                            <button
                              type="button"
                              onClick={() => openEditTeacherModal(t)}
                              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3.5 py-2 text-xs font-semibold text-[#191C1C] hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[36px]"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              Sửa quyền
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <div className="space-y-5">
                {/* 1. Create Course + Course Class Mappings (Legacy) */}
                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <section className="min-w-0 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
                    <h2 className="font-display text-base font-semibold text-[#191C1C]">
                      Tạo học phần mới (Cũ)
                    </h2>
                    <form
                      onSubmit={(e) => void handleCreateCourse(e)}
                      className="mt-4 space-y-3.5"
                    >
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="legacy-course-code"
                            className="block text-xs font-medium text-[#191C1C]"
                          >
                            Mã học phần *
                          </label>
                          <input
                            id="legacy-course-code"
                            type="text"
                            required
                            value={courseCode}
                            onChange={(e) => setCourseCode(e.target.value)}
                            placeholder="SLH-2026"
                            className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 font-mono text-base uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="legacy-course-instructor"
                            className="block text-xs font-medium text-[#191C1C]"
                          >
                            Giảng viên phụ trách
                          </label>
                          <input
                            id="legacy-course-instructor"
                            type="text"
                            value={courseInstructor}
                            onChange={(e) => setCourseInstructor(e.target.value)}
                            placeholder={
                              user?.displayName ??
                              'Học hàm/Học vị và họ tên giảng viên'
                            }
                            className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="legacy-course-title"
                          className="block text-xs font-medium text-[#191C1C]"
                        >
                          Tên học phần *
                        </label>
                        <input
                          id="legacy-course-title"
                          type="text"
                          required
                          value={courseTitle}
                          onChange={(e) => setCourseTitle(e.target.value)}
                          placeholder="Sinh lý học Y khoa"
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="legacy-course-desc"
                          className="block text-xs font-medium text-[#191C1C]"
                        >
                          Mô tả ngắn
                        </label>
                        <input
                          id="legacy-course-desc"
                          type="text"
                          value={courseDesc}
                          onChange={(e) => setCourseDesc(e.target.value)}
                          placeholder="Nội dung cốt lõi dành cho sinh viên Y khoa"
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                        />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#191C1C]">
                          Lớp được phép truy cập học phần
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-2 rounded-lg border border-[#BEC9C6] p-2.5">
                          {sortedClasses.map((cls) => (
                            <label
                              key={cls.id}
                              className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border border-[#ECEEED] bg-[#F8FAF8] px-2.5 py-1 text-xs sm:min-h-[36px]"
                            >
                              <input
                                type="checkbox"
                                checked={courseClassIds.includes(cls.id)}
                                onChange={() =>
                                  toggleSelection(
                                    courseClassIds,
                                    cls.id,
                                    setCourseClassIds,
                                  )
                                }
                                className="h-5 w-5 rounded border-[#BEC9C6] text-[#00443E]"
                              />
                              <span className="font-mono">{cls.code}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={creatingCourse}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-60 sm:min-h-[40px]"
                      >
                        <FolderPlus className="h-4 w-4" aria-hidden="true" />
                        {creatingCourse ? 'Đang tạo...' : 'Tạo học phần'}
                      </button>
                    </form>
                  </section>

                  <section className="min-w-0 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
                    <h2 className="font-display text-base font-semibold text-[#191C1C]">
                      Phân quyền lớp cho học phần hiện có
                    </h2>
                    <form
                      onSubmit={(e) => void handleSaveCourseClasses(e)}
                      className="mt-4 space-y-4"
                    >
                      <div>
                        <label
                          htmlFor="legacy-mapping-course"
                          className="block text-xs font-medium text-[#191C1C]"
                        >
                          Chọn học phần
                        </label>
                        <select
                          id="legacy-mapping-course"
                          value={mappingCourseId}
                          onChange={(e) => setMappingCourseId(e.target.value)}
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                        >
                          {sortedCourses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} · {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#191C1C]">
                          Các lớp được phép học
                        </p>
                        <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-[#BEC9C6] p-2.5">
                          {sortedClasses.map((cls) => (
                            <label
                              key={cls.id}
                              className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1 text-xs text-[#191C1C] hover:bg-[#F8FAF8] sm:min-h-[38px]"
                            >
                              <input
                                type="checkbox"
                                checked={mappingClassIds.includes(cls.id)}
                                onChange={() =>
                                  toggleSelection(
                                    mappingClassIds,
                                    cls.id,
                                    setMappingClassIds,
                                  )
                                }
                                className="h-5 w-5 rounded border-[#BEC9C6] text-[#00443E]"
                              />
                              <span className="font-mono font-semibold text-[#00443E]">
                                {cls.code}
                              </span>
                              <span className="truncate">{cls.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={savingMappings || !mappingCourseId}
                        className="inline-flex min-h-[44px] items-center rounded-lg border border-[#00443E] bg-white px-4 py-2 text-sm font-medium text-[#00443E] hover:bg-[#CAE5E0] disabled:opacity-50 sm:min-h-[40px]"
                      >
                        {savingMappings
                          ? 'Đang lưu...'
                          : 'Cập nhật phân quyền lớp'}
                      </button>
                    </form>
                  </section>
                </div>

                {/* 2. Hierarchy Builder: Chapter -> Lesson -> Topic */}
                <section className="rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[#191C1C]">
                        Xây dựng cây nội dung: Chương · Bài học · Chủ đề
                      </h2>
                      <p className="mt-0.5 text-xs text-[#3F4947]">
                        Chọn học phần để thêm Chương, Bài học và Chủ đề trắc nghiệm mới.
                      </p>
                    </div>
                    <select
                      aria-label="Chọn học phần để xây dựng cây nội dung"
                      value={selectedCourseId}
                      onChange={(e) => setSelectedCourseId(e.target.value)}
                      className="min-h-[44px] rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base font-medium focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                    >
                      {sortedCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.code} · {c.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <form
                      onSubmit={(e) => void handleCreateChapter(e)}
                      className="space-y-3 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-4"
                    >
                      <h3 className="text-sm font-semibold text-[#191C1C]">
                        1. Thêm Chương học
                      </h3>
                      <input
                        type="text"
                        aria-label="Tên chương học"
                        required
                        value={chapterTitle}
                        onChange={(e) => setChapterTitle(e.target.value)}
                        placeholder="Ví dụ: Chương 1: Sinh lý Hô hấp"
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                      />
                      <button
                        type="submit"
                        disabled={savingCurriculum || !selectedCourseId}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00443E] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                      >
                        Thêm Chương
                      </button>
                    </form>

                    <form
                      onSubmit={(e) => void handleCreateLesson(e)}
                      className="space-y-3 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-4"
                    >
                      <h3 className="text-sm font-semibold text-[#191C1C]">
                        2. Thêm Bài học
                      </h3>
                      <select
                        aria-label="Chọn chương cho bài học mới"
                        value={selectedChapterId}
                        onChange={(e) => setSelectedChapterId(e.target.value)}
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-xs"
                      >
                        {availableChapters.length === 0 ? (
                          <option value="">(Chưa có chương nào)</option>
                        ) : (
                          availableChapters.map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              {ch.title}
                            </option>
                          ))
                        )}
                      </select>
                      <input
                        type="text"
                        aria-label="Tên bài học"
                        required
                        value={lessonTitle}
                        onChange={(e) => setLessonTitle(e.target.value)}
                        placeholder="Tên bài học..."
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                      />
                      <input
                        type="text"
                        aria-label="Tóm tắt bài học"
                        value={lessonSummary}
                        onChange={(e) => setLessonSummary(e.target.value)}
                        placeholder="Tóm tắt ngắn (tùy chọn)"
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-xs"
                      />
                      <button
                        type="submit"
                        disabled={savingCurriculum || !selectedChapterId}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00443E] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                      >
                        Thêm Bài học
                      </button>
                    </form>

                    <form
                      onSubmit={(e) => void handleCreateTopic(e)}
                      className="space-y-3 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-4"
                    >
                      <h3 className="text-sm font-semibold text-[#191C1C]">
                        3. Thêm Chủ đề Trắc nghiệm
                      </h3>
                      <select
                        aria-label="Chọn bài học cho chủ đề mới"
                        value={selectedLessonId}
                        onChange={(e) => setSelectedLessonId(e.target.value)}
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-xs"
                      >
                        {availableLessons.length === 0 ? (
                          <option value="">(Chưa có bài học nào)</option>
                        ) : (
                          availableLessons.map((les) => (
                            <option key={les.id} value={les.id}>
                              {les.title}
                            </option>
                          ))
                        )}
                      </select>
                      <input
                        type="text"
                        aria-label="Tên chủ đề trắc nghiệm"
                        required
                        value={topicTitle}
                        onChange={(e) => setTopicTitle(e.target.value)}
                        placeholder="Tên chủ đề..."
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          aria-label="Mô tả chủ đề"
                          value={topicDesc}
                          onChange={(e) => setTopicDesc(e.target.value)}
                          placeholder="Mô tả..."
                          className="min-h-[44px] flex-1 rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-xs"
                        />
                        <input
                          type="number"
                          aria-label="Thời gian ước tính (phút)"
                          min={1}
                          max={180}
                          value={topicMinutes}
                          onChange={(e) => setTopicMinutes(Number(e.target.value))}
                          title="Thời gian ước tính (phút)"
                          className="min-h-[44px] w-20 rounded-lg border border-[#BEC9C6] bg-white px-2 py-2 font-mono text-base tabular-nums focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={savingCurriculum || !selectedLessonId}
                        className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00443E] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                      >
                        Thêm Chủ đề
                      </button>
                    </form>
                  </div>
                </section>
              </div>
            )
          ) : null}
        </div>

        {/* Collapsible 6-step workflow reference & mobile Legacy toggle placed below workspace so active lists start immediately above the fold */}
        <div className="space-y-3 pt-1">
          {user?.role === 'owner' || user?.role === 'teacher' ? (
            <StudentWorkflowAuditPanel
              viewerRole={user.role}
              defaultExpanded={false}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          ) : null}

          {canRevealLegacy ? (
            <div className="flex justify-start sm:hidden">
              <button
                type="button"
                onClick={() => {
                  setShowLegacyTabs((prev) => {
                    const next = !prev;
                    if (
                      !next &&
                      (activeTab === 'classes' || activeTab === 'curriculum')
                    ) {
                      setActiveTab('student-classes');
                    }
                    return next;
                  });
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] bg-white px-3.5 text-xs font-medium text-[#3F4947] hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-[#00443E]"
              >
                {showLegacyTabs ? 'Ẩn dữ liệu cũ' : 'Mở dữ liệu cũ (Legacy)'}
              </button>
            </div>
          ) : null}
        </div>

        {/* Assign / Edit Teacher Modal (Owner only) */}
        <ModalDialog
          open={teacherModalOpen}
          title={
            editingTeacherEmail
              ? 'Cập nhật phân quyền Giảng viên'
              : 'Cấp quyền Giảng viên'
          }
          onClose={() => setTeacherModalOpen(false)}
          busy={assigningTeacher}
          maxWidthClass="max-w-lg"
          closeLabel="Đóng biểu mẫu phân quyền giảng viên"
        >
          <form
            onSubmit={(e) => void handleAssignTeacher(e)}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="teacher-email"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Email Google của giảng viên *
              </label>
              <input
                id="teacher-email"
                type="email"
                required
                readOnly={Boolean(editingTeacherEmail)}
                value={teacherEmail}
                onChange={(e) => setTeacherEmail(e.target.value)}
                placeholder="gv.nguyen@campus.edu.vn"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] read-only:bg-[#F2F4F2] sm:min-h-[40px] sm:text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="teacher-name"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Họ và tên hiển thị
              </label>
              <input
                id="teacher-name"
                type="text"
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                placeholder="Học hàm/Học vị và họ tên giảng viên"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="teacher-role"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Vai trò hệ thống
              </label>
              <select
                id="teacher-role"
                value={teacherRole}
                onChange={(e) =>
                  setTeacherRole(
                    e.target.value === 'student' ? 'student' : 'teacher',
                  )
                }
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              >
                <option value="teacher">Giảng viên (Teacher)</option>
                <option value="student">Thu hồi về Sinh viên (Student)</option>
              </select>
            </div>

            {teacherRole === 'teacher' ? (
              <div>
                <p className="text-xs font-medium text-[#191C1C]">
                  Phân công lớp phụ trách (đã xếp A–Z)
                </p>
                <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded-lg border border-[#BEC9C6] p-2">
                  {sortedClasses.length === 0 ? (
                    <p className="p-2 text-xs text-[#3F4947]">
                      Chưa có lớp nào để phân công.
                    </p>
                  ) : (
                    sortedClasses.map((cls) => (
                      <label
                        key={cls.id}
                        className="flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md px-2 text-xs text-[#191C1C] hover:bg-[#F8FAF8] sm:min-h-[36px]"
                      >
                        <input
                          type="checkbox"
                          checked={teacherClassIds.includes(cls.id)}
                          onChange={() =>
                            toggleSelection(
                              teacherClassIds,
                              cls.id,
                              setTeacherClassIds,
                            )
                          }
                          className="h-5 w-5 rounded border-[#BEC9C6] text-[#00443E] sm:h-4 sm:w-4"
                        />
                        <span className="font-mono font-semibold text-[#00443E]">
                          {cls.code}
                        </span>
                        <span className="truncate">{cls.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
            ) : null}

            {teacherFormError ? <ErrorState message={teacherFormError} /> : null}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTeacherModalOpen(false)}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm font-medium text-[#191C1C] hover:bg-[#F8FAF8] sm:min-h-[40px]"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={assigningTeacher}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-60 sm:min-h-[40px]"
              >
                {assigningTeacher ? 'Đang lưu...' : 'Lưu phân quyền'}
              </button>
            </div>
          </form>
        </ModalDialog>

        {/* Create / Edit Class Modal (Legacy) */}
        <ModalDialog
          open={classModalOpen}
          title={editingClass ? 'Chỉnh sửa lớp học' : 'Tạo lớp học mới'}
          onClose={() => setClassModalOpen(false)}
          busy={clsSaving}
          maxWidthClass="max-w-md"
          closeLabel="Đóng biểu mẫu lớp học"
        >
          <form
            onSubmit={(e) => void handleSaveClass(e)}
            className="space-y-4"
          >
            <div>
              <label
                htmlFor="legacy-cls-code"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Mã lớp *
              </label>
              <input
                id="legacy-cls-code"
                type="text"
                required
                value={clsCode}
                onChange={(e) => setClsCode(e.target.value)}
                placeholder="YK26A"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 font-mono text-base uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="legacy-cls-name"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Tên lớp học *
              </label>
              <input
                id="legacy-cls-name"
                type="text"
                required
                value={clsName}
                onChange={(e) => setClsName(e.target.value)}
                placeholder="Y khoa K26 - Nhóm A"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="legacy-cls-year"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Năm học *
              </label>
              <input
                id="legacy-cls-year"
                type="text"
                required
                value={clsYear}
                onChange={(e) => setClsYear(e.target.value)}
                placeholder="2026-2027"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="legacy-cls-desc"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Mô tả
              </label>
              <textarea
                id="legacy-cls-desc"
                rows={2}
                value={clsDesc}
                onChange={(e) => setClsDesc(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
              />
            </div>
            {clsFormError ? <ErrorState message={clsFormError} /> : null}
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
                disabled={clsSaving}
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-60 sm:min-h-[40px]"
              >
                {clsSaving ? 'Đang lưu...' : 'Lưu lớp học'}
              </button>
            </div>
          </form>
        </ModalDialog>

        <ConfirmDialog
          open={archiveTarget !== null}
          title="Xác nhận lưu trữ lớp học?"
          description={
            archiveTarget
              ? `Lớp "${archiveTarget.code} · ${archiveTarget.name}" sẽ ngừng hiển thị với sinh viên mới.`
              : ''
          }
          confirmLabel="Lưu trữ lớp"
          tone="danger"
          busy={archiving}
          onConfirm={() => void handleConfirmArchiveClass()}
          onCancel={() => setArchiveTarget(null)}
        />
      </div>
    </AppShell>
  );
}
