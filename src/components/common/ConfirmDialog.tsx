import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Hủy',
  tone = 'primary',
  busy = false,
  onConfirm,
  onCancel,
  children,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, busy, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#191C1C]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-xl border-t border-[#BEC9C6]/70 bg-white px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xs sm:rounded-xl sm:border sm:p-6">
        <div
          className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#BEC9C6] sm:hidden"
          aria-hidden="true"
        />
        <div className="flex items-start justify-between gap-3">
          <h2
            id="confirm-dialog-title"
            className="text-lg font-bold tracking-tight text-[#191C1C]"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Đóng hộp thoại"
            className="-mr-2 -mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#3F4947] transition-colors duration-100 hover:bg-[#F2F4F2] hover:text-[#191C1C] focus-visible:outline-2 focus-visible:outline-[#00443E]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-sm leading-relaxed text-[#3F4947]">
          {description}
        </p>

        {children ? <div className="mt-4">{children}</div> : null}

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end sm:gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[48px] rounded-lg border border-[#BEC9C6]/80 bg-white px-5 py-2.5 text-sm font-semibold text-[#191C1C] transition-colors duration-100 hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:opacity-50 whitespace-nowrap sm:min-h-[44px]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[48px] rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 whitespace-nowrap sm:min-h-[44px] ${
              tone === 'danger'
                ? 'bg-[#A30E0E] hover:bg-[#93000A] focus-visible:outline-[#A30E0E]'
                : 'bg-[#00443E] hover:bg-[#0B5D56] focus-visible:outline-[#00443E]'
            }`}
          >
            {busy ? 'Đang xử lý...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
