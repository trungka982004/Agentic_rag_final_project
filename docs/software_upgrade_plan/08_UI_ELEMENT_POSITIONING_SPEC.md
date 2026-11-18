# ĐẶC TẢ ĐỊNH VỊ VÀ TỌA ĐỘ CHI TIẾT TỪNG ELEMENT (UI POSITIONING SPECIFICATION)

> **Hệ thống:** Scholar Intelligence System & SciStudio Academic IDE (v1 & v2)  
> **Mục đích:** Quy định chính xác vị trí không gian (`position`, `top`, `bottom`, `left`, `right`, `width`, `height`, `margin`, `padding`, `z-index`, `overflow`) của từng phần tử trên mọi màn hình, đảm bảo đội ngũ phát triển dựng giao diện chuẩn xác đến từng pixel, không xô lệch, không đè lấn.

---

## 0. BẢNG MA TRẬN PHÂN TẦNG HIỂN THỊ (GLOBAL Z-INDEX STACKING MATRIX)

Để ngăn chặn hoàn toàn lỗi các phần tử nổi đè lấn nhau, toàn bộ hệ thống tuân theo thang bậc `z-index` chuẩn hóa sau:

| Tầng (Layer) | Giá trị `z-index` | Các phần tử tương ứng |
| :--- | :---: | :--- |
| **Lớp nền cơ sở (Base)** | `z-0` | Nền canvas, mặt giấy soạn thảo, nền PDF viewer |
| **Nội dung tương tác (Content)** | `z-1` đến `z-5` | Khối văn bản, thẻ tin nhắn, nút bấm trong trang |
| **Bộ chia kích thước (Resizers)** | `z-10` | 2 thanh kéo chia cột `Zone 1 <-> Zone 2` và `Zone 2 <-> Zone 3` |
| **Thanh công cụ dính (Sticky Bars)** | `z-15` đến `z-20` | `TopBar` cố định, Thanh Ribbon định dạng editor, PDF control bar |
| **Lớp phủ tài liệu (Doc Overlays)** | `z-30` | `BoundingBoxHighlighter` (khung nhận diện trích dẫn trên trang PDF) |
| **Menu ngữ cảnh nổi (Popovers)** | `z-40` đến `z-50` | `SlashMenu` (tại con trỏ gõ `/`), `FloatingAIToolbar` (bôi đen chữ) |
| **Lớp phủ kéo thả (Drag Overlay)** | `z-60` | Khung mờ khi kéo thả file PDF vào hệ thống |
| **Cửa sổ bật lên (Modals/Dialogs)** | `z-100` | Backdrop mờ tối màn hình (`fixed inset-0`) |
| **Nội dung hộp thoại (Modal Box)** | `z-101` | Khung `ExportModal` căn chính giữa màn hình |
| **Gợi ý & Thông báo (Tooltips/Toast)** | `z-1000` | Tooltip giải nghĩa trích dẫn, Toast thông báo tự động lưu |

---

## 1. MÀN HÌNH XÁC THỰC (`/login`, `/register`)

```
+------------------------------------------+------------------------------------------+
|  CONTAINER TRÁI: BRAND SHOWCASE (50%)    |  CONTAINER PHẢI: FORM CARD (50%)         |
|                                          |                                          |
|  [Logo SciStudio]                        |         +----------------------+         |
|  [Khẩu hiệu Academic IDE]                |         | Box 1: Tiêu đề       |         |
|                                          |         | Box 2: Form Inputs   |         |
|  +------------------------------------+  |         | Box 3: Primary CTA   |         |
|  | Box Preview: Sơ đồ 3 Tầng Kính Mờ  |  |         | Box 4: Google OAuth  |         |
|  +------------------------------------+  |         +----------------------+         |
+------------------------------------------+------------------------------------------+
```

### 1.1. Khung tổng thể (Viewport Wrapper)
* **Vị trí:** `position: fixed; inset: 0; width: 100vw; height: 100vh; overflow: hidden;`
* **Layout:** `display: flex; flex-direction: row;` (Desktop) $\rightarrow$ `flex-direction: column; overflow-y: auto;` (Mobile $< 768\text{px}$).

