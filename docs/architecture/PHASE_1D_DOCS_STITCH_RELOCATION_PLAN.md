# PHASE 1D — DOCUMENTATION & STITCH ASSETS RELOCATION PLAN (`TDYQUIZ`)

- **Ngày lập kế hoạch:** `2026-12-08` (`UTC+7`)
- **Repository / Branch:** `rinaheart/tdyquiz` · branch `main`
- **HEAD hiện tại:** `3dea8cc` (`3dea8cce962000ea6fb8ac9e55f2286e9d1fcffd`) — `docs(architecture): add phase 1c route code splitting report`
- **Phạm vi lượt này:** **CHỈ AUDIT VÀ LẬP KẾ HOẠCH** cho Phase 1 / Slice 1D — CHƯA di chuyển, xóa, sửa, restore, stage, commit, push hoặc deploy bất kỳ tệp nào.
- **Kết luận chuẩn bị:** **`CONDITIONAL GO`** *(Phát hiện quan trọng: thư mục đích `docs/stitch_tdyquiz_uiux_redesign/` hiện KHÔNG tồn tại trên filesystem; toàn bộ `25/25` tệp Stitch hiện ở trạng thái `MISSING` trên disk nhưng còn nguyên vẹn `100%` trong Git `HEAD`.)*

---

## 1. Git Pre-Check

| Hạng mục kiểm tra | Kết quả thực đo | Trạng thái |
|---|---|---|
| Git branch hiện tại | `main` | **PASS** |
| HEAD hash | `3dea8cce962000ea6fb8ac9e55f2286e9d1fcffd` (`3dea8cc`) | **PASS** |
| Commit `3dea8cc` nội dung | `docs/architecture/PHASE_1C_ROUTE_CODE_SPLITTING_REPORT.md` (`+194` dòng) | **PASS** |
| Commit graph Slice 1C | `3dea8cc` (Phase 1C report) ⟶ `7f10378` (`refactor(router): add route-level code splitting with React.lazy`) ⟶ `ff1a684` (Phase 1C plan) | **PASS** |
| Staging index (`git diff --cached --name-status`) | Rỗng (`0` tệp staged) | **PASS** |
| Git config line endings | `core.autocrlf=true` (lưu ý quan trọng khi đối chiếu SHA-256 raw trên Windows) | **INFO** |
| Non-Stitch code/config changes | `0` thay đổi (`git diff --name-status` ngoài Stitch rỗng) | **PASS** |

### Phân loại toàn bộ thay đổi trong Working Tree (`25` dòng trong `git status --short`)

- **Nhóm A — Slice 1C đã commit (`3` commits):** `ff1a684` (plan), `7f10378` (implementation `src/app/lazyRoute.tsx`, `src/app/router.tsx`, `tests/unit/routeCodeSplitting.test.ts`), `3dea8cc` (report).
- **Nhóm B — Thao tác Stitch tồn tại trước Slice 1D (ĐÃ BIẾN ĐỔI thành Bất thường Nhóm D):** Ở thời điểm pre-check Slice 1C (`01:56`), `docs/stitch_tdyquiz_uiux_redesign/` từng tồn tại ở trạng thái untracked cùng `25` dòng `D stitch_tdyquiz_uiux_redesign/...`. Tại thời điểm audit Slice 1D (`02:35`), **`docs/stitch_tdyquiz_uiux_redesign/` không còn tồn tại trên disk**, chỉ còn `25` dòng `D` ở nguồn cũ.
- **Nhóm C — Tạo mới trong lượt chuẩn bị này:** Duy nhất `docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_PLAN.md` (untracked).
- **Nhóm D — Thay đổi ngoài phạm vi / cần giải trình trước khi triển khai:** Sự biến mất của thư mục đích `docs/stitch_tdyquiz_uiux_redesign/` trên filesystem sau khi xóa nguồn `stitch_tdyquiz_uiux_redesign/`. Không có bất kỳ thay đổi ngoài phạm vi nào khác trong `src/`, `worker/`, `shared/`, `tests/`, `migrations/`, `package.json`, `bun.lock`, hay `vite.config.ts`.

---

## 2. Trạng thái Thực tế của Thao tác Di chuyển Stitch

### 2.1. Đối chiếu 2 vị trí & ngoài Repository

