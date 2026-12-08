import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export const ChunkRetryContext = React.createContext<number>(0);

export const CHUNK_RELOAD_STORAGE_KEY = 'tdyquiz_chunk_reload_v1';
export const CHUNK_RELOAD_COOLDOWN_MS = 60_000;

export interface ChunkReloadStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function isAttemptRoutePath(pathname: string): boolean {
  const normalized = (pathname || '').trim().toLowerCase();
  return normalized === '/attempt' || normalized.startsWith('/attempt/');
}

function resolveDefaultSessionStorage(): ChunkReloadStorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function clearSafeChunkReloadMarker(
  storage: ChunkReloadStorageLike | null = resolveDefaultSessionStorage(),
): void {
  if (!storage) return;
  try {
    storage.removeItem(CHUNK_RELOAD_STORAGE_KEY);
  } catch {
    // Ignore storage quota/security errors
  }
}

export function trySafeChunkAutoReload(
  pathname: string,
  storage: ChunkReloadStorageLike | null = resolveDefaultSessionStorage(),
  reloadFn?: () => void,
  nowMs = Date.now(),
): boolean {
  if (isAttemptRoutePath(pathname)) {
    return false;
  }

  const normalizedPath = (pathname || '/').trim() || '/';
  if (storage) {
    try {
      const existing = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
      if (existing) {
        const sepIdx = existing.lastIndexOf('|');
        if (sepIdx > 0) {
          const prevPath = existing.slice(0, sepIdx);
          const prevTs = Number(existing.slice(sepIdx + 1));
          if (
            prevPath === normalizedPath &&
            Number.isFinite(prevTs) &&
            nowMs - prevTs < CHUNK_RELOAD_COOLDOWN_MS
          ) {
            return false;
          }
        }
      }
      storage.setItem(CHUNK_RELOAD_STORAGE_KEY, `${normalizedPath}|${nowMs}`);
    } catch {
      // If storage is unavailable/blocked, avoid blind reload loops
      return false;
    }
  } else {
    return false;
  }

  if (reloadFn) {
    reloadFn();
    return true;
  }

  if (typeof window !== 'undefined' && window.location) {
    window.location.reload();
    return true;
  }

  return false;
}

const CHUNK_LOAD_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'importing a module script failed',
  'error loading dynamically imported module',
  'loading chunk',
  'loading css chunk',
  'unable to preload css',
] as const;

export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const candidate = error as { name?: unknown; message?: unknown };
  if (candidate.name === 'ChunkLoadError') {
    return true;
  }

  if (typeof candidate.message !== 'string') {
    return false;
  }

  const normalizedMessage = candidate.message.toLowerCase();
  return CHUNK_LOAD_ERROR_PATTERNS.some((pattern) =>
    normalizedMessage.includes(pattern),
  );
}

export interface LazyWithRetryOptions {
  retryDelayMs?: number;
}

export async function lazyWithRetry<T>(
  importer: () => Promise<T>,
  options?: LazyWithRetryOptions,
): Promise<T> {
  try {
    return await importer();
  } catch (firstError) {
    if (!isChunkLoadError(firstError)) {
      throw firstError;
    }

    const retryDelayMs = options?.retryDelayMs ?? 150;
    if (retryDelayMs > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, retryDelayMs);
      });
    }

    return importer();
  }
}

type ComponentKeys<TModule extends Record<string, unknown>> = {
  [K in keyof TModule]-?: TModule[K] extends React.ComponentType<never>
    ? K
    : TModule[K] extends React.ComponentType<any>
      ? K
      : never;
}[keyof TModule];

export function lazyNamed<
  TModule extends Record<string, unknown>,
  TKey extends ComponentKeys<TModule>,
>(
  importer: () => Promise<TModule>,
  exportName: TKey,
): React.ComponentType<
  React.ComponentProps<
    Extract<TModule[TKey], React.ComponentType<any>>
  >
