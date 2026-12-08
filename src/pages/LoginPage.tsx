import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lock,
  LogOut,
  Mail,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppServices } from '../app/providers';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { PWAInstallButton } from '../components/common/PWAInstallButton';
import { DemoModeBanner } from '../components/common/StateViews';
import { TdyQuizLogo } from '../components/common/TdyQuizLogo';
import { DEMO_QUICK_ACCOUNTS } from '../data/seed/users';
import type { AuthSession } from '../types/domain';
import { isValidEmail, normalizeEmail } from '../utils/email';

function getLandingPath(session: AuthSession): string | null {
  if (session.status === 'owner_bootstrap_required') {
    return null;
  }
  if (session.status === 'active' && session.user) {
    return session.user.role === 'teacher' || session.user.role === 'owner'
      ? '/teacher'
      : '/student';
  }
  return '/pending';
}

function getStatusAccent(
  statusType: 'teacher' | 'active' | 'pending' | 'blocked' | 'unregistered',
): string {
  switch (statusType) {
    case 'teacher':
    case 'active':
      return 'text-[#00443E]';
    case 'pending':
      return 'text-[#602E19]';
    case 'blocked':
      return 'text-[#A30E0E]';
    case 'unregistered':
      return 'text-[#3F4947]';
  }
}

function GoogleMarkIcon() {
  return (
    <span
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white shadow-xs"
      aria-hidden="true"
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
    </span>
  );
}

function QuizMotifBadge() {
  return (
    <div
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#CAE5E0]/60 text-[#00443E]"
      aria-hidden="true"
    >
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="6.5" cy="7.5" r="2" />
        <line x1="11.5" y1="7.5" x2="19.5" y2="7.5" />
        <circle cx="6.5" cy="12.5" r="2" fill="currentColor" />
        <line x1="11.5" y1="12.5" x2="19.5" y2="12.5" />
        <circle cx="6.5" cy="17.5" r="2" />
        <line x1="11.5" y1="17.5" x2="17" y2="17.5" />
      </svg>
    </div>
  );
}

const IS_PRODUCTION_BUILD = import.meta.env.VITE_APP_MODE === 'production';

