# ĐẶC TẢ ĐỊNH VỊ VÀ TỌA ĐỘ CHI TIẾT TỪNG ELEMENT (CANONICAL 10-BOARD POSITIONING SPEC)

> **Hệ thống:** SciStudio Academic IDE & Agentic RAG Platform  
> **Tài liệu tham chiếu trực quan:** `SciStudio – Wireframes & Mockups (1).html`  
> **Mục đích:** Quy định chính xác thông số bố cục không gian (`display`, `flex`, `grid`, `position`, `width`, `height`, `padding`, `margin`, `z-index`, `overflow`) cho toàn bộ 10 màn hình chuẩn của hệ thống, đảm bảo đội ngũ phát triển dựng giao diện chuẩn xác đến từng pixel.

---

## 0. MA TRẬN PHÂN TẦNG HIỂN THỊ TOÀN CỤC (GLOBAL Z-INDEX STACKING MATRIX)

| Tầng (Layer) | Giá trị `z-index` | Các phần tử tương ứng |
| :--- | :---: | :--- |
| **Lớp nền cơ sở (Base Canvas)** | `z-0` | Nền tổng thể (`--bg`), vùng đệm trang giấy |
| **Vùng nội dung (Content)** | `z-1` đến `z-5` | Khối văn bản soạn thảo, thẻ tin nhắn, bảng danh mục tài liệu |
| **Thanh chia phân vùng (Resizers)** | `z-10` | 2 thanh kéo chia cột `Zone 1 <-> Zone 2` và `Zone 2 <-> Zone 3` |
| **Thanh công cụ cố định (Sticky Bars)**| `z-20` | `TopBar` cố định, Toolbar soạn thảo Monospace, PDF Control Toolbar |
| **Lớp phủ tài liệu (Doc Overlays)** | `z-30` | `BoundingBoxHighlighter` màu vàng hổ phách trên mặt trang PDF |
| **Cửa sổ nổi & Popover** | `z-50` | `CitationInspectorPopover`, Dropdown chọn mô hình LLM, Dropdown Domain |
| **Lớp phủ kéo thả (Drag Overlay)** | `z-60` | Khung mờ khi kéo thả file PDF vào Dropzone |
| **Lớp màn che mờ (Modal Backdrop)** | `z-100` | Backdrop đen mờ che phủ toàn màn hình (`bg-black/50 fixed inset-0`) |
| **Hộp thoại trung tâm (Modals)** | `z-101` | `ExportModal`, `NewProjectModal`, `DeleteConfirmModal`, `CommandPalette` |
| **Thông báo hệ thống (Toasts/Badges)**| `z-1000` | `ReconnectingToast`, `SaveStatusToast`, Tooltip giải nghĩa |

---

## 1. BOARD 01: MÀN HÌNH XÁC THỰC (`01 · Sign in and Sign up`)

Bố cục hai Card song song đặt chính giữa màn hình với nền trung tính:

```
+-------------------------------------------------------------------------------------------------------------+
|                                        VIEWPORT: min-h-screen, bg-bg                                        |
|                                                                                                             |
|           +----------------------------------+          +----------------------------------+                |
|           | 01a · Sign In (Card)             |          | 01b · Sign Up (Card)             |                |
|           | w: 420px, p: 28px, bg-card       |          | w: 420px, p: 28px, bg-card       |                |
|           | border: 1px solid line           |          | border: 1px solid line           |                |
|           |                                  |          |                                  |                |
|           | [Logo] SciStudio                 |          | [Logo] SciStudio                 |                |
|           | [H1] Sign In                     |          | [H1] Create Account              |                |
|           | [P] Sign in to continue research |          | [P] Start your research workspace|                |
|           |                                  |          |                                  |                |
|           | [!] Incorrect email or password. |          | [Input] Full name                |                |
|           | [Input] Email                    |          | [Input] Academic email           |                |
|           | [Input] Password                 |          | [!] Email already registered.    |                |
|           |                                  |          | [Input] Password (min 6 chars)   |                |
|           | [Button: Primary] Sign In        |          | [Input] Confirm password         |                |
|           | [Link] No account? Create one    |          | [!] Passwords do not match.      |                |
|           |                                  |          | [x] Local processing consent     |                |
|           |                                  |          | [Button: Primary] Create Account |                |
|           |                                  |          | [Link] Have account? Sign in     |                |
|           +----------------------------------+          +----------------------------------+                |
+-------------------------------------------------------------------------------------------------------------+
```

