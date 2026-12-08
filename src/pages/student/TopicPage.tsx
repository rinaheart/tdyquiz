import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  Lock,
  Play,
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
  resolveFeasibleQuizConfig,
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
  const [hasCustomRatios, setHasCustomRatios] = useState(false);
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
          const feasible = resolveFeasibleQuizConfig({
            availableCounts: found.questionCounts,
            preferredQuestionCount:
              found.defaultQuestionCount ?? DEFAULT_QUIZ_CONFIG.questionCount,
            preferredRatios: {
              easy:
                found.defaultRatios?.easy ?? DEFAULT_QUIZ_CONFIG.ratios.easy,
              medium:
                found.defaultRatios?.medium ??
                DEFAULT_QUIZ_CONFIG.ratios.medium,
              hard:
                found.defaultRatios?.hard ?? DEFAULT_QUIZ_CONFIG.ratios.hard,
            },
          });
          setQuestionCount(feasible.questionCount);
          setRatios(feasible.ratios);
          setHasCustomRatios(false);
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

  const autoFeasibleConfig = useMemo(() => {
    if (!topic) return null;
    return resolveFeasibleQuizConfig({
      availableCounts: topic.questionCounts,
      preferredQuestionCount:
        topic.defaultQuestionCount ?? DEFAULT_QUIZ_CONFIG.questionCount,
      preferredRatios: {
        easy: topic.defaultRatios?.easy ?? DEFAULT_QUIZ_CONFIG.ratios.easy,
        medium:
          topic.defaultRatios?.medium ?? DEFAULT_QUIZ_CONFIG.ratios.medium,
        hard: topic.defaultRatios?.hard ?? DEFAULT_QUIZ_CONFIG.ratios.hard,
      },
    });
  }, [topic]);

  const handleSelectQuestionCount = (targetCount: number) => {
    const safeCount = Math.max(1, Math.min(100, Math.round(targetCount) || 1));
    if (!topic) {
      setQuestionCount(safeCount);
      return;
    }

    // If the student picks a feasible total count (<= bank total) and hasn't
    // manually locked custom ratios, automatically balance ratios to fit the bank.
    // If the student picks a count > bank total (unfeasible), keep it as-is so
    // the shortage warning is displayed.
    if (safeCount <= topic.questionCounts.total && !hasCustomRatios) {
      const feasibleForCount = resolveFeasibleQuizConfig({
        availableCounts: topic.questionCounts,
        preferredQuestionCount: safeCount,
        preferredRatios: {
          easy: topic.defaultRatios?.easy ?? DEFAULT_QUIZ_CONFIG.ratios.easy,
          medium:
            topic.defaultRatios?.medium ?? DEFAULT_QUIZ_CONFIG.ratios.medium,
          hard: topic.defaultRatios?.hard ?? DEFAULT_QUIZ_CONFIG.ratios.hard,
        },
      });
      setQuestionCount(feasibleForCount.questionCount);
      setRatios(feasibleForCount.ratios);
    } else {
      setQuestionCount(safeCount);
      if (!hasCustomRatios) {
        setRatios({
          easy: topic.defaultRatios?.easy ?? DEFAULT_QUIZ_CONFIG.ratios.easy,
          medium:
            topic.defaultRatios?.medium ?? DEFAULT_QUIZ_CONFIG.ratios.medium,
          hard: topic.defaultRatios?.hard ?? DEFAULT_QUIZ_CONFIG.ratios.hard,
        });
      }
    }
  };

  const handleApplyFeasibleConfig = () => {
    if (!autoFeasibleConfig) return;
    setQuestionCount(autoFeasibleConfig.questionCount);
    setRatios(autoFeasibleConfig.ratios);
    setHasCustomRatios(false);
  };

  const handleRatioChange = (difficulty: Difficulty, raw: string) => {
    const parsed = Number(raw);
    const safe = Number.isFinite(parsed)
      ? Math.max(0, Math.min(100, Math.round(parsed)))
      : 0;
    setHasCustomRatios(true);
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
    !topic?.isLocked &&
    !configError &&
    shortages.length === 0 &&
    allocation !== null;

  const questionPresets = useMemo(() => {
    if (!topic) return [];
    const total = topic.questionCounts.total;
    const baseSet = new Set<number>([5, 10, 15, 20]);
    if (total > 0 && total <= 50) {
      baseSet.add(total);
    }
    return Array.from(baseSet).sort((a, b) => a - b);
  }, [topic]);

  const latestAttempt = topicAttempts[0] ?? null;

  return (
    <AppShell
      hideMobileNav
      pageTitle={topic?.title ?? 'Cấu hình luyện tập'}
      mobileBackTo="/catalog"
      mobileBackLabel="Quay lại danh mục khóa học"
    >
      <div className="space-y-5 sm:space-y-6">
        <div className="hidden items-center justify-between gap-4 lg:flex">
          <Link
            to="/catalog"
            className="inline-flex min-h-[40px] items-center gap-2.5 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#BEC9C6]/60 bg-white text-[#191C1C] transition-colors hover:bg-[#F2F4F2]">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Quay lại danh mục khóa học</span>
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Đang tải thông tin chủ đề..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : topic ? (
          <>
            {/* Topic Summary Card */}
            <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 shadow-xs sm:p-6">
              <p className="text-xs font-semibold leading-relaxed text-[#00443E]">
                <span>{topic.courseTitle}</span>
                <span aria-hidden="true"> / </span>
                <span>{topic.chapterTitle}</span>
                <span aria-hidden="true"> / </span>
                <span>{topic.lessonTitle}</span>
              </p>
              <h1 className="mt-2 font-display text-2xl font-bold leading-snug tracking-[-0.02em] text-[#191C1C] sm:text-[28px]">
                {topic.title}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#3F4947] sm:text-[15px]">
                {topic.description}
              </p>

              {topic.isLocked ? (
                <div
                  className="mt-4 flex items-start gap-3 rounded-xl border border-[#A30E0E]/30 bg-[#FFDAD6]/45 p-4 text-sm text-[#93000A]"
                  role="alert"
                  data-testid="topic-locked-alert"
                >
                  <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#A30E0E]" />
                  <div>
                    <p className="font-bold">
                      Bài học này hiện chưa được mở quyền truy cập
                    </p>
                    <p className="mt-1 text-xs">
                      {topic.lockReason ??
                        'Vui lòng liên hệ giảng viên phụ trách học phần hoặc Lớp học phần để được mở khóa bài học này.'}
                    </p>
                  </div>
                </div>
              ) : null}

              <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#3F4947] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#00443E]" aria-hidden="true" />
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
                    <span className="font-semibold text-[#00443E]">
                      Điểm cao nhất {topic.bestScorePercent}%
                    </span>
                  </>
                ) : null}
              </p>

              {/* Lesson Study Summary (Learning Material) */}
              {lessonSummary ? (
                <div className="mt-5 rounded-lg border border-[#00443E]/20 bg-[#CAE5E0]/35 p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.04em] text-[#00443E]">
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Tóm tắt bài học &amp; Trọng tâm ôn tập</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-[#191C1C]">
                    {lessonSummary}
                  </p>
                </div>
              ) : null}

              {/* Question bank overview — compact 4-column recessed tiles */}
              <div className="mt-5 grid grid-cols-4 gap-2 border-t border-[#ECEEED] pt-4 sm:gap-3 sm:pt-5">
                <div className="rounded-lg bg-[#F2F4F2] p-2.5 text-center sm:p-3">
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    <span className="sm:hidden">Tổng</span>
                    <span className="hidden sm:inline">Tổng câu hỏi</span>
                  </p>
                  <p className="mt-1 font-display text-lg font-bold tabular-nums text-[#191C1C]">
                    {topic.questionCounts.total}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F2F4F2] p-2.5 text-center sm:p-3">
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    Dễ
                  </p>
                  <p className="mt-1 font-display text-lg font-bold tabular-nums text-[#191C1C]">
                    {topic.questionCounts.easy}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F2F4F2] p-2.5 text-center sm:p-3">
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    <span className="sm:hidden">TB</span>
                    <span className="hidden sm:inline">Trung bình</span>
                  </p>
                  <p className="mt-1 font-display text-lg font-bold tabular-nums text-[#191C1C]">
                    {topic.questionCounts.medium}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F2F4F2] p-2.5 text-center sm:p-3">
                  <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                    Khó
                  </p>
                  <p className="mt-1 font-display text-lg font-bold tabular-nums text-[#191C1C]">
                    {topic.questionCounts.hard}
                  </p>
                </div>
              </div>
            </section>

            {/* Resume in-progress attempt banner if one exists */}
            {topic.inProgressAttemptId ? (
              <section className="flex flex-col gap-4 rounded-xl border border-[#00443E]/25 bg-[#CAE5E0]/45 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold text-[#00443E]">
                    Bạn có bài luyện tập đang làm dở ở chủ đề này
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[#3F4947] sm:text-sm">
                    Tiếp tục sẽ khôi phục nguyên vẹn danh sách câu hỏi, thứ tự
                    đáp án và các lựa chọn đã lưu.
                  </p>
                </div>
                <Link
                  to={`/attempt/${topic.inProgressAttemptId}`}
                  className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] whitespace-nowrap sm:w-auto"
                >
                  <Play className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                  <span>Tiếp tục bài đang làm</span>
                </Link>
              </section>
            ) : null}

            {/* Practice Quiz Configuration Card */}
            <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 shadow-xs sm:p-6">
              <div className="flex items-start justify-between gap-2.5 border-b border-[#ECEEED] pb-4">
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold leading-snug tracking-tight text-[#191C1C] text-balance sm:text-lg">
                    Cấu hình bài luyện tập
                  </h2>
                  <p className="mt-1 text-xs leading-snug text-[#3F4947] text-pretty tabular-nums">
                    {autoFeasibleConfig?.isAdjusted && shortages.length === 0 ? (
                      <>
                        Tự động tối ưu{' '}
                        <strong className="font-semibold text-[#00443E]">
                          {questionCount} câu
                        </strong>{' '}
                        ({ratios.easy}% Dễ · {ratios.medium}% TB ·{' '}
                        {ratios.hard}% Khó) · Đạt từ{' '}
                        {topic.defaultPassThresholdPercent ??
                          DEFAULT_QUIZ_CONFIG.passThresholdPercent}
                        %
                      </>
                    ) : (
                      <>
                        {questionCount} câu · 4 lựa chọn · Đạt từ{' '}
                        {topic.defaultPassThresholdPercent ??
                          DEFAULT_QUIZ_CONFIG.passThresholdPercent}
                        %
                      </>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowConfigEditor((v) => !v)}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[#BEC9C6]/85 bg-[#F8FAF8] px-3 py-1.5 text-xs font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#F2F4F2] whitespace-nowrap sm:bg-white sm:px-3.5"
                >
                  <SlidersHorizontal
                    className="h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="sm:hidden">
                    {showConfigEditor ? 'Ẩn' : 'Tùy chỉnh'}
                  </span>
                  <span className="hidden sm:inline">
                    {showConfigEditor ? 'Ẩn tùy chỉnh' : 'Tùy chỉnh tỷ lệ'}
                  </span>
                </button>
              </div>

              {/* Quick Question Count Presets */}
              {questionPresets.length > 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#3F4947]">
                    Chọn nhanh số câu:
                  </span>
                  {questionPresets.map((preset) => {
                    const isSelected = questionCount === preset;
                    const isMaxBank = preset === topic.questionCounts.total;
                    const exceedsBank = preset > topic.questionCounts.total;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleSelectQuestionCount(preset)}
                        className={`min-h-[36px] rounded-md px-3.5 text-xs font-semibold tabular-nums transition-colors duration-100 ${isSelected
                            ? exceedsBank
                              ? 'bg-[#A30E0E] text-white'
                              : 'bg-[#00443E] text-white'
                            : exceedsBank
                              ? 'border border-[#BEC9C6]/75 bg-[#F8FAF8] text-[#3F4947] hover:border-[#A30E0E]/40 hover:text-[#93000A]'
                              : 'border border-[#BEC9C6]/85 bg-white text-[#191C1C] hover:bg-[#F2F4F2]'
                          }`}
                      >
                        {preset} câu{isMaxBank ? ' (Tối đa)' : ''}
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {showConfigEditor ? (
                <div className="mt-4 space-y-4 rounded-md border border-[#BEC9C6]/70 bg-[#F8FAF8] p-4 sm:p-5">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
                    <div>
                      <label
                        htmlFor="cfg-total"
                        className="block text-xs font-semibold text-[#191C1C]"
                      >
                        Số câu hỏi
                      </label>
                      <input
                        id="cfg-total"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={Math.max(50, topic.questionCounts.total)}
                        value={questionCount}
                        onChange={(e) =>
                          handleSelectQuestionCount(Number(e.target.value) || 1)
                        }
                        className="mt-1.5 min-h-[42px] w-full rounded-md border border-[#BEC9C6]/85 bg-white px-3 font-mono text-base font-semibold tabular-nums text-[#191C1C] sm:text-sm"
                      />
                    </div>
                    {DIFFICULTY_ORDER.map((diff) => (
                      <div key={diff}>
                        <label
                          htmlFor={`cfg-ratio-${diff}`}
                          className="block text-xs font-semibold text-[#191C1C]"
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
                          className="mt-1.5 min-h-[42px] w-full rounded-md border border-[#BEC9C6]/85 bg-white px-3 font-mono text-base font-semibold tabular-nums text-[#191C1C] sm:text-sm"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <span
                      className={
                        ratioSum === 100
                          ? 'font-semibold text-[#00443E]'
                          : 'font-semibold text-[#A30E0E]'
                      }
                    >
                      Tổng tỷ lệ hiện tại: {ratioSum}% (yêu cầu 100%)
                    </span>
                    <button
                      type="button"
                      onClick={handleApplyFeasibleConfig}
                      className="inline-flex min-h-[40px] items-center px-1 font-semibold text-[#00443E] hover:underline"
                    >
                      Tự động cân đối theo ngân hàng đề
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Planned distribution summary — 3-column Stitch recessed tiles */}
              {allocation ? (
                <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3.5">
                  {DIFFICULTY_ORDER.map((diff) => {
                    const required = allocation[diff];
                    const available = topic.questionCounts[diff];
                    const lacking = available < required;
                    return (
                      <div
                        key={diff}
                        className={`rounded-md p-3.5 sm:p-4 ${lacking
                            ? 'border border-[#A30E0E]/30 bg-[#FFDAD6]/45'
                            : 'border border-[#BEC9C6]/55 bg-[#F8FAF8]'
                          }`}
                      >
                        <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">
                          <span className="sm:hidden">
                            {diff === 'medium' ? 'TB' : DIFFICULTY_LABELS[diff]}{' '}
                            ({ratios[diff]}%)
                          </span>
                          <span className="hidden sm:inline">
                            {DIFFICULTY_LABELS[diff]} ({ratios[diff]}%)
                          </span>
                        </p>
                        <p className="mt-1.5 font-mono text-base font-bold tabular-nums text-[#191C1C] sm:text-lg">
                          {required}
                          <span className="hidden font-sans text-xs font-medium text-[#3F4947] sm:inline">
                            {' '}
                            câu
                          </span>{' '}
                          <span className="text-xs font-normal text-[#3F4947]">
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
                  className="mt-4 rounded-md border border-[#A30E0E]/25 bg-[#FFDAD6]/45 p-3.5 text-sm text-[#93000A]"
                  role="alert"
                >
                  {configError}
                </div>
              ) : null}

              {/* Explicit shortage warning when the student selects an unfeasible configuration */}
              {shortages.length > 0 ? (
                <div
                  className="mt-4 rounded-md border border-[#A30E0E]/30 bg-[#FFDAD6]/45 p-4"
                  role="alert"
                  data-testid="shortage-warning"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#A30E0E]" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold text-[#93000A]">
                        Không đủ câu hỏi để sinh đề theo cấu hình hiện tại
                      </h3>
                      <p className="mt-1 text-xs text-[#93000A]/90">
                        Phương án bạn đang chọn vượt quá số câu hỏi hiện có trong
                        ngân hàng của chủ đề này:
                      </p>
                      <ul className="mt-2.5 space-y-1 text-xs font-semibold text-[#93000A] tabular-nums">
                        {shortages.map((s) => (
                          <li key={s.difficulty}>
                            • Nhóm {DIFFICULTY_LABELS[s.difficulty]}: cần{' '}
                            {s.required} câu, hiện có {s.available} câu (thiếu{' '}
                            {s.required - s.available} câu)
                          </li>
                        ))}
                      </ul>
                      {autoFeasibleConfig &&
                        autoFeasibleConfig.totalAvailable > 0 ? (
                        <button
                          type="button"
                          onClick={handleApplyFeasibleConfig}
                          className="mt-3 inline-flex min-h-[40px] items-center justify-center rounded-md bg-[#00443E] px-4 py-1.5 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
                        >
                          Chuyển về phương án khả thi ({autoFeasibleConfig.questionCount} câu)
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : null}

              {startError ? (
                <div
                  className="mt-4 rounded-md border border-[#A30E0E]/25 bg-[#FFDAD6]/45 p-3.5 text-sm text-[#93000A]"
                  role="alert"
                >
                  {startError}
                </div>
              ) : null}

              {/* Desktop inline Start button (mobile uses fixed thumb-zone CTA below) */}
              <div className="mt-6 hidden flex-wrap items-center gap-3 lg:flex">
                <button
                  type="button"
                  disabled={!canStartNew}
                  onClick={() =>
                    void handleStartPractice(Boolean(topic.inProgressAttemptId))
                  }
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#00443E] px-6 py-2.5 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Play className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                  <span>
                    {starting
                      ? 'Đang tạo đề…'
                      : topic.inProgressAttemptId
                        ? `Tạo bài mới (${questionCount} câu)`
                        : `Bắt đầu làm bài (${questionCount} câu)`}
                  </span>
                </button>
              </div>
            </section>

            {/* Recent Attempts for this Topic */}
            {topicAttempts.length > 0 ? (
              <section
                aria-labelledby="topic-history-heading"
                className="rounded-xl border border-[#BEC9C6]/70 bg-white p-5 sm:p-6"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#ECEEED] pb-3">
                  <h2
                    id="topic-history-heading"
                    className="flex items-center gap-2 text-base font-bold text-[#191C1C]"
                  >
                    <FileCheck2
                      className="h-4 w-4 shrink-0 text-[#00443E]"
                      aria-hidden="true"
                    />
                    <span>Lần làm bài gần nhất</span>
                  </h2>
                  {latestAttempt ? (
                    <Link
                      to={`/result/${latestAttempt.attemptId}`}
                      className="inline-flex min-h-[40px] items-center px-1 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                    >
                      Xem đáp án mới nhất
                    </Link>
                  ) : null}
                </div>
                <div className="divide-y divide-[#ECEEED]">
                  {topicAttempts.map((row) => (
                    <Link
                      key={row.attemptId}
                      to={`/result/${row.attemptId}`}
                      className="-mx-2 flex min-h-[60px] items-center justify-between gap-3 rounded-md px-2.5 py-3 transition-colors duration-100 hover:bg-[#F2F4F2]"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[#3F4947] tabular-nums">
                          {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-[#191C1C] tabular-nums">
                          Đúng {row.correctCount ?? 0}/{row.totalQuestions} câu ·{' '}
                          <span
                            className={
                              row.passed
                                ? 'text-[#00443E]'
                                : 'text-[#A30E0E]'
                            }
                          >
                            {row.scorePercent}% ({row.passed ? 'Đạt' : 'Chưa đạt'})
                          </span>
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-[#00443E] whitespace-nowrap">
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
                className="grid grid-cols-2 gap-3"
              >
                {prevTopic ? (
                  <Link
                    to={`/topic/${prevTopic.id}`}
                    className="flex min-h-[64px] min-w-0 items-center gap-2.5 rounded-lg border border-[#BEC9C6]/75 bg-white p-3.5 text-left transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F2F4F2]/60"
                  >
                    <ChevronLeft
                      className="h-4 w-4 shrink-0 text-[#00443E]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#3F4947]">
                        Chủ đề trước
                      </p>
                      <p className="truncate text-xs font-bold text-[#191C1C]">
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
                    className="flex min-h-[64px] min-w-0 items-center justify-end gap-2.5 rounded-lg border border-[#BEC9C6]/75 bg-white p-3.5 text-right transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F2F4F2]/60"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#3F4947]">
                        Chủ đề tiếp
                      </p>
                      <p className="truncate text-xs font-bold text-[#191C1C]">
                        {nextTopic.title}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[#00443E]"
                      aria-hidden="true"
                    />
                  </Link>
                ) : (
                  <div />
                )}
              </nav>
            ) : null}

            {/* Sticky Mobile Thumb-Zone Start CTA */}
            <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#BEC9C6]/70 bg-white/95 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
              <div className="mx-auto flex max-w-xl items-center gap-2.5">
                {topic.inProgressAttemptId ? (
                  <>
                    <button
                      type="button"
                      disabled={!canStartNew}
                      onClick={() => void handleStartPractice(true)}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-md border border-[#BEC9C6]/85 bg-white px-4 text-xs font-semibold text-[#191C1C] active:bg-[#F2F4F2] disabled:opacity-50 whitespace-nowrap"
                    >
                      {starting ? 'Đang tạo...' : `Đề mới (${questionCount})`}
                    </button>
                    <Link
                      to={`/attempt/${topic.inProgressAttemptId}`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 text-sm font-semibold text-white active:bg-[#0B5D56] whitespace-nowrap"
                    >
                      <Play className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                      <span>Tiếp tục bài đang làm</span>
                    </Link>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!canStartNew}
                    onClick={() => void handleStartPractice(false)}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-6 text-[15px] font-semibold text-white shadow-xs active:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    <Play className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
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
