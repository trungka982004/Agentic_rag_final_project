"""
Minimal CPU-only Reproducible Capsule for SciStudio (Paper 2 / Software Impacts C3).
Runs without Ollama or GPU:
  1. Offline unit test suite (8 tests; live Ollama integration test skipped)
  2. KaTeX placeholder masking/restoration across 6 delimiter classes
  3. BM25 cache load/build & in-memory retrieval (CPU)
  4. PyMuPDF span extraction, page.search_for() passage matching & draft PDF compile
Writes JSON summary to codeocean_capsule/results/capsule_results.json.
"""
import json
import os
import pickle
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import fitz  # PyMuPDF
import psutil

SOURCE_ROOT = Path(__file__).resolve().parents[1]
CAPSULE_DIR = Path(__file__).resolve().parent
RESULTS_DIR = CAPSULE_DIR / "results"
sys.path.insert(0, str(SOURCE_ROOT))


def run_offline_unit_tests() -> dict:
    """Run offline unit tests (export, studio graph + KaTeX mask, BM25 cache)."""
    env = os.environ.copy()
    env.pop("OLLAMA_LIVE", None)
    cmd = [
        sys.executable, "-m", "unittest",
        "tests/test_export_service.py",
        "tests/test_studio_nodes.py",
        "tests/test_bm25_cache.py",
        "-v",
    ]
    t0 = time.perf_counter()
    proc = subprocess.run(cmd, cwd=str(SOURCE_ROOT), env=env, capture_output=True, text=True)
    elapsed = round(time.perf_counter() - t0, 3)
    return {
        "exit_code": proc.returncode,
        "elapsed_sec": elapsed,
        "summary_tail": (proc.stdout + "\n" + proc.stderr).strip().splitlines()[-6:],
    }


def check_katex_masking() -> dict:
    """Verify deterministic [[KATEX_i]] masking and restoration across 6 delimiters."""
    from agent.studio_nodes import _mask_katex_formulas, _restore_katex_formulas

    samples = [
        "Inline $E = mc^2$ formula.",
        "Display $$\\sum_{i=1}^n x_i$$ block.",
        "Paren \\(\\alpha + \\beta\\) math.",
        "Bracket \\[\\mathcal{L}(\\theta) = 0\\] math.",
        "Env \\begin{equation}a^2 + b^2 = c^2\\end{equation} end.",
        "Align \\begin{align}y &= mx + b\\end{align} end.",
    ]
    passed = 0
    for s in samples:
        masked, store = _mask_katex_formulas(s)
        restored = _restore_katex_formulas(masked, store)
        if store and restored == s:
            passed += 1
    return {"total": len(samples), "passed": passed}


def run_bm25_cpu_demo() -> dict:
    """Load cached IT BM25 pickle if present, else build a 4-doc demo BM25 index."""
    pkl_path = SOURCE_ROOT / "db" / "bm25_caches" / "it_bm25.pkl"
    if pkl_path.exists():
        t0 = time.perf_counter()
        with open(pkl_path, "rb") as f:
            retriever = pickle.load(f)
        load_sec = round(time.perf_counter() - t0, 4)
        t1 = time.perf_counter()
        docs = retriever.invoke("Forward-Looking Active Retrieval Augmented Generation")
        invoke_ms = round((time.perf_counter() - t1) * 1000.0, 2)
        return {
            "mode": "cached_it_pickle",
            "load_sec": load_sec,
            "invoke_ms": invoke_ms,
            "hits": len(docs),
        }

    from langchain_community.retrievers import BM25Retriever
    from langchain_core.documents import Document

    demo_docs = [
        Document(page_content="FLARE iteratively uses a prediction of the upcoming sentence to anticipate future content."),
        Document(page_content="CRAG evaluates retrieval quality into CORRECT, AMBIGUOUS, and INCORRECT tiers."),
        Document(page_content="Self-RAG introduces reflection tokens [Retrieve], [IsRel], and [IsSup]."),
        Document(page_content="BGE-M3 supports multi-lingual, multi-functionality, and multi-granularity text embeddings."),
    ]
    t0 = time.perf_counter()
    retriever = BM25Retriever.from_documents(demo_docs, k=2)
    build_sec = round(time.perf_counter() - t0, 4)
    t1 = time.perf_counter()
    docs = retriever.invoke("upcoming sentence anticipate future content")
    invoke_ms = round((time.perf_counter() - t1) * 1000.0, 2)
    return {
        "mode": "demo_4doc_in_memory",
        "build_sec": build_sec,
        "invoke_ms": invoke_ms,
        "hits": len(docs),
    }


