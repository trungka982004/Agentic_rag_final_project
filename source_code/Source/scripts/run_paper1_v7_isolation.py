"""
Paper 1 (v7) Controlled Prompt-Isolation, Full-5080, and Static-RRF Runner.

Runs (all resumable per-query via JSONL checkpoints, 2-phase Generate -> Llama-3.1-8B Judge):
  1. proposed_full_5080               : Unmodified Proposed (Full) graph on the rented GPU (same commit as ablations)
  2. proposed_strict_no_abstain       : Proposed graph with ABSTAIN_TEMPLATE minus Rule 2 (strict context + citations, NO abstain, NO Mermaid)
  3. advanced_strict_no_abstain       : Advanced RAG (static 0.5/0.5 RRF) with the identical STRICT_NO_ABSTAIN_TEMPLATE
  4. proposed_static_rrf_no_p2_no_gate: Proposed graph with no_phase2 + no_gate + static (0.5, 0.5) RRF
"""
import argparse
import csv
import hashlib
import json
import os
import platform
import statistics
import subprocess
import sys
import time
import uuid
from pathlib import Path

import psutil

SOURCE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SOURCE_ROOT))

import local_rag
import agent.nodes as agent_nodes
import agent.edges as agent_edges
import agent.graph as agent_graph
import baselines.baseline_advanced_rag as baseline_adv
from agent.graph import create_agent_graph
from baselines.baseline_advanced_rag import run_advanced_rag
from evaluate import compute_ragas_metrics
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate

OUT_DIR = SOURCE_ROOT / "benchmark_results" / "v7_isolation"
TEST_CASES_PATH = SOURCE_ROOT / "test_cases.json"

# Identical to ABSTAIN_TEMPLATE in run_paper1_ablations.py, with ONLY Rule 2 (abstain sentence) removed.
STRICT_NO_ABSTAIN_TEMPLATE = """You are a professional scientific assistant. Use the following [CONTEXT] to answer the user's [QUESTION].

MANDATORY RULES:
1. Only use the information provided in the [CONTEXT]. Do not invent external knowledge.
2. Your answer must be clear, structured, and highly accurate.
3. Provide citations (filename and page number) whenever possible.

[CONTEXT]:
{context}

[QUESTION]:
{question}

[ANSWER]:
"""


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_environment_metadata() -> dict:
    def _cmd(cmd):
        try:
            return subprocess.check_output(cmd, text=True, stderr=subprocess.STDOUT).strip()
        except Exception as e:
            return f"unavailable ({e})"

    bm25_dir = SOURCE_ROOT / "db" / "bm25_caches"
    bm25_hashes = {}
    if bm25_dir.exists():
        for p in sorted(bm25_dir.glob("*.pkl")):
            bm25_hashes[p.name] = sha256_file(p)

    return {
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "os": platform.platform(),
        "cpu": platform.processor() or _cmd(["wmic", "cpu", "get", "name"]),
        "ram_gb": round(psutil.virtual_memory().total / (1024**3), 2),
        "python": sys.version.split()[0],
        "git_commit": _cmd(["git", "rev-parse", "--short", "HEAD"]),
        "ollama_version": _cmd(["ollama", "--version"]),
        "nvidia_smi": _cmd(["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"]),
        "test_cases_sha256": sha256_file(TEST_CASES_PATH) if TEST_CASES_PATH.exists() else None,
        "bm25_cache_sha256": bm25_hashes,
    }


def run_proposed_with_graph(graph, question: str, domain: str) -> dict:
    t0 = time.time()
    state = {
        "question": question,
        "chat_history": [],
        "preferred_domain": domain,
        "use_tavily": True,
        "retry_count": 0,
    }
    cfg = {"configurable": {"thread_id": f"v7_{uuid.uuid4().hex[:8]}"}}
    res = graph.invoke(state, config=cfg)
    return {
        "answer": res.get("generation", "") or "",
        "contexts": res.get("documents", []),
        "latency": time.time() - t0,
        "web_fallback": bool(res.get("web_fallback", False)),
        "expert_required": bool(res.get("expert_required", False)),
        "python_repl": bool(res.get("python_repl", False)),
        "retry_count": int(res.get("retry_count", 0)),
    }


def make_strict_no_abstain_generate_node():
    def _gen(state):
        docs = "\n\n".join(state.get("documents", []))
        prompt = ChatPromptTemplate.from_template(STRICT_NO_ABSTAIN_TEMPLATE)
        chain = prompt | agent_nodes.llm | StrOutputParser()
        ans = chain.invoke({"context": docs, "question": state["question"]})
        return {
            "generation": ans,
            "retry_count": int(state.get("retry_count", 0)) + 1,
        }
    return _gen


