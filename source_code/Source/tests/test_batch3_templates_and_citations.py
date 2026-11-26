"""
Unit tests for Batch 3 remediation:
- Multi-template LaTeX generation (IEEEtran, Springer Nature sn-jnl, Elsevier elsarticle)
- Null-safe build_project_latex_source(None, [], refs)
- InlineCitation CRUD endpoints enforce project ownership

Pure in-process tests (no live PostgreSQL or local loopback sockets required).
"""

import os
import sys
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock

SOURCE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SOURCE_ROOT not in sys.path:
    sys.path.insert(0, SOURCE_ROOT)

from fastapi import HTTPException
from backend.export_service import build_project_latex_source
from backend.schemas import InlineCitationCreate, InlineCitationUpdate
from backend.routers.projects import (
    list_inline_citations,
    create_inline_citation,
    update_inline_citation,
)


class TestBatch3TemplatesAndCitations(unittest.TestCase):
    def _sample_project(self, template_type: str):
        return SimpleNamespace(
            title="Local-First Agentic RAG",
            abstract_text="We evaluate multi-domain retrieval.",
            keywords=["Agentic RAG", "LaTeX", "Grounding"],
            template_type=template_type,
        )

    def _sample_sections(self):
        return [
            SimpleNamespace(
                slug="introduction",
                order_index=1,
                content_markdown="# Introduction\n\nOur method uses **hybrid** search \\cite{lewis2020rag}.",
            )
        ]

    def _sample_refs(self):
        return [
            SimpleNamespace(
                bibtex_key="lewis2020rag",
                title="Retrieval-Augmented Generation",
                authors="Lewis et al.",
                year=2020,
                bibtex_raw="",
            )
        ]

    def test_ieee_template_generation(self):
        tex, bib = build_project_latex_source(
            self._sample_project("ieee_conference"),
            self._sample_sections(),
            self._sample_refs(),
        )
        self.assertIn(r"\documentclass[conference]{IEEEtran}", tex)
        self.assertIn(r"\bibliographystyle{IEEEtran}", tex)
        self.assertIn("@article{lewis2020rag", bib)

    def test_springer_template_generation(self):
        tex, _ = build_project_latex_source(
            self._sample_project("springer_nature"),
            self._sample_sections(),
            self._sample_refs(),
        )
        self.assertIn(r"\documentclass[sn-mathphys-num]{sn-jnl}", tex)
        self.assertIn(r"\abstract{We evaluate multi-domain retrieval.}", tex)
        self.assertIn(r"\keywords{Agentic RAG, LaTeX, Grounding}", tex)

    def test_elsevier_template_generation(self):
        tex, _ = build_project_latex_source(
            self._sample_project("elsevier"),
            self._sample_sections(),
            self._sample_refs(),
        )
        self.assertIn(r"\documentclass[preprint,12pt]{elsarticle}", tex)
        self.assertIn(r"\begin{frontmatter}", tex)
        self.assertIn(r"Agentic RAG \sep LaTeX \sep Grounding", tex)
        self.assertIn(r"\bibliographystyle{elsarticle-num}", tex)

    def test_bibtex_only_handles_none_project(self):
        tex, bib = build_project_latex_source(None, [], self._sample_refs())
        self.assertIn("@article{lewis2020rag", bib)
        self.assertIn(r"\begin{document}", tex)

    def test_inline_citation_endpoints_enforce_ownership(self):
        mock_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.local")
        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.first.return_value = None  # Not owned
        mock_db = MagicMock()
        mock_db.query.return_value = mock_query

        pid, sid, cid, rid = uuid.uuid4(), uuid.uuid4(), uuid.uuid4(), uuid.uuid4()

        with self.assertRaises(HTTPException) as c1:
            list_inline_citations(pid, sid, db=mock_db, current_user=mock_user)
        self.assertEqual(c1.exception.status_code, 404)

        with self.assertRaises(HTTPException) as c2:
            create_inline_citation(
                pid, sid, InlineCitationCreate(reference_id=rid, claim_text="Claim"),
                db=mock_db, current_user=mock_user,
            )
        self.assertEqual(c2.exception.status_code, 404)

        with self.assertRaises(HTTPException) as c3:
            update_inline_citation(
                pid, sid, cid, InlineCitationUpdate(verification_status="verified"),
                db=mock_db, current_user=mock_user,
            )
        self.assertEqual(c3.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)

