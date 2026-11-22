# 03. THIẾT KẾ GIAO DIỆN & TRẢI NGHIỆM NGƯỜI DÙNG (FRONTEND & UX)
## Kiến trúc 10 Màn hình Chuẩn mực, Bố cục 3 Phân vùng (3-Zone Studio) & Trình đối chiếu Trích dẫn Grounded RAG

> **Tài liệu đối chiếu trực quan:** `SciStudio – Wireframes & Mockups (1).html`  
> **Tài liệu đặc tả chi tiết:** `07_UI_DESIGN_MASTER_PLAN.md` & `08_UI_ELEMENT_POSITIONING_SPEC.md`

---

### 1. BỐ CỤC KHÔNG GIAN LÀM VIỆC 3 PHÂN VÙNG (3-ZONE STUDIO TOPOLOGY)

Giao diện trang `/studio/[project_id]` (Board 05) được thiết kế tối ưu hóa cho màn hình làm việc nghiên cứu từ 1080p trở lên, chia thành 3 cột cố định có khả năng co giãn kích thước (Resizable Panels):

```
+-------------------------------------------------------------------------------------------------------------------------+
| TOPBAR: SciStudio | Tên dự án | [Trạng thái: Đã lưu] | [Strict Offline: Bật] | [Biên dịch PDF] [Chế độ Tối / Sáng]      |
+------------------------------+-------------------------------------------+----------------------------------------------+
| ZONE 1: OUTLINE & REFS       | ZONE 2: ACADEMIC CANVAS (EDITOR)          | ZONE 3: GROUNDED PDF READER                  |
| (Chiều rộng: 20% - 25%)      | (Chiều rộng: 45% - 50%)                   | (Chiều rộng: 30% - 35%)                      |
|                              |                                           |                                              |
| ── Cấu trúc Bài báo ──       | [Toolbar: B  I  §  ∑  Cite  Preview]      | [PDF Control: -  +  Fit width  P. 4 of 12]   |
| • 1. Introduction            |                                           | [Button: Back to cited location]             |
| • 2. Related Work            | \section{Methodology}                     |                                              |
| • 3. Methodology  <Active>   | Our critic loop re-scores every passage   | Document: attention_is_all_you_need.pdf      |
| • 4. Experiments             | \cite{lewis2020}.                         | +------------------------------------------+ |
| • 5. Conclusion              | Attention is computed as:                 | | ...positions of a single sequence to     | |
|                              | $\mathrm{softmax}(QK^T/\sqrt{d_k})V$      | | compute a representation of it...        | |
| ── Thư mục Trích dẫn ──      | \cite{vaswani2017}.                       | | [BOUNDING BOX VÀNG HỔ PHÁCH]             | |
| • vaswani2017    [Insert]    |                                           | | >> Match Confidence: 92% · Section 3.2   | |
| • lewis2020      [Insert]    | \begin{equation}                          | +------------------------------------------+ |
| • asai2023       [Insert]    |   s = \alpha r + (1-\alpha) b             |                                              |
|                              | \end{equation}                            | Đã đối soát: 100% khớp văn bản nguồn         |
+------------------------------+-------------------------------------------+----------------------------------------------+
| FOOTER: Từ: 6,240 | Trích dẫn: 24 bài | Model: Qwen2.5 7B Local (Ollama) | WebSocket: Đã kết nối | Strict Offline: ON |
+-------------------------------------------------------------------------------------------------------------------------+
```

---

### 2. CẤU TRÚC THÀNH PHẦN FRONTEND (COMPONENT HIERARCHY)

Hệ thống thư mục component đồng bộ trong `frontend/src/` đáp ứng trọn vẹn 10 màn hình chuẩn:

```text
frontend/src/
├── app/
│   ├── (auth)/
│   │   ├── login/page.tsx                     # Board 01a: Sign in
│   │   └── register/page.tsx                  # Board 01b: Sign up / Create Account
│   ├── hub/
│   │   └── page.tsx                           # Board 02: Workspace Hub & Project Grid
│   ├── library/
│   │   └── page.tsx                           # Board 03: Document Library & PDF Ingestion
│   ├── chat/
│   │   └── page.tsx                           # Board 04: Research Chat Companion
│   ├── studio/
│   │   └── [project_id]/
│   │       ├── page.tsx                       # Board 05: SciStudio Core 3-Zone Workspace
│   │       └── layout.tsx
│   └── settings/
│       └── page.tsx                           # Board 09: Project Settings & System Preferences
├── components/
│   ├── common/
│   │   ├── CommandPalette.tsx                 # Board 08: Global Command Palette (Ctrl+K)
│   │   ├── ExportModal.tsx                    # Board 07: Export and Compile IEEE PDF Modal
│   │   ├── CitationInspectorModal.tsx         # Board 06: Citation Inspector Popover
│   │   ├── DeleteConfirmModal.tsx             # Board 09: Danger Zone Project Deletion Modal
│   │   └── ToastContainer.tsx                 # Board 10: Reconnecting, Offline, Save Toasts
│   ├── chat/
│   │   ├── MessageList.tsx                    # Danh sách tin nhắn với chỉ mục [1], [2]
│   │   ├── PythonReplBlock.tsx                # Khối hiển thị thực thi code Python REPL
│   │   ├── MermaidRenderer.tsx                # Khối hiển thị sơ đồ luồng Mermaid inline
│   │   └── PromptInputBar.tsx                 # Input bar đính kèm tài liệu ngữ cảnh
│   ├── library/
│   │   ├── DropzoneUpload.tsx                 # Vùng kéo thả tệp PDF
│   │   ├── DocumentTable.tsx                  # Bảng danh mục tài liệu & trạng thái chunk
│   │   └── AttachProjectButton.tsx            # Nút gắn tài liệu vào bài báo đang viết
│   └── studio/
│       ├── Topbar/
│       │   ├── ProjectHeader.tsx              # Tên dự án, trạng thái lưu tự động
│       │   ├── StrictOfflineIndicator.tsx     # Huy hiệu hiển thị trạng thái Offline cục bộ
│       │   └── ActionButtons.tsx              # Nút Compile PDF, Export Overleaf
│       ├── Zone1_ProjectNav/
│       │   ├── SectionList.tsx                # Cây mục lục các phần của bài báo
│       │   └── BibtexDrawer.tsx               # Danh mục trích dẫn @article và nút Insert
│       ├── Zone2_Canvas/
│       │   ├── MonospaceEditor.tsx            # Trình soạn thảo LaTeX/Markdown
│       │   ├── EditorToolbar.tsx              # Thanh công cụ: Bold, Italic, Section, Math, Cite
│       │   └── KaTeXRenderer.tsx              # Render công thức toán học thời gian thực
│       └── Zone3_Verifier/
│           ├── SplitPDFViewer.tsx             # Wrapper hiển thị PDF bằng react-pdf
│           ├── PDFControlBar.tsx              # Zoom, Fit width, Page jump, Back to cited
│           └── BoundingBoxHighlighter.tsx     # Khung vàng highlight + Match Confidence badge
├── hooks/
│   ├── useStudioProject.ts                    # Quản lý trạng thái dự án, lưu tự động
│   ├── useCitationVerifier.ts                 # Đồng bộ click thẻ trích dẫn và PDF Viewer Zone 3
│   └── useStudioWebSocket.ts                  # Streaming trạng thái Copilot và Compiler logs
└── store/
    └── studioStore.ts                         # Zustand Store quản lý trạng thái toàn cục
```

---

### 3. ĐẶC TẢ CHI TIẾT CÁC TƯƠNG TÁC CỐT LÕI