def make_strict_no_abstain_generate_answer():
    def _gen_ans(query: str, context: str) -> str:
        if not local_rag.llm:
            return "LLM not initialized."
        prompt = ChatPromptTemplate.from_template(STRICT_NO_ABSTAIN_TEMPLATE)
        chain = prompt | local_rag.llm | StrOutputParser()
        return chain.invoke({"context": context, "question": query})
    return _gen_ans


def load_existing_jsonl(raw_jsonl: Path) -> dict:
    existing = {}
    if not raw_jsonl.exists():
        return existing
    txt = raw_jsonl.read_text(encoding="utf-8")
    dec = json.JSONDecoder()
    i, n = 0, len(txt)
    while i < n:
        while i < n and txt[i].isspace():
            i += 1
        if i >= n:
            break
        try:
            obj, idx = dec.raw_decode(txt, i)
            if isinstance(obj, dict) and "test_case_id" in obj:
                existing[obj["test_case_id"]] = obj
            i = idx
        except Exception:
            nl = txt.find("\n", i)
            i = nl + 1 if nl != -1 else n
    return existing


def run_mode_generate(mode: str, cases: list, raw_jsonl: Path) -> list:
    existing = load_existing_jsonl(raw_jsonl)

    orig_gen_node = agent_nodes.generate_node
    orig_grade_docs = agent_nodes.grade_documents_node
    orig_grade_gen = agent_edges.grade_generation_v_documents_and_question
    orig_gen_ans = local_rag.generate_answer
    orig_graph_gen = agent_graph.generate_node
    orig_graph_grade_docs = agent_graph.grade_documents_node
    orig_graph_grade_gen = agent_graph.grade_generation_v_documents_and_question
    orig_adv_gen_ans = baseline_adv.generate_answer
    orig_compute_rrf = local_rag.compute_weighted_rrf

    try:
        if mode == "proposed_full_5080":
            graph = create_agent_graph()
        elif mode == "proposed_strict_no_abstain":
            fn = make_strict_no_abstain_generate_node()
            agent_nodes.generate_node = fn
            agent_graph.generate_node = fn
            graph = create_agent_graph()
        elif mode == "advanced_strict_no_abstain":
            fn = make_strict_no_abstain_generate_answer()
            local_rag.generate_answer = fn
            baseline_adv.generate_answer = fn
            graph = None
        elif mode == "proposed_static_rrf_no_p2_no_gate":
            fn_p2 = lambda state: "useful"
            fn_gate = lambda state: {"web_fallback": False}
            agent_edges.grade_generation_v_documents_and_question = fn_p2
            agent_graph.grade_generation_v_documents_and_question = fn_p2
            agent_nodes.grade_documents_node = fn_gate
            agent_graph.grade_documents_node = fn_gate
            local_rag.compute_weighted_rrf = lambda doc_lists, weights, k=60: orig_compute_rrf(doc_lists, [0.5, 0.5], k=k)
            graph = create_agent_graph()
        else:
            raise ValueError(f"Unknown mode: {mode}")

        records = []
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        for i, tc in enumerate(cases, 1):
            tid = tc.get("test_case_id", f"TC_{i}")
            if tid in existing:
                records.append(existing[tid])
                continue
            q, gt, d = tc["question"], tc.get("ground_truth", ""), tc.get("domain", "it")
            print(f"[{mode} {i}/{len(cases)}] {tid} ({d})", flush=True)
            if mode == "advanced_strict_no_abstain":
                out = run_advanced_rag(q, domain=d)
            else:
                out = run_proposed_with_graph(graph, q, domain=d)

            rec = {
                "test_case_id": tid,
                "baseline": mode,
                "domain": d,
                "question": q,
                "ground_truth": gt,
                "answer": out.get("answer", "") or "",
                "contexts": out.get("contexts", []),
                "latency_sec": round(out["latency"], 3),
                "web_fallback": out.get("web_fallback", False),
                "expert_required": out.get("expert_required", False),
                "python_repl": out.get("python_repl", False),
                "retry_count": out.get("retry_count", 0),
            }
            with raw_jsonl.open("a", encoding="utf-8") as f:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            records.append(rec)
        return records
    finally:
        agent_nodes.generate_node = orig_gen_node
        agent_nodes.grade_documents_node = orig_grade_docs
        agent_edges.grade_generation_v_documents_and_question = orig_grade_gen
        local_rag.generate_answer = orig_gen_ans
        agent_graph.generate_node = orig_graph_gen
        agent_graph.grade_documents_node = orig_graph_grade_docs
        agent_graph.grade_generation_v_documents_and_question = orig_graph_grade_gen
        baseline_adv.generate_answer = orig_adv_gen_ans
        local_rag.compute_weighted_rrf = orig_compute_rrf


