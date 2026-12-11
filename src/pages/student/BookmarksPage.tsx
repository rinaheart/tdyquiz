import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Bookmark,
  Check,
  PencilLine,
  Play,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BOOKMARK_NOTE_MAX_LENGTH } from '../../../shared/domain/bookmarks';
import { useAppServices } from '../../app/providers';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import { PracticeModeToggle } from '../../components/student/PracticeModeToggle';
import type { StudentBookmarksSummary } from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';
import { DIFFICULTY_LABELS } from '../../utils/quiz';

type ReviewCountPreset = 10 | 15 | 20 | 'all';

const COUNT_PRESETS: Array<{ value: ReviewCountPreset; label: string }> = [
  { value: 10, label: '10 câu' },
  { value: 15, label: '15 câu' },
  { value: 20, label: '20 câu' },
  { value: 'all', label: 'Tất cả' },
];

export function BookmarksPage() {
  const { dataService } = useAppServices();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const selectedCourseId = searchParams.get('courseId') ?? 'all';
  const [searchQuery, setSearchQuery] = useState('');
  const [launchCourseId, setLaunchCourseId] = useState<string>('');
  const [countPreset, setCountPreset] = useState<ReviewCountPreset>(15);
  const [immediateFeedback, setImmediateFeedback] = useState(false);

  const [summary, setSummary] = useState<StudentBookmarksSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editingNote, setEditingNote] = useState('');
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadBookmarks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await dataService.listStudentBookmarks(
        selectedCourseId === 'all' ? undefined : selectedCourseId,
      );
      setSummary(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách câu hỏi đã lưu.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, selectedCourseId]);

  useEffect(() => {
    void loadBookmarks();
  }, [loadBookmarks]);

  useEffect(() => {
    if (!summary) return;
    if (selectedCourseId !== 'all') {
      setLaunchCourseId(selectedCourseId);
      return;
    }
    const firstCourse = summary.byCourse[0]?.courseId ?? '';
    setLaunchCourseId((prev) => {
      if (prev && summary.byCourse.some((c) => c.courseId === prev)) {
        return prev;
      }
      return firstCourse;
    });
  }, [summary, selectedCourseId]);

  const handleSelectCourseFilter = (courseId: string) => {
    setStartError(null);
    const next = new URLSearchParams(searchParams);
    if (courseId === 'all') {
      next.delete('courseId');
    } else {
      next.set('courseId', courseId);
    }
    setSearchParams(next, { replace: true });
  };

  const filteredItems = useMemo(() => {
    if (!summary) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return summary.items;
    return summary.items.filter(
      (item) =>
        item.stemPreview.toLowerCase().includes(q) ||
        item.note.toLowerCase().includes(q) ||
        item.topicTitle.toLowerCase().includes(q) ||
        item.courseCode.toLowerCase().includes(q),
    );
  }, [summary, searchQuery]);

  const selectedLaunchCourse = useMemo(() => {
    if (!summary || !launchCourseId) return null;
    return (
      summary.byCourse.find((c) => c.courseId === launchCourseId) ?? null
    );
  }, [summary, launchCourseId]);

  const effectiveLaunchCount = useMemo(() => {
    const available = selectedLaunchCourse?.count ?? 0;
    if (available <= 0) return 0;
    if (countPreset === 'all') return Math.min(50, available);
    return Math.min(countPreset, available);
  }, [selectedLaunchCourse, countPreset]);

  const handleStartReview = async () => {
    if (starting || !launchCourseId || effectiveLaunchCount <= 0) return;
    setStarting(true);
    setStartError(null);
    try {
      const payload = await dataService.startBookmarkedQuestionsReview({
        courseId: launchCourseId,
        questionCount: effectiveLaunchCount,
        immediateFeedback,
        forceNew: true,
      });
      navigate(`/attempt/${payload.attempt.id}`);
    } catch (err) {
      setStartError(
        err instanceof Error
          ? err.message
          : 'Không thể tạo phiên ôn tập từ các câu đã lưu.',
      );
    } finally {
      setStarting(false);
    }
  };

  const handleStartEditNote = (questionId: string, currentNote: string) => {
    setActionError(null);
    setActionNotice(null);
    setEditingQuestionId(questionId);
    setEditingNote(currentNote);
  };

  const handleSaveNote = async (questionId: string) => {
    if (savingNoteId) return;
    setSavingNoteId(questionId);
    setActionError(null);
    setActionNotice(null);
    try {
      const res = await dataService.upsertStudentBookmark(questionId, {
        note: editingNote,
      });
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.questionId === questionId
                  ? { ...item, note: res.note, updatedAt: res.updatedAt }
                  : item,
              ),
            }
          : prev,
      );
      setEditingQuestionId(null);
      setEditingNote('');
      setActionNotice('Đã lưu ghi chú cho câu hỏi.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể lưu ghi chú câu hỏi.',
      );
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleRemoveBookmark = async (questionId: string) => {
    if (removingId) return;
    setRemovingId(questionId);
    setActionError(null);
    setActionNotice(null);
    try {
      await dataService.removeStudentBookmark(questionId);
      if (editingQuestionId === questionId) {
        setEditingQuestionId(null);
        setEditingNote('');
      }
      await loadBookmarks();
      setActionNotice('Đã bỏ lưu câu hỏi khỏi sổ tay.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể bỏ lưu câu hỏi.',
      );
    } finally {
      setRemovingId(null);
    }
  };

  const totalAllCoursesCount = useMemo(() => {
    if (!summary) return 0;
    return summary.byCourse.reduce((sum, c) => sum + c.count, 0);
  }, [summary]);

  return (
    <AppShell
      pageTitle="Câu hỏi đã lưu"
      compactMainPadding
      mobileBackTo="/student"
      mobileBackLabel="Quay lại tổng quan"
    >
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <div className="hidden items-center justify-between lg:flex">
          <Link
            to="/student"
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Quay lại tổng quan</span>
          </Link>
        </div>

        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#191C1C] sm:text-2xl">
              Câu hỏi đã lưu
            </h1>
            <p className="mt-0.5 text-xs text-[#3F4947]">
              Lưu lại các câu hỏi trọng tâm kèm ghi chú cá nhân để ôn tập nhanh theo
              từng học phần.
            </p>
          </div>
          {summary ? (
            <span
              data-testid="bookmarks-total-count"
              className="font-mono text-xs font-semibold tabular-nums text-[#00443E]"
            >
              {totalAllCoursesCount} câu đã lưu
            </span>
          ) : null}
        </header>

        {loading ? (
          <LoadingState label="Đang tải danh sách câu hỏi đã lưu…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : summary ? (
          <>
            {/* Course filter pills + Search */}
            {summary.byCourse.length > 0 ? (
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div
                  className="no-scrollbar flex w-full max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:inline-flex sm:w-auto"
                  role="group"
                  aria-label="Lọc câu hỏi đã lưu theo học phần"
                >
                  <button
                    type="button"
                    aria-pressed={selectedCourseId === 'all'}
                    onClick={() => handleSelectCourseFilter('all')}
                    className={`min-h-[44px] shrink-0 rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                      selectedCourseId === 'all'
                        ? 'bg-white text-[#00443E]'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    Tất cả ({totalAllCoursesCount})
                  </button>
                  {summary.byCourse.map((course) => (
                    <button
                      key={course.courseId}
                      type="button"
                      aria-pressed={selectedCourseId === course.courseId}
                      onClick={() => handleSelectCourseFilter(course.courseId)}
                      className={`min-h-[44px] shrink-0 rounded-md px-3.5 font-mono text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                        selectedCourseId === course.courseId
                          ? 'bg-white text-[#00443E]'
                          : 'text-[#3F4947] hover:text-[#191C1C]'
                      }`}
                    >
                      {course.courseCode} ({course.count})
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                    aria-hidden="true"
                  />
                  <label htmlFor="bookmarks-search" className="sr-only">
                    Tìm theo nội dung câu hỏi hoặc ghi chú
                  </label>
                  <input
                    id="bookmarks-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm câu hỏi hoặc ghi chú…"
                    className={`min-h-[44px] w-full rounded-lg border border-[#BEC9C6]/80 bg-white pl-9 text-base text-[#191C1C] placeholder:text-[#6F7977] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm ${
                      searchQuery ? 'pr-11' : 'pr-3'
                    }`}
                  />
                  {searchQuery ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute right-0.5 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Launch Bar */}
            {summary.byCourse.length > 0 ? (
              <section
                aria-label="Ôn tập các câu đã lưu"
                className="space-y-4 rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
                data-testid="bookmarks-launch-bar"
              >
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div className="min-w-0 space-y-3">
                    <div>
                      <label
                        htmlFor="bookmarks-launch-course"
                        className="block text-xs font-semibold text-[#191C1C]"
                      >
                        Học phần ôn tập
                      </label>
                      <select
                        id="bookmarks-launch-course"
                        value={launchCourseId}
                        onChange={(e) => {
                          setStartError(null);
                          setLaunchCourseId(e.target.value);
                        }}
                        className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
                      >
                        {summary.byCourse.map((course) => (
                          <option key={course.courseId} value={course.courseId}>
                            {course.courseCode} · {course.courseTitle} ({course.count}{' '}
                            câu)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <p className="text-xs font-semibold text-[#191C1C]">
                        Số câu cho phiên ôn tập
                      </p>
                      <div
                        className="mt-1.5 grid grid-cols-4 gap-1 rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:inline-flex"
                        role="group"
                        aria-label="Chọn số câu ôn tập từ câu đã lưu"
                      >
                        {COUNT_PRESETS.map((preset) => {
                          const active = countPreset === preset.value;
                          return (
                            <button
                              key={String(preset.value)}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setCountPreset(preset.value)}
                              className={`min-h-[44px] rounded-md px-3 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                                active
                                  ? 'bg-[#00443E] text-white'
                                  : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="flex min-w-0 flex-col justify-between gap-3">
                    <PracticeModeToggle
                      immediateFeedback={immediateFeedback}
                      onChange={setImmediateFeedback}
                      disabled={starting}
                      testIdPrefix="bookmarks-mode"
                    />

                    <button
                      type="button"
                      disabled={
                        starting || !launchCourseId || effectiveLaunchCount <= 0
                      }
                      onClick={() => void handleStartReview()}
                      data-testid="start-bookmarks-review-btn"
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {starting
                          ? 'Đang tạo phiên ôn…'
                          : `Ôn tập các câu đã lưu (${effectiveLaunchCount} câu)`}
                      </span>
                    </button>
                  </div>
                </div>

                {startError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3 py-2 text-xs text-[#93000A]"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{startError}</span>
                  </div>
                ) : null}
              </section>
            ) : null}

            {actionNotice ? (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0]/55 px-3.5 py-2.5 text-xs font-medium text-[#00443E]"
              >
                <span>{actionNotice}</span>
                <button
                  type="button"
                  onClick={() => setActionNotice(null)}
                  aria-label="Đóng thông báo"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-[#CAE5E0]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            {actionError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3.5 py-2.5 text-xs text-[#93000A]"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{actionError}</span>
              </div>
            ) : null}

            {/* List or Empty State */}
            {filteredItems.length === 0 ? (
              <EmptyState
                title={
                  totalAllCoursesCount === 0
                    ? 'Chưa có câu hỏi nào được lưu'
                    : 'Không tìm thấy câu hỏi phù hợp'
                }
                description={
                  totalAllCoursesCount === 0
                    ? 'Khi ôn tập bài học hoặc xem lại kết quả, nhấn nút Lưu câu hỏi để lưu vào sổ tay cá nhân.'
                    : 'Thử xóa từ khóa tìm kiếm hoặc chuyển sang học phần khác.'
                }
                action={
                  totalAllCoursesCount === 0 ? (
                    <Link
                      to="/catalog?mode=practice"
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56]"
                    >
                      <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Về danh mục ôn tập</span>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        handleSelectCourseFilter('all');
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#BEC9C6] bg-white px-5 text-sm font-semibold text-[#00443E] hover:bg-[#F2F4F2]"
                    >
                      Xóa bộ lọc
                    </button>
                  )
                }
              />
            ) : (
              <section
                aria-label="Danh sách câu hỏi đã lưu"
                className="space-y-2.5"
                data-testid="bookmarks-list"
              >
                {filteredItems.map((item) => {
                  const isEditing = editingQuestionId === item.questionId;
                  const isSaving = savingNoteId === item.questionId;
                  const isRemoving = removingId === item.questionId;
                  return (
                    <article
                      key={item.questionId}
                      data-testid={`bookmark-card-${item.questionId}`}
                      className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 sm:p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                          <span className="rounded bg-[#CAE5E0]/75 px-2 py-0.5 font-mono text-[11px] font-bold text-[#223C39]">
                            {item.courseCode}
                          </span>
                          <span className="truncate text-[#3F4947]">
                            {item.topicTitle}
                          </span>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F2F4F2] px-2.5 py-0.5 text-[11px] font-medium text-[#3F4947]">
                          <Bookmark
                            className="h-3 w-3 text-[#00443E]"
                            aria-hidden="true"
                          />
                          {DIFFICULTY_LABELS[item.difficulty]}
                        </span>
                      </div>

                      <p className="mt-2 text-sm font-medium leading-relaxed text-[#191C1C]">
                        {item.stemPreview}
                      </p>

                      {/* Personal note block */}
                      {isEditing ? (
                        <div className="mt-3 space-y-2 rounded-lg border border-[#00443E]/30 bg-[#F8FAF8] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`bm-note-${item.questionId}`}
                              className="text-xs font-semibold text-[#191C1C]"
                            >
                              Ghi chú cá nhân
                            </label>
                            <span className="font-mono text-[11px] tabular-nums text-[#3F4947]">
                              {editingNote.trim().length}/{BOOKMARK_NOTE_MAX_LENGTH}
                            </span>
                          </div>
                          <textarea
                            id={`bm-note-${item.questionId}`}
                            rows={2}
                            maxLength={BOOKMARK_NOTE_MAX_LENGTH}
                            value={editingNote}
                            onChange={(e) => setEditingNote(e.target.value)}
                            placeholder="Ghi ngắn mẹo nhớ hoặc điểm cần xem lại..."
                            className="w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base text-[#191C1C] placeholder:text-[#6F7977] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] sm:text-sm"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => {
                                setEditingQuestionId(null);
                                setEditingNote('');
                              }}
                              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#BEC9C6] bg-white px-3.5 text-xs font-semibold text-[#3F4947] hover:bg-[#F2F4F2]"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              data-testid={`bookmark-save-note-${item.questionId}`}
                              onClick={() => void handleSaveNote(item.questionId)}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{isSaving ? 'Đang lưu…' : 'Lưu ghi chú'}</span>
                            </button>
                          </div>
                        </div>
                      ) : item.note ? (
                        <div className="mt-2.5 rounded-lg border border-[#BEC9C6]/60 bg-[#F8FAF8] px-3 py-2 text-xs leading-relaxed text-[#3F4947]">
                          <span className="font-semibold text-[#191C1C]">
                            Ghi chú:{' '}
                          </span>
                          {item.note}
                        </div>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEEED] pt-2.5">
                        <span className="text-[11px] tabular-nums text-[#3F4947]">
                          Lưu lúc {formatDateTimeVi(item.createdAt)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isRemoving}
                            data-testid={`bookmark-edit-note-${item.questionId}`}
                            onClick={() =>
                              handleStartEditNote(item.questionId, item.note)
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6]/80 bg-white px-3 text-xs font-semibold text-[#00443E] transition-colors hover:bg-[#F2F4F2]"
                          >
                            <PencilLine
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{item.note ? 'Sửa ghi chú' : 'Thêm ghi chú'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={isRemoving}
                            data-testid={`bookmark-remove-${item.questionId}`}
                            onClick={() =>
                              void handleRemoveBookmark(item.questionId)
                            }
                            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#A30E0E]/35 bg-white px-3 text-xs font-semibold text-[#A30E0E] transition-colors hover:bg-[#FFDAD6]/45 disabled:opacity-50"
                          >
                            <Trash2
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{isRemoving ? 'Đang xóa…' : 'Bỏ lưu'}</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
