import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  Play,
  PlayCircle,
  SlidersHorizontal,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AttemptHistoryRow,
  Course,
  Difficulty,
  StartAttemptConfigInput,
  TopicWithStats,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';
import {
  DEFAULT_QUIZ_CONFIG,
  DIFFICULTY_LABELS,
  DIFFICULTY_ORDER,
  allocateQuestionsByDifficulty,
} from '../../utils/quiz';

interface TopicNeighbor {
  id: string;
  title: string;
}

export function TopicPage() {
  const { topicId } = useParams<{ topicId: string }>();
  const { dataService } = useAppServices();
  const navigate = useNavigate();

  const [topic, setTopic] = useState<TopicWithStats | null>(null);
  const [catalog, setCatalog] = useState<Course[]>([]);
  const [topicAttempts, setTopicAttempts] = useState<AttemptHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [questionCount, setQuestionCount] = useState<number>(
    DEFAULT_QUIZ_CONFIG.questionCount,
  );
  const [ratios, setRatios] = useState<Record<Difficulty, number>>({
    ...DEFAULT_QUIZ_CONFIG.ratios,
  });
  const [showConfigEditor, setShowConfigEditor] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  useEffect(() => {
    if (!topicId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setStartError(null);

    Promise.all([
      dataService.getTopicById(topicId),
      dataService.listCatalog().catch(() => [] as Course[]),
      dataService.listMyAttempts().catch(() => [] as AttemptHistoryRow[]),
    ])
      .then(([found, courseList, attemptRows]) => {
        if (!active) return;
        if (!found) {
          setError('Không tìm thấy chủ đề này trong danh mục.');
        } else {
          setTopic(found);
          setCatalog(courseList);
          setTopicAttempts(
            attemptRows
              .filter(
                (row) => row.topicId === found.id && row.status === 'submitted',
              )
              .slice(0, 3),
          );
          setQuestionCount(
            found.defaultQuestionCount ?? DEFAULT_QUIZ_CONFIG.questionCount,
          );
          setRatios({
            easy:
              found.defaultRatios?.easy ?? DEFAULT_QUIZ_CONFIG.ratios.easy,
            medium:
              found.defaultRatios?.medium ?? DEFAULT_QUIZ_CONFIG.ratios.medium,
            hard:
              found.defaultRatios?.hard ?? DEFAULT_QUIZ_CONFIG.ratios.hard,
          });
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Không thể tải chủ đề.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [topicId, dataService]);

  const { lessonSummary, prevTopic, nextTopic } = useMemo(() => {
    if (!topic || catalog.length === 0) {
      return {
        lessonSummary: null as string | null,
        prevTopic: null as TopicNeighbor | null,
        nextTopic: null as TopicNeighbor | null,
      };
    }

    const course = catalog.find((c) => c.id === topic.courseId);
    if (!course) {
      return { lessonSummary: null, prevTopic: null, nextTopic: null };
    }

    let summaryText: string | null = null;
    const flatTopics: TopicNeighbor[] = [];

    for (const chapter of course.chapters) {
      for (const lesson of chapter.lessons) {
        for (const t of lesson.topics) {
          flatTopics.push({ id: t.id, title: t.title });
          if (t.id === topic.id && lesson.summary) {
            summaryText = lesson.summary;
          }
        }
      }
    }

    const currentIdx = flatTopics.findIndex((t) => t.id === topic.id);
    return {
      lessonSummary: summaryText,
      prevTopic: currentIdx > 0 ? flatTopics[currentIdx - 1] : null,
      nextTopic:
        currentIdx >= 0 && currentIdx < flatTopics.length - 1
          ? flatTopics[currentIdx + 1]
          : null,
    };
  }, [topic, catalog]);

  const ratioSum = ratios.easy + ratios.medium + ratios.hard;

  const { allocation, shortages, configError } = useMemo(() => {
    if (!topic) {
      return {
        allocation: null,
        shortages: [],
        configError: null as string | null,
      };
    }

    try {
      const alloc = allocateQuestionsByDifficulty(questionCount, ratios);
      const missing = DIFFICULTY_ORDER.map((difficulty) => ({
        difficulty,
        required: alloc[difficulty],
        available: topic.questionCounts[difficulty],
      })).filter((item) => item.available < item.required);

      return { allocation: alloc, shortages: missing, configError: null };
    } catch (err) {
      return {
        allocation: null,
        shortages: [],
        configError:
          err instanceof Error ? err.message : 'Cấu hình đề chưa hợp lệ.',
      };
    }
  }, [topic, questionCount, ratios]);

  const handleRatioChange = (difficulty: Difficulty, raw: string) => {
    const parsed = Number(raw);
    const safe = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, Math.round(parsed)))
      : 0;
    setRatios((prev) => ({
      ...prev,
      [difficulty]: safe,
    }));
  };

  const handleStartPractice = async (forceNew: boolean) => {
    if (!topic) return;
    setStartError(null);
    try {
      setStarting(true);
      const config: StartAttemptConfigInput = {
        questionCount,
        ratios,
      };
      const payload = await dataService.startAttempt({
        topicId: topic.id,
        config,
        forceNew,
      });
      navigate(`/attempt/${payload.attempt.id}`);
    } catch (err) {
      setStartError(
        err instanceof Error ? err.message : 'Không thể khởi tạo bài làm.',
      );
    } finally {
      setStarting(false);
    }
  };

  const canStartNew =
    !starting &&
    !configError &&
    shortages.length === 0 &&
    allocation !== null;

  const questionPresets = useMemo(() => {
    if (!topic) return [];
    const maxAvail = Math.max(questionCount, topic.questionCounts.total);
    return [5, 10, 15, 20].filter((n) => n <= maxAvail);
  }, [topic, questionCount]);

  const latestAttempt = topicAttempts[0] ?? null;

  return (
    <AppShell
      hideMobileNav
      pageTitle={topic?.title ?? 'Cấu hình luyện tập'}
      mobileBackTo="/catalog"
      mobileBackLabel="Quay lại danh mục khóa học"
    >
      <div className="space-y-4 sm:space-y-6">
        <Link
          to="/catalog"
          className="hidden min-h-[40px] items-center gap-1.5 text-sm font-medium text-[#5A6B68] hover:text-[#172422] lg:inline-flex"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại danh mục khóa học
        </Link>

        {loading ? (
          <LoadingState label="Đang tải thông tin chủ đề..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : topic ? (
          <>
            {/* Topic Header & Learning Overview */}
            <section className="rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-6">
              <p className="text-xs leading-relaxed text-[#5A6B68]">
                <span>{topic.courseTitle}</span>
                <span aria-hidden="true"> / </span>
                <span>{topic.chapterTitle}</span>
                <span aria-hidden="true"> / </span>
                <span>{topic.lessonTitle}</span>
              </p>
              <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#172422] sm:mt-2 sm:text-2xl">
                {topic.title}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5A6B68] sm:mt-2">
                {topic.description}
              </p>

              <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#5A6B68] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Ước lượng ~{topic.estimatedMinutes} phút
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {topic.isStudied
                    ? `Đã luyện tập ${topic.completedAttemptsCount} lần`
                    : 'Chưa làm bài lần nào'}
                </span>
                {topic.bestScorePercent !== null ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#0B5D56]">
                      Điểm cao nhất {topic.bestScorePercent}%
                    </span>
                  </>
                ) : null}
              </p>

              {/* Lesson Study Summary (Learning Material) */}
              {lessonSummary ? (
                <div className="mt-4 rounded-xl border border-[#D4E4E0] bg-[#F4F9F8] p-3.5 sm:p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0B5D56]">
                    <BookOpenText className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Tóm tắt bài học &amp; Trọng tâm ôn tập</span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#172422]">
                    {lessonSummary}
                  </p>
                </div>
              ) : null}

              {/* Question bank overview — compact 4-column strip on mobile & desktop */}
              <div className="mt-4 grid grid-cols-4 gap-2 border-t border-[#EBF0EE] pt-3.5 sm:mt-5 sm:gap-3 sm:pt-5">
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">Tổng</span>
                    <span className="hidden sm:inline">Tổng ngân hàng</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#172422] sm:mt-1 sm:text-lg">
                    {topic.questionCounts.total}
                    <span className="ml-0.5 hidden text-xs font-normal text-[#5A6B68] sm:inline">
                      câu
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">Dễ</span>
                    <span className="hidden sm:inline">Mức độ Dễ</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#172422] sm:mt-1 sm:text-lg">
                    {topic.questionCounts.easy}
                    <span className="ml-0.5 hidden text-xs font-normal text-[#5A6B68] sm:inline">
                      câu
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">TB</span>
                    <span className="hidden sm:inline">Mức độ Trung bình</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#172422] sm:mt-1 sm:text-lg">
                    {topic.questionCounts.medium}
                    <span className="ml-0.5 hidden text-xs font-normal text-[#5A6B68] sm:inline">
                      câu
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                    <span className="sm:hidden">Khó</span>
                    <span className="hidden sm:inline">Mức độ Khó</span>
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#172422] sm:mt-1 sm:text-lg">
                    {topic.questionCounts.hard}
                    <span className="ml-0.5 hidden text-xs font-normal text-[#5A6B68] sm:inline">
                      câu
                    </span>
                  </p>
                </div>
              </div>
            </section>

            {/* Resume in-progress attempt banner if one exists */}
            {topic.inProgressAttemptId ? (
              <section className="flex flex-col gap-3 rounded-xl border border-[#C6E4DC] bg-[#EBF5F3] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div>
                  <h2 className="text-sm font-semibold text-[#0B5D56] sm:text-base">
                    Bạn có bài luyện tập đang làm dở ở chủ đề này
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#3A5A56] sm:text-sm">
                    Tiếp tục sẽ khôi phục nguyên vẹn danh sách câu hỏi, thứ tự
                    đáp án và các lựa chọn đã lưu.
                  </p>
                </div>
                <Link
                  to={`/attempt/${topic.inProgressAttemptId}`}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#084741] active:bg-[#073B36] whitespace-nowrap sm:w-auto"
                >
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  Tiếp tục bài đang làm
                </Link>
              </section>
            ) : null}

            {/* Practice Quiz Configuration */}
            <section className="rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EBF0EE] pb-3.5 sm:pb-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-[#172422]">
                    Cấu hình bài luyện tập
                  </h2>
                  <p className="mt-0.5 text-xs text-[#5A6B68]">
                    Mặc định{' '}
                    {topic.defaultQuestionCount ??
                      DEFAULT_QUIZ_CONFIG.questionCount}{' '}
                    câu · 4 lựa chọn · Đạt từ{' '}
                    {topic.defaultPassThresholdPercent ??
                      DEFAULT_QUIZ_CONFIG.passThresholdPercent}
                    %
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfigEditor((v) => !v)}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#DFE6E3] bg-white px-3.5 py-2 text-xs font-medium text-[#172422] hover:bg-[#F6F8F7] active:bg-[#EBF0EE]"
                >
                  <SlidersHorizontal
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                  {showConfigEditor ? 'Ẩn tùy chỉnh' : 'Tùy chỉnh tỷ lệ'}
                </button>
              </div>

              {showConfigEditor ? (
                <div className="mt-4 rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-3.5 sm:p-4">
                  {questionPresets.length > 0 ? (
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-[#5A6B68]">
                        Chọn nhanh:
                      </span>
                      {questionPresets.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setQuestionCount(preset)}
                          className={`min-h-[44px] rounded-md border px-3.5 text-xs font-medium tabular-nums transition-colors ${
                            questionCount === preset
                              ? 'border-[#0B5D56] bg-[#0B5D56] text-white'
                              : 'border-[#DFE6E3] bg-white text-[#172422] hover:bg-[#EBF0EE]'
                          }`}
                        >
                          {preset} câu
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                    <div>
                      <label
                        htmlFor="cfg-total"
                        className="block text-xs font-medium text-[#172422]"
                      >
                        Số câu hỏi
                      </label>
                      <input
                        id="cfg-total"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={Math.max(30, topic.questionCounts.total)}
                        value={questionCount}
                        onChange={(e) => {
                          const maxCount = Math.max(
                            30,
                            topic.questionCounts.total,
                          );
                          setQuestionCount(
                            Math.max(
                              1,
                              Math.min(maxCount, Number(e.target.value) || 1),
                            ),
                          );
                        }}
                        className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 font-mono text-base tabular-nums text-[#172422] sm:text-sm"
                      />
                    </div>
                    {DIFFICULTY_ORDER.map((diff) => (
                      <div key={diff}>
                        <label
                          htmlFor={`cfg-ratio-${diff}`}
                          className="block text-xs font-medium text-[#172422]"
                        >
                          {DIFFICULTY_LABELS[diff]} (%)
                        </label>
                        <input
                          id={`cfg-ratio-${diff}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={100}
                          value={ratios[diff]}
                          onChange={(e) =>
                            handleRatioChange(diff, e.target.value)
                          }
                          className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 font-mono text-base tabular-nums text-[#172422] sm:text-sm"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className={
                        ratioSum === 100
                          ? 'font-medium text-[#0B5D56]'
                          : 'font-medium text-[#B91C1C]'
                      }
                    >
                      Tổng tỷ lệ hiện tại: {ratioSum}% (yêu cầu 100%)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setQuestionCount(
                          topic.defaultQuestionCount ??
                            DEFAULT_QUIZ_CONFIG.questionCount,
                        );
                        setRatios({
                          easy:
                            topic.defaultRatios?.easy ??
                            DEFAULT_QUIZ_CONFIG.ratios.easy,
                          medium:
                            topic.defaultRatios?.medium ??
                            DEFAULT_QUIZ_CONFIG.ratios.medium,
                          hard:
                            topic.defaultRatios?.hard ??
                            DEFAULT_QUIZ_CONFIG.ratios.hard,
                        });
                      }}
                      className="inline-flex min-h-[44px] items-center px-1 font-medium text-[#0B5D56] hover:underline"
                    >
                      Đặt lại mặc định
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Planned distribution summary — compact 3-column strip */}
              {allocation ? (
                <div className="mt-4 grid grid-cols-3 gap-2 sm:mt-5 sm:gap-3">
                  {DIFFICULTY_ORDER.map((diff) => {
                    const required = allocation[diff];
                    const available = topic.questionCounts[diff];
                    const lacking = available < required;
                    return (
                      <div
                        key={diff}
                        className={`rounded-lg border p-2.5 sm:p-3.5 ${
                          lacking
                            ? 'border-[#F5C6C6] bg-[#FEF2F2]'
                            : 'border-[#DFE6E3] bg-[#F6F8F7]'
                        }`}
                      >
                        <p className="text-[11px] text-[#5A6B68] sm:text-xs">
                          <span className="sm:hidden">
                            {diff === 'medium' ? 'TB' : DIFFICULTY_LABELS[diff]}{' '}
                            ({ratios[diff]}%)
                          </span>
                          <span className="hidden sm:inline">
                            {DIFFICULTY_LABELS[diff]} ({ratios[diff]}%)
                          </span>
                        </p>
                        <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#172422] sm:text-base">
                          {required}
                          <span className="hidden sm:inline"> câu</span>{' '}
                          <span className="text-xs font-normal text-[#5A6B68]">
                            / {available}
                          </span>
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {configError ? (
                <div
                  className="mt-4 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]"
                  role="alert"
                >
                  {configError}
                </div>
              ) : null}

              {/* Explicit shortage warning without silently changing ratios */}
              {shortages.length > 0 ? (
                <div
                  className="mt-4 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] p-4"
                  role="alert"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-[#7F1D1D]">
                        Không đủ câu hỏi để sinh đề theo cấu hình hiện tại
                      </h3>
                      <p className="mt-1 text-xs text-[#991B1B]">
                        Hệ thống không tự ý thay đổi tỷ lệ độ khó. Vui lòng điều
                        chỉnh cấu hình hoặc đợi giảng viên bổ sung câu hỏi:
                      </p>
                      <ul className="mt-2.5 space-y-1 text-xs font-medium text-[#7F1D1D] tabular-nums">
                        {shortages.map((s) => (
                          <li key={s.difficulty}>
                            • Nhóm {DIFFICULTY_LABELS[s.difficulty]}: cần{' '}
                            {s.required} câu, hiện có {s.available} câu (thiếu{' '}
                            {s.required - s.available} câu)
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ) : null}

              {startError ? (
                <div
                  className="mt-4 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] p-3.5 text-sm text-[#991B1B]"
                  role="alert"
                >
                  {startError}
                </div>
              ) : null}

              {/* Desktop inline Start button (mobile uses fixed thumb-zone CTA below) */}
              <div className="mt-5 hidden flex-wrap items-center gap-3 lg:flex">
                <button
                  type="button"
                  disabled={!canStartNew}
                  onClick={() =>
                    void handleStartPractice(Boolean(topic.inProgressAttemptId))
                  }
                  className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#084741] active:bg-[#073B36] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {starting
                      ? 'Đang tạo đề...'
                      : topic.inProgressAttemptId
                        ? `Tạo bài mới (${questionCount} câu)`
                        : `Bắt đầu làm bài (${questionCount} câu)`}
                  </span>
                </button>
              </div>
            </section>

            {/* Recent Attempts for this Topic — 1-tap Answer & Explanation Review */}
            {topicAttempts.length > 0 ? (
              <section
                aria-labelledby="topic-history-heading"
                className="rounded-xl border border-[#DFE6E3] bg-white p-4 sm:p-5"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#EBF0EE] pb-2.5">
                  <h2
                    id="topic-history-heading"
                    className="flex items-center gap-2 text-sm font-semibold text-[#172422] sm:text-base"
                  >
                    <FileCheck2
                      className="h-4 w-4 shrink-0 text-[#0B5D56]"
                      aria-hidden="true"
                    />
                    <span>Lần làm bài gần nhất</span>
                  </h2>
                  {latestAttempt ? (
                    <Link
                      to={`/result/${latestAttempt.attemptId}`}
                      className="inline-flex min-h-[44px] items-center px-1 text-xs font-semibold text-[#0B5D56] hover:underline whitespace-nowrap"
                    >
                      Xem đáp án mới nhất
                    </Link>
                  ) : null}
                </div>
                <div className="divide-y divide-[#EBF0EE]">
                  {topicAttempts.map((row) => (
                    <Link
                      key={row.attemptId}
                      to={`/result/${row.attemptId}`}
                      className="-mx-2 flex min-h-[56px] items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-[#F6F8F7] active:bg-[#EBF0EE]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[#5A6B68] tabular-nums">
                          {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                        </p>
                        <p className="mt-0.5 text-sm font-medium text-[#172422] tabular-nums">
                          Đúng {row.correctCount ?? 0}/{row.totalQuestions} câu ·{' '}
                          <span
                            className={
                              row.passed
                                ? 'font-semibold text-[#0B5D56]'
                                : 'font-semibold text-[#B91C1C]'
                            }
                          >
                            {row.scorePercent}% ({row.passed ? 'Đạt' : 'Chưa đạt'})
                          </span>
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-medium text-[#0B5D56] whitespace-nowrap">
                        <span>Xem giải thích</span>
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Previous / Next Topic Navigation within the same Course */}
            {prevTopic || nextTopic ? (
              <nav
                aria-label="Chuyển chủ đề trong khóa học"
                className="grid grid-cols-2 gap-2.5"
              >
                {prevTopic ? (
                  <Link
                    to={`/topic/${prevTopic.id}`}
                    className="flex min-h-[56px] min-w-0 items-center gap-2 rounded-xl border border-[#DFE6E3] bg-white p-3 text-left transition-colors hover:bg-[#F6F8F7] active:bg-[#EBF0EE]"
                  >
                    <ChevronLeft
                      className="h-4 w-4 shrink-0 text-[#5A6B68]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#5A6B68]">Chủ đề trước</p>
                      <p className="truncate text-xs font-semibold text-[#172422]">
                        {prevTopic.title}
                      </p>
                    </div>
                  </Link>
                ) : (
                  <div />
                )}

                {nextTopic ? (
                  <Link
                    to={`/topic/${nextTopic.id}`}
                    className="flex min-h-[56px] min-w-0 items-center justify-end gap-2 rounded-xl border border-[#DFE6E3] bg-white p-3 text-right transition-colors hover:bg-[#F6F8F7] active:bg-[#EBF0EE]"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#5A6B68]">Chủ đề tiếp</p>
                      <p className="truncate text-xs font-semibold text-[#172422]">
                        {nextTopic.title}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[#5A6B68]"
                      aria-hidden="true"
                    />
                  </Link>
                ) : (
                  <div />
                )}
              </nav>
            ) : null}

            {/* Sticky Mobile Thumb-Zone Start CTA */}
            <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#DFE6E3] bg-white/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden">
              <div className="mx-auto flex max-w-xl items-center gap-2">
                {topic.inProgressAttemptId ? (
                  <>
                    <button
                      type="button"
                      disabled={!canStartNew}
                      onClick={() => void handleStartPractice(true)}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg border border-[#DFE6E3] bg-white px-3.5 text-xs font-medium text-[#172422] active:bg-[#F6F8F7] disabled:opacity-50 whitespace-nowrap"
                    >
                      {starting ? 'Đang tạo...' : `Đề mới (${questionCount})`}
                    </button>
                    <Link
                      to={`/attempt/${topic.inProgressAttemptId}`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-4 text-sm font-semibold text-white active:bg-[#084741] whitespace-nowrap"
                    >
                      <PlayCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Tiếp tục bài đang làm</span>
                    </Link>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!canStartNew}
                    onClick={() => void handleStartPractice(false)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-4 text-sm font-semibold text-white active:bg-[#084741] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {starting
                        ? 'Đang tạo đề...'
                        : `Bắt đầu làm bài (${questionCount} câu)`}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
