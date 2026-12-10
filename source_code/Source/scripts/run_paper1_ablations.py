"""
Paper 1 Ablation & Prompt-Swap Runner for RTX 5070 (Resumable 2-Phase: Generate -> Judge).
Runs:
  1. proposed_abstain_prompt   : Proposed graph using baseline abstention instruction
  2. advanced_no_abstain_prompt: Advanced RAG using Proposed non-abstaining prompt
  3. proposed_no_phase2        : Proposed graph with Phase 2 verification disabled
  4. proposed_no_gate          : Proposed graph with Phase 1 S_rel gate disabled
"""
import argparse
import csv
import json
import os
import random
import statistics
import sys
import time
import uuid
from pathlib import Path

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

OUT_DIR = SOURCE_ROOT / "benchmark_results" / "ablations"
TEST_CASES_PATH = SOURCE_ROOT / "test_cases.json"

ABSTAIN_TEMPLATE = """You are a professional scientific assistant. Use the following [CONTEXT] to answer the user's [QUESTION].

MANDATORY RULES:
1. Only use the information provided in the [CONTEXT]. Do not invent external knowledge.
2. If the [CONTEXT] does not contain enough information, state: "I'm sorry, the provided documents do not contain enough information to answer this question."
3. Your answer must be clear, structured, and highly accurate.
4. Provide citations (filename and page number) whenever possible.

[CONTEXT]:
{context}

[QUESTION]:
{question}

[ANSWER]:
"""

NON_ABSTAIN_TEMPLATE = """You are a professional technical assistant. Answer the [QUESTION] based on the provided [CONTEXT].

MANDATORY RULES:
1. BE DETAILED AND COMPREHENSIVE. You MUST provide a long, fully developed, and rich textual explanation answering the question in detail.
2. Do not repeat information redundantly, but ensure the topic is thoroughly explained.
3. Return ONLY the final answer content.

[CONTEXT]:
{context}

[QUESTION]:
{query}

[ANSWER]:
"""


def run_proposed_with_graph(graph, question: str, domain: str):
    t0 = time.time()
    state = {
        "question": question,
        "chat_history": [],
        "preferred_domain": domain,
        "use_tavily": True,
        "retry_count": 0,
    }
    cfg = {"configurable": {"thread_id": f"abl_{uuid.uuid4().hex[:8]}"}}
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


def make_abstain_generate_node():
    def _gen(state):
        docs = "\n\n".join(state.get("documents", []))
        prompt = ChatPromptTemplate.from_template(ABSTAIN_TEMPLATE)
        chain = prompt | agent_nodes.llm | StrOutputParser()
        ans = chain.invoke({"context": docs, "question": state["question"]})
        return {
            "generation": ans,
            "retry_count": int(state.get("retry_count", 0)) + 1,
        }
    return _gen


def make_non_abstain_generate_answer():
    def _gen_ans(query: str, context: str) -> str:
        if not local_rag.llm:
            return "LLM not initialized."
        prompt = ChatPromptTemplate.from_template(NON_ABSTAIN_TEMPLATE)
        chain = prompt | local_rag.llm | StrOutputParser()
        return chain.invoke({"query": query, "context": context})
    return _gen_ans


