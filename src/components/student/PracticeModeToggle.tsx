import { BookOpenCheck, Layers } from 'lucide-react';

interface PracticeModeToggleProps {
  immediateFeedback: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  testIdPrefix?: string;
}

export function PracticeModeToggle({
  immediateFeedback,
  onChange,
  disabled = false,
  testIdPrefix = 'practice-mode',
}: PracticeModeToggleProps) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-[#191C1C]">
        Chế độ chấm đáp án
      </p>
      <div
        className="mt-2 grid w-full grid-cols-2 gap-1 rounded-lg border border-[#BEC9C6]/70 bg-[#F2F4F2] p-1 sm:inline-grid sm:w-auto sm:min-w-[320px]"
        role="group"
        aria-label="Chọn chế độ ôn tập"
      >
        <button
          type="button"
          disabled={disabled}
          aria-pressed={!immediateFeedback}
          data-testid={`${testIdPrefix}-standard`}
          onClick={() => onChange(false)}
          className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:opacity-50 whitespace-nowrap ${
            !immediateFeedback
              ? 'bg-[#00443E] text-white'
              : 'text-[#3F4947] hover:bg-white/80 hover:text-[#191C1C]'
          }`}
        >
          <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Ôn tập tiêu chuẩn</span>
        </button>

        <button
          type="button"
          disabled={disabled}
          aria-pressed={immediateFeedback}
          data-testid={`${testIdPrefix}-immediate`}
          onClick={() => onChange(true)}
          className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:opacity-50 whitespace-nowrap ${
            immediateFeedback
              ? 'bg-[#00443E] text-white'
              : 'text-[#3F4947] hover:bg-white/80 hover:text-[#191C1C]'
          }`}
        >
          <BookOpenCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Học ngay</span>
        </button>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-[#3F4947]">
        {immediateFeedback
          ? 'Xem ngay đáp án đúng và giải thích sau khi chọn. Mỗi câu chỉ chọn 1 lần.'
          : 'Làm trọn bộ câu hỏi và xem đáp án cùng giải thích sau khi nộp bài.'}
      </p>
    </div>
  );
}
