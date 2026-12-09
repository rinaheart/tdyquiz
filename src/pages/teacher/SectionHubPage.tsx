import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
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

const ROLE_LABELS: Record<SectionTeacherRole | 'owner', { label: string; cls: string }> = {
  owner: { label: 'Owner', cls: 'bg-[#00443E] text-white' },
  lead: { label: 'Phụ trách chính', cls: 'bg-[#CAE5E0] text-[#00443E]' },
  assistant: { label: 'Trợ giảng', cls: 'bg-[#CAE5E0] text-[#223C39]' },
  viewer: {
    label: 'Chỉ xem',
    cls: 'bg-[#F2F4F2] text-[#3F4947] border border-[#BEC9C6]/80',
  },
};

const BUCKET_BADGE: Record<StudentAnalyticsBucket, { label: string; cls: string }> = {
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
  const [expandedEnrollmentId, setExpandedEnrollmentId] = useState<string | null>(null);

  // Analytics state scoped to this section
  const [mode, setMode] = useState<AnalyticsModeFilter>('practice');
  const [overview, setOverview] = useState<TeacherAnalyticsOverviewResponse | null>(null);
  const [studentStatus, setStudentStatus] = useState<AnalyticsStudentStatusFilter>('all');
  const [progressSearch, setProgressSearch] = useState('');
  const [progressPage, setProgressPage] = useState(1);
  const [studentsPageData, setStudentsPageData] =
    useState<TeacherAnalyticsStudentsResponse | null>(null);
  const [attentionStudents, setAttentionStudents] = useState<StudentAnalyticsRow[]>([]);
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
        setError('Không tìm thấy Lớp học phần hoặc bạn không được phân công lớp này.');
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
        err instanceof Error ? err.message : 'Không thể tải dữ liệu Lớp học phần.',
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
      setAttentionStudents([...atRiskRes.items, ...notStartedRes.items].slice(0, 10));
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

  const handleToggleSectionTopicUnlock = async (topicId: string) => {
    if (!section || isViewer) return;
    setActionError(null);
    setNotice(null);
    const allTopicIds = lessons.map((l) => l.backingTopicId);
    const currentSet = new Set(
      section.unlockedTopicIds === null || section.unlockedTopicIds === undefined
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
      setSection((prev) => (prev ? { ...prev, unlockedTopicIds: updated.unlockedTopicIds } : prev));
      setNotice('Đã cập nhật danh sách bài học mở khóa cho Lớp học phần.');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể cập nhật mở khóa bài học.',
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
      const updated = await dataService.updateSectionEnrollment(section.id, enr.id, {
        status: nextStatus,
      });
      setEnrollments((prev) => prev.map((e) => (e.id === enr.id ? updated : e)));
      setNotice(
        nextStatus === 'active'
          ? `Đã mở lại quyền truy cập LHP cho ${enr.fullName}.`
          : `Đã tạm khóa quyền truy cập LHP của ${enr.fullName}.`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể cập nhật trạng thái sinh viên.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStudentTopicUnlock = async (
    enr: SectionEnrollment,
    topicId: string,
  ) => {
    if (!section || isViewer) return;
    setActionError(null);
    setNotice(null);
    const baseTopicIds =
      section.unlockedTopicIds === null || section.unlockedTopicIds === undefined
        ? lessons.map((l) => l.backingTopicId)
        : section.unlockedTopicIds;
    const currentSet = new Set(
      enr.unlockedTopicIds === null || enr.unlockedTopicIds === undefined
        ? baseTopicIds
        : enr.unlockedTopicIds,
    );
    if (currentSet.has(topicId)) {
      currentSet.delete(topicId);
    } else {
      currentSet.add(topicId);
    }
    try {
      setBusyId(`enr-topic-${enr.id}-${topicId}`);
      const updated = await dataService.updateSectionEnrollment(section.id, enr.id, {
        unlockedTopicIds: Array.from(currentSet),
      });
      setEnrollments((prev) => prev.map((e) => (e.id === enr.id ? updated : e)));
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Không thể cập nhật bài học cho sinh viên.',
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
      setActionError(err instanceof Error ? err.message : 'Không thể xuất CSV.');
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

  const roleMeta = ROLE_LABELS[section?.currentUserSectionRole ?? (user?.role === 'owner' ? 'owner' : 'lead')];

  const jumpToProgressBucket = (bucket: AnalyticsStudentStatusFilter) => {
    setStudentStatus(bucket);
    setProgressPage(1);
    setActiveTab('progress');
  };

  return (
    <AppShell
      pageTitle={section ? `${section.code} — Trung tâm LHP` : 'Trung tâm Lớp học phần'}
      mobileBackTo={user?.role === 'owner' ? '/teacher/setup?tab=sections' : '/teacher?view=list'}
      mobileBackLabel="Danh sách LHP"
    >
      <div className="min-w-0 space-y-5">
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
            {/* Section Hub Header */}
            <header className="rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#F2F4F2] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#00443E]">
                      {section.code}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${roleMeta.cls}`}
                    >
                      {roleMeta.label}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-[#3F4947] tabular-nums">
                      <Users className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                      {enrollments.filter((e) => e.status === 'active').length} sinh viên
                    </span>
                  </div>
                  <h1 className="mt-2 font-display text-xl font-bold tracking-tight text-[#191C1C] sm:text-2xl">
                    {section.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-[#3F4947] sm:text-sm">
                    {section.courseCode ? `${section.courseCode} · ` : ''}
                    {section.courseTitle}
                  </p>
                </div>

                <div className="flex min-w-0 w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                  {sections.length >= 2 ? (
                    <label className="block min-w-0 w-full sm:w-auto">
                      <span className="sr-only">Chuyển nhanh Lớp học phần</span>
                      <select
                        aria-label="Chuyển nhanh Lớp học phần"
                        value={section.id}
                        onChange={(e) => navigate(`/teacher/sections/${e.target.value}`)}
                        className="min-h-[42px] w-full max-w-full min-w-0 truncate rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-1.5 text-xs font-semibold text-[#191C1C] focus:border-[#00443E] focus:outline-none sm:max-w-[280px]"
                      >
                        {sections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} — {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}

                  <Link
                    to={user?.role === 'owner' ? '/teacher/setup?tab=sections' : '/teacher?view=list'}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3 py-1.5 text-xs font-semibold text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tất cả LHP</span>
                  </Link>
                </div>
              </div>

              {isViewer ? (
                <div
                  className="mt-4 flex items-start gap-2.5 rounded-lg border border-[#602E19]/25 bg-[#FFF3EE] px-3.5 py-2.5 text-xs text-[#602E19]"
                  role="status"
                >
                  <Eye className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Bạn đang ở chế độ <strong>Chỉ xem (Viewer)</strong> cho lớp học phần này. Bạn có thể theo dõi danh sách sinh viên và tiến độ nhưng không thể thay đổi mở khóa bài học hoặc duyệt yêu cầu.
                  </span>
                </div>
              ) : null}
            </header>

            {notice ? (
              <div
                className="flex items-center gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0] px-4 py-3 text-sm font-medium text-[#223C39]"
                role="status"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                <span>{notice}</span>
              </div>
            ) : null}

            {actionError ? (
              <div
                className="flex items-center gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6] px-4 py-3 text-sm font-medium text-[#93000A]"
                role="alert"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{actionError}</span>
              </div>
            ) : null}

            {/* 4 Section Hub Tabs (mobile horizontal snap rail, desktop clean tabs) */}
            <nav
              aria-label="Phân mục Lớp học phần"
              className="flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {[
                { id: 'overview' as const, label: 'Tổng quan & Cần chú ý', icon: BarChart3 },
                {
                  id: 'roster' as const,
                  label: `Danh sách SV & Mở khóa (${enrollments.length})`,
                  icon: Users,
                },
                { id: 'progress' as const, label: 'Tiến độ & Kết quả', icon: CheckCircle2 },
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
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
                      active
                        ? 'bg-[#00443E] text-white'
                        : 'border border-[#BEC9C6]/75 bg-white text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* TAB 1: OVERVIEW & ATTENTION */}
            {activeTab === 'overview' ? (
              <div className="space-y-5">
                <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('all')}
                    className="flex min-h-[92px] flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-4 text-left transition-colors hover:border-[#00443E]/45"
                  >
                    <span className="text-xs font-medium text-[#3F4947]">Sĩ số đang học</span>
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#191C1C]">
                      {overview?.kpi.totalStudents ?? enrollments.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('passed')}
                    className="flex min-h-[92px] flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-4 text-left transition-colors hover:border-[#00443E]/45"
                  >
                    <span className="text-xs font-medium text-[#3F4947]">Tỷ lệ tham gia ôn</span>
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#00443E]">
                      {overview?.kpi.participationRatePercent ?? 0}%
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('not_started')}
                    className="flex min-h-[92px] flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-4 text-left transition-colors hover:border-[#602E19]/45"
                  >
                    <span className="text-xs font-medium text-[#3F4947]">Chưa bắt đầu ôn</span>
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#602E19]">
                      {overview?.kpi.notStartedStudents ?? 0}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => jumpToProgressBucket('at_risk')}
                    className="flex min-h-[92px] flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-4 text-left transition-colors hover:border-[#A30E0E]/45"
                  >
                    <span className="text-xs font-medium text-[#3F4947]">Cần chú ý (&lt;50%)</span>
                    <span className="font-mono text-2xl font-bold tabular-nums text-[#A30E0E]">
                      {overview?.kpi.atRiskStudentsCount ?? 0}
                    </span>
                  </button>
                </section>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Attention Students */}
                  <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-sm font-bold text-[#191C1C]">
                        Sinh viên cần theo dõi sát
                      </h2>
                      <button
                        type="button"
                        onClick={() => jumpToProgressBucket('at_risk')}
                        className="text-xs font-semibold text-[#00443E] hover:underline"
                      >
                        Xem tất cả
                      </button>
                    </div>
                    {attentionStudents.length === 0 ? (
                      <p className="mt-3 text-xs text-[#3F4947]">
                        Chưa có sinh viên nào thuộc nhóm Cần chú ý hoặc Chưa bắt đầu.
                      </p>
                    ) : (
                      <div className="mt-3 divide-y divide-[#ECEEED]">
                        {attentionStudents.map((stu) => {
                          const badge = BUCKET_BADGE[stu.statusBucket];
                          return (
                            <button
                              key={stu.email}
                              type="button"
                              onClick={() => void openStudentDetail(stu.email)}
                              className="flex min-h-[48px] w-full items-center justify-between gap-2 py-2.5 text-left hover:bg-[#F8FAF8]"
                            >
                              <div className="min-w-0">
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
                                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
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
                  <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                    <h2 className="font-display text-sm font-bold text-[#191C1C]">
                      Bài học có tỷ lệ đúng thấp nhất
                    </h2>
                    {!overview || overview.attentionLessons.length === 0 ? (
                      <p className="mt-3 text-xs text-[#3F4947]">
                        Chưa có đủ lượt làm bài để xếp hạng bài học cần củng cố.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2.5">
                        {overview.attentionLessons.map((les) => (
                          <div
                            key={les.topicId}
                            className="rounded-lg border border-[#ECEEED] bg-[#F8FAF8] p-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-sm font-semibold text-[#191C1C]">
                                <span className="font-mono text-xs text-[#00443E]">
                                  {les.lessonCode}
                                </span>{' '}
                                {les.lessonName}
                              </p>
                              <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#A30E0E]">
                                {les.weightedAccuracyPercent ?? 0}%
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-[#3F4947] tabular-nums">
                              {les.participatedStudents}/{les.totalStudents} SV tham gia ·{' '}
                              {les.submittedAttemptsCount} lượt nộp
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
              <div className="space-y-5">
                {/* Section-level lesson unlocks */}
                <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-sm font-bold text-[#191C1C]">
                        Mở khóa bài học cho toàn Lớp học phần
                      </h2>
                      <p className="mt-0.5 text-xs text-[#3F4947]">
                        Chạm vào mã bài để mở hoặc khóa nhanh cho toàn bộ sinh viên trong LHP này.
                      </p>
                    </div>
                  </div>
                  {lessons.length === 0 ? (
                    <p className="mt-3 text-xs text-[#3F4947]">
                      Học phần chưa cấu hình danh sách bài học B01..Bxx.
                    </p>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {lessons.map((les) => {
                        const isUnlocked =
                          section.unlockedTopicIds === null ||
                          section.unlockedTopicIds === undefined ||
                          section.unlockedTopicIds.includes(les.backingTopicId);
                        const isBusy = busyId === `sec-topic-${les.backingTopicId}`;
                        return (
                          <button
                            key={les.id}
                            type="button"
                            disabled={isViewer || isBusy}
                            onClick={() =>
                              void handleToggleSectionTopicUnlock(les.backingTopicId)
                            }
                            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                              isUnlocked
                                ? 'border-[#00443E]/35 bg-[#CAE5E0] text-[#00443E]'
                                : 'border-[#BEC9C6] bg-[#F2F4F2] text-[#3F4947]'
                            }`}
                          >
                            {isUnlocked ? (
                              <LockOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span className="font-mono">{les.lessonCode}</span>
                            <span className="hidden max-w-[160px] truncate sm:inline">
                              {les.lessonName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Enrolled Students List */}
                <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <h2 className="font-display text-sm font-bold text-[#191C1C]">
                      Danh sách sinh viên ghi danh ({filteredEnrollments.length})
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
                        className="min-h-[42px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] py-2 pr-3 pl-9 text-sm text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  {filteredEnrollments.length === 0 ? (
                    <p className="mt-4 text-xs text-[#3F4947]">
                      Không tìm thấy sinh viên nào trong Lớp học phần này.
                    </p>
                  ) : (
                    <div className="mt-4 divide-y divide-[#ECEEED]">
                      {filteredEnrollments.map((enr) => {
                        const isExpanded = expandedEnrollmentId === enr.id;
                        const activeUnlocked =
                          enr.unlockedTopicIds ??
                          section.unlockedTopicIds ??
                          lessons.map((l) => l.backingTopicId);
                        return (
                          <div key={enr.id} className="py-3">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-semibold text-[#00443E]">
                                    {enr.studentCode}
                                  </span>
                                  <span className="text-sm font-semibold text-[#191C1C]">
                                    {enr.fullName}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                      enr.status === 'active'
                                        ? 'bg-[#CAE5E0] text-[#00443E]'
                                        : 'bg-[#FFDAD6] text-[#93000A]'
                                    }`}
                                  >
                                    {enr.status === 'active' ? 'Đang học' : 'Tạm khóa'}
                                  </span>
                                </div>
                                <p className="mt-0.5 truncate font-mono text-xs text-[#3F4947]">
                                  {enr.email}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedEnrollmentId(isExpanded ? null : enr.id)
                                  }
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-1.5 text-xs font-semibold text-[#191C1C] hover:bg-[#F2F4F2]"
                                >
                                  <LockOpen className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                                  Mở khóa riêng
                                </button>
                                <button
                                  type="button"
                                  disabled={isViewer || busyId === `enr-status-${enr.id}`}
                                  onClick={() => void handleToggleEnrollmentStatus(enr)}
                                  className={`inline-flex min-h-[38px] items-center rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-55 ${
                                    enr.status === 'active'
                                      ? 'border-[#A30E0E]/30 bg-white text-[#93000A] hover:bg-[#FFDAD6]/35'
                                      : 'border-[#00443E]/35 bg-[#CAE5E0] text-[#00443E]'
                                  }`}
                                >
                                  {enr.status === 'active' ? 'Tạm khóa' : 'Mở lại'}
                                </button>
                              </div>
                            </div>

                            {isExpanded ? (
                              <div className="mt-3 rounded-lg border border-[#ECEEED] bg-[#F8FAF8] p-3">
                                <p className="text-[11px] font-medium text-[#3F4947]">
                                  Ghi đè bài học mở cho riêng {enr.fullName}:
                                </p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {lessons.map((les) => {
                                    const unlocked = activeUnlocked.includes(
                                      les.backingTopicId,
                                    );
                                    return (
                                      <button
                                        key={les.id}
                                        type="button"
                                        disabled={
                                          isViewer ||
                                          busyId === `enr-topic-${enr.id}-${les.backingTopicId}`
                                        }
                                        onClick={() =>
                                          void handleToggleStudentTopicUnlock(
                                            enr,
                                            les.backingTopicId,
                                          )
                                        }
                                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold disabled:opacity-55 ${
                                          unlocked
                                            ? 'border-[#00443E]/35 bg-[#CAE5E0] text-[#00443E]'
                                            : 'border-[#BEC9C6] bg-white text-[#3F4947]'
                                        }`}
                                      >
                                        {unlocked ? (
                                          <Check className="h-3 w-3" aria-hidden="true" />
                                        ) : (
                                          <Lock className="h-3 w-3" aria-hidden="true" />
                                        )}
                                        {les.lessonCode}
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
              <section className="space-y-4 rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5">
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
                        className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          mode === m.id
                            ? 'bg-[#00443E] text-white'
                            : 'border border-[#BEC9C6] bg-[#F8FAF8] text-[#3F4947]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleExportCsv()}
                    className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#191C1C] hover:bg-[#F2F4F2]"
                  >
                    <Download className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                    Xuất CSV tiến độ
                  </button>
                </div>

                {/* Status Filter & Search */}
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-wrap gap-1.5">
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
                        className={`min-h-[34px] rounded-full px-3 py-1 text-xs font-semibold ${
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
                      className="min-h-[40px] w-full rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] py-1.5 pr-3 pl-9 text-sm text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none"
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
                                    onClick={() => void openStudentDetail(row.email)}
                                    className="inline-flex min-h-[34px] items-center rounded-lg border border-[#BEC9C6] bg-white px-2.5 py-1 text-xs font-semibold text-[#00443E] hover:bg-[#CAE5E0]/50"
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
                            className="w-full rounded-xl border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3.5 text-left"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-[#191C1C]">
                                  {row.fullName}
                                </p>
                                <p className="truncate font-mono text-xs text-[#3F4947]">
                                  {row.studentCode}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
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
                          : (studentsPageData.page - 1) * studentsPageData.pageSize + 1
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
              <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-5">
                <h2 className="font-display text-sm font-bold text-[#191C1C]">
                  Yêu cầu truy cập chờ duyệt ({pendingRequests.length})
                </h2>
                {pendingRequests.length === 0 ? (
                  <p className="mt-3 text-xs text-[#3F4947]">
                    Hiện không có yêu cầu chờ duyệt nào trong phạm vi quản lý của bạn.
                  </p>
                ) : (
                  <div className="mt-3 divide-y divide-[#ECEEED]">
                    {pendingRequests.map((req) => (
                      <div
                        key={req.id}
                        className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#191C1C]">
                            {req.displayName}{' '}
                            {req.studentCode ? (
                              <span className="font-mono text-xs text-[#00443E]">
                                ({req.studentCode})
                              </span>
                            ) : null}
                          </p>
                          <p className="truncate font-mono text-xs text-[#3F4947]">
                            {req.email}
                          </p>
                          {req.note ? (
                            <p className="mt-1 text-xs text-[#3F4947]">{req.note}</p>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={isViewer || busyId === `req-${req.id}`}
                            onClick={() => void handleApproveRequest(req)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#00443E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B5D56] disabled:opacity-55"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Phê duyệt
                          </button>
                          <button
                            type="button"
                            disabled={isViewer || busyId === `req-${req.id}`}
                            onClick={() => void handleRejectRequest(req)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#A30E0E]/35 bg-white px-3.5 py-2 text-xs font-semibold text-[#93000A] hover:bg-[#FFDAD6]/35 disabled:opacity-55"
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
                      <span className="font-mono text-[#00443E]">{les.lessonCode}</span>{' '}
                      {les.lessonName}
                    </p>
                    <p className="text-[#3F4947] tabular-nums">
                      {les.submittedAttemptsCount} lượt ·{' '}
                      {les.lastAttemptAt ? formatDateTimeVi(les.lastAttemptAt) : 'Chưa làm'}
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
