# ĐẶC TẢ KIẾN TRÚC AI SERVICES & TỐI ƯU HẠ TẦNG (v2.0)
## Hợp nhất Hệ sinh thái AI Đa phân hệ, Điều phối Agentic & Tối ưu Vận hành Cục bộ

---

## 1. BỐI CẢNH, MỤC TIÊU & PHÂN BIỆT "CHATBOT VS AI AGENT"

### 1.1. Mục tiêu nâng cấp
Chuyển dịch hệ thống từ mô hình **Chatbot hỏi–đáp tuyến tính** sang **Hệ sinh thái AI Agent đồng hành xuyên suốt vòng đời nghiên cứu**: từ nạp tài liệu $\rightarrow$ khảo sát & tìm khoảng trống $\rightarrow$ phân tích số liệu thực nghiệm $\rightarrow$ soạn thảo có kiểm chứng $\rightarrow$ phản biện & xuất bản.

### 1.2. Tại sao hệ thống không chỉ là Chatbot? (AI thông thường vs AI Agent)
| Khía cạnh | AI thông thường (Chatbot) | AI Agent trong SciStudio v2.0 |
| :--- | :--- | :--- |
| **Cách tương tác** | Hỏi 1 câu $\rightarrow$ Trả lời 1 đoạn text. | Lập kế hoạch nhiều bước, gọi công cụ, tự kiểm chứng và dừng xin duyệt (*Human-in-the-Loop*). |
| **Đọc hiểu tài liệu** | Tóm tắt 1 đoạn/1 file theo prompt. | Tự phân loại chuyên ngành, trích xuất cấu trúc, lập ma trận đa bài báo và chỉ ra khoảng trống nghiên cứu. |
| **Số liệu & Tính toán** | Dễ bịa số liệu hoặc suy đoán. | Gọi Isolated Python Sandbox tính thống kê thật (`mean, std, p-value`) rồi mới viết nhận xét. |
| **Kiểm chứng & Sửa bài** | Trả lời xong là hết. | Tự chạy ngầm đối chiếu từng câu với trang PDF gốc (`✓ / ! / ✕`), phát hiện lệch số liệu toàn bài & đề xuất bản vá (*Diff + Rollback*). |

### 1.3. 3 Nguyên tắc thiết kế cốt lõi
1. **Đặt đúng phân hệ (Right Service, Right Workspace):** Phân bổ AI vào 3 phân hệ sẵn có (`/settings/library`, `/chat`, `/studio`), không nhồi nhét làm quá tải màn hình viết bài.
2. **Thân thiện với người ngoài ngành IT:** Toàn bộ giao diện hiển thị dùng ngôn ngữ nghiên cứu tự nhiên (*Thẻ tóm tắt, Khoảng trống nghiên cứu, Đã xác thực, Đồng ý sửa / Giữ nguyên*). Mã kỹ thuật (`LaTeX`, `BibTeX`, tọa độ trang PDF, log biên dịch) chạy ngầm ở tầng dưới.
3. **Hybrid Dual-Engine (Qwen Local + Gemini Cloud) & Tối ưu tài nguyên:** Kết hợp song song mô hình cục bộ (`Qwen2.5-7B`, `bge-m3`, `bge-reranker-v2-m3`) cho dữ liệu mật/tác vụ lặp nhiều với **Gemini Flash / Gemini Pro** (qua Google AI Studio) cho tác vụ đọc ngữ cảnh lớn và phản biện sâu, kèm nút chuyển **Chế độ Bảo mật Nội bộ (`Strict Offline Mode`)** chỉ bằng 1 click.

---

## 2. KIẾN TRÚC TỔNG THỂ & PHÂN BỔ AI SERVICES

### 2.1. Sơ đồ kiến trúc 3 phân hệ + Orchestrator + Lõi dùng chung

