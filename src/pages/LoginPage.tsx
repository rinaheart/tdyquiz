import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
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
import { APP_VERSION } from '../constants/version';
import { DEMO_QUICK_ACCOUNTS } from '../data/seed/users';
import { detectInAppBrowser } from '../services/production/firebaseClient';
import type { AuthSession } from '../types/domain';
import { isValidEmail, normalizeEmail } from '../utils/email';

function getLandingPath(session: AuthSession): string | null {
  if (session.status === 'owner_bootstrap_required') {
    return null;
  }
  if (session.status === 'active' && session.user) {
    if (session.user.role === 'owner') return '/owner';
    if (session.user.role === 'teacher') return '/teacher';
    return '/student';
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
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white md:h-8 md:w-8"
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

const IS_PRODUCTION_BUILD = import.meta.env.VITE_APP_MODE === 'production';

export function LoginPage() {
  const {
    isDemoMode,
    session,
    authError,
    clearAuthError,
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
  const displayedError = error ?? authError;
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [busyGoogle, setBusyGoogle] = useState(false);
  const [busyBootstrap, setBusyBootstrap] = useState(false);
  const [ownerBootstrapConfirmed, setOwnerBootstrapConfirmed] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const copyTimerRef = useRef<number | null>(null);

  const inAppBrowser = useMemo(() => detectInAppBrowser(), []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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
    clearAuthError();
    let redirecting = false;
    try {
      setBusyGoogle(true);
      const nextSession = await signInWithGoogle();
      if (!nextSession) {
        redirecting = true;
        return;
      }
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
      if (!redirecting) {
        setBusyGoogle(false);
      }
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

  const handleCopyOriginLink = async () => {
    const targetUrl =
      typeof window !== 'undefined' && window.location
        ? window.location.origin
        : '';
    if (!targetUrl) return;

    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(targetUrl);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const tempInput = document.createElement('textarea');
        tempInput.value = targetUrl;
        tempInput.setAttribute('readonly', '');
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        copied = document.execCommand('copy');
        document.body.removeChild(tempInput);
      } catch {
        copied = false;
      }
    }

    setCopyStatus(copied ? 'copied' : 'fallback');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
      copyTimerRef.current = null;
    }, 3500);
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F8FAF8] text-[#191C1C] antialiased">
      {!showDemoUi ? (
        /* Production Layout: Stitch Logo-First Brand Focal Point (mobile_chung_01 & desktop_chung_01) */
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-8 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] md:max-w-lg md:px-8 md:py-12">
          {/* Logo-First Brand Focal Point */}
          <header className="flex flex-col items-center gap-4 text-center">
            <TdyQuizLogo className="h-20 w-20 shrink-0 object-cover md:h-24 md:w-24" />

            <div className="flex flex-col items-center gap-1 pt-1">
              <h1 className="font-display text-[30px] font-bold leading-[36px] tracking-[-0.5px] text-[#191C1C] md:text-[40px] md:leading-[48px] md:tracking-[-0.75px]">
                TdyQuiz
              </h1>
              <p className="text-base leading-6 text-[#3F4947] text-pretty">
                Ôn tập và kiểm tra trắc nghiệm
              </p>
            </div>
          </header>

          {/* Focused Sign-In Card & Quiet PWA Action */}
          <main className="flex flex-col gap-6">
            <article className="flex flex-col gap-6 rounded-xl border border-[#BEC9C6]/70 bg-white p-6 shadow-sm md:p-8">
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

                  <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 select-none">
                    <input
                      id="owner-confirm-checkbox"
                      type="checkbox"
                      checked={ownerBootstrapConfirmed}
                      onChange={(e) => setOwnerBootstrapConfirmed(e.target.checked)}
                      className="h-5 w-5 shrink-0 rounded border-[#BEC9C6] text-[#00443E]"
                    />
                    <span className="text-sm font-medium text-[#191C1C] text-pretty">
                      Tôi xác nhận khởi tạo tài khoản Owner duy nhất
                    </span>
                  </label>

                  {error ? (
                    <div
                      className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/45 px-4 py-3 text-xs text-[#93000A]"
                      role="alert"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{error}</span>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busyBootstrap || !ownerBootstrapConfirmed}
                      onClick={() => void handleConfirmBootstrapOwner()}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#00443E] px-6 py-2.5 text-[15px] font-semibold text-white shadow-sm transition-colors duration-100 ease-out hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:opacity-60"
                    >
                      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        {busyBootstrap
                          ? 'Đang khởi tạo…'
                          : 'Xác nhận khởi tạo quyền Owner'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#BEC9C6]/70 bg-white px-6 py-2 text-sm font-semibold text-[#191C1C] transition-colors duration-100 ease-out hover:bg-[#F2F4F2]"
                    >
                      <LogOut className="h-4 w-4 shrink-0 text-[#3F4947]" aria-hidden="true" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <header className="flex flex-col gap-1 text-center">
                    <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.2px] text-[#191C1C]">
                      Đăng nhập
                    </h2>
                    <p className="text-sm leading-[21px] text-[#3F4947] text-pretty">
                      Sử dụng Gmail hoặc Google Workspace của Nhà trường.
                    </p>
                  </header>

                  {displayedError ? (
                    <div
                      className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/45 px-4 py-3 text-xs text-[#93000A]"
                      role="alert"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{displayedError}</span>
                    </div>
                  ) : null}

                  {inAppBrowser ? (
                    <div
                      data-testid="in-app-browser-warning"
                      className="flex flex-col gap-3 rounded-xl border border-[#602E19]/40 bg-[#FFF3EE] p-4 text-[#602E19]"
                      role="status"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[#602E19]"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1 space-y-1 text-xs leading-relaxed">
                          <p className="font-semibold text-[#602E19]">
                            Đang mở trong trình duyệt của {inAppBrowser}
                          </p>
                          <p className="text-[#602E19] text-pretty">
                            Để đăng nhập Google ổn định, hãy bấm biểu tượng Chia sẻ hoặc{' '}
                            <span className="font-mono font-semibold">•••</span> rồi chọn{' '}
                            <strong>Mở bằng Safari</strong> (iPhone) hoặc{' '}
                            <strong>Mở bằng Chrome</strong> (Android).
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyOriginLink()}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#602E19]/40 bg-white px-4 py-2 text-xs font-semibold text-[#602E19] transition-colors duration-100 hover:bg-[#FFF3EE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#602E19]"
                        >
                          {copyStatus === 'copied' ? (
                            <>
                              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>Đã sao chép đường dẫn</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                              <span>Sao chép đường dẫn</span>
                            </>
                          )}
                        </button>
                        {copyStatus === 'fallback' && typeof window !== 'undefined' ? (
                          <p className="break-all text-center font-mono text-[11px] text-[#602E19]">
                            Sao chép thủ công: {window.location.origin}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={busyGoogle}
                    onClick={() => void handleGoogleSignIn()}
                    className="inline-flex min-h-[56px] w-full items-center justify-center gap-4 rounded-full bg-[#00443E] px-6 py-2 text-[15px] font-semibold leading-5 tracking-[0.1px] text-white shadow-sm transition-colors duration-100 ease-out hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] active:scale-[0.99] disabled:opacity-60 md:min-h-[60px] md:px-8"
                  >
                    <GoogleMarkIcon />
                    <span>
                      {busyGoogle
                        ? 'Đang mở cửa sổ đăng nhập Google…'
                        : 'Đăng nhập bằng Google'}
                    </span>
                  </button>
                </>
              )}
            </article>

            <div className="flex justify-center empty:hidden">
              <PWAInstallButton variant="outline" />
            </div>

            <p
              data-testid="app-version-info"
              className="text-center font-mono text-[11px] text-[#3F4947] tabular-nums"
            >
              TdyQuiz · {APP_VERSION}
            </p>
          </main>
        </div>
      ) : (
        /* Demo Mode Layout aligned with Stitch Logo-First Brand Focal Point */
        <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-6 px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] md:max-w-lg md:px-8 md:py-10">
          <DemoModeBanner compact />

          {/* Logo-First Brand Focal Point */}
          <header className="flex flex-col items-center gap-4 text-center">
            <TdyQuizLogo className="h-20 w-20 shrink-0 object-cover md:h-24 md:w-24" />

            <div className="flex flex-col items-center gap-1 pt-1">
              <h1 className="font-display text-[30px] font-bold leading-[36px] tracking-[-0.5px] text-[#191C1C] md:text-[40px] md:leading-[48px] md:tracking-[-0.75px]">
                TdyQuiz
              </h1>
              <p className="text-base leading-6 text-[#3F4947] text-pretty">
                Ôn tập và kiểm tra trắc nghiệm
              </p>
            </div>
          </header>

          {/* Focused Sign-In Card + Demo Controls */}
          <main className="flex flex-col gap-5">
            <article className="flex flex-col gap-5 rounded-xl border border-[#BEC9C6]/70 bg-white p-6 shadow-sm md:p-8">
              <header className="flex flex-col gap-1 text-center">
                <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.2px] text-[#191C1C]">
                  Đăng nhập
                </h2>
                <p className="text-sm leading-[21px] text-[#3F4947] text-pretty">
                  Sử dụng Gmail hoặc Google Workspace của Nhà trường.
                </p>
              </header>

              <form onSubmit={handleSubmitCustom} className="flex flex-col gap-3" noValidate>
                <div>
                  <label
                    htmlFor="demo-email-input"
                    className="sr-only"
                  >
                    Email Google / Google Workspace
                  </label>
                  <input
                    id="demo-email-input"
                    name="email"
                    type="email"
                    spellCheck={false}
                    value={customEmail}
                    onChange={(e) => setCustomEmail(e.target.value)}
                    placeholder="ten@gmail.com hoặc sv@campus.edu.vn"
                    autoComplete="email"
                    className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6]/85 bg-[#F8FAF8] px-3.5 py-2 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus-visible:outline-2 focus-visible:outline-[#00443E] md:text-sm"
                  />
                </div>

                {error ? (
                  <div
                    className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/25 bg-[#FFDAD6]/45 px-3.5 py-2.5 text-xs text-[#93000A]"
                    role="alert"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={busyEmail !== null}
                  className="inline-flex min-h-[56px] w-full items-center justify-center gap-4 rounded-full bg-[#00443E] px-6 py-2 text-[15px] font-semibold leading-5 tracking-[0.1px] text-white shadow-sm transition-colors duration-100 ease-out hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] active:scale-[0.99] disabled:opacity-60 md:min-h-[60px] md:px-8"
                >
                  <GoogleMarkIcon />
                  <span>Tiếp tục với Google (Demo)</span>
                </button>
              </form>
            </article>

            {/* Quick Demo Account Selection */}
            <article className="rounded-xl border border-[#BEC9C6]/70 bg-white p-4 shadow-xs md:p-5">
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
                      className="flex min-h-[58px] w-full items-center justify-between gap-3 bg-white px-3.5 py-2.5 text-left transition-colors duration-100 hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#00443E] disabled:opacity-60 md:px-4"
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
                          <span aria-hidden="true"> · </span>
                          <span>{account.description}</span>
                        </p>
                      </div>
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#F2F4F2] text-[#00443E]"
                        aria-hidden="true"
                      >
                        <ArrowRight
                          className={`h-4 w-4 ${isBusy ? 'opacity-30' : ''}`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-col items-center gap-2 border-t border-[#ECEEED] pt-3.5">
                <button
                  type="button"
                  onClick={() => setResetOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#BEC9C6]/85 bg-white px-4 py-1.5 text-xs font-semibold text-[#3F4947] transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F2F4F2] hover:text-[#191C1C] focus-visible:outline-2 focus-visible:outline-[#00443E]"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Khôi phục dữ liệu Demo mặc định
                </button>
                {resetNotice ? (
                  <p
                    className="text-center text-xs font-medium text-[#00443E]"
                    role="status"
                  >
                    {resetNotice}
                  </p>
                ) : null}
              </div>
            </article>

            <div className="flex justify-center empty:hidden">
              <PWAInstallButton variant="outline" />
            </div>

            <p
              data-testid="app-version-info"
              className="text-center font-mono text-[11px] text-[#3F4947] tabular-nums"
            >
              TdyQuiz · {APP_VERSION}
            </p>
          </main>
        </div>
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
