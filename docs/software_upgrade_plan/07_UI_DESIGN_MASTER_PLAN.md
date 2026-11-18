# KẾ HOẠCH THIẾT KẾ UI/UX TOÀN DIỆN HỆ THỐNG (SCISTUDIO v1 & v2)

> **Hệ thống:** Scholar Intelligence System & SciStudio Academic IDE  
> **Công nghệ Frontend:** Next.js 16 + React 19 + TypeScript + Tailwind CSS v4 + Zustand + Tiptap + React-PDF + KaTeX + Mermaid  
> **Ngôn ngữ thiết kế:** *Stitch v2 Light Academic* (Tối giản, tập trung vào khả năng đọc học thuật, độ tương phản cao, hiệu ứng chuyển động tinh tế).

---

## I. HỆ THỐNG DESIGN TOKENS (NỀN TẢNG ĐỒNG BỘ)

### 1. Bảng màu (Color Tokens — `globals.css`)
| Nhóm | Token CSS | Giá trị Hex | Mục đích sử dụng |
| :--- | :--- | :---: | :--- |
| **Nền chính (Surfaces)** | `--surface` | `#f7f9fb` | Nền tổng thể vùng làm việc (giảm mỏi mắt khi đọc lâu) |
| | `--surface-container-lowest` | `#ffffff` | Nền giấy viết bài báo, Card tin nhắn, Modal |
| | `--surface-container-low` | `#f2f4f6` | Nền Sidebar, Panel phụ, Vùng đặt trang giấy |
| | `--surface-container` | `#eceef0` | Nền nút phụ, thanh công cụ, badge trung tính |
| **Thương hiệu (Primary)** | `--primary` | `#003fa3` | Nút CTA chính, liên kết trích dẫn, tiêu điểm |
| | `--primary-container` | `#0055d4` | Trạng thái Hover của nút chính, viền focus |
| | `--primary-fixed` | `#dae2ff` | Nền highlight nhẹ cho mục đang chọn |
| **Trạng thái (Semantic)** | `--success` / `container` | `#1b6d3a` / `#d3f0de` | Trạng thái Grounded, Lưu thành công, Overlap đạt $\ge 0.25$ |
| | `--warning` / `container` | `#795900` / `#ffeebe` | Cảnh báo Fallback Web, Bounding Box highlight |
| | `--error` / `container` | `#ba1a1a` / `#ffdad6` | Lỗi biên dịch LaTeX, Hallucination Retry, Mất kết nối |

### 2. Typography Scale (Hệ thống chữ học thuật)
* **UI & Tiêu đề (`--font-display`):** `Geist`, `Inter` (13px–20px, trọng số 500–600, tracking `-0.01em`).
* **Nội dung chat & điều khiển (`--font-body`):** `Inter` (14px–15px, line-height `1.6`).
* **Khung soạn thảo bài báo (`--font-serif`):** `Source Serif 4` (16px, line-height `1.75` — mang lại cảm giác đọc tạp chí khoa học Springer/Elsevier thực thụ).
* **Mã nguồn / LaTeX / Log:** `JetBrains Mono` (13px, tabular-nums cho số liệu benchmark & dòng code).

### 3. Hệ thống Motion & Animation Tokens
| Loại chuyển động | Thời lượng (Duration) | Đường cong (Easing Curve) | Ứng dụng |
| :--- | :---: | :--- | :--- |
| **Micro-interaction** | `120ms – 150ms` | `cubic-bezier(0.2, 0, 0, 1)` | Hover nút, bật/tắt badge trích dẫn, đổi màu icon |
| **Popover & Tooltip** | `160ms` | `cubic-bezier(0.16, 1, 0.3, 1)` | `SlashMenu`, `FloatingAIToolbar`, Citation preview |
| **Panel & Drawer** | `240ms – 280ms` | `cubic-bezier(0.4, 0, 0.2, 1)` | Đóng/mở `Sidebar`, mở rộng `AgentThoughtBar` |
| **Spring / Modal** | `220ms – 300ms` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | `ExportModal`, thanh trượt chuyển chế độ Chat $\leftrightarrow$ Studio |
| **Streaming & Pulse** | `1.4s infinite` | `ease-in-out` | Trạng thái kết nối Ollama, khung Bounding Box nhấp nháy định vị |

---

## II. KIẾN TRÚC TỪNG MÀN HÌNH (SCREENS, CONTAINERS, BOXES & ANIMATIONS)

