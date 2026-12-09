import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Info,
  ListChecks,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Save,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
import { ModalDialog } from '../../../components/common/ModalDialog';
import {
  matchesVietnameseSearch,
  sortCourseLessonsAbc,
  sortCoursesAbc,
  sortTeachersAbc,
} from '../../../utils/setupSort';
import type {
  Course,
  CourseBankPermissionInput,
  CourseBankPermissionRole,
  CourseLesson,
  TeacherAccountSummary,
} from '../../../types/domain';
import { validateAndParseLessonLines } from '../../../utils/lessonParser';

interface BankPermDraft {
  assigned: boolean;
  permissionRole: CourseBankPermissionRole;
  expiresDate: string;
}

type CourseDetailTab = 'lessons' | 'bank-perms';

export function CoursesLessonsTab() {
  const { user, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const [detailTab, setDetailTab] = useState<CourseDetailTab>('lessons');
  const [courseSearch, setCourseSearch] = useState('');
  const [lessons, setLessons] = useState<CourseLesson[]>([]);
  const [lessonText, setLessonText] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingLessons, setSavingLessons] = useState(false);
  const [togglingTopicId, setTogglingTopicId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Modals (Progressive disclosure)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [lessonEditorOpen, setLessonEditorOpen] = useState(false);

  // Create Course form (Owner only)
  const [cCode, setCCode] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cPlannedCount, setCPlannedCount] = useState('8');
  const [cInstructor, setCInstructor] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);
  const [createFormError, setCreateFormError] = useState<string | null>(null);

  // Course Question Bank Permissions (Owner only, AD-3)
  const [teachers, setTeachers] = useState<TeacherAccountSummary[]>([]);
  const [bankDrafts, setBankDrafts] = useState<Record<string, BankPermDraft>>({});
  const [savingBankPerms, setSavingBankPerms] = useState(false);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rawList, teacherList] = await Promise.all([
        dataService.listTeacherCourses(),
        isOwner
          ? dataService.listTeachers().catch(() => [])
          : Promise.resolve<TeacherAccountSummary[]>([]),
      ]);
      const list = sortCoursesAbc(rawList);
      setCourses(list);
      if (isOwner) {
        setTeachers(
          sortTeachersAbc(
            teacherList.filter(
              (t) => t.accessStatus === 'active' && t.role === 'teacher',
            ),
          ),
        );
      }
      setSelectedCourseId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách Học phần.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, isOwner]);

  const loadLessons = useCallback(
    async (courseId: string) => {
      if (!courseId) {
        setLessons([]);
        setLessonText('');
        return;
      }
      try {
        const list = sortCourseLessonsAbc(
          await dataService.getCourseLessons(courseId),
        );
        setLessons(list);
        setLessonText(
          list.map((l) => `${l.lessonCode} - ${l.lessonName}`).join('\n'),
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách Bài học.',
        );
      }
    },
    [dataService],
  );

  useEffect(() => {
    void loadCourses();
  }, [loadCourses]);

  useEffect(() => {
    if (selectedCourseId) {
      void loadLessons(selectedCourseId);
    } else {
      setLessons([]);
      setLessonText('');
    }
  }, [selectedCourseId, loadLessons]);

  const sortedCourses = useMemo(() => sortCoursesAbc(courses), [courses]);
  const filteredCourses = useMemo(
    () =>
      sortedCourses.filter((c) =>
        matchesVietnameseSearch(
          [c.code, c.title, c.instructorName],
          courseSearch,
        ),
      ),
    [sortedCourses, courseSearch],
  );
  const sortedLessons = useMemo(() => sortCourseLessonsAbc(lessons), [lessons]);
  const sortedTeachers = useMemo(() => sortTeachersAbc(teachers), [teachers]);

  useEffect(() => {
    if (!isOwner || !selectedCourseId) {
      setBankDrafts({});
      return;
    }
    let active = true;
    void dataService
      .listCourseBankPermissions(selectedCourseId)
      .then((perms) => {
        if (!active) return;
        const map = new Map(perms.map((p) => [p.teacherUserId, p]));
        const next: Record<string, BankPermDraft> = {};
        for (const t of sortedTeachers) {
          const existing = map.get(t.id);
          next[t.id] = {
            assigned: Boolean(existing),
            permissionRole: existing?.permissionRole ?? 'contributor',
            expiresDate: existing?.expiresAt
              ? existing.expiresAt.slice(0, 10)
              : '',
          };
        }
        setBankDrafts(next);
      })
      .catch(() => {
        if (!active) return;
        setBankDrafts({});
      });
    return () => {
      active = false;
    };
  }, [dataService, isOwner, selectedCourseId, sortedTeachers]);

  const assignedBankCount = useMemo(
    () => Object.values(bankDrafts).filter((d) => d.assigned).length,
    [bankDrafts],
  );

  const handleSaveBankPermissions = async () => {
    if (!isOwner || !selectedCourseId) return;
    setError(null);
    setNotice(null);
    setSavingBankPerms(true);
    try {
      const payload: CourseBankPermissionInput[] = Object.entries(bankDrafts)
        .filter(([, draft]) => draft.assigned)
        .map(([teacherUserId, draft]) => ({
          teacherUserId,
          permissionRole: draft.permissionRole,
          expiresAt: draft.expiresDate
            ? `${draft.expiresDate}T23:59:59.999Z`
            : null,
        }));
      const saved = await dataService.setCourseBankPermissions(
        selectedCourseId,
        payload,
      );
      setNotice(
        `Đã lưu ${saved.length} phân quyền Ngân hàng câu hỏi cho học phần.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể lưu phân quyền Ngân hàng câu hỏi.',
      );
    } finally {
      setSavingBankPerms(false);
    }
  };

  const parsedPreview = lessonText.trim()
    ? validateAndParseLessonLines(lessonText)
    : { lessons: [], errors: [] };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateFormError(null);
    setError(null);
    setNotice(null);
    const plannedLessonCount = Number(cPlannedCount);
    if (!cCode.trim() || !cTitle.trim()) {
      setCreateFormError('Vui lòng nhập Mã HP và Tên Học phần.');
      return;
    }
    try {
      setCreatingCourse(true);
      const created = await dataService.createCourse({
        code: cCode.trim(),
        title: cTitle.trim(),
        instructorName: cInstructor.trim() || user?.displayName,
        plannedLessonCount:
          Number.isInteger(plannedLessonCount) && plannedLessonCount >= 0
            ? plannedLessonCount
            : 0,
      });
      setCCode('');
      setCTitle('');
      setCPlannedCount('8');
      setCInstructor('');
      setCreateModalOpen(false);
      setSelectedCourseId(created.id);
      setDetailTab('lessons');
      setMobileView('detail');
      setNotice(`Đã tạo Học phần ${created.code} · ${created.title}.`);
      await loadCourses();
    } catch (err) {
      setCreateFormError(
        err instanceof Error ? err.message : 'Không thể tạo Học phần.',
      );
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleSyncLessons = async () => {
    if (!selectedCourseId) return;
    setError(null);
    setNotice(null);
    if (
      parsedPreview.errors.length > 0 ||
      parsedPreview.lessons.length === 0
    ) {
      setError(
        'Vui lòng sửa các dòng lỗi hoặc nhập ít nhất 1 bài học theo dạng "B01 - Tên bài".',
      );
      return;
    }
    try {
      setSavingLessons(true);
      const res = await dataService.syncCourseLessons(
        selectedCourseId,
        lessonText,
      );
      setLessons(sortCourseLessonsAbc(res.lessons));
      setLessonEditorOpen(false);
      setNotice(
        `Đã đồng bộ ${res.lessons.length} bài học (B01..B${String(res.lessons.length).padStart(2, '0')}) và topic thi tương ứng.`,
      );
      await loadCourses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đồng bộ danh sách bài học.',
      );
    } finally {
      setSavingLessons(false);
    }
  };

  const handleToggleLessonLock = async (lesson: CourseLesson) => {
    if (!selectedCourseId) return;
    setError(null);
    setNotice(null);
    const nextLocked = !lesson.isLocked;
    try {
      setTogglingTopicId(lesson.backingTopicId);
      await dataService.updateCourseLessonLock(
        selectedCourseId,
        lesson.backingTopicId,
        nextLocked,
      );
      setLessons((prev) =>
        prev.map((item) =>
          item.id === lesson.id ? { ...item, isLocked: nextLocked } : item,
        ),
      );
      setNotice(
        nextLocked
          ? `Đã tạm khóa quyền truy cập bài ${lesson.lessonCode} · ${lesson.lessonName} trên toàn học phần.`
          : `Đã mở quyền truy cập bài ${lesson.lessonCode} · ${lesson.lessonName}.`,
      );
      await loadCourses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật trạng thái khóa bài học.',
      );
    } finally {
      setTogglingTopicId(null);
    }
  };

  const selectedCourse =
    sortedCourses.find((c) => c.id === selectedCourseId) ?? null;

  const handleSelectCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    setMobileView('detail');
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
          Chỉ <strong>Owner</strong> mới được tạo Học phần và sửa cấu trúc Bài học (B01..Bxx).
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Searchable, ABC-sorted Học phần list */}
        <div
          className={`min-w-0 lg:col-span-4 lg:block ${
            mobileView === 'list' ? 'block' : 'hidden'
          }`}
        >
          <div className="space-y-3 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-[#191C1C] tabular-nums sm:text-base">
                  Học phần ({filteredCourses.length})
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
                  Tạo HP
                </button>
              ) : null}
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                aria-hidden="true"
              />
              <label htmlFor="cl-course-search" className="sr-only">
                Tìm kiếm học phần theo mã hoặc tên
              </label>
              <input
                id="cl-course-search"
                type="search"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="Tìm mã hoặc tên học phần..."
                className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pr-9 pl-9 text-base text-[#191C1C] placeholder:text-[#3F4947] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-xs"
              />
              {courseSearch ? (
                <button
                  type="button"
                  onClick={() => setCourseSearch('')}
                  aria-label="Xóa từ khóa tìm học phần"
                  className="absolute top-1/2 right-1 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#ECEEED]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {loading ? (
              <p className="py-4 text-center text-xs text-[#3F4947]">
                Đang tải danh sách Học phần...
              </p>
            ) : filteredCourses.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#3F4947]">
                {courseSearch
                  ? 'Không tìm thấy Học phần phù hợp.'
                  : 'Chưa có Học phần nào.'}
              </p>
            ) : (
              <div className="space-y-2">
                {filteredCourses.map((c) => {
                  const selected = c.id === selectedCourseId;
                  const lessonCount =
                    c.courseLessons?.length ?? c.plannedLessonCount ?? 0;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectCourse(c.id)}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#00443E] ${
                        selected
                          ? 'border-[#00443E] bg-[#CAE5E0]'
                          : 'border-[#ECEEED] bg-white hover:bg-[#F8FAF8]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#00443E]">
                            {c.code}
                          </span>
                          <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#191C1C] tabular-nums">
                            {c.questionCount ?? 0} câu
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-medium text-[#191C1C]">
                          {c.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[#3F4947] tabular-nums">
                          {lessonCount} bài học
                        </p>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-[#3F4947] lg:hidden"
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Selected Course Detail (Lessons & Bank Permissions) */}
        <div
          className={`min-w-0 lg:col-span-8 lg:block ${
            mobileView === 'detail' ? 'block' : 'hidden'
          }`}
        >
          {selectedCourse ? (
            <div className="space-y-4 rounded-xl border border-[#BEC9C6] bg-white p-4 sm:p-5">
              {/* Mobile back button */}
              <div className="border-b border-[#ECEEED] pb-3 lg:hidden">
                <button
                  type="button"
                  onClick={() => setMobileView('list')}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 text-xs font-semibold text-[#191C1C] hover:bg-[#ECEEED]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Danh sách Học phần
                </button>
              </div>

              {/* Header */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#CAE5E0] px-2 py-0.5 font-mono text-xs font-bold text-[#00443E]">
                      {selectedCourse.code}
                    </span>
                    <h2 className="font-display text-base font-semibold text-[#191C1C]">
                      {selectedCourse.title}
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[#3F4947] tabular-nums">
                    {sortedLessons.length} bài đã đồng bộ ·{' '}
                    {selectedCourse.questionCount ?? 0} câu hỏi trong ngân hàng
                  </p>
                </div>

                {isOwner ? (
                  <button
                    type="button"
                    onClick={() => setLessonEditorOpen(true)}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#00443E] bg-white px-3.5 py-2 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]/50 whitespace-nowrap sm:min-h-[38px]"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Sửa danh sách bài
                  </button>
                ) : null}
              </div>

              {/* Clean 2-tab switcher for Owner */}
              {isOwner ? (
                <div
                  className="grid grid-cols-2 gap-1 rounded-lg bg-[#F2F4F2] p-1"
                  role="tablist"
                  aria-label="Mục quản lý học phần"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'lessons'}
                    onClick={() => setDetailTab('lessons')}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors tabular-nums sm:min-h-[38px] ${
                      detailTab === 'lessons'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    <ListChecks className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Bài học ({sortedLessons.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'bank-perms'}
                    onClick={() => setDetailTab('bank-perms')}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors tabular-nums sm:min-h-[38px] ${
                      detailTab === 'bank-perms'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">Ngân hàng ({assignedBankCount})</span>
                    <span className="hidden sm:inline">Quyền Ngân hàng ({assignedBankCount})</span>
                  </button>
                </div>
              ) : null}

              {/* Sub-tab 1: Lessons & Lock/Unlock */}
              {!isOwner || detailTab === 'lessons' ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2 rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#3F4947]">
                    <Info
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
                      aria-hidden="true"
                    />
                    <span>
                      Khóa bài ở cấp <strong className="text-[#191C1C]">Học phần</strong> luôn có hiệu lực cao nhất, tự động khóa trên mọi LHP và Sinh viên.
                    </span>
                  </div>

                  {sortedLessons.length === 0 ? (
                    <div className="space-y-3 rounded-lg border border-[#ECEEED] bg-[#F8FAF8] p-5 text-center">
                      <p className="text-xs text-[#3F4947]">
                        Học phần này chưa khai báo danh sách bài học (B01..Bxx).
                      </p>
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => setLessonEditorOpen(true)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56]"
                        >
                          <BookOpen className="h-4 w-4" aria-hidden="true" />
                          Khai báo bài học (B01..Bxx)
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {sortedLessons.map((l) => {
                        const isLocked = Boolean(l.isLocked);
                        const isToggling = togglingTopicId === l.backingTopicId;
                        return (
                          <div
                            key={l.id}
                            data-testid={`course-lesson-row-${l.lessonCode}`}
                            className={`flex min-w-0 w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                              isLocked
                                ? 'border-[#A30E0E]/50 bg-[#FFDAD6]/45'
                                : 'border-[#ECEEED] bg-[#F8FAF8]'
                            }`}
                          >
                            <div className="min-w-0 flex-1 pr-1">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="shrink-0 font-mono font-bold text-[#00443E]">
                                  {l.lessonCode}
                                </span>
                                <span className="truncate font-medium text-[#191C1C]">
                                  {l.lessonName}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-[#3F4947] tabular-nums">
                                Ngân hàng:{' '}
                                <strong className="font-mono tabular-nums">
                                  {l.questionCount}
                                </strong>{' '}
                                câu
                              </p>
                            </div>
                            <button
                              type="button"
                              data-testid={`toggle-lesson-lock-${l.lessonCode}`}
                              disabled={isToggling}
                              onClick={() => void handleToggleLessonLock(l)}
                              className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 sm:min-h-[34px] ${
                                isLocked
                                  ? 'border-[#A30E0E]/25 bg-[#FFDAD6] text-[#93000A] hover:border-[#A30E0E]/50'
                                  : 'border-[#00443E]/15 bg-[#CAE5E0] text-[#223C39] hover:border-[#00443E]/40'
                              }`}
                              title={
                                isLocked
                                  ? 'Bài học đang khóa. Nhấn để mở quyền truy cập cho sinh viên.'
                                  : 'Bài học đang mở quyền. Nhấn để tạm khóa bài học này.'
                              }
                            >
                              {isLocked ? (
                                <>
                                  <Lock
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Đang khóa</span>
                                </>
                              ) : (
                                <>
                                  <LockOpen
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span>Đã mở quyền</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                /* Sub-tab 2: Question Bank Permissions (Owner only) */
                <div className="space-y-3">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-snug text-[#3F4947]">
                      <strong>Contributor</strong> biên soạn nháp ·{' '}
                      <strong>Reviewer</strong> duyệt xuất bản và xử lý báo lỗi. Danh sách giảng viên xếp A–Z.
                    </p>
                    <button
                      type="button"
                      disabled={savingBankPerms}
                      onClick={() => void handleSaveBankPermissions()}
                      className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-lg bg-[#00443E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[38px] sm:w-auto"
                    >
                      {savingBankPerms ? 'Đang lưu...' : 'Lưu quyền Ngân hàng'}
                    </button>
                  </div>

                  {sortedTeachers.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#3F4947]">
                      Chưa có tài khoản Giảng viên nào để cấp quyền biên soạn.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {sortedTeachers.map((t) => {
                        const draft = bankDrafts[t.id] ?? {
                          assigned: false,
                          permissionRole: 'contributor' as const,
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
                                  setBankDrafts((prev) => ({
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
                                  aria-label={`Quyền ngân hàng cho ${t.displayName}`}
                                  value={draft.permissionRole}
                                  onChange={(e) =>
                                    setBankDrafts((prev) => ({
                                      ...prev,
                                      [t.id]: {
                                        ...draft,
                                        permissionRole: e.target
                                          .value as CourseBankPermissionRole,
                                      },
                                    }))
                                  }
                                  className="min-h-[44px] w-full rounded-md border border-[#BEC9C6] bg-white px-3 py-1.5 text-xs font-medium text-[#191C1C] sm:min-h-[36px] sm:w-auto sm:px-2.5 sm:py-1"
                                >
                                  <option value="contributor">
                                    Contributor (Biên soạn nháp)
                                  </option>
                                  <option value="reviewer">
                                    Reviewer (Duyệt &amp; Báo lỗi)
                                  </option>
                                </select>
                                <input
                                  type="date"
                                  aria-label={`Hạn quyền ngân hàng cho ${t.displayName}`}
                                  value={draft.expiresDate}
                                  onChange={(e) =>
                                    setBankDrafts((prev) => ({
                                      ...prev,
                                      [t.id]: {
                                        ...draft,
                                        expiresDate: e.target.value,
                                      },
                                    }))
                                  }
                                  className="min-h-[44px] w-full rounded-md border border-[#BEC9C6] bg-white px-3 py-1.5 text-xs text-[#191C1C] sm:min-h-[36px] sm:w-auto sm:px-2 sm:py-1"
                                />
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[#BEC9C6] bg-white p-6 text-sm text-[#3F4947]">
              Chọn hoặc tạo một Học phần để cấu hình Bài học (B01..Bxx).
            </div>
          )}
        </div>
      </div>

      {/* Modal: Tạo Học phần mới */}
      <ModalDialog
        open={createModalOpen}
        title="Tạo Học phần mới"
        onClose={() => setCreateModalOpen(false)}
        busy={creatingCourse}
        maxWidthClass="max-w-lg"
        closeLabel="Đóng biểu mẫu tạo học phần"
      >
        <form onSubmit={(e) => void handleCreateCourse(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="cl-course-code"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Mã HP *
              </label>
              <input
                id="cl-course-code"
                type="text"
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder="DTH-THNCKH"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="cl-course-title"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Tên Học phần *
              </label>
              <input
                id="cl-course-title"
                type="text"
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="Dịch tễ học & THNCKH"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
                required
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cl-planned-count"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Số bài dự kiến
              </label>
              <input
                id="cl-planned-count"
                type="number"
                min={0}
                max={99}
                value={cPlannedCount}
                onChange={(e) => setCPlannedCount(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 font-mono text-base tabular-nums focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="cl-instructor"
                className="block text-xs font-medium text-[#191C1C]"
              >
                Giảng viên phụ trách
              </label>
              <input
                id="cl-instructor"
                type="text"
                value={cInstructor}
                onChange={(e) => setCInstructor(e.target.value)}
                placeholder="Học hàm/Học vị và họ tên giảng viên"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[40px] sm:text-sm"
              />
            </div>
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
              disabled={creatingCourse}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {creatingCourse ? 'Đang tạo...' : 'Tạo Học phần'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Chỉnh sửa cấu trúc Bài học (B01..Bxx) */}
      <ModalDialog
        open={Boolean(lessonEditorOpen && selectedCourse)}
        title={
          selectedCourse
            ? `Danh sách bài học · ${selectedCourse.code}`
            : 'Danh sách bài học'
        }
        onClose={() => setLessonEditorOpen(false)}
        busy={savingLessons}
        maxWidthClass="max-w-2xl"
        closeLabel="Đóng trình soạn thảo danh sách bài học"
      >
        <div className="space-y-3">
          <p className="text-xs text-[#3F4947]">
            Nhập mỗi dòng theo cú pháp{' '}
            <code className="font-mono text-[#191C1C]">B01 - Tên bài học</code>. Hệ thống tự đồng bộ 1-1 với chủ đề làm bài để import JSON 11 cột.
          </p>
          <label htmlFor="cl-lessons-textarea" className="sr-only">
            Danh sách bài học B01..Bxx
          </label>
          <textarea
            id="cl-lessons-textarea"
            rows={10}
            value={lessonText}
            onChange={(e) => setLessonText(e.target.value)}
            placeholder={
              'B01 - Đại cương Dịch tễ học\nB02 - Chỉ số đo lường bệnh tật\nB03 - Điều tra & Xử lý dịch'
            }
            className="w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-3 font-mono text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-xs"
          />

          {parsedPreview.errors.length > 0 ? (
            <div
              className="space-y-1 rounded-lg border border-[#A30E0E] bg-[#FFDAD6] p-3 text-xs text-[#93000A]"
              role="alert"
            >
              <p className="font-semibold">Lỗi cú pháp / trùng mã bài học:</p>
              {parsedPreview.errors.map((err) => (
                <p key={`${err.lineNumber}-${err.line}`}>{err.message}</p>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-xs text-[#3F4947] tabular-nums">
              Xem trước: <strong>{parsedPreview.lessons.length}</strong> bài hợp lệ
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLessonEditorOpen(false)}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[#BEC9C6] px-4 py-2 text-sm text-[#191C1C] sm:min-h-[40px]"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={
                  savingLessons ||
                  parsedPreview.errors.length > 0 ||
                  parsedPreview.lessons.length === 0
                }
                onClick={() => void handleSyncLessons()}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {savingLessons
                  ? 'Đang lưu...'
                  : `Lưu ${parsedPreview.lessons.length} bài học`}
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
