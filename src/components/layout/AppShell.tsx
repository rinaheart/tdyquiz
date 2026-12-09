import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  ChevronRight,
  ClipboardCheck,
  FileClock,
  GraduationCap,
  HelpCircle,
  History,
  LayoutGrid,
  LogOut,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { getVietnameseAvatarInitial } from '../../utils/accountMetrics';
import { PWAInstallButton } from '../common/PWAInstallButton';
import { TdyQuizLogo, TdyUserAvatar } from '../common/TdyQuizLogo';

interface NavItem {
  id: string;
  to: string;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  desktopOnly?: boolean;
}

export const STUDENT_NAV: NavItem[] = [
  {
    id: 'student-dashboard',
    to: '/student',
    label: 'Tổng quan',
    mobileLabel: 'Tổng quan',
    icon: LayoutGrid,
  },
  {
    id: 'catalog-practice',
    to: '/catalog?mode=practice',
    label: 'Ôn tập',
    mobileLabel: 'Ôn tập',
    icon: BookOpen,
  },
  {
    id: 'catalog-exam',
    to: '/catalog?mode=exam',
    label: 'Kiểm tra',
    mobileLabel: 'Kiểm tra',
    icon: ClipboardCheck,
  },
  {
    id: 'student-history',
    to: '/history',
    label: 'Lịch sử làm bài',
    mobileLabel: 'Lịch sử',
    icon: History,
  },
];

export const OWNER_NAV: NavItem[] = [
  {
    id: 'owner-dashboard',
    to: '/owner',
    label: 'Tổng quan hệ thống',
    mobileLabel: 'Hệ thống',
    icon: LayoutGrid,
  },
  {
    id: 'owner-setup',
    to: '/teacher/setup',
    label: 'Thiết lập & Phân quyền',
    mobileLabel: 'Thiết lập',
    icon: SlidersHorizontal,
  },
  {
    id: 'owner-questions',
    to: '/teacher/questions',
    label: 'Ngân hàng câu hỏi',
    mobileLabel: 'Câu hỏi',
    icon: HelpCircle,
  },
  {
    id: 'owner-analytics',
    to: '/teacher/analytics',
    label: 'Báo cáo toàn trường',
    mobileLabel: 'Báo cáo',
    icon: BarChart3,
  },
  {
    id: 'owner-requests',
    to: '/teacher/requests',
    label: 'Yêu cầu chờ duyệt',
    mobileLabel: 'Chờ duyệt',
    icon: UserCheck,
  },
  {
    id: 'owner-allowlist',
    to: '/teacher/allowlist',
    label: 'Accept List',
    mobileLabel: 'Accept List',
    icon: ShieldCheck,
    desktopOnly: true,
  },
  {
    id: 'owner-audit-logs',
    to: '/owner/audit-logs',
    label: 'Nhật ký quản trị',
    mobileLabel: 'Nhật ký',
    icon: FileClock,
    desktopOnly: true,
  },
];

export const TEACHER_NAV: NavItem[] = [
  {
    id: 'teacher-dashboard',
    to: '/teacher',
    label: 'Lớp của tôi',
    mobileLabel: 'Lớp của tôi',
    icon: GraduationCap,
  },
  {
    id: 'teacher-analytics',
    to: '/teacher/analytics',
    label: 'Tiến độ ôn tập',
    mobileLabel: 'Tiến độ',
    icon: BarChart3,
  },
  {
    id: 'teacher-requests',
    to: '/teacher/requests',
    label: 'Yêu cầu chờ duyệt',
    mobileLabel: 'Chờ duyệt',
    icon: UserCheck,
  },
  {
    id: 'teacher-questions',
    to: '/teacher/questions',
    label: 'Ngân hàng câu hỏi',
    mobileLabel: 'Câu hỏi',
    icon: HelpCircle,
  },
  {
    id: 'teacher-catalog',
    to: '/catalog?mode=practice',
    label: 'Xem khóa học',
    mobileLabel: 'Khóa học',
    icon: BookOpen,
    desktopOnly: true,
  },
];

