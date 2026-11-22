# KẾ HOẠCH THIẾT KẾ UI/UX TOÀN DIỆN HỆ THỐNG (SCISTUDIO CANONICAL 10-BOARD SUITE)

> **Hệ thống:** SciStudio Academic IDE & Agentic RAG Platform  
> **Phiên bản chuẩn:** v1.0 (MVP) tương ứng với tài liệu thiết kế trực quan `SciStudio – Wireframes & Mockups (1).html`  
> **Công nghệ Frontend:** Next.js 16 + React 19 + TypeScript + Tailwind CSS v4 + Zustand + LaTeX/Monospace Editor + React-PDF / PDF.js + KaTeX + Mermaid.js  
> **Ngôn ngữ thiết kế:** *Academic Minimalist* (Giao diện chuẩn nghiên cứu, tương phản cao, công thái học, hỗ trợ Light/Dark mode và Strict Offline mode).

---

## I. HỆ THỐNG DESIGN TOKENS (NỀN TẢNG ĐỒNG BỘ)

### 1. Bảng màu (Color Tokens — `globals.css`)
Hệ thống sử dụng bảng màu trung tính trang nhã chuẩn học thuật, giảm mỏi mắt khi đọc và viết tài liệu khoa học kéo dài:

| Nhóm màu | Token CSS | Giá trị Hex (Light) | Giá trị Hex (Dark) | Mục đích sử dụng |
| :--- | :--- | :---: | :---: | :--- |
| **Nền chính (Surfaces)** | `--bg` | `#f5f4ef` | `#0f1115` | Nền tổng thể vùng làm việc |
| | `--card` | `#ffffff` | `#161920` | Nền Card, trang soạn thảo, Modal, Popup |
| | `--line` | `#e2dfd7` | `#262a34` | Viền ngăn cách cột, viền bảng, divider |
| | `--mut` | `#6b6a68` | `#8b949e` | Chữ phụ, metadata, timestamp, placeholder |
| **Văn bản (Typography)** | `--fg` | `#1f1e1d` | `#e6edf3` | Chữ chính, tiêu đề, mã nguồn |
| **Thương hiệu & Điểm nhấn**| `--pri` | `#1a56db` | `#388bfd` | Nút CTA chính, liên kết trích dẫn, focus |
| | `--pri-light` | `#eef2ff` | `#1f293d` | Nền badge đang chọn, active item |
| **Trạng thái (Semantic)** | `--success` | `#1b6d3a` | `#2ea043` | Trạng thái Ready, Đã biên dịch, Overlap cao |
| | `--warning` | `#b45309` | `#d29922` | Bounding Box highlight (Vàng hổ phách), Chờ duyệt |
| | `--error` | `#b91c1c` | `#f85149` | Lỗi cú pháp LaTeX, Mất kết nối, Danger Zone |
| | `--offline` | `#475569` | `#64748b` | Huy hiệu chế độ Offline (Strict Offline Badge) |

### 2. Thang Typography (Typography Scale)
* **UI & Tiêu đề (`font-sans`):** `Geist`, `Inter`, `system-ui` (13px–22px, trọng số 500–600, tracking `-0.01em`).
* **Nội dung văn bản & Chat (`font-body`):** `Inter`, `sans-serif` (14px, line-height `1.5` đến `1.6`).
* **Trình soạn thảo bài báo (`font-mono / font-serif`):** `JetBrains Mono` / `Source Serif 4` (14px, monospace cho LaTeX và công thức toán học KaTeX).
* **Code Execution & Terminal:** `JetBrains Mono` (12px–13px, nền tối `bg-slate-900`, text `text-slate-100`).

---

## II. KIẾN TRÚC 10 MÀN HÌNH CHUẨN CỦA HỆ THỐNG (CANONICAL 10 BOARDS)

Khung giao diện của hệ thống được chuẩn hóa chính xác theo 10 board trong bản mô phỏng trực quan `SciStudio – Wireframes & Mockups (1).html`:

