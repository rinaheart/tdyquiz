import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  GraduationCap,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Star,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { TdyUserAvatar } from '../../components/common/TdyQuizLogo';
import { AppShell } from '../../components/layout/AppShell';
import { APP_VERSION } from '../../constants/version';
import type {
  AttemptHistoryRow,
  Course,
  DemoClass,
  TopicWithStats,
} from '../../types/domain';
import {
  computeAccountLearningSummary,
  getVietnameseAvatarInitial,
} from '../../utils/accountMetrics';

export function AccountPage() {
  const { user, session, isDemoMode, dataService, syncProfileEmail, signOut } =
    useAppServices();
  const navigate = useNavigate();

  const [courses, setCourses] = useState<Course[]>([]);
  const [topics, setTopics] = useState<TopicWithStats[]>([]);
  const [attempts, setAttempts] = useState<AttemptHistoryRow[]>([]);
  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [syncingEmail, setSyncingEmail] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const isTeacher = user?.role === 'teacher' || user?.role === 'owner';
  const backPath =
    user?.role === 'owner'
      ? '/owner'
      : user?.role === 'teacher'
        ? '/teacher'
        : '/student';

  useEffect(() => {
    let active = true;
    Promise.all([
      dataService.listCatalog(),
      dataService.listTopics(),
      dataService.listMyAttempts(),
      dataService.listClasses().catch(() => [] as DemoClass[]),
    ])
      .then(([courseList, topicList, attemptRows, classList]) => {
        if (!active) return;
        setCourses(courseList);
        setTopics(topicList);
        setAttempts(attemptRows);
        setClasses(classList);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Không thể tải thông tin tài khoản.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [dataService]);

  const avatarInitial = useMemo(
    () => getVietnameseAvatarInitial(user?.displayName, user?.firstName),
    [user?.displayName, user?.firstName],
  );

  const userClasses = useMemo(() => {
    if (!user?.classIds || user.classIds.length === 0) {
      return [];
    }
    const map = new Map(classes.map((c) => [c.id, c]));
    return user.classIds.map((id) => {
      const found = map.get(id);
      return found
        ? { code: found.code, name: found.name }
        : { code: id, name: null as string | null };
    });
  }, [user?.classIds, classes]);

  const primaryClass = userClasses[0] ?? null;

  const metrics = useMemo(() => {
    const normalizedAttempts = attempts.map((row) => ({
      topicId: row.topicId,
      status: row.status,
      scorePct: row.scorePercent ?? undefined,
      correctCount: row.correctCount ?? undefined,
      totalQuestions: row.totalQuestions,
      startedAt: row.startedAt,
      submittedAt: row.submittedAt,
    }));
    return computeAccountLearningSummary(topics, normalizedAttempts);
  }, [topics, attempts]);

  const handleSyncEmail = async () => {
    setSyncError(null);
    setSyncNotice(null);
    try {
      setSyncingEmail(true);
      await syncProfileEmail();
      setSyncNotice('Đã đồng bộ email Google mới với hồ sơ tài khoản.');
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Không thể đồng bộ email mới do xung đột tài khoản.',
      );
    } finally {
      setSyncingEmail(false);
    }
  };

  const handleSignOut = async () => {
    try {
      setSigningOut(true);
      await signOut();
      navigate('/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const roleLabel =
    user?.role === 'owner'
      ? 'Owner'
      : user?.role === 'teacher'
        ? 'Giảng viên'
        : 'Sinh viên';

  return (
    <AppShell
      hideMobileNav
      compactMainPadding
      pageTitle="Tài khoản"
      mobileBackTo={backPath}
      mobileBackLabel="Quay lại trang tổng quan"
    >
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <div className="hidden items-center justify-between lg:flex">
          <Link
            to={backPath}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quay lại trang tổng quan
          </Link>
        </div>

        <header className="flex items-center justify-between gap-3">
          <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-[#191C1C] sm:text-2xl">
            {isTeacher ? 'Hồ sơ giảng viên' : 'Hồ sơ cá nhân'}
          </h1>
          <span
            role="status"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#CAE5E0] px-3 py-1 text-xs font-semibold text-[#223C39]"
          >
            {isTeacher ? (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <GraduationCap
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
            )}
            <span>{roleLabel}</span>
          </span>
        </header>

        {loading ? (
          <LoadingState label="Đang tải hồ sơ tài khoản..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : (
          <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-5">
            {/* Primary Card 1: Thông tin tài khoản */}
            <section
              aria-label="Thông tin tài khoản"
              className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
            >
              <div className="flex items-center gap-3">
                <div
                  role="img"
                  aria-label={`Ảnh đại diện ${user?.displayName ?? 'Tài khoản'}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center"
                >
                  <TdyUserAvatar
                    initial={avatarInitial}
                    className="h-9 w-9 shrink-0"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h2 className="truncate font-display text-lg font-bold tracking-tight text-[#191C1C]">
                      {user?.displayName ?? 'Tài khoản TdyQuiz'}
                    </h2>
                    <span
                      className="inline-flex shrink-0 items-center text-[#0B5D56]"
                      title="Tài khoản đã xác thực"
                    >
                      <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-0.5 truncate font-mono text-xs text-[#3F4947]">
                    {user?.email}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-[#00443E]">
                    {roleLabel}
                    {!isDemoMode ? ' · Google Workspace' : ''}
                  </p>
                </div>
              </div>

              {/* Email Mismatch Sync Control */}
              {session?.emailMismatch && session.tokenEmail ? (
                <div className="mt-4 rounded-lg border border-[#602E19]/35 bg-[#FFF3EE] p-3 text-xs text-[#602E19]">
                  <p className="flex items-start gap-2 leading-relaxed">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Email Google mới (
                      <strong className="break-all font-mono">
                        {session.tokenEmail}
                      </strong>
                      ) lệch với email hồ sơ.
                    </span>
                  </p>
                  <button
                    type="button"
                    disabled={syncingEmail}
                    onClick={() => void handleSyncEmail()}
                    className="mt-2.5 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg bg-[#602E19] px-4 text-xs font-semibold text-white hover:bg-[#602E19]/90 disabled:opacity-60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {syncingEmail
                        ? 'Đang đồng bộ…'
                        : 'Đồng bộ email Google mới'}
                    </span>
                  </button>
                  {syncError ? (
                    <p className="mt-2 text-xs font-medium text-[#93000A]">
                      {syncError}
                    </p>
                  ) : null}
                </div>
              ) : syncNotice ? (
                <div
                  role="status"
                  className="mt-4 flex items-center gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0]/55 px-3 py-2 text-xs font-medium text-[#00443E]"
                >
                  <CheckCircle2
                    className="h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{syncNotice}</span>
                </div>
              ) : null}

              {/* Compact 2-Col Identity Strip: MSSV & Lớp */}
              <dl className="mt-4 grid min-w-0 grid-cols-2 gap-2.5 border-t border-[#ECEEED] pt-4 text-left">
                <div className="min-w-0 rounded-lg bg-[#F2F4F2] p-3">
                  <dt className="text-[11px] font-medium text-[#3F4947]">
                    {isTeacher ? 'Vai trò hệ thống' : 'Mã sinh viên'}
                  </dt>
                  <dd
                    className={`mt-1 truncate text-sm font-semibold text-[#191C1C] ${
                      !isTeacher && user?.studentCode
                        ? 'font-mono tabular-nums'
                        : ''
                    }`}
                  >
                    {isTeacher
                      ? user?.role === 'owner'
                        ? 'Chủ hệ thống'
                        : 'Giảng viên'
                      : user?.studentCode || 'Chưa cập nhật'}
                  </dd>
                </div>
                <div className="min-w-0 rounded-lg bg-[#F2F4F2] p-3">
                  <dt className="text-[11px] font-medium text-[#3F4947]">
                    {isTeacher ? 'Số lớp quản lý' : 'Lớp sinh hoạt'}
                  </dt>
                  <dd className="mt-1 truncate">
                    {isTeacher ? (
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#191C1C]">
                        {classes.length} lớp
                      </span>
                    ) : primaryClass ? (
                      <span className="font-mono text-sm font-semibold text-[#191C1C]">
                        {primaryClass.code}
                      </span>
                    ) : (
                      <span className="text-sm font-semibold text-[#191C1C]">
                        Chưa gán lớp
                      </span>
                    )}
                  </dd>
                </div>
              </dl>

              {/* Embedded Compact Learning Progress */}
              <div className="mt-4 border-t border-[#ECEEED] pt-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-medium text-[#3F4947]">
                    {isTeacher
                      ? 'Phạm vi quản lý'
                      : 'Tiến độ hoàn thành bài học'}
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-[#00443E]">
                    {isTeacher
                      ? `${topics.length} chủ đề`
                      : `${metrics.completionRatePct}%`}
                  </span>
                </div>

                {!isTeacher ? (
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEED]">
                    <div
                      className="h-full rounded-full bg-[#00443E] transition-[width] duration-300"
                      style={{ width: `${metrics.completionRatePct}%` }}
                    />
                  </div>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#3F4947] tabular-nums">
                  {isTeacher ? (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <Users
                          className="h-3.5 w-3.5 text-[#00443E]"
                          aria-hidden="true"
                        />
                        <strong className="font-mono text-[#191C1C]">
                          {courses.length}
                        </strong>{' '}
                        học phần
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock
                          className="h-3.5 w-3.5 text-[#00443E]"
                          aria-hidden="true"
                        />
                        <strong className="font-mono text-[#191C1C]">
                          {metrics.submittedAttemptsCount}
                        </strong>{' '}
                        bài thử
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5">
                        <Star
                          className="h-3.5 w-3.5 text-[#00443E]"
                          aria-hidden="true"
                        />
                        Điểm TB:{' '}
                        <strong className="font-mono text-[#191C1C]">
                          {metrics.averageScore10 !== null
                            ? metrics.averageScore10
                            : '—'}
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Flame
                          className="h-3.5 w-3.5 text-[#00443E]"
                          aria-hidden="true"
                        />
                        Chuỗi:{' '}
                        <strong className="font-mono text-[#191C1C]">
                          {metrics.studyStreakDays} ngày
                        </strong>
                      </span>
                      <span className="font-mono text-[11px]">
                        ({metrics.studiedTopicsCount}/
                        {metrics.totalAccessibleTopics} bài)
                      </span>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Primary Card 2: Thao tác nhanh (Học phần + Cài PWA + Đăng xuất) */}
            <section
              aria-label="Thao tác nhanh"
              className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-base font-bold tracking-tight text-[#191C1C]">
                  Thao tác nhanh
                </h2>
                <span className="shrink-0 font-mono text-xs text-[#3F4947] tabular-nums">
                  {courses.length} học phần
                </span>
              </div>

              {courses.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {courses.map((course) => {
                    const topicTotal = course.chapters.reduce(
                      (sum, ch) =>
                        sum +
                        ch.lessons.reduce(
                          (lSum, l) => lSum + l.topics.length,
                          0,
                        ),
                      0,
                    );
                    return (
                      <Link
                        key={course.id}
                        to={`/catalog?mode=practice&courseId=${course.id}`}
                        className="group flex min-h-[52px] min-w-0 items-center justify-between gap-2.5 rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] px-3 py-2 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-[#F2F4F2]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[#191C1C] group-hover:text-[#00443E]">
                            {course.title}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[#3F4947] tabular-nums">
                            <span className="font-mono font-semibold text-[#00443E]">
                              {course.code}
                            </span>{' '}
                            · {topicTotal} bài học
                          </p>
                        </div>
                        <ChevronRight
                          className="h-4 w-4 shrink-0 text-[#3F4947] transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-[#00443E]"
                          aria-hidden="true"
                        />
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-3 rounded-lg bg-[#F2F4F2] p-3 text-xs text-[#3F4947]">
                  Chưa có học phần nào được phân công cho tài khoản của bạn.
                </p>
              )}

              {/* App Install + Clear Sign Out */}
              <div className="mt-4 space-y-2.5 border-t border-[#ECEEED] pt-4">
                <PWAInstallButton
                  variant="outline"
                  className="min-h-[46px] w-full !rounded-lg"
                />
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-[#A30E0E]/45 bg-white px-5 text-sm font-semibold text-[#A30E0E] transition-colors duration-100 hover:bg-[#FFDAD6]/45 focus-visible:outline-2 focus-visible:outline-[#A30E0E] disabled:opacity-60"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {signingOut ? 'Đang đăng xuất…' : 'Đăng xuất tài khoản'}
                  </span>
                </button>
                <p
                  data-testid="app-version-info"
                  className="pt-1 text-center font-mono text-[11px] text-[#3F4947] tabular-nums"
                >
                  TdyQuiz · Phiên bản {APP_VERSION}
                </p>
              </div>
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
