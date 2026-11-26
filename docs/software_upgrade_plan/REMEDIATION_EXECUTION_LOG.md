# NHẬT KÝ THỰC THI & KIỂM SOÁT TIẾN ĐỘ NÂNG CẤP TOÀN DIỆN (REMEDIATION EXECUTION LOG)

> **Quy trình quản trị nhánh:** Mỗi Batch lớn tương ứng với **1 nhánh con tách từ `develop`**. Mọi thay đổi chỉ được commit sau khi chủ dự án duyệt và xác nhận.

---

## TỔNG QUAN CÁC BATCH

| Batch | Nhánh con (từ `develop`) | Mục tiêu chính | Trạng thái Code | Trạng thái Commit |
| :--- | :--- | :--- | :---: | :---: |
| **Batch 1** | `fix/batch1-stabilize-auth-spans` | Sửa lỗi `DocumentSpan` 500, lỗi `ExportModal` 401, siết Auth/Ownership REST & WebSocket | `[x] HOÀN THÀNH` | `[x] MERGED (8bd5cd2)` |
| **Batch 2** | `feat/batch2-security-config-offline` | Sandbox `PythonREPL`, Upload limit 50MB, bỏ hardcoded secrets/CORS `*`, `strict_offline_mode`, Alembic baseline | `[x] HOÀN THÀNH` | `[ ] CHỜ DUYỆT` |
| **Batch 3** | `feat/batch3-editor-ui-templates` | Nâng cấp `AcademicEditor.tsx`, dọn mock `/settings/*`, đồng bộ Light/Dark CSS tokens, đa template LaTeX | `[ ] CHƯA BẮT ĐẦU` | `[ ]` |

---

## CHI TIẾT LỊCH SỬ LÀM VIỆC

### BATCH 1: STABILIZE & SECURE (CORE BLOCKERS)
* **Nhánh làm việc:** `fix/batch1-stabilize-auth-spans` (tách từ `develop`)
* **Ngày thực hiện:** 2026-11-26

#### Checklist công việc:
- [x] **B1.1 — Tạo nhánh con từ `develop`:** Khởi tạo nhánh `fix/batch1-stabilize-auth-spans`.
- [x] **B1.2 — Sửa lỗi ORM/Endpoint `DocumentSpan` (`500 AttributeError`):**
  - Cập nhật `get_document_spans` trong `source_code/Source/backend/main.py` dùng đúng cột `DocumentSpan.document_name`, `DocumentSpan.text_content`, `DocumentSpan.chunk_id` và sắp xếp theo `(page_number, bbox_y0, bbox_x0)`.
  - Giữ nguyên key JSON (`doc_name`, `raw_text`, `span_index`) để tương thích 100% với Frontend `SplitPDFViewer.tsx`.
- [x] **B1.3 — Sửa lỗi `401 Unauthorized` khi tải Overleaf ZIP & BibTeX:**
  - Thay `window.open(...)` trong `source_code/Source/frontend/src/components/studio/ExportModal.tsx` bằng helper `downloadWithAuth` dùng `fetch` + `Authorization: Bearer` + Blob download, có spinner loading và hiển thị lỗi inline.
- [x] **B1.4 — Bổ sung Auth & Ownership Guards (REST + WebSocket):**
  - Gắn `Depends(get_current_user)` cho `GET /api/documents`, `/pdf`, `/spans` và bổ sung chặn path traversal (`os.path.realpath`) trong `backend/main.py`.
  - Cập nhật `SplitPDFViewer.tsx` gửi header `Authorization: Bearer` khi gọi `/spans`.
  - Thêm helper `_get_owned_project` trong `source_code/Source/backend/routers/projects.py` cho `update_section`, `delete_section`, `list_references`, `export_bibtex_source`.
  - Kích hoạt kiểm tra JWT (`get_current_user_ws`) và quyền sở hữu `Project.user_id == user.id` trước khi `accept()` trong `source_code/Source/backend/routers/studio_ws.py` (từ chối bằng mã `1008`).
- [x] **B1.5 — Kiểm thử tự động & Type-check:**
  - Bổ sung bộ test `source_code/Source/tests/test_batch1_security_and_spans.py` (5/5 PASSED).
  - Chạy TypeScript check Frontend `tsc --noEmit` (0 lỗi).