def _ensure_demo_pdfs(work_dir: Path) -> list[Path]:
    """Use up to 4 PDFs from data/raw/it/ or synthesize 4 self-contained demo PDFs."""
    it_dir = SOURCE_ROOT / "data" / "raw" / "it"
    if it_dir.exists():
        pdfs = sorted(it_dir.glob("*.pdf"))[:4]
        if len(pdfs) == 4:
            return pdfs

    demo_dir = work_dir / "demo_pdfs"
    demo_dir.mkdir(parents=True, exist_ok=True)
    texts = [
        ("demo_flare.pdf", "Active Retrieval Augmented Generation. Forward-Looking Active Retrieval (FLARE) iteratively uses a prediction of the upcoming sentence to anticipate future content."),
        ("demo_crag.pdf", "Corrective Retrieval Augmented Generation. CRAG triggers web search fallback when retrieved document confidence is low."),
        ("demo_selfrag.pdf", "Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection tokens."),
        ("demo_bgem3.pdf", "BGE M3-Embedding: Multi-Linguality, Multi-Functionality, Multi-Granularity Text Embeddings."),
    ]
    out = []
    for name, body in texts:
        p = demo_dir / name
        doc = fitz.open()
        page = doc.new_page()
        page.insert_textbox(fitz.Rect(72, 72, 520, 720), body, fontsize=11)
        doc.save(str(p))
        doc.close()
        out.append(p)
    return out


def run_pymupdf_bbox_and_draft(work_dir: Path) -> dict:
    """Extract spans, test page.search_for() passage matching, and compile draft PDF."""
    from backend.export_service import compile_pdf_in_app

    pdfs = _ensure_demo_pdfs(work_dir)
    total_pages, total_spans, search_hits = 0, 0, 0
    t0 = time.perf_counter()
    for pdf_path in pdfs:
        doc = fitz.open(str(pdf_path))
        total_pages += len(doc)
        page = doc[0]
        blocks = page.get_text("blocks")
        total_spans += len(blocks)
        sample_line = next((b[4].strip() for b in blocks if len(b[4].strip()) >= 30), "")
        if sample_line and page.search_for(sample_line[:30]):
            search_hits += 1
        doc.close()
    bbox_sec = round(time.perf_counter() - t0, 4)

    t1 = time.perf_counter()
    draft_pdf = compile_pdf_in_app(
        project_id="capsule_demo",
        latex_source=r"\section{Demo} SciStudio CPU capsule verification \cite{jiang2023active}.",
        bibtex_source="@inproceedings{jiang2023active,\n  title={Active Retrieval Augmented Generation},\n  author={Jiang, Zhengbao},\n  year={2023}\n}",
        output_dir=str(work_dir / "compiled"),
    )
    compile_sec = round(time.perf_counter() - t1, 4)
    return {
        "pdfs_checked": len(pdfs),
        "pages_scanned": total_pages,
        "page0_blocks": total_spans,
        "search_for_hits": search_hits,
        "bbox_elapsed_sec": bbox_sec,
        "draft_compile_sec": compile_sec,
        "draft_pdf_bytes": Path(draft_pdf).stat().st_size if Path(draft_pdf).exists() else 0,
    }


def main():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    tmp_dir = Path(tempfile.mkdtemp(prefix="scistudio_capsule_"))
    try:
        payload = {
            "scope_note": "CPU-only demo capsule: reproduces offline unit tests, KaTeX masking, BM25 demo retrieval, PyMuPDF bbox extraction/matching, and PyMuPDF draft compile; excludes 7B Ollama LLM generation and 618-paper dense BGE-M3 Recall@5.",
            "process_rss_mb": round(psutil.Process(os.getpid()).memory_info().rss / (1024 * 1024), 2),
            "offline_unit_tests": run_offline_unit_tests(),
            "katex_masking": check_katex_masking(),
            "bm25_cpu": run_bm25_cpu_demo(),
            "pymupdf_bbox_and_draft": run_pymupdf_bbox_and_draft(tmp_dir),
        }
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    out_path = RESULTS_DIR / "capsule_results.json"
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print(json.dumps(payload, indent=2))

    unit_exit = payload.get("offline_unit_tests", {}).get("exit_code", 1)
    if unit_exit != 0:
        sys.exit(unit_exit)


if __name__ == "__main__":
    main()

