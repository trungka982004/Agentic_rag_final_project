# BÁO CÁO KIỂM THỬ TOÀN DIỆN HỆ THỐNG (QA & UX AUDIT REPORT)
## SciStudio & Agentic RAG Research Workspace

- **Đối tượng kiểm thử**: Full-Stack Web App — Frontend Next.js (`http://localhost:3000`) & Backend FastAPI + PostgreSQL + ChromaDB + Ollama (`http://127.0.0.1:8000`)
- **Phạm vi kiểm thử**: 100% tuyến giao diện Frontend (**15/15 routes**), 100% Backend API (**41 REST + 2 WebSocket + 1 `/static` mount = 44/44 endpoints**), bộ kiểm thử tự động (`source_code/Source/tests/` & `codeocean_capsule/run_capsule.py`), trải nghiệm thực tế trên trình duyệt headless Chrome (CDP) ở 4 kích thước màn hình (`1440×900`, `1024×768`, `768×900`, `390×844`), cả hai chế độ Light & Dark Mode.
- **Đội ngũ thực hiện**: 5 chuyên gia QA độc lập (`qa-auth-nav`, `qa-chat-rag`, `qa-studio-editor`, `qa-copilot-export-lib`, `qa-backend-api`) và kiểm định độc lập chống báo lỗi giả (zero false positives) bởi `qa-verifier`.
- **Trạng thái nguồn**: Không chỉnh sửa mã nguồn ứng dụng trong quá trình kiểm thử (ngoại trừ 1 bản hotfix khẩn cấp `#45` trên `SplitPDFViewer.tsx` để mở khóa lỗi biên dịch HTTP 500 `C-00` nhằm tiến hành kiểm thử UI trực tiếp).

---

## 1. TỔNG QUAN ĐIỀU HÀNH (EXECUTIVE SUMMARY) & MA TRẬN ĐỘ PHỦ

### 1.1. Tóm tắt số lượng lỗi sau khử trùng lặp & kiểm định độc lập

| Mức độ nghiêm trọng | Số lượng | Phân bổ chính |
| :--- | :---: | :--- |
| 🔴 **Critical (Nghiêm trọng)** | **21** *(C-00 → C-20)* | 3 lỗ hổng bảo mật nghiêm trọng (IDOR, Path Traversal, Stored XSS), 2 lỗi crash/reload Auth, 5 lỗi cốt lõi Chat RAG (treo server, VNI hỏng công thức, định tuyến sai 7/8 domain, hỏng lịch sử DB, gửi đúp), 7 lỗi cốt lõi Studio/Copilot/Export/Library, 1 lỗi crash `/spans` 500, 1 lỗi 18 kịch bản HTTP 500 trên 9 API, 1 lỗi chặn build trước hotfix (`C-00`). |
| 🟠 **High (Cao)** | **24** *(H-01 → H-24)* | Thiếu auth `/page-image`, IDOR liên kết reference, bypass domain `$$$`, rò rỉ `localStorage` chéo user, vòng lặp reconnect WS vô hạn, Google Docs export treo OAuth, `AgentThoughtBar` kẹt `Running`, grader bỏ dấu tiếng Việt, trích dẫn demo cứng, vỡ layout Studio ở `1024`/`768`/`390px`, `/analysis` mâu thuẫn KPI vs SOTA, nhiều màn hình `/settings/*` giả lập. |
| 🟡 **Medium (Trung bình)** | **17** *(M-01 → M-17)* | Race condition đăng ký (500), bcrypt cắt ngầm >72 byte, lệch múi giờ `"7h ago"`, ẩn Scientific Console `<1024px`, 2 bong bóng đang gõ + nút đè chat, không confirm xóa phiên, đa trích dẫn `\cite{a, b}` hỏng & đơ 6s, `\begin{equation}` không render, zoom PDF cắt trái, Overleaf ZIP thiếu `.cls`, mock controls trên 4 trang Settings, Library 618 dòng không phân trang, bộ test tự động thất bại & capsule trả exit 0. |
| 🔵 **Low / UX Friction ("Người dùng khó tính")** | **14** *(U-01 → U-14)* | Danh tính giả `"Nguyen Van A"`, double active rail icon, cắt chữ `"Computer Scienc"`, LaTeX thô ở thẻ gợi ý, badge `"Connected"` giả, lặp nút `New Chat`/`New Conversation`, toolbar đè chữ bôi đen, trục X biểu đồ cắt chữ. |
| **TỔNG CỘNG** | **76** | **0 báo lỗi giả (100% các lỗi Critical/High đã được kiểm chứng lại trên mã nguồn và/hoặc hệ thống sống)** |

> **Đánh giá sẵn sàng phát hành (Release Readiness): CHƯA ĐẠT (NO-GO).**  
> Hệ thống hiện có giao diện Swiss Modernism 2.0 gọn gàng (nhất là Light/Dark contrast cơ bản, XSS escaping trên ô nhập liệu văn bản, và luồng Auth/Session isolation cơ bản). Tuy nhiên, **nhiều luồng nghiệp vụ cốt lõi đang bị hỏng nặng hoặc mới dừng ở mức giao diện giả lập (mock)** — nổi bật là: 3/4 nút AI Copilot crash 100%, Floating AI Toolbar và Zone 3 AI Copilot chưa nối backend, PDF Verifier kẹt vĩnh viễn ở `sample.pdf`, Chat RAG làm đóng băng FastAPI và làm hỏng công thức hóa/toán học qua VNI, cùng 3 lỗ hổng bảo mật cấp Critical (IDOR, Path Traversal xóa tệp tùy ý, Stored XSS qua avatar).

---

### 1.2. Ma trận độ phủ giao diện Frontend (15 / 15 Routes — 100%)

| # | Route (`frontend/src/app/`) | Chức năng đã kiểm thử | Màn hình / Theme | Trạng thái | Lỗi chính liên quan |
| :---: | :--- | :--- | :--- | :---: | :--- |
| 1 | `/` | Chuyển hướng trang chủ, trạng thái auth | 1440 / Light-Dark | ⚠️ | C-00 (pre-hotfix) |
| 2 | `/login` | Đăng nhập đúng/sai mật khẩu, email viết hoa, token hết hạn, đã login quay lại `/login` | 1440, 768, 390 / L-D | ❌ FAIL | C-05, H-05, U-02 |
| 3 | `/register` | Đăng ký mới, trùng email, mật khẩu ngắn/khoảng trắng, email `.local` (422) | 1440, 768 / L-D | ❌ FAIL | C-04, H-05, M-01, M-02, M-03 |
| 4 | `/chat` | Màn hình chào, thẻ gợi ý, tạo phiên, chọn 8 domain, badge kết nối | 1440, 1024, 390 / L-D | ❌ FAIL | C-08, H-13, U-05, U-06, U-07 |
| 5 | `/chat/[session_id]` | Gửi prompt (EN/VN/Unicode/XSS/15KB), streaming, thought bar, reload giữa luồng, triple-click, xóa phiên, session không tồn tại, Scientific Console, Publish | 1440, 1024, 900, 390 / L-D | ❌ FAIL | C-06–C-10, H-07–H-13, M-05–M-09, U-08, U-09 |
| 6 | `/studio` | Project/Section, Zone 2 Editor (Write/Split/Preview, Slash, KaTeX, Auto-save), Floating AI Toolbar, Zone 3 (PDF Verifier, AI Copilot, BibTeX), Export Modal (4 cách), Resizer | 1440, 1024, 768, 390 / L-D | ❌ FAIL | C-00, C-11–C-17, C-20, H-14–H-19, M-04, M-10–M-13, M-16, U-10, U-11, U-14 |
| 7 | `/analysis` | 4 thẻ KPI, biểu đồ so sánh SOTA, bảng baseline, danh sách trace 500 cases | 1440, 768 / L-D | ❌ FAIL | H-20, M-04, U-12 |
| 8 | `/settings` | Tổng quan hồ sơ, cấu hình AI, tích hợp học thuật, theme toggle, chat exports | 1440, 768 / L-D | ❌ FAIL | H-23, U-01, U-04 |
| 9 | `/settings/profile` | Sửa hồ sơ, chuỗi dài 300 ký tự, XSS, upload avatar, đổi mật khẩu, 2FA, tags chéo user | 1440, 768 / L-D | ❌ FAIL | C-03, C-20, H-04, H-21, U-01, U-03 |
| 10 | `/settings/library` | Liệt kê 618 PDF, lọc domain, tìm kiếm, xem PDF, upload hợp lệ/lỗi/`.PDF`/traversal, xóa, tạo danh mục `"!!!"` | 1440, 768 / L-D | ❌ FAIL | C-02, C-18, C-19, H-24, M-15, U-13 |
| 11 | `/settings/citations` | Tải references từ projects, chọn định dạng APA/MLA/Chicago/BibTeX, xuất, xóa, lưu | 1440 / L-D | ❌ FAIL | H-22 |
| 12 | `/settings/snippets` | Tìm kiếm, lọc chip, xóa snippet, nút Export Data | 1440 / L-D | ❌ FAIL | M-14 |
| 13 | `/settings/academic` | Zotero/Mendeley/Google Scholar Connect/Disconnect/Sync, xác thực ORCID | 1440 / L-D | ❌ FAIL | M-14 |
| 14 | `/settings/config` | Lưu LLM model/temp/max_tokens/strict_offline_mode, Clear Cache, Backup, Reset | 1440, 768 / L-D | ⚠️ WARN | H-13, M-03, M-14 |
| 15 | `/settings/support` | FAQ accordion, tải tài liệu PDF, nút video/điều khoản, gửi phiếu hỗ trợ | 1440 / L-D | ❌ FAIL | M-14 |

*(Ghi chú: Đã xác minh các đường dẫn phụ không tồn tại `/library`, `/analytics`, `/dashboard`, `/benchmarks`, `/docs` đều trả về 404 hợp lệ; thanh điều hướng AppShell trỏ đúng tới `/settings/library` và `/analysis`.)*

---

### 1.3. Ma trận độ phủ Backend API (44 / 44 Endpoints — 100%)

