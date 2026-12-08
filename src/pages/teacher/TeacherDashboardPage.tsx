import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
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
import type { DemoClass, TeacherDashboardSummary } from '../../types/domain';

const IS_PRODUCTION_BUILD = import.meta.env.VITE_APP_MODE === 'production';

export function TeacherDashboardPage() {
  const { user, isDemoMode, dataService, resetDemoData } = useAppServices();
  const showDemoUi = !IS_PRODUCTION_BUILD && isDemoMode;
  const [summary, setSummary] = useState<TeacherDashboardSummary | null>(null);
  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashboardData, classList] = await Promise.all([
        dataService.getTeacherDashboard(),
        dataService.listClasses(),
      ]);
      setSummary(dashboardData);
      setClasses(classList);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải dữ liệu bảng quản trị.',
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

  const roleDisplay =
    user?.role === 'owner' ? 'Chủ hệ thống (Owner)' : 'Giảng viên';

  return (
    <AppShell pageTitle="Quản trị Giảng viên">
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <DemoModeBanner compact />

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="break-words text-xs font-medium text-[#3F4947]">
              {user?.displayName} · {roleDisplay}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#191C1C]">
              Tổng quan quản trị lớp học
            </h1>
          </div>

          {showDemoUi ? (
            <button
              type="button"
              onClick={() => setResetOpen(true)}
              className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-[#BEC9C6] bg-white px-4 py-2 text-xs font-medium text-[#191C1C] transition-colors hover:bg-[#F8FAF8] whitespace-nowrap sm:min-h-[42px] sm:w-auto"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Khôi phục dữ liệu Demo
            </button>
          ) : null}
        </div>

        {notice ? (
          <div
            className="flex items-center gap-2 rounded-lg border border-[#BEC9C6] bg-[#CAE5E0] px-4 py-3 text-sm text-[#00443E]"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        ) : null}

        {loading ? (
          <LoadingState label="Đang tải thống kê giảng dạy…" />
        ) : error ? (
          <ErrorState message={error} />
        ) : summary ? (
          <>
            {/* 6 Overview Metric Cards */}
            <section
              aria-label="Chỉ số tổng quan"
              className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-6"
            >
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">
                  Số lớp quản lý
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#191C1C]">
                  {summary.classesCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">
                  Tổng sinh viên
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#191C1C]">
                  {summary.totalStudentsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">
                  Đã duyệt
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#00443E]">
                  {summary.activeAccountsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">
                  Đang chờ duyệt
                </p>
                <p
                  className={`mt-2 font-mono text-2xl font-bold tabular-nums ${summary.pendingRequestsCount > 0
                      ? 'text-[#602E19]'
                      : 'text-[#191C1C]'
                    }`}
                >
                  {summary.pendingRequestsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">
                  Số chủ đề
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#191C1C]">
                  {summary.topicsCount}
                </p>
              </div>
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 sm:p-4">
                <p className="text-xs font-medium text-[#3F4947]">
                  Tổng lượt làm bài
                </p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#191C1C]">
                  {summary.totalDemoAttemptsCount}
                </p>
              </div>
            </section>

            {/* Primary Teacher Actions */}
            <section className="grid min-w-0 gap-4 lg:grid-cols-12">
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-[#BEC9C6]/70 bg-white p-4 sm:p-6 lg:col-span-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#CAE5E0] text-[#00443E]">
                      <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-base font-bold text-[#191C1C] text-balance">
                      Quản lý Accept List
                    </h2>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[#3F4947] text-pretty">
                    Thêm trước từng email hoặc dán danh sách nhiều email cùng
                    lúc (Bulk Add), chỉnh sửa lớp, khóa hoặc kích hoạt lại tài
                    khoản sinh viên.
                  </p>
                </div>
                <div className="mt-5">
                  <Link
                    to="/teacher/allowlist"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56]"
                  >
                    <span>Mở Accept List</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-between gap-2.5 sm:gap-3 lg:col-span-7">
                <Link
                  to="/teacher/analytics"
                  className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#00443E]/30 bg-[#CAE5E0]/35 p-3.5 transition-colors hover:border-[#00443E]/60 hover:bg-[#CAE5E0]/55 sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#00443E] text-white">
                      <BarChart3 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-bold leading-snug text-[#00443E] text-balance">
                        Tiến độ &amp; Tỷ lệ đúng SV
                      </h2>
                      <p className="mt-0.5 text-xs leading-snug text-[#223C39] text-pretty">
                        Theo dõi % tham gia, % đúng theo tổng câu và điểm cao nhất theo Học phần, LHP, Lớp SV.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#00443E] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>

                <Link
                  to="/teacher/requests"
                  className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors hover:border-[#00443E]/40 hover:bg-[#F8FAF8] sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F2] text-[#602E19]">
                      <UserCheck className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="text-sm font-bold leading-snug text-[#191C1C] text-balance">
                          Yêu cầu chờ duyệt ({summary.pendingRequestsCount})
                        </h2>
                        {summary.pendingRequestsCount > 0 ? (
                          <span className="rounded-full bg-[#FFDAD6] px-2 py-0.5 text-[11px] font-semibold text-[#93000A]">
                            Cần xử lý
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs leading-snug text-[#3F4947] text-pretty">
                        Kiểm tra email, mã SV và phê duyệt tài khoản mới.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>

                <Link
                  to="/teacher/questions"
                  className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors hover:border-[#00443E]/40 hover:bg-[#F8FAF8] sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F2] text-[#00443E]">
                      <HelpCircle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-bold leading-snug text-[#191C1C] text-balance">
                        Ngân hàng câu hỏi &amp; CSV/JSON
                      </h2>
                      <p className="mt-0.5 text-xs leading-snug text-[#3F4947] text-pretty">
                        Tạo mới, chỉnh sửa và nhập câu hỏi hàng loạt.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>

                <Link
                  to="/teacher/setup"
                  className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors hover:border-[#00443E]/40 hover:bg-[#F8FAF8] sm:p-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F2] text-[#00443E]">
                      <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-bold leading-snug text-[#191C1C] text-balance">
                        Thiết lập lớp học &amp; học phần
                      </h2>
                      <p className="mt-0.5 text-xs leading-snug text-[#3F4947] text-pretty">
                        Quản lý Lớp SV, học phần B01..Bxx và phân quyền LHP.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>

                <Link
                  to="/catalog?mode=practice"
                  className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-[#BEC9C6]/70 bg-white p-3.5 transition-colors hover:border-[#00443E]/40 hover:bg-[#F8FAF8] lg:hidden"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F2] text-[#00443E]">
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-sm font-bold leading-snug text-[#191C1C] text-balance">
                        Xem trước khóa học Sinh viên
                      </h2>
                      <p className="mt-0.5 text-xs leading-snug text-[#3F4947] text-pretty">
                        Kiểm tra giao diện Ôn tập &amp; bài học đang mở.
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0 text-[#3F4947] transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </div>
            </section>

            {/* Classes List */}
            <section className="min-w-0 rounded-xl border border-[#BEC9C6]/70 bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#191C1C] text-balance">
                  {showDemoUi
                    ? 'Danh sách lớp sinh viên (Demo)'
                    : 'Danh sách lớp sinh viên (Lớp SV)'}
                </h2>
                <Link
                  to="/teacher/setup"
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold text-[#00443E] hover:bg-[#F2F4F2] hover:underline whitespace-nowrap sm:min-h-[32px]"
                >
                  <span>Quản lý lớp</span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
              </div>
              <div className="mt-4 divide-y divide-[#ECEEED]">
                {classes.map((cls) => (
                  <div
                    key={cls.id}
                    className="flex min-w-0 flex-col gap-1.5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#F2F4F2] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#00443E]">
                          {cls.code}
                        </span>
                        <p className="break-words text-sm font-semibold text-[#191C1C]">
                          {cls.name}
                        </p>
                      </div>
                      <p className="mt-1 break-words text-xs text-[#3F4947]">
                        {cls.description}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-[#3F4947] tabular-nums sm:whitespace-nowrap">
                      Năm học {cls.academicYear}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </div>

      {showDemoUi ? (
        <ConfirmDialog
          open={resetOpen}
          title="Xác nhận khôi phục dữ liệu Demo?"
          description="Thao tác này khôi phục Accept List, yêu cầu truy cập, bài làm và lịch sử về bộ dữ liệu mẫu ban đầu. Các thay đổi bạn vừa tạo sẽ bị xóa."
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