### MÀN HÌNH 1: XÁC THỰC (`/login`, `/register`)
* **Layout tổng thể:** Chia 2 cột (Desktop `50% / 50%`, Mobile `100%` ẩn cột trái).
* **Container Trái (Brand Showcase — Nền Gradient `#003fa3` $\rightarrow$ `#0f172a`):**
  * *Box 1 (Logo & Tagline):* Biểu tượng SciStudio + Khẩu hiệu *"Grounded Academic Intelligence"*.
  * *Box 2 (Interactive Preview Card):* Thẻ kính mờ (`backdrop-blur-md`, `bg-white/10`) mô phỏng sơ đồ 3 tầng RAG + Bounding Box PDF.
  * *Animation:* Các hạt node đồ thị trôi nhẹ (`float-slow 8s infinite alternate`), thẻ preview nghiêng nhẹ theo con trỏ chuột (subtle 3D tilt).
* **Container Phải (Auth Form Card — Nền `#ffffff`, max-width `420px`, `--shadow-2`):**
  * *Box 1 (Header):* Tiêu đề "Đăng nhập không gian nghiên cứu".
  * *Box 2 (Form Inputs):* Input Email, Password (kèm nút mắt ẩn/hiện), Password Strength Bar (ở màn hình `/register`).
  * *Box 3 (Actions):* Nút Primary "Đăng nhập", đường kẻ "Hoặc", nút "Tiếp tục với Google OAuth".
  * *Animations:*
    * Card xuất hiện: `fade-in-up` (`translateY(12px) -> 0`, `300ms`).
    * Focus Input: Viền đổi màu mượt `150ms` + vòng sáng `box-shadow: 0 0 0 3px rgba(0,85,212,0.15)`.
    * Lỗi đăng nhập: Card rung ngang nhẹ (`shake 300ms` 3 nhịp) + Banner `--error-container` trượt xuống.

---

### MÀN HÌNH 2: KHÔNG GIAN HỎI ĐÁP NGHIÊN CỨU (`/chat`, `/chat/[session_id]`) — Version 1
Cấu trúc khung cố định `100vh` (không cuộn toàn trang, chỉ cuộn độc lập bên trong vùng tin nhắn và sidebar).

#### 1. Container `Sidebar` (Trái — rộng `260px`, thu gọn còn `0px` hoặc `64px`)
* **Box 1 (Header & CTA):** Nút `+ Cuộc hội thoại mới` (full-width, hiệu ứng nhấn `active:scale-[0.98]`).
* **Box 2 (Domain Filter Pill):** Bộ chọn 8 chuyên ngành (*All, IT, Medicine, Economics, Physics, Math, Law, Agriculture, Electronics*).
* **Box 3 (Session History List):** Danh sách các phiên chat nhóm theo *Hôm nay / 7 ngày trước / Cũ hơn*.
  * *Animation:* Khi hover vào từng dòng phiên chat, 2 icon `Đổi tên` và `Xóa` trượt từ phải vào (`opacity: 0 -> 1`, `translateX(4px) -> 0`, `150ms`). Mục đang chọn có thanh chỉ báo dọc màu `#003fa3` bên trái.
* **Box 4 (User Footer Card):** Avatar, tên người dùng, nút bánh răng sang `/settings`.

#### 2. Container `TopBar` (Trên cùng — cao `52px`, nền kính mờ `bg-white/80 backdrop-blur`)
* **Box 1 (Left):** Nút toggle đóng/mở Sidebar + Tiêu đề phiên chat hiện tại (click đúp để sửa trực tiếp).
* **Box 2 (Center — Mode Switcher Pill):** Công tắc chuyển nhanh giữa **`Chat Research`** và **`SciStudio IDE`** (`/studio`).
  * *Animation:* Nền trắng của tab được chọn trượt ngang mượt mà (`transition-transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)`).
* **Box 3 (Right — System Telemetry Pill):** Hiển thị trạng thái thực: `[● Qwen2.5-7B | GPU: 8 Layers | Chroma: Ready]`.
  * *Animation:* Chấm tròn xanh phát xung nhịp (`pulse-ring 2s infinite`) khi WebSocket đang kết nối.

#### 3. Container `ChatWindow` (Giữa — vùng cuộn chính, max-width nội dung `820px` căn giữa)
* **Trạng thái Rỗng (Empty State Hero):**
  * Logo trung tâm + 4 thẻ gợi ý câu hỏi nhanh (2x2 Grid): *Tổng hợp tài liệu*, *So sánh phương pháp*, *Chạy tính toán Python REPL*, *Tìm bài báo cục bộ*.
  * *Animation:* 4 thẻ xuất hiện lần lượt (`stagger delay 60ms`), hover nổi lên `translateY(-2px)` + `--shadow-2`.
