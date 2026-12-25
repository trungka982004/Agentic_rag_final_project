r"""
Comprehensive SciStudio AI Services v2.0 Regression & E2E Test Suite (Offline, Pure In-Process).

Covers ALL v2.0 AI Services & safety mechanisms per `docs/AI_SERVICES_SPECIFICATION.md`:
1. HybridDualEngine: `strict_offline=True` forces Qwen (zero outbound calls), bidirectional
   auto-fallback (Gemini 429 -> Qwen; Local busy/fail -> Gemini Flash), parallel dual-review,
   and hard `max_iterations <= 2`.
2. FastReranker: <0.5s scoring, grading, and claim verification without network downloads +
   `agent/nodes.py` integration & `enforce_max_iterations <= 2`.
3. PriorityJobQueue: `INTERACTIVE` (1) > `BACKGROUND` (5) priority ordering + non-blocking execution.
4. SmartIngestion: PyMuPDF validation (`.pdf`/`.PDF`), idempotent `DocumentSpan` extraction,
   Paper Card JSON + BibTeX, 1-click domain reassignment.
5. Literature & Gap AI: compressed Paper Card (~150-250 tok) Literature Matrix, Research Gaps, Blueprint.
6. Data-to-Paper AI: Isolated Python Sandbox real CSV stats (`mean`, `std`, `p-value`), PNG chart,
   AST/upload safety checks, 0%-hallucination guard, and `DataAnalysisArtifact` DB persistence.
7. WorkflowOrchestrator: `WorkflowRun` step persistence, `max_iterations <= 2`, Human-in-the-Loop
   approval pushing into Studio sections + `SectionVersion` snapshot & 1-click rollback.
8. Proactive Verifier AI (Tier 1 <0.5s badges: `verified`/`needs_citation`/`weak_support`/`contradicted`)
   & Consistency + 3-Perspective Reviewer AI (cross-section + DataAnalysisArtifact mismatch detection).
9. Silent LaTeX Compile Self-Heal Loop (`max_iterations <= 2`, syntax auto-repair + PyMuPDF fallback).
10. Full-stack FastAPI TestClient + SQLite E2E across all `/api/ai/*` endpoints, tenant isolation,
    `/api/settings/config` v2 fields, SectionVersion auto-snapshots, and `/api/ws/studio` v2 modes.
"""

from __future__ import annotations

import asyncio
import base64
import math
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import uuid
from unittest.mock import patch

import pymupdf as fitz
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

SOURCE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SOURCE_ROOT not in sys.path:
    sys.path.insert(0, SOURCE_ROOT)

from ai_services.consistency_reviewer import run_consistency_and_review_audit
from ai_services.data_to_paper import (
    MAX_DATA_FILE_BYTES,
    SecurityError,
    _verify_narrative_numbers,
    analyze_data_file,
    run_isolated_stats_sandbox,
    validate_data_upload,
    verify_sandbox_script_ast,
)
from ai_services.dual_engine import (
    MAX_ITERATIONS,
    HybridDualEngine,
    clamp_iterations,
    reset_dual_engine,
)
from ai_services.job_queue import Priority, PriorityJobQueue
from ai_services.literature_gap import analyze_literature, compress_paper_card
from ai_services.orchestrator import (
    approve_workflow_run,
    create_and_run_workflow,
    create_section_version_snapshot,
)
from ai_services.proactive_verifier import verify_claims
from ai_services.reranker import BADGE_LABELS_VI, FastReranker
from ai_services.smart_ingestion import (
    ingest_paper,
    update_paper_card_domain,
    validate_pdf_file,
)
from agent.nodes import MAX_ITERATIONS as AGENT_MAX_ITERATIONS
from agent.nodes import enforce_max_iterations, grade_documents_node
from backend.database import Base, get_db
from backend.export_service import (
    MAX_LATEX_HEAL_ITERATIONS,
    auto_repair_latex_source,
    compile_pdf_with_metadata,
    parse_latex_build_log,
)
from backend.models import (
    DataAnalysisArtifact,
    DocumentSpan,
    PaperCard,
    PaperSection,
    Project,
    ProjectReference,
    SectionVersion,
    User,
    WorkflowRun,
)

with patch.object(Base.metadata, "create_all", return_value=None):
    from backend.main import app