```
[01. Auth (Sign in/Up)] ───► [02. Workspace Hub] ───┬───► [03. Document Library]
                                                    ├───► [04. Research Chat]
                                                    └───► [05. SciStudio Core (3-Zone)]
                                                                │
                                    ┌───────────────────────────┼───────────────────────────┐
                                    ▼                           ▼                           ▼
                        [06. Citation Inspector]    [07. Export & Compile]      [08. Command Palette]
                                                                │
                                    ┌───────────────────────────┴───────────────────────────┐
                                    ▼                                                       ▼
                        [09. Project Settings]                                  [10. System States Sheet]
```

---

### BOARD 01: XÁC THỰC NGƯỜI DÙNG (`01 · Sign in and Sign up`)
* **Mục tiêu:** Cung cấp cổng xác thực đơn người dùng (Single-user / Local workspace) với đầy đủ quy trình Đăng nhập và Đăng ký.
* **Cấu trúc màn hình:** Bố cục chia đôi hai Card trang nhã:
  1. **01a · Sign In:**
     * Logo `SciStudio` và khẩu hiệu: *"Sign in to continue research"*.
     * Form: `Email` (`name@university.edu`), `Password` (`••••••••`).
     * Trạng thái thông báo lỗi mẫu: `Incorrect email or password.`
     * Nút CTA: `Sign in` + Link chuyển đổi: *"No account? Create one"*.
  2. **01b · Sign Up (Tạo tài khoản mới):**
     * Tiêu đề: `Create Account` - *"Start your research workspace"*.
     * Form: `Full name`, `Academic email`, `Password (min 6 characters)`, `Confirm password`.
     * Checkbox cam kết bảo mật & quyền riêng tư: `☑ I understand my research documents are processed locally, per configuration.`
     * Trạng thái lỗi kiểm tra chéo: `Email already registered.` và `Passwords do not match.`
     * Nút CTA: `Create Account` + Link chuyển đổi: *"Already have an account? Sign in"*.

---

### BOARD 02: TRUNG TÂM DỰ ÁN (`02 · Workspace hub`)
* **Mục tiêu:** Quản lý toàn bộ danh mục bài báo khoa học của người dùng và các cuộc trò chuyện nghiên cứu gần đây.
* **Thanh điều hướng đỉnh (Top Navigation):**
  * Tên hệ thống `SciStudio`, Tab điều hướng (`Projects`, `Library`, `Chat`, `Studio`).
  * Nút tìm kiếm nhanh `Search or jump (Ctrl K)`.
  * Huy hiệu chế độ bảo mật: `● Strict offline · local models`.
  * Nút chuyển đổi giao diện: `Dark mode toggle`.
* **Khu vực quản lý dự án (Project Grid & Modal):**
  * Ô tìm kiếm/lọc: `Filter projects`.
  * Thẻ dự án (Project Cards):
    * Tên bài báo: `Self-Correcting Agentic RAG` / `Attention Variants for Long Documents`.
    * Tag định dạng: `IEEEtran`, Tag chuyên ngành: `Computer Science`.
    * Thống kê bài viết: `6,240 words · 24 references · edited today`.
    * Nhóm nút thao tác: `Open`, `Settings`, `Delete`.
  * **Modal tạo dự án mới (`+ New project`):**
    * Ô nhập `Title`, Dropdown `Primary domain` (Computer Science, Mathematics, Physics...).
    * Dropdown `Template`: Khóa cứng **`IEEEtran (only option)`** theo cam kết MVP.
* **Thanh bên Lịch sử trò chuyện (`Recent chats`):**
  * Lối tắt mở lại các phiên hội thoại: `Self-attention vs recurrence`, `Retrieval grading strategies`.

---

### BOARD 03: KHO TÀI LIỆU KHOA HỌC (`03 · Document library`)
* **Mục tiêu:** Nạp, phân đoạn (chunking), lập chỉ mục vector (embedding) và quản lý liên kết tài liệu vào dự án bài báo.
* **Khu vực tải lên (Dropzone):**
  * Vùng kéo thả: *"Drag and drop PDFs here (.pdf only). Files are chunked and indexed locally."* kèm nút `Browse files`.