export function isNavItemActive(
  itemId: string,
  pathname: string,
  search: string,
): boolean {
  const mode = new URLSearchParams(search).get('mode')?.trim().toLowerCase() ?? null;
  switch (itemId) {
    case 'student-dashboard':
      return pathname === '/student';
    case 'catalog-practice':
      return (
        (pathname === '/catalog' && mode !== 'exam') ||
        pathname === '/practice' ||
        pathname.startsWith('/topic/')
      );
    case 'catalog-exam':
      return (pathname === '/catalog' && mode === 'exam') || pathname === '/exam';
    case 'student-history':
      return pathname === '/history' || pathname.startsWith('/result/');
    case 'owner-dashboard':
      return pathname === '/owner';
    case 'owner-setup':
      return pathname === '/teacher/setup';
    case 'owner-questions':
      return pathname === '/teacher/questions';
    case 'owner-analytics':
      return pathname === '/teacher/analytics';
    case 'owner-requests':
      return pathname === '/teacher/requests';
    case 'owner-allowlist':
      return pathname === '/teacher/allowlist';
    case 'owner-audit-logs':
      return pathname === '/owner/audit-logs';
    case 'teacher-dashboard':
      return pathname === '/teacher' || pathname.startsWith('/teacher/sections/');
    case 'teacher-analytics':
      return pathname === '/teacher/analytics';
    case 'teacher-allowlist':
      return pathname === '/teacher/allowlist';
    case 'teacher-requests':
      return pathname === '/teacher/requests';
    case 'teacher-questions':
      return pathname === '/teacher/questions';
    case 'teacher-setup':
      return pathname === '/teacher/setup';
    case 'teacher-catalog':
      return pathname === '/catalog' || pathname.startsWith('/topic/');
    default:
      return false;
  }
}

interface AppShellProps {
  children: React.ReactNode;
  hideMobileNav?: boolean;
  pageTitle?: string;
  /** Optional mobile back destination shown in the compact top bar on drill-down screens */
  mobileBackTo?: string;
  mobileBackLabel?: string;
  /** Optional custom mobile top bar (e.g. distraction-free quiz runner header) */
  mobileTopBar?: React.ReactNode;
  /** Collapse the fixed desktop left sidebar for distraction-free focus screens */
  collapseDesktopSidebar?: boolean;
  /** Use compact top padding inside main content area (ideal for focus quiz / single-question views) */
  compactMainPadding?: boolean;
}

