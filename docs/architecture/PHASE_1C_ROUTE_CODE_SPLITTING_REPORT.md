# PHASE 1C — ROUTE-LEVEL CODE SPLITTING REPORT (`TDYQUIZ`)

- **Ngày hoàn tất:** `2026-12-08` (`UTC+7`)
- **Repository / Branch:** `rinaheart/tdyquiz` · branch `main`
- **Commit chuẩn bị kế hoạch:** `ff1a684` (`docs(architecture): finalize phase 1c route code splitting plan`)
- **Commit triển khai Slice 1C:** `7f10378` (`refactor(router): add route-level code splitting with React.lazy`)
- **Trạng thái nghiệm thu:** **PASS — READY FOR SLICE 1D (`GO`)**

---

## 1. Tóm tắt Thay đổi theo Từng Nhóm

| Nhóm | Phạm vi thay đổi | Tệp tạo mới / chỉnh sửa | Trạng thái |
|---|---|---|---|
| **Step 0 — Plan Revision** | Hiệu đính 18 route entries, bỏ `vite:preloadError` auto-reload & `sessionStorage` flag, tách bạch Initial Network Payload vs Workbox Precache Payload, ghi rõ dự phóng không phải tiêu chí cứng | `docs/architecture/PHASE_1C_ROUTE_CODE_SPLITTING_PLAN.md` | **DONE** (`ff1a684`) |
| **Group 1C-1 — Helper & Teacher Routes** | Tạo module helper lazy-loading và chuyển 5 routes Teacher/Owner sang `lazyNamed`, bọc `<RouteChunkErrorBoundary>` + `<Suspense>` bên trong `<BrowserRouter>` | `src/app/lazyRoute.tsx` (tạo mới), `src/app/router.tsx` (chỉnh sửa) | **DONE** |
| **Group 1C-2 — Student Routes** | Chuyển 7 routes Student sang `lazyNamed`, giữ nguyên `AttemptPage` state/autosave, giữ eager core shell và guards | `src/app/router.tsx` (chỉnh sửa) | **DONE** |
| **Group 1C-3 — Tests & Verification** | Thêm suite AST + unit cho code splitting, chạy kiểm thử trình duyệt Chromium (`360×800`, `390×844`, `1280×800`, PWA offline, chunk retry recovery, `axe-core`) và trọn bộ 7 lệnh regression | `tests/unit/routeCodeSplitting.test.ts` (tạo mới) | **DONE** (`7f10378`) |

- **Các phần giữ nguyên 100% (không chỉnh sửa):** `vite.config.ts`, `package.json`, `bun.lock`, `tsconfig.json`, `src/main.tsx`, `src/App.tsx`, `src/app/providers.tsx`, `src/components/layout/AppShell.tsx`, `src/services/serviceFactory.ts`, `src/utils/autosave*`, `src/utils/persistence*`, `src/pages/**`, `shared/`, `worker/`, `migrations/`, và thư mục Stitch bên ngoài phạm vi.

---

## 2. Danh sách Routes Trước và Sau Khi Tách (`18` Route Entries)

Tổng số entries trong `src/app/router.tsx` là **`18`** (`15` page components + `1` root redirect + `2` path redirects):

