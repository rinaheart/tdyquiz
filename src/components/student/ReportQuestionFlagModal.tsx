import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle } from 'lucide-react';
import { useAppServices } from '../../app/providers';
import type {
  QuestionFlagReasonCode,
  QuestionFlagRecord,
} from '../../types/domain';
import { ModalDialog } from '../common/ModalDialog';

export const QUESTION_FLAG_REASON_OPTIONS: Array<{
  value: QuestionFlagReasonCode;
  label: string;
}> = [
  { value: 'wrong_answer', label: 'Đáp án đúng có thể chưa chính xác' },
  { value: 'ambiguous_stem', label: 'Câu hỏi chưa rõ nghĩa hoặc gây nhầm lẫn' },
  { value: 'typo_formatting', label: 'Lỗi chính tả hoặc hiển thị công thức' },
  { value: 'outdated_content', label: 'Nội dung chưa cập nhật' },
  { value: 'other', label: 'Lý do khác' },
];

export const QUESTION_FLAG_REASON_LABELS: Record<QuestionFlagReasonCode, string> =
  {
    wrong_answer: 'Đáp án chưa chính xác',
    ambiguous_stem: 'Câu dẫn chưa rõ nghĩa',
    typo_formatting: 'Lỗi chính tả / định dạng',
    outdated_content: 'Nội dung chưa cập nhật',
    other: 'Lý do khác',
  };

export interface ReportQuestionFlagModalProps {
  open: boolean;
  questionId: string | null;
  questionIndex: number;
  onClose: () => void;
  onSubmitted: (flag: QuestionFlagRecord) => void;
}

const MAX_NOTE_LENGTH = 500;

export function ReportQuestionFlagModal({
  open,
  questionId,
  questionIndex,
  onClose,
  onSubmitted,
}: ReportQuestionFlagModalProps) {
  const { dataService } = useAppServices();
  const [reason, setReason] = useState<QuestionFlagReasonCode>('wrong_answer');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('wrong_answer');
      setNote('');
      setError(null);
    }
  }, [open, questionId]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!questionId || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const created = await dataService.createQuestionFlag(questionId, {
        reasonCode: reason,
        note: note.trim() || undefined,
      });
      onSubmitted(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Không thể gửi báo lỗi câu hỏi.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalDialog
      open={open && Boolean(questionId)}
      title={`Báo lỗi Câu ${questionIndex}`}
      description="Phản ánh câu dẫn, phương án hoặc lời giải chưa hợp lý để giảng viên rà soát."
      onClose={onClose}
      busy={submitting}
      maxWidthClass="max-w-md"
      closeLabel="Đóng hộp thoại báo lỗi câu hỏi"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
        data-testid="report-question-flag-form"
      >
        <div>
          <label
            htmlFor="student-flag-reason"
            className="block text-xs font-semibold text-[#191C1C]"
          >
            Lý do báo lỗi *
          </label>
          <select
            id="student-flag-reason"
            value={reason}
            disabled={submitting}
            onChange={(e) =>
              setReason(e.target.value as QuestionFlagReasonCode)
            }
            className="mt-1 min-h-[44px] w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base text-[#191C1C] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:bg-[#F2F4F2] sm:text-sm"
          >
            {QUESTION_FLAG_REASON_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="student-flag-note"
              className="block text-xs font-semibold text-[#191C1C]"
            >
              Ghi chú chi tiết (tùy chọn)
            </label>
            <span className="font-mono text-[11px] tabular-nums text-[#3F4947]">
              {note.length}/{MAX_NOTE_LENGTH}
            </span>
          </div>
          <textarea
            id="student-flag-note"
            rows={3}
            maxLength={MAX_NOTE_LENGTH}
            disabled={submitting}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Mô tả điểm chưa rõ hoặc dẫn chứng giáo trình liên quan..."
            className="mt-1 w-full rounded-lg border border-[#BEC9C6] bg-white px-3 py-2 text-base text-[#191C1C] placeholder:text-[#6F7977] focus:border-[#00443E] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:bg-[#F2F4F2] sm:text-sm"
          />
        </div>

        {error ? (
          <div
            className="flex items-start gap-2 rounded-lg border border-[#A30E0E]/35 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]"
            role="alert"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[#BEC9C6] bg-white px-4 py-2 text-sm font-medium text-[#191C1C] transition-colors hover:bg-[#F8FAF8] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            data-testid="submit-question-flag-btn"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#602E19] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#7C442E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00443E] disabled:opacity-60"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitting ? 'Đang gửi…' : 'Gửi báo lỗi'}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