* **Bảng danh mục tài liệu (Document Inventory Table):**
  * Cột thông tin: `Name`, `Domain`, `Pages`, `Chunks`, `Status`, `Attached to`, `Action`.
  * Các trạng thái thực tế:
    * `Attention Is All You Need.pdf`: 15 trang, 112 chunks, Trạng thái `Ready`, Gắn vào `1 project`.
    * `Self-RAG.pdf`: 30 trang, 240 chunks, Trạng thái `Indexing 60%`, Gắn vào `0 projects`.
    * `scanned-notes.pdf`: 8 trang, 0 chunks, Trạng thái `Failed` kèm nút `Retry`.
  * **Hành động cốt lõi:** Nút **`Attach to active project`** xuất hiện rõ ràng trên từng hàng để gắn ngay tài liệu vào bài báo đang viết.

---

### BOARD 04: TRỢ LÝ HỎI ĐÁP NGHIÊN CỨU (`04 · Research chat`)
* **Mục tiêu:** Trợ lý Agentic RAG đồng hành, hỗ trợ tổng hợp thông tin đa tài liệu, kiểm chứng nguồn tin và chạy công cụ tính toán.
* **Tính năng trực quan đắt giá:**
  1. **Khung hội thoại RAG:** Hiển thị câu trả lời có gắn chỉ mục trích dẫn `[1]`, `[2]` trỏ trực tiếp đến trang PDF nguồn (`Attention Is All You Need.pdf · p.4`, `p.6`).
  2. **Thực thi mã nguồn (Python REPL Tool Execution):**
     * Khối Accordion: `▾ Python REPL · executed (simulated)` - Trạng thái `exit 0`.
     * Chạy mã tính toán thực tế: `import numpy as np; runs = np.array([0.71, 0.74, 0.69]); print(runs.mean().round(3))` $\rightarrow$ Kết quả `0.713`.
  3. **Hiển thị trực quan sơ đồ luồng (Mermaid Diagram Render):**
     * Dựng biểu đồ luồng Agentic RAG ngay trong khung chat: `Query → Route → Retrieve → Grade → Generate → Verify`, hiển thị cả nhánh `Low relevance → Web fallback`.
  4. **Thanh nhập truy vấn (Prompt Bar):**
     * Dropdown chọn miền tri thức (`Computer Science ▾`).
     * Pill gắn tài liệu ngữ cảnh: `[ Attention Is All You Need.pdf ]`.
     * Ô nhập: *"Ask about your documents"* + Nút `Send`.

---

### BOARD 05: KHÔNG GIAN SOẠN THẢO SCISTUDIO CORE (`05 · SciStudio core`)
* **Mục tiêu:** Trung tâm làm việc chính (Studio-First) với cấu trúc 3 cột công thái học (Tri-Pane Layout).
* **Cấu trúc 3 phân vùng (3-Zone Topology):**
  * **Zone 1 (Trái - 20%): Mục lục & Thư mục trích dẫn (Outline & References):**
    * Cây cấu trúc: `1. Introduction`, `2. Related Work`, `3. Methodology`, `4. Experiments`, `5. Conclusion`.
    * Danh mục Bibliography: Hiển thị các citation keys (`vaswani2017`, `lewis2020`, `asai2023`) kèm nút `Insert` một chạm.
  * **Zone 2 (Giữa - 45%): Trình soạn thảo Markdown/LaTeX:**
    * Thanh công cụ định dạng: Bold (`B`), Italic (`I`), Section (`§`), Math (`∑`), Trích dẫn (`Cite`), và nút `Compile preview`.
    * Khung gõ Monospace hiển thị cú pháp LaTeX: `\section{Methodology}`, trích dẫn `\cite{lewis2020}`, công thức nội dòng $\mathrm{softmax}(QK^T/\sqrt{d_k})V$, và khối phương trình toán:
      $$\begin{equation} s = \alpha r + (1-\alpha) b \end{equation}$$
  * **Zone 3 (Phải - 35%): Trình đọc PDF đối soát trích dẫn (Grounded PDF Reader):**
    * **Thanh điều hướng PDF:** Nút thu nhỏ `−`, phóng to `+`, vừa chiều rộng `Fit width`, nhảy trang `Page [ 4 ] of 12`, và nút quay lại `Back to cited location`.
    * **Khung nhận diện trích dẫn (Grounding Bounding Box):** Vùng bôi vàng trên trang PDF kèm badge độ tin cậy: **`Match Confidence: 92% · Section 3.2`**.

---

