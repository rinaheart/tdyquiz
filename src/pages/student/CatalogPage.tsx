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
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <div>
          <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] text-[#191C1C] sm:text-[32px]">
            Danh mục khóa học
          </h1>
          <p className="mt-1.5 text-sm text-[#3F4947]">
            Đọc tóm tắt bài học và chọn chủ đề luyện tập theo từng học phần.
          </p>
        </div>

        {/* Search & Filters */}
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Segmented course selector */}
            <div className="relative min-w-0 sm:max-w-full">
              <div
                className="no-scrollbar flex w-full max-w-full snap-x items-center gap-1 overflow-x-auto rounded-[16px] bg-[#F2F4F2] p-1 pr-6 sm:w-auto sm:pr-1"
                role="group"
                aria-label="Lọc theo khóa học"
              >
                <button
                  type="button"
                  onClick={() => setSelectedCourseId('all')}
                  className={`min-h-[42px] shrink-0 snap-start rounded-[12px] px-4 py-2 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                    selectedCourseId === 'all'
                      ? 'bg-white text-[#00443E] shadow-xs'
                      : 'text-[#3F4947] hover:text-[#191C1C]'
                  }`}
                >
                  Tất cả
                </button>
                {courses.map((course) => (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => setSelectedCourseId(course.id)}
                    className={`min-h-[42px] shrink-0 snap-start rounded-[12px] px-4 py-2 font-mono text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                      selectedCourseId === course.id
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    {course.code}
                  </button>
                ))}
              </div>
              <div
                className="pointer-events-none absolute inset-y-0 right-0 w-7 rounded-r-[16px] bg-gradient-to-l from-[#F2F4F2] to-transparent sm:hidden"
                aria-hidden="true"
              />
            </div>

            {/* Rounded-full Search Input */}
            <div className="relative w-full sm:w-80">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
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
                className={`min-h-[48px] w-full rounded-full border border-[#BEC9C6]/80 bg-white pl-10 text-base text-[#191C1C] placeholder:text-[#3F4947]/70 focus:border-[#00443E] focus:outline-none sm:text-sm ${
                  searchQuery ? 'pr-11' : 'pr-4'
                }`}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Study status quick filter pills */}
          <div
            className="flex flex-wrap items-center gap-2"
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
                className={`min-h-[42px] rounded-full px-4 py-2 text-xs font-semibold transition-colors duration-100 whitespace-nowrap ${
                  statusFilter === value
                    ? 'bg-[#00443E] text-white shadow-xs'
                    : 'border border-[#BEC9C6]/80 bg-white text-[#3F4947] hover:border-[#00443E]/40 hover:text-[#191C1C]'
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
                className="min-h-[46px] rounded-full border border-[#BEC9C6]/80 bg-white px-5 py-2 text-sm font-semibold text-[#00443E] hover:bg-[#F2F4F2]"
              >
                Xóa bộ lọc
              </button>
            }
          />
        ) : (
          <div className="space-y-5 sm:space-y-6">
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
                  className="rounded-[28px] border border-[#BEC9C6]/65 bg-white p-5 shadow-xs sm:p-6"
                >
                  <button
                    type="button"
                    onClick={() => toggleCourseCollapsed(course.id)}
                    aria-expanded={!isCollapsed}
                    className={`flex min-h-[48px] w-full items-start justify-between gap-3 text-left ${
                      isCollapsed ? '' : 'border-b border-[#ECEEED] pb-5'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#3F4947]">
                        <span className="font-mono font-semibold text-[#00443E]">
                          {course.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>GV: {course.instructorName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          Đã học {studiedCount}/{topicCount} chủ đề
                        </span>
                      </p>
                      <h2 className="mt-1.5 text-lg font-bold leading-snug tracking-tight text-[#191C1C] sm:text-xl">
                        {course.title}
                      </h2>
                      <p className="mt-1 text-sm leading-relaxed text-[#3F4947]">
                        {course.description}
                      </p>
                      <div className="mt-3.5 flex max-w-sm items-center gap-3">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#ECEEED]">
                          <div
                            className="h-full rounded-full bg-[#00443E] transition-all duration-300"
                            style={{ width: `${courseProgressPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#00443E]">
                          {courseProgressPercent}%
                        </span>
                      </div>
                    </div>
                    <span
                      className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F2F4F2] text-[#3F4947]"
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
                                  <div className="mt-2.5 rounded-[16px] bg-[#F2F4F2] px-4 py-3 text-xs leading-relaxed text-[#3F4947]">
                                    <p className="flex items-start gap-2.5">
                                      <BookOpenText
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
                                    return (
                                      <div
                                        key={topic.id}
                                        className="group flex flex-col gap-3 rounded-[20px] border border-[#BEC9C6]/55 bg-[#F8FAF8]/65 p-4 transition-colors duration-100 hover:border-[#00443E]/40 hover:bg-white sm:flex-row sm:items-center sm:justify-between"
                                      >
                                        <Link
                                          to={`/topic/${topic.id}`}
                                          className="min-w-0 flex-1"
                                        >
                                          <span className="block break-words text-[15px] font-bold leading-snug text-[#191C1C] group-hover:text-[#00443E] sm:text-base">
                                            {topic.title}
                                          </span>
                                          <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-[#3F4947] sm:text-sm">
                                            {topic.description}
                                          </span>
                                          {stats ? (
                                            <>
                                              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#3F4947] tabular-nums">
                                                <span className="font-semibold text-[#191C1C]">
                                                  {stats.questionCounts.total} câu
                                                </span>
                                                <span>
                                                  ({stats.questionCounts.easy} Dễ ·{' '}
                                                  {stats.questionCounts.medium} TB ·{' '}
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
                                                      ? 'font-semibold text-[#00443E]'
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
                                                    <span className="font-semibold text-[#00443E]">
                                                      Cao nhất {stats.bestScorePercent}%
                                                    </span>
                                                  </>
                                                ) : null}
                                              </p>
                                              {stats.bestScorePercent !== null ? (
                                                <div className="mt-2 max-w-[180px]">
                                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEED]">
                                                    <div
                                                      className={`h-full rounded-full ${
                                                        stats.bestScorePercent >= 70
                                                          ? 'bg-[#00443E]'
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
                                        </Link>

                                        <div className="flex shrink-0 items-center justify-end gap-2">
                                          {stats?.inProgressAttemptId ? (
                                            <>
                                              <Link
                                                to={`/attempt/${stats.inProgressAttemptId}`}
                                                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[#00443E] px-4 py-2 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:flex-initial"
                                              >
                                                <PlayCircle
                                                  className="h-4 w-4 shrink-0"
                                                  aria-hidden="true"
                                                />
                                                <span>Tiếp tục</span>
                                              </Link>
                                              <Link
                                                to={`/topic/${topic.id}`}
                                                aria-label={`Vào cấu hình chủ đề ${topic.title}`}
                                                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#BEC9C6]/80 bg-white text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2]"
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
                                              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00443E] text-white transition-colors duration-100 hover:bg-[#0B5D56]"
                                            >
                                              <ArrowRight
                                                className="h-4 w-4"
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
