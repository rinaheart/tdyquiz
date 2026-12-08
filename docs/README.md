# Chỉ mục Tài liệu Dự án TdyQuiz (`docs/`)

Thư mục `docs/` lưu trữ toàn bộ tài liệu kiến trúc, bảo mật, vận hành, kiểm thử, mẫu nhập liệu và tham chiếu thiết kế UI/UX của dự án **TdyQuiz**. Tài liệu được phân tách rạch ròi giữa **Tài liệu Hiện hành (Current)** đang có hiệu lực và **Tài liệu Lịch sử / Lưu trữ (Historical / Archive)**.

- **Tài liệu gốc ở thư mục root dự án:**
  - [README.md](../README.md) — Điểm vào chính, hướng dẫn cài đặt, scripts và cấu trúc repo
  - [DESIGN.md](../DESIGN.md) — Đặc tả Design System TdyQuiz & ánh xạ `48` màn hình Stitch (`24` Desktop + `24` Mobile)
  - [CHANGELOG.md](../CHANGELOG.md) — Nhật ký thay đổi toàn bộ phiên bản
  - [HANDOFF.md](../HANDOFF.md) — Tóm tắt bàn giao phiên làm việc

---

## 1. Tài liệu Hiện hành (Current Documentation)

### 1.1. Tổng quan, Kiến trúc & Dữ liệu (`docs/architecture/`)
| Tài liệu | Mô tả ngắn |
|---|---|
| [PROJECT_OVERVIEW.md](architecture/PROJECT_OVERVIEW.md) | Tổng quan mục tiêu, đối tượng sử dụng và phạm vi hệ thống |
| [ARCHITECTURE.md](architecture/ARCHITECTURE.md) | Kiến trúc tổng thể Frontend React + Cloudflare Worker + D1 |
| [DATA_MODEL.md](architecture/DATA_MODEL.md) | Mô hình dữ liệu & lưu trữ Demo / Production |
| [API_CONTRACT.md](architecture/API_CONTRACT.md) | Hợp đồng đặc tả các endpoint `/api/*` |
| [PRODUCTION_SECURITY_MODEL.md](architecture/PRODUCTION_SECURITY_MODEL.md) | Mô hình bảo mật, xác thực JWT Firebase, RBAC & rate limits |
| [D1_MIGRATION_STANDARDIZATION_PLAN.md](architecture/D1_MIGRATION_STANDARDIZATION_PLAN.md) | Quy trình chuẩn hóa D1 migration forward-only |
| [ARCHITECTURE_DECISION_RECORD.md](architecture/ARCHITECTURE_DECISION_RECORD.md) | Nhật ký quyết định kiến trúc (ADR) |
| [FREE_TIER_OPTIONS.md](architecture/FREE_TIER_OPTIONS.md) | Đánh giá giới hạn Free Tier Cloudflare Workers/D1 & Firebase Spark |
| [TDYQUIZ_ARCHITECTURE_UX_AUDIT.md](architecture/TDYQUIZ_ARCHITECTURE_UX_AUDIT.md) | Báo cáo Audit kiến trúc 3 cấp, thi tổng hợp & chuẩn hóa UI/UX |

### 1.2. Kế hoạch & Báo cáo Tái cấu trúc Phase 0 – Phase 1 (`docs/architecture/`)
| Giai đoạn | Kế hoạch (Plan) | Báo cáo hoàn tất (Report) |
|---|---|---|
| **Phase 0** | [PHASE_0_RESTRUCTURING_BASELINE.md](architecture/PHASE_0_RESTRUCTURING_BASELINE.md) | *(Baseline tổng thể)* |
| **Slice 1A** | *(Triển khai trực tiếp từ Phase 0)* | [PHASE_1A_TEST_LAYER_SEPARATION.md](architecture/PHASE_1A_TEST_LAYER_SEPARATION.md) |
| **Slice 1B** | [PHASE_1B_EXTRACTION_PLAN.md](architecture/PHASE_1B_EXTRACTION_PLAN.md) | [PHASE_1B_SHARED_LAYER_EXTRACTION.md](architecture/PHASE_1B_SHARED_LAYER_EXTRACTION.md) |
| **Slice 1C** | [PHASE_1C_ROUTE_CODE_SPLITTING_PLAN.md](architecture/PHASE_1C_ROUTE_CODE_SPLITTING_PLAN.md) | [PHASE_1C_ROUTE_CODE_SPLITTING_REPORT.md](architecture/PHASE_1C_ROUTE_CODE_SPLITTING_REPORT.md) |
| **Slice 1D** | [PHASE_1D_DOCS_STITCH_RELOCATION_PLAN.md](architecture/PHASE_1D_DOCS_STITCH_RELOCATION_PLAN.md) | [PHASE_1D_DOCS_STITCH_RELOCATION_REPORT.md](architecture/PHASE_1D_DOCS_STITCH_RELOCATION_REPORT.md) |

