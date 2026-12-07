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
      className="fixed right-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] left-3 z-40 flex items-center gap-2 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3 py-2 text-xs font-medium text-[#92400E] shadow-md sm:right-auto sm:left-4 lg:bottom-4"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#B45309]" aria-hidden="true" />
      <span className="min-w-0">Đang ngoại tuyến — Dữ liệu làm bài được lưu tạm cục bộ</span>
    </div>
  );
}
