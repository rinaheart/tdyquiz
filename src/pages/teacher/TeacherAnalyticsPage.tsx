import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  BookOpen,
  ChevronRight,
  Download,
  Filter,
  GraduationCap,
  Layers,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { buildAnalyticsStudentsCsv } from '../../../shared/domain/analytics';
import { useAppServices } from '../../app/providers';
import { ModalDialog } from '../../components/common/ModalDialog';
import { PaginationControls } from '../../components/common/PaginationBar';
import {
  DemoModeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  AnalyticsFilterParams,
  AnalyticsModeFilter,
  AnalyticsStudentSortField,
  AnalyticsStudentStatusFilter,
  LessonAnalyticsRow,
  StudentAnalyticsBucket,
  StudentAnalyticsRow,
  TeacherAnalyticsOverviewResponse,
  TeacherAnalyticsStudentDetailResponse,
  TeacherAnalyticsStudentsResponse,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

type AnalyticsTab = 'courses' | 'sections' | 'classes' | 'students';

const MODE_OPTIONS: Array<{ value: AnalyticsModeFilter; label: string }> = [
  { value: 'practice', label: 'Ôn tập' },
  { value: 'exam', label: 'Kiểm tra' },
  { value: 'all', label: 'Tất cả' },
];

const DAYS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Toàn bộ' },
  { value: '7', label: '7 ngày qua' },
  { value: '30', label: '30 ngày qua' },
];

const STATUS_BADGE_MAP: Record<
  StudentAnalyticsBucket,
  { label: string; badgeClass: string }
> = {
  not_started: {
    label: 'Chưa ôn',
    badgeClass: 'bg-[#F2F4F2] text-[#3F4947] border border-[#BEC9C6]/80',
  },
  at_risk: {
    label: 'Cần chú ý',
    badgeClass: 'bg-[#FFDAD6] text-[#93000A] border border-[#FFDAD6]',
  },
  progressing: {
    label: 'Đang tiến bộ',
    badgeClass: 'bg-[#FFF3EE] text-[#602E19] border border-[#602E19]/20',
  },
  passed: {
    label: 'Đạt chuẩn',
    badgeClass: 'bg-[#CAE5E0] text-[#00443E] border border-[#CAE5E0]',
  },
};

function getAccuracyTone(percent: number | null): {
  textClass: string;
  barClass: string;
  pillClass: string;
} {
  if (percent === null) {
    return {
      textClass: 'text-[#3F4947]',
      barClass: 'bg-[#BEC9C6]',
      pillClass: 'bg-[#F2F4F2] text-[#3F4947]',
    };
  }
  if (percent >= 80) {
    return {
      textClass: 'text-[#00443E]',
      barClass: 'bg-[#00443E]',
      pillClass: 'bg-[#CAE5E0] text-[#00443E]',
    };
  }
  if (percent >= 50) {
    return {
      textClass: 'text-[#602E19]',
      barClass: 'bg-[#7C442E]',
      pillClass: 'bg-[#FFF3EE] text-[#602E19]',
    };
  }
  return {
    textClass: 'text-[#A30E0E]',
    barClass: 'bg-[#A30E0E]',
    pillClass: 'bg-[#FFDAD6] text-[#93000A]',
  };
}

function formatPercentText(val: number | null): string {
  return val === null ? '—' : `${val}%`;
}

