"""
Master Benchmark Runner for 5 Baselines vs Proposed Tiered Agentic RAG
Two-phase architecture (Phase 1: Generation with warm generator; Phase 2: Judging with warm independent judge)
to eliminate GPU/RAM model-swapping overhead and ensure accurate, resumable per-query CSV logs + bootstrap CI.
"""
import os
import sys
import json
import time
import csv
import math
import random
import argparse
from typing import Dict, Any, List

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from evaluate import compute_ragas_metrics
from baselines.baseline_naive_rag import run_naive_rag
from baselines.baseline_advanced_rag import run_advanced_rag
from baselines.baseline_crag import run_crag
from baselines.baseline_self_rag import run_self_rag
from baselines.baseline_adaptive_rag import run_adaptive_rag
from agent.graph import create_agent_graph

BASELINE_RUNNERS = {
    "naive": run_naive_rag,
    "advanced": run_advanced_rag,
    "crag": run_crag,
    "self_rag": run_self_rag,
    "adaptive": run_adaptive_rag
}

_AGENT_GRAPH = None

def get_agent_graph():
    global _AGENT_GRAPH
    if _AGENT_GRAPH is None:
        _AGENT_GRAPH = create_agent_graph()
    return _AGENT_GRAPH

def run_proposed_tiered_rag(question: str, domain: str = None, use_tavily: bool = True) -> Dict[str, Any]:
    """Runs the Proposed Tiered Self-Corrective Agentic RAG pipeline."""
    start_time = time.time()
    graph = get_agent_graph()

    initial_state = {
        "question": question,
        "chat_history": [],
        "preferred_domain": domain,
        "use_tavily": use_tavily,
        "retry_count": 0
    }

    import uuid
    config = {"configurable": {"thread_id": f"bench_{uuid.uuid4().hex[:8]}"}}
    result = graph.invoke(initial_state, config=config)
    latency = time.time() - start_time

    return {
        "answer": result.get("generation", ""),
        "contexts": result.get("documents", []),
        "latency": latency,
        "domain": result.get("domain", domain),
        "web_fallback": bool(result.get("web_fallback", False)),
        "expert_required": bool(result.get("expert_required", False)),
        "python_repl": bool(result.get("python_repl", False)),
        "retry_count": int(result.get("retry_count", 0)),
        "baseline": "Proposed_Tiered_Agentic_RAG"
    }

