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
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAF8] px-4 text-[#191C1C]">
      <div className="w-full max-w-md rounded-[28px] border border-[#BEC9C6]/70 bg-white p-8 text-center shadow-xs">
        <p className="font-mono text-sm font-semibold text-[#00443E]">404</p>
        <h1 className="mt-2 text-xl font-bold tracking-tight text-[#191C1C]">
          Không tìm thấy trang yêu cầu
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#3F4947]">
          Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi trong hệ thống
          TdyQuiz.
        </p>
        <div className="mt-6">
          <Link
            to={homePath}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[#00443E] px-6 py-2.5 text-sm font-semibold text-white transition-colors duration-100 hover:bg-[#0B5D56]"
          >
            Quay về trang chính
          </Link>
        </div>
      </div>
    </div>
  );
}