export function TeacherAnalyticsPage() {
  const { user, dataService } = useAppServices();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialSectionId = searchParams.get('sectionId') ?? '';
  const initialCourseId = searchParams.get('courseId') ?? '';
  const initialClassId = searchParams.get('studentClassId') ?? '';

  const [courseId, setCourseId] = useState(initialCourseId);
  const [sectionId, setSectionId] = useState(initialSectionId);
  const [studentClassId, setStudentClassId] = useState(initialClassId);
  const [mode, setMode] = useState<AnalyticsModeFilter>('practice');
  const [days, setDays] = useState<number | null>(null);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<AnalyticsTab>(
    initialSectionId ? 'students' : 'courses',
  );

  // Overview + Lessons data
  const [overview, setOverview] = useState<TeacherAnalyticsOverviewResponse | null>(null);
  const [lessons, setLessons] = useState<LessonAnalyticsRow[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // Students tab state
  const [studentStatus, setStudentStatus] = useState<AnalyticsStudentStatusFilter>('all');
  const [studentSearch, setStudentSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<AnalyticsStudentSortField>('accuracy');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [studentPage, setStudentPage] = useState(1);
  const [studentsData, setStudentsData] = useState<TeacherAnalyticsStudentsResponse | null>(
    null,
  );
  const [loadingStudents, setLoadingStudents] = useState(false);

  // Student Detail Drawer / Modal
  const [selectedStudentEmail, setSelectedStudentEmail] = useState<string | null>(null);
  const [studentDetail, setStudentDetail] =
    useState<TeacherAnalyticsStudentDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // CSV export state
  const [exportingCsv, setExportingCsv] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(studentSearch.trim());
      setStudentPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [studentSearch]);

  const filterParams: AnalyticsFilterParams = useMemo(
    () => ({
      courseId: courseId || undefined,
      sectionId: sectionId || undefined,
      studentClassId: studentClassId || undefined,
      mode,
      days,
    }),
    [courseId, sectionId, studentClassId, mode, days],
  );

  const loadOverviewAndLessons = useCallback(async () => {
    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const [ovRes, lesRes] = await Promise.all([
        dataService.getTeacherAnalyticsOverview(filterParams),
        dataService.getTeacherAnalyticsLessons(filterParams),
      ]);
      setOverview(ovRes);
      setLessons(lesRes.lessons);
    } catch (err) {
      setOverviewError(
        err instanceof Error ? err.message : 'Không thể tải dữ liệu thống kê tiến độ.',
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [dataService, filterParams]);

  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    try {
      const res = await dataService.getTeacherAnalyticsStudents({
        ...filterParams,
        status: studentStatus,
        search: debouncedSearch || undefined,
        sortBy,
        sortDir,
        page: studentPage,
        pageSize: 25,
      });
      setStudentsData(res);
    } catch (err) {
      setOverviewError(
        err instanceof Error ? err.message : 'Không thể tải danh sách sinh viên.',
      );
    } finally {
      setLoadingStudents(false);
    }
  }, [
    dataService,
    filterParams,
    studentStatus,
    debouncedSearch,
    sortBy,
    sortDir,
    studentPage,
  ]);

  useEffect(() => {
    void loadOverviewAndLessons();
  }, [loadOverviewAndLessons]);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const handleCourseChange = (nextCourseId: string) => {
    setCourseId(nextCourseId);
    // Reset section if it does not belong to the newly chosen course
    if (nextCourseId && sectionId && overview) {
      const sec = overview.filterOptions.sections.find((s) => s.id === sectionId);
      if (sec && sec.courseId !== nextCourseId) {
        setSectionId('');
      }
    }
    setStudentPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (nextCourseId) nextParams.set('courseId', nextCourseId);
    else nextParams.delete('courseId');
    if (sectionId && nextCourseId) {
      const sec = overview?.filterOptions.sections.find((s) => s.id === sectionId);
      if (sec && sec.courseId !== nextCourseId) nextParams.delete('sectionId');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleSectionChange = (nextSectionId: string) => {
    setSectionId(nextSectionId);
    setStudentPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (nextSectionId) nextParams.set('sectionId', nextSectionId);
    else nextParams.delete('sectionId');
    setSearchParams(nextParams, { replace: true });
  };

  const handleClassChange = (nextClassId: string) => {
    setStudentClassId(nextClassId);
    setStudentPage(1);
  };

  const handleOpenStudentDetail = async (stu: StudentAnalyticsRow) => {
    setSelectedStudentEmail(stu.email);
    setStudentDetail(null);
    setDetailError(null);
    setLoadingDetail(true);
    try {
      const detail = await dataService.getTeacherAnalyticsStudentDetail(
        stu.email,
        filterParams,
      );
      setStudentDetail(detail);
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : 'Không thể tải chi tiết bài học của sinh viên.',
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleSort = (field: AnalyticsStudentSortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'studentCode' || field === 'name' ? 'asc' : 'desc');
    }
    setStudentPage(1);
  };

  const handleExportCsv = async () => {
    if (exportingCsv) return;
    setExportingCsv(true);
    try {
      const allRows: StudentAnalyticsRow[] = [];
      let page = 1;
      let totalPages = 1;
      do {
        const res = await dataService.getTeacherAnalyticsStudents({
          ...filterParams,
          status: studentStatus,
          search: debouncedSearch || undefined,
          sortBy,
          sortDir,
          page,
          pageSize: 100,
        });
        allRows.push(...res.items);
        totalPages = res.totalPages;
        page += 1;
      } while (page <= totalPages);

      const courseLabel = courseId
        ? overview?.filterOptions.courses.find((c) => c.id === courseId)?.code ?? courseId
        : 'TatCaHocPhan';
      const sectionLabel = sectionId
        ? overview?.filterOptions.sections.find((s) => s.id === sectionId)?.code ?? sectionId
        : 'TatCaLHP';
      const modeLabel =
        MODE_OPTIONS.find((m) => m.value === mode)?.label ?? 'Ôn tập';

      const csvContent = buildAnalyticsStudentsCsv(allRows, {
        scopeLabel: `${courseLabel} / ${sectionLabel}`,
        modeLabel,
      });

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `tdyquiz-tien-do-${courseLabel}-${sectionLabel}-${stamp}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  };

  const availableSections = useMemo(() => {
    const list = overview?.filterOptions.sections ?? [];
    if (!courseId) return list;
    return list.filter((s) => s.courseId === courseId);
  }, [overview, courseId]);

  const activeFilterCount =
    (courseId ? 1 : 0) +
    (sectionId ? 1 : 0) +
    (studentClassId ? 1 : 0) +
    (days !== null ? 1 : 0) +
    (mode !== 'practice' ? 1 : 0);

  const mobileFilterSummary = useMemo(() => {
    const parts: string[] = [];
    const modeLabel = MODE_OPTIONS.find((m) => m.value === mode)?.label ?? 'Ôn tập';
    parts.push(modeLabel);
    if (courseId) {
      const c = overview?.filterOptions.courses.find((item) => item.id === courseId);
      parts.push(c?.code ?? '1 học phần');
    }
    if (sectionId) {
      const s = overview?.filterOptions.sections.find((item) => item.id === sectionId);
      parts.push(s?.code ?? '1 LHP');
    }
    if (studentClassId) {
      const sc = overview?.filterOptions.studentClasses.find(
        (item) => item.id === studentClassId,
      );
      parts.push(sc?.code ?? '1 lớp SV');
    }
    if (days !== null) {
      parts.push(`${days} ngày qua`);
    } else if (parts.length === 1) {
      parts.push('Tất cả HP · Toàn bộ');
    }
    return parts.join(' · ');
  }, [mode, courseId, sectionId, studentClassId, days, overview]);

  const handleResetFilters = () => {
    setCourseId('');
    setSectionId('');
    setStudentClassId('');
    setMode('practice');
    setDays(null);
    setStudentPage(1);
    setSearchParams({}, { replace: true });
  };

  const scopeBadgeText =
    user?.role === 'owner'
      ? 'Toàn hệ thống (Owner)'
      : 'Theo LHP được phân công';

  return (
    <AppShell
      pageTitle="Tiến độ ôn tập"
      mobileBackTo="/teacher"
      mobileBackLabel="Quản trị"
      compactMainPadding
    >
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <DemoModeBanner compact />

        {/* Page Header */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#00443E]">
                {scopeBadgeText}
              </span>
              <span className="hidden text-xs font-medium text-[#3F4947] sm:inline">
                Tỷ lệ đúng tính theo tổng số câu trả lời đúng / tổng câu đã làm
              </span>
            </div>
            <h1 className="mt-1 font-display text-xl font-bold tracking-tight text-[#191C1C] sm:mt-1.5 sm:text-2xl">
              Theo dõi tiến độ &amp; tỷ lệ đúng SV
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                void loadOverviewAndLessons();
                void loadStudents();
              }}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:bg-[#F2F4F2] sm:min-h-[40px] sm:flex-none sm:px-3.5"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Làm mới</span>
            </button>
            <button
              type="button"
              disabled={exportingCsv || loadingOverview}
              onClick={() => void handleExportCsv()}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56] disabled:opacity-50 sm:min-h-[40px] sm:flex-none sm:px-4"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{exportingCsv ? 'Đang xuất…' : 'Xuất CSV'}</span>
            </button>
          </div>
        </div>

        {/* Filter Bar: Mobile 1-Line Summary + Bottom Sheet, Desktop Horizontal */}
        <section
          aria-label="Bộ lọc thống kê"
          className="rounded-xl border border-[#BEC9C6]/70 bg-white p-2.5 sm:p-4"
        >
          {/* Mobile Compact Summary Row */}
          <div className="flex items-center justify-between gap-2 lg:hidden">
            <div className="min-w-0 flex-1 pl-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-[#3F4947]">
                Đang xem
              </p>
              <p className="truncate text-xs font-semibold text-[#191C1C]">
                {mobileFilterSummary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              aria-expanded={mobileFilterOpen}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3.5 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:bg-[#F2F4F2]"
            >
              <Filter className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
              <span>
                Bộ lọc{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>
          </div>

          {/* Desktop Horizontal Filter Bar */}
          <div className="hidden lg:flex lg:items-center lg:justify-between lg:gap-2">
            <div
              role="group"
              aria-label="Chế độ bài làm"
              className="inline-flex shrink-0 rounded-lg border border-[#BEC9C6]/80 bg-[#F8FAF8] p-1"
            >
              {MODE_OPTIONS.map((opt) => {
                const active = mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setMode(opt.value);
                      setStudentPage(1);
                    }}
                    className={`min-h-[36px] rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#00443E] text-white shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2">
              <select
                aria-label="Lọc theo Học phần"
                value={courseId}
                onChange={(e) => handleCourseChange(e.target.value)}
                className="min-h-[40px] max-w-[170px] rounded-lg border border-[#BEC9C6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#191C1C]"
              >
                <option value="">Tất cả Học phần</option>
                {(overview?.filterOptions.courses ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo Lớp học phần"
                value={sectionId}
                onChange={(e) => handleSectionChange(e.target.value)}
                className="min-h-[40px] max-w-[160px] rounded-lg border border-[#BEC9C6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#191C1C]"
              >
                <option value="">Tất cả LHP</option>
                {availableSections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo Lớp sinh viên"
                value={studentClassId}
                onChange={(e) => handleClassChange(e.target.value)}
                className="min-h-[40px] max-w-[140px] rounded-lg border border-[#BEC9C6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#191C1C]"
              >
                <option value="">Tất cả Lớp SV</option>
                {(overview?.filterOptions.studentClasses ?? []).map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.code} — {sc.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Khoảng thời gian"
                value={days === null ? 'all' : String(days)}
                onChange={(e) => {
                  const v = e.target.value;
                  setDays(v === '7' ? 7 : v === '30' ? 30 : null);
                  setStudentPage(1);
                }}
                className="min-h-[40px] rounded-lg border border-[#BEC9C6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#191C1C]"
              >
                {DAYS_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {loadingOverview && !overview ? (
          <LoadingState label="Đang tổng hợp dữ liệu tiến độ ôn tập…" />
        ) : overviewError ? (
          <ErrorState message={overviewError} />
        ) : overview ? (
          <>
            {/* 4 Core KPI Cards (2x2 Mobile, 4-col Desktop) */}
            <section
              aria-label="Chỉ số tổng hợp"
              className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4"
            >
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">% Đúng</p>
                <p
                  className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                    getAccuracyTone(overview.kpi.weightedAccuracyPercent).textClass
                  }`}
                >
                  {formatPercentText(overview.kpi.weightedAccuracyPercent)}
                </p>
                <p className="mt-1 truncate text-[11px] text-[#3F4947] tabular-nums">
                  {overview.kpi.totalCorrectAnswers.toLocaleString('vi-VN')}/
                  {overview.kpi.totalQuestionsAnswered.toLocaleString('vi-VN')} câu đúng
                </p>
              </div>

              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">Tỷ lệ tham gia</p>
                <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#00443E]">
                  {overview.kpi.participationRatePercent}%
                </p>
                <p className="mt-1 truncate text-[11px] text-[#3F4947] tabular-nums">
                  {overview.kpi.participatedStudents}/{overview.kpi.totalStudents} SV ·{' '}
                  {overview.kpi.totalSubmittedAttempts} lượt
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setStudentStatus('not_started');
                  setStudentPage(1);
                  setActiveTab('students');
                }}
                className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 text-left transition-colors hover:border-[#602E19]/40 hover:bg-[#FFF3EE]/40 sm:p-4"
              >
                <p className="text-xs font-medium text-[#3F4947]">Chưa bắt đầu</p>
                <p
                  className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                    overview.kpi.notStartedStudents > 0
                      ? 'text-[#602E19]'
                      : 'text-[#00443E]'
                  }`}
                >
                  {overview.kpi.notStartedStudents}
                </p>
                <p className="mt-1 truncate text-[11px] font-medium text-[#602E19] tabular-nums">
                  SV chưa ôn · Xem DS
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStudentStatus('at_risk');
                  setStudentPage(1);
                  setActiveTab('students');
                }}
                className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 text-left transition-colors hover:border-[#A30E0E]/40 hover:bg-[#FFDAD6]/30 sm:p-4"
              >
                <p className="text-xs font-medium text-[#3F4947]">Cần chú ý</p>
                <p
                  className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${
                    overview.kpi.atRiskStudentsCount > 0
                      ? 'text-[#A30E0E]'
                      : 'text-[#00443E]'
                  }`}
                >
                  {overview.kpi.atRiskStudentsCount}
                </p>
                <p className="mt-1 truncate text-[11px] text-[#3F4947] tabular-nums">
                  Đạt ≥80%:{' '}
                  <span className="font-semibold text-[#00443E]">
                    {formatPercentText(overview.kpi.passRatePercent)}
                  </span>
                </p>
              </button>
            </section>

            {/* Segmented View Tabs (Sticky scrollable on mobile) */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-xl border border-[#BEC9C6]/70 bg-white p-1.5">
              {(
                [
                  {
                    id: 'courses',
                    label: 'Học phần & Bài học',
                    icon: BookOpen,
                  },
                  {
                    id: 'sections',
                    label: `Theo LHP (${overview.bySection.length})`,
                    icon: Layers,
                  },
                  {
                    id: 'classes',
                    label: `Theo Lớp SV (${overview.byStudentClass.length})`,
                    icon: GraduationCap,
                  },
                  {
                    id: 'students',
                    label: `Sinh viên (${studentsData?.summaryCounts.all ?? overview.kpi.totalStudents})`,
                    icon: Users,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:min-h-[40px] ${
                      active
                        ? 'bg-[#00443E] text-white'
                        : 'text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* TAB 1: Courses & Lessons */}
            {activeTab === 'courses' ? (
              <div className="space-y-5">
                {overview.attentionLessons.length > 0 ? (
                  <section className="rounded-xl border border-[#602E19]/25 bg-[#FFF3EE]/60 p-4 sm:p-5">
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-[#602E19]"
                        aria-hidden="true"
                      />
                      <h2 className="text-sm font-bold text-[#602E19]">
                        Bài học có tỷ lệ đúng thấp cần chú ý
                      </h2>
                    </div>
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {overview.attentionLessons.map((les) => {
                        const tone = getAccuracyTone(les.weightedAccuracyPercent);
                        return (
                          <div
                            key={les.topicId}
                            className="rounded-lg border border-[#BEC9C6]/70 bg-white p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded bg-[#F2F4F2] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#00443E]">
                                {les.courseCode} · {les.lessonCode}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                              >
                                {formatPercentText(les.weightedAccuracyPercent)}
                              </span>
                            </div>
                            <p className="mt-1.5 line-clamp-2 text-xs font-semibold text-[#191C1C]">
                              {les.lessonName}
                            </p>
                            <p className="mt-1 text-[11px] text-[#3F4947] tabular-nums">
                              {les.participatedStudents}/{les.totalStudents} SV ·{' '}
                              {les.submittedAttemptsCount} lượt
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {/* By Course Table / Cards */}
                <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                  <h2 className="text-base font-bold text-[#191C1C]">
                    Tổng hợp theo Học phần ({overview.byCourse.length})
                  </h2>
                  {overview.byCourse.length === 0 ? (
                    <div className="mt-3">
                      <EmptyState
                        title="Chưa có Học phần trong phạm vi"
                        description="Chưa có Học phần hoặc Lớp học phần nào được phân công cho tài khoản này."
                      />
                    </div>
                  ) : (
                    <>
                      <div className="mt-3 divide-y divide-[#ECEEED] md:hidden">
                        {overview.byCourse.map((c) => {
                          const tone = getAccuracyTone(c.weightedAccuracyPercent);
                          return (
                            <div key={c.courseId} className="space-y-2 py-3.5 first:pt-1 last:pb-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-mono text-xs font-bold text-[#00443E]">
                                    {c.courseCode}
                                  </span>
                                  <p className="text-sm font-semibold text-[#191C1C]">
                                    {c.courseTitle}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                                >
                                  {formatPercentText(c.weightedAccuracyPercent)}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEED]">
                                <div
                                  className={`h-full rounded-full ${tone.barClass}`}
                                  style={{ width: `${c.weightedAccuracyPercent ?? 0}%` }}
                                />
                              </div>
                              <p className="text-xs text-[#3F4947] tabular-nums">
                                Tham gia: {c.participatedStudents}/{c.totalStudents} (
                                {c.participationRatePercent}%) · {c.submittedAttemptsCount} lượt ·{' '}
                                Đạt: {formatPercentText(c.passRatePercent)}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3 hidden overflow-x-auto md:block">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#BEC9C6]/70 text-[11px] font-semibold uppercase tracking-wide text-[#3F4947]">
                              <th className="py-2.5 pr-3">Học phần</th>
                              <th className="px-3 py-2.5 text-right">LHP / Bài</th>
                              <th className="px-3 py-2.5 text-right">SV tham gia</th>
                              <th className="px-3 py-2.5 text-right">Lượt nộp</th>
                              <th className="px-3 py-2.5 text-right">% Đúng (tổng câu)</th>
                              <th className="px-3 py-2.5 text-right">Điểm cao nhất TB</th>
                              <th className="py-2.5 pl-3 text-right">Tỷ lệ đạt</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECEEED]">
                            {overview.byCourse.map((c) => {
                              const tone = getAccuracyTone(c.weightedAccuracyPercent);
                              return (
                                <tr key={c.courseId} className="hover:bg-[#F8FAF8]">
                                  <td className="py-3 pr-3">
                                    <p className="font-mono text-xs font-bold text-[#00443E]">
                                      {c.courseCode}
                                    </p>
                                    <p className="text-xs font-semibold text-[#191C1C]">
                                      {c.courseTitle}
                                    </p>
                                  </td>
                                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#3F4947]">
                                    {c.sectionsCount} LHP · {c.lessonsCount} bài
                                  </td>
                                  <td className="px-3 py-3 text-right font-mono tabular-nums">
                                    <span className="font-semibold text-[#191C1C]">
                                      {c.participatedStudents}/{c.totalStudents}
                                    </span>{' '}
                                    <span className="text-[#3F4947]">
                                      ({c.participationRatePercent}%)
                                    </span>
                                  </td>
                                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                                    {c.submittedAttemptsCount}
                                  </td>
                                  <td className="px-3 py-3 text-right">
                                    <span
                                      className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                                    >
                                      {formatPercentText(c.weightedAccuracyPercent)}
                                    </span>
                                  </td>
                                  <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[#191C1C]">
                                    {formatPercentText(c.avgBestScorePercent)}
                                  </td>
                                  <td className="py-3 pl-3 text-right font-mono font-semibold tabular-nums text-[#00443E]">
                                    {formatPercentText(c.passRatePercent)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </section>

                {/* Lesson Breakdown */}
                <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                  <h2 className="text-base font-bold text-[#191C1C]">
                    Chi tiết theo từng bài học ({lessons.length})
                  </h2>
                  {lessons.length === 0 ? (
                    <p className="mt-2 text-xs text-[#3F4947]">
                      Chưa có bài học nào trong bộ lọc hiện tại.
                    </p>
                  ) : (
                    <>
                      <div className="mt-3 divide-y divide-[#ECEEED] md:hidden">
                        {lessons.map((les) => {
                          const tone = getAccuracyTone(les.weightedAccuracyPercent);
                          return (
                            <div key={les.topicId} className="space-y-1.5 py-3 first:pt-1 last:pb-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-mono text-[11px] font-bold text-[#00443E]">
                                    {les.courseCode} · {les.lessonCode}
                                  </span>
                                  <p className="text-xs font-semibold text-[#191C1C]">
                                    {les.lessonName}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                                >
                                  {formatPercentText(les.weightedAccuracyPercent)}
                                </span>
                              </div>
                              <p className="text-[11px] text-[#3F4947] tabular-nums">
                                Bao phủ: {les.participatedStudents}/{les.totalStudents} SV (
                                {les.participationRatePercent}%) · {les.submittedAttemptsCount} lượt ·{' '}
                                Cao nhất TB: {formatPercentText(les.avgBestScorePercent)}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-3 hidden overflow-x-auto md:block">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#BEC9C6]/70 text-[11px] font-semibold uppercase tracking-wide text-[#3F4947]">
                              <th className="py-2.5 pr-3">Bài học</th>
                              <th className="px-3 py-2.5 text-right">SV đã ôn</th>
                              <th className="px-3 py-2.5 text-right">Lượt nộp</th>
                              <th className="px-3 py-2.5 text-right">Câu đúng / Tổng</th>
                              <th className="px-3 py-2.5 text-right">% Đúng (tổng câu)</th>
                              <th className="px-3 py-2.5 text-right">Cao nhất TB</th>
                              <th className="py-2.5 pl-3 text-right">Đạt ≥ 80%</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECEEED]">
                            {lessons.map((les) => {
                              const tone = getAccuracyTone(les.weightedAccuracyPercent);
                              return (
                                <tr key={les.topicId} className="hover:bg-[#F8FAF8]">
                                  <td className="py-2.5 pr-3">
                                    <div className="flex items-center gap-2">
                                      <span className="rounded bg-[#F2F4F2] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#00443E]">
                                        {les.courseCode} · {les.lessonCode}
                                      </span>
                                      <span className="font-semibold text-[#191C1C]">
                                        {les.lessonName}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                    {les.participatedStudents}/{les.totalStudents} (
                                    {les.participationRatePercent}%)
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                                    {les.submittedAttemptsCount}
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#3F4947]">
                                    {les.totalCorrectAnswers}/{les.totalQuestionsAnswered}
                                  </td>
                                  <td className="px-3 py-2.5 text-right">
                                    <span
                                      className={`inline-flex rounded-full px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                                    >
                                      {formatPercentText(les.weightedAccuracyPercent)}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                                    {formatPercentText(les.avgBestScorePercent)}
                                  </td>
                                  <td className="py-2.5 pl-3 text-right font-mono font-semibold tabular-nums text-[#00443E]">
                                    {formatPercentText(les.passRatePercent)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </section>
              </div>
            ) : null}

            {/* TAB 2: By Course Section (LHP) */}
            {activeTab === 'sections' ? (
              <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                <h2 className="text-base font-bold text-[#191C1C]">
                  Tiến độ theo Lớp học phần ({overview.bySection.length})
                </h2>
                {overview.bySection.length === 0 ? (
                  <div className="mt-3">
                    <EmptyState
                      title="Chưa có Lớp học phần"
                      description="Không tìm thấy LHP phù hợp với bộ lọc hoặc quyền phụ trách."
                    />
                  </div>
                ) : (
                  <>
                    <div className="mt-3 divide-y divide-[#ECEEED] md:hidden">
                      {overview.bySection.map((sec) => {
                        const tone = getAccuracyTone(sec.weightedAccuracyPercent);
                        return (
                          <div key={sec.sectionId} className="space-y-2 py-3.5 first:pt-1 last:pb-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-mono text-xs font-bold text-[#00443E]">
                                  {sec.sectionCode} · {sec.courseCode}
                                </span>
                                <p className="text-sm font-semibold text-[#191C1C]">
                                  {sec.sectionName}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                              >
                                {formatPercentText(sec.weightedAccuracyPercent)}
                              </span>
                            </div>
                            <p className="text-xs text-[#3F4947] tabular-nums">
                              Đã ôn: {sec.participatedStudents}/{sec.totalStudents} (
                              {sec.participationRatePercent}%) · Chưa ôn: {sec.notStartedStudents} ·
                              Cần chú ý: {sec.atRiskStudentsCount}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                handleSectionChange(sec.sectionId);
                                setActiveTab('students');
                              }}
                              className="inline-flex min-h-[44px] items-center gap-1 text-xs font-semibold text-[#00443E] underline"
                            >
                              <span>Xem danh sách SV của LHP</span>
                              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-3 hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#BEC9C6]/70 text-[11px] font-semibold uppercase tracking-wide text-[#3F4947]">
                            <th className="py-2.5 pr-3">Lớp học phần</th>
                            <th className="px-3 py-2.5 text-right">Đã ôn / Sĩ số</th>
                            <th className="px-3 py-2.5 text-right">Chưa ôn</th>
                            <th className="px-3 py-2.5 text-right">TB lượt/SV</th>
                            <th className="px-3 py-2.5 text-right">% Đúng (tổng câu)</th>
                            <th className="px-3 py-2.5 text-right">Cao nhất TB</th>
                            <th className="px-3 py-2.5 text-right">Đạt / Cần chú ý</th>
                            <th className="py-2.5 pl-3 text-right">Chi tiết</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEEED]">
                          {overview.bySection.map((sec) => {
                            const tone = getAccuracyTone(sec.weightedAccuracyPercent);
                            return (
                              <tr key={sec.sectionId} className="hover:bg-[#F8FAF8]">
                                <td className="py-3 pr-3">
                                  <p className="font-mono text-xs font-bold text-[#00443E]">
                                    {sec.sectionCode}{' '}
                                    <span className="font-normal text-[#3F4947]">
                                      ({sec.courseCode})
                                    </span>
                                  </p>
                                  <p className="font-semibold text-[#191C1C]">
                                    {sec.sectionName}
                                  </p>
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums">
                                  {sec.participatedStudents}/{sec.totalStudents} (
                                  {sec.participationRatePercent}%)
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[#602E19]">
                                  {sec.notStartedStudents}
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums">
                                  {sec.avgAttemptsPerStudent}
                                </td>
                                <td className="px-3 py-3 text-right">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                                  >
                                    {formatPercentText(sec.weightedAccuracyPercent)}
                                  </span>
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                                  {formatPercentText(sec.avgBestScorePercent)}
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums">
                                  <span className="font-semibold text-[#00443E]">
                                    {formatPercentText(sec.passRatePercent)}
                                  </span>{' '}
                                  /{' '}
                                  <span className="font-semibold text-[#A30E0E]">
                                    {sec.atRiskStudentsCount}
                                  </span>
                                </td>
                                <td className="py-3 pl-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSectionChange(sec.sectionId);
                                      setActiveTab('students');
                                    }}
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[#BEC9C6] bg-white px-2.5 py-1 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]"
                                  >
                                    <span>Xem SV</span>
                                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            ) : null}

            {/* TAB 3: By Student Class (Lớp SV) */}
            {activeTab === 'classes' ? (
              <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                <h2 className="text-base font-bold text-[#191C1C]">
                  Tiến độ theo Lớp sinh viên ({overview.byStudentClass.length})
                </h2>
                {overview.byStudentClass.length === 0 ? (
                  <div className="mt-3">
                    <EmptyState
                      title="Chưa có dữ liệu Lớp SV"
                      description="Chưa có sinh viên thuộc Lớp SV nào trong phạm vi bộ lọc."
                    />
                  </div>
                ) : (
                  <>
                    <div className="mt-3 divide-y divide-[#ECEEED] md:hidden">
                      {overview.byStudentClass.map((sc) => {
                        const tone = getAccuracyTone(sc.weightedAccuracyPercent);
                        return (
                          <div
                            key={sc.studentClassId}
                            className="space-y-2 py-3.5 first:pt-1 last:pb-1"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <span className="font-mono text-xs font-bold text-[#00443E]">
                                  {sc.studentClassCode}
                                </span>
                                <p className="text-sm font-semibold text-[#191C1C]">
                                  {sc.studentClassName}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                              >
                                {formatPercentText(sc.weightedAccuracyPercent)}
                              </span>
                            </div>
                            <p className="text-xs text-[#3F4947] tabular-nums">
                              Tham gia: {sc.participatedStudents}/{sc.totalStudents} (
                              {sc.participationRatePercent}%) · {sc.submittedAttemptsCount} lượt ·
                              Cần chú ý: {sc.atRiskStudentsCount}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-3 hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#BEC9C6]/70 text-[11px] font-semibold uppercase tracking-wide text-[#3F4947]">
                            <th className="py-2.5 pr-3">Lớp sinh viên</th>
                            <th className="px-3 py-2.5 text-right">Đã ôn / Sĩ số</th>
                            <th className="px-3 py-2.5 text-right">Chưa ôn</th>
                            <th className="px-3 py-2.5 text-right">Lượt nộp</th>
                            <th className="px-3 py-2.5 text-right">% Đúng (tổng câu)</th>
                            <th className="px-3 py-2.5 text-right">Cao nhất TB</th>
                            <th className="py-2.5 pl-3 text-right">Đạt / Cần chú ý</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEEED]">
                          {overview.byStudentClass.map((sc) => {
                            const tone = getAccuracyTone(sc.weightedAccuracyPercent);
                            return (
                              <tr key={sc.studentClassId} className="hover:bg-[#F8FAF8]">
                                <td className="py-3 pr-3">
                                  <p className="font-mono text-xs font-bold text-[#00443E]">
                                    {sc.studentClassCode}
                                  </p>
                                  <p className="font-semibold text-[#191C1C]">
                                    {sc.studentClassName}
                                  </p>
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums">
                                  {sc.participatedStudents}/{sc.totalStudents} (
                                  {sc.participationRatePercent}%)
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[#602E19]">
                                  {sc.notStartedStudents}
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                                  {sc.submittedAttemptsCount}
                                </td>
                                <td className="px-3 py-3 text-right">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                                  >
                                    {formatPercentText(sc.weightedAccuracyPercent)}
                                  </span>
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                                  {formatPercentText(sc.avgBestScorePercent)}
                                </td>
                                <td className="py-3 pl-3 text-right font-mono tabular-nums">
                                  <span className="font-semibold text-[#00443E]">
                                    {formatPercentText(sc.passRatePercent)}
                                  </span>{' '}
                                  /{' '}
                                  <span className="font-semibold text-[#A30E0E]">
                                    {sc.atRiskStudentsCount}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            ) : null}

            {/* TAB 4: Student Drill-down */}
            {activeTab === 'students' ? (
              <section className="space-y-3.5 rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:space-y-4 sm:p-5">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                  <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
                    {(
                      [
                        {
                          id: 'all',
                          label: `Tất cả (${studentsData?.summaryCounts.all ?? 0})`,
                        },
                        {
                          id: 'not_started',
                          label: `Chưa ôn (${studentsData?.summaryCounts.not_started ?? 0})`,
                        },
                        {
                          id: 'at_risk',
                          label: `Cần chú ý (${studentsData?.summaryCounts.at_risk ?? 0})`,
                        },
                        {
                          id: 'progressing',
                          label: `Đang tiến bộ (${studentsData?.summaryCounts.progressing ?? 0})`,
                        },
                        {
                          id: 'passed',
                          label: `Đạt chuẩn (${studentsData?.summaryCounts.passed ?? 0})`,
                        },
                      ] as const
                    ).map((st) => {
                      const active = studentStatus === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => {
                            setStudentStatus(st.id);
                            setStudentPage(1);
                          }}
                          className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-[36px] ${
                            active
                              ? 'bg-[#00443E] text-white'
                              : 'border border-[#BEC9C6]/80 bg-[#F8FAF8] text-[#3F4947] hover:bg-[#F2F4F2]'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#3F4947]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Tìm MSSV, họ tên, email…"
                      aria-label="Tìm kiếm sinh viên"
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] pr-3 pl-9 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none sm:min-h-[40px] sm:text-xs"
                    />
                  </div>
                </div>

                {loadingStudents && !studentsData ? (
                  <LoadingState label="Đang tải danh sách sinh viên…" />
                ) : !studentsData || studentsData.items.length === 0 ? (
                  <EmptyState
                    title="Không có sinh viên phù hợp"
                    description="Thử bỏ bớt bộ lọc hoặc chọn trạng thái khác."
                  />
                ) : (
                  <>
                    {/* Mobile 3-Line Student Cards (Zero horizontal table scrolling) */}
                    <div className="space-y-2.5 md:hidden">
                      {studentsData.items.map((stu) => {
                        const tone = getAccuracyTone(stu.weightedAccuracyPercent);
                        const statusMeta = STATUS_BADGE_MAP[stu.statusBucket];
                        return (
                          <button
                            key={stu.email}
                            type="button"
                            onClick={() => void handleOpenStudentDetail(stu)}
                            className="flex w-full min-w-0 flex-col gap-2 rounded-xl border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3.5 text-left transition-colors active:bg-[#F2F4F2]"
                          >
                            {/* Line 1: Name + MSSV + Status Badge */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-[#191C1C]">
                                  {stu.fullName}
                                </p>
                                <p className="mt-0.5 truncate font-mono text-xs text-[#3F4947] tabular-nums">
                                  {stu.studentCode || '—'} · {stu.studentClassCode}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${statusMeta.badgeClass}`}
                              >
                                {statusMeta.label}
                              </span>
                            </div>

                            {/* Line 2: Accuracy % + Attempt Count + Studied Lessons */}
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#3F4947] tabular-nums">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 font-mono text-xs font-bold ${tone.pillClass}`}
                              >
                                Đúng {formatPercentText(stu.weightedAccuracyPercent)}
                              </span>
                              <span>
                                <strong className="font-mono text-[#191C1C]">
                                  {stu.submittedAttemptsCount}
                                </strong>{' '}
                                lượt
                              </span>
                              <span>
                                · Bài:{' '}
                                <strong className="font-mono text-[#191C1C]">
                                  {stu.studiedTopicsCount}/{stu.totalScopeTopicsCount}
                                </strong>
                              </span>
                            </div>

                            {/* Line 3: Tap affordance to open per-lesson breakdown */}
                            <div className="flex items-center justify-between border-t border-[#ECEEED] pt-2 text-xs font-semibold text-[#00443E]">
                              <span>Xem chi tiết từng bài (B01..Bxx)</span>
                              <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#BEC9C6]/70 text-[11px] font-semibold uppercase tracking-wide text-[#3F4947]">
                            <th className="py-2.5 pr-3">
                              <button
                                type="button"
                                onClick={() => handleToggleSort('studentCode')}
                                className="inline-flex items-center gap-1 hover:text-[#00443E]"
                              >
                                <span>Sinh viên</span>
                                <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                            <th className="px-3 py-2.5">Lớp SV / LHP</th>
                            <th className="px-3 py-2.5 text-right">Bài đã ôn</th>
                            <th className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleSort('attempts')}
                                className="inline-flex items-center gap-1 hover:text-[#00443E]"
                              >
                                <span>Lượt nộp</span>
                                <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleSort('accuracy')}
                                className="inline-flex items-center gap-1 hover:text-[#00443E]"
                              >
                                <span>% Đúng (tổng câu)</span>
                                <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                            <th className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleSort('bestScore')}
                                className="inline-flex items-center gap-1 hover:text-[#00443E]"
                              >
                                <span>Cao nhất</span>
                                <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                            <th className="px-3 py-2.5">Trạng thái</th>
                            <th className="py-2.5 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleSort('lastAttemptAt')}
                                className="inline-flex items-center gap-1 hover:text-[#00443E]"
                              >
                                <span>Gần nhất</span>
                                <ArrowDownUp className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEEED]">
                          {studentsData.items.map((stu) => {
                            const tone = getAccuracyTone(stu.weightedAccuracyPercent);
                            const statusMeta = STATUS_BADGE_MAP[stu.statusBucket];
                            return (
                              <tr
                                key={stu.email}
                                onClick={() => void handleOpenStudentDetail(stu)}
                                className="cursor-pointer hover:bg-[#F8FAF8]"
                              >
                                <td className="py-3 pr-3">
                                  <p className="font-semibold text-[#191C1C]">{stu.fullName}</p>
                                  <p className="font-mono text-[11px] text-[#3F4947]">
                                    {stu.studentCode || '—'} · {stu.email}
                                  </p>
                                </td>
                                <td className="px-3 py-3">
                                  <p className="font-mono text-[11px] font-semibold text-[#00443E]">
                                    {stu.studentClassCode}
                                  </p>
                                  <p className="text-[11px] text-[#3F4947]">
                                    {stu.sectionCodes.join(', ') || '—'}
                                  </p>
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums">
                                  {stu.studiedTopicsCount}/{stu.totalScopeTopicsCount}
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums">
                                  {stu.submittedAttemptsCount}
                                </td>
                                <td className="px-3 py-3 text-right">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                                  >
                                    {formatPercentText(stu.weightedAccuracyPercent)}
                                  </span>
                                  {stu.totalQuestionsAnswered > 0 ? (
                                    <p className="mt-0.5 font-mono text-[10px] text-[#3F4947] tabular-nums">
                                      {stu.totalCorrectAnswers}/{stu.totalQuestionsAnswered} câu
                                    </p>
                                  ) : null}
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[#191C1C]">
                                  {formatPercentText(stu.bestScorePercent)}
                                </td>
                                <td className="px-3 py-3">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${statusMeta.badgeClass}`}
                                  >
                                    {statusMeta.label}
                                  </span>
                                </td>
                                <td className="py-3 pl-3 text-right font-mono text-[11px] text-[#3F4947] tabular-nums">
                                  {stu.lastAttemptAt ? formatDateTimeVi(stu.lastAttemptAt) : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <PaginationControls
                      page={studentsData.page}
                      totalPages={studentsData.totalPages}
                      totalItems={studentsData.total}
                      startIndex={(studentsData.page - 1) * studentsData.pageSize + 1}
                      endIndex={Math.min(
                        studentsData.page * studentsData.pageSize,
                        studentsData.total,
                      )}
                      itemLabel="sinh viên"
                      onPageChange={(nextPage) => setStudentPage(nextPage)}
                    />
                  </>
                )}
              </section>
            ) : null}
          </>
        ) : null}
      </div>

      {/* Student Per-Lesson Breakdown Modal/Drawer */}
      <ModalDialog
        open={selectedStudentEmail !== null}
        title={studentDetail ? studentDetail.student.fullName : 'Chi tiết tiến độ sinh viên'}
        description={
          studentDetail
            ? `${studentDetail.student.studentCode || '—'} · ${studentDetail.student.email}`
            : selectedStudentEmail ?? undefined
        }
        maxWidthClass="max-w-2xl"
        onClose={() => {
          setSelectedStudentEmail(null);
          setStudentDetail(null);
          setDetailError(null);
        }}
      >
        {loadingDetail ? (
          <LoadingState label="Đang tải tiến độ từng bài học…" />
        ) : detailError ? (
          <ErrorState message={detailError} />
        ) : studentDetail ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3">
                <p className="text-[11px] text-[#3F4947]">Bài đã ôn</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#191C1C]">
                  {studentDetail.student.studiedTopicsCount}/
                  {studentDetail.student.totalScopeTopicsCount}
                </p>
              </div>
              <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3">
                <p className="text-[11px] text-[#3F4947]">Tổng lượt</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#191C1C]">
                  {studentDetail.student.submittedAttemptsCount}
                </p>
              </div>
              <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3">
                <p className="text-[11px] text-[#3F4947]">% Đúng (tổng câu)</p>
                <p
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    getAccuracyTone(studentDetail.student.weightedAccuracyPercent).textClass
                  }`}
                >
                  {formatPercentText(studentDetail.student.weightedAccuracyPercent)}
                </p>
              </div>
              <div className="rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3">
                <p className="text-[11px] text-[#3F4947]">Điểm cao nhất</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums text-[#00443E]">
                  {formatPercentText(studentDetail.student.bestScorePercent)}
                </p>
              </div>
            </div>

            {studentDetail.lessons.length === 0 ? (
              <p className="text-xs text-[#3F4947]">
                Chưa có bài học nào trong phạm vi LHP của sinh viên này.
              </p>
            ) : (
              <div className="max-h-[52vh] divide-y divide-[#ECEEED] overflow-y-auto overscroll-contain pr-1">
                {studentDetail.lessons.map((les) => {
                  const tone = getAccuracyTone(les.weightedAccuracyPercent);
                  return (
                    <div
                      key={les.topicId}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 whitespace-nowrap rounded bg-[#F2F4F2] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#00443E]">
                            {les.courseCode} · {les.lessonCode}
                          </span>
                          <p className="truncate text-xs font-semibold text-[#191C1C]">
                            {les.lessonName}
                          </p>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#3F4947] tabular-nums">
                          {les.submittedAttemptsCount > 0
                            ? `${les.submittedAttemptsCount} lượt · ${les.totalCorrectAnswers}/${les.totalQuestionsAnswered} câu đúng · Cao nhất: ${formatPercentText(les.bestScorePercent)}`
                            : 'Chưa ôn bài này'}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${tone.pillClass}`}
                      >
                        {formatPercentText(les.weightedAccuracyPercent)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </ModalDialog>

      {/* Mobile Filter Bottom Sheet */}
      <ModalDialog
        open={mobileFilterOpen}
        title="Bộ lọc thống kê tiến độ"
        description="Chọn chế độ, phạm vi lớp học và khoảng thời gian."
        maxWidthClass="max-w-lg"
        closeLabel="Đóng bộ lọc thống kê"
        onClose={() => setMobileFilterOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold text-[#191C1C]">Chế độ bài làm</p>
            <div
              role="group"
              aria-label="Chọn chế độ bài làm"
              className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg border border-[#BEC9C6]/80 bg-[#F8FAF8] p-1"
            >
              {MODE_OPTIONS.map((opt) => {
                const active = mode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setMode(opt.value);
                      setStudentPage(1);
                    }}
                    className={`min-h-[40px] rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[#00443E] text-white shadow-xs'
                        : 'text-[#3F4947] hover:text-[#191C1C]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="analytics-mobile-course"
              className="block text-xs font-semibold text-[#191C1C]"
            >
              Học phần
            </label>
            <select
              id="analytics-mobile-course"
              value={courseId}
              onChange={(e) => handleCourseChange(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base font-medium text-[#191C1C] focus:border-[#00443E] focus:outline-none sm:text-sm"
            >
              <option value="">Tất cả Học phần</option>
              {(overview?.filterOptions.courses ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="analytics-mobile-section"
              className="block text-xs font-semibold text-[#191C1C]"
            >
              Lớp học phần (LHP)
            </label>
            <select
              id="analytics-mobile-section"
              value={sectionId}
              onChange={(e) => handleSectionChange(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base font-medium text-[#191C1C] focus:border-[#00443E] focus:outline-none sm:text-sm"
            >
              <option value="">Tất cả Lớp học phần</option>
              {availableSections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="analytics-mobile-class"
                className="block text-xs font-semibold text-[#191C1C]"
              >
                Lớp sinh viên
              </label>
              <select
                id="analytics-mobile-class"
                value={studentClassId}
                onChange={(e) => handleClassChange(e.target.value)}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base font-medium text-[#191C1C] focus:border-[#00443E] focus:outline-none sm:text-sm"
              >
                <option value="">Tất cả Lớp SV</option>
                {(overview?.filterOptions.studentClasses ?? []).map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.code} — {sc.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="analytics-mobile-days"
                className="block text-xs font-semibold text-[#191C1C]"
              >
                Khoảng thời gian
              </label>
              <select
                id="analytics-mobile-days"
                value={days === null ? 'all' : String(days)}
                onChange={(e) => {
                  const v = e.target.value;
                  setDays(v === '7' ? 7 : v === '30' ? 30 : null);
                  setStudentPage(1);
                }}
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base font-medium text-[#191C1C] focus:border-[#00443E] focus:outline-none sm:text-sm"
              >
                {DAYS_OPTIONS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-[#ECEEED] pt-3">
            <button
              type="button"
              disabled={activeFilterCount === 0}
              onClick={handleResetFilters}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-semibold text-[#3F4947] transition-colors hover:bg-[#F8FAF8] disabled:opacity-45"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Xóa bộ lọc</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileFilterOpen(false)}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-lg bg-[#00443E] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56]"
            >
              Xem kết quả
            </button>
          </div>
        </div>
      </ModalDialog>
    </AppShell>
  );
}
