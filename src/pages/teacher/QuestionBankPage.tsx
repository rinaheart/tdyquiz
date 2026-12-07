import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BookOpen,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppServices } from '../../app/providers';
import { MarkdownContent } from '../../components/common/MarkdownContent';
import { ModalDialog } from '../../components/common/ModalDialog';
import {
  PaginationControls,
  PaginationToolbar,
} from '../../components/common/PaginationBar';
import {
  DemoModeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  Course,
  CourseLesson,
  Difficulty,
  ManagedQuestion,
  QuestionImportPreview,
  QuestionOption,
  QuestionStatus,
  TopicWithStats,
} from '../../types/domain';
import { formatDifficultyLabel } from '../../utils/format';
import {
  DEFAULT_PAGE_SIZE,
  normalizePageSize,
  paginateItems,
} from '../../utils/pagination';

const QB_PAGE_SIZE_STORAGE_KEY = 'tdyquiz.qb.pageSize';

function readStoredPageSize(): number {
  try {
    const stored = window.localStorage.getItem(QB_PAGE_SIZE_STORAGE_KEY);
    return normalizePageSize(stored, DEFAULT_PAGE_SIZE);
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

function getQuestionStatusBadge(status: QuestionStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'published':
      return {
        label: 'Đã xuất bản',
        className: 'bg-[#EBF5F3] text-[#0B5D56]',
      };
    case 'draft':
      return {
        label: 'Bản nháp',
        className: 'bg-[#FEF3C7] text-[#B45309]',
      };
    case 'archived':
      return {
        label: 'Đã lưu trữ',
        className: 'bg-[#F3F4F6] text-[#4B5563]',
      };
  }
}

export function QuestionBankPage() {
  const { user, dataService } = useAppServices();
  const isOwner = user?.role === 'owner';

  const [questions, setQuestions] = useState<ManagedQuestion[]>([]);
  const [topics, setTopics] = useState<TopicWithStats[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [courseFilter, setCourseFilter] = useState('all');
  const [lessonFilter, setLessonFilter] = useState('all');
  const [topicFilter, setTopicFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | Difficulty>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | QuestionStatus>('all');
  const [tagFilter, setTagFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Pagination (default 10 questions/page, user-configurable)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(readStoredPageSize);
  const questionListTopRef = useRef<HTMLDivElement | null>(null);

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<ManagedQuestion | null>(null);
  const [qTopicId, setQTopicId] = useState('');
  const [qDifficulty, setQDifficulty] = useState<Difficulty>('easy');
  const [qStem, setQStem] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [qCorrectId, setQCorrectId] = useState('A');
  const [qExplanation, setQExplanation] = useState('');
  const [qStatus, setQStatus] = useState<QuestionStatus>('published');
  const [qExternalCode, setQExternalCode] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Import modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('json');
  const [importCourseId, setImportCourseId] = useState('');
  const [importDefaultTopicId, setImportDefaultTopicId] = useState('');
  const [importContent, setImportContent] = useState('');
  const [previewResult, setPreviewResult] = useState<QuestionImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const importIdempotencyRef = useRef<{ signature: string; key: string } | null>(null);

  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [courseList, topicList, questionList] = await Promise.all([
        dataService.listTeacherCourses().catch(() => [] as Course[]),
        dataService.listTopics(),
        dataService.listTeacherQuestions({
          courseId: courseFilter !== 'all' ? courseFilter : undefined,
          lessonId: lessonFilter !== 'all' ? lessonFilter : undefined,
          topicId: topicFilter !== 'all' ? topicFilter : undefined,
          difficulty: difficultyFilter !== 'all' ? difficultyFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          tag: tagFilter.trim() || undefined,
          search: debouncedSearch || undefined,
        }),
      ]);
      setCourses(courseList);
      setTopics(topicList);
      setQuestions(questionList);
      setQTopicId((prev) => prev || topicList[0]?.id || '');
      setImportCourseId((prev) => prev || courseList[0]?.id || '');
      setImportDefaultTopicId((prev) => prev || topicList[0]?.id || '');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể tải ngân hàng câu hỏi.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    dataService,
    courseFilter,
    lessonFilter,
    topicFilter,
    difficultyFilter,
    statusFilter,
    tagFilter,
    debouncedSearch,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [
    courseFilter,
    lessonFilter,
    topicFilter,
    difficultyFilter,
    statusFilter,
    tagFilter,
    debouncedSearch,
  ]);

  const paginatedQuestions = useMemo(
    () => paginateItems(questions, currentPage, pageSize),
    [questions, currentPage, pageSize],
  );

  // Keep currentPage in bounds if items are deleted on the last page
  useEffect(() => {
    if (paginatedQuestions.page !== currentPage) {
      setCurrentPage(paginatedQuestions.page);
    }
  }, [paginatedQuestions.page, currentPage]);

  const handlePageSizeChange = useCallback((nextSize: number) => {
    const normalized = normalizePageSize(nextSize, DEFAULT_PAGE_SIZE);
    setPageSize(normalized);
    setCurrentPage(1);
    try {
      window.localStorage.setItem(QB_PAGE_SIZE_STORAGE_KEY, String(normalized));
    } catch {
      // Ignore storage quota / private-mode restrictions
    }
  }, []);

  const handlePageChange = useCallback((nextPage: number) => {
    setCurrentPage(nextPage);
    questionListTopRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }, []);

  const topicMap = useMemo(
    () => new Map(topics.map((t) => [t.id, t])),
    [topics]
  );

  const openCreateModal = () => {
    setEditingQuestion(null);
    setQTopicId(topicFilter !== 'all' ? topicFilter : topics[0]?.id ?? '');
    setQDifficulty('easy');
    setQStem('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setQCorrectId('A');
    setQExplanation('');
    setQStatus('published');
    setQExternalCode('');
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (q: ManagedQuestion) => {
    setEditingQuestion(q);
    setQTopicId(q.topicId);
    setQDifficulty(q.difficulty);
    setQStem(q.stem);
    setOptA(q.options.find((o) => o.id.toUpperCase() === 'A')?.text ?? q.options[0]?.text ?? '');
    setOptB(q.options.find((o) => o.id.toUpperCase() === 'B')?.text ?? q.options[1]?.text ?? '');
    setOptC(q.options.find((o) => o.id.toUpperCase() === 'C')?.text ?? q.options[2]?.text ?? '');
    setOptD(q.options.find((o) => o.id.toUpperCase() === 'D')?.text ?? q.options[3]?.text ?? '');
    setQCorrectId(q.correctOptionId.toUpperCase());
    setQExplanation(q.explanation);
    setQStatus(q.status);
    setQExternalCode(q.externalCode ?? '');
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setNotice(null);

    const options: QuestionOption[] = [
      { id: 'A', text: optA.trim() },
      { id: 'B', text: optB.trim() },
      { id: 'C', text: optC.trim() },
      { id: 'D', text: optD.trim() },
    ];

    if (!qTopicId || !qStem.trim() || options.some((o) => !o.text) || !qExplanation.trim()) {
      setFormError('Vui lòng điền đầy đủ chủ đề, câu hỏi, 4 phương án A-D và giải thích.');
      return;
    }

    try {
      setSavingForm(true);
      if (editingQuestion) {
        const updated = await dataService.updateQuestion(editingQuestion.id, {
          topicId: qTopicId,
          difficulty: qDifficulty,
          stem: qStem.trim(),
          options,
          correctOptionId: qCorrectId,
          explanation: qExplanation.trim(),
          status: qStatus,
          externalCode: qExternalCode.trim() || undefined,
        });
        setNotice(`Đã cập nhật câu hỏi (phiên bản v${updated.version}).`);
      } else {
        await dataService.createQuestion({
          topicId: qTopicId,
          difficulty: qDifficulty,
          stem: qStem.trim(),
          options,
          correctOptionId: qCorrectId,
          explanation: qExplanation.trim(),
          status: qStatus,
          externalCode: qExternalCode.trim() || undefined,
        });
        setNotice('Đã tạo câu hỏi mới vào ngân hàng câu hỏi.');
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Không thể lưu câu hỏi.'
      );
    } finally {
      setSavingForm(false);
    }
  };

  const handlePublish = async (id: string) => {
    setNotice(null);
    try {
      await dataService.publishQuestion(id);
      setNotice('Đã xuất bản câu hỏi.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xuất bản câu hỏi.');
    }
  };

  const selectedCourseObj = useMemo(
    () => courses.find((c) => c.id === courseFilter) ?? null,
    [courses, courseFilter],
  );
  const availableCourseLessons: CourseLesson[] = useMemo(
    () => selectedCourseObj?.courseLessons ?? [],
    [selectedCourseObj],
  );

  const handleDeleteQuestion = async (q: ManagedQuestion) => {
    setNotice(null);
    setError(null);
    try {
      await dataService.deleteQuestion(q.id);
      setNotice(`Đã xóa câu hỏi${q.externalCode ? ` ${q.externalCode}` : ''}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa câu hỏi.');
    }
  };

  const handleArchive = async (id: string) => {
    setNotice(null);
    try {
      await dataService.archiveQuestion(id);
      setNotice('Đã lưu trữ câu hỏi.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu trữ câu hỏi.');
    }
  };

  const insertSampleTemplate = (format: 'csv' | 'json') => {
    const sampleTopic = topics[0]?.id ?? 'topic-1';
    setImportFormat(format);
    setPreviewResult(null);
    setImportError(null);
    if (format === 'csv') {
      setImportContent(
        [
          'external_code,topic_id,difficulty,stem,option_a,option_b,option_c,option_d,correct_option_id,explanation,status',
          `SAMPLE-01,${sampleTopic},easy,"Thành phần nào chiếm tỷ lệ áp suất riêng phần cao nhất trong không khí khô?","Nitơ (~78%)","Oxy (~21%)","CO2 (~0.04%)","Argon (~0.93%)",A,"Nitơ chiếm khoảng 78% thể tích khí quyển khô.",published`,
        ].join('\n')
      );
    } else {
      setImportContent(
        JSON.stringify(
          [
            {
              externalCode: 'SAMPLE-JSON-01',
              topicId: sampleTopic,
              difficulty: 'medium',
              stem: 'Cấu trúc nào thực hiện trực tiếp trao đổi khí qua màng hô hấp?',
              options: [
                { id: 'A', text: 'Khí quản' },
                { id: 'B', text: 'Phế quản gốc' },
                { id: 'C', text: 'Phế nang' },
                { id: 'D', text: 'Thanh quản' },
              ],
              correctOptionId: 'C',
              explanation: 'Trao đổi khí xảy ra tại màng phế nang - mao mạch.',
              status: 'published',
            },
          ],
          null,
          2
        )
      );
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportFormat(file.name.toLowerCase().endsWith('.json') ? 'json' : 'csv');
    setImportContent(text);
    setPreviewResult(null);
    setImportError(null);
    e.target.value = '';
  };

  const handlePreviewImport = async () => {
    setImportError(null);
    if (!importContent.trim()) {
      setImportError('Vui lòng dán nội dung hoặc chọn tệp CSV/JSON.');
      return;
    }
    try {
      setPreviewing(true);
      const result = await dataService.previewQuestionImport({
        format: importFormat,
        content: importContent,
        ...(importCourseId ? { courseId: importCourseId } : {}),
        ...(importDefaultTopicId ? { defaultTopicId: importDefaultTopicId } : {}),
      });
      setPreviewResult(result);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Không thể phân tích nội dung nhập.'
      );
    } finally {
      setPreviewing(false);
    }
  };

  const handleCommitImport = async () => {
    setImportError(null);
    setImportProgress(null);
    try {
      setCommitting(true);
      const signature = `${importFormat}::${importCourseId}::${importDefaultTopicId}::${importContent}`;
      if (importIdempotencyRef.current?.signature !== signature) {
        importIdempotencyRef.current = {
          signature,
          key: crypto.randomUUID(),
        };
      }
      const idempotencyKey = importIdempotencyRef.current.key;
      const res = await dataService.commitQuestionImport(
        {
          format: importFormat,
          content: importContent,
          ...(importCourseId ? { courseId: importCourseId } : {}),
          ...(importDefaultTopicId ? { defaultTopicId: importDefaultTopicId } : {}),
          idempotencyKey,
        },
        {
          onProgress: (p) => {
            setImportProgress(
              `Đang nhập phần ${p.chunkIndex}/${p.totalChunks} (${p.importedSoFar} câu đã ghi)...`,
            );
          },
        },
      );
      importIdempotencyRef.current = null;
      setImportOpen(false);
      setPreviewResult(null);
      setImportProgress(null);
      setImportContent('');
      const lessonBreakdown = res.lessonStats && res.lessonStats.length > 0
        ? ` · Theo bài: ${res.lessonStats
            .map((ls) => `${ls.lessonCode} (+${ls.insertedCount}/↻${ls.updatedCount})`)
            .join(', ')}`
        : '';
      setNotice(
        `Đã nhập ${res.importedCount}/${res.totalRows} câu hỏi` +
          (res.insertedCount !== undefined || res.updatedCount !== undefined
            ? ` (${res.insertedCount ?? 0} thêm mới, ${res.updatedCount ?? 0} cập nhật)`
            : '') +
          ` (${res.skippedInvalidCount} dòng lỗi bị bỏ qua)${lessonBreakdown}.`,
      );
      await loadData();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Không thể nhập dữ liệu vào ngân hàng câu hỏi.'
      );
    } finally {
      setCommitting(false);
    }
  };

  return (
    <AppShell pageTitle="Ngân hàng câu hỏi">
      <div className="space-y-6">
        <DemoModeBanner compact />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#172422]">
              Ngân hàng câu hỏi & Nhập CSV/JSON
            </h1>
            <p className="mt-1 text-sm text-[#5A6B68]">
              Quản lý câu hỏi theo chủ đề, độ khó, trạng thái xuất bản và nhập
              hàng loạt qua CSV hoặc JSON.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setImportError(null);
                setPreviewResult(null);
                setImportDefaultTopicId(
                  topicFilter !== 'all' ? topicFilter : topics[0]?.id ?? '',
                );
                setImportOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#DFE6E3] bg-white px-4 py-2 text-sm font-medium text-[#172422] hover:bg-[#F6F8F7]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Nhập CSV / JSON
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Tạo câu hỏi mới
            </button>
          </div>
        </div>

        {/* Course -> Lesson (B01..B08) Hierarchy Strip */}
        {courses.length > 0 ? (
          <section className="space-y-3 rounded-xl border border-[#DFE6E3] bg-white p-3.5 sm:p-4">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#172422]">
                <BookOpen className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                Học phần
              </span>
              <div className="no-scrollbar flex snap-x items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setCourseFilter('all');
                    setLessonFilter('all');
                  }}
                  className={`min-h-[44px] shrink-0 snap-start rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    courseFilter === 'all'
                      ? 'bg-[#0B5D56] text-white'
                      : 'border border-[#DFE6E3] bg-white text-[#5A6B68] hover:text-[#172422]'
                  }`}
                >
                  Tất cả Học phần
                </button>
                {courses.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCourseFilter(c.id);
                      setLessonFilter('all');
                    }}
                    className={`min-h-[44px] shrink-0 snap-start rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                      courseFilter === c.id
                        ? 'bg-[#0B5D56] text-white'
                        : 'border border-[#DFE6E3] bg-white text-[#5A6B68] hover:text-[#172422]'
                    }`}
                  >
                    {c.code} ({c.questionCount ?? 0})
                  </button>
                ))}
              </div>
            </div>

            {availableCourseLessons.length > 0 ? (
              <div className="space-y-2 border-t border-[#EBF0EE] pt-3">
                <span className="block text-xs font-medium text-[#5A6B68]">
                  Bài học
                </span>
                <div className="no-scrollbar flex snap-x items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap">
                  <button
                    type="button"
                    onClick={() => setLessonFilter('all')}
                    className={`min-h-[44px] shrink-0 snap-start rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap ${
                      lessonFilter === 'all'
                        ? 'border border-[#C6E4DC] bg-[#EBF5F3] text-[#0B5D56]'
                        : 'bg-[#F6F8F7] text-[#5A6B68] hover:text-[#172422]'
                    }`}
                  >
                    Tất cả bài
                  </button>
                  {availableCourseLessons.map((les) => (
                    <button
                      key={les.id}
                      type="button"
                      onClick={() => setLessonFilter(les.id)}
                      className={`min-h-[44px] shrink-0 snap-start rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap tabular-nums ${
                        lessonFilter === les.id
                          ? 'border border-[#C6E4DC] bg-[#EBF5F3] text-[#0B5D56]'
                          : 'bg-[#F6F8F7] text-[#5A6B68] hover:text-[#172422]'
                      }`}
                    >
                      <span className="font-mono font-bold">{les.lessonCode}</span> · {les.lessonName} ({les.questionCount})
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Filter Bar */}
        <section className="grid gap-3 rounded-xl border border-[#DFE6E3] bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label
              htmlFor="qb-filter-topic"
              className="block text-xs font-medium text-[#5A6B68]"
            >
              Chủ đề
            </label>
            <select
              id="qb-filter-topic"
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-2 text-base focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
            >
              <option value="all">Tất cả chủ đề</option>
              {topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="qb-filter-difficulty"
              className="block text-xs font-medium text-[#5A6B68]"
            >
              Độ khó
            </label>
            <select
              id="qb-filter-difficulty"
              value={difficultyFilter}
              onChange={(e) =>
                setDifficultyFilter(e.target.value as 'all' | Difficulty)
              }
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-2 text-base focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
            >
              <option value="all">Tất cả độ khó</option>
              <option value="easy">Dễ (Easy)</option>
              <option value="medium">Trung bình (Medium)</option>
              <option value="hard">Khó (Hard)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="qb-filter-status"
              className="block text-xs font-medium text-[#5A6B68]"
            >
              Trạng thái
            </label>
            <select
              id="qb-filter-status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | QuestionStatus)
              }
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-2 text-base focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="published">Đã xuất bản</option>
              <option value="draft">Bản nháp</option>
              <option value="archived">Đã lưu trữ</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="qb-filter-tag"
              className="block text-xs font-medium text-[#5A6B68]"
            >
              Lọc theo Tag
            </label>
            <input
              id="qb-filter-tag"
              type="text"
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              placeholder="mon-dth, bang-so-lieu..."
              className="mt-1 min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-2 text-base placeholder:text-[#5A6B68] focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="qb-filter-search"
              className="block text-xs font-medium text-[#5A6B68]"
            >
              Tìm kiếm câu hỏi / mã
            </label>
            <div className="relative mt-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6B68]"
                aria-hidden="true"
              />
              <input
                id="qb-filter-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nội dung hoặc external_code..."
                className="min-h-[44px] w-full rounded-lg border border-[#DFE6E3] bg-white pl-9 pr-3 py-2 text-base placeholder:text-[#5A6B68] focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20 sm:text-sm"
              />
            </div>
          </div>
        </section>

        {notice ? (
          <div
            className="flex items-center gap-2 rounded-lg border border-[#C6E4DC] bg-[#EBF5F3] px-4 py-3 text-sm text-[#0B5D56]"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        ) : null}

        {loading ? (
          <LoadingState label="Đang tải danh sách câu hỏi..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : questions.length === 0 ? (
          <EmptyState
            title="Chưa có câu hỏi phù hợp"
            description="Thử điều chỉnh bộ lọc hoặc nhấn 'Tạo câu hỏi mới' / 'Nhập CSV / JSON' để bổ sung vào ngân hàng."
          />
        ) : (
          <div ref={questionListTopRef} className="scroll-mt-20 space-y-4">
            <PaginationToolbar
              totalItems={paginatedQuestions.totalItems}
              startIndex={paginatedQuestions.startIndex}
              endIndex={paginatedQuestions.endIndex}
              page={paginatedQuestions.page}
              totalPages={paginatedQuestions.totalPages}
              pageSize={paginatedQuestions.pageSize}
              onPageSizeChange={handlePageSizeChange}
            />

            {paginatedQuestions.items.map((q, indexOnPage) => {
              const badge = getQuestionStatusBadge(q.status);
              const topic = topicMap.get(q.topicId);
              const globalNumber = paginatedQuestions.startIndex + indexOnPage;
              return (
                <article
                  key={q.id}
                  data-testid="bank-question-card"
                  data-external-code={q.externalCode ?? ''}
                  className="min-w-0 rounded-[20px] border border-[#BEC9C6]/65 bg-white p-4 sm:p-5"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-bold tabular-nums text-[#00443E]">
                        #{globalNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-medium ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="rounded-full bg-[#F2F4F2] px-2.5 py-0.5 font-medium text-[#191C1C]">
                        {formatDifficultyLabel(q.difficulty)}
                      </span>
                      <span className="font-mono text-[#3F4947]">
                        v{q.version}
                      </span>
                      {q.externalCode ? (
                        <span className="rounded bg-[#F2F4F2] px-2 py-0.5 font-mono text-[#3F4947]">
                          {q.externalCode}
                        </span>
                      ) : null}
                      {topic ? (
                        <span className="text-[#3F4947]">· {topic.title}</span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(q)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DFE6E3] bg-white px-3.5 py-2 text-xs font-medium text-[#172422] hover:bg-[#F6F8F7] sm:min-h-[38px]"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Sửa
                      </button>
                      {q.status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => void handlePublish(q.id)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#0B5D56] bg-white px-3.5 py-2 text-xs font-medium text-[#0B5D56] hover:bg-[#EBF5F3] sm:min-h-[38px]"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          Xuất bản
                        </button>
                      ) : null}
                      {q.status !== 'archived' ? (
                        <button
                          type="button"
                          onClick={() => void handleArchive(q.id)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#DFE6E3] bg-white px-3.5 py-2 text-xs font-medium text-[#5A6B68] hover:bg-[#F6F8F7] sm:min-h-[38px]"
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          Lưu trữ
                        </button>
                      ) : null}
                      {isOwner || q.createdByRole !== 'owner' ? (
                        <button
                          type="button"
                          onClick={() => void handleDeleteQuestion(q)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#F5C6C6] bg-white px-3.5 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] sm:min-h-[38px]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Xóa
                        </button>
                      ) : (
                        <span
                          title="Giảng viên không được phép xóa câu hỏi do Owner đưa lên"
                          className="inline-flex min-h-[44px] items-center rounded-lg border border-[#EBF0EE] bg-[#F6F8F7] px-2.5 text-[11px] text-[#8A9996] sm:min-h-[38px]"
                        >
                          Khóa (Owner)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 text-sm font-medium text-[#172422]">
                    <MarkdownContent content={q.stem} compact />
                  </div>

                  {q.tags && q.tags.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {q.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`rounded border px-2 py-0.5 font-mono text-[11px] ${tag === 'test-table'
                              ? 'border-[#C6E4DC] bg-[#EBF5F3] font-medium text-[#0B5D56]'
                              : 'border-[#EBF0EE] bg-[#F6F8F7] text-[#5A6B68]'
                            }`}
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt) => {
                      const isCorrect =
                        opt.id.toUpperCase() === q.correctOptionId.toUpperCase();
                      return (
                        <li
                          key={opt.id}
                          className={`rounded-lg border px-3 py-2 text-xs ${isCorrect
                              ? 'border-[#0B5D56] bg-[#EBF5F3] font-medium text-[#0B5D56]'
                              : 'border-[#EBF0EE] bg-[#F6F8F7] text-[#5A6B68]'
                            }`}
                        >
                          <span className="font-mono font-semibold">
                            {opt.id}.
                          </span>{' '}
                          {opt.text}
                        </li>
                      );
                    })}
                  </ul>

                  <div className="mt-3 text-xs text-[#5A6B68]">
                    <p className="font-semibold text-[#172422]">Giải thích:</p>
                    <div className="mt-0.5">
                      <MarkdownContent content={q.explanation} compact />
                    </div>
                  </div>
                </article>
              );
            })}

            <PaginationControls
              page={paginatedQuestions.page}
              totalPages={paginatedQuestions.totalPages}
              totalItems={paginatedQuestions.totalItems}
              startIndex={paginatedQuestions.startIndex}
              endIndex={paginatedQuestions.endIndex}
              onPageChange={handlePageChange}
            />
          </div>
        )}
      </div>

      {/* Create / Edit Question Modal */}
      <ModalDialog
        open={formOpen}
        title={editingQuestion ? 'Chỉnh sửa câu hỏi' : 'Tạo câu hỏi mới'}
        onClose={() => setFormOpen(false)}
        busy={savingForm}
        maxWidthClass="max-w-2xl"
        closeLabel="Đóng biểu mẫu câu hỏi"
      >
        <form
          onSubmit={(e) => void handleSaveQuestion(e)}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="qb-q-topic"
                className="block text-xs font-medium text-[#172422]"
              >
                Chủ đề *
              </label>
              <select
                id="qb-q-topic"
                value={qTopicId}
                onChange={(e) => setQTopicId(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-2 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              >
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="qb-q-difficulty"
                className="block text-xs font-medium text-[#172422]"
              >
                Độ khó *
              </label>
              <select
                id="qb-q-difficulty"
                value={qDifficulty}
                onChange={(e) => setQDifficulty(e.target.value as Difficulty)}
                className="mt-1 min-h-[42px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-2 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              >
                <option value="easy">Dễ (Easy)</option>
                <option value="medium">Trung bình (Medium)</option>
                <option value="hard">Khó (Hard)</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="qb-q-stem"
              className="block text-xs font-medium text-[#172422]"
            >
              Nội dung câu hỏi (Stem) *
            </label>
            <textarea
              id="qb-q-stem"
              rows={3}
              required
              value={qStem}
              onChange={(e) => setQStem(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#DFE6E3] px-3 py-2 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="qb-opt-a"
                className="block text-xs font-medium text-[#172422]"
              >
                Phương án A *
              </label>
              <input
                id="qb-opt-a"
                type="text"
                required
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              />
            </div>
            <div>
              <label
                htmlFor="qb-opt-b"
                className="block text-xs font-medium text-[#172422]"
              >
                Phương án B *
              </label>
              <input
                id="qb-opt-b"
                type="text"
                required
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              />
            </div>
            <div>
              <label
                htmlFor="qb-opt-c"
                className="block text-xs font-medium text-[#172422]"
              >
                Phương án C *
              </label>
              <input
                id="qb-opt-c"
                type="text"
                required
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              />
            </div>
            <div>
              <label
                htmlFor="qb-opt-d"
                className="block text-xs font-medium text-[#172422]"
              >
                Phương án D *
              </label>
              <input
                id="qb-opt-d"
                type="text"
                required
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="qb-q-correct"
                className="block text-xs font-medium text-[#172422]"
              >
                Đáp án đúng *
              </label>
              <select
                id="qb-q-correct"
                value={qCorrectId}
                onChange={(e) => setQCorrectId(e.target.value)}
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              >
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="qb-q-status"
                className="block text-xs font-medium text-[#172422]"
              >
                Trạng thái
              </label>
              <select
                id="qb-q-status"
                value={qStatus}
                onChange={(e) =>
                  setQStatus(e.target.value as QuestionStatus)
                }
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              >
                <option value="published">Xuất bản ngay</option>
                <option value="draft">Lưu bản nháp</option>
                <option value="archived">Lưu trữ</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="qb-q-code"
                className="block text-xs font-medium text-[#172422]"
              >
                Mã định danh (tùy chọn)
              </label>
              <input
                id="qb-q-code"
                type="text"
                value={qExternalCode}
                onChange={(e) => setQExternalCode(e.target.value)}
                placeholder="VD: RESP-001"
                className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] px-3 py-1.5 font-mono text-sm placeholder:text-[#5A6B68] focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="qb-q-explanation"
              className="block text-xs font-medium text-[#172422]"
            >
              Giải thích đáp án *
            </label>
            <textarea
              id="qb-q-explanation"
              rows={2}
              required
              value={qExplanation}
              onChange={(e) => setQExplanation(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#DFE6E3] px-3 py-2 text-sm focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
            />
          </div>

          {formError ? (
            <div
              className="flex items-start gap-2 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
              role="alert"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="inline-flex min-h-[42px] items-center rounded-lg border border-[#DFE6E3] px-4 py-2 text-sm font-medium text-[#172422] hover:bg-[#F6F8F7]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingForm}
              className="inline-flex min-h-[42px] items-center rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-60"
            >
              {savingForm ? 'Đang lưu...' : 'Lưu câu hỏi'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Bulk CSV / JSON Import Modal */}
      <ModalDialog
        open={importOpen}
        title="Nhập câu hỏi hàng loạt (CSV / JSON)"
        onClose={() => setImportOpen(false)}
        busy={previewing || committing}
        maxWidthClass="max-w-3xl"
        closeLabel="Đóng hộp thoại nhập câu hỏi"
      >

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportFormat('csv');
                    setPreviewResult(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${importFormat === 'csv'
                      ? 'bg-[#0B5D56] text-white'
                      : 'border border-[#DFE6E3] bg-white text-[#5A6B68]'
                    }`}
                >
                  Định dạng CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportFormat('json');
                    setPreviewResult(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium ${importFormat === 'json'
                      ? 'bg-[#0B5D56] text-white'
                      : 'border border-[#DFE6E3] bg-white text-[#5A6B68]'
                    }`}
                >
                  Định dạng JSON
                </button>
                <button
                  type="button"
                  onClick={() => insertSampleTemplate(importFormat)}
                  className="rounded-lg border border-[#DFE6E3] px-3 py-1.5 text-xs font-medium text-[#172422] hover:bg-[#F6F8F7]"
                >
                  Chèn mẫu {importFormat.toUpperCase()}
                </button>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#DFE6E3] bg-white px-3 py-1.5 text-xs font-medium text-[#172422] hover:bg-[#F6F8F7]">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Chọn tệp .csv / .json</span>
                <input
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
              </label>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="import-course-id"
                  className="block text-xs font-medium text-[#172422]"
                >
                  Học phần đích (bắt buộc cho JSON 11 cột B01..B08)
                </label>
                <select
                  id="import-course-id"
                  value={importCourseId}
                  onChange={(e) => {
                    setImportCourseId(e.target.value);
                    setPreviewResult(null);
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none"
                >
                  <option value="">-- Nhập theo topic_id thủ công (Legacy) --</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.title} ({c.courseLessons?.length ?? 0} bài)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="import-default-topic"
                  className="block text-xs font-medium text-[#172422]"
                >
                  Chủ đề mặc định (khi không chọn Học phần đích)
                </label>
                <select
                  id="import-default-topic"
                  disabled={Boolean(importCourseId)}
                  value={importDefaultTopicId}
                  onChange={(e) => {
                    setImportDefaultTopicId(e.target.value);
                    setPreviewResult(null);
                  }}
                  className="mt-1 min-h-[40px] w-full rounded-lg border border-[#DFE6E3] bg-white px-3 py-1.5 text-sm focus:border-[#0B5D56] focus:outline-none disabled:bg-[#F6F8F7] disabled:opacity-60"
                >
                  <option value="">-- Yêu cầu tệp chỉ định topic_id --</option>
                  {topics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.id})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label htmlFor="import-content-textarea" className="sr-only">
              Nội dung CSV hoặc JSON câu hỏi
            </label>
            <textarea
              id="import-content-textarea"
              rows={8}
              value={importContent}
              onChange={(e) => {
                setImportContent(e.target.value);
                setPreviewResult(null);
              }}
              placeholder={
                importFormat === 'csv'
                  ? 'external_code,topic_id,difficulty,stem,option_a,option_b,option_c,option_d,correct_option_id,explanation,status (hoặc mẫu 18 cột có question_text, correct_option, topic, tags)'
                  : '[{"topicId":"...","difficulty":"easy","stem":"...","options":[...],"correctOptionId":"A","explanation":"..."}]'
              }
              className="mt-3 w-full rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-3 font-mono text-xs text-[#172422] placeholder:text-[#5A6B68] focus:border-[#0B5D56] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
            />

            <p className="mt-2 text-xs text-[#5A6B68]">
              Hỗ trợ chuẩn RFC-4180 (UTF-8 BOM, ngoặc kép escape &quot;&quot;, cả
              ký tự \n tường minh lẫn xuống dòng trong ô), bảng số liệu GFM
              Markdown và tự động chia lô tối đa 40 câu kèm khóa idempotency.
            </p>

            {importProgress ? (
              <div
                className="mt-3 rounded-lg border border-[#C6E4DC] bg-[#EBF5F3] px-3 py-2 text-xs font-medium text-[#0B5D56]"
                role="status"
              >
                {importProgress}
              </div>
            ) : null}

            {importError ? (
              <div
                className="mt-3 flex items-start gap-2 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{importError}</span>
              </div>
            ) : null}

            {previewResult ? (
              <div className="mt-4 rounded-lg border border-[#DFE6E3] bg-[#F6F8F7] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#172422]">
                    Kết quả kiểm tra ({previewResult.totalRows} dòng)
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-[#0B5D56]">
                      Hợp lệ: {previewResult.validCount}
                    </span>
                    <span className="font-medium text-[#B91C1C]">
                      Lỗi: {previewResult.invalidCount}
                    </span>
                  </div>
                </div>
                {previewResult.missingLessons && previewResult.missingLessons.length > 0 ? (
                  <div className="mt-2 rounded-md border border-[#F5C6C6] bg-[#FEF2F2] p-2.5 text-xs text-[#991B1B]">
                    <p className="font-semibold">
                      Từ chối atomic: Thiếu {previewResult.missingLessons.length} bài học trong Học phần:
                    </p>
                    <p className="mt-1 font-mono">
                      {previewResult.missingLessons
                        .slice(0, 8)
                        .map((m) => `[${m.externalCode}, ${m.topic}]`)
                        .join(', ')}
                    </p>
                  </div>
                ) : null}
                <div className="mt-3 max-h-48 space-y-2 overflow-y-auto">
                  {previewResult.rows.map((row) => (
                    <div
                      key={row.rowNumber}
                      className={`rounded-md border px-3 py-2 text-xs ${row.isValid
                          ? 'border-[#C6E4DC] bg-white text-[#172422]'
                          : 'border-[#F5C6C6] bg-[#FEF2F2] text-[#991B1B]'
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span>
                          Dòng {row.rowNumber}
                          {row.externalCode ? ` [${row.externalCode}]` : ''}:{' '}
                          {row.stemPreview || '(Trống)'}
                        </span>
                        <span>{row.isValid ? 'Hợp lệ' : 'Lỗi'}</span>
                      </div>
                      {row.errors.length > 0 ? (
                        <p className="mt-1 text-[11px]">
                          {row.errors.join(' · ')}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="inline-flex min-h-[42px] items-center rounded-lg border border-[#DFE6E3] px-4 py-2 text-sm font-medium text-[#172422] hover:bg-[#F6F8F7]"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={previewing}
                onClick={() => void handlePreviewImport()}
                className="inline-flex min-h-[42px] items-center rounded-lg border border-[#0B5D56] bg-white px-4 py-2 text-sm font-medium text-[#0B5D56] hover:bg-[#EBF5F3] disabled:opacity-50"
              >
                {previewing ? 'Đang kiểm tra...' : 'Xem trước & Kiểm tra'}
              </button>
              <button
                type="button"
                disabled={
                  committing ||
                  !previewResult ||
                  previewResult.validCount === 0
                }
                onClick={() => void handleCommitImport()}
                className="inline-flex min-h-[42px] items-center rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white hover:bg-[#084741] disabled:opacity-50"
              >
                {committing
                  ? 'Đang nhập câu hỏi...'
                  : `Nhập ${previewResult?.validCount ?? 0} câu hợp lệ`}
              </button>
            </div>
      </ModalDialog>
    </AppShell>
  );
}
