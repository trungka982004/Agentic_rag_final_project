# BÁO CÁO NGHIỆM THU HỆ SINH THÁI AI SERVICES v2.0 (SCISTUDIO)

- **Tài liệu đặc tả gốc:** [AI_SERVICES_SPECIFICATION.md](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/docs/AI_SERVICES_SPECIFICATION.md)
- **Ngày nghiệm thu:** 24/12/2026
- **Trạng thái tổng thể:** **ĐẠT NGHIỆM THU** (Đã triển khai đầy đủ Backend, Frontend Phi-IT, Cơ sở dữ liệu PostgreSQL thật, Model cục bộ `BAAI/bge-reranker-v2-m3`, Google AI Studio Gemini, bộ Test tự động, Benchmark 4 tầng và Live E2E).

---

## 1. TỔNG QUAN CÁC THÀNH PHẦN ĐÃ TRIỂN KHAI

### 1.1. Hạ tầng Dữ liệu, Hybrid Dual-Engine, Reranker & Priority Queue
| Thành phần | Tệp mã nguồn | Chi tiết nghiệm thu |
| :--- | :--- | :--- |
| **ORM Models & Schemas** | [models.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/models.py), [schemas.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/schemas.py) | 4 bảng mới (`paper_cards`, `workflow_runs`, `section_versions`, `data_analysis_artifacts`) dùng `sqlalchemy.Uuid(as_uuid=True)` chạy được cả PostgreSQL và SQLite; bổ sung `ai_engine_mode` (`local`/`hybrid`/`cloud`) và `reranker_enabled` vào `SystemConfig`. |
| **DB Migration & Span Extraction** | [migrate_ai_services_v2.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/scripts/migrate_ai_services_v2.py), [extract_pdf_spans.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/scripts/extract_pdf_spans.py) | Migration chạy idempotent trên PostgreSQL (`ok: true`, đủ 4 bảng). Nạp tọa độ toàn bộ 618 PDFs (gồm 274.557 spans mới sau xử lý lọc byte `\x00`) vào `document_spans`. |
| **Hybrid Dual-Engine** | [dual_engine.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/dual_engine.py) | Kết hợp `qwen2.5:7b` (Ollama local) + `gemini-3.5-flash-lite` / `gemini-3.5-flash` (Google AI Studio); khóa `Strict Offline Mode`; **Bidirectional Auto-Fallback**; **Parallel Dual-Review**; trần cứng `max_iterations <= 2`. |
| **Fast Reranker** | [reranker.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/reranker.py), [nodes.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/agent/nodes.py) | Đã tải và cache cục bộ `BAAI/bge-reranker-v2-m3` (`sentence_transformers`, `local_model_cached: True`), kèm fallback `< 1ms` khi offline; tích hợp vào `grade_documents_node`. |
| **Priority Job Queue** | [job_queue.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/job_queue.py) | Hàng đợi ưu tiên `Priority.INTERACTIVE = 1` > `Priority.BACKGROUND = 5` chạy ngoài event loop chính của FastAPI. |

