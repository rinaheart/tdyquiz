# PHASE 1C — ROUTE-LEVEL CODE SPLITTING PLAN (`TDYQUIZ`)

- **Ngày lập kế hoạch:** `2026-12-08` (`UTC+7`)
- **Repository / Branch:** `rinaheart/tdyquiz` · branch `main`
- **HEAD hiện tại:** `9e297b9` (`docs(architecture): add phase 1b shared layer extraction report`)
- **Phạm vi:** Chuẩn bị thiết kế & audit toàn diện cho **Phase 1 / Slice 1C (Route-level `React.lazy` Code Splitting)** — CHƯA sửa source code, `package.json`, `bun.lock`, `migrations/`, hoặc `vite.config.ts`.
- **Kết luận chuẩn bị:** **CONDITIONAL GO**

---

## 1. Git Pre-Check

| Hạng mục kiểm tra | Kết quả thực đo | Trạng thái |
|---|---|---|
| Git branch hiện tại | `main` | **PASS** |
| HEAD & 3 commits Slice 1B | `9e297b9` (Phase 1B report) ⟶ `f150eef` (Slice 1B impl) ⟶ `f2606eb` (Phase 1B plan); trước đó là 3 commits Slice 1A (`74e9413`, `481d382`, `aa93f91`) | **PASS** |
| Working tree | Sạch (`STATUS_LINES=0`) | **PASS** |
| Secrets / `.env` / `.dev.vars` / D1 local tracked | `TRACKED_SENSITIVE_COUNT=0` | **PASS** |

---

## 2. Kết quả Rà soát Tồn đọng từ Slice 1B

### A. `MissingImportLessonError`
- **Khai báo chính xác:** `shared/types/question.ts:89`:
  ```ts
  export interface MissingImportLessonError {
    rowNumber: number;
    externalCode: string;
    topic: string;
  }
  ```
- **Bản chất:** Là TypeScript **`interface`** thuần (type-only), **không** phải runtime `class`/value.
- **Consumers & cách export:**
  - `shared/types/question.ts:100` (`QuestionImportPreview.missingLessons?: MissingImportLessonError[]`)
  - `shared/types/index.ts` re-export `export type * from './question'`
  - `src/services/mock/mockDataService.ts:37, 1840`
  - `worker/services/questionImportService.ts:3, 60, 259`
- **Đánh giá:** Việc đặt `MissingImportLessonError` trong `shared/types/question.ts` và export qua `export type *` hoàn toàn hợp lệ, không cần chỉnh sửa.

### B. `@babel/parser`
- **Kiểm tra `package.json` & `bun.lock`:** `@babel/parser` **CHƯA được khai báo trực tiếp** trong `package.json` (`0` kết quả); hiện là transitive dependency `@babel/parser@7.29.17` trong `bun.lock:83` được kéo vào thông qua `@vitejs/plugin-react` ⟶ `@babel/core@7.29.17` / `@babel/traverse@7.29.17`.
- **Khả năng chạy sau `bun install --frozen-lockfile`:** Hoạt động được trên thiết lập Bun hoist mặc định hiện nay, **nhưng là phantom dependency có rủi ro gãy ngầm** nếu `@vitejs/plugin-react` nâng phiên bản bỏ `@babel/*` hoặc cài với `nodeLinker: "isolated"`.
- **Đề xuất khắc phục (chưa tự thêm trong lượt chuẩn bị):** Bổ sung khai báo tường minh `"@babel/parser": "^7.29.17"` (và `@babel/types` nếu cần type) vào `devDependencies` của `package.json` khớp bản đang khóa trong `bun.lock` (`0 USD/tháng`) ở Phase 4A hoặc commit bảo trì riêng sau khi chủ dự án duyệt.

### C. Unit Test Failure ở Group 2 (`task-1112`)
- **Truy xuất log lịch sử (`task-1112.log`):** Tệp log chỉ còn `14` dòng tổng kết (`tests 119 / pass 118 / fail 1 / duration_ms 13115.9148`) vì lệnh chạy nền lúc đó pipe qua `Select-String -Pattern "^ℹ "` nên làm mất tên test case cụ thể và error stack trace. *(Ghi nhận trung thực giới hạn log lịch sử; từ nay trở đi tránh lọc pipe trực tiếp làm mất stderr/chi tiết failure.)*
- **Chạy kiểm chứng `bun run test:unit` `5` lần tuần tự (`123` tests/lần):**