### 1.2. Container Trái — Brand Showcase
* **Vị trí:** `position: relative; width: 50%; height: 100%;` (ẩn hoàn toàn trên màn hình $< 768\text{px}$).
* **Nền:** Gradient chéo 135° từ `#003fa3` đến `#0f172a`.
* **Phần tử bên trong:**
  * **Logo & Title Box:** `position: absolute; top: 48px; left: 48px; z-index: 2;`
  * **Interactive Preview Card:** `position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 85%; max-width: 520px; height: 380px; z-index: 2; border-radius: 16px; backdrop-filter: blur(12px); background: rgba(255, 255, 255, 0.08); border: 1px solid rgba(255, 255, 255, 0.15); box-shadow: 0 20px 50px rgba(0,0,0,0.3);`
  * **Background Particle Nodes:** `position: absolute; inset: 0; pointer-events: none; z-index: 1;`

### 1.3. Container Phải — Auth Form
* **Vị trí:** `position: relative; width: 50%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 24px;` (trên Mobile: `width: 100%; min-height: 100vh;`).
* **Form Card Box:**
  * `position: relative; width: 100%; max-width: 420px; background: #ffffff; border-radius: 16px; padding: 40px 36px; border: 1px solid var(--outline-variant); box-shadow: var(--shadow-2); z-index: 2;`
  * **Input Fields:** `height: 44px; width: 100%; padding: 0 14px; margin-bottom: 16px; border-radius: 8px; border: 1px solid var(--outline-variant); font-size: 14px;`
  * **Primary Submit Button:** `height: 44px; width: 100%; border-radius: 8px; background: var(--primary); color: #ffffff; font-weight: 600; margin-top: 8px;`
  * **Google OAuth Button:** `height: 44px; width: 100%; border-radius: 8px; background: #ffffff; border: 1px solid var(--outline-variant); margin-top: 12px; display: flex; align-items: center; justify-content: center; gap: 10px;`

---

## 2. MÀN HÌNH KHÔNG GIAN HỎI ĐÁP NGHIÊN CỨU (`/chat`) — VERSION 1

```
+------------------------------------------------------------------------------------+
| TOPBAR (h: 52px, fixed top: 0, left: 0, right: 0, z-index: 20)                     |
+--------------------+---------------------------------------------------------------+
| SIDEBAR            | CHATWINDOW (flex: 1, height: calc(100vh - 52px))               |
| (w: 260px, fixed   |                                                               |
|  top: 52px,        |  [VÙNG CUỘN TIN NHẮN (max-width: 820px, margin: 0 auto)]       |
|  bottom: 0,        |    - User Bubble (Căn phải)                                   |
|  left: 0,          |    - Agent Bubble (Căn trái)                                  |
|  z-index: 10)      |        * AgentThoughtBar (Stepper LangGraph)                  |
|                    |        * Markdown / KaTeX / Mermaid Content                   |
|                    |        * Citation Pills [1], [2]                              |
|                    +---------------------------------------------------------------+
|                    | SCIENTIFIC CONSOLE (Sticky bottom: 0, max-width: 820px)       |
|                    |  [Tier Chips: Auto | Local | Tavily | REPL]                   |
|                    |  [Textarea + Nút Đính kèm + Nút Gửi]                         |
+--------------------+---------------------------------------------------------------+
```

### 2.1. TopBar (Header toàn cục)
* **Vị trí:** `position: fixed; top: 0; left: 0; right: 0; height: 52px; z-index: 20;`
* **Đặc tính:** `background: rgba(255, 255, 255, 0.92); backdrop-filter: blur(8px); border-bottom: 1px solid var(--outline-variant); display: flex; align-items: center; justify-content: space-between; padding: 0 16px;`
* **Tọa độ các Box con:**
  * **Left Box (Sidebar Toggle & Title):** `display: flex; align-items: center; gap: 12px; min-width: 200px;`
  * **Center Box (Mode Switcher Pill):** `position: absolute; left: 50%; transform: translateX(-50%); height: 34px; background: var(--surface-container); border-radius: 9999px; padding: 3px; display: flex; gap: 2px;`
    * Nút Active: `background: #ffffff; box-shadow: var(--shadow-1); border-radius: 9999px; padding: 0 14px; font-weight: 600; font-size: 13px;`
  * **Right Box (Telemetry Indicator):** `display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--on-surface-variant);`

