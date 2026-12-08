import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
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
  const [examCountByCourse, setExamCountByCourse] = useState<
    Record<string, 20 | 30>
  >({});
  const [startingExamCourseId, setStartingExamCourseId] = useState<
    string | null
  >(null);
  const [examErrorByCourse, setExamErrorByCourse] = useState<
    Record<string, string>
  >({});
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
    ])
      .then(([courseList, topicList, attemptList]) => {
        if (!active) return;
        setCourses(courseList);
        setTopics(topicList);
        setAttempts(attemptList);
      })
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
          ? 'Khóa học — Kiểm tra'
          : 'Khóa học — Ôn tập'
      }
    >
      <div className="min-w-0 space-y-5 sm:space-y-6">
        {/* Page Header + 2-Tab Academic Sub-navigation: Ôn tập / Kiểm tra */}
        <div className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#00443E]">
                Khóa học · Học phần trực tuyến
              </p>
              <h1 className="mt-1 font-display text-[24px] font-bold leading-tight tracking-[-0.02em] text-[#191C1C] sm:text-[32px]">
                {activeMode === 'exam'
                  ? 'Kiểm tra tổng hợp theo học phần'
                  : 'Ôn tập theo bài học'}
              </h1>
              <p className="mt-1.5 text-sm text-[#3F4947]">
                {activeMode === 'exam'
                  ? 'Tự tạo đề kiểm tra 20 câu hoặc 30 câu rút ngẫu nhiên từ tất cả bài học đã được giảng viên duyệt mở khóa.'
                  : 'Hệ thống hóa chương trình học, xem tóm tắt lý thuyết và luyện tập câu hỏi theo từng bài học đã được cấp quyền.'}
              </p>
            </div>

            <div
              className="grid w-full grid-cols-2 gap-1.5 rounded-lg border border-[#BEC9C6]/75 bg-[#F2F4F2] p-1 lg:w-auto lg:min-w-[300px]"
              role="tablist"
              aria-label="Phân mục Khóa học"
            >
              <button
                type="button"
                role="tab"
                data-testid="catalog-tab-practice"
                aria-selected={activeMode === 'practice'}
                onClick={() => setCatalogMode('practice')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors duration-100 whitespace-nowrap sm:text-sm ${activeMode === 'practice'
                    ? 'bg-[#00443E] text-white shadow-xs'
                    : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                  }`}
              >
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Ôn tập</span>
              </button>
              <button
                type="button"
                role="tab"
                data-testid="catalog-tab-exam"
                aria-selected={activeMode === 'exam'}
                onClick={() => setCatalogMode('exam')}
                className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-md px-4 py-2 text-xs font-semibold transition-colors duration-100 whitespace-nowrap sm:text-sm ${activeMode === 'exam'
                    ? 'bg-[#00443E] text-white shadow-xs'
                    : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                  }`}
              >
                <ClipboardCheck
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>Kiểm tra</span>
              </button>
            </div>
          </div>
        </div>

        {/* Search & Course Filters */}
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Segmented course selector */}
            <div className="relative min-w-0 sm:max-w-full">
              <div
                className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-md border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1"
                role="group"
                aria-label="Lọc theo khóa học"
              >
                <button
                  type="button"
                  onClick={() => handleSelectCourseFilter('all')}
                  className={`min-h-[38px] shrink-0 snap-start rounded px-3.5 py-1.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${selectedCourseId === 'all'
                      ? 'bg-white text-[#00443E] shadow-xs'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                >
                  Tất cả học phần
                </button>
                {courses.map((course) => (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => handleSelectCourseFilter(course.id)}
                    className={`min-h-[38px] shrink-0 snap-start rounded px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${selectedCourseId === course.id
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                      }`}
                  >
                    {course.code}
                  </button>
                ))}
              </div>
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-80">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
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
                    ? 'Tìm mã môn, tên học phần...'
                    : 'Tìm tên chủ đề, bài học...'
                }
                className={`min-h-[42px] w-full rounded-lg border border-[#BEC9C6]/85 bg-white pl-10 text-base text-[#191C1C] placeholder:text-[#3F4947]/70 focus:border-[#00443E] focus:outline-none sm:text-sm ${searchQuery ? 'pr-10' : 'pr-3.5'
                  }`}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Study status quick filter (only in Ôn tập mode) */}
          {activeMode === 'practice' ? (
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Lọc theo trạng thái học"
            >
              {(
                [
                  ['all', 'Tất cả bài học'],
                  ['unstudied', 'Chưa học'],
                  ['studied', 'Đã học'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setStatusFilter(value)}
                  className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${statusFilter === value
                      ? 'bg-[#CAE5E0] text-[#223C39] border border-[#00443E]/20'
                      : 'border border-[#BEC9C6]/85 bg-white text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh mục khóa học..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : activeMode === 'exam' ? (
          /* ================================================================
           * MODE: KIỂM TRA (Đề kiểm tra tổng hợp 20 / 30 câu theo học phần)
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
                  className="min-h-[42px] rounded-md border border-[#BEC9C6]/85 bg-white px-5 py-2 text-sm font-semibold text-[#00443E] hover:bg-[#F2F4F2]"
                >
                  Xóa bộ lọc
                </button>
              }
            />
          ) : (
            <div
              className="space-y-5"
              data-testid="catalog-exam-section"
              role="tabpanel"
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
                const hasEnoughQuestions = poolCounts.total >= selectedExamCount;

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
                  .slice(0, 3);

                return (
                  <section
                    key={course.id}
                    data-testid={`course-exam-panel-${course.id}`}
                    className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs sm:p-6"
                  >
                    <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#3F4947]">
                          <span className="rounded-md bg-[#CAE5E0] px-2.5 py-0.5 font-mono font-bold text-[#223C39]">
                            {course.code}
                          </span>
                          <span>GV: {course.instructorName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-[#00443E] tabular-nums">
                            Ngưỡng đạt chuẩn: {passThresholdPercent}%
                          </span>
                        </div>
                        <h2 className="mt-2 font-display text-lg font-bold leading-snug tracking-tight text-[#191C1C] sm:text-xl">
                          {course.title}
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-[#3F4947]">
                          {course.description}
                        </p>

                        {/* Academic Pool Metrics Strip */}
                        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3 py-2.5">
                            <p className="text-[11px] font-medium text-[#3F4947]">
                              Bài đã mở khóa
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#00443E]">
                              {unlockedTopicCount}/{topicCount}
                            </p>
                          </div>
                          <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3 py-2.5">
                            <p className="text-[11px] font-medium text-[#3F4947]">
                              Ngân hàng khả dụng
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#191C1C]">
                              {poolCounts.total} câu
                            </p>
                          </div>
                          <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3 py-2.5">
                            <p className="text-[11px] font-medium text-[#3F4947]">
                              Phân bố độ khó
                            </p>
                            <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#191C1C]">
                              {poolCounts.easy}D · {poolCounts.medium}TB ·{' '}
                              {poolCounts.hard}K
                            </p>
                          </div>
                          <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3 py-2.5">
                            <p className="text-[11px] font-medium text-[#3F4947]">
                              Thời lượng ước tính
                            </p>
                            <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#191C1C]">
                              ~{selectedExamCount === 30 ? 30 : 20} phút
                            </p>
                          </div>
                        </div>

                        {/* Included vs Excluded Lesson Codes */}
                        <div className="mt-4 space-y-2 border-t border-[#ECEEED] pt-3.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-semibold text-[#191C1C]">
                              Phạm vi bài đưa vào đề:
                            </span>
                            {unlockedCourseTopics.length > 0 ? (
                              unlockedCourseTopics.map((topic) => (
                                <span
                                  key={topic.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#00443E]/20 bg-[#CAE5E0] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#223C39]"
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
                                Chưa có bài học nào được giảng viên mở khóa.
                              </span>
                            )}
                          </div>

                          {lockedCourseTopics.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-medium text-[#3F4947]">
                                Bài đang khóa (loại trừ):
                              </span>
                              {lockedCourseTopics.map((topic) => (
                                <span
                                  key={topic.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#BEC9C6]/75 bg-[#F2F4F2] px-2 py-0.5 font-mono text-[11px] font-medium text-[#3F4947]"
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
                          ) : null}
                        </div>
                      </div>

                      {/* Exam Generator Action Box */}
                      <div className="w-full shrink-0 rounded-xl border border-[#BEC9C6]/70 bg-[#F2F4F2] p-4 lg:w-[290px]">
                        <p className="text-xs font-bold uppercase tracking-[0.05em] text-[#00443E]">
                          Cấu hình đề kiểm tra
                        </p>
                        <p className="mt-1 text-xs text-[#3F4947]">
                          Chọn số lượng câu hỏi cho đề kiểm tra tổng hợp:
                        </p>

                        <div
                          className="mt-3 grid grid-cols-2 gap-1.5 rounded-lg border border-[#BEC9C6]/80 bg-white p-1"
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
                                onClick={() =>
                                  setExamCountByCourse((prev) => ({
                                    ...prev,
                                    [course.id]: countOption,
                                  }))
                                }
                                className={`min-h-[38px] rounded-md px-3 py-1.5 font-mono text-xs font-bold transition-colors ${activeOption
                                    ? 'bg-[#00443E] text-white'
                                    : 'text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                                  }`}
                              >
                                {countOption} câu
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          data-testid={`start-course-exam-${course.id}`}
                          disabled={
                            isStartingExam ||
                            unlockedTopicCount === 0 ||
                            !hasEnoughQuestions
                          }
                          onClick={() => void handleStartCourseExam(course.id)}
                          className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                        >
                          <Play
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {isStartingExam
                              ? 'Đang tạo đề...'
                              : `Tạo đề kiểm tra (${selectedExamCount} câu)`}
                          </span>
                        </button>

                        {!hasEnoughQuestions && unlockedTopicCount > 0 ? (
                          <p className="mt-2 rounded border border-[#A30E0E]/25 bg-[#FFDAD6]/40 px-2.5 py-1.5 text-[11px] font-medium text-[#93000A]">
                            Hiện có {poolCounts.total} câu đã xuất bản trong các bài được mở — chưa đủ {selectedExamCount} câu.
                          </p>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => setCatalogMode('practice', course.id)}
                          className="mt-2 inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-md border border-[#BEC9C6]/80 bg-white px-3 py-1.5 text-xs font-semibold text-[#3F4947] transition-colors hover:border-[#00443E]/40 hover:text-[#00443E]"
                        >
                          <span>Xem danh sách bài ôn tập</span>
                          <ChevronRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>

                    {examError ? (
                      <div
                        className="mt-4 flex items-center gap-2 rounded-md border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3.5 py-2.5 text-xs text-[#93000A]"
                        role="alert"
                      >
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>{examError}</span>
                      </div>
                    ) : null}

                    {/* Recent Comprehensive Exam Attempts for this course */}
                    {courseExamAttempts.length > 0 ? (
                      <div className="mt-4 border-t border-[#ECEEED] pt-4">
                        <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[#3F4947]">
                          Lượt kiểm tra tổng hợp gần đây
                        </p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                          {courseExamAttempts.map((row) => (
                            <Link
                              key={row.attemptId}
                              to={
                                row.status === 'submitted'
                                  ? `/result/${row.attemptId}`
                                  : `/attempt/${row.attemptId}`
                              }
                              className="flex items-center justify-between gap-2 rounded-md border border-[#BEC9C6]/70 bg-[#F8FAF8] px-3 py-2 text-xs transition-colors hover:border-[#00443E]/45 hover:bg-white"
                            >
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[#191C1C] tabular-nums">
                                  {row.totalQuestions} câu ·{' '}
                                  {row.status === 'submitted'
                                    ? `${row.scorePercent ?? 0}% (${row.passed ? 'Đạt' : 'Chưa đạt'})`
                                    : `Đang làm (${row.answeredCount}/${row.totalQuestions})`}
                                </p>
                                <p className="mt-0.5 text-[11px] text-[#3F4947] tabular-nums">
                                  {formatDateTimeVi(
                                    row.submittedAt ?? row.startedAt,
                                  )}
                                </p>
                              </div>
                              <ChevronRight
                                className="h-4 w-4 shrink-0 text-[#00443E]"
                                aria-hidden="true"
                              />
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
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
                className="min-h-[42px] rounded-md border border-[#BEC9C6]/85 bg-white px-5 py-2 text-sm font-semibold text-[#00443E] hover:bg-[#F2F4F2]"
              >
                Xóa bộ lọc
              </button>
            }
          />
        ) : (
          /* ================================================================
           * MODE: ÔN TẬP (Chương -> Bài học B01..Bxx)
           * ================================================================ */
          <div
            className="space-y-5 sm:space-y-6"
            data-testid="catalog-practice-section"
            role="tabpanel"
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
              const unlockedCourseTopics = allCourseTopics.filter(
                (t) => !(t.isLocked ?? topicStatsMap.get(t.id)?.isLocked),
              );
              const unlockedTopicCount = unlockedCourseTopics.length;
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
                  className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs sm:p-6"
                >
                  <div
                    className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between ${isCollapsed ? '' : 'border-b border-[#ECEEED] pb-4'
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleCourseCollapsed(course.id)}
                      aria-expanded={!isCollapsed}
                      className="flex min-h-[44px] min-w-0 flex-1 items-start justify-between gap-3 text-left"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#3F4947]">
                          <span className="rounded bg-[#EBF5F3] px-2 py-0.5 font-mono font-bold text-[#00443E]">
                            {course.code}
                          </span>
                          <span>GV: {course.instructorName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Đã mở quyền {unlockedTopicCount}/{topicCount} bài
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            Đã học {studiedCount}/{topicCount} bài
                          </span>
                        </p>
                        <h2 className="mt-1.5 text-lg font-bold leading-snug tracking-tight text-[#191C1C] sm:text-xl">
                          {course.title}
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-[#3F4947]">
                          {course.description}
                        </p>
                        <div className="mt-3 flex max-w-sm items-center gap-3">
                          <div className="h-2 flex-1 overflow-hidden rounded-sm bg-[#ECEEED]">
                            <div
                              className="h-full rounded-sm bg-[#00443E] transition-all duration-300"
                              style={{ width: `${courseProgressPercent}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums text-[#00443E]">
                            {courseProgressPercent}%
                          </span>
                        </div>
                      </div>
                      <span
                        className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#BEC9C6]/65 bg-[#F8FAF8] text-[#3F4947]"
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
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-md border border-[#00443E]/30 bg-[#EBF5F3] px-3.5 py-2 text-xs font-semibold text-[#00443E] transition-colors hover:bg-[#CAE5E0] whitespace-nowrap"
                    >
                      <ClipboardCheck
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>Đề kiểm tra học phần</span>
                    </button>
                  </div>

                  {!isCollapsed ? (
                    <div className="mt-5 space-y-6">
                      {course.chapters.map((chapter) => (
                        <div key={chapter.id}>
                          <h3 className="text-sm font-bold tracking-tight text-[#191C1C]">
                            {chapter.title}
                          </h3>

                          <div className="mt-3 space-y-4">
                            {chapter.lessons.map((lesson) => (
                              <div
                                key={lesson.id}
                                className="border-t border-[#ECEEED] pt-3.5"
                              >
                                <p className="text-xs font-semibold uppercase tracking-[0.04em] text-[#00443E]">
                                  {lesson.title}
                                </p>

                                {lesson.summary ? (
                                  <div className="mt-2.5 rounded-lg border border-[#BEC9C6]/50 bg-[#F2F4F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#3F4947]">
                                    <p className="flex items-start gap-2.5">
                                      <BookOpen
                                        className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
                                        aria-hidden="true"
                                      />
                                      <span>{lesson.summary}</span>
                                    </p>
                                  </div>
                                ) : null}

                                <div className="mt-3 space-y-2.5">
                                  {lesson.topics.map((topic) => {
                                    const stats = topicStatsMap.get(topic.id);
                                    const isLocked = Boolean(
                                      topic.isLocked ?? stats?.isLocked,
                                    );
                                    const lockReason =
                                      topic.lockReason ?? stats?.lockReason;
                                    const lessonCode =
                                      topic.lessonCode ?? stats?.lessonCode;

                                    return (
                                      <div
                                        key={topic.id}
                                        data-testid={`catalog-topic-${topic.id}`}
                                        className={`group flex flex-col gap-3 rounded-xl border p-4 transition-colors duration-100 sm:flex-row sm:items-center sm:justify-between ${isLocked
                                            ? 'border-[#BEC9C6]/70 bg-[#F2F4F2]'
                                            : 'border-[#BEC9C6]/70 bg-white hover:border-[#00443E]/45 hover:bg-[#F8FAF8]'
                                          }`}
                                      >
                                        <div className="min-w-0 flex-1">
                                          <div className="flex flex-wrap items-center gap-2">
                                            {lessonCode ? (
                                              <span className="rounded-md bg-[#CAE5E0] px-2 py-0.5 font-mono text-[11px] font-bold text-[#223C39]">
                                                {lessonCode}
                                              </span>
                                            ) : null}
                                            {isLocked ? (
                                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFDAD6] px-2.5 py-0.5 text-[11px] font-semibold text-[#93000A]">
                                                <Lock
                                                  className="h-3 w-3"
                                                  aria-hidden="true"
                                                />
                                                <span>
                                                  Chưa mở quyền truy cập
                                                </span>
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center gap-1 rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#223C39]">
                                                <CheckCircle2
                                                  className="h-3 w-3"
                                                  aria-hidden="true"
                                                />
                                                <span>Đã duyệt bài học</span>
                                              </span>
                                            )}
                                          </div>

                                          {isLocked ? (
                                            <div className="mt-1.5">
                                              <span className="block break-words text-[15px] font-bold leading-snug text-[#3F4947] sm:text-base">
                                                {topic.title}
                                              </span>
                                              <span className="mt-1 block text-xs leading-relaxed text-[#93000A]">
                                                {lockReason ??
                                                  'Bài học này hiện chưa được giảng viên mở khóa cho bạn.'}
                                              </span>
                                            </div>
                                          ) : (
                                            <Link
                                              to={`/topic/${topic.id}`}
                                              className="mt-1.5 block"
                                            >
                                              <span className="block break-words text-[15px] font-bold leading-snug text-[#191C1C] group-hover:text-[#00443E] sm:text-base">
                                                {topic.title}
                                              </span>
                                              <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-[#3F4947] sm:text-sm">
                                                {topic.description}
                                              </span>
                                            </Link>
                                          )}

                                          {stats ? (
                                            <>
                                              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#3F4947] tabular-nums">
                                                <span className="font-semibold text-[#191C1C]">
                                                  {stats.questionCounts.total}{' '}
                                                  câu
                                                </span>
                                                <span>
                                                  ({stats.questionCounts.easy}{' '}
                                                  Dễ ·{' '}
                                                  {stats.questionCounts.medium}{' '}
                                                  TB ·{' '}
                                                  {stats.questionCounts.hard}{' '}
                                                  Khó)
                                                </span>
                                                <span aria-hidden="true">
                                                  ·
                                                </span>
                                                <span className="inline-flex items-center gap-1">
                                                  <Clock
                                                    className="h-3 w-3 shrink-0"
                                                    aria-hidden="true"
                                                  />
                                                  ~{topic.estimatedMinutes} phút
                                                </span>
                                                <span aria-hidden="true">
                                                  ·
                                                </span>
                                                <span
                                                  className={
                                                    stats.isStudied
                                                      ? 'font-semibold text-[#00443E]'
                                                      : ''
                                                  }
                                                >
                                                  {stats.isStudied
                                                    ? `Đã học (${stats.completedAttemptsCount} lần)`
                                                    : 'Chưa học'}
                                                </span>
                                                {stats.bestScorePercent !==
                                                  null ? (
                                                  <>
                                                    <span aria-hidden="true">
                                                      ·
                                                    </span>
                                                    <span className="font-semibold text-[#00443E]">
                                                      Cao nhất{' '}
                                                      {stats.bestScorePercent}%
                                                    </span>
                                                  </>
                                                ) : null}
                                              </p>
                                              {stats.bestScorePercent !==
                                                null ? (
                                                <div className="mt-2 max-w-[180px]">
                                                  <div className="h-1.5 w-full overflow-hidden rounded-sm bg-[#ECEEED]">
                                                    <div
                                                      className={`h-full rounded-sm ${stats.bestScorePercent >=
                                                          70
                                                          ? 'bg-[#00443E]'
                                                          : 'bg-[#602E19]'
                                                        }`}
                                                      style={{
                                                        width: `${Math.min(100, Math.max(0, stats.bestScorePercent))}%`,
                                                      }}
                                                    />
                                                  </div>
                                                </div>
                                              ) : null}
                                            </>
                                          ) : null}
                                        </div>

                                        <div className="flex shrink-0 items-center justify-end gap-2">
                                          {isLocked ? (
                                            <span
                                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#BEC9C6]/80 bg-[#ECEEED] text-[#3F4947]"
                                              title={
                                                lockReason ??
                                                'Bài học đang tạm khóa'
                                              }
                                            >
                                              <Lock
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                              />
                                            </span>
                                          ) : stats?.inProgressAttemptId ? (
                                            <>
                                              <Link
                                                to={`/attempt/${stats.inProgressAttemptId}`}
                                                className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:flex-initial"
                                              >
                                                <Play
                                                  className="h-4 w-4 shrink-0"
                                                  aria-hidden="true"
                                                />
                                                <span>Tiếp tục</span>
                                              </Link>
                                              <Link
                                                to={`/topic/${topic.id}`}
                                                aria-label={`Vào cấu hình chủ đề ${topic.title}`}
                                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#BEC9C6]/80 bg-white text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2]"
                                              >
                                                <ArrowRight
                                                  className="h-4 w-4"
                                                  aria-hidden="true"
                                                />
                                              </Link>
                                            </>
                                          ) : (
                                            <Link
                                              to={`/topic/${topic.id}`}
                                              aria-label={`Vào ôn tập chủ đề ${topic.title}`}
                                              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 py-2 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap"
                                            >
                                              <span>Ôn tập</span>
                                              <ArrowRight
                                                className="h-3.5 w-3.5"
                                                aria-hidden="true"
                                              />
                                            </Link>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

