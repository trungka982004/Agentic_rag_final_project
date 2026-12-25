r"""
Comprehensive QA Audit Regression Test Suite (Offline, Pure In-Process).

Covers critical/high/medium audit remediations:
- C-01 / H-02: IDOR protection on InlineCitation create/update (cross-project section_id/reference_id/span_id)
- C-02 / H-03: Path traversal & invalid/$$$ domain blocking on bulk delete, reassign, pdf, page-image, spans
- C-03: Avatar upload Stored XSS rejection (.html, spoofed MIME) & nosniff header on /static
- H-01: /api/documents/{domain}/{doc_name}/page-image authentication gate (Bearer or ?token=)
- C-14: /api/documents/{domain}/{doc_name}/spans?page=1&q=... no 500 NameError (BASE_DIR / re)
- C-20 / M-02: VARCHAR max_length -> 422 validation (not 500) + >72B password hashing differentiation
- C-07: Query normalizer preserves CO2/H2O/2x/ResNet50/GPT4/English while decoding genuine VNI
- C-08: classify_domain routes accurately across all 8 scientific domains
- C-11 / H-18 / M-13: studio_nodes (k= arg, str context) & studio_graph explicit task_mode routing + WS validation
- C-17 / ADR-04: LaTeX prose escaping (preserving math/\cite), real project title multi-page PDF compile & SHA-256 cache
"""

import io
import os
import shutil
import sys
import tempfile
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pymupdf as fitz
from fastapi import BackgroundTasks, HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

SOURCE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SOURCE_ROOT not in sys.path:
    sys.path.insert(0, SOURCE_ROOT)

from backend.auth import get_current_user, get_current_user_from_header_or_query, get_password_hash, verify_password
from backend.database import Base, get_db
from backend.export_service import (
    build_project_latex_source,
    compile_pdf_with_metadata,
    markdown_to_latex,
)
from backend.models import DocumentSpan, PaperSection, Project, ProjectReference
from backend.routers.projects import create_inline_citation, update_inline_citation
from backend.schemas import (
    ChatSessionCreate,
    InlineCitationCreate,
    InlineCitationUpdate,
    ProfileUpdate,
    ProjectCreate,
    ProjectReferenceCreate,
    SystemConfigUpdate,
)

with patch.object(Base.metadata, "create_all", return_value=None):
    from backend.main import (
        BulkDeleteRequest,
        ReassignDocumentRequest,
        app,
        bulk_delete_documents,
        get_document_spans,
        reassign_document,
        stream_document_pdf,
    )

from agent.studio_graph import create_studio_agent_graph, route_studio_task
from agent.studio_nodes import (
    citation_suggest_node,
    literature_matrix_node,
    reviewer2_audit_node,
)
from local_rag import classify_domain
from tools.query_normalizer import _needs_llm_spellcheck, decode_vni


def _mock_user():
    return SimpleNamespace(
        id=uuid.uuid4(),
        email="qa_regression@test.local",
        is_active=True,
    )