### 2.2. Sidebar (Ngăn lịch sử & Chuyên ngành)
* **Vị trí:** `position: fixed; top: 52px; bottom: 0; left: 0; width: 260px; z-index: 10;`
* **Đặc tính:** `background: var(--surface-container-low); border-right: 1px solid var(--outline-variant); display: flex; flex-direction: column; transition: transform 240ms cubic-bezier(0.4, 0, 0.2, 1);`
  * *Khi đóng (Collapsed):* `transform: translateX(-100%);`
* **Tọa độ các Box con:**
  * **Box 1 (New Chat CTA):** `padding: 14px 12px; height: 64px; flex-shrink: 0;` $\rightarrow$ Nút: `height: 38px; width: 100%; border-radius: 8px; background: var(--primary); color: #fff;`
  * **Box 2 (Domain Filter Pill):** `padding: 0 12px 10px 12px; height: 42px; flex-shrink: 0;` $\rightarrow$ Dropdown chọn 8 chuyên ngành.
  * **Box 3 (Session List Scroll Area):** `flex: 1; overflow-y: auto; padding: 4px 8px; display: flex; flex-direction: column; gap: 2px;`
    * Mỗi dòng Session Item: `height: 38px; border-radius: 6px; padding: 0 10px; display: flex; align-items: center; justify-content: space-between;`
    * Thanh chỉ báo Active: `position: absolute; left: 0; top: 6px; bottom: 6px; width: 3px; background: var(--primary); border-radius: 0 2px 2px 0;`
  * **Box 4 (User Footer):** `height: 56px; border-top: 1px solid var(--outline-variant); padding: 0 14px; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;`

### 2.3. ChatWindow (Khung hội thoại trung tâm)
* **Vị trí:** `margin-left: 260px; margin-top: 52px; height: calc(100vh - 52px); display: flex; flex-direction: column; position: relative; overflow: hidden;`
  * *(Nếu Sidebar đóng: `margin-left: 0;`)*
* **Vùng cuộn tin nhắn (`MessageContainer`):**
  * `flex: 1; overflow-y: auto; overflow-x: hidden; padding: 24px 20px 180px 20px;` (padding bottom `180px` để tin nhắn cuối không bị che bởi Console nổi).
  * **Max-width Wrapper:** `width: 100%; max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px;`

### 2.4. Định vị từng Message Bubble
* **User Message Bubble:**
  * `align-self: flex-end; max-width: 78%; min-width: 60px; background: var(--primary-fixed); color: var(--on-surface); border-radius: 16px 16px 4px 16px; padding: 12px 16px; font-size: 14.5px; box-shadow: var(--shadow-1);`
* **Agent Message Bubble:**
  * `align-self: flex-start; width: 100%; max-width: 820px; background: #ffffff; border: 1px solid var(--outline-variant); border-radius: 16px; padding: 20px 24px; box-shadow: var(--shadow-1); position: relative;`
  * **Box con 1: `AgentThoughtBar` (Accordion suy luận):**
    * `width: 100%; margin-bottom: 16px; border-radius: 8px; background: var(--surface-container-low); border: 1px solid var(--outline-variant); overflow: hidden;`
    * Thanh Stepper Header: `height: 36px; padding: 0 12px; display: flex; align-items: center; justify-content: space-between; cursor: pointer;`
    * Chi tiết Logs: `display: grid; transition: grid-template-rows 250ms ease;` (mở rộng `grid-template-rows: 1fr;` $\leftrightarrow$ đóng `0fr;`).
  * **Box con 2: Citation Pills (`[1]`, `[2]`):**
    * `display: inline-flex; align-items: center; justify-content: center; height: 20px; min-width: 24px; padding: 0 6px; border-radius: 4px; background: #e0e7ff; color: #3730a3; font-size: 11px; font-weight: 700; margin: 0 3px; cursor: pointer; vertical-align: baseline;`

### 2.5. ScientificConsole (Thanh điều khiển nhập liệu)
* **Vị trí:** `position: absolute; bottom: 16px; left: 50%; transform: translateX(-50%); width: calc(100% - 32px); max-width: 820px; z-index: 15;`
* **Đặc tính:** `background: #ffffff; border-radius: 16px; border: 1px solid var(--outline-variant); box-shadow: 0 8px 32px rgba(15, 23, 42, 0.12); padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; backdrop-filter: blur(10px);`
* **Box con 1 (Tier Selector Chips):** `display: flex; gap: 6px; align-items: center; height: 28px; overflow-x: auto;`
  * Chip Item: `height: 24px; padding: 0 10px; border-radius: 9999px; font-size: 11.5px; font-weight: 500; border: 1px solid var(--outline-variant); background: var(--surface-container-low); cursor: pointer;`
