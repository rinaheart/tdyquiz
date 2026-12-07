import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Settings2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { getVietnameseAvatarInitial } from '../../utils/accountMetrics';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { TdyQuizLogo } from '../common/TdyQuizLogo';

interface NavItem {
  to: string;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
  desktopOnly?: boolean;
}

const STUDENT_NAV: NavItem[] = [
  {
    to: '/student',
    label: 'Tổng quan',
    mobileLabel: 'Tổng quan',
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: '/catalog',
    label: 'Khóa học & Chủ đề',
    mobileLabel: 'Khóa học',
    icon: BookOpen,
  },
  {
    to: '/history',
    label: 'Lịch sử làm bài',
    mobileLabel: 'Lịch sử',
    icon: Clock,
  },
];

const TEACHER_NAV: NavItem[] = [
  {
    to: '/teacher',
    label: 'Tổng quan',
    mobileLabel: 'Tổng quan',
    icon: LayoutDashboard,
    end: true,
  },
  {
    to: '/teacher/allowlist',
    label: 'Accept List',
    mobileLabel: 'Accept List',
    icon: ShieldCheck,
  },
  {
    to: '/teacher/requests',
    label: 'Yêu cầu chờ duyệt',
    mobileLabel: 'Chờ duyệt',
    icon: UserCheck,
  },
  {
    to: '/teacher/questions',
    label: 'Ngân hàng câu hỏi',
    mobileLabel: 'Câu hỏi',
    icon: FileSpreadsheet,
  },
  {
    to: '/teacher/setup',
    label: 'Thiết lập lớp & học phần',
    mobileLabel: 'Thiết lập',
    icon: Settings2,
  },
  {
    to: '/catalog',
    label: 'Xem khóa học',
    mobileLabel: 'Khóa học',
    icon: BookOpen,
    desktopOnly: true,
  },
];

interface AppShellProps {
  children: React.ReactNode;
  hideMobileNav?: boolean;
  pageTitle?: string;
  /** Optional mobile back destination shown in the compact top bar on drill-down screens */
  mobileBackTo?: string;
  mobileBackLabel?: string;
  /** Optional custom mobile top bar (e.g. distraction-free quiz runner header) */
  mobileTopBar?: React.ReactNode;
}