#### 3.1. Cơ chế Click-to-Verify & Bounding Box Grounding
* Khi người dùng click chuột vào thẻ `\cite{vaswani2017}` trên Editor Zone 2:
  * Cột Zone 3 lập tức tải tệp `attention_is_all_you_need.pdf`.
  * Tự động cuộn đến đúng **Trang 4**.
  * Component `BoundingBoxHighlighter.tsx` vẽ một khung chữ nhật màu vàng hổ phách viền đậm ôm trọn câu văn mà tác giả bài báo đã đề cập trong Section 3.2.
  * Hiển thị Badge: **`Match Confidence: 92% · Section 3.2`**.
  * Nếu người dùng click sâu hơn, popup `CitationInspectorModal` (Board 06) sẽ mở ra hiển thị metadata, trích đoạn nguồn gốc và nút `Jump to source`.

#### 3.2. Trợ lý Research Chat với Khả năng Tool Execution & Diagram Render (Board 04)
* **Python REPL Tool Execution:** Khối Accordion có thể thu gọn/mở rộng hiển thị quá trình thực thi mã Python (ví dụ: tính toán số liệu thử nghiệm, tính trung bình recall/F1-score) với exit code `exit 0` và kết quả rõ ràng.
* **Mermaid Workflow Diagram:** Tự động vẽ các biểu đồ quy trình học máy hoặc cây phân loại dạng vector trực quan ngay trong bong bóng chat.
* **Context Filter Pill:** Hiển thị rõ ràng tài liệu nào đang được đính kèm vào lượt hỏi đáp hiện tại.

#### 3.3. Bảo mật & Chế độ Chạy Ngoại tuyến Nghiêm ngặt (Strict Offline Mode)
* Khi bật công tắc `Strict Offline Mode` trong Settings (Board 09):
  * Huy hiệu `● Strict offline · local models` sáng lên trên thanh TopBar ở mọi màn hình.
  * Hệ thống ngắt hoàn toàn các API gọi ra bên ngoài (Tavily, Google Search, DuckDuckGo), đảm bảo dữ liệu nghiên cứu và file PDF bí mật không bao giờ rời khỏi máy chủ cục bộ.
  * Mọi truy vấn RAG và tổng hợp văn bản được điều hướng 100% về mô hình nội bộ (`Qwen2.5 7B` chạy trên Ollama/vLLM).

---

### 4. QUẢN LÝ TRẠNG THÁI TOÀN CỤC (ZUSTAND STORE SPECIFICATION)

```typescript
// File: frontend/src/store/studioStore.ts
import { create } from 'zustand';

interface StudioState {
  // Project & Document Info
  projectId: string | null;
  activeSectionId: string | null;
  strictOffline: boolean;
  selectedDomain: string;

  // Verification & PDF Sync
  activeCitation: {
    bibtexKey: string;
    pdfPath: string;
    pageNumber: number;
    bbox: [number, number, number, number] | null;
    confidence: number;
    sectionName: string;
  } | null;

  // View & Compiler States
  isCompiling: boolean;
  compileLog: string[];
  pdfZoom: number;
  pdfCurrentPage: number;

  // Actions
  setActiveSection: (id: string) => void;
  setStrictOffline: (status: boolean) => void;
  jumpToCitation: (citationData: StudioState['activeCitation']) => void;
  setPdfZoom: (zoom: number) => void;
  setPdfCurrentPage: (page: number) => void;
  appendCompileLog: (log: string) => void;
}

export const useStudioStore = create<StudioState>((set) => ({
  projectId: null,
  activeSectionId: null,
  strictOffline: true,
  selectedDomain: 'Computer Science',
  activeCitation: null,
  isCompiling: false,
  compileLog: [],
  pdfZoom: 1.0,
  pdfCurrentPage: 1,

  setActiveSection: (id) => set({ activeSectionId: id }),
  setStrictOffline: (status) => set({ strictOffline: status }),
  jumpToCitation: (citationData) => set({ 
    activeCitation: citationData,
    pdfCurrentPage: citationData?.pageNumber || 1 
  }),
  setPdfZoom: (zoom) => set({ pdfZoom: zoom }),
  setPdfCurrentPage: (page) => set({ pdfCurrentPage: page }),
  appendCompileLog: (log) => set((state) => ({ compileLog: [...state.compileLog, log] })),
}));
```