### 1.3. Tham chiếu Thiết kế UI/UX (`docs/stitch_tdyquiz_uiux_redesign/`)
- [stitch_tdyquiz_uiux_redesign/README.md](stitch_tdyquiz_uiux_redesign/README.md) — Chỉ mục đầy đủ `48` màn hình HTML tĩnh Stitch (`24` Desktop + `24` Mobile, hệ icon Lucide) dùng làm tham chiếu thiết kế, không phải runtime code và không đưa vào production bundle.

### 1.4. Sổ tay Vận hành & Triển khai (`docs/runbooks/`)
| Sổ tay | Mô tả ngắn |
|---|---|
| [DEMO_GUIDE.md](runbooks/DEMO_GUIDE.md) | Hướng dẫn trải nghiệm & kiểm thử Demo Mode |
| [STAGING_DEPLOYMENT_RUNBOOK.md](runbooks/STAGING_DEPLOYMENT_RUNBOOK.md) | Triển khai Staging và chạy `load:test:staging` |
| [PRODUCTION_DEPLOYMENT_RUNBOOK.md](runbooks/PRODUCTION_DEPLOYMENT_RUNBOOK.md) | Cấu hình D1, Firebase Auth & triển khai `quiz.tdy.io.vn` |
| [PRODUCTION_RELEASE_RUNBOOK.md](runbooks/PRODUCTION_RELEASE_RUNBOOK.md) | Quy trình Cutover, Smoke Check & Rollback |
| [PRODUCTION_OPERATIONS_RUNBOOK.md](runbooks/PRODUCTION_OPERATIONS_RUNBOOK.md) | Sổ tay vận hành & quản trị hàng ngày |
| [PRODUCTION_MONITORING_RUNBOOK.md](runbooks/PRODUCTION_MONITORING_RUNBOOK.md) | Giám sát Workers/D1 và xử lý `429`/`413`/`503`/`5xx` |
| [PRODUCTION_BACKUP_RESTORE_RUNBOOK.md](runbooks/PRODUCTION_BACKUP_RESTORE_RUNBOOK.md) | Sao lưu & phục hồi 2 tầng (D1 Time Travel + export remote) |
| [QUESTION_BANK_100_STAGING_ACCEPTANCE.md](runbooks/QUESTION_BANK_100_STAGING_ACCEPTANCE.md) | Quy trình nghiệm thu ngân hàng 100 câu hỏi trên Staging |

### 1.5. Cổng Kiểm soát & Nghiệm thu Go-Live (`docs/go-live/`)
| Tài liệu | Trạng thái | Mô tả ngắn |
|---|---|---|
| [GO_LIVE_READINESS_REPORT.md](go-live/GO_LIVE_READINESS_REPORT.md) | `current` | Báo cáo mức độ sẵn sàng Go-Live |
| [GO_LIVE_RELEASE_GATES.md](go-live/GO_LIVE_RELEASE_GATES.md) | `current` | Bộ tiêu chuẩn cổng phát hành CI / Release |
| [GO_LIVE_ACCEPTANCE_MATRIX.md](go-live/GO_LIVE_ACCEPTANCE_MATRIX.md) | `current` | Ma trận nghiệm thu `GL-01` ⟶ `GL-45` |

### 1.6. Mẫu Dữ liệu (`docs/templates/`)
- [questions-template.csv](templates/questions-template.csv) — Mẫu CSV chuẩn nhập câu hỏi hàng loạt
- [questions-template.json](templates/questions-template.json) — Mẫu JSON chuẩn nhập câu hỏi hàng loạt

---

## 2. Tài liệu Lịch sử & Lưu trữ (Historical / Archive Documentation)

Các tài liệu dưới đây được bảo toàn nguyên trạng để giữ dấu vết quyết định kỹ thuật và lịch sử kiểm định qua các giai đoạn trước (không chỉnh sửa nội dung trừ trường hợp có yêu cầu bảo trì riêng):