| # | Route | Component / Element | Trước Slice 1C | Sau Slice 1C | Vai trò |
|---|---|---|---|---|---|
| 1 | `/` | `RootRedirect` | Eager (inline) | **Keep Eager** | Redirect khởi động |
| 2 | `/login` | `LoginPage` | Static import | **Keep Eager** | Public / Auth entry |
| 3 | `/pending` | `PendingAccessPage` | Static import | **Keep Eager** | Pending / Blocked |
| 4 | `*` | `NotFoundPage` | Static import | **Keep Eager** | Fallback 404 |
| 5 | `/practice` | `<Navigate to="/catalog?mode=practice" />` | Declarative redirect | **Redirect** | Alias Ôn tập |
| 6 | `/exam` | `<Navigate to="/catalog?mode=exam" />` | Declarative redirect | **Redirect** | Alias Thi học phần |
| 7 | `/teacher` | `TeacherDashboardPage` | Static import | **`lazyNamed` (Lazy)** | `teacher`, `owner` |
| 8 | `/teacher/allowlist` | `AllowlistPage` | Static import | **`lazyNamed` (Lazy)** | `teacher`, `owner` |
| 9 | `/teacher/requests` | `AccessRequestsPage` | Static import | **`lazyNamed` (Lazy)** | `teacher`, `owner` |
| 10 | `/teacher/questions` | `QuestionBankPage` | Static import | **`lazyNamed` (Lazy)** | `teacher`, `owner` |
| 11 | `/teacher/setup` | `OwnerSetupPage` | Static import | **`lazyNamed` (Lazy)** | `teacher`, `owner` |
| 12 | `/student` | `StudentDashboardPage` | Static import | **`lazyNamed` (Lazy)** | `student`, `teacher`, `owner` |
| 13 | `/catalog` | `CatalogPage` | Static import | **`lazyNamed` (Lazy)** | `student`, `teacher`, `owner` |
| 14 | `/topic/:topicId` | `TopicPage` | Static import | **`lazyNamed` (Lazy)** | `student`, `teacher`, `owner` |
| 15 | `/attempt/:attemptId` | `AttemptPage` | Static import | **`lazyNamed` (Lazy)** | `student`, `teacher`, `owner` |
| 16 | `/result/:attemptId` | `ResultPage` | Static import | **`lazyNamed` (Lazy)** | `student`, `teacher`, `owner` |
| 17 | `/history` | `HistoryPage` | Static import | **`lazyNamed` (Lazy)** | `student`, `teacher`, `owner` |
| 18 | `/account` | `AccountPage` | Static import | **`lazyNamed` (Lazy)** | `student`, `teacher`, `owner` |

- **Thành phần nền tảng giữ Eager:** `AppErrorBoundary`, `AppProviders`, `OfflineIndicator`, `ProtectedRoute`, `RootRedirect`, `UnauthorizedView`, `LoadingState`.

---

## 3. Cơ chế Xử lý Lỗi Chunk và Xác nhận Không Gây Reload Loop

Kiến trúc tại `src/app/lazyRoute.tsx` vận hành theo luồng tất định:

`dynamic import() lỗi` ⟶ `isChunkLoadError(err)` ⟶ `lazyWithRetry (retry đúng 1 lần sau 150ms nếu là lỗi chunk)` ⟶ `RouteChunkErrorBoundary` ⟶ `UI tiếng Việt (Thử lại / Tải lại trang)`

1. **`isChunkLoadError(error)`:** Chỉ trả `true` cho lỗi tải dynamic module/CSS (`ChunkLoadError`, `Failed to fetch dynamically imported module`, `Importing a module script failed`, `error loading dynamically imported module`, `Loading chunk`, `Loading CSS chunk`, `Unable to preload CSS`). Tuyệt đối không retry lỗi logic runtime (`ReferenceError`, `TypeError` non-fetch, v.v.).
2. **`lazyWithRetry(importer, options?)`:** Thử lại **đúng 1 lần** duy nhất khi lỗi tải chunk, sau đó trả reject sạch cho boundary xử lý — không có vòng lặp vô hạn và không có unhandled rejection.
3. **`lazyNamed(importer, exportName)` + `ChunkRetryContext`:** Bảo toàn nguyên vẹn tên & chữ ký named export của cả `12` Page components; giữ nguyên cùng một `React.lazy` reference giữa các lần render/chuyển câu hỏi bình thường (không gây remount `AttemptPage`). Chỉ thay thế `React.lazy` instance khi tải trước đó thất bại và người dùng chủ động bấm nút **Thử lại** (`retryCount` tăng).
4. **`RouteLoadingFallback`:** Khung `min-h-screen`, nền `#F8FAF8`, spinner `#00443E`, chữ `Đang tải trang...` với `role="status"` và `aria-live="polite"`.
5. **`RouteChunkErrorBoundary`:** Bọc `<React.Suspense>` bên trong `<BrowserRouter>` (dưới `AppProviders`), tự reset lỗi khi `resetKey={location.pathname}` thay đổi. Hiển thị card lỗi chuẩn `DESIGN.md` kèm 2 nút: **Thử lại** (gọi lại importer thất bại) và **Tải lại trang** (chủ động gọi `window.location.reload()` chỉ khi người dùng bấm).
6. **Xác nhận không reload loop:** `src/main.tsx` giữ nguyên 100%, không gắn `vite:preloadError` auto-reload và `src/app/lazyRoute.tsx` không sử dụng `sessionStorage` reload flag (được khóa bởi AST assertion trong `tests/unit/routeCodeSplitting.test.ts`).

