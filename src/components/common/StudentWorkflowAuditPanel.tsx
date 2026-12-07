import { useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  GitBranch,
  KeyRound,
  Layers,
  Lock,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserPlus,
} from 'lucide-react';

interface StudentWorkflowAuditPanelProps {
  defaultExpanded?: boolean;
  compact?: boolean;
  onNavigateTab?: (
    tab:
      | 'student-classes'
      | 'courses-lessons'
      | 'sections'
      | 'classes'
      | 'curriculum'
      | 'teachers',
  ) => void;
}

export function StudentWorkflowAuditPanel({
  defaultExpanded = true,
  compact = false,
  onNavigateTab,
}: StudentWorkflowAuditPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <section
      aria-label="Sơ đồ Workflow Sinh viên và Báo cáo Audit Tối ưu Hệ thống"
      className="rounded-[24px] border border-[#0B5D56]/25 bg-white/90 p-5 shadow-xs backdrop-blur-md sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-2 rounded-lg bg-[#EBF5F3] px-2.5 py-1 text-xs font-semibold text-[#0B5D56]">
            <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Kiến trúc Luồng Sinh viên (6 Bước) &amp; Audit Tối ưu Codebase</span>
          </div>
          <h2 className="mt-2 text-lg font-bold tracking-tight text-[#172422] sm:text-xl">
            Sơ đồ Workflow Sinh viên từ Đăng nhập → Phân quyền từng Bài → Tạo Đề Tổng hợp (20/30 câu)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#5A6B68] sm:text-sm">
            Chuẩn hóa toàn bộ luồng định danh, tự đăng ký vào <strong>Lớp SV hành chính</strong>, gán{' '}
            <strong>Lớp học phần (LHP)</strong>, kiểm soát quyền truy cập theo từng bài (
            <code className="font-mono text-[#0B5D56]">B01..Bxx</code>) và tự sinh đề kiểm tra tổng hợp học phần.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-[#DFE6E3] bg-[#F6F8F7] px-3.5 py-2 text-xs font-semibold text-[#172422] transition-colors hover:bg-[#EBF5F3] hover:text-[#0B5D56]"
        >
          <span>{expanded ? 'Thu gọn sơ đồ & Audit' : 'Mở sơ đồ Workflow & Audit'}</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded ? (
        <div className="mt-5 space-y-6 border-t border-[#EBF0EE] pt-5">
          {/* 1. BENTO GRID: 6-STEP STUDENT WORKFLOW DIAGRAM */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#0B5D56]">
              1. Sơ đồ Workflow 6 Bước của 1 Sinh viên (Bento Flow Diagram)
            </h3>

            <div className="mt-3 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
              {/* Step 1 */}
              <div className="relative flex flex-col justify-between rounded-2xl border border-[#DFE6E3] bg-[#F8FAF9] p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D56] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      BƯỚC 01
                    </span>
                    <KeyRound className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                  </div>
                  <h4 className="mt-2.5 text-sm font-bold text-[#172422]">
                    Mở App &amp; Đăng nhập Google OAuth
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A6B68]">
                    Hệ thống xác thực Google ID Token, chuẩn hóa email và tra cứu đồng thời trong{' '}
                    <code className="font-mono">allowlist</code> &amp;{' '}
                    <code className="font-mono">student_class_members</code>.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#EBF0EE] pt-2.5 text-[11px] font-medium text-[#0B5D56]">
                  <span>Nếu đã Active → Vào thẳng Dashboard</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </div>

              {/* Step 2 */}
              <div className="relative flex flex-col justify-between rounded-2xl border border-[#F59E0B]/40 bg-[#FFFBEB]/70 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#B45309] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      BƯỚC 02
                    </span>
                    <UserPlus className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
                  </div>
                  <h4 className="mt-2.5 text-sm font-bold text-[#172422]">
                    Login lần đầu chưa có trong Accept List
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A6B68]">
                    Tự động chuyển tới <code className="font-mono">/pending</code>. Sinh viên tự đăng ký vào{' '}
                    <strong className="text-[#92400E]">Lớp SV hành chính (Niên khóa)</strong> (ví dụ{' '}
                    <code className="font-mono">YK24A</code>, đồng bộ 1-1 qua{' '}
                    <code className="font-mono">linked_class_id</code>), không đăng ký trực tiếp vào LHP.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#FDE68A] pt-2.5 text-[11px] font-medium text-[#B45309]">
                  <span>Trạng thái: Pending chờ GV/Owner duyệt</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </div>

              {/* Step 3 */}
              <div className="relative flex flex-col justify-between rounded-2xl border border-[#DFE6E3] bg-[#F8FAF9] p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D56] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      BƯỚC 03
                    </span>
                    <UserCheck className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                  </div>
                  <h4 className="mt-2.5 text-sm font-bold text-[#172422]">
                    Duyệt vào Lớp SV &amp; Gán Lớp học phần (LHP)
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A6B68]">
                    GV duyệt SV vào <strong>Lớp SV</strong> (hoặc import CSV 4 cột), sau đó gán cả lớp hoặc nhóm con sang{' '}
                    <strong>Lớp học phần (LHP)</strong> gắn với <strong>Học phần (Course)</strong>.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#EBF0EE] pt-2.5 text-[11px] font-medium text-[#0B5D56]">
                  <span>Lớp SV (Niên khóa) → LHP → Học phần</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </div>

              {/* Step 4 */}
              <div className="relative flex flex-col justify-between rounded-2xl border border-[#0B5D56]/35 bg-[#EBF5F3]/50 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D56] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      BƯỚC 04 · MỚI
                    </span>
                    <Lock className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                  </div>
                  <h4 className="mt-2.5 text-sm font-bold text-[#172422]">
                    Gán quyền truy cập chi tiết theo từng Bài (B01..Bxx)
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A6B68]">
                    Thay vì chỉ mở toàn bộ học phần, GV có thể đóng/mở từng bài ở 3 cấp:{' '}
                    <strong>(1) Toàn Học phần</strong>, <strong>(2) Từng LHP</strong>, hoặc{' '}
                    <strong>(3) Từng cá nhân SV trong LHP</strong>.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#C6E4DC] pt-2.5 text-[11px] font-medium text-[#0B5D56]">
                  <span>Chặn 403 nếu truy cập bài đang khóa</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </div>

              {/* Step 5 */}
              <div className="relative flex flex-col justify-between rounded-2xl border border-[#DFE6E3] bg-[#F8FAF9] p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D56] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      BƯỚC 05
                    </span>
                    <BookOpenCheck className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                  </div>
                  <h4 className="mt-2.5 text-sm font-bold text-[#172422]">
                    Vào từng Bài đã duyệt để Ôn tập
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A6B68]">
                    SV đọc tóm tắt bài học, tự chọn số lượng câu hỏi &amp; tỷ lệ Dễ/TB/Khó khả thi theo ngân hàng câu hỏi của bài đó, lưu nháp tự động và xem giải thích sau khi nộp.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#EBF0EE] pt-2.5 text-[11px] font-medium text-[#0B5D56]">
                  <span>Ôn luyện chuyên sâu theo bài</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </div>

              {/* Step 6 */}
              <div className="relative flex flex-col justify-between rounded-2xl border border-[#0B5D56]/35 bg-[#EBF5F3]/50 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D56] px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                      BƯỚC 06 · MỚI
                    </span>
                    <Sparkles className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                  </div>
                  <h4 className="mt-2.5 text-sm font-bold text-[#172422]">
                    Tự tạo Đề kiểm tra tổng hợp Học phần (20 / 30 câu)
                  </h4>
                  <p className="mt-1 text-xs leading-relaxed text-[#5A6B68]">
                    SV bấm tạo đề tổng hợp ngay trên thẻ Học phần với tùy chọn{' '}
                    <strong>20 câu</strong> hoặc <strong>30 câu</strong>. Hệ thống chỉ rút câu hỏi từ{' '}
                    <strong>các bài học đã được duyệt mở khóa</strong> cho SV đó.
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#C6E4DC] pt-2.5 text-[11px] font-medium text-[#0B5D56]">
                  <span>Snapshot đề thi bất biến &amp; chấm điểm tự động</span>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
              </div>
            </div>
          </div>

          {/* 2. AUDIT CODEBASE & DEDUPLICATION RECOMMENDATIONS */}
          {!compact ? (
            <div className="rounded-2xl border border-[#DFE6E3] bg-[#F8FAF9] p-4 sm:p-5">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#172422]">
                <ShieldAlert className="h-4 w-4 text-[#0B5D56]" aria-hidden="true" />
                <span>
                  2. Báo cáo Audit sự trùng lặp/chồng chéo trong Codebase &amp; Phương án tối ưu đã áp dụng
                </span>
              </div>

              <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
                <div className="rounded-xl border border-[#DFE6E3] bg-white p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#172422]">
                    <Layers className="h-4 w-4 shrink-0 text-[#0B5D56]" />
                    <span>Trùng lặp 1: Có 2 nơi tạo Lớp học</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5A6B68]">
                    <strong>Hiện trạng:</strong> Có cả tab <code className="font-mono">Lớp SV</code> (
                    <code className="font-mono">student_classes</code>), tab{' '}
                    <code className="font-mono">Lớp (Legacy)</code> (<code className="font-mono">classes</code>) và{' '}
                    <code className="font-mono">Lớp học phần (LHP)</code>.
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#0B5D56]">
                    <strong>Phương án tối ưu:</strong> Chuẩn hóa <strong>Lớp SV</strong> làm nơi duy nhất tạo Lớp hành chính (tự động đồng bộ 1-1 sang bảng <code className="font-mono">classes</code> qua <code className="font-mono">linked_class_id</code> để phục vụ SV đăng ký lần đầu), và dùng <strong>LHP</strong> cho lớp giảng dạy theo học phần. Ẩn tab Legacy vào nhóm tương thích.
                  </p>
                  {onNavigateTab ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onNavigateTab('student-classes')}
                        className="rounded-lg bg-[#EBF5F3] px-2.5 py-1 text-[11px] font-semibold text-[#0B5D56] hover:bg-[#D5ECE6]"
                      >
                        Mở Lớp SV (Chuẩn)
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('sections')}
                        className="rounded-lg bg-[#EBF5F3] px-2.5 py-1 text-[11px] font-semibold text-[#0B5D56] hover:bg-[#D5ECE6]"
                      >
                        Mở Lớp học phần (LHP)
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="rounded-xl border border-[#DFE6E3] bg-white p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#172422]">
                    <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#0B5D56]" />
                    <span>Trùng lặp 2: Có 2 nơi tạo Học phần &amp; Bài học</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5A6B68]">
                    <strong>Hiện trạng:</strong> Tab <code className="font-mono">Học phần &amp; Bài (B01..B08)</code> và tab{' '}
                    <code className="font-mono">Cấu trúc chi tiết</code> cùng tạo Học phần / Bài học nhưng theo 2 cấu trúc khác nhau.
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#0B5D56]">
                    <strong>Phương án tối ưu:</strong> Hợp nhất thao tác trên tab{' '}
                    <strong>Học phần &amp; Bài (B01..Bxx)</strong>: khi lưu danh sách bài sẽ tự động tạo/đồng bộ cây{' '}
                    <code className="font-mono">Chapter → Lesson → Topic</code> 1-1, hỗ trợ khóa/mở khóa từng bài ngay trên một màn hình.
                  </p>
                  {onNavigateTab ? (
                    <div className="mt-2.5">
                      <button
                        type="button"
                        onClick={() => onNavigateTab('courses-lessons')}
                        className="rounded-lg bg-[#EBF5F3] px-2.5 py-1 text-[11px] font-semibold text-[#0B5D56] hover:bg-[#D5ECE6]"
                      >
                        Mở Học phần &amp; Bài (B01..Bxx)
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="rounded-xl border border-[#DFE6E3] bg-white p-3.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#172422]">
                    <UserCheck className="h-4 w-4 shrink-0 text-[#0B5D56]" />
                    <span>Trùng lặp 3: Đăng ký lần đầu &amp; Duyệt Accept List</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#5A6B68]">
                    <strong>Câu hỏi:</strong> SV login lần đầu chưa có trong Accept List sẽ tự đăng ký vào loại lớp nào?
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#0B5D56]">
                    <strong>Phương án tối ưu:</strong> SV tự đăng ký vào <strong>Lớp SV hành chính (Niên khóa)</strong> tại màn hình <code className="font-mono">/pending</code>. Khi GV bấm Duyệt (trong Yêu cầu chờ duyệt hoặc trong Lớp SV), hệ thống đồng bộ 2 chiều giữa <code className="font-mono">allowlist</code> và <code className="font-mono">student_class_members</code>.
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
