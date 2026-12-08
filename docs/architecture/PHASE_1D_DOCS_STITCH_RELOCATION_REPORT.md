# PHASE 1D — DOCUMENTATION & STITCH ASSETS RELOCATION REPORT (`TDYQUIZ`)

- **Ngày hoàn tất:** `2026-12-08` (`UTC+7`)
- **Repository / Branch:** `rinaheart/tdyquiz` · branch `main`
- **Các commit Slice 1D đã tạo:**
  1. `c847d0b` — `docs(architecture): finalize phase 1d docs and stitch relocation plan`
  2. `30ba08a` — `docs(stitch): relocate 25 UI reference screens`
  3. `6ec2daa` — `chore(privacy): anonymize personal email in stitch mockups`
  4. `cdb0fb7` — `docs(structure): organize project documentation and stitch references`
- **Trạng thái nghiệm thu:** **`PUSH_BLOCKED`** *(Hoàn tất 100% mục tiêu cấu trúc & ẩn danh trên working tree / HEAD; tuy nhiên lịch sử Git trước `6ec2daa` còn chứa `2` blob có địa chỉ email cá nhân nên **CHƯA được phép `git push` công khai** cho tới khi hoàn tất dọn lịch sử ở kế hoạch riêng.)*

---

## 1. Git Pre-Check (Trước khi Triển khai)

| Hạng mục kiểm tra | Kết quả thực đo | Trạng thái |
|---|---|---|
| Branch / HEAD trước Slice 1D | `main` · `3dea8cc` (`docs(architecture): add phase 1c route code splitting report`) | **PASS** |
| Trạng thái thư mục Stitch lúc pre-check | `25` tệp `stitch_tdyquiz_uiux_redesign/` bị `D`; `docs/stitch_tdyquiz_uiux_redesign/` không tồn tại trên disk | **DETECTED** |
| Tài liệu kế hoạch chờ checkpoint | `docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_PLAN.md` | **PASS** |
| Thay đổi ngoài phạm vi (`src/`, `worker/`, `shared/`, `migrations/`, config) | `0` tệp | **PASS** |

- Commit checkpoint kế hoạch thực hiện trước khi chạm tài nguyên: **`c847d0b`** (`git diff --cached` chỉ chứa duy nhất `docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_PLAN.md`).

---

## 2. Di chuyển `25` Tệp Tham chiếu UI Stitch

- **Nguồn khôi phục:** Khôi phục toàn bộ `25/25` tệp `.html` nguyên gốc từ Git `HEAD` (`git checkout HEAD -- stitch_tdyquiz_uiux_redesign`) theo Decision 1 (Option A); **không** sử dụng bản snapshot `6` tệp ngoài repository.
- **Đích mới:** `docs/stitch_tdyquiz_uiux_redesign/` thông qua `git mv stitch_tdyquiz_uiux_redesign docs/stitch_tdyquiz_uiux_redesign`.
- **Tổng hợp số lượng:** `headCount = 25`, `dstCount = 25`, `0` missing, `0` extra, `0` tệp ẩn/binary.

---

## 3. Git Rename Detection

- Trong Commit 2 (`30ba08a` — `docs(stitch): relocate 25 UI reference screens`):
  - `git diff --cached -M --name-status` ghi nhận chính xác **`25/25` dòng `R100`** (`rename ... => docs/stitch_tdyquiz_uiux_redesign/... (100%)`), **`0 insertions(+), 0 deletions(-)`**.
- Trong Commit 4 (`cdb0fb7`):
  - `git diff --cached -M --name-status` ghi nhận **`R100`** cho `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` ⟶ `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`.

---

## 4. SHA-256 và Git Blob Parity

### A. Tại Commit 2 (`30ba08a` — Ngay sau Relocation, trước Anonymization)
- **Git blob ID parity (`git rev-parse HEAD:<src>` vs `git hash-object <dst>`):** **`25/25` MATCH (100%)**.
- **LF-normalized SHA-256 parity:** **`25/25` MATCH (100%)**.
- *(Ghi chú kỹ thuật Windows `core.autocrlf=true`: `rawShaMatchCount = 0` khi đọc byte thô trên disk vì Git checkout chuyển `\n` thành `\r\n` trong working copy, trong khi Git object store và chuẩn hóa LF trùng khớp tuyệt đối `25/25`.)*