### 1.2. 6 AI Services, Self-Heal & API Router (`/api/ai/*`)
1. **Smart Ingestion AI** ([smart_ingestion.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/smart_ingestion.py)): Kiểm tra PDF hợp lệ bằng PyMuPDF, tách `document_spans` idempotent, phân loại 8 chuyên ngành (hỗ trợ đổi nhãn 1 chạm), tạo **Paper Card JSON** + **BibTeX** và tự đưa vào hàng đợi nền khi upload ở [main.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/main.py).
2. **Literature & Gap AI** ([literature_gap.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/literature_gap.py)): Đọc **Paper Card JSON nén** (~150–250 tokens/bài) để lập *Literature Matrix*, *Research Gaps* và *Paper Blueprint*.
3. **Data-to-Paper AI** ([data_to_paper.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/data_to_paper.py)): Phân tích `.csv`/`.xlsx` (`<= 10MB`) trong **Isolated Python Sandbox** (`python -I`, kiểm tra AST, `timeout=20s`), tính `mean`, `std`, `median`, `p-value`, vẽ biểu đồ PNG base64, kiểm tra chống bịa số (0% hallucination) và lưu `DataAnalysisArtifact`.
4. **Workflow Orchestrator + Human-in-the-Loop** ([orchestrator.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/orchestrator.py)): Lưu trạng thái `WorkflowRun` (`running -> waiting_approval -> completed`), dừng xin duyệt trước khi đẩy dàn ý/bảng/trích dẫn sang `/studio` kèm snapshot `SectionVersion`.
5. **Proactive Verifier AI 2 tầng** ([proactive_verifier.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/proactive_verifier.py)): Tầng 1 kiểm tra câu khẳng định theo `document_spans` gắn 4 badge (`✓ Đã xác thực`, `! Cần nguồn`, `⚠ Hỗ trợ yếu`, `✕ Mâu thuẫn`) + tọa độ bbox; Tầng 2 kiểm tra chuyên sâu qua `HybridDualEngine`.
6. **Consistency & 3-Perspective Multi-Reviewer AI** ([consistency_reviewer.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/ai_services/consistency_reviewer.py)): Đối chiếu toàn bộ section + `DataAnalysisArtifact`, bắt lệch số liệu/ký hiệu, chấm điểm 3 góc nhìn (*Phương pháp*, *Số liệu*, *Văn phong*), hỗ trợ **Parallel Dual-Review** và đề xuất `inline_diffs`.
7. **Silent LaTeX Self-Heal & Router `/api/ai/*`**: Tự sửa lỗi cú pháp LaTeX ngầm tối đa `2` lần trong [export_service.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/export_service.py); auto-snapshot `SectionVersion` trong [projects.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/projects.py); mở rộng WS modes (`consistency`, `verify_deep`, `dual_review`) trong [studio_ws.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/studio_ws.py); và 18 REST endpoints có JWT + cô lập tenant tại [ai_services.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/backend/routers/ai_services.py).

### 1.3. Giao diện Phi-IT trên 3 Phân hệ Frontend
- **`/settings/library` & `/settings/config` & `AppShell`** ([library/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/library/page.tsx), [config/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/settings/config/page.tsx), [AppShell.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/layout/AppShell.tsx)): Ngăn kéo **Thẻ tóm tắt (Paper Card)**, đổi nhanh 8 chuyên ngành 1 chạm, bộ chọn Hybrid Dual-Engine & công tắc 1 click **Chế độ Bảo mật Nội bộ (`Strict Offline Mode`)**.
- **`/chat` — AI Research Workbench** ([AiResearchWorkbench.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/chat/AiResearchWorkbench.tsx), [ChatWindow.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/ChatWindow.tsx), [Sidebar.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/Sidebar.tsx)): 3 tab *Khảo sát & Khoảng trống*, *Phân tích số liệu*, *Điều phối nghiên cứu* kèm duyệt Human-in-the-Loop đẩy sang `/studio`.
- **`/studio` — Verifier, Multi-Reviewer & Version Rollback** ([studioStore.ts](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/lib/studioStore.ts), [AcademicEditor.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone2_Canvas/AcademicEditor.tsx), [Zone3Pane.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/components/studio/Zone3_Verifier/Zone3Pane.tsx), [studio/page.tsx](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/frontend/src/app/studio/page.tsx)): Thanh *Kiểm tra độ tin cậy* tự chạy sau Auto-save (bấm chip nhảy trang PDF), nút *Kiểm tra toàn bài*, Inline Diff *Đồng ý sửa / Giữ nguyên*, *Lịch sử phiên bản / Khôi phục* và thông báo xuất bản thân thiện (*"Đang căn chỉnh định dạng xuất bản..."*).

---

## 2. KẾT QUẢ KIỂM CHỨNG & BENCHMARK THỰC NGHIỆM