---

## 4. Kết quả Unit Tests, Regression 7 Lệnh và Browser E2E

### A. Bộ 7 lệnh Regression Bắt buộc (Chạy tuần tự sau chỉnh sửa cuối cùng)

| # | Lệnh kiểm định | Exit code | Kết quả chi tiết | Thời gian wall-clock |
|---|---|---|---|---|
| 1 | `bun run lint` (`tsc --noEmit`) | `0` | **PASS** (`0` type errors) | `9.873,1 ms` |
| 2 | `bun run test:unit` | `0` | **PASS** (`127/127` tests, `9` suites, `0` fail, `0` skip) | `14.084,2 ms` (`12.910,3 ms` runner) |
| 3 | `bun run test:integration` | `0` | **PASS** (`54/54` tests Miniflare D1/Worker, `0` fail) | `334.254,3 ms` (`333.621,6 ms` runner) |
| 4 | `bun run test` | `0` | **PASS** (`127/127` unit + `54/54` integration = `181/181`) | `335.483,1 ms` |
| 5 | `bun run build:production` | `0` | **PASS** (`vite v8.4.1`, `1.739` modules, `0` chunk warning `>500 kB`) | `9.425,2 ms` |
| 6 | `bun run verify:bundle:production` | `0` | **PASS** (`31/40` files scanned, `38` sentinels, `0` violations, `0` source maps) | `598,8 ms` |
| 7 | `bun run smoke:worker` | `0` | **PASS** (`/api/health` 200, `/api/auth/session` 401/405, unknown `/api/*` 404 JSON, `/login` 200, JS/CSS MIME chuẩn) | `5.565,8 ms` |

- Trong đó `tests/unit/routeCodeSplitting.test.ts` mới thêm **`4/4` tests PASS**: AST check `12` lazy routes & `18` route entries & guards eager & không có `vite:preloadError`/`sessionStorage`, `isChunkLoadError`, `lazyWithRetry`, `lazyNamed` + `RouteLoadingFallback` + `RouteChunkErrorBoundary`.

### B. Trạng thái Browser E2E Tests

- **`bun run test:e2e` (`tests/e2e/browserE2e.ts`):** **BLOCKED_ENV** tại môi trường local hiện tại vì `playwright-core` chưa có trong `tdyquiz/node_modules` hoặc `NODE_PATH` (theo ràng buộc không sửa `package.json` / `bun.lock` và không cài thêm gói trong Slice 1C).
- **Kiểm thử Trình duyệt Thực tế Thay thế (Python Playwright + Chrome `C:\Program Files (x86)\Google\Chrome\Application\chrome.exe` + `axe.min.js`):** Đã chạy trực tiếp trên bản `dist/` production (`127.0.0.1:4173`) và bản demo build độc lập (`127.0.0.1:4174`):
  - **Cold initial load `/login` (SW blocked):** Chỉ tải `index-CidnKvUF.js` (`459.708 bytes`) + `workbox-window.prod.es5-Bd17z0YL.js` (`5.653 bytes`) + `index-CAdq5GqD.css` (`50.923 bytes`); **`0` lazy chunk SV/GV và `0` `MarkdownContent` bị tải ở `/login`**; `0` console error, `0` page error.
  - **Student Isolation & Guards (Demo):** Đăng nhập `sv01@example.test` ⟶ `/student` (`0` chunk Teacher bị tải). Truy cập `/teacher` ⟶ hiển thị màn hình `403` `UnauthorizedView` (`guard403Ok: true`, `guard403NewChunks: []` — không tải chunk Teacher).
  - **Redirects, Deep Link & Back/Forward:** `/practice` ⟶ `/catalog?mode=practice`, `/exam` ⟶ `/catalog?mode=exam` (hard reload OK), `/topic/topic-vars-design` (hard reload OK), `history.back()` ⟶ `/catalog?mode=practice`, `history.forward()` ⟶ `/topic/topic-vars-design`, route `*` ⟶ `NotFoundPage` `404`.
  - **Core `AttemptPage` Flow:** Bắt đầu `/attempt/att-mxdnc9e2-flm8mf` ⟶ chọn Q1 (`a`) ⟶ chuyển Q2 chọn (`d`) ⟶ chờ 2,4s autosave ⟶ **hard reload `/attempt/...`** ⟶ xác nhận cả Q1 (`aria-checked="true"`) và Q2 (`aria-checked="true"`) được bảo toàn nguyên vẹn ⟶ Nộp bài ⟶ `/result/att-mxdnc9e2-flm8mf`.
  - **ChunkLoadError & Retry Recovery:** Chặn `**/assets/AccountPage-*.js` bằng `route.abort("failed")` ⟶ `lazyWithRetry` thử đúng **`2` lần** (1 lần đầu + 1 retry), không loop, không auto-reload, `RouteChunkErrorBoundary` hiển thị *"Không thể tải trang"* cùng 2 nút `Thử lại` và `Tải lại trang`. Gỡ chặn và bấm **Thử lại** ⟶ tải thành công và mở `/account` không cần reload toàn trang. (`0` `demoPageErrors`, `0` `demoConsoleErrors` ngoài 4 log `ERR_FAILED`/`Failed to fetch dynamically imported module` dự kiến của chính kịch bản abort.)