### B. Sau Commit 3 (`6ec2daa` — Sau Privacy Anonymization)
Đối chiếu toàn bộ `25` tệp so với bản gốc tại `3dea8cc`:
- **`23` tệp: `IDENTICAL`** (`100%` trùng cả Git blob ID lẫn LF-normalized SHA-256).
- **`2` tệp: `INTENTIONALLY_MODIFIED`** (chỉ thay đúng 1 chuỗi email cá nhân thành `demo.user@example.test`, giữ nguyên 100% dòng và cấu trúc HTML/CSS):

| File | Số dòng (trước ⟶ sau) | LF SHA-256 gốc (`3dea8cc`) | LF SHA-256 mới (`6ec2daa`) | Trạng thái |
|---|---:|---|---|---|
| `docs/stitch_tdyquiz_uiux_redesign/04_Lịch sử/code.html` | `260` ⟶ `260` | `2b30c9f61774d48ac1e8fd9c47f4033928ef141010df2b736667bf590f648b4b` | `bd5c7b2805d06e879e5d4c483211de7c6ec9b400ca0a5661bb40b227994332ea` | **INTENTIONALLY_MODIFIED** |
| `docs/stitch_tdyquiz_uiux_redesign/owner_02_accept_list/code.html` | `294` ⟶ `294` | `377ae7a7e9c3768ea2fed019ce73d0cd5958f0bb837286ab659ef7f074d29fa7` | `f96ba994e2dc3367b8d33df5eacdcfa499e64021d5e7b4e63a06b4f404754b83` | **INTENTIONALLY_MODIFIED** |

---

## 5. Privacy Anonymization (Working Tree & `HEAD`)

- Đã thay đúng `1` lần xuất hiện email cá nhân trong `docs/stitch_tdyquiz_uiux_redesign/04_Lịch sử/code.html` và `1` lần trong `docs/stitch_tdyquiz_uiux_redesign/owner_02_accept_list/code.html` bằng **`demo.user@example.test`** (`2 insertions(+), 2 deletions(-)` tại Commit `6ec2daa`).
- Không chỉnh sửa layout, CSS, typography, nội dung thiết kế hay các email giả lập khác (`@huemed-univ.edu.vn`, `tam.nm@tdyquiz.edu.vn`).
- **Quét toàn bộ working tree (`docs/`, `src/`, `worker/`, `shared/`, `tests/`, `scripts/`, root):** `personalEmailHits = 0` (**`0`** lần xuất hiện còn sót). Giá trị email cá nhân **không** được in ở bất kỳ log, terminal hay báo cáo nào.

---

## 6. Git History Privacy Audit — **`PUSH_BLOCKED`**

Thực hiện quét toàn bộ reachable refs & commits qua `git show-ref` và `git rev-list --all`:

- **Reachable refs hiện có:** `refs/heads/main` (`1` branch, `0` tags). *(Ghi nhận `reflog` cục bộ có các entry trước Slice 1D; sau Commit 5 sẽ tăng tương ứng.)*
- **Tổng phạm vi quét (tại thời điểm kiểm toán `6ec2daa`):** `12` reachable commits, `271` unique blobs.
- **Kết quả:** Phát hiện **`2` blob lịch sử** vẫn chứa địa chỉ email cá nhân, khiến **`11` commits** từ `aa93f91` đến `30ba08a` trên branch `main` vẫn truy xuất được địa chỉ này:
  - Blob `15a49d217c6a6b944c982e8c11c40c900249c117` — từng xuất hiện tại `stitch_tdyquiz_uiux_redesign/04_Lịch sử/code.html` (`aa93f91` ⟶ `c847d0b`) và `docs/stitch_tdyquiz_uiux_redesign/04_Lịch sử/code.html` (`30ba08a`).
  - Blob `21f18549d73f6c185e86c7404465c0b0a4257c78` — từng xuất hiện tại `stitch_tdyquiz_uiux_redesign/owner_02_accept_list/code.html` (`aa93f91` ⟶ `c847d0b`) và `docs/stitch_tdyquiz_uiux_redesign/owner_02_accept_list/code.html` (`30ba08a`).