export function AppShell({
  children,
  hideMobileNav = false,
  pageTitle,
  mobileBackTo,
  mobileBackLabel = 'Quay lại',
  mobileTopBar,
  collapseDesktopSidebar = false,
  compactMainPadding = false,
}: AppShellProps) {
  const { user, session, isDemoMode, syncProfileEmail, signOut } =
    useAppServices();
  const navigate = useNavigate();
  const location = useLocation();
  const [syncingEmail, setSyncingEmail] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isOwner = user?.role === 'owner';
  const isTeacher = user?.role === 'teacher' || isOwner;
  const homePath = isOwner ? '/owner' : isTeacher ? '/teacher' : '/student';
  const navItems = isOwner ? OWNER_NAV : isTeacher ? TEACHER_NAV : STUDENT_NAV;
  const mobileNavItems = navItems.filter((item) => !item.desktopOnly);
  const avatarInitial = getVietnameseAvatarInitial(
    user?.displayName,
    user?.firstName,
  );
  const isAccountPage = location.pathname === '/account';
  const showDemoBadge =
    import.meta.env.VITE_APP_MODE !== 'production' && isDemoMode;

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
      {!collapseDesktopSidebar ? (
        <aside
          aria-label="Thanh điều hướng chính"
          className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[#BEC9C6]/60 lg:bg-white"
        >
        <div className="border-b border-[#BEC9C6]/50 px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <Link
              to={homePath}
              className="flex min-w-0 items-center gap-2.5"
            >
              <TdyQuizLogo className="h-9 w-9 shrink-0" />
              <span className="font-display text-lg font-bold tracking-tight text-[#00443E] whitespace-nowrap">
                TdyQuiz
              </span>
            </Link>
            {isTeacher ? (
              <span className="inline-flex shrink-0 items-center rounded-full bg-[#CAE5E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#223C39]">
                {roleLabel}
              </span>
            ) : null}
          </div>
          {!isTeacher ? (
            <p className="mt-1.5 text-[11px] font-medium text-[#3F4947]">
              Ôn tập trắc nghiệm
            </p>
          ) : null}
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(
              item.id,
              location.pathname,
              location.search,
            );
            return (
              <Link
                key={item.id}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[42px] items-center gap-3 rounded-lg px-3.5 py-2 text-[15px] transition-colors duration-100 ease-out focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap ${
                  active
                    ? 'bg-[#CAE5E0] font-semibold text-[#223C39]'
                    : 'font-medium text-[#3F4947] hover:bg-[#F2F4F2] hover:text-[#191C1C]'
                }`}
              >
                <Icon
                  className="h-[18px] w-[18px] shrink-0"
                  strokeWidth={active ? 2.25 : 2}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#BEC9C6]/50 p-3">
          {showDemoBadge ? (
            <div className="mb-1.5 flex items-center">
              <span
                data-testid="demo-mode-badge-desktop"
                className="inline-flex shrink-0 items-center rounded bg-[#602E19] px-2 py-0.5 text-[11px] font-bold tracking-tight text-white whitespace-nowrap"
              >
                Demo Mode
              </span>
            </div>
          ) : null}
          <Link
            to="/account"
            className={`group mb-2.5 flex items-center gap-3 rounded-lg border p-2.5 transition-colors duration-100 ease-out ${
              isAccountPage
                ? 'border-[#00443E]/30 bg-[#CAE5E0]/70 text-[#223C39]'
                : 'border-[#BEC9C6]/60 bg-[#F8FAF8] hover:border-[#00443E]/40 hover:bg-[#F2F4F2]'
            }`}
          >
            <TdyUserAvatar
              initial={avatarInitial}
              className="h-9 w-9 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[#191C1C]">
                {user?.displayName ?? 'Tài khoản'}
              </p>
              <p className="truncate text-[11px] text-[#3F4947]">{user?.email}</p>
              <p className="mt-0.5 text-[11px] font-medium text-[#00443E]">
                {roleLabel}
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
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#BEC9C6]/80 bg-white px-4 py-2 text-xs font-semibold text-[#3F4947] transition-colors duration-100 ease-out hover:border-[#A30E0E]/40 hover:bg-[#FFDAD6]/35 hover:text-[#93000A] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>
      ) : null}

      {/* Main Column */}
      <div
        className={`flex min-h-screen min-w-0 flex-1 flex-col ${
          collapseDesktopSidebar ? '' : 'lg:pl-64'
        }`}
      >
        {/* Mobile Top App Bar (Stitch h-16, px-5 page-margin) */}
        {mobileTopBar ? (
          <header className="sticky top-0 z-30 border-b border-[#BEC9C6]/50 bg-[#F8FAF8]/95 pt-safe backdrop-blur-md lg:hidden">
            {mobileTopBar}
          </header>
        ) : (
          <header className="sticky top-0 z-30 border-b border-[#BEC9C6]/50 bg-[#F8FAF8]/95 pt-safe backdrop-blur-md lg:hidden">
            <div className="flex h-16 items-center justify-between gap-3 px-5">
              {mobileBackTo ? (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Link
                    to={mobileBackTo}
                    aria-label={mobileBackLabel}
                    className="-ml-1.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2] active:bg-[#CAE5E0]"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </Link>
                  <span className="min-w-0 truncate font-display text-[18px] font-semibold tracking-tight text-[#191C1C]">
                    {pageTitle ?? 'TdyQuiz'}
                  </span>
                </div>
              ) : (
                <div className="flex min-w-0 items-center gap-2">
                  <Link
                    to={homePath}
                    className="inline-flex min-h-[44px] min-w-0 shrink-0 items-center gap-2 font-display text-[18px] font-semibold text-[#191C1C] whitespace-nowrap"
                  >
                    <TdyQuizLogo className="h-9 w-9 shrink-0" />
                    <span className="tracking-tight">TdyQuiz</span>
                  </Link>
                  {isTeacher ? (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-[#CAE5E0] px-3 py-0.5 text-xs font-semibold text-[#223C39]">
                      {roleLabel}
                    </span>
                  ) : null}
                </div>
              )}

              <div className="flex shrink-0 items-center gap-2">
                {!mobileBackTo ? <PWAInstallButton variant="compact" /> : null}
                {showDemoBadge ? (
                  <span
                    data-testid="demo-mode-badge-mobile"
                    className="inline-flex shrink-0 items-center rounded bg-[#602E19] px-2 py-0.5 text-[11px] font-bold tracking-tight text-white whitespace-nowrap"
                  >
                    Demo Mode
                  </span>
                ) : null}
                <Link
                  to="/account"
                  aria-label="Tài khoản cá nhân"
                  aria-current={isAccountPage ? 'page' : undefined}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform duration-100 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E]"
                >
                  <TdyUserAvatar
                    initial={avatarInitial}
                    className="h-9 w-9 shrink-0"
                  />
                </Link>
              </div>
            </div>
          </header>
        )}

        <main
          className={`mx-auto w-full min-w-0 max-w-5xl flex-1 ${
            compactMainPadding
              ? 'px-4 pt-3 sm:px-6 sm:pt-4 lg:px-8 lg:pt-5'
              : 'px-5 py-6 sm:px-6 lg:px-8 lg:py-8'
          } ${
            hideMobileNav
              ? 'pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] lg:pb-10'
              : 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-12'
          }`}
        >
          {session?.emailMismatch && session.tokenEmail ? (
            <div
              className="mb-5 rounded-lg border border-[#602E19]/30 bg-[#FFF3EE] p-4 text-sm text-[#602E19]"
              role="alert"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#602E19]"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[#602E19] break-words">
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
                    <p className="mt-0.5 text-xs text-[#602E19]">
                      Nhấn đồng bộ nếu bạn vừa đổi địa chỉ email Google chính và
                      muốn cập nhật hồ sơ hiển thị.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={syncingEmail}
                  onClick={() => void handleSyncEmail()}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-md bg-[#602E19] px-4 py-2 text-xs font-semibold text-white hover:bg-[#602E19] disabled:opacity-60"
                >
                  {syncingEmail ? 'Đang đồng bộ…' : 'Đồng bộ email Google mới'}
                </button>
              </div>
              {syncError ? (
                <p className="mt-2 rounded-md border border-[#A30E0E]/25 bg-[#FFDAD6]/40 px-3 py-2 text-xs text-[#93000A]">
                  {syncError}
                </p>
              ) : null}
            </div>
          ) : syncNotice ? (
            <div
              className="mb-5 rounded-lg border border-[#00443E]/20 bg-[#CAE5E0]/55 px-4 py-3 text-xs font-medium text-[#00443E]"
              role="status"
            >
              {syncNotice}
            </div>
          ) : null}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (Stitch pill indicator + Lucide stroke-width 2.25 active) */}
      {!hideMobileNav ? (
        <nav
          aria-label="Điều hướng di động"
          className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#BEC9C6]/60 bg-white/95 pb-safe backdrop-blur-md lg:hidden"
        >
          <div
            className={`mx-auto grid max-w-lg items-center px-1.5 py-1.5 ${
              mobileNavItems.length === 5
                ? 'grid-cols-5 gap-1'
                : mobileNavItems.length === 4
                  ? 'grid-cols-4 gap-1'
                  : 'grid-cols-3 gap-1'
            }`}
          >
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              const isCompact = mobileNavItems.length === 5;
              const isActive = isNavItemActive(
                item.id,
                location.pathname,
                location.search,
              );
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex h-full min-h-[48px] min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1 transition-colors duration-100 ease-out focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#00443E] text-[11px] leading-tight ${
                    isActive
                      ? 'font-semibold text-[#00443E]'
                      : 'font-medium text-[#3F4947]'
                  }`}
                >
                  <span
                    className={`inline-flex items-center justify-center rounded-full transition-colors duration-100 ease-out ${
                      isCompact ? 'px-2.5 py-1' : 'px-3 py-1'
                    } ${isActive ? 'bg-[#CAE5E0] text-[#223C39]' : 'text-[#3F4947]'}`}
                  >
                    <Icon
                      className={isCompact ? 'h-4 w-4 shrink-0' : 'h-[18px] w-[18px] shrink-0'}
                      strokeWidth={isActive ? 2.25 : 2}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="max-w-full truncate whitespace-nowrap">
                    {item.mobileLabel}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