---

## 5. Kết quả Kiểm thử Mobile, Desktop, Mạng Chậm & `axe-core`

| Route / Màn hình | `360×800` Overflow | `390×844` Overflow | `1280×800` Overflow | `axe-core` (WCAG 2.0/2.1 A/AA) |
|---|---|---|---|---|
| `/login` (Production) | `false` (`360/360`) | `false` (`390/390`) | `false` (`1280/1280`) | **`0` vi phạm** (cả 3 viewports) |
| `/student` (Demo) | `false` (`360/360`) | `false` (`390/390`) | `false` (`1280/1280`) | **`0` vi phạm** (`390×844`) |
| `/catalog?mode=exam` (Demo) | — | — | — | **`0` vi phạm** (`390×844`) |
| `/attempt/:attemptId` (Demo) | — | `false` (`390/390`) | — | **`0` vi phạm** (`1280×800`) |
| `/history` (Demo, `360×800` throttled) | `false` (`360/360`) | — | — | — |
| `/teacher` (Demo) | `false` (`360/360`) | `false` (`390/390`) | `false` (`1280/1280`) | **`0` vi phạm** (`390×844` & `1280×800`) |
| `/teacher/allowlist` (Demo) | `false` (`360/360`) | `false` (`390/390`) | `false` (`1280/1280`) | — |
| `/teacher/requests` (Demo) | `false` (`360/360`) | `false` (`390/390`) | `false` (`1280/1280`) | — |
| `/teacher/questions` (Demo) | `false` (`360/360`) | `false` (`390/390`) | `false` (`1280/1280`) | **`0` vi phạm** (`390×844` & `1280×800`) |
| `/teacher/setup` (Demo) | `false` (`360/360`) | `false` (`390/390`) | `false` (`1280/1280`) | — |

- **Ghi chú mạng chậm:** Khi điều tiết Slow 3G (`300ms` latency, `50 KB/s`) mở `/history` (`8,66 kB` raw / `2,78 kB` gzip), chunk tải xong nhanh dưới ngưỡng quan sát selector fallback; hình thức hiển thị `RouteLoadingFallback` (`bg-[#F8FAF8]`, `role="status"`, `aria-live="polite"`, `Đang tải trang...`) được kiểm chứng bằng SSR test trong `routeCodeSplitting.test.ts` và layout `/history` trên `360×800` giữ `scrollWidth = 360`.

---

## 6. Kết quả Kiểm thử PWA Precache & Offline

Kiểm chứng trực tiếp trên bản `dist/` production phục vụ qua `127.0.0.1:4173` với Service Worker kích hoạt (`activeState: "activated"`):

- **Workbox Cache Storage (`workbox-precache-v2-http://127.0.0.1:4173/`):** Chứa **`37` unique URLs** (`46` entries trong `dist/sw.js`, tổng **`965,89 KiB`**), trong đó `missingJsInSw = []` — **100%** các dynamic `.js` chunks của 12 route đều được precache.
- **Offline (`context.set_offline(True)`):**
  - Reload `/login`: **PASS** (hiển thị đầy đủ UI `TdyQuiz`).
  - Deep link `/unknown-offline-route`: **PASS** (hiển thị trang `404`).
  - Deep link `/catalog?mode=exam` khi chưa đăng nhập: **PASS** (`ProtectedRoute` redirect sạch về `/login` từ app shell trong cache, `0` `pageerror`). *(Ghi nhận `3` log `Failed to load resource: net::ERR_FAILED` dự kiến ở console khi trình duyệt thử fetch tài nguyên mạng lúc offline.)*