### BOARD 06: CỬA SỔ SOI CHI TIẾT TRÍCH DẪN (`06 · Citation inspector`)
* **Mục tiêu:** Cửa sổ Popover/Modal bật lên khi click vào bất kỳ mã trích dẫn nào trong bài viết.
* **Thông tin hiển thị:**
  * Tiêu đề: `Citation · vaswani2017` kèm nút `Close`.
  * Metadata chi tiết:
    * `Title`: Attention Is All You Need
    * `Authors`: Vaswani, Shazeer, Parmar, et al.
    * `Year`: 2017
    * `Venue / DOI`: NeurIPS · [DOI Link]
  * Trích đoạn nguồn gốc: `Extracted source passage · page 4 · Section 3.2` với các từ khóa đối sánh được tô đậm (`positions`, `representation`).
  * Chỉ số tin cậy: `Match Confidence: 92%`.
  * Nhóm nút thao tác: Nút **`Jump to source`** (lập tức đồng bộ và cuộn Zone 3 tới đúng trang PDF) và nút **`Copy cite key`**.

---

### BOARD 07: MODAL BIÊN DỊCH & XUẤT BẢN (`07 · Export and compile`)
* **Mục tiêu:** Xuất bản bài báo theo chuẩn hội nghị IEEE và cung cấp gói mã nguồn LaTeX hoàn chỉnh.
* **3 Chức năng cốt lõi:**
  1. **Biên dịch PDF IEEE 2 cột (`Compile IEEE Two-Column PDF`):**
     * Tích hợp Accordion nhật ký biên dịch Tectonic (`▾ Compile log`):
       * `[tectonic] compiling main.tex …`
       * `Warning: Overfull \hbox on line 57`
       * `Output written to main.pdf`
     * Ghi chú dự phòng: *"Simplified preview is used when the LaTeX compiler is unavailable."*
  2. **Tải gói mã nguồn LaTeX đầy đủ (`Download Raw LaTeX Package (.zip)`):**
     * Nén tự động: `main.tex` · `figures/` · `references.bib` kèm nút `Download`.
  3. **Sao chép mã BibTeX chuẩn (`Copy formatted BibTeX`):**
     * Nút `Copy` sao chép nhanh toàn bộ file `references.bib` vào Clipboard.

---

### BOARD 08: BẢNG LỆNH ĐIỀU HƯỚNG NHANH (`08 · Command palette - Ctrl+K`)
* **Mục tiêu:** Bảng điều khiển phím tắt toàn năng cho phép nhà nghiên cứu thao tác không cần rời tay khỏi bàn phím.
* **Nội dung hiển thị:**
  * Ô tìm kiếm: `Type a command or search…` kèm phím thoát `Esc`.
  * **Projects:** Mở nhanh các bài báo gần đây (`Open Self-Correcting Agentic RAG`, `Open Attention Variants...`).
  * **Navigation (Điều hướng):**
    * Đi tới Thư viện: `Go to Library` (`G L`)
    * Đi tới Chat RAG: `Go to Research chat` (`G C`)
    * Đi tới Soạn thảo: `Go to Studio` (`G S`)
  * **Actions (Hành động nhanh):**
    * `Compile PDF` (`Ctrl + Enter`)
    * `Attach document to project`
    * `Toggle Strict offline`
    * `Toggle dark mode`

---

### BOARD 09: CÀI ĐẶT DỰ ÁN & HỆ THỐNG (`09 · Project settings`)
* **Mục tiêu:** Cấu hình thông số nghiên cứu, bảo mật dữ liệu cục bộ và quản lý vòng đời dự án.
* **3 Tab chức năng:**
  1. **General:**
     * `Project title`: Chỉnh sửa tên bài báo.
     * `Academic domain`: Dropdown chọn ngành (Computer Science, v.v.).
     * `Citation format`: Dropdown chọn định dạng (Mặc định `IEEE ▾`).
  2. **Privacy & execution (Bảo mật & Mô hình AI):**
     * **`Strict Offline Mode` (Công tắc gạt Toggle):** Ghi rõ mô tả: *"Disables web and expert search. Queries use local models only."*
     * **`Default LLM model`:** Dropdown chọn mô hình cục bộ (`Qwen2.5 7B · local (Ollama) ▾`) hoặc mô hình đám mây đã cấu hình API.
  3. **Danger zone (Vùng nguy hiểm):**
     * Mô tả: *"Deletes all sections and references. This cannot be undone."*
     * Nút kích hoạt: `Delete project`.
     * **Quy trình xác nhận an toàn (Delete Confirmation Modal):** Bắt buộc người dùng phải gõ lại chính xác tên bài báo (`Self-Correcting Agentic RAG`) vào ô xác nhận trước khi nút đỏ `Delete project` sáng lên.