export function LoginPage() {
  const {
    isDemoMode,
    session,
    signInDemo,
    signInWithGoogle,
    bootstrapOwner,
    signOut,
    resetDemoData,
  } = useAppServices();
  const showDemoUi = !IS_PRODUCTION_BUILD && isDemoMode;
  const navigate = useNavigate();

  const [customEmail, setCustomEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyBootstrap, setBusyBootstrap] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    const landing = getLandingPath(session);
    if (landing) {
      navigate(landing, { replace: true });
    }
  }, [session, navigate]);

  const performDemoSignIn = async (rawEmail: string) => {
    setError(null);
    setResetNotice(null);
    const normalized = normalizeEmail(rawEmail);
    if (!normalized) {
      setError('Vui lòng nhập địa chỉ email để đăng nhập mô phỏng.');
      return;
    }
    if (!isValidEmail(normalized)) {
      setError(
        'Định dạng email chưa hợp lệ (ví dụ: ten@gmail.com hoặc sv@campus.edu.vn).',
      );
      return;
    }

    try {
      setBusyEmail(normalized);
      const nextSession = await signInDemo(normalized);
      const landing = getLandingPath(nextSession);
      if (landing) {
        navigate(landing, { replace: true });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đăng nhập. Vui lòng thử lại.',
      );
    } finally {
      setBusyEmail(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    try {
      setBusyGoogle(true);
      const nextSession = await signInWithGoogle();
      const landing = getLandingPath(nextSession);
      if (landing) {
        navigate(landing, { replace: true });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đăng nhập bằng Google. Vui lòng thử lại.',
      );
    } finally {
      setBusyGoogle(false);
    }
  };

  const handleConfirmBootstrapOwner = async () => {
    setError(null);
    try {
      setBusyBootstrap(true);
      const nextSession = await bootstrapOwner();
      const landing = getLandingPath(nextSession);
      if (landing) {
        navigate(landing, { replace: true });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể khởi tạo quyền Owner. Vui lòng thử lại.',
      );
    } finally {
      setBusyBootstrap(false);
    }
  };

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    void performDemoSignIn(customEmail);
  };

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await resetDemoData();
      setResetOpen(false);
      setResetNotice('Đã khôi phục toàn bộ dữ liệu demo về trạng thái ban đầu.');
    } finally {
      setResetting(false);
    }
  };

  const handleSignOut = async () => {
    setError(null);
    await signOut();
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F8FAF8] text-[#191C1C]">
      {!showDemoUi ? (
        /* Production Layout: Stitch Logo-First Focal Sign-In (chung_01) & Owner Bootstrap (chung_03) */
        <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-8 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-8 sm:py-12">
          <header className="flex flex-col items-center gap-4 text-center">
            <TdyQuizLogo className="h-20 w-20 shrink-0 sm:h-24 sm:w-24" />
            <div className="flex flex-col items-center gap-1 pt-1">
              <h1 className="font-display text-[30px] font-bold leading-tight tracking-[-0.025em] text-[#191C1C] sm:text-[40px]">
                TdyQuiz
              </h1>
              <p className="text-base text-[#3F4947]">
                Ôn tập và kiểm tra trắc nghiệm
              </p>
            </div>
          </header>

          <section className="flex flex-col gap-6">
            <article className="rounded-xl border border-[#BEC9C6]/70 bg-white p-6 shadow-xs sm:p-8">
              {session?.status === 'owner_bootstrap_required' ? (
                <div className="flex flex-col gap-5">
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#CAE5E0] text-[#223C39]">
                      <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3F4947]">
                        One-Time Bootstrap
                      </span>
                      <h2 className="mt-0.5 font-display text-lg font-bold tracking-tight text-[#191C1C]">
                        Khởi tạo Chủ hệ thống (Owner)
                      </h2>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <Mail className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                      <span className="truncate font-mono text-[13px] font-medium text-[#191C1C]">
                        {session.email}
                      </span>
                    </div>
                    <span className="inline-flex shrink-0 items-center rounded-full bg-[#CAE5E0] px-3 py-0.5 text-[11px] font-semibold text-[#223C39]">
                      Đã xác thực
                    </span>
                  </div>

                  <p className="text-sm leading-relaxed text-[#3F4947]">
                    Tài khoản này được cấu hình làm quản trị cao nhất. Xác nhận để kích hoạt quyền Owner duy nhất.
                  </p>

                  {error ? (
                    <div
                      className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/45 px-4 py-3 text-xs text-[#93000A]"
                      role="alert"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busyBootstrap}
                      onClick={() => void handleConfirmBootstrapOwner()}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:opacity-60"
                    >
                      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {busyBootstrap
                          ? 'Đang khởi tạo...'
                          : 'Xác nhận khởi tạo quyền Owner'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#BEC9C6] bg-white px-5 py-2.5 text-sm font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2]"
                    >
                      <LogOut className="h-4 w-4 shrink-0 text-[#3F4947]" aria-hidden="true" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  <div className="flex flex-col gap-1.5 text-center">
                    <h2 className="font-display text-[22px] font-semibold tracking-tight text-[#191C1C]">
                      Đăng nhập
                    </h2>
                    <p className="text-sm leading-relaxed text-[#3F4947]">
                      Sử dụng Gmail hoặc Google Workspace của Nhà trường.
                    </p>
                  </div>

                  {error ? (
                    <div
                      className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/45 px-4 py-3 text-xs text-[#93000A]"
                      role="alert"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={busyGoogle}
                    onClick={() => void handleGoogleSignIn()}
                    className="inline-flex min-h-[56px] w-full items-center justify-center gap-3.5 rounded-full bg-[#00443E] px-6 py-3 text-[15px] font-semibold text-white shadow-xs transition-colors duration-100 hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] active:scale-[0.99] disabled:opacity-60 sm:min-h-[60px]"
                  >
                    <GoogleMarkIcon />
                    <span>
                      {busyGoogle
                        ? 'Đang mở cửa sổ đăng nhập Google...'
                        : 'Đăng nhập bằng Google'}
                    </span>
                  </button>

                  <div className="flex items-center justify-center gap-1.5 text-xs text-[#3F4947]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[#00443E]" aria-hidden="true" />
                    <span>Chỉ dành cho tài khoản được giảng viên cấp quyền</span>
                  </div>
                </div>
              )}
            </article>

            <div className="flex justify-center empty:hidden">
              <PWAInstallButton variant="outline" />
            </div>
          </section>
        </main>
      ) : (
        /* Demo Mode Layout */
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-5 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-10 lg:px-10 lg:py-14">
          <div className="mb-6 sm:mb-8">
            <DemoModeBanner />
          </div>

          <div className="grid min-w-0 gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
            <section className="min-w-0 lg:col-span-5">
              <div className="flex items-center gap-3.5">
                <TdyQuizLogo className="h-12 w-12 shrink-0 sm:h-14 sm:w-14" />
                <div className="min-w-0">
                  <p className="font-display text-[24px] font-bold leading-none tracking-[-0.02em] text-[#191C1C] sm:text-[26px]">
                    TdyQuiz
                  </p>
                  <p className="mt-1.5 text-sm font-medium leading-snug text-[#3F4947]">
                    Ôn tập và kiểm tra trắc nghiệm
                  </p>
                </div>
              </div>

              <h1 className="mt-8 font-display text-[30px] font-bold leading-[1.2] tracking-[-0.025em] text-[#191C1C] sm:mt-10 sm:text-[40px] sm:leading-[1.15]">
                <span className="block">Ôn tập chủ động.</span>
                <span className="mt-1 block text-[#00443E]">Học tập theo lớp.</span>
              </h1>

              <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#3F4947] sm:text-base">
                Truy cập ngân hàng câu hỏi theo lớp học. Sử dụng tài khoản Google
                được giảng viên cấp quyền.
              </p>

              <div className="mt-5 flex items-center gap-2 text-[13px] font-medium text-[#3F4947]">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-[#00443E]"
                  aria-hidden="true"
                />
                <span>Truy cập được quản lý theo tài khoản lớp học</span>
              </div>

              <div className="mt-6 space-y-2">
                <button
                  type="button"
                  onClick={() => setResetOpen(true)}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#BEC9C6]/85 bg-white px-4 py-2 text-xs font-semibold text-[#3F4947] transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F2F4F2] hover:text-[#191C1C] focus-visible:outline-2 focus-visible:outline-[#00443E]"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Khôi phục dữ liệu Demo mặc định
                </button>
                {resetNotice ? (
                  <p
                    className="text-xs font-medium text-[#00443E]"
                    role="status"
                  >
                    {resetNotice}
                  </p>
                ) : null}
              </div>
            </section>

            <section className="min-w-0 lg:col-span-7">
              <div className="rounded-xl border border-[#BEC9C6]/75 bg-white p-6 shadow-xs sm:p-7">
                <div className="flex items-start justify-between gap-3 border-b border-[#ECEEED] pb-5">
                  <div className="min-w-0">
                    <h2 className="font-display text-[22px] font-bold tracking-[-0.015em] text-[#191C1C]">
                      Đăng nhập TdyQuiz
                    </h2>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#3F4947] sm:text-[15px]">
                      Sử dụng Gmail hoặc Google Workspace của nhà trường. Chọn
                      tài khoản mẫu hoặc nhập email bất kỳ để kiểm thử.
                    </p>
                  </div>
                  <QuizMotifBadge />
                </div>

                {/* Custom Email Form */}
                <form onSubmit={handleSubmitCustom} className="mt-5" noValidate>
                  <label
                    htmlFor="demo-email-input"
                    className="block text-sm font-semibold text-[#191C1C]"
                  >
                    Email Google / Google Workspace
                  </label>
                  <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row">
                    <input
                      id="demo-email-input"
                      type="email"
                      value={customEmail}
                      onChange={(e) => setCustomEmail(e.target.value)}
                      placeholder="ten@gmail.com hoặc sv@campus.edu.vn"
                      autoComplete="email"
                      className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[#BEC9C6]/85 bg-[#F8FAF8] px-3.5 py-2 text-base text-[#191C1C] placeholder:text-[#3F4947]/70 focus:border-[#00443E] focus:bg-white focus:outline-none sm:text-sm"
                    />
                    <button
                      type="submit"
                      disabled={busyEmail !== null}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:opacity-60 whitespace-nowrap"
                    >
                      <span>Tiếp tục với Google (Demo)</span>
                      <ArrowRight
                        className="h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {error ? (
                    <div
                      className="mt-3 flex items-start gap-2 rounded-lg border border-[#A30E0E]/25 bg-[#FFDAD6]/45 px-4 py-2.5 text-xs text-[#93000A]"
                      role="alert"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                  ) : null}
                </form>

                {/* Quick Demo Account Selection */}
                <div className="mt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#191C1C]">
                      Tài khoản kiểm thử nhanh
                    </h3>
                    <span className="text-xs text-[#3F4947]">
                      Chạm để đăng nhập ngay
                    </span>
                  </div>

                  <div className="mt-3 divide-y divide-[#ECEEED] overflow-hidden rounded-xl border border-[#BEC9C6]/75">
                    {DEMO_QUICK_ACCOUNTS.map((account) => {
                      const isBusy = busyEmail === account.email;
                      return (
                        <button
                          key={account.email}
                          type="button"
                          disabled={busyEmail !== null}
                          onClick={() => void performDemoSignIn(account.email)}
                          className="flex min-h-[60px] w-full items-center justify-between gap-3 bg-white px-4 py-3 text-left transition-colors duration-100 hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#00443E] disabled:opacity-60"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-[#191C1C]">
                                {account.label}
                              </span>
                              <span className="break-all font-mono text-xs text-[#3F4947]">
                                {account.email}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs leading-snug text-[#3F4947]">
                              <span>{account.roleLabel}</span>
                              <span aria-hidden="true"> · </span>
                              <span
                                className={`font-semibold ${getStatusAccent(
                                  account.statusType,
                                )}`}
                              >
                                {account.statusLabel}
                              </span>
                              <span aria-hidden="true"> — </span>
                              <span>{account.description}</span>
                            </p>
                          </div>
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F2] text-[#00443E]"
                            aria-hidden="true"
                          >
                            <ArrowRight
                              className={`h-4 w-4 ${isBusy ? 'opacity-30' : ''
                                }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex justify-center empty:hidden">
                <PWAInstallButton variant="outline" />
              </div>
            </section>
          </div>

          <footer className="mt-10 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#3F4947]/75">
              TdyQuiz · Learning Platform
            </p>
          </footer>
        </main>
      )}

      {showDemoUi ? (
        <ConfirmDialog
          open={resetOpen}
          title="Khôi phục dữ liệu Demo?"
          description="Toàn bộ tài khoản đã thêm, yêu cầu truy cập, bài làm và lịch sử lưu trong LocalStorage sẽ quay về dữ liệu mẫu ban đầu."
          confirmLabel="Khôi phục dữ liệu"
          tone="danger"
          busy={resetting}
          onConfirm={() => void handleConfirmReset()}
          onCancel={() => setResetOpen(false)}
        />
      ) : null}
    </div>
  );
}