- **Danh sách `11` commits còn chứa `2` blob trên:** `aa93f91`, `481d382`, `74e9413`, `f2606eb`, `f150eef`, `9e297b9`, `ff1a684`, `7f10378`, `3dea8cc`, `c847d0b`, `30ba08a`. *(Từ `6ec2daa` trở đi đã sạch.)*
- **Phán quyết lịch sử:** **`PUSH_BLOCKED`** — **TUYỆT ĐỐI KHÔNG push lên GitHub công khai** và không tuyên bố repo sẵn sàng public khi lịch sử chưa được dọn sạch.

### Đề xuất Kế hoạch Xử lý Lịch sử Git Riêng (Chờ Chủ Dự án Phê duyệt)
*(Không thực hiện `filter-repo` / `filter-branch` / `rebase` trong Slice 1D.)*
1. **Bước 1 — Sao lưu mirror cục bộ:** Tạo bản mirror clone dự phòng ngoài repo trước khi chạm lịch sử.
2. **Bước 2 — Rewrite lịch sử có kiểm soát trên bản clone tách biệt:** Sử dụng `git filter-repo --replace-text` để thay đúng chuỗi email cá nhân trong mọi blob lịch sử sang `demo.user@example.test` (hoặc tái tạo lịch sử sạch).
3. **Bước 3 — Xác minh lại toàn bộ `--all`:** Chạy lại audit toàn bộ commits + blobs, bảo đảm `reachableCommitsContainingPersonalEmailCount = 0`, `matchingBlobs = []`, và xóa reflogs cũ + `git gc --prune=now --aggressive`.
4. **Bước 4 — Thẩm định trước khi push:** Chạy lại `bun run lint && bun run test && bun run verify:bundle:production` trên lịch sử mới trước khi bạn quyết định đẩy lên remote.

---

## 7. Chỉ mục Tài liệu (`docs/README.md` & Stitch `README.md`)

- **Đã tạo [`docs/README.md`](../README.md):** Tổng hợp mục lục dự án (Project Overview, Current Architecture, Security, Data Model & D1, Phase 0–1D Plans & Reports, Stitch UI References, Runbooks, Go-Live, Templates), phân biệt rõ **Tài liệu Hiện hành (Current)** và **Tài liệu Lịch sử / Lưu trữ (Historical / Archive)**, không copy nội dung gốc.
- **Đã tạo [`docs/stitch_tdyquiz_uiux_redesign/README.md`](../stitch_tdyquiz_uiux_redesign/README.md):** Liệt kê đủ `25` màn hình Stitch (`14` gốc + `11` mở rộng), phân loại vai trò & thiết bị theo đúng bằng chứng trong `DESIGN.md` (không tự suy diễn), link trực tiếp từng tệp HTML và `DESIGN.md`, ghi rõ chỉ là design references tĩnh và không vào runtime/bundle.
- **Không tạo `docs/architecture/README.md`** (đúng Decision 3).

---

## 8. Di chuyển Architecture UX Audit

- Di chuyển nguyên trạng bằng `git mv`:
  `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` ⟶ `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` (`R100`, giữ nguyên `100%` nội dung).
- Đã cập nhật tham chiếu trong [README.md](../../README.md) và cập nhật assertion tương ứng trong [tests/unit/repoStructureAndBarrel.test.ts](../../tests/unit/repoStructureAndBarrel.test.ts) (root `docs/` chỉ cho phép duy nhất `README.md` và `6` thư mục chuẩn; kiểm tra bắt buộc `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` và `docs/stitch_tdyquiz_uiux_redesign/README.md` tồn tại; không làm suy yếu kiểm định link mà mở rộng kiểm tra link sang cả `docs/README.md` và Stitch `README.md`).

---

## 9. Kết quả Kiểm tra Links (Link Validation)