export function AppShell({
  children,
  hideMobileNav = false,
  pageTitle,
  mobileBackTo,
  mobileBackLabel = 'Quay lại',
  mobileTopBar,
}: AppShellProps) {
  const { user, session, isDemoMode, syncProfileEmail, signOut } =
    useAppServices();
  const navigate = useNavigate();
  const location = useLocation();
  const [syncingEmail, setSyncingEmail] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isTeacher = user?.role === 'teacher' || user?.role === 'owner';
  const navItems = isTeacher ? TEACHER_NAV : STUDENT_NAV;
  const mobileNavItems = navItems.filter((item) => !item.desktopOnly);
  const avatarInitial = getVietnameseAvatarInitial(
    user?.displayName,
    user?.firstName,
  );
  const isAccountPage = location.pathname === '/account';

  useEffect(() => {
    document.title = pageTitle
      ? `${pageTitle} — TdyQuiz`
      : 'TdyQuiz — Học tập & Kiểm tra trắc nghiệm';
  }, [pageTitle]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const handleSyncEmail = async () => {
    setSyncError(null);
    setSyncNotice(null);
    try {
      setSyncingEmail(true);
      await syncProfileEmail();
      setSyncNotice('Đã đồng bộ email tài khoản Google với hồ sơ hệ thống.');
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Không thể đồng bộ email mới do xung đột tài khoản (EMAIL_CONFLICT).',
      );
    } finally {
      setSyncingEmail(false);
    }
  };

  const roleLabel =
    user?.role === 'owner'
      ? 'Owner'
      : user?.role === 'teacher'
        ? 'Giảng viên'
        : 'Sinh viên';

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8FAF8] text-[#191C1C] lg:flex">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Thanh điều hướng chính"
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-[272px] lg:flex-col lg:border-r lg:border-[#BEC9C6]/60 lg:bg-white"
      >
        <div className="flex h-[72px] items-center gap-3 border-b border-[#BEC9C6]/45 px-6">
          <TdyQuizLogo className="h-9 w-9 shrink-0" />
          <Link
            to={isTeacher ? '/teacher' : '/student'}
            className="min-w-0 leading-tight"
          >
            <span className="block text-lg font-bold tracking-tight text-[#191C1C] whitespace-nowrap">
              TdyQuiz
            </span>
            <span className="block text-[11px] font-medium text-[#3F4947] whitespace-nowrap">
              Hệ thống trắc nghiệm
            </span>
          </Link>
        </div>

        <nav className="flex-1 space-y-1.5 px-4 py-5" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-3 rounded-full px-4 py-2.5 text-sm transition-colors duration-100 ease-out whitespace-nowrap ${
                    isActive
                      ? 'bg-[#CAE5E0] font-semibold text-[#00443E]'
                      : 'font-medium text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                  }`
                }
              >
                <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[#BEC9C6]/45 p-4">
          <Link
            to="/account"
            className={`group mb-3 flex items-center gap-3 rounded-[20px] border p-3 transition-colors duration-100 ease-out ${
              isAccountPage
                ? 'border-[#00443E]/30 bg-[#CAE5E0]/55'
                : 'border-[#BEC9C6]/60 bg-[#F8FAF8] hover:border-[#00443E]/40 hover:bg-[#F2F4F2]'
            }`}
          >
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00443E] text-sm font-bold text-white"
              aria-hidden="true"
            >
              {avatarInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#191C1C]">
                {user?.displayName ?? 'Tài khoản'}
              </p>
              <p className="truncate text-xs text-[#3F4947]">{user?.email}</p>
              <p className="mt-0.5 text-[11px] font-medium text-[#00443E]">
                {roleLabel}
                {isDemoMode ? ' · Demo' : ''}
              </p>
            </div>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
              aria-hidden="true"
            />
          </Link>

          <div className="space-y-2">
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={handleSignOut}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[#BEC9C6]/80 bg-white px-4 py-2 text-xs font-semibold text-[#3F4947] transition-colors duration-100 ease-out hover:border-[#BA1A1A]/40 hover:bg-[#FFDAD6]/30 hover:text-[#BA1A1A] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-[272px]">
        {/* Mobile Top Bar (52px — combined with 62px bottom nav = 114px = 13.5% of 844px) */}
        {mobileTopBar ? (
          <header className="sticky top-0 z-30 border-b border-[#BEC9C6]/50 bg-[#F8FAF8]/95 pt-safe backdrop-blur-md lg:hidden">
            {mobileTopBar}
          </header>
        ) : (
          <header className="sticky top-0 z-30 border-b border-[#BEC9C6]/50 bg-[#F8FAF8]/95 pt-safe backdrop-blur-md lg:hidden">
            <div className="flex h-[52px] items-center justify-between gap-2 px-4">
              {mobileBackTo ? (
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <Link
                    to={mobileBackTo}
                    aria-label={mobileBackLabel}
                    className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#191C1C] transition-colors duration-100 hover:bg-[#ECEEED] active:bg-[#CAE5E0]"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </Link>
                  <span className="min-w-0 truncate text-[16px] font-semibold tracking-tight text-[#191C1C]">
                    {pageTitle ?? 'TdyQuiz'}
                  </span>
                </div>
              ) : (
                <Link
                  to={isTeacher ? '/teacher' : '/student'}
                  className="inline-flex min-h-[44px] min-w-0 shrink-0 items-center gap-2.5 font-bold text-[#191C1C] whitespace-nowrap"
                >
                  <TdyQuizLogo className="h-7 w-7 shrink-0" />
                  <span className="text-[17px] tracking-tight">TdyQuiz</span>
                </Link>
              )}

              <div className="flex shrink-0 items-center gap-1.5">
                {!mobileBackTo ? <PWAInstallButton variant="compact" /> : null}
                {!isAccountPage ? (
                  <Link
                    to="/account"
                    aria-label="Tài khoản cá nhân"
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors duration-100 hover:bg-[#ECEEED]"
                  >
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#00443E] text-xs font-bold text-white shadow-xs">
                      {avatarInitial}
                    </span>
                  </Link>
                ) : null}
              </div>
            </div>
          </header>
        )}

        <main
          className={`mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-10 lg:py-8 ${
            hideMobileNav
              ? 'pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] lg:pb-12'
              : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-12'
          }`}
        >
          {session?.emailMismatch && session.tokenEmail ? (
            <div
              className="mb-5 rounded-[20px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#92400E]"
              role="alert"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[#78350F] break-words">
                      Email trên token Google (
                      <span className="break-all font-mono">
                        {session.tokenEmail}
                      </span>
                      ) khác với email hồ sơ hệ thống (
                      <span className="break-all font-mono">
                        {session.email}
                      </span>
                      ).
                    </p>
                    <p className="mt-0.5 text-xs text-[#92400E]">
                      Nhấn đồng bộ nếu bạn vừa đổi địa chỉ email Google chính và
                      muốn cập nhật hồ sơ hiển thị.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={syncingEmail}
                  onClick={() => void handleSyncEmail()}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full bg-[#B45309] px-4 py-2 text-xs font-semibold text-white hover:bg-[#92400E] disabled:opacity-60"
                >
                  {syncingEmail ? 'Đang đồng bộ...' : 'Đồng bộ email Google mới'}
                </button>
              </div>
              {syncError ? (
                <p className="mt-2 rounded-xl border border-[#BA1A1A]/25 bg-[#FFDAD6]/40 px-3 py-2 text-xs text-[#93000A]">
                  {syncError}
                </p>
              ) : null}
            </div>
          ) : syncNotice ? (
            <div
              className="mb-5 rounded-[20px] border border-[#00443E]/20 bg-[#CAE5E0]/55 px-4 py-3 text-xs font-medium text-[#00443E]"
              role="status"
            >
              {syncNotice}
            </div>
          ) : null}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (62px bar with Stitch M3 active pill indicator) */}
      {!hideMobileNav ? (
        <nav
          aria-label="Điều hướng di động"
          className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#BEC9C6]/60 bg-white/95 pb-safe backdrop-blur-md lg:hidden"
        >
          <div
            className={`mx-auto grid h-[62px] max-w-lg items-center px-2 ${
              mobileNavItems.length === 5
                ? 'grid-cols-5'
                : mobileNavItems.length === 4
                  ? 'grid-cols-4'
                  : 'grid-cols-3'
            }`}
          >
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              const isCompact = mobileNavItems.length === 5;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `flex h-full min-h-[48px] min-w-0 flex-col items-center justify-center gap-0.5 px-1 transition-colors duration-100 ease-out ${
                      isCompact
                        ? 'text-[10px] leading-tight sm:text-[11px]'
                        : 'text-[11px] leading-tight'
                    } ${
                      isActive
                        ? 'font-semibold text-[#00443E]'
                        : 'font-medium text-[#3F4947]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span
                        className={`flex items-center justify-center rounded-full transition-colors duration-100 ease-out ${
                          isCompact ? 'px-2.5 py-0.5' : 'px-4 py-1'
                        } ${isActive ? 'bg-[#CAE5E0] text-[#00443E]' : 'text-[#3F4947]'}`}
                      >
                        <Icon
                          className="h-[19px] w-[19px] shrink-0"
                          aria-hidden="true"
                        />
                      </span>
                      <span className="max-w-full truncate">
                        {item.mobileLabel}
                      </span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