class TestSecurityAndValidationRegressions(unittest.TestCase):
    """C-01, H-02, C-02, H-03, C-03, H-01, C-14, C-20, M-02."""

    def test_c01_h02_idor_inline_citation_rejects_unowned_section_or_ref(self):
        user = _mock_user()
        proj_id = uuid.uuid4()
        sec_id = uuid.uuid4()
        ref_id = uuid.uuid4()
        cit_id = uuid.uuid4()

        owned_project = SimpleNamespace(id=proj_id, user_id=user.id)

        # Case 1: project owned, section NOT owned by project -> 404
        def _query_side_effect_missing_section(model):
            q = MagicMock()
            q.filter.return_value = q
            if model is Project:
                q.first.return_value = owned_project
            else:
                q.first.return_value = None
            return q

        mock_db = MagicMock()
        mock_db.query.side_effect = _query_side_effect_missing_section

        with self.assertRaises(HTTPException) as ctx:
            create_inline_citation(
                project_id=proj_id,
                section_id=sec_id,
                payload=InlineCitationCreate(reference_id=ref_id, claim_text="IDOR test"),
                db=mock_db,
                current_user=user,
            )
        self.assertEqual(ctx.exception.status_code, 404)

        # Case 2: project & section owned, reference NOT owned by project -> 404
        def _query_side_effect_missing_ref(model):
            q = MagicMock()
            q.filter.return_value = q
            if model is Project:
                q.first.return_value = owned_project
            elif model is PaperSection:
                q.first.return_value = SimpleNamespace(id=sec_id, project_id=proj_id)
            else:
                q.first.return_value = None
            return q

        mock_db2 = MagicMock()
        mock_db2.query.side_effect = _query_side_effect_missing_ref

        with self.assertRaises(HTTPException) as ctx2:
            create_inline_citation(
                project_id=proj_id,
                section_id=sec_id,
                payload=InlineCitationCreate(reference_id=ref_id, claim_text="Cross-project ref"),
                db=mock_db2,
                current_user=user,
            )
        self.assertEqual(ctx2.exception.status_code, 404)

        # Case 3: update_inline_citation rejects unowned section -> 404
        with self.assertRaises(HTTPException) as ctx3:
            update_inline_citation(
                project_id=proj_id,
                section_id=sec_id,
                citation_id=cit_id,
                payload=InlineCitationUpdate(verification_status="verified"),
                db=mock_db,
                current_user=user,
            )
        self.assertEqual(ctx3.exception.status_code, 404)

        # Case 4: update_inline_citation with nonexistent span_id -> 404 (not 500)
        def _query_side_effect_missing_span(model):
            q = MagicMock()
            q.filter.return_value = q
            if model is Project:
                q.first.return_value = owned_project
            elif model is PaperSection:
                q.first.return_value = SimpleNamespace(id=sec_id, project_id=proj_id)
            elif model is DocumentSpan:
                q.first.return_value = None
            else:
                q.first.return_value = SimpleNamespace(id=cit_id, section_id=sec_id)
            return q

        mock_db3 = MagicMock()
        mock_db3.query.side_effect = _query_side_effect_missing_span

        with self.assertRaises(HTTPException) as ctx4:
            update_inline_citation(
                project_id=proj_id,
                section_id=sec_id,
                citation_id=cit_id,
                payload=InlineCitationUpdate(span_id=uuid.uuid4()),
                db=mock_db3,
                current_user=user,
            )
        self.assertEqual(ctx4.exception.status_code, 404)

    def test_c02_h03_path_traversal_and_invalid_domain_blocked(self):
        user = _mock_user()

        # $$$ domain & path traversal blocked on /pdf
        for bad_domain, bad_doc in [
            ("$$$", "sample.pdf"),
            ("../etc", "passwd"),
            ("", "sample.pdf"),
            ("it", "../../.env"),
            ("it", "..\\..\\secret.txt"),
        ]:
            with self.assertRaises(HTTPException) as ctx:
                stream_document_pdf(domain=bad_domain, doc_name=bad_doc, current_user=user)
            self.assertEqual(ctx.exception.status_code, 400, f"Expected 400 for {(bad_domain, bad_doc)}")

        # bulk delete traversal blocked
        bg = BackgroundTasks()
        with self.assertRaises(HTTPException) as ctx_bulk:
            bulk_delete_documents(
                payload=BulkDeleteRequest(ids=["it::../../../.env"]),
                background_tasks=bg,
                current_user=user,
            )
        self.assertEqual(ctx_bulk.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx_bulk2:
            bulk_delete_documents(
                payload=BulkDeleteRequest(ids=["$$$::secret.pdf"]),
                background_tasks=bg,
                current_user=user,
            )
        self.assertEqual(ctx_bulk2.exception.status_code, 400)

        # reassign traversal blocked
        with self.assertRaises(HTTPException) as ctx_re:
            reassign_document(
                payload=ReassignDocumentRequest(id="it::../../.env", target_domain="physics"),
                background_tasks=bg,
                current_user=user,
            )
        self.assertEqual(ctx_re.exception.status_code, 400)

        with self.assertRaises(HTTPException) as ctx_re2:
            reassign_document(
                payload=ReassignDocumentRequest(id="it::doc.pdf", target_domain="$$$"),
                background_tasks=bg,
                current_user=user,
            )
        self.assertEqual(ctx_re2.exception.status_code, 400)

    def test_h01_page_image_requires_auth_and_blocks_unauthenticated(self):
        # Verify route dependency exists
        page_image_route = next(
            (r for r in app.routes if getattr(r, "path", None) == "/api/documents/{domain}/{doc_name:path}/page-image"),
            None,
        )
        self.assertIsNotNone(page_image_route, "/page-image route must exist")
        dep_calls = [d.call for d in page_image_route.dependant.dependencies]
        self.assertIn(get_current_user_from_header_or_query, dep_calls)

        # Live TestClient call without token must return 401
        mock_db = MagicMock()
        app.dependency_overrides[get_db] = lambda: mock_db
        try:
            client = TestClient(app)
            r_no_auth = client.get("/api/documents/it/sample.pdf/page-image?page=1")
            self.assertEqual(r_no_auth.status_code, 401)
            r_bad_tok = client.get("/api/documents/it/sample.pdf/page-image?page=1&token=bad.jwt.token")
            self.assertEqual(r_bad_tok.status_code, 401)
        finally:
            app.dependency_overrides.clear()

    def test_c03_avatar_xss_rejected_and_static_nosniff(self):
        user = _mock_user()
        mock_db = MagicMock()
        app.dependency_overrides[get_current_user] = lambda: user
        app.dependency_overrides[get_db] = lambda: mock_db
        try:
            client = TestClient(app)

            # 1. .html filename with spoofed image/png content-type -> 400
            r_html = client.post(
                "/api/profile/avatar",
                files={"file": ("xss.html", b"<script>alert(1)</script>", "image/png")},
            )
            self.assertEqual(r_html.status_code, 400)

            # 2. .png filename with HTML content (invalid magic bytes) -> 400
            r_fake_png = client.post(
                "/api/profile/avatar",
                files={"file": ("spoof.png", b"<html><body>xss</body></html>", "image/png")},
            )
            self.assertEqual(r_fake_png.status_code, 400)

            # 3. /static responses include X-Content-Type-Options: nosniff
            r_static = client.get("/static/avatars/__nonexistent_check__.png")
            self.assertEqual(r_static.headers.get("x-content-type-options"), "nosniff")
        finally:
            app.dependency_overrides.clear()

    def test_c14_spans_with_q_returns_bbox_without_500(self):
        user = _mock_user()
        tmp_root = tempfile.mkdtemp(prefix="qa_spans_")
        try:
            domain_dir = os.path.join(tmp_root, "it")
            os.makedirs(domain_dir, exist_ok=True)
            pdf_file = os.path.join(domain_dir, "demo_spans.pdf")
            doc = fitz.open()
            page = doc.new_page()
            passage = "Forward-Looking Active Retrieval Augmented Generation improves faithfulness."
            page.insert_textbox(fitz.Rect(72, 72, 520, 400), passage, fontsize=11)
            doc.save(pdf_file)
            doc.close()

            mock_query = MagicMock()
            mock_query.filter.return_value = mock_query
            mock_query.order_by.return_value = mock_query
            mock_query.limit.return_value = mock_query
            mock_query.all.return_value = []
            mock_db = MagicMock()
            mock_db.query.return_value = mock_query

            with patch("backend.main.RAW_DATA_PATH", tmp_root):
                # 1. Existing PDF with page + q -> returns matched bbox (no NameError!)
                res = get_document_spans(
                    domain="it",
                    doc_name="demo_spans.pdf",
                    page=1,
                    q="Forward-Looking Active Retrieval Augmented Generation",
                    db=mock_db,
                    current_user=user,
                )
                self.assertEqual(len(res), 1)
                self.assertEqual(res[0]["match_method"], "search_for")
                self.assertEqual(len(res[0]["bbox"]), 4)

                # 2. Missing PDF with page + q -> falls back cleanly to [] (no 500)
                res_missing = get_document_spans(
                    domain="it",
                    doc_name="does_not_exist.pdf",
                    page=1,
                    q="anything",
                    db=mock_db,
                    current_user=user,
                )
                self.assertEqual(res_missing, [])
        finally:
            shutil.rmtree(tmp_root, ignore_errors=True)

    def test_c20_varchar_max_length_and_schema_validation_returns_422(self):
        # Direct Pydantic validation checks
        with self.assertRaises(ValidationError):
            ProfileUpdate(name="A" * 260)
        with self.assertRaises(ValidationError):
            ProfileUpdate(avatar_url="https://example.com/" + "a" * 510)
        with self.assertRaises(ValidationError):
            ProfileUpdate(email="not-a-valid-email")
        with self.assertRaises(ValidationError):
            ChatSessionCreate(title="T" * 260)
        with self.assertRaises(ValidationError):
            ProjectCreate(title="   ")
        with self.assertRaises(ValidationError):
            ProjectCreate(title="P" * 510)
        with self.assertRaises(ValidationError):
            ProjectCreate(title="Valid", template_type="x" * 60)
        with self.assertRaises(ValidationError):
            ProjectCreate(title="Valid", target_venue="v" * 260)
        with self.assertRaises(ValidationError):
            ProjectReferenceCreate(bibtex_key="k" * 120, title="Paper")
        with self.assertRaises(ValidationError):
            SystemConfigUpdate(ollama_model="bad model; rm -rf /")

        # HTTP 422 via FastAPI TestClient
        user = _mock_user()
        mock_db = MagicMock()
        app.dependency_overrides[get_current_user] = lambda: user
        app.dependency_overrides[get_db] = lambda: mock_db
        try:
            client = TestClient(app)
            r1 = client.put("/api/profile", json={"name": "A" * 300})
            self.assertEqual(r1.status_code, 422)
            r2 = client.post("/api/sessions", json={"title": "S" * 300})
            self.assertEqual(r2.status_code, 422)
            r3 = client.post("/api/projects", json={"title": "   "})
            self.assertEqual(r3.status_code, 422)
            r4 = client.post("/api/projects", json={"title": "OK", "template_type": "x" * 100})
            self.assertEqual(r4.status_code, 422)
        finally:
            app.dependency_overrides.clear()

    def test_m02_long_passwords_over_72_bytes_not_silently_truncated(self):
        pw1 = "A" * 72 + "SECRET_ONE"
        pw2 = "A" * 72 + "DIFFERENT_TWO"
        hashed = get_password_hash(pw1)
        self.assertTrue(verify_password(pw1, hashed))
        self.assertFalse(verify_password(pw2, hashed))


class TestRAGAndCopilotRegressions(unittest.TestCase):
    """C-07, C-08, C-11, H-18."""

    def test_c07_vni_normalizer_preserves_tech_and_english_tokens(self):
        preserved_queries = [
            "CO2 emissions and H2O vapor",
            "Solve dy/dx = 2x for x",
            "Compare ResNet50 with GPT4 and Llama3",
            "COVID19 vaccine trials in Python3",
            "Explain the Transformer self-attention mechanism",
        ]
        for q in preserved_queries:
            decoded, changed = decode_vni(q)
            self.assertEqual(decoded, q, f"VNI corrupted query: {q!r} -> {decoded!r}")
            self.assertFalse(changed, f"Query should not be modified by VNI: {q!r}")
            self.assertFalse(_needs_llm_spellcheck(q), f"English/formula query should skip Vietnamese LLM spellcheck: {q!r}")

        # Genuine VNI must still decode properly
        vni_decoded, vni_changed = decode_vni("chi tiet611 d9ie65n tu73")
        self.assertTrue(vni_changed)
        self.assertEqual(vni_decoded, "chi tiết điện tử")

    def test_c08_classify_domain_all_8_domains(self):
        cases = {
            "it": "Explain convolutional neural network Transformer deep learning algorithms",
            "physics": "How do gravitational waves propagate in general relativity and quantum mechanics?",
            "math": "Prove that the limit of a convergent sequence in real analysis is unique",
            "electronics": "Design an amplifier circuit using MOSFET transistor and PCB signal filtering",
            "medicine": "How does mitosis differ from meiosis and what is antibiotic resistance in clinical trials?",
            "law": "Compare civil litigation and international arbitration in contract statute law",
            "economics": "Analyze how central bank credit policy affects inflation and GDP macroeconomics",
            "agriculture": "How does drip irrigation improve crop yield and soil nitrogen management?",
        }
        for expected_domain, query in cases.items():
            got = classify_domain(query)
            self.assertEqual(got, expected_domain, f"Query {query!r} misrouted to {got!r}, expected {expected_domain!r}")

    def test_c11_h18_studio_graph_explicit_routing_and_nodes(self):
        # Explicit task_mode MUST override contradictory keywords in question
        self.assertEqual(
            route_studio_task({"task_mode": "polish", "question": "Please audit and cite this matrix"}),
            "tone_polish",
        )
        self.assertEqual(
            route_studio_task({"task_mode": "citation", "question": "Polish the grammar"}),
            "citation_suggest",
        )
        self.assertEqual(
            route_studio_task({"task_mode": "matrix", "question": "Audit my methodology"}),
            "literature_matrix",
        )
        self.assertEqual(
            route_studio_task({"task_mode": "audit", "question": "Cite a transformer paper"}),
            "reviewer2_audit",
        )
        self.assertEqual(
            route_studio_task({"task_mode": "expand", "question": "Shorten this sentence"}),
            "expand",
        )
        self.assertEqual(
            route_studio_task({"task_mode": "condense", "question": "Elaborate on this"}),
            "condense",
        )

        # Graph compiles cleanly with all 6 nodes
        graph = create_studio_agent_graph()
        self.assertIsNotNone(graph)

        # studio_nodes must pass k= (not top_k=) and accept str return value from retrieve_context
        from langchain_core.runnables import RunnableLambda
        fake_llm = RunnableLambda(lambda _x: "Synthesized academic output.")

        with patch("agent.studio_nodes.retrieve_context", return_value="Retrieved paper snippet about RAG.") as mock_ret, \
             patch("agent.studio_nodes._resolve_studio_llm", return_value=fake_llm):
            for fn in (literature_matrix_node, citation_suggest_node, reviewer2_audit_node):
                mock_ret.reset_mock()
                out = fn({"question": "Compare RAG grounding methods", "domain": "it"})
                self.assertIn("generation", out)
                self.assertEqual(out["generation"], "Synthesized academic output.")
                self.assertTrue(mock_ret.called)
                _, kwargs = mock_ret.call_args
                self.assertNotIn("top_k", kwargs, f"{fn.__name__} must not pass deprecated top_k=")
                self.assertIn("k", kwargs, f"{fn.__name__} must pass k= to retrieve_context")


class TestExportAndCompileRegressions(unittest.TestCase):
    """C-17 & ADR-04."""

    def test_c17_latex_escaping_preserves_math_and_citations(self):
        md = (
            "## 1. Results & Analysis\n\n"
            "Accuracy reached 95% on dataset_v2 with #1 rank, while $E = mc^2$ and "
            "\\cite{vaswani2017} remain intact.\n\n"
            "- Item one with 50% gain\n"
            "- Item two with A & B\n\n"
            "| Model | Score |\n"
            "| --- | --- |\n"
            "| RAG | 92% |\n"
        )
        tex = markdown_to_latex(md)
        self.assertIn(r"95\%", tex)
        self.assertIn(r"dataset\_v2", tex)
        self.assertIn(r"\#1", tex)
        self.assertIn(r"\&", tex)
        self.assertIn(r"$E = mc^2$", tex)
        self.assertIn(r"\cite{vaswani2017}", tex)
        self.assertIn(r"\begin{itemize}", tex)
        self.assertIn(r"\begin{tabular}", tex)

    def test_c17_multipage_real_title_and_sha256_cache(self):
        tmp_dir = tempfile.mkdtemp(prefix="qa_compile_")
        try:
            unique_title = "Quantum Photonic Interconnects Verification Study 2026"
            proj = SimpleNamespace(
                title=unique_title,
                abstract_text="We study photonic interconnects across 128 channels.",
                keywords=["Photonics", "Interconnects"],
                template_type="ieee_conference",
            )
            long_para = (
                "Modern photonic interconnects provide ultra-low latency signaling across distributed accelerator clusters "
                "while minimizing thermal dissipation under heavy transformer workloads. "
            ) * 80
            sections = [
                SimpleNamespace(title="Introduction", slug="intro", order_index=1, content_markdown=f"## Introduction\n\n{long_para}"),
                SimpleNamespace(title="Methodology", slug="method", order_index=2, content_markdown=f"## Methodology\n\n{long_para}"),
            ]
            latex_src, bib_src = build_project_latex_source(proj, sections, [])

            # Force PyMuPDF fallback deterministically to verify fallback quality + cache
            pid = f"qa_reg_{uuid.uuid4().hex[:8]}"
            with patch("backend.export_service.shutil.which", return_value=None):
                pdf_path_1, meta_1 = compile_pdf_with_metadata(
                    project_id=pid,
                    latex_source=latex_src,
                    bibtex_source=bib_src,
                    output_dir=tmp_dir,
                    project_title=unique_title,
                )
                self.assertEqual(meta_1["cache"], "MISS")
                self.assertTrue(os.path.exists(pdf_path_1))

                doc = fitz.open(pdf_path_1)
                try:
                    self.assertGreater(len(doc), 1, "Long manuscript must paginate across multiple pages")
                    first_page_text = doc[0].get_text("text")
                    self.assertIn("Quantum Photonic Interconnects", first_page_text)
                    self.assertNotIn("Empirical Evaluation of Tri-Tier Agentic RAG", first_page_text)
                finally:
                    doc.close()

                # Second identical compile must be a SHA-256 cache HIT
                pdf_path_2, meta_2 = compile_pdf_with_metadata(
                    project_id=pid,
                    latex_source=latex_src,
                    bibtex_source=bib_src,
                    output_dir=tmp_dir,
                    project_title=unique_title,
                )
                self.assertEqual(meta_2["cache"], "HIT")
                self.assertEqual(pdf_path_1, pdf_path_2)
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)