* **Box `MessageBubble` (Người dùng):** Căn phải, nền `--primary-fixed` (`#dae2ff`), chữ đen đậm, bo góc `16px 16px 4px 16px`.
* **Box `MessageBubble` (AI Assistant):** Căn trái, nền `#ffffff`, viền mảnh `--outline-variant`, đổ bóng `--shadow-1`.
  * **Sub-box 1: `AgentThoughtBar` (Thanh theo dõi LangGraph thời gian thực):**
    * Hiển thị luồng node đang chạy: `Router (local)` $\rightarrow$ `Hybrid RRF (k=60)` $\rightarrow$ `Grader (Overlap: 0.78)` $\rightarrow$ `Generate`.
    * *Animations:* Node đang xử lý có icon xoay (`spin 1s linear`) và viền sáng xanh; khi bấm mở rộng chi tiết log, sử dụng CSS `grid-template-rows: 0fr -> 1fr` (`250ms`) để đóng mở mượt mà không bị giật layout.
  * **Sub-box 2: Nội dung Markdown / KaTeX / Mermaid:**
    * Hiển thị công thức toán KaTeX sắc nét, bảng đối chứng và biểu đồ Mermaid.
    * *Animation:* Khi WebSocket đang stream token, con trỏ nhấp nháy màu xanh ở cuối dòng (`blink 800ms infinite`).
  * **Sub-box 3: Citation Pills (`[1]`, `[2]`):**
    * Nút trích dẫn nhỏ hình viên thuốc màu xanh nhạt. Hover vào sẽ hiện Tooltip xem trước tên bài báo & đoạn trích; Click vào sẽ mở ngay bài báo tại đúng trang trong PDF Viewer.

#### 4. Container `ScientificConsole` (Dưới cùng — Dock nổi bo góc `16px`, `--shadow-2`)
* **Box 1 (Tier Selector Chips):** Hàng nút chọn nhanh chế độ ép buộc: `Auto Router`, `Local Only`, `Tavily Expert`, `Python REPL`.
* **Box 2 (Textarea & Submit):** Ô nhập liệu tự giãn chiều cao (tối đa 5 dòng) + Nút đính kèm PDF + Nút Gửi (chuyển thành nút Dừng hình vuông màu đỏ nhấp nháy khi AI đang trả lời).

---

### MÀN HÌNH 3: SCISTUDIO ACADEMIC IDE (`/studio`) — Version 2 (3-Zone Topology)
Màn hình chủ lực của phần mềm, chia **3 vùng (Zone) theo chiều ngang** với 2 thanh kéo đổi kích thước (Resizer) ở giữa.

#### 1. `Zone1_Outline` (`ProjectSidebar` — mặc định `240px`, kéo được `200px–340px`)
* **Box 1 (Project Header & Auto-Save Badge):** Tên đề tài + Trạng thái lưu (`● Đã lưu tự động` / `⟳ Đang lưu...`).
* **Box 2 (Outline Tree — Mục lục bài báo):** Danh sách các chương (*Abstract, Introduction, Related Work, Methodology, Experiments, Conclusion*).
  * *Animation:* Kéo thả sắp xếp lại thứ tự chương (vùng trống đích mở ra mượt mà `180ms`).
* **Box 3 (Word Count Progress Box):** Thanh tiến độ số từ hiện tại so với mục tiêu (VD: `3,420 / 4,000 từ` cho Software Impacts hoặc Springer).
* **Box 4 (BibTeX Vault Mini-List):** Danh sách các khóa trích dẫn (`\cite{...}`) đã gắn trong bài, click để nhảy đến vị trí dùng.
* **Box 5 (Export Footer):** Nút CTA nổi bật **"Biên dịch & Xuất bản (.PDF / .TEX)"**.

#### 2. Thanh kéo Resizer 1 & 2 (Interactive Splitters)
* Rộng `6px` vùng chạm (hiển thị vạch `1px` tinh tế ở giữa).
* *Animation:* Hover vào hiện thanh màu xanh `--primary-container` kèm con trỏ `col-resize` và dấu chấm cầm nắm ở chính giữa theo chiều dọc.

