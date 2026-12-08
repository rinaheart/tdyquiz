import { useEffect, useState } from 'react';
import { RefreshCcw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';
import { countAllPendingResponses } from '../../utils/autosaveQueue';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState(0);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (isOnline) {
      setRetryFeedback(null);
      return;
    }
    let active = true;
    const refreshCount = () => {
      void countAllPendingResponses().then((count) => {
        if (active) setPendingCount(count);
      });
    };
    refreshCount();
    const interval = window.setInterval(refreshCount, 4000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [isOnline]);

  if (isOnline) {
    return null;
  }

  const handleRetrySync = () => {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      window.dispatchEvent(new Event('online'));
      setRetryFeedback(null);
      return;
    }
    setRetryFeedback('Thiết bị vẫn chưa có kết nối mạng.');
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] left-3 z-40 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#602E19]/40 bg-[#F2F4F2] px-3.5 py-2.5 text-xs font-medium text-[#602E19] shadow-xs sm:right-auto sm:left-4 lg:bottom-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0 text-[#602E19]" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-pretty">
            Đang ngoại tuyến
            {pendingCount > 0 ? (
              <>
                {' · '}
                <strong className="font-mono tabular-nums">{pendingCount}</strong>{' '}
                câu trả lời đang được giữ an toàn cục bộ
              </>
            ) : (
              ' — Dữ liệu làm bài được lưu tạm cục bộ'
            )}
          </p>
          {retryFeedback ? (
            <p className="mt-0.5 text-[11px] text-[#93000A]">{retryFeedback}</p>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        onClick={handleRetrySync}
        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[#BEC9C6] bg-white px-3 py-1 text-xs font-semibold text-[#602E19] transition-colors hover:bg-[#ECEEED]"
      >
        <RefreshCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Thử đồng bộ lại</span>
      </button>
    </div>
  );
}