---

## 7. Bảng So sánh Bundle Metrics Trước và Sau Slice 1C

### A. Tiến trình qua 3 mốc đo Production (`vite v8.4.1`, đơn vị KB = 1.000 bytes, KiB = 1.024 bytes)

| Chỉ số | Baseline (1C-0) | Group 1C-1 (5 Teacher lazy) | Group 1C-2 / Final (12 lazy) | Chênh lệch (Final vs Baseline) |
|---|---:|---:|---:|---|
| **Initial Network JS (`index-*.js`) — Raw** | **`841,04 kB`** | `666,41 kB` | **`459,71 kB`** | **`−381,33 kB` (`−45,34%`)** |
| **Initial Network JS (`index-*.js`) — Gzip** | **`215,65 kB`** | `184,00 kB` | **`136,15 kB`** | **`−79,50 kB` (`−36,87%`)** |
| **Initial Network JS (`index-*.js`) — Brotli** | **`176,24 kB`** | `153,72 kB` | **`116,96 kB`** | **`−59,28 kB` (`−33,64%`)** |
| **JS chunk lớn nhất** | `841,04 kB` | `666,41 kB` | **`459,71 kB`** | Hết cảnh báo Vite `> 500 kB` |
| **Tổng JS toàn bộ (`dist/assets/*.js`) — Raw** | `846,69 kB` | `852,91 kB` | `857,05 kB` | `+10,36 kB` (`+1,22%` wrapper chunks) |
| **Tổng JS toàn bộ (`dist/assets/*.js`) — Gzip** | `217,85 kB` | `226,64 kB` | `238,96 kB` | `+21,11 kB` (`+9,69%`) |
| **Số lượng JS chunks (`dist/assets/*.js`)** | `2` | `10` | **`26`** | `+24` chunks (route + shared async + icons) |
| **Initial CSS (`index-*.css`) — Raw / Gzip / Brotli** | `60,50` / `11,53` / `9,44 kB` | `50,92` / `9,78` / `8,26 kB` | `50,92` / `9,78` / `8,26 kB` | `−9,58 kB` raw (`−15,83%`) |
| **Workbox Precache Payload (chạy nền)** | `22` entries (`13` unique URLs) / `965,13 KiB` | `30` entries (`21` unique URLs) / `961,85 KiB` | **`46` entries (`37` unique URLs) / `965,89 KiB`** | `+0,76 KiB` (`+0,08%`), xa dưới ngưỡng `3 MiB` |

- **Tách bạch thực đo:**
  - **Initial Network Payload** tải lúc mở `/login` giảm gần một nửa (`841,04 kB` ⟶ `459,71 kB` raw; `215,65 kB` ⟶ `136,15 kB` gzip; thực tế network truyền `index` + `workbox-window` = `465.361 bytes` JS + `50.923 bytes` CSS).
  - **Workbox Precache Payload** chạy nền vẫn gần như giữ nguyên (`965,89 KiB` vs `965,13 KiB`) để bảo đảm offline PWA hoạt động trọn vẹn trên mọi route.

### B. Danh sách Chunks Chính Sau Slice 1C (`dist/assets/*.js`)

