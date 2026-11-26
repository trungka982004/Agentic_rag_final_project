# NHẬT KÝ THỰC THI & KIỂM SOÁT TIẾN ĐỘ NÂNG CẤP TOÀN DIỆN (REMEDIATION EXECUTION LOG)

> **Quy trình quản trị nhánh:** Mỗi Batch lớn tương ứng với **1 nhánh con tách từ `develop`**. Mọi thay đổi chỉ được commit sau khi chủ dự án duyệt và xác nhận.

---

## TỔNG QUAN CÁC BATCH

| Batch | Nhánh con (từ `develop`) | Mục tiêu chính | Trạng thái Code | Trạng thái Commit |
| :--- | :--- | :--- | :---: | :---: |
| **Batch 1** | `fix/batch1-stabilize-auth-spans` | Sửa lỗi `DocumentSpan` 500, lỗi `ExportModal` 401, siết Auth/Ownership REST & WebSocket | `[x] HOÀN THÀNH` | `[x] ĐÃ COMMIT` |
| **Batch 2** | `feat/batch2-security-config-offline` | Sandbox `PythonREPL`, Upload limit 50MB, bỏ hardcoded secrets/CORS `*`, `strict_offline_mode` | `[ ] CHƯA BẮT ĐẦU` | `[ ]` |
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
  - Bổ sung bộ test `source_code/Source/tests/test_batch1_security_and_spans.py` (không cần DB live).
  - Chạy unit test Backend và TypeScript check Frontend.
- [x] **B1.6 — Xác nhận & Commit:** Đã duyệt diff, chạy pass 5/5 backend unit tests (`1.95s`) + frontend `tsc --noEmit` (0 lỗi) và commit lên nhánh `fix/batch1-stabilize-auth-spans`.

---

### BATCH 2: SECURITY HARDENING & OFFLINE CONFIG (DỰ KIẾN)
* **Nhánh dự kiến:** `feat/batch2-security-config-offline`
- [ ] **B2.1:** Cô lập `PythonREPL` (cờ `ENABLE_PYTHON_REPL`, AST whitelist + subprocess timeout).
- [ ] **B2.2:** Bỏ hardcoded DB password/JWT secret, chuyển CORS `*` sang `ALLOWED_ORIGINS` từ `.env`.
- [ ] **B2.3:** Giới hạn upload PDF 50MB + kiểm tra magic bytes `%PDF-` trong `upload_document`.
- [ ] **B2.4:** Thêm cấu hình `strict_offline_mode` lưu DB và nối vào `agent/graph.py` & `/settings/config`.
- [ ] **B2.5:** Khởi tạo Alembic baseline migration thay thế dần `Base.metadata.create_all`.

---

### BATCH 3: EDITOR, DESIGN SYSTEM & MULTI-TEMPLATE PUBLISHING (DỰ KIẾN)
* **Nhánh dự kiến:** `feat/batch3-editor-ui-templates`
- [ ] **B3.1:** Nâng cấp `AcademicEditor.tsx` từ `<textarea>` lên Tiptap WYSIWYG / LaTeX Editor.
- [ ] **B3.2:** Nối Orphan Backend (`PUT/DELETE /projects`, `POST /references`, `GET /export/latex`, `InlineCitation` API) và dọn các trang `/settings/*` mock.
- [ ] **B3.3:** Đồng bộ Light/Dark CSS tokens (`globals.css`) cho `/studio` & bổ sung ARIA/keyboard accessibility.
- [ ] **B3.4:** Mở rộng `export_service.py` hỗ trợ đa template (`IEEEtran`, `sn-jnl`, `elsarticle`).