| Nhóm liên kết / tham chiếu | Tổng số | Hợp lệ | Hỏng | Ghi chú |
|---|---:|---:|---:|---|
| **Current Markdown Links** (`README.md`, `DESIGN.md`, `HANDOFF.md`, `docs/README.md`, Stitch `README.md`, `docs/architecture/*` current, `docs/go-live/*`, `docs/runbooks/*`) | `111` | **`111`** | **`0`** | Bao gồm toàn bộ `25` link HTML trong Stitch README và mọi link trong `docs/README.md` |
| **Current Active Text References tới vị trí cũ** (`stitch_tdyquiz_uiux_redesign/` ở root hoặc `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`) | — | Đã dọn sạch | **`0`** còn sót | Chỉ còn link tương đối hợp lệ `stitch_tdyquiz_uiux_redesign/README.md` đặt bên trong `docs/README.md` |
| **Historical Markdown / Text References** (`CHANGELOG.md`, `HANDOFF.md` Section 1 milestones, `PHASE_0`, `PHASE_1A`, `docs/archive/**`) | `4` MD links + các dòng lịch sử | Giữ nguyên | `0` sửa lịch sử | Bảo toàn nguyên trạng dấu vết lịch sử (`PHASE_1D_DOCS_STITCH_RELOCATION_PLAN.md` có 2 ví dụ regex dạng code `` `[...](...)` `` không phải link thật) |
| **Pre-existing Stitch HTML Export Assets** (bên trong `25` HTML gốc) | — | Giữ nguyên HTML gốc | *(Pre-existing)* | `8` tệp Stitch có chuỗi export thô (`tailwind.config.js`, `uploads/icon-512...`) và demo anchor từ Stitch MCP; không chỉnh sửa để giữ thiết kế gốc |

---

## 10. Production Isolation & Quan sát CSS Artifact

| Tiêu chí | Kết quả thực đo | Ghi chú |
|---|---|---|
| Stitch files trong `dist/` | **`0`** (`stitchOrDocsInDist: []`) | `totalDistFiles = 40` |
| Docs files trong `dist/` | **`0`** | Không có tệp `.md` nào trong `dist/` |
| Stitch / docs trong `dist/sw.js` | **`false`** (`swHasStitchOrDocs: false`) | Workbox precache `46` entries (`37` unique URLs) |
| Worker bundle / imports từ `src/`, `worker/`, `scripts/` | **`0` references** | `verify:bundle:production` PASS (`0` violations) |
| Entry JS `index-*.js` | **`459,70 kB` raw** (`136,14 kB` gzip) | Giữ nguyên kích thước JS của Slice 1C |
| Config & runtime files (`vite.config.ts`, `wrangler*.jsonc`, `worker/`, `shared/`, `migrations/`, `package.json`, `bun.lock`) | **`0` thay đổi** | Đúng phạm vi Slice 1D |

- **Quan sát quan trọng về CSS Artifact (`index-CRMttTtF.css`):**
  - Ở Slice 1C (thời điểm `25` tệp HTML Stitch tạm vắng trên disk), `dist/assets/index-*.css` có kích thước **`50,92 kB` raw** (`9,90 kB` gzip) và `swUniqueKiB = 965,89 KiB`.
  - Sau khi khôi phục `25` tệp HTML vào `docs/stitch_tdyquiz_uiux_redesign/` + tạo `README.md`, `dist/assets/index-CRMttTtF.css` trở về mức **`60,61 kB` raw** (`11,69 kB` gzip, gần bằng đúng `60,50 kB` ở Phase 1B trước khi Stitch biến mất; `swUniqueKiB = 975,36 KiB`) và hash entry JS đổi sang `index-D-iYIBTz.js` (cùng dung lượng `459,70 kB`).
  - **Nguyên nhân đã xác định:** `src/index.css` dòng `1` dùng `@import "tailwindcss";` (Tailwind CSS v4 automatic content detection) mà chưa khai báo `@source not "../docs";`, nên `@tailwindcss/vite` tự động quét các utility class xuất hiện trong `docs/stitch_tdyquiz_uiux_redesign/**/*.html` và `docs/**/*.md` trong lúc build CSS.
  - Theo đúng ràng buộc Slice 1D ("Không tự chỉnh build config ngoài phạm vi"), **chưa chỉnh sửa `src/index.css` hay `vite.config.ts`** trong lượt này; đề xuất xử lý dứt điểm bằng 1 dòng `@source not "../docs";` ở commit CSS tối ưu riêng sau khi chủ dự án duyệt.

---

## 11. Kết quả Kiểm định (`11` Kiểm tra Bắt buộc + `smoke:worker`)

