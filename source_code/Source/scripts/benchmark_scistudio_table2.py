"""Reproducible Table 2 benchmark suite for SciStudio v2.0 (N=30 iterations, mean +/- std)."""
import json
import os
import pickle
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import fitz
import psutil

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

N_ITERS = 30
CACHE_PKL = ROOT / "db" / "bm25_caches" / "it_bm25.pkl"
IT_PDF_DIR = ROOT / "data" / "raw" / "it"
OUT_JSON = ROOT / "benchmark_results" / "scistudio_table2_benchmarks.json"


def stats(vals):
    return {
        "n": len(vals),
        "mean": round(statistics.mean(vals), 4),
        "std": round(statistics.stdev(vals), 4) if len(vals) > 1 else 0.0,
        "min": round(min(vals), 4),
        "max": round(max(vals), 4),
    }


def main():
    results = {"n_iterations": N_ITERS, "metrics": {}}

    # 1. BM25 Cold-Start Init (pickle deserialization from disk)
    cold_times = []
    retriever = None
    for _ in range(N_ITERS):
        t0 = time.perf_counter()
        with open(CACHE_PKL, "rb") as f:
            retriever = pickle.load(f)
        cold_times.append(time.perf_counter() - t0)
    results["metrics"]["bm25_cold_start_sec"] = stats(cold_times)

    # 2. BM25 In-Memory Retrieval (actual retriever.invoke, in ms)
    queries = [
        "transformer self attention mechanism",
        "retrieval augmented generation hallucination",
        "reciprocal rank fusion sparse dense",
        "neural machine translation sequence modeling",
        "large language model fine tuning",
    ]
    retr_times_ms = []
    for i in range(N_ITERS):
        q = queries[i % len(queries)]
        t0 = time.perf_counter()
        _ = retriever.invoke(q)
        retr_times_ms.append((time.perf_counter() - t0) * 1000.0)
    results["metrics"]["bm25_in_memory_retrieval_ms"] = stats(retr_times_ms)

    # 3. PDF BBox Span Extraction (s/page across real IT PDFs)
    pdfs = sorted(IT_PDF_DIR.glob("*.pdf"))[:10]
    per_page_times = []
    for i in range(N_ITERS):
        pdf_path = pdfs[i % len(pdfs)]
        t0 = time.perf_counter()
        doc = fitz.open(str(pdf_path))
        n_pages = max(1, len(doc))
        for page in doc:
            rect = page.rect
            w, h = rect.width or 1.0, rect.height or 1.0
            for b in page.get_text("blocks"):
                _ = (b[0] / w, b[1] / h, b[2] / w, b[3] / h)
        doc.close()
        per_page_times.append((time.perf_counter() - t0) / n_pages)
    results["metrics"]["pdf_bbox_extraction_sec_per_page"] = stats(per_page_times)

    # 4. In-App PyMuPDF Draft Preview Compilation
    from backend.export_service import compile_pdf_in_app
    compile_times = []
    with tempfile.TemporaryDirectory() as tmpdir:
        for i in range(N_ITERS):
            t0 = time.perf_counter()
            compile_pdf_in_app(f"bench_{i}", "\\section{Test} Sample.", "", tmpdir)
            compile_times.append(time.perf_counter() - t0)
    results["metrics"]["pymupdf_draft_compile_sec"] = stats(compile_times)

    # 5. Backend Idle RSS Memory (fresh subprocess importing FastAPI app with SQLite in-memory fallback)
    env = os.environ.copy()
    env["DATABASE_URL"] = "sqlite:///:memory:"
    code = (
        "import os, psutil; "
        "from backend.main import app; "
        "print(round(psutil.Process(os.getpid()).memory_info().rss / (1024*1024), 2))"
    )
    rss_out = subprocess.check_output([sys.executable, "-c", code], cwd=str(ROOT), env=env, text=True).strip()
    results["metrics"]["backend_idle_rss_mb"] = float(rss_out.splitlines()[-1])

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()

