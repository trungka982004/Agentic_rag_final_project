# 09. BÁO CÁO PHÂN TÍCH OVERLEAF & ĐỐI CHIẾU NÂNG CẤP SCISTUDIO

> **Mục đích:** Tài liệu tổng hợp kết quả nghiên cứu kiến trúc, cơ chế vận hành, mối liên kết tính năng (feature graph), ưu/nhược điểm của **Overleaf** và đối chiếu trực tiếp với trạng thái hiện tại của **SciStudio** nhằm định hướng nâng cấp sản phẩm theo góp ý của Giảng viên hướng dẫn (GVHD).

---

## 1. TỔNG QUAN KIẾN TRÚC & VÒNG LẶP VẬN HÀNH CỦA OVERLEAF

Overleaf vận hành dựa trên 3 vòng lặp kỹ thuật liên kết chặt chẽ:

1. **Vòng lặp Soạn thảo & Đồng bộ (Editing & Sync Loop):**
   * `File Tree` + `File Outline` $\leftrightarrow$ `Dual-Mode Editor (CodeMirror / Visual Editor)` $\leftrightarrow$ `Operational Transformation (OT)` $\leftrightarrow$ `Track Changes & Comments`.
   * Mọi chỉnh sửa ở Visual Editor được chuyển đổi hai chiều với mã nguồn LaTeX thông qua OT.
2. **Vòng lặp Biên dịch & Điều hướng (Compile & SyncTeX Loop):**
   * `Editor State` $\rightarrow$ `CLSI (Common LaTeX Service Interface - Dockerized TeX Live)` $\rightarrow$ sinh đồng thời `PDF`, `.log`, và `.synctex.gz`.
   * Mặc định trên nhiều cấu hình, **Auto-compile bị tắt** để tiết kiệm tài nguyên server; người dùng bấm **Recompile** để cập nhật PDF.
   * `.log` được bóc tách thành marker lỗi trên từng dòng và nối với **AI Error Assist** (đề xuất diff sửa 1-click).
3. **Vòng lặp Tri thức & Xuất bản (Templates, BibTeX & History Loop):**
   * `Template Gallery` cung cấp sẵn `.cls`/`.bst` chuẩn IEEE, Springer, Elsevier.
   * `Zotero / Mendeley` đồng bộ vào `references.bib`, cung cấp dữ liệu cho autocomplete `\cite{}`.
   * `Project History` và `Git/GitHub Sync` lưu vết phiên bản để so sánh diff và rollback.

---

## 2. PHÂN TÍCH PROS & CONS CÁC TÍNH NĂNG CỐT LÕI CỦA OVERLEAF

| Tính năng | Cơ chế & Mối liên kết | Ưu điểm (Pros) | Nhược điểm (Cons) |
| :--- | :--- | :--- | :--- |
| **File Tree & File Outline** | File Tree quản lý `main.tex`, `figures/`, `.bib`; File Outline parse `\section`/`\subsection` của file đang mở. | Quản lý tài nguyên rõ ràng; nhảy nhanh trong file dài. | File Outline bị giới hạn **chỉ trong 1 file đang mở** (mất mục lục tổng thể nếu tách file); không có trạng thái ngữ nghĩa học thuật. |
| **Dual-Mode Editor & Symbol Palette** | CodeMirror (Code) + Visual Editor + Autocomplete `\cite{}`, `\ref{}`, `\includegraphics{}`. | Thân thiện cho người mới (Visual) và mạnh cho người chuyên (Code). | Visual Editor dễ lỗi với macro/TikZ phức tạp; phụ thuộc kết nối mạng. |
| **CLSI Compile & SyncTeX** | Sandbox Docker chạy `latexmk`/`pdflatex`; SyncTeX ánh xạ 2 chiều PDF $\leftrightarrow$ Code. | Không cần cài TeX Live local (5–7GB). | Giới hạn timeout (~60s bản Free); tốn CPU/RAM server nếu bật Auto-compile liên tục. |
| **AI Error Assist & Writefull** | Giải thích lỗi `.log` bằng LLM (diff đỏ/xanh) và gợi ý văn phong học thuật. | Giảm thời gian debug cú pháp LaTeX. | AI mang tính **chung chung**, không đọc được kho PDF nội bộ, bị giới hạn quota bản Free và gửi dữ liệu lên cloud. |
| **History & Track Changes** | Lưu timeline thay đổi theo tác giả; chế độ Reviewing Accept/Reject. | An toàn khi làm việc nhóm. | Track Changes & Git Sync bị khóa sau paywall; conflict khi sửa đồng thời khối toán phức tạp. |