| Vị trí kiểm tra | Trạng thái trên Filesystem | Số tệp thực tế | Ghi chú |
|---|---|---:|---|
| Nguồn cũ: `tdyquiz/stitch_tdyquiz_uiux_redesign/` | `oldFsExists = false` (bị Git đánh dấu `D` cho `25` tệp) | `0` | Còn nguyên `25/25` tệp (`470.920 bytes`) trong Git `HEAD` (`3dea8cc`) |
| Đích mới: `tdyquiz/docs/stitch_tdyquiz_uiux_redesign/` | **Không tồn tại trên filesystem** | `0` | Trước đó từng xuất hiện untracked ở pre-check `01:56`, nay không có trên disk |
| Ngoài repo (read-only): `D:\Project\GAntigravity\Projects_Active\TdyCompany\TdyQuiz\screenshot\stitch_tdyquiz_uiux_redesign\` | Tồn tại ngoài Git repo | `6` `.html` | Bản snapshot cũ chưa đầy đủ, **không** phải bộ `25` màn hình đầy đủ |

- **Khẳng định an toàn dữ liệu:** Toàn bộ **`25/25` tệp HTML Stitch gốc (`470.920 bytes`) vẫn còn nguyên vẹn 100% trong lịch sử Git `HEAD` (`3dea8cc`)**; không xảy ra mất dữ liệu vĩnh viễn.

### 2.2. Kiểm tra An toàn Nội dung trên Toàn bộ `25` Blobs trong `HEAD`

Quét tự động toàn bộ `25` tệp HTML lưu tại `HEAD:stitch_tdyquiz_uiux_redesign/**`:

- **Secrets / Credentials / Infra:**
  - `0` Google/Firebase API keys.
  - `0` Private keys dạng PEM hoặc tệp tài khoản dịch vụ Firebase Admin.
  - `0` Bearer/JWT tokens.
  - `0` GitHub/OpenAI tokens, `.env`, `.dev.vars`, hoặc D1 local `.sqlite`/`.db`.
- **Cấu trúc tệp & bất thường:**
  - Định dạng: `25/25` tệp `.html` (UTF-8).
  - `0` tệp ẩn (`.DS_Store`, `.env`, ...), `0` tệp `0 byte`, `0` khác biệt hoa/thường tên tệp, `0` tệp trùng tên khi lowercase, `0` binary không rõ nguồn, `0` executables, `0` tệp `> 2 MB` (kích thước từ `9.887 bytes` đến `35.911 bytes`), `0` `node_modules` hoặc cache.
- **Các điểm cần lưu ý minh bạch cho chủ dự án:**
  1. **Địa chỉ email trong HTML mockup (`12` chuỗi email):**
     - `10` email sinh viên giả lập miền `@huemed-univ.edu.vn` (`241010001@...`, ..., `email123@...`, `owner@...`).
     - `1` email nội bộ mẫu `tam.nm@tdyquiz.edu.vn`.
     - `1` địa chỉ Gmail cá nhân (`tdy***@gmail.com`) xuất hiện trong mockup ở `stitch_tdyquiz_uiux_redesign/04_Lịch sử/code.html` và `stitch_tdyquiz_uiux_redesign/owner_02_accept_list/code.html` *(đã tồn tại sẵn trong `HEAD` từ các commit trước).*
  2. **Tên miền CDN tham chiếu ngoài:** `cdn.tailwindcss.com`, `fonts.googleapis.com`, `fonts.gstatic.com`, `lh3.googleusercontent.com` (ảnh avatar mẫu trong HTML tĩnh).
  3. **Liên kết asset nội bộ hỏng có sẵn từ lúc export Stitch:** Một số file (`03b`, `03c`, `03d`, `owner_01`–`owner_05`) có các chuỗi export thô như `485363937ff1e56e===../../tailwind.config.js` và `55c59cdaac2791ad===../../uploads/icon-512-aa6ade.png` đã tồn tại từ `HEAD`.

---

## 3. Bảng SHA-256 Comparison Đầy đủ (`25/25` Tệp)

- **Tổng kết đối chiếu `HEAD` vs Filesystem đích (`docs/stitch_tdyquiz_uiux_redesign/`):**
  - `HEAD` count: **`25`** (`470.920 bytes`) · Đích filesystem count: **`0`** (`0 bytes`)
  - **`IDENTICAL`: `0`** · **`MISSING`: `25`** · **`MODIFIED`: `0`** · **`EXTRA`: `0`**

| # | File nguồn trong HEAD | File đích hiện tại | Loại file | Kích thước (bytes) | SHA-256 (`HEAD`) | Kết quả |
|---:|---|---|---|---:|---|---|
| 1 | `stitch_tdyquiz_uiux_redesign/00_Đăng nhập_TdyQuiz/code.html` | `—` (không tồn tại) | `.html` | `13.481` | `29ba8fa424400c43963d28030ddc11846cc6c5692fabd3f9a3538e83e16be247` | **MISSING** |
| 2 | `stitch_tdyquiz_uiux_redesign/00b_dang_ky_cho_duyet/code.html` | `—` (không tồn tại) | `.html` | `10.079` | `6c6ae27ca906b37db8c7895320f4e5c772a77bda7727f42cf82e751858ce0152` | **MISSING** |
| 3 | `stitch_tdyquiz_uiux_redesign/01_Tổng quan/code.html` | `—` (không tồn tại) | `.html` | `21.439` | `b4346288d9ae37ebcfbec7976d98e2afe0041b34489b68aeb46b53cde52f1037` | **MISSING** |
| 4 | `stitch_tdyquiz_uiux_redesign/02_Khóa học/code.html` | `—` (không tồn tại) | `.html` | `24.430` | `ee327e9ea5c45dc8c8eec5e39bbd582e7cf39cff68faa364b23aee99928eb9c1` | **MISSING** |
| 5 | `stitch_tdyquiz_uiux_redesign/02a_khoa_hoc_on_tap/code.html` | `—` (không tồn tại) | `.html` | `15.308` | `65c52d6dbb78a6c5f18d0e88e4d468ec200d51858dd61c40097b7fad9a02bfbd` | **MISSING** |
| 6 | `stitch_tdyquiz_uiux_redesign/02b_kiem_tra_tong_hop/code.html` | `—` (không tồn tại) | `.html` | `13.352` | `48cca104882dc32aeec815288d7904af57ce1d6ee8f76e328a8c7d2651fbe319` | **MISSING** |
| 7 | `stitch_tdyquiz_uiux_redesign/03_Làm bài/code.html` | `—` (không tồn tại) | `.html` | `18.937` | `fc2c46b908bc7deb16e0678af131e688da00b0c8f91dfc587e13816deb0f13fd` | **MISSING** |
| 8 | `stitch_tdyquiz_uiux_redesign/03b_lam_bai_truc_tiep/code.html` | `—` (không tồn tại) | `.html` | `15.789` | `e2c99ebc47413b7f744f89c278f1f148048ee8c7691ebb4036d4e55321e39032` | **MISSING** |
| 9 | `stitch_tdyquiz_uiux_redesign/03c_bang_cau_hoi_nop_bai/code.html` | `—` (không tồn tại) | `.html` | `15.724` | `8ae314e40cd2ddc2b382c44987891658b5a09fcfdbd70aee6663ab2364f54f40` | **MISSING** |
| 10 | `stitch_tdyquiz_uiux_redesign/03d_ket_qua_giai_thich/code.html` | `—` (không tồn tại) | `.html` | `17.345` | `adb4ab29b4216f5b5610cf1a3e49c44e18330cf10b448cc5226cf144aa3be4c5` | **MISSING** |
| 11 | `stitch_tdyquiz_uiux_redesign/03e_ket_qua_kiem_tra/code.html` | `—` (không tồn tại) | `.html` | `10.690` | `d05972dfde520880849c843bdbc1e41635f6d5ad1a08030be130eba3237d2750` | **MISSING** |
| 12 | `stitch_tdyquiz_uiux_redesign/04_Lịch sử/code.html` | `—` (không tồn tại) | `.html` | `14.841` | `2b30c9f61774d48ac1e8fd9c47f4033928ef141010df2b736667bf590f648b4b` | **MISSING** |
| 13 | `stitch_tdyquiz_uiux_redesign/05_Tài khoản/code.html` | `—` (không tồn tại) | `.html` | `16.911` | `f3c8f93dbec4421ee935cacf42c78c6f25ffbe7294a37c6fcaf55857c7015981` | **MISSING** |
| 14 | `stitch_tdyquiz_uiux_redesign/06_trang_thai_he_thong/code.html` | `—` (không tồn tại) | `.html` | `10.170` | `feb7d2273276e240b4c7361b8087047c2f57871e35f03647e3b0567f2a3da080` | **MISSING** |
| 15 | `stitch_tdyquiz_uiux_redesign/desktop_01_sv_on_tap_kiem_tra/code.html` | `—` (không tồn tại) | `.html` | `18.179` | `116fa14d69f6b7b75ab8b8fca8153202afbd565d358de76e62d5af14cc0e3fde` | **MISSING** |
| 16 | `stitch_tdyquiz_uiux_redesign/desktop_02_gv_lhp_3_cap/code.html` | `—` (không tồn tại) | `.html` | `21.761` | `85cfe0a573ae2ff267198bff59bb38570ed210ffd7a116137c09782c39a8757a` | **MISSING** |
| 17 | `stitch_tdyquiz_uiux_redesign/owner_01_tong_quan/code.html` | `—` (không tồn tại) | `.html` | `34.659` | `d8cc661a53f66cdf642fc28fd729ff9c9f3f310bf917cdc0f295c195ace68902` | **MISSING** |
| 18 | `stitch_tdyquiz_uiux_redesign/owner_02_accept_list/code.html` | `—` (không tồn tại) | `.html` | `31.437` | `377ae7a7e9c3768ea2fed019ce73d0cd5958f0bb837286ab659ef7f074d29fa7` | **MISSING** |
| 19 | `stitch_tdyquiz_uiux_redesign/owner_03_cho_duyet/code.html` | `—` (không tồn tại) | `.html` | `27.162` | `fef287bcc7644337a07e26330e527c642a90e03a6ba529564854bfcb6488fbfc` | **MISSING** |
| 20 | `stitch_tdyquiz_uiux_redesign/owner_03b_phe_duyet/code.html` | `—` (không tồn tại) | `.html` | `15.330` | `05b4d48c57931b2e510204253bcbae281edfcb9403c1b03170b17def606a1eb1` | **MISSING** |
| 21 | `stitch_tdyquiz_uiux_redesign/owner_04_cau_hoi/code.html` | `—` (không tồn tại) | `.html` | `29.686` | `e72ad13d26364385f69350e6f571784f44db523c2ad2fc9c98be3c54ef36e947` | **MISSING** |
| 22 | `stitch_tdyquiz_uiux_redesign/owner_04b_nhap_cau_hoi/code.html` | `—` (không tồn tại) | `.html` | `9.887` | `13c2257f98527b67e22ca87c8f0b39fe352d94f18b52161f3af2744eff7a0d5d` | **MISSING** |
| 23 | `stitch_tdyquiz_uiux_redesign/owner_05_thiet_lap/code.html` | `—` (không tồn tại) | `.html` | `35.911` | `bcdc82e9e007261dfb3ccbf973d6ef6d4bc2734c0ca000ef404e262185be9e39` | **MISSING** |
| 24 | `stitch_tdyquiz_uiux_redesign/owner_05b_hoc_phan_bai_hoc/code.html` | `—` (không tồn tại) | `.html` | `12.447` | `53b10de02090ab8ececa6a6d65b5ed3e2cc0a37a0af03ea5a32dddbddf399875` | **MISSING** |
| 25 | `stitch_tdyquiz_uiux_redesign/owner_05c_lhp_phan_quyen_3_cap/code.html` | `—` (không tồn tại) | `.html` | `15.965` | `70d4b74a2e1e94a18d3434c9d7ca03fc0d510547bc986b146347bfd6259ad392` | **MISSING** |

**Đề xuất xử lý tình trạng `MISSING` (chờ chủ dự án chọn, chưa tự thực hiện):**
- **Phương án A (Khuyến nghị):** Khi Slice 1D được phê duyệt, khôi phục có kiểm soát đúng `25` tệp từ `HEAD` về `stitch_tdyquiz_uiux_redesign/` rồi dùng `git mv` di dời sang `docs/stitch_tdyquiz_uiux_redesign/` ⟶ đối chiếu lại `25/25` Git blob hash (`git hash-object`) & nội dung LF/UTF-8 khớp `100%` với `HEAD`, đồng thời bảo toàn lịch sử rename `R100` trong Git.
- **Phương án B:** Nếu chủ dự án đang giữ bản `docs/stitch_tdyquiz_uiux_redesign/` (hoặc bản cập nhật mới) ở vị trí khác ngoài repo, cung cấp đường dẫn để kiểm tra SHA-256 trước khi copy vào `docs/stitch_tdyquiz_uiux_redesign/`.
- **Phương án C:** Nếu chủ dự án chủ đích muốn xóa vĩnh viễn bộ `25` file Stitch khỏi repo, xác nhận rõ để ghi nhận xóa có chủ đích (không khuyến nghị vì làm gãy tài liệu tham chiếu của `DESIGN.md`).

---

## 4. Danh mục Tài liệu Hiện có (`52` Tệp — `4` Root `.md` + `48` Tệp trong `docs/`)

Toàn bộ tài liệu hiện có được phân loại đầy đủ vào `8` nhóm `A`–`H` (không đề xuất xóa bất kỳ tài liệu lịch sử nào):

### A. Product / Project Overview (`3` tệp)
| Tên file | Vị trí hiện tại | Mục đích | Trạng thái | Trùng lặp | Duy trì |
|---|---|---|---|---|---|
| `README.md` | Root (`tdyquiz/README.md`) | Điểm vào chính của repo, hướng dẫn cài đặt, scripts, UI Stitch & chỉ mục `docs/` | `current` | Không | **Có** (cập nhật links ở 1D) |
| `HANDOFF.md` | Root (`tdyquiz/HANDOFF.md`) | Tóm tắt bàn giao phiên làm việc, thông số hạ tầng & tham chiếu Stitch | `current` | Giao thoa nhẹ với `README.md` ở phần tóm tắt | **Có** (cập nhật link Stitch ở 1D) |
| `PROJECT_OVERVIEW.md` | `docs/architecture/PROJECT_OVERVIEW.md` | Tổng quan mục tiêu, đối tượng sử dụng & phạm vi MVP | `current` | Tóm tắt nền tảng | **Có** |

### B. Requirements & Architecture (`6` tệp)
| Tên file | Vị trí hiện tại | Mục đích | Trạng thái | Trùng lặp | Duy trì |
|---|---|---|---|---|---|
| `ARCHITECTURE.md` | `docs/architecture/ARCHITECTURE.md` | Kiến trúc tổng thể Frontend React + Cloudflare Worker + D1 | `current` | Không | **Có** |
| `API_CONTRACT.md` | `docs/architecture/API_CONTRACT.md` | Đặc tả toàn bộ endpoint `/api/*` & mã trạng thái | `current` | Không | **Có** |
| `ARCHITECTURE_DECISION_RECORD.md` | `docs/architecture/ARCHITECTURE_DECISION_RECORD.md` | Nhật ký ADR (Phase B.0.2) | `current` / baseline ADR | Không | **Có** |
| `FREE_TIER_OPTIONS.md` | `docs/architecture/FREE_TIER_OPTIONS.md` | Nghiên cứu giới hạn Free Tier Cloudflare & Firebase Spark | `current` | Không | **Có** |
| `TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` | `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` | Báo cáo Audit kiến trúc 3 cấp, thi tổng hợp & chuẩn hóa UI/UX | `historical` / reference | Nằm ở root `docs/` | **Có** (xem xét chuyển vào `docs/architecture/`) |
| `PRODUCTION_REQUIREMENTS.md` | `docs/archive/PRODUCTION_REQUIREMENTS.md` | Yêu cầu nghiệp vụ & kỹ thuật giai đoạn chuyển đổi Production | `historical` | Đã chốt vào `API_CONTRACT` / `PRODUCTION_SECURITY_MODEL` | **Có** (archive) |

### C. Security & Authentication (`1` tệp current + historical trong archive)
| Tên file | Vị trí hiện tại | Mục đích | Trạng thái | Trùng lặp | Duy trì |
|---|---|---|---|---|---|
| `PRODUCTION_SECURITY_MODEL.md` | `docs/architecture/PRODUCTION_SECURITY_MODEL.md` | Mô hình bảo mật, Auth JWT, RBAC, fail-closed & rate limits | `current` | Không | **Có** |

### D. Data Model & D1 Migrations (`4` tệp)
| Tên file | Vị trí hiện tại | Mục đích | Trạng thái | Trùng lặp | Duy trì |
|---|---|---|---|---|---|
| `DATA_MODEL.md` | `docs/architecture/DATA_MODEL.md` | Mô hình dữ liệu & lưu trữ Demo/Production | `current` | Không | **Có** |
| `D1_MIGRATION_STANDARDIZATION_PLAN.md` | `docs/architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md` | Chuẩn hóa quy trình D1 migration forward-only | `current` | Không | **Có** |
| `questions-template.csv` | `docs/templates/questions-template.csv` | Mẫu CSV chuẩn nhập câu hỏi hàng loạt | `current` | Định dạng mẫu | **Có** |
| `questions-template.json` | `docs/templates/questions-template.json` | Mẫu JSON chuẩn nhập câu hỏi hàng loạt | `current` | Định dạng mẫu | **Có** |

### E. Development Roadmap & Release History (`7` tệp)
| Tên file | Vị trí hiện tại | Mục đích | Trạng thái | Trùng lặp | Duy trì |
|---|---|---|---|---|---|
| `CHANGELOG.md` | Root (`tdyquiz/CHANGELOG.md`) | Nhật ký thay đổi theo phiên bản & lịch sử đồng bộ Stitch | `current` (append-only) | Không | **Có** |
| `PRODUCTION_ROADMAP.md` | `docs/archive/PRODUCTION_ROADMAP.md` | Lộ trình chuyển đổi Production ban đầu | `historical` (superseded bởi Phase 0–1) | Không | **Có** (archive) |
| `GO_LIVE_ACCEPTANCE_MATRIX.md` | `docs/go-live/GO_LIVE_ACCEPTANCE_MATRIX.md` | Ma trận nghiệm thu `GL-01` ⟶ `GL-45` | `current` (go-live baseline) | Không | **Có** |
| `GO_LIVE_BASELINE_AUDIT.md` | `docs/go-live/GO_LIVE_BASELINE_AUDIT.md` | Kiểm toán baseline trước Go-Live | `historical` | Không | **Có** |
| `GO_LIVE_HARDENING_REPORT.md` | `docs/go-live/GO_LIVE_HARDENING_REPORT.md` | Báo cáo hardening Go-Live | `historical` | Không | **Có** |
| `GO_LIVE_READINESS_REPORT.md` | `docs/go-live/GO_LIVE_READINESS_REPORT.md` | Báo cáo mức độ sẵn sàng Go-Live | `current` (go-live baseline) | Không | **Có** |
| `GO_LIVE_RELEASE_GATES.md` | `docs/go-live/GO_LIVE_RELEASE_GATES.md` | Bộ tiêu chuẩn cổng phát hành CI/Release | `current` | Không | **Có** |

### F. Phase Implementation Plans & Reports (`22` tệp — Bảo toàn toàn bộ)
- **Đang thực thi (Tái cấu trúc Phase 0–1 trong `docs/architecture/` — `6` tệp + file plan 1D này):**
  - `PHASE_0_RESTRUCTURING_BASELINE.md` (`current` baseline)
  - `PHASE_1A_TEST_LAYER_SEPARATION.md` (`historical` / Slice 1A report)
  - `PHASE_1B_EXTRACTION_PLAN.md` (`historical` / Slice 1B plan)
  - `PHASE_1B_SHARED_LAYER_EXTRACTION.md` (`historical` / Slice 1B report)
  - `PHASE_1C_ROUTE_CODE_SPLITTING_PLAN.md` (`historical` / Slice 1C plan)
  - `PHASE_1C_ROUTE_CODE_SPLITTING_REPORT.md` (`current` / Slice 1C report)
- **Lịch sử các Phase trước (`16` tệp trong `docs/archive/`, tất cả đều `historical`, giữ nguyên 100%):**
  - `ARCHITECTURE_OPTIONS.md`, `DATA_MODEL_PROPOSAL.md`, `DEMO_QA_REPORT.md`, `GL43_IMPLEMENTATION_REPORT.md`, `GL44_IMPLEMENTATION_REPORT.md`, `GL45_IMPLEMENTATION_REPORT.md`, `MVP_COMPLETION_REPORT.md`, `PHASE_B0_1_REVIEW_REPORT.md`, `PHASE_B0_2_REVIEW_REPORT.md`, `PHASE_B1_1_1_CONSISTENCY_FIX_REPORT.md`, `PHASE_B1_1_AUTH_RUNTIME_HARDENING_REPORT.md`, `PHASE_C0_1_VERIFICATION_CLOSURE_REPORT.md`, `PHASE_C0_2_IMPORT_CONCURRENCY_HARDENING_REPORT.md`, `PHASE_C0_FINAL_HARDENING_REPORT.md`, `SLICE_0_1_HARDENING_REPORT.md`, `SLICE_1A_AUTH_RUNTIME_REPORT.md`.

### G. UI/UX Design References (`1` tệp `DESIGN.md` + `25` màn hình Stitch)
| Tên file | Vị trí hiện tại | Mục đích | Trạng thái | Trùng lặp | Duy trì |
|---|---|---|---|---|---|
| `DESIGN.md` | Root (`tdyquiz/DESIGN.md`) | Đặc tả Design System TdyQuiz & bảng ánh xạ 25 màn hình Stitch | `current` | Không | **Có** (cập nhật tham chiếu đường dẫn ở 1D) |
| `stitch_tdyquiz_uiux_redesign/**` (`25` HTML) | `HEAD:stitch_tdyquiz_uiux_redesign/` (`MISSING` trên disk đích) | Kho tham chiếu HTML `25` màn hình Stitch Mobile + Desktop | `current` design reference | Không | **Có** (khôi phục & `git mv` về `docs/stitch_tdyquiz_uiux_redesign/`) |

### H. Operations, Deployment & Troubleshooting (`8` tệp trong `docs/runbooks/`)
| Tên file | Vị trí hiện tại | Mục đích | Trạng thái | Trùng lặp | Duy trì |
|---|---|---|---|---|---|
| `DEMO_GUIDE.md` | `docs/runbooks/DEMO_GUIDE.md` | Hướng dẫn kiểm thử Demo Mode | `current` | Không | **Có** |
| `STAGING_DEPLOYMENT_RUNBOOK.md` | `docs/runbooks/STAGING_DEPLOYMENT_RUNBOOK.md` | Hướng dẫn deploy Staging & chạy `load:test:staging` | `current` | Không | **Có** |
| `PRODUCTION_DEPLOYMENT_RUNBOOK.md` | `docs/runbooks/PRODUCTION_DEPLOYMENT_RUNBOOK.md` | Hướng dẫn cấu hình & deploy `quiz.tdy.io.vn` | `current` | Không | **Có** |
| `PRODUCTION_RELEASE_RUNBOOK.md` | `docs/runbooks/PRODUCTION_RELEASE_RUNBOOK.md` | Quy trình Cutover, Smoke Check & Rollback | `current` | Không | **Có** |
| `PRODUCTION_OPERATIONS_RUNBOOK.md` | `docs/runbooks/PRODUCTION_OPERATIONS_RUNBOOK.md` | Sổ tay vận hành hàng ngày | `current` | Không | **Có** |
| `PRODUCTION_MONITORING_RUNBOOK.md` | `docs/runbooks/PRODUCTION_MONITORING_RUNBOOK.md` | Giám sát Workers/D1 & xử lý sự cố `429`/`413`/`503` | `current` | Không | **Có** |
| `PRODUCTION_BACKUP_RESTORE_RUNBOOK.md` | `docs/runbooks/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md` | Sao lưu & phục hồi D1 | `current` | Không | **Có** |
| `QUESTION_BANK_100_STAGING_ACCEPTANCE.md` | `docs/runbooks/QUESTION_BANK_100_STAGING_ACCEPTANCE.md` | Quy trình nghiệm thu 100 câu hỏi trên Staging | `current` | Không | **Có** |

---

## 5. Broken Links và References Cần Cập nhật

### 5.1. Điểm truy cập chính tới bộ Stitch References
1. **`README.md`** (dòng `8`, `75`–`83`, `183`–`189`, `190`–`213`) là điểm điều hướng trung tâm dẫn vào cả `DESIGN.md`, thư mục Stitch và toàn bộ `docs/`.
2. **`DESIGN.md`** (dòng `269`, `288`) là đặc tả chính ánh xạ trực tiếp `25` màn hình Stitch với từng route thật của ứng dụng.

### 5.2. Tổng hợp Markdown Links toàn Repo
- Quét toàn bộ tệp `.md`: `32/32` liên kết nội bộ dạng `[...](...)` hiện là **`VALID`** (`0` link hỏng ở thời điểm audit).

### 5.3. Tham chiếu văn bản tới `stitch_tdyquiz_uiux_redesign/` (`11` vị trí)

| File | Dòng | Nội dung tham chiếu | Phân loại xử lý ở Slice 1D |
|---|---:|---|---|
| `README.md` | `80` | Cây thư mục trỏ `stitch_tdyquiz_uiux_redesign/` ở root | **Cần cập nhật** ⟶ `docs/stitch_tdyquiz_uiux_redesign/` |
| `README.md` | `184` | Mục 8 trỏ `stitch_tdyquiz_uiux_redesign/` | **Cần cập nhật** ⟶ `docs/stitch_tdyquiz_uiux_redesign/` (kèm link tới `README.md` trong thư mục) |
| `DESIGN.md` | `269` | Tiêu đề cột bảng `Màn hình Stitch (stitch_tdyquiz_uiux_redesign/)` | **Cần cập nhật** ⟶ `docs/stitch_tdyquiz_uiux_redesign/` |
| `DESIGN.md` | `288` | Tiêu đề cột bảng Companion Project | **Cần cập nhật** ⟶ `docs/stitch_tdyquiz_uiux_redesign/` |
| `HANDOFF.md` | `46` | Mô tả lưu `25` tệp HTML trong `stitch_tdyquiz_uiux_redesign/` | **Cần cập nhật** hoặc bổ sung chú thích đường dẫn mới `docs/stitch_tdyquiz_uiux_redesign/` |
| `HANDOFF.md` | `76` | `tdyquiz/stitch_tdyquiz_uiux_redesign/` (`25` màn hình) | **Cần cập nhật** ⟶ `tdyquiz/docs/stitch_tdyquiz_uiux_redesign/` |
| `CHANGELOG.md` | `10`, `66`, `125` | Nhật ký lịch sử các bản phát hành trước | **Giữ nguyên lịch sử** (chỉ ghi chú đường dẫn mới ở mục changelog Slice 1D) |
| `docs/architecture/PHASE_0_RESTRUCTURING_BASELINE.md` | `265` | Kế hoạch Phase 0 từng ghi phương án mẫu `docs/design/stitch/` | **Giữ nguyên lịch sử** |
| `docs/architecture/PHASE_1A_TEST_LAYER_SEPARATION.md` | `155` | Báo cáo Phase 1A nhắc next step Slice 1D | **Giữ nguyên lịch sử** |

### 5.4. Tham chiếu tới `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` (`8` vị trí)
- Nếu quyết định di dời `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` ⟶ `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`:
  - **Cần cập nhật:** `README.md` (dòng `75`, `193`), và `tests/unit/repoStructureAndBarrel.test.ts` (dòng `59`–`65` đang whitelist `'TDYQUIZ_ARCHITECTURE_UX_AUDIT.md'` ở root `docs/`).
  - **Giữ nguyên lịch sử:** `CHANGELOG.md:92`, `HANDOFF.md:39`, `PHASE_0_RESTRUCTURING_BASELINE.md:265, 297`, `PHASE_1A_TEST_LAYER_SEPARATION.md:155`.

### 5.5. Asset paths nội bộ trong `25` tệp HTML Stitch (Pre-existing)
- Các tệp HTML Stitch gốc là **bản export tĩnh từ Stitch MCP**, không phải trang runtime của app. Trong đó có sẵn `8` tệp (`03b`, `03c`, `03d`, `owner_01`–`owner_05`) chứa chuỗi tham chiếu export của Stitch (`485363937ff1e56e===../../tailwind.config.js`, `55c59cdaac2791ad===../../uploads/icon-512-aa6ade.png`) và các link giả lập (`/catalog?mode=review`, `/overview`, `/dashboard`, `/results/1042`, ...).
- **Khuyến nghị:** Không tự ý sửa nội dung bên trong `25` tệp HTML để giữ nguyên `100%` SHA-256 byte-for-byte với thiết kế Stitch gốc.

---

## 6. Production Isolation Audit

Kiểm tra qua `vite.config.ts`, `wrangler.jsonc`, `wrangler.production.jsonc`, cây import AST `src/` + `worker/`, scripts và artifact `dist/` thực tế:

| Tiêu chí kiểm tra | Kết quả thực đo | Bằng chứng xác minh |
|---|---|---|
| Nằm trong Vite root? | Có nằm trong thư mục repo root `tdyquiz/`, nhưng **không nằm trong entry graph** | Entry `index.html` ⟶ `src/main.tsx` |
| Nằm trong `publicDir`? | **Không** | Vite dùng `publicDir` mặc định `public/`; Stitch & `docs/` không nằm trong `public/` |
| Có được copy qua `vite.config.ts`? | **Không** | Plugin `copy-unbundled-src-assets` (`vite.config.ts:302`–`320`) chỉ copy `src/assets/` ⟶ `dist/src/assets/` |
| Có import từ `src/`, `worker/`, `scripts/`? | **Không (`0` references)** | Quét toàn bộ `.ts`, `.tsx`, `.js`, `.json`, `.yml` ra `codeOrConfigDocsRefs: []` |
| Có xuất hiện trong `dist/`? | **Không (`0` tệp)** | Quét toàn bộ thư mục `dist/` ra `distStitchOrDocsHits: []` |
| Có ảnh hưởng PWA precache (`dist/sw.js`)? | **Không** | `swHasStitchOrDocs: false`; Workbox `globPatterns` chỉ quét trong `dist/` |
| Có bị Wrangler upload lên Cloudflare? | **Không** | `wrangler.jsonc` & `wrangler.production.jsonc` cấu hình `main: "./worker/index.ts"` và `assets.directory: "./dist"` |

- **Kết luận:** Thư mục `docs/` và `docs/stitch_tdyquiz_uiux_redesign/` hoàn toàn cô lập khỏi production bundle, Worker bundle, PWA precache và Cloudflare Workers deployment.

---

## 7. Cấu trúc Thư mục Đích Đề xuất

Giữ cấu trúc phẳng, tối giản, không tạo thêm thư mục trống không có nội dung (`docs/product/`, `docs/development/`, `docs/deployment/` không cần thiết vì `docs/architecture/` và `docs/runbooks/` đang hoạt động rõ ràng):

```text
tdyquiz/
├── README.md                                  # Cập nhật cây thư mục + link tới docs/ & Stitch
├── DESIGN.md                                  # Cập nhật đường dẫn bảng ánh xạ sang docs/stitch_tdyquiz_uiux_redesign/
├── HANDOFF.md                                 # Cập nhật đường dẫn tham chiếu Stitch
├── CHANGELOG.md                               # Giữ nguyên lịch sử cũ; thêm mục Slice 1D nếu cần
└── docs/
    ├── README.md                              # (Đề xuất tạo) Mục lục trung tâm docs/, phân rõ Current vs Historical
    ├── architecture/                          # Tài liệu kiến trúc current & kế hoạch/báo cáo Phase 0–1
    │   ├── TDYQUIZ_ARCHITECTURE_UX_AUDIT.md   # (Tùy chọn theo QĐ #2: dời từ docs/ vào architecture/)
    │   ├── API_CONTRACT.md
    │   ├── ARCHITECTURE.md
    │   ├── ARCHITECTURE_DECISION_RECORD.md
    │   ├── D1_MIGRATION_STANDARDIZATION_PLAN.md
    │   ├── DATA_MODEL.md
    │   ├── FREE_TIER_OPTIONS.md
    │   ├── PRODUCTION_SECURITY_MODEL.md
    │   ├── PROJECT_OVERVIEW.md
    │   └── PHASE_0 / 1A / 1B / 1C / 1D ...
    ├── go-live/                               # Ma trận nghiệm thu & cổng phát hành Go-Live
    ├── runbooks/                              # 8 sổ tay vận hành, staging, deploy, backup, demo
    ├── templates/                             # Mẫu CSV & JSON import câu hỏi
    ├── archive/                               # 16 tài liệu lịch sử các phase trước (bảo toàn 100%)
    └── stitch_tdyquiz_uiux_redesign/          # Đích lưu 25 tệp HTML Stitch
        ├── README.md                          # (Đề xuất tạo) Chỉ mục 25 màn hình, mapping Route ↔ Screen ID ↔ DESIGN.md
        └── <25 thư mục màn hình>/code.html
```

- **Đánh giá 3 tệp README điều hướng:**
  1. **`docs/stitch_tdyquiz_uiux_redesign/README.md` — NÊN TẠO:** Liệt kê bảng `25` màn hình Stitch (Mobile + Desktop + Owner), tên thư mục, thiết bị, và ánh xạ sang route ứng dụng + `../../DESIGN.md`, không chỉnh sửa bất kỳ nội dung HTML gốc nào.
  2. **`docs/README.md` — ĐỀ XUẤT TẠO (cùng cập nhật unit test):** Làm mục lục chính của `docs/`, phân biệt rõ tài liệu **Current (Đang hiệu lực)** vs **Historical / Archive (Lịch sử)** và trỏ thẳng vào `stitch_tdyquiz_uiux_redesign/README.md`. *(Lưu ý: tạo `docs/README.md` bắt buộc cập nhật điều kiện kiểm tra root `docs/` trong `tests/unit/repoStructureAndBarrel.test.ts:60`–`65`.)*
  3. **`docs/architecture/README.md` — KHÔNG CẦN TẠO:** Sẽ trùng lặp trực tiếp với `docs/README.md` và Mục 9 của `README.md`.

---

## 8. Danh sách File Dự kiến Thay đổi (Khi được Phê duyệt Slice 1D)

| Nhóm | File | Hành động | Điều kiện phụ thuộc |
|---|---|---|---|
| **1D-1** | `stitch_tdyquiz_uiux_redesign/**` (`25` tệp) ⟶ `docs/stitch_tdyquiz_uiux_redesign/**` (`25` tệp) | Khôi phục từ `HEAD` & `git mv` sang `docs/stitch_tdyquiz_uiux_redesign/` | Theo QĐ #1 |
| **1D-2** | `docs/stitch_tdyquiz_uiux_redesign/README.md` | Tạo mới (chỉ mục 25 màn hình Stitch) | Theo QĐ #3 |
| **1D-2** | `docs/README.md` | Tạo mới (mục lục `docs/` Current vs Historical) | Theo QĐ #3 |
| **1D-2** | `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` ⟶ `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` | `git mv` (tùy chọn) | Theo QĐ #2 |
| **1D-2** | `README.md`, `DESIGN.md`, `HANDOFF.md` | Cập nhật đường dẫn `docs/stitch_tdyquiz_uiux_redesign/` (và `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` nếu chuyển) | Theo QĐ #1, #2, #5 |
| **1D-2** | `tests/unit/repoStructureAndBarrel.test.ts` | Cập nhật kiểm tra cấu trúc `docs/` (`README.md`, `stitch_tdyquiz_uiux_redesign/`, `architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`) và link check | Bắt buộc nếu QĐ #2 hoặc #3 bật |
| **1D-3** | `docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_REPORT.md` | Tạo mới báo cáo nghiệm thu Slice 1D | Sau khi pass kiểm định |

- **KHÔNG sửa:** `src/**`, `worker/**`, `shared/**`, `migrations/**`, `package.json`, `bun.lock`, `vite.config.ts`, `wrangler*.jsonc`, `CHANGELOG.md` (các dòng lịch sử), `docs/archive/**`.

---

## 9. Thứ tự Implementation (3 Nhóm Nhỏ)

### Group 1D-1 — Khôi phục có kiểm soát & Hoàn tất Relocation `25` Tệp Stitch
- **Files:** `25` tệp tại `stitch_tdyquiz_uiux_redesign/**` ⟶ `docs/stitch_tdyquiz_uiux_redesign/**`.
- **Hành động:**
  1. Khôi phục tạm `25` tệp từ `HEAD` về `stitch_tdyquiz_uiux_redesign/` bằng `git checkout HEAD -- stitch_tdyquiz_uiux_redesign` *(chỉ thực hiện khi đã có quyết định phê duyệt QĐ #1)*.
  2. Thực thi `git mv stitch_tdyquiz_uiux_redesign docs/stitch_tdyquiz_uiux_redesign` để Git ghi nhận rename `R100`.
  3. Chạy kiểm tra SHA-256 (so sánh cả raw SHA-256 / LF-normalized SHA-256 và `git hash-object` blob ID với `HEAD` — lưu ý `core.autocrlf=true` trên Windows có thể chuyển `\n` thành `\r\n` trên disk khi checkout, trong khi Git blob ID vẫn trùng `100%`).
- **Rủi ro:** `core.autocrlf=true` làm khác SHA-256 raw nếu file gốc dùng LF ⟶ xử lý bằng cách kiểm tra cả Git blob hash (`git hash-object`) lẫn LF-normalized SHA-256 đạt `25/25 IDENTICAL`.
- **Verify:** `git diff --cached -M --name-status` hiện đủ `25` dòng `R100`, `0` missing, `0` extra, `0` deleted không khớp.
- **Rollback:** `git reset HEAD -- stitch_tdyquiz_uiux_redesign docs/stitch_tdyquiz_uiux_redesign` và đưa về trạng thái trước đó.

### Group 1D-2 — Chuẩn hóa Điều hướng Tài liệu, Cập nhật Links & Unit Test Cấu trúc
- **Files:** `docs/stitch_tdyquiz_uiux_redesign/README.md`, `docs/README.md` (nếu duyệt), `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` (nếu duyệt di chuyển), `README.md`, `DESIGN.md`, `HANDOFF.md`, `tests/unit/repoStructureAndBarrel.test.ts`.
- **Hành động:** Viết index tài liệu, `git mv` file audit nếu duyệt, cập nhật chính xác các tham chiếu hiện hành (không sửa dòng lịch sử ở `CHANGELOG.md`, `PHASE_0`, `PHASE_1A`), và đồng bộ assertion trong `repoStructureAndBarrel.test.ts`.
- **Rủi ro:** Hỏng test cấu trúc `repoStructureAndBarrel.test.ts` nếu quên cập nhật rule cho `docs/README.md`, `docs/stitch_tdyquiz_uiux_redesign/` hoặc file audit.
- **Verify:** Chạy script validate toàn bộ Markdown links (`0` broken links) + `bun run lint` + `bun run test:unit`.
- **Rollback:** Revert riêng các file Markdown và `repoStructureAndBarrel.test.ts`.

### Group 1D-3 — Production Isolation Check, Regression & Báo cáo Slice 1D
- **Files:** `docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_REPORT.md`.
- **Hành động:** Chạy `bun run build:production`, `bun run verify:bundle:production`, xác minh `dist/` và `dist/sw.js` có `0` tài liệu/Stitch, audit staging, rồi viết & commit báo cáo Slice 1D.
- **Verify:** Checklist Mục 10 đạt `100%`.

---

## 10. Test Plan Dự kiến

| Hạng mục kiểm định | Cách thực hiện | Tiêu chí đạt |
|---|---|---|
| File-count comparison | Đếm đệ quy `docs/stitch_tdyquiz_uiux_redesign/` vs `HEAD` | Đúng **`25`** tệp `.html` |
| SHA-256 & Blob parity | So sánh `git rev-parse HEAD:<src>` vs `git hash-object <dst>` & LF-normalized SHA-256 | **`25/25 IDENTICAL`** (`0` missing, `0` extra, `0` unexpected modified) |
| Link validation | Quét mọi liên kết `[...](...)` và tham chiếu `stitch_tdyquiz_uiux_redesign/` trong toàn bộ `.md` | `0` broken markdown links; `0` tham chiếu hiện hành còn trỏ nhầm vị trí cũ |
| Missing local asset detection | Quét `README.md`, `DESIGN.md`, `HANDOFF.md`, `docs/README.md`, `docs/stitch_tdyquiz_uiux_redesign/README.md` | Mọi link tới `docs/...`, `DESIGN.md`, `stitch_tdyquiz_uiux_redesign/...` tồn tại trên filesystem |
| Sensitive-file scan | Regex kiểm tra secrets/keys/tokens/`.env` trong toàn bộ file thay đổi | `0` secrets; `0` `.env`/`.dev.vars`/`.db` |
| Git staged-file audit | `git diff --cached -M --name-status` | Không dùng `git add -A`/`.`, chỉ file Slice 1D; `25` file Stitch là `R100` |
| TypeScript & Unit tests | `bun run lint` & `bun run test:unit` | Exit `0` (bảo đảm `repoStructureAndBarrel.test.ts` pass) |
| Production build & isolation | `bun run build:production` + `bun run verify:bundle:production` + quét `dist/` & `dist/sw.js` | Exit `0`, `0` violations, `0` tài liệu/`stitch` trong `dist/` & `sw.js`, `0` dependency mới |
| D1 integration / Worker smoke | Không bắt buộc nếu không chạm `worker/`, `shared/`, `migrations/`, `wrangler*.jsonc` (tùy chọn chạy `smoke:worker` làm sanity check) | Không có thay đổi runtime/Worker nào trong Slice 1D |

---

## 11. Git Commit Strategy

- **Tuyệt đối KHÔNG dùng** `git add -A` hoặc `git add .`; **KHÔNG push**, **KHÔNG deploy**.
- **Commit 0 (khuyến nghị trước khi triển khai):**
  - `git add docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_PLAN.md`
  - `git commit -m "docs(architecture): finalize phase 1d docs and stitch relocation plan"`
- **Commit 1 (Implementation Slice 1D):**
  - Stage tường minh các file đã duyệt (`stitch_tdyquiz_uiux_redesign/...` + `docs/stitch_tdyquiz_uiux_redesign/...` sau `git mv`, `docs/stitch_tdyquiz_uiux_redesign/README.md`, `docs/README.md` nếu tạo, `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` nếu chuyển, `README.md`, `DESIGN.md`, `HANDOFF.md`, `tests/unit/repoStructureAndBarrel.test.ts`).
  - Xác nhận `git diff --cached -M --name-status` ghi nhận đủ `25` rename `R100`.
  - `git commit -m "docs(structure): relocate stitch ui references and normalize docs index"`
- **Commit 2 (Report Slice 1D):**
  - Stage duy nhất `docs/architecture/PHASE_1D_DOCS_STITCH_RELOCATION_REPORT.md`.
  - `git commit -m "docs(architecture): add phase 1d docs and stitch relocation report"`

---

## 12. Risks và Rollback

| Rủi ro | Mức độ | Biện pháp phòng ngừa | Rollback |
|---|---|---|---|
| **Mất đồng bộ thư mục đích Stitch (`25` tệp đang `MISSING` trên disk)** | **Cao** | Dừng tại Plan Mode, kiểm chứng `25/25` vẫn nguyên trong `HEAD`, yêu cầu chủ dự án chọn Phương án A/B/C ở QĐ #1 trước khi đụng working tree | `git reset HEAD` + khôi phục từ `HEAD` |
| **Gãy `tests/unit/repoStructureAndBarrel.test.ts`** | **Trung bình** | Test đang khóa cứng root `docs/` chỉ cho phép `TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` & 5 thư mục cũ ⟶ bắt buộc cập nhật lockstep cùng Group 1D-2 | Revert `repoStructureAndBarrel.test.ts` |
| **Windows `core.autocrlf=true` làm sai khác SHA-256 raw** | **Trung bình** | Đối chiếu đồng thời `git hash-object` blob ID (`HEAD` vs đích) và SHA-256 chuẩn hóa LF | Dùng blob ID của Git làm chuẩn |
| **Email cá nhân (`tdy***@gmail.com`) trong 2 HTML mockup lịch sử** | **Thấp–TB** | Báo cáo minh bạch ở QĐ #4 để chủ dự án quyết định giữ nguyên byte-for-byte hay tách commit ẩn danh hóa riêng | Không tự sửa trong bước 1D |
| **Đứt gãy link tài liệu ở `README.md` / `DESIGN.md`** | **Thấp** | Chạy script kiểm tra link toàn bộ `.md` sau Group 1D-2 | Sửa lại path hoặc `git revert` commit 1D |

---

## 13. Các Điểm Cần Chủ Dự Án Quyết Định

Trước khi phê duyệt triển khai Slice 1D, đề nghị chủ dự án xác nhận **5 điểm sau**:

1. **Xử lý `25` tệp Stitch đang `MISSING` trên filesystem (`docs/stitch_tdyquiz_uiux_redesign/` hiện không tồn tại):**
   - **Option A (Khuyến nghị):** Khôi phục `25/25` tệp nguyên bản từ `HEAD` về nguồn cũ rồi dùng `git mv` sang `docs/stitch_tdyquiz_uiux_redesign/`, bảo đảm `25/25` Git blob parity và lịch sử rename `R100`.
   - **Option B:** Bạn đang giữ thư mục Stitch đã di chuyển (hoặc có chỉnh sửa mới) ở đường dẫn khác ⟶ cung cấp đường dẫn để kiểm tra SHA-256 trước khi đưa vào `docs/stitch_tdyquiz_uiux_redesign/`.
   - **Option C:** Bạn chủ đích xóa vĩnh viễn bộ `25` HTML Stitch khỏi repository.
2. **Di chuyển `docs/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md` ⟶ `docs/architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md`:**
   - Có đồng ý di chuyển cùng với cập nhật `README.md` và `tests/unit/repoStructureAndBarrel.test.ts` không? (Khuyến nghị: **Có**, giúp root `docs/` gọn hẳn.)
3. **Các file mục lục (`README.md`) cần tạo:**
   - Đồng ý tạo **`docs/stitch_tdyquiz_uiux_redesign/README.md`** và **`docs/README.md`** (kèm cập nhật `tests/unit/repoStructureAndBarrel.test.ts`), và **không** tạo `docs/architecture/README.md` (tránh trùng lặp)?
4. **Chuỗi email cá nhân (`tdy***@gmail.com`) trong 2 mockup `04_Lịch sử/code.html` và `owner_02_accept_list/code.html` (đã có sẵn ở `HEAD`):**
   - Giữ nguyên byte-for-byte với `HEAD` (khuyến nghị cho Slice 1D để bảo toàn `100%` SHA-256 parity) hay muốn thay bằng email giả lập ở commit riêng sau Slice 1D?
5. **Phạm vi cập nhật link tham chiếu:**
   - Chỉ cập nhật các tài liệu hiện hành (`README.md`, `DESIGN.md`, `HANDOFF.md`) và giữ nguyên các tài liệu lịch sử (`CHANGELOG.md`, `PHASE_0_RESTRUCTURING_BASELINE.md`, `PHASE_1A_TEST_LAYER_SEPARATION.md`)?

---

## 14. Kết luận: `CONDITIONAL GO`

- **Phán quyết:** **`CONDITIONAL GO`** cho **Phase 1 / Slice 1D**.
- **Lý do chưa thể `GO` thẳng ngay trên working tree hiện tại:** Thao tác di chuyển trước đó không hoàn tất trên disk — nguồn cũ `stitch_tdyquiz_uiux_redesign/` đã bị xóa trong working tree (`25` dòng `D`), nhưng thư mục đích `docs/stitch_tdyquiz_uiux_redesign/` hiện cũng **không tồn tại** (`25/25 MISSING` trên filesystem). Toàn bộ `25` tệp vẫn an toàn `100%` trong `HEAD` (`3dea8cc`).
- **Điều kiện chuyển sang `GO`:** Ngay khi bạn chốt 5 quyết định ở Mục 13 (đặc biệt Phương án A khôi phục + `git mv` từ `HEAD`), quá trình triển khai Slice 1D có thể tiến hành ngay, an toàn `100%` và hoàn toàn không ảnh hưởng production bundle.
