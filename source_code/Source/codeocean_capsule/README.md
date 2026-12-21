# SciStudio Minimal CPU Reproducible Capsule (Code Ocean)

This lightweight CPU-only capsule reproduces SciStudio's deterministic, non-LLM components without requiring a GPU, Ollama server, or copyrighted publisher PDFs:

1. **Offline Unit Tests** (`tests/test_export_service.py`, `tests/test_studio_nodes.py`, `tests/test_bm25_cache.py`; live Ollama integration test skipped).
2. **KaTeX Placeholder Masking** across 6 delimiter classes (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`, `equation`, `align`).
3. **BM25 CPU Retrieval** (uses `db/bm25_caches/it_bm25.pkl` if present, otherwise builds a 4-document in-memory demo index).
4. **PyMuPDF Span Extraction, `page.search_for()` Matching, and Draft PDF Compilation** on 4 demo PDFs.

## Scope Note
This capsule verifies the CPU-side software pipeline on a demo subset. Full 7B LLM generation/judging, `Recall@5` with BGE-M3 dense embeddings over the 618-paper corpus, and RTX 5080 VRAM measurements are documented in the repository's benchmark logs.

## Running Locally or on Code Ocean
```bash
pip install -r requirements_capsule.txt
python run_capsule.py
```
Outputs are written to `results/capsule_results.json`.

