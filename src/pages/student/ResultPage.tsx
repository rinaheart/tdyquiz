import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flag,
  PanelRightClose,
  PanelRightOpen,
  PlusCircle,
  RotateCcw,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { isBookmarkedReviewTopicId } from '../../../shared/domain/bookmarks';
import { isWrongReviewTopicId } from '../../../shared/domain/wrongReview';
import { useAppServices } from '../../app/providers';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import { ReportQuestionFlagModal } from '../../components/student/ReportQuestionFlagModal';
import type { AttemptResultPayload } from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';
import { DIFFICULTY_LABELS } from '../../utils/quiz';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

type ReviewFilter = 'all' | 'incorrect' | 'unanswered' | 'correct';

export function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { dataService } = useAppServices();

  const [result, setResult] = useState<AttemptResultPayload | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [jumpSheetOpen, setJumpSheetOpen] = useState(false);
  const [desktopGridOpen, setDesktopGridOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Student Question Flag modal state
  const [flagTarget, setFlagTarget] = useState<{
    questionId: string;
    index: number;
  } | null>(null);
  const [flaggedQuestionIds, setFlaggedQuestionIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [flagNotice, setFlagNotice] = useState<string | null>(null);
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [bookmarkBusyId, setBookmarkBusyId] = useState<string | null>(null);
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);

  const jumpSheetRef = useRef<HTMLDivElement | null>(null);
  const jumpSheetPrevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!attemptId) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      dataService.getAttemptResult(attemptId),
      dataService.listStudentBookmarks().catch(() => null),
    ])
      .then(([data, bookmarksSummary]) => {
        if (!active) return;
        setResult(data);
        if (bookmarksSummary) {
          setBookmarkedIds(
            new Set(bookmarksSummary.items.map((item) => item.questionId)),
          );
        }
        setFilter('all');
        setActiveIndex(0);
        const isExam =
          data.attemptMode === 'exam' ||
          data.topicId.startsWith('topic-course-exam-') ||
          data.topicId.startsWith('course-exam:');
        const summaryOnly =
          data.reviewPolicy === 'exam_summary_only' ||
          (isExam && data.items.some((item) => item.correctOptionId === null));
        // Full review starts collapsed so question review appears immediately above the fold on mobile
        setSummaryExpanded(summaryOnly || data.items.length === 0);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải kết quả bài làm.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [attemptId, dataService]);

  const filteredItems = useMemo(() => {
    if (!result) return [];
    if (filter === 'correct') return result.items.filter((i) => i.isCorrect);
    if (filter === 'incorrect') {
      return result.items.filter(
        (i) => !i.isCorrect && i.selectedOptionId !== null,
      );
    }
    if (filter === 'unanswered') {
      return result.items.filter((i) => i.selectedOptionId === null);
    }
    return result.items;
  }, [result, filter]);

  const safeActiveIndex =
    filteredItems.length > 0
      ? Math.min(activeIndex, filteredItems.length - 1)
      : 0;
  const activeItem = filteredItems[safeActiveIndex] ?? null;

  const handleSelectFilter = useCallback((nextFilter: ReviewFilter) => {
    setFilter(nextFilter);
    setActiveIndex(0);
  }, []);

  const handleStepQuestion = useCallback(
    (nextIdx: number) => {
      if (filteredItems.length === 0) return;
      const clamped = Math.max(0, Math.min(filteredItems.length - 1, nextIdx));
      setActiveIndex(clamped);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [filteredItems.length],
  );

  const handleJumpToQuestion = useCallback(
    (questionId: string) => {
      if (!result) return;
      const idxInFiltered = filteredItems.findIndex(
        (item) => item.questionId === questionId,
      );
      if (idxInFiltered >= 0) {
        setActiveIndex(idxInFiltered);
      } else {
        const idxInAll = result.items.findIndex(
          (item) => item.questionId === questionId,
        );
        setFilter('all');
        setActiveIndex(idxInAll >= 0 ? idxInAll : 0);
      }
      setJumpSheetOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [filteredItems, result],
  );

  // Keyboard navigation (Left/Right arrow keys) when no modal/sheet is open
  useEffect(() => {
    if (!result || filteredItems.length <= 1 || jumpSheetOpen || flagTarget) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleStepQuestion(safeActiveIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleStepQuestion(safeActiveIndex + 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    result,
    filteredItems.length,
    jumpSheetOpen,
    flagTarget,
    safeActiveIndex,
    handleStepQuestion,
  ]);

  // Focus trap + Escape closes mobile jump sheet
  useEffect(() => {
    if (!jumpSheetOpen) return;
    jumpSheetPrevFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const focusableSelector =
      'a[href], button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

    const frame = window.requestAnimationFrame(() => {
      const panel = jumpSheetRef.current;
      if (!panel) return;
      const firstFocusable = panel.querySelector<HTMLElement>(focusableSelector);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        panel.focus();
      }
    });

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setJumpSheetOpen(false);
        return;
      }

      if (event.key === 'Tab' && jumpSheetRef.current) {
        const focusables = Array.from(
          jumpSheetRef.current.querySelectorAll<HTMLElement>(focusableSelector),
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKey);
      jumpSheetPrevFocusRef.current?.focus();
    };
  }, [jumpSheetOpen]);

  const openFlagModal = (questionId: string, index: number) => {
    setFlagTarget({ questionId, index });
  };

  const handleToggleBookmark = async (questionId: string) => {
    if (bookmarkBusyId === questionId) return;
    setBookmarkError(null);
    setBookmarkBusyId(questionId);
    const wasBookmarked = bookmarkedIds.has(questionId);
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (wasBookmarked) {
        next.delete(questionId);
      } else {
        next.add(questionId);
      }
      return next;
    });
    try {
      if (wasBookmarked) {
        await dataService.removeStudentBookmark(questionId);
      } else {
        await dataService.upsertStudentBookmark(questionId);
      }
    } catch (err) {
      setBookmarkedIds((prev) => {
        const next = new Set(prev);
        if (wasBookmarked) {
          next.add(questionId);
        } else {
          next.delete(questionId);
        }
        return next;
      });
      setBookmarkError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật trạng thái lưu câu hỏi.',
      );
    } finally {
      setBookmarkBusyId(null);
    }
  };

  const hasReviewItems = Boolean(result && result.items.length > 0);

  return (
    <AppShell
      pageTitle="Kết quả bài làm"
      mobileBackTo="/history"
      mobileBackLabel="Quay lại lịch sử làm bài"
      hideMobileNav={hasReviewItems}
      compactMainPadding
    >
      <div className="space-y-3 sm:space-y-4">
        <div className="hidden items-center justify-between lg:flex">
          <Link
            to="/history"
            className="inline-flex min-h-[38px] items-center gap-1.5 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quay lại lịch sử làm bài
          </Link>
          {result ? (
            <span className="text-xs text-[#3F4947] tabular-nums">
              {result.courseTitle} · {formatDateTimeVi(result.submittedAt)}
            </span>
          ) : null}
        </div>

        {loading ? (
          <LoadingState label="Đang tải kết quả và lời giải..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : result
          ? (() => {
              const isExamMode =
                result.attemptMode === 'exam' ||
                result.topicId.startsWith('topic-course-exam-') ||
                result.topicId.startsWith('course-exam:');
              const isExamSummaryOnly =
                result.reviewPolicy === 'exam_summary_only' ||
                (isExamMode &&
                  result.items.some((item) => item.correctOptionId === null));

              const difficultyStats = (['easy', 'medium', 'hard'] as const).map(
                (level) => {
                  const itemsAtLevel = result.items.filter(
                    (item) => item.difficulty === level,
                  );
                  const correctAtLevel = itemsAtLevel.filter(
                    (item) => item.isCorrect,
                  ).length;
                  return {
                    level,
                    label: DIFFICULTY_LABELS[level],
                    correct: correctAtLevel,
                    total: itemsAtLevel.length,
                  };
                },
              );

              const activeOriginalIndex = activeItem
                ? result.items.findIndex(
                    (orig) => orig.questionId === activeItem.questionId,
                  ) + 1
                : 0;

              const filterChips: Array<{
                id: ReviewFilter;
                label: string;
                count: number;
              }> = [
                { id: 'all', label: 'Tất cả', count: result.totalQuestions },
                {
                  id: 'incorrect',
                  label: 'Làm sai',
                  count: result.incorrectCount,
                },
                {
                  id: 'unanswered',
                  label: 'Bỏ trống',
                  count: result.unansweredCount,
                },
                {
                  id: 'correct',
                  label: 'Làm đúng',
                  count: result.correctCount,
                },
              ];

              return (
                <div className="space-y-3 sm:space-y-4">
                  {/* Collapsible Summary Bar (collapsed by default on full_review; expanded on exam_summary_only) */}
                  <section
                    aria-label="Tóm tắt kết quả bài làm"
                    className="rounded-xl border border-[#BEC9C6]/75 bg-white"
                  >
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span
                          className={`font-mono text-xl font-bold leading-none tabular-nums sm:text-2xl ${
                            result.passed ? 'text-[#00443E]' : 'text-[#A30E0E]'
                          }`}
                          data-testid="result-score"
                        >
                          {result.scorePercent}%
                        </span>

                        <span className="text-xs font-medium text-[#3F4947] tabular-nums sm:text-sm">
                          {result.correctCount}/{result.totalQuestions} đúng
                        </span>

                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            result.passed
                              ? 'bg-[#CAE5E0] text-[#223C39]'
                              : 'bg-[#FFDAD6] text-[#93000A]'
                          }`}
                        >
                          {result.passed ? (
                            <BadgeCheck
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <XCircle
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{result.passed ? 'Đạt' : 'Chưa đạt'}</span>
                        </span>

                        <span className="hidden truncate text-xs font-medium text-[#191C1C] md:inline">
                          · {result.topicTitle}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSummaryExpanded((prev) => !prev)}
                        aria-expanded={summaryExpanded}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] px-3 text-xs font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2] whitespace-nowrap"
                      >
                        <span>{summaryExpanded ? 'Thu gọn' : 'Chi tiết'}</span>
                        {summaryExpanded ? (
                          <ChevronUp
                            className="h-3.5 w-3.5 text-[#00443E]"
                            aria-hidden="true"
                          />
                        ) : (
                          <ChevronDown
                            className="h-3.5 w-3.5 text-[#00443E]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </div>

                    {/* Expanded Summary Details */}
                    {summaryExpanded ? (
                      <div className="space-y-4 border-t border-[#ECEEED] px-3.5 py-4 sm:px-5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#3F4947]">
                              <span className="rounded bg-[#CAE5E0]/75 px-2 py-0.5 font-semibold text-[#223C39]">
                                {isExamMode ? 'Kiểm tra tổng hợp' : 'Ôn tập'}
                              </span>
                              <span className="font-semibold text-[#00443E]">
                                {result.courseTitle}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatDateTimeVi(result.submittedAt)}
                              </span>
                            </div>
                            <h1 className="mt-1 font-display text-base font-bold leading-snug text-[#191C1C] sm:text-lg">
                              {result.topicTitle}
                            </h1>
                          </div>

                          <span className="text-xs font-medium text-[#3F4947] tabular-nums">
                            Ngưỡng đạt ≥ {result.passThresholdPercent}%
                          </span>
                        </div>

                        {/* Visual score bar with pass threshold tick */}
                        <div>
                          <div
                            className="relative h-2 w-full overflow-visible rounded-full bg-[#ECEEED]"
                            role="progressbar"
                            aria-valuenow={result.scorePercent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Tỷ lệ điểm đạt được"
                          >
                            <div
                              className={`h-full rounded-full transition-[width] duration-300 ${
                                result.passed ? 'bg-[#00443E]' : 'bg-[#A30E0E]'
                              }`}
                              style={{
                                width: `${Math.min(100, Math.max(0, result.scorePercent))}%`,
                              }}
                            />
                            <div
                              className="absolute -top-1 -bottom-1 w-0.5 bg-[#191C1C]"
                              style={{ left: `${result.passThresholdPercent}%` }}
                              aria-hidden="true"
                            />
                          </div>
                        </div>

                        {/* Stats & Difficulty Breakdown */}
                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="grid grid-cols-4 gap-2 rounded-lg border border-[#ECEEED] bg-[#F8FAF8] p-2.5 text-center">
                            <div>
                              <p className="text-[11px] text-[#3F4947]">Tổng</p>
                              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#191C1C]">
                                {result.totalQuestions}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-[#3F4947]">Đúng</p>
                              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#00443E]">
                                {result.correctCount}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-[#3F4947]">Sai</p>
                              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#A30E0E]">
                                {result.incorrectCount}
                              </p>
                            </div>
                            <div>
                              <p className="text-[11px] text-[#3F4947]">Trống</p>
                              <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#3F4947]">
                                {result.unansweredCount}
                              </p>
                            </div>
                          </div>

                          <div
                            className="grid grid-cols-3 gap-2 text-center"
                            data-testid="result-difficulty-breakdown"
                          >
                            {difficultyStats.map((stat) => (
                              <div
                                key={stat.level}
                                className="rounded-lg bg-[#F2F4F2] px-2 py-2"
                              >
                                <p className="text-[11px] font-medium text-[#3F4947]">
                                  {stat.label}
                                </p>
                                <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#191C1C]">
                                  {stat.correct}/{stat.total}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Link
                            to={
                              isExamMode
                                ? '/catalog?mode=exam'
                                : isWrongReviewTopicId(result.topicId)
                                  ? '/wrong-questions'
                                  : isBookmarkedReviewTopicId(result.topicId)
                                    ? '/bookmarks'
                                    : `/topic/${result.topicId}`
                            }
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] sm:flex-initial sm:text-sm"
                          >
                            {isExamMode ? (
                              <PlusCircle
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <RotateCcw
                                className="h-4 w-4 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {isExamMode
                                ? 'Tạo đề mới'
                                : isWrongReviewTopicId(result.topicId)
                                  ? 'Ôn tiếp câu hay sai'
                                  : isBookmarkedReviewTopicId(result.topicId)
                                    ? 'Về sổ tay câu đã lưu'
                                    : 'Luyện tập lại'}
                            </span>
                          </Link>

                          {!isExamSummaryOnly &&
                          !isWrongReviewTopicId(result.topicId) &&
                          result.incorrectCount + result.unansweredCount > 0 ? (
                            <Link
                              to="/wrong-questions"
                              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#602E19]/35 bg-[#FFF3EE] px-4 py-2 text-xs font-semibold text-[#602E19] transition-colors duration-100 hover:bg-[#FFF3EE]/80 sm:flex-initial sm:text-sm"
                            >
                              <span>Ôn câu hay sai</span>
                              <ArrowRight
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            </Link>
                          ) : null}

                          <Link
                            to={
                              isExamMode
                                ? '/history'
                                : '/catalog?mode=practice'
                            }
                            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6]/75 bg-[#F2F4F2] px-4 py-2 text-xs font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#ECEEED] sm:flex-initial sm:text-sm"
                          >
                            <span>
                              {isExamMode ? 'Về lịch sử' : 'Về khóa học'}
                            </span>
                            <ArrowRight
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                          </Link>
                        </div>
                      </div>
                    ) : (
                      <h1 className="sr-only">{result.topicTitle}</h1>
                    )}
                  </section>

                  {/* Exam Review Policy Banner (preserved verbatim for exam_summary_only) */}
                  {isExamSummaryOnly ? (
                    <div
                      className="flex items-start gap-2.5 rounded-xl border border-[#BEC9C6]/70 bg-[#F2F4F2] px-3.5 py-3 text-xs leading-relaxed text-[#3F4947]"
                      role="status"
                      data-testid="exam-review-policy-banner"
                    >
                      <Shield
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-[#191C1C]">
                          Chế độ Kiểm tra tổng hợp: Ẩn đáp án đúng &amp; giải
                          thích chi tiết
                        </p>
                        <p className="mt-0.5">
                          Hệ thống hiển thị điểm tổng hợp và trạng thái Đúng/Sai
                          đối với phương án bạn đã chọn. Để xem giải thích chi
                          tiết từng câu, vui lòng luyện tập ở mục{' '}
                          <strong>Ôn tập</strong>.
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {/* 1-Row Horizontal Filter Chips + Desktop Grid Collapse Toggle */}
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5"
                      role="group"
                      aria-label="Lọc câu hỏi đã làm"
                    >
                      {filterChips.map((chip) => {
                        const active = filter === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => handleSelectFilter(chip.id)}
                            aria-pressed={active}
                            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold tabular-nums transition-colors duration-100 whitespace-nowrap sm:px-3 sm:text-xs ${
                              active
                                ? 'border-[#00443E] bg-[#00443E] text-white'
                                : 'border-[#BEC9C6]/75 bg-white text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                            }`}
                          >
                            <span>{chip.label}</span>
                            <span
                              className={
                                active ? 'text-[#CAE5E0]' : 'text-[#3F4947]'
                              }
                            >
                              ({chip.count})
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {result.items.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setDesktopGridOpen((prev) => !prev)}
                        aria-pressed={desktopGridOpen}
                        className="hidden min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[#BEC9C6]/80 bg-white px-3 text-xs font-semibold text-[#3F4947] transition-colors duration-100 hover:bg-[#F2F4F2] hover:text-[#191C1C] lg:inline-flex"
                      >
                        {desktopGridOpen ? (
                          <PanelRightClose
                            className="h-4 w-4 text-[#00443E]"
                            aria-hidden="true"
                          />
                        ) : (
                          <PanelRightOpen
                            className="h-4 w-4 text-[#00443E]"
                            aria-hidden="true"
                          />
                        )}
                        <span>Bảng câu hỏi</span>
                      </button>
                    ) : null}
                  </div>

                  {bookmarkError ? (
                    <div
                      role="alert"
                      className="rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/45 px-3.5 py-2 text-xs text-[#93000A]"
                    >
                      {bookmarkError}
                    </div>
                  ) : null}

                  {flagNotice ? (
                    <div
                      role="status"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-3.5 py-2.5 text-xs font-medium text-[#00443E]"
                    >
                      <span className="flex items-center gap-2">
                        <CheckCircle2
                          className="h-4 w-4 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{flagNotice}</span>
                      </span>
                      <Link
                        to="/account#question-flags"
                        className="inline-flex min-h-[36px] items-center font-semibold underline hover:text-[#0B5D56]"
                      >
                        Theo dõi phản hồi
                      </Link>
                    </div>
                  ) : null}

                  {/* Single-Question Review Stage (2-col on desktop with collapsible grid) */}
                  <section
                    id="result-review-section"
                    aria-label={
                      isExamSummaryOnly
                        ? 'Tổng quan từng câu đã làm'
                        : 'Xem lại từng câu hỏi'
                    }
                    className={
                      desktopGridOpen && result.items.length > 1
                        ? 'grid gap-5 lg:grid-cols-12 lg:items-start'
                        : 'mx-auto max-w-3xl'
                    }
                  >
                    <div
                      className={
                        desktopGridOpen && result.items.length > 1
                          ? 'min-w-0 lg:col-span-8'
                          : 'min-w-0'
                      }
                    >
                      {activeItem ? (
                        <article
                          key={activeItem.questionId}
                          id={`result-q-${activeOriginalIndex}`}
                          data-testid="result-question-card"
                          data-question-id={activeItem.questionId}
                          className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-6"
                        >
                          {/* Card Header: Question # · Difficulty | Status Badge */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEED] pb-3 text-xs">
                            <span className="font-medium text-[#3F4947] tabular-nums">
                              <strong className="font-bold text-[#00443E]">
                                Câu {activeOriginalIndex}
                              </strong>
                              <span aria-hidden="true"> · </span>
                              <span>
                                {DIFFICULTY_LABELS[activeItem.difficulty]}
                              </span>
                            </span>

                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                activeItem.isCorrect
                                  ? 'bg-[#CAE5E0] text-[#223C39]'
                                  : activeItem.selectedOptionId === null
                                    ? 'bg-[#F2F4F2] text-[#3F4947]'
                                    : 'bg-[#FFDAD6] text-[#93000A]'
                              }`}
                            >
                              {activeItem.isCorrect ? (
                                <>
                                  <CheckCircle2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Đúng
                                </>
                              ) : activeItem.selectedOptionId === null ? (
                                <>
                                  <AlertCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Bỏ trống
                                </>
                              ) : (
                                <>
                                  <X
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Sai
                                </>
                              )}
                            </span>
                          </div>

                          {/* Question Stem */}
                          <div className="mt-4 font-display text-[16px] font-semibold leading-relaxed text-[#191C1C] sm:text-[18px]">
                            <MarkdownContent content={activeItem.stem} />
                          </div>

                          {/* 4 Answer Options */}
                          <div className="mt-4 space-y-2.5">
                            {activeItem.options.map((option, optIdx) => {
                              const isCorrectOpt =
                                !isExamSummaryOnly &&
                                activeItem.correctOptionId !== null &&
                                option.id === activeItem.correctOptionId;
                              const isSelectedOpt =
                                option.id === activeItem.selectedOptionId;
                              const letter =
                                OPTION_LETTERS[optIdx] ?? String(optIdx + 1);

                              let rowClass = 'border-[#BEC9C6]/65 bg-white';
                              let badgeClass =
                                'border border-[#BEC9C6] bg-[#F2F4F2] text-[#191C1C]';

                              if (isExamSummaryOnly) {
                                if (isSelectedOpt) {
                                  rowClass = activeItem.isCorrect
                                    ? 'border-[#00443E] bg-[#CAE5E0]/50'
                                    : 'border-[#A30E0E] bg-[#FFDAD6]/45';
                                  badgeClass = activeItem.isCorrect
                                    ? 'bg-[#00443E] text-white'
                                    : 'bg-[#A30E0E] text-white';
                                }
                              } else if (isCorrectOpt) {
                                rowClass = 'border-[#00443E] bg-[#CAE5E0]/50';
                                badgeClass = 'bg-[#00443E] text-white';
                              } else if (isSelectedOpt && !isCorrectOpt) {
                                rowClass = 'border-[#A30E0E] bg-[#FFDAD6]/45';
                                badgeClass = 'bg-[#A30E0E] text-white';
                              }

                              const statusTag = isExamSummaryOnly ? (
                                isSelectedOpt ? (
                                  <span
                                    className={
                                      activeItem.isCorrect
                                        ? 'text-[#00443E]'
                                        : 'text-[#A30E0E]'
                                    }
                                  >
                                    {activeItem.isCorrect
                                      ? 'Bạn chọn · Đúng'
                                      : 'Bạn chọn · Sai'}
                                  </span>
                                ) : null
                              ) : isCorrectOpt && isSelectedOpt ? (
                                <span className="text-[#00443E]">
                                  Bạn chọn · Đáp án đúng
                                </span>
                              ) : isCorrectOpt ? (
                                <span className="text-[#00443E]">
                                  Đáp án đúng
                                </span>
                              ) : isSelectedOpt ? (
                                <span className="text-[#A30E0E]">Bạn chọn</span>
                              ) : null;

                              return (
                                <div
                                  key={option.id}
                                  className={`flex flex-col gap-1.5 rounded-xl border px-3.5 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3 ${rowClass}`}
                                >
                                  <div className="flex min-w-0 items-start gap-2.5">
                                    <span
                                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${badgeClass}`}
                                    >
                                      {letter}
                                    </span>
                                    <span className="min-w-0 flex-1 break-words leading-relaxed text-[#191C1C]">
                                      {option.text}
                                    </span>
                                  </div>
                                  {statusTag ? (
                                    <span className="pl-8 text-xs font-semibold sm:shrink-0 sm:pl-0 sm:whitespace-nowrap">
                                      {statusTag}
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>

                          {/* Explanation Box (hidden in exam_summary_only) */}
                          {!isExamSummaryOnly && activeItem.explanation ? (
                            <div className="mt-4 rounded-xl border border-[#BEC9C6]/50 bg-[#F2F4F2] p-4 text-sm">
                              <p className="font-display text-xs font-bold uppercase tracking-wide text-[#00443E]">
                                Giải thích chi tiết
                              </p>
                              <div className="mt-1.5 leading-relaxed text-[#3F4947]">
                                <MarkdownContent
                                  content={activeItem.explanation}
                                  compact
                                />
                              </div>
                            </div>
                          ) : null}

                          {/* Card Footer: Bookmark + Flag Button + Desktop Prev/Next */}
                          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEEED] pt-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              {!isExamSummaryOnly ? (
                                <button
                                  type="button"
                                  disabled={
                                    bookmarkBusyId === activeItem.questionId
                                  }
                                  onClick={() =>
                                    void handleToggleBookmark(
                                      activeItem.questionId,
                                    )
                                  }
                                  aria-pressed={bookmarkedIds.has(
                                    activeItem.questionId,
                                  )}
                                  data-testid="result-bookmark-btn"
                                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#00443E] ${
                                    bookmarkedIds.has(activeItem.questionId)
                                      ? 'border-[#00443E]/40 bg-[#CAE5E0]/75 text-[#00443E]'
                                      : 'border-[#BEC9C6]/80 bg-white text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                                  }`}
                                >
                                  <Bookmark
                                    className={`h-3.5 w-3.5 ${
                                      bookmarkedIds.has(activeItem.questionId)
                                        ? 'fill-[#00443E]'
                                        : ''
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {bookmarkedIds.has(activeItem.questionId)
                                      ? 'Đã lưu'
                                      : 'Lưu câu hỏi'}
                                  </span>
                                </button>
                              ) : null}

                              {!isExamSummaryOnly ? (
                                flaggedQuestionIds.has(
                                  activeItem.questionId,
                                ) ? (
                                  <span className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#F2F4F2] px-3 py-1.5 text-xs font-medium text-[#00443E]">
                                    <CheckCircle2
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Đã gửi báo lỗi
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openFlagModal(
                                        activeItem.questionId,
                                        activeOriginalIndex,
                                      )
                                    }
                                    data-testid="student-report-flag-btn"
                                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#3F4947] transition-colors hover:bg-[#FFF3EE] hover:text-[#602E19]"
                                  >
                                    <Flag
                                      className="h-3.5 w-3.5"
                                      aria-hidden="true"
                                    />
                                    Báo lỗi câu hỏi
                                  </button>
                                )
                              ) : null}
                            </div>

                            {filteredItems.length > 1 ? (
                              <div className="hidden items-center gap-2 lg:flex">
                                <button
                                  type="button"
                                  disabled={safeActiveIndex === 0}
                                  onClick={() =>
                                    handleStepQuestion(safeActiveIndex - 1)
                                  }
                                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-[#BEC9C6]/75 bg-[#F2F4F2] px-3.5 text-xs font-semibold text-[#191C1C] transition-colors hover:bg-[#ECEEED] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <ChevronLeft
                                    className="h-4 w-4 text-[#00443E]"
                                    aria-hidden="true"
                                  />
                                  Câu trước
                                </button>
                                <span className="px-1 font-mono text-xs font-semibold tabular-nums text-[#3F4947]">
                                  {safeActiveIndex + 1}/{filteredItems.length}
                                </span>
                                <button
                                  type="button"
                                  disabled={
                                    safeActiveIndex >= filteredItems.length - 1
                                  }
                                  onClick={() =>
                                    handleStepQuestion(safeActiveIndex + 1)
                                  }
                                  className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  Câu tiếp
                                  <ChevronRight
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </article>
                      ) : (
                        <div className="rounded-xl border border-[#BEC9C6]/70 bg-white p-8 text-center">
                          <p className="text-sm font-semibold text-[#191C1C]">
                            Không có câu hỏi nào trong mục này
                          </p>
                          <p className="mt-1 text-xs text-[#3F4947]">
                            Chọn bộ lọc khác hoặc quay lại danh sách tất cả câu
                            hỏi để tiếp tục xem.
                          </p>
                          <button
                            type="button"
                            onClick={() => handleSelectFilter('all')}
                            className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white hover:bg-[#0B5D56]"
                          >
                            Xem tất cả ({result.totalQuestions})
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Desktop Right Collapsible Question Jump Grid */}
                    {desktopGridOpen && result.items.length > 1 ? (
                      <aside
                        aria-label="Bảng chọn nhanh câu hỏi"
                        className="hidden rounded-xl border border-[#BEC9C6]/75 bg-white p-4 lg:col-span-4 lg:block"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-display text-sm font-bold tracking-tight text-[#191C1C]">
                            Bảng câu hỏi
                          </h2>
                          <span className="font-mono text-[11px] font-medium text-[#3F4947] tabular-nums">
                            {result.correctCount}/{result.totalQuestions} đúng
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-5 gap-1.5">
                          {result.items.map((item, idx) => {
                            const isCurrent =
                              activeItem?.questionId === item.questionId;
                            const isUnanswered = item.selectedOptionId === null;
                            const tileStyle = item.isCorrect
                              ? 'border-[#00443E]/30 bg-[#CAE5E0]/55 text-[#223C39]'
                              : isUnanswered
                                ? 'border-[#BEC9C6] bg-[#F2F4F2] text-[#3F4947]'
                                : 'border-[#A30E0E]/35 bg-[#FFDAD6]/55 text-[#93000A]';
                            const statusLabel = item.isCorrect
                              ? 'đúng'
                              : isUnanswered
                                ? 'bỏ trống'
                                : 'sai';
                            return (
                              <button
                                key={item.questionId}
                                type="button"
                                onClick={() =>
                                  handleJumpToQuestion(item.questionId)
                                }
                                aria-current={isCurrent ? 'true' : undefined}
                                aria-label={`Câu ${idx + 1}, ${statusLabel}`}
                                className={`flex h-10 items-center justify-center rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors duration-100 ${tileStyle} ${
                                  isCurrent
                                    ? 'ring-2 ring-[#00443E] ring-offset-1'
                                    : 'hover:opacity-85'
                                }`}
                              >
                                {idx + 1}
                              </button>
                            );
                          })}
                        </div>

                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEEED] pt-3 text-[11px] text-[#3F4947]">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs border border-[#00443E]/40 bg-[#CAE5E0]"
                              aria-hidden="true"
                            />
                            Đúng ({result.correctCount})
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs border border-[#A30E0E]/40 bg-[#FFDAD6]"
                              aria-hidden="true"
                            />
                            Sai ({result.incorrectCount})
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs border border-[#BEC9C6] bg-[#F2F4F2]"
                              aria-hidden="true"
                            />
                            Trống ({result.unansweredCount})
                          </span>
                        </div>
                      </aside>
                    ) : null}
                  </section>

                  {/* Mobile Sticky Bottom Review Navigation Bar */}
                  {hasReviewItems ? (
                    <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#BEC9C6]/70 bg-white/95 px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
                      <div className="mx-auto flex max-w-xl items-center justify-between gap-2">
                        <button
                          type="button"
                          disabled={
                            filteredItems.length === 0 || safeActiveIndex === 0
                          }
                          onClick={() =>
                            handleStepQuestion(safeActiveIndex - 1)
                          }
                          className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-lg border border-[#BEC9C6]/75 bg-[#F2F4F2] px-3 text-xs font-semibold text-[#191C1C] active:bg-[#ECEEED] disabled:opacity-40 whitespace-nowrap"
                        >
                          <ChevronLeft
                            className="h-4 w-4 text-[#00443E]"
                            aria-hidden="true"
                          />
                          <span>Câu trước</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setJumpSheetOpen(true)}
                          className="inline-flex min-h-[46px] items-center justify-center gap-1 rounded-lg border border-[#BEC9C6]/80 bg-white px-3 text-xs font-semibold tabular-nums text-[#191C1C] active:bg-[#F2F4F2] whitespace-nowrap"
                        >
                          <span>
                            {filteredItems.length > 0
                              ? `Câu ${safeActiveIndex + 1}/${filteredItems.length}`
                              : `0/${result.totalQuestions}`}
                          </span>
                          <ChevronDown
                            className="h-3.5 w-3.5 text-[#00443E]"
                            aria-hidden="true"
                          />
                        </button>

                        <button
                          type="button"
                          disabled={
                            filteredItems.length === 0 ||
                            safeActiveIndex >= filteredItems.length - 1
                          }
                          onClick={() =>
                            handleStepQuestion(safeActiveIndex + 1)
                          }
                          className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-lg bg-[#00443E] px-3.5 text-xs font-semibold text-white active:bg-[#0B5D56] disabled:opacity-40 whitespace-nowrap"
                        >
                          <span>Câu tiếp</span>
                          <ChevronRight
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* Mobile Question Jump Bottom Sheet */}
                  {jumpSheetOpen ? (
                    <div
                      className="fixed inset-0 z-50 flex items-end overscroll-contain bg-[#191C1C]/45 backdrop-blur-[2px] lg:hidden"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Chọn nhanh câu hỏi xem lại"
                      onClick={(event) => {
                        if (event.target === event.currentTarget) {
                          setJumpSheetOpen(false);
                        }
                      }}
                    >
                      <div
                        ref={jumpSheetRef}
                        tabIndex={-1}
                        className="flex max-h-[80dvh] w-full flex-col overscroll-contain rounded-t-xl border-t border-[#BEC9C6]/80 bg-white px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none"
                      >
                        <div
                          className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-[#BEC9C6]"
                          aria-hidden="true"
                        />

                        <div className="flex shrink-0 items-center justify-between gap-2">
                          <div>
                            <h2 className="font-display text-base font-bold text-[#191C1C]">
                              Chuyển nhanh câu hỏi
                            </h2>
                            <p className="text-xs text-[#3F4947] tabular-nums">
                              Đúng {result.correctCount} · Sai{' '}
                              {result.incorrectCount} · Trống{' '}
                              {result.unansweredCount}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setJumpSheetOpen(false)}
                            aria-label="Đóng bảng câu hỏi"
                            className="flex h-11 w-11 items-center justify-center rounded-full text-[#3F4947] hover:bg-[#F2F4F2]"
                          >
                            <X className="h-5 w-5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
                          <div className="grid grid-cols-5 gap-2">
                            {result.items.map((item, idx) => {
                              const isCurrent =
                                activeItem?.questionId === item.questionId;
                              const isUnanswered =
                                item.selectedOptionId === null;
                              const tileStyle = item.isCorrect
                                ? 'border-[#00443E]/35 bg-[#CAE5E0]/60 text-[#223C39]'
                                : isUnanswered
                                  ? 'border-[#BEC9C6] bg-[#F2F4F2] text-[#3F4947]'
                                  : 'border-[#A30E0E]/35 bg-[#FFDAD6]/60 text-[#93000A]';
                              const statusLabel = item.isCorrect
                                ? 'đúng'
                                : isUnanswered
                                  ? 'bỏ trống'
                                  : 'sai';
                              return (
                                <button
                                  key={item.questionId}
                                  type="button"
                                  onClick={() =>
                                    handleJumpToQuestion(item.questionId)
                                  }
                                  aria-label={`Câu ${idx + 1}, ${statusLabel}`}
                                  className={`flex h-12 items-center justify-center rounded-lg border font-mono text-sm font-bold tabular-nums ${tileStyle} ${
                                    isCurrent
                                      ? 'ring-2 ring-[#00443E] ring-offset-1'
                                      : ''
                                  }`}
                                >
                                  {idx + 1}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#ECEEED] pt-3 text-[11px] text-[#3F4947]">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs border border-[#00443E]/40 bg-[#CAE5E0]"
                              aria-hidden="true"
                            />
                            Đúng
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs border border-[#A30E0E]/40 bg-[#FFDAD6]"
                              aria-hidden="true"
                            />
                            Sai
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs border border-[#BEC9C6] bg-[#F2F4F2]"
                              aria-hidden="true"
                            />
                            Bỏ trống
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })()
          : null}
      </div>

      <ReportQuestionFlagModal
        open={Boolean(flagTarget)}
        questionId={flagTarget?.questionId ?? null}
        questionIndex={flagTarget?.index ?? 1}
        onClose={() => setFlagTarget(null)}
        onSubmitted={() => {
          if (!flagTarget) return;
          setFlaggedQuestionIds((prev) => {
            const next = new Set(prev);
            next.add(flagTarget.questionId);
            return next;
          });
          setFlagNotice(
            `Đã gửi báo lỗi cho Câu ${flagTarget.index}. Giảng viên phụ trách ngân hàng câu hỏi sẽ kiểm tra và phản hồi.`,
          );
        }}
      />
    </AppShell>
  );
}
