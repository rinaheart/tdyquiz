import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  ChevronDown,
  ChevronUp,
  Clock,
  PlayCircle,
  Search,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type { Course, TopicWithStats } from '../../types/domain';

type StudyStatusFilter = 'all' | 'unstudied' | 'studied';

export function CatalogPage() {
  const { dataService } = useAppServices();
  const [courses, setCourses] = useState<Course[]>([]);
  const [topics, setTopics] = useState<TopicWithStats[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StudyStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedCourseIds, setCollapsedCourseIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([dataService.listCatalog(), dataService.listTopics()])
      .then(([courseList, topicList]) => {
        if (!active) return;
        setCourses(courseList);
        setTopics(topicList);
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

  const topicStatsMap = useMemo(
    () => new Map(topics.map((t) => [t.id, t])),
    [topics],
  );

  const filteredCourses = useMemo(() => {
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
                    course.title.toLowerCase().includes(query)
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

  return (
    <AppShell pageTitle="Khóa học & Chủ đề">
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#172422] sm:text-2xl">
            Danh mục khóa học
          </h1>
          <p className="mt-1 text-sm text-[#5A6B68]">
            Đọc tóm tắt bài học và chọn chủ đề luyện tập theo từng học phần.
          </p>
        </div>

        {/* Search & Filters */}
        <div className="space-y-2.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-0 sm:max-w-full">
              <div
                className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-lg bg-[#EBF0EE] p-1 pr-6 sm:w-auto sm:pr-1"
                role="group"
                aria-label="Lọc theo khóa học"
              >
                <button
                  type="button"
                  onClick={() => setSelectedCourseId('all')}
                  className={`min-h-[44px] shrink-0 snap-start rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedCourseId === 'all'
                      ? 'bg-white text-[#172422] shadow-xs'
                      : 'text-[#5A6B68] hover:text-[#172422]'
                  }`}
                >
                  Tất cả
                </button>
                {courses.map((course) => (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => setSelectedCourseId(course.id)}
                    className={`min-h-[44px] shrink-0 snap-start rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedCourseId === course.id
                        ? 'bg-white text-[#172422] shadow-xs'
                        : 'text-[#5A6B68] hover:text-[#172422]'
                    }`}
                  >
                    {course.code}
                  </button>
                ))}
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 right-0 w-7 rounded-r-lg bg-gradient-to-l from-[#EBF0EE] to-transparent sm:hidden"
                aria-hidden="true"
              />
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6B68]"
                aria-hidden="true"
              />
              <label htmlFor="catalog-search" className="sr-only">
                Tìm chủ đề hoặc bài học
              </label>
              <input
                id="catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên chủ đề, bài học..."
                className={`min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white pl-9 text-base text-[#172422] placeholder:text-[#5A6B68] focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm ${
                  searchQuery ? 'pr-11' : 'pr-3'
                }`}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-[#5A6B68] hover:bg-[#F6F8F7] hover:text-[#172422]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Study status quick filter */}
          <div
            className="grid grid-cols-3 gap-1 rounded-lg bg-[#EBF0EE] p-1 sm:inline-flex sm:w-auto"
            role="group"
            aria-label="Lọc theo trạng thái học"
          >
            {(
              [
                ['all', 'Tất cả chủ đề'],
                ['unstudied', 'Chưa học'],
                ['studied', 'Đã học'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`min-h-[44px] rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === value
                    ? 'bg-white text-[#172422] shadow-xs'
                    : 'text-[#5A6B68] hover:text-[#172422]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh mục khóa học..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : filteredCourses.length === 0 ? (
          <EmptyState
            title="Không tìm thấy chủ đề phù hợp"
            description="Hãy thử từ khóa khác hoặc đặt lại bộ lọc khóa học và trạng thái."
            action={
              <button
                type="button"
                onClick={() => {
                  setSelectedCourseId('all');
                  setStatusFilter('all');
                  setSearchQuery('');
                }}
                className="min-h-[44px] rounded-lg border border-[#DFE6E3] bg-white px-4 py-2 text-xs font-medium text-[#172422] hover:bg-[#F6F8F7]"
              >
                Xóa bộ lọc
              </button>
            }
          />
        ) : (
          <div className="space-y-4 sm:space-y-6">
            {filteredCourses.map((course) => {
              const isCollapsed =
                collapsedCourseIds.has(course.id) && !searchQuery.trim();
              const courseTopics = course.chapters.flatMap((ch) =>
                ch.lessons.flatMap((l) => l.topics),
              );
              const topicCount = courseTopics.length;
              const studiedCount = courseTopics.filter(
                (t) => topicStatsMap.get(t.id)?.isStudied,
              ).length;
              const courseProgressPercent =
                topicCount > 0
                  ? Math.round((studiedCount / topicCount) * 100)
                  : 0;

              return (
                <section
                  key={course.id}
                  className="rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-6"
                >
                  <button
                    type="button"
                    onClick={() => toggleCourseCollapsed(course.id)}
                    aria-expanded={!isCollapsed}
                    className={`flex min-h-[48px] w-full items-start justify-between gap-3 text-left ${
                      isCollapsed ? '' : 'border-b border-[#EBF0EE] pb-4'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5A6B68]">
                        <span className="font-mono font-medium text-[#0B5D56]">
                          {course.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>GV: {course.instructorName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Đã học {studiedCount}/{topicCount} chủ đề
                        </span>
                      </p>
                      <h2 className="mt-1 text-base font-semibold leading-snug text-[#172422] sm:text-lg">
                        {course.title}
                      </h2>
                      <p className="mt-1 text-sm leading-relaxed text-[#5A6B68]">
                        {course.description}
                      </p>
                      <div className="mt-2.5 flex max-w-xs items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EBF0EE]">
                          <div
                            className="h-full rounded-full bg-[#0B5D56] transition-all duration-300"
                            style={{ width: `${courseProgressPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] font-medium tabular-nums text-[#5A6B68]">
                          {courseProgressPercent}%
                        </span>
                      </div>
                    </div>
                    <span
                      className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#EBF0EE] text-[#5A6B68]"
                      aria-hidden="true"
                    >
                      {isCollapsed ? (
                        <ChevronDown className="h-4 w-4" />
                      ) : (
                        <ChevronUp className="h-4 w-4" />
                      )}
                    </span>
                  </button>

                  {!isCollapsed ? (
                    <div className="mt-4 space-y-5 sm:mt-5 sm:space-y-6">
                      {course.chapters.map((chapter) => (
                        <div key={chapter.id}>
                          <h3 className="text-sm font-semibold text-[#172422]">
                            {chapter.title}
                          </h3>

                          <div className="mt-2.5 space-y-3.5 sm:mt-3 sm:space-y-4">
                            {chapter.lessons.map((lesson) => (
                              <div
                                key={lesson.id}
                                className="border-t border-[#EBF0EE] pt-3"
                              >
                                <p className="text-xs font-semibold text-[#3A5A56]">
                                  {lesson.title}
                                </p>

                                {lesson.summary ? (
                                  <div className="mt-2 rounded-lg border border-[#E6EEEC] bg-[#F8FAF9] px-3 py-2.5 text-xs leading-relaxed text-[#3A5A56]">
                                    <p className="flex items-start gap-2">
                                      <BookOpenText
                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B5D56]"
                                        aria-hidden="true"
                                      />
                                      <span>{lesson.summary}</span>
                                    </p>
                                  </div>
                                ) : null}

                                <div className="mt-2 divide-y divide-[#EBF0EE]">
                                  {lesson.topics.map((topic) => {
                                    const stats = topicStatsMap.get(topic.id);
                                    return (
                                      <div
                                        key={topic.id}
                                        className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <Link
                                            to={`/topic/${topic.id}`}
                                            className="group block min-h-[44px] py-0.5"
                                          >
                                            <span className="block break-words text-[15px] font-semibold leading-snug text-[#172422] group-hover:text-[#0B5D56] sm:text-base">
                                              {topic.title}
                                            </span>
                                            <span className="mt-1 block text-sm leading-relaxed text-[#5A6B68]">
                                              {topic.description}
                                            </span>
                                          </Link>
                                          {stats ? (
                                            <>
                                              <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#5A6B68] tabular-nums">
                                                <span>
                                                  {stats.questionCounts.total} câu (
                                                  {stats.questionCounts.easy} Dễ /{' '}
                                                  {stats.questionCounts.medium} TB /{' '}
                                                  {stats.questionCounts.hard} Khó)
                                                </span>
                                                <span aria-hidden="true">·</span>
                                                <span className="inline-flex items-center gap-1">
                                                  <Clock
                                                    className="h-3 w-3 shrink-0"
                                                    aria-hidden="true"
                                                  />
                                                  ~{topic.estimatedMinutes} phút
                                                </span>
                                                <span aria-hidden="true">·</span>
                                                <span
                                                  className={
                                                    stats.isStudied
                                                      ? 'font-medium text-[#0B5D56]'
                                                      : ''
                                                  }
                                                >
                                                  {stats.isStudied
                                                    ? `Đã học (${stats.completedAttemptsCount} lần)`
                                                    : 'Chưa học'}
                                                </span>
                                                {stats.bestScorePercent !== null ? (
                                                  <>
                                                    <span aria-hidden="true">·</span>
                                                    <span className="font-medium text-[#172422]">
                                                      Cao nhất {stats.bestScorePercent}%
                                                    </span>
                                                  </>
                                                ) : null}
                                              </p>
                                              {stats.bestScorePercent !== null ? (
                                                <div className="mt-2 max-w-[180px]">
                                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EBF0EE]">
                                                    <div
                                                      className={`h-full rounded-full ${
                                                        stats.bestScorePercent >= 70
                                                          ? 'bg-[#0B5D56]'
                                                          : 'bg-[#B45309]'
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

                                        <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
                                          {stats?.inProgressAttemptId ? (
                                            <>
                                              <Link
                                                to={`/attempt/${stats.inProgressAttemptId}`}
                                                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#084741] active:bg-[#073B36] whitespace-nowrap sm:flex-initial"
                                              >
                                                <PlayCircle
                                                  className="h-4 w-4 shrink-0"
                                                  aria-hidden="true"
                                                />
                                                <span>Tiếp tục làm bài</span>
                                              </Link>
                                              <Link
                                                to={`/topic/${topic.id}`}
                                                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#DFE6E3] bg-white px-3.5 py-2 text-sm font-medium text-[#172422] transition-colors hover:bg-[#F6F8F7] whitespace-nowrap"
                                              >
                                                Ôn tập
                                              </Link>
                                            </>
                                          ) : (
                                            <Link
                                              to={`/topic/${topic.id}`}
                                              className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#084741] active:bg-[#073B36] whitespace-nowrap sm:w-auto"
                                            >
                                              <span>Vào ôn tập</span>
                                              <ArrowRight
                                                className="h-4 w-4 shrink-0"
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
