import React from 'react';
import { AlertCircle, Inbox } from 'lucide-react';

export function DemoModeBanner(_props?: { compact?: boolean }) {
  return null;
}

export function LoadingState({ label = 'Đang tải dữ liệu…' }: { label?: string }) {
  return (
    <div
      className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-[#BEC9C6]/70 bg-white p-8 text-center"
      role="status"
      aria-live="polite"
    >
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#ECEEED] border-t-[#00443E]" />
      <p className="mt-3.5 text-sm font-medium text-[#3F4947]">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Không thể tải dữ liệu',
  message,
  action,
}: {
  title?: string;
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="rounded-xl border border-[#A30E0E]/30 bg-[#FFDAD6]/45 p-6"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#A30E0E]" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-[#93000A]">{title}</h3>
          <p className="mt-1 text-sm leading-relaxed text-[#93000A]/90">
            {message}
          </p>
          {action ? <div className="mt-4">{action}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#BEC9C6]/70 bg-white px-4 py-8 text-center sm:px-6 sm:py-12">
      <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#BEC9C6]/60 bg-[#F2F4F2] text-[#00443E]">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-[14px] font-semibold leading-snug text-[#191C1C] text-balance sm:text-base">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#3F4947] text-pretty sm:text-sm">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
