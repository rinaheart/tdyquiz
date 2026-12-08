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
  Sparkles,
  UserCheck,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '../../types/domain';

type SetupTabTarget =
  | 'student-classes'
  | 'courses-lessons'
  | 'sections'
  | 'classes'
  | 'curriculum'
  | 'teachers';

interface StudentWorkflowAuditPanelProps {
  viewerRole?: UserRole | null;
  defaultExpanded?: boolean;
  compact?: boolean;
  onNavigateTab?: (tab: SetupTabTarget) => void;
}

interface WorkflowStepSpec {
  step: string;
  isNew?: boolean;
  tone: 'default' | 'pending' | 'highlight';
  icon: LucideIcon;
  title: string;
  description: string;
  outcome: string;
  isFinal?: boolean;
}

const WORKFLOW_STEPS: readonly WorkflowStepSpec[] = [
  {
    step: '01',
    tone: 'default',
    icon: KeyRound,
    title: 'Đăng nhập Google OAuth',
    description:
      'Xác thực Google ID Token, chuẩn hóa email và đối chiếu danh sách Accept List & Lớp SV.',
    outcome: 'Đã duyệt → Vào thẳng Dashboard',
  },
  {
    step: '02',
    tone: 'pending',
    icon: UserPlus,
    title: 'Chờ duyệt ở lần đăng nhập đầu',
    description:
      'Nếu chưa có trong danh sách, SV tự chọn Lớp SV niên khóa tại /pending để chờ GV/Owner duyệt.',
    outcome: 'Trạng thái: Pending chờ duyệt',
  },
  {
    step: '03',
    tone: 'default',
    icon: UserCheck,
    title: 'Duyệt Lớp SV & Gán vào LHP',
    description:
      'Duyệt SV trong Lớp SV (hoặc nhập CSV), rồi ghi danh cả lớp hoặc từng nhóm vào Lớp học phần.',
    outcome: 'Lớp SV ⟶ LHP ⟶ Học phần',
  },
  {
    step: '04',
    isNew: true,
    tone: 'highlight',
    icon: Lock,
    title: 'Phân quyền chi tiết theo từng Bài',
    description:
      'Đóng/mở bài B01..Bxx theo 3 cấp: Toàn Học phần, từng LHP, hoặc từng sinh viên trong LHP.',
    outcome: 'Chặn 403 bài chưa mở khóa',
  },
  {
    step: '05',
    tone: 'default',
    icon: BookOpenCheck,
    title: 'Ôn tập từng Bài đã được mở',
    description:
      'SV xem tóm tắt, chọn số câu và tỷ lệ độ khó khả thi, tự lưu nháp và xem giải thích sau nộp.',
    outcome: 'Ôn luyện chuyên sâu theo bài',
  },
  {
    step: '06',
    isNew: true,
    tone: 'highlight',
    icon: Sparkles,
    title: 'Tự tạo Đề tổng hợp (20 / 30 câu)',
    description:
      'Hệ thống rút ngẫu nhiên 20 hoặc 30 câu từ các bài đã mở khóa và đóng băng đề thi khi làm bài.',
    outcome: 'Chấm điểm tự động & snapshot cố định',
    isFinal: true,
  },
];

interface ArchitectureGuideSpec {
  id: string;
  icon: LucideIcon;
  title: string;
  summary: string;
  actions: Array<{ label: string; tab: SetupTabTarget }>;
}

const ARCHITECTURE_GUIDES: readonly ArchitectureGuideSpec[] = [
  {
    id: 'tier-1-classes',
    icon: Layers,
    title: '1. Lớp SV hành chính (Niên khóa)',
    summary:
      'Nơi duy nhất tạo Lớp niên khóa và quản lý hồ sơ gốc của SV; tự động đồng bộ 1-1 sang Accept List khi SV đăng nhập lần đầu.',
    actions: [
      { label: 'Mở Lớp SV', tab: 'student-classes' },
      { label: 'Mở LHP', tab: 'sections' },
    ],
  },
  {
    id: 'tier-2-courses',
    icon: FileSpreadsheet,
    title: '2. Học phần & Bài học (B01..Bxx)',
    summary:
      'Owner khai báo Học phần và danh sách bài B01..Bxx trên một màn hình; hệ thống tự đồng bộ cây bài học và khóa/mở từng bài.',
    actions: [{ label: 'Mở Học phần & Bài', tab: 'courses-lessons' }],
  },
  {
    id: 'tier-3-sync',
    icon: UserCheck,
    title: '3. Duyệt yêu cầu & Ghi danh LHP',
    summary:
      'Yêu cầu từ màn /pending được duyệt về Lớp SV trước, sau đó phân nhóm vào các Lớp học phần (LHP) tương ứng để mở quyền học.',
    actions: [{ label: 'Mở Lớp học phần', tab: 'sections' }],
  },
];

export function isWorkflowAuditPanelVisibleRole(
  role?: UserRole | null,
): boolean {
  return role === 'owner' || role === 'teacher';
}

