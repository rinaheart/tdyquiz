import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] left-3 z-40 flex items-center gap-2 rounded-xl border border-[#602E19] bg-[#F2F4F2] px-3.5 py-2.5 text-xs font-medium text-[#602E19] shadow-xs sm:right-auto sm:left-4 lg:bottom-4"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-[#602E19]" aria-hidden="true" />
      <span className="min-w-0">Đang ngoại tuyến — Dữ liệu làm bài được lưu tạm cục bộ</span>
    </div>
  );
}
