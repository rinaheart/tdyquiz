import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ChevronRight,
  Clock,
  GraduationCap,
  HelpCircle,
  UserCheck,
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
      return {
        label: 'Chỉ xem',
        className: 'bg-[#F2F4F2] text-[#3F4947] border border-[#BEC9C6]/80',
      };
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
    <AppShell pageTitle="Lớp học phần của tôi" compactMainPadding>
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <DemoModeBanner compact />

        <header className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-[#191C1C] sm:text-2xl">
              Lớp học phần của tôi
            </h1>
            <p className="mt-0.5 truncate text-xs font-medium text-[#3F4947]">
              {user?.displayName} · Giảng viên
              {activeSections.length > 0 ? (
                <span className="font-mono tabular-nums">
                  {' '}
                  · {activeSections.length} LHP đang dạy
                </span>
              ) : null}
            </p>
          </div>

          {summary && summary.pendingRequestsCount > 0 ? (
            <Link
              to="/teacher/requests"
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-between gap-2 rounded-xl border border-[#602E19]/30 bg-[#FFF3EE] px-3.5 py-2 text-xs font-semibold text-[#602E19] transition-colors hover:bg-[#FFB69B]/30 sm:w-auto sm:justify-center"
            >
              <span className="inline-flex items-center gap-2">
                <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">
                  {summary.pendingRequestsCount} yêu cầu chờ duyệt
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 sm:hidden" aria-hidden="true" />
            </Link>
          ) : null}
        </header>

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
            <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Link
                to="/teacher/questions"
                className="flex min-h-[52px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-3 text-sm font-semibold text-[#191C1C] hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <HelpCircle className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Ngân hàng câu hỏi</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947]" aria-hidden="true" />
              </Link>
              <Link
                to="/catalog?mode=practice"
                className="flex min-h-[52px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-3 text-sm font-semibold text-[#191C1C] hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <BookOpen className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Xem trước khóa học</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947]" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <>
            <section
              aria-label="Danh sách Lớp học phần đang hoạt động"
              className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 md:gap-4"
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
                const atRisk = metric?.atRiskStudentsCount ?? 0;
                const courseTitle = sec.courseTitle ?? sec.name;
                const showSectionSubtitle =
                  Boolean(sec.name) &&
                  sec.name.trim().toLowerCase() !== courseTitle.trim().toLowerCase();

                return (
                  <Link
                    key={sec.id}
                    to={`/teacher/sections/${sec.id}`}
                    className="group flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/75 bg-white p-3.5 transition-colors duration-100 hover:border-[#00443E]/55 hover:bg-[#F8FAF8] active:bg-[#F2F4F2] sm:p-4"
                  >
                    <div className="min-w-0">
                      {/* Line 1: Mã LHP + Tên học phần + Chevron */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-baseline gap-2">
                          <span className="shrink-0 rounded-md bg-[#F2F4F2] px-2 py-0.5 font-mono text-xs font-bold text-[#00443E]">
                            {sec.code}
                          </span>
                          <h2 className="min-w-0 flex-1 truncate font-display text-sm font-bold leading-snug text-[#191C1C] group-hover:text-[#00443E] sm:text-base">
                            {courseTitle}
                          </h2>
                        </div>
                        <ChevronRight
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                          aria-hidden="true"
                        />
                      </div>

                      {/* Line 2: Tên LHP & Vai trò */}
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <p className="min-w-0 truncate text-xs text-[#3F4947]">
                          {showSectionSubtitle
                            ? sec.name
                            : sec.courseCode
                              ? `Học phần ${sec.courseCode}`
                              : 'Lớp học phần đang hoạt động'}
                        </p>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${roleBadge.className}`}
                        >
                          {roleBadge.label}
                        </span>
                      </div>

                      {myAssignment?.expiresAt ? (
                        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#602E19]">
                          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            Hiệu lực đến {formatDateTimeVi(myAssignment.expiresAt)}
                          </span>
                        </p>
                      ) : null}
                    </div>

                    {/* 3 Actionable Metrics in 1 Compact Row */}
                    <div className="mt-3 grid min-w-0 grid-cols-3 gap-2 border-t border-[#ECEEED] pt-3">
                      <div className="min-w-0 rounded-lg bg-[#F8FAF8] px-2.5 py-2">
                        <p className="truncate text-[11px] font-medium text-[#3F4947]">
                          Sĩ số
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold leading-none tabular-nums text-[#191C1C]">
                          {totalStudents}
                        </p>
                      </div>
                      <div className="min-w-0 rounded-lg bg-[#F8FAF8] px-2.5 py-2">
                        <p className="truncate text-[11px] font-medium text-[#3F4947]">
                          % đã ôn
                        </p>
                        <p className="mt-0.5 font-mono text-base font-bold leading-none tabular-nums text-[#00443E]">
                          {participationRate}%
                        </p>
                      </div>
                      <div className="min-w-0 rounded-lg bg-[#F8FAF8] px-2.5 py-2">
                        <p className="truncate text-[11px] font-medium text-[#3F4947]">
                          Cần chú ý
                        </p>
                        <p
                          className={`mt-0.5 font-mono text-base font-bold leading-none tabular-nums ${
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
              <section className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-4">
                <h2 className="font-display text-sm font-bold text-[#3F4947]">
                  Lớp học phần đã lưu trữ ({archivedSections.length})
                </h2>
                <div className="mt-2 divide-y divide-[#ECEEED]">
                  {archivedSections.map((sec) => (
                    <Link
                      key={sec.id}
                      to={`/teacher/sections/${sec.id}`}
                      className="flex min-h-[44px] min-w-0 items-center justify-between gap-3 py-2 text-sm text-[#3F4947] hover:text-[#00443E]"
                    >
                      <span className="min-w-0 truncate">
                        <strong className="font-mono text-xs">{sec.code}</strong> · {sec.name}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Quick Teacher Utilities */}
            <section className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-3">
              <Link
                to="/teacher/analytics"
                className="flex min-h-[48px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <BarChart3 className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Báo cáo tiến độ</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947]" aria-hidden="true" />
              </Link>
              <Link
                to="/teacher/questions"
                className="flex min-h-[48px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <HelpCircle className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Ngân hàng câu hỏi</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947]" aria-hidden="true" />
              </Link>
              <Link
                to="/catalog?mode=practice"
                className="flex min-h-[48px] min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8]"
              >
                <span className="inline-flex min-w-0 items-center gap-2.5">
                  <GraduationCap className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Xem khóa học như SV</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947]" aria-hidden="true" />
              </Link>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
