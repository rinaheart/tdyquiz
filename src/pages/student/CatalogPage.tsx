import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Lock,
  Play,
  Search,
  X,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AttemptHistoryRow,
  Course,
  TopicWithStats,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

type StudyStatusFilter = 'all' | 'unstudied' | 'studied';
type CatalogSubSection = 'practice' | 'exam';

export function CatalogPage() {
  const { dataService } = useAppServices();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeMode: CatalogSubSection =
    searchParams.get('mode') === 'exam' ? 'exam' : 'practice';
  const initialCourseParam = searchParams.get('courseId') ?? 'all';

  const [courses, setCourses] = useState<Course[]>([]);
  const [topics, setTopics] = useState<TopicWithStats[]>([]);
  const [attempts, setAttempts] = useState<AttemptHistoryRow[]>([]);
  const [selectedCourseId, setSelectedCourseId] =
    useState<string>(initialCourseParam);
  const [statusFilter, setStatusFilter] = useState<StudyStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedCourseIds, setCollapsedCourseIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [expandedExamScopeIds, setExpandedExamScopeIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [examCountByCourse, setExamCountByCourse] = useState<
    Record<string, 20 | 30>
  >({});
  const [startingExamCourseId, setStartingExamCourseId] = useState<
    string | null
  >(null);
  const [examErrorByCourse, setExamErrorByCourse] = useState<
    Record<string, string>
  >({});
  const [wrongNeedReviewCount, setWrongNeedReviewCount] = useState(0);
  const [bookmarkedCount, setBookmarkedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const paramCourse = searchParams.get('courseId');
    if (paramCourse) {
      setSelectedCourseId(paramCourse);
    }
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    Promise.all([
      dataService.listCatalog(),
      dataService.listTopics(),
      dataService.listMyAttempts().catch(() => [] as AttemptHistoryRow[]),
      dataService
        .getStudentWrongQuestions({ filter: 'need_review', limit: 1 })
        .catch(() => null),
      dataService.listStudentBookmarks().catch(() => null),
    ])
      .then(
        ([
          courseList,
          topicList,
          attemptList,
          wrongSummary,
          bookmarksSummary,
        ]) => {
          if (!active) return;
          setCourses(courseList);
          setTopics(topicList);
          setAttempts(attemptList);
          setWrongNeedReviewCount(wrongSummary?.totalNeedReviewCount ?? 0);
          setBookmarkedCount(bookmarksSummary?.totalCount ?? 0);
        },
      )
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải danh mục khóa học.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataService]);

  const setCatalogMode = (mode: CatalogSubSection, courseId?: string) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('mode', mode);
    if (courseId && courseId !== 'all') {
      nextParams.set('courseId', courseId);
      setSelectedCourseId(courseId);
    } else if (courseId === 'all') {
      nextParams.delete('courseId');
      setSelectedCourseId('all');
    }
    setSearchParams(nextParams, { replace: false });
  };

  const handleSelectCourseFilter = (courseId: string) => {
    setSelectedCourseId(courseId);
    const nextParams = new URLSearchParams(searchParams);
    if (courseId === 'all') {
      nextParams.delete('courseId');
    } else {
      nextParams.set('courseId', courseId);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const topicStatsMap = useMemo(
    () => new Map(topics.map((t) => [t.id, t])),
    [topics],
  );

  const filteredPracticeCourses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return courses
      .filter((course) =>
        selectedCourseId === 'all' ? true : course.id === selectedCourseId,
      )
      .map((course) => {
        const matchedChapters = course.chapters
          .map((chapter) => ({
            ...chapter,
            lessons: chapter.lessons
              .map((lesson) => ({
                ...lesson,
                topics: lesson.topics.filter((topic) => {
                  const stats = topicStatsMap.get(topic.id);
                  if (statusFilter === 'studied' && !stats?.isStudied) {
                    return false;
                  }
                  if (statusFilter === 'unstudied' && stats?.isStudied) {
                    return false;
                  }
                  if (!query) return true;
                  return (
                    topic.title.toLowerCase().includes(query) ||
                    topic.description.toLowerCase().includes(query) ||
                    lesson.title.toLowerCase().includes(query) ||
                    (lesson.summary?.toLowerCase().includes(query) ?? false) ||
                    course.title.toLowerCase().includes(query) ||
                    course.code.toLowerCase().includes(query)
                  );
                }),
              }))
              .filter((lesson) => lesson.topics.length > 0),
          }))
          .filter((chapter) => chapter.lessons.length > 0);

        return {
          ...course,
          chapters: matchedChapters,
        };
      })
      .filter((course) => course.chapters.length > 0);
  }, [courses, selectedCourseId, statusFilter, searchQuery, topicStatsMap]);

  const filteredExamCourses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return courses.filter((course) => {
      if (selectedCourseId !== 'all' && course.id !== selectedCourseId) {
        return false;
      }
      if (!query) return true;
      return (
        course.title.toLowerCase().includes(query) ||
        course.code.toLowerCase().includes(query) ||
        course.description.toLowerCase().includes(query) ||
        course.instructorName.toLowerCase().includes(query)
      );
    });
  }, [courses, selectedCourseId, searchQuery]);

  const toggleCourseCollapsed = (courseId: string) => {
    setCollapsedCourseIds((prev) => {
      const next = new Set(prev);
      if (next.has(courseId)) {
        next.delete(courseId);
      } else {
        next.add(courseId);
      }
      return next;
    });
  };

  const toggleExamScope = (courseId: string) => {
    setExpandedExamScopeIds((prev) => {
      const next = new Set(prev);
      if (next.has(courseId)) {
        next.delete(courseId);
      } else {
        next.add(courseId);
      }
      return next;
    });
  };

  const handleStartCourseExam = async (courseId: string) => {
    const questionCount = examCountByCourse[courseId] ?? 20;
    setExamErrorByCourse((prev) => {
      const next = { ...prev };
      delete next[courseId];
      return next;
    });
    try {
      setStartingExamCourseId(courseId);
      const payload = await dataService.startCourseExam({
        courseId,
        questionCount,
        forceNew: true,
      });
      navigate(`/attempt/${payload.attempt.id}`);
    } catch (err) {
      setExamErrorByCourse((prev) => ({
        ...prev,
        [courseId]:
          err instanceof Error
            ? err.message
            : 'Không thể khởi tạo đề kiểm tra tổng hợp.',
      }));
    } finally {
      setStartingExamCourseId(null);
    }
  };

  return (
    <AppShell
      pageTitle={
        activeMode === 'exam'
          ? 'Khóa học: Kiểm tra'
          : 'Khóa học: Ôn tập'
      }
      compactMainPadding
    >
      <div className="min-w-0 space-y-4 sm:space-y-5">
        {/* Compact Page Header */}
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold tracking-tight text-[#191C1C] sm:text-2xl">
              {activeMode === 'exam'
                ? 'Kiểm tra tổng hợp'
                : 'Ôn tập theo bài học'}
            </h1>
            <p className="mt-0.5 hidden text-xs text-[#3F4947] sm:block">
              {activeMode === 'exam'
                ? 'Tạo nhanh đề kiểm tra 20 hoặc 30 câu ngẫu nhiên từ các bài đã mở khóa.'
                : 'Chọn bài học để xem trọng tâm và luyện tập câu hỏi trắc nghiệm.'}
            </p>
          </div>
          {courses.length > 0 ? (
            <span className="font-mono text-xs font-medium text-[#3F4947] tabular-nums">
              {courses.length} học phần
            </span>
          ) : null}
        </header>

        {/* Compact Filter Bar */}
        <div className="space-y-2.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            {/* Course Selector Pills */}
            {courses.length > 1 ? (
              <div
                className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1 sm:w-auto"
                role="group"
                aria-label="Lọc theo khóa học"
              >
                <button
                  type="button"
                  onClick={() => handleSelectCourseFilter('all')}
                  className={`min-h-[44px] shrink-0 snap-start rounded-md px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                    selectedCourseId === 'all'
                      ? 'bg-white text-[#00443E]'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  Tất cả
                </button>
                {courses.map((course) => (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => handleSelectCourseFilter(course.id)}
                    className={`min-h-[44px] shrink-0 snap-start rounded-md px-3.5 font-mono text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                      selectedCourseId === course.id
                        ? 'bg-white text-[#00443E]'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    {course.code}
                  </button>
                ))}
              </div>
            ) : null}

            {/* Search Input */}
            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                aria-hidden="true"
              />
              <label htmlFor="catalog-search" className="sr-only">
                {activeMode === 'exam'
                  ? 'Tìm mã học phần hoặc tên môn học'
                  : 'Tìm chủ đề hoặc bài học'}
              </label>
              <input
                id="catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeMode === 'exam'
                    ? 'Tìm học phần…'
                    : 'Tìm bài học…'
                }
                className={`min-h-[44px] w-full rounded-lg border border-[#BEC9C6]/80 bg-white pl-9 text-sm text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] ${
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

          {/* Study status quick filter + wrong questions shortcut (only in Ôn tập mode) */}
          {activeMode === 'practice' ? (
            <div className="space-y-2.5">
              <div
                className="grid w-full grid-cols-3 gap-1 rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] p-1 sm:inline-flex sm:w-auto"
                role="group"
                aria-label="Lọc theo trạng thái học"
              >
                {(
                  [
                    ['all', 'Tất cả'],
                    ['unstudied', 'Chưa học'],
                    ['studied', 'Đã ôn'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={statusFilter === value}
                    onClick={() => setStatusFilter(value)}
                    className={`min-h-[44px] rounded-md px-3.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                      statusFilter === value
                        ? 'bg-[#00443E] text-white'
                        : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div
                className={`grid min-w-0 grid-cols-1 gap-2 ${
                  wrongNeedReviewCount > 0 ? 'sm:grid-cols-2' : ''
                }`}
              >
                {wrongNeedReviewCount > 0 ? (
                  <Link
                    to={
                      selectedCourseId !== 'all'
                        ? `/wrong-questions?courseId=${encodeURIComponent(selectedCourseId)}`
                        : '/wrong-questions'
                    }
                    data-testid="catalog-wrong-questions-banner"
                    className="group flex min-h-[54px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#602E19]/30 bg-[#FFF3EE] px-3.5 py-2.5 transition-colors hover:border-[#602E19]/55"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-[#602E19]"
                        aria-hidden="true"
                      />
                      <p className="truncate text-xs font-semibold text-[#602E19]">
                        Bạn có{' '}
                        <span className="font-mono font-bold tabular-nums">
                          {wrongNeedReviewCount}
                        </span>{' '}
                        câu hay sai cần ôn tập lại
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#602E19] whitespace-nowrap">
                      <span>Ôn ngay</span>
                      <ChevronRight
                        className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </span>
                  </Link>
                ) : null}

                <Link
                  to={
                    selectedCourseId !== 'all'
                      ? `/bookmarks?courseId=${encodeURIComponent(selectedCourseId)}`
                      : '/bookmarks'
                  }
                  data-testid="catalog-bookmarks-banner"
                  className="group flex min-h-[54px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#00443E]/25 bg-[#CAE5E0]/45 px-3.5 py-2.5 transition-colors hover:border-[#00443E]/50"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Bookmark
                      className="h-4 w-4 shrink-0 text-[#00443E]"
                      aria-hidden="true"
                    />
                    <p className="truncate text-xs font-semibold text-[#00443E]">
                      Câu hỏi đã lưu
                      {bookmarkedCount > 0 ? (
                        <>
                          {' '}
                          <span className="font-mono font-bold tabular-nums">
                            ({bookmarkedCount})
                          </span>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#00443E] whitespace-nowrap">
                    <span>Mở sổ tay</span>
                    <ChevronRight
                      className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh mục khóa học…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : activeMode === 'exam' ? (
          /* ================================================================
           * MODE: KIỂM TRA (Compact focused exam builder card above the fold)
           * ================================================================ */
          filteredExamCourses.length === 0 ? (
            <EmptyState
              title="Không tìm thấy học phần phù hợp"
              description="Hãy thử từ khóa khác hoặc đặt lại bộ lọc học phần để tạo đề kiểm tra tổng hợp."
              action={
                <button
                  type="button"
                  onClick={() => {
                    handleSelectCourseFilter('all');
                    setSearchQuery('');
                  }}
                  className="min-h-[44px] rounded-lg border border-[#BEC9C6]/85 bg-white px-5 py-2 text-sm font-semibold text-[#00443E] hover:bg-[#F2F4F2]"
                >
                  Xóa bộ lọc
                </button>
              }
            />
          ) : (
            <section
              className="grid gap-4 lg:grid-cols-2"
              data-testid="catalog-exam-section"
              aria-label="Danh sách đề kiểm tra tổng hợp theo học phần"
            >
              {filteredExamCourses.map((course) => {
                const allCourseTopics = course.chapters.flatMap((ch) =>
                  ch.lessons.flatMap((l) => l.topics),
                );
                const topicCount = allCourseTopics.length;
                const unlockedCourseTopics = allCourseTopics.filter(
                  (t) => !(t.isLocked ?? topicStatsMap.get(t.id)?.isLocked),
                );
                const lockedCourseTopics = allCourseTopics.filter((t) =>
                  Boolean(t.isLocked ?? topicStatsMap.get(t.id)?.isLocked),
                );
                const unlockedTopicCount = unlockedCourseTopics.length;

                const poolCounts = unlockedCourseTopics.reduce(
                  (acc, t) => {
                    const qc = topicStatsMap.get(t.id)?.questionCounts;
                    if (!qc) return acc;
                    return {
                      total: acc.total + qc.total,
                      easy: acc.easy + qc.easy,
                      medium: acc.medium + qc.medium,
                      hard: acc.hard + qc.hard,
                    };
                  },
                  { total: 0, easy: 0, medium: 0, hard: 0 },
                );

                const selectedExamCount = examCountByCourse[course.id] ?? 20;
                const isStartingExam = startingExamCourseId === course.id;
                const examError = examErrorByCourse[course.id];
                const passThresholdPercent =
                  unlockedCourseTopics[0]?.defaultPassThresholdPercent ??
                  allCourseTopics[0]?.defaultPassThresholdPercent ??
                  80;
                const hasEnoughQuestions =
                  poolCounts.total >= selectedExamCount;
                const isScopeOpen = expandedExamScopeIds.has(course.id);

                const courseExamAttempts = attempts
                  .filter(
                    (row) =>
                      (row.mode === 'exam' &&
                        (row.topicId === `topic-course-exam-${course.id}` ||
                          row.topicId === `course-exam:${course.id}` ||
                          row.courseTitle === course.title)) ||
                      row.topicId === `topic-course-exam-${course.id}` ||
                      row.topicId === `course-exam:${course.id}`,
                  )
                  .slice(0, 2);

                return (
                  <section
                    key={course.id}
                    data-testid={`course-exam-panel-${course.id}`}
                    className="flex flex-col justify-between rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
                  >
                    <div>
                      {/* Course code + open status */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center rounded-md bg-[#CAE5E0] px-2.5 py-0.5 font-mono text-xs font-bold text-[#223C39]">
                          {course.code}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums text-[#00443E]">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              unlockedTopicCount > 0
                                ? 'bg-[#00443E]'
                                : 'bg-[#A30E0E]'
                            }`}
                            aria-hidden="true"
                          />
                          {unlockedTopicCount}/{topicCount} bài mở
                        </span>
                      </div>

                      <h2 className="mt-2 font-display text-base font-bold leading-snug tracking-tight text-[#191C1C] sm:text-lg">
                        {course.title}
                      </h2>

                      {/* Segmented 2-pill selector: 20 câu / 30 câu */}
                      <div
                        className="mt-3.5 grid grid-cols-2 gap-1.5 rounded-lg border border-[#BEC9C6]/60 bg-[#F2F4F2] p-1"
                        role="group"
                        aria-label={`Chọn số câu đề tổng hợp cho ${course.code}`}
                      >
                        {([20, 30] as const).map((countOption) => {
                          const activeOption =
                            selectedExamCount === countOption;
                          return (
                            <button
                              key={countOption}
                              type="button"
                              data-testid={`course-exam-option-${course.id}-${countOption}`}
                              aria-pressed={activeOption}
                              onClick={() =>
                                setExamCountByCourse((prev) => ({
                                  ...prev,
                                  [course.id]: countOption,
                                }))
                              }
                              className={`min-h-[44px] rounded-md px-3 font-mono text-sm font-bold tabular-nums transition-colors duration-100 ${
                                activeOption
                                  ? 'bg-[#00443E] text-white'
                                  : 'bg-transparent text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                              }`}
                            >
                              {countOption} câu
                            </button>
                          );
                        })}
                      </div>

                      {/* Compact 1-row metadata */}
                      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#3F4947] tabular-nums">
                        <span className="inline-flex items-center gap-1 font-medium text-[#191C1C]">
                          <Clock
                            className="h-3.5 w-3.5 text-[#00443E]"
                            aria-hidden="true"
                          />
                          ~{selectedExamCount === 30 ? 30 : 20} phút
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Đạt ≥{passThresholdPercent}%</span>
                        <span aria-hidden="true">·</span>
                        <span>{poolCounts.total} câu khả dụng</span>
                      </p>

                      {/* Primary Full-Width CTA (always above the fold on 390px) */}
                      <button
                        type="button"
                        data-testid={`start-course-exam-${course.id}`}
                        disabled={
                          isStartingExam ||
                          unlockedTopicCount === 0 ||
                          !hasEnoughQuestions
                        }
                        onClick={() => void handleStartCourseExam(course.id)}
                        className="mt-3.5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] active:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Play
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {isStartingExam
                            ? 'Đang tạo đề…'
                            : `Bắt đầu kiểm tra (${selectedExamCount} câu)`}
                        </span>
                      </button>

                      {!hasEnoughQuestions && unlockedTopicCount > 0 ? (
                        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#A30E0E]/25 bg-[#FFDAD6]/50 px-3 py-2 text-xs font-medium text-[#93000A]">
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            Ngân hàng hiện có {poolCounts.total} câu trong các
                            bài mở, chưa đủ {selectedExamCount} câu.
                          </span>
                        </div>
                      ) : null}

                      {examError ? (
                        <div
                          className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3 py-2 text-xs text-[#93000A]"
                          role="alert"
                        >
                          <AlertCircle
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{examError}</span>
                        </div>
                      ) : null}
                    </div>

                    {/* Secondary expandable scope & recent exam attempts */}
                    <div className="mt-3.5 border-t border-[#ECEEED] pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => toggleExamScope(course.id)}
                          aria-expanded={isScopeOpen}
                          className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#3F4947] hover:text-[#00443E]"
                        >
                          <span>
                            Phạm vi đề ({unlockedTopicCount}/{topicCount} bài)
                          </span>
                          {isScopeOpen ? (
                            <ChevronUp
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronDown
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setCatalogMode('practice', course.id)}
                          className="inline-flex min-h-[44px] items-center gap-0.5 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                        >
                          <span>Ôn theo bài</span>
                          <ChevronRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                      </div>

                      {isScopeOpen ? (
                        <div className="mt-2 space-y-2 rounded-lg bg-[#F8FAF8] p-3 text-xs">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {unlockedCourseTopics.length > 0 ? (
                              unlockedCourseTopics.map((topic) => (
                                <span
                                  key={topic.id}
                                  className="inline-flex items-center gap-1 rounded bg-[#CAE5E0] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#223C39]"
                                  title={topic.title}
                                >
                                  <CheckCircle2
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                  />
                                  {topic.lessonCode ??
                                    topicStatsMap.get(topic.id)?.lessonCode ??
                                    topic.title}
                                </span>
                              ))
                            ) : (
                              <span className="text-[#93000A]">
                                Chưa có bài học nào được mở khóa.
                              </span>
                            )}
                            {lockedCourseTopics.map((topic) => (
                              <span
                                key={topic.id}
                                className="inline-flex items-center gap-1 rounded border border-[#BEC9C6]/75 bg-white px-2 py-0.5 font-mono text-[11px] text-[#3F4947]"
                                title={topic.title}
                              >
                                <Lock
                                  className="h-2.5 w-2.5 shrink-0"
                                  aria-hidden="true"
                                />
                                {topic.lessonCode ??
                                  topicStatsMap.get(topic.id)?.lessonCode ??
                                  topic.title}
                              </span>
                            ))}
                          </div>
                          <p className="font-mono text-[11px] text-[#3F4947] tabular-nums">
                            Phân bố ngân hàng: {poolCounts.easy} Dễ ·{' '}
                            {poolCounts.medium} TB · {poolCounts.hard} Khó
                          </p>
                        </div>
                      ) : null}

                      {courseExamAttempts.length > 0 ? (
                        <div className="mt-2.5 space-y-1.5">
                          {courseExamAttempts.map((row) => (
                            <Link
                              key={row.attemptId}
                              to={
                                row.status === 'submitted'
                                  ? `/result/${row.attemptId}`
                                  : `/attempt/${row.attemptId}`
                              }
                              className="flex min-h-[44px] items-center justify-between gap-2 rounded-lg border border-[#BEC9C6]/60 bg-[#F8FAF8] px-3 py-2 text-xs transition-colors hover:border-[#00443E]/45 hover:bg-white"
                            >
                              <div className="min-w-0 truncate tabular-nums">
                                <span className="font-semibold text-[#191C1C]">
                                  {row.totalQuestions} câu ·{' '}
                                  {row.status === 'submitted'
                                    ? `${row.scorePercent ?? 0}% (${row.passed ? 'Đạt' : 'Chưa đạt'})`
                                    : `Đang làm (${row.answeredCount}/${row.totalQuestions})`}
                                </span>
                                <span className="ml-1.5 text-[11px] text-[#3F4947]">
                                  ·{' '}
                                  {formatDateTimeVi(
                                    row.submittedAt ?? row.startedAt,
                                  )}
                                </span>
                              </div>
                              <ChevronRight
                                className="h-4 w-4 shrink-0 text-[#00443E]"
                                aria-hidden="true"
                              />
                            </Link>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </section>
                );
              })}
            </section>
          )
        ) : filteredPracticeCourses.length === 0 ? (
          /* ================================================================
           * MODE: ÔN TẬP (Empty state)
           * ================================================================ */
          <EmptyState
            title="Không tìm thấy bài học phù hợp"
            description="Hãy thử từ khóa khác hoặc đặt lại bộ lọc khóa học và trạng thái học tập."
            action={
              <button
                type="button"
                onClick={() => {
                  handleSelectCourseFilter('all');
                  setStatusFilter('all');
                  setSearchQuery('');
                }}
                className="min-h-[44px] rounded-lg border border-[#BEC9C6]/85 bg-white px-5 py-2 text-sm font-semibold text-[#00443E] hover:bg-[#F2F4F2]"
              >
                Xóa bộ lọc
              </button>
            }
          />
        ) : (
          /* ================================================================
           * MODE: ÔN TẬP (Compact course header + clean 2-line lesson cards)
           * ================================================================ */
          <section
            className="space-y-4 sm:space-y-5"
            data-testid="catalog-practice-section"
            aria-label="Danh sách bài học ôn tập theo khóa học"
          >
            {filteredPracticeCourses.map((course) => {
              const isCollapsed =
                collapsedCourseIds.has(course.id) && !searchQuery.trim();
              const rawCourse =
                courses.find((c) => c.id === course.id) ?? course;
              const allCourseTopics = rawCourse.chapters.flatMap((ch) =>
                ch.lessons.flatMap((l) => l.topics),
              );
              const topicCount = allCourseTopics.length;
              const studiedCount = allCourseTopics.filter(
                (t) => topicStatsMap.get(t.id)?.isStudied,
              ).length;
              const courseProgressPercent =
                topicCount > 0
                  ? Math.round((studiedCount / topicCount) * 100)
                  : 0;

              return (
                <section
                  key={course.id}
                  className="rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 sm:p-5"
                >
                  {/* Compact Course Header */}
                  <div
                    className={
                      isCollapsed ? '' : 'border-b border-[#ECEEED] pb-3'
                    }
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleCourseCollapsed(course.id)}
                        aria-expanded={!isCollapsed}
                        className="flex min-h-[44px] min-w-0 flex-1 items-start gap-2 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-[#CAE5E0]/75 px-2 py-0.5 font-mono text-[11px] font-bold text-[#223C39]">
                              {course.code}
                            </span>
                            <h2 className="min-w-0 font-display text-[15px] font-bold leading-snug text-[#191C1C] sm:text-base">
                              {course.title}
                            </h2>
                          </div>

                          <div className="mt-2 flex items-center gap-2.5">
                            <div className="h-1.5 max-w-[180px] flex-1 overflow-hidden rounded-full bg-[#ECEEED]">
                              <div
                                className="h-full rounded-full bg-[#00443E] transition-[width] duration-300"
                                style={{ width: `${courseProgressPercent}%` }}
                              />
                            </div>
                            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#3F4947] whitespace-nowrap">
                              {studiedCount}/{topicCount} bài ·{' '}
                              <span className="text-[#00443E]">
                                {courseProgressPercent}%
                              </span>
                            </span>
                          </div>
                        </div>

                        <span
                          className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] text-[#3F4947]"
                          aria-hidden="true"
                        >
                          {isCollapsed ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronUp className="h-4 w-4" />
                          )}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCatalogMode('exam', course.id)}
                        className="hidden min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#00443E]/30 bg-[#CAE5E0]/55 px-3 text-xs font-semibold text-[#00443E] transition-colors hover:bg-[#CAE5E0] whitespace-nowrap sm:inline-flex"
                      >
                        <ClipboardCheck
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Kiểm tra</span>
                      </button>
                    </div>
                  </div>

                  {/* Flat 2-Line Lesson Cards grouped cleanly by chapter */}
                  {!isCollapsed ? (
                    <div className="mt-3 space-y-4">
                      {course.chapters.map((chapter) => {
                        const chapterTopics = chapter.lessons.flatMap(
                          (lesson) => lesson.topics,
                        );
                        return (
                          <div key={chapter.id}>
                            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[#3F4947]">
                              {chapter.title}
                            </h3>

                            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:gap-2.5">
                              {chapterTopics.map((topic) => {
                                const stats = topicStatsMap.get(topic.id);
                                const isLocked = Boolean(
                                  topic.isLocked ?? stats?.isLocked,
                                );
                                const lockReason =
                                  topic.lockReason ?? stats?.lockReason;
                                const lessonCode =
                                  topic.lessonCode ?? stats?.lessonCode;

                                const statusBadge = isLocked ? (
                                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFDAD6] px-2 py-0.5 text-[11px] font-semibold text-[#93000A]">
                                    <Lock
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    Đang khóa
                                  </span>
                                ) : stats?.inProgressAttemptId ? (
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-[#FFF3EE] px-2 py-0.5 text-[11px] font-semibold text-[#602E19]">
                                    Đang làm
                                  </span>
                                ) : stats?.isStudied ? (
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-[#CAE5E0] px-2 py-0.5 text-[11px] font-semibold text-[#223C39]">
                                    Đã ôn
                                  </span>
                                ) : (
                                  <span className="inline-flex shrink-0 items-center rounded-full bg-[#F2F4F2] px-2 py-0.5 text-[11px] font-medium text-[#3F4947]">
                                    Chưa học
                                  </span>
                                );

                                const cardBody = (
                                  <>
                                    <div className="min-w-0 flex-1">
                                      {/* Line 1: Code · Title + Status Badge */}
                                      <div className="flex items-center justify-between gap-2">
                                        <p
                                          className={`min-w-0 truncate text-sm font-semibold ${
                                            isLocked
                                              ? 'text-[#3F4947]'
                                              : 'text-[#191C1C] group-hover:text-[#00443E]'
                                          }`}
                                        >
                                          {lessonCode ? (
                                            <span className="mr-1.5 font-mono text-xs font-bold text-[#00443E]">
                                              {lessonCode}
                                            </span>
                                          ) : null}
                                          {topic.title}
                                        </p>
                                        {statusBadge}
                                      </div>

                                      {/* Line 2: Score / Attempts / Question count OR Lock reason */}
                                      {isLocked ? (
                                        <p className="mt-1 truncate text-xs text-[#93000A]">
                                          {lockReason ??
                                            'Chưa được giảng viên mở khóa.'}
                                        </p>
                                      ) : (
                                        <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-[#3F4947] tabular-nums">
                                          {stats?.bestScorePercent !== null &&
                                          stats?.bestScorePercent !==
                                            undefined ? (
                                            <>
                                              <span className="font-semibold text-[#00443E]">
                                                Cao nhất{' '}
                                                {stats.bestScorePercent}%
                                              </span>
                                              <span aria-hidden="true">·</span>
                                              <span>
                                                {stats.completedAttemptsCount}{' '}
                                                lượt
                                              </span>
                                            </>
                                          ) : (
                                            <span>Chưa có lượt làm</span>
                                          )}
                                          {stats ? (
                                            <>
                                              <span aria-hidden="true">·</span>
                                              <span>
                                                {stats.questionCounts.total} câu
                                              </span>
                                            </>
                                          ) : null}
                                        </p>
                                      )}
                                    </div>

                                    {!isLocked ? (
                                      <ChevronRight
                                        className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                                        aria-hidden="true"
                                      />
                                    ) : null}
                                  </>
                                );

                                if (isLocked) {
                                  return (
                                    <div
                                      key={topic.id}
                                      data-testid={`catalog-topic-${topic.id}`}
                                      className="flex min-h-[60px] items-center justify-between gap-2.5 rounded-xl border border-[#BEC9C6]/65 bg-[#F2F4F2]/80 px-3.5 py-2.5"
                                    >
                                      {cardBody}
                                    </div>
                                  );
                                }

                                return (
                                  <Link
                                    key={topic.id}
                                    to={`/topic/${topic.id}`}
                                    data-testid={`catalog-topic-${topic.id}`}
                                    className="group flex min-h-[60px] items-center justify-between gap-2.5 rounded-xl border border-[#BEC9C6]/75 bg-white px-3.5 py-2.5 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                                  >
                                    {cardBody}
                                  </Link>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </section>
        )}
      </div>
    </AppShell>
  );
}
