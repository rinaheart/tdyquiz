import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Clock,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Settings2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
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
  const [syncingEmail, setSyncingEmail] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isTeacher = user?.role === 'teacher' || user?.role === 'owner';
  const navItems = isTeacher ? TEACHER_NAV : STUDENT_NAV;
  const mobileNavItems = navItems.filter((item) => !item.desktopOnly);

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
    <div className="min-h-screen overflow-x-clip bg-[#F6F8F7] text-[#172422] lg:flex">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Thanh điều hướng chính"
        className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[#DFE6E3] lg:bg-white"
      >
        <div className="flex h-16 items-center gap-2.5 border-b border-[#DFE6E3] px-6">
          <TdyQuizLogo className="h-8 w-8 shrink-0" />
          <Link
            to={isTeacher ? '/teacher' : '/student'}
            className="text-lg font-bold tracking-tight text-[#172422] whitespace-nowrap"
          >
            TdyQuiz
          </Link>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#EBF5F3] text-[#0B5D56]'
                      : 'text-[#5A6B68] hover:bg-[#F6F8F7] hover:text-[#172422]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[#DFE6E3] p-4">
          <div className="mb-3">
            <p className="truncate text-sm font-semibold text-[#172422]">
              {user?.displayName ?? 'Tài khoản'}
            </p>
            <p className="truncate text-xs text-[#5A6B68]">{user?.email}</p>
            <p className="mt-1 text-xs text-[#5A6B68]">
              {roleLabel}
              {isDemoMode ? (
                <>
                  <span aria-hidden="true"> · </span>
                  Demo Mode
                </>
              ) : null}
            </p>
          </div>
          <div className="space-y-2">
            <PWAInstallButton variant="sidebar" />
            <button
              type="button"
              onClick={handleSignOut}
              className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#DFE6E3] bg-white px-3 py-2 text-xs font-medium text-[#172422] transition-colors hover:bg-[#F6F8F7] focus-visible:outline-2 focus-visible:outline-[#0B5D56] whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:pl-64">
        {/* Mobile Top Bar (48px — compact to keep aggregate sticky chrome <= 12.5% on modern phones) */}
        {mobileTopBar ? (
          <header className="sticky top-0 z-30 border-b border-[#DFE6E3] bg-white/95 pt-safe backdrop-blur-sm lg:hidden">
            {mobileTopBar}
          </header>
        ) : (
          <header className="sticky top-0 z-30 border-b border-[#DFE6E3] bg-white/95 pt-safe backdrop-blur-sm lg:hidden">
            <div className="flex h-12 items-center justify-between gap-2 px-3 sm:px-4">
              {mobileBackTo ? (
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <Link
                    to={mobileBackTo}
                    aria-label={mobileBackLabel}
                    className="-ml-1.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#172422] transition-colors active:bg-[#EBF0EE]"
                  >
                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                  </Link>
                  <span className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-[#172422]">
                    {pageTitle ?? 'TdyQuiz'}
                  </span>
                </div>
              ) : (
                <Link
                  to={isTeacher ? '/teacher' : '/student'}
                  className="inline-flex min-h-[44px] min-w-0 shrink-0 items-center gap-2 font-bold text-[#172422] whitespace-nowrap"
                >
                  <TdyQuizLogo className="h-7 w-7 shrink-0" />
                  <span className="text-base tracking-tight">TdyQuiz</span>
                </Link>
              )}

              <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                {!mobileBackTo ? <PWAInstallButton variant="compact" /> : null}
                <button
                  type="button"
                  onClick={handleSignOut}
                  aria-label="Đăng xuất"
                  className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-[#5A6B68] transition-colors hover:bg-[#F6F8F7] hover:text-[#172422] active:bg-[#EBF0EE] whitespace-nowrap sm:px-2.5"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </div>
            </div>
          </header>
        )}

        <main
          className={`mx-auto w-full min-w-0 max-w-5xl flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:px-8 lg:py-8 ${
            hideMobileNav
              ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-10'
              : 'pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:pb-10'
          }`}
        >
          {session?.emailMismatch && session.tokenEmail ? (
            <div
              className="mb-5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#92400E]"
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
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-[#B45309] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#92400E] disabled:opacity-60"
                >
                  {syncingEmail ? 'Đang đồng bộ...' : 'Đồng bộ email Google mới'}
                </button>
              </div>
              {syncError ? (
                <p className="mt-2 rounded-md border border-[#F5C6C6] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                  {syncError}
                </p>
              ) : null}
            </div>
          ) : syncNotice ? (
            <div
              className="mb-5 rounded-xl border border-[#C6E4DC] bg-[#EBF5F3] px-4 py-3 text-xs font-medium text-[#0B5D56]"
              role="status"
            >
              {syncNotice}
            </div>
          ) : null}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (52px bar + safe-area inset; 48+52=100px = 11.8% of 844px) */}
      {!hideMobileNav ? (
        <nav
          aria-label="Điều hướng di động"
          className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#DFE6E3] bg-white/95 pb-safe backdrop-blur-sm lg:hidden"
        >
          <div
            className={`grid h-[52px] items-center ${
              mobileNavItems.length === 5
                ? 'grid-cols-5'
                : mobileNavItems.length === 4
                  ? 'grid-cols-4'
                  : 'grid-cols-3'
            }`}
          >
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `relative flex h-full min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 px-1 transition-colors active:bg-[#F6F8F7] ${
                      mobileNavItems.length === 5
                        ? 'text-[10px] leading-tight sm:text-[11px]'
                        : 'text-[11px] leading-tight'
                    } ${
                      isActive
                        ? 'font-semibold text-[#0B5D56]'
                        : 'font-medium text-[#5A6B68]'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <span
                          className="absolute top-0 left-1/2 h-[2.5px] w-8 -translate-x-1/2 rounded-b-full bg-[#0B5D56]"
                          aria-hidden="true"
                        />
                      ) : null}
                      <Icon className="h-[19px] w-[19px] shrink-0" aria-hidden="true" />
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