* **Box con 2 (Input Row):** `display: flex; align-items: flex-end; gap: 10px;`
  * Textarea: `flex: 1; min-height: 40px; max-height: 140px; border: none; outline: none; resize: none; font-size: 14.5px; line-height: 1.5; padding: 8px 0;`
  * Action Buttons (Attach + Send): `display: flex; gap: 6px; align-items: center; flex-shrink: 0;`
    * Nút Gửi: `width: 36px; height: 36px; border-radius: 10px; background: var(--primary); color: #fff; display: flex; align-items: center; justify-content: center;`

### 2.6. Khung kéo thả tài liệu toàn màn hình (`DragDropOverlay`)
* **Vị trí:** `position: absolute; inset: 12px; z-index: 60; pointer-events: none;`
* **Đặc tính:** `border: 2px dashed var(--primary); border-radius: 16px; background: rgba(255, 255, 255, 0.88); backdrop-filter: blur(8px); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;`

---

## 3. MÀN HÌNH SCISTUDIO ACADEMIC IDE (`/studio`) — VERSION 2 (3-ZONE SPLIT SCREEN)

```
+-----------------------------------------------------------------------------------------------------------------+
| STUDIO TOPBAR (h: 48px, fixed top: 0, left: 0, right: 0, z-index: 20)                                           |
+----------------------+---+----------------------------------------------+---+-------------------------------+
| ZONE 1: OUTLINE      | R | ZONE 2: WYSIWYG CANVAS                       | R | ZONE 3: PDF VERIFIER          |
| (w: 240px [200-340]) | E | (flex: 1, min-w: 320px)                      | E | (w: 38% [25%-55%])            |
|                      | S |                                              | S |                               |
| [Project Title]      | I | [Sticky Ribbon: Format Tools (h: 44px, z:15)]| I | [Tab Header: PDF | Chat | TeX]|
| [Auto-Save Badge]    | Z |                                              | Z | [PDF Control Toolbar]         |
| [Section Tree]       | E | [FloatingAIToolbar (fixed, z: 50)]           | E |                               |
| [Word Target Bar]    | R |   * Bôi đen chữ: Polish | Ground | Expand    | R | [SplitPDFViewer Canvas]       |
| [BibTeX Mini-Vault]  |   |                                              |   |   * BoundingBoxHighlighter    |
|                      | 1 | [SlashMenu (absolute, z: 40, tại gõ '/')]    | 2 |     (absolute, z: 30)         |
| [Biên dịch & Export] |   | [Paper Sheet: max-w: 760px, Source Serif 4]  |   |     (left%, top%, w%, h%)     |
+----------------------+---+----------------------------------------------+---+-------------------------------+
```

### 3.1. Studio TopBar
* **Vị trí:** `position: fixed; top: 0; left: 0; right: 0; height: 48px; z-index: 20;`
* **Đặc tính:** `background: #0f172a; border-bottom: 1px solid #1e293b; color: #ffffff; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; flex-shrink: 0;`
* **Phần tử bên trong:**
  * Left: Logo `SciStudio v2.0 IDE` + Đường phân cách `1px` + Tên đề tài (`max-width: 320px; text-overflow: ellipsis;`).
  * Right: Nút chuyển sang "Chat View" + Nút Primary "Export Paper" (`height: 32px; padding: 0 14px; border-radius: 6px; background: #9333ea; font-weight: 500; font-size: 12.5px;`).

### 3.2. Khung làm việc 3-Zone (Main Workspace Area)
* **Vị trí:** `margin-top: 48px; height: calc(100vh - 48px); width: 100vw; display: flex; flex-direction: row; overflow: hidden; position: relative;`

---

### 3.3. ĐẶC TẢ CHI TIẾT TỪNG ZONE