- [x] **B1.6 — Xác nhận & Commit:** Đã commit (`c0d09dc`) và merge vào `develop` (`8bd5cd2`).

---

### BATCH 2: SECURITY HARDENING & OFFLINE CONFIG
* **Nhánh làm việc:** `feat/batch2-security-config-offline` (tách từ `develop`)
* **Ngày thực hiện:** 2026-11-26

#### Checklist công việc:
- [x] **B2.1 — Cô lập `PythonREPL`:** Thay `PythonREPL` in-process trong `source_code/Source/agent/nodes.py` bằng `validate_python_code_ast` (whitelist module toán/khoa học, chặn `os`, `subprocess`, `open`, `eval`, `exec`, dunder) + `execute_python_safely` chạy subprocess cô lập có timeout 5s, tắt mặc định (`ENABLE_PYTHON_REPL=false`).
- [x] **B2.2 — Bỏ hardcoded secrets & siết CORS:**
  - `source_code/Source/backend/database.py`: Bỏ mật khẩu mặc định `mysecretpassword`, fail-fast khi thiếu `DATABASE_URL`.
  - `source_code/Source/docker-compose.yml` & `.env.example`: Chuyển `POSTGRES_PASSWORD` và `JWT_SECRET` sang biến môi trường bắt buộc từ `.env`; bổ sung `ALLOWED_ORIGINS`, `MAX_UPLOAD_SIZE_MB`, `ENABLE_PYTHON_REPL`, `STRICT_OFFLINE_MODE`.
  - `source_code/Source/backend/main.py`: Chuyển `allow_origins=["*"]` sang `ALLOWED_ORIGINS` từ `.env` (mặc định `http://localhost:3000,http://127.0.0.1:3000`).
- [x] **B2.3 — Giới hạn upload PDF 50MB & kiểm tra `%PDF-`:** Chuẩn hóa tên file bằng `os.path.basename`, xác thực magic bytes `%PDF-` (`400`), stream kiểm tra dung lượng tối đa 50MB (`413 Payload Too Large`) trong `upload_document`.
- [x] **B2.4 — Triển khai `strict_offline_mode` End-to-End:**
  - Thêm cột `Profile.preferences` (`JSON`) trong `backend/models.py`, schemas `SystemConfigResponse`/`SystemConfigUpdate` trong `backend/schemas.py`, và API `GET/PUT /api/settings/config` trong `backend/main.py`.
  - Truyền `strict_offline_mode` từ `Profile.preferences` vào `GraphState` trong `backend/routers/chat.py`; chặn DuckDuckGo, Tavily và Google Workspace export ở `agent/nodes.py` & `agent/edges.py`.
  - Nối trang `frontend/src/app/settings/config/page.tsx` vào API thật với công tắc **Strict Offline Mode (Zero Cloud Leak)** và danh sách model Ollama cục bộ trung thực.
- [x] **B2.5 — Khởi tạo Alembic Baseline Migration:** Tạo `alembic.ini`, `alembic/env.py`, và revision `0001_baseline_and_profile_preferences.py`.
- [x] **B2.6 — Kiểm thử tự động & Type-check:** Bổ sung `tests/test_batch2_security_and_offline.py` (8/8 PASSED), chạy `tsc --noEmit` Frontend (0 lỗi).
- [ ] **B2.7 — Xác nhận & Commit:** Chờ chủ dự án kiểm tra diff và quyết định commit.

---

### BATCH 3: EDITOR, DESIGN SYSTEM & MULTI-TEMPLATE PUBLISHING (DỰ KIẾN)
* **Nhánh dự kiến:** `feat/batch3-editor-ui-templates`
- [ ] **B3.1:** Nâng cấp `AcademicEditor.tsx` từ `<textarea>` lên Tiptap WYSIWYG / LaTeX Editor.
- [ ] **B3.2:** Nối Orphan Backend (`PUT/DELETE /projects`, `POST /references`, `GET /export/latex`, `InlineCitation` API) và dọn các trang `/settings/*` mock.
- [ ] **B3.3:** Đồng bộ Light/Dark CSS tokens (`globals.css`) cho `/studio` & bổ sung ARIA/keyboard accessibility.
- [ ] **B3.4:** Mở rộng `export_service.py` hỗ trợ đa template (`IEEEtran`, `sn-jnl`, `elsarticle`).
