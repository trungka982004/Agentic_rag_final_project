# 10. QUYẾT ĐỊNH KIẾN TRÚC & ĐẶC TẢ TRIỂN KHAI (ADR & DEV SPEC)

> **Trạng thái:** Đã chốt thiết kế qua mockup tương tác (`unified_3zone_mockup.html`) và rà soát theo góp ý của GVHD.
> **Mục tiêu:** Làm chuẩn tham chiếu kỹ thuật cho quá trình nâng cấp Backend (`FastAPI`) và Frontend (`Next.js / Zustand`).

---

## 1. TỔNG HỢP CÁC QUYẾT ĐỊNH KIẾN TRÚC (ARCHITECTURE DECISION RECORDS)

### ADR-01: Cấu trúc Zone 1 — File Tree thực tế & Global File Outline
* **Quyết định:**
  1. **Tầng trên (File Tree):** Phản ánh đúng cấu trúc xuất bản LaTeX của dự án (không tạo thư mục `sections/` ảo): gồm `main.tex`, `figures/`, `references.bib`, và file style (`.cls`/`.bst`). Hỗ trợ upload/xem nhanh ảnh trong `figures/` kèm nút copy `\includegraphics{figures/...}`.
  2. **Tầng dưới (Global File Outline):** Parse toàn bộ các tiêu đề cấp 1 (`##` / `\section`) và cấp 2 (`###` / `\subsection`) trên **toàn bộ bài báo** (khắc phục hạn chế chỉ xem được 1 file của Overleaf), hiển thị kèm Grounding Status Badge (`✓N` hoặc `!N` từ `InlineCitation`).
* **Tác động code:**
  * `frontend/src/lib/studioStore.ts`: Bổ sung `addSection`, `updateSectionMeta`, `removeSection`, `reorderSections`.
  * `frontend/src/components/studio/Zone1_Outline/ProjectSidebar.tsx`: Tách 2 tầng File Tree + Global Outline, click vào heading tự động cuộn/nhảy tới dòng tương ứng ở Zone 2.
  * `backend/models.py` & `routers/projects.py`: Bổ sung model `ProjectAsset` để quản lý file trong `figures/`.

### ADR-02: Chế độ Soạn thảo Zone 2 — `Full Document` là chính, `Focus Section` là tùy chọn
* **Quyết định:**
  1. **`Full Document` (Mặc định):** Zone 2 hiển thị **1 trang Source duy nhất, liền mạch** toàn bộ bài báo (từ Abstract đến Conclusion), có đánh số dòng (line numbers), không tách hộp từng section và **không hiển thị dropdown chọn section trên thanh toolbar**.
  2. **`Focus Section` (Tùy chọn phụ):** Khi người dùng bật `Focus Section`, phía trên cùng của khung Source xuất hiện một **Section Dropbar** toàn chiều rộng để chọn section; nội dung Source và Preview chỉ cô lập đúng section đó.
  3. **Auto-Save theo Dirty Section:** Dù đang sửa ở `Full Document`, hệ thống theo dõi section nào bị thay đổi và chỉ gửi `PUT /sections/{id}` cho section đó; sửa `useAutoSave.ts` để reset `lastSavedContentRef` khi chuyển `sectionId`.

### ADR-03: Bố cục 3-Cột Thống Nhất — Chuyển `Live KaTeX` sang Zone 3
* **Quyết định:** Tránh tình trạng **4 cột chen chúc** (`Zone 1 | Source | Live | Zone 3`) và trùng lặp 2 khung preview cạnh nhau:
  1. Khi **Zone 3 đang mở**: Zone 2 chỉ hiển thị **1 cột Source** rộng rãi.
  2. **Tab 1 của Zone 3 (`Preview / PDF`)** gộp chung 2 chế độ qua một switch nhỏ:
     * **`⚡ Live KaTeX (Client)`** (Mặc định khi viết): Render Markdown + KaTeX tức thì ở trình duyệt (**0% tải CPU/RAM server**). Các thẻ `\cite{}` bấm được trực tiếp để nhảy sang Tab `PDF Verifier`.
     * **`📄 Paper PDF (Server)`**: Hiển thị PDF thành phẩm sau khi bấm `Compile PDF` (kèm Compile Logs).
  3. **Fallback thông minh:** Chỉ khi người dùng **đóng Zone 3 (`X`)**, Zone 2 mới hiện nút `Split Live KaTeX` để xem Live ngay tại Zone 2.