#### 🔹 Zone 1: Project Outline & Reference Manager (`ProjectSidebar`)
* **Vị trí:** `position: relative; height: 100%; width: var(--zone1-width, 240px); min-width: 200px; max-width: 340px; flex-shrink: 0;`
* **Đặc tính:** `background: var(--surface-container-low); border-right: 1px solid var(--outline-variant); display: flex; flex-direction: column; overflow: hidden;`
* **Tọa độ các Box con:**
  * **Box 1 (Header & Auto-Save Indicator):** `height: 48px; padding: 0 14px; border-bottom: 1px solid var(--outline-variant); display: flex; align-items: center; justify-content: space-between;`
    * Auto-Save Badge: `display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--success); font-weight: 600;`
  * **Box 2 (Section Tree Navigator):** `flex: 1; overflow-y: auto; padding: 10px 8px; display: flex; flex-direction: column; gap: 4px;`
    * Mục chương (Section Item): `height: 34px; border-radius: 6px; padding: 0 10px; display: flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer;`
    * Nút Grip kéo thả: `width: 14px; height: 14px; color: var(--outline); cursor: grab;`
  * **Box 3 (Word Count Progress Box):** `height: 52px; border-top: 1px solid var(--outline-variant); padding: 8px 14px; display: flex; flex-direction: column; justify-content: center; gap: 4px; flex-shrink: 0;`
    * Thanh Progress Bar: `width: 100%; height: 5px; background: var(--surface-container-highest); border-radius: 9999px; overflow: hidden;`
    * Vạch tiến độ bên trong: `height: 100%; background: var(--primary); transition: width 300ms ease;`
  * **Box 4 (BibTeX Mini-Vault):** `height: 120px; border-top: 1px solid var(--outline-variant); padding: 8px 12px; overflow-y: auto; font-family: monospace; font-size: 11px; flex-shrink: 0;`
  * **Box 5 (Export Action Button):** `height: 48px; padding: 8px 12px; border-top: 1px solid var(--outline-variant); flex-shrink: 0;` $\rightarrow$ Nút: `width: 100%; height: 100%; border-radius: 6px; background: #7e22ce; color: #fff; font-size: 12px; font-weight: 600;`

#### 🔹 Thanh kéo Resizer 1 (Giữa Zone 1 và Zone 2)
* **Vị trí:** `position: relative; width: 4px; height: 100%; cursor: col-resize; z-index: 10; flex-shrink: 0;`
* **Vùng tương tác (Hitbox):** `margin: 0 -2px; width: 8px;` (đảm bảo rê chuột vào dễ dàng).
* **Đặc tính:** `background: var(--outline-variant); transition: background 150ms ease;`
  * *Khi kéo hoặc hover:* `background: var(--primary-container); width: 5px;`

---

#### 🔹 Zone 2: WYSIWYG Academic Canvas (`AcademicEditor`)
* **Vị trí:** `position: relative; height: 100%; flex: 1; min-width: 340px; display: flex; flex-direction: column; overflow: hidden; background: var(--surface-container-low);`

* **Box 1: Top Formatting Ribbon (Thanh công cụ định dạng dính):**
  * `position: sticky; top: 0; left: 0; right: 0; height: 44px; background: #ffffff; border-bottom: 1px solid var(--outline-variant); z-index: 15; display: flex; align-items: center; padding: 0 16px; gap: 8px; overflow-x: auto; flex-shrink: 0;`
  * Cụm nút: Heading 1/2/3, Bold, Italic, Code, Math Formula, Table, Bullet, Numbered list.
  * Mỗi nút: `width: 28px; height: 28px; border-radius: 4px; display: flex; align-items: center; justify-content: center; cursor: pointer; color: var(--on-surface-variant);`

* **Box 2: Paper Sheet Scroll Viewport (Vùng cuộn trang giấy):**
  * `flex: 1; overflow-y: auto; overflow-x: hidden; padding: 32px 24px 96px 24px; display: flex; justify-content: center;`
  * **Trang giấy soạn thảo thật (`.tiptap` / `.paper-canvas`):**
    * `width: 100%; max-width: 760px; min-height: 980px; background: #ffffff; border-radius: 4px; box-shadow: 0 2px 12px rgba(15, 23, 42, 0.08); border: 1px solid var(--outline-variant); padding: 56px 64px; outline: none; font-family: var(--font-serif); font-size: 16px; line-height: 1.75; color: #1e293b;`

