# Hướng Dẫn Chạy Mục 4 (Paper 1 v7) Trên Máy Ảo Thuê GPU Windows (RTX 5080)

Bộ script này giải quyết **4 điểm còn lại của Đánh giá v7** trên cùng 1 máy RTX 5080 và cùng 1 commit:
1. **`proposed_full_5080`**: Chạy lại `Proposed (Full)` 500 câu ngay trên RTX 5080 (loại bỏ hoàn toàn sai số chéo GPU / chéo commit `3836968` vs `4175296`).
2. **`proposed_strict_no_abstain`**: `Proposed` dùng prompt của baseline **đã bỏ riêng câu abstain** (giữ nguyên ràng buộc *chỉ dùng `[CONTEXT]` + trích dẫn*, **không** có quy tắc dài/Mermaid).
3. **`advanced_strict_no_abstain`**: `Advanced RAG` (RRF tĩnh `0.5/0.5`) dùng đúng prompt `strict_no_abstain` ở trên (tách sạch ảnh hưởng của abstention vs bám ngữ cảnh vs Mermaid, đồng thời so sạch RRF tĩnh vs RRF động).
4. **`proposed_static_rrf_no_p2_no_gate`**: `Proposed` tắt Phase 2, tắt Gate và cố định RRF tĩnh `(0.5, 0.5)`.

---

## Chuẩn bị trước khi thuê máy ảo
1. Copy 2 thứ lên máy ảo (hoặc clone GitHub + copy `db_bundle.zip`):
   - Repo từ GitHub: `git clone https://github.com/trungka982004/Agentic_rag_final_project.git`
   - File `db_bundle.zip` (chứa `db/vector_stores/` + `db/bm25_caches/`) đặt vào thư mục gốc repo hoặc `Downloads`.
2. **Lưu ý tránh các lỗi đã từng gặp trên máy ảo Windows:**
   - **Tắt QuickEdit Mode của PowerShell** (Chuột phải thanh tiêu đề PowerShell $\to$ *Properties* $\to$ bỏ tick **QuickEdit Mode**) để lỡ bấm chuột vào màn hình không bị treo script (không cần bấm Enter để chạy tiếp).
   - Không tự gõ `ollama serve` nếu Ollama đã chạy ngầm; script `cloud_vm_v7_setup_and_run.ps1` đã tự kiểm tra cổng `11434`.
   - Script tự bỏ qua Windows Store Python stub, tự giải nén `db_bundle.zip`, tự chạy smoke test 2 câu trước khi chạy 500 câu, và tự ghi `v7_run_metadata.json` (CPU, RAM, GPU, Ollama version, SHA-256 index, `git_commit`).

---

## Cách chạy (1 lệnh duy nhất)
Mở PowerShell tại thư mục gốc repo (`Agentic_rag_final_project`) và chạy:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\source_code\Source\scripts\cloud_vm_v7_setup_and_run.ps1
```

- **Thời gian ước tính trên RTX 5080 (16 GB VRAM):**
  - Cài môi trường + tải 3 model (`bge-m3`, `qwen2.5:7b`, `llama3.1:8b`): ~10–25 phút (tùy mạng máy thuê).
  - Chạy cả 4 cấu hình × 500 câu + Judge `Llama-3.1-8B`: **~2.0–2.5 tiếng**.
  - Nếu bị ngắt giữa chừng, chỉ cần chạy lại đúng lệnh trên — script tự resume từ truy vấn cuối cùng trong `raw_*.jsonl` và `results_*.csv`.

---

## Kết quả mang về máy cá nhân
Sau khi xong, script tự nén toàn bộ kết quả vào file:
- `benchmark_results_v7_rtx5080.zip` (gồm `v7_run_metadata.json`, `v7_isolation_summary.json`, `results_*.csv`, `raw_*.jsonl`).

Copy file zip này về thư mục gốc trên máy cá nhân, tôi sẽ tính lại toàn bộ Bootstrap CI thống nhất và cập nhật trực tiếp vào Paper 1.