### ADR-04: Kiến trúc Biên dịch & Xử lý An toàn cho Server (Server-Safe Execution)
* **Quyết định:** Giải quyết triệt để nguy cơ nghẽn/crash server (đã ghi nhận tại `C-06`, `C-18` và góp ý GVHD):
  1. **Manual Compile mặc định:** Nút `Compile PDF` chạy khi bấm. Tùy chọn `Auto-compile` mặc định **TẮT**; nếu bật, bắt buộc debounce **10 giây** sau khi ngừng gõ và tạm dừng nếu lần trước lỗi cú pháp.
  2. **4 Chốt chặn kỹ thuật ở Backend (`export_service.py` & `projects.py`):**
     * **SHA-256 Content Hash Cache:** Tính `sha256(latex_src + bib_src)` trước khi chạy `tectonic`; nếu trùng bản đã compile gần nhất của `project_id`, trả ngay PDF cache (`< 5ms`).
     * **Global Concurrency Cap:** Dùng `asyncio.Semaphore(MAX_CONCURRENT_COMPILES)` (giới hạn `2–4` tiến trình Tectonic song song trên toàn server) hoặc Job Queue.
     * **Single-Flight / Latest-Wins:** Mỗi `project_id` chỉ cho phép tối đa 1 tiến trình compile tại một thời điểm (hủy job cũ nếu có yêu cầu mới).
     * **Cleanup & Resource Guard:** Đưa `shutil.rmtree(temp_dir, ignore_errors=True)` vào khối `finally:` để tránh rò rỉ ổ đĩa khi lỗi; giảm `timeout` xuống `30s–45s`.
  3. **Sửa lỗi Export Pipeline (`C-17`, `M-13`):** Thay PyMuPDF fallback gắn cứng tiêu đề/trắng Cột 1 bằng dàn trang nhiều trang lấy đúng `project.title`; viết bộ escape LaTeX (`%`, `&`, `_`, `#`, `\`) & chuyển bảng Markdown sang LaTeX chuẩn; đính kèm file `.cls` (như `IEEEtran.cls`) vào Overleaf ZIP.
  4. **Cô lập Event Loop cho RAG & Ingestion (`C-06`, `C-18`):** Tách `ingest_docs()` sang worker tiến trình riêng và chạy LangGraph node ngoài event loop chính của FastAPI.

### ADR-05: Hoàn thiện AI Copilot, Citation/PDF Verifier & Vá lỗi Bảo mật/500 (Theo QA Audit)
* **Quyết định:**
  1. **Sửa 3/4 Backend Copilot Nodes (`C-11`) & Nối thật UI (`C-12`):** Đổi `top_k` thành `k` và xử lý chuỗi `str` từ `retrieve_context()` trong `studio_nodes.py`; nối `FloatingAIToolbar` và `Zone3Pane` Copilot với `/api/ws/studio/{project_id}` kèm **Inline AI Diff (`Accept / Discard`)**.
  2. **Sửa PDF Verifier & LaTeX Preview (`C-13`, `M-10`, `M-11`, `M-12`, `M-16`):** Đồng bộ `SplitPDFViewer` với `activeCitation`, đọc `X-Total-Pages`, sửa Zoom `transformOrigin: 'top left'`, hỗ trợ đa trích dẫn `\cite{a, b}` và `\begin{equation}` trong KaTeX, đồng bộ Light/Dark CSS tokens.
  3. **Vá Bảo mật & Lỗi HTTP 500 (`C-01`–`C-03`, `C-14`, `C-20`, `H-01`–`H-03`):**
     * Kiểm tra `section.project_id == project_id` & `reference.project_id == project_id` cho `citations` (`C-01`, `H-02`).
     * Chặn Path Traversal (`realpath` + `basename` + regex domain) trên `bulk`, `reassign`, `pdf`, `spans` (`C-02`, `H-03`), và thêm `get_current_user` cho `/page-image` (`H-01`).
     * Chặn Stored XSS trên `/api/profile/avatar` (`C-03`).
     * Thêm `import re` + dùng `RAW_DATA_PATH` thay `BASE_DIR` trong `/spans` (`C-14`), và ràng buộc `max_length` Pydantic / cắt `slug[:100]` / bắt `IntegrityError` (`C-20`).
     * Sửa `ExportModal.tsx` dùng `fetch` kèm `Authorization: Bearer` + `Blob` URL và thêm `useAuth()` guard cho `/studio` (`M-04`).

---

## 2. LỘ TRÌNH TRIỂN KHAI KỸ THUẬT (IMPLEMENTATION CHECKLIST)

| Giai đoạn | Phạm vi | File mục tiêu | Tiêu chí hoàn thành (Done) |
| :--- | :--- | :--- | :--- |
| **Phase 1: Bảo mật, 500s & Server-Safe Compile** | Vá Critical Security, 18 lỗi 500 & Bảo vệ Server | `backend/main.py`<br>`backend/schemas.py`<br>`backend/export_service.py`<br>`backend/routers/projects.py`<br>`agent/studio_nodes.py` | • Đóng IDOR (`C-01`), Path Traversal (`C-02`), Stored XSS (`C-03`), auth `/page-image` (`H-01`).<br>• `/spans` hết 500 (`C-14`); hết 18 lỗi 500 tràn `VARCHAR` (`C-20`).<br>• `studio_nodes.py` sửa `top_k`→`k` (`C-11`).<br>• Compile PDF có SHA-256 Cache, Semaphore, `finally` cleanup, escape LaTeX & `.cls` trong ZIP (`C-17`). |
| **Phase 2: Nâng cấp Zone 1 & Zone 2** | Global Outline + Full Document Editor + Auto-save | `frontend/src/lib/studioStore.ts`<br>`frontend/src/hooks/useAutoSave.ts`<br>`Zone1_Outline/ProjectSidebar.tsx`<br>`Zone2_Canvas/AcademicEditor.tsx` | • File Tree hiển thị `main.tex`, `figures/`, `references.bib`; `addSection` cập nhật ngay (`C-16`).<br>• Global File Outline nhảy tới đúng dòng.<br>• `Full Document` là mặc định; `Focus Section` có Dropbar; flush `useAutoSave` khi chuyển section (`C-15`). |
| **Phase 3: Thống nhất Zone 3, Responsive & AI Thật** | Unified Preview/PDF + Verifier + Copilot Diff | `Zone3_Verifier/Zone3Pane.tsx`<br>`Zone3_Verifier/SplitPDFViewer.tsx`<br>`Zone2_Canvas/FloatingAIToolbar.tsx`<br>`frontend/src/app/studio/page.tsx` | • Tab `Preview/PDF` chuyển mượt giữa Live KaTeX (`\begin{equation}`, `\cite{a,b}`) & Paper PDF.<br>• `SplitPDFViewer` mở đúng PDF từ `activeCitation`, hết lỗi zoom/Light-Dark (`C-13`, `M-12`, `M-16`).<br>• Copilot & Floating Toolbar trả về Diff `Accept/Discard` thật (`C-12`); responsive `<1024px` (`H-19`). |


---

## 3. MOCKUPS TƯƠNG TÁC THAM CHIẾU (SAVED EXAMPLES)

Các bản mockup HTML tương tác cuối cùng được lưu trữ trực tiếp trong repository tại `docs/software_upgrade_plan/ui_wireframes/`:

* **Tổng thể 3-Zone Thống Nhất (Khuyên dùng làm chuẩn triển khai):** [unified_3zone_studio_mockup.html](./ui_wireframes/unified_3zone_studio_mockup.html)
* **Chi tiết Zone 1 (File Tree & Outline):** [zone1_file_tree_outline_mockup.html](./ui_wireframes/zone1_file_tree_outline_mockup.html)
* **Chi tiết Zone 2 (Full Document + Focus Section Dropbar):** [zone2_editor_split_mockup.html](./ui_wireframes/zone2_editor_split_mockup.html)
