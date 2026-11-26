# NHẬT KÝ THỰC THI & KIỂM SOÁT TIẾN ĐỘ NÂNG CẤP TOÀN DIỆN (REMEDIATION EXECUTION LOG)

> **Quy trình quản trị nhánh:** Mỗi Batch lớn tương ứng với **1 nhánh con tách từ `develop`**. Mọi thay đổi chỉ được commit sau khi chủ dự án duyệt và xác nhận.

---

## TỔNG QUAN CÁC BATCH

| Batch | Nhánh con (từ `develop`) | Mục tiêu chính | Trạng thái Code | Trạng thái Commit |
| :--- | :--- | :--- | :---: | :---: |
| **Batch 1** | `fix/batch1-stabilize-auth-spans` | Sửa lỗi `DocumentSpan` 500, lỗi `ExportModal` 401, siết Auth/Ownership REST & WebSocket | `[x] HOÀN THÀNH` | `[x] MERGED (8bd5cd2)` |
| **Batch 2** | `feat/batch2-security-config-offline` | Sandbox `PythonREPL`, Upload limit 50MB, bỏ hardcoded secrets/CORS `*`, `strict_offline_mode`, Alembic baseline | `[x] HOÀN THÀNH` | `[x] MERGED (4e23f71)` |
| **Batch 3** | `feat/batch3-editor-ui-templates` | Nâng cấp `AcademicEditor.tsx` (Split + Live KaTeX), nối `InlineCitation` & `/export/latex` & `/settings/citations`, dọn mock nav, A11y modal, đa template LaTeX (`IEEEtran`, `sn-jnl`, `elsarticle`) | `[x] HOÀN THÀNH` | `[x] MERGED (2367680)` |
| **Batch 4** | `feat/batch4-theme-and-analysis` | Đồng bộ Light/Dark CSS tokens + nút chuyển theme `/studio`, thêm `role="separator"` A11y, xây dựng API `/api/analysis/benchmarks` & dashboard `/analysis` | `[x] HOÀN THÀNH` | `[x] MERGED` |

---

## CHI TIẾT LỊCH SỬ LÀM VIỆC

### BATCH 1: STABILIZE & SECURE (CORE BLOCKERS)
* **Nhánh làm việc:** `fix/batch1-stabilize-auth-spans` (tách từ `develop`)
* **Ngày thực hiện:** 2026-11-26

#### Checklist công việc:
- [x] **B1.1 — Tạo nhánh con từ `develop`:** Khởi tạo nhánh `fix/batch1-stabilize-auth-spans`.
- [x] **B1.2 — Sửa lỗi ORM/Endpoint `DocumentSpan` (`500 AttributeError`):** Cập nhật `get_document_spans` dùng đúng cột `DocumentSpan.document_name`, `text_content`, `chunk_id`.
- [x] **B1.3 — Sửa lỗi `401 Unauthorized` khi tải Overleaf ZIP & BibTeX:** Thay `window.open(...)` bằng `downloadWithAuth` trong `ExportModal.tsx`.
- [x] **B1.4 — Bổ sung Auth & Ownership Guards (REST + WebSocket):** Gắn `Depends(get_current_user)` cho `/api/documents*`, `_get_owned_project` trong `projects.py`, kiểm tra JWT + ownership trong `studio_ws.py`.
- [x] **B1.5 — Kiểm thử tự động & Type-check:** `test_batch1_security_and_spans.py` (5/5 PASSED), `tsc --noEmit` (0 lỗi).
- [x] **B1.6 — Xác nhận & Commit:** Đã commit (`c0d09dc`) và merge vào `develop` (`8bd5cd2`).

---

### BATCH 2: SECURITY HARDENING & OFFLINE CONFIG
* **Nhánh làm việc:** `feat/batch2-security-config-offline` (tách từ `develop`)
* **Ngày thực hiện:** 2026-11-26