### 2.1. Báo cáo Go-Live Lịch sử (`docs/go-live/`)
- [GO_LIVE_BASELINE_AUDIT.md](go-live/GO_LIVE_BASELINE_AUDIT.md) — Kiểm toán baseline giai đoạn `Phase G0`
- [GO_LIVE_HARDENING_REPORT.md](go-live/GO_LIVE_HARDENING_REPORT.md) — Báo cáo hardening trước Go-Live

### 2.2. Kho Lưu trữ Các Phase Trước (`docs/archive/`)
| Tài liệu | Giai đoạn / Vai trò |
|---|---|
| [ARCHITECTURE_OPTIONS.md](archive/ARCHITECTURE_OPTIONS.md) | So sánh các phương án kiến trúc Production ban đầu |
| [DATA_MODEL_PROPOSAL.md](archive/DATA_MODEL_PROPOSAL.md) | Đề xuất mô hình dữ liệu quan hệ & chiến lược sao lưu |
| [PRODUCTION_REQUIREMENTS.md](archive/PRODUCTION_REQUIREMENTS.md) | Yêu cầu nghiệp vụ & kỹ thuật giai đoạn chuyển đổi Production |
| [PRODUCTION_ROADMAP.md](archive/PRODUCTION_ROADMAP.md) | Lộ trình chuyển đổi Production & kiểm thử hiệu năng ban đầu |
| [DEMO_QA_REPORT.md](archive/DEMO_QA_REPORT.md) | Báo cáo kiểm toán & nghiệm thu Demo MVP (`Phase A.1`) |
| [PHASE_B0_1_REVIEW_REPORT.md](archive/PHASE_B0_1_REVIEW_REPORT.md) | Rà soát kiến trúc (`Phase B.0.1`) |
| [PHASE_B0_2_REVIEW_REPORT.md](archive/PHASE_B0_2_REVIEW_REPORT.md) | Hoàn thiện tài liệu & đánh giá sẵn sàng (`Phase B.0.2`) |
| [SLICE_0_1_HARDENING_REPORT.md](archive/SLICE_0_1_HARDENING_REPORT.md) | Hardening Slice 0 & chuẩn hóa Contract Slice 1 |
| [SLICE_1A_AUTH_RUNTIME_REPORT.md](archive/SLICE_1A_AUTH_RUNTIME_REPORT.md) | Triển khai & nghiệm thu `Phase B.1 / Slice 1A` Auth Runtime |
| [PHASE_B1_1_AUTH_RUNTIME_HARDENING_REPORT.md](archive/PHASE_B1_1_AUTH_RUNTIME_HARDENING_REPORT.md) | Hardening Auth Runtime & Owner Bootstrap (`Phase B.1.1`) |
| [PHASE_B1_1_1_CONSISTENCY_FIX_REPORT.md](archive/PHASE_B1_1_1_CONSISTENCY_FIX_REPORT.md) | Đồng bộ Auth Contract & Cache-Control (`Phase B.1.1.1`) |
| [PHASE_C0_1_VERIFICATION_CLOSURE_REPORT.md](archive/PHASE_C0_1_VERIFICATION_CLOSURE_REPORT.md) | Đóng kiểm chứng `Phase C.0.1` |
| [PHASE_C0_2_IMPORT_CONCURRENCY_HARDENING_REPORT.md](archive/PHASE_C0_2_IMPORT_CONCURRENCY_HARDENING_REPORT.md) | Hardening Import Concurrency (`Phase C.0.2`) |
| [PHASE_C0_FINAL_HARDENING_REPORT.md](archive/PHASE_C0_FINAL_HARDENING_REPORT.md) | Hardening tổng kết `Phase C.0` |
| [MVP_COMPLETION_REPORT.md](archive/MVP_COMPLETION_REPORT.md) | Báo cáo hoàn tất Production MVP (`Slices 1B, 2–8 & C.0`) |
| [GL43_IMPLEMENTATION_REPORT.md](archive/GL43_IMPLEMENTATION_REPORT.md) | Triển khai `Phase GL-43` |
| [GL44_IMPLEMENTATION_REPORT.md](archive/GL44_IMPLEMENTATION_REPORT.md) | Triển khai `Phase GL-44` |
| [GL45_IMPLEMENTATION_REPORT.md](archive/GL45_IMPLEMENTATION_REPORT.md) | Triển khai `Phase GL-45` |
