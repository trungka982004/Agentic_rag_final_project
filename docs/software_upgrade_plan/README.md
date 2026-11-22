# ACADEMIC STUDIO: BỘ TÀI LIỆU KẾ HOẠCH NÂNG CẤP TOÀN DIỆN PHẦN MỀM
## Tái thiết kế Hệ thống từ "Chatbot Tra cứu" thành "Academic IDE & Research Studio"

---

### MỤC LỤC TÀI LIỆU KỸ THUẬT

Bộ tài liệu này định nghĩa chi tiết toàn bộ kiến trúc phần mềm, cơ sở dữ liệu, backend, frontend, giao thức truyền thông và lộ trình triển khai để nâng cấp hệ thống Agentic RAG thành nền tảng nghiên cứu và soạn thảo khoa học khép kín:

| STT | Tài liệu chi tiết | Nội dung trọng tâm |
| :---: | :--- | :--- |
| **00** | [**00_OVERVIEW_AND_VISION.md**](./00_OVERVIEW_AND_VISION.md) | **Tầm nhìn sản phẩm & Kiến trúc tổng thể:** Chuyển đổi mô hình từ Chatbot sang Academic Studio 3-Zone (Zone 1: Quản lý dự án & Thư viện tri thức; Zone 2: Soạn thảo Canvas WYSIWYG; Zone 3: Kiểm chứng PDF & Bôi vàng trích dẫn). |
| **01** | [**01_DATABASE_ARCHITECTURE.md**](./01_DATABASE_ARCHITECTURE.md) | **Thiết kế Cơ sở Dữ liệu Mới:** Sơ đồ ERD, DDL SQL chuẩn cho PostgreSQL (`projects`, `paper_sections`, `project_references`, `document_spans`, `inline_citations`) và chiến lược migrate dữ liệu. |
| **02** | [**02_BACKEND_AND_RETRIEVAL.md**](./02_BACKEND_AND_RETRIEVAL.md) | **Tái thiết kế Backend & Retrieval Engine:** Khắc phục triệt để lỗi SQLite BM25 bằng Disk-based Pickle Caching; module trích xuất tọa độ Bounding Box PDF; các State Node học thuật mới của LangGraph; Engine biên dịch LaTeX nội bộ. |
| **03** | [**03_FRONTEND_AND_UX.md**](./03_FRONTEND_AND_UX.md) | **Thiết kế Giao diện & Trải nghiệm Người dùng:** Cấu trúc Component 3-Zone trên Next.js 14; tích hợp trình soạn thảo Novel.sh/Tiptap với Slash commands (`/math`, `/cite`, `/table`); bộ đọc PDF song song `react-pdf` với lớp phủ Bounding Box. |
| **04** | [**04_API_AND_WEBSOCKET_SPECS.md**](./04_API_AND_WEBSOCKET_SPECS.md) | **Đặc tả Giao diện Lập trình (API & WebSocket):** Chi tiết các RESTful Endpoints quản lý dự án, tài liệu, trích dẫn; cấu trúc Payload WebSocket Streaming cho tương tác Copilot thời gian thực. |
| **05** | [**05_IMPLEMENTATION_ROADMAP.md**](./05_IMPLEMENTATION_ROADMAP.md) | **Lộ trình Triển khai Kỹ thuật:** Phân bổ công việc chi tiết qua 5 Sprints (từ xử lý Core Engine/DB, tích hợp Canvas Editor, hoàn thiện Split-PDF Verifier, đến đóng gói Docker 1-Click). |
| **06** | [**06_FUNCTIONAL_REQUIREMENTS_V1_V2.md**](./06_FUNCTIONAL_REQUIREMENTS_V1_V2.md) | **Đặc tả Yêu cầu Chức năng Toàn diện (FRS V1.0 & V2.0):** Đặc tả chuẩn IEEE 830 / ISO 29148 bao quát 16 nhóm chức năng từ Interactive Chatbot (V1) đến Academic Studio IDE (V2), kèm Ma trận Tiến hóa và Ma trận Truy xuất Nguồn gốc (RTM). |
| **07** | [**07_UI_DESIGN_MASTER_PLAN.md**](./07_UI_DESIGN_MASTER_PLAN.md) | **Kế hoạch Thiết kế UI/UX Toàn diện (10 Màn hình Chuẩn):** Kiến trúc 10 boards chuẩn hóa theo `SciStudio – Wireframes & Mockups (1).html` (Xác thực, Hub, Library, Chat RAG có Python REPL/Mermaid, Studio 3 cột, Citation Inspector, Export IEEE PDF, Command Palette Ctrl+K, Project Settings với Strict Offline/Danger Zone, System States Sheet). |
| **08** | [**08_UI_ELEMENT_POSITIONING_SPEC.md**](./08_UI_ELEMENT_POSITIONING_SPEC.md) | **Đặc tả Định vị & Tọa độ Element Chi tiết:** Quy định chính xác pixel, grid, flex, z-index, Bounding Box highlight và thông số không gian cho 10 màn hình chuẩn. |
| **LOG** | [**PHASE_EXECUTION_AND_AUDIT_LOG.md**](./PHASE_EXECUTION_AND_AUDIT_LOG.md) | **Sổ tay Thi công & Rà soát Commit (Audit Tracker):** Quản lý chi tiết từng bước, checklist kiểm thử và 22 Commit chuẩn hóa qua 5 Feature Branches phục vụ nghiệm thu liên tục. |

---

### HƯỚNG DẪN ĐỌC TÀI LIỆU
* **Dành cho Tech Lead / Backend Engineer:** Bắt đầu từ [01_DATABASE_ARCHITECTURE.md](./01_DATABASE_ARCHITECTURE.md) và [02_BACKEND_AND_RETRIEVAL.md](./02_BACKEND_AND_RETRIEVAL.md).
* **Dành cho Frontend / UI Designer:** Tập trung vào [03_FRONTEND_AND_UX.md](./03_FRONTEND_AND_UX.md), [07_UI_DESIGN_MASTER_PLAN.md](./07_UI_DESIGN_MASTER_PLAN.md), [08_UI_ELEMENT_POSITIONING_SPEC.md](./08_UI_ELEMENT_POSITIONING_SPEC.md) và file mockup tương tác trực quan `SciStudio – Wireframes & Mockups (1).html`.
* **Dành cho Quản lý dự án (PM / Scrum Master):** Theo dõi tiến độ tại [05_IMPLEMENTATION_ROADMAP.md](./05_IMPLEMENTATION_ROADMAP.md).