---

### BOARD 10: TỔNG HỢP TRẠNG THÁI HỆ THỐNG (`10 · System states sheet`)
* **Mục tiêu:** Đặc tả toàn bộ các trạng thái biên, trạng thái tải và thông báo lỗi của hệ thống.
* **Các trạng thái trực quan chuẩn mực:**
  * **Trạng thái rỗng (Empty States):**
    * `Empty library`: *"No documents yet. Drag a PDF here to start."* + Nút `Upload PDF`.
    * `No active project`: *"Create or open a project to begin writing."* + Nút `New project`.
    * `Zero search results`: *"No results for “[query]”. Try another domain."*
  * **Trạng thái tải (Loading States):** Khung Skeleton nhấp nháy cho `PDF viewer loading` và `Chat loading`.
  * **Trạng thái lỗi (Error Handling):**
    * `LaTeX compile error`: *"Compile failed · line 42: missing } inserted."* kèm nút hành động **`Go to line 42`**.
    * `LLM timeout or rate limit`: *"The model did not respond in time."* kèm nút **`Retry`**.
  * **Trạng thái kết nối & lưu trữ (Network & Sync Toasts):**
    * `Reconnecting toast`: Thông báo nổi góc màn hình *"Connection lost. Reconnecting…"*.
    * `Strict offline badge`: Huy hiệu màu xám chì *"● Working in Strict Offline Mode (Web and expert tiers are disabled)"*.
    * `Save status`: Ba mốc trạng thái lưu bài: `Saving…` $\rightarrow$ `Saved` $\rightarrow$ `Save failed`.

---

## III. BẢNG PHÍM TẮT & TRẢI NGHIỆM VI MÔ (MICRO-UX)

| Phím tắt | Phạm vi | Hành động thực thi |
| :--- | :---: | :--- |
| `Ctrl + K` / `Cmd + K` | Toàn hệ thống | Mở Command Palette để tìm kiếm hoặc chạy lệnh nhanh |
| `Ctrl + Enter` | Studio / Editor | Kích hoạt biên dịch nhanh tài liệu ra PDF |
| `G` rồi `L` | Toàn hệ thống | Điều hướng nhanh tới Thư viện tài liệu (Document Library) |
| `G` rồi `C` | Toàn hệ thống | Điều hướng nhanh tới Trợ lý hỏi đáp RAG (Research Chat) |
| `G` rồi `S` | Toàn hệ thống | Điều hướng nhanh tới Trình soạn thảo bài báo (SciStudio Core) |
| `Click vào \cite{}`| Editor | Mở Citation Inspector soi trích đoạn gốc tại đúng trang PDF |
| `Esc` | Modal / Palette | Đóng cửa sổ nổi đang mở |

---

## IV. ĐÁNH GIÁ MỨC ĐỘ KHẢ THI KỸ THUẬT (FEASIBILITY AUDIT)

* **Phù hợp 100% với Codebase:** Mọi tính năng trong 10 màn hình trên đều được bảo chứng bởi các API endpoint hiện hữu trong FastAPI backend (`/api/auth/*`, `/api/chat/*`, `/api/documents/*`, `/api/export/*`, `/api/projects/*`) và mô hình cơ sở dữ liệu SQLite/SQLAlchemy.
* **Không còn tính năng mồ côi:** Đã cắt giảm toàn bộ các viễn cảnh cộng tác nhóm thời gian thực, bảng Kanban phân công bài viết, trình crawler Semantic Scholar và notebook ngoài vốn chưa có backend hỗ trợ.
* **Sẵn sàng bàn giao:** Hồ sơ thiết kế này là căn cứ tối thượng để đội ngũ lập trình Frontend hoàn thiện mã nguồn và phục vụ trình bày đồ án tốt nghiệp.
