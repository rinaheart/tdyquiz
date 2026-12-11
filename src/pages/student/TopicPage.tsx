import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  FileCheck2,
  Lock,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import { PracticeModeToggle } from '../../components/student/PracticeModeToggle';
import { clearAttemptPendingResponses } from '../../utils/autosaveQueue';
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
  const { user, dataService } = useAppServices();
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
  const [showSummary, setShowSummary] = useState(false);
  const [immediateFeedback, setImmediateFeedback] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [discardOpen, setDiscardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<string | null>(null);

  const loadTopic = useCallback(async () => {
    if (!topicId) return;
    setLoading(true);
    setError(null);
    setStartError(null);

    try {
      const [found, courseList, attemptRows] = await Promise.all([
        dataService.getTopicById(topicId),
        dataService.listCatalog().catch(() => [] as Course[]),
        dataService.listMyAttempts().catch(() => [] as AttemptHistoryRow[]),
      ]);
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
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tải chủ đề.',
      );
    } finally {
      setLoading(false);
    }
  }, [topicId, dataService]);

  useEffect(() => {
    void loadTopic();
  }, [loadTopic]);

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
        immediateFeedback,
      };
      const payload = await dataService.startAttempt({
        topicId: topic.id,
        config,
        immediateFeedback,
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

  const handleConfirmDiscard = async () => {
    if (!topic?.inProgressAttemptId || discarding) return;
    setDiscarding(true);
    setDiscardError(null);
    const targetAttemptId = topic.inProgressAttemptId;
    try {
      await dataService.discardPracticeAttempt(targetAttemptId);
      if (user?.id) {
        await clearAttemptPendingResponses(user.id, targetAttemptId);
      }
      setDiscardOpen(false);
      await loadTopic();
    } catch (err) {
      setDiscardError(
        err instanceof Error
          ? err.message
          : 'Không thể hủy lượt ôn tập đang làm dở.',
      );
    } finally {
      setDiscarding(false);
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
      compactMainPadding
      pageTitle={topic?.title ?? 'Ôn tập bài học'}
      mobileBackTo="/catalog?mode=practice"
      mobileBackLabel="Quay lại danh mục ôn tập"
    >
      <div className="space-y-4 sm:space-y-5">
        <div className="hidden items-center justify-between lg:flex">
          <Link
            to="/catalog?mode=practice"
            className="inline-flex min-h-[38px] items-center gap-1.5 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Quay lại danh sách ôn tập</span>
          </Link>
        </div>

        {loading ? (
          <LoadingState label="Đang tải thông tin chủ đề..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : topic ? (
          <>
            {/* Compact Topic Overview Card */}
            <section className="rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5">
              <p className="truncate text-xs font-semibold text-[#00443E]">
                {topic.courseTitle} · {topic.lessonTitle}
              </p>
              <h1 className="mt-1 font-display text-xl font-bold leading-snug tracking-tight text-[#191C1C] sm:text-2xl">
                {topic.lessonCode ? (
                  <span className="mr-2 rounded bg-[#CAE5E0] px-2 py-0.5 font-mono text-sm font-bold text-[#223C39]">
                    {topic.lessonCode}
                  </span>
                ) : null}
                {topic.title}
              </h1>

              {/* Compact 1-line metadata */}
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#3F4947] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock
                    className="h-3.5 w-3.5 shrink-0 text-[#00443E]"
                    aria-hidden="true"
                  />
                  ~{topic.estimatedMinutes} phút
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#191C1C]">
                  {topic.questionCounts.total} câu hỏi
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {topic.isStudied
                    ? `${topic.completedAttemptsCount} lượt ôn`
                    : 'Chưa học'}
                </span>
                {topic.bestScorePercent !== null ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-[#00443E]">
                      Cao nhất {topic.bestScorePercent}%
                    </span>
                  </>
                ) : null}
              </p>

              {topic.isLocked ? (
                <div
                  className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#A30E0E]/30 bg-[#FFDAD6]/45 p-3.5 text-xs text-[#93000A]"
                  role="alert"
                  data-testid="topic-locked-alert"
                >
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#A30E0E]" />
                  <div>
                    <p className="font-bold">
                      Bài học này hiện chưa được mở quyền truy cập
                    </p>
                    <p className="mt-0.5">
                      {topic.lockReason ??
                        'Vui lòng liên hệ giảng viên phụ trách để được mở khóa bài học này.'}
                    </p>
                  </div>
                </div>
              ) : null}

              {/* Collapsible Lesson Study Summary (keeps config & CTA above the fold on mobile) */}
              {lessonSummary ? (
                <div className="mt-3 border-t border-[#ECEEED] pt-3">
                  <button
                    type="button"
                    onClick={() => setShowSummary((v) => !v)}
                    aria-expanded={showSummary}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left text-xs font-semibold text-[#00443E]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <BookOpen
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      Tóm tắt trọng tâm bài học
                    </span>
                    {showSummary ? (
                      <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                  <p
                    className={`${
                      showSummary ? 'block' : 'hidden lg:block'
                    } mt-2 rounded-lg bg-[#F2F4F2] p-3 text-xs leading-relaxed text-[#191C1C] sm:text-sm`}
                  >
                    {lessonSummary}
                  </p>
                </div>
              ) : null}
            </section>

            {/* Compact Resume Banner if in-progress attempt exists */}
            {topic.inProgressAttemptId ? (
              <section className="flex flex-col gap-3 rounded-xl border border-[#00443E]/30 bg-[#CAE5E0]/45 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#00443E]">
                    Bạn có bài ôn tập đang làm dở
                  </h2>
                  <p className="mt-0.5 text-xs text-[#3F4947]">
                    Tiếp tục để khôi phục các câu trả lời đã lưu trước đó, hoặc
                    hủy lượt này để làm lại từ đầu.
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Link
                    to={`/attempt/${topic.inProgressAttemptId}`}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56] whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tiếp tục bài đang làm</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscardError(null);
                      setDiscardOpen(true);
                    }}
                    data-testid="topic-discard-practice-btn"
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/45 bg-white px-3.5 text-xs font-semibold text-[#A30E0E] transition-colors hover:bg-[#FFDAD6]/45 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Làm lại từ đầu</span>
                  </button>
                </div>
              </section>
            ) : null}

            <div
              className={
                topicAttempts.length > 0
                  ? 'grid grid-cols-1 gap-3.5 sm:gap-4 lg:grid-cols-12 lg:items-start lg:gap-5'
                  : undefined
              }
            >
              {/* Practice Quiz Configuration Card */}
              <section
                className={`rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5 ${
                  topicAttempts.length > 0 ? 'lg:col-span-7' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#ECEEED] pb-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-bold text-[#191C1C]">
                      Cấu hình ôn tập
                    </h2>
                    <p className="mt-0.5 text-xs text-[#3F4947] tabular-nums">
                      {questionCount} câu · Đạt ≥
                      {topic.defaultPassThresholdPercent ??
                        DEFAULT_QUIZ_CONFIG.passThresholdPercent}
                      %
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowConfigEditor((v) => !v)}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#BEC9C6]/80 bg-[#F8FAF8] px-3 text-xs font-semibold text-[#00443E] transition-colors hover:bg-[#F2F4F2] whitespace-nowrap"
                  >
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{showConfigEditor ? 'Ẩn tỷ lệ' : 'Tùy chỉnh'}</span>
                  </button>
                </div>

                {/* Quick Question Count Presets */}
                {questionPresets.length > 0 ? (
                  <div className="mt-3.5">
                    <p className="text-xs font-medium text-[#3F4947]">
                      Chọn số câu hỏi
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {questionPresets.map((preset) => {
                        const isSelected = questionCount === preset;
                        const isMaxBank = preset === topic.questionCounts.total;
                        const exceedsBank = preset > topic.questionCounts.total;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => handleSelectQuestionCount(preset)}
                            className={`min-h-[44px] rounded-lg px-3.5 text-xs font-semibold tabular-nums transition-colors duration-100 ${
                              isSelected
                                ? exceedsBank
                                  ? 'bg-[#A30E0E] text-white'
                                  : 'bg-[#00443E] text-white'
                                : exceedsBank
                                  ? 'border border-[#BEC9C6]/75 bg-[#F8FAF8] text-[#3F4947] hover:border-[#A30E0E]/40 hover:text-[#93000A]'
                                  : 'border border-[#BEC9C6]/80 bg-white text-[#191C1C] hover:bg-[#F2F4F2]'
                            }`}
                          >
                            {preset} câu{isMaxBank ? ' (Tối đa)' : ''}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Practice Answer Feedback Mode Toggle */}
                <div className="mt-4 border-t border-[#ECEEED] pt-3.5">
                  <PracticeModeToggle
                    immediateFeedback={immediateFeedback}
                    onChange={setImmediateFeedback}
                    disabled={starting || Boolean(topic.isLocked)}
                    testIdPrefix="topic-mode"
                  />
                </div>

                {showConfigEditor ? (
                  <div className="mt-3.5 space-y-3 rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3.5">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div>
                        <label
                          htmlFor="cfg-total"
                          className="block text-xs font-semibold text-[#191C1C]"
                        >
                          Số câu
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
                          className="mt-1 min-h-[44px] w-full rounded-md border border-[#BEC9C6]/85 bg-white px-2.5 font-mono text-sm font-semibold tabular-nums text-[#191C1C] focus-visible:outline-2 focus-visible:outline-[#00443E]"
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
                            className="mt-1 min-h-[44px] w-full rounded-md border border-[#BEC9C6]/85 bg-white px-2.5 font-mono text-sm font-semibold tabular-nums text-[#191C1C] focus-visible:outline-2 focus-visible:outline-[#00443E]"
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          ratioSum === 100
                            ? 'font-semibold text-[#00443E]'
                            : 'font-semibold text-[#A30E0E]'
                        }
                      >
                        Tổng tỷ lệ: {ratioSum}% (cần 100%)
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyFeasibleConfig}
                        className="inline-flex min-h-[44px] items-center font-semibold text-[#00443E] hover:underline"
                      >
                        Cân đối tự động
                      </button>
                    </div>
                  </div>
                ) : null}

                {/* Planned distribution summary — 3 compact recessed tiles */}
                {allocation ? (
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {DIFFICULTY_ORDER.map((diff) => {
                      const required = allocation[diff];
                      const available = topic.questionCounts[diff];
                      const lacking = available < required;
                      return (
                        <div
                          key={diff}
                          className={`rounded-lg p-2.5 text-center sm:p-3 ${
                            lacking
                              ? 'border border-[#A30E0E]/30 bg-[#FFDAD6]/45'
                              : 'border border-[#BEC9C6]/55 bg-[#F8FAF8]'
                          }`}
                        >
                          <p className="text-[11px] font-medium text-[#3F4947]">
                            {diff === 'medium' ? 'TB' : DIFFICULTY_LABELS[diff]} (
                            {ratios[diff]}%)
                          </p>
                          <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#191C1C] sm:text-base">
                            {required}
                            <span className="text-xs font-normal text-[#3F4947]">
                              /{available}
                            </span>
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {configError ? (
                  <div
                    className="mt-3 rounded-lg border border-[#A30E0E]/25 bg-[#FFDAD6]/45 p-3 text-xs text-[#93000A]"
                    role="alert"
                  >
                    {configError}
                  </div>
                ) : null}

                {/* Explicit shortage warning */}
                {shortages.length > 0 ? (
                  <div
                    className="mt-3 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/45 p-3.5"
                    role="alert"
                    data-testid="shortage-warning"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#A30E0E]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xs font-bold text-[#93000A]">
                          Không đủ câu hỏi theo cấu hình hiện tại
                        </h3>
                        <ul className="mt-1.5 space-y-0.5 text-xs font-medium text-[#93000A] tabular-nums">
                          {shortages.map((s) => (
                            <li key={s.difficulty}>
                              • {DIFFICULTY_LABELS[s.difficulty]}: cần{' '}
                              {s.required}, có {s.available} (thiếu{' '}
                              {s.required - s.available})
                            </li>
                          ))}
                        </ul>
                        {autoFeasibleConfig &&
                        autoFeasibleConfig.totalAvailable > 0 ? (
                          <button
                            type="button"
                            onClick={handleApplyFeasibleConfig}
                            className="mt-2.5 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#00443E] px-3.5 text-xs font-semibold text-white hover:bg-[#0B5D56]"
                          >
                            Dùng phương án khả thi (
                            {autoFeasibleConfig.questionCount} câu)
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ) : null}

                {startError ? (
                  <div
                    className="mt-3 rounded-lg border border-[#A30E0E]/25 bg-[#FFDAD6]/45 p-3 text-xs text-[#93000A]"
                    role="alert"
                  >
                    {startError}
                  </div>
                ) : null}

                {/* Desktop inline Start button */}
                <div className="mt-5 hidden items-center gap-3 lg:flex">
                  <button
                    type="button"
                    disabled={!canStartNew}
                    onClick={() =>
                      void handleStartPractice(Boolean(topic.inProgressAttemptId))
                    }
                    className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-[#00443E] px-6 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Play
                      className="h-4 w-4"
                      strokeWidth={2.25}
                      aria-hidden="true"
                    />
                    <span>
                      {starting
                        ? 'Đang tạo đề…'
                        : topic.inProgressAttemptId
                          ? `Tạo bài mới (${questionCount} câu)`
                          : `Bắt đầu ôn tập (${questionCount} câu)`}
                    </span>
                  </button>
                </div>
              </section>

              {/* Recent Attempts for this Topic */}
              {topicAttempts.length > 0 ? (
                <section
                  aria-labelledby="topic-history-heading"
                  className="rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5 lg:col-span-5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[#ECEEED] pb-2.5">
                    <h2
                      id="topic-history-heading"
                      className="flex items-center gap-1.5 text-sm font-bold text-[#191C1C]"
                    >
                      <FileCheck2
                        className="h-4 w-4 shrink-0 text-[#00443E]"
                        aria-hidden="true"
                      />
                      <span>Lượt ôn gần nhất</span>
                    </h2>
                    {latestAttempt ? (
                      <Link
                        to={`/result/${latestAttempt.attemptId}`}
                        className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                      >
                        Xem mới nhất
                      </Link>
                    ) : null}
                  </div>
                  <div className="divide-y divide-[#ECEEED]">
                    {topicAttempts.map((row) => (
                      <Link
                        key={row.attemptId}
                        to={`/result/${row.attemptId}`}
                        className="-mx-2 flex min-h-[54px] items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-[#F2F4F2]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#191C1C] tabular-nums">
                            Đúng {row.correctCount ?? 0}/{row.totalQuestions} câu
                            {' · '}
                            <span
                              className={
                                row.passed
                                  ? 'text-[#00443E]'
                                  : 'text-[#A30E0E]'
                              }
                            >
                              {row.scorePercent}% (
                              {row.passed ? 'Đạt' : 'Chưa đạt'})
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#3F4947] tabular-nums">
                            {formatDateTimeVi(row.submittedAt ?? row.startedAt)}
                          </p>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#00443E]"
                          aria-hidden="true"
                        />
                      </Link>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>

            {/* Previous / Next Topic Navigation */}
            {prevTopic || nextTopic ? (
              <nav
                aria-label="Chuyển chủ đề trong khóa học"
                className="grid grid-cols-2 gap-2.5"
              >
                {prevTopic ? (
                  <Link
                    to={`/topic/${prevTopic.id}`}
                    className="flex min-h-[56px] min-w-0 items-center gap-2 rounded-xl border border-[#BEC9C6]/75 bg-white p-3 text-left transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
                  >
                    <ChevronLeft
                      className="h-4 w-4 shrink-0 text-[#00443E]"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#3F4947]">Bài trước</p>
                      <p className="truncate text-xs font-semibold text-[#191C1C]">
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
                    className="flex min-h-[56px] min-w-0 items-center justify-end gap-2 rounded-xl border border-[#BEC9C6]/75 bg-white p-3 text-right transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#3F4947]">Bài tiếp</p>
                      <p className="truncate text-xs font-semibold text-[#191C1C]">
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
              <div className="mx-auto flex max-w-xl items-center gap-2">
                {topic.inProgressAttemptId ? (
                  <>
                    <button
                      type="button"
                      disabled={!canStartNew}
                      onClick={() => void handleStartPractice(true)}
                      className="inline-flex min-h-[46px] shrink-0 items-center justify-center rounded-lg border border-[#BEC9C6]/85 bg-white px-3.5 text-xs font-semibold text-[#191C1C] active:bg-[#F2F4F2] disabled:opacity-50 whitespace-nowrap"
                    >
                      {starting ? 'Đang tạo…' : `Đề mới (${questionCount})`}
                    </button>
                    <Link
                      to={`/attempt/${topic.inProgressAttemptId}`}
                      className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 text-sm font-semibold text-white active:bg-[#0B5D56] whitespace-nowrap"
                    >
                      <Play
                        className="h-4 w-4 shrink-0"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                      <span>Tiếp tục bài đang làm</span>
                    </Link>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!canStartNew}
                    onClick={() => void handleStartPractice(false)}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-6 text-sm font-semibold text-white active:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    <Play
                      className="h-4 w-4 shrink-0"
                      strokeWidth={2.25}
                      aria-hidden="true"
                    />
                    <span>
                      {starting
                        ? 'Đang tạo đề…'
                        : `Bắt đầu ôn tập (${questionCount} câu)`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            <ConfirmDialog
              open={discardOpen}
              title="Hủy bài ôn tập đang làm dở?"
              description="Các câu trả lời tạm của lượt ôn tập này sẽ bị xóa vĩnh viễn để bạn bắt đầu lại từ đầu. Dữ liệu các lần đã nộp trước đó không bị ảnh hưởng."
              confirmLabel="Xác nhận hủy lượt"
              cancelLabel="Giữ lại bài cũ"
              tone="danger"
              busy={discarding}
              onConfirm={() => void handleConfirmDiscard()}
              onCancel={() => {
                if (!discarding) {
                  setDiscardOpen(false);
                  setDiscardError(null);
                }
              }}
            >
              {discardError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 p-3 text-xs text-[#93000A]"
                >
                  {discardError}
                </div>
              ) : null}
            </ConfirmDialog>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