> {
  type ExportedComponent = Extract<TModule[TKey], React.ComponentType<any>>;
  type Props = React.ComponentProps<ExportedComponent>;

  let lastFailed = false;
  let createdAtVersion = 0;

  const createLazyComponent = () =>
    React.lazy<ExportedComponent>(async () => {
      try {
        const mod = await lazyWithRetry(importer);
        const exported = mod[exportName] as ExportedComponent | undefined;
        if (!exported) {
          throw new Error(
            `Missing export "${String(exportName)}" in lazy route module.`,
          );
        }
        lastFailed = false;
        clearSafeChunkReloadMarker();
        return { default: exported };
      } catch (err) {
        lastFailed = true;
        throw err;
      }
    });

  let LazyComp = createLazyComponent();

  const LazyNamedRoute: React.FC<Props> = (props) => {
    const retryVersion = React.useContext(ChunkRetryContext);

    // Only replace the React.lazy wrapper after a failed fetch and explicit user retry,
    // keeping identical component identity across normal navigations and renders.
    if (lastFailed && retryVersion !== createdAtVersion) {
      createdAtVersion = retryVersion;
      LazyComp = createLazyComponent();
    }

    return <LazyComp {...(props as any)} />;
  };

  LazyNamedRoute.displayName = `Lazy(${String(exportName)})`;
  return LazyNamedRoute;
}

export function RouteLoadingFallback({
  label = 'Đang tải trang…',
}: {
  label?: string;
}) {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-[#F8FAF8] px-4 text-[#191C1C]"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#ECEEED] border-t-[#00443E]" />
        <p className="mt-3 text-sm font-medium text-[#3F4947]">{label}</p>
      </div>
    </div>
  );
}

interface RouteChunkErrorBoundaryProps {
  resetKey?: string;
  children: React.ReactNode;
}

interface RouteChunkErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  message: string | null;
  retryCount: number;
}

export class RouteChunkErrorBoundary extends React.Component<
  RouteChunkErrorBoundaryProps,
  RouteChunkErrorBoundaryState
> {
  public state: RouteChunkErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
    message: null,
    retryCount: 0,
  };

  public static getDerivedStateFromError(
    error: unknown,
  ): Partial<RouteChunkErrorBoundaryState> {
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Không thể tải nội dung trang theo yêu cầu.';

    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
      message,
    };
  }

  public componentDidUpdate(prevProps: RouteChunkErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({
        hasError: false,
        isChunkError: false,
        message: null,
      });
    }
  }

  public componentDidCatch(error: unknown): void {
    if (isChunkLoadError(error) && typeof window !== 'undefined' && window.location) {
      trySafeChunkAutoReload(window.location.pathname);
    }
  }

  private handleRetry = (): void => {
    this.setState((prev) => ({
      hasError: false,
      isChunkError: false,
      message: null,
      retryCount: prev.retryCount + 1,
    }));
  };

  private handleReload = (): void => {
    if (typeof window !== 'undefined' && window.location) {
      window.location.reload();
    }
  };

  public render(): React.ReactNode {
    if (this.state.hasError) {
      const title = this.state.isChunkError
        ? 'Không thể tải trang'
        : 'Ứng dụng gặp sự cố hiển thị';
      const description = this.state.isChunkError
        ? 'Kết nối mạng bị gián đoạn hoặc hệ thống vừa cập nhật phiên bản mới. Dữ liệu đang lưu tạm trên thiết bị của bạn vẫn được giữ an toàn.'
        : this.state.message || 'Đã xảy ra lỗi hiển thị không mong muốn.';

      return (
        <main className="flex min-h-screen items-center justify-center bg-[#F8FAF8] px-4 text-[#191C1C]">
          <div
            className="w-full max-w-md rounded-lg border border-[#BEC9C6]/80 bg-white p-6 text-center shadow-xs"
            role="alert"
          >
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FFDAD6]/60 text-[#A30E0E]">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-lg font-bold text-[#A30E0E]">{title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#3F4947]">
              {description}
            </p>
            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B5D56]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Thử lại
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-[#BEC9C6] bg-white px-5 py-2.5 text-sm font-semibold text-[#191C1C] transition-colors hover:bg-[#F2F4F2]"
              >
                Tải lại trang
              </button>
            </div>
          </div>
        </main>
      );
    }

    return (
      <ChunkRetryContext.Provider value={this.state.retryCount}>
        {this.props.children}
      </ChunkRetryContext.Provider>
    );
  }
}
