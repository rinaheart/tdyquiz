import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ListChecks,
  Lock,
  Plus,
  Save,
  Unlock,
} from 'lucide-react';
import { useAppServices } from '../../../app/providers';
import type { Course, CourseLesson } from '../../../types/domain';
import { validateAndParseLessonLines } from '../../../utils/lessonParser';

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

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await dataService.listTeacherCourses();
      setCourses(list);
      setSelectedCourseId((prev) =>
        prev && list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách Học phần.');
    } finally {
      setLoading(false);
    }
  }, [dataService]);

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
      setNotice(`Đã tạo Học phần ${created.code} — ${created.title}.`);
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
          ? `Đã tạm khóa quyền truy cập bài ${lesson.lessonCode} — ${lesson.lessonName} trên toàn học phần.`
          : `Đã mở quyền truy cập bài ${lesson.lessonCode} — ${lesson.lessonName}.`,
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
        {/* Left: Học phần */}
        <div className="min-w-0 space-y-4 lg:col-span-5">
          {isOwner ? (
            <form
              onSubmit={(e) => void handleCreateCourse(e)}
              className="rounded-xl border border-[#DFE6E3] bg-white p-5 space-y-3"
            >
              <h2 className="text-base font-semibold text-[#172422]">
                Tạo Học phần mới (Owner)
              </h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="cl-course-code"
                    className="block text-xs font-medium text-[#5A6B68]"
                  >
                    Mã HP
                  </label>
                  <input
                    id="cl-course-code"
                    type="text"
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    placeholder="DTH-THNCKH"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DFE6E3] px-3 text-sm uppercase focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="cl-course-title"
                    className="block text-xs font-medium text-[#5A6B68]"
                  >
                    Tên Học phần
                  </label>
                  <input
                    id="cl-course-title"
                    type="text"
                    value={cTitle}
                    onChange={(e) => setCTitle(e.target.value)}
                    placeholder="Dịch tễ học & THNCKH"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                    required
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="cl-planned-count"
                    className="block text-xs font-medium text-[#5A6B68]"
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
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cl-instructor"
                    className="block text-xs font-medium text-[#5A6B68]"
                  >
                    Giảng viên phụ trách
                  </label>
                  <input
                    id="cl-instructor"
                    type="text"
                    value={cInstructor}
                    onChange={(e) => setCInstructor(e.target.value)}
                    placeholder="TS. Nguyễn Văn X"
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#DFE6E3] px-3 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={creatingCourse}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B5D56] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                {creatingCourse ? 'Đang tạo...' : 'Tạo Học phần'}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-[#DFE6E3] bg-[#F6F8F7] p-4 text-xs text-[#5A6B68]">
              Chỉ <strong>Owner</strong> mới được tạo Học phần và sửa cấu trúc Bài học (`B01..Bxx`).
            </div>
          )}

          <div className="rounded-xl border border-[#DFE6E3] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#172422]">
              Danh sách Học phần ({courses.length})
            </h2>
            {loading ? (
              <p className="mt-3 text-xs text-[#5A6B68]">Đang tải...</p>
            ) : courses.length === 0 ? (
              <p className="mt-3 text-xs text-[#5A6B68]">Chưa có Học phần nào.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {courses.map((c) => {
                  const selected = c.id === selectedCourseId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCourseId(c.id)}
                      className={`w-full rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? 'border-[#0B5D56] bg-[#EBF5F3]'
                          : 'border-[#EBF0EE] bg-white hover:bg-[#F6F8F7]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#0B5D56]">
                          {c.code}
                        </span>
                        <span className="rounded bg-[#F6F8F7] px-2 py-0.5 text-[11px] font-medium text-[#172422]">
                          {c.questionCount ?? 0} câu
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-medium text-[#172422]">{c.title}</p>
                      <p className="mt-1 text-xs text-[#5A6B68]">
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
          {selectedCourse ? (
            <div className="rounded-xl border border-[#DFE6E3] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-[#172422]">
                    <BookOpen className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                    Cấu trúc Bài học — {selectedCourse.code} ({selectedCourse.title})
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5A6B68]">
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
                className="w-full rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-3 font-mono text-xs text-[#172422] focus:border-[#0B5D56] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 read-only:opacity-80"
              />

              {parsedPreview.errors.length > 0 ? (
                <div className="rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] p-3 text-xs text-[#991B1B] space-y-1">
                  <p className="font-semibold">Lỗi cú pháp / trùng mã bài học:</p>
                  {parsedPreview.errors.map((err) => (
                    <p key={`${err.lineNumber}-${err.line}`}>{err.message}</p>
                  ))}
                </div>
              ) : null}

              {isOwner ? (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#5A6B68]">
                    Xem trước: <strong>{parsedPreview.lessons.length}</strong> bài hợp lệ
                  </span>
                  <button
                    type="button"
                    disabled={savingLessons || parsedPreview.errors.length > 0 || parsedPreview.lessons.length === 0}
                    onClick={() => void handleSyncLessons()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {savingLessons ? 'Đang đồng bộ...' : `Lưu ${parsedPreview.lessons.length} bài học`}
                  </button>
                </div>
              ) : null}

              {/* Table of synced lessons */}
              <div className="border-t border-[#EBF0EE] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[#172422]">
                    <ListChecks className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                    Danh sách Bài học đã đồng bộ &amp; Phân quyền truy cập từng bài ({lessons.length})
                  </h3>
                  <span className="text-[11px] text-[#5A6B68]">
                    Bấm vào trạng thái mỗi bài để <strong>Mở quyền</strong> hoặc <strong>Khóa</strong> đối với sinh viên
                  </span>
                </div>
                {lessons.length === 0 ? (
                  <p className="mt-2 text-xs text-[#5A6B68]">Học phần này chưa khai báo bài học.</p>
                ) : (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {lessons.map((l) => {
                      const isLocked = Boolean(l.isLocked);
                      const isToggling = togglingTopicId === l.backingTopicId;
                      return (
                        <div
                          key={l.id}
                          data-testid={`course-lesson-row-${l.lessonCode}`}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition-colors ${
                            isLocked
                              ? 'border-[#F5C6C6] bg-[#FEF2F2]/70'
                              : 'border-[#EBF0EE] bg-[#F6F8F7]'
                          }`}
                        >
                          <div className="min-w-0 flex-1 pr-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#0B5D56]">
                                {l.lessonCode}
                              </span>
                              <span className="truncate font-medium text-[#172422]">
                                {l.lessonName}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#5A6B68]">
                              Ngân hàng: <strong className="font-mono">{l.questionCount}</strong> câu
                            </p>
                          </div>
                          <button
                            type="button"
                            data-testid={`toggle-lesson-lock-${l.lessonCode}`}
                            disabled={isToggling}
                            onClick={() => void handleToggleLessonLock(l)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                              isLocked
                                ? 'border-[#F5C6C6] bg-white text-[#B91C1C] hover:bg-[#FEE2E2]'
                                : 'border-[#C6E4DC] bg-white text-[#0B5D56] hover:bg-[#EBF5F3]'
                            }`}
                            title={
                              isLocked
                                ? 'Bài học đang khóa. Nhấn để mở quyền truy cập cho sinh viên.'
                                : 'Bài học đang mở quyền. Nhấn để tạm khóa bài học này.'
                            }
                          >
                            {isLocked ? (
                              <>
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                <span>Đang khóa</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3 w-3" aria-hidden="true" />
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
            </div>
          ) : (
            <div className="rounded-xl border border-[#DFE6E3] bg-white p-6 text-sm text-[#5A6B68]">
              Chọn hoặc tạo một Học phần ở bên trái để cấu hình Bài học (`B01..Bxx`).
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
