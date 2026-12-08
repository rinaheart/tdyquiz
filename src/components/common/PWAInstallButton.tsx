import { useState } from 'react';
import { Download, PlusSquare, Share } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { ModalDialog } from './ModalDialog';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact' | 'outline';
  className?: string;
}

export function PWAInstallButton({ variant = 'sidebar', className = '' }: PWAInstallButtonProps) {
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
      ? 'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[#00443E]/20 bg-[#CAE5E0]/70 px-3 py-1.5 text-xs font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#CAE5E0] whitespace-nowrap'
      : variant === 'outline'
        ? 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#BEC9C6]/60 bg-white px-8 py-2 text-[15px] font-semibold text-[#00443E] transition-colors duration-100 ease-out hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] whitespace-nowrap md:min-h-[48px]'
        : 'flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#00443E]/20 bg-[#CAE5E0]/60 px-4 py-2 text-xs font-semibold text-[#00443E] transition-colors duration-100 hover:bg-[#CAE5E0] focus-visible:outline-2 focus-visible:outline-[#00443E] whitespace-nowrap';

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
        className={`${buttonClasses} ${className}`.trim()}
        aria-label={label}
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>

      <ModalDialog
        open={showIOSGuide}
        onClose={() => setShowIOSGuide(false)}
        title="Cài đặt TdyQuiz trên iPhone / iPad"
        description="Thêm ứng dụng vào màn hình chính để mở nhanh ở chế độ toàn màn hình."
        maxWidthClass="max-w-sm"
      >
        <ol className="space-y-3 text-sm text-[#191C1C]">
          <li className="flex items-start gap-2.5">
            <Share
              className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
              aria-hidden="true"
            />
            <span>
              Nhấn nút <strong>Chia sẻ (Share)</strong> trên thanh công cụ trình
              duyệt Safari.
            </span>
          </li>
          <li className="flex items-start gap-2.5">
            <PlusSquare
              className="mt-0.5 h-4 w-4 shrink-0 text-[#00443E]"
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
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-lg bg-[#00443E] px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56] sm:w-auto"
          >
            Đã hiểu
          </button>
        </div>
      </ModalDialog>
    </>
  );
}