| Lượt chạy | Exit code | Tests / Pass / Fail / Skip | Runner `duration_ms` | Wall-clock (`ms`) |
|---|---|---|---|---|
| Lần 1 | `0` | `123` / `123` / `0` / `0` | `4.064,52ms` | `4.416ms` |
| Lần 2 | `0` | `123` / `123` / `0` / `0` | `6.493,04ms` | `7.029ms` |
| Lần 3 | `0` | `123` / `123` / `0` / `0` | `4.490,99ms` | `4.928ms` |
| Lần 4 | `0` | `123` / `123` / `0` / `0` | `5.771,35ms` | `6.140ms` |
| Lần 5 | `0` | `123` / `123` / `0` / `0` | `4.266,29ms` | `4.660ms` |

- **Kết luận:** **5/5 PASS** (`615/615`, `0` fail). Rất có thể lỗi ở `task-1112` xuất phát từ timing flakiness dưới tải CPU cao (`13,1s`, chậm gấp `~3×` mức trung bình), không phải bug logic; cần theo dõi thêm nếu test runner bị chậm bất thường.

---

## 3. Danh sách Đầy đủ Routes (`src/app/router.tsx` — `18` Route Entries)

Kiểm tra toàn bộ `src/main.tsx`, `src/App.tsx` (`AppErrorBoundary`), `src/app/providers.tsx` (`AppProviders`), `src/app/router.tsx`, `src/components/layout/AppShell.tsx`, `src/services/serviceFactory.ts`:

- **Phân rã chuẩn xác `18` route entries:** `15` page components (`3` core eager: `LoginPage`, `PendingAccessPage`, `NotFoundPage` + `12` lazy: `5` Teacher/Owner + `7` Student) + `1` root redirect (`/` ⟶ `RootRedirect`) + `2` path redirects (`/practice`, `/exam`).