```mermaid
flowchart TB
    subgraph UI["Tầng Giao Diện (Phi-IT, 3 Phân Hệ)"]
        LIB["1. /settings/library\n(Smart Ingestion AI)"]
        CHAT["2. /chat\n(Literature & Gap AI + Data-to-Paper AI)"]
        STUDIO["3. /studio\n(Inline Co-author + Verifier 2 tầng + Reviewer & Consistency)"]
    end

    subgraph ORCH["Tầng Điều Phối & Hàng Đợi (Orchestrator + Async Queue)"]
        PLAN["Workflow Orchestrator\n(Lưu WorkflowRun & điểm dừng Human Approval)"]
        QUEUE["Priority Job Queue\n(Ưu tiên tương tác Studio > Tác vụ nền)"]
    end

    subgraph CORE["Lõi Tri Thức, Dual-Engine & Trạng Thái Dùng Chung"]
        RAG["Hybrid RAG Core\n(8-Domain bge-m3 + BM25 + bge-reranker-v2-m3)"]
        LLM["Hybrid Dual-Engine Router\n(Qwen2.5-7B Local <-> Gemini Flash/Pro Cloud)"]
        DB["PostgreSQL\n(Projects, Sections, SectionVersion, DocumentSpans, WorkflowRun)"]
        PY["Isolated Python & Tectonic Sandbox"]
    end

    LIB --> QUEUE
    CHAT <--> PLAN
    PLAN <--> QUEUE
    STUDIO <--> QUEUE

    QUEUE <--> RAG
    QUEUE <--> LLM
    QUEUE <--> DB
    QUEUE <--> PY
    CHAT -->|"Human Approval: Chuyển Dàn ý / Bảng"| STUDIO
```

### 2.2. Bảng phân bổ vai trò

| Thành phần | Vị trí | Kích hoạt | Đầu ra chính |
| :--- | :--- | :--- | :--- |
| **1. Smart Ingestion AI** | `/settings/library` | Tự động qua Worker khi upload PDF | Nhãn chuyên ngành (1/8), Thẻ tóm tắt (Paper Card), thông tin trích dẫn & tọa độ câu gốc (`document_spans`). |
| **2. Literature & Gap AI** | `/chat` | Chủ động khi chọn tập PDF / hỏi tổng quan | Bảng so sánh đa bài báo (*Literature Matrix*), Khoảng trống nghiên cứu (*Research Gaps*) & Dàn ý (*Blueprint*). |
| **3. Data-to-Paper AI** | `/chat` | Chủ động khi đính kèm file `.csv` / `.xlsx` | Kết quả thống kê thật (`mean, std, p-value`), biểu đồ, bảng & đoạn phân tích không bịa số. |
| **4. Proactive Verifier AI** | `/studio` | Tự động chạy ngầm 2 tầng sau `Auto-save` (2s) | Badge trạng thái từng câu (`✓ Đã xác thực`, `! Cần nguồn`, `⚠ Hỗ trợ yếu`, `✕ Mâu thuẫn`) + Click mở trang PDF bôi vàng. |
| **5. Inline Co-author, Reviewer & Consistency AI** | `/studio` | Chủ động (bôi đen văn bản / bấm `Kiểm tra toàn bài`) | Chuốt văn phong, chấm điểm 3 Reviewer, bắt lệch số liệu/ký hiệu toàn bài, đề xuất *Inline Diff* kèm *Version Rollback*. |
| **6. Workflow Orchestrator (Mức nhẹ)** | Liên thông `/chat` $\rightarrow$ `/studio` | Khi user nhập 1 mục tiêu nghiên cứu tổng quát | Điều phối chuỗi 2–3 bước (*Truy xuất $\rightarrow$ So sánh $\rightarrow$ Lập dàn ý*), dừng xin duyệt trước khi đẩy sang `/studio`. |

---

## 3. ĐẶC TẢ CHI TIẾT CÁC AI SERVICES & CƠ CHẾ AN TOÀN

### 3.1. Smart Ingestion AI (`/settings/library`)
* **Đầu vào:** File `.pdf` (chấp nhận cả `.PDF` viết hoa, kiểm tra mở được bằng PyMuPDF trước khi nhận).
* **Xử lý:** Chạy trong Worker riêng; tự phân 8 chuyên ngành (cho phép user đổi lại bằng 1 click nếu là bài liên ngành); trích xuất `document_spans` và tạo **Paper Card JSON** (*Mục tiêu, Phương pháp, Dữ liệu, Hạn chế*) + **BibTeX** ẩn dưới nền.

### 3.2. Literature & Gap AI (`/chat`)
* **Xử lý:** Đọc từ **Paper Card JSON** (thay vì nhồi raw PDF text) để lập *Literature Matrix*, đối chiếu cột *Hạn chế* để tìm *Research Gaps* và sinh *Blueprint* các section.
* **Human-in-the-Loop:** Hiển thị bản xem trước ở `/chat`. User bấm **`Chuyển Dàn ý & Bảng sang Soạn thảo`** và chọn Project/Section đích trước khi ghi vào `/studio`.

### 3.3. Data-to-Paper AI (`/chat`)
* **Xử lý:** File `.csv/.xlsx` được tính toán trong **Isolated Python Sandbox**. LLM chỉ nhận con số đã tính để viết đoạn diễn giải (0% bịa số liệu).
* **Liên thông:** Lưu gói số liệu chuẩn hóa vào DB để `Consistency AI` dùng đối chiếu với phần *Tóm tắt / Kết luận* bên `/studio`.

