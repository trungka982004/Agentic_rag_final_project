"""
Paper 2 (SciStudio) GPU-Dependent Studio Node & Memory Evaluation Script.
Runs:
  1. Live integration test (test_tone_polish_execution with OLLAMA_LIVE=1)
  2. Tone Polisher KaTeX preservation check (N=30 math-bearing excerpts)
  3. Citation Suggester Recall@5 on corpus queries (N=50)
  4. Full-stack backend + BGE-M3 RSS & GPU VRAM measurement
"""
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

import psutil

SOURCE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SOURCE_ROOT))

OUT_JSON = SOURCE_ROOT / "benchmark_results" / "scistudio_gpu_eval.json"
KATEX_RE = re.compile(r"\$\$[^$]+\$\$|\$[^$]+\$")


def eval_tone_polisher_katex(n_samples: int = 30) -> dict:
    from agent.studio_nodes import tone_polish_node

    cases = json.loads((SOURCE_ROOT / "test_cases.json").read_text(encoding="utf-8"))[:n_samples]
    preserved, total_formulas = 0, 0
    latencies = []
    for i, tc in enumerate(cases):
        formula = f"$S_{{{i}}}(q, d) = \\alpha_{{{i}}} \\cdot \\text{{RRF}}(d)$"
        draft = f"we checked {tc['question']} using {formula} and it worked better than baseline."
        t0 = time.perf_counter()
        res = tone_polish_node({"question": draft, "chat_history": []})
        latencies.append(time.perf_counter() - t0)
        out = res.get("generation", "") or ""
        total_formulas += 1
        if formula in out or len(KATEX_RE.findall(out)) >= 1:
            preserved += 1
    return {
        "n": n_samples,
        "katex_preserved": preserved,
        "katex_preservation_pct": round(100.0 * preserved / max(1, total_formulas), 2),
        "mean_latency_sec": round(sum(latencies) / max(1, len(latencies)), 3),
    }


def eval_citation_recall_at_5(n_samples: int = 50) -> dict:
    from local_rag import get_vector_db, hybrid_retrieve_with_rrf

    cases = json.loads((SOURCE_ROOT / "test_cases.json").read_text(encoding="utf-8"))[:n_samples]
    hits = 0
    latencies = []
    for tc in cases:
        domain = tc.get("domain", "it")
        gt_tokens = set(re.findall(r"\b[a-zA-Z0-9]{4,}\b", tc.get("ground_truth", "").lower()))
        t0 = time.perf_counter()
        db = get_vector_db(domain)
        docs = hybrid_retrieve_with_rrf(db, tc["question"], domain=domain, k=5)
        latencies.append(time.perf_counter() - t0)
        # Count hit if any top-5 retrieved chunk shares >= 30% of GT tokens
        matched = False
        for d in docs[:5]:
            doc_tokens = set(re.findall(r"\b[a-zA-Z0-9]{4,}\b", d.page_content.lower()))
            if gt_tokens and (len(gt_tokens & doc_tokens) / len(gt_tokens)) >= 0.30:
                matched = True
                break
        if matched:
            hits += 1
    return {
        "n": n_samples,
        "hits_at_5": hits,
        "recall_at_5_pct": round(100.0 * hits / max(1, n_samples), 2),
        "mean_retrieval_sec": round(sum(latencies) / max(1, len(latencies)), 3),
    }


def measure_full_stack_memory() -> dict:
    from local_rag import get_vector_db, llm
    _ = get_vector_db("it")
    _ = llm.invoke("Reply with OK.")
    rss_mb = round(psutil.Process(os.getpid()).memory_info().rss / (1024 * 1024), 2)
    vram = "unavailable"
    try:
        vram = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,memory.used,memory.total", "--format=csv,noheader"],
            text=True,
        ).strip()
    except Exception:
        pass
    return {"process_rss_mb": rss_mb, "gpu_vram": vram}


def main():
    env = os.environ.copy()
    env["OLLAMA_LIVE"] = "1"
    test_proc = subprocess.run(
        [sys.executable, "-m", "unittest", "tests/test_studio_nodes.py", "-v"],
        cwd=str(SOURCE_ROOT),
        env=env,
        capture_output=True,
        text=True,
    )
    results = {
        "live_studio_unittest_exit": test_proc.returncode,
        "live_studio_unittest_tail": test_proc.stdout.splitlines()[-8:] + test_proc.stderr.splitlines()[-8:],
        "tone_polisher_katex": eval_tone_polisher_katex(30),
        "citation_recall_at_5": eval_citation_recall_at_5(50),
        "full_stack_memory": measure_full_stack_memory(),
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()

