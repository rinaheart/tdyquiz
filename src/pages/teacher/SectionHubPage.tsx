import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  Lock,
  LockOpen,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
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
  AccessRequest,
  AnalyticsModeFilter,
  AnalyticsStudentStatusFilter,
  CourseLesson,
  CourseSection,
  SectionEnrollment,
  SectionTeacherRole,
  StudentAnalyticsBucket,
  StudentAnalyticsRow,
  TeacherAnalyticsOverviewResponse,
  TeacherAnalyticsStudentDetailResponse,
  TeacherAnalyticsStudentsResponse,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

type HubTab = 'overview' | 'roster' | 'progress' | 'requests';

const ROLE_LABELS: Record<
  SectionTeacherRole | 'owner',
  { label: string; cls: string }
> = {
  owner: { label: 'Owner', cls: 'bg-[#00443E] text-white' },
  lead: { label: 'Phụ trách chính', cls: 'bg-[#CAE5E0] text-[#00443E]' },
  assistant: { label: 'Trợ giảng', cls: 'bg-[#CAE5E0] text-[#223C39]' },
  viewer: {
    label: 'Chỉ xem',
    cls: 'bg-[#F2F4F2] text-[#3F4947] border border-[#BEC9C6]/80',
  },
};

const BUCKET_BADGE: Record<
  StudentAnalyticsBucket,
  { label: string; cls: string }
> = {
  not_started: {
    label: 'Chưa ôn',
    cls: 'bg-[#F2F4F2] text-[#3F4947] border border-[#BEC9C6]/80',
  },
  at_risk: {
    label: 'Cần chú ý',
    cls: 'bg-[#FFDAD6] text-[#93000A]',
  },
  progressing: {
    label: 'Đang tiến bộ',
    cls: 'bg-[#FFF3EE] text-[#602E19]',
  },
  passed: {
    label: 'Đạt chuẩn',
    cls: 'bg-[#CAE5E0] text-[#00443E]',
  },
};