* **Thông số CSS Card:** `width: 420px; padding: 28px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); box-shadow: 0 1px 3px rgba(0,0,0,0.05)`.
* **Thông số Input:** `width: 100%; height: 38px; padding: 0 12px; border-radius: 6px; border: 1px solid var(--line); font-size: 14px`.

---

## 2. BOARD 02: TRUNG TÂM DỰ ÁN (`02 · Workspace hub`)

```
+-------------------------------------------------------------------------------------------------------------+
| TOPBAR (h: 56px, border-b: line, px: 24px, flex items-center justify-between)                              |
| [Logo] SciStudio | [Tabs: Projects* | Library | Chat | Studio] | [Search Ctrl+K] | [Strict Offline] [Dark]  |
+-------------------------------------------------------------------------------------------------------------+
| CONTAINER (max-w: 1280px, mx: auto, p: 32px, grid grid-cols-12 gap: 24px)                                  |
|                                                                                                             |
| KHU VỰC DỰ ÁN CHÍNH (col-span-8):                                | CỘT LỊCH SỬ CHAT (col-span-4):           |
| +--------------------------------------------------------------+ | +--------------------------------------+ |
| | [Filter Input]                     [+ New Project Button]    | | | [H3] Recent Chats                     | |
| +--------------------------------------------------------------+ | |                                      | |
| | THẺ DỰ ÁN (Card, p: 20px, border: line, mb: 16px):           | | | • Self-attention vs recurrence       | |
| | [H2] Self-Correcting Agentic RAG                             | | | • Retrieval grading strategies       | |
| | [Badge: IEEEtran] [Badge: Computer Science]                  | | |                                      | |
| | [P] 6,240 words · 24 references · edited today               | | +--------------------------------------+ |
| | [Nút: Open] [Nút: Settings] [Nút: Delete]                    | |                                          |
| +--------------------------------------------------------------+ |                                          |
+-------------------------------------------------------------------------------------------------------------+
```

---

## 3. BOARD 03: KHO TÀI LIỆU KHOA HỌC (`03 · Document library`)

* **Khu vực kéo thả (Dropzone):** `height: 120px; border: 2px dashed var(--line); border-radius: 8px; display: flex; flex-direction: column; align-items: center; justify-content: center; margin-bottom: 24px`.
* **Bảng tài liệu (Table Layout):**
  * `width: 100%; border-collapse: collapse`.
  * Cột: `Name` (40%), `Domain` (15%), `Pages` (8%), `Chunks` (10%), `Status` (12%), `Actions` (15%).
  * Nút **`Attach to active project`**: `height: 30px; padding: 0 10px; font-size: 12px; font-weight: 500; border-radius: 4px; border: 1px solid var(--line)`.

---

## 4. BOARD 04: TRỢ LÝ HỎI ĐÁP NGHIÊN CỨU (`04 · Research chat`)