### 3.4. Proactive Verifier AI (`/studio` — Cơ chế 2 tầng)
* **Tầng 1 (Nhanh `< 0.5s`, không dùng LLM):** Chạy ngay sau `Auto-save` (chỉ quét câu vừa sửa) bằng đối chiếu ngữ nghĩa `bge-m3` + từ khóa trên `document_spans` để gắn badge `✓` hoặc `!`.
* **Tầng 2 (Sâu, dùng LLM):** Chỉ kích hoạt khi Tầng 1 nghi ngờ mâu thuẫn hoặc khi người dùng bấm kiểm tra chuyên sâu.

### 3.5. Inline Co-author, Reviewer & Consistency AI (`/studio`)
* **Inline Co-author:** Bôi đen đoạn văn để chuốt văn phong, tìm bằng chứng, rút gọn/mở rộng; gõ `/` để chèn trích dẫn `(Tác giả, Năm)`, công thức, bảng biểu trực quan.
* **Consistency & Multi-Reviewer:** Đọc đồng thời các section để phát hiện lệch số liệu/ký hiệu, chấm điểm theo 3 góc nhìn (*Phương pháp, Số liệu, Văn phong*) và trả **Inline Diff (`Đồng ý sửa` / `Giữ nguyên`)**.
* **Versioning & Rollback:** Mỗi lần user bấm `Đồng ý sửa` (hoặc AI chèn nội dung dài), hệ thống lưu snapshot vào bảng **`SectionVersion`** để cho phép *Undo / Khôi phục phiên bản cũ* bất kỳ lúc nào.

---

## 4. CHIẾN LƯỢC HẠ TẦNG: HYBRID DUAL-ENGINE & TỐI ƯU TÀI NGUYÊN

### 4.1. Kiến trúc Hybrid Dual-Engine (Chạy song song Qwen + Gemini + Reranker)
Thay vì ép 1 model `qwen2.5:7b` gánh toàn bộ mọi tác vụ trên 1 GPU, hệ thống sử dụng **Adaptive Privacy-Aware Router** điều phối song song 3 lớp model:

| Lớp Model | Model đề xuất | Nhiệm vụ đảm nhận | Lợi ích hạ tầng & bảo mật |
| :--- | :--- | :--- | :--- |
| **Chấm điểm & Đối chiếu nhanh** *(CPU/RAM nhẹ)* | **`bge-reranker-v2-m3`** *(~560M)* | `grade_documents`, `Proactive Verifier` Tầng 1 (kiểm tra khớp/mâu thuẫn câu PDF). | **Giảm 40–60% số lượt gọi LLM**, phản hồi `< 0.3s`, không tốn quota API. |
| **LLM Cục bộ** *(Local GPU — 100% riêng tư)* | **`qwen2.5:7b`** *(+ `bge-m3` embedding)* | Bản thảo mật ở `/studio` (`Strict Offline Mode`), `Proactive Verifier` Tầng 2, dự phòng khi Cloud lỗi `429`. | Giữ duy nhất 1 LLM trong VRAM để **không bị swap model**, bảo mật tuyệt đối dữ liệu chưa công bố. |
| **LLM Cloud** *(Google AI Studio — Tùy chọn Hybrid)* | **`Gemini Flash`** & **`Gemini Pro`** | `Smart Ingestion` PDF công khai (`Flash`), `Literature & Gap` 5–15 bài (`Pro`), `Multi-Reviewer` chạy **song song** với Qwen. | Giải phóng GPU local, vượt giới hạn `num_ctx=3072` (context tới 1M tokens) và nâng chất lượng tổng hợp/phản biện. |

* **Phản biện song song (`Parallel Dual-Review`):** Khi bật chế độ Hybrid và bấm `Kiểm tra toàn bài`, hệ thống gọi đồng thời `Qwen` (bám sát kho PDF nội bộ) và `Gemini Pro` (soi logic, cấu trúc, văn phong quốc tế) rồi gộp thành 1 báo cáo thống nhất.
* **Dự phòng hai chiều (`Bidirectional Auto-Fallback`):** Nếu Gemini gặp lỗi mạng / `429 Rate Limit` $\rightarrow$ tự chuyển về `Qwen2.5-7B`; nếu hàng đợi GPU local đang bận $\rightarrow$ tác vụ không mật được đẩy sang `Gemini Flash` (khi người dùng bật Hybrid Mode).