| # | Hạng mục kiểm định | Kết quả | Chi tiết |
|---:|---|---|---|
| 1 | File count (`docs/stitch_tdyquiz_uiux_redesign/`) | **PASS** | `25` tệp `.html` (trước khi tạo `README.md`), sau Commit 4 gồm `25` `.html` + `1` `README.md` |
| 2 | Git blob parity (`30ba08a` vs `HEAD` gốc) | **PASS** | `25/25` Git blob ID trùng khớp `100%` + `25/25` `R100` |
| 3 | SHA-256 comparison (sau Commit 3 `6ec2daa`) | **PASS** | `23 IDENTICAL` + `2 INTENTIONALLY_MODIFIED` (LF-normalized SHA-256) |
| 4 | Privacy scan (Working tree & HEAD) | **PASS** | `0` lần xuất hiện email cá nhân, `0` secrets |
| 5 | Git history privacy audit (`git rev-list --all`) | **`PUSH_BLOCKED`** | `11` commits (`aa93f91` ⟶ `30ba08a`) còn `2` blobs chứa email cá nhân |
| 6 | Markdown link validation | **PASS** | `111/111` current links hợp lệ (`0` hỏng) |
| 7 | Local asset validation | **PASS** | `0` broken current local asset links |
| 8 | `bun run lint` (`tsc --noEmit`) | **PASS** | Exit `0` |
| 9 | `bun run test:unit` | **PASS** | `127/127` tests (`9` suites, `0` fail, `0` skip) |
| 10 | `bun run build:production` | **PASS** | Exit `0` (`vite v8.4.1`, `1.739` modules) |
| 11 | `bun run verify:bundle:production` | **PASS** | Exit `0` (`31` files scanned, `38` sentinels, `0` violations, `0` source maps) |
| 12 | `bun run smoke:worker` *(sanity check)* | **PASS** | Exit `0` (`/api/health` 200, `/api/auth/session` 401/405, `/login` 200) |

---

## 12. Commit Hashes trên Branch `main`

- `c847d0b` — `docs(architecture): finalize phase 1d docs and stitch relocation plan`
- `30ba08a` — `docs(stitch): relocate 25 UI reference screens`
- `6ec2daa` — `chore(privacy): anonymize personal email in stitch mockups`
- `cdb0fb7` — `docs(structure): organize project documentation and stitch references`
- Commit 5 (`docs(architecture): add phase 1d docs and stitch relocation report`) sẽ là commit ngay sau bước xác minh báo cáo này.

---

## 13. Những Điểm Còn Tồn Tại Cần Theo dõi

1. **`PUSH_BLOCKED` — Lịch sử Git trước `6ec2daa`:** `11` commits chứa `2` blobs có email cá nhân (cần thực hiện kế hoạch `git filter-repo` riêng ở Mục 6 sau khi chủ dự án duyệt).
2. **Tailwind CSS v4 content-scan trên `docs/`:** Thêm `@source not "../docs";` vào `src/index.css` ở commit riêng để loại bỏ hoàn toàn ảnh hưởng của `docs/` lên CSS bundle (`~9,69 kB` raw CSS).
3. **`@babel/parser` phantom dependency (từ Slice 1B):** Tiếp tục theo dõi để khai báo tường minh vào `package.json` ở Phase 4A.
4. **Pre-existing Stitch HTML export paths:** Chuỗi asset thô bên trong 8 tệp HTML mẫu giữ nguyên làm tham chiếu gốc từ Stitch MCP.

---

## 14. Kết luận: **`PUSH_BLOCKED`** *(Working Tree & Cấu trúc Slice 1D Hoàn tất / `CONDITIONAL GO` cho Pha tiếp theo)*

- **Working tree & Commit `HEAD` hiện tại:** Hoàn tất trọn vẹn `5/5` quyết định được phê duyệt cho Slice 1D (`25/25` Stitch `R100`, `23 IDENTICAL` + `2 INTENTIONALLY_MODIFIED`, `docs/README.md`, `docs/stitch_tdyquiz_uiux_redesign/README.md`, di chuyển `TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`, cập nhật `README.md`/`DESIGN.md`/`HANDOFF.md`/`repoStructureAndBarrel.test.ts`, `127/127` unit tests PASS).
- **Trạng thái phát hành Git:** **`PUSH_BLOCKED`** — Không được đẩy repository lên remote công khai cho đến khi thực hiện và nghiệm thu kế hoạch dọn lịch sử Git riêng cho `2` blobs lịch sử.