def run_mode_judge(mode: str, records: list, csv_path: Path) -> dict:
    # Support resuming partial judge CSV if interrupted
    done_rows = {}
    if csv_path.exists():
        with csv_path.open("r", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                done_rows[r["test_case_id"]] = {
                    "test_case_id": r["test_case_id"],
                    "baseline": r["baseline"],
                    "domain": r["domain"],
                    "latency_sec": float(r["latency_sec"]),
                    "answer_words": int(r["answer_words"]),
                    "has_mermaid": int(r.get("has_mermaid", 0)),
                    "question_token_coverage": float(r["question_token_coverage"]),
                    "faithfulness": float(r["faithfulness"]),
                    "answer_relevance": float(r["answer_relevance"]),
                    "refusal": int(r["refusal"]),
                    "web_fallback": r["web_fallback"] == "True",
                    "retry_count": int(r["retry_count"]),
                }

    rows = []
    fieldnames = [
        "test_case_id", "baseline", "domain", "latency_sec", "answer_words",
        "has_mermaid", "question_token_coverage", "faithfulness", "answer_relevance",
        "refusal", "web_fallback", "retry_count",
    ]
    if not csv_path.exists():
        with csv_path.open("w", newline="", encoding="utf-8") as f:
            csv.DictWriter(f, fieldnames=fieldnames).writeheader()

    for i, rec in enumerate(records, 1):
        tid = rec["test_case_id"]
        if tid in done_rows:
            rows.append(done_rows[tid])
            continue
        print(f"[Judge {mode} {i}/{len(records)}] {tid}", flush=True)
        m = compute_ragas_metrics(rec["question"], rec["contexts"], rec["answer"], rec["ground_truth"])
        ans = rec["answer"]
        is_ref = ("sorry" in ans.lower() or "do not contain" in ans.lower())
        has_mermaid = int("```mermaid" in ans.lower())
        row = {
            "test_case_id": tid,
            "baseline": mode,
            "domain": rec["domain"],
            "latency_sec": rec["latency_sec"],
            "answer_words": len(ans.split()),
            "has_mermaid": has_mermaid,
            "question_token_coverage": m["context_precision"],
            "faithfulness": m["faithfulness"],
            "answer_relevance": m["answer_relevance"],
            "refusal": int(is_ref),
            "web_fallback": rec["web_fallback"],
            "retry_count": rec["retry_count"],
        }
        with csv_path.open("a", newline="", encoding="utf-8") as f:
            csv.DictWriter(f, fieldnames=fieldnames).writerow(row)
        rows.append(row)

    return {
        "n": len(rows),
        "q_cov_mean": round(statistics.mean(r["question_token_coverage"] for r in rows), 4),
        "faithfulness_mean": round(statistics.mean(r["faithfulness"] for r in rows), 4),
        "faithfulness_std": round(statistics.stdev(r["faithfulness"] for r in rows), 4) if len(rows) > 1 else 0.0,
        "answer_relevance_mean": round(statistics.mean(r["answer_relevance"] for r in rows), 4),
        "answer_relevance_std": round(statistics.stdev(r["answer_relevance"] for r in rows), 4) if len(rows) > 1 else 0.0,
        "refusal_pct": round(100.0 * sum(r["refusal"] for r in rows) / len(rows), 2),
        "mermaid_pct": round(100.0 * sum(r["has_mermaid"] for r in rows) / len(rows), 2),
        "avg_words": round(statistics.mean(r["answer_words"] for r in rows), 1),
        "latency_mean_sec": round(statistics.mean(r["latency_sec"] for r in rows), 2),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--modes",
        nargs="+",
        default=[
            "proposed_full_5080",
            "proposed_strict_no_abstain",
            "advanced_strict_no_abstain",
            "proposed_static_rrf_no_p2_no_gate",
        ],
    )
    parser.add_argument("--limit", type=int, default=0, help="Limit queries for smoke testing (0 = all 500)")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    meta = collect_environment_metadata()
    (OUT_DIR / "v7_run_metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    cases = json.loads(TEST_CASES_PATH.read_text(encoding="utf-8"))
    if args.limit > 0:
        cases = cases[: args.limit]

    summary = {}
    for mode in args.modes:
        raw_jsonl = OUT_DIR / f"raw_{mode}.jsonl"
        csv_path = OUT_DIR / f"results_{mode}.csv"
        recs = run_mode_generate(mode, cases, raw_jsonl)
        summary[mode] = run_mode_judge(mode, recs, csv_path)

    (OUT_DIR / "v7_isolation_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("\n=== V7 ISOLATION SUMMARY ===")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()