### 4.2. Tối ưu Ngữ cảnh & Chi phí Token (`num_ctx = 3072` cho Local)
1. **Truyền dữ liệu nén giữa các Agent:** Không truyền nguyên văn chunks giữa các bước của Orchestrator; chỉ truyền **Paper Card JSON** (~150–250 tokens/bài) giúp `Qwen 7B` vẫn xử lý được khi ở Offline Mode.
2. **Giới hạn vòng lặp cứng:** Mọi vòng lặp tự sửa (`Self-Correction`, `Compile-Fix`, `Orchestrator`) bị giới hạn **`max_iterations <= 2`**, kèm ngưỡng timeout và token budget rõ ràng.
3. **Loại bỏ lượt gọi LLM thừa:** Tắt bộ chuẩn hóa tiếng Việt VNI trên tiếng Anh/công thức; dùng `bge-reranker-v2-m3` cho `grade_documents` và `Proactive Verifier` Tầng 1.

### 4.3. Chống Nghẽn Server & Tranh chấp GPU
1. **Không chạy AI đồng bộ trong Web Process:** Đẩy toàn bộ tác vụ LangGraph, Ingestion và Tectonic Compile ra ngoài event loop chính của FastAPI (`Async Job Queue` / Worker tiến trình riêng).
2. **Phân 2 hàng đợi ưu tiên GPU:**
   * **Hàng đợi Ưu tiên Cao (Interactive):** `Inline Polish`, `Chat hỏi đáp trực tiếp` — phản hồi tức thì, stream từng token qua WebSocket.
   * **Hàng đợi Nền (Background):** `Smart Ingestion`, `Orchestrator đa bước`, `Full-Paper Audit`, `Compile-Fix` — chạy tuần tự từng job để không làm đơ máy.
3. **Tối ưu cấu hình Ollama:** Điều chỉnh `OLLAMA_NUM_GPU` phù hợp VRAM thực tế để tránh đẩy 70% model lên CPU gây chậm 90s/bước (`C-06`).

### 4.4. Liên thông Trạng thái & Xử lý lỗi Biên dịch Ngầm
1. **Lưu trạng thái `WorkflowRun` trong PostgreSQL:** Ghi nhận tiến trình từng bước (`Step 1/3`, `Waiting Approval`, `Done`) để người dùng có thể chuyển qua lại giữa `/chat` và `/studio` hoặc F5 mà không mất dữ liệu (`C-09`).
2. **Vòng lặp tự sửa LaTeX chạy ngầm lúc Export:** Khi user bấm tải PDF, nếu Tectonic báo lỗi cú pháp, hệ thống tự cho Agent đọc build log sửa ngầm tối đa **1–2 lần** (chỉ hiện thông báo *"Đang căn chỉnh định dạng xuất bản..."* với người dùng ngoài IT).

---

## 5. KHUNG ĐÁNH GIÁ THỰC NGHIỆM (PHỤC VỤ KLTN & BÀI BÁO)

Hệ thống được đánh giá theo **4 tầng độc lập** và **so sánh đối chứng đa cấu hình** (*Baseline RAG* vs *Single-Agent* vs *Multi-Agent Local-Only (Qwen)* vs *Cloud-Only (Gemini)* vs *Hybrid Dual-Engine (Qwen + Gemini + Reranker)*):

1. **Tầng Retrieval:** Recall@k, Precision@k, độ chính xác định tuyến 8 chuyên ngành (đặc biệt trên văn bản tiếng Việt & công thức).
2. **Tầng Synthesis & Grounding:** Tỷ lệ câu khẳng định có nguồn hỗ trợ (*Claim Coverage*), tỷ lệ trích dẫn đúng trang PDF gốc, mức độ giảm ảo giác số liệu khi có `Data-to-Paper`.
3. **Tầng Agent Workflow & Hạ tầng:** Tỷ lệ hoàn thành task, độ trễ trung bình (P50/P95), số lượt gọi LLM/task, khả năng không làm treo API đồng thời.
4. **Tầng Studio & Review:** Tỷ lệ biên dịch PDF thành công, độ chính xác phát hiện lỗi nhất quán giữa các section, tỷ lệ đề xuất sửa được người dùng `Accept`.

---

## 6. BƯỚC TIỀN THỰC HIỆN (PRE-IMPLEMENTATION & ENVIRONMENT SETUP)

Trước khi bắt đầu lập trình các AI Services, cần chuẩn bị xong 4 hạng mục môi trường sau:

### 6.1. Tải & kiểm tra các Model AI cục bộ
1. **Ollama Models (Local GPU):**
   ```bash
   ollama pull qwen2.5:7b
   ollama pull bge-m3
   ```
   * Kiểm tra `ollama list` và tinh chỉnh `OLLAMA_NUM_GPU` trong `.env` phù hợp với dung lượng VRAM thực tế (tránh đẩy phần lớn model lên CPU gây chậm 90s/bước như `C-06`).
2. **Reranker Model (Chạy CPU/RAM nhẹ cho Verifier & Grader):**
   * Tải sẵn `BAAI/bge-reranker-v2-m3` (~1.1 GB) về cache local (qua `FlagEmbedding` hoặc `sentence-transformers`) để chạy offline hoàn toàn không phụ thuộc mạng.

### 6.2. Cài đặt thư viện bổ sung (`requirements.txt`)
* **Google AI Studio (Hybrid Cloud):** Cài `langchain-google-genai` (hoặc `google-genai`) để kết nối `Gemini Flash` / `Gemini Pro`.
* **Reranker & Worker nền:** Cài `FlagEmbedding` (hoặc `sentence-transformers`) cho `bge-reranker-v2-m3`, và chuẩn bị cơ chế Worker bất đồng bộ (`ProcessPoolExecutor` / `arq` + `redis`) để tách `Smart Ingestion` và `Orchestrator` khỏi event loop chính của FastAPI.

### 6.3. Cấu hình biến môi trường (`.env`)
```env
# Local Ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_LLM_MODEL=qwen2.5:7b
OLLAMA_EMBED_MODEL=bge-m3

# Google AI Studio (Để trống nếu chỉ chạy Offline)
# Lưu ý: Google AI Studio đã ngừng cấp gemini-2.5-flash / gemini-2.5-pro cho API key mới (404 NOT_FOUND),
# khuyến nghị dùng bộ model đã kiểm chứng hoạt động ổn định bên dưới:
GEMINI_API_KEY=your_google_ai_studio_key
GEMINI_FAST_MODEL=gemini-3.5-flash-lite
GEMINI_PRO_MODEL=gemini-3.5-flash

# Chế độ vận hành & Sandbox
STRICT_OFFLINE_MODE=false
ENABLE_PYTHON_REPL=true
```

### 6.4. Chuẩn bị Database & Dữ liệu tọa độ PDF
1. **Migration DB:** Chạy `scripts/migrate_ai_services_v2.py` (idempotent cho cả PostgreSQL và SQLite) để khởi tạo/xác thực 4 bảng mới (`paper_cards`, `workflow_runs`, `section_versions`, `data_analysis_artifacts`).
2. **Nạp lại tọa độ câu gốc (`document_spans`):** Chạy `scripts/extract_pdf_spans.py` để đảm bảo toàn bộ 618 PDFs có dữ liệu tọa độ phục vụ tính năng Click-to-Verify ở `/studio`.

---

## 7. ĐIỀU KIỆN TIÊN QUYẾT & TÀI LIỆU ĐÍNH KÈM

### 7.1. Các lỗi nền tảng cần dứt điểm trước khi bật toàn bộ AI Services
Theo [QA_UX_FULL_SYSTEM_AUDIT_REPORT.md](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/QA_UX_FULL_SYSTEM_AUDIT_REPORT.md), cần xử lý dứt điểm:
* **Hiệu năng & Đa ngành:** `C-06` (treo server & GPU), `C-18` (Ingestion chặn server), `C-07` (VNI làm hỏng công thức), `C-08` & `H-10` (định tuyến sai 7/8 miền & grader tiếng Việt).
* **Studio, PDF & Export:** `C-11`, `C-12` (3/4 Copilot nodes crash & mock toolbar), `C-13`, `C-14` (`SplitPDFViewer` & `/spans` 500), `C-15` (mất nháp `useAutoSave`), `C-17` (escape LaTeX & fallback PDF).
* **Bảo mật:** `C-01`, `H-02` (IDOR `citations`), `C-02` (Path Traversal `documents`), `C-03` (Stored XSS `avatar`).

### 7.2. Bộ Mockup Giao diện Phi-IT Tương tác
1. [mockup_1_library.html](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/reports_and_slides/mockup_1_library.html) — Thư viện tài liệu (`Smart Ingestion AI`)
2. [mockup_2_chat.html](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/reports_and_slides/mockup_2_chat.html) — Khảo sát & Phân tích số liệu (`Literature & Gap AI` + `Data-to-Paper AI`)
3. [mockup_3_studio.html](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/reports_and_slides/mockup_3_studio.html) — Soạn thảo & Kiểm tra (`Inline Co-author`, `Proactive Verifier AI`, `Reviewer & Consistency AI`)