* **Box 3: `SlashMenu` (Menu lệnh xuất hiện khi gõ `/`):**
  * **Vị trí:** `position: absolute; z-index: 40; width: 260px; max-height: 280px; border-radius: 12px; background: #ffffff; border: 1px solid var(--outline-variant); box-shadow: var(--shadow-3); overflow-y: auto; padding: 6px;`
  * **Tọa độ xuất hiện:** `top: [caret.top + 24]px; left: [caret.left]px;` (nếu chạm đáy màn hình thì tự động bật lên trên: `top: [caret.top - menuHeight]px`).
  * Mỗi mục lệnh: `height: 36px; border-radius: 6px; padding: 0 10px; display: flex; align-items: center; gap: 10px; font-size: 13px; font-family: var(--font-body); cursor: pointer;`

* **Box 4: `FloatingAIToolbar` (Thanh AI xuất hiện khi bôi đen chữ):**
  * **Vị trí:** `position: fixed; z-index: 50; height: 42px; border-radius: 9999px; background: rgba(15, 23, 42, 0.95); backdrop-filter: blur(10px); border: 1px solid rgba(168, 85, 247, 0.4); box-shadow: 0 12px 30px rgba(0,0,0,0.3); padding: 0 10px; display: flex; align-items: center; gap: 4px; pointer-events: auto;`
  * **Tọa độ xuất hiện:** `top: max(10, [selectionRect.top - 48])px; left: max(10, [selectionRect.left])px;`
  * Các nút bên trong:
    1. Label: `AI Copilot` (icon lấp lánh tím, border phải ngăn cách).
    2. Nút `Polish Tone`: `padding: 0 10px; height: 28px; border-radius: 9999px; font-size: 12px; color: #e2e8f0;`
    3. Nút `Ground Evidence`: `padding: 0 10px; height: 28px; border-radius: 9999px; font-size: 12px; color: #e2e8f0;`
    4. Nút `Method Expansion`: `padding: 0 10px; height: 28px; border-radius: 9999px; font-size: 12px; color: #e2e8f0;`

---

#### 🔹 Thanh kéo Resizer 2 (Giữa Zone 2 và Zone 3)
* **Vị trí:** `position: relative; width: 4px; height: 100%; cursor: col-resize; z-index: 10; flex-shrink: 0;`
* **Đặc tính:** `background: var(--outline-variant); transition: background 150ms ease;`

---

#### 🔹 Zone 3: Grounded PDF Verifier & Copilot (`Zone3Pane`)
* **Vị trí:** `position: relative; height: 100%; width: var(--zone3-width, 38%); min-width: 280px; max-width: 55%; flex-shrink: 0; display: flex; flex-direction: column; overflow: hidden; background: #ffffff; border-left: 1px solid var(--outline-variant);`

* **Box 1: Zone 3 Tab Header:**
  * `height: 40px; background: var(--surface-container-low); border-bottom: 1px solid var(--outline-variant); display: flex; align-items: center; justify-content: space-between; padding: 0 12px; flex-shrink: 0;`
  * 3 Tabs: `[PDF Verifier]` | `[AI Chat Copilot]` | `[LaTeX Live Preview]`.
  * Nút đóng Zone 3: `width: 24px; height: 24px; border-radius: 4px; display: flex; align-items: center; justify-content: center; cursor: pointer;`

* **Box 2: PDF Control Bar:**
  * `height: 42px; background: #ffffff; border-bottom: 1px solid var(--outline-variant); display: flex; align-items: center; justify-content: space-between; padding: 0 14px; font-size: 12px; flex-shrink: 0;`
  * Bộ điều khiển: Dropdown chọn bài báo PDF + Cụm Zoom (`[-] 100% [+]`) + Bộ nhảy trang (`Trang 4 / 12`).

* **Box 3: PDF Document Viewport Canvas (`SplitPDFViewer`):**
  * `flex: 1; overflow-y: auto; overflow-x: auto; background: #525659; padding: 20px; display: flex; flex-direction: column; align-items: center; gap: 16px;`
  * **Trang PDF Render (`.react-pdf__Page`):**
    * `position: relative; box-shadow: 0 4px 16px rgba(0,0,0,0.3); background: #ffffff;`

