import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent,
} from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudCheck,
  Flag,
  Info,
  LayoutGrid,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type { ActiveAttemptPayload } from '../../types/domain';
import {
  AutosaveCoordinator,
  type AutosaveSnapshot,
} from '../../utils/autosave';
import {
  clearAttemptPendingResponses,
  dequeuePendingKeys,
  dequeuePendingResponse,
  enqueuePendingResponse,
  listPendingResponsesForAttempt,
  purgeStalePendingResponses,
  reconcileAttemptResponsesWithQueue,
} from '../../utils/autosaveQueue';
import { DIFFICULTY_LABELS } from '../../utils/quiz';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const SHEET_FOCUSABLE_SELECTOR =
  'a[href], button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])';

function formatElapsedTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

type SheetFilter = 'all' | 'unanswered' | 'flagged';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (event: MediaQueryListEvent) =>
      setIsDesktop(event.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export function AttemptPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const { user, dataService } = useAppServices();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();

  const [payload, setPayload] = useState<ActiveAttemptPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [selections, setSelections] = useState<Record<string, string | null>>(
    {},
  );
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [autosave, setAutosave] = useState<AutosaveSnapshot>({
    status: 'saved',
    errorMessage: null,
    pendingCount: 0,
    failedQuestionIds: [],
  });
  const [flagError, setFlagError] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sheetFilter, setSheetFilter] = useState<SheetFilter>('all');

  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const coordinatorRef = useRef<AutosaveCoordinator | null>(null);
  const submittingRef = useRef<boolean>(false);
  const sheetPanelRef = useRef<HTMLDivElement | null>(null);
  const sheetPreviousFocusRef = useRef<HTMLElement | null>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    ignore: boolean;
  } | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    if (!payload?.attempt.startedAt || submitting) return;
    const startedMs = new Date(payload.attempt.startedAt).getTime();
    if (!Number.isFinite(startedMs)) return;

    const tick = () => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [payload?.attempt.startedAt, submitting]);

  useEffect(() => {
    if (!drawerOpen) return;
    sheetPreviousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const frame = window.requestAnimationFrame(() => {
      const panel = sheetPanelRef.current;
      if (!panel) return;
      const firstFocusable = panel.querySelector<HTMLElement>(SHEET_FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        panel.focus();
      }
    });

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }

      if (event.key === 'Tab' && sheetPanelRef.current) {
        const focusables = Array.from(
          sheetPanelRef.current.querySelectorAll<HTMLElement>(SHEET_FOCUSABLE_SELECTOR),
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
      sheetPreviousFocusRef.current?.focus();
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (!attemptId) return;
    let active = true;

    coordinatorRef.current?.dispose();
    coordinatorRef.current = null;
    setLoading(true);
    setError(null);

    const currentUserId = user?.id ?? '';
    void purgeStalePendingResponses();

    Promise.all([
      dataService.getAttempt(attemptId),
      currentUserId
        ? listPendingResponsesForAttempt(currentUserId, attemptId)
        : Promise.resolve([]),
    ])
      .then(([data, queuedItems]) => {
        if (!active) return;
        if (data.attempt.status === 'submitted') {
          if (currentUserId) {
            void clearAttemptPendingResponses(currentUserId, data.attempt.id);
          }
          navigate(`/result/${data.attempt.id}`, { replace: true });
          return;
        }
        setPayload(data);
        const reconciled = reconcileAttemptResponsesWithQueue(
          data.questions.map((q) => q.id),
          data.responses,
          queuedItems,
        );
        if (reconciled.staleKeysToRemove.length > 0) {
          void dequeuePendingKeys(reconciled.staleKeysToRemove);
        }
        setSelections(reconciled.mergedSelections);
        setFlaggedIds(data.attempt.flaggedQuestionIds);

        const coordinator = new AutosaveCoordinator({
          attemptId: data.attempt.id,
          initialRevisions: reconciled.initialRevisions,
          saveFn: async (input) => {
            const res = await dataService.saveResponse(input);
            if (currentUserId) {
              void dequeuePendingResponse(
                currentUserId,
                input.attemptId,
                input.questionId,
                input.clientRevision,
              );
            }
            return res;
          },
          debounceMs: 2000,
          onStateChange: (snapshot) => {
            if (active) {
              setAutosave(snapshot);
            }
          },
        });
        coordinatorRef.current = coordinator;
        for (const pendingItem of reconciled.pendingSyncItems) {
          const nextRev = coordinator.scheduleSave(
            pendingItem.questionId,
            pendingItem.selectedOptionId,
          );
          if (currentUserId) {
            void enqueuePendingResponse({
              userId: currentUserId,
              attemptId: data.attempt.id,
              questionId: pendingItem.questionId,
              selectedOptionId: pendingItem.selectedOptionId,
              clientRevision: nextRev,
            });
          }
        }
        setAutosave(coordinator.getSnapshot());
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải bài làm hiện tại.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      const coord = coordinatorRef.current;
      coordinatorRef.current = null;
      if (coord) {
        if (coord.hasUnsavedChanges()) {
          void coord.flushAndDispose();
        } else {
          coord.dispose();
        }
      }
    };
  }, [attemptId, dataService, navigate, user?.id]);

  useEffect(() => {
    const flushIfNeeded = () => {
      const coordinator = coordinatorRef.current;
      if (!coordinator || submittingRef.current) return;
      if (coordinator.hasUnsavedChanges()) {
        void coordinator.flushAll();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfNeeded();
      }
    };

    const handlePageHide = () => {
      flushIfNeeded();
    };

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const coordinator = coordinatorRef.current;
      if (!coordinator || submittingRef.current) return;
      if (coordinator.hasUnsavedChanges()) {
        void coordinator.flushAll();
        event.preventDefault();
        event.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const handleRetrySave = useCallback(async () => {
    const coordinator = coordinatorRef.current;
    if (!coordinator) return;
    setSubmitError(null);
    const result = await coordinator.flushAll();
    if (!result.ok && result.errorMessage) {
      setSubmitError(result.errorMessage);
    }
  }, []);

  const handleSelectOption = useCallback(
    (questionId: string, optionId: string) => {
      const coordinator = coordinatorRef.current;
      if (!payload || !coordinator || submittingRef.current) return;

      // Immediate optimistic UI update
      setSelections((prev) => ({
        ...prev,
        [questionId]: optionId,
      }));
      setSubmitError(null);

      // Debounced monotonic persistence through coordinator + user-scoped local queue
      const nextRevision = coordinator.scheduleSave(questionId, optionId);
      if (user?.id) {
        void enqueuePendingResponse({
          userId: user.id,
          attemptId: payload.attempt.id,
          questionId,
          selectedOptionId: optionId,
          clientRevision: nextRevision,
        });
      }
    },
    [payload, user?.id],
  );

  const handleNavigateToQuestion = useCallback(
    (nextIndex: number) => {
      if (!payload) return;
      const clamped = Math.max(
        0,
        Math.min(payload.questions.length - 1, nextIndex),
      );
      if (clamped === currentIndex) return;
      const leavingQuestion = payload.questions[currentIndex];
      if (leavingQuestion && coordinatorRef.current && !submittingRef.current) {
        void coordinatorRef.current.flushQuestion(leavingQuestion.id);
      }
      setCurrentIndex(clamped);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [payload, currentIndex],
  );

  const handleExitAttempt = useCallback(() => {
    if (!payload) {
      navigate('/catalog');
      return;
    }
    const coordinator = coordinatorRef.current;
    if (coordinator && !submittingRef.current && coordinator.hasUnsavedChanges()) {
      void coordinator.flushAll();
    }
    navigate(`/topic/${payload.topic.id}`);
  }, [navigate, payload]);

  const handleToggleFlag = async (questionId: string) => {
    if (!payload || submittingRef.current) return;
    setFlagError(null);
    try {
      const updated = await dataService.toggleFlagQuestion(
        payload.attempt.id,
        questionId,
      );
      setFlaggedIds(updated);
    } catch (err) {
      setFlagError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật đánh dấu xem lại.',
      );
    }
  };

  const handleOpenSubmitDialog = () => {
    setSubmitError(null);
    setDrawerOpen(false);
    setSubmitOpen(true);
  };

  const handleConfirmSubmit = async () => {
    const coordinator = coordinatorRef.current;
    if (!payload || !coordinator || submittingRef.current) return;

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    try {
      // Must confirm ALL pending/failed writes succeed before submitting
      const flushResult = await coordinator.flushAll();
      if (!flushResult.ok) {
        setSubmitError(
          flushResult.errorMessage ??
          'Chưa thể nộp bài vì một số câu trả lời chưa được lưu thành công. Hãy nhấn "Thử lưu lại" rồi nộp lại.',
        );
        return;
      }

      await dataService.submitAttempt(payload.attempt.id);
      if (user?.id) {
        void clearAttemptPendingResponses(user.id, payload.attempt.id);
      }
      navigate(`/result/${payload.attempt.id}`, { replace: true });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Không thể nộp bài. Vui lòng thử lại.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const currentQuestion = payload?.questions[currentIndex] ?? null;

  // Keyboard shortcuts for desktop/external keyboard ergonomics
  useEffect(() => {
    if (!payload || !currentQuestion || drawerOpen || submitOpen) return;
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
        handleNavigateToQuestion(currentIndex - 1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleNavigateToQuestion(currentIndex + 1);
      } else {
        const lower = event.key.toLowerCase();
        const keyMap: Record<string, number> = {
          '1': 0,
          '2': 1,
          '3': 2,
          '4': 3,
          a: 0,
          b: 1,
          c: 2,
          d: 3,
        };
        const optionIdx = keyMap[lower];
        if (optionIdx !== undefined && currentQuestion.options[optionIdx]) {
          handleSelectOption(
            currentQuestion.id,
            currentQuestion.options[optionIdx].id,
          );
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    payload,
    currentQuestion,
    currentIndex,
    drawerOpen,
    submitOpen,
    handleNavigateToQuestion,
    handleSelectOption,
  ]);

  const handleCardTouchStart = (event: TouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) return;
    const target = event.target as HTMLElement | null;
    const insideScrollable = Boolean(
      target?.closest(
        '[data-testid="gfm-table-wrapper"], table, pre, code, input, textarea',
      ),
    );
    touchStartRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      ignore: insideScrollable,
    };
  };

  const handleCardTouchEnd = (event: TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || start.ignore || event.changedTouches.length !== 1) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) {
        handleNavigateToQuestion(currentIndex + 1);
      } else {
        handleNavigateToQuestion(currentIndex - 1);
      }
    }
  };

  const answeredCount = useMemo(() => {
    if (!payload) return 0;
    return payload.questions.filter((q) => selections[q.id] != null).length;
  }, [payload, selections]);

  const unansweredNumbers = useMemo(() => {
    if (!payload) return [];
    return payload.questions
      .map((q, idx) => (selections[q.id] == null ? idx + 1 : null))
      .filter((num): num is number => num !== null);
  }, [payload, selections]);

  const unansweredCount = unansweredNumbers.length;
  const unansweredPreviewText = useMemo(() => {
    if (unansweredNumbers.length === 0) return '';
    const shown = unansweredNumbers.slice(0, 8).join(', ');
    return unansweredNumbers.length > 8
      ? `câu ${shown}, ...`
      : `câu ${shown}`;
  }, [unansweredNumbers]);

  const progressPercent = payload
    ? Math.round((answeredCount / Math.max(1, payload.questions.length)) * 100)
    : 0;

  const isLastQuestion = payload
    ? currentIndex >= payload.questions.length - 1
    : false;

  const filteredSheetQuestions = useMemo(() => {
    if (!payload) return [];
    return payload.questions
      .map((q, idx) => ({ q, idx }))
      .filter(({ q }) => {
        if (sheetFilter === 'unanswered') return selections[q.id] == null;
        if (sheetFilter === 'flagged') return flaggedIds.includes(q.id);
        return true;
      });
  }, [payload, sheetFilter, selections, flaggedIds]);

  const mobileQuizTopBar =
    payload && currentQuestion ? (
      <div className="relative flex h-12 items-center justify-between gap-2 px-2">
        <button
          type="button"
          onClick={handleExitAttempt}
          aria-label="Quay lại chủ đề"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[#3F4947] transition-colors duration-100 hover:bg-[#F2F4F2] hover:text-[#191C1C] active:bg-[#ECEEED]"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          {!isDesktop ? (
            <h1 className="truncate text-xs font-semibold text-[#191C1C]">
              {payload.topic.title}
            </h1>
          ) : (
            <p className="truncate text-xs font-semibold text-[#191C1C]">
              {payload.topic.title}
            </p>
          )}
          <div className="mt-0.5 flex items-center justify-center gap-1.5 text-[11px] text-[#3F4947] tabular-nums">
            <span className="font-semibold text-[#191C1C]">
              Câu {currentIndex + 1}/{payload.questions.length}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-0.5 font-mono text-[#3F4947]">
              <Clock className="h-3 w-3 text-[#00443E]" aria-hidden="true" />
              {formatElapsedTime(elapsedSeconds)}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className="inline-flex items-center gap-1 font-medium"
              role="status"
              aria-live="polite"
              data-testid={!isDesktop ? 'autosave-status' : undefined}
            >
              {autosave.status === 'saving' ? (
                <>
                  <Loader2
                    className="h-3 w-3 animate-spin text-[#602E19]"
                    aria-hidden="true"
                  />
                  <span className="text-[#602E19]">Đang lưu</span>
                </>
              ) : autosave.status === 'error' ? (
                <button
                  type="button"
                  onClick={() => void handleRetrySave()}
                  className="inline-flex min-h-[36px] items-center gap-0.5 rounded px-1.5 font-semibold text-[#A30E0E] underline"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Lỗi lưu</span>
                </button>
              ) : (
                <>
                  <CloudCheck
                    className="h-3.5 w-3.5 text-[#00443E]"
                    aria-hidden="true"
                  />
                  <span className="text-[#00443E]">Đã lưu</span>
                </>
              )}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[#BEC9C6]/85 bg-white px-3 text-xs font-semibold tabular-nums text-[#191C1C] active:bg-[#F2F4F2]"
        >
          <LayoutGrid className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
          <span className="sr-only">Mở danh sách câu hỏi </span>
          <span>
            {answeredCount}/{payload.questions.length}
          </span>
        </button>

        {/* Flush 3px progress rail along bottom of mobile quiz bar */}
        <div
          className="absolute bottom-0 left-0 right-0 h-[3px] bg-[#ECEEED]"
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Tiến độ trả lời câu hỏi"
        >
          <div
            className="h-full bg-[#00443E] transition-[width] duration-200"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>
    ) : undefined;

  return (
    <AppShell
      hideMobileNav
      pageTitle={payload?.topic.title ?? 'Làm bài'}
      mobileTopBar={mobileQuizTopBar}
    >
      {loading ? (
        <LoadingState label="Đang khôi phục bài làm…" />
      ) : error ? (
        <ErrorState
          message={error}
          action={
            <button
              type="button"
              onClick={() => navigate('/catalog?mode=practice')}
              className="min-h-[42px] rounded-md bg-[#00443E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56]"
            >
              Về danh mục khóa học
            </button>
          }
        />
      ) : payload && currentQuestion ? (
        <div className="space-y-4 lg:space-y-6">
          {/* Mobile-only error banners when autosave/flag fails */}
          {autosave.errorMessage ? (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#A30E0E]/25 bg-[#FFDAD6]/45 px-3.5 py-2.5 text-xs text-[#93000A] lg:hidden"
              role="alert"
            >
              <span className="flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {autosave.errorMessage}
              </span>
              <button
                type="button"
                onClick={() => void handleRetrySave()}
                className="min-h-[40px] px-2 font-semibold underline whitespace-nowrap"
              >
                Thử lưu lại
              </button>
            </div>
          ) : null}

          {flagError ? (
            <p className="text-xs text-[#A30E0E] lg:hidden" role="alert">
              {flagError}
            </p>
          ) : null}

          {/* Desktop Header Summary Bar (hidden on mobile where focus top bar handles status) */}
          <div className="hidden rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs lg:block">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#00443E]">
                  <span className="rounded bg-[#CAE5E0]/70 px-2 py-0.5 text-[11px] font-bold text-[#00443E]">
                    {payload.attempt.mode === 'exam' ||
                      payload.attempt.topicId.startsWith('topic-course-exam-')
                      ? 'Kiểm tra tổng hợp'
                      : 'Ôn tập'}
                  </span>
                  <span>{payload.courseTitle}</span>
                </div>
                {isDesktop ? (
                  <h1 className="mt-1 text-xl font-bold tracking-tight text-[#191C1C]">
                    {payload.topic.title}
                  </h1>
                ) : (
                  <p className="mt-1 text-xl font-bold tracking-tight text-[#191C1C]">
                    {payload.topic.title}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3">
                {/* Elapsed timer chip (Stitch sv_06 / sv_07) */}
                <div
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#BEC9C6]/70 bg-[#F2F4F2] px-2.5 py-1 font-mono text-xs font-medium text-[#191C1C] tabular-nums"
                  aria-label="Thời gian làm bài đã trôi qua"
                >
                  <Clock className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                  <span>{formatElapsedTime(elapsedSeconds)}</span>
                </div>

                {/* Autosave status */}
                <div
                  className="flex items-center gap-1.5 text-xs font-semibold"
                  role="status"
                  aria-live="polite"
                  data-testid={isDesktop ? 'autosave-status' : undefined}
                >
                  {autosave.status === 'saving' ? (
                    <>
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin text-[#602E19]"
                        aria-hidden="true"
                      />
                      <span className="text-[#602E19]">Đang lưu…</span>
                    </>
                  ) : autosave.status === 'error' ? (
                    <button
                      type="button"
                      onClick={() => void handleRetrySave()}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#A30E0E]/30 bg-[#FFDAD6]/45 px-3 text-[#93000A] hover:bg-[#FFDAD6]/75"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Lỗi lưu · Thử lưu lại</span>
                    </button>
                  ) : (
                    <>
                      <CloudCheck
                        className="h-4 w-4 text-[#00443E]"
                        aria-hidden="true"
                      />
                      <span className="text-[#00443E]">Đã lưu</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Progress bar */}
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-[#3F4947] tabular-nums">
                <span>
                  Câu{' '}
                  <strong className="font-mono font-bold text-[#191C1C]">
                    {currentIndex + 1} / {payload.questions.length}
                  </strong>
                </span>
                <span>
                  Đã trả lời {answeredCount}/{payload.questions.length} (
                  {progressPercent}%)
                  {flaggedIds.length > 0
                    ? ` · Đánh dấu ${flaggedIds.length}`
                    : ''}
                </span>
              </div>
              <div
                className="mt-2 h-2 w-full overflow-hidden rounded-sm bg-[#ECEEED]"
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Tiến độ trả lời câu hỏi"
              >
                <div
                  className="h-full rounded-sm bg-[#00443E] transition-[width] duration-200"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            {autosave.errorMessage ? (
              <div
                className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#A30E0E]/25 bg-[#FFDAD6]/45 px-3.5 py-2.5 text-xs text-[#93000A]"
                role="alert"
              >
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {autosave.errorMessage}
                </span>
                <button
                  type="button"
                  onClick={() => void handleRetrySave()}
                  className="font-semibold underline whitespace-nowrap"
                >
                  Thử lưu lại
                </button>
              </div>
            ) : null}

            {flagError ? (
              <p className="mt-2 text-xs text-[#A30E0E]" role="alert">
                {flagError}
              </p>
            ) : null}
          </div>

          {/* Two-column desktop layout: Question stage + Navigator panel */}
          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            {/* Active Question Card (supports horizontal touch swipe on mobile) */}
            <section
              aria-labelledby="active-question-stem"
              onTouchStart={handleCardTouchStart}
              onTouchEnd={handleCardTouchEnd}
              className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs sm:p-6 lg:col-span-8"
              data-testid="question-card"
              data-question-id={currentQuestion.id}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#ECEEED] pb-3.5">
                <p className="text-xs font-medium text-[#3F4947] tabular-nums">
                  <span className="font-bold text-[#00443E]">
                    Câu {currentIndex + 1}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{DIFFICULTY_LABELS[currentQuestion.difficulty]}</span>
                </p>

                <button
                  type="button"
                  onClick={() => void handleToggleFlag(currentQuestion.id)}
                  aria-pressed={flaggedIds.includes(currentQuestion.id)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors duration-100 ${flaggedIds.includes(currentQuestion.id)
                      ? 'border-[#00443E]/40 bg-[#CAE5E0] text-[#00443E]'
                      : 'border-[#BEC9C6]/60 bg-[#F2F4F2] text-[#3F4947] hover:text-[#00443E]'
                    }`}
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sm:hidden">
                    {flaggedIds.includes(currentQuestion.id)
                      ? 'Đã đánh dấu'
                      : 'Xem lại'}
                  </span>
                  <span className="hidden sm:inline">
                    {flaggedIds.includes(currentQuestion.id)
                      ? 'Đã đánh dấu xem lại'
                      : 'Đánh dấu xem lại'}
                  </span>
                </button>
              </div>

              <div
                id="active-question-stem"
                className="mt-4 font-display text-[17px] font-semibold leading-relaxed text-[#191C1C] sm:mt-5 sm:text-[19px]"
              >
                <MarkdownContent content={currentQuestion.stem} />
              </div>

              <div
                className="mt-5 space-y-2.5"
                role="radiogroup"
                aria-labelledby="active-question-stem"
              >
                {currentQuestion.options.map((option, optIdx) => {
                  const isSelected =
                    selections[currentQuestion.id] === option.id;
                  const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      data-option-id={option.id}
                      onClick={() =>
                        handleSelectOption(currentQuestion.id, option.id)
                      }
                      className={`flex min-h-[54px] w-full items-start gap-3.5 rounded-xl px-4 py-3.5 text-left transition-colors duration-100 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] sm:px-5 sm:py-4 ${isSelected
                          ? 'border-2 border-[#00443E] bg-[#CAE5E0]/45 text-[#191C1C]'
                          : 'border border-[#BEC9C6]/70 bg-white text-[#191C1C] hover:bg-[#F2F4F2]'
                        }`}
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${isSelected
                            ? 'bg-[#00443E] text-white'
                            : 'bg-[#00443E]/90 text-white'
                          }`}
                      >
                        {letter}
                      </span>
                      <span className="flex-1 text-[15px] leading-relaxed sm:text-base">
                        {option.text}
                      </span>
                      {isSelected ? (
                        <Check
                          className="mt-1 h-4 w-4 shrink-0 text-[#00443E]"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* Desktop prev/next footer inside question card */}
              <div className="mt-6 hidden items-center justify-between border-t border-[#ECEEED] pt-5 lg:flex">
                <button
                  type="button"
                  disabled={currentIndex === 0}
                  onClick={() => handleNavigateToQuestion(currentIndex - 1)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#BEC9C6]/60 bg-[#F2F4F2] px-5 py-2 text-[15px] font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#ECEEED] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  Câu trước
                </button>

                <div className="flex items-center gap-2.5">
                  {!isLastQuestion ? (
                    <button
                      type="button"
                      onClick={() => handleNavigateToQuestion(currentIndex + 1)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#00443E] px-5 py-2 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
                    >
                      Câu sau
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenSubmitDialog}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#00443E] px-5 py-2 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
                    >
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      Nộp bài
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Desktop Question Navigator Sidebar */}
            <aside
              aria-label="Danh sách câu hỏi"
              className="hidden rounded-xl border border-[#BEC9C6]/70 bg-white p-5 shadow-xs lg:col-span-4 lg:block"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold tracking-tight text-[#191C1C]">
                  Bảng câu hỏi
                </h2>
                <span className="font-mono text-[11px] font-medium text-[#3F4947] tabular-nums">
                  {payload.questions.length} câu
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#3F4947]">
                Chọn số câu để chuyển nhanh. Đáp án và giải thích chỉ hiển thị
                sau khi nộp bài.
              </p>

              <div className="mt-4 grid grid-cols-5 gap-1.5">
                {payload.questions.map((q, idx) => {
                  const answered = selections[q.id] != null;
                  const flagged = flaggedIds.includes(q.id);
                  const isCurrent = idx === currentIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => handleNavigateToQuestion(idx)}
                      aria-label={`Câu ${idx + 1}${answered ? ', đã trả lời' : ', chưa trả lời'}${flagged ? ', đã đánh dấu' : ''}`}
                      className={`relative flex h-10 items-center justify-center rounded-lg font-mono text-[14px] font-semibold tabular-nums transition-colors duration-100 ${isCurrent
                          ? 'border-2 border-[#00443E] bg-[#CAE5E0] text-[#223C39]'
                          : answered
                            ? 'bg-[#00443E] text-white'
                            : 'border-2 border-[#00443E] bg-white text-[#191C1C] hover:bg-[#F2F4F2]'
                        }`}
                    >
                      {idx + 1}
                      {flagged ? (
                        <span
                          className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#A30E0E] ring-2 ring-white"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-1.5 border-t border-[#ECEEED] pt-3 text-center">
                <div className="rounded-lg border border-[#BEC9C6]/60 bg-[#F8FAF8] p-2">
                  <p className="text-[11px] text-[#3F4947]">Đã làm</p>
                  <p className="font-display text-base font-bold tabular-nums text-[#00443E]">
                    {answeredCount}/{payload.questions.length}
                  </p>
                </div>
                <div className="rounded-lg border border-[#BEC9C6]/60 bg-[#F8FAF8] p-2">
                  <p className="text-[11px] text-[#3F4947]">Chưa làm</p>
                  <p className="font-display text-base font-bold tabular-nums text-[#A30E0E]">
                    {unansweredCount}
                  </p>
                </div>
                <div className="rounded-lg border border-[#BEC9C6]/60 bg-[#F8FAF8] p-2">
                  <p className="text-[11px] text-[#3F4947]">Đánh dấu</p>
                  <p className="font-display text-base font-bold tabular-nums text-[#191C1C]">
                    {flaggedIds.length}
                  </p>
                </div>
              </div>

              {unansweredCount > 0 ? (
                <div
                  className="mt-3 flex items-start gap-2 rounded-xl border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3 py-2.5 text-xs leading-relaxed text-[#93000A]"
                  data-testid="unanswered-callout"
                >
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#A30E0E]" aria-hidden="true" />
                  <span>
                    Bạn còn{' '}
                    <strong className="font-mono font-bold tabular-nums">
                      {unansweredCount}
                    </strong>{' '}
                    câu chưa chọn đáp án ({unansweredPreviewText}).
                  </span>
                </div>
              ) : null}

              <button
                type="button"
                onClick={handleOpenSubmitDialog}
                className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Nộp bài ngay ({answeredCount}/{payload.questions.length})
              </button>
            </aside>
          </div>

          {/* Mobile Sticky Thumb Navigation Bar */}
          <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#BEC9C6]/70 bg-white/95 px-4 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
            <div className="mx-auto flex max-w-xl items-center justify-between gap-2">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => handleNavigateToQuestion(currentIndex - 1)}
                aria-label="Câu trước"
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-lg border border-[#BEC9C6]/60 bg-[#F2F4F2] px-3.5 text-xs font-semibold text-[#00443E] active:bg-[#ECEEED] disabled:opacity-40 whitespace-nowrap"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Trước</span>
              </button>

              {!isLastQuestion ? (
                <>
                  <button
                    type="button"
                    onClick={handleOpenSubmitDialog}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6]/85 bg-white px-3.5 text-xs font-semibold text-[#191C1C] active:bg-[#F2F4F2] whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                    <span>Nộp bài</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigateToQuestion(currentIndex + 1)}
                    aria-label="Câu tiếp theo"
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg bg-[#00443E] px-5 text-sm font-semibold text-white active:bg-[#0B5D56] whitespace-nowrap"
                  >
                    <span>Câu tiếp</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6]/85 bg-white px-3.5 text-xs font-semibold tabular-nums text-[#191C1C] active:bg-[#F2F4F2] whitespace-nowrap"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                    <span>
                      {answeredCount}/{payload.questions.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenSubmitDialog}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-5 text-sm font-semibold text-white active:bg-[#0B5D56] whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Nộp bài ({answeredCount}/{payload.questions.length})
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Mobile Question Navigator Bottom Sheet */}
          {drawerOpen ? (
            <div
              className="fixed inset-0 z-50 flex items-end overscroll-contain bg-[#191C1C]/45 backdrop-blur-[2px] lg:hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Danh sách câu hỏi"
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setDrawerOpen(false);
                }
              }}
            >
              <div
                ref={sheetPanelRef}
                tabIndex={-1}
                className="flex max-h-[82dvh] w-full flex-col overscroll-contain rounded-t-xl border-t border-[#BEC9C6]/80 bg-white px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none"
              >
                <div
                  className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-[#BEC9C6]"
                  aria-hidden="true"
                />

                <div className="flex shrink-0 items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#191C1C]">
                      Tổng hợp bài làm
                    </h2>
                    <p className="text-xs text-[#3F4947] tabular-nums">
                      Đã trả lời {answeredCount}/{payload.questions.length} ·
                      Đánh dấu {flaggedIds.length}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    aria-label="Đóng danh sách câu hỏi"
                    className="flex h-10 w-10 items-center justify-center rounded-full text-[#3F4947] hover:bg-[#F2F4F2]"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {/* Sheet filter bar */}
                <div
                  className="mt-3 grid shrink-0 grid-cols-3 gap-1 rounded-lg border border-[#BEC9C6]/65 bg-[#F2F4F2] p-1"
                  role="group"
                  aria-label="Lọc danh sách câu hỏi"
                >
                  <button
                    type="button"
                    onClick={() => setSheetFilter('all')}
                    className={`min-h-[40px] rounded-md px-2 text-xs font-semibold tabular-nums transition-colors ${sheetFilter === 'all'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947]'
                      }`}
                  >
                    Tất cả ({payload.questions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetFilter('unanswered')}
                    className={`min-h-[40px] rounded-md px-2 text-xs font-semibold tabular-nums transition-colors ${sheetFilter === 'unanswered'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947]'
                      }`}
                  >
                    Chưa làm ({unansweredCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSheetFilter('flagged')}
                    className={`min-h-[40px] rounded-md px-2 text-xs font-semibold tabular-nums transition-colors ${sheetFilter === 'flagged'
                        ? 'bg-white text-[#00443E] shadow-xs'
                        : 'text-[#3F4947]'
                      }`}
                  >
                    Xem lại ({flaggedIds.length})
                  </button>
                </div>

                {/* Scrollable Question Grid */}
                <div className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain py-1">
                  {filteredSheetQuestions.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#3F4947]">
                      Không có câu hỏi nào trong mục này.
                    </p>
                  ) : (
                    <div className="grid grid-cols-5 gap-2">
                      {filteredSheetQuestions.map(({ q, idx }) => {
                        const answered = selections[q.id] != null;
                        const flagged = flaggedIds.includes(q.id);
                        const isCurrent = idx === currentIndex;
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => {
                              handleNavigateToQuestion(idx);
                              setDrawerOpen(false);
                            }}
                            aria-label={`Câu ${idx + 1}${answered ? ', đã trả lời' : ', chưa trả lời'}${flagged ? ', đã đánh dấu' : ''}`}
                            className={`relative flex h-12 items-center justify-center rounded-lg font-mono text-base font-semibold tabular-nums transition-colors ${isCurrent
                                ? 'border-2 border-[#00443E] bg-[#CAE5E0] text-[#223C39]'
                                : answered
                                  ? 'bg-[#00443E] text-white'
                                  : 'border-2 border-[#00443E] bg-white text-[#191C1C]'
                              }`}
                          >
                            {idx + 1}
                            {flagged ? (
                              <span
                                className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-[#A30E0E] ring-2 ring-white"
                                aria-hidden="true"
                              />
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Legend + Pinned Submit CTA */}
                <div className="mt-3 shrink-0 space-y-3 border-t border-[#ECEEED] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#3F4947]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded-xs border-2 border-[#00443E] bg-[#CAE5E0]" aria-hidden="true" />
                      Đang xem
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#00443E]" aria-hidden="true" />
                      Đã làm
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="inline-block h-2.5 w-2.5 rounded-xs border-2 border-[#00443E] bg-white" aria-hidden="true" />
                      Chưa làm
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#A30E0E]" aria-hidden="true" />
                      Đánh dấu
                    </span>
                  </div>

                  {unansweredCount > 0 ? (
                    <div
                      className="flex items-start gap-2 rounded-xl border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3 py-2 text-xs leading-relaxed text-[#93000A]"
                      data-testid="unanswered-callout"
                    >
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#A30E0E]" aria-hidden="true" />
                      <span>
                        Bạn còn{' '}
                        <strong className="font-mono font-bold tabular-nums">
                          {unansweredCount}
                        </strong>{' '}
                        câu chưa chọn đáp án ({unansweredPreviewText}).
                      </span>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleOpenSubmitDialog}
                    className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-[15px] font-semibold text-white active:bg-[#0B5D56]"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Nộp bài ngay ({answeredCount}/{payload.questions.length})
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <ConfirmDialog
            open={submitOpen}
            title="Xác nhận nộp bài?"
            description={
              answeredCount < payload.questions.length
                ? `Bạn mới trả lời ${answeredCount}/${payload.questions.length} câu (còn ${unansweredCount} câu chưa chọn: ${unansweredPreviewText}). Sau khi nộp bài sẽ không thể chỉnh sửa đáp án.`
                : `Bạn đã trả lời đủ ${answeredCount}/${payload.questions.length} câu. Xác nhận nộp bài để chấm điểm và xem kết quả.`
            }
            confirmLabel="Xác nhận nộp bài"
            busy={submitting}
            onConfirm={() => void handleConfirmSubmit()}
            onCancel={() => {
              if (!submitting) {
                setSubmitOpen(false);
              }
            }}
          >
            {submitError || autosave.failedQuestionIds.length > 0 ? (
              <div
                className="rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 p-3 text-xs text-[#93000A]"
                role="alert"
              >
                <p>
                  {submitError ??
                    'Có câu trả lời chưa được lưu thành công. Hệ thống sẽ thử lưu lại trước khi nộp; nếu vẫn lỗi, bài làm sẽ chưa được nộp.'}
                </p>
                <button
                  type="button"
                  onClick={() => void handleRetrySave()}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-1 font-semibold underline"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Thử lưu lại ngay
                </button>
              </div>
            ) : null}
          </ConfirmDialog>
        </div>
      ) : null}
    </AppShell>
  );
}