#### 3. `Zone2_Canvas` (`AcademicEditor` — Vùng trung tâm, `flex: 1`)
* **Box 1 (Top Formatting Ribbon — cao `44px`):** Các nút định dạng văn bản học thuật (Heading 1/2/3, Bold, Italic, Bullet, Table, Insert Math `$...$`, Insert Citation `@`).
* **Box 2 (Paper Sheet — Vùng viết Tiptap WYSIWYG):**
  * Đặt trên nền xám nhạt `--surface-container-low`, tờ giấy trắng rộng tối đa `760px` căn giữa, đổ bóng nhẹ như trang giấy thật.
  * Sử dụng font `Source Serif 4`, hỗ trợ gõ LaTeX trực tiếp và hiển thị badge trích dẫn có thể click được.
* **Box nổi 1: `SlashMenu` (Kích hoạt khi gõ `/`):**
  * Danh sách lệnh nhanh: `/math` (Công thức), `/table` (Bảng chuẩn), `/cite` (Tìm & chèn trích dẫn từ 618 bài báo), `/algo` (Khối thuật toán), `/matrix` (Tạo bảng tổng hợp Literature Matrix).
  * *Animation:* Trượt và phóng nhẹ từ vị trí con trỏ (`scale(0.95) -> 1`, `opacity: 0 -> 1`, `140ms`).
* **Box nổi 2: `FloatingAIToolbar` (Kích hoạt khi bôi đen đoạn văn):**
  * Thanh công cụ nổi ngay phía trên vùng chữ được chọn với 4 nút AI:
    1. *Chuẩn hóa văn phong (De-AI Academic Polish)*
    2. *Kiểm chứng bằng chứng (Ground with Corpus)*
    3. *Mở rộng luận điểm (Methodological Expansion)*
    4. *Kiểm tra phản biện (Reviewer-2 Audit)*
  * *Animation:* Nảy nhẹ lên trên (`translateY(8px) -> 0`, `160ms`). Khi AI đang viết lại đoạn văn, đoạn chữ được bôi đen có hiệu ứng ánh sáng quét ngang (`shimmer 1.2s infinite`) trước khi thay thế mượt bằng nội dung mới (kèm nút `Chấp nhận` / `Hoàn tác`).

#### 4. `Zone3_Verifier` (`Zone3Pane` — mặc định `38%` màn hình, kéo được `25%–55%`)
* **Box 1 (Zone 3 Tab Header):** Chuyển đổi 3 tab: `PDF Verifier (Click-to-Verify)` | `AI Copilot` | `LaTeX Preview`.
* **Box 2 (PDF Control Bar):** Dropdown chọn file bài báo tham chiếu, nút Zoom (`-`, `100%`, `+`, `Fit Width`), ô nhập số trang nhảy nhanh.
* **Box 3 (`SplitPDFViewer` + `BoundingBoxHighlighter`):**
  * Render sắc nét các trang PDF gốc bằng `react-pdf` / PyMuPDF.
  * **Cơ chế hoạt động & Animation "Click-to-Verify":**
    1. Khi người dùng click vào một trích dẫn (VD `[Yan et al., 2024]`) ở **Zone 2**, **Zone 3** tự động mở đúng file PDF, cuộn mượt (`smooth scroll`) đến đúng số trang (VD: Trang 4).
    2. `BoundingBoxHighlighter` vẽ một khung chữ nhật bán trong suốt màu vàng hổ phách (`rgba(245, 158, 11, 0.22)`) viền cam/xanh bao quanh **chính xác đoạn văn bản gốc** theo tọa độ `(x0, y0, x1, y1)`.
    3. *Animation "Pulse & Lock":* Khung Bounding Box nhấp nháy tỏa sáng 2 nhịp (`box-shadow: 0 0 0 6px rgba(245,158,11,0) -> 0`, `700ms`) để thu hút ánh nhìn ngay lập tức, sau đó giữ cố định kèm thẻ nổi nhỏ ghi điểm tương đồng (`Match: 89% • Page 4`).

---

### MÀN HÌNH 4: MODAL BIÊN DỊCH & XUẤT BẢN (`ExportModal`)
* **Kích hoạt:** Khi nhấn nút Export ở Zone 1 hoặc TopBar.
* **Container Modal:** Rộng `780px`, nền `#ffffff`, bo góc `16px`, nền phía sau mờ (`backdrop-filter: blur(4px)`).
* **Box 1 (Template Cards):** 4 thẻ chọn mẫu tạp chí: *Springer Nature (`sn-jnl`)*, *Elsevier Software Impacts*, *IEEE Conference*, *KLTN Template*.
* **Box 2 (Compiler Log Terminal):** Hộp console nền tối (`#0f172a`) hiển thị tiến trình biên dịch Docker / PyMuPDF theo thời gian thực.
* **Box 3 (Download Actions):** Nút tải `Manuscript.pdf`, tải `Overleaf_Package.zip` (đã gom sẵn `.tex`, `.bib`, `figures/`).
* *Animation:* Modal bật vào bằng hiệu ứng spring (`scale(0.94) -> 1`, `220ms`), thanh tiến trình biên dịch có vệt sáng chạy ngang.