export function StudentWorkflowAuditPanel({
  viewerRole,
  defaultExpanded = false,
  compact = false,
  onNavigateTab,
}: StudentWorkflowAuditPanelProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeView, setActiveView] = useState<'workflow' | 'architecture'>(
    'workflow',
  );

  if (!isWorkflowAuditPanelVisibleRole(viewerRole)) {
    return null;
  }

  return (
    <section
      aria-label="Sơ đồ quy trình 6 bước và kiến trúc 3 tầng dành cho Owner và Giảng viên"
      className="rounded-xl border border-[#00443E]/20 bg-white p-3.5 shadow-xs sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center sm:gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#CAE5E0] text-[#00443E]">
            <GitBranch className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm font-bold tracking-tight text-[#191C1C] sm:text-base">
                Sơ đồ quy trình 6 bước
              </h2>
              <span className="rounded bg-[#F2F4F2] px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#00443E]">
                Owner &amp; GV
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#3F4947] sm:whitespace-normal">
              Lớp SV ⟶ Học phần &amp; Bài (B01..Bxx) ⟶ LHP ⟶ Đề tổng hợp 20/30 câu
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] px-3 py-1.5 text-xs font-semibold text-[#191C1C] transition-colors hover:bg-[#CAE5E0] hover:text-[#00443E]"
        >
          <span className="sm:hidden">{expanded ? 'Thu gọn' : 'Chi tiết'}</span>
          <span className="hidden sm:inline">
            {expanded ? 'Thu gọn sơ đồ' : 'Mở sơ đồ quy trình'}
          </span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded ? (
        <div className="mt-3.5 space-y-3.5 border-t border-[#ECEEED] pt-3.5 sm:mt-4 sm:space-y-4 sm:pt-4">
          {!compact ? (
            <div
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#F2F4F2] p-1 sm:inline-flex sm:gap-1"
              role="tablist"
              aria-label="Chế độ xem quy trình"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'workflow'}
                onClick={() => setActiveView('workflow')}
                className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeView === 'workflow'
                    ? 'bg-white text-[#00443E] shadow-xs'
                    : 'text-[#3F4947] hover:text-[#191C1C]'
                }`}
              >
                Luồng 6 bước
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'architecture'}
                onClick={() => setActiveView('architecture')}
                className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeView === 'architecture'
                    ? 'bg-white text-[#00443E] shadow-xs'
                    : 'text-[#3F4947] hover:text-[#191C1C]'
                }`}
              >
                Cấu trúc 3 tầng
              </button>
            </div>
          ) : null}

          {activeView === 'workflow' || compact ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => {
                const Icon = item.icon;
                const cardClass =
                  item.tone === 'pending'
                    ? 'border-[#7C442E]/35 bg-[#FFF3EE]/70'
                    : item.tone === 'highlight'
                      ? 'border-[#00443E]/30 bg-[#CAE5E0]/40'
                      : 'border-[#BEC9C6]/80 bg-[#F8FAF8]';
                const badgeClass =
                  item.tone === 'pending' ? 'bg-[#602E19]' : 'bg-[#00443E]';
                const accentTextClass =
                  item.tone === 'pending' ? 'text-[#602E19]' : 'text-[#00443E]';
                const dividerClass =
                  item.tone === 'pending'
                    ? 'border-[#602E19]/20'
                    : 'border-[#ECEEED]';

                return (
                  <article
                    key={item.step}
                    className={`flex flex-col justify-between rounded-lg border p-3 sm:p-3.5 ${cardClass}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-bold text-white ${badgeClass}`}
                        >
                          BƯỚC {item.step}
                          {item.isNew ? ' · MỚI' : ''}
                        </span>
                        <Icon
                          className={`h-4 w-4 shrink-0 ${accentTextClass}`}
                          aria-hidden="true"
                        />
                      </div>
                      <h3 className="mt-2 text-[13px] font-bold leading-snug text-[#191C1C] sm:text-sm">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#3F4947]">
                        {item.description}
                      </p>
                    </div>
                    <div
                      className={`mt-2.5 flex items-center justify-between gap-2 border-t pt-2 text-[11px] font-medium ${dividerClass} ${accentTextClass}`}
                    >
                      <span className="truncate">{item.outcome}</span>
                      {item.isFinal ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <ArrowRight
                          className="h-3.5 w-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-3">
              {ARCHITECTURE_GUIDES.map((guide) => {
                const Icon = guide.icon;
                return (
                  <article
                    key={guide.id}
                    className="flex flex-col justify-between rounded-lg border border-[#BEC9C6] bg-[#F8FAF8] p-3 sm:p-3.5"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-[#191C1C] sm:text-[13px]">
                        <Icon
                          className="h-4 w-4 shrink-0 text-[#00443E]"
                          aria-hidden="true"
                        />
                        <span>{guide.title}</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#3F4947]">
                        {guide.summary}
                      </p>
                    </div>
                    {onNavigateTab ? (
                      <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[#ECEEED] pt-2.5">
                        {guide.actions.map((act) => (
                          <button
                            key={act.tab}
                            type="button"
                            onClick={() => onNavigateTab(act.tab)}
                            className="inline-flex min-h-[34px] items-center rounded-md bg-[#CAE5E0] px-2.5 py-1 text-[11px] font-semibold text-[#00443E] transition-colors hover:bg-[#DAE5E2]"
                          >
                            {act.label}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