export function SectionHubPage() {
  const { sectionId = '' } = useParams();
  const navigate = useNavigate();
  const { user, dataService } = useAppServices();

  const [activeTab, setActiveTab] = useState<HubTab>('overview');
  const [sections, setSections] = useState<CourseSection[]>([]);
  const [section, setSection] = useState<CourseSection | null>(null);
  const [lessons, setLessons] = useState<CourseLesson[]>([]);
  const [enrollments, setEnrollments] = useState<SectionEnrollment[]>([]);
  const [pendingRequests, setPendingRequests] = useState<AccessRequest[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Roster search & expanded student unlock editor
  const [rosterSearch, setRosterSearch] = useState('');
  const [expandedEnrollmentId, setExpandedEnrollmentId] = useState<string | null>(
    null,
  );

  // Analytics state scoped to this section
  const [mode, setMode] = useState<AnalyticsModeFilter>('practice');
  const [overview, setOverview] =
    useState<TeacherAnalyticsOverviewResponse | null>(null);
  const [studentStatus, setStudentStatus] =
    useState<AnalyticsStudentStatusFilter>('all');
  const [progressSearch, setProgressSearch] = useState('');
  const [progressPage, setProgressPage] = useState(1);
  const [studentsPageData, setStudentsPageData] =
    useState<TeacherAnalyticsStudentsResponse | null>(null);
  const [attentionStudents, setAttentionStudents] = useState<
    StudentAnalyticsRow[]
  >([]);
  const [loadingProgress, setLoadingProgress] = useState(false);

  // Student detail modal
  const [detailEmail, setDetailEmail] = useState<string | null>(null);
  const [detailData, setDetailData] =
    useState<TeacherAnalyticsStudentDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const isViewer =
    user?.role !== 'owner' && section?.currentUserSectionRole === 'viewer';

  const loadCore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sectionList = await dataService.listCourseSections();
      setSections(sectionList);
      const found = sectionList.find((s) => s.id === sectionId) ?? null;
      if (!found) {
        setSection(null);
        setError(
          'Không tìm thấy Lớp học phần hoặc bạn không được phân công lớp này.',
        );
        return;
      }
      setSection(found);

      const [courseLessons, sectionEnrollments, requests] = await Promise.all([
        dataService.getCourseLessons(found.courseId).catch(() => []),
        dataService.listSectionEnrollments(found.id),
        dataService.listPendingRequests().catch(() => []),
      ]);
      setLessons(courseLessons);
      setEnrollments(sectionEnrollments);
      setPendingRequests(requests);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu Lớp học phần.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, sectionId]);

  const loadAnalytics = useCallback(async () => {
    if (!sectionId) return;
    setLoadingProgress(true);
    try {
      const [ov, stuRes, atRiskRes, notStartedRes] = await Promise.all([
        dataService.getTeacherAnalyticsOverview({ sectionId, mode }),
        dataService.getTeacherAnalyticsStudents({
          sectionId,
          mode,
          status: studentStatus,
          search: progressSearch.trim() || undefined,
          sortBy: 'accuracy',
          sortDir: 'asc',
          page: progressPage,
          pageSize: 20,
        }),
        dataService.getTeacherAnalyticsStudents({
          sectionId,
          mode,
          status: 'at_risk',
          page: 1,
          pageSize: 8,
        }),
        dataService.getTeacherAnalyticsStudents({
          sectionId,
          mode,
          status: 'not_started',
          page: 1,
          pageSize: 8,
        }),
      ]);
      setOverview(ov);
      setStudentsPageData(stuRes);
      setAttentionStudents(
        [...atRiskRes.items, ...notStartedRes.items].slice(0, 10),
      );
    } catch {
      // Analytics failure should not block roster tab
    } finally {
      setLoadingProgress(false);
    }
  }, [dataService, mode, progressPage, progressSearch, sectionId, studentStatus]);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (section) {
      void loadAnalytics();
    }
  }, [section, loadAnalytics]);

  const openStudentDetail = async (email: string) => {
    setDetailEmail(email);
    setDetailData(null);
    setLoadingDetail(true);
    try {
      const res = await dataService.getTeacherAnalyticsStudentDetail(email, {
        sectionId,
        mode,
      });
      setDetailData(res);
    } catch {
      setDetailData(null);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleSectionTopicUnlock = async (lesson: CourseLesson) => {
    if (!section || isViewer || lesson.isLocked) return;
    setActionError(null);
    setNotice(null);
    const topicId = lesson.backingTopicId;
    const allTopicIds = lessons.map((l) => l.backingTopicId);
    const currentSet = new Set(
      section.unlockedTopicIds === null ||
        section.unlockedTopicIds === undefined
        ? allTopicIds
        : section.unlockedTopicIds,
    );
    if (currentSet.has(topicId)) {
      currentSet.delete(topicId);
    } else {
      currentSet.add(topicId);
    }
    const nextUnlocked =
      currentSet.size === allTopicIds.length ? null : Array.from(currentSet);
    try {
      setBusyId(`sec-topic-${topicId}`);
      const updated = await dataService.updateCourseSection(section.id, {
        unlockedTopicIds: nextUnlocked,
      });
      setSection((prev) =>
        prev ? { ...prev, unlockedTopicIds: updated.unlockedTopicIds } : prev,
      );
      setNotice('Đã cập nhật danh sách bài học mở khóa cho Lớp học phần.');
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật mở khóa bài học.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleEnrollmentStatus = async (enr: SectionEnrollment) => {
    if (!section || isViewer) return;
    setActionError(null);
    setNotice(null);
    const nextStatus = enr.status === 'active' ? 'blocked' : 'active';
    try {
      setBusyId(`enr-status-${enr.id}`);
      const updated = await dataService.updateSectionEnrollment(
        section.id,
        enr.id,
        {
          status: nextStatus,
        },
      );
      setEnrollments((prev) =>
        prev.map((e) => (e.id === enr.id ? updated : e)),
      );
      setNotice(
        nextStatus === 'active'
          ? `Đã mở lại quyền truy cập LHP cho ${enr.fullName}.`
          : `Đã tạm khóa quyền truy cập LHP của ${enr.fullName}.`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật trạng thái sinh viên.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStudentTopicUnlock = async (
    enr: SectionEnrollment,
    lesson: CourseLesson,
  ) => {
    if (!section || isViewer) return;
    const topicId = lesson.backingTopicId;
    const baseTopicIds =
      section.unlockedTopicIds === null ||
      section.unlockedTopicIds === undefined
        ? lessons.map((l) => l.backingTopicId)
        : section.unlockedTopicIds;
    const sectionAllowed = baseTopicIds.includes(topicId);
    if (lesson.isLocked || !sectionAllowed) return;

    setActionError(null);
    setNotice(null);
    const currentSet = new Set(
      enr.unlockedTopicIds === null || enr.unlockedTopicIds === undefined
        ? baseTopicIds
        : enr.unlockedTopicIds.filter((id) => baseTopicIds.includes(id)),
    );
    if (currentSet.has(topicId)) {
      currentSet.delete(topicId);
    } else {
      currentSet.add(topicId);
    }
    try {
      setBusyId(`enr-topic-${enr.id}-${topicId}`);
      const updated = await dataService.updateSectionEnrollment(
        section.id,
        enr.id,
        {
          unlockedTopicIds: Array.from(currentSet),
        },
      );
      setEnrollments((prev) =>
        prev.map((e) => (e.id === enr.id ? updated : e)),
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Không thể cập nhật bài học cho sinh viên.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleResetStudentTopicUnlock = async (enr: SectionEnrollment) => {
    if (!section || isViewer) return;
    setActionError(null);
    setNotice(null);
    try {
      setBusyId(`enr-reset-${enr.id}`);
      const updated = await dataService.updateSectionEnrollment(
        section.id,
        enr.id,
        {
          unlockedTopicIds: null,
        },
      );
      setEnrollments((prev) =>
        prev.map((e) => (e.id === enr.id ? updated : e)),
      );
      setNotice(`Đã đặt lại quyền bài học của ${enr.fullName} theo mặc định LHP.`);
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Không thể đặt lại quyền bài học cho sinh viên.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveRequest = async (req: AccessRequest) => {
    if (isViewer) return;
    setActionError(null);
    setNotice(null);
    try {
      setBusyId(`req-${req.id}`);
      await dataService.approveRequest(req.id, req.requestedClassId);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
      setNotice(`Đã phê duyệt tài khoản ${req.email}.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể phê duyệt yêu cầu.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectRequest = async (req: AccessRequest) => {
    if (isViewer) return;
    setActionError(null);
    setNotice(null);
    try {
      setBusyId(`req-${req.id}`);
      await dataService.rejectRequest(req.id);
      setPendingRequests((prev) => prev.filter((r) => r.id !== req.id));
      setNotice(`Đã từ chối yêu cầu của ${req.email}.`);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể từ chối yêu cầu.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = async () => {
    if (!section) return;
    try {
      const res = await dataService.getTeacherAnalyticsStudents({
        sectionId: section.id,
        mode,
        status: studentStatus,
        search: progressSearch.trim() || undefined,
        page: 1,
        pageSize: 100,
      });
      const modeLabel =
        mode === 'exam' ? 'Kiểm tra' : mode === 'all' ? 'Tất cả' : 'Ôn tập';
      const csv = buildAnalyticsStudentsCsv(res.items, {
        scopeLabel: `${section.code} — ${section.name}`,
        modeLabel,
      });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tdyquiz-${section.code.toLowerCase()}-tien-do.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể xuất CSV.',
      );
    }
  };

  const filteredEnrollments = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return enrollments;
    return enrollments.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.studentCode.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q),
    );
  }, [enrollments, rosterSearch]);

  const activeStudentsCount = useMemo(
    () => enrollments.filter((e) => e.status === 'active').length,
    [enrollments],
  );

  const hasCourseLockedLessons = useMemo(
    () => lessons.some((l) => Boolean(l.isLocked)),
    [lessons],
  );

  const roleMeta =
    ROLE_LABELS[
      section?.currentUserSectionRole ??
        (user?.role === 'owner' ? 'owner' : 'lead')
    ];

  const jumpToProgressBucket = (bucket: AnalyticsStudentStatusFilter) => {
    setStudentStatus(bucket);
    setProgressPage(1);
    setActiveTab('progress');
  };

  const notStartedCount = overview?.kpi.notStartedStudents ?? 0;
  const atRiskCount = overview?.kpi.atRiskStudentsCount ?? 0;

  return (
    <AppShell
      compactMainPadding
      pageTitle={
        section ? `${section.code} — Trung tâm LHP` : 'Trung tâm Lớp học phần'
      }
      mobileBackTo={
        user?.role === 'owner'
          ? '/teacher/setup?tab=sections'
          : '/teacher?view=list'
      }
      mobileBackLabel="Danh sách LHP"
    >
      <div className="min-w-0 space-y-3.5 sm:space-y-5">
        <DemoModeBanner compact />

        {loading ? (
          <LoadingState label="Đang tải Trung tâm Lớp học phần…" />
        ) : error || !section ? (
          <div className="space-y-4">
            <ErrorState message={error ?? 'Không tìm thấy Lớp học phần.'} />
            <Link
              to={user?.role === 'owner' ? '/owner' : '/teacher?view=list'}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#BEC9C6] bg-white px-4 py-2 text-sm font-semibold text-[#191C1C] hover:bg-[#F2F4F2]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Quay lại danh sách lớp
            </Link>
          </div>
        ) : (
          <>
            {/* Compact 2-line Mobile Header (< 1/4 viewport height) */}
            <header className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white px-3.5 py-3 sm:px-5 sm:py-4">
              {/* Row 1: Mã LHP + Tên học phần (+ desktop back link) */}
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="shrink-0 rounded-md bg-[#F2F4F2] px-2 py-0.5 font-mono text-xs font-bold text-[#00443E]">
                    {section.code}
                  </span>
                  <h1 className="min-w-0 flex-1 truncate font-display text-base font-bold leading-snug tracking-tight text-[#191C1C] sm:text-xl">
                    {section.courseTitle || section.name}
                  </h1>
                </div>

                <Link
                  to={
                    user?.role === 'owner'
                      ? '/teacher/setup?tab=sections'
                      : '/teacher?view=list'
                  }
                  className="hidden min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 text-xs font-semibold text-[#3F4947] transition-colors hover:bg-[#F2F4F2] hover:text-[#191C1C] sm:inline-flex"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tất cả LHP</span>
                </Link>
              </div>

              {/* Row 2: Compact Section Metadata + Quick LHP Switcher (when teaching multiple sections) */}
              <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
                <p className="min-w-0 flex-1 truncate text-xs text-[#3F4947] tabular-nums">
                  <span className="font-medium text-[#191C1C]">
                    {section.name}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-semibold text-[#00443E]">
                    {roleMeta.label}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{activeStudentsCount} SV</span>
                </p>

                {sections.length >= 2 ? (
                  <div className="relative shrink-0">
                    <label htmlFor="quick-switch-section" className="sr-only">
                      Chuyển nhanh Lớp học phần
                    </label>
                    <select
                      id="quick-switch-section"
                      aria-label="Chuyển nhanh Lớp học phần"
                      value={section.id}
                      onChange={(e) =>
                        navigate(`/teacher/sections/${e.target.value}`)
                      }
                      className="min-h-[40px] max-w-[138px] appearance-none truncate rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] py-1.5 pr-7 pl-2.5 text-xs font-semibold text-[#00443E] focus:border-[#00443E] focus:bg-white focus:outline-none sm:max-w-[240px]"
                    >
                      {sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-[#00443E]"
                      aria-hidden="true"
                    />
                  </div>
                ) : null}
              </div>

              {isViewer ? (
                <div
                  className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#602E19]/25 bg-[#FFF3EE] px-3 py-2 text-xs text-[#602E19]"
                  role="status"
                >
                  <Eye
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Chế độ <strong>Chỉ xem (Viewer)</strong> — chỉ theo dõi danh
                    sách SV và tiến độ, không thể thay đổi mở khóa hoặc duyệt
                    yêu cầu.
                  </span>
                </div>
              ) : null}
            </header>

            {notice ? (
              <div
                className="flex items-center gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0] px-3.5 py-2.5 text-xs font-medium text-[#223C39] sm:text-sm"
                role="status"
              >
                <CheckCircle2
                  className="h-4 w-4 shrink-0 text-[#00443E]"
                  aria-hidden="true"
                />
                <span>{notice}</span>
              </div>
            ) : null}

            {actionError ? (
              <div
                className="flex items-center gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6] px-3.5 py-2.5 text-xs font-medium text-[#93000A] sm:text-sm"
                role="alert"
              >
                <AlertTriangle
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{actionError}</span>
              </div>
            ) : null}

            {/* 4-Tab Horizontal Scrollable Pill Bar */}
            <nav
              role="tablist"
              aria-label="Phân mục Lớp học phần"
              className="flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5"
            >
              {[
                {
                  id: 'overview' as const,
                  label: 'Tổng quan',
                  icon: BarChart3,
                },
                {
                  id: 'roster' as const,
                  label: `Danh sách SV & Mở khóa (${enrollments.length})`,
                  icon: Users,
                },
                {
                  id: 'progress' as const,
                  label: 'Tiến độ',
                  icon: CheckCircle2,
                },
                {
                  id: 'requests' as const,
                  label: `Chờ duyệt (${pendingRequests.length})`,
                  icon: UserCheck,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors duration-100 whitespace-nowrap sm:text-sm ${
                      active
                        ? 'bg-[#00443E] text-white'
                        : 'border border-[#BEC9C6]/80 bg-white text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* TAB 1: OVERVIEW & ACTIONABLE ALERT BUTTONS */}
            {activeTab === 'overview' ? (
              <div className="min-w-0 space-y-4">
                <section
                  aria-label="Chỉ số tổng quan và cảnh báo"
                  className="grid min-w-0 grid-cols-2 gap-2.5 lg:grid-cols-4"
                >
                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('all')}
                    className="group flex min-h-[86px] min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 text-left transition-colors duration-100 hover:border-[#00443E]/50 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="truncate text-xs font-medium text-[#3F4947]">
                        Sĩ số đang học
                      </span>
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                        aria-hidden="true"
                      />
                    </div>
                    <span className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-[#191C1C]">
                      {overview?.kpi.totalStudents ?? enrollments.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('passed')}
                    className="group flex min-h-[86px] min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 text-left transition-colors duration-100 hover:border-[#00443E]/50 hover:bg-[#F8FAF8] active:bg-[#F2F4F2]"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="truncate text-xs font-medium text-[#3F4947]">
                        Tỷ lệ đã ôn
                      </span>
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                        aria-hidden="true"
                      />
                    </div>
                    <span className="mt-1 font-mono text-2xl font-bold leading-none tabular-nums text-[#00443E]">
                      {overview?.kpi.participationRatePercent ?? 0}%
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('not_started')}
                    aria-label={`SV chưa ôn tập: ${notStartedCount}. Chạm để lọc danh sách tiến độ`}
                    className={`group flex min-h-[86px] min-w-0 flex-col justify-between rounded-xl border p-3.5 text-left transition-colors duration-100 active:bg-[#FFF3EE] ${
                      notStartedCount > 0
                        ? 'border-[#602E19]/35 bg-[#FFF3EE]/50 hover:border-[#602E19]/60'
                        : 'border-[#BEC9C6]/75 bg-white hover:border-[#602E19]/45'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold text-[#602E19]">
                        SV chưa ôn tập
                      </span>
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-[#602E19] transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[#602E19]">
                        {notStartedCount}
                      </span>
                      <span className="truncate text-[11px] font-medium text-[#602E19]/85">
                        Lọc ngay
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('at_risk')}
                    aria-label={`SV có nguy cơ: ${atRiskCount}. Chạm để lọc danh sách tiến độ`}
                    className={`group flex min-h-[86px] min-w-0 flex-col justify-between rounded-xl border p-3.5 text-left transition-colors duration-100 active:bg-[#FFDAD6]/45 ${
                      atRiskCount > 0
                        ? 'border-[#A30E0E]/35 bg-[#FFDAD6]/35 hover:border-[#A30E0E]/60'
                        : 'border-[#BEC9C6]/75 bg-white hover:border-[#A30E0E]/45'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold text-[#93000A]">
                        SV có nguy cơ
                      </span>
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-[#93000A] transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-2">
                      <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[#A30E0E]">
                        {atRiskCount}
                      </span>
                      <span className="truncate text-[11px] font-medium text-[#93000A]/85">
                        &lt;50% đúng
                      </span>
                    </div>
                  </button>
                </section>

                <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Attention Students */}
                  <section className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-bold text-[#191C1C]">
                        Sinh viên cần theo dõi sát
                      </h2>
                      <button
                        type="button"
                        onClick={() => jumpToProgressBucket('at_risk')}
                        className="inline-flex min-h-[44px] shrink-0 items-center gap-0.5 px-1 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                      >
                        <span>Xem tất cả</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {attentionStudents.length === 0 ? (
                      <p className="mt-2 text-xs text-[#3F4947]">
                        Chưa có sinh viên nào thuộc nhóm Cần chú ý hoặc Chưa bắt
                        đầu.
                      </p>
                    ) : (
                      <div className="mt-2 divide-y divide-[#ECEEED]">
                        {attentionStudents.map((stu) => {
                          const badge = BUCKET_BADGE[stu.statusBucket];
                          return (
                            <button
                              key={stu.email}
                              type="button"
                              onClick={() => void openStudentDetail(stu.email)}
                              className="flex min-h-[52px] w-full min-w-0 items-center justify-between gap-2 py-2.5 text-left transition-colors hover:bg-[#F8FAF8]"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-[#191C1C]">
                                  {stu.fullName}
                                </p>
                                <p className="truncate font-mono text-xs text-[#3F4947]">
                                  {stu.studentCode} · {stu.email}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="font-mono text-xs font-semibold tabular-nums text-[#3F4947]">
                                  {stu.weightedAccuracyPercent === null
                                    ? '—'
                                    : `${stu.weightedAccuracyPercent}%`}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>

                  {/* Attention Lessons */}
                  <section className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                    <h2 className="font-display text-sm font-bold text-[#191C1C]">
                      Bài học có tỷ lệ đúng thấp nhất
                    </h2>
                    {!overview || overview.attentionLessons.length === 0 ? (
                      <p className="mt-3 text-xs text-[#3F4947]">
                        Chưa có đủ lượt làm bài để xếp hạng bài học cần củng cố.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {overview.attentionLessons.map((les) => (
                          <div
                            key={les.topicId}
                            className="min-w-0 rounded-lg border border-[#ECEEED] bg-[#F8FAF8] p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[#191C1C]">
                                <span className="font-mono text-xs text-[#00443E]">
                                  {les.lessonCode}
                                </span>{' '}
                                {les.lessonName}
                              </p>
                              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#A30E0E]">
                                {les.weightedAccuracyPercent ?? 0}%
                              </span>
                            </div>
                            <p className="mt-1 truncate text-xs text-[#3F4947] tabular-nums">
                              {les.participatedStudents}/{les.totalStudents} SV
                              tham gia · {les.submittedAttemptsCount} lượt nộp
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              </div>
            ) : null}

            {/* TAB 2: ROSTER & LESSON UNLOCK */}
            {activeTab === 'roster' ? (
              <div className="min-w-0 space-y-4">
                {/* Section-level lesson unlocks (Thumb-friendly >= 44px) */}
                <section className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-bold text-[#191C1C]">
                        Mở khóa bài học cho toàn LHP
                      </h2>
                      <p className="mt-0.5 text-xs text-[#3F4947]">
                        {isViewer
                          ? 'Chế độ chỉ xem: bạn chỉ có thể quan sát trạng thái mở/khóa.'
                          : 'Chạm từng bài để mở hoặc khóa nhanh cho cả lớp.'}
                      </p>
                    </div>
                    {hasCourseLockedLessons ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFDAD6] px-2.5 py-0.5 text-[11px] font-semibold text-[#93000A]">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Có bài khóa cấp Học phần
                      </span>
                    ) : null}
                  </div>

                  {lessons.length === 0 ? (
                    <p className="mt-3 text-xs text-[#3F4947]">
                      Học phần chưa cấu hình danh sách bài học B01..Bxx.
                    </p>
                  ) : (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                      {lessons.map((les) => {
                        const courseLocked = Boolean(les.isLocked);
                        const sectionAllowed =
                          section.unlockedTopicIds === null ||
                          section.unlockedTopicIds === undefined ||
                          section.unlockedTopicIds.includes(les.backingTopicId);
                        const isUnlocked = !courseLocked && sectionAllowed;
                        const isBusy =
                          busyId === `sec-topic-${les.backingTopicId}`;
                        return (
                          <button
                            key={les.id}
                            type="button"
                            disabled={isViewer || isBusy || courseLocked}
                            onClick={() =>
                              void handleToggleSectionTopicUnlock(les)
                            }
                            title={
                              courseLocked
                                ? `${les.lessonCode} — ${les.lessonName} (Đang khóa ở cấp Học phần)`
                                : `${les.lessonCode} — ${les.lessonName}`
                            }
                            className={`flex min-h-[44px] min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed sm:min-w-[148px] ${
                              courseLocked
                                ? 'border-[#FFDAD6] bg-[#FFDAD6]/60 text-[#93000A]'
                                : isUnlocked
                                  ? 'border-[#00443E]/40 bg-[#CAE5E0] text-[#00443E] hover:bg-[#CAE5E0]/80 disabled:opacity-75'
                                  : 'border-[#BEC9C6] bg-[#F2F4F2] text-[#3F4947] hover:border-[#00443E]/40 disabled:opacity-65'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {isUnlocked ? (
                                <LockOpen
                                  className="h-4 w-4 shrink-0"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Lock
                                  className="h-4 w-4 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                              <div className="min-w-0">
                                <span className="block font-mono leading-tight">
                                  {les.lessonCode}
                                </span>
                                <span className="block truncate text-[11px] font-medium opacity-85 sm:max-w-[140px]">
                                  {courseLocked ? 'Khóa HP' : les.lessonName}
                                </span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Enrolled Students Cards (Mobile) / Rows (Desktop) */}
                <section className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="font-display text-sm font-bold text-[#191C1C]">
                      Danh sách sinh viên ({filteredEnrollments.length})
                    </h2>
                    <div className="relative w-full sm:w-72">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6F7977]"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={rosterSearch}
                        onChange={(e) => setRosterSearch(e.target.value)}
                        placeholder="Tìm theo tên, mã SV, email…"
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] py-2 pr-3 pl-9 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none sm:text-sm"
                      />
                    </div>
                  </div>

                  {filteredEnrollments.length === 0 ? (
                    <p className="mt-4 text-xs text-[#3F4947]">
                      Không tìm thấy sinh viên nào trong Lớp học phần này.
                    </p>
                  ) : (
                    <div className="mt-3.5 space-y-2.5 md:space-y-0 md:divide-y md:divide-[#ECEEED]">
                      {filteredEnrollments.map((enr) => {
                        const isExpanded = expandedEnrollmentId === enr.id;
                        const baseSectionList =
                          section.unlockedTopicIds === null ||
                          section.unlockedTopicIds === undefined
                            ? lessons.map((l) => l.backingTopicId)
                            : section.unlockedTopicIds;
                        const activeUnlocked =
                          enr.unlockedTopicIds ?? baseSectionList;
                        const hasCustomOverride = Array.isArray(
                          enr.unlockedTopicIds,
                        );
                        const unlockedEffectiveCount = lessons.filter(
                          (les) =>
                            !les.isLocked &&
                            baseSectionList.includes(les.backingTopicId) &&
                            activeUnlocked.includes(les.backingTopicId),
                        ).length;

                        return (
                          <div
                            key={enr.id}
                            className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3.5 md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-3.5"
                          >
                            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                              {/* Student Compact Identity */}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-bold text-[#191C1C]">
                                      {enr.fullName}
                                    </p>
                                    <p className="mt-0.5 truncate font-mono text-xs text-[#3F4947]">
                                      <span className="font-semibold text-[#00443E]">
                                        {enr.studentCode}
                                      </span>
                                      {' · '}
                                      {enr.email}
                                    </p>
                                  </div>
                                  <span
                                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                                      enr.status === 'active'
                                        ? 'bg-[#CAE5E0] text-[#00443E]'
                                        : 'bg-[#FFDAD6] text-[#93000A]'
                                    }`}
                                  >
                                    {enr.status === 'active'
                                      ? 'Đang học'
                                      : 'Tạm khóa'}
                                  </span>
                                </div>
                                {lessons.length > 0 ? (
                                  <p className="mt-1 text-[11px] text-[#3F4947] tabular-nums">
                                    Bài mở: {unlockedEffectiveCount}/
                                    {lessons.length}
                                    {hasCustomOverride
                                      ? ' · Có ghi đè riêng'
                                      : ' · Theo mặc định LHP'}
                                  </p>
                                ) : null}
                              </div>

                              {/* Thumb-friendly Actions (min-h-[44px]) */}
                              <div className="grid grid-cols-2 gap-2 md:flex md:shrink-0 md:items-center">
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() =>
                                    setExpandedEnrollmentId(
                                      isExpanded ? null : enr.id,
                                    )
                                  }
                                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                                    isExpanded
                                      ? 'border-[#00443E] bg-[#00443E] text-white'
                                      : 'border-[#BEC9C6] bg-white text-[#191C1C] hover:bg-[#F2F4F2]'
                                  }`}
                                >
                                  <LockOpen
                                    className={`h-3.5 w-3.5 shrink-0 ${
                                      isExpanded
                                        ? 'text-white'
                                        : 'text-[#00443E]'
                                    }`}
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {isViewer ? 'Xem bài mở' : 'Mở khóa riêng'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    isViewer ||
                                    busyId === `enr-status-${enr.id}`
                                  }
                                  onClick={() =>
                                    void handleToggleEnrollmentStatus(enr)
                                  }
                                  className={`inline-flex min-h-[44px] items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-55 ${
                                    enr.status === 'active'
                                      ? 'border-[#A30E0E]/40 bg-white text-[#93000A] hover:bg-[#FFDAD6]/35'
                                      : 'border-[#00443E]/40 bg-[#CAE5E0] text-[#00443E]'
                                  }`}
                                >
                                  {enr.status === 'active'
                                    ? 'Tạm khóa'
                                    : 'Mở lại'}
                                </button>
                              </div>
                            </div>

                            {/* Per-student lesson unlocks with 3-level hierarchy state */}
                            {isExpanded ? (
                              <div className="mt-3 rounded-lg border border-[#BEC9C6]/65 bg-white p-3 md:bg-[#F8FAF8]">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-[#191C1C]">
                                    {isViewer
                                      ? `Trạng thái bài học của ${enr.fullName} (Chỉ xem):`
                                      : `Mở/khóa riêng cho ${enr.fullName}:`}
                                  </p>
                                  {hasCustomOverride && !isViewer ? (
                                    <button
                                      type="button"
                                      disabled={
                                        busyId === `enr-reset-${enr.id}`
                                      }
                                      onClick={() =>
                                        void handleResetStudentTopicUnlock(enr)
                                      }
                                      className="inline-flex min-h-[40px] items-center rounded-md px-2 text-xs font-semibold text-[#00443E] underline disabled:opacity-50"
                                    >
                                      Đặt lại theo LHP
                                    </button>
                                  ) : null}
                                </div>

                                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                                  {lessons.map((les) => {
                                    const courseLocked = Boolean(les.isLocked);
                                    const sectionAllowed =
                                      baseSectionList.includes(
                                        les.backingTopicId,
                                      );
                                    const blockedByParent =
                                      courseLocked || !sectionAllowed;
                                    const lockLabel = courseLocked
                                      ? 'Khóa HP'
                                      : !sectionAllowed
                                        ? 'Khóa LHP'
                                        : null;
                                    const unlocked =
                                      !blockedByParent &&
                                      activeUnlocked.includes(
                                        les.backingTopicId,
                                      );
                                    const isBusy =
                                      busyId ===
                                      `enr-topic-${enr.id}-${les.backingTopicId}`;

                                    return (
                                      <button
                                        key={les.id}
                                        type="button"
                                        disabled={
                                          isViewer || blockedByParent || isBusy
                                        }
                                        onClick={() =>
                                          void handleToggleStudentTopicUnlock(
                                            enr,
                                            les,
                                          )
                                        }
                                        aria-label={`${les.lessonCode} ${
                                          blockedByParent
                                            ? lockLabel
                                            : unlocked
                                              ? 'đang mở'
                                              : 'đang khóa'
                                        }`}
                                        className={`flex min-h-[44px] min-w-0 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed sm:min-w-[126px] ${
                                          blockedByParent
                                            ? courseLocked
                                              ? 'border-[#FFDAD6] bg-[#FFDAD6]/60 text-[#93000A]'
                                              : 'border-[#BEC9C6] bg-[#F2F4F2] text-[#3F4947]'
                                            : unlocked
                                              ? 'border-[#00443E]/40 bg-[#CAE5E0] text-[#00443E] disabled:opacity-75'
                                              : 'border-[#BEC9C6] bg-white text-[#3F4947] disabled:opacity-65'
                                        }`}
                                      >
                                        <div className="min-w-0">
                                          <span className="block font-mono leading-tight">
                                            {les.lessonCode}
                                          </span>
                                          {lockLabel ? (
                                            <span className="block truncate text-[10px] font-medium">
                                              {lockLabel}
                                            </span>
                                          ) : (
                                            <span className="block truncate text-[10px] font-medium opacity-80">
                                              {unlocked ? 'Đang mở' : 'Đang khóa'}
                                            </span>
                                          )}
                                        </div>
                                        {unlocked ? (
                                          <Check
                                            className="h-4 w-4 shrink-0"
                                            aria-hidden="true"
                                          />
                                        ) : (
                                          <Lock
                                            className="h-4 w-4 shrink-0"
                                            aria-hidden="true"
                                          />
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            ) : null}

            {/* TAB 3: PROGRESS & RESULTS */}
            {activeTab === 'progress' ? (
              <section className="min-w-0 space-y-4 rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {(
                      [
                        { id: 'practice', label: 'Ôn tập' },
                        { id: 'exam', label: 'Kiểm tra' },
                        { id: 'all', label: 'Tất cả' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setMode(m.id);
                          setProgressPage(1);
                        }}
                        className={`min-h-[40px] shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                          mode === m.id
                            ? 'bg-[#00443E] text-white'
                            : 'border border-[#BEC9C6] bg-[#F8FAF8] text-[#3F4947] hover:bg-[#F2F4F2]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleExportCsv()}
                    className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3.5 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:bg-[#F2F4F2] sm:w-auto"
                  >
                    <Download
                      className="h-4 w-4 text-[#00443E]"
                      aria-hidden="true"
                    />
                    Xuất CSV tiến độ
                  </button>
                </div>

                {/* Status Filter Pill Rail & Search */}
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {(
                      [
                        { id: 'all', label: 'Tất cả' },
                        { id: 'not_started', label: 'Chưa ôn' },
                        { id: 'at_risk', label: 'Cần chú ý' },
                        { id: 'progressing', label: 'Đang tiến bộ' },
                        { id: 'passed', label: 'Đạt chuẩn' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setStudentStatus(st.id);
                          setProgressPage(1);
                        }}
                        className={`min-h-[40px] shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                          studentStatus === st.id
                            ? 'bg-[#CAE5E0] text-[#00443E]'
                            : 'bg-[#F2F4F2] text-[#3F4947] hover:bg-[#ECEEED]'
                        }`}
                      >
                        {st.label}
                        {studentsPageData?.summaryCounts ? (
                          <span className="ml-1 font-mono tabular-nums">
                            ({studentsPageData.summaryCounts[st.id]})
                          </span>
                        ) : null}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full md:w-64">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6F7977]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={progressSearch}
                      onChange={(e) => {
                        setProgressSearch(e.target.value);
                        setProgressPage(1);
                      }}
                      placeholder="Tìm sinh viên…"
                      className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] py-2 pr-3 pl-9 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none sm:text-sm"
                    />
                  </div>
                </div>

                {loadingProgress ? (
                  <LoadingState label="Đang tải tiến độ sinh viên…" />
                ) : !studentsPageData || studentsPageData.items.length === 0 ? (
                  <EmptyState
                    title="Không có dữ liệu phù hợp"
                    description="Thử bỏ bộ lọc trạng thái hoặc chuyển chế độ Ôn tập / Kiểm tra."
                  />
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-[#BEC9C6]/70 text-xs font-semibold text-[#3F4947]">
                          <tr>
                            <th className="py-2.5 pr-3">Sinh viên</th>
                            <th className="px-3 py-2.5 text-right">Lượt nộp</th>
                            <th className="px-3 py-2.5 text-right">% Đúng</th>
                            <th className="px-3 py-2.5 text-right">Cao nhất</th>
                            <th className="px-3 py-2.5">Trạng thái</th>
                            <th className="py-2.5 pl-3 text-right">Chi tiết</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEEED]">
                          {studentsPageData.items.map((row) => {
                            const badge = BUCKET_BADGE[row.statusBucket];
                            return (
                              <tr key={row.email} className="hover:bg-[#F8FAF8]">
                                <td className="py-3 pr-3">
                                  <p className="font-semibold text-[#191C1C]">
                                    {row.fullName}
                                  </p>
                                  <p className="font-mono text-xs text-[#3F4947]">
                                    {row.studentCode} · {row.email}
                                  </p>
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums text-[#191C1C]">
                                  {row.submittedAttemptsCount}
                                </td>
                                <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-[#191C1C]">
                                  {row.weightedAccuracyPercent === null
                                    ? '—'
                                    : `${row.weightedAccuracyPercent}%`}
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums text-[#3F4947]">
                                  {row.bestScorePercent === null
                                    ? '—'
                                    : `${row.bestScorePercent}%`}
                                </td>
                                <td className="px-3 py-3">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                                  >
                                    {badge.label}
                                  </span>
                                </td>
                                <td className="py-3 pl-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void openStudentDetail(row.email)
                                    }
                                    className="inline-flex min-h-[38px] items-center rounded-lg border border-[#BEC9C6] bg-white px-3 py-1.5 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]/50"
                                  >
                                    Xem bài
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Cards */}
                    <div className="space-y-2.5 md:hidden">
                      {studentsPageData.items.map((row) => {
                        const badge = BUCKET_BADGE[row.statusBucket];
                        return (
                          <button
                            key={row.email}
                            type="button"
                            onClick={() => void openStudentDetail(row.email)}
                            className="w-full min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3.5 text-left transition-colors active:bg-[#F2F4F2]"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-[#191C1C]">
                                  {row.fullName}
                                </p>
                                <p className="truncate font-mono text-xs text-[#3F4947]">
                                  {row.studentCode}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${badge.cls}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-[#ECEEED] pt-2 text-xs">
                              <div>
                                <span className="text-[#3F4947]">Lượt nộp</span>
                                <p className="font-mono font-bold tabular-nums text-[#191C1C]">
                                  {row.submittedAttemptsCount}
                                </p>
                              </div>
                              <div>
                                <span className="text-[#3F4947]">% Đúng</span>
                                <p className="font-mono font-bold tabular-nums text-[#00443E]">
                                  {row.weightedAccuracyPercent === null
                                    ? '—'
                                    : `${row.weightedAccuracyPercent}%`}
                                </p>
                              </div>
                              <div>
                                <span className="text-[#3F4947]">Cao nhất</span>
                                <p className="font-mono font-bold tabular-nums text-[#191C1C]">
                                  {row.bestScorePercent === null
                                    ? '—'
                                    : `${row.bestScorePercent}%`}
                                </p>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <PaginationControls
                      page={studentsPageData.page}
                      totalPages={studentsPageData.totalPages}
                      totalItems={studentsPageData.total}
                      startIndex={
                        studentsPageData.total === 0
                          ? 0
                          : (studentsPageData.page - 1) *
                              studentsPageData.pageSize +
                            1
                      }
                      endIndex={Math.min(
                        studentsPageData.total,
                        studentsPageData.page * studentsPageData.pageSize,
                      )}
                      onPageChange={(next) => setProgressPage(next)}
                      itemLabel="sinh viên"
                    />
                  </>
                )}
              </section>
            ) : null}

            {/* TAB 4: PENDING ACCESS REQUESTS */}
            {activeTab === 'requests' ? (
              <section className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                <h2 className="font-display text-sm font-bold text-[#191C1C]">
                  Yêu cầu truy cập chờ duyệt ({pendingRequests.length})
                </h2>
                {pendingRequests.length === 0 ? (
                  <p className="mt-3 text-xs text-[#3F4947]">
                    Hiện không có yêu cầu chờ duyệt nào trong phạm vi quản lý
                    của bạn.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5 md:space-y-0 md:divide-y md:divide-[#ECEEED]">
                    {pendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex min-w-0 flex-col gap-3 rounded-xl border border-[#BEC9C6]/65 bg-[#F8FAF8] p-3.5 md:flex-row md:items-center md:justify-between md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-[#191C1C]">
                            {req.displayName}{' '}
                            {req.studentCode ? (
                              <span className="font-mono text-xs font-semibold text-[#00443E]">
                                ({req.studentCode})
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-xs text-[#3F4947]">
                            {req.email}
                          </p>
                          {req.note ? (
                            <p className="mt-1.5 rounded-md bg-white px-2.5 py-1.5 text-xs text-[#3F4947] md:bg-[#F2F4F2]">
                              {req.note}
                            </p>
                          ) : null}
                        </div>

                        <div className="grid grid-cols-2 gap-2 md:flex md:shrink-0 md:items-center">
                          <button
                            type="button"
                            disabled={isViewer || busyId === `req-${req.id}`}
                            onClick={() => void handleApproveRequest(req)}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0B5D56] disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Phê duyệt
                          </button>
                          <button
                            type="button"
                            disabled={isViewer || busyId === `req-${req.id}`}
                            onClick={() => void handleRejectRequest(req)}
                            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[#A30E0E]/45 bg-white px-3.5 py-2 text-xs font-semibold text-[#A30E0E] transition-colors hover:bg-[#FFDAD6]/35 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            Từ chối
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ) : null}
          </>
        )}
      </div>

      {/* Student Detail Modal */}
      <ModalDialog
        open={detailEmail !== null}
        title={detailData?.student.fullName ?? detailEmail ?? 'Chi tiết tiến độ'}
        description={
          detailData
            ? `${detailData.student.studentCode} · ${detailData.student.email}`
            : undefined
        }
        onClose={() => setDetailEmail(null)}
      >
        {loadingDetail ? (
          <LoadingState label="Đang tải chi tiết bài học…" />
        ) : !detailData ? (
          <p className="text-sm text-[#3F4947]">
            Không tải được chi tiết tiến độ sinh viên.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#F8FAF8] p-3 text-center">
              <div>
                <p className="text-[11px] text-[#3F4947]">Lượt nộp</p>
                <p className="font-mono text-base font-bold tabular-nums text-[#191C1C]">
                  {detailData.student.submittedAttemptsCount}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#3F4947]">% Đúng</p>
                <p className="font-mono text-base font-bold tabular-nums text-[#00443E]">
                  {detailData.student.weightedAccuracyPercent === null
                    ? '—'
                    : `${detailData.student.weightedAccuracyPercent}%`}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#3F4947]">Cao nhất</p>
                <p className="font-mono text-base font-bold tabular-nums text-[#191C1C]">
                  {detailData.student.bestScorePercent === null
                    ? '—'
                    : `${detailData.student.bestScorePercent}%`}
                </p>
              </div>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {detailData.lessons.map((les) => (
                <div
                  key={les.topicId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#ECEEED] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#191C1C]">
                      <span className="font-mono text-[#00443E]">
                        {les.lessonCode}
                      </span>{' '}
                      {les.lessonName}
                    </p>
                    <p className="text-[#3F4947] tabular-nums">
                      {les.submittedAttemptsCount} lượt ·{' '}
                      {les.lastAttemptAt
                        ? formatDateTimeVi(les.lastAttemptAt)
                        : 'Chưa làm'}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono font-bold tabular-nums text-[#00443E]">
                    {les.weightedAccuracyPercent === null
                      ? '—'
                      : `${les.weightedAccuracyPercent}%`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </ModalDialog>
    </AppShell>
  );
}
