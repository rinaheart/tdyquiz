import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  FileClock,
  Flag,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import {
  DemoModeBanner,
  ErrorState,
  LoadingState,
} from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
import type { TeacherDashboardSummary } from '../../types/domain';

const IS_PRODUCTION_BUILD = import.meta.env.VITE_APP_MODE === 'production';

export function OwnerDashboardPage() {
  const { user, isDemoMode, dataService, resetDemoData } = useAppServices();
  const showDemoUi = !IS_PRODUCTION_BUILD && isDemoMode;
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dashboardData = await dataService.getTeacherDashboard();
      setSummary(dashboardData);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu Trung tâm vận hành hệ thống.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await resetDemoData();
      setResetOpen(false);
      setNotice('Đã khôi phục toàn bộ dữ liệu Demo về trạng thái gốc.');
      await loadData();
    } finally {
      setResetting(false);
    }
  };

  const unassignedCount = summary?.unassignedSectionsCount ?? 0;
  const openFlagsCount = summary?.openFlagsCount ?? 0;
  const activeSectionsCount = summary?.activeSectionsCount ?? 0;
  const publishedQuestionsCount = summary?.publishedQuestionsCount ?? 0;

  return (
    <AppShell pageTitle="Trung tâm vận hành Owner" compactMainPadding>
      <div className="min-w-0 space-y-4 sm:space-y-6">
        <DemoModeBanner compact />

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="break-words text-xs font-medium text-[#3F4947]">
              {user?.displayName} · Chủ hệ thống (Owner)
            </p>
            <h1 className="mt-0.5 font-display text-xl font-bold tracking-tight text-[#191C1C] sm:mt-1 sm:text-2xl">
              Tổng quan vận hành hệ thống
            </h1>
          </div>

          {showDemoUi ? (
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-[#BEC9C6] bg-white px-4 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:bg-[#F2F4F2] whitespace-nowrap sm:min-h-[42px] sm:w-auto"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Khôi phục dữ liệu Demo
            </button>
          ) : null}
        </div>

        {notice ? (
          <div
            className="flex items-center gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0] px-4 py-3 text-sm font-medium text-[#223C39]"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        ) : null}

        {loading ? (
          <LoadingState label="Đang tải chỉ số vận hành hệ thống…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : summary ? (
          <>
            {/* 6 System KPI Cards (2-col on mobile) */}
            <section
              aria-label="Chỉ số sức khỏe hệ thống"
              className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-6"
            >
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3 sm:p-4">
                <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">Tài khoản hoạt động</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#00443E] sm:mt-2 sm:text-2xl">
                  {summary.activeAccountsCount}
                </p>
              </div>

              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3 sm:p-4">
                <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">LHP đang hoạt động</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#191C1C] sm:mt-2 sm:text-2xl">
                  {activeSectionsCount}
                </p>
              </div>

              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3 sm:p-4">
                <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">LHP chưa gán GV</p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums sm:mt-2 sm:text-2xl ${
                    unassignedCount > 0 ? 'text-[#602E19]' : 'text-[#00443E]'
                  }`}
                >
                  {unassignedCount}
                </p>
              </div>

              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3 sm:p-4">
                <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">Câu hỏi xuất bản</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#191C1C] sm:mt-2 sm:text-2xl">
                  {publishedQuestionsCount}
                </p>
              </div>

              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3 sm:p-4">
                <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">Yêu cầu chờ duyệt</p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums sm:mt-2 sm:text-2xl ${
                    summary.pendingRequestsCount > 0 ? 'text-[#602E19]' : 'text-[#191C1C]'
                  }`}
                >
                  {summary.pendingRequestsCount}
                </p>
              </div>

              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3 sm:p-4">
                <p className="text-[11px] font-medium text-[#3F4947] sm:text-xs">Báo lỗi đang mở</p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums sm:mt-2 sm:text-2xl ${
                    openFlagsCount > 0 ? 'text-[#A30E0E]' : 'text-[#00443E]'
                  }`}
                >
                  {openFlagsCount}
                </p>
              </div>
            </section>

            {/* Action Center — prominent right after KPIs, full-width touchable rows on mobile */}
            <section aria-label="Trung tâm hành động" className="space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#191C1C] sm:text-base">
                  Trung tâm hành động cần xử lý
                </h2>
                <span className="rounded-full bg-[#CAE5E0] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#00443E] tabular-nums">
                  {unassignedCount + summary.pendingRequestsCount + openFlagsCount} việc cần chú ý
                </span>
              </div>

              <div className="grid min-w-0 grid-cols-1 gap-2 sm:gap-3 md:grid-cols-2">
                <Link
                  to="/teacher/setup?tab=sections&filter=unassigned"
                  className="group flex min-h-[56px] w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/80 bg-white px-3.5 py-2.5 transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8] sm:min-h-[84px] sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 sm:items-start">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${
                        unassignedCount > 0
                          ? 'bg-[#FFF3EE] text-[#602E19]'
                          : 'bg-[#CAE5E0] text-[#223C39]'
                      }`}
                    >
                      <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold leading-snug text-[#191C1C]">
                        Phân công Lớp học phần chưa có GV
                      </h3>
                      <p className="mt-1 hidden text-xs leading-relaxed text-[#3F4947] sm:block">
                        Gán giảng viên phụ trách chính, trợ giảng hoặc quyền chỉ xem cùng thời hạn theo học kỳ.
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                        unassignedCount > 0
                          ? 'bg-[#FFF3EE] text-[#602E19] ring-1 ring-[#602E19]/25'
                          : 'bg-[#CAE5E0] text-[#223C39]'
                      }`}
                    >
                      {unassignedCount} LHP
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5 sm:h-5 sm:w-5" aria-hidden="true" />
                  </div>
                </Link>

                <Link
                  to="/teacher/requests"
                  className="group flex min-h-[56px] w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/80 bg-white px-3.5 py-2.5 transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8] sm:min-h-[84px] sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 sm:items-start">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${
                        summary.pendingRequestsCount > 0
                          ? 'bg-[#FFF3EE] text-[#602E19]'
                          : 'bg-[#F2F4F2] text-[#00443E]'
                      }`}
                    >
                      <UserCheck className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold leading-snug text-[#191C1C]">
                        Phê duyệt yêu cầu truy cập
                      </h3>
                      <p className="mt-1 hidden text-xs leading-relaxed text-[#3F4947] sm:block">
                        Xác minh email, mã sinh viên và kích hoạt quyền truy cập theo Lớp SV.
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                        summary.pendingRequestsCount > 0
                          ? 'bg-[#FFDAD6] text-[#93000A]'
                          : 'bg-[#F2F4F2] text-[#3F4947]'
                      }`}
                    >
                      {summary.pendingRequestsCount} chờ duyệt
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5 sm:h-5 sm:w-5" aria-hidden="true" />
                  </div>
                </Link>

                <Link
                  to="/teacher/questions?flagStatus=open"
                  className="group flex min-h-[56px] w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/80 bg-white px-3.5 py-2.5 transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8] sm:min-h-[84px] sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 sm:items-start">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${
                        openFlagsCount > 0
                          ? 'bg-[#FFDAD6] text-[#93000A]'
                          : 'bg-[#CAE5E0] text-[#223C39]'
                      }`}
                    >
                      <Flag className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold leading-snug text-[#191C1C]">
                        Xử lý báo lỗi câu hỏi
                      </h3>
                      <p className="mt-1 hidden text-xs leading-relaxed text-[#3F4947] sm:block">
                        Rà soát phản hồi từ sinh viên và giảng viên về đáp án, chính tả hoặc nội dung câu hỏi.
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-1 font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                        openFlagsCount > 0
                          ? 'bg-[#FFDAD6] text-[#93000A]'
                          : 'bg-[#CAE5E0] text-[#223C39]'
                      }`}
                    >
                      {openFlagsCount} đang mở
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5 sm:h-5 sm:w-5" aria-hidden="true" />
                  </div>
                </Link>

                <Link
                  to="/owner/audit-logs"
                  className="group flex min-h-[56px] w-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/80 bg-white px-3.5 py-2.5 transition-colors hover:border-[#00443E]/45 hover:bg-[#F8FAF8] sm:min-h-[84px] sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3 sm:items-start">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#CAE5E0] text-[#00443E] sm:h-10 sm:w-10">
                      <FileClock className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold leading-snug text-[#191C1C]">
                        Nhật ký quản trị (Audit Logs)
                      </h3>
                      <p className="mt-1 hidden text-xs leading-relaxed text-[#3F4947] sm:block">
                        Tra cứu lịch sử phân quyền, phê duyệt, nhập câu hỏi và xử lý báo lỗi bất biến.
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-[#F2F4F2] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#3F4947] whitespace-nowrap">
                      Tra cứu
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5 sm:h-5 sm:w-5" aria-hidden="true" />
                  </div>
                </Link>
              </div>
            </section>

            {/* Quick System Modules */}
            <section
              aria-label="Khu vực quản trị toàn hệ thống"
              className="rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-5"
            >
              <h2 className="font-display text-sm font-bold text-[#191C1C]">
                Điều hướng nhanh toàn hệ thống
              </h2>
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:mt-3 lg:grid-cols-4">
                <Link
                  to="/teacher/setup"
                  className="flex min-h-[48px] min-w-0 items-center gap-2 rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] px-3 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F2F4F2] sm:gap-2.5 sm:px-3.5 sm:text-sm"
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Thiết lập &amp; Phân quyền</span>
                </Link>
                <Link
                  to="/teacher/allowlist"
                  className="flex min-h-[48px] min-w-0 items-center gap-2 rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] px-3 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F2F4F2] sm:gap-2.5 sm:px-3.5 sm:text-sm"
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Accept List tài khoản</span>
                </Link>
                <Link
                  to="/teacher/analytics"
                  className="flex min-h-[48px] min-w-0 items-center gap-2 rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] px-3 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F2F4F2] sm:gap-2.5 sm:px-3.5 sm:text-sm"
                >
                  <BarChart3 className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Báo cáo toàn trường</span>
                </Link>
                <Link
                  to="/catalog?mode=practice"
                  className="flex min-h-[48px] min-w-0 items-center gap-2 rounded-lg border border-[#BEC9C6]/70 bg-[#F8FAF8] px-3 py-2 text-xs font-semibold text-[#191C1C] transition-colors hover:border-[#00443E]/45 hover:bg-[#F2F4F2] sm:gap-2.5 sm:px-3.5 sm:text-sm"
                >
                  <BookOpen className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                  <span className="truncate">Xem trước khóa học SV</span>
                </Link>
              </div>
              <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[#ECEEED] pt-3 text-xs text-[#3F4947] sm:mt-4 sm:gap-x-5">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Users className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
                  Tổng sinh viên: <strong className="font-mono text-[#191C1C]">{summary.totalStudentsCount}</strong>
                </span>
                <span className="tabular-nums">
                  Bị khóa: <strong className="font-mono text-[#93000A]">{summary.blockedAccountsCount}</strong>
                </span>
                <span className="tabular-nums">
                  Tổng lượt làm bài: <strong className="font-mono text-[#191C1C]">{summary.totalDemoAttemptsCount}</strong>
                </span>
              </div>
            </section>
          </>
        ) : null}
      </div>

      {showDemoUi ? (
        <ConfirmDialog
          open={resetOpen}
          title="Xác nhận khôi phục dữ liệu Demo?"
          description="Thao tác này khôi phục Accept List, phân quyền, báo lỗi câu hỏi và lịch sử về bộ dữ liệu mẫu ban đầu."
          confirmLabel="Khôi phục dữ liệu mẫu"
          tone="danger"
          busy={resetting}
          onConfirm={() => void handleConfirmReset()}
          onCancel={() => setResetOpen(false)}
        />
      ) : null}
    </AppShell>
  );
}