```
+-------------------------------------------------------------------------------------------------------------+
| VÙNG TIN NHẮN (flex-1 overflow-y-auto, p: 24px, max-w: 900px, mx: auto):                                    |
|                                                                                                             |
| [User]: Average my three recall@5 runs and sketch the pipeline.                                             |
|                                                                                                             |
| [Assistant]:                                                                                                |
|   Self-attention connects any two positions in one step [1], while recurrence passes information... [2]    |
|                                                                                                             |
|   +-------------------------------------------------------------------------------------------------------+ |
|   | ▾ Python REPL · executed (simulated) [exit 0]                                                         | |
|   | import numpy as np; runs = np.array([0.71, 0.74, 0.69]); print(runs.mean().round(3))                 | |
|   | >> 0.713                                                                                              | |
|   +-------------------------------------------------------------------------------------------------------+ |
|                                                                                                             |
|   +-------------------------------------------------------------------------------------------------------+ |
|   | Pipeline · Mermaid diagram                                                                            | |
|   | [Query] -> [Route] -> [Retrieve] -> [Grade] -> [Generate] -> [Verify]                                 | |
|   |                       (Low relevance -> [Web fallback] -> [Grade])                                    | |
|   +-------------------------------------------------------------------------------------------------------+ |
|                                                                                                             |
|   [Sources: 1. Attention Is All You Need.pdf · p.4 | 2. Attention Is All You Need.pdf · p.6]                |
+-------------------------------------------------------------------------------------------------------------+
| THANH NHẬP PROMPT (sticky bottom-0, p: 16px, bg-bg):                                                        |
| +---------------------------------------------------------------------------------------------------------+ |
| | [Domain: CS ▾] | [Pill: Attention Is All You Need.pdf] | [Input: Ask about your documents]    | [Send] | |
| +---------------------------------------------------------------------------------------------------------+ |
```

---

## 5. BOARD 05: KHÔNG GIAN SOẠN THẢO SCISTUDIO CORE (`05 · SciStudio core`)

Bố cục 3 phân vùng (Tri-Pane Split Screen) với thanh TopBar cố định:

```
+-------------------------------------------------------------------------------------------------------------+
| TOPBAR (h: 50px, border-b: line, px: 16px, flex items-center justify-between):                             |
| SciStudio | Self-Correcting Agentic RAG | [Save Status: Saved] | [Compile Preview] | [Strict Offline] [Dark]|
+------------------------------+-------------------------------------------+----------------------------------+
| ZONE 1: OUTLINE & REFS       | ZONE 2: LATEX/MARKDOWN EDITOR             | ZONE 3: GROUNDED PDF READER      |
| w: 20%, border-r: line       | w: 45%, border-r: line, overflow-y: auto  | w: 35%, bg-bg, flex flex-col     |
|                              |                                           |                                  |
| [H3] Document Outline        | TOOLBAR (h: 40px, border-b: line):        | PDF CONTROL BAR (h: 40px, top):  |
| • 1. Introduction            | [B] [I] [§] [∑] [Cite]                    | [-] [+] [Fit width] [P. 4 of 12] |
| • 2. Related Work            |                                           | [Back to cited location]         |
| • 3. Methodology  <Active>   | MONOSPACE CANVAS (p: 24px, font-mono):    |                                  |
| • 4. Experiments             | \section{Methodology}                     | PDF VIEWER CANVAS:               |
| • 5. Conclusion              | Our critic loop re-scores every passage   | +------------------------------+ |
|                              | \cite{lewis2020}.                         | | (Trang 4 tài liệu gốc)       | |
| [H3] Bibliography            |                                           | |                              | |
| • vaswani2017    [Insert]    | Attention is computed as:                 | | +--------------------------+ | |
| • lewis2020      [Insert]    | $\mathrm{softmax}(QK^T/\sqrt{d_k})V$      | | | BOUNDING BOX (bg-amber):   | |
| • asai2023       [Insert]    | \cite{vaswani2017}.                       | | | Match Confidence: 92%      | |
|                              |                                           | | | Section 3.2                | |
|                              | \begin{equation}                          | | +--------------------------+ | |
|                              |   s = \alpha r + (1-\alpha) b             | |                              | |
|                              | \end{equation}                            | +------------------------------+ |
+------------------------------+-------------------------------------------+----------------------------------+
```

* **Thông số Bounding Box (Zone 3):**
  * `position: absolute; border: 2px solid #b45309; background-color: rgba(245, 158, 11, 0.2); border-radius: 4px; padding: 4px; z-index: 30`.
  * **Huy hiệu nhãn:** `position: absolute; top: -20px; left: 0; background: #b45309; color: #ffffff; font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 3px`.

---

## 6. BOARD 06: CỬA SỔ SOI TRÍCH DẪN (`06 · Citation inspector popover`)