| Route | Component | Import type hiện tại | Role | Initial load necessity | Lazy candidate | Risk |
|---|---|---|---|---|---|---|
| `/` | `RootRedirect` | Inline trong `router.tsx` | Any | **Bắt buộc sớm** (điều hướng khởi động) | **No (Keep eager)** | Low |
| `/login` | `LoginPage` (`24,4 KB`) | Static named | Public | **Cao** (màn hình đầu khi chưa đăng nhập) | **No (Keep eager)** | Low |
| `/pending` | `PendingAccessPage` (`22,1 KB`) | Static named | Pending / Blocked / New | **Cao** (redirect ngay từ `ProtectedRoute` khi chưa active) | **No (Keep eager)** | Low |
| `*` | `NotFoundPage` (`1,4 KB`) | Static named | Any | Nhỏ (`1,4 KB`), fallback 404 tức thì | **No (Keep eager)** | Low |
| `/practice` | `<Navigate to="/catalog?mode=practice" />` | Declarative redirect | Student+ | Lightweight redirect | **N/A** | Low |
| `/exam` | `<Navigate to="/catalog?mode=exam" />` | Declarative redirect | Student+ | Lightweight redirect | **N/A** | Low |
| `/teacher` | `TeacherDashboardPage` (`15,0 KB`) | Static named | `teacher`, `owner` | Chỉ cần sau login GV | **Yes (Nhóm B — ưu tiên #1)** | Low |
| `/teacher/allowlist` | `AllowlistPage` (`34,1 KB`) | Static named | `teacher`, `owner` | Chỉ cần khi mở Accept List | **Yes (Nhóm B — ưu tiên #1)** | Low |
| `/teacher/requests` | `AccessRequestsPage` (`12,4 KB`) | Static named | `teacher`, `owner` | Chỉ cần khi duyệt yêu cầu | **Yes (Nhóm B — ưu tiên #1)** | Low |
| `/teacher/questions` | `QuestionBankPage` (`57,5 KB`) | Static named | `teacher`, `owner` | Nặng (`57,5 KB` + `marked` + `PaginationBar`) | **Yes (Nhóm B — ưu tiên #1)** | Low–Med |
| `/teacher/setup` | `OwnerSetupPage` (`55,2 KB`) | Static named | `teacher`, `owner` | Nặng nhất (`55,2 KB` + `3` tabs `hierarchy/` = `613,9 KB` reachable) | **Yes (Nhóm B — ưu tiên #1)** | Low–Med |
| `/student` | `StudentDashboardPage` (`23,7 KB`) | Static named | `student`, `teacher`, `owner` | Cần sau login SV | **Yes (Nhóm C)** | Low–Med |
| `/catalog` | `CatalogPage` (`55,8 KB`) | Static named | `student`, `teacher`, `owner` | Nặng (`55,8 KB` Ôn tập + Kiểm tra) | **Yes (Nhóm C)** | Low–Med |
| `/topic/:topicId` | `TopicPage` (`38,5 KB`) | Static named | `student`, `teacher`, `owner` | Chỉ cần khi mở bài học | **Yes (Nhóm C)** | Low |
| `/attempt/:attemptId` | `AttemptPage` (`50,8 KB`) | Static named | `student`, `teacher`, `owner` | Nặng (`50,8 KB` + `marked` + `autosave`), cốt lõi thi | **Yes (Nhóm C)** | **High** (bảo toàn autosave/state) |
| `/result/:attemptId` | `ResultPage` (`27,8 KB`) | Static named | `student`, `teacher`, `owner` | Chỉ cần sau nộp bài / xem kết quả (`marked`) | **Yes (Nhóm C)** | Low–Med |
| `/history` | `HistoryPage` (`15,7 KB`) | Static named | `student`, `teacher`, `owner` | Trang phụ trợ lịch sử | **Yes (Nhóm C)** | Low |
| `/account` | `AccountPage` (`17,4 KB`) | Static named | `student`, `teacher`, `owner` | Trang tài khoản cá nhân | **Yes (Nhóm C)** | Low |

**Thành phần Nhóm A (Core — TUYỆT ĐỐI giữ eager, không lazy-load):**
- `src/main.tsx` (`createRoot`, `registerSW`), `src/App.tsx` (`AppErrorBoundary`, `OfflineIndicator`), `src/app/providers.tsx` (`AppProviders`), `src/services/serviceFactory.ts`, `src/services/production/firebaseAuthService.ts`, `src/app/router.tsx` (`ProtectedRoute`, `RootRedirect`, `UnauthorizedView`), `src/components/common/StateViews.tsx` (`LoadingState`), `src/components/layout/AppShell.tsx` (dùng chung cho mọi trang đã đăng nhập).

---

## 4. Dependency & Import Graph (Theo Route & Nhóm)

Kết quả phân tích graph AST thực tế từ `src/` + `shared/` (chỉ tính value imports):

- **`TEACHER_ONLY` (`10` tệp — `299,5 KB` source độc quyền):** `TeacherDashboardPage.tsx`, `AllowlistPage.tsx`, `AccessRequestsPage.tsx`, `QuestionBankPage.tsx`, `OwnerSetupPage.tsx`, `hierarchy/StudentClassesTab.tsx`, `hierarchy/CoursesLessonsTab.tsx`, `hierarchy/CourseSectionsTab.tsx`, `PaginationBar.tsx`, `utils/pagination.ts`.
- **`STUDENT_ONLY` (`8` tệp — `239,8 KB` source độc quyền):** `StudentDashboardPage.tsx`, `CatalogPage.tsx`, `TopicPage.tsx`, `AttemptPage.tsx`, `ResultPage.tsx`, `HistoryPage.tsx`, `AccountPage.tsx`, `utils/autosave.ts`.
- **`SHARED_TEACHER_STUDENT` (`40` tệp — `462,0 KB` source):** `AppProviders`, `AppShell`, `FirebaseAuthService`, `ApiDataService`, `serviceFactory`, `ModalDialog`, `ConfirmDialog`, `StateViews`, `TdyQuizLogo`, `PWAInstallButton`, `utils/{autosaveQueue,persistence,format,accountMetrics}`, và `shared/**`.
- **External library isolation (`marked`):** Thư viện Markdown `marked` + `MarkdownContent.tsx` **CHỈ được import ở 3 routes**: `AttemptPage`, `ResultPage`, `QuestionBankPage`. Khi tách lazy cả 3 route này, `marked` tự động tách khỏi initial JS bundle.
- **Lưu ý kiến trúc `AppShell`:** Hiện `AppShell` được render bên trong từng Page component chứ không phải nested layout route (`<Outlet />`). Trong Slice 1C **không** refactor sang `<Outlet />` để tránh đụng vào `AppShell` và giữ nguyên cấu trúc `<ProtectedRoute>`.

---

## 5. Bundle Baseline Thực đo (`bun run build:production`)

Phân biệt rạch ròi hai nhóm dung lượng khi đánh giá Slice 1C:
- **Initial Network Payload (Tải mạng ban đầu):** Tập script/CSS cần thiết để boot `/` hoặc `/login` ở lần truy cập đầu tiên trước khi Service Worker tiếp quản.
- **Workbox Precache Payload (Dung lượng precache chạy nền):** Tập toàn bộ tài nguyên tĩnh và dynamic JS chunks khớp `globPatterns` (`**/*.js`) được Workbox tải ngầm để bảo đảm khả năng chạy offline.

Đo trực tiếp trên thư mục `dist/` hiện hành (tạo bởi `vite v8.4.1`, `1.738` modules, `vite-plugin-pwa@2.0.0`):

| Metric | Hiện tại | Ghi chú chi tiết |
|---|---:|---|
| Tổng JS chưa nén | **`846,69 kB`** (`dist/assets/`) | `index-tov_6s2N.js` (`841,04 kB`) + `workbox-window.prod.es5-Bd17z0YL.js` (`5,65 kB`); thêm `2` tệp SW ở root `dist/`: `sw.js` (`2,80 kB`) + `workbox-835c8c05.js` (`21,86 kB`) |
| Tổng JS gzip | **`217,85 kB`** (`dist/assets/`) | `215,65 kB` + `2,20 kB` (Node zlib; Vite báo `217,16 kB` + `2,20 kB`) |
| Tổng JS brotli | **`178,19 kB`** (`dist/assets/`) | `176,24 kB` + `1,95 kB` |
| Initial JS chưa nén | **`841,04 kB`** | `dist/assets/index-tov_6s2N.js` (`821,33 KiB`) |
| Initial JS gzip | **`215,65 kB`** | Vite reporter: `217,16 kB` |
| Initial JS brotli | **`176,24 kB`** | `172,11 KiB` |
| JS chunk lớn nhất | **`841,04 kB`** | Chính là `dist/assets/index-tov_6s2N.js` (toàn bộ 15 pages đang gom chung) |
| Số lượng JS chunks | **`2`** (`dist/assets/`) | Cộng `2` file SW runtime ở `dist/` (`sw.js`, `workbox-835c8c05.js`) |
| CSS ban đầu | **`60,50 kB`** raw | `11,53 kB` gzip (`11,68 kB` Vite) · `9,44 kB` brotli (`dist/assets/index-nV71IVI6.css`) |
| PWA precache entries | **`22` entries** | Gồm `13` unique URLs (9 icon/manifest hiện đang khớp cả `includeAssets` lẫn `globPatterns` trong `vite.config.ts`) |
| PWA precache size | **`965,13 KiB`** | Khớp báo cáo VitePWA (tổng các tệp unique trong manifest precache) |

---

## 6. Route Splitting Strategy

1. **Giữ Eager (`Core + Auth + Entry`):** `AppProviders`, `RootRedirect`, `ProtectedRoute`, `UnauthorizedView`, `LoginPage`, `PendingAccessPage`, `NotFoundPage`, `OfflineIndicator`. Bảo đảm **0 waterfall** khi khởi động ở `/` hoặc `/login`, và **0 flash nội dung trái quyền** vì `ProtectedRoute` vẫn chạy đồng bộ trước khi render bất kỳ route con lazy nào.
2. **Lazy-load toàn bộ `5` Teacher/Owner routes (Nhóm B)** và **`7` Student routes (Nhóm C)** qua `React.lazy` từ một helper nhẹ `src/app/lazyRoute.tsx`:
   - **Tương thích Named Exports:** Cả `12` page components đều đang dùng named exports (`export function QuestionBankPage`, v.v.). Tạo helper `lazyNamed(importer, exportName)` bọc `React.lazy(() => lazyWithRetry(importer).then((m) => ({ default: m[exportName] })))` ⟶ **không cần đổi chữ ký export** của bất kỳ Page component hay test nào đang import các trang đó.
   - **Retry & Chunk Error Boundary (Xác định rõ, KHÔNG auto-reload):** `lazyWithRetry` chỉ thử tải lại **1 lần duy nhất** khi gặp lỗi tải chunk mạng (`ChunkLoadError`, `Failed to fetch dynamically imported module`, `Importing a module script failed`, `error loading dynamically imported module`, `Loading chunk`, `Unable to preload CSS`) — tuyệt đối không retry lỗi logic runtime thông thường. Nếu lần 2 vẫn lỗi, lỗi đi thẳng vào `<RouteChunkErrorBoundary>` (bọc `<Suspense>` bên trong `<BrowserRouter>`) để hiển thị UI tiếng Việt chuẩn `DESIGN.md` (`#F8FAF8`, `#A30E0E`) kèm 2 nút: **Thử lại** (gọi lại lazy importer bị lỗi thông qua `ChunkRetryContext`) và **Tải lại trang** (chủ động `window.location.reload()` do người dùng bấm).
   - **Phân tích rủi ro & lý do KHÔNG gắn `vite:preloadError` auto-reload hay flag `sessionStorage`:**
     - Gắn listener `vite:preloadError` tự reload kết hợp flag `sessionStorage` dễ xung đột với `lazyWithRetry` (tạo vòng lặp reload khó kiểm soát khi mạng chập chờn hoặc chunk bị chặn), đồng thời có nguy cơ làm mới tab đột ngột và làm gián đoạn thao tác trên `/attempt/:attemptId`.
     - Vì vậy **giữ nguyên `src/main.tsx` không đụng tới**, giao toàn bộ vòng đời retry + fallback có kiểm soát cho `lazyWithRetry` + `RouteChunkErrorBoundary`.
   - **Route-level Suspense Fallback:** `<RouteLoadingFallback />` có chiều cao `min-h-screen`, nền `#F8FAF8`, spinner `#00443E` và nhãn `Đang tải trang...` (`role="status"`, `aria-live="polite"`) — đồng nhất `LoadingState`, không tạo flash trắng trên mobile `360px`–`390px`.
   - **Bảo toàn tuyệt đối trạng thái `AttemptPage`:** Đặt `<Suspense>` bên trong `<BrowserRouter>` (bọc `<Routes>` bên dưới `AppProviders`), giữ nguyên `ProtectedRoute` `key={session.user.id}`. Không thay đổi key/tree khi chuyển câu hỏi hay đổi query/search params bên trong trang, và tuyệt đối không auto-reload trên `/attempt/:attemptId`.

---

## 7. Danh sách File Dự kiến Thay đổi (Khi Implement Slice 1C)

| File | Hành động | Mục đích |
|---|---|---|
| `src/app/lazyRoute.tsx` | **Tạo mới** | `ChunkRetryContext`, `isChunkLoadError`, `lazyWithRetry`, `lazyNamed`, `RouteLoadingFallback`, `RouteChunkErrorBoundary` |
| `src/app/router.tsx` | **Chỉnh sửa** | Chuyển 12 static page imports sang `lazyNamed`, giữ eager 3 core pages + guards, bọc `<RouteChunkErrorBoundary>` + `<Suspense>` |
| `tests/unit/routeCodeSplitting.test.ts` | **Tạo mới** | Unit/AST tests xác minh 12 lazy routes, `18` route entries, `lazyNamed`, `lazyWithRetry`, fallback, error boundary, và guards vẫn eager |

- **KHÔNG sửa:** `src/main.tsx`, `src/App.tsx`, `AppProviders`, `serviceFactory`, `autosave`, `autosaveQueue`, `AppShell`, `src/pages/**`, `shared/`, `worker/`, `migrations/`, `package.json`, `bun.lock`, `vite.config.ts`.

---

## 8. Thứ tự Implementation Đề xuất (3 Nhóm Nhỏ)

1. **Group 1C-1 — Helper & Lazy Teacher Routes (`5` routes):**
   - Tạo `src/app/lazyRoute.tsx` + chuyển `5` routes `/teacher*` sang `lazyNamed` + bọc `<RouteChunkErrorBoundary>` và `<Suspense>` trong `src/app/router.tsx`.
   - Kiểm định `lint`, `test:unit`, `build:production`, `verify:bundle:production` ⟶ đo kích thước Initial JS & Teacher chunks tách ra.
2. **Group 1C-2 — Lazy Student Routes (`7` routes):**
   - Chuyển `7` routes Student (`/student`, `/catalog`, `/topic/:topicId`, `/attempt/:attemptId`, `/result/:attemptId`, `/history`, `/account`) sang `lazyNamed` (không đụng `AttemptPage`, `autosave`, `src/main.tsx`).
   - Kiểm định `lint`, `test:unit`, `build:production`, `verify:bundle:production` ⟶ đo đầy đủ chunk matrix sau splitting.
3. **Group 1C-3 — Unit Tests & Full Regression + Mobile/PWA Checks:**
   - Tạo `tests/unit/routeCodeSplitting.test.ts`.
   - Chạy đủ 7 lệnh regression bắt buộc + kiểm thử trình duyệt thực tế (`1280×800`, `390×844`, `360×800`, throttled 3G, PWA offline, chunk retry recovery, `axe-core` nếu sẵn có — ghi rõ `BLOCKED_ENV` nếu thiếu Playwright Node binding mà không cài gói mới).

---

## 9. Test Plan Dự kiến

- **Unit Tests mới (`tests/unit/routeCodeSplitting.test.ts`):**
  1. AST/source verify: `12` route Teacher & Student dùng `lazyNamed(...)`; `LoginPage`, `PendingAccessPage`, `NotFoundPage`, `ProtectedRoute`, `RootRedirect`, `AppProviders` vẫn static eager.
  2. Functional unit tests (không cần dependency mới): `lazyNamed` resolve đúng named export; `lazyWithRetry` tự retry `1` lần khi dynamic import reject rồi resolve ở lần 2; ném lỗi sạch khi thất bại cả 2 lần.
  3. Kiểm tra `RouteChunkErrorBoundary.getDerivedStateFromError` chuyển trạng thái lỗi khi nhận `ChunkLoadError` / `Failed to fetch dynamically imported module`.
- **Browser / E2E Tests (dùng Playwright sẵn có, không cài framework mới):**
  - Direct navigation & hard reload tại `/catalog?mode=exam`, `/topic/:topicId`, `/attempt/:attemptId`, `/teacher/questions`, `/teacher/setup`.
  - Browser back/forward & deep link có query params (`?mode=exam&courseId=...`) và 404.
  - Guards: Student, Teacher, Owner, Pending, Blocked, Unregistered, truy cập trái quyền (403 `UnauthorizedView`), hết hạn session ⟶ `/login`.
  - Luồng Sinh viên cốt lõi: bắt đầu làm bài ⟶ chọn đáp án ⟶ autosave ⟶ chuyển câu ⟶ reload trang ⟶ không mất câu trả lời hay hàng đợi offline ⟶ nộp bài ⟶ `ResultPage`.
- **Regression bắt buộc sau khi hoàn tất Slice 1C:**
  `bun run lint` ⟶ `bun run test:unit` ⟶ `bun run test:integration` ⟶ `bun run test` ⟶ `bun run build:production` ⟶ `bun run verify:bundle:production` ⟶ `bun run smoke:worker`.

---

## 10. Mobile UX Acceptance Criteria (`360px`, `390px`, `1280px`)

- Kích thước viewport kiểm thử bắt buộc: Mobile **`360×800`**, Mobile **`390×844`**, Desktop **`1280×800`**.
- Loading fallback nền `#F8FAF8`, không nháy màn hình trắng khi chuyển route hoặc đợi lazy chunk trên mạng chậm (throttled 3G/4G).
- `0` tràn khung ngang (`scrollWidth <= clientWidth`), `0` layout shift bất thường, `0` console error / `pageerror`, `0` vòng lặp Suspense, và `0` vi phạm `axe-core` mới.
- Không che mất nút Back/điều hướng khẩn hoặc nút `Tải lại trang` khi rớt mạng lúc tải chunk.

---

## 11. PWA & Offline Considerations (`vite-plugin-pwa` / Workbox)

- Cấu hình `vite.config.ts` hiện dùng `Workbox generateSW`, `registerType: 'autoUpdate'`, `skipWaiting: true`, `clientsClaim: true`, `maximumFileSizeToCacheInBytes: 3 * 1024 * 1024`, `globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}']`.
- **Tác động khi chia route chunks (tách bạch Network ban đầu và Precache chạy nền):**
  1. **Initial Network Payload vs Workbox Precache Payload:** Tải mạng ban đầu ở `/` hoặc `/login` **chỉ tải entry JS + CSS** (không tải Teacher/Student chunks hay `marked`). Sau khi ứng dụng boot xong, Service Worker mới chạy nền precache toàn bộ dynamic `.js` chunks matching `globPatterns: ['**/*.js']`.
  2. **Offline capability:** Vì `globPatterns` quét `**/*.js`, mọi route chunk tạo bởi Rollup/Vite đều được đưa vào precache manifest ngay khi build ⟶ người dùng đã cài PWA hoặc đã cache xong SW vẫn mở được mọi route con khi mất mạng.
  3. **Precache size:** Tổng kích thước Workbox precache gần như tương đương toàn bộ bundle hiện tại (tăng rất nhẹ do module preload wrapper), nằm xa dưới ngưỡng `3 MiB`, không gây quá tải cài đặt SW trên mobile.
  4. **Chunk cũ/mới sau deploy (`stale chunk`):** Khi Cloudflare Workers deploy bản mới có hash chunk mới, client giữ tab cũ có thể gọi nhầm hash chunk cũ bị xóa khỏi origin ⟶ `lazyWithRetry` (retry `1` lần) + `RouteChunkErrorBoundary` (nút **Thử lại** và **Tải lại trang** do người dùng chủ động) xử lý sạch mà không dùng `vite:preloadError` auto-reload hay `sessionStorage` reload flag.
  5. **Observation về `vite.config.ts` (giữ nguyên trong Slice 1C):** `sw.js` đang có 22 entries cho 13 URL vì 9 icon/manifest khớp đồng thời `includeAssets` và `globPatterns`; giữ nguyên `vite.config.ts` trong Slice 1C để tránh đổi phạm vi cấu hình PWA.

---

## 12. Risks & Rollback

| Rủi ro | Mức độ | Biện pháp phòng ngừa | Phương án Rollback |
|---|---|---|---|
| **ChunkLoadError sau khi deploy bản mới** | **Cao** | `lazyWithRetry` retry 1 lần cho lỗi chunk + `RouteChunkErrorBoundary` UI tiếng Việt với nút **Thử lại** & **Tải lại trang** (không auto-reload, không vòng lặp `sessionStorage`) | Revert `src/app/router.tsx` & xóa `src/app/lazyRoute.tsx` |
| **Suspense remount làm mất state / autosave ở `AttemptPage`** | **Cao** | Đặt `<Suspense>` bọc route, giữ nguyên `ProtectedRoute` `key={session.user.id}`, test reload & chuyển câu trên `AttemptPage` | Tách riêng `AttemptPage` trở lại static import nếu phát hiện bất ổn |
| **Chặn isolation nếu có module mock bị kéo vào chunk chung** | **Trung bình** | Luôn chạy `bun run build:production && bun run verify:bundle:production` sau mỗi Group (`0` sentinels, `0` source maps) | Revert chunk change gây lỗi |
| **Named export mismatch làm `React.lazy` trả `undefined`** | **Thấp** | Helper `lazyNamed<TModule, K>` kiểm tra type chặt chẽ ở compile time (`tsc --noEmit`) + unit test `routeCodeSplitting.test.ts` | `tsc --noEmit` chặn ngay khi build |
| **Flash trắng khi tải route chunk lần đầu trên 3G mobile** | **Trung bình** | `RouteLoadingFallback` nền `#F8FAF8` khớp nền `AppShell` và `index.html` | Tinh chỉnh fallback CSS hoặc preload nhẹ cho Student entry |

- **Chiến lược Rollback tổng thể:** Slice 1C gói gọn trong 1 commit implementation trên `main`. Nếu có sự cố sau khi hoàn tất, có thể hoàn tác chọn lọc file `src/app/router.tsx` hoặc `git revert` commit Slice 1C mà không ảnh hưởng tới `shared/`, `worker/`, D1 schema hay migrations.

---

## 13. Expected Bundle Metrics After Implementation (Tham chiếu Ước tính)

> **Lưu ý:** Các số liệu sau đây chỉ là **tham chiếu ước tính ban đầu, không phải tiêu chí nghiệm thu cứng**. Số liệu nghiệm thu chính thức là kết quả đo thực tế trên `dist/` sau Group 1C-1 và Group 1C-2, tách bạch rõ **Initial Network Payload** và **Workbox Precache Payload**.

Dựa trên số liệu `dist/` (`841,04 kB` JS ban đầu) và dung lượng source `TEACHER_ONLY` (`299,5 KB` / 10 files) + `STUDENT_ONLY` (`239,8 KB` / 8 files) + `marked`:

| Metric | Baseline hiện tại | Tham chiếu ước tính sau Slice 1C | Ghi chú |
|---|---:|---:|---|
| Tổng JS toàn ứng dụng (`dist/assets/*.js`) | `846,69 kB` | `~855–875 kB` raw (`~220–226 kB` gzip) | Tăng nhẹ `1–3%` do Rollup module preload & dynamic chunk wrappers |
| **Initial JS tải mạng ban đầu khi mở `/` hoặc `/login`** | **`841,04 kB`** (`215,65 kB` gzip) | **`~540–610 kB` raw** (`~145–165 kB` gzip) | **Giảm phần mã route SV/GV & `marked`** ra khỏi initial network payload |
| Largest JS chunk | `841,04 kB` | `~540–610 kB` (entry chunk) | Chú ý: phần lõi `react`, `react-dom`, `react-router-dom`, `firebase/auth`, `AppShell` vẫn chiếm ~`500+ kB` |
| Route chunk riêng lẻ (mỗi trang SV/GV) | `0` (nằm chung entry) | `~8–50 kB` raw/route (`~3–16 kB` gzip) | Riêng `marked` được tách thành shared async chunk cho 3 routes dùng Markdown |
| Số lượng JS chunks (`dist/assets/*.js`) | `2` | `~14–18` chunks | `1` entry + `12` route chunks + `1–3` shared async chunks (`marked`, `AppShell`/common) + `workbox-window` |
| CSS ban đầu | `60,50 kB` | `~60,50 kB` | Tailwind CSS v4 vẫn xuất 1 stylesheet chung cho App shell |
| Workbox Precache Payload (chạy nền) | `22` entries / `965,13 KiB` | `~35–40` entries / `~970–1.010 KiB` | Mọi route chunk tự động được SW precache ngầm qua `**/*.js` |

> **Ghi nhận minh bạch:** `React.lazy` theo route loại bỏ hoàn toàn mã Teacher khi Sinh viên sử dụng và giảm initial network payload ở `/login`, nhưng không giảm kích thước lõi `firebase/auth` + `react` + `react-dom` hay Workbox precache payload. Không tự tách vendor chunk thủ công ở `vite.config.ts` trong Slice 1C trừ khi đo thấy cần thiết sau bước implementation.

---

## 14. Kết luận: `CONDITIONAL GO`

- **Phán quyết:** **`CONDITIONAL GO`** cho việc triển khai **Phase 1 / Slice 1C (Route-level Code Splitting)**.
- **Điều kiện kích hoạt:** Chủ dự án phê duyệt kế hoạch trong `PHASE_1C_ROUTE_CODE_SPLITTING_PLAN.md` và xác nhận 3 điểm sau:
  1. Đồng ý lazy-load cả **`5` Teacher/Owner routes** và **`7` Student routes** qua `lazyNamed` + `lazyWithRetry`, giữ eager `LoginPage`, `PendingAccessPage`, `NotFoundPage`, `ProtectedRoute`, `RootRedirect`, `AppProviders`.
  2. Đồng ý giữ nguyên `vite.config.ts` và `src/main.tsx`, bảo vệ chunk stale bằng `lazyWithRetry` (`1` lần retry cho lỗi chunk) + `RouteChunkErrorBoundary` (nút **Thử lại** & **Tải lại trang** do người dùng chủ động, không auto-reload, không vòng lặp `sessionStorage`).
  3. Đồng ý để việc khai báo tường minh `"@babel/parser": "^7.29.17"` vào `devDependencies` (khắc phục phantom dependency từ Slice 1B) vào Phase 4A hoặc một commit bảo trì riêng theo chỉ định của bạn.