| # | Method | Endpoint | Cổng Auth (Không/Sai JWT) | Cô lập Tenant | Fuzz / Biên / Lỗi phát hiện | Kết quả |
| :---: | :---: | :--- | :---: | :---: | :--- | :---: |
| 1 | `GET` | `/` | Công khai (200) | N/A | JSON 200 hợp lệ | ✅ PASS |
| 2 | `GET` | `/api/health` | Công khai (200) | N/A | CORS chuẩn (`localhost:3000` OK, `evil.example.com` 400); bị đóng băng khi chat chạy (C-06) | ⚠️ WARN |
| 3 | `POST` | `/api/auth/register` | Công khai | N/A | Trùng đồng thời → **500** (M-01); >72B bcrypt cắt ngầm (M-02); phân biệt hoa/thường (H-05); 6 dấu cách → 201 (M-03) | ❌ FAIL |
| 4 | `POST` | `/api/auth/login` | Công khai | N/A | >72B suffix bị bỏ qua (M-02); viết hoa email → 401 (H-05) | ⚠️ WARN |
| 5 | `GET` | `/api/auth/me` | 401 / 401 | Theo user | 200 OK; 8 luồng đồng thời đầu tiên đều 200 | ✅ PASS |
| 6 | `PUT` | `/api/profile` | 401 / 401 | Theo user | `name`>255 / `avatar_url`>500 → **500** (C-20); chấp nhận email sai (M-03) | ❌ FAIL |
| 7 | `POST` | `/api/profile/avatar` | 401 / 401 | Theo user | Giả `image/png` + `.html`/`.svg` → **Stored XSS 200** (C-03) | ❌ FAIL |
| 8 | `GET` | `/api/settings/config` | 401 / 401 | Theo user | 200 mặc định + cấu hình đã lưu | ✅ PASS |
| 9 | `PUT` | `/api/settings/config` | 401 / 401 | Theo user | 200 OK; vượt biên temp/max_tokens → 422; thiếu allowlist `ollama_model` (M-03) | ⚠️ WARN |
| 10 | `GET` | `/api/chat-exports` | 401 / 401 | Theo user | 200 `[]` | ✅ PASS |
| 11 | `GET` | `/api/analysis/benchmarks` | 401 / 401 | Toàn hệ thống | 200 (500 cases, 6 baselines); `limit` clamp tốt; KPI mâu thuẫn SOTA (H-20) | ⚠️ WARN |
| 12 | `GET` | `/api/sessions` | 401 / 401 | Cô lập (ẩn B) | 200 OK | ✅ PASS |
| 13 | `POST` | `/api/sessions` | 401 / 401 | Theo user | `title`>255 → **500** (C-20) | ❌ FAIL |
| 14 | `GET` | `/api/sessions/{session_id}` | 401 / 401 | A→B: 404 | UUID sai → 422 | ✅ PASS |
| 15 | `DELETE` | `/api/sessions/{session_id}` | 401 / 401 | A→B: 404 | 204 + GET lại → 404 | ✅ PASS |
| 16 | `GET` | `/api/documents` | 401 / 401 | Corpus chung | 200 (618 PDFs); trả `mtime` làm năm (M-15) | ⚠️ WARN |
| 17 | `GET` | `/api/documents/{domain}/{doc_name}/pdf` | 401 / 401 | Corpus chung | Range 206 OK, `../` → 400; `domain=$$$` vượt cô lập domain → **200** (H-03) | ❌ FAIL |
| 18 | `GET` | `/api/documents/{domain}/{doc_name}/page-image` | **200 / 200 (KHÔNG AUTH!)** | Corpus chung | **Thiếu `get_current_user`** (H-01); PDF hỏng → **500** (C-18) | ❌ FAIL |
| 19 | `GET` | `/api/documents/{domain}/{doc_name}/spans` | 401 / 401 | Corpus chung | Có `page` + `q` → **100% HTTP 500** (`BASE_DIR` & `re`) (C-14) | ❌ FAIL |
| 20 | `POST` | `/api/documents/upload` | 401 / 401 | Corpus chung | Chặn `.txt`/51MB/traversal OK; treo server >40s khi ingest (C-18); `domain=""` → `"it"` (M-03) | ❌ FAIL |
| 21 | `DELETE` | `/api/documents/bulk` | 401 / 401 | Corpus chung | **Path Traversal xóa tệp bất kỳ** (C-02) | ❌ FAIL |
| 22 | `POST` | `/api/documents/reassign` | 401 / 401 | Corpus chung | **Path Traversal di chuyển tệp bất kỳ** (C-02) | ❌ FAIL |
| 23 | `GET` | `/api/projects` | 401 / 401 | Cô lập (ẩn B) | 200 OK | ✅ PASS |
| 24 | `POST` | `/api/projects` | 401 / 401 | Theo user | `template_type`/`primary_domain`>50, `target_venue`>255 → **500** (C-20); `title:""` → 201 (M-03) | ❌ FAIL |
| 25 | `GET` | `/api/projects/{project_id}` | 401 / 401 | A→B: 404 | 200 (6 sections mặc định) | ✅ PASS |
| 26 | `PUT` | `/api/projects/{project_id}` | 401 / 401 | A→B: 404 | `title`>500 / `template_type`>50 / `target_venue`>255 → **500** (C-20) | ❌ FAIL |
| 27 | `DELETE` | `/api/projects/{project_id}` | 401 / 401 | A→B: 404 | 204 + cascade delete chuẩn | ✅ PASS |
| 28 | `GET` | `/api/projects/{project_id}/sections` | 401 / 401 | A→B: 404 | 200 OK | ✅ PASS |
| 29 | `POST` | `/api/projects/{project_id}/sections` | 401 / 401 | A→B: 404 | `title`>100 tràn `slug` VARCHAR(100) / >255 → **500** (C-20); `title:""` → 201 | ❌ FAIL |
| 30 | `PUT` | `/api/projects/{project_id}/sections/{section_id}` | 401 / 401 | A→B: 404 | 8 luồng auto-save song song OK; `title`>255 → **500** (C-20) | ❌ FAIL |
| 31 | `DELETE` | `/api/projects/{project_id}/sections/{section_id}` | 401 / 401 | A→B: 404 | 204 OK | ✅ PASS |
| 32 | `GET` | `/api/projects/{project_id}/references` | 401 / 401 | A→B: 404 | 200 OK (thiếu `PUT`/`DELETE` reference — H-16) | ⚠️ WARN |
| 33 | `POST` | `/api/projects/{project_id}/references` | 401 / 401 | A→B: 404 | `bibtex_key`/`doi`>100, `venue`>255, `title`>500 → **500** (C-20) | ❌ FAIL |
| 34 | `POST` | `/api/projects/{project_id}/compile` | 401 / 401 | A→B: 404 | PyMuPDF fallback gắn cứng tiêu đề, trắng Cột 1, rò LaTeX & văn bản giả (C-17) | ❌ FAIL |
| 35 | `GET` | `/api/projects/{project_id}/export/overleaf` | 401 / 401 | A→B: 404 | ZIP thiếu `IEEEtran.cls` (M-13), chứa `.tex`/`.bib` chưa escape (C-17) | ❌ FAIL |
| 36 | `GET` | `/api/projects/{project_id}/export/latex` | 401 / 401 | A→B: 404 | Không escape `%`, `&`, `_`, `#`, `\` và bảng Markdown (C-17) | ❌ FAIL |
| 37 | `GET` | `/api/projects/{project_id}/export/bibtex` | 401 / 401 | A→B: 404 | Fallback `.bib` không escape & dùng `&` thay vì `and` (C-17) | ❌ FAIL |
| 38 | `GET` | `/api/projects/{project_id}/sections/{section_id}/citations` | 401 / 401 | A→B: 404 | 200 OK | ✅ PASS |
| 39 | `POST` | `/api/projects/{project_id}/sections/{section_id}/citations` | 401 / 401 | **FAIL (H-02)** | Liên kết `reference_id` User B (201); FK ảo → **500**; status>50 → **500** (C-20) | ❌ FAIL |
| 40 | `PUT` | `/api/projects/{project_id}/sections/{section_id}/citations/{citation_id}` | 401 / 401 | **FAIL IDOR (C-01)** | **User A ghi đè citation của User B (200 OK)**; `span_id` ảo / status>50 → **500** | ❌ FAIL |
| 41 | `POST` | `/api/ws/messages/{message_id}/export` | 401 / 401 | 403 chéo user | OAuth client trong `credentials.json` đã bị xóa (`Error 401: deleted_client`) + `run_local_server()` treo vô thời hạn (H-08) | ❌ FAIL |
| 42 | `WS` | `/api/ws/chat/{session_id}` | 403 (không 1008) | A→B: 403 | Treo event loop (C-06), ghi `"No answer generated."` khi disconnect (C-09), lặp 1006 vô hạn (H-07) | ❌ FAIL |
| 43 | `WS` | `/api/ws/studio/{project_id}` | 403 | A→B: 403 | 3/4 Copilot nodes crash 100% (C-11); `text: 12345` sập WS rò exception (M-13) | ❌ FAIL |
| 44 | `GET` | `/static/*` | Công khai | N/A | Phục vụ `/static/avatars/*.html` dưới dạng `text/html` (C-03) | ❌ FAIL |

### 1.4. Các hạng mục đã xác minh ĐẠT (PASS)
- **Chống XSS ở đầu vào văn bản**: Các chuỗi `<script>`, `<img onerror=...>`, `[click](javascript:alert(1))` trong Profile, Studio Editor và Chat đều được React/Markdown vô hiệu hóa an toàn (0 thực thi).
- **Chặn nhập trống ở UI Chat & Upload tệp sai đuôi ở Chat**: Nhấn Enter/Send với chuỗi khoảng trắng bị khóa đúng; chọn `.txt` ở ô chat báo lỗi rõ ràng `"Only PDF files (.pdf) are supported."`.
- **Cô lập cơ bản giữa các tài khoản**: `GET/PUT/DELETE` trên `/api/sessions`, `/api/projects`, `/api/projects/{id}/sections`, `/api/projects/{id}/references`, và WebSocket handshake đều trả về `404`/`403` khi User A truy cập tài nguyên của User B (ngoại trừ 2 lỗi IDOR trên `citations` ở C-01 và H-02).
- **Đăng xuất + nút Back trình duyệt & Token hỏng/hết hạn**: Sau khi đăng xuất và nhấn Back, `/settings/profile` và các trang bảo vệ chuyển ngay về `/login` không lộ dữ liệu cache.
- **Độ tương phản chữ Light/Dark & Kéo thả chia khung (Resizer)**: Độ tương phản WCAG trên `/login`, `/register`, `/chat`, `/settings/*`, `/analysis`, và Zone 1/Zone 2 `/studio` đạt chuẩn; kéo thả và double-click reset độ rộng Zone 1 & Zone 3 hoạt động mượt; tiếng Việt Unicode & Emoji hiển thị tốt trong Studio Editor và Chat.

---

## 2. LỖI NGHIÊM TRỌNG (CRITICAL BUGS — 21 LỖI)

### C-00. [Pre-Hotfix] Lỗi biên dịch HTTP 500 `ModuleParseError` làm sập toàn bộ Frontend
- **Phân loại**: Build Crash / Blocker *(đã vá khẩn tại `#45` để mở khóa QA)*
- **Vị trí mã nguồn**: [SplitPDFViewer.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/SplitPDFViewer.tsx#L38-L49)
- **Tái hiện**: Truy cập bất kỳ tuyến nào (`/login`, `/studio`, `/chat`) trước hotfix `#45` (commit `88d59a9`).
- **Thực tế**: Toàn bộ ứng dụng Next.js trả về HTTP 500 `ModuleParseError: Identifier 'pdfError' has already been declared` do khai báo trùng biến `pdfError`, `highlightBbox` và tham chiếu biến không tồn tại `pdfErrorState`, `autoHighlightBbox`.
- **Kỳ vọng**: Biên dịch sạch (`npx tsc --noEmit` và `next build` đạt exit 0) trước khi merge/commit.
- **Ảnh chụp**: [bug01_studio_500_compile_error.png](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug01_studio_500_compile_error.png)

---

### C-01. [Bảo mật — IDOR] Ghi đè `InlineCitation` của người dùng khác xuyên Tenant
- **Phân loại**: Security / Broken Access Control (IDOR)
- **Endpoint & Mã nguồn**: `PUT /api/projects/{project_id}/sections/{section_id}/citations/{citation_id}` — [projects.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/projects.py#L407-L429)
- **Nguyên nhân**: Hàm `update_inline_citation` gọi `_get_owned_project(db, project_id, current_user)` nhưng sau đó truy vấn thẳng `InlineCitation` theo `(id=citation_id, section_id=section_id)` mà **không kiểm tra `section_id` có thuộc `project_id` hay không**.
- **Tái hiện**: User A gửi `PUT /api/projects/{userA_project_id}/sections/{userB_section_id}/citations/{userB_citation_id}` với payload `{"claim_text": "OVERWRITTEN_BY_USER_A", "verification_status": "hijacked"}`.
- **Thực tế**: Trả về **`200 OK`** và ghi đè thành công vào bản ghi của User B trong PostgreSQL (đã xác minh bằng `GET` từ tài khoản User B).
- **Kỳ vọng**: Xác minh `PaperSection(id=section_id, project_id=project_id)` tồn tại; trả về `404 Not Found` nếu `section_id` không thuộc `project_id` của User A.

---

### C-02. [Bảo mật — Path Traversal] Xóa tệp tùy ý & Di chuyển tệp tùy ý trên máy chủ
- **Phân loại**: Security / Arbitrary File Deletion & Move
- **Endpoints & Mã nguồn**:
  - `DELETE /api/documents/bulk` — [main.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L690-L733)
  - `POST /api/documents/reassign` — [main.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L735-L793)
- **Nguyên nhân**: Tách `domain, filename = doc_id.split("::", 1)` và `target_domain = payload.target_domain.lower()`, ghép thẳng vào `os.path.join(RAW_DATA_PATH, ...)` rồi đưa trực tiếp vào `os.remove()`, `os.makedirs()`, `shutil.move()` với **0 bước làm sạch đường dẫn (`realpath` containment check)**. Ngoài ra, bất kỳ người dùng thường nào cũng có quyền xóa toàn bộ 618 PDF dùng chung.
- **Tái hiện**:
  1. `DELETE /api/documents/bulk` với `{"ids": ["it::../../nonexistent_qa_probe_999.txt"]}` → trả **`200 OK`** (vượt qua kiểm tra, đi thẳng tới `os.path.exists`/`os.remove`).
  2. `POST /api/documents/reassign` với `{"id": "it::../../nonexistent_qa_probe_999.pdf", "target_domain": "../../qa_escape"}` → trả `404 Source file not found` (không chặn traversal).
- **Thực tế**: Bất kỳ tài khoản đăng nhập nào đều có thể xóa `.env`, cơ sở dữ liệu cục bộ, hoặc mã nguồn backend.
- **Kỳ vọng**: Chuẩn hóa `clean_domain` (chỉ `[a-z0-9_-]+`, không rỗng), dùng `os.path.basename(filename)` và xác minh `os.path.realpath(path).startswith(os.path.realpath(RAW_DATA_PATH) + os.sep)`; phân quyền admin cho thao tác xóa corpus dùng chung.

---

### C-03. [Bảo mật — Stored XSS] Upload tệp tùy ý & Stored XSS qua ảnh đại diện (`/api/profile/avatar`)
- **Phân loại**: Security / Stored XSS & Unrestricted File Upload
- **Endpoint & Mã nguồn**: `POST /api/profile/avatar`, `GET /static/avatars/*` — [main.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L218-L246)
- **Nguyên nhân**: Chỉ kiểm tra header `file.content_type.startswith("image/")` do client tự khai báo, giữ nguyên phần mở rộng `ext = os.path.splitext(file.filename)[1]`, không kiểm tra magic bytes, không giới hạn dung lượng, và lưu trực tiếp vào thư mục tĩnh `/static/avatars/`.
- **Tái hiện**: Gửi `POST /api/profile/avatar` kèm tệp `xss.html` (nội dung `<script>alert(1)</script>`) với `Content-Type: image/png` hoặc `xss.svg` (`<svg onload=alert(1)>`) với `Content-Type: image/svg+xml`.
- **Thực tế**: Trả **`200 OK`** và sinh URL `http://127.0.0.1:8000/static/avatars/<uid>_<ts>.html`. Truy cập URL đó trả về `200 OK` với `Content-Type: text/html; charset=utf-8` (hoặc `image/svg+xml`), thực thi JavaScript trực tiếp trên origin backend.
- **Kỳ vọng**: Chỉ chấp nhận danh sách trắng `.png`, `.jpg`, `.jpeg`, `.webp`, xác thực magic bytes (Pillow/imghdr), giới hạn kích thước (≤ 2–5 MB) và gắn `Content-Disposition: inline` kèm `X-Content-Type-Options: nosniff`.

---

### C-04. `/register` Crash Trắng Trang React khi Backend trả về lỗi HTTP 422
- **Phân loại**: Frontend Crash
- **Vị trí mã nguồn**: [register/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/register/page.tsx#L88-L93) *(lỗi tiềm ẩn tương tự ở [login/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/login/page.tsx#L86-L91))*
- **Tái hiện**: Mở `/register` → nhập email `qa_crash@test.local` + mật khẩu hợp lệ → bấm `Create Account`.
- **Thực tế**: Regex phía client chấp nhận `.local`, nhưng Pydantic `EmailStr` ở backend từ chối với HTTP 422 có `detail` là **mảng object** `[{type, loc, msg, input, ctx}]`. Code đưa thẳng mảng này vào `setErrorSummary(detail)` rồi render `<span>{errorSummary}</span>` → React ném lỗi không bắt được **`Error: Objects are not valid as a React child`**, hiện màn hình lỗi trắng/sập trang (`"This page couldn't load"`).
- **Kỳ vọng**: Viết hàm trích xuất thông báo lỗi an toàn (xử lý cả `string` lẫn mảng `detail[].msg`) để hiển thị hộp cảnh báo thân thiện.
- **Ảnh chụp**: [bug_register_422_react_crash.png](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/bug_register_422_react_crash.png)

---

### C-05. Nhập sai mật khẩu trên `/login` gây Hard Reload xóa sạch thông báo lỗi & email
- **Phân loại**: Broken Core Flow (Authentication UX)
- **Vị trí mã nguồn**: [api.ts](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/services/api.ts#L31-L39), [login/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/login/page.tsx#L83-L93)
- **Tái hiện**: Mở `/login` → nhập email đã đăng ký + sai mật khẩu → bấm `Sign In`.
- **Thực tế**: Backend trả đúng `401 {"detail": "Incorrect email or password"}`, nhưng Axios response interceptor bắt **tất cả** HTTP 401 (kể cả request tới `/api/auth/login`) và chạy `window.location.href = '/login'`. Trang tải lại cứng sau ~0.5s, xóa sạch email vừa gõ và khiến người dùng không bao giờ đọc được lý do đăng nhập thất bại.
- **Kỳ vọng**: Bỏ qua lệnh redirect trong interceptor khi `err.config?.url` chứa `/api/auth/login` hoặc `window.location.pathname === '/login'`.
- **Ảnh chụp**: [bug_login_wrong_pw_wiped_reload.png](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/bug_login_wrong_pw_wiped_reload.png)

---

### C-06. LangGraph Node đồng bộ trong `websocket_chat` làm treo cứng toàn bộ FastAPI Server & Chat mất 3–5+ phút
- **Phân loại**: Performance / Architecture / Server Freeze
- **Vị trí mã nguồn**: [chat.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/chat.py#L169-L189), [nodes.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/agent/nodes.py#L100-L149), `.env:16`
- **Tái hiện**: Gửi câu hỏi RAG thông thường trên `/chat/{session_id}` (ví dụ `"Explain the Transformer self-attention mechanism..."`), đồng thời gọi `GET /api/health` hoặc `GET /api/sessions/{id}`.
- **Thực tế**:
  - Chỉ riêng `router` mất **90.23 giây**; cả lượt hỏi vượt **210–260 giây** vẫn chưa ra `final_answer` (timeout liên tục).
  - Vì các node LangGraph viết dạng `def` đồng bộ chạy trong `async def websocket_chat`, **toàn bộ event loop uvicorn bị chặn cứng** — kể cả `/api/health` cũng treo (`ReadTimeout`) cho đến khi Ollama trả lời xong.
  - Bốn nguyên nhân cộng hưởng: (1) `OLLAMA_NUM_GPU=8` đẩy ~70% lớp `qwen2.5:7b` lên CPU; (2) `normalize_query()` gọi thêm 1 lượt LLM sửa lỗi tiếng Việt cho mọi câu tiếng Anh (xem C-07); (3) 3–5 lần gọi LLM nối tiếp; (4) `stream_mode="updates"` không phát bất kỳ `token` nào (người dùng nhìn dấu chấm xoay nhiều phút liền).
- **Kỳ vọng**: Đẩy tác vụ blocking vào threadpool (`asyncio.to_thread` / `async` Ollama client), cấu hình GPU hợp lý, và stream từng token theo thời gian thực.

---

### C-07. `query_normalizer.py` làm biến dạng công thức/thuật ngữ khoa học qua bộ giải mã VNI & chạy spellcheck tiếng Việt trên tiếng Anh
- **Phân loại**: Data Corruption / Core RAG Defect
- **Vị trí mã nguồn**: [query_normalizer.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/tools/query_normalizer.py#L57-L167)
- **Nguyên nhân**: `_is_vni_token()` coi **mọi từ có chữ cái Latin + chữ số 1–9** là gõ dấu VNI, tự động xóa chữ số và biến thành dấu tiếng Việt! Ngoài ra `_VIET_SYLLABLE_PATTERNS` khớp các tổ hợp `th`, `tr`, `ph`, `qu`, `ch` vốn đầy rẫy trong tiếng Anh.
- **Tái hiện thực tế (đã kiểm chứng trực tiếp)**:
  - `'CO2 emissions'` → **`'CÒ emissions'`**
  - `'H2O molecule'` → **`'HO molecule'`**
  - `'GPT4 vs Llama3'` → **`'GPT vs Llamả'`**
  - `'ResNet50 architecture'` → **`'ResNẹt architecture'`**
  - `'COVID19 vaccine'` → **`'COVÍĐ vaccine'`**
  - `'Python3 code'` → **`'Pythỏn code'`**
  - `'Solve dy/dx = 2x'` *(chính thẻ gợi ý mặc định của app!)* → **`'Solve dy/dx = x'`** (làm sai đề toán!)
  - `'Explain the Transformer self-attention mechanism'` → `_needs_llm_spellcheck()` trả `True`, gọi LLM tiếng Việt chạy vô ích.
- **Kỳ vọng**: Tắt giải mã VNI trên chuỗi tiếng Anh, công thức toán/hóa học và mã model (`CO2`, `H2O`, `2x`, `GPT4`, `ResNet50`); chỉ kích hoạt chuẩn hóa tiếng Việt khi phát hiện rõ văn bản tiếng Việt.

---

### C-08. Định tuyến đa lĩnh vực (`classify_domain`) đẩy nhầm 7/8 lĩnh vực về `'it'` & Giao diện `/chat` thiếu chế độ `'All / Auto'`
- **Phân loại**: Broken Core Flow (Multi-Domain Routing)
- **Vị trí mã nguồn**: [local_rag.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/local_rag.py#L169-L185), [Sidebar.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/Sidebar.tsx#L246-L269), [useWebSocket.ts](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/hooks/useWebSocket.ts#L233)
- **Tái hiện**:
  1. Kiểm tra dropdown chọn lĩnh vực trong `/chat`: chỉ liệt kê 8 domain lẻ, **không có tùy chọn `All Domains (Auto)`**. Vì mặc định là `'it'`, `router_node` không bao giờ gọi `classify_domain()` từ UI.
  2. Gửi `domain: "all"` trực tiếp qua WS: dòng 170 `local_rag.py` khớp chuỗi con `"it"` không ranh giới từ (`"it" in query_lower`) TRƯỚC các domain khác:
     - Physics (`"gravitational ... with LIGO"`) → **`it`** (`grav-it-ational`, `w-it-h`)
     - Electronics (`"CMOS circuit transistor"`) → **`it`** (`circu-it`)
     - Medicine (`"mitosis and antibiotic"`) → **`it`** (`m-it-osis`)
     - Law (`"litigation and arbitration"`) → **`it`** (`l-it-igation`, `arb-it-ration`)
     - Economics (`"with inflation and credit"`) → **`it`** (`w-it-h`, `cred-it`)
     - Math (`"limit of a convergent sequence"`) → **`it`** (`lim-it`)
     - Agriculture (`"drip irrigation improve crop yield"`) → rơi về mặc định **`physics`**.
- **Kỳ vọng**: Thêm tùy chọn `"All Domains (Auto)"` trong UI và sửa heuristic sang regex ranh giới từ (`\bit\b`) bao phủ đủ cả 8 lĩnh vực.

---

### C-09. Tải lại trang (F5) hoặc ngắt kết nối giữa luồng Chat ghi vĩnh viễn `"No answer generated."` vào PostgreSQL
- **Phân loại**: Data Corruption
- **Vị trí mã nguồn**: [chat.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/chat.py#L170-L209)
- **Tái hiện**: Gửi tin nhắn trong `/chat/{session_id}` → bấm F5 hoặc chuyển phiên trong lúc Agent đang suy nghĩ → chờ backend chạy xong rồi mở lại phiên.
- **Thực tế**: Khi client ngắt kết nối, `safe_send()` trả về `False` và `break` khỏi vòng lặp **trước khi** gọi `state.update(node_state)`. `final_state` rỗng nên backend lấy mặc định `"No answer generated."` và lưu vĩnh viễn vào bảng `messages` (đã tái hiện trên 4 phiên khác nhau trong Postgres).
- **Kỳ vọng**: Tách việc cập nhật `state` khỏi `safe_send()` (hoặc hủy sạch tác vụ mà không lưu tin nhắn rỗng/lỗi giả vào DB).

---

### C-10. Nhấn nhanh nút Gửi (`Send`) gửi trùng lặp nhiều tin nhắn & sinh 6+ bong bóng mồ côi
- **Phân loại**: Broken Core Flow / Concurrency Bug
- **Vị trí mã nguồn**: [ChatWindow.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/ChatWindow.tsx#L144-L151), [useWebSocket.ts](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/hooks/useWebSocket.ts#L210-L241)
- **Tái hiện**: Gõ câu hỏi vào `#chat-input` rồi bấm nhanh `#chat-send-btn` 3 lần trong ~50ms.
- **Thực tế**: Vì `handleSend` chỉ dựa trên state bất đồng bộ `isThinking`, cả 3 lần click đều vượt qua điều kiện trước khi React kịp re-render → bắn 3 frame WS trùng nhau và tạo **6 bong bóng** (3 user + 3 agent) trên màn hình.
- **Kỳ vọng**: Dùng `useRef` khóa đồng bộ tức thì (`isSendingRef.current = true`) và thêm khóa xử lý tuần tự theo phiên phía backend.

---

### C-11. 3/4 Backend AI Copilot Nodes của SciStudio crash 100% (`TypeError` + lỗi cắt 6 ký tự)
- **Phân loại**: Broken Core Feature / Backend Crash
- **Vị trí mã nguồn**: [studio_nodes.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/agent/studio_nodes.py#L39-L41) (cùng dòng 82–84, 196–198), [local_rag.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/local_rag.py#L322), [studio_ws.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/studio_ws.py#L137-L143)
- **Tái hiện**: Kết nối `ws://127.0.0.1:8000/api/ws/studio/{project_id}?token=<jwt>` và gửi `{"mode": "citation"|"matrix"|"audit", "text": "...", "domain": "it"}`.
- **Thực tế**: Cả 3 node (`literature_matrix_node`, `citation_suggest_node`, `reviewer2_audit_node`) sập ngay lập tức với lỗi `retrieve_context() got an unexpected keyword argument 'top_k'` và ngắt WebSocket. Hơn nữa, `retrieve_context(query, domain, k=5)` trả về kiểu **`str`** chứ không phải `List[str]`, nên dòng `"\n\n---\n\n".join(docs[:6])` dù sửa `top_k` thành `k` vẫn sẽ cắt sai thành 6 ký tự đầu tiên!
- **Kỳ vọng**: Đổi tham số thành `k=6`/`k=5` và xử lý trực tiếp chuỗi `str` trả về từ `retrieve_context()`.

---

### C-12. Floating AI Toolbar là Mock cứng phá KaTeX & Zone 3 AI Copilot Tab là `<input>` chết
- **Phân loại**: Fake / Unwired Core Feature
- **Vị trí mã nguồn**: [AcademicEditor.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone2_Canvas/AcademicEditor.tsx#L177-L194), [Zone3Pane.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/Zone3Pane.tsx#L124-L149)
- **Tái hiện**:
  1. Trong `/studio`, gõ `We tested a lot and found $E=mc^2$ works really well.`, bôi đen và bấm từng nút trên Floating AI Toolbar.
  2. Mở Zone 3 → tab `AI Copilot` → gõ câu hỏi và bấm Enter.
- **Thực tế**:
  - `Polish Tone` không gọi API — lập tức ghi đè đoạn bôi đen (xóa sạch `$E=mc^2$`) bằng 1 câu gắn cứng `"Furthermore, systematic empirical evaluation..."` *(trong khi gọi trực tiếp `tone_polish` trên WS backend thực sự giữ nguyên `$E=mc^2$` và `\cite{...}` sau 32.1s!)*.
  - `Condense` và `Expand` không làm gì cả (silent no-op).
  - `Find Evidence` chỉ chuyển tab Zone 3 sang `AI Copilot`, không truyền đoạn chọn hay truy vấn gì.
  - `#zone3-copilot-input` không có `value`, `onChange`, `onKeyDown`, nút gửi hay WebSocket client (0 kết nối WS tới `/api/ws/studio/{id}`); không có giao diện nào cho **Literature Matrix** hay **Reviewer-2 Auditor**.
- **Kỳ vọng**: Kết nối đầy đủ Floating Toolbar & Zone 3 AI Copilot với `/api/ws/studio/{project_id}`, có nút chọn 4 chế độ Copilot và trạng thái tải/áp dụng kết quả.
- **Ảnh chụp**: [bug_studio_polish_hardcoded_destroys_katex.png](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_studio_polish_hardcoded_destroys_katex.png) · [bug_studio_zone3_dead_copilot.png](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_studio_zone3_dead_copilot.png)

---

### C-13. Zone 3 PDF Verifier bị kẹt vĩnh viễn ở `sample.pdf` (404 / `ERR_BLOCKED_BY_ORB`)
- **Phân loại**: Broken Core Feature
- **Vị trí mã nguồn**: [SplitPDFViewer.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/SplitPDFViewer.tsx#L30-L82)
- **Tái hiện**: Gắn 1 tài liệu PDF thật trong corpus vào Bibliography → bấm `\cite{key}` trên thanh Detected Citations hoặc bấm `"Open in PDF Verifier"` trong tab BibTeX.
- **Thực tế**: Tiêu đề phía trên có đổi theo tên bài báo, nhưng `<img>` và `/spans` vẫn gọi `GET /api/documents/it/sample.pdf/page-image?page=1&dpi=150` → `404` / `net::ERR_BLOCKED_BY_ORB`. Các hàm `setDocName`, `setDomain`, `setTotalPages` **chưa bao giờ được gọi** ở bất kỳ đâu trong file; `activeCitation.pdfName`, `domain`, `page`, `citedSnippet` bị bỏ qua hoàn toàn và `pdfError` không bao giờ reset.
- **Kỳ vọng**: Đồng bộ `domain`, `docName`, `page` từ `activeCitation` / `currentProject.references`, cập nhật `totalPages` từ header `X-Total-Pages`, và reset `pdfError` mỗi khi đổi tài liệu/trang.
- **Ảnh chụp**: [bug02_studio_initial_sample_pdf_404.png](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug02_studio_initial_sample_pdf_404.png) · [bug05_citation_click_still_sample_pdf.png](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug05_citation_click_still_sample_pdf.png)

---

### C-14. Endpoint `GET /api/documents/{domain}/{doc_name}/spans` luôn crash HTTP 500 khi có `q` và `page`
- **Phân loại**: Backend Unhandled HTTP 500
- **Vị trí mã nguồn**: [main.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L449-L495)
- **Tái hiện**: `GET /api/documents/it/<real_pdf>/spans?page=1&q=retrieval+augmented+generation` (kèm Bearer token).
- **Thực tế**: Trả về **`500 Internal Server Error`**. Dòng 460 dùng biến `BASE_DIR` chưa từng định nghĩa (nằm ngoài khối `try:`) gây `NameError`, dòng 467 gọi `re.sub(...)` dù `backend/main.py` chưa `import re`, và thiếu kiểm tra path traversal trên `doc_name`. Ngoài ra bảng `document_spans` hiện có 0 dòng cho các PDF mẫu ngành IT nên trạng thái `Grounded` không thể kích hoạt.
- **Kỳ vọng**: Import `re`, dùng `RAW_DATA_PATH` kèm kiểm tra `realpath`, và xử lý ngoại lệ trả JSON rõ ràng thay vì 500.

---

### C-15. Mất dữ liệu bản nháp âm thầm khi chuyển Section trong 2 giây debounce Auto-Save
- **Phân loại**: Silent Data Loss
- **Vị trí mã nguồn**: [useAutoSave.ts](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/hooks/useAutoSave.ts#L13-L48)
- **Tái hiện**: Mở section `Introduction` → gõ nội dung mới → bấm chuyển sang `Abstract` trong vòng `< 2000ms` (vd 0.4s) → đợi 3 giây → bấm F5.
- **Thực tế**: Hàm cleanup ở dòng 44 gọi `clearTimeout(timerRef.current)` mà **không gửi lưu (flush)** phần đã sửa → toàn bộ chỉnh sửa ở `Introduction` mất trắng sau F5. Đồng thời `lastSavedContentRef` không được reset khi `sectionId` thay đổi, nên chỉ bấm xem một section chưa hề sửa cũng bật badge `Saving…` và gọi `PUT` thừa.
- **Kỳ vọng**: Flush (lưu ngay) nội dung cũ trước khi đổi `sectionId` hoặc unmount, và cập nhật `lastSavedContentRef` mỗi khi nạp section mới.
- **Ảnh chụp**: [studio_dark_mode_check.png](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/studio_dark_mode_check.png)

---

### C-16. Section mới tạo trong Zone 1 không xuất hiện trên Sidebar cho đến khi tải lại trang (F5)
- **Phân loại**: Broken Core Flow (State Sync)
- **Vị trí mã nguồn**: [ProjectSidebar.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone1_Outline/ProjectSidebar.tsx#L33-L50), [studioStore.ts](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/lib/studioStore.ts)
- **Tái hiện**: Bấm dấu `+` (`Add new section`) ở Zone 1 → nhập tiêu đề `6. Limitations & Future Work` → bấm Add.
- **Thực tế**: `POST /api/projects/{id}/sections` trả về `201 Created`, nhưng hàm chỉ gọi `setActiveSectionId(res.id)` mà **quên thêm `res` vào mảng `sections` trong `useStudioStore`**. Sidebar vẫn chỉ hiện 6 section cũ và trình soạn thảo không chuyển sang section mới cho tới khi F5.
- **Kỳ vọng**: Thêm action `addSection(res)` (hoặc `setSections([...sections, res])`) ngay khi tạo thành công.
- **Ảnh chụp**: [bug03_add_section_missing_from_sidebar.png](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug03_add_section_missing_from_sidebar.png)

---

### C-17. Xuất PDF biên dịch (`compile`) gắn cứng tiêu đề demo, trắng Cột 1 & rò rỉ LaTeX; Xuất `.tex`/`.bib` không escape ký tự đặc biệt
- **Phân loại**: Broken Core Export Pipeline
- **Vị trí mã nguồn**: [export_service.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/export_service.py#L127-L194) và [export_service.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/export_service.py#L239-L325)
- **Tái hiện**: Tạo dự án trống hoặc dự án có ký tự đặc biệt (`95% accuracy on R&D_dataset #1 using C:\Users\path`), bảng Markdown (`| Metric | Value |`), danh sách `- Item`, nội dung >3200 ký tự → xuất cả 4 định dạng (PDF, Overleaf ZIP, `.tex`, `.bib`).
- **Thực tế**:
  1. **PDF fallback (PyMuPDF do thiếu `tectonic`)**:
     - Gắn cứng tiêu đề `"Empirical Evaluation of Tri-Tier Agentic RAG for Scientific Discovery"` trên MỌI dự án (bỏ qua `project.title`).
     - Với nội dung >1400 ký tự, `insert_textbox(col1_rect, body_text[:1400])` tràn khung khiến **Cột 1 bị trắng trơn hoàn toàn**, Cột 2 cắt ngang giữa từ ở ký tự 3200 (chỉ tối đa 1 trang, mất hết các section sau).
     - Với dự án rỗng, in nguyên lệnh LaTeX thô (`\IEEEoverridecommandlockouts`, `\begin{document}`, `\affil{...}`) vào Cột 1 và tự bịa đoạn văn giả vào Cột 2 (`"Empirical benchmark evaluation demonstrates..."`).
  2. **Raw LaTeX (`.tex`) & BibTeX (`.bib`)**: Không escape `%`, `&`, `_`, `#`, `\` ngoài công thức toán và giữ nguyên cú pháp bảng/danh sách Markdown → chắc chắn lỗi biên dịch khi tải lên Overleaf; fallback `.bib` thiếu `venue`/`doi` và giữ `&` trong trường `author` thay vì `and`.
- **Kỳ vọng**: Lấy đúng `project.title`/tác giả, hỗ trợ dàn nhiều trang động (hoặc cài Tectonic), escape đầy đủ ký tự LaTeX ngoài vùng math, và chuyển đổi bảng/danh sách Markdown sang LaTeX chuẩn.
- **Ảnh chụp**: [bug_export_compiled_pdf_hardcoded_title.png](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_export_compiled_pdf_hardcoded_title.png)

---

### C-18. Upload/Xóa 1 PDF làm treo cứng FastAPI (>40s) & Tệp PDF giả header `%PDF-` gây HTTP 500 ở `/page-image`
- **Phân loại**: Server Freeze / Unhandled HTTP 500
- **Vị trí mã nguồn**: [main.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L426-L447), [main.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L631-L688), `source_code/Source/ingestion.py:67-125`
- **Tái hiện**:
  1. Upload 1 PDF 1 trang qua `POST /api/documents/upload`, rồi gọi ngay `DELETE /api/documents/bulk` hoặc `/api/auth/login`.
  2. Upload tệp `corrupt.pdf` chỉ chứa `b"%PDF-1.7\nNOT_REAL_PDF_DATA"` (qua kiểm tra 200 OK), rồi gọi `GET /api/documents/it/corrupt.pdf/page-image?page=1`.
- **Thực tế**:
  1. `BackgroundTasks` chạy `ingest_docs()` đồng bộ trong cùng tiến trình (quét ChromaDB + gọi Ollama embeddings), làm **đóng băng toàn bộ API server 30–60+ giây** (`ReadTimeout`).
  2. PyMuPDF ném `FileDataError` không bắt lỗi → **`500 Internal Server Error`**.
- **Kỳ vọng**: Xác thực tệp PDF thực sự mở được bằng `fitz.open(stream=...)` ngay khi upload (trả 400 nếu hỏng); tách ingestion ra worker tiến trình riêng (Celery/RQ/subprocess) thay vì chặn tiến trình web chính.

---

### C-19. Trình xem PDF trong `/settings/library` chỉ hiển thị văn bản giả `Lorem ipsum`
- **Phân loại**: Fake Core Feature
- **Vị trí mã nguồn**: [settings/library/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/library/page.tsx#L1049-L1094)
- **Tái hiện**: Vào `/settings/library` → bấm vào tên bất kỳ bài báo nào hoặc biểu tượng con mắt (`View Document`) → bấm `Save Highlighted Snippet`.
- **Thực tế**: Modal mở ra luôn hiển thị 3 đoạn chữ giả **`Lorem ipsum dolor sit amet...`**, không gọi bất kỳ API PDF nào. Nút `Save Highlighted Snippet` chỉ hiện toast xanh và đóng modal — **không hề lưu** gì vào `/settings/snippets`.
- **Kỳ vọng**: Hiển thị nội dung PDF thực tế thông qua `/api/documents/{domain}/{name}/pdf` (kèm Blob/Bearer auth) hoặc `/page-image`, và lưu thật snippet vào backend.
- **Ảnh chụp**: [bug_library_fake_pdf_viewer.png](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_library_fake_pdf_viewer.png)

---

### C-20. 18 Kịch bản HTTP 500 không xử lý trên 9 API Endpoints do tràn độ dài cột DB (`StringDataRightTruncation`) & Khóa ngoại ảo (`ForeignKeyViolation`)
- **Phân loại**: Backend Stability / Unhandled HTTP 500 + CORS-less Browser Error
- **Vị trí mã nguồn**: [schemas.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/schemas.py#L28-L216), [models.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/models.py#L27-L148), [projects.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/projects.py#L149-L429)
- **Tái hiện trực tiếp (tất cả 18 trường hợp đều trả HTTP 500)**:
  - **Tràn `VARCHAR` (15 kịch bản trên 9 endpoints)**:
    - `PUT /api/profile`: `name` >255, `avatar_url` >500 → **500** (UI hiện nhầm `"verify your connection"` + badge lỗi Next.js).
    - `POST /api/sessions`: `title` >255 → **500**.
    - `POST /api/projects` & `PUT /api/projects/{id}`: `title` >500 (PUT), `template_type` >50, `primary_domain` >50, `target_venue` >255 → **500**.
    - `POST /api/projects/{id}/sections`: `title` >100 ký tự làm tràn cột `slug VARCHAR(100)` → **500** (UI Zone 1 không báo lỗi, treo form mở + `AxiosError: Network Error` do 500 mất CORS header); `title` >255 (POST & PUT) → **500**.
    - `POST /api/projects/{id}/references`: `bibtex_key` >100, `doi` >100, `venue` >255, `title` >500 → **500**.
    - `POST` & `PUT .../citations`: `verification_status` >50 → **500**.
  - **Khóa ngoại không tồn tại (3 kịch bản)**:
    - `POST .../citations` với `reference_id` hoặc `span_id` UUID ảo → **500**.
    - `PUT .../citations/{cid}` với `span_id` UUID ảo → **500**.
- **Kỳ vọng**: Bổ sung `Field(..., max_length=...)` khớp 100% với độ dài cột `models.py`, cắt `slug = slug[:100]`, kiểm tra tồn tại FK trước khi ghi và bắt `IntegrityError` trả về `422`/`404`/`400`.
- **Ảnh chụp**: [bug_profile_long_string_500.png](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/bug_profile_long_string_500.png)

---

## 3. LỖI CHỨC NĂNG & BẢO MẬT MỨC CAO (HIGH-SEVERITY BUGS — 24 LỖI)

| Mã | Khu vực | Tiêu đề lỗi | Tái hiện & Thực tế vs Kỳ vọng | Vị trí mã nguồn / Ảnh |
| :---: | :--- | :--- | :--- | :--- |
| **H-01** | Bảo mật | **`/page-image` hoàn toàn thiếu xác thực** | Gọi `GET /api/documents/medicine/<file>.pdf/page-image?page=1` **không kèm JWT** (hoặc JWT giả) vẫn trả `200 OK` (PNG 44KB). Kỳ vọng: bắt buộc `Depends(get_current_user)` (hoặc signed URL ngắn hạn). | [main.py:426-447](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L426-L447) |
| **H-02** | Bảo mật / IDOR | **Liên kết `reference_id` của người dùng khác khi tạo Inline Citation** | User A gửi `POST /api/projects/{projA}/sections/{secA}/citations` với `reference_id` của User B → **`201 Created`**. Kỳ vọng: xác minh `reference_id` thuộc `project_id`. | [projects.py:376-404](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/projects.py#L376-L404) |
| **H-03** | Bảo mật | **Vượt cô lập domain bằng `domain=$$$` trên `/pdf`** | `GET /api/documents/$$$/medicine/<file>.pdf/pdf` tạo `clean_domain=""` → `base_dir=data/raw` → trả **`200 OK`** đọc chéo domain. Kỳ vọng: `if not clean_domain: raise 400`. | [main.py:391-409](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L391-L409) |
| **H-04** | Bảo mật / Auth | **Rò rỉ `localStorage` chéo người dùng sau khi đăng xuất** | User A thêm tag `QA_LEAK_TAG`, tắt 2FA → Sign out → User B đăng nhập trên cùng trình duyệt vẫn thấy nguyên `QA_LEAK_TAG`, `twoFA: false`, `active_domain`, `custom_domains` của User A vì Logout chỉ xóa `access_token`. | [useAuth.ts:49-53](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/hooks/useAuth.ts#L49-L53) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/bug_cross_user_localstorage_leak.png) |
| **H-05** | Auth | **Đăng ký phân biệt chữ hoa/thường & hỏng đăng nhập email viết hoa** | Đăng ký `qa_auth@example.com` (201) rồi `QA_AUTH@example.com` vẫn cho `201` (2 tài khoản trùng). Đăng nhập bằng `QA_AUTH@EXAMPLE.COM` trả `401`. Kỳ vọng: `.strip().lower()` ở cả đăng ký và đăng nhập. | [main.py:156-188](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L156-L188) |
| **H-06** | Auth / Stability | **`useAuth.ts` đăng xuất người dùng hợp lệ khi gặp bất kỳ lỗi mạng/timeout nào** | Chuyển trang lúc backend đang bận ingest → `catch` bắt mọi lỗi (không phân biệt 401 vs 500/timeout), xóa `access_token` và đẩy ra `/login`. | [useAuth.ts:34-43](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/hooks/useAuth.ts#L34-L43) |
| **H-07** | Chat / WS | **Phiên đã xóa / URL UUID sai rơi vào vòng lặp `Reconnecting` vô hạn mỗi 3s** | Mở `/chat/<deleted-uuid>` hoặc `/chat/bad-id`: REST 404/422 bị nuốt im lặng; WS đóng trước `accept()` thành HTTP 403 → browser phát `code=1006` (khiến nhánh `if (event.code === 1008)` là mã chết), treo nút nhập và spam 403 mỗi 3 giây vô hạn. | [chat.py:83-103](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/chat.py#L83-L103), [useWebSocket.ts:160-183](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/hooks/useWebSocket.ts#L160-L183) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/20f29008-e4e5-4bd4-8108-319210254835/02_deleted_session_infinite_reconnect.png) |
| **H-08** | Chat / Google OAuth & Export | **Google Workspace OAuth lỗi `Error 401: deleted_client` + Treo vô thời hạn trên Server + Mất link xuất ngay khi stream kết thúc** | (1) `credentials.json` chứa OAuth 2.0 Client ID đã bị xóa trên Google Cloud, khi `token.json` hết hạn/thiếu, `tools/google_workspace.py:73-83` chạy `InstalledAppFlow.run_local_server(port=8080, open_browser=True)` ngay trong HTTP handler → mở trang Google báo lỗi **`"Access blocked: Authorization Error — The OAuth client was deleted. Error 401: deleted_client"`** đồng thời **làm treo vô thời hạn** request `POST /api/ws/messages/{id}/export` chờ callback `localhost:8080` không bao giờ hoàn tất. (2) `useWebSocket.ts:119-130` ghi `exportLinks` (camelCase) nhưng `MessageBubble.tsx:63` đọc `export_links` (snake_case) khi `isStreaming=false` → link xuất biến mất cho tới khi F5. Kỳ vọng: thay mới `credentials.json` hợp lệ (hoặc OAuth web flow + nút kết nối trong Settings), không bao giờ gọi `run_local_server()` chặn trong FastAPI (trả ngay HTTP 400 kèm hướng dẫn kết nối lại khi token không hợp lệ), và thống nhất `export_links`. | [google_workspace.py:30-31,73-83](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/tools/google_workspace.py#L73-L83), [MessageBubble.tsx:63](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/MessageBubble.tsx#L63) · [Ảnh OAuth deleted_client](file:///C:/Users/thiet/.gemini/antigravity/brain/ff01ee53-c784-4d4a-b255-c0af805829c1/.user_uploaded/media_1797853625360_c8a92214.png) |
| **H-09** | Chat / UI | **`AgentThoughtBar` kẹt mọi bước ở trạng thái `Running`, đóng băng tiêu đề & biến mất khi xong** | (1) `useWebSocket.ts` đẩy `status:'running'` và không bao giờ chuyển bước cũ sang `'done'`; (2) tiêu đề kẹt mãi ở `"Routing Query"`; (3) thiếu ánh xạ tên `retrieve_local`/`export_report`/`expert_consult`; (4) `ChatWindow.tsx:325` ẩn luôn thanh suy luận ngay khi trả lời xong. | [useWebSocket.ts:60-69](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/hooks/useWebSocket.ts#L60-L69), [AgentThoughtBar.tsx:41-50](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/AgentThoughtBar.tsx#L41-L50) |
| **H-10** | Chat / RAG VN | **Regex chấm điểm tài liệu (`grade_documents_node`) loại bỏ sạch từ tiếng Việt có dấu** | Dùng regex chỉ ASCII `\b[a-zA-Z0-9_\-]{3,}\b` trên `"Giải thích định luật bảo toàn năng lượng trong vật lý"` → chỉ lọc được `['trong']` (bị loại bởi stopword) → `question_tokens = set()` → bỏ qua hoàn toàn bước đánh giá liên quan & tắt Web Fallback cho tiếng Việt. | [nodes.py:220-238](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/agent/nodes.py#L220-L238) |
| **H-11** | Chat / Citations | **Trích xuất trích dẫn dùng regex demo cứng (`Vaswani\|Devlin\|Lewis\|Attention`), không bấm mở PDF & cắt cụt văn bản sau Mermaid** | `ScientificConsole.tsx:184` bắt mọi câu chứa chữ `"attention"` làm trích dẫn và render thẻ `<div>` chết (không bấm được); `generate_node` không yêu cầu LLM trích dẫn nguồn; `tools/formatter.py:155-169` cắt bỏ sạch chữ và trích dẫn đứng sau khối Mermaid. | [ScientificConsole.tsx:172-190](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/ScientificConsole.tsx#L172-L190), `tools/formatter.py:155-169` |
| **H-12** | Chat / Sessions | **Thiếu hoàn toàn tính năng đổi tên phiên chat & Tiêu đề tự động không cập nhật live** | Không có nút Rename trên Sidebar; `PUT`/`PATCH /api/sessions/{id}` trả `405 Method Not Allowed`; tác vụ nền sinh tiêu đề không phát sự kiện WS nên TopBar & Sidebar kẹt mãi ở `"New Conversation"` cho đến khi F5. | [main.py:250-285](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L250-L285), [chat.py:225-244](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/chat.py#L225-L244) |
| **H-13** | Chat / Config | **Cấu hình LLM từ `/settings/config` bị bỏ qua ở `/chat` & Python REPL quảng cáo nhưng bị tắt mặc định** | `chat.py` chỉ đọc `strict_offline_mode`; model/temperature/max_tokens bị bỏ qua vì `local_rag.py` khởi tạo 1 singleton `ChatOllama` tĩnh. `ENABLE_PYTHON_REPL` không bật trong `.env` nên luôn báo `PermissionError` dù thẻ chào `/chat` quảng cáo tính năng này. | [chat.py:153-169](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/chat.py#L153-L169), [nodes.py:256-261](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/agent/nodes.py#L256-L261) |
| **H-14** | Studio / PDF | **Nút `Open PDF` & `Open raw PDF endpoint` luôn lỗi HTTP 401** | Thẻ `<a href=".../pdf" target="_blank">` không gửi header `Authorization: Bearer` → tab mới luôn hiển thị `{"detail":"Not authenticated"}`. | [SplitPDFViewer.tsx:83,177,218](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/SplitPDFViewer.tsx#L83) |
| **H-15** | Studio / Editor | **Slash Commands không gõ lọc được + Bật nhầm trên URL + Nút Bold/Italic phá hủy chữ đang chọn** | (1) Gõ `/math` làm đóng menu ngay ký tự `m` (`val[cursor-1]==='/'`), còn gõ `https://` lại mở nhầm SlashMenu; `/cite` luôn chèn cứng `\cite{vaswani2017attention}`. (2) Bôi đen `world` rồi bấm Bold thay thế mất chữ `world` thành `**bold text**`; ở chế độ Preview cả 6 nút định dạng vẫn bấm được nhưng vô tác dụng. | [AcademicEditor.tsx:82-135,161](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone2_Canvas/AcademicEditor.tsx#L82-L135) |
| **H-16** | Studio / CRUD | **Thiếu giao diện quản lý Project, Sửa/Xóa/Sắp xếp Section & CRUD Bibliography** | Trong `/studio` hoàn toàn không có nút tạo/đổi tên/chuyển/xóa Project, không sửa/xóa/kéo sắp xếp Section, không thêm/sửa/xóa Reference. Backend cũng thiếu luôn `PUT` và `DELETE /api/projects/{id}/references/{ref_id}` (404). | [ProjectSidebar.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone1_Outline/ProjectSidebar.tsx), [projects.py:239-278](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/projects.py#L239-L278) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug06_bibtex_tab_no_crud.png) |
| **H-17** | Studio / Grounding | **Tích xanh giả `Page located` trên PDF 404 & trích dẫn không tồn tại** | Bấm `\cite{missingKey2025}` (không có trong Bibliography) hoặc khi `sample.pdf` lỗi 404 vẫn hiện icon tích xanh `Page located: \cite{missingKey2025}` ngay trên dòng báo lỗi thiếu PDF, không cảnh báo thiếu trích dẫn. | [SplitPDFViewer.tsx:139-158](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/SplitPDFViewer.tsx#L139-L158) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug05_citation_click_still_sample_pdf.png) |
| **H-18** | Studio / Copilot | **`route_studio_task` bị cướp luồng theo từ khóa & định tuyến sai mode `expand`/`condense`** | Gửi `mode="matrix"` với câu chứa chữ `"audit"` → bị chuyển sang `reviewer2_audit` vì hàm kiểm tra từ khóa trước `task_mode`. Mode `expand`/`condense` rơi im lặng vào `literature_matrix`. | `agent/studio_graph.py:16-27`, [studio_ws.py:86-93](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/studio_ws.py#L86-L93) |
| **H-19** | Responsive | **Vỡ bố cục nghiêm trọng `/studio` ở `1024×768`, `768×900` & `390×844`** | Zone 1 (260px) + Rail (56px) + Zone 3 (460px) chiếm 776px cố định: ở `1024px` ép khung soạn thảo Split xuống còn **83px**; ở `768px` đẩy Zone 3 tràn khỏi màn hình ~300px (mất nút đóng & tab); ở mobile `390px` Zone 1 vẫn mở mặc định che gần hết editor. | [studio/page.tsx:39-41,340-415](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/studio/page.tsx#L39-L41) · [1024px](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug08_narrow_1024_layout_squeeze.png) · [768px](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/resp_studio_768x900.png) · [390px](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/resp_studio_mobile_390x844.png) |
| **H-20** | Analytics | **KPI trên `/analysis` mâu thuẫn trực diện biểu đồ SOTA + chỉ xem được 50/500 cases** | Thẻ KPI live báo Relevance **55.7%**, Faithfulness **42.4%**, Latency **83.41s** (`Below Target`), nhưng biểu đồ SOTA gắn cứng ngay dưới lại ghi `Proposed Agentic RAG (Ours)`: Relevance **73%**, Faithfulness **62%**, Latency **3.65s**! Frontend chỉ gọi `?limit=50` nên cases 51–500 không truy cập được (`TC_AGT_002` câu tiếng Anh trả lời tiếng Trung vẫn chấm 1.0). | [main.py:579-630](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L579-L630), [analysis/page.tsx:396,422](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/analysis/page.tsx#L396) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_analysis_overview.png) |
| **H-21** | Settings / Profile | **Form Đổi mật khẩu trên `/settings/profile` là 100% giả (chấp nhận sai xác nhận vẫn báo thành công)** | Nhập `pwCurrent="wrong"`, `pwNew="NewPass456!"`, `pwConfirm="MISMATCH"` → bấm `Save Profile` → hiện toast xanh `"Profile updated successfully!"`. Cả 3 ô mật khẩu không hề được kiểm tra hay gửi về backend (chưa có endpoint đổi mật khẩu). | [settings/profile/page.tsx:108-144](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/profile/page.tsx#L108-L144) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/bug_profile_fake_password_save.png) |
| **H-22** | Settings / Citations | **Nút Xóa & Lưu trên `/settings/citations` là giả + Xuất APA/MLA/Chicago ra cùng 1 định dạng** | Bấm nút thùng rác hiện toast xanh `"Deleted citation [uuid]"` nhưng dòng không biến mất (không xóa state, không gọi API); chọn APA, MLA hay Chicago đều xuất y hệt `[uuid] authors (year). title. journal.`; cột `#` hiển thị nguyên UUID 36 ký tự; xuất BibTeX bỏ qua `bibtex_key`/`bibtex_raw`. | [settings/citations/page.tsx:100-143,310-335](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/citations/page.tsx#L100-L143) |
| **H-23** | Settings Overview | **Trang `/settings` gắn cứng cấu hình AI & trạng thái tích hợp (mâu thuẫn dữ liệu đã lưu)** | Đổi model sang `llama3.1:8b`, temp `0.8`, max tokens `4096`, `strict_offline_mode=true` và lưu thành công → quay về `/settings` vẫn hiển thị cứng `Qwen 2.5 (Default)`, `0.2`, `2048`, `GPU Boost: On`, `Zotero: Connected`, `Mendeley: Connected`. | [settings/page.tsx:365-456](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/page.tsx#L365-L456) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_settings_hardcoded_overview.png) |
| **H-24** | Settings / Library | **Từ chối tệp `.PDF` viết hoa (UI & ingestion), nuốt lỗi chi tiết 400 & cho phép tạo danh mục ID rỗng `"!!!"`** | (1) Cả UI lẫn `ingestion.py:31` dùng `.endsWith('.pdf')` phân biệt hoa/thường nên từ chối/bỏ sót `.PDF`. (2) Nuốt `err.response.data.detail` từ backend (hiện lỗi chung chung + bật badge lỗi Next.js). (3) Thêm danh mục `"!!!"` tạo `id: ""` lưu vào `localStorage` khiến upload lỗi `400 Invalid domain name`. | [settings/library/page.tsx:210-274](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/library/page.tsx#L210-L274), `ingestion.py:31` · [Ảnh 1](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_library_uppercase_pdf_rejected.png) · [Ảnh 2](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_library_fake_pdf_generic_error.png) |

---

## 4. LỖI MỨC TRUNG BÌNH & TRƯỜNG HỢP BIÊN (MEDIUM BUGS & EDGE CASES — 17 LỖI)

- **M-01 — Race Condition HTTP 500 khi đăng ký trùng email đồng thời**: 8 luồng `POST /api/auth/register` cùng email trả `[400, 400, 500, 201, 400, 500, 400, 400]` do không bắt `IntegrityError` ([main.py:156-172](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py#L156-L172)).
- **M-02 — Bcrypt cắt ngầm mật khẩu >72 byte**: Đăng ký `"A"*72 + "SECRET_ONE"` (201) rồi đăng nhập bằng `"A"*72 + "DIFFERENT_TWO"` vẫn nhận **`200 OK`** và cấp JWT ([auth.py:39-43](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/auth.py#L39-L43), [schemas.py:16](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/schemas.py#L16)).
- **M-03 — Lỗ hổng kiểm định Schema & Chất lượng mã Backend**:
  - Cho phép đăng ký mật khẩu 6 dấu cách (`"      "`) → `201`.
  - Cho phép `POST /api/projects` và `/sections` với tiêu đề rỗng/khoảng trắng (`""`, `"   "` → `slug="---"`), UI không báo lỗi.
  - `PUT /api/profile` chấp nhận `email: "not-a-valid-email"` (`Optional[str]` thay vì `Optional[EmailStr]`).
  - `PUT /api/settings/config` chấp nhận chuỗi `ollama_model` tùy ý không kiểm allowlist (vd `"evil;rm -rf /"`).
  - `POST /api/documents/upload` với `domain=""` tự rơi về `"it"` thay vì `400`.
  - Định nghĩa trùng `class InlineCitationResponse` & `class Config` trong [schemas.py:217-249](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/schemas.py#L217-L249); `HTTPException(400)` bị nuốt bởi `except Exception` ở [chat.py:324-336](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/chat.py#L324-L336); dùng `.dict()` Pydantic v1 deprecated.
- **M-04 — `/studio` và `/analysis` thiếu Client Auth Guard `useAuth()`**: Khi chưa đăng nhập, cả hai trang vẫn mount `AppShell`, bắn API gây 401 trên console và nháy dự án giả `demo-proj-001` trước khi Axios redirect về `/login` ([studio/page.tsx:136-175](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/studio/page.tsx#L136-L175), [analysis/page.tsx:484-510](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/analysis/page.tsx#L484-L510)).
- **M-05 — Phiên chat vừa tạo hiển thị `"7h ago"` thay vì `"Just now"`**: Backend xuất thời gian UTC naive không kèm hậu tố `Z`, khiến trình duyệt UTC+7 tính lệch 7 giờ ([models.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/models.py), [utils.ts:5-24](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/lib/utils.ts#L5-L24) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/20f29008-e4e5-4bd4-8108-319210254835/01b_chat_7h_ago_and_domains.png)).
- **M-06 — `Scientific Console` hoàn toàn không thể mở ở màn hình `<1024px`**: Cả panel lẫn nút bật đều `hidden lg:...`, khiến người dùng tablet/mobile (`900px`, `390px`) mất hoàn toàn Citations, Mermaid Maps và Publish ([ChatWindow.tsx:251,456](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/ChatWindow.tsx#L251) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/20f29008-e4e5-4bd4-8108-319210254835/03_mobile_390_no_console.png)).
- **M-07 — Trùng 2 bong bóng dấu chấm đang gõ + Nút nổi `Console` đè lên bong bóng tin nhắn người dùng**: `MessageBubble` và `ChatWindow` đồng thời vẽ indicator đang trả lời; nút `Console` (`absolute right-4 top-3 z-20`) che góc trên bên phải tin nhắn đầu tiên ([ChatWindow.tsx:251-267,338-349](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/ChatWindow.tsx#L251-L267) · [Ảnh 1](file:///C:/Users/thiet/.gemini/antigravity/brain/20f29008-e4e5-4bd4-8108-319210254835/04_chat_midstream_spinner.png) · [Ảnh 2](file:///C:/Users/thiet/.gemini/antigravity/brain/20f29008-e4e5-4bd4-8108-319210254835/08_vietnamese_xss_and_long_token_overflow.png)).
- **M-08 — Xóa phiên chat không có hộp thoại xác nhận hay Hoàn tác**: Nhấn nhầm biểu tượng thùng rác lập tức gửi `DELETE /api/sessions/{id}` xóa vĩnh viễn toàn bộ lịch sử trò chuyện ([Sidebar.tsx:180-192](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/Sidebar.tsx#L180-L192)).
- **M-09 — Chat thiếu giới hạn ký tự, nuốt frame WS khoảng trắng & ẩn gợi ý `"Did you mean?"`**: Không giới hạn/cảnh báo khi dán 15.600 ký tự vượt quá cửa sổ 3072 token; WS nuốt im lặng tin nhắn toàn khoảng trắng; `useWebSocket.ts:113-129` chuyển tiếp `original_question`/`corrected_question` nhưng `MessageBubble.tsx` chưa bao giờ hiển thị (khiến lỗi VNI đổi `2x -> x` hoàn toàn vô hình).
- **M-10 — Đa trích dẫn `\cite{a, b}` hỏng & không khử trùng lặp (đơ UI 6.04s)**: Regex `/\\cite\{([^}]+)\}/g` coi `a, b` là 1 khóa duy nhất (không khớp Bibliography); trên đoạn 55k ký tự chứa 600 `\cite{...}` tạo 600 nút pill trùng lặp gây đóng băng trình duyệt **6.04 giây** ([AcademicEditor.tsx:206,294-322](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone2_Canvas/AcademicEditor.tsx#L206)).
- **M-11 — `\begin{equation}...\end{equation}` không được render trong Live KaTeX Preview**: Chỉ `$...$` và `$$...$$` được biên dịch; môi trường phương trình chuẩn và `\cite{...}` hiện nguyên văn bản thô trong Preview ([AcademicEditor.tsx:386-388](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone2_Canvas/AcademicEditor.tsx#L386-L388) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug04_katex_broken_and_equation_env.png)).
- **M-12 — Phóng to PDF 200% cắt mất nửa trái, tổng trang gắn cứng `12` & nhãn BBox dễ bị cắt**: `transform: scale(2)` với `transformOrigin: 'top center'` đẩy nửa trái trang ra khỏi `scrollLeft=0` không cuộn lại được; nút Zoom không disable tại 50%/200%; tổng số trang gắn cứng `12` bỏ qua header `X-Total-Pages: 54`; `overflow-hidden` của khung trang dễ cắt nhãn `whitespace-nowrap` của `BoundingBoxHighlighter`; type `ActiveCitation` thiếu `citedSnippet` ([SplitPDFViewer.tsx:34,120-168](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/SplitPDFViewer.tsx#L34), [BoundingBoxHighlighter.tsx:87-96](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/BoundingBoxHighlighter.tsx#L87-L96) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/5b9c6d28-32ca-4359-a0df-9ae4c6479bc9/bug07_pdf_zoom_200_and_page_limits.png)).
- **M-13 — Các lỗi biên của Export Modal & Studio Copilot WebSocket**:
  - Overleaf `.ZIP` hứa hẹn gồm `"IEEEtran conference styles"` nhưng thực tế chỉ có `main.tex`, `references.bib`, `README.md`; Export Modal thiếu bộ chọn template (IEEE/Springer/Elsevier), không hiện toast sau khi tải và tải im lặng tệp `.bib` **0 byte** khi chưa có tài liệu tham khảo ([ExportModal.tsx:24,99-169](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/ExportModal.tsx#L24) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/studio_export_modal.png)).
  - Gửi đoạn 10KB lặp 120× `$E=mc^2$` tới WS `tone_polish` mất **74.49s**, sụp xuống 525 ký tự và hỏng placeholder (`"$E=mc^2$ through $E=mc^2$"`).
  - Gửi `{"mode":"polish","text":12345}` tới WS Studio làm văng raw Python exception `"'int' object has no attribute 'strip'"` và đánh sập kết nối WS ([studio_ws.py:78-85,139-143](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/studio_ws.py#L78-L85)).
- **M-14 — Nhiều màn hình & nút điều khiển Mock-only trên `/settings/academic`, `/settings/snippets`, `/settings/config`, `/settings/support`**:
  - `/settings/academic`: Gắn cứng `nguyenvana_academic`/`a.nguyen@mendeley.org`, mọi nút Connect/Disconnect/Sync/Save chỉ dùng `setTimeout` (mất khi F5), ORCID nhận `"NOT-AN-ORCID-123"` vẫn báo `Verified` ([academic/page.tsx:180-220](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/academic/page.tsx#L180-L220)).
  - `/settings/snippets`: 2 snippet mẫu cứng (xóa xong F5 quay lại), `Export Data` chỉ hiện toast không tải file, chip `Transformer`/`LLM`/`NLP` trả 0 kết quả ([snippets/page.tsx:21-98](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/snippets/page.tsx#L21-L98)).
  - `/settings/config`: `Clear Local Cache` & `Backup Project Configuration` chỉ chạy `setTimeout` giả; xóa trống `Max Tokens` tự nhảy về `2048` gây khó nhập số mới; thông báo **lỗi lưu** bị hiển thị trong **toast xanh lá `CheckCircle2`** ([config/page.tsx:96-123,234](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/config/page.tsx#L96-L123)).
  - `/settings/support`: 6 nút (`User Guide`, `System Support Documentation`, `Basic Video Tutorial`, `Terms of Service`, `Privacy Policy`, `Research Community`) không có `onClick`; form gửi ticket không gọi API ([support/page.tsx:148-188,282-292](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/support/page.tsx#L148-L188)).
- **M-15 — `/settings/library` không phân trang 618+ dòng, cắt mất cột thao tác, sai nhãn 4/8 lĩnh vực & sai Năm xuất bản**: Render toàn bộ 618 `<tr>` cùng lúc; ở `1440×900` các cột `SIZE`, `AI STATUS`, `ACTIONS` bị cắt tràn khỏi bảng; `DOMAINS` chỉ khai báo 4/8 lĩnh vực nên `Medicine`, `Agriculture`, `Law`, `Economics` bị gắn nhãn `"Custom Category"`; cột `YEAR` hiển thị `mtime` hệ điều hành (`2026`) thay vì năm xuất bản ([settings/library/page.tsx:40-45,744-960](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/library/page.tsx#L40-L45)).
- **M-16 — Lệch tông Light/Dark trong Zone 3 PDF Verifier**: Hộp báo lỗi gắn cứng nền `bg-white` chói mắt trong Dark Mode, còn thanh công cụ/nền canvas gắn cứng `bg-neutral-900`/`bg-neutral-950` trong Light Mode ([SplitPDFViewer.tsx:85-185](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/SplitPDFViewer.tsx#L85-L185) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/theme_dark_studio_1440.png)).
- **M-17 — Lỗi bộ kiểm thử tự động & CodeOcean Capsule**:
  - `source_code/Source/tests/test_bm25_cache.py:54` liên tục thất bại (`2.79s`/`2.90s >= 2.5s` khi nạp 37.995 chunk `it_bm25.pkl`).
  - `source_code/Source/codeocean_capsule/run_capsule.py:194` vẫn thoát **exit code 0** dù `offline_unit_tests.exit_code == 1` (`FAILED`).
  - Điểm mù test: `test_batch1_security_and_spans.py` bỏ sót `/page-image` và không truyền `q=` cho `/spans`; `test_batch3_templates_and_citations.py` không test mixed-ID IDOR; `test_academic_models.py` & `test_pdf_spans.py` lệ thuộc PostgreSQL live (`localhost:5433`); cờ `--skip-llm` trong `run_all_benchmarks.py:64` bị bỏ qua không sử dụng.

---

## 5. UX FRICTION, SỰ KHÓ CHỊU & GÓC NHÌN "NGƯỜI DÙNG KHÓ TÍNH" (LOW — 14 VẤN ĐỀ)

1. **U-01 — Người dùng mới thấy danh tính người lạ `"Nguyen Van A"` / `"VAST"` / `"2FA Enabled"`**: Tài khoản vừa đăng ký chưa khai báo gì đã hiện sẵn tên `"Nguyen Van A"`, `"Institute of Information Technology – VAST"`, `"2FA: Enabled"`. Nguy hiểm hơn, nếu người dùng bấm Save ở `/settings/profile` mà không để ý, chuỗi `"Nguyen Van A"` sẽ bị lưu đè thành tên thật trong DB ([settings/page.tsx:194-201](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/page.tsx#L194-L201) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/bug_new_user_fake_nguyen_profile.png)).
2. **U-02 — Đã đăng nhập nhưng truy cập `/login` hoặc `/register` không chuyển hướng sang `/chat`**: Người dùng có token hợp lệ vẫn nhìn thấy form đăng nhập trống ([login/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/login/page.tsx)).
3. **U-03 — Sáng 2 icon Active cùng lúc trên thanh Rail trái khi ở `/settings/profile`**: Cả biểu tượng bánh răng `Settings` và biểu tượng `Profile` bên dưới cùng sáng nền active ([AppShell.tsx:58-63,174-183](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/layout/AppShell.tsx#L58-L63) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/bug_profile_fake_password_save.png)).
4. **U-04 — Thanh tab ngang `/settings` trên tablet (`768×900`) giấu tab đang mở ngoài màn hình**: Khi vào `/settings` hoặc `/settings/config` ở 768px, thanh nav cuộn ngang luôn đứng ở `scrollLeft=0`, đẩy tab đang chọn khuất về bên phải và cắt ngang chữ `"Academic Preferences"` ([settings/layout.tsx:138-156](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/layout.tsx#L138-L156) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/resp_settings_768x900.png)).
5. **U-05 — Dropdown lĩnh vực Chat bị cắt chữ `"Computer Scienc"` & Thiếu badge hiển thị Domain / Offline Mode tại ô Chat**: `max-w-[128px]` cắt mất chữ `"e"` cuối; khi bật `Strict Offline Mode` trong Settings, trang `/chat` không có bất kỳ dấu hiệu nhận biết nào ([Sidebar.tsx:246](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/Sidebar.tsx#L246) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/19bed968-2d34-446c-9315-6ec1c01150aa/theme_dark_chat_1440.png)).
6. **U-06 — Thẻ gợi ý ở `/chat` hiển thị nguyên mã LaTeX thô (`Solve differential equation $\frac{dy}{dx} = 2x$`)**: Gây ấn tượng thiếu chỉn chu ngay màn hình chào đầu tiên ([ChatWindow.tsx:31,297-318](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/ChatWindow.tsx#L31) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/20f29008-e4e5-4bd4-8108-319210254835/01b_chat_7h_ago_and_domains.png)).
7. **U-07 — Badge xanh `"Connected"` giả ở `/chat` & Nháy thông báo `"No documents in this domain yet."` khi đang tải**: Trang `/chat` chưa mở WebSocket nhưng gắn cứng `isWsConnected = true`; Sidebar hiện thông báo rỗng thay vì skeleton trong lúc gọi `apiListDocuments()` ([ChatLayout.tsx:96](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/chat/layout.tsx#L96), [Sidebar.tsx:346](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/Sidebar.tsx#L346)).
8. **U-08 — Phiên chat đang mở ngoài top 6 bị ẩn sau `"Show all (N more)"` & Trùng nút tạo chat**: Khi mở `Session #1`, Sidebar không hiển thị phiên đang active đó; đồng thời có 2 nút làm cùng chức năng với nhãn lệch nhau (`+ New Chat` trên TopBar và `+ New Conversation` trên Sidebar).
9. **U-09 — Bấm lặp vào PDF ở Sidebar chèn trùng câu lệnh & bấm `X` gỡ tệp không xóa prompt tự điền**: Gây rác ô nhập liệu (`"Summarize document X.pdf for me. (related to document X.pdf)"`) ([ChatWindow.tsx:66-76,386-399](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/ChatWindow.tsx#L66-L76)).
10. **U-10 — Trùng lặp badge trạng thái lưu ở `>=1280px` nhưng ẩn sạch Word Count & nút Save dưới `1280px`**: Tại 1440px hiện 2 badge `Draft ready` đồng thời, nhưng thu về 1024px lại ẩn hoàn toàn bộ đếm từ và nút Save thủ công (`hidden xl:flex`) ([AcademicEditor.tsx:266](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone2_Canvas/AcademicEditor.tsx#L266)).
11. **U-11 — Thanh Floating AI Toolbar cố định tọa độ (`top+56, left+120`) che chính dòng chữ đang chọn & tràn sang Preview**: Nên định vị động theo vị trí con trỏ/vùng chọn ([AcademicEditor.tsx:112-115](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone2_Canvas/AcademicEditor.tsx#L112-L115) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_studio_floating_toolbar.png)).
12. **U-12 — Nhãn trục X trên `/analysis` bị cắt cụt & bảng SOTA ở 768px thiếu gợi ý cuộn ngang**: `"Proposed Agenti..."`, `"Corrective RAG ..."`, nhãn `Target 90%` sát mép `100%` ([analysis/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/analysis/page.tsx) · [Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_analysis_overview.png)).
13. **U-13 — Chip lọc `Agriculture` & nhãn `Medicine` (`"Medi"`) bị cắt trong `/settings/library` ở 1440px** ([Ảnh](file:///C:/Users/thiet/.gemini/antigravity/brain/4c23d65b-e4b0-4e5a-8c71-2f7b23cf7727/bug_library_uppercase_pdf_rejected.png)).
14. **U-14 — Tab BibTeX trong Zone 3 chỉ cho đọc, thiếu thao tác quản lý nhanh tại chỗ** ([Zone3Pane.tsx:152-238](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/Zone3Pane.tsx#L152-L238)).

---

## 6. LỘ TRÌNH KHẮC PHỤC ƯU TIÊN (PRIORITIZED FIX ROADMAP)

### Giai đoạn 1 — Khẩn cấp / Quick Wins (0.5 – 1 ngày) — Vá Bảo mật, Crash & 500s
| Ưu tiên | Hạng mục sửa | Lỗi được giải quyết | Độ khó |
| :---: | :--- | :--- | :---: |
| **P0.1** | Khóa bảo mật backend: (a) kiểm tra `section.project_id == project_id` & `reference.project_id == project_id` trong `projects.py`; (b) chặn Path Traversal bằng `realpath` + `basename` + regex domain trên `bulk_delete`, `reassign`, `pdf`, `spans`; (c) thêm `Depends(get_current_user)` cho `/page-image`; (d) chặn Stored XSS trên `/api/profile/avatar` (allowlist PNG/JPG/WebP + magic bytes + 5MB limit). | C-01, C-02, C-03, H-01, H-02, H-03 | Thấp (Quick Win) |
| **P0.2** | Sửa lỗi crash 500 tức thì: (a) `import re` + thay `BASE_DIR` bằng `RAW_DATA_PATH` trong `/spans`; (b) thêm `max_length`/`min_length` cho toàn bộ Pydantic schemas, cắt `slug[:100]`, bắt `IntegrityError` (trùng đăng ký & FK ảo); (c) xác thực PDF bằng `fitz.open` ngay khi upload. | C-14, C-18 (phần 500), C-20, M-01, M-02, M-03 | Thấp (Quick Win) |
| **P0.3** | Vá lỗi Auth & State Frontend tức thì: (a) parse mảng `detail` 422 trong `register`/`login`; (b) bỏ redirect 401 cho `/api/auth/login` trong `api.ts`; (c) chỉ logout trên 401 trong `useAuth.ts` và xóa sạch `profile_data`/`active_domain`/`custom_domains` khi logout; (d) chuẩn hóa `email.strip().lower()` ở Auth; (e) thêm `useAuth()` guard cho `/studio` & `/analysis`. | C-04, C-05, H-04, H-05, H-06, M-04 | Thấp (Quick Win) |
| **P0.4** | Vá nhanh các lỗi mất dữ liệu & hỏng cốt lõi trong Studio/Chat: (a) sửa `top_k`→`k` và xử lý `str` trong `studio_nodes.py`; (b) sửa `query_normalizer.py` (tắt VNI trên toán/hóa/model/EN) và `classify_domain` dùng `\bit\b` + thêm tùy chọn `All (Auto)`; (c) flush `useAutoSave` khi chuyển section + thêm `addSection` trong `ProjectSidebar.tsx`; (d) dùng `useRef` chống gửi đúp trên `ChatWindow.tsx`; (e) không lưu `"No answer generated."` khi WS disconnect; (f) sửa regex tiếng Việt `\b\w{3,}\b` trong `grade_documents_node`. | C-07, C-08, C-09, C-10, C-11, C-15, C-16, H-10 | Trung bình |

### Giai đoạn 2 — Phục hồi Tính năng Cốt lõi (1 – 3 ngày) — Xóa Mock & Nối Backend Thật
| Ưu tiên | Hạng mục sửa | Lỗi được giải quyết | Độ khó |
| :---: | :--- | :--- | :---: |
| **P1.1** | **Hoàn thiện SciStudio Zone 2 & Zone 3**: (a) nối `SplitPDFViewer` với `activeCitation` (`domain`, `docName`, `page`, `X-Total-Pages`, reset `pdfError`, tải PDF bằng Blob kèm Bearer token thay vì `<a href>`); (b) nối Floating AI Toolbar & Zone 3 AI Copilot Tab vào `/api/ws/studio/{id}` với đầy đủ 4 chế độ (Polish, Citation, Matrix, Reviewer-2) và sửa ưu tiên `task_mode` trong `studio_graph.py`; (c) sửa SlashMenu lọc theo tiền tố, nút Bold/Italic bọc văn bản bôi đen, bỏ tích xanh giả khi 404/thiếu key; (d) bổ sung CRUD Project/Section/Reference. | C-12, C-13, H-14, H-15, H-16, H-17, H-18, M-10, M-11, M-12 | Trung bình – Cao |
| **P1.2** | **Sửa đường ống Export & Trình xem Thư viện**: (a) thay PyMuPDF fallback gắn cứng tiêu đề/Cột 1 bằng bộ dàn trang nhiều trang lấy đúng `project.title` (hoặc tích hợp Tectonic); viết bộ escape LaTeX/Markdown chuẩn cho `.tex`/`.bib` và thêm bộ chọn template vào Export Modal; (b) thay modal `Lorem ipsum` ở `/settings/library` bằng trình xem PDF thật, sửa `.toLowerCase().endsWith('.pdf')`, thêm phân trang & đủ 8 lĩnh vực. | C-17, C-19, H-24, M-13, M-15 | Trung bình |
| **P1.3** | **Sửa Chat Streaming, Citations & Google Workspace OAuth**: (a) sửa `AgentThoughtBar` (đánh dấu `'done'`, giữ lại sau khi xong), thống nhất `export_links`, tạo lại OAuth Client ID mới thay `credentials.json` bị xóa (`Error 401: deleted_client`) và thay `run_local_server()` chặn trong FastAPI bằng kiểm tra token không chặn trả HTTP 400 rõ ràng; (b) trả citations có cấu trúc từ backend để bấm mở nguồn PDF và gỡ regex demo `Vaswani\|Devlin\|Lewis\|Attention`; (c) xử lý 404/403 WS dừng vòng lặp reconnect vô hạn; (d) thêm `PATCH /api/sessions/{id}` + sự kiện WS cập nhật tiêu đề live + hộp thoại Confirm xóa phiên; (e) xuất timestamp UTC có hậu tố `Z`. | H-07, H-08, H-09, H-11, H-12, M-05, M-07, M-08, M-09 | Trung bình – Cao |
| **P1.4** | **Dọn sạch các trang giả lập (Mock) trong `/settings/*` & `/analysis`**: Nối `/settings` overview vào `/api/settings/config`, bỏ danh tính cứng `"Nguyen Van A"`, triển khai API đổi mật khẩu thật (hoặc ẩn mục chưa làm), sửa nút Xóa & định dạng APA/MLA/Chicago trong `/settings/citations`, đồng bộ số liệu thật trên `/analysis` (xóa mâu thuẫn KPI vs SOTA, hỗ trợ phân trang đủ 500 cases), và gắn nhãn rõ/ẩn các nút chưa triển khai ở `academic`/`snippets`/`support`/`config`. | H-20, H-21, H-22, H-23, M-14, U-01 | Trung bình |

### Giai đoạn 3 — Kiến trúc, Hiệu năng, Responsive & Kiểm thử Tự động (3 – 5 ngày)
| Ưu tiên | Hạng mục sửa | Lỗi được giải quyết | Độ khó |
| :---: | :--- | :--- | :---: |
| **P2.1** | **Kiến trúc Async & Hiệu năng AI**: Chuyển toàn bộ LangGraph node & `ingest_docs` ra khỏi event loop chính (async Ollama / worker queue riêng), tối ưu `OLLAMA_NUM_GPU`, hỗ trợ stream từng token (`astream_events`) và áp dụng cấu hình LLM của người dùng theo yêu cầu. | C-06, C-18 (phần freeze), H-13 | Cao |
| **P2.2** | **Responsive & Polish UI/UX**: Tự động thu gọn Zone 1/Zone 3 thành drawer trên `/studio` dưới `1024px`, thêm drawer cho `Scientific Console` dưới `1024px`, đồng bộ biến CSS Light/Dark cho `SplitPDFViewer`, và xử lý trọn bộ 14 điểm ma sát UX (`U-01` → `U-14`). | H-19, M-06, M-16, U-02 → U-14 | Trung bình |
| **P2.3** | **Củng cố CI/CD & Bộ Test Tự động**: Chặn `run_capsule.py` trả exit 0 khi test lỗi, hiệu chỉnh ngưỡng `test_bm25_cache.py`, bổ sung regression tests cho IDOR citations, Path Traversal bulk/reassign, auth `/page-image`, `/spans?q=`, Stored XSS avatar, và tách test DB độc lập khỏi Postgres live. | M-17 | Trung bình |
