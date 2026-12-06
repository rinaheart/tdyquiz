import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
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
      return 'text-[#0B5D56]';
    case 'pending':
      return 'text-[#B45309]';
    case 'blocked':
      return 'text-[#B91C1C]';
    case 'unregistered':
      return 'text-[#5A6B68]';
  }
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
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F6F8F7] text-[#172422]">
      <main
        className={`mx-auto flex w-full flex-1 flex-col px-4 sm:px-6 lg:px-8 ${
          showDemoUi
            ? 'max-w-5xl py-6 sm:py-10 lg:py-12'
            : 'max-w-4xl justify-center py-8 sm:py-12'
        }`}
      >
        {showDemoUi ? (
          <div className="mb-6 sm:mb-8">
            <DemoModeBanner />
          </div>
        ) : null}

        <div
          className={`grid min-w-0 gap-7 sm:gap-10 lg:items-center ${
            showDemoUi
              ? 'lg:grid-cols-12 lg:items-start lg:gap-8'
              : 'lg:grid-cols-12 lg:gap-12'
          }`}
        >
          {/* Left / Top Brand & Concise Intro */}
          <section
            className={`min-w-0 ${
              showDemoUi ? 'lg:col-span-5' : 'lg:col-span-6'
            }`}
          >
            <div className="flex items-center gap-3">
              <TdyQuizLogo className="h-11 w-11 shrink-0" />
              <div className="min-w-0">
                <p className="text-xl font-bold tracking-tight text-[#172422]">
                  TdyQuiz
                </p>
                <p className="text-xs leading-snug text-[#5A6B68]">
                  Hệ thống học tập &amp; kiểm tra trắc nghiệm trực tuyến
                </p>
              </div>
            </div>

            <h1 className="mt-6 text-2xl font-bold tracking-tight text-[#172422] sm:text-3xl sm:leading-snug">
              Ôn tập chủ động, truy cập theo lớp học
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-[#5A6B68] sm:text-base">
              Phân quyền học tập qua Accept List do GV quản lý. Hỗ trợ cả Gmail
              và tài khoản Google Workspace của nhà trường.
            </p>

            {showDemoUi ? (
              <div className="mt-5 space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <PWAInstallButton variant="outline" />
                  <button
                    type="button"
                    onClick={() => setResetOpen(true)}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#DFE6E3] bg-white px-3.5 py-2 text-xs font-medium text-[#5A6B68] transition-colors hover:bg-[#F6F8F7] hover:text-[#172422] focus-visible:outline-2 focus-visible:outline-[#0B5D56]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Khôi phục dữ liệu Demo mặc định
                  </button>
                </div>
                {resetNotice ? (
                  <p
                    className="text-xs font-medium text-[#0B5D56]"
                    role="status"
                  >
                    {resetNotice}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="mt-5 empty:hidden">
                <PWAInstallButton variant="outline" />
              </div>
            )}
          </section>

          {/* Right / Primary Sign-In Card */}
          <section
            className={`min-w-0 ${
              showDemoUi ? 'lg:col-span-7' : 'lg:col-span-6'
            }`}
          >
            {!showDemoUi ? (
              <div className="rounded-2xl border border-[#DFE6E3] bg-white p-6 sm:p-8">
                {session?.status === 'owner_bootstrap_required' ? (
                  <div>
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#EBF5F3] text-[#0B5D56]">
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="text-lg font-semibold text-[#172422]">
                          Khởi tạo tài khoản Chủ hệ thống (Owner)
                        </h2>
                        <p className="mt-1.5 text-sm leading-relaxed text-[#5A6B68]">
                          Tài khoản{' '}
                          <span className="break-all font-mono font-medium text-[#172422]">
                            {session.email}
                          </span>{' '}
                          được cấu hình làm quản trị cao nhất. Xác nhận để kích
                          hoạt quyền Owner.
                        </p>
                      </div>
                    </div>

                    {error ? (
                      <div
                        className="mt-4 flex items-start gap-2 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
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
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B5D56] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#084741] disabled:opacity-60 sm:w-auto"
                      >
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>
                          {busyBootstrap
                            ? 'Đang khởi tạo...'
                            : 'Xác nhận khởi tạo quyền Owner'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSignOut()}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#DFE6E3] bg-white px-4 py-2.5 text-sm font-medium text-[#172422] hover:bg-[#F6F8F7] sm:w-auto"
                      >
                        <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Đăng xuất</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-[#172422]">
                        Đăng nhập hệ thống TdyQuiz
                      </h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#5A6B68]">
                        Sử dụng tài khoản Google (Gmail hoặc Google Workspace của
                        trường).
                      </p>
                    </div>

                    {error ? (
                      <div
                        className="mt-5 flex items-start gap-2 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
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
                        className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#0B5D56] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#084741] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5D56] disabled:opacity-60"
                      >
                        <span>
                          {busyGoogle
                            ? 'Đang mở cửa sổ đăng nhập Google...'
                            : 'Đăng nhập bằng Google'}
                        </span>
                        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-[#DFE6E3] bg-white p-5 sm:p-8">
                <div className="border-b border-[#EBF0EE] pb-4 sm:pb-5">
                  <h2 className="text-lg font-semibold tracking-tight text-[#172422]">
                    Đăng nhập hệ thống TdyQuiz
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-[#5A6B68]">
                    Sử dụng tài khoản Google (Gmail hoặc Google Workspace của
                    trường). Chọn tài khoản mẫu hoặc nhập email bất kỳ để kiểm
                    thử.
                  </p>
                </div>

                {/* Custom Email Form */}
                <form onSubmit={handleSubmitCustom} className="mt-5" noValidate>
                  <label
                    htmlFor="demo-email-input"
                    className="block text-sm font-medium text-[#172422]"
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
                      className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[#DFE6E3] bg-white px-3.5 py-2 text-sm text-[#172422] placeholder:text-[#5A6B68] focus:border-[#0B5D56] focus:outline-none focus:ring-2 focus:ring-[#0B5D56]/20"
                    />
                    <button
                      type="submit"
                      disabled={busyEmail !== null}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#0B5D56] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#084741] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B5D56] disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <span>Tiếp tục với Google (Demo)</span>
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </button>
                  </div>

                  {error ? (
                    <div
                      className="mt-3 flex items-start gap-2 rounded-lg border border-[#F5C6C6] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]"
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
                    <h3 className="text-sm font-semibold text-[#172422]">
                      Tài khoản kiểm thử nhanh
                    </h3>
                    <span className="text-xs text-[#5A6B68]">
                      Chạm để đăng nhập ngay
                    </span>
                  </div>

                  <div className="mt-3 divide-y divide-[#EBF0EE] rounded-xl border border-[#DFE6E3]">
                    {DEMO_QUICK_ACCOUNTS.map((account) => {
                      const isBusy = busyEmail === account.email;
                      return (
                        <button
                          key={account.email}
                          type="button"
                          disabled={busyEmail !== null}
                          onClick={() => void performDemoSignIn(account.email)}
                          className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F6F8F7] focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#0B5D56] disabled:opacity-60"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-[#172422]">
                                {account.label}
                              </span>
                              <span className="break-all font-mono text-xs text-[#5A6B68]">
                                {account.email}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs leading-snug text-[#5A6B68]">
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
                            className={`h-4 w-4 shrink-0 text-[#5A6B68] ${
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
            )}
          </section>
        </div>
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
