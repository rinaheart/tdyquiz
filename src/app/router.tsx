import React from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { LoadingState } from '../components/common/StateViews';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PendingAccessPage } from '../pages/PendingAccessPage';
import type { UserRole } from '../types/domain';
import {
  RouteChunkErrorBoundary,
  RouteLoadingFallback,
  lazyNamed,
} from './lazyRoute';
import { useAppServices } from './providers';

const StudentDashboardPage = lazyNamed(
  () => import('../pages/student/StudentDashboardPage'),
  'StudentDashboardPage',
);
const CatalogPage = lazyNamed(
  () => import('../pages/student/CatalogPage'),
  'CatalogPage',
);
const TopicPage = lazyNamed(
  () => import('../pages/student/TopicPage'),
  'TopicPage',
);
const AttemptPage = lazyNamed(
  () => import('../pages/student/AttemptPage'),
  'AttemptPage',
);
const ResultPage = lazyNamed(
  () => import('../pages/student/ResultPage'),
  'ResultPage',
);
const HistoryPage = lazyNamed(
  () => import('../pages/student/HistoryPage'),
  'HistoryPage',
);
const AccountPage = lazyNamed(
  () => import('../pages/student/AccountPage'),
  'AccountPage',
);
const WrongQuestionsPage = lazyNamed(
  () => import('../pages/student/WrongQuestionsPage'),
  'WrongQuestionsPage',
);
const BookmarksPage = lazyNamed(
  () => import('../pages/student/BookmarksPage'),
  'BookmarksPage',
);

const OwnerDashboardPage = lazyNamed(
  () => import('../pages/teacher/OwnerDashboardPage'),
  'OwnerDashboardPage',
);
const SectionHubPage = lazyNamed(
  () => import('../pages/teacher/SectionHubPage'),
  'SectionHubPage',
);
const AuditLogPage = lazyNamed(
  () => import('../pages/teacher/AuditLogPage'),
  'AuditLogPage',
);
const TeacherDashboardPage = lazyNamed(
  () => import('../pages/teacher/TeacherDashboardPage'),
  'TeacherDashboardPage',
);
const TeacherAnalyticsPage = lazyNamed(
  () => import('../pages/teacher/TeacherAnalyticsPage'),
  'TeacherAnalyticsPage',
);
const AllowlistPage = lazyNamed(
  () => import('../pages/teacher/AllowlistPage'),
  'AllowlistPage',
);
const AccessRequestsPage = lazyNamed(
  () => import('../pages/teacher/AccessRequestsPage'),
  'AccessRequestsPage',
);
const QuestionBankPage = lazyNamed(
  () => import('../pages/teacher/QuestionBankPage'),
  'QuestionBankPage',
);
const OwnerSetupPage = lazyNamed(
  () => import('../pages/teacher/OwnerSetupPage'),
  'OwnerSetupPage',
);

function getDefaultHomePath(role: UserRole): string {
  if (role === 'owner') return '/owner';
  if (role === 'teacher') return '/teacher';
  return '/student';
}

function UnauthorizedView({ role }: { role: UserRole }) {
  return (
    <main className="flex min-h-screen items-center justify-center overflow-x-clip bg-[#F8FAF8] px-5 text-[#191C1C]">
      <div className="w-full max-w-md rounded-xl border border-[#BEC9C6]/70 bg-white p-8 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-[#FFDAD6] px-3.5 py-1 font-mono text-[13px] font-semibold tabular-nums text-[#93000A]">
            403
          </span>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3F4947]">
            ERR_FORBIDDEN
          </span>
        </div>
        <h1 className="mt-4 font-display text-xl font-bold tracking-tight text-[#191C1C]">
          Không có quyền truy cập khu vực này
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#3F4947]">
          Tài khoản hiện tại không được phân quyền mở trang quản trị này trong
          TdyQuiz.
        </p>
        <div className="mt-6">
          <Link
            to={getDefaultHomePath(role)}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-6 py-2.5 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Quay về bảng điều khiển của bạn</span>
          </Link>
        </div>
      </div>
    </main>
  );
}

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { session, isLoadingAuth } = useAppServices();

  if (isLoadingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAF8] p-6">
        <div className="w-full max-w-md">
          <LoadingState label="Đang kiểm tra phiên đăng nhập…" />
        </div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (session.status === 'owner_bootstrap_required') {
    return <Navigate to="/login" replace />;
  }

  if (session.status !== 'active' || !session.user) {
    return <Navigate to="/pending" replace />;
  }

  if (!allowedRoles.includes(session.user.role)) {
    return <UnauthorizedView role={session.user.role} />;
  }

  return <React.Fragment key={session.user.id}>{children}</React.Fragment>;
}

function RootRedirect() {
  const { session, isLoadingAuth } = useAppServices();
  if (isLoadingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAF8] p-6">
        <div className="w-full max-w-md">
          <LoadingState />
        </div>
      </div>
    );
  }
  if (!session || session.status === 'owner_bootstrap_required') {
    return <Navigate to="/login" replace />;
  }
  if (session.status !== 'active' || !session.user) {
    return <Navigate to="/pending" replace />;
  }
  return (
    <Navigate
      to={getDefaultHomePath(session.user.role)}
      replace
    />
  );
}

function AppRoutes() {
  const location = useLocation();

  return (
    <RouteChunkErrorBoundary resetKey={location.pathname}>
      <React.Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/pending" element={<PendingAccessPage />} />

          {/* Student (and Teacher/Owner previewing catalog/quiz) routes */}
          <Route
            path="/student"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <StudentDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/catalog"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <CatalogPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/practice"
            element={<Navigate to="/catalog?mode=practice" replace />}
          />
          <Route
            path="/exam"
            element={<Navigate to="/catalog?mode=exam" replace />}
          />
          <Route
            path="/topic/:topicId"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <TopicPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/attempt/:attemptId"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <AttemptPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/result/:attemptId"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <ResultPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/history"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <HistoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/wrong-questions"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <WrongQuestionsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bookmarks"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <BookmarksPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/account"
            element={
              <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
                <AccountPage />
              </ProtectedRoute>
            }
          />

          {/* Owner-only routes */}
          <Route
            path="/owner"
            element={
              <ProtectedRoute allowedRoles={['owner']}>
                <OwnerDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/owner/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['owner']}>
                <AuditLogPage />
              </ProtectedRoute>
            }
          />

          {/* Teacher & Owner routes */}
          <Route
            path="/teacher"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'owner']}>
                <TeacherDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/sections/:sectionId"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'owner']}>
                <SectionHubPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/analytics"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'owner']}>
                <TeacherAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/allowlist"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'owner']}>
                <AllowlistPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/requests"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'owner']}>
                <AccessRequestsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/questions"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'owner']}>
                <QuestionBankPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/teacher/setup"
            element={
              <ProtectedRoute allowedRoles={['teacher', 'owner']}>
                <OwnerSetupPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </React.Suspense>
    </RouteChunkErrorBoundary>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
