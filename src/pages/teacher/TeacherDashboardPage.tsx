import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  ChevronRight,
  Clock,
  GraduationCap,
  HelpCircle,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import {
  DemoModeBanner,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type {
  CourseSection,
  SectionAnalyticsRow,
  SectionTeacherRole,
  TeacherDashboardSummary,
} from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

function getSectionRoleBadge(role?: SectionTeacherRole | 'owner' | null): {
  label: string;
  className: string;
} {
  switch (role) {
    case 'owner':
      return { label: 'Owner', className: 'bg-[#00443E] text-white' };
    case 'assistant':
      return { label: 'Trợ giảng', className: 'bg-[#CAE5E0] text-[#223C39]' };
    case 'viewer':
      return { label: 'Chỉ xem', className: 'bg-[#F2F4F2] text-[#3F4947] border border-[#BEC9C6]/80' };
    default:
      return { label: 'Phụ trách chính', className: 'bg-[#CAE5E0] text-[#00443E]' };
  }
}

export function TeacherDashboardPage() {
  const { user, dataService } = useAppServices();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const forceListView = searchParams.get('view') === 'list';

  const [sections, setSections] = useState<CourseSection[]>([]);
  const [sectionMetricsById, setSectionMetricsById] = useState<
    Record<string, SectionAnalyticsRow>
  >({});
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (user?.role === 'owner') return;
    setLoading(true);
    setError(null);
    try {
      const [sectionList, overviewRes, dashRes] = await Promise.all([
        dataService.listCourseSections(),
        dataService.getTeacherAnalyticsOverview({ mode: 'practice' }).catch(() => null),
        dataService.getTeacherDashboard().catch(() => null),
      ]);
      setSections(sectionList);
      setSummary(dashRes);
      if (overviewRes) {
        const map: Record<string, SectionAnalyticsRow> = {};
        for (const row of overviewRes.bySection) {
          map[row.sectionId] = row;
        }
        setSectionMetricsById(map);
      }

      const activeSections = sectionList.filter((s) => s.status === 'active');
      if (activeSections.length === 1 && !forceListView) {
        navigate(`/teacher/sections/${activeSections[0].id}`, { replace: true });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải danh sách Lớp học phần của bạn.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, forceListView, navigate, user?.role]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeSections = useMemo(
    () => sections.filter((s) => s.status === 'active'),
    [sections],
  );
  const archivedSections = useMemo(
    () => sections.filter((s) => s.status !== 'active'),
    [sections],
  );

  if (user?.role === 'owner') {
    return <Navigate to="/owner" replace />;
  }

  return (
    <AppShell pageTitle="Lớp học phần của tôi">
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <DemoModeBanner compact />

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="break-words text-xs font-medium text-[#3F4947]">
              {user?.displayName} · Giảng viên
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#191C1C]">
              Lớp học phần của tôi
            </h1>
            <p className="mt-1 text-sm text-[#3F4947]">
              Chọn một lớp học phần để quản lý sinh viên, mở khóa bài học và theo dõi tiến độ ôn tập.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {summary && summary.pendingRequestsCount > 0 ? (
              <Link
                to="/teacher/requests"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#602E19]/30 bg-[#FFF3EE] px-3.5 py-2 text-xs font-semibold text-[#602E19] transition-colors hover:bg-[#FFB69B]/35"
              >
                <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  {summary.pendingRequestsCount} yêu cầu chờ duyệt
                </span>
              </Link>
            ) : null}
          </div>
        </div>

        {loading ? (
          <LoadingState label="Đang tải danh sách Lớp học phần được phân công…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : sections.length === 0 ? (
          <div className="space-y-4">
            <EmptyState
              title="Bạn chưa được phân công Lớp học phần nào"
              description="Vui lòng liên hệ Chủ hệ thống (Owner) để được gán vào Lớp học phần giảng dạy hoặc cấp quyền Ngân hàng câu hỏi."
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Link
                to="/teacher/questions"
                className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-3 text-sm font-semibold text-[#191C1C] hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <HelpCircle className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                  Ngân hàng câu hỏi
                </span>
                <ChevronRight className="h-4 w-4 text-[#3F4947]" aria-hidden="true" />
              </Link>
              <Link
                to="/catalog?mode=practice"
                className="flex min-h-[56px] items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-3 text-sm font-semibold text-[#191C1C] hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <BookOpen className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                  Xem trước khóa học
                </span>
                <ChevronRight className="h-4 w-4 text-[#3F4947]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            <section
              aria-label="Danh sách Lớp học phần đang hoạt động"
              className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2"
            >
              {activeSections.map((sec) => {
                const metric = sectionMetricsById[sec.id];
                const roleBadge = getSectionRoleBadge(sec.currentUserSectionRole);
                const myAssignment = sec.assignedTeachers?.find(
                  (t) =>
                    t.teacherUserId === user?.id ||
                    t.email.toLowerCase() === (user?.email ?? '').toLowerCase(),
                );
                const totalStudents = metric?.totalStudents ?? sec.accountCount;
                const participationRate = metric?.participationRatePercent ?? 0;
                const notStarted = metric?.notStartedStudents ?? totalStudents;
                const atRisk = metric?.atRiskStudentsCount ?? 0;

                return (
                  <Link
                    key={sec.id}
                    to={`/teacher/sections/${sec.id}`}
                    className="group flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/75 bg-white p-4 transition-colors hover:border-[#00443E]/55 hover:bg-[#F8FAF8] sm:p-5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-[#F2F4F2] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#00443E]">
                            {sec.code}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${roleBadge.className}`}
                          >
                            {roleBadge.label}
                          </span>
                        </div>
                        <ChevronRight
                          className="h-5 w-5 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                          aria-hidden="true"
                        />
                      </div>

                      <h2 className="mt-2.5 font-display text-base font-bold leading-snug text-[#191C1C]">
                        {sec.name}
                      </h2>
                      <p className="mt-0.5 text-xs text-[#3F4947]">
                        {sec.courseCode ? `${sec.courseCode} · ` : ''}
                        {sec.courseTitle ?? 'Học phần'}
                      </p>

                      {myAssignment?.expiresAt ? (
                        <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#602E19]">
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          Hiệu lực đến {formatDateTimeVi(myAssignment.expiresAt)}
                        </p>
                      ) : null}
                    </div>

                    {/* 4 Actionable Metrics */}
                    <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#ECEEED] pt-3.5 sm:grid-cols-4">
                      <div className="rounded-lg bg-[#F8FAF8] px-2.5 py-2">
                        <p className="text-[11px] text-[#3F4947]">Sĩ số</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#191C1C]">
                          {totalStudents}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F8FAF8] px-2.5 py-2">
                        <p className="text-[11px] text-[#3F4947]">Tham gia ôn</p>
                        <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#00443E]">
                          {participationRate}%
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F8FAF8] px-2.5 py-2">
                        <p className="text-[11px] text-[#3F4947]">Chưa bắt đầu</p>
                        <p
                          className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                            notStarted > 0 ? 'text-[#602E19]' : 'text-[#191C1C]'
                          }`}
                        >
                          {notStarted}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#F8FAF8] px-2.5 py-2">
                        <p className="text-[11px] text-[#3F4947]">Cần chú ý</p>
                        <p
                          className={`mt-0.5 font-mono text-base font-bold tabular-nums ${
                            atRisk > 0 ? 'text-[#A30E0E]' : 'text-[#00443E]'
                          }`}
                        >
                          {atRisk}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </section>

            {archivedSections.length > 0 ? (
              <section className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4">
                <h2 className="text-sm font-bold text-[#3F4947]">
                  Lớp học phần đã lưu trữ ({archivedSections.length})
                </h2>
                <div className="mt-2 divide-y divide-[#ECEEED]">
                  {archivedSections.map((sec) => (
                    <Link
                      key={sec.id}
                      to={`/teacher/sections/${sec.id}`}
                      className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm text-[#3F4947] hover:text-[#00443E]"
                    >
                      <span className="truncate">
                        <strong className="font-mono text-xs">{sec.code}</strong> · {sec.name}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Quick Teacher Utilities */}
            <section className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <Link
                to="/teacher/analytics"
                className="flex min-h-[52px] items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-3 text-sm font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <BarChart3 className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                  Báo cáo tiến độ tổng hợp
                </span>
                <ChevronRight className="h-4 w-4 text-[#3F4947]" aria-hidden="true" />
              </Link>
              <Link
                to="/teacher/questions"
                className="flex min-h-[52px] items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-3 text-sm font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <HelpCircle className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                  Ngân hàng câu hỏi
                </span>
                <ChevronRight className="h-4 w-4 text-[#3F4947]" aria-hidden="true" />
              </Link>
              <Link
                to="/catalog?mode=practice"
                className="flex min-h-[52px] items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-3 text-sm font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <GraduationCap className="h-4 w-4 text-[#00443E]" aria-hidden="true" />
                  Xem khóa học như SV
                </span>
                <ChevronRight className="h-4 w-4 text-[#3F4947]" aria-hidden="true" />
              </Link>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