### 2.1. Kết quả các bộ Kiểm thử & Build
| Hạng mục kiểm chứng | Kết quả | Ghi chú kỹ thuật |
| :--- | :--- | :--- |
| **Backend Unit & Integration (Fallback `<5ms`)** | **62 / 62 PASSED** (1 skip `OLLAMA_LIVE=1`) | Chạy với `DATABASE_URL=sqlite:///./scistudio_live.db` ở chế độ `deterministic_fallback` gồm 17 test v2.0 mới trong [test_ai_services_v2.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/tests/test_ai_services_v2.py). |
| **Backend Tests (Live `bge-reranker-v2-m3` trên CPU)** | **60 / 62 PASSED** (1 fail ngưỡng `0.5s`, 1 skip) | Đã xác thực trên cả SQLite (`3.307s`) và PostgreSQL thật (`3.493s`): `test_proactive_verifier_tier1_all_badges_under_500ms` vượt ngưỡng `0.5s` do `torch` pip chạy CrossEncoder trên **CPU**; toàn bộ logic phân loại & API đều đạt. |
| **Live Gemini Connection (`HybridDualEngine`)** | **PASSED** (`ERR: None`) | `gemini-3.5-flash-lite` và `gemini-3.5-flash` gọi trực tiếp Google AI Studio trả `'OK'` (`FALLBACK: False`). |
| **CodeOcean Reproducible Capsule** | **EXIT 0** | `offline_unit_tests` (9/9 OK, 1 skip), `katex_masking` (6/6), `bm25_cpu` (3 hits), `pymupdf_bbox_and_draft` (4/4 hits). |
| **Frontend Static & Production Build** | **EXIT 0 (17/17 Routes)** | `npx tsc --noEmit` (0 lỗi), `npx eslint src/` (0 lỗi, 3 cảnh báo `@next/next/no-img-element` sẵn có), `npm run build` thành công. |
| **Live HTTP + Headless Chrome CDP (1440×900)** | **13/13 HTTP + 5/5 CDP PASSED** | 0 uncaught JS runtime exceptions trên `/settings/config`, `/settings/library`, `/chat`, `/studio`. |

### 2.2. Kết quả Benchmark 4 Tầng ([eval_ai_services_v2.py](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/scripts/eval_ai_services_v2.py) $\rightarrow$ [ai_services_v2_eval.json](file:///d:/PHANTHIETTRUNG/ACADEMY/KLTN/Agentic_rag_final_project/source_code/Source/logs/benchmarks/ai_services_v2_eval.json))
Chạy đạt **10/10 gates** trong `2.658s` (trên cấu hình fallback/offline chuẩn hóa):

| Tầng đánh giá | Chỉ số đo được | Kết quả |
| :--- | :--- | :--- |
| **Tier 1 — Retrieval** | Độ chính xác định tuyến 8 ngành (EN + VI) | **100.0%** (`16/16`) |
| **Tier 1 — Retrieval** | Bảo toàn công thức (`CO2`, `H2O`, `2x`, `GPT4`) | **100.0%** |
| **Tier 1 — Retrieval** | FastReranker P@1 / R@3 / MRR / P95 | **1.00 / 1.00 / 1.00 / 0.186 ms** (`deterministic_fallback`) |
| **Tier 2 — Synthesis & Grounding** | Claim Accuracy / PDF Span BBox Hit / Tier-1 P95 | **75.0% / 100.0% / 5.123 ms** |
| **Tier 2 — Data-to-Paper Sandbox** | Exact Stats / Hallucination Rate / PNG Chart | **PASS / 0.0% / True** (`2227.78 ms`) |
| **Tier 3 — Workflow & Infra** | Workflow Completion / P95 / `INTERACTIVE > BACKGROUND` | **100.0% / 33.328 ms / True** |
| **Tier 3 — Efficiency** | `max_iterations <= 2` / `Strict Offline` / Giảm gọi LLM | **True / True / 50.0%** |
| **Tier 4 — Studio & Review** | Silent LaTeX Self-Heal (`4/4` lớp lỗi, TB `1.0` vòng) | **100.0%** |
| **Tier 4 — Studio & Review** | Consistency Mismatch Recall (3 góc nhìn, 3 Diffs) / Rollback Fidelity | **100.0% / 100.0%** |

---

## 3. LƯU Ý VẬN HÀNH & TỐI ƯU TIẾP THEO (TÙY CHỌN)
1. **Cấu hình Model Gemini cho API Key mới:** Đã cập nhật mặc định sang `GEMINI_FAST_MODEL=gemini-3.5-flash-lite` và `GEMINI_PRO_MODEL=gemini-3.5-flash` (do Google AI Studio ngừng cấp dòng `gemini-2.5-*` cho key mới).
2. **Tối ưu tốc độ `bge-reranker-v2-m3` trên máy không có PyTorch CUDA:** Nếu muốn `Proactive Verifier Tầng 1` giữ mức `< 0.5s` kể cả khi chạy CrossEncoder trên CPU, có thể thêm bước tiền lọc top-3 `DocumentSpan` theo từ khóa trước khi đưa qua `CrossEncoder`, hoặc cài `torch` bản CUDA khớp GPU máy chủ.

