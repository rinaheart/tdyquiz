import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  ChevronRight,
  Flame,
  LogOut,
  ShieldCheck,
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
            className="inline-flex min-h-[42px] items-center gap-2 text-sm font-semibold text-[#3F4947] transition-colors duration-100 hover:text-[#00443E]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Quay lại trang tổng quan
          </Link>
        </div>

        <div className="hidden lg:block">
          <h1 className="text-[32px] font-bold leading-tight tracking-[-0.02em] text-[#191C1C]">
            Tài khoản cá nhân
          </h1>
          <p className="mt-1 text-sm text-[#3F4947]">
            Hồ sơ học viên, tiến độ ôn tập tổng hợp và danh sách lớp học phần đang tham gia.
          </p>
        </div>

        {loading ? (
          <LoadingState label="Đang tải hồ sơ tài khoản..." />
        ) : error ? (
          <ErrorState message={error} />
        ) : (
          <div className="grid min-w-0 gap-6 lg:grid-cols-12">
            {/* Left / Primary Profile & Progress Column */}
            <div className="min-w-0 space-y-6 lg:col-span-5">
              {/* Profile Identity Card (Stitch 05_Tài khoản) */}
              <section
                aria-label="Thông tin tài khoản"
                className="rounded-lg border border-[#BEC9C6]/80 bg-white p-6 text-center shadow-xs"
              >
                <div className="relative mx-auto flex h-18 w-18 items-center justify-center rounded-lg bg-[#00443E] text-2xl font-bold text-white shadow-xs">
                  <span aria-hidden="true">{avatarInitial}</span>
                  <span
                    className="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-md border-2 border-white bg-[#CAE5E0] text-[#00443E]"
                    title="Tài khoản đã xác thực"
                  >
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>

                <h2 className="mt-4 text-xl font-bold tracking-tight text-[#191C1C]">
                  {user?.displayName ?? 'Tài khoản TdyQuiz'}
                </h2>
                <p className="mt-1 break-all font-mono text-xs text-[#3F4947]">
                  {user?.email}
                </p>
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#00443E]">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {roleLabel}
                    {isDemoMode ? ' · Demo Mode' : ' · Google Workspace'}
                  </span>
                </p>

                {/* Metadata 2-col strip */}
                <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-[#ECEEED] pt-5 text-left">
                  <div className="rounded-md border border-[#BEC9C6]/60 bg-[#F8FAF8] p-3.5">
                    <dt className="text-[11px] font-medium text-[#3F4947]">
                      Mã sinh viên
                    </dt>
                    <dd
                      className={`mt-1 text-sm font-bold text-[#191C1C] ${
                        user?.studentCode ? 'font-mono' : ''
                      }`}
                    >
                      {user?.studentCode || 'Chưa cập nhật'}
                    </dd>
                  </div>
                  <div className="rounded-md border border-[#BEC9C6]/60 bg-[#F8FAF8] p-3.5">
                    <dt className="text-[11px] font-medium text-[#3F4947]">
                      Lớp sinh hoạt
                    </dt>
                    <dd className="mt-1">
                      {primaryClass ? (
                        <>
                          <span className="block font-mono text-sm font-bold text-[#191C1C]">
                            {primaryClass.code}
                          </span>
                          {primaryClass.name ? (
                            <span className="mt-0.5 block text-[11px] font-medium leading-snug text-[#3F4947]">
                              {primaryClass.name}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-sm font-bold text-[#191C1C]">
                          Chưa gán lớp
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Learning Metrics Highlight Card */}
              <section
                aria-labelledby="account-progress-heading"
                className="rounded-lg border border-[#BEC9C6]/80 bg-white p-6 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p
                      id="account-progress-heading"
                      className="text-xs font-semibold uppercase tracking-[0.06em] text-[#00443E]"
                    >
                      Tiến độ ôn tập
                    </p>
                    <p className="mt-1 text-sm text-[#3F4947] tabular-nums">
                      Đã luyện tập {metrics.studiedTopicsCount}/
                      {metrics.totalAccessibleTopics} chủ đề
                    </p>
                  </div>
                  <span className="font-mono text-2xl font-bold tabular-nums text-[#00443E]">
                    {metrics.completionRatePct}%
                  </span>
                </div>

                <div className="mt-3.5 h-2.5 w-full overflow-hidden rounded-sm bg-[#ECEEED]">
                  <div
                    className="h-full rounded-sm bg-[#00443E] transition-all duration-300"
                    style={{ width: `${metrics.completionRatePct}%` }}
                  />
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3">
                  <div className="rounded-md border border-[#BEC9C6]/60 bg-[#F8FAF8] p-4">
                    <p className="text-xs font-medium text-[#3F4947]">
                      Điểm trung bình
                    </p>
                    <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#191C1C]">
                      {metrics.averageScore10 !== null
                        ? `${metrics.averageScore10}/10`
                        : '—'}
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-[#3F4947]">
                      {metrics.averageScorePct !== null
                        ? `${metrics.averageScorePct}% · ${metrics.submittedAttemptsCount} bài nộp`
                        : 'Chưa có bài nộp'}
                    </p>
                  </div>

                  <div className="rounded-md border border-[#BEC9C6]/60 bg-[#F8FAF8] p-4">
                    <p className="flex items-center gap-1 text-xs font-medium text-[#3F4947]">
                      <Flame
                        className="h-3.5 w-3.5 text-[#00443E]"
                        aria-hidden="true"
                      />
                      <span>Chuỗi học tập</span>
                    </p>
                    <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-[#191C1C]">
                      {metrics.studyStreakDays}{' '}
                      <span className="font-sans text-xs font-semibold text-[#3F4947]">
                        ngày
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] tabular-nums text-[#3F4947]">
                      {metrics.totalCorrectAnswers}/{metrics.totalQuestionsAnswered} câu đúng
                    </p>
                  </div>
                </div>
              </section>
            </div>

            {/* Right / Courses & Session Controls Column */}
            <div className="min-w-0 space-y-6 lg:col-span-7">
              {/* Enrolled Courses / Classes Section */}
              <section
                aria-labelledby="enrolled-courses-heading"
                className="rounded-lg border border-[#BEC9C6]/80 bg-white p-6 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#ECEEED] pb-4">
                  <div>
                    <h2
                      id="enrolled-courses-heading"
                      className="text-lg font-bold tracking-tight text-[#191C1C]"
                    >
                      Lớp học phần đang tham gia
                    </h2>
                    <p className="mt-0.5 text-xs text-[#3F4947]">
                      {courses.length} học phần được phân quyền cho tài khoản này
                    </p>
                  </div>
                  <Link
                    to="/catalog?mode=practice"
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-0.5 text-xs font-semibold text-[#00443E] hover:underline whitespace-nowrap"
                  >
                    <span>Mở danh mục</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {courses.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[#3F4947]">
                    Chưa có học phần nào được phân công cho lớp của bạn.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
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
                          className="group flex items-center justify-between gap-3 rounded-md border border-[#BEC9C6]/70 bg-[#F8FAF8] p-4 transition-colors duration-100 hover:border-[#00443E]/45 hover:bg-white"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <div
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-[#CAE5E0]/70 text-[#00443E]"
                              aria-hidden="true"
                            >
                              <BookOpen className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-semibold text-[#00443E]">
                                {course.code}
                              </p>
                              <p className="mt-0.5 break-words text-sm font-bold text-[#191C1C] group-hover:text-[#00443E]">
                                {course.title}
                              </p>
                              <p className="mt-1 text-xs text-[#3F4947] tabular-nums">
                                GV: {course.instructorName} · {topicTotal} chủ đề
                              </p>
                            </div>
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

              {/* App & Session Controls */}
              <section
                aria-label="Thiết lập phiên đăng nhập"
                className="rounded-lg border border-[#BEC9C6]/80 bg-white p-6 shadow-xs"
              >
                <h2 className="text-base font-bold tracking-tight text-[#191C1C]">
                  Ứng dụng &amp; Phiên đăng nhập
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#3F4947]">
                  Tiến độ làm bài của bạn luôn được lưu tự động trước khi đăng xuất.
                </p>

                <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                  <PWAInstallButton variant="outline" />
                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={() => void handleSignOut()}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md border border-[#BA1A1A]/45 bg-white px-5 py-2 text-sm font-semibold text-[#BA1A1A] transition-colors duration-100 hover:bg-[#FFDAD6]/40 focus-visible:outline-2 focus-visible:outline-[#BA1A1A] disabled:opacity-60 sm:w-auto"
                  >
                    <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{signingOut ? 'Đang đăng xuất...' : 'Đăng xuất'}</span>
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