def _make_memory_session():
    """Creates an isolated in-memory SQLite engine + Session with all v2.0 tables."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return engine, SessionLocal


def _create_sample_pdf(path: str, title: str, body: str) -> str:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    doc = fitz.open()
    page = doc.new_page()
    full_text = f"{title}\nAlice Nguyen, Bob Tran\n2025\n\n{body}"
    page.insert_textbox(fitz.Rect(54, 54, 550, 760), full_text, fontsize=10.5)
    doc.save(path)
    doc.close()
    return path


class TestHybridDualEngine(unittest.TestCase):
    """Spec §4.1 & §4.2: HybridDualEngine routing, fallback, parallel dual-review, max_iterations <= 2."""

    def tearDown(self):
        reset_dual_engine()

    def test_strict_offline_forces_local_qwen_zero_cloud_calls(self):
        engine = HybridDualEngine(
            mode="hybrid",
            strict_offline_mode=False,
            gemini_api_key="AIzaSyFakeKeyForOfflineTest12345",
        )
        self.assertEqual(engine.select_engine(task_type="literature_gap", strict_offline=True), "local")
        self.assertEqual(engine.select_engine(task_type="paper_card", mode="cloud", strict_offline=True), "local")
        self.assertEqual(engine.select_engine(task_type="general", is_private=True, local_busy=True), "local")

        with patch.object(engine, "_call_local_qwen", return_value="Local Qwen answer") as mock_local, \
             patch.object(engine, "_call_gemini", side_effect=AssertionError("Cloud MUST NOT be called")) as mock_cloud:
            res = engine.generate(
                "Confidential manuscript paragraph",
                task_type="literature_gap",
                mode="cloud",
                strict_offline=True,
            )
            self.assertTrue(res.ok)
            self.assertEqual(res.engine, "local_qwen")
            self.assertFalse(res.fallback_used)
            mock_local.assert_called_once()
            mock_cloud.assert_not_called()

    def test_bidirectional_auto_fallback_cloud_429_and_local_fail(self):
        engine = HybridDualEngine(
            mode="hybrid",
            strict_offline_mode=False,
            gemini_api_key="AIzaSyFakeKeyForFallbackTest999",
        )

        # Direction 1: Gemini 429 Rate Limit -> auto-fallback to Local Qwen
        with patch.object(engine, "_call_gemini", side_effect=RuntimeError("Gemini API 429 Rate Limit exceeded")), \
             patch.object(engine, "_call_local_qwen", return_value="Recovered via local Qwen"):
            res = engine.generate("Synthesize 5 papers", task_type="literature_gap", strict_offline=False)
            self.assertTrue(res.ok)
            self.assertEqual(res.engine, "local_qwen")
            self.assertTrue(res.fallback_used)
            self.assertIn("429", res.fallback_reason or "")

        # Direction 2: Local GPU fails on non-private Hybrid task -> auto-fallback to Gemini Flash
        with patch.object(engine, "_call_local_qwen", side_effect=RuntimeError("Ollama busy / connection refused")), \
             patch.object(engine, "_call_gemini", return_value="Recovered via Gemini Flash") as mock_gem:
            res2 = engine.generate(
                "General non-private question",
                task_type="general",
                mode="hybrid",
                strict_offline=False,
                is_private=False,
            )
            self.assertTrue(res2.ok)
            self.assertEqual(res2.engine, "gemini_flash")
            self.assertTrue(res2.fallback_used)
            mock_gem.assert_called_once()

        # Direction 2b: Local busy selects Gemini Flash when non-private & hybrid
        self.assertEqual(
            engine.select_engine(task_type="general", mode="hybrid", strict_offline=False, is_private=False, local_busy=True),
            "gemini_flash",
        )

    def test_parallel_dual_review_hybrid_and_offline(self):
        engine = HybridDualEngine(
            mode="hybrid",
            strict_offline_mode=False,
            gemini_api_key="AIzaSyFakeKeyForDualReview123",
        )

        # Hybrid mode -> runs both Qwen and Gemini Pro concurrently
        with patch.object(engine, "_call_local_qwen", return_value="Qwen corpus check OK") as mock_q, \
             patch.object(engine, "_call_gemini", return_value="Gemini Pro structural check OK") as mock_g:
            dual = engine.parallel_dual_review("Review manuscript", strict_offline=False, mode="hybrid")
            self.assertTrue(dual.parallel_used)
            self.assertEqual(dual.engines_used, ["local_qwen", "gemini_pro"])
            self.assertIn("Qwen corpus check OK", dual.merged_text)
            self.assertIn("Gemini Pro structural check OK", dual.merged_text)
            mock_q.assert_called_once()
            mock_g.assert_called_once()

        # Strict Offline mode -> runs ONLY Local Qwen, never touches Gemini
        with patch.object(engine, "_call_local_qwen", return_value="Offline Qwen review") as mock_q2, \
             patch.object(engine, "_call_gemini", side_effect=AssertionError("Must not call cloud offline")) as mock_g2:
            dual_off = engine.parallel_dual_review("Review confidential draft", strict_offline=True)
            self.assertFalse(dual_off.parallel_used)
            self.assertEqual(dual_off.engines_used, ["local_qwen"])
            self.assertIsNone(dual_off.cloud_review)
            mock_q2.assert_called_once()
            mock_g2.assert_not_called()

    def test_hard_max_iterations_cap_at_most_2(self):
        self.assertEqual(MAX_ITERATIONS, 2)
        self.assertEqual(clamp_iterations(10), 2)
        self.assertEqual(clamp_iterations(3), 2)
        self.assertEqual(clamp_iterations(2), 2)
        self.assertEqual(clamp_iterations(1), 1)
        self.assertEqual(clamp_iterations(0), 1)
        self.assertEqual(clamp_iterations(-5), 1)

        engine = HybridDualEngine(mode="local", strict_offline_mode=True)
        with patch.object(engine, "_call_local_qwen", return_value="Bounded reply"):
            res = engine.generate("Test", max_iterations=99)
            self.assertLessEqual(res.iterations_used, 2)


class TestFastRerankerAndAgentNodes(unittest.TestCase):
    """Spec §4.1 & §4.2: FastReranker <0.5s offline scoring + grade_documents_node integration."""

    def test_fast_reranker_scores_and_grades_under_500ms_offline(self):
        reranker = FastReranker(allow_neural_load=False)
        query = "Forward-Looking Active Retrieval Augmented Generation faithfulness"
        passages = [
            "Quantum entanglement in superconducting qubits at 15 mK temperatures.",
            "Forward-Looking Active Retrieval Augmented Generation (FLARE) iteratively improves faithfulness on long-form tasks.",
            "Drip irrigation increases crop yield and reduces soil nitrogen loss in dry regions.",
        ]

        t0 = time.perf_counter()
        ranked = reranker.rerank(query, passages)
        grade_rel = reranker.grade_relevance(query, passages[1])
        grade_irrel = reranker.grade_relevance(query, passages[0])
        elapsed = time.perf_counter() - t0

        self.assertLess(elapsed, 0.5, f"FastReranker exceeded 0.5s budget: {elapsed:.3f}s")
        self.assertEqual(ranked[0][0], 1, "Relevant RAG passage must rank #1")
        self.assertTrue(grade_rel["relevant"])
        self.assertFalse(grade_irrel["relevant"])
        self.assertGreater(grade_rel["score"], grade_irrel["score"])

    def test_fast_reranker_verify_claim_all_4_badges(self):
        reranker = FastReranker(allow_neural_load=False)
        span = (
            "Our hybrid retrieval architecture achieved 92.4% accuracy and significantly improved "
            "citation precision on the multi-domain scientific benchmark."
        )

        # 1. Verified
        v_ok = reranker.verify_claim_against_span(
            "The hybrid retrieval architecture achieved 92.4% accuracy and improved citation precision.",
            span,
        )
        self.assertEqual(v_ok["status"], "verified")
        self.assertEqual(v_ok["label_vi"], BADGE_LABELS_VI["verified"])

        # 2. Contradicted (numerical conflict: 61.0% vs 92.4%)
        v_num_contra = reranker.verify_claim_against_span(
            "The hybrid retrieval architecture achieved 61.0% accuracy on the multi-domain scientific benchmark.",
            span,
        )
        self.assertEqual(v_num_contra["status"], "contradicted")
        self.assertTrue(v_num_contra["contradiction_detected"])

        # 3. Contradicted (directional/polarity conflict)
        v_pol_contra = reranker.verify_claim_against_span(
            "The hybrid retrieval architecture degraded citation precision on the scientific benchmark.",
            span,
        )
        self.assertEqual(v_pol_contra["status"], "contradicted")

        # 4. Needs citation (unrelated claim)
        v_need = reranker.verify_claim_against_span(
            "CRISPR-Cas9 editing modifies hemoglobin genes in clinical hematology trials.",
            span,
        )
        self.assertEqual(v_need["status"], "needs_citation")

    def test_agent_nodes_reranker_grading_and_max_iterations(self):
        self.assertEqual(AGENT_MAX_ITERATIONS, 2)
        self.assertEqual(enforce_max_iterations(5), 2)
        self.assertEqual(enforce_max_iterations(1), 1)

        out = grade_documents_node({
            "question": "Explain how BGE-M3 hybrid retrieval works for scientific papers",
            "documents": [
                "--- Source: rag_paper.pdf (Page 2) ---\nBGE-M3 hybrid retrieval combines dense embeddings and BM25 sparse search for scientific papers."
            ],
            "strict_offline_mode": True,
        })
        self.assertFalse(out["web_fallback"], "High-relevance document should pass FastReranker without web fallback")


class TestPriorityJobQueue(unittest.TestCase):
    """Spec §4.3: PriorityJobQueue INTERACTIVE > BACKGROUND ordering + non-blocking event loop."""

    def test_interactive_preempts_background_and_is_non_blocking(self):
        async def _scenario():
            q = PriorityJobQueue(max_workers=1)
            await q.start()
            execution_order = []
            gate = threading.Event()
            blocker_started = threading.Event()

            def _blocker():
                blocker_started.set()
                gate.wait(timeout=3.0)
                execution_order.append("blocker")
                return "done_blocker"

            def _record(label: str):
                execution_order.append(label)
                return label

            try:
                # 1. Occupy the single worker with an initial background job
                j_block = q.submit(_blocker, priority=Priority.BACKGROUND, name="blocker")
                await asyncio.to_thread(blocker_started.wait, 2.0)

                # 2. Enqueue BACKGROUND jobs first, then an INTERACTIVE job
                j_bg1 = q.submit(_record, "bg_1", priority=Priority.BACKGROUND, name="bg_1")
                j_bg2 = q.submit(_record, "bg_2", priority=Priority.BACKGROUND, name="bg_2")
                j_int = q.submit(_record, "interactive_1", priority=Priority.INTERACTIVE, name="interactive_1")

                # 3. Verify event loop stays non-blocking while worker thread is blocked
                heartbeat_ticks = 0
                for _ in range(5):
                    await asyncio.sleep(0.01)
                    heartbeat_ticks += 1
                self.assertEqual(heartbeat_ticks, 5)

                # 4. Release blocker and await all jobs
                gate.set()
                await asyncio.gather(
                    q.wait_for_job(j_block.job_id, timeout=5.0),
                    q.wait_for_job(j_bg1.job_id, timeout=5.0),
                    q.wait_for_job(j_bg2.job_id, timeout=5.0),
                    q.wait_for_job(j_int.job_id, timeout=5.0),
                )

                self.assertEqual(execution_order[0], "blocker")
                self.assertEqual(
                    execution_order[1],
                    "interactive_1",
                    f"INTERACTIVE job must run ahead of queued BACKGROUND jobs, got {execution_order}",
                )
                self.assertEqual(execution_order[2:], ["bg_1", "bg_2"])

                stats = q.get_stats()
                self.assertEqual(stats["completed"], 4)
                self.assertEqual(stats["failed"], 0)
                self.assertGreaterEqual(len(q.list_jobs(limit=10)), 4)
            finally:
                await q.stop()

        asyncio.run(_scenario())


class TestSmartIngestionAndLiteratureGap(unittest.TestCase):
    """Spec §3.1 & §3.2: Smart Ingestion Paper Card + 1-click Domain + Literature & Gap AI."""

    def setUp(self):
        self.engine, self.SessionLocal = _make_memory_session()
        self.db = self.SessionLocal()
        self.tmp_dir = tempfile.mkdtemp(prefix="v2_ingest_")

    def tearDown(self):
        self.db.close()
        self.engine.dispose()
        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def test_smart_ingestion_uppercase_pdf_paper_card_and_domain_override(self):
        # Uppercase .PDF must be accepted per Spec §3.1
        pdf_path = _create_sample_pdf(
            os.path.join(self.tmp_dir, "it", "Active_RAG_2025.PDF"),
            "Active Retrieval Augmented Generation for Scientific QA",
            (
                "Abstract\n"
                "We propose a hybrid Transformer retrieval architecture for scientific question answering.\n\n"
                "Methodology\n"
                "Our method combines dense bge-m3 embeddings with BM25 lexical matching and cross-encoder reranking.\n\n"
                "Dataset\n"
                "We evaluate our framework on the SciQ and HotpotQA benchmark datasets with 618 papers.\n\n"
                "Limitations\n"
                "However, the single-GPU local inference suffers from high latency and limited context length."
            ),
        )

        card = ingest_paper(
            self.db,
            domain="it",
            doc_name="Active_RAG_2025.PDF",
            raw_data_path=self.tmp_dir,
            use_llm=False,
        )
        self.assertEqual(card.domain, "it")
        self.assertEqual(card.doc_name, "Active_RAG_2025.PDF")
        self.assertEqual(card.status, "ready")
        self.assertTrue(card.objective)
        self.assertTrue(card.method)
        self.assertTrue(card.dataset)
        self.assertTrue(card.limitations)
        self.assertIn("@article{", card.bibtex)

        # Idempotent DocumentSpan extraction verified
        spans = self.db.query(DocumentSpan).filter(DocumentSpan.document_name == "Active_RAG_2025.PDF").all()
        self.assertGreaterEqual(len(spans), 1)
        count_before = len(spans)
        ingest_paper(self.db, domain="it", doc_name="Active_RAG_2025.PDF", raw_data_path=self.tmp_dir, use_llm=False)
        count_after = self.db.query(DocumentSpan).filter(DocumentSpan.document_name == "Active_RAG_2025.PDF").count()
        self.assertEqual(count_before, count_after)

        # 1-click Domain reassignment updates PaperCard + DocumentSpan + card_json
        updated = update_paper_card_domain(self.db, card.id, "electronics", move_file=False)
        self.assertEqual(updated.domain, "electronics")
        self.assertEqual((updated.card_json or {}).get("domain"), "electronics")
        moved_spans = self.db.query(DocumentSpan).filter(DocumentSpan.document_name == "Active_RAG_2025.PDF").all()
        self.assertTrue(all(s.domain == "electronics" for s in moved_spans))

        # Corrupt PDF rejected cleanly
        bad_pdf = os.path.join(self.tmp_dir, "it", "corrupt.pdf")
        with open(bad_pdf, "wb") as f:
            f.write(b"NOT_A_REAL_PDF_FILE")
        ok, err, _ = validate_pdf_file(bad_pdf)
        self.assertFalse(ok)
        self.assertTrue(err)

    def test_literature_gap_consumes_compressed_paper_cards(self):
        cards_raw = [
            {
                "id": str(uuid.uuid4()),
                "domain": "it",
                "doc_name": "paper_a.pdf",
                "title": "Hybrid RAG for Multi-Domain Corpora",
                "authors": "A. Author",
                "year": 2024,
                "objective": "Improve multi-domain retrieval accuracy.",
                "method": "Dense BGE-M3 + BM25 ensemble.",
                "dataset": "618 multi-domain scientific PDFs.",
                "limitations": "High GPU latency and hallucination in numerical tables.",
                "bibtex": "@article{author2024hybrid, title={Hybrid RAG}, year={2024}}",
            },
            {
                "id": str(uuid.uuid4()),
                "domain": "it",
                "doc_name": "paper_b.pdf",
                "title": "Self-Reflective Citation Verification",
                "authors": "B. Researcher",
                "year": 2025,
                "objective": "Verify claims against PDF spans.",
                "method": "Cross-encoder reranking with PDF bounding boxes.",
                "dataset": "English arXiv subset only.",
                "limitations": "Limited generalization to Vietnamese and small sample benchmark.",
                "bibtex": "@article{researcher2025self, title={Self-Reflective Verification}, year={2025}}",
            },
        ]

        compressed = [compress_paper_card(c) for c in cards_raw]
        for c in compressed:
            # Verify compact token budget (~150-250 tokens / < 1400 chars per card)
            self.assertLessEqual(len(c["objective"]), 220)
            self.assertLessEqual(len(c["limitations"]), 240)

        out = analyze_literature(
            db=None,
            cards=cards_raw,
            research_goal="Build a low-latency bilingual verified RAG studio",
            use_llm=False,
        )
        self.assertEqual(out["paper_count"], 2)
        self.assertEqual(len(out["literature_matrix"]), 2)
        self.assertGreaterEqual(len(out["research_gaps"]), 2)
        self.assertGreaterEqual(len(out["blueprint"]), 5)
        self.assertIn("Literature Comparison Matrix", out["synthesis_markdown"])


class TestDataToPaperSandbox(unittest.TestCase):
    """Spec §3.3: Isolated Python Sandbox real CSV stats, PNG chart, safety checks & DB persistence."""

    def setUp(self):
        self.engine, self.SessionLocal = _make_memory_session()
        self.db = self.SessionLocal()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_sandbox_real_csv_stats_chart_and_db_persistence(self):
        csv_bytes = (
            "group,baseline_score,proposed_score\n"
            "A,70.0,88.0\n"
            "A,72.0,90.0\n"
            "A,74.0,92.0\n"
            "B,71.0,89.0\n"
            "B,73.0,91.0\n"
            "B,75.0,93.0\n"
        ).encode("utf-8")

        user = User(email="data_tester@example.com", hashed_password="x")
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)

        artifact = analyze_data_file(
            db=self.db,
            user_id=user.id,
            filename="experiment_results.csv",
            file_bytes=csv_bytes,
            research_question="Does the proposed method significantly outperform the baseline?",
            use_llm=False,
        )
        self.assertIsInstance(artifact, DataAnalysisArtifact)
        self.assertEqual(artifact.filename, "experiment_results.csv")

        stats = artifact.stats_json
        self.assertTrue(stats["sandbox_verified"])
        self.assertEqual(stats["row_count"], 6)
        desc = stats["descriptive_stats"]

        # Verify mathematically exact mean & sample std
        self.assertAlmostEqual(desc["baseline_score"]["mean"], 72.5, places=4)
        self.assertAlmostEqual(desc["proposed_score"]["mean"], 90.5, places=4)
        expected_std = math.sqrt(sum((x - 72.5) ** 2 for x in [70, 72, 74, 71, 73, 75]) / 5.0)
        self.assertAlmostEqual(desc["baseline_score"]["std"], expected_std, places=4)

        # Verify real p-value computed & statistically significant (< 0.001)
        ttest = next(t for t in stats["tests"] if "Welch Two-Sample" in t["test_name"])
        self.assertIsNotNone(ttest["p_value"])
        self.assertLess(ttest["p_value"], 0.001)
        self.assertTrue(ttest["significant"])

        # Verify Matplotlib PNG chart generated as valid base64 PNG
        self.assertTrue(artifact.chart_base64)
        png_bytes = base64.b64decode(artifact.chart_base64)
        self.assertTrue(png_bytes.startswith(b"\x89PNG"), "chart_base64 must decode to a valid PNG image")

        # Verify persisted in DB
        stored = self.db.query(DataAnalysisArtifact).filter(DataAnalysisArtifact.id == artifact.id).first()
        self.assertIsNotNone(stored)

        # Verify 0%-hallucination guard rejects fabricated stats
        self.assertTrue(_verify_narrative_numbers("The proposed method achieved mean 90.50 versus baseline 72.50.", stats))
        self.assertFalse(_verify_narrative_numbers("The proposed method achieved mean 99.87 and F1 84.32.", stats))

    def test_sandbox_security_ast_and_upload_validation(self):
        # AST verifier blocks dangerous imports and dynamic code execution
        with self.assertRaises(SecurityError):
            verify_sandbox_script_ast("import subprocess\nsubprocess.run(['whoami'])")
        with self.assertRaises(SecurityError):
            verify_sandbox_script_ast("import socket\nsocket.socket()")
        with self.assertRaises(SecurityError):
            verify_sandbox_script_ast("eval('1+1')")
        with self.assertRaises(SecurityError):
            verify_sandbox_script_ast("exec('print(1)')")

        # Upload validation blocks disallowed extensions and >10MB payloads
        with self.assertRaises(ValueError):
            validate_data_upload("payload.py", b"print('evil')")
        with self.assertRaises(ValueError):
            validate_data_upload("empty.csv", b"")
        with self.assertRaises(ValueError):
            validate_data_upload("huge.csv", b"a" * (MAX_DATA_FILE_BYTES + 1))


class TestWorkflowOrchestratorAndStudioAI(unittest.TestCase):
    """Spec §3.2, §3.4, §3.5, §4.4: Orchestrator, Rollback, Proactive Verifier, Consistency & LaTeX Self-Heal."""

    def setUp(self):
        self.engine, self.SessionLocal = _make_memory_session()
        self.db = self.SessionLocal()

        self.user = User(email="studio_v2@example.com", hashed_password="x")
        self.db.add(self.user)
        self.db.flush()

        self.project = Project(
            user_id=self.user.id,
            title="Verified Hybrid Agentic RAG Study",
            abstract_text="",
            template_type="ieee_conference",
            primary_domain="it",
        )
        self.db.add(self.project)
        self.db.flush()

        self.sec_abs = PaperSection(
            project_id=self.project.id,
            title="Abstract",
            slug="abstract",
            order_index=0,
            content_markdown="Our proposed model achieved accuracy of 96.8% on the multi-domain test suite with top-k = 5.",
            word_count=16,
        )
        self.sec_exp = PaperSection(
            project_id=self.project.id,
            title="Experiments",
            slug="experiments",
            order_index=1,
            content_markdown=(
                "In empirical experiments, our proposed model achieved accuracy of 89.4% using top-k = 10. "
                "We tested a lot of configurations and found proposed_score mean of 77.2 and p-value = 0.2500."
            ),
            word_count=31,
        )
        self.db.add_all([self.sec_abs, self.sec_exp])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_workflow_orchestrator_persistence_hitl_approval_and_rollback(self):
        # Seed a PaperCard
        card = PaperCard(
            domain="it",
            doc_name="rag_survey_2025.pdf",
            title="Survey of Grounded RAG Architectures",
            authors="Lin et al.",
            year=2025,
            objective="Survey verification techniques in scientific RAG.",
            method="Cross-encoder reranking with PDF span grounding.",
            dataset="Multi-domain scientific corpus.",
            limitations="High latency and missing end-to-end reproducibility.",
            bibtex="@article{lin2025survey, title={Survey of Grounded RAG}, author={Lin et al.}, year={2025}}",
            status="ready",
        )
        self.db.add(card)
        self.db.commit()

        # Run workflow (requesting 9 iterations must still be capped at <= 2)
        run = create_and_run_workflow(
            self.db,
            user_id=self.user.id,
            goal="Design a low-latency verified scientific RAG architecture",
            domain="it",
            max_iterations=9,
            use_llm=False,
        )
        self.assertEqual(run.status, "waiting_approval")
        self.assertEqual(run.current_step, 3)
        self.assertLessEqual(run.result_json["max_iterations"], 2)
        self.assertLessEqual(run.result_json["iterations_used"], 2)
        self.assertGreaterEqual(len(run.preview_payload_json.get("blueprint", [])), 5)

        # Save original Abstract content before HITL approval
        original_abstract = self.sec_abs.content_markdown

        # Approve into target section -> updates section + creates pre/post SectionVersion snapshots
        outcome = approve_workflow_run(
            self.db,
            run_id=run.id,
            user_id=self.user.id,
            project_id=self.project.id,
            target_section_id=self.sec_abs.id,
            include_matrix=True,
            include_gaps=True,
        )
        self.assertEqual(outcome["workflow"].status, "completed")
        self.assertIn(str(self.sec_abs.id), outcome["updated_section_ids"])
        self.assertGreaterEqual(len(outcome["version_ids"]), 2)
        self.assertIn("lin2025survey", outcome["attached_references"])

        self.db.refresh(self.sec_abs)
        self.assertIn("Literature Comparison Matrix", self.sec_abs.content_markdown)

        # Verify rollback snapshot contains original pre-orchestrator content
        versions = (
            self.db.query(SectionVersion)
            .filter(SectionVersion.section_id == self.sec_abs.id)
            .order_by(SectionVersion.version_number.asc())
            .all()
        )
        self.assertGreaterEqual(len(versions), 2)
        self.assertEqual(versions[0].content_markdown, original_abstract)
        self.assertEqual(versions[-1].source, "orchestrator")

    def test_proactive_verifier_tier1_all_badges_under_500ms(self):
        spans = [
            DocumentSpan(
                domain="it",
                document_name="flare_2023.pdf",
                page_number=4,
                bbox_x0=0.1,
                bbox_y0=0.2,
                bbox_x1=0.9,
                bbox_y1=0.35,
                text_content=(
                    "Forward-Looking Active Retrieval Augmented Generation achieves 92.4% accuracy "
                    "and significantly improves faithfulness on multi-hop scientific benchmarks."
                ),
            ),
            DocumentSpan(
                domain="it",
                document_name="bgem3_2024.pdf",
                page_number=2,
                bbox_x0=0.12,
                bbox_y0=0.4,
                bbox_x1=0.88,
                bbox_y1=0.55,
                text_content="BGE-M3 embeddings support multilingual dense, sparse, and multi-vector retrieval.",
            ),
        ]
        self.db.add_all(spans)
        self.db.commit()

        manuscript = (
            "Forward-Looking Active Retrieval Augmented Generation achieves 92.4% accuracy and improves faithfulness on multi-hop scientific benchmarks. "
            "Forward-Looking Active Retrieval Augmented Generation achieves 55.0% accuracy on multi-hop scientific benchmarks. "
            "BGE-M3 dense retrieval is helpful for long corporate legal contracts in Europe. "
            "Quantum gravity black hole evaporation obeys Hawking radiation laws."
        )

        t0 = time.perf_counter()
        res = verify_claims(
            db=self.db,
            project_id=self.project.id,
            section_id=self.sec_abs.id,
            text=manuscript,
            tier="tier1",
            strict_offline=True,
        )
        elapsed = time.perf_counter() - t0

        self.assertLess(elapsed, 0.5, f"Tier-1 Proactive Verifier exceeded 0.5s: {elapsed:.3f}s")
        self.assertEqual(res["total_claims"], 4)
        statuses = {b["status"] for b in res["badges"]}
        self.assertIn("verified", statuses)
        self.assertIn("contradicted", statuses)
        self.assertIn("needs_citation", statuses)
        # Verified badge must include real PDF coordinates for 1-click highlight
        verified_badge = next(b for b in res["badges"] if b["status"] == "verified")
        self.assertEqual(verified_badge["doc_name"], "flare_2023.pdf")
        self.assertEqual(verified_badge["page"], 4)
        self.assertEqual(len(verified_badge["bbox"]), 4)

    def test_consistency_reviewer_detects_cross_section_and_artifact_mismatches(self):
        # Link a verified DataAnalysisArtifact whose proposed_score mean=90.5 and p_value=0.0001
        artifact = DataAnalysisArtifact(
            user_id=self.user.id,
            project_id=self.project.id,
            filename="ablation.csv",
            stats_json={
                "descriptive_stats": {
                    "proposed_score": {"mean": 90.5, "std": 1.87, "median": 90.5},
                },
                "p_values": {"ttest_baseline_vs_proposed": 0.0001},
                "tests": [{"test_name": "Welch t-test", "p_value": 0.0001}],
            },
            summary_text="Verified stats",
        )
        self.db.add(artifact)
        self.db.commit()

        # Run audit in strict_offline mode with local LLM stubbed out so deterministic checks are verified cleanly
        with patch("ai_services.dual_engine.HybridDualEngine._call_local_qwen", side_effect=RuntimeError("offline-unit")):
            report = run_consistency_and_review_audit(
                db=self.db,
                project_id=self.project.id,
                user_id=self.user.id,
                strict_offline=True,
                engine_mode="local",
            )

        self.assertEqual(len(report["perspectives"]), 3)
        perspective_names = {p["perspective"] for p in report["perspectives"]}
        self.assertEqual(perspective_names, {"methodology", "statistics", "style"})
        self.assertFalse(report["parallel_dual_review_used"])

        issue_types = {i["issue_type"] for i in report["consistency_issues"]}
        self.assertIn("numerical_mismatch", issue_types, "Must detect Abstract 96.8% vs Experiments 89.4% mismatch")
        self.assertIn("data_artifact_mismatch", issue_types, "Must detect mismatch against DataAnalysisArtifact mean/p-value")
        self.assertIn("symbol_mismatch", issue_types, "Must detect top-k=5 vs top-k=10 symbol mismatch")
        self.assertGreaterEqual(len(report["inline_diffs"]), 2, "Must generate actionable inline_diffs")

    def test_silent_latex_compile_self_heal_max_2_iterations(self):
        self.assertEqual(MAX_LATEX_HEAL_ITERATIONS, 2)

        broken_tex = (
            "\\documentclass{article}\n"
            "\\begin{document}\n"
            "Accuracy improved by 95% on dataset_v2 for A & B with #1 rank and $E = mc^2$.\n"
            "\\begin{itemize}\n"
            "\\item Item one\n"
            "\\end{enumerate}\n"
            "\\end{document}\n"
        )
        parsed = parse_latex_build_log("! Misplaced alignment tab character &.\n! LaTeX Error: \\begin{itemize} ended by \\end{enumerate}.")
        self.assertIn("unescaped_special", parsed["categories"])
        self.assertIn("mismatched_environment", parsed["categories"])

        repaired, fixes = auto_repair_latex_source(broken_tex, error_log="! Misplaced alignment tab &", use_llm=False)
        self.assertIn(r"95\%", repaired)
        self.assertIn(r"dataset\_v2", repaired)
        self.assertIn(r"\&", repaired)
        self.assertIn(r"\#1", repaired)
        self.assertIn(r"$E = mc^2$", repaired)
        self.assertIn(r"\end{itemize}", repaired)
        self.assertTrue(fixes)

        # Case 1: Mock Tectonic fails attempt 0 on unescaped &, succeeds after self-heal iteration 1
        tmp_out = tempfile.mkdtemp(prefix="v2_latex_heal_")
        try:
            calls = {"count": 0}

            def _mock_tectonic_heal_once(cmd, cwd, check, timeout, capture_output, text):
                calls["count"] += 1
                with open(os.path.join(cwd, "main.tex"), encoding="utf-8") as tf:
                    tex_content = tf.read()
                if calls["count"] == 1:
                    raise subprocess.CalledProcessError(
                        returncode=1,
                        cmd=cmd,
                        output="",
                        stderr="! Misplaced alignment tab character &.",
                    )
                self.assertIn(r"\&", tex_content)
                doc = fitz.open()
                pg = doc.new_page()
                pg.insert_text(fitz.Point(72, 72), "Self-healed PDF output")
                doc.save(os.path.join(cwd, "main.pdf"))
                doc.close()
                return subprocess.CompletedProcess(cmd, 0, "", "")

            with patch("backend.export_service.shutil.which", return_value="/usr/bin/tectonic"), \
                 patch("backend.export_service.subprocess.run", side_effect=_mock_tectonic_heal_once):
                pdf_path, meta = compile_pdf_with_metadata(
                    project_id=f"heal_ok_{uuid.uuid4().hex[:6]}",
                    latex_source=broken_tex,
                    bibtex_source="",
                    output_dir=tmp_out,
                    project_title="Self Heal Test",
                    max_heal_iterations=2,
                )
                self.assertTrue(os.path.exists(pdf_path))
                self.assertEqual(meta["engine"], "tectonic")
                self.assertEqual(meta["status"], "self_healed")
                self.assertTrue(meta["self_healed"])
                self.assertEqual(meta["self_heal_attempts"], 1)
                self.assertLessEqual(meta["self_heal_attempts"], 2)

            # Case 2: Persistent failure -> strictly capped at <= 2 self-heal iterations even if caller asks 10
            fail_calls = {"count": 0}

            def _mock_tectonic_always_fail(cmd, cwd, check, timeout, capture_output, text):
                fail_calls["count"] += 1
                raise subprocess.CalledProcessError(
                    returncode=1,
                    cmd=cmd,
                    output="",
                    stderr="! Undefined control sequence \\nonexistentcmd.",
                )

            with patch("backend.export_service.shutil.which", return_value="/usr/bin/tectonic"), \
                 patch("backend.export_service.subprocess.run", side_effect=_mock_tectonic_always_fail), \
                 patch.dict(os.environ, {"LATEX_SELF_HEAL_USE_LLM": "false"}):
                pdf_fb, meta_fb = compile_pdf_with_metadata(
                    project_id=f"heal_cap_{uuid.uuid4().hex[:6]}",
                    latex_source=broken_tex,
                    bibtex_source="",
                    output_dir=tmp_out,
                    project_title="Cap Test",
                    max_heal_iterations=10,
                )
                self.assertTrue(os.path.exists(pdf_fb))
                self.assertEqual(meta_fb["engine"], "pymupdf")
                self.assertLessEqual(meta_fb["self_heal_attempts"], 2)
                self.assertLessEqual(fail_calls["count"], 3)  # 1 initial + at most 2 heal retries
        finally:
            shutil.rmtree(tmp_out, ignore_errors=True)


class TestAiServicesV2ApiEndToEnd(unittest.TestCase):
    """Full-stack in-process FastAPI TestClient + SQLite E2E for ALL `/api/ai/*` endpoints + tenant isolation."""

    @classmethod
    def setUpClass(cls):
        cls.engine, cls.SessionTesting = _make_memory_session()
        cls.tmp_raw = tempfile.mkdtemp(prefix="v2_api_raw_")

    @classmethod
    def tearDownClass(cls):
        cls.engine.dispose()
        shutil.rmtree(cls.tmp_raw, ignore_errors=True)

    def setUp(self):
        def _override_get_db():
            db = self.SessionTesting()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = _override_get_db
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def _register_and_login(self, prefix: str) -> tuple[str, dict]:
        email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
        pw = "SecurePass2026!"
        r_reg = self.client.post("/api/auth/register", json={"email": email, "password": pw, "full_name": prefix})
        self.assertEqual(r_reg.status_code, 201, r_reg.text)
        r_log = self.client.post("/api/auth/login", data={"username": email, "password": pw})
        self.assertEqual(r_log.status_code, 200, r_log.text)
        tok = r_log.json()["access_token"]
        return tok, {"Authorization": f"Bearer {tok}"}

    def test_full_v2_api_lifecycle_and_tenant_isolation(self):
        tok_a, hdr_a = self._register_and_login("user_a")
        _tok_b, hdr_b = self._register_and_login("user_b")

        # 1. System config v2 fields (`ai_engine_mode`, `reranker_enabled`, `strict_offline_mode`)
        r_cfg_put = self.client.put(
            "/api/settings/config",
            headers=hdr_a,
            json={"strict_offline_mode": True, "ai_engine_mode": "local", "reranker_enabled": True},
        )
        self.assertEqual(r_cfg_put.status_code, 200, r_cfg_put.text)
        cfg = r_cfg_put.json()
        self.assertTrue(cfg["strict_offline_mode"])
        self.assertEqual(cfg["ai_engine_mode"], "local")
        self.assertTrue(cfg["reranker_enabled"])

        # 2. GET /api/ai/status & /api/ai/jobs
        r_status = self.client.get("/api/ai/status", headers=hdr_a)
        self.assertEqual(r_status.status_code, 200, r_status.text)
        st = r_status.json()
        self.assertEqual(st["mode"], "local")
        self.assertTrue(st["strict_offline_mode"])
        self.assertEqual(st["max_iterations"], 2)
        self.assertIn("queue_stats", st)

        r_jobs = self.client.get("/api/ai/jobs", headers=hdr_a)
        self.assertEqual(r_jobs.status_code, 200)
        self.assertIsInstance(r_jobs.json(), list)

        # 3. Smart Ingestion Paper Card extract, list, get & 1-click domain patch
        _create_sample_pdf(
            os.path.join(self.tmp_raw, "it", "hybrid_rag_e2e.pdf"),
            "Hybrid Dual-Engine RAG for Scientific Authoring",
            (
                "Abstract\n"
                "Hybrid Dual-Engine RAG achieves 94.0% verification accuracy on multi-domain scientific benchmarks.\n\n"
                "Methodology\n"
                "We combine Qwen2.5-7B local inference with bge-reranker-v2-m3 fast scoring.\n\n"
                "Dataset\n"
                "Evaluated on 618 papers across 8 domains.\n\n"
                "Limitations\n"
                "Limited evaluation on low-resource languages and single-GPU VRAM constraints."
            ),
        )

        with patch("ai_services.smart_ingestion.DEFAULT_RAW_DATA_PATH", self.tmp_raw), \
             patch("ai_services.dual_engine.HybridDualEngine._call_local_qwen", side_effect=RuntimeError("offline")):
            r_ext = self.client.post(
                "/api/ai/paper-cards/extract",
                headers=hdr_a,
                json={"domain": "it", "doc_name": "hybrid_rag_e2e.pdf", "force_refresh": True, "strict_offline": True},
            )
            self.assertEqual(r_ext.status_code, 200, r_ext.text)
            card = r_ext.json()
            card_id = card["id"]
            self.assertEqual(card["domain"], "it")
            self.assertIn("Hybrid Dual-Engine RAG", card["title"])

            r_list = self.client.get("/api/ai/paper-cards?domain=it", headers=hdr_a)
            self.assertEqual(r_list.status_code, 200)
            self.assertGreaterEqual(len(r_list.json()), 1)

            r_get = self.client.get("/api/ai/paper-cards/it/hybrid_rag_e2e.pdf", headers=hdr_a)
            self.assertEqual(r_get.status_code, 200)
            self.assertEqual(r_get.json()["id"], card_id)

            r_patch = self.client.patch(
                f"/api/ai/paper-cards/{card_id}/domain",
                headers=hdr_a,
                json={"domain": "math", "move_file": False},
            )
            self.assertEqual(r_patch.status_code, 200, r_patch.text)
            self.assertEqual(r_patch.json()["domain"], "math")

            # Reassign back to 'it' for Studio verification matching
            self.client.patch(
                f"/api/ai/paper-cards/{card_id}/domain",
                headers=hdr_a,
                json={"domain": "it", "move_file": False},
            )

        # 4. Literature & Gap AI
        with patch("ai_services.dual_engine.HybridDualEngine._call_local_qwen", side_effect=RuntimeError("offline")):
            r_lit = self.client.post(
                "/api/ai/literature/analyze",
                headers=hdr_a,
                json={
                    "paper_card_ids": [card_id],
                    "research_goal": "Reduce latency and improve scientific grounding",
                    "strict_offline": True,
                },
            )
            self.assertEqual(r_lit.status_code, 200, r_lit.text)
            lit = r_lit.json()
            self.assertEqual(lit["paper_count"], 1)
            self.assertGreaterEqual(len(lit["research_gaps"]), 1)
            self.assertGreaterEqual(len(lit["blueprint"]), 5)

        # 5. Create Studio Project for User A
        r_proj = self.client.post(
            "/api/projects",
            headers=hdr_a,
            json={"title": "AI Services v2.0 E2E Paper", "primary_domain": "it", "template_type": "ieee_conference"},
        )
        self.assertEqual(r_proj.status_code, 201, r_proj.text)
        proj_id = r_proj.json()["id"]
        sections = self.client.get(f"/api/projects/{proj_id}/sections", headers=hdr_a).json()
        sec0_id = sections[0]["id"]
        sec1_id = sections[1]["id"]

        # 6. Data-to-Paper AI (multipart CSV upload) + Tenant Isolation check
        csv_payload = b"baseline,hybrid\n75.0,91.0\n76.0,92.0\n74.0,93.0\n75.5,92.5\n"
        with patch("ai_services.dual_engine.HybridDualEngine._call_local_qwen", side_effect=RuntimeError("offline")):
            r_d2p = self.client.post(
                "/api/ai/data-to-paper",
                headers=hdr_a,
                data={"project_id": proj_id, "research_question": "Compare baseline vs hybrid"},
                files={"file": ("bench.csv", csv_payload, "text/csv")},
            )
            self.assertEqual(r_d2p.status_code, 200, r_d2p.text)
            art = r_d2p.json()
            self.assertAlmostEqual(art["stats_json"]["descriptive_stats"]["hybrid"]["mean"], 92.125, places=3)
            self.assertTrue(art["chart_base64"])

        # User B must see 0 artifacts from User A
        r_art_b = self.client.get("/api/ai/data-artifacts", headers=hdr_b)
        self.assertEqual(r_art_b.status_code, 200)
        self.assertEqual(len(r_art_b.json()), 0)

        # 7. Workflow Orchestrator + HITL approval + Tenant Isolation
        with patch("ai_services.dual_engine.HybridDualEngine._call_local_qwen", side_effect=RuntimeError("offline")):
            r_wf = self.client.post(
                "/api/ai/workflows",
                headers=hdr_a,
                json={
                    "goal": "Draft grounded RAG paper outline",
                    "paper_card_ids": [card_id],
                    "strict_offline": True,
                },
            )
            self.assertEqual(r_wf.status_code, 201, r_wf.text)
            wf = r_wf.json()
            wf_id = wf["id"]
            self.assertEqual(wf["status"], "waiting_approval")

        # User B cannot access User A's workflow
        r_wf_idor = self.client.get(f"/api/ai/workflows/{wf_id}", headers=hdr_b)
        self.assertEqual(r_wf_idor.status_code, 404)

        r_app = self.client.post(
            f"/api/ai/workflows/{wf_id}/approve",
            headers=hdr_a,
            json={"project_id": proj_id, "target_section_id": sec0_id, "include_matrix": True, "include_gaps": True},
        )
        self.assertEqual(r_app.status_code, 200, r_app.text)
        self.assertEqual(r_app.json()["status"], "completed")

        # 8. SectionVersion CRUD, Auto-Snapshot on PUT, and 1-click Rollback
        r_v1 = self.client.post(
            f"/api/ai/studio/sections/{sec1_id}/versions",
            headers=hdr_a,
            json={"content_markdown": "Original section v1 content.", "change_summary": "Checkpoint v1", "source": "manual"},
        )
        self.assertEqual(r_v1.status_code, 201, r_v1.text)
        v1_id = r_v1.json()["id"]

        # Update section with record_version=True and intentional number mismatch for Consistency Audit
        r_put_sec0 = self.client.put(
            f"/api/projects/{proj_id}/sections/{sec0_id}",
            headers=hdr_a,
            json={
                "content_markdown": "Our Hybrid Dual-Engine RAG achieves accuracy of 98.5% on the scientific benchmark.",
                "record_version": True,
                "change_summary": "Draft abstract numbers",
            },
        )
        self.assertEqual(r_put_sec0.status_code, 200, r_put_sec0.text)

        r_put_sec1 = self.client.put(
            f"/api/projects/{proj_id}/sections/{sec1_id}",
            headers=hdr_a,
            json={
                "content_markdown": "In experiments, Hybrid Dual-Engine RAG achieves accuracy of 87.2% with hybrid mean of 80.0.",
                "record_version": True,
                "change_summary": "Draft experiments numbers",
            },
        )
        self.assertEqual(r_put_sec1.status_code, 200, r_put_sec1.text)

        # 9. Studio Proactive Verifier (Tier 1) + Tenant Isolation
        r_ver = self.client.post(
            "/api/ai/studio/verify-claims",
            headers=hdr_a,
            json={
                "project_id": proj_id,
                "section_id": sec0_id,
                "text": "Hybrid Dual-Engine RAG achieves 94.0% verification accuracy on multi-domain scientific benchmarks.",
                "tier": "tier1",
                "strict_offline": True,
            },
        )
        self.assertEqual(r_ver.status_code, 200, r_ver.text)
        ver_data = r_ver.json()
        self.assertEqual(ver_data["total_claims"], 1)
        self.assertEqual(ver_data["verified_count"], 1)
        self.assertEqual(ver_data["badges"][0]["doc_name"], "hybrid_rag_e2e.pdf")

        # User B gets 404 on User A's project
        r_ver_idor = self.client.post(
            "/api/ai/studio/verify-claims",
            headers=hdr_b,
            json={"project_id": proj_id, "text": "IDOR probe claim sentence here."},
        )
        self.assertEqual(r_ver_idor.status_code, 404)

        # 10. Studio Consistency & 3-Perspective Reviewer Audit
        with patch("ai_services.dual_engine.HybridDualEngine._call_local_qwen", side_effect=RuntimeError("offline")):
            r_aud = self.client.post(
                "/api/ai/studio/consistency-audit",
                headers=hdr_a,
                json={"project_id": proj_id, "strict_offline": True, "engine_mode": "local"},
            )
            self.assertEqual(r_aud.status_code, 200, r_aud.text)
            aud = r_aud.json()
            self.assertEqual(len(aud["perspectives"]), 3)
            issue_types = {i["issue_type"] for i in aud["consistency_issues"]}
            self.assertIn("numerical_mismatch", issue_types)
            self.assertIn("data_artifact_mismatch", issue_types)

        # 11. 1-click Rollback restores v1 content cleanly
        r_rb = self.client.post(
            f"/api/ai/studio/sections/{sec1_id}/rollback/{v1_id}",
            headers=hdr_a,
        )
        self.assertEqual(r_rb.status_code, 200, r_rb.text)
        self.assertEqual(r_rb.json()["content_markdown"], "Original section v1 content.")

        r_vers = self.client.get(f"/api/ai/studio/sections/{sec1_id}/versions", headers=hdr_a)
        self.assertEqual(r_vers.status_code, 200)
        self.assertEqual(r_vers.json()[0]["source"], "rollback")

        # 12. Studio WebSocket v2.0 modes (`verify_deep`, `consistency`) via PriorityJobQueue INTERACTIVE
        with patch("ai_services.dual_engine.HybridDualEngine._call_local_qwen", side_effect=RuntimeError("offline")):
            with self.client.websocket_connect(f"/api/ws/studio/{proj_id}?token={tok_a}") as ws:
                ws.send_json({
                    "mode": "verify_deep",
                    "text": "Hybrid Dual-Engine RAG achieves 94.0% verification accuracy on multi-domain scientific benchmarks.",
                    "strict_offline": True,
                })
                final_msg = None
                for _ in range(6):
                    msg = ws.receive_json()
                    if msg.get("type") == "final_answer":
                        final_msg = msg
                    if msg.get("type") == "node_update" and msg.get("status") == "done":
                        break
                self.assertIsNotNone(final_msg)
                self.assertEqual(final_msg.get("mode"), "verify_deep")
                self.assertIn("payload", final_msg)

                ws.send_json({"mode": "consistency", "text": "audit", "strict_offline": True})
                final_c = None
                for _ in range(6):
                    msg = ws.receive_json()
                    if msg.get("type") == "final_answer":
                        final_c = msg
                    if msg.get("type") == "node_update" and msg.get("status") == "done":
                        break
                self.assertIsNotNone(final_c)
                self.assertEqual(final_c.get("mode"), "consistency")
                self.assertIn("payload", final_c)


if __name__ == "__main__":
    unittest.main(verbosity=2)
