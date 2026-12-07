import React from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';
import { LoadingState } from '../components/common/StateViews';
import { AccountPage } from '../pages/student/AccountPage';
import { AttemptPage } from '../pages/student/AttemptPage';
import { CatalogPage } from '../pages/student/CatalogPage';
import { HistoryPage } from '../pages/student/HistoryPage';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { PendingAccessPage } from '../pages/PendingAccessPage';
import { ResultPage } from '../pages/student/ResultPage';
import { StudentDashboardPage } from '../pages/student/StudentDashboardPage';
import { TopicPage } from '../pages/student/TopicPage';
import { AccessRequestsPage } from '../pages/teacher/AccessRequestsPage';
import { AllowlistPage } from '../pages/teacher/AllowlistPage';
import { OwnerSetupPage } from '../pages/teacher/OwnerSetupPage';
import { QuestionBankPage } from '../pages/teacher/QuestionBankPage';
import { TeacherDashboardPage } from '../pages/teacher/TeacherDashboardPage';
import type { UserRole } from '../types/domain';
import { useAppServices } from './providers';

function isTeacherOrOwner(role: UserRole): boolean {
  return role === 'teacher' || role === 'owner';
}

function UnauthorizedView({ role }: { role: UserRole }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAF8] px-4 text-[#191C1C]">
      <div className="w-full max-w-md rounded-[28px] border border-[#BEC9C6]/70 bg-white p-8 text-center shadow-xs">
        <p className="font-mono text-xs font-semibold text-[#BA1A1A]">403</p>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-[#191C1C]">
          Không có quyền truy cập khu vực này
        </h1>
        <p className="mt-2 text-sm text-[#3F4947]">
          Tài khoản hiện tại không được phân quyền mở trang quản trị này trong
          TdyQuiz.
        </p>
        <div className="mt-6">
          <Link
            to={isTeacherOrOwner(role) ? '/teacher' : '/student'}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[#00443E] px-6 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
          >
            Quay về bảng điều khiển của bạn
          </Link>
        </div>
      </div>
    </div>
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
          <LoadingState label="Đang kiểm tra phiên đăng nhập..." />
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
      to={isTeacherOrOwner(session.user.role) ? '/teacher' : '/student'}
      replace
    />
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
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
          path="/account"
          element={
            <ProtectedRoute allowedRoles={['student', 'teacher', 'owner']}>
              <AccountPage />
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
    </BrowserRouter>
  );
}
