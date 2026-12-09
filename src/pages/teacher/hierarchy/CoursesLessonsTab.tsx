import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Info,
  ListChecks,
  Lock,
  LockOpen,
  Plus,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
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

export function CoursesLessonsTab() {
  const { user, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [lessons, setLessons] = useState<CourseLesson[]>([]);
  const [lessonText, setLessonText] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingLessons, setSavingLessons] = useState(false);
  const [togglingTopicId, setTogglingTopicId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Course form (Owner only)
  const [cCode, setCCode] = useState('');
  const [cTitle, setCTitle] = useState('');
  const [cPlannedCount, setCPlannedCount] = useState('8');
  const [cInstructor, setCInstructor] = useState('');
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Course Question Bank Permissions (Owner only, AD-3)
  const [teachers, setTeachers] = useState<TeacherAccountSummary[]>([]);
  const [bankDrafts, setBankDrafts] = useState<Record<string, BankPermDraft>>({});
  const [savingBankPerms, setSavingBankPerms] = useState(false);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, teacherList] = await Promise.all([
        dataService.listTeacherCourses(),
        isOwner
          ? dataService.listTeachers().catch(() => [])
          : Promise.resolve<TeacherAccountSummary[]>([]),
      ]);
      setCourses(list);
      if (isOwner) {
        setTeachers(teacherList.filter((t) => t.accessStatus === 'active' && t.role === 'teacher'));
      }
      setSelectedCourseId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Học phần.');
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
        const list = await dataService.getCourseLessons(courseId);
        setLessons(list);
        setLessonText(list.map((l) => `${l.lessonCode} - ${l.lessonName}`).join('\n'));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải danh sách Bài học.');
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
        for (const t of teachers) {
          const existing = map.get(t.id);
          next[t.id] = {
            assigned: Boolean(existing),
            permissionRole: existing?.permissionRole ?? 'contributor',
            expiresDate: existing?.expiresAt ? existing.expiresAt.slice(0, 10) : '',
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
  }, [dataService, isOwner, selectedCourseId, teachers]);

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
          expiresAt: draft.expiresDate ? `${draft.expiresDate}T23:59:59.999Z` : null,
        }));
      const saved = await dataService.setCourseBankPermissions(selectedCourseId, payload);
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
    setError(null);
    setNotice(null);
    const plannedLessonCount = Number(cPlannedCount);
    if (!cCode.trim() || !cTitle.trim()) {
      setError('Vui lòng nhập Mã HP và Tên Học phần.');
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
      setSelectedCourseId(created.id);
      setNotice(`Đã tạo Học phần ${created.code} · ${created.title}.`);
      await loadCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo Học phần.');
    } finally {
      setCreatingCourse(false);
    }
  };

  const handleSyncLessons = async () => {
    if (!selectedCourseId) return;
    setError(null);
    setNotice(null);
    if (parsedPreview.errors.length > 0 || parsedPreview.lessons.length === 0) {
      setError('Vui lòng sửa các dòng lỗi hoặc nhập ít nhất 1 bài học theo dạng "B01 - Tên bài".');
      return;
    }
    try {
      setSavingLessons(true);
      const res = await dataService.syncCourseLessons(selectedCourseId, lessonText);
      setLessons(res.lessons);
      setNotice(
        `Đã đồng bộ ${res.lessons.length} bài học (B01..B${String(res.lessons.length).padStart(2, '0')}) và topic thi tương ứng.`,
      );
      await loadCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đồng bộ danh sách bài học.');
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

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) ?? null;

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
        {/* Left: Học phần */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          {isOwner ? (
            <form
              onSubmit={(e) => void handleCreateCourse(e)}
              className="rounded-lg border border-[#BEC9C6] bg-white p-5 space-y-3"
            >
              <h2 className="text-base font-semibold text-[#191C1C]">
                Tạo Học phần mới (Owner)
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="cl-course-code"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Mã HP
                  </label>
                  <input
                    id="cl-course-code"
                    type="text"
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    placeholder="DTH-THNCKH"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base uppercase focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-sm"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="cl-course-title"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Tên Học phần
                  </label>
                  <input
                    id="cl-course-title"
                    type="text"
                    value={cTitle}
                    onChange={(e) => setCTitle(e.target.value)}
                    placeholder="Dịch tễ học & THNCKH"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-sm"
                    required
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cl-planned-count"
                    className="block text-xs font-medium text-[#3F4947]"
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
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cl-instructor"
                    className="block text-xs font-medium text-[#3F4947]"
                  >
                    Giảng viên phụ trách
                  </label>
                  <input
                    id="cl-instructor"
                    type="text"
                    value={cInstructor}
                    onChange={(e) => setCInstructor(e.target.value)}
                    placeholder="Học hàm/Học vị và họ tên giảng viên"
                    className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] px-3 text-base focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:min-h-[38px] sm:text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={creatingCourse}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[38px]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {creatingCourse ? 'Đang tạo...' : 'Tạo Học phần'}
              </button>
            </form>
          ) : (
            <div className="rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-4 text-xs text-[#3F4947]">
              Chỉ <strong>Owner</strong> mới được tạo Học phần và sửa cấu trúc Bài học (`B01..Bxx`).
            </div>
          )}

          <div className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5">
            <h2 className="text-sm font-semibold text-[#191C1C]">
              Danh sách Học phần ({courses.length})
            </h2>
            {loading ? (
              <p className="mt-3 text-xs text-[#3F4947]">Đang tải...</p>
            ) : courses.length === 0 ? (
              <p className="mt-3 text-xs text-[#3F4947]">Chưa có Học phần nào.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {courses.map((c) => {
                  const selected = c.id === selectedCourseId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCourseId(c.id)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${selected
                          ? 'border-[#00443E] bg-[#CAE5E0]'
                          : 'border-[#ECEEED] bg-white hover:bg-[#F8FAF8]'
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#00443E]">
                          {c.code}
                        </span>
                        <span className="rounded bg-[#F8FAF8] px-2 py-0.5 text-[11px] font-medium text-[#191C1C]">
                          {c.questionCount ?? 0} câu
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-[#191C1C]">{c.title}</p>
                      <p className="mt-1 text-xs text-[#3F4947]">
                        Số bài: <strong>{c.courseLessons?.length ?? c.plannedLessonCount ?? 0}</strong>
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Bài học B01..B08 + Preview */}
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-[#F2F4F2] px-4 py-3 text-xs leading-relaxed text-[#3F4947]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
            <span>
              Khóa bài ở cấp <strong className="text-[#191C1C]">Học phần</strong> luôn có hiệu lực cao nhất, tự động khóa trên mọi LHP và Sinh viên.
            </span>
          </div>

          {selectedCourse ? (
            <div className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-[#191C1C]">
                    <BookOpen className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                    Cấu trúc Bài học · {selectedCourse.code} ({selectedCourse.title})
                  </h2>
                  <p className="mt-0.5 text-xs text-[#3F4947]">
                    Nhập mỗi dòng theo cú pháp <code className="font-mono">B01 - Tên bài học</code>. Hệ thống tự đồng bộ 1-1 với chủ đề làm bài để import JSON 11 cột.
                  </p>
                </div>
              </div>

              <label htmlFor="cl-lessons-textarea" className="sr-only">
                Danh sách bài học B01..Bxx
              </label>
              <textarea
                id="cl-lessons-textarea"
                rows={8}
                readOnly={!isOwner}
                value={lessonText}
                onChange={(e) => setLessonText(e.target.value)}
                placeholder={'B01 - Đại cương Dịch tễ học\nB02 - Chỉ số đo lường bệnh tật\nB03 - Điều tra & Xử lý dịch'}
                className="w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-3 font-mono text-xs text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] read-only:opacity-80"
              />

              {parsedPreview.errors.length > 0 ? (
                <div className="rounded-lg border border-[#A30E0E] bg-[#FFDAD6] p-3 text-xs text-[#93000A] space-y-1">
                  <p className="font-semibold">Lỗi cú pháp / trùng mã bài học:</p>
                  {parsedPreview.errors.map((err) => (
                    <p key={`${err.lineNumber}-${err.line}`}>{err.message}</p>
                  ))}
                </div>
              ) : null}

              {isOwner ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#3F4947]">
                    Xem trước: <strong>{parsedPreview.lessons.length}</strong> bài hợp lệ
                  </span>
                  <button
                    type="button"
                    disabled={savingLessons || parsedPreview.errors.length > 0 || parsedPreview.lessons.length === 0}
                    onClick={() => void handleSyncLessons()}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px]"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {savingLessons ? 'Đang đồng bộ…' : `Lưu ${parsedPreview.lessons.length} bài học`}
                  </button>
                </div>
              ) : null}

              {/* Table of synced lessons */}
              <div className="border-t border-[#ECEEED] pt-4">
                <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
                  <h3 className="flex items-start gap-1.5 text-xs font-semibold leading-snug text-[#191C1C]">
                    <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                    <span>
                      Danh sách Bài học đã đồng bộ &amp; Phân quyền truy cập từng bài (
                      <span className="tabular-nums">{lessons.length}</span>)
                    </span>
                  </h3>
                  <span className="text-[11px] text-[#3F4947]">
                    Bấm vào trạng thái mỗi bài để <strong>Mở quyền</strong> hoặc <strong>Khóa</strong> đối với sinh viên
                  </span>
                </div>
                {lessons.length === 0 ? (
                  <p className="mt-2 text-xs text-[#3F4947]">Học phần này chưa khai báo bài học.</p>
                ) : (
                  <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                    {lessons.map((l) => {
                      const isLocked = Boolean(l.isLocked);
                      const isToggling = togglingTopicId === l.backingTopicId;
                      return (
                        <div
                          key={l.id}
                          data-testid={`course-lesson-row-${l.lessonCode}`}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${isLocked
                              ? 'border-[#A30E0E]/50 bg-[#FFDAD6]/45'
                              : 'border-[#ECEEED] bg-[#F8FAF8]'
                            }`}
                        >
                          <div className="min-w-0 flex-1 pr-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#00443E]">
                                {l.lessonCode}
                              </span>
                              <span className="truncate font-medium text-[#191C1C]">
                                {l.lessonName}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#3F4947] tabular-nums">
                              Ngân hàng: <strong className="font-mono tabular-nums">{l.questionCount}</strong> câu
                            </p>
                          </div>
                          <button
                            type="button"
                            data-testid={`toggle-lesson-lock-${l.lessonCode}`}
                            disabled={isToggling}
                            onClick={() => void handleToggleLessonLock(l)}
                            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 sm:min-h-[32px] ${isLocked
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
                                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>Đang khóa</span>
                              </>
                            ) : (
                              <>
                                <LockOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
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

              {/* Owner-only Course Question Bank Permissions (AD-3) */}
              {isOwner ? (
                <div className="border-t border-[#ECEEED] pt-4 space-y-3">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#00443E]">
                        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Phân quyền Ngân hàng câu hỏi ({selectedCourse.code})
                      </h3>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#3F4947]">
                        Tách biệt với quyền giảng dạy LHP: <strong>Contributor</strong> tạo/sửa nháp, <strong>Reviewer</strong> duyệt xuất bản &amp; xử lý báo lỗi.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={savingBankPerms}
                      onClick={() => void handleSaveBankPermissions()}
                      className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[36px] sm:w-auto sm:py-1.5"
                    >
                      {savingBankPerms ? 'Đang lưu…' : 'Lưu quyền Ngân hàng'}
                    </button>
                  </div>

                  {teachers.length === 0 ? (
                    <p className="text-xs text-[#3F4947]">
                      Chưa có tài khoản Giảng viên nào để cấp quyền biên soạn.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {teachers.map((t) => {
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
                                        permissionRole: e.target.value as CourseBankPermissionRole,
                                      },
                                    }))
                                  }
                                  className="min-h-[44px] w-full rounded-md border border-[#BEC9C6] bg-white px-3 py-1.5 text-xs font-medium text-[#191C1C] sm:min-h-[36px] sm:w-auto sm:px-2.5 sm:py-1"
                                >
                                  <option value="contributor">Contributor (Biên soạn nháp)</option>
                                  <option value="reviewer">Reviewer (Duyệt &amp; Báo lỗi)</option>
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
              ) : null}
            </div>
          ) : (
            <div className="rounded-lg border border-[#BEC9C6] bg-white p-6 text-sm text-[#3F4947]">
              Chọn hoặc tạo một Học phần ở bên trái để cấu hình Bài học (`B01..Bxx`).
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