def generate_phase(baseline_name: str, eval_cases: List[Dict[str, Any]], raw_jsonl_path: str) -> List[Dict[str, Any]]:
    """Phase 1: Run generation/retrieval with warm generator model, with resume support."""
    existing = {}
    if os.path.exists(raw_jsonl_path):
        with open(raw_jsonl_path, "r", encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    rec = json.loads(line)
                    existing[rec["test_case_id"]] = rec

    os.makedirs(os.path.dirname(os.path.abspath(raw_jsonl_path)), exist_ok=True)
    records = []

    for i, tc in enumerate(eval_cases, 1):
        tc_id = tc.get("test_case_id", f"TC_{i}")
        if tc_id in existing:
            records.append(existing[tc_id])
            continue

        q = tc["question"]
        gt = tc.get("ground_truth", "")
        d = tc.get("domain", "it")
        print(f"[Gen {i}/{len(eval_cases)}] {baseline_name.upper()} | {tc_id} ({d}): '{q[:50]}...'")

        if baseline_name == "proposed":
            out = run_proposed_tiered_rag(q, domain=d, use_tavily=True)
        else:
            out = BASELINE_RUNNERS[baseline_name](q, domain=d)

        rec = {
            "test_case_id": tc_id,
            "baseline": out.get("baseline", baseline_name),
            "domain": d,
            "question": q,
            "ground_truth": gt,
            "answer": out.get("answer", "") or "",
            "contexts": out.get("contexts", []),
            "latency_sec": round(out["latency"], 3),
            "web_fallback": out.get("web_fallback", out.get("web_triggered", False)),
            "expert_required": out.get("expert_required", False),
            "python_repl": out.get("python_repl", False),
            "retry_count": out.get("retry_count", 0),
            "complexity_or_verdict": out.get("complexity", out.get("verdict", ""))
        }
        with open(raw_jsonl_path, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")
        records.append(rec)

    return records

def judge_phase(baseline_name: str, raw_records: List[Dict[str, Any]], csv_path: str) -> List[Dict[str, Any]]:
    """Phase 2: Evaluate all saved responses using the warm independent judge model."""
    results = []
    for i, rec in enumerate(raw_records, 1):
        print(f"[Judge {i}/{len(raw_records)}] {baseline_name.upper()} | {rec['test_case_id']}")
        metrics = compute_ragas_metrics(rec["question"], rec["contexts"], rec["answer"], rec["ground_truth"])
        ans_text = rec["answer"]
        row = {
            "test_case_id": rec["test_case_id"],
            "baseline": rec["baseline"],
            "domain": rec["domain"],
            "latency_sec": rec["latency_sec"],
            "answer_words": len(ans_text.split()),
            "question_token_coverage": metrics["context_precision"],
            "gt_token_coverage": metrics["context_recall"],
            "faithfulness": metrics["faithfulness"],
            "answer_relevance": metrics["answer_relevance"],
            "web_fallback": rec["web_fallback"],
            "expert_required": rec["expert_required"],
            "python_repl": rec["python_repl"],
            "retry_count": rec["retry_count"],
            "complexity_or_verdict": rec["complexity_or_verdict"],
            "answer_snippet": ans_text[:150].replace("\n", " ")
        }
        results.append(row)

    if results:
        os.makedirs(os.path.dirname(os.path.abspath(csv_path)), exist_ok=True)
        with open(csv_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(results[0].keys()))
            writer.writeheader()
            writer.writerows(results)

    n = max(1, len(results))
    print(f"\n--- SUMMARY: {baseline_name.upper()} (N={len(results)}) ---")
    print(f"Avg Latency:           {sum(r['latency_sec'] for r in results)/n:.2f} s")
    print(f"Avg Answer Words:      {sum(r['answer_words'] for r in results)/n:.1f}")
    print(f"Avg Faithfulness:      {sum(r['faithfulness'] for r in results)/n:.3f}")
    print(f"Avg Answer Relevance:  {sum(r['answer_relevance'] for r in results)/n:.3f}")
    print(f"Avg Q-Token Cov:       {sum(r['question_token_coverage'] for r in results)/n:.3f}")
    print(f"Avg GT-Token Cov:      {sum(r['gt_token_coverage'] for r in results)/n:.3f}")
    print(f"Saved CSV: {csv_path}")
    return results

def mean_std(vals: List[float]):
    n = len(vals)
    if n == 0:
        return 0.0, 0.0
    m = sum(vals) / n
    var = sum((x - m) ** 2 for x in vals) / max(1, n - 1)
    return m, math.sqrt(var)

def paired_bootstrap_ci(prop_vals: List[float], base_vals: List[float], n_boot: int = 2000, seed: int = 42):
    rng = random.Random(seed)
    n = min(len(prop_vals), len(base_vals))
    if n == 0:
        return 0.0, 0.0, 0.0
    diffs = []
    for _ in range(n_boot):
        idxs = [rng.randrange(n) for _ in range(n)]
        d = sum(prop_vals[i] - base_vals[i] for i in idxs) / n
        diffs.append(d)
    diffs.sort()
    mean_diff = sum(prop_vals[i] - base_vals[i] for i in range(n)) / n
    lo = diffs[int(0.025 * n_boot)]
    hi = diffs[int(0.975 * n_boot)]
    return mean_diff, lo, hi

def generate_summary_report(results_by_baseline: Dict[str, List[Dict[str, Any]]], out_dir: str):
    """Computes mean, std, routing statistics, and paired bootstrap 95% CI vs Proposed."""
    summary = {}
    metrics_keys = ["question_token_coverage", "gt_token_coverage", "faithfulness", "answer_relevance", "latency_sec", "answer_words"]
    for b, rows in results_by_baseline.items():
        if not rows:
            continue
        b_stat = {"n": len(rows)}
        for k in metrics_keys:
            m, s = mean_std([float(r[k]) for r in rows])
            b_stat[k] = {"mean": round(m, 4), "std": round(s, 4)}
        b_stat["routing"] = {
            "web_fallback_count": sum(1 for r in rows if str(r.get("web_fallback", "")).lower() == "true" or r.get("web_fallback") is True),
            "expert_required_count": sum(1 for r in rows if str(r.get("expert_required", "")).lower() == "true" or r.get("expert_required") is True),
            "python_repl_count": sum(1 for r in rows if str(r.get("python_repl", "")).lower() == "true" or r.get("python_repl") is True),
            "retry_gt0_count": sum(1 for r in rows if int(r.get("retry_count", 0)) > 0),
        }
        summary[b] = b_stat

    if "proposed" in results_by_baseline and results_by_baseline["proposed"]:
        prop_rows = results_by_baseline["proposed"]
        prop_faith = [float(r["faithfulness"]) for r in prop_rows]
        prop_rel = [float(r["answer_relevance"]) for r in prop_rows]
        for b, rows in results_by_baseline.items():
            if b == "proposed" or not rows:
                continue
            df, fl, fh = paired_bootstrap_ci(prop_faith, [float(r["faithfulness"]) for r in rows])
            dr, rl, rh = paired_bootstrap_ci(prop_rel, [float(r["answer_relevance"]) for r in rows])
            summary[b]["vs_proposed_bootstrap_95ci"] = {
                "faithfulness_diff": {"mean": round(df, 4), "ci_low": round(fl, 4), "ci_high": round(fh, 4)},
                "answer_relevance_diff": {"mean": round(dr, 4), "ci_low": round(rl, 4), "ci_high": round(rh, 4)},
            }

    json_path = os.path.join(out_dir, "summary_metrics.json")
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    md_lines = [
        "# Benchmark Summary Report",
        "",
        "| System | N | Q-Token Cov | GT-Token Cov | Faithfulness | Answer Rel. | Latency (s) | Avg Words |",
        "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |"
    ]
    for b in ["naive", "advanced", "crag", "self_rag", "adaptive", "proposed"]:
        if b in summary:
            s = summary[b]
            md_lines.append(
                f"| {b} | {s['n']} | "
                f"{s['question_token_coverage']['mean']:.2f} ± {s['question_token_coverage']['std']:.2f} | "
                f"{s['gt_token_coverage']['mean']:.2f} ± {s['gt_token_coverage']['std']:.2f} | "
                f"{s['faithfulness']['mean']:.2f} ± {s['faithfulness']['std']:.2f} | "
                f"{s['answer_relevance']['mean']:.2f} ± {s['answer_relevance']['std']:.2f} | "
                f"{s['latency_sec']['mean']:.2f} ± {s['latency_sec']['std']:.2f} | "
                f"{s['answer_words']['mean']:.1f} |"
            )
    md_path = os.path.join(out_dir, "summary_table.md")
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md_lines) + "\n")
    print(f"\nSaved statistical summary to: {json_path} and {md_path}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", choices=["naive", "advanced", "crag", "self_rag", "adaptive", "proposed", "all"], default="all")
    parser.add_argument("--domains", choices=["all", "stem"], default="all")
    parser.add_argument("--samples", type=int, default=500)
    parser.add_argument("--phase", choices=["generate", "judge", "both"], default="both")
    parser.add_argument("--out_dir", type=str, default=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "benchmark_results"))
    args = parser.parse_args()

    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(os.path.join(base_dir, "test_cases.json"), "r", encoding="utf-8") as f:
        all_cases = json.load(f)

    if args.domains == "stem":
        eval_cases = [c for c in all_cases if c.get("domain") in ["it", "physics", "math", "electronics"]][:args.samples]
    else:
        eval_cases = all_cases[:args.samples]

    print(f"Benchmark target: {len(eval_cases)} queries (domains={args.domains})")
    targets = ["naive", "advanced", "crag", "self_rag", "adaptive", "proposed"] if args.baseline == "all" else [args.baseline]

    raw_by_baseline = {}
    if args.phase in ["generate", "both"]:
        for b in targets:
            raw_path = os.path.join(args.out_dir, f"raw_{b}.jsonl")
            raw_by_baseline[b] = generate_phase(b, eval_cases, raw_path)

    results_by_baseline = {}
    if args.phase in ["judge", "both"]:
        for b in targets:
            raw_path = os.path.join(args.out_dir, f"raw_{b}.jsonl")
            if b not in raw_by_baseline:
                with open(raw_path, "r", encoding="utf-8") as f:
                    raw_by_baseline[b] = [json.loads(line) for line in f if line.strip()]
            csv_path = os.path.join(args.out_dir, f"results_{b}.csv")
            results_by_baseline[b] = judge_phase(b, raw_by_baseline[b], csv_path)
        if len(results_by_baseline) > 1:
            generate_summary_report(results_by_baseline, args.out_dir)