def run_mode_generate(mode: str, cases: list, raw_jsonl: Path) -> list:
    existing = {}
    if raw_jsonl.exists():
        for ln in raw_jsonl.read_text(encoding="utf-8").splitlines():
            if ln.strip():
                r = json.loads(ln)
                existing[r["test_case_id"]] = r

    orig_gen_node = agent_nodes.generate_node
    orig_grade_docs = agent_nodes.grade_documents_node
    orig_grade_gen = agent_edges.grade_generation_v_documents_and_question
    orig_gen_ans = local_rag.generate_answer
    orig_graph_gen = agent_graph.generate_node
    orig_graph_grade_docs = agent_graph.grade_documents_node
    orig_graph_grade_gen = agent_graph.grade_generation_v_documents_and_question
    orig_adv_gen_ans = baseline_adv.generate_answer

    try:
        if mode == "proposed_abstain_prompt":
            fn = make_abstain_generate_node()
            agent_nodes.generate_node = fn
            agent_graph.generate_node = fn
            graph = create_agent_graph()
        elif mode == "proposed_no_phase2":
            fn = lambda state: "useful"
            agent_edges.grade_generation_v_documents_and_question = fn
            agent_graph.grade_generation_v_documents_and_question = fn
            graph = create_agent_graph()
        elif mode == "proposed_no_gate":
            fn = lambda state: {"web_fallback": False}
            agent_nodes.grade_documents_node = fn
            agent_graph.grade_documents_node = fn
            graph = create_agent_graph()
        elif mode == "advanced_no_abstain_prompt":
            fn = make_non_abstain_generate_answer()
            local_rag.generate_answer = fn
            baseline_adv.generate_answer = fn
            graph = None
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
            print(f"[{mode} {i}/{len(cases)}] {tid} ({d})")
            if mode == "advanced_no_abstain_prompt":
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


def run_mode_judge(mode: str, records: list, csv_path: Path) -> dict:
    rows = []
    for i, rec in enumerate(records, 1):
        print(f"[Judge {mode} {i}/{len(records)}] {rec['test_case_id']}")
        m = compute_ragas_metrics(rec["question"], rec["contexts"], rec["answer"], rec["ground_truth"])
        ans = rec["answer"]
        is_ref = ("sorry" in ans.lower() or "do not contain" in ans.lower())
        rows.append({
            "test_case_id": rec["test_case_id"],
            "baseline": mode,
            "domain": rec["domain"],
            "latency_sec": rec["latency_sec"],
            "answer_words": len(ans.split()),
            "question_token_coverage": m["context_precision"],
            "faithfulness": m["faithfulness"],
            "answer_relevance": m["answer_relevance"],
            "refusal": int(is_ref),
            "web_fallback": rec["web_fallback"],
            "retry_count": rec["retry_count"],
        })

    with csv_path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)

    return {
        "n": len(rows),
        "q_cov_mean": round(statistics.mean(r["question_token_coverage"] for r in rows), 4),
        "faithfulness_mean": round(statistics.mean(r["faithfulness"] for r in rows), 4),
        "faithfulness_std": round(statistics.stdev(r["faithfulness"] for r in rows), 4) if len(rows) > 1 else 0.0,
        "answer_relevance_mean": round(statistics.mean(r["answer_relevance"] for r in rows), 4),
        "answer_relevance_std": round(statistics.stdev(r["answer_relevance"] for r in rows), 4) if len(rows) > 1 else 0.0,
        "refusal_pct": round(100.0 * sum(r["refusal"] for r in rows) / len(rows), 2),
        "avg_words": round(statistics.mean(r["answer_words"] for r in rows), 1),
        "latency_mean_sec": round(statistics.mean(r["latency_sec"] for r in rows), 2),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--modes",
        nargs="+",
        default=[
            "proposed_abstain_prompt",
            "advanced_no_abstain_prompt",
            "proposed_no_phase2",
            "proposed_no_gate",
        ],
    )
    parser.add_argument("--limit", type=int, default=0, help="Optional limit for smoke testing (0 = all 500)")
    args = parser.parse_args()

    cases = json.loads(TEST_CASES_PATH.read_text(encoding="utf-8"))
    if args.limit > 0:
        cases = cases[: args.limit]

    summary = {}
    for mode in args.modes:
        raw_jsonl = OUT_DIR / f"raw_{mode}.jsonl"
        csv_path = OUT_DIR / f"results_{mode}.csv"
        recs = run_mode_generate(mode, cases, raw_jsonl)
        summary[mode] = run_mode_judge(mode, recs, csv_path)

    (OUT_DIR / "ablation_summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print("\n=== ABLATION SUMMARY ===")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()