#### Checklist công việc:
- [x] **B2.1 — Cô lập `PythonREPL`:** AST whitelist + subprocess cô lập 5s timeout, tắt mặc định (`ENABLE_PYTHON_REPL=false`).
- [x] **B2.2 — Bỏ hardcoded secrets & siết CORS:** `database.py` fail-fast, `docker-compose.yml` dùng biến môi trường bắt buộc, `ALLOWED_ORIGINS` thay thế `*`.
- [x] **B2.3 — Giới hạn upload PDF 50MB & kiểm tra `%PDF-`:** Làm sạch tên file, xác thực magic bytes `%PDF-` (`400`), giới hạn 50MB (`413`).
- [x] **B2.4 — Triển khai `strict_offline_mode` End-to-End:** `Profile.preferences` JSON, `GET/PUT /api/settings/config`, chặn DuckDuckGo/Tavily/Google Workspace ở `nodes.py` & `edges.py`, nối trang `/settings/config`.
- [x] **B2.5 — Khởi tạo Alembic Baseline Migration:** `alembic.ini`, `alembic/env.py`, `0001_baseline_and_profile_preferences.py`.
- [x] **B2.6 — Kiểm thử tự động & Type-check:** `test_batch2_security_and_offline.py` (8/8 PASSED), `tsc --noEmit` (0 lỗi).
- [x] **B2.7 — Xác nhận & Commit:** Đã commit (`9cea4fe`) và merge vào `develop` (`4e23f71`).

---

### BATCH 3: EDITOR, DESIGN SYSTEM & MULTI-TEMPLATE PUBLISHING
* **Nhánh làm việc:** `feat/batch3-editor-ui-templates` (tách từ `develop`)
* **Ngày thực hiện:** 2026-11-26

#### Checklist công việc:
- [x] **B3.1 — Nâng cấp `AcademicEditor.tsx` (Write / Split / Live KaTeX Preview):** Tích hợp `react-markdown`, `remark-gfm`, `remark-math`, `rehype-katex` với 3 chế độ hiển thị, giữ nguyên 100% cú pháp LaTeX/Markdown và auto-save 2s.
- [x] **B3.2 — Nối Orphan Backend & Dọn Mock Settings:** CRUD API cho `InlineCitation`, nút tải Raw LaTeX `.tex` trong `ExportModal.tsx`, nối `/settings/citations` với API thật, gỡ 3 mục mock khỏi sidebar `settings/layout.tsx`.
- [x] **B3.3 — Accessibility (A11y) cho Modal & Editor:** `role="dialog"`, `aria-modal="true"`, phím `Escape`, `aria-label`.
- [x] **B3.4 — Mở rộng `export_service.py` đa template LaTeX:** Hỗ trợ `IEEEtran`, Springer Nature (`sn-jnl`), và Elsevier (`elsarticle`).
- [x] **B3.5 — Kiểm thử tự động & Type-check:** `test_batch3_templates_and_citations.py` (5/5 PASSED), `tsc --noEmit` (0 lỗi).
- [x] **B3.6 — Xác nhận & Commit:** Đã commit (`dc427cb`) và merge vào `develop` (`2367680`).

---

### BATCH 4: UNIFIED THEME TOKENS & BENCHMARK ANALYTICS DASHBOARD
* **Nhánh làm việc:** `feat/batch4-theme-and-analysis` (tách từ `develop`)
* **Ngày thực hiện:** 2026-11-26

#### Checklist công việc:
- [x] **B4.1 — Đồng bộ Light/Dark CSS Tokens cho `/studio`:** Bổ sung `.studio-theme-light` / `.studio-theme-dark` (`--studio-bg`, `--studio-card`, `--studio-line`, `--studio-fg`, `--studio-muted`, `--studio-accent`) vào `frontend/src/app/globals.css`, thêm nút chuyển Light/Dark Mode và `role="separator"` + `aria-orientation="vertical"` cho split-pane resizers trong `frontend/src/app/studio/page.tsx`.
- [x] **B4.2 — API & Dashboard Đánh giá Benchmark (`/analysis`):**
  - Thêm endpoint `GET /api/analysis/benchmarks` (bảo vệ bằng `Depends(get_current_user)`) trong `source_code/Source/backend/main.py`, đọc dữ liệu thật từ `evaluation_results.json` kèm bảng so sánh 5 SOTA baselines.
  - Xây dựng giao diện `source_code/Source/frontend/src/app/analysis/page.tsx` hiển thị KPI (Answer Relevance, Faithfulness, Context Precision, Evaluated Queries), bảng so sánh SOTA Baselines và bảng tra cứu từng test case, gắn link `Benchmarks` trên thanh điều hướng `/studio`.
- [x] **B4.3 — Kiểm thử tự động & Type-check:** Bổ sung `tests/test_batch4_analysis_and_theme.py`, chạy test Backend và `tsc --noEmit` Frontend.
- [x] **B4.4 — Xác nhận & Commit:** Đã kiểm tra diff, commit và merge vào `develop`.
