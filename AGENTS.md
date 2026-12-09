# TdyQuiz Agent Working Conventions (`AGENTS.md`)

Tài liệu quy ước làm việc bắt buộc cho AI Coding Agent trong toàn bộ các phiên xây dựng, tinh chỉnh và kiểm thử UI/UX của dự án **TdyQuiz** (`https://quiz.tdy.io.vn`).

---

## 1. Tự động kích hoạt `antislop` ở chế độ `during`

Mỗi khi nhiệm vụ tạo mới hoặc chỉnh sửa bất kỳ file nào thuộc **`src/pages/**`** hoặc **`src/components/**`**:

1. **Chế độ mặc định cố định:** Tự động áp dụng **`antislop` ở chế độ `during`** (`antislop active: during (session override).`) ngay trong lúc lập kế hoạch và viết code. Không dừng lại hỏi câu hỏi chọn chế độ `DURING` / `AFTER`.
2. **Bộ kỹ năng bắt buộc nạp đồng thời:**
   - Core filter: [`docs/antislop.md`](docs/antislop.md) (hoặc [`.agents/skills/antislop/SKILL.md`](.agents/skills/antislop/SKILL.md))
   - UI & Visual: [`.agents/skills/antislop-ui/SKILL.md`](.agents/skills/antislop-ui/SKILL.md)
   - Human & Accessibility (WCAG AA): [`.agents/skills/antislop-human/SKILL.md`](.agents/skills/antislop-human/SKILL.md)
   - Mobile-first & Responsive Layout: [`.agents/skills/antislop-layoutmobile/SKILL.md`](.agents/skills/antislop-layoutmobile/SKILL.md)
   - Copywriting (khi sửa nhãn, thông báo, hướng dẫn): [`.agents/skills/antislop-copywriting/SKILL.md`](.agents/skills/antislop-copywriting/SKILL.md)
3. **Phạm vi miễn trừ:** Không kích hoạt `antislop` cho các phiên chỉ chỉnh sửa backend (`worker/`), migration D1 (`migrations/`), script hệ thống (`scripts/`) hoặc unit test thuần logic (`tests/unit/`).

---

## 2. `DESIGN.md` là Nguồn Sự Thật Ưu Tiên Cao Nhất (Single Source of Truth)

[`DESIGN.md`](DESIGN.md) là đặc tả hệ thống thiết kế chính thức của TdyQuiz (đồng bộ từ 48 màn hình Stitch: 24 Mobile `390px` + 24 Desktop `1280px`). Mọi quy tắc trong `antislop` hoạt động như lớp bộ lọc chất lượng đặt trên nền `DESIGN.md` (theo điều khoản **R-37**):

1. **Hệ thống Màu sắc (Color Tokens — Không tự ý thêm/đổi ngoài `DESIGN.md`):**
   - Nền & Bề mặt: `--color-canvas` (`#F8FAF8`), `--color-surface` (`#FFFFFF`), `--color-surface-low` (`#F2F4F2`), `--color-surface-mid` (`#ECEEED`), `--color-surface-high` (`#E6E9E7`).
   - Thương hiệu & Hành động chính: `--color-primary` (`#00443E`), hover `--color-primary-hover` (`#0B5D56`), nền active/pill `--color-secondary-container` (`#CAE5E0`), chữ trên nền active `--color-on-secondary-container` (`#223C39`), màu phụ `--color-secondary` (`#4A635F`).
   - Điểm nhấn học thuật (Streak / Đánh dấu xem lại / Chờ duyệt): `--color-tertiary` (`#602E19`), `--color-tertiary-container` (`#7C442E`).
   - Chữ & Đường viền: Chữ chính `--color-ink` (`#191C1C`), chữ phụ `--color-ink-muted` (`#3F4947`, tỷ lệ tương phản WCAG AA `> 7:1` trên nền sáng), viền chuẩn `--color-border-subtle` (`#BEC9C6`), viền nhấn `--color-outline-strong` (`#6F7977`).
   - Trạng thái lỗi / khóa: `--color-error` (`#A30E0E`), nền `--color-error-container` (`#FFDAD6`), chữ `--color-on-error-container` (`#93000A`).
   - **Cấm tuyệt đối:** Không tự ý sáng tạo mã màu mới, không dùng gradient trang trí (`bg-gradient-*`), không phủ blur/glassmorphism tràn lan.
2. **Hệ thống Chữ (Typography Scale):**
   - Tiêu đề (`Display` / `Headings`): `Instrument Sans`.
   - Nội dung, nhãn nút, mô tả (`Body` / `Labels`): `Plus Jakarta Sans`.
   - Mã lớp/học phần, bộ đếm thời gian, số câu, điểm số, thống kê (`Mono`): `Red Hat Mono` kèm `.tabular-nums`.
