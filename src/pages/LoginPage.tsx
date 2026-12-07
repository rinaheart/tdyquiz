import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lock,
  LogOut,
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
      return 'text-[#0D625A]';
    case 'pending':
      return 'text-[#B45309]';
    case 'blocked':
      return 'text-[#B91C1C]';
    case 'unregistered':
      return 'text-[#526A68]';
  }
}

function GoogleMarkIcon() {
  return (
    <span
      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white"
      aria-hidden="true"
    >
      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24">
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
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D4E4DF] bg-[#F1F7F5] text-[#0D625A]"
      aria-hidden="true"
    >
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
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
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F4F7F6] text-[#102D2B]">
      <main
        className={`mx-auto flex w-full flex-1 flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 lg:px-8 ${
          showDemoUi
            ? 'max-w-5xl sm:py-10 lg:py-12'
            : 'max-w-4xl justify-center sm:py-12'
        }`}
      >
        {showDemoUi ? (
          <div className="mb-6 sm:mb-8">
            <DemoModeBanner />
          </div>
        ) : null}

        <div
          className={`grid min-w-0 gap-7 sm:gap-8 lg:items-center ${
            showDemoUi
              ? 'lg:grid-cols-12 lg:items-start'
              : 'lg:grid-cols-12 lg:gap-12'
          }`}
        >
          {/* Left / Top Brand & Rhythmic Hero */}
          <section
            className={`min-w-0 ${
              showDemoUi ? 'lg:col-span-5' : 'lg:col-span-6'
            }`}
          >
            <div className="flex items-center gap-3.5">
              <TdyQuizLogo className="h-[52px] w-[52px] shrink-0 sm:h-14 sm:w-14" />
              <div className="min-w-0">
                <p className="text-[25px] font-bold leading-none tracking-tight text-[#102D2B] sm:text-[27px]">
                  TdyQuiz
                </p>
                <p className="mt-1.5 text-sm leading-snug text-[#526A68]">
                  Hệ thống học tập và kiểm tra trắc nghiệm
                </p>
              </div>
            </div>

            <h1 className="mt-7 text-[26px] font-bold leading-[1.2] tracking-tight text-[#102D2B] sm:mt-8 sm:text-[32px]">
              <span className="block">Ôn tập chủ động.</span>
              <span className="mt-1 block text-[#0D625A]">Học tập theo lớp.</span>
            </h1>

            <p className="mt-3.5 text-[15px] leading-relaxed text-[#526A68] sm:text-base">
              Truy cập ngân hàng câu hỏi theo lớp học. Sử dụng tài khoản Google
              được giảng viên cấp quyền.
            </p>

            <div className="mt-4 flex items-center gap-2 text-[13px] font-medium text-[#526A68]">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-[#0D625A]"
                aria-hidden="true"
              />
              <span>Truy cập được quản lý theo tài khoản</span>
            </div>

            {showDemoUi ? (
              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => setResetOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DFE8E5] bg-white px-4 py-2 text-xs font-medium text-[#526A68] transition-colors hover:border-[#C5D8D2] hover:bg-[#F4F7F6] hover:text-[#102D2B] focus-visible:outline-2 focus-visible:outline-[#0D625A]"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Khôi phục dữ liệu Demo mặc định
                </button>
                {resetNotice ? (
                  <p
                    className="text-xs font-medium text-[#0D625A]"
                    role="status"
                  >
                    {resetNotice}
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Right / Focal Login Card */}
          <section
            className={`min-w-0 ${
              showDemoUi ? 'lg:col-span-7' : 'lg:col-span-6'
            }`}
          >
            {!showDemoUi ? (
              <div>
                <div className="rounded-2xl border border-[#DFE8E5] bg-white p-6 sm:p-7">
                  {session?.status === 'owner_bootstrap_required' ? (
                    <div>
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D4E4DF] bg-[#F1F7F5] text-[#0D625A]">
                          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h2 className="text-lg font-bold tracking-tight text-[#102D2B]">
                            Khởi tạo tài khoản Chủ hệ thống (Owner)
                          </h2>
                          <p className="mt-1.5 text-[15px] leading-relaxed text-[#526A68]">
                            Tài khoản{' '}
                            <span className="break-all font-mono font-medium text-[#102D2B]">
                              {session.email}
                            </span>{' '}
                            được cấu hình làm quản trị cao nhất. Xác nhận để
                            kích hoạt quyền Owner.
                          </p>
                        </div>
                      </div>

                      {error ? (
                        <div
                          className="mt-4 flex items-start gap-2 rounded-xl border border-[#F5C6C6] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
                          role="alert"
                        >
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{error}</span>
                        </div>
                      ) : null}

                      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                        <button
                          type="button"
                          disabled={busyBootstrap}
                          onClick={() => void handleConfirmBootstrapOwner()}
                          className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[14px] bg-[#0D625A] px-5 py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#094D47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D625A] disabled:opacity-60 sm:w-auto"
                        >
                          <CheckCircle2
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {busyBootstrap
                              ? 'Đang khởi tạo...'
                              : 'Xác nhận khởi tạo quyền Owner'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSignOut()}
                          className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[14px] border border-[#DFE8E5] bg-white px-4 py-2.5 text-sm font-medium text-[#102D2B] transition-colors hover:bg-[#F4F7F6] sm:w-auto"
                        >
                          <LogOut
                            className="h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Đăng xuất</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="text-xl font-bold tracking-tight text-[#102D2B]">
                            Đăng nhập TdyQuiz
                          </h2>
                          <p className="mt-1.5 text-[15px] leading-relaxed text-[#526A68]">
                            Sử dụng Gmail hoặc Google Workspace của nhà trường.
                          </p>
                        </div>
                        <QuizMotifBadge />
                      </div>

                      {error ? (
                        <div
                          className="mt-5 flex items-start gap-2 rounded-xl border border-[#F5C6C6] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
                          role="alert"
                        >
                          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{error}</span>
                        </div>
                      ) : null}

                      <div className="mt-6">
                        <button
                          type="button"
                          disabled={busyGoogle}
                          onClick={() => void handleGoogleSignIn()}
                          className="inline-flex min-h-[54px] w-full items-center justify-center gap-3 rounded-[14px] bg-[#0D625A] px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#094D47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D625A] disabled:opacity-60 sm:text-base"
                        >
                          <GoogleMarkIcon />
                          <span>
                            {busyGoogle
                              ? 'Đang mở cửa sổ đăng nhập Google...'
                              : 'Đăng nhập bằng Google'}
                          </span>
                        </button>
                      </div>

                      <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-[#526A68]">
                        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Tài khoản cần được cấp quyền truy cập</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Secondary PWA Install Action (only renders when installable / iOS) */}
                <div className="mt-4 flex justify-center empty:hidden">
                  <PWAInstallButton variant="outline" />
                </div>
              </div>
            ) : (
              <div>
                <div className="rounded-2xl border border-[#DFE8E5] bg-white p-6 sm:p-7">
                  <div className="flex items-start justify-between gap-3 border-b border-[#EBF0EE] pb-4 sm:pb-5">
                    <div className="min-w-0">
                      <h2 className="text-xl font-bold tracking-tight text-[#102D2B]">
                        Đăng nhập TdyQuiz
                      </h2>
                      <p className="mt-1 text-[15px] leading-relaxed text-[#526A68]">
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
                      className="block text-sm font-medium text-[#102D2B]"
                    >
                      Email Google / Google Workspace
                    </label>
                    <div className="mt-2 flex flex-col gap-2.5 sm:flex-row">
                      <input
                        id="demo-email-input"
                        type="email"
                        value={customEmail}
                        onChange={(e) => setCustomEmail(e.target.value)}
                        placeholder="ten@gmail.com hoặc sv@campus.edu.vn"
                        autoComplete="email"
                        className="min-h-[46px] min-w-0 flex-1 rounded-xl border border-[#DFE8E5] bg-white px-3.5 py-2 text-base text-[#102D2B] placeholder:text-[#526A68] focus:border-[#0D625A] focus:outline-none focus:ring-2 focus:ring-[#0D625A]/20 sm:text-sm"
                      />
                      <button
                        type="submit"
                        disabled={busyEmail !== null}
                        className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0D625A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#094D47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D625A] disabled:opacity-60 whitespace-nowrap"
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
                        className="mt-3 flex items-start gap-2 rounded-xl border border-[#F5C6C6] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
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
                      <h3 className="text-sm font-semibold text-[#102D2B]">
                        Tài khoản kiểm thử nhanh
                      </h3>
                      <span className="text-xs text-[#526A68]">
                        Chạm để đăng nhập ngay
                      </span>
                    </div>

                    <div className="mt-3 divide-y divide-[#EBF0EE] rounded-xl border border-[#DFE8E5]">
                      {DEMO_QUICK_ACCOUNTS.map((account) => {
                        const isBusy = busyEmail === account.email;
                        return (
                          <button
                            key={account.email}
                            type="button"
                            disabled={busyEmail !== null}
                            onClick={() => void performDemoSignIn(account.email)}
                            className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F4F7F6] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#0D625A] disabled:opacity-60"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <span className="text-sm font-semibold text-[#102D2B]">
                                  {account.label}
                                </span>
                                <span className="break-all font-mono text-xs text-[#526A68]">
                                  {account.email}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs leading-snug text-[#526A68]">
                                <span>{account.roleLabel}</span>
                                <span aria-hidden="true"> · </span>
                                <span
                                  className={`font-medium ${getStatusAccent(
                                    account.statusType,
                                  )}`}
                                >
                                  {account.statusLabel}
                                </span>
                                <span aria-hidden="true"> — </span>
                                <span>{account.description}</span>
                              </p>
                            </div>
                            <ArrowRight
                              className={`h-4 w-4 shrink-0 text-[#526A68] ${
                                isBusy ? 'opacity-30' : ''
                              }`}
                              aria-hidden="true"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex justify-center empty:hidden">
                  <PWAInstallButton variant="outline" />
                </div>
              </div>
            )}
          </section>
        </div>

        <footer className="mt-8 text-center">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#526A68]/80">
            TdyQuiz · Learning Platform
          </p>
        </footer>
      </main>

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