* **Kích thước & Định vị:** `width: 480px; max-height: 520px; position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 101; background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 24px; box-shadow: 0 10px 25px rgba(0,0,0,0.15)`.
* **Cấu trúc nội dung:**
  * Header: `Citation · vaswani2017` + Nút `Close` (`position: absolute; right: 16px; top: 16px`).
  * Metadata Grid: 2 cột (Nhãn 30% x Giá trị 70%).
  * Hộp trích đoạn nguồn: `background: var(--bg); padding: 12px; border-radius: 6px; border: 1px solid var(--line); font-size: 13px; line-height: 1.5; margin: 16px 0`.
  * Từ khóa trùng khớp: `font-weight: 600; text-decoration: underline; color: var(--pri)`.
  * Footer: Nút `Jump to source` (Primary) và `Copy cite key` (Secondary).

---

## 7. BOARD 07: MODAL BIÊN DỊCH & XUẤT BẢN (`07 · Export and compile`)

* **Kích thước:** `width: 540px; position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); z-index: 101; background: var(--card); border-radius: 8px; padding: 24px`.
* **Phần tử bên trong:**
  1. Mục 1: `Compile IEEE Two-Column PDF` + Nút `Compile`.
     * Khung Log: `background: #0f1115; color: #a6accd; font-family: monospace; font-size: 12px; padding: 10px; border-radius: 4px; max-height: 120px; overflow-y: auto`.
  2. Mục 2: `Download Raw LaTeX Package (.zip)` (`main.tex`, `figures/`, `references.bib`) + Nút `Download`.
  3. Mục 3: `Copy formatted BibTeX` + Nút `Copy`.

---

## 8. BOARD 08: BẢNG LỆNH ĐIỀU HƯỚNG NHANH (`08 · Command palette - Ctrl+K`)

* **Kích thước:** `width: 580px; position: fixed; top: 20%; left: 50%; transform: translateX(-50%); z-index: 101; background: var(--card); border: 1px solid var(--line); border-radius: 8px; overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.2)`.
* **Thanh tìm kiếm:** `height: 48px; border-bottom: 1px solid var(--line); padding: 0 16px; font-size: 15px`.
* **Danh sách mục:** `max-height: 360px; overflow-y: auto; padding: 8px`.
* **Dòng lệnh (Command Item):** `height: 38px; display: flex; align-items: center; justify-content: space-between; padding: 0 12px; border-radius: 6px`. Khi hover/active: `background: var(--pri-light); color: var(--pri)`.

---

## 9. BOARD 09: CÀI ĐẶT DỰ ÁN & VÙNG NGUY HIỂM (`09 · Project settings`)

* **Bố cục Tab:** `Tab List (width: 180px, border-r: line)` + `Tab Panel (flex-1, p: 24px)`.
* **Mục Strict Offline Toggle:**
  * Switch: `width: 44px; height: 24px; border-radius: 12px; background: var(--line); position: relative`.
  * Trạng thái ON: `background: var(--pri)`.
* **Vùng nguy hiểm (Danger Zone):**
  * Khung viền đỏ: `border: 1px solid #fecaca; background: #fff5f5; border-radius: 6px; p: 16px; margin-top: 24px`.
  * Nút `Delete project`: `background: #dc2626; color: white`.
* **Modal xác nhận xoá:**
  * Bắt buộc có ô nhập: `Type project name to confirm`.
  * Nút Delete chỉ kích hoạt (`disabled = false`) khi nội dung nhập khớp đúng 100% tên dự án.

---

## 10. BOARD 10: TỔNG HỢP TRẠNG THÁI HỆ THỐNG (`10 · System states sheet`)

* **Toast thông báo (Reconnecting / Offline / Save Status):**
  * `position: fixed; bottom: 20px; right: 20px; z-index: 1000; padding: 10px 16px; border-radius: 6px; font-size: 13px; display: flex; align-items: center; gap: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1)`.
* **Banner lỗi biên dịch LaTeX (LaTeX Error Banner):**
  * `position: sticky; top: 0; z-index: 20; background: #fee2e2; border-bottom: 1px solid #ef4444; color: #991b1b; padding: 8px 16px; display: flex; align-items: center; justify-content: space-between`.
  * Nút `Go to line 42`: `background: #ef4444; color: white; padding: 2px 8px; border-radius: 4px; font-size: 12px`.
