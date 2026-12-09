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
  Users,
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

  // Class create / edit state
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

  // Teacher assign state (Owner only)
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherRole, setTeacherRole] = useState<'teacher' | 'student'>('teacher');
  const [teacherClassIds, setTeacherClassIds] = useState<string[]>([]);
  const [assigningTeacher, setAssigningTeacher] = useState(false);

  // Course / Chapter / Lesson / Topic state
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

  // Course class-mapping inline editor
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
      setClasses(classList);
      setCourses(courseList);
      setTeachers(teacherList);

      const firstCourse = courseList[0];
      setSelectedCourseId((prev) =>
        courseList.some((c) => c.id === prev) ? prev : firstCourse?.id ?? ''
      );
      setMappingCourseId((prev) =>
        courseList.some((c) => c.id === prev) ? prev : firstCourse?.id ?? ''
      );
      if (firstCourse) {
        setMappingClassIds((prev) =>
          prev.length > 0 ? prev : firstCourse.allowedClassIds
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu thiết lập lớp học và học phần.'
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, isOwner]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId]
  );

  const availableChapters = useMemo(
    () => activeCourse?.chapters ?? [],
    [activeCourse]
  );

  useEffect(() => {
    if (!availableChapters.some((ch) => ch.id === selectedChapterId)) {
      setSelectedChapterId(availableChapters[0]?.id ?? '');
    }
  }, [availableChapters, selectedChapterId]);

  const activeChapter = useMemo(
    () => availableChapters.find((ch) => ch.id === selectedChapterId) ?? null,
    [availableChapters, selectedChapterId]
  );

  const availableLessons = useMemo(
    () => activeChapter?.lessons ?? [],
    [activeChapter]
  );

  useEffect(() => {
    if (!availableLessons.some((l) => l.id === selectedLessonId)) {
      setSelectedLessonId(availableLessons[0]?.id ?? '');
    }
  }, [availableLessons, selectedLessonId]);

  useEffect(() => {
    const target = courses.find((c) => c.id === mappingCourseId);
    if (target) {
      setMappingClassIds(target.allowedClassIds);
    }
  }, [courses, mappingCourseId]);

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
        err instanceof Error ? err.message : 'Không thể lưu thông tin lớp học.'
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
        err instanceof Error ? err.message : 'Không thể lưu trữ lớp học phần.'
      );
    } finally {
      setArchiving(false);
    }
  };

  const toggleSelection = (
    list: string[],
    id: string,
    setter: (next: string[]) => void
  ) => {
    setter(
      list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
    );
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    if (!teacherEmail.trim()) {
      setError('Vui lòng nhập email giảng viên.');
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
          : `Đã chuyển vai trò tài khoản ${saved.email} về sinh viên.`
      );
      setTeacherEmail('');
      setTeacherName('');
      setTeacherClassIds([]);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể phân quyền giảng viên.'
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
        err instanceof Error ? err.message : 'Không thể tạo học phần mới.'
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
          : 'Không thể cập nhật phân quyền lớp cho học phần.'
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
      setError(err instanceof Error ? err.message : 'Không thể tạo chương học.');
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
    if (!selectedCourseId || !selectedChapterId || !selectedLessonId || !topicTitle.trim()) {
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

  return (
    <AppShell
      pageTitle="Thiết lập lớp học & học phần"
      mobileBackTo={isOwner ? '/owner' : '/teacher'}
      mobileBackLabel={isOwner ? 'Hệ thống' : 'Bảng điều khiển'}
      compactMainPadding
    >
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <DemoModeBanner compact />

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#191C1C] sm:text-2xl">
              Thiết lập Lớp SV, Học phần, LHP &amp; Phân quyền từng Bài học
            </h1>
            <p className="mt-1 hidden text-sm text-[#3F4947] sm:block">
              Luồng chuẩn đã tối ưu hóa: <strong>(1) Lớp SV hành chính</strong> →{' '}
              <strong>(2) Học phần &amp; Bài (B01..Bxx)</strong> →{' '}
              <strong>(3) Lớp học phần (LHP) &amp; Mở khóa từng bài</strong>.
            </p>
          </div>
          {activeTab === 'classes' ? (
            <button
              type="button"
              onClick={openCreateClass}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo lớp học phần
            </button>
          ) : null}
        </div>

        {user?.role === 'owner' || user?.role === 'teacher' ? (
          <StudentWorkflowAuditPanel
            viewerRole={user.role}
            defaultExpanded={false}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        ) : null}

        {/* Navigation Tabs — horizontal snap rail on mobile, wrapping on md+, Legacy tabs hidden behind secondary expand button */}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div
            className="no-scrollbar flex min-w-0 flex-1 flex-nowrap snap-x gap-1.5 overflow-x-auto rounded-lg bg-[#F2F4F2] p-1 md:flex-wrap"
            role="tablist"
            aria-label="Khu vực thiết lập"
            onKeyDown={(event) => {
              if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
              const tabButtons = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')
              );
              const currentIdx = tabButtons.indexOf(event.target as HTMLButtonElement);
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
            <button
              id="setup-tab-student-classes"
              type="button"
              role="tab"
              aria-selected={activeTab === 'student-classes'}
              aria-controls="setup-panel-active"
              onClick={() => setActiveTab('student-classes')}
              className={`inline-flex min-h-[44px] shrink-0 snap-start items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] sm:px-4 sm:text-sm ${activeTab === 'student-classes'
                  ? 'bg-[#00443E] text-white shadow-xs'
                  : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                }`}
            >
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              Lớp SV
            </button>
            <button
              id="setup-tab-courses-lessons"
              type="button"
              role="tab"
              aria-selected={activeTab === 'courses-lessons'}
              aria-controls="setup-panel-active"
              onClick={() => setActiveTab('courses-lessons')}
              className={`inline-flex min-h-[44px] shrink-0 snap-start items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] sm:px-4 sm:text-sm ${activeTab === 'courses-lessons'
                  ? 'bg-[#00443E] text-white shadow-xs'
                  : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                }`}
            >
              <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              Học phần &amp; Bài (B01..B08)
            </button>
            <button
              id="setup-tab-sections"
              type="button"
              role="tab"
              aria-selected={activeTab === 'sections'}
              aria-controls="setup-panel-active"
              onClick={() => setActiveTab('sections')}
              className={`inline-flex min-h-[44px] shrink-0 snap-start items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] sm:px-4 sm:text-sm ${activeTab === 'sections'
                  ? 'bg-[#00443E] text-white shadow-xs'
                  : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                }`}
            >
              <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
              Lớp học phần (LHP)
            </button>
            {isOwner ? (
              <button
                id="setup-tab-teachers"
                type="button"
                role="tab"
                aria-selected={activeTab === 'teachers'}
                aria-controls="setup-panel-active"
                onClick={() => setActiveTab('teachers')}
                className={`inline-flex min-h-[44px] shrink-0 snap-start items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] sm:px-4 sm:text-sm ${activeTab === 'teachers'
                    ? 'bg-[#00443E] text-white shadow-xs'
                    : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                  }`}
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                Giảng viên (Owner)
              </button>
            ) : null}
            {showLegacyTabs || activeTab === 'classes' || activeTab === 'curriculum' ? (
              <>
                <button
                  id="setup-tab-classes"
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'classes'}
                  aria-controls="setup-panel-active"
                  onClick={() => setActiveTab('classes')}
                  className={`inline-flex min-h-[44px] shrink-0 snap-start items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] sm:px-4 sm:text-sm ${activeTab === 'classes'
                      ? 'bg-[#00443E] text-white shadow-xs'
                      : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                    }`}
                >
                  <Layers className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Lớp học (Legacy · {classes.length})
                </button>
                <button
                  id="setup-tab-curriculum"
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'curriculum'}
                  aria-controls="setup-panel-active"
                  onClick={() => setActiveTab('curriculum')}
                  className={`inline-flex min-h-[44px] shrink-0 snap-start items-center gap-2 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] sm:px-4 sm:text-sm ${activeTab === 'curriculum'
                      ? 'bg-[#00443E] text-white shadow-xs'
                      : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                    }`}
                >
                  <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Cấu trúc cũ (Legacy · {courses.length})
                </button>
              </>
            ) : null}
          </div>
          {canRevealLegacy ? (
            <button
              type="button"
              onClick={() => {
                setShowLegacyTabs((prev) => {
                  const next = !prev;
                  if (!next && (activeTab === 'classes' || activeTab === 'curriculum')) {
                    setActiveTab('student-classes');
                  }
                  return next;
                });
              }}
              className="inline-flex min-h-[44px] self-start shrink-0 items-center rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-medium text-[#3F4947] hover:bg-[#F2F4F2] whitespace-nowrap sm:min-h-[40px] sm:self-auto"
            >
              {showLegacyTabs ? 'Ẩn dữ liệu cũ' : 'Mở dữ liệu cũ (Legacy)'}
            </button>
          ) : null}
        </div>

        <div
          id="setup-panel-active"
          role="tabpanel"
          aria-labelledby={`setup-tab-${activeTab}`}
          className="space-y-6"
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

        {activeTab === 'classes' || activeTab === 'curriculum' || activeTab === 'teachers' ? (
          loading ? (
            <LoadingState label="Đang tải cấu hình lớp học và học phần…" />
          ) : activeTab === 'classes' ? (
            <section className="rounded-lg border border-[#BEC9C6] bg-white p-5 sm:p-6 space-y-4">
              <div className="rounded-lg border border-[#BEC9C6] bg-[#CAE5E0]/70 p-4 text-xs text-[#00443E]">
                <p className="font-bold">
                  Chế độ Tương thích Legacy (Đồng bộ 1-1 tự động với tab &quot;Lớp SV&quot;)
                </p>
                <p className="mt-1 text-[#191C1C]">
                  Khi bạn tạo <strong>Lớp SV hành chính</strong> ở tab <strong>Lớp SV</strong>, hệ thống đã tự động tạo và liên kết 1-1 một bản ghi tại bảng <code className="font-mono">classes</code> qua <code className="font-mono">linked_class_id</code> để sinh viên đăng nhập lần đầu có thể chọn lớp xin duyệt. Bạn nên ưu tiên tạo lớp mới tại tab <strong>Lớp SV</strong> (cho lớp niên khóa) hoặc <strong>Lớp học phần (LHP)</strong> (cho lớp môn học).
                </p>
              </div>
              <h2 className="text-base font-semibold text-[#191C1C]">
                Danh sách lớp học phần
              </h2>
              {classes.length === 0 ? (
                <p className="mt-4 text-sm text-[#3F4947]">
                  Chưa có lớp học phần nào. Nhấn "Tạo lớp học phần" để khởi tạo.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#ECEEED]">
                  {classes.map((cls) => (
                    <div
                      key={cls.id}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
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
                            · Năm học {cls.academicYear}
                          </span>
                        </div>
                        {cls.description ? (
                          <p className="mt-1 text-xs text-[#3F4947]">
                            {cls.description}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditClass(cls)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3.5 py-2 text-xs font-medium text-[#191C1C] hover:bg-[#F8FAF8]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => setArchiveTarget(cls)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#A30E0E] bg-white px-3.5 py-2 text-xs font-medium text-[#A30E0E] hover:bg-[#FFDAD6]"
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
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section className="min-w-0 rounded-lg border border-[#BEC9C6] bg-white p-5 sm:p-6 lg:col-span-5">
                <h2 className="text-base font-semibold text-[#191C1C]">
                  Phân quyền Giảng viên (Owner)
                </h2>
                <p className="mt-1 text-xs text-[#3F4947]">
                  Cấp quyền giảng viên theo email và chọn các lớp được phép quản
                  lý Accept List / Yêu cầu truy cập.
                </p>
                <form
                  onSubmit={(e) => void handleAssignTeacher(e)}
                  className="mt-4 space-y-4"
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
                      value={teacherEmail}
                      onChange={(e) => setTeacherEmail(e.target.value)}
                      placeholder="gv.nguyen@campus.edu.vn"
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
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
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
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
                          e.target.value === 'student' ? 'student' : 'teacher'
                        )
                      }
                      className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
                    >
                      <option value="teacher">Giảng viên (Teacher)</option>
                      <option value="student">Thu hồi về Sinh viên (Student)</option>
                    </select>
                  </div>

                  {teacherRole === 'teacher' ? (
                    <div>
                      <p className="text-xs font-medium text-[#191C1C]">
                        Phân công lớp phụ trách
                      </p>
                      <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-[#BEC9C6] p-2.5">
                        {classes.map((cls) => (
                          <label
                            key={cls.id}
                            className="flex min-h-[44px] cursor-pointer items-center gap-2 text-xs text-[#191C1C] sm:min-h-[36px]"
                          >
                            <input
                              type="checkbox"
                              checked={teacherClassIds.includes(cls.id)}
                              onChange={() =>
                                toggleSelection(
                                  teacherClassIds,
                                  cls.id,
                                  setTeacherClassIds
                                )
                              }
                              className="h-4 w-4 rounded border-[#BEC9C6] text-[#00443E]"
                            />
                            <span className="font-mono font-semibold text-[#00443E]">
                              {cls.code}
                            </span>
                            <span className="truncate">{cls.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={assigningTeacher}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-60"
                  >
                    {assigningTeacher
                      ? 'Đang cập nhật quyền...'
                      : 'Lưu phân quyền'}
                  </button>
                </form>
              </section>

              <section className="rounded-lg border border-[#BEC9C6] bg-white p-5 sm:p-6 lg:col-span-7">
                <h2 className="text-base font-semibold text-[#191C1C]">
                  Tài khoản Giảng viên & Owner
                </h2>
                <div className="mt-4 divide-y divide-[#ECEEED]">
                  {teachers.map((t) => (
                    <div key={t.id} className="py-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-[#191C1C]">
                            {t.displayName}
                          </p>
                          <p className="font-mono text-xs text-[#3F4947]">
                            {t.email}
                          </p>
                        </div>
                        <span className="rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-xs font-medium text-[#00443E]">
                          {t.role === 'owner' ? 'Owner' : 'Giảng viên'}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#3F4947]">
                        Lớp phụ trách:{' '}
                        {t.assignedClassIds.length > 0
                          ? t.assignedClassIds
                            .map(
                              (id) =>
                                classes.find((c) => c.id === id)?.code ?? id
                            )
                            .join(', ')
                          : 'Chưa gán lớp riêng'}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <div className="space-y-6">
              {/* 1. Create Course + Course Class Mappings */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <section className="min-w-0 rounded-lg border border-[#BEC9C6] bg-white p-5 sm:p-6">
                  <h2 className="text-base font-semibold text-[#191C1C]">
                    Tạo học phần mới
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
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 font-mono text-sm uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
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
                          placeholder={user?.displayName ?? 'Học hàm/Học vị và họ tên giảng viên'}
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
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
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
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
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
                      />
                    </div>
                    <div>
                      <p className="text-xs font-medium text-[#191C1C]">
                        Lớp được phép truy cập học phần
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-2 rounded-lg border border-[#BEC9C6] p-2.5">
                        {classes.map((cls) => (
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
                                  setCourseClassIds
                                )
                              }
                              className="h-6 w-6 rounded border-[#BEC9C6] text-[#00443E]"
                            />
                            <span className="font-mono">{cls.code}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={creatingCourse}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-60 sm:min-h-[42px]"
                    >
                      <FolderPlus className="h-4 w-4" aria-hidden="true" />
                      {creatingCourse ? 'Đang tạo...' : 'Tạo học phần'}
                    </button>
                  </form>
                </section>

                <section className="min-w-0 rounded-lg border border-[#BEC9C6] bg-white p-5 sm:p-6">
                  <h2 className="text-base font-semibold text-[#191C1C]">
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
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
                      >
                        {courses.map((c) => (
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
                      <div className="mt-2 space-y-2 rounded-lg border border-[#BEC9C6] p-3">
                        {classes.map((cls) => (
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
                                  setMappingClassIds
                                )
                              }
                              className="h-6 w-6 rounded border-[#BEC9C6] text-[#00443E]"
                            />
                            <span className="font-mono font-semibold text-[#00443E]">
                              {cls.code}
                            </span>
                            <span>{cls.name}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={savingMappings || !mappingCourseId}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-[#00443E] bg-white px-4 py-2 text-sm font-medium text-[#00443E] hover:bg-[#CAE5E0] disabled:opacity-50 sm:min-h-[42px]"
                    >
                      {savingMappings ? 'Đang lưu...' : 'Cập nhật phân quyền lớp'}
                    </button>
                  </form>
                </section>
              </div>

              {/* 2. Hierarchy Builder: Chapter -> Lesson -> Topic */}
              <section className="rounded-lg border border-[#BEC9C6] bg-white p-5 sm:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-[#191C1C]">
                      Xây dựng cây nội dung: Chương · Bài học · Chủ đề
                    </h2>
                    <p className="mt-0.5 text-xs text-[#3F4947]">
                      Chọn học phần bên dưới để thêm Chương, Bài học và Chủ đề
                      trắc nghiệm mới.
                    </p>
                  </div>
                  <select
                    aria-label="Chọn học phần để xây dựng cây nội dung"
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="min-h-[44px] rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-sm font-medium focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} · {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-3">
                  {/* Chapter Form */}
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
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
                    />
                    <button
                      type="submit"
                      disabled={savingCurriculum || !selectedCourseId}
                      className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00443E] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                    >
                      Thêm Chương
                    </button>
                  </form>

                  {/* Lesson Form */}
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
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-xs focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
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
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
                    />
                    <input
                      type="text"
                      aria-label="Tóm tắt bài học"
                      value={lessonSummary}
                      onChange={(e) => setLessonSummary(e.target.value)}
                      placeholder="Tóm tắt ngắn (tùy chọn)"
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-xs focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
                    />
                    <button
                      type="submit"
                      disabled={savingCurriculum || !selectedChapterId}
                      className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#00443E] px-3 py-2 text-xs font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                    >
                      Thêm Bài học
                    </button>
                  </form>

                  {/* Topic Form */}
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
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-xs focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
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
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        aria-label="Mô tả chủ đề"
                        value={topicDesc}
                        onChange={(e) => setTopicDesc(e.target.value)}
                        placeholder="Mô tả..."
                        className="min-h-[44px] flex-1 rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-xs focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
                      />
                      <input
                        type="number"
                        aria-label="Thời gian ước tính (phút)"
                        min={1}
                        max={180}
                        value={topicMinutes}
                        onChange={(e) => setTopicMinutes(Number(e.target.value))}
                        title="Thời gian ước tính (phút)"
                        className="min-h-[44px] w-20 rounded-lg border border-[#BEC9C6] bg-white px-2 py-2 text-xs font-mono focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px]"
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
          )) : null}
      </div>

      {/* Create / Edit Class Modal */}
      <ModalDialog
        open={classModalOpen}
        title={editingClass ? 'Chỉnh sửa lớp học phần' : 'Tạo lớp học phần mới'}
        onClose={() => setClassModalOpen(false)}
        busy={clsSaving}
        maxWidthClass="max-w-md"
        closeLabel="Đóng biểu mẫu lớp học phần"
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
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 font-mono text-sm uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
            />
          </div>
          <div>
            <label
              htmlFor="legacy-cls-name"
              className="block text-xs font-medium text-[#191C1C]"
            >
              Tên lớp học phần *
            </label>
            <input
              id="legacy-cls-name"
              type="text"
              required
              value={clsName}
              onChange={(e) => setClsName(e.target.value)}
              placeholder="Y khoa K26 - Nhóm A"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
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
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[42px]"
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
              className="mt-1 w-full rounded-lg border border-[#BEC9C6] px-3 py-2 text-sm focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E]"
            />
          </div>
          {clsFormError ? (
            <ErrorState message={clsFormError} />
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setClassModalOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm font-medium text-[#191C1C] hover:bg-[#F8FAF8] sm:min-h-[42px]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={clsSaving}
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-60 sm:min-h-[42px]"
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