3. **Bo góc, Độ nổi & Hình khối (Border Radius & Elevation):**
   - Cards, inputs, buttons thao tác chuẩn: bo góc `8px`–`12px` (`rounded-md`, `rounded-lg`, `rounded-xl`).
   - `rounded-full` (`9999px`): chỉ dùng cho avatar, nút icon tròn, status badges, thanh tiến độ và cặp nút pill trên màn hình Đăng nhập.
   - Bề mặt mặc định phẳng với viền `1px` (`#BEC9C6`); chỉ dùng `shadow-xs` / `shadow-sm` cho thẻ hành động trọng tâm hoặc modal.
4. **Biểu tượng & Thương hiệu (`lucide-react` & `TdyQuizLogo`):**
   - Giữ nguyên biểu trưng vector chữ `d>` tròn chính thức (`src/components/common/TdyQuizLogo.tsx`) và phong cách hiển thị đồng bộ cho Avatar người dùng.
   - Toàn hệ thống sử dụng thống nhất **`lucide-react`** (`stroke-width: 2`, trạng thái active `stroke-width: 2.25`) theo quyết định thiết kế đã ghi nhận tại Mục 5 `DESIGN.md` (đáp ứng yêu cầu giải trình chủ đích của **R-04**; không dùng icon trang trí vô nghĩa như Sparkle/Magic/Robot nếu không gắn với chức năng thật).
5. **Design Read & Liveliness Dials chuẩn của TdyQuiz:**
   > Reading this as: Modern Academic Quiz & Classroom Assessment Web App for university students and lecturers, in a Minimalist · Modern Academic · Mobile-first style, dial `ENERGY 1 / RHYTHM 2 / MOTION 1`.

---

## 3. Báo cáo Delivery Gate (PASS/FAIL) cuối mỗi lượt sửa UI

Cuối mỗi lượt chỉnh sửa các file trong `src/pages/` hoặc `src/components/`, bắt buộc xuất khối báo cáo ngắn gọn **Delivery Gate (PASS/FAIL)** kiểm chứng trực tiếp 5 hạng mục cốt lõi sau (nếu có bất kỳ mục nào `FAIL`, phải sửa triệt để trước khi bàn giao):

```markdown
### Delivery Gate (PASS/FAIL)
- **WCAG Contrast (`R-25`, `R-32`, `R-39`):** [PASS/FAIL] — Tương phản chữ chính (`#191C1C`) & chữ phụ (`#3F4947` > 7:1) đạt chuẩn WCAG AA; viền/trạng thái tương tác >= 3:1; đầy đủ `:focus-visible` (`outline-[#00443E]`), `<label htmlFor>` và `aria-label` / `aria-sort`.
- **Touch Target >= 44px (`R-03`):** [PASS/FAIL] — Mọi nút bấm, tab, bộ lọc, ô đáp án và điều khiển tương tác trên mobile đạt tối thiểu `44×44px` (`min-h-[44px]` / `min-h-[48px]`) kèm khoảng cách chạm an toàn.
- **0 Horizontal Overflow @ `390×844` (`R-03`, `R-35`):** [PASS/FAIL] — Không tràn ngang (`scrollWidth <= clientWidth`) trên khung hình Mobile `390×844`; các khối flex/grid có `min-w-0`, bảng dữ liệu/Markdown bọc trong `overflow-x-auto`.
- **Zero AI Slop Text / Card (`R-02`, `R-05`, `R-09`, `R-14`, `R-16`, `R-27`):** [PASS/FAIL] — Không có ký tự em dash (`—`) trong UI copy mới, không có thẻ/card hay eyebrow badge trang trí dư thừa, không có số liệu giả, đầy đủ trạng thái `loading` / `empty` / `error`.
- **Lint & Typecheck (`npm run lint`):** [PASS/FAIL] — Kết quả chạy `npm run lint` (`tsc --noEmit`) đạt `0` lỗi.
```

---

<!-- antislop:start -->
## antislop
For UI, copy, people, mobile layout, code comments, or a pixel clone from a reference, read `docs/antislop.md` (core) and then the skill for the task:
- UI / visual: `.agents/skills/antislop-ui/SKILL.md`
- Copy & text: `.agents/skills/antislop-copywriting/SKILL.md`
- People: `.agents/skills/antislop-human/SKILL.md`
- Mobile / responsive: `.agents/skills/antislop-layoutmobile/SKILL.md`
- Code comments: `.agents/skills/antislop-code/SKILL.md`
- Pixel clone or measured design spec: `.agents/skills/antislop-pixel/SKILL.md`
Before starting UI, web, copy, or code comment work, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For TdyQuiz UI edits in `src/pages/` or `src/components/`, mode `during` is pre-selected by project convention (`antislop active: during (session override).`). For a task with no UI, copy, interface, or comment surface, do not load or apply antislop and do not ask the mode question.
To update antislop later: download `antislop.md` again, or run `npx antislop-ai --update` if it was installed as skill folders.
<!-- antislop:end -->
