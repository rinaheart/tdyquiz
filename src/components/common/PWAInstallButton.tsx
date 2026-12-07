import { useState } from 'react';
import { Download, PlusSquare, Share } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { ModalDialog } from './ModalDialog';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact' | 'outline';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const label =
    variant === 'compact'
      ? 'Cài app'
      : variant === 'outline'
        ? isInstallable
          ? 'Cài đặt ứng dụng (PWA)'
          : 'Cài trên iPhone/iPad'
        : isInstallable
          ? 'Cài đặt ứng dụng'
          : 'Cài trên iPhone/iPad';

  const buttonClasses =
    variant === 'compact'
      ? 'inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-[#C6E4DC] bg-[#EBF5F3] px-2.5 py-2 text-xs font-medium text-[#0B5D56] transition-colors hover:bg-[#DCEFE9] whitespace-nowrap sm:gap-1.5 sm:px-3'
      : variant === 'outline'
        ? 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#DFE8E5] bg-white px-4 py-2 text-[13px] font-medium text-[#0D625A] transition-colors hover:border-[#C5D8D2] hover:bg-[#F4F7F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0D625A] whitespace-nowrap'
        : 'flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#C6E4DC] bg-[#EBF5F3] px-3 py-2 text-xs font-medium text-[#0B5D56] transition-colors hover:bg-[#DCEFE9] focus-visible:outline-2 focus-visible:outline-[#0B5D56] whitespace-nowrap';

  const handleClick = () => {
    if (isInstallable) {
      void install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={buttonClasses}
        aria-label={label}
      >
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>

      <ModalDialog
        open={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        title="Cài đặt TdyQuiz trên iPhone / iPad"
        description="Thêm ứng dụng vào màn hình chính để mở nhanh ở chế độ toàn màn hình."
        maxWidthClass="max-w-sm"
      >
        <ol className="space-y-3 text-sm text-[#172422]">
          <li className="flex items-start gap-2.5">
            <Share
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0B5D56]"
              aria-hidden="true"
            />
            <span>
              Nhấn nút <strong>Chia sẻ (Share)</strong> trên thanh công cụ trình
              duyệt Safari.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <PlusSquare
              className="mt-0.5 h-4 w-4 shrink-0 text-[#0B5D56]"
              aria-hidden="true"
            />
            <span>
              Cuộn xuống và chọn <strong>Thêm vào Màn hình chính (Add to Home Screen)</strong>.
            </span>
          </li>
        </ol>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => setShowIOSGuide(false)}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#0B5D56] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#084741] sm:w-auto sm:text-xs"
          >
            Đã hiểu
          </button>
        </div>
      </ModalDialog>
    </>
  );
}