* **Box 4: `BoundingBoxHighlighter` (Lớp vẽ đè định vị trích dẫn "Click-to-Verify"):**
  * **Vị trí:** `position: absolute; z-index: 30; pointer-events: none; border-radius: 3px;`
  * **Công thức tọa độ phần trăm từ chuẩn hóa `bbox: [x0, y0, x1, y1]`:**
    * `left: ${(x0 * 100).toFixed(2)}%;`
    * `top: ${(y0 * 100).toFixed(2)}%;`
    * `width: ${((x1 - x0) * 100).toFixed(2)}%;`
    * `height: ${((y1 - y0) * 100).toFixed(2)}%;`
  * **Giao diện khung:** `border: 2px solid #f59e0b; background: rgba(245, 158, 11, 0.22); box-shadow: 0 0 15px rgba(245, 158, 11, 0.65);`
  * **Thẻ nhãn nổi phía trên Bounding Box (`CitationBadge`):**
    * `position: absolute; top: -24px; left: 0; height: 20px; border-radius: 4px; background: #d97706; color: #ffffff; font-size: 10px; font-weight: 700; padding: 0 6px; display: flex; align-items: center; white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,0.2);`

---

## 4. MÀN HÌNH MODAL BIÊN DỊCH VÀ XUẤT BẢN (`ExportModal`)

```
+-------------------------------------------------------------------------+
| BACKDROP OVERLAY (fixed inset: 0, z-index: 100, blur: 4px)              |
|                                                                         |
|      +-----------------------------------------------------------+      |
|      | MODAL DIALOG CONTAINER (width: 780px, fixed center, z: 101)|     |
|      |                                                           |      |
|      | [Header: Xuất bản bài báo khoa học         (x: Đóng)]     |      |
|      |                                                           |      |
|      | [Box 1: Grid 4 Thẻ Template: Springer | Elsevier | IEEE]  |      |
|      |                                                           |      |
|      | [Box 2: Terminal Console Biên dịch (bg: #0f172a, h:140px)]|      |
|      |                                                           |      |
|      | [Footer: Nút Tải .PDF | Nút Tải Overleaf.zip | Nút Hủy]   |      |
|      +-----------------------------------------------------------+      |
+-------------------------------------------------------------------------+
```

### 4.1. Backdrop Overlay
* **Vị trí:** `position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 100;`
* **Đặc tính:** `background: rgba(15, 23, 42, 0.6); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 20px;`

### 4.2. Modal Dialog Container
* **Vị trí:** `position: relative; width: 100%; max-width: 780px; max-height: 88vh; z-index: 101; background: #ffffff; border-radius: 16px; border: 1px solid var(--outline-variant); box-shadow: 0 24px 64px rgba(0,0,0,0.25); display: flex; flex-direction: column; overflow: hidden;`
* **Các Box con bên trong:**
  * **Header:** `height: 56px; border-bottom: 1px solid var(--outline-variant); padding: 0 20px; display: flex; align-items: center; justify-content: space-between; flex-shrink: 0;`
  * **Body (Scrollable Area):** `flex: 1; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 16px;`
    * **Box 1 (Template Grid):** `display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;`
      * Mỗi Card Template: `height: 84px; border-radius: 10px; border: 1.5px solid var(--outline-variant); padding: 12px 14px; cursor: pointer;`
      * Thẻ đang chọn (Active): `border-color: var(--primary); background: var(--primary-fixed);`
    * **Box 2 (Compiler Terminal):** `height: 140px; background: #0f172a; border-radius: 8px; padding: 12px; font-family: var(--font-code); font-size: 12px; color: #a5f3fc; overflow-y: auto;`
  * **Footer Action Bar:** `height: 64px; border-top: 1px solid var(--outline-variant); padding: 0 20px; display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-shrink: 0; background: var(--surface-container-low);`
    * Nút Tải `Overleaf Package (.zip)`: `height: 38px; padding: 0 16px; border-radius: 8px; border: 1px solid var(--outline-variant); background: #ffffff; font-weight: 500; font-size: 13px;`
    * Nút Tải `Manuscript (.pdf)`: `height: 38px; padding: 0 18px; border-radius: 8px; background: var(--primary); color: #ffffff; font-weight: 600; font-size: 13px;`

---

## 5. MÀN HÌNH QUẢN TRỊ VÀ CÀI ĐẶT (`/settings/*`)

