import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  UserCheck,
} from 'lucide-react';
import { ModalDialog } from '../common/ModalDialog';
import type { StudentCodeConflictDetails } from '../../types/domain';
import { formatDateTimeVi } from '../../utils/format';

interface StudentCodeConflictModalProps {
  open: boolean;
  details: StudentCodeConflictDetails | null;
  targetClassLabel: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirmReplace: () => void;
}

function getStatusLabel(status: string | null): string {
  if (status === 'active') return 'Đang hoạt động';
  if (status === 'blocked') return 'Đã khóa';
  if (status === 'pending') return 'Chờ duyệt';
  return 'Chưa kích hoạt';
}

export function StudentCodeConflictModal({
  open,
  details,
  targetClassLabel,
  busy = false,
  error = null,
  onCancel,
  onConfirmReplace,
}: StudentCodeConflictModalProps) {
  if (!details) return null;

  const { existingProfile, incomingRequest } = details;
  const hasHistory = existingProfile.hasLearningHistory;

  return (
    <ModalDialog
      open={open}
      title="Phát hiện trùng Mã sinh viên"
      description={`MSSV ${existingProfile.studentCode} đã được gắn với một hồ sơ khác trong lớp ${existingProfile.studentClassName}. Đối chiếu dữ liệu trước khi quyết định thay thế email.`}
      onClose={onCancel}
      busy={busy}
      maxWidthClass="max-w-2xl"
      headerBadge={
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF3EE] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#602E19]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>MSSV {existingProfile.studentCode}</span>
        </span>
      }
    >
      <div className="min-w-0 space-y-4">
        {/* Risk assessment banner */}
        <div
          role="status"
          data-testid="conflict-risk-banner"
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed ${
            hasHistory
              ? 'border-[#602E19]/35 bg-[#FFF3EE] text-[#602E19]'
              : 'border-[#00443E]/30 bg-[#CAE5E0]/55 text-[#00443E]'
          }`}
        >
          {hasHistory ? (
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <p className="font-bold">
              {hasHistory
                ? 'Hồ sơ cũ đã có lịch sử học tập'
                : 'Hồ sơ cũ chưa có lịch sử làm bài'}
            </p>
            <p className="mt-0.5">
              {hasHistory
                ? 'Dữ liệu điểm và bài đã nộp của email cũ vẫn được bảo toàn nguyên vẹn. Khi xác nhận thay thế, email cũ sẽ bị thu hồi quyền truy cập lớp này và chuyển quyền đăng ký sang email mới.'
                : 'An toàn để thay thế bằng email mới. Hồ sơ lớp và các lớp học phần liên kết sẽ được chuyển sang email mới.'}
            </p>
          </div>
        </div>

        {/* 2-column profile comparison */}
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <section
            aria-label="Hồ sơ cũ trên hệ thống"
            className="min-w-0 rounded-xl border border-[#BEC9C6]/80 bg-[#F8FAF8] p-3.5"
          >
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#3F4947]">
              <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Hồ sơ cũ trên hệ thống</span>
            </h3>
            <dl className="mt-2.5 space-y-1.5 text-xs">
              <div className="min-w-0">
                <dt className="text-[11px] text-[#3F4947]">Email hiện tại</dt>
                <dd className="break-all font-mono font-semibold text-[#191C1C]">
                  {existingProfile.email}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-[#3F4947]">Họ và tên</dt>
                <dd className="truncate font-semibold text-[#191C1C]">
                  {existingProfile.fullName}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div className="min-w-0">
                  <dt className="text-[11px] text-[#3F4947]">Trạng thái lớp</dt>
                  <dd className="truncate font-medium text-[#191C1C]">
                    {getStatusLabel(existingProfile.memberStatus)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] text-[#3F4947]">Tài khoản</dt>
                  <dd className="truncate font-medium text-[#191C1C]">
                    {getStatusLabel(existingProfile.accountStatus)}
                  </dd>
                </div>
              </div>
              <div className="pt-0.5 text-[11px] text-[#3F4947] tabular-nums">
                <p>Tạo hồ sơ: {formatDateTimeVi(existingProfile.memberCreatedAt)}</p>
                <p className="mt-0.5">
                  Đăng nhập gần nhất:{' '}
                  {existingProfile.lastLoginAt
                    ? formatDateTimeVi(existingProfile.lastLoginAt)
                    : 'Chưa từng đăng nhập'}
                </p>
              </div>
            </dl>
          </section>

          <section
            aria-label="Yêu cầu vào lớp mới"
            className="min-w-0 rounded-xl border border-[#00443E]/35 bg-white p-3.5"
          >
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#00443E]">
              <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Yêu cầu vào lớp mới</span>
            </h3>
            <dl className="mt-2.5 space-y-1.5 text-xs">
              <div className="min-w-0">
                <dt className="text-[11px] text-[#3F4947]">Email mới</dt>
                <dd className="break-all font-mono font-semibold text-[#00443E]">
                  {incomingRequest.email}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-[#3F4947]">Họ và tên đăng ký</dt>
                <dd className="truncate font-semibold text-[#191C1C]">
                  {incomingRequest.displayName}
                </dd>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <div className="min-w-0">
                  <dt className="text-[11px] text-[#3F4947]">MSSV</dt>
                  <dd className="truncate font-mono font-bold text-[#191C1C] tabular-nums">
                    {incomingRequest.studentCode}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] text-[#3F4947]">Lớp đích</dt>
                  <dd className="truncate font-mono font-semibold text-[#00443E]">
                    {targetClassLabel}
                  </dd>
                </div>
              </div>
              <div className="pt-0.5 text-[11px] text-[#3F4947] tabular-nums">
                <p>Gửi lúc: {formatDateTimeVi(incomingRequest.createdAt)}</p>
              </div>
            </dl>
          </section>
        </div>

        {/* 3 tabular-nums learning stats tiles */}
        <div className="grid grid-cols-3 gap-2">
          <div className="min-w-0 rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] p-2.5 text-center">
            <p className="text-[11px] font-medium text-[#3F4947]">Lượt ôn tập</p>
            <p className="mt-1 font-mono text-lg font-bold leading-none tabular-nums text-[#191C1C]">
              {existingProfile.practiceAttemptsCount}
            </p>
          </div>
          <div className="min-w-0 rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] p-2.5 text-center">
            <p className="text-[11px] font-medium text-[#3F4947]">Lượt kiểm tra</p>
            <p className="mt-1 font-mono text-lg font-bold leading-none tabular-nums text-[#191C1C]">
              {existingProfile.examAttemptsCount}
            </p>
            {existingProfile.avgExamScorePercent !== null ? (
              <p className="mt-1 font-mono text-[11px] font-semibold tabular-nums text-[#00443E]">
                TB {existingProfile.avgExamScorePercent}%
              </p>
            ) : null}
          </div>
          <div className="min-w-0 rounded-lg border border-[#BEC9C6]/65 bg-[#F8FAF8] p-2.5 text-center">
            <p className="text-[11px] font-medium text-[#3F4947]">Đang làm dở</p>
            <p className="mt-1 font-mono text-lg font-bold leading-none tabular-nums text-[#602E19]">
              {existingProfile.inProgressAttemptsCount}
            </p>
          </div>
        </div>

        {/* Enrolled sections */}
        {existingProfile.enrolledSections.length > 0 ? (
          <div className="rounded-lg border border-[#BEC9C6]/65 bg-white p-3">
            <p className="text-xs font-semibold text-[#191C1C]">
              Lớp học phần đang ghi danh ({existingProfile.enrolledSections.length})
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {existingProfile.enrolledSections.map((sec) => (
                <span
                  key={sec.sectionId}
                  className="inline-flex max-w-full items-center gap-1 rounded-md border border-[#BEC9C6]/75 bg-[#F2F4F2] px-2 py-1 text-[11px] font-medium text-[#191C1C]"
                >
                  <span className="font-mono font-bold text-[#00443E]">
                    {sec.sectionCode}
                  </span>
                  <span className="truncate">{sec.courseTitle}</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {/* Up to 3 recent activities */}
        {existingProfile.recentActivities.length > 0 ? (
          <div className="rounded-lg border border-[#BEC9C6]/65 bg-white p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#191C1C]">
              <Clock className="h-3.5 w-3.5 text-[#00443E]" aria-hidden="true" />
              <span>Hoạt động gần nhất của hồ sơ cũ</span>
            </p>
            <ul className="mt-2 divide-y divide-[#ECEEED]">
              {existingProfile.recentActivities.slice(0, 3).map((act) => (
                <li
                  key={act.attemptId}
                  className="flex min-w-0 items-center justify-between gap-2 py-1.5 text-xs first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[#191C1C]">
                      {act.topicTitle}
                    </p>
                    <p className="text-[11px] text-[#3F4947] tabular-nums">
                      {act.mode === 'exam' ? 'Kiểm tra' : 'Ôn tập'} ·{' '}
                      {formatDateTimeVi(act.submittedAt ?? act.startedAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                      act.status === 'submitted'
                        ? 'bg-[#CAE5E0] text-[#223C39]'
                        : 'bg-[#FFF3EE] text-[#602E19]'
                    }`}
                  >
                    {act.status === 'submitted' && act.scorePercent !== null
                      ? `${act.scorePercent}%`
                      : 'Đang làm'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-[#A30E0E]/30 bg-[#FFDAD6]/50 px-3 py-2 text-xs font-medium text-[#93000A]"
          >
            {error}
          </div>
        ) : null}

        {/* Footer actions */}
        <div className="flex flex-col-reverse gap-2 border-t border-[#ECEEED] pt-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[#BEC9C6] bg-white px-4 text-xs font-semibold text-[#191C1C] transition-colors hover:bg-[#F2F4F2] focus-visible:outline-2 focus-visible:outline-[#00443E] disabled:opacity-50 sm:w-auto"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirmReplace}
            data-testid="confirm-replace-student-code-btn"
            className={`inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 sm:w-auto ${
              hasHistory
                ? 'bg-[#602E19] hover:bg-[#7C442E] focus-visible:outline-[#602E19]'
                : 'bg-[#00443E] hover:bg-[#0B5D56] focus-visible:outline-[#00443E]'
            }`}
          >
            <span>
              {busy ? 'Đang thay thế…' : 'Xác nhận thay thế email mới'}
            </span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
