import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppServices } from '../app/providers';

export function NotFoundPage() {
  const { session } = useAppServices();

  const homePath =
    session?.status === 'active' && session.user
      ? session.user.role === 'teacher' || session.user.role === 'owner'
        ? '/teacher'
        : '/student'
      : '/login';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAF8] px-5 text-[#191C1C]">
      <div className="w-full max-w-md rounded-xl border border-[#BEC9C6]/70 bg-white p-8 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-[#CAE5E0] px-3.5 py-1 font-mono text-[13px] font-semibold tabular-nums text-[#223C39]">
            404
          </span>
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#3F4947]">
            NOT_FOUND
          </span>
        </div>
        <h1 className="mt-4 font-display text-xl font-bold tracking-tight text-[#191C1C]">
          Không tìm thấy trang yêu cầu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#3F4947]">
          Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi trong hệ thống
          TdyQuiz.
        </p>
        <div className="mt-6">
          <Link
            to={homePath}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#00443E] px-6 py-2.5 text-[15px] font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Quay về trang chính</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