```
+------------------------------------------------------------------------------------+
| TOPBAR (h: 52px, fixed top: 0, left: 0, right: 0)                                  |
+--------------------+---------------------------------------------------------------+
| SETTINGS NAV PANEL | SETTINGS CONTENT CONTAINER                                    |
| (w: 220px, sticky  | (flex: 1, padding: 32px 40px, max-width: 860px)               |
|  top: 52px)        |                                                               |
|                    |  [Màn hình con /settings/academic:                            |
|  - Profile         |     * Slider Trọng số Dense RRF (0.7)                         |
|  - Library (618)   |     * Slider Trọng số Sparse BM25 (0.3)                       |
|  - Citations       |     * Slider Ngưỡng Relevance Grader (τ = 0.25)               |
|  - Academic (RAG)  |     * Slider Retry Loop Self-Correction (r ≤ 2)               |
|  - Snippets        |     * Ollama GPU Offload Layers (8)]                          |
|  - Config (Keys)   |                                                               |
|  - Support         |  [Màn hình con /settings/library:                             |
|                    |     * Dropzone kéo thả PDF mới (border: 2px dashed)           |
|                    |     * Nút Rebuild BM25 Cache (Hiển thị thời gian 0.84s)]      |
+--------------------+---------------------------------------------------------------+
```

### 5.1. Bố cục tổng thể (Two-Column Layout)
* **Khung chứa chính:** `margin-top: 52px; min-height: calc(100vh - 52px); display: flex; flex-direction: row; justify-content: center; background: var(--surface);`
* **Cột điều hướng con (Sub-nav Sidebar):**
  * `width: 220px; position: sticky; top: 52px; height: calc(100vh - 52px); border-right: 1px solid var(--outline-variant); padding: 20px 12px; display: flex; flex-direction: column; gap: 4px; flex-shrink: 0;`
  * Mục Tab Active: `background: var(--surface-container); color: var(--primary); font-weight: 600; border-radius: 6px;`
* **Vùng nội dung cài đặt (Content Area):**
  * `flex: 1; max-width: 860px; padding: 32px 40px 64px 40px; display: flex; flex-direction: column; gap: 24px;`
  * **Card Nhóm Cài đặt:** `background: #ffffff; border-radius: 12px; border: 1px solid var(--outline-variant); padding: 24px; box-shadow: var(--shadow-1);`
  * **Vùng Slider tham số RAG:**
    * Slider Row: `display: flex; align-items: center; justify-content: space-between; height: 44px; margin-bottom: 12px;`
    * Slider Input: `width: 240px; height: 6px; border-radius: 3px; accent-color: var(--primary); cursor: pointer;`
    * Badge hiển thị giá trị thực: `width: 52px; height: 28px; border-radius: 6px; background: var(--surface-container); font-family: monospace; font-size: 13px; font-weight: 700; display: flex; align-items: center; justify-content: center;`

---

## 6. DANH MỤC KIỂM TRA ĐỊNH VỊ (POSITIONING ACCEPTANCE CHECKLIST)

1. [x] **Không bị che lấp thanh nhập:** Vùng tin nhắn ChatWindow luôn có `padding-bottom: 180px` để Console nổi không bao giờ che khuất câu trả lời của AI.
2. [x] **Phân tách z-index chuẩn:** `BoundingBoxHighlighter` (`z-30`) không bao giờ nổi cao hơn `SlashMenu` (`z-40`), `FloatingAIToolbar` (`z-50`), hoặc `TopBar` (`z-20`).
3. [x] **Trang giấy chuẩn in ấn:** Tờ giấy WYSIWYG có bề rộng chuẩn khoa học `max-width: 760px` căn giữa (`margin: 0 auto`), tạo độ tập trung tối đa cho tác giả.
4. [x] **Thanh kéo Resizer nhạy bén:** Hitbox mở rộng `8px` (`margin: 0 -2px`), ngăn chặn tình trạng người dùng click trượt khi cần thay đổi kích cỡ Zone.
5. [x] **Bounding Box chính xác 100%:** Tọa độ phần trăm tính toán trực tiếp từ `[x0, y0, x1, y1]` khớp tuyệt đối với tọa độ văn bản gốc của PDF trong mọi mức zoom.

