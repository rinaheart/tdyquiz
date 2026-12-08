import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  ChevronRight,
  Clock,
  Database,
  Flame,
  GraduationCap,
  LogOut,
  ShieldCheck,
  Star,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { AppShell } from '../../components/layout/AppShell';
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
  const { user, isDemoMode, dataService, signOut } = useAppServices();
  const navigate = useNavigate();

  const [courses, setCourses] = useState<Course[]>([]);
  const [topics, setTopics] = useState<TopicWithStats[]>([]);
  const [attempts, setAttempts] = useState<AttemptHistoryRow[]>([]);
  const [classes, setClasses] = useState<DemoClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const isTeacher = user?.role === 'teacher' || user?.role === 'owner';
  const backPath = isTeacher ? '/teacher' : '/student';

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
      pageTitle="Tài khoản"
      mobileBackTo={backPath}
      mobileBackLabel="Quay lại trang tổng quan"
    >
      <div className="min-w-0 space-y-6">
        <div className="hidden items-center justify-between lg:flex">
          <Link
            to={backPath}
            className="inline-flex min-h-[40px] items-center gap-2 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quay lại trang tổng quan
          </Link>
        </div>

        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold leading-tight tracking-[-0.02em] text-[#191C1C] lg:text-[32px]">
              {isTeacher ? 'Tài khoản giảng viên' : 'Tài khoản sinh viên'}
            </h1>
            <p className="mt-1 text-sm text-[#3F4947]">
              {isTeacher
                ? 'Thông tin định danh, ngân hàng câu hỏi và lớp học phần phụ trách.'
                : 'Thông tin định danh, tiến độ ôn tập và lớp học phần đang tham gia.'}
            </p>
          </div>
          <span
            role="status"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#CAE5E0] px-3.5 py-1.5 text-xs font-semibold text-[#223C39]"
          >
            {isTeacher ? (
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <GraduationCap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{roleLabel}</span>
          </span>
        </header>

        {loading ? (
          <LoadingState label="Đang tải hồ sơ tài khoản..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : (
          <div className="grid min-w-0 items-start gap-6 lg:grid-cols-2">
            {/* Left Column: Profile Identity Card + Metric Card */}
            <div className="min-w-0 space-y-6">
              {/* Profile Identity Card (Stitch sv_11 / gv_10) */}
              <section
                aria-label="Thông tin tài khoản"
                className="rounded-xl border border-[#BEC9C6]/70 bg-white p-6 shadow-xs"
              >
                <div className="flex items-center gap-4">
                  <div className="relative shrink-0">
                    <div
                      role="img"
                      aria-label={`Ảnh đại diện ${user?.displayName ?? 'Tài khoản'}`}
                      className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#00443E] bg-transparent font-display text-xl font-bold text-[#00443E]"
                    >
                      <span aria-hidden="true">{avatarInitial}</span>
                    </div>
                    <span
                      className="absolute right-0 bottom-0 flex h-6 w-6 items-center justify-center rounded-full border border-[#BEC9C6]/70 bg-white text-[#00443E]"
                      title="Tài khoản đã xác thực"
                    >
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-xl font-semibold tracking-tight text-[#191C1C]">
                      {user?.displayName ?? 'Tài khoản TdyQuiz'}
                    </h2>
                    <p className="mt-0.5 truncate text-sm text-[#3F4947]">
                      {user?.email}
                    </p>
                    <p className="mt-1 text-xs font-medium text-[#00443E]">
                      {roleLabel}
                      {isDemoMode ? ' · Demo Mode' : ' · Google Workspace'}
                    </p>
                  </div>
                </div>

                {/* Metadata 2-col strip */}
                <dl className="mt-5 grid grid-cols-2 gap-2.5 border-t border-[#ECEEED] pt-4 text-left">
                  <div className="rounded-lg bg-[#F2F4F2] p-3">
                    <dt className="text-[12px] font-medium text-[#3F4947]">
                      {isTeacher ? 'Vai trò hệ thống' : 'Mã sinh viên'}
                    </dt>
                    <dd
                      className={`mt-1 text-sm font-semibold text-[#191C1C] ${!isTeacher && user?.studentCode ? 'font-mono tabular-nums' : ''
                        }`}
                    >
                      {isTeacher
                        ? user?.role === 'owner'
                          ? 'Chủ hệ thống'
                          : 'Giảng viên'
                        : user?.studentCode || 'Chưa cập nhật'}
                    </dd>
                  </div>
                  <div className="rounded-lg bg-[#F2F4F2] p-3">
                    <dt className="text-[12px] font-medium text-[#3F4947]">
                      {isTeacher ? 'Số lớp quản lý' : 'Lớp sinh hoạt'}
                    </dt>
                    <dd className="mt-1">
                      {isTeacher ? (
                        <span className="font-mono text-sm font-semibold tabular-nums text-[#191C1C]">
                          {classes.length} lớp
                        </span>
                      ) : primaryClass ? (
                        <>
                          <span className="block font-display text-sm font-semibold text-[#191C1C]">
                            {primaryClass.code}
                          </span>
                          {primaryClass.name ? (
                            <span className="mt-0.5 block text-[11px] font-medium leading-snug text-[#3F4947]">
                              {primaryClass.name}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-sm font-semibold text-[#191C1C]">
                          Chưa gán lớp
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Learning / Teaching Metrics Card */}
              <section
                aria-labelledby="account-progress-heading"
                className="rounded-xl border border-[#BEC9C6]/70 bg-white p-6 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p
                      id="account-progress-heading"
                      className="text-xs font-medium text-[#3F4947]"
                    >
                      {isTeacher ? 'Phạm vi học phần quản lý' : 'Hoàn thành ngân hàng đề'}
                    </p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="font-display text-3xl font-bold tabular-nums text-[#00443E] sm:text-4xl">
                        {isTeacher
                          ? `${topics.length} chủ đề`
                          : `${metrics.completionRatePct}%`}
                      </span>
                      <span className="text-xs text-[#3F4947] tabular-nums">
                        {isTeacher
                          ? `(${courses.length} học phần)`
                          : `(${metrics.studiedTopicsCount}/${metrics.totalAccessibleTopics} chủ đề)`}
                      </span>
                    </div>
                  </div>
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#CAE5E0] text-[#223C39]">
                    {isTeacher ? (
                      <Database className="h-5 w-5" aria-hidden="true" />
                    ) : (
                      <TrendingUp className="h-5 w-5" aria-hidden="true" />
                    )}
                  </span>
                </div>

                {!isTeacher ? (
                  <div className="mt-3.5 h-2.5 w-full overflow-hidden rounded-full bg-[#ECEEED]">
                    <div
                      className="h-full rounded-full bg-[#00443E] transition-[width] duration-300"
                      style={{ width: `${metrics.completionRatePct}%` }}
                    />
                  </div>
                ) : null}

                <div className="mt-4 grid grid-cols-2 gap-3 pt-1">
                  {isTeacher ? (
                    <>
                      <div className="flex items-center gap-2 text-xs text-[#3F4947] tabular-nums">
                        <Users className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                        <span>
                          Lớp SV: <strong className="text-[#191C1C]">{classes.length} lớp</strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#3F4947] tabular-nums">
                        <Clock className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                        <span>
                          Bài thử: <strong className="text-[#191C1C]">{metrics.submittedAttemptsCount} bài</strong>
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 text-xs text-[#3F4947] tabular-nums">
                        <Star className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                        <span>
                          Điểm TB:{' '}
                          <strong className="text-[#191C1C]">
                            {metrics.averageScore10 !== null ? metrics.averageScore10 : '—'}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#3F4947] tabular-nums">
                        <Flame className="h-4 w-4 shrink-0 text-[#00443E]" aria-hidden="true" />
                        <span>
                          Chuỗi:{' '}
                          <strong className="text-[#191C1C]">
                            {metrics.studyStreakDays} ngày
                          </strong>
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </section>
            </div>

            {/* Right Column: Enrolled Courses & Isolated Sign Out Action */}
            <div className="min-w-0 space-y-6">
              <section
                aria-labelledby="enrolled-courses-heading"
                className="space-y-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2
                    id="enrolled-courses-heading"
                    className="font-display text-lg font-semibold tracking-tight text-[#191C1C]"
                  >
                    {isTeacher ? 'Lớp học phần phụ trách' : 'Lớp học phần'}
                  </h2>
                  <span className="font-mono text-xs text-[#3F4947] tabular-nums">
                    {courses.length} học phần
                  </span>
                </div>

                {courses.length === 0 ? (
                  <div className="rounded-xl border border-[#BEC9C6]/70 bg-white px-6 py-8 text-center text-sm text-[#3F4947]">
                    Chưa có học phần nào được phân công cho tài khoản của bạn.
                  </div>
                ) : (
                  <div className="space-y-2.5">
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
                          className="group flex items-center justify-between gap-3 rounded-lg border border-[#BEC9C6]/60 bg-white p-4 transition-colors duration-100 hover:bg-[#F2F4F2]"
                        >
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate font-display text-base font-semibold text-[#191C1C] group-hover:text-[#00443E]">
                              {course.title}
                            </h3>
                            <p className="mt-0.5 text-xs text-[#3F4947] tabular-nums">
                              <span className="font-mono">{course.code}</span> · GV: {course.instructorName} · {topicTotal} chủ đề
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
                )}
              </section>

              {/* App Install + Isolated Sign Out */}
              <section
                aria-label="Thiết lập phiên đăng nhập"
                className="flex flex-col gap-3"
              >
                <PWAInstallButton variant="outline" className="w-full !rounded-lg" />
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg border border-[#A30E0E]/40 bg-white px-6 py-2.5 text-[15px] font-semibold text-[#A30E0E] transition-colors duration-100 hover:bg-[#FFDAD6]/40 focus-visible:outline-2 focus-visible:outline-[#A30E0E] disabled:opacity-60"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{signingOut ? 'Đang đăng xuất…' : 'Đăng xuất tài khoản'}</span>
                </button>
              </section>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
