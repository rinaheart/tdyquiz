import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  RefreshCw,
  Send,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppServices } from '../app/providers';
import { DemoModeBanner, LoadingState } from '../components/common/StateViews';
import { TdyQuizLogo } from '../components/common/TdyQuizLogo';
import type { AccessRequest, DemoClass } from '../types/domain';
import { formatDateTimeVi } from '../utils/format';

export function PendingAccessPage() {
  const {
    isDemoMode,
    isLoadingAuth,
    session,
    dataService,
    refreshSession,
    syncProfileEmail,
    signOut,
  } = useAppServices();
  const navigate = useNavigate();

  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [existingRequest, setExistingRequest] = useState<AccessRequest | null>(
    null
  );
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [syncingEmail, setSyncingEmail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isLoadingAuth) {
      return;
    }
    if (!session || session.status === 'owner_bootstrap_required') {
      navigate('/login', { replace: true });
      return;
    }
    if (session.status === 'active' && session.user) {
      navigate(
        session.user.role === 'teacher' || session.user.role === 'owner'
          ? '/teacher'
          : '/student',
        { replace: true }
      );
      return;
    }

    if (session.status === 'blocked') {
      setLoading(false);
      return;
    }

    let active = true;
    Promise.all([
      dataService.listClasses(),
      dataService.getAccessRequestByEmail(session.email),
    ])
      .then(([clsList, req]) => {
        if (!active) return;
        setClasses(clsList);
        setExistingRequest(req);
        if (req) {
          setDisplayName(req.displayName);
          setStudentCode(req.studentCode ?? '');
          setSelectedClassId(req.requestedClassId);
          setNote(req.note ?? '');
        } else {
          setDisplayName(session.user?.displayName ?? '');
          setSelectedClassId(clsList[0]?.id ?? '');
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Không thể tải thông tin lớp và trạng thái yêu cầu truy cập.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isLoadingAuth, session, dataService, navigate]);

  if (!session || session.status === 'owner_bootstrap_required') {
    return null;
  }

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (displayName.trim().length < 2) {
      setError('Vui lòng nhập họ và tên đầy đủ (tối thiểu 2 ký tự).');
      return;
    }
    if (!selectedClassId) {
      setError('Vui lòng chọn lớp học.');
      return;
    }

    try {
      setSubmitting(true);
      const created = await dataService.submitAccessRequest({
        email: session.email,
        displayName,
        studentCode: studentCode || undefined,
        requestedClassId: selectedClassId,
        note: note || undefined,
      });
      setExistingRequest(created);
      await refreshSession();
      setSuccessMessage(
        'Đã gửi yêu cầu cấp quyền truy cập. Vui lòng chờ giảng viên phê duyệt.'
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể gửi yêu cầu truy cập.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefresh = async () => {
    const next = await refreshSession();
    if (next && next.status === 'active' && next.user) {
      navigate(
        next.user.role === 'teacher' || next.user.role === 'owner'
          ? '/teacher'
          : '/student',
        { replace: true }
      );
    }
  };

  const handleSyncEmail = async () => {
    setError(null);
    setSuccessMessage(null);
    try {
      setSyncingEmail(true);
      const next = await syncProfileEmail();
      if (next && next.status === 'active' && next.user) {
        navigate(
          next.user.role === 'teacher' || next.user.role === 'owner'
            ? '/teacher'
            : '/student',
          { replace: true }
        );
      } else {
        setSuccessMessage('Đã đồng bộ email tài khoản Google mới.');
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể đồng bộ email mới cho tài khoản.'
      );
    } finally {
      setSyncingEmail(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const classMap = new Map(classes.map((c) => [c.id, c]));

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F8FAF8] text-[#191C1C]">
      <header className="pt-safe border-b border-[#BEC9C6]/60 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <TdyQuizLogo className="h-9 w-9 shrink-0" />
            <span className="font-display text-[20px] font-bold tracking-tight text-[#00443E]">
              TdyQuiz
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold text-[#3F4947] transition-colors duration-100 hover:bg-[#FFDAD6] hover:text-[#93000A]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Đăng xuất
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8 lg:px-8">
        <DemoModeBanner compact />

        {session.emailMismatch && session.tokenEmail ? (
          <div
            className="mt-4 flex flex-col gap-3 rounded-xl border border-[#602E19]/30 bg-[#FFF3EE] p-4 text-sm text-[#602E19] sm:flex-row sm:items-center sm:justify-between"
            role="status"
          >
            <p>
              Email trên token Google (
              <span className="break-all font-mono font-medium">{session.tokenEmail}</span>)
              khác với email hồ sơ hiện tại (
              <span className="break-all font-mono font-medium">{session.email}</span>).
            </p>
            <button
              type="button"
              disabled={syncingEmail}
              onClick={() => void handleSyncEmail()}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-lg bg-[#602E19] px-4 py-2 text-xs font-semibold text-white hover:bg-[#602E19] disabled:opacity-60"
            >
              {syncingEmail ? 'Đang đồng bộ…' : 'Đồng bộ email Google mới'}
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="mt-6">
            <LoadingState label="Đang kiểm tra trạng thái truy cập…" />
          </div>
        ) : session.status === 'blocked' ? (
          <section className="mt-6 rounded-xl border border-[#A30E0E]/30 bg-[#FFDAD6] p-6 shadow-xs sm:p-8">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/80 text-[#93000A]">
                <Lock className="h-5 w-5" strokeWidth={2.25} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-xl font-bold text-[#93000A]">
                  Tài khoản đang bị tạm khóa quyền truy cập
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#93000A]">
                  Email{' '}
                  <span className="break-all font-mono font-semibold">{session.email}</span>{' '}
                  hiện có trạng thái{' '}
                  <strong>Bị tạm khóa</strong> trong Accept List. Bạn không thể truy cập khóa học, ngân hàng câu hỏi hoặc lịch sử làm bài cho đến khi giảng viên kích hoạt lại.
                </p>

                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-3">
                  <button
                    type="button"
                    onClick={() => void handleRefresh()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#A30E0E]/25 bg-white px-5 py-2 text-sm font-semibold text-[#93000A] hover:bg-[#F8FAF8] sm:w-auto"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Kiểm tra lại trạng thái
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56] sm:w-auto"
                  >
                    Quay lại trang đăng nhập
                  </button>
                </div>
              </div>
            </div>
          </section>
        ) : session.status === 'pending' ? (
          <section className="mt-6 rounded-xl border border-[#602E19]/40 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2F4F2] px-3 py-1 text-xs font-semibold text-[#602E19]">
                  <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Đang chờ giảng viên duyệt
                </span>
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#CAE5E0] px-3 py-1 font-mono text-xs font-medium text-[#223C39]">
                  <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#00443E]" strokeWidth={2.25} aria-hidden="true" />
                  <span className="truncate">{session.email}</span>
                </span>
              </div>

              <div>
                <h1 className="font-display text-xl font-bold text-[#191C1C]">
                  Tài khoản đang chờ giảng viên phê duyệt
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[#3F4947]">
                  Hồ sơ của bạn đã được ghi nhận với trạng thái{' '}
                  <strong className="text-[#602E19]">Đang chờ duyệt</strong>.
                  Sau khi giảng viên chấp nhận trong mục Yêu cầu chờ duyệt, bạn có thể truy cập đầy đủ các khóa học được phân công.
                </p>
              </div>

              {successMessage ? (
                <div
                  className="flex items-center gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0]/50 px-4 py-3 text-sm text-[#00443E]"
                  role="status"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{successMessage}</span>
                </div>
              ) : null}

              {existingRequest ? (
                <dl className="grid gap-3 rounded-xl border border-[#BEC9C6]/65 bg-[#F2F4F2] p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[#3F4947]">Họ và tên</dt>
                    <dd className="mt-0.5 font-semibold text-[#191C1C]">
                      {existingRequest.displayName}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#3F4947]">Lớp đăng ký</dt>
                    <dd className="mt-0.5 font-semibold text-[#191C1C]">
                      {classMap.get(existingRequest.requestedClassId)?.code ??
                        existingRequest.requestedClassId}{' '}
                      —{' '}
                      {classMap.get(existingRequest.requestedClassId)?.name ??
                        ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#3F4947]">Mã sinh viên</dt>
                    <dd className="mt-0.5 font-mono text-[#191C1C]">
                      {existingRequest.studentCode ?? 'Không cung cấp'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#3F4947]">Thời điểm gửi</dt>
                    <dd className="mt-0.5 tabular-nums text-[#191C1C]">
                      {formatDateTimeVi(existingRequest.createdAt)}
                    </dd>
                  </div>
                </dl>
              ) : null}

              <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:flex-wrap sm:gap-3">
                <button
                  type="button"
                  onClick={() => void handleRefresh()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Kiểm tra lại trạng thái
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#BEC9C6]/85 bg-[#F2F4F2] px-5 py-2 text-sm font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#ECEEED] sm:w-auto"
                >
                  {isDemoMode
                    ? 'Đăng xuất để thử tài khoản Giảng viên'
                    : 'Đăng xuất để đổi tài khoản'}
                </button>
              </div>
            </div>
          </section>
        ) : (
          /* Unregistered Email -> Access Request Form */
          <section className="mt-6 rounded-xl border border-[#BEC9C6]/70 bg-white p-6 shadow-xs sm:p-8">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#191C1C]">
              Đăng ký tài khoản tham gia Lớp sinh viên
            </h1>
            <div className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#CAE5E0] px-4 py-1.5 font-mono text-[13px] font-medium text-[#223C39]">
              <BadgeCheck className="h-4 w-4 shrink-0 text-[#00443E]" strokeWidth={2.25} aria-hidden="true" />
              <span className="truncate">{session.email}</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#3F4947] text-pretty">
              {isDemoMode
                ? 'Bạn đang đăng nhập mô phỏng. '
                : 'Bạn đang đăng nhập bằng tài khoản Google đã xác thực. '}
              Khi đăng nhập lần đầu, hãy chọn{' '}
              <strong className="text-[#00443E]">
                Lớp sinh viên (niên khóa)
              </strong>{' '}
              bên dưới để gửi yêu cầu. Sau khi Giảng viên phê duyệt, bạn sẽ được gán vào{' '}
              <strong>Lớp học phần (LHP)</strong> và mở quyền truy cập bài học.
            </p>

            {existingRequest?.status === 'rejected' ? (
              <div
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#A30E0E]/30 bg-[#FFDAD6]/45 p-3.5 text-sm text-[#93000A]"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Yêu cầu trước đó của bạn đã bị từ chối lúc{' '}
                  {formatDateTimeVi(existingRequest.reviewedAt)}. Bạn có thể cập
                  nhật thông tin lớp và gửi lại yêu cầu mới.
                </span>
              </div>
            ) : null}

            <form
              onSubmit={(e) => void handleSubmitRequest(e)}
              className="mt-6 space-y-4"
              noValidate
            >
              <div>
                <label
                  htmlFor="req-fullname"
                  className="block text-[13px] font-semibold text-[#191C1C]"
                >
                  Họ và tên <span className="text-[#A30E0E]">*</span>
                </label>
                <input
                  id="req-fullname"
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Nguyễn Minh Khôi"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-4 py-2 text-base text-[#191C1C] focus:border-[#00443E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/20 sm:text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="req-class"
                    className="block text-[13px] font-semibold text-[#191C1C]"
                  >
                    Lớp SV hành chính (Niên khóa) <span className="text-[#A30E0E]">*</span>
                  </label>
                  <select
                    id="req-class"
                    name="requestedClassId"
                    value={selectedClassId}
                    onChange={(e) => setSelectedClassId(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-[#F2F4F2] px-4 py-2 text-base text-[#191C1C] focus:border-[#00443E] focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/20 sm:text-sm"
                  >
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.code} — {cls.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="req-student-code"
                    className="block text-[13px] font-semibold text-[#191C1C]"
                  >
                    Mã sinh viên (không bắt buộc)
                  </label>
                  <input
                    id="req-student-code"
                    name="studentCode"
                    type="text"
                    spellCheck={false}
                    value={studentCode}
                    onChange={(e) => setStudentCode(e.target.value)}
                    placeholder="Ví dụ: YK24099"
                    className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-4 py-2 font-mono text-base text-[#191C1C] focus:border-[#00443E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/20 sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="req-note"
                  className="block text-[13px] font-semibold text-[#191C1C]"
                >
                  Ghi chú cho giảng viên (không bắt buộc)
                </label>
                <textarea
                  id="req-note"
                  name="note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ví dụ: Em học nhóm thực hành chiều thứ Tư…"
                  className="mt-1.5 w-full rounded-lg border border-[#BEC9C6] bg-white px-4 py-2.5 text-base text-[#191C1C] focus:border-[#00443E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00443E]/20 sm:text-sm"
                />
              </div>

              {error ? (
                <div
                  className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/25 bg-[#FFDAD6]/45 px-4 py-3 text-xs text-[#93000A]"
                  role="alert"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-5 py-2 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] disabled:opacity-60 sm:w-auto"
                >
                  <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {submitting
                    ? 'Đang gửi yêu cầu…'
                    : 'Gửi yêu cầu tham gia lớp'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[#BEC9C6]/85 bg-white px-5 py-2 text-sm font-semibold text-[#191C1C] hover:bg-[#F2F4F2] sm:w-auto"
                >
                  Hủy &amp; Quay lại
                </button>
              </div>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