---

## 3. ĐỐI CHIẾU TRỰC TIẾP VỚI SCISTUDIO HIỆN TẠI

### 3.1. Lợi thế khác biệt của SciStudio (Overleaf không có)
1. **Local-First & Zero Cloud Leak:** Xử lý hoàn toàn nội bộ bằng **Qwen2.5 7B** và **bge-m3** trên 8 miền PDF (618 PDFs), bảo vệ tuyệt đối dữ liệu nghiên cứu chưa công bố.
2. **Evidence & Grounding Verifier (`Zone3_Verifier`):** Kiểm chứng từng trích dẫn `\cite{}` xuống tận **tọa độ Bounding Box trên trang PDF gốc**.
3. **Multi-Agent Academic Copilot (`studio_graph.py`):** Hỗ trợ Literature Matrix, gợi ý trích dẫn có căn cứ, chuốt văn phong và Reviewer-2 Audit.

### 3.2. Các khoảng trống kỹ thuật cần khắc phục (Đã xác nhận trong mã nguồn)
1. **Zone 1 (`ProjectSidebar.tsx` & `studioStore.ts`):**
   * Hiện chỉ hiển thị danh sách phẳng `PaperSection`, chưa phản ánh cấu trúc project LaTeX thực tế (`main.tex`, `figures/`, `references.bib`, `.cls`).
   * `handleAddSection` chỉ gọi `setActiveSectionId(res.id)` mà không cập nhật mảng `sections` trong `useStudioStore` (gây lệch UI khi tạo section mới).
   * Thiếu menu thao tác (Rename, Delete, Reorder) và thiếu **Global File Outline** (parse sub-headings toàn bài).
2. **Zone 2 (`AcademicEditor.tsx` & `useAutoSave.ts`):**
   * Đang buộc chỉnh sửa **từng section đơn lẻ** thay vì chỉnh sửa trên **toàn bộ văn bản (`Full Document`)** làm chế độ chính như góp ý của GVHD.
   * `package.json` đã cài `@tiptap/react` nhưng `AcademicEditor.tsx` vẫn dùng `<textarea>` thuần; tọa độ `SlashMenu` và `FloatingAIToolbar` bị ghim cố định theo khung `<textarea>`.
   * `handleAiAction` đang hardcode chuỗi mẫu cho `polish` và ghi đè trực tiếp không có Diff `Accept / Discard`; `handleInsertCitation` đang hardcode `\cite{vaswani2017attention}`.
   * Đặt `Live KaTeX Preview` song song ngay trong Zone 2 khi Zone 3 cũng đang mở gây tình trạng **4 cột chen chúc** và trùng lặp khung xem trước.
3. **Zone 3 (`Zone3Pane.tsx` & `SplitPDFViewer.tsx`):**
   * `get_document_spans` trong `backend/main.py` query sai tên cột của `DocumentSpan` (`doc_name`/`raw_text` thay vì `document_name`/`text_content`) gây lỗi `500`.
   * Tab `AI Copilot` mới dừng ở UI tĩnh; `totalPages` bị hardcode `12`; chưa có khung xem **Compiled Paper PDF** ngay trong Zone 3.
4. **Biên dịch Server (`export_service.py` & `projects.py`):**
   * `compile_pdf_in_app` chạy `subprocess.run` đồng bộ (`timeout=60`), không có cache hash, không có giới hạn đồng thời (Concurrency Cap) và không dọn `temp_dir` trong khối `finally:` khi lỗi — tiềm ẩn nguy cơ treo/crash server khi triển khai thực tế.
   * `ExportModal.tsx` dùng `window.open(...)` không gửi kèm `Authorization: Bearer`, gây lỗi `401` khi xuất Overleaf ZIP.

