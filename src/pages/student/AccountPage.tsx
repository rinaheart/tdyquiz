import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  GraduationCap,
  LogOut,
  MessageSquareText,
  PencilLine,
  RefreshCw,
  Send,
  ShieldCheck,
  Star,
  Users,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppServices } from '../../app/providers';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { ErrorState, LoadingState } from '../../components/common/StateViews';
import { TdyUserAvatar } from '../../components/common/TdyQuizLogo';
import { AppShell } from '../../components/layout/AppShell';
import { QUESTION_FLAG_REASON_LABELS } from '../../components/student/ReportQuestionFlagModal';
import { APP_VERSION } from '../../constants/version';
import type {
  AttemptHistoryRow,
  Course,
  DemoClass,
  ProfileChangeRequest,
  QuestionFlagStatus,
  StudentQuestionFlagPageResponse,
  TopicWithStats,
} from '../../types/domain';
import {
  computeAccountLearningSummary,
  getVietnameseAvatarInitial,
} from '../../utils/accountMetrics';
import { formatDateTimeVi } from '../../utils/format';

export function AccountPage() {
  const { user, session, isDemoMode, dataService, syncProfileEmail, signOut } =
    useAppServices();
  const navigate = useNavigate();
  const location = useLocation();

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

  const [profileRequests, setProfileRequests] = useState<
    ProfileChangeRequest[]
  >([]);
  const [reqFullName, setReqFullName] = useState(user?.displayName ?? '');
  const [reqStudentCode, setReqStudentCode] = useState(user?.studentCode ?? '');
  const [reqClassId, setReqClassId] = useState(user?.classIds?.[0] ?? '');
  const [reqReason, setReqReason] = useState('');
  const [submittingProfileReq, setSubmittingProfileReq] = useState(false);
  const [profileReqError, setProfileReqError] = useState<string | null>(null);
  const [profileReqNotice, setProfileReqNotice] = useState<string | null>(null);

  const [myFlagsPage, setMyFlagsPage] =
    useState<StudentQuestionFlagPageResponse | null>(null);
  const [flagStatusFilter, setFlagStatusFilter] = useState<
    QuestionFlagStatus | 'all'
  >('all');
  const [loadingMyFlags, setLoadingMyFlags] = useState(false);
  const [bookmarkedCount, setBookmarkedCount] = useState<number>(0);

  const isTeacher = user?.role === 'teacher' || user?.role === 'owner';
  const isStudent = user?.role === 'student';
  const backPath =
    user?.role === 'owner'
      ? '/owner'
      : user?.role === 'teacher'
        ? '/teacher'
        : '/student';

  useEffect(() => {
    setReqFullName(user?.displayName ?? '');
    setReqStudentCode(user?.studentCode ?? '');
    setReqClassId(user?.classIds?.[0] ?? '');
  }, [user?.displayName, user?.studentCode, user?.classIds]);

  const loadMyFlags = useCallback(
    async (status: QuestionFlagStatus | 'all') => {
      if (!isStudent) return;
      setLoadingMyFlags(true);
      try {
        const res = await dataService.listMyQuestionFlags({
          status,
          page: 1,
          pageSize: 20,
        });
        setMyFlagsPage(res);
      } catch {
        setMyFlagsPage({
          items: [],
          total: 0,
          openCount: 0,
          resolvedCount: 0,
          dismissedCount: 0,
          page: 1,
          pageSize: 20,
        });
      } finally {
        setLoadingMyFlags(false);
      }
    },
    [dataService, isStudent],
  );

  const loadAccountData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [
        courseList,
        topicList,
        attemptRows,
        classList,
        myProfileReqs,
        myFlags,
        myBookmarks,
      ] = await Promise.all([
        dataService.listCatalog(),
        dataService.listTopics(),
        dataService.listMyAttempts(),
        dataService.listClasses().catch(() => [] as DemoClass[]),
        isStudent
          ? dataService
              .listMyProfileChangeRequests()
              .catch(() => [] as ProfileChangeRequest[])
          : Promise.resolve([] as ProfileChangeRequest[]),
        isStudent
          ? dataService
              .listMyQuestionFlags({ status: 'all', page: 1, pageSize: 20 })
              .catch(() => null)
          : Promise.resolve(null),
        isStudent
          ? dataService.listStudentBookmarks().catch(() => null)
          : Promise.resolve(null),
      ]);
      setCourses(courseList);
      setTopics(topicList);
      setAttempts(attemptRows);
      setClasses(classList);
      setProfileRequests(myProfileReqs);
      setMyFlagsPage(myFlags);
      setBookmarkedCount(myBookmarks?.totalCount ?? 0);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Không thể tải thông tin tài khoản.',
      );
    } finally {
      setLoading(false);
    }
  }, [dataService, isStudent]);

  useEffect(() => {
    void loadAccountData();
  }, [loadAccountData]);

  useEffect(() => {
    if (!loading && location.hash === '#question-flags') {
      const el = document.getElementById('question-flags');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [loading, location.hash]);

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

  const latestProfileRequest = profileRequests[0] ?? null;
  const hasPendingProfileRequest = latestProfileRequest?.status === 'pending';

  const handleSubmitProfileChange = async (event: FormEvent) => {
    event.preventDefault();
    if (!isStudent || hasPendingProfileRequest) return;

    setProfileReqError(null);
    setProfileReqNotice(null);

    const trimmedName = reqFullName.trim();
    const trimmedCode = reqStudentCode.trim();
    const trimmedClassId = reqClassId.trim();
    const currentClassId = user?.classIds?.[0] ?? '';

    const changedFullName =
      trimmedName && trimmedName !== (user?.displayName ?? '').trim()
        ? trimmedName
        : null;
    const changedStudentCode =
      trimmedCode && trimmedCode !== (user?.studentCode ?? '').trim()
        ? trimmedCode
        : null;
    const changedClassId =
      trimmedClassId && trimmedClassId !== currentClassId
        ? trimmedClassId
        : null;

    if (!changedFullName && !changedStudentCode && !changedClassId) {
      setProfileReqError(
        'Vui lòng thay đổi ít nhất một thông tin (Họ tên, MSSV hoặc Lớp sinh hoạt) trước khi gửi.',
      );
      return;
    }

    try {
      setSubmittingProfileReq(true);
      const created = await dataService.createProfileChangeRequest({
        requestedFullName: changedFullName,
        requestedStudentCode: changedStudentCode,
        requestedClassId: changedClassId,
        reason: reqReason.trim(),
      });
      setProfileRequests((prev) => [created, ...prev]);
      setReqReason('');
      setProfileReqNotice(
        'Đã gửi yêu cầu cập nhật thông tin. Giảng viên phụ trách hoặc quản trị viên sẽ xem xét duyệt.',
      );
    } catch (err) {
      setProfileReqError(
        err instanceof Error
          ? err.message
          : 'Không thể gửi yêu cầu cập nhật thông tin.',
      );
    } finally {
      setSubmittingProfileReq(false);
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

              {isStudent ? (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Link
                    to="/bookmarks"
                    data-testid="account-bookmarks-link"
                    className="group flex min-h-[48px] min-w-0 items-center justify-between gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0]/40 px-3 py-2 transition-colors hover:border-[#00443E]/50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Bookmark
                        className="h-4 w-4 shrink-0 text-[#00443E]"
                        aria-hidden="true"
                      />
                      <span className="truncate text-xs font-semibold text-[#00443E]">
                        Câu hỏi đã lưu
                        {bookmarkedCount > 0 ? ` (${bookmarkedCount})` : ''}
                      </span>
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[#00443E]"
                      aria-hidden="true"
                    />
                  </Link>
                  <Link
                    to="/wrong-questions"
                    className="group flex min-h-[48px] min-w-0 items-center justify-between gap-2 rounded-lg border border-[#602E19]/25 bg-[#FFF3EE] px-3 py-2 transition-colors hover:border-[#602E19]/50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-[#602E19]"
                        aria-hidden="true"
                      />
                      <span className="truncate text-xs font-semibold text-[#602E19]">
                        Ôn câu hay sai
                      </span>
                    </span>
                    <ChevronRight
                      className="h-4 w-4 shrink-0 text-[#602E19]"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              ) : null}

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

            {/* Primary Card 3 (Student Only): Báo lỗi câu hỏi đã gửi */}
            {isStudent ? (
              <section
                id="question-flags"
                aria-labelledby="question-flags-heading"
                data-testid="student-question-flags-section"
                className="min-w-0 scroll-mt-16 rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5 lg:col-span-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEED] pb-3">
                  <div className="min-w-0">
                    <h2
                      id="question-flags-heading"
                      className="flex items-center gap-1.5 font-display text-base font-bold tracking-tight text-[#191C1C]"
                    >
                      <MessageSquareText
                        className="h-4 w-4 shrink-0 text-[#00443E]"
                        aria-hidden="true"
                      />
                      <span>Báo lỗi câu hỏi đã gửi</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-[#3F4947]">
                      Theo dõi trạng thái xử lý và phản hồi từ giảng viên cho các
                      câu hỏi bạn đã báo lỗi.
                    </p>
                  </div>

                  {myFlagsPage ? (
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-[#3F4947]">
                      <span className="font-mono text-[#191C1C]">
                        {myFlagsPage.openCount +
                          myFlagsPage.resolvedCount +
                          myFlagsPage.dismissedCount}
                      </span>{' '}
                      báo lỗi
                    </span>
                  ) : null}
                </div>

                {/* Status Filter Tabs */}
                <div
                  className="mt-3 grid w-full grid-cols-2 gap-1 rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] p-1 sm:inline-flex sm:w-auto"
                  role="tablist"
                  aria-label="Lọc báo lỗi câu hỏi theo trạng thái"
                >
                  {(
                    [
                      [
                        'all',
                        `Tất cả (${
                          (myFlagsPage?.openCount ?? 0) +
                          (myFlagsPage?.resolvedCount ?? 0) +
                          (myFlagsPage?.dismissedCount ?? 0)
                        })`,
                      ],
                      ['open', `Chờ xử lý (${myFlagsPage?.openCount ?? 0})`],
                      [
                        'resolved',
                        `Đã xử lý (${myFlagsPage?.resolvedCount ?? 0})`,
                      ],
                      [
                        'dismissed',
                        `Đã đóng (${myFlagsPage?.dismissedCount ?? 0})`,
                      ],
                    ] as const
                  ).map(([statusKey, label]) => (
                    <button
                      key={statusKey}
                      type="button"
                      role="tab"
                      aria-selected={flagStatusFilter === statusKey}
                      data-testid={`my-flags-tab-${statusKey}`}
                      onClick={() => {
                        setFlagStatusFilter(statusKey);
                        void loadMyFlags(statusKey);
                      }}
                      className={`min-h-[44px] rounded-md px-3 text-xs font-semibold tabular-nums transition-colors whitespace-nowrap ${
                        flagStatusFilter === statusKey
                          ? 'bg-[#00443E] text-white'
                          : 'text-[#3F4947] hover:bg-white/70 hover:text-[#191C1C]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="mt-3.5">
                  {loadingMyFlags ? (
                    <p className="py-4 text-center text-xs text-[#3F4947]">
                      Đang tải danh sách báo lỗi…
                    </p>
                  ) : !myFlagsPage || myFlagsPage.items.length === 0 ? (
                    <div className="rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] px-4 py-5 text-center text-xs text-[#3F4947]">
                      {flagStatusFilter === 'all'
                        ? 'Bạn chưa gửi báo lỗi câu hỏi nào. Khi ôn tập hoặc xem kết quả, bạn có thể báo lỗi nếu phát hiện câu hỏi chưa rõ.'
                        : 'Không có báo lỗi nào ở trạng thái này.'}
                    </div>
                  ) : (
                    <div
                      className="space-y-2.5"
                      data-testid="student-question-flags-list"
                    >
                      {myFlagsPage.items.map((flag) => (
                        <article
                          key={flag.id}
                          data-testid={`student-flag-card-${flag.id}`}
                          className="rounded-xl border border-[#BEC9C6]/70 bg-[#F8FAF8] p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
                              {flag.courseCode ? (
                                <span className="rounded bg-[#CAE5E0]/75 px-2 py-0.5 font-mono text-[11px] font-bold text-[#223C39]">
                                  {flag.courseCode}
                                </span>
                              ) : null}
                              {flag.lessonCode ? (
                                <span className="font-mono text-[11px] font-semibold text-[#00443E]">
                                  {flag.lessonCode}
                                </span>
                              ) : null}
                              {flag.questionExternalCode ? (
                                <span className="font-mono text-[11px] text-[#3F4947]">
                                  #{flag.questionExternalCode}
                                </span>
                              ) : null}
                              {flag.topicTitle ? (
                                <span className="truncate text-[#3F4947]">
                                  {flag.topicTitle}
                                </span>
                              ) : null}
                            </div>

                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                                flag.status === 'resolved'
                                  ? 'bg-[#CAE5E0] text-[#223C39]'
                                  : flag.status === 'dismissed'
                                    ? 'bg-[#ECEEED] text-[#3F4947]'
                                    : 'bg-[#FFF3EE] text-[#602E19]'
                              }`}
                            >
                              {flag.status === 'resolved'
                                ? 'Đã xử lý'
                                : flag.status === 'dismissed'
                                  ? 'Đã đóng'
                                  : 'Chờ xử lý'}
                            </span>
                          </div>

                          {flag.questionStemPreview ? (
                            <p className="mt-2 line-clamp-2 text-sm font-medium leading-relaxed text-[#191C1C]">
                              {flag.questionStemPreview}
                            </p>
                          ) : null}

                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#3F4947]">
                            <span className="font-semibold text-[#602E19]">
                              {QUESTION_FLAG_REASON_LABELS[flag.reasonCode] ??
                                flag.reasonCode}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              Gửi lúc {formatDateTimeVi(flag.createdAt)}
                            </span>
                          </div>

                          {flag.note ? (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#3F4947]">
                              Ghi chú của bạn: {flag.note}
                            </p>
                          ) : null}

                          {flag.status !== 'open' ? (
                            <div
                              data-testid={`student-flag-resolution-${flag.id}`}
                              className="mt-2.5 rounded-lg border border-[#00443E]/20 bg-white px-3 py-2.5 text-xs"
                            >
                              <p className="font-semibold text-[#00443E]">
                                Phản hồi từ giảng viên
                                {flag.resolvedByName
                                  ? ` (${flag.resolvedByName})`
                                  : flag.resolvedByEmail
                                    ? ` (${flag.resolvedByEmail})`
                                    : ''}
                              </p>
                              <p className="mt-1 leading-relaxed text-[#191C1C]">
                                {flag.resolutionNote
                                  ? flag.resolutionNote
                                  : flag.status === 'resolved'
                                    ? 'Giảng viên đã kiểm tra và hoàn tất cập nhật câu hỏi.'
                                    : 'Giảng viên đã kiểm tra và đóng báo lỗi này.'}
                              </p>
                              {flag.resolvedAt ? (
                                <p className="mt-1 font-mono text-[11px] tabular-nums text-[#3F4947]">
                                  Cập nhật: {formatDateTimeVi(flag.resolvedAt)}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            ) : null}

            {/* Primary Card 4 (Student Only): Yêu cầu cập nhật thông tin cá nhân */}
            {isStudent ? (
              <section
                aria-labelledby="profile-change-heading"
                data-testid="student-profile-change-section"
                className="min-w-0 rounded-xl border border-[#BEC9C6]/75 bg-white p-4 sm:p-5 lg:col-span-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEEED] pb-3">
                  <div className="min-w-0">
                    <h2
                      id="profile-change-heading"
                      className="flex items-center gap-1.5 font-display text-base font-bold tracking-tight text-[#191C1C]"
                    >
                      <PencilLine
                        className="h-4 w-4 shrink-0 text-[#00443E]"
                        aria-hidden="true"
                      />
                      <span>Yêu cầu cập nhật thông tin cá nhân</span>
                    </h2>
                    <p className="mt-0.5 text-xs text-[#3F4947]">
                      Nếu sai họ tên, MSSV hoặc lớp sinh hoạt, gửi yêu cầu để
                      giảng viên kiểm duyệt và đồng bộ lại hồ sơ.
                    </p>
                  </div>
                  {latestProfileRequest ? (
                    <span
                      data-testid="profile-change-status-badge"
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                        latestProfileRequest.status === 'approved'
                          ? 'bg-[#CAE5E0] text-[#00443E]'
                          : latestProfileRequest.status === 'rejected'
                            ? 'bg-[#FFDAD6] text-[#93000A]'
                            : 'bg-[#FFF3EE] text-[#602E19]'
                      }`}
                    >
                      {latestProfileRequest.status === 'pending'
                        ? 'Đang chờ duyệt'
                        : latestProfileRequest.status === 'approved'
                          ? 'Đã duyệt'
                          : 'Bị từ chối'}
                    </span>
                  ) : null}
                </div>

                {latestProfileRequest ? (
                  <div
                    role="status"
                    className={`mt-3.5 rounded-lg border p-3 text-xs leading-relaxed ${
                      latestProfileRequest.status === 'approved'
                        ? 'border-[#00443E]/25 bg-[#CAE5E0]/45 text-[#00443E]'
                        : latestProfileRequest.status === 'rejected'
                          ? 'border-[#A30E0E]/25 bg-[#FFDAD6]/45 text-[#93000A]'
                          : 'border-[#602E19]/30 bg-[#FFF3EE] text-[#602E19]'
                    }`}
                  >
                    <p className="font-semibold">
                      {latestProfileRequest.status === 'pending'
                        ? 'Bạn đang có một yêu cầu chỉnh sửa chờ giảng viên duyệt.'
                        : latestProfileRequest.status === 'approved'
                          ? 'Yêu cầu chỉnh sửa gần nhất đã được phê duyệt.'
                          : 'Yêu cầu chỉnh sửa gần nhất đã bị từ chối.'}
                    </p>
                    <p className="mt-1 tabular-nums">
                      Gửi lúc {formatDateTimeVi(latestProfileRequest.createdAt)}
                      {latestProfileRequest.requestedFullName
                        ? ` · Họ tên mới: ${latestProfileRequest.requestedFullName}`
                        : ''}
                      {latestProfileRequest.requestedStudentCode
                        ? ` · MSSV mới: ${latestProfileRequest.requestedStudentCode}`
                        : ''}
                      {latestProfileRequest.requestedClassCode
                        ? ` · Lớp mới: ${latestProfileRequest.requestedClassCode}`
                        : ''}
                    </p>
                    {latestProfileRequest.reviewNote ? (
                      <p className="mt-1 font-medium">
                        Phản hồi từ giảng viên: {latestProfileRequest.reviewNote}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {profileReqNotice ? (
                  <div
                    role="status"
                    className="mt-3 flex items-center gap-2 rounded-lg border border-[#00443E]/25 bg-[#CAE5E0]/55 px-3 py-2 text-xs font-medium text-[#00443E]"
                  >
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{profileReqNotice}</span>
                  </div>
                ) : null}

                {profileReqError ? (
                  <div
                    role="alert"
                    className="mt-3 rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/45 px-3 py-2 text-xs font-medium text-[#93000A]"
                  >
                    {profileReqError}
                  </div>
                ) : null}

                <form
                  onSubmit={(e) => void handleSubmitProfileChange(e)}
                  className="mt-4 space-y-3"
                >
                  <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="min-w-0">
                      <label
                        htmlFor="pcr-full-name"
                        className="mb-1 block text-xs font-semibold text-[#191C1C]"
                      >
                        Họ và tên
                      </label>
                      <input
                        id="pcr-full-name"
                        type="text"
                        maxLength={120}
                        disabled={hasPendingProfileRequest || submittingProfileReq}
                        value={reqFullName}
                        onChange={(e) => setReqFullName(e.target.value)}
                        placeholder="Nhập họ tên đúng"
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] placeholder:text-[#6F7977] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:bg-[#F2F4F2] disabled:text-[#3F4947] sm:text-sm"
                      />
                    </div>

                    <div className="min-w-0">
                      <label
                        htmlFor="pcr-student-code"
                        className="mb-1 block text-xs font-semibold text-[#191C1C]"
                      >
                        Mã sinh viên
                      </label>
                      <input
                        id="pcr-student-code"
                        type="text"
                        maxLength={40}
                        disabled={hasPendingProfileRequest || submittingProfileReq}
                        value={reqStudentCode}
                        onChange={(e) => setReqStudentCode(e.target.value)}
                        placeholder="Ví dụ: SV2025001"
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 font-mono text-base text-[#191C1C] placeholder:font-sans placeholder:text-[#6F7977] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:bg-[#F2F4F2] disabled:text-[#3F4947] sm:text-sm"
                      />
                    </div>

                    <div className="min-w-0">
                      <label
                        htmlFor="pcr-class-id"
                        className="mb-1 block text-xs font-semibold text-[#191C1C]"
                      >
                        Lớp sinh hoạt (tùy chọn)
                      </label>
                      <select
                        id="pcr-class-id"
                        disabled={
                          hasPendingProfileRequest ||
                          submittingProfileReq ||
                          classes.length === 0
                        }
                        value={reqClassId}
                        onChange={(e) => setReqClassId(e.target.value)}
                        className="min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:bg-[#F2F4F2] disabled:text-[#3F4947] sm:text-sm"
                      >
                        <option value="">Giữ nguyên lớp hiện tại</option>
                        {classes.map((cls) => (
                          <option key={cls.id} value={cls.id}>
                            {cls.code} · {cls.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label
                        htmlFor="pcr-reason"
                        className="text-xs font-semibold text-[#191C1C]"
                      >
                        Lý do chỉnh sửa
                      </label>
                      <span className="font-mono text-[11px] text-[#3F4947] tabular-nums">
                        {reqReason.length}/300
                      </span>
                    </div>
                    <textarea
                      id="pcr-reason"
                      rows={2}
                      maxLength={300}
                      disabled={hasPendingProfileRequest || submittingProfileReq}
                      value={reqReason}
                      onChange={(e) => setReqReason(e.target.value)}
                      placeholder="Mô tả ngắn gọn lý do cần điều chỉnh thông tin (tối đa 300 ký tự)..."
                      className="w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base text-[#191C1C] placeholder:text-[#6F7977] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:bg-[#F2F4F2] disabled:text-[#3F4947] sm:text-sm"
                    />
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[11px] text-[#3F4947]">
                      {hasPendingProfileRequest
                        ? 'Bạn có thể gửi yêu cầu mới sau khi yêu cầu hiện tại được xử lý.'
                        : 'Chỉ những trường có nội dung khác với hồ sơ hiện tại mới được gửi đi.'}
                    </p>
                    <button
                      type="submit"
                      disabled={hasPendingProfileRequest || submittingProfileReq}
                      data-testid="submit-profile-change-btn"
                      className="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#00443E] px-5 text-xs font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                    >
                      <Send className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {submittingProfileReq
                          ? 'Đang gửi…'
                          : hasPendingProfileRequest
                            ? 'Đang chờ duyệt'
                            : 'Gửi yêu cầu cập nhật'}
                      </span>
                    </button>
                  </div>
                </form>
              </section>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