---

### MÀN HÌNH 5: CỔNG CÀI ĐẶT & QUẢN TRỊ (`/settings/*`)
* **Layout:** Sidebar điều hướng phụ bên trái (`220px`) + Vùng nội dung bên phải (`max-width 860px`).
* **7 Sub-screens (Màn hình con):**
  1. `/settings/profile`: Thông tin cá nhân, đổi mật khẩu, liên kết Google OAuth.
  2. `/settings/library` (**Quản lý Kho Tri thức 618 PDF**):
     * *Box Dropzone:* Vùng kéo thả file PDF mới (viền nét đứt chuyển động chạy quanh khi kéo file vào).
     * *Box Corpus Table:* Bảng liệt kê PDF theo 8 chuyên ngành, số lượng chunks, nút **Rebuild BM25 Pickle Cache** (hiển thị thời gian khởi tạo `0.84s`).
  3. `/settings/citations`: Kho quản lý BibTeX tập trung (tìm kiếm, sửa key, kiểm tra trùng lặp).
  4. `/settings/academic` (**Tham số Thuật toán RAG**):
     * Các thanh trượt (Slider) trực quan chỉnh: Trọng số RRF ($w_{\text{dense}} = 0.7$, $w_{\text{sparse}} = 0.3$), Ngưỡng Grader ($\tau = 0.25$), Số lần thử lại Self-Correction ($r \le 2$), Số GPU Layers Ollama (`8 layers`).
  5. `/settings/snippets`: Quản lý các mẫu câu học thuật và lệnh `/` tùy biến.
  6. `/settings/config`: Quản lý API Keys (Tavily, Ollama Host) dạng ẩn ký tự (`••••`) kèm nút Test Connection.
  7. `/settings/support`: Hướng dẫn sử dụng, phím tắt (`Ctrl+S`, `Ctrl+K`, `/`), thông tin phiên bản `v2.0.0`.

---

## III. BẢNG TỔNG HỢP PHÍM TẮT & TRẢI NGHIỆM VI MÔ (MICRO-UX)

| Phím tắt | Phạm vi | Hành động & Phản hồi UI |
| :--- | :--- | :--- |
| **`/`** | Zone 2 (Editor) | Mở `SlashMenu` ngay tại con trỏ |
| **`@`** | Zone 2 (Editor) | Mở hộp tìm kiếm nhanh trích dẫn từ 618 bài báo |
| **`Ctrl + S`** | Zone 2 (Editor) | Ép lưu ngay lập tức, badge `Auto-save` nháy xanh `Đã lưu` |
| **`Ctrl + B / I`** | Zone 2 (Editor) | Định dạng in đậm / in nghiêng chuẩn học thuật |
| **`Ctrl + \``** | Toàn màn hình | Đóng/mở nhanh Sidebar trái để tập trung viết |
| **`Esc`** | Popover / Modal | Đóng `SlashMenu`, `FloatingAIToolbar`, hoặc `ExportModal` |

---

## IV. LỘ TRÌNH TRIỂN KHAI NÂNG CẤP UI (IMPLEMENTATION PHASES)

1. **Giai đoạn A (Tokens & Layout Shell):** Chuẩn hóa lại toàn bộ CSS variables trong `globals.css`, thêm các keyframe animation (`fade-in-up`, `pulse-ring`, `shimmer`, `bbox-pulse`), làm mượt thanh kéo Resizer 3-Zone ở `/studio`.
2. **Giai đoạn B (Chat & Agent Thought UX):** Nâng cấp `AgentThoughtBar` với hiệu ứng accordion `grid-template-rows` và stepper trực quan cho từng node LangGraph ($v_{\text{router}} \rightarrow v_{\text{retrieve}} \rightarrow v_{\text{grade}} \rightarrow v_{\text{generate}}$).
3. **Giai đoạn C (Studio Editor & Click-to-Verify):** Hoàn thiện hiệu ứng `FloatingAIToolbar` shimmer diff và hiệu ứng **"Pulse & Lock"** của `BoundingBoxHighlighter` khi click trích dẫn giữa Zone 2 và Zone 3.
4. **Giai đoạn D (Settings & Library Polish):** Hoàn thiện màn hình `/settings/academic` (thanh trượt chỉnh trọng số RRF/Grader) và `/settings/library` (dropzone + tiến trình rebuild BM25).

