import React from 'react';
import { AppProviders } from './app/providers';
import { AppRouter } from './app/router';
import { OfflineIndicator } from './components/common/OfflineIndicator';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string | null;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = { hasError: false, message: null };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra lỗi hiển thị không mong muốn.',
    };
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAF8] px-4 text-[#191C1C]">
          <div className="w-full max-w-md rounded-lg border border-[#BEC9C6]/80 bg-white p-6 text-center shadow-xs">
            <h1 className="text-lg font-bold text-[#A30E0E]">
              Ứng dụng gặp sự cố hiển thị
            </h1>
            <p className="mt-2 text-sm text-[#3F4947]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-md bg-[#00443E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0B5D56]"
            >
              Tải lại trang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProviders>
        <AppRouter />
        <OfflineIndicator />
      </AppProviders>
    </AppErrorBoundary>
  );
}