class TestFullStackApiEndToEnd(unittest.TestCase):
    """End-to-end in-process FastAPI + SQLite verification of Auth, CRUD, Assets, Compile, Export & Studio WS."""

    @classmethod
    def setUpClass(cls):
        from sqlalchemy import create_engine
        from sqlalchemy.dialects.postgresql import UUID as PGUUID
        from sqlalchemy.ext.compiler import compiles
        from sqlalchemy.orm import sessionmaker
        from sqlalchemy.pool import StaticPool

        @compiles(PGUUID, "sqlite")
        def _compile_pg_uuid_sqlite(type_, compiler, **kw):
            return "CHAR(36)"

        cls._orig_bind_proc = PGUUID.bind_processor
        cls._orig_res_proc = PGUUID.result_processor

        def _sqlite_bind_processor(self, dialect):
            if dialect.name == "sqlite":
                def process(value):
                    return str(value) if value is not None else None
                return process
            return cls._orig_bind_proc(self, dialect)

        def _sqlite_result_processor(self, dialect, coltype):
            if dialect.name == "sqlite":
                def process(value):
                    if value is None:
                        return None
                    return value if isinstance(value, uuid.UUID) else uuid.UUID(str(value))
                return process
            return cls._orig_res_proc(self, dialect, coltype)

        PGUUID.bind_processor = _sqlite_bind_processor
        PGUUID.result_processor = _sqlite_result_processor

        cls.engine = create_engine(
            "sqlite:///:memory:",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=cls.engine)
        cls.SessionTesting = sessionmaker(autocommit=False, autoflush=False, bind=cls.engine)

    @classmethod
    def tearDownClass(cls):
        from sqlalchemy.dialects.postgresql import UUID as PGUUID
        PGUUID.bind_processor = cls._orig_bind_proc
        PGUUID.result_processor = cls._orig_res_proc
        cls.engine.dispose()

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

    def test_e2e_auth_sessions_studio_assets_compile_export_and_ws(self):
        import base64
        import zipfile

        email = f"e2e_{uuid.uuid4().hex[:8]}@example.com"
        pw = "StrongPass123!"

        # 1. Register + H-05 case-insensitive login + M-05 UTC Z timestamp
        r_reg = self.client.post("/api/auth/register", json={"email": email, "password": pw, "full_name": "E2E User"})
        self.assertEqual(r_reg.status_code, 201, r_reg.text)
        self.assertTrue(r_reg.json()["created_at"].endswith("Z"))

        r_login = self.client.post("/api/auth/login", data={"username": email.upper(), "password": pw})
        self.assertEqual(r_login.status_code, 200, r_login.text)
        token = r_login.json()["access_token"]
        hdr = {"Authorization": f"Bearer {token}"}

        # 2. H-21 change password
        r_pw_bad = self.client.put("/api/auth/password", headers=hdr, json={"current_password": "WrongPassword!", "new_password": "NewPassword456!"})
        self.assertIn(r_pw_bad.status_code, (400, 401))
        r_pw_ok = self.client.put("/api/auth/password", headers=hdr, json={"current_password": pw, "new_password": "NewPassword456!"})
        self.assertEqual(r_pw_ok.status_code, 200, r_pw_ok.text)
        r_login_new = self.client.post("/api/auth/login", data={"username": email, "password": "NewPassword456!"})
        self.assertEqual(r_login_new.status_code, 200)

        # 3. H-12 session create & PATCH rename
        r_sess = self.client.post("/api/sessions", headers=hdr, json={"title": "Initial Chat"})
        self.assertEqual(r_sess.status_code, 201)
        sid = r_sess.json()["id"]
        r_ren = self.client.patch(f"/api/sessions/{sid}", headers=hdr, json={"title": "Renamed Chat"})
        self.assertEqual(r_ren.status_code, 200)
        self.assertEqual(r_ren.json()["title"], "Renamed Chat")

        # 4. H-20 benchmarks consistency ("Ours" matches summary)
        r_bm = self.client.get("/api/analysis/benchmarks?limit=10&offset=0", headers=hdr)
        self.assertEqual(r_bm.status_code, 200)
        bm = r_bm.json()
        ours = next((b for b in bm["baselines"] if "Ours" in b.get("model", "")), None)
        self.assertIsNotNone(ours)
        self.assertAlmostEqual(ours["faithfulness"], bm["summary"]["avg_faithfulness"], places=2)

        # 5. Studio project + H-16 sections reorder + references CRUD + C-01/H-02 IDOR block
        proj_title = f"In-Process E2E Manuscript {uuid.uuid4().hex[:6]}"
        r_p1 = self.client.post("/api/projects", headers=hdr, json={"title": proj_title, "template_type": "ieee_conference", "primary_domain": "it"})
        self.assertEqual(r_p1.status_code, 201)
        p1_id = r_p1.json()["id"]

        r_p2 = self.client.post("/api/projects", headers=hdr, json={"title": "Second Project", "template_type": "ieee_conference", "primary_domain": "it"})
        self.assertEqual(r_p2.status_code, 201)
        p2_id = r_p2.json()["id"]

        secs = self.client.get(f"/api/projects/{p1_id}/sections", headers=hdr).json()
        self.assertGreaterEqual(len(secs), 2)
        rev_ids = [s["id"] for s in reversed(secs)]
        r_reord = self.client.post(f"/api/projects/{p1_id}/sections/reorder", headers=hdr, json={"section_ids": rev_ids})
        self.assertEqual(r_reord.status_code, 200)
        self.assertEqual(r_reord.json()[0]["id"], rev_ids[0])

        # Cross-project reference IDOR blocked with 404
        r_ref2 = self.client.post(f"/api/projects/{p2_id}/references", headers=hdr, json={"bibtex_key": "other2025", "title": "Other Ref"})
        self.assertEqual(r_ref2.status_code, 201)
        r_idor = self.client.post(
            f"/api/projects/{p1_id}/sections/{secs[0]['id']}/citations",
            headers=hdr,
            json={"reference_id": r_ref2.json()["id"], "claim_text": "Unauthorized ref link"},
        )
        self.assertEqual(r_idor.status_code, 404)

        # Reference Create -> Update -> Delete (H-16)
        r_ref1 = self.client.post(
            f"/api/projects/{p1_id}/references",
            headers=hdr,
            json={"bibtex_key": "jiang2023active", "title": "Active RAG", "authors": "Jiang et al.", "year": 2023},
        )
        self.assertEqual(r_ref1.status_code, 201)
        ref1_id = r_ref1.json()["id"]
        r_ref_upd = self.client.put(f"/api/projects/{p1_id}/references/{ref1_id}", headers=hdr, json={"year": 2024})
        self.assertEqual(r_ref_upd.status_code, 200)
        self.assertEqual(r_ref_upd.json()["year"], 2024)

        # 6. ADR-01 Project Assets upload / fetch (?token=) / delete
        png_1x1 = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
        r_asset_bad = self.client.post(f"/api/projects/{p1_id}/assets", headers=hdr, files={"file": ("evil.exe", b"MZ\x90\x00", "application/octet-stream")})
        self.assertEqual(r_asset_bad.status_code, 400)

        r_asset = self.client.post(f"/api/projects/{p1_id}/assets", headers=hdr, files={"file": ("fig_arch.png", png_1x1, "image/png")})
        self.assertEqual(r_asset.status_code, 201, r_asset.text)
        aid = r_asset.json()["id"]
        r_af_noauth = self.client.get(f"/api/projects/{p1_id}/assets/{aid}/file")
        self.assertEqual(r_af_noauth.status_code, 401)
        r_af_ok = self.client.get(f"/api/projects/{p1_id}/assets/{aid}/file?token={token}")
        self.assertEqual(r_af_ok.status_code, 200)
        self.assertTrue(r_af_ok.content.startswith(b"\x89PNG"))

        # 7. C-17 / ADR-04 Compile (MISS -> HIT, real title) + Overleaf ZIP template_type override
        with patch("backend.export_service.shutil.which", return_value=None):
            r_c1 = self.client.post(f"/api/projects/{p1_id}/compile", headers=hdr)
            r_c2 = self.client.post(f"/api/projects/{p1_id}/compile", headers=hdr)
        self.assertEqual(r_c1.status_code, 200)
        self.assertEqual(r_c2.status_code, 200)
        self.assertEqual(r_c1.headers.get("x-compile-cache"), "MISS")
        self.assertEqual(r_c2.headers.get("x-compile-cache"), "HIT")
        pdf_doc = fitz.open(stream=r_c1.content, filetype="pdf")
        try:
            self.assertIn(proj_title, pdf_doc[0].get_text("text"))
        finally:
            pdf_doc.close()

        r_zip = self.client.get(f"/api/projects/{p1_id}/export/overleaf?template_type=springer_sn_jnl", headers=hdr)
        self.assertEqual(r_zip.status_code, 200)
        with zipfile.ZipFile(io.BytesIO(r_zip.content), "r") as zf:
            self.assertIn("main.tex", zf.namelist())
            self.assertIn("references.bib", zf.namelist())
            self.assertIn("sn-jnl", zf.read("main.tex").decode("utf-8"))

        r_tex_els = self.client.get(f"/api/projects/{p1_id}/export/latex?template_type=elsevier_elsarticle", headers=hdr)
        self.assertEqual(r_tex_els.status_code, 200)
        self.assertIn("elsarticle", r_tex_els.text)
        self.assertIn(r"\begin{frontmatter}", r_tex_els.text)

        # 8. M-13 Studio WebSocket rejects non-string text cleanly without dropping connection
        with self.client.websocket_connect(f"/api/ws/studio/{p1_id}?token={token}") as ws:
            ws.send_json({"mode": "polish", "text": 12345})
            err_msg = ws.receive_json()
            self.assertEqual(err_msg.get("type"), "error")
            self.assertIn("Invalid text", err_msg.get("message", ""))

        # Cleanup uploaded asset file
        r_asset_del = self.client.delete(f"/api/projects/{p1_id}/assets/{aid}", headers=hdr)
        self.assertEqual(r_asset_del.status_code, 204)


if __name__ == "__main__":
    unittest.main(verbosity=2)