| Chunk | Raw | Gzip | Brotli | Nhóm |
|---|---:|---:|---:|---|
| `index-CidnKvUF.js` | `459,71 kB` | `136,15 kB` | `116,96 kB` | Core entry + Auth + Guards + Login/Pending/404 |
| `OwnerSetupPage-czdzUTjJ.js` | `101,56 kB` | `19,91 kB` | `17,01 kB` | Teacher/Owner route |
| `MarkdownContent-BmbJOfHx.js` | `60,28 kB` | `18,15 kB` | `16,50 kB` | Shared async (`marked`) cho `Attempt`, `Result`, `QuestionBank` |
| `QuestionBankPage-BcObukQT.js` | `42,23 kB` | `9,73 kB` | `8,68 kB` | Teacher/Owner route |
| `AttemptPage-BPzSSoEM.js` | `31,97 kB` | `8,20 kB` | `7,34 kB` | Student route |
| `CatalogPage-BZZlzH2l.js` | `26,00 kB` | `6,26 kB` | `5,59 kB` | Student route |
| `TopicPage-mgtWUQYZ.js` | `22,53 kB` | `5,93 kB` | `5,32 kB` | Student route |
| `AllowlistPage-ym6Hg68D.js` | `19,86 kB` | `5,25 kB` | `4,68 kB` | Teacher/Owner route |
| `ResultPage-DCBnHUze.js` | `16,06 kB` | `4,44 kB` | `3,95 kB` | Student route |
| `StudentDashboardPage-AWDPXJrB.js` | `15,43 kB` | `3,67 kB` | `3,27 kB` | Student route |
| `AppShell-DjnH0p_u.js` | `14,26 kB` | `4,87 kB` | `4,35 kB` | Shared async shell sau đăng nhập |
| `AccountPage-BaYh9gyc.js` | `11,05 kB` | `3,52 kB` | `3,11 kB` | Student route |
| `TeacherDashboardPage-DB88iSru.js` | `9,71 kB` | `2,30 kB` | `2,03 kB` | Teacher/Owner route |
| `HistoryPage-D9yeaKcc.js` | `8,66 kB` | `2,78 kB` | `2,43 kB` | Student route |
| `AccessRequestsPage-DHlBELPF.js` | `6,65 kB` | `2,51 kB` | `2,25 kB` | Teacher/Owner route |
| `workbox-window.prod.es5-Bd17z0YL.js` | `5,65 kB` | `2,20 kB` | `1,95 kB` | PWA registration |
| `quiz-8UD8apq9.js` + `9` icon chunks nhỏ | `5,15 kB` | `3,10 kB` | `2,80 kB` | Shared async helpers / Lucide icons |

---

## 8. Những Điểm Còn Tồn Tại hoặc Cần Theo Dõi

1. **`@babel/parser` phantom dependency (từ Slice 1B):** Hiện hoạt động nhờ transitive hoisting từ `@vitejs/plugin-react` và chưa khai báo trực tiếp trong `package.json`. Để xử lý ở Phase 4A (hoặc commit bảo trì riêng).
2. **`vite.config.ts` duplicate precache entries:** `dist/sw.js` có `46` entries cho `37` unique URLs do `9` file icon/manifest khớp đồng thời `includeAssets` và `globPatterns`. Chưa đụng `vite.config.ts` trong Slice 1C để giữ nguyên phạm vi PWA; có thể dọn gọn ở Phase cấu hình riêng nếu cần.
3. **Sàn dung lượng entry (`459,71 kB` raw / `136,15 kB` gzip):** Chiếm chủ yếu bởi `firebase/auth`, `react`, `react-dom`, `react-router-dom`. Route splitting đã tách xong phần trang; nếu cần tách vendor chunk thủ công cần đánh giá thêm ở pha tối ưu bundle sau.
4. **Node `playwright-core` cho `bun run test:e2e`:** Máy local hiện có Python Playwright + Chrome + `axe.min.js`, chưa có `playwright-core` trong `tdyquiz/node_modules` (nên `bun run test:e2e` chưa chạy trực tiếp mà đã được xác minh tương đương qua Chrome/Playwright trong lượt này).

---

## 9. Commit Hashes trên Branch `main`

- `ff1a684` — `docs(architecture): finalize phase 1c route code splitting plan`
- `7f10378` — `refactor(router): add route-level code splitting with React.lazy`
- Commit báo cáo này (`docs(architecture): add phase 1c route code splitting report`) sẽ được tạo ngay sau khi xác minh file report.

---

## 10. Đánh giá Sẵn sàng cho Slice 1D: `GO`

- **Phán quyết:** **`GO`** cho **Phase 1 / Slice 1D** (chưa triển khai trong lượt này, chờ chỉ thị phê duyệt tiếp theo).
- **Cơ sở:**
  - `12/12` route mục tiêu đã tách lazy sạch sẽ với `0` thay đổi public interface, `0` rò rỉ Teacher chunk sang Student, `0` mất trạng thái/autosave trên `AttemptPage`, `0` vòng lặp reload.
  - `7/7` lệnh regression bắt buộc PASS hoàn toàn (`181/181` unit + integration tests, `verify:bundle:production` PASS `0` violations, `smoke:worker` PASS).
  - Working tree sạch đối với mọi thay đổi Slice 1C; `package.json`, `bun.lock`, `vite.config.ts`, `migrations/`, `worker/`, `shared/`, và các tệp Stitch ngoài phạm vi giữ nguyên không bị đụng chạm.
