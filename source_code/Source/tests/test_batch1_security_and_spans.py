"""
Unit tests for Batch 1 remediation:
- DocumentSpan ORM/endpoint schema alignment (/api/documents/{domain}/{doc_name}/spans)
- Authentication guards on /api/documents*, /api/ws/studio/{project_id}
- Project ownership checks on sections, references, and BibTeX export
- Path traversal protection on /api/documents/{domain}/{doc_name}/pdf

Pure in-process tests (no live PostgreSQL or local loopback sockets required).
"""

import os
import sys
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

SOURCE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SOURCE_ROOT not in sys.path:
    sys.path.insert(0, SOURCE_ROOT)

from fastapi import HTTPException
from backend.database import Base
from backend.auth import get_current_user
from backend.models import DocumentSpan
from backend.schemas import PaperSectionUpdate
from backend.routers.projects import (
    update_section,
    delete_section,
    list_references,
    export_bibtex_source,
)
from backend.routers.studio_ws import studio_websocket_endpoint

with patch.object(Base.metadata, "create_all", return_value=None):
    from backend.main import app, get_document_spans, stream_document_pdf


def _run_coroutine_sync(coro):
    """Drive a coroutine whose awaits resolve immediately without creating an event loop."""
    try:
        coro.send(None)
    except StopIteration as exc:
        return exc.value
    raise RuntimeError("Coroutine yielded unexpectedly in synchronous test")


class _SyncAwaitable:
    def __init__(self, result=None):
        self.result = result
        self.called = False
        self.calls = []

    def __call__(self, *args, **kwargs):
        self.called = True
        self.calls.append((args, kwargs))
        return self

    def __await__(self):
        if False:
            yield
        return self.result


class TestBatch1SecurityAndSpans(unittest.TestCase):
    def _mock_user(self, user_id=None, email="researcher@test.local"):
        return SimpleNamespace(id=user_id or uuid.uuid4(), email=email)

    def test_documents_routes_have_auth_dependency(self):
        target_paths = {
            "/api/documents",
            "/api/documents/{domain}/{doc_name:path}/pdf",
            "/api/documents/{domain}/{doc_name:path}/spans",
        }
        found = {}
        for route in app.routes:
            path = getattr(route, "path", None)
            if path in target_paths:
                deps = [d.call for d in route.dependant.dependencies]
                found[path] = deps

        self.assertEqual(set(found.keys()), target_paths)
        for path, deps in found.items():
            self.assertIn(
                get_current_user,
                deps,
                f"Route {path} must depend on get_current_user",
            )

    def test_get_document_spans_uses_real_orm_columns(self):
        mock_user = self._mock_user()
        span_id = uuid.uuid4()
        fake_span = SimpleNamespace(
            id=span_id,
            document_name="attention_is_all_you_need.pdf",
            page_number=2,
            bbox_x0=0.1,
            bbox_y0=0.2,
            bbox_x1=0.8,
            bbox_y1=0.3,
            text_content="We propose a new simple network architecture, the Transformer.",
            chunk_id="chunk_001",
        )

        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.order_by.return_value = mock_query
        mock_query.limit.return_value = mock_query
        mock_query.all.return_value = [fake_span]

        mock_db = MagicMock()
        mock_db.query.return_value = mock_query

        data = get_document_spans(
            domain="it",
            doc_name="attention_is_all_you_need.pdf",
            page=2,
            db=mock_db,
            current_user=mock_user,
        )
        self.assertEqual(len(data), 1)
        self.assertEqual(data[0]["id"], str(span_id))
        self.assertEqual(data[0]["doc_name"], "attention_is_all_you_need.pdf")
        self.assertEqual(data[0]["raw_text"], fake_span.text_content)
        self.assertEqual(data[0]["chunk_id"], "chunk_001")
        self.assertEqual(data[0]["span_index"], 0)
        self.assertEqual(data[0]["bbox"], [0.1, 0.2, 0.8, 0.3])

        self.assertTrue(hasattr(DocumentSpan, "document_name"))
        self.assertTrue(hasattr(DocumentSpan, "text_content"))
        self.assertTrue(hasattr(DocumentSpan, "chunk_id"))

    def test_pdf_stream_blocks_path_traversal(self):
        mock_user = self._mock_user()
        with self.assertRaises(HTTPException) as ctx:
            stream_document_pdf(domain="it", doc_name="../../.env", current_user=mock_user)
        self.assertEqual(ctx.exception.status_code, 400)

    def test_project_ownership_enforced_on_sections_refs_bibtex(self):
        mock_user = self._mock_user()
        project_id = uuid.uuid4()
        section_id = uuid.uuid4()

        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.first.return_value = None  # Project not owned by current_user

        mock_db = MagicMock()
        mock_db.query.return_value = mock_query

        with self.assertRaises(HTTPException) as ctx1:
            update_section(
                project_id=project_id,
                section_id=section_id,
                section_in=PaperSectionUpdate(content_markdown="hacked"),
                db=mock_db,
                current_user=mock_user,
            )
        self.assertEqual(ctx1.exception.status_code, 404)

        with self.assertRaises(HTTPException) as ctx2:
            delete_section(
                project_id=project_id,
                section_id=section_id,
                db=mock_db,
                current_user=mock_user,
            )
        self.assertEqual(ctx2.exception.status_code, 404)

        with self.assertRaises(HTTPException) as ctx3:
            list_references(project_id=project_id, db=mock_db, current_user=mock_user)
        self.assertEqual(ctx3.exception.status_code, 404)

        with self.assertRaises(HTTPException) as ctx4:
            export_bibtex_source(project_id=project_id, db=mock_db, current_user=mock_user)
        self.assertEqual(ctx4.exception.status_code, 404)

    def test_studio_ws_rejects_missing_or_invalid_token(self):
        mock_db = MagicMock()
        project_id = str(uuid.uuid4())

        ws_missing = SimpleNamespace(close=_SyncAwaitable(), accept=_SyncAwaitable())
        _run_coroutine_sync(studio_websocket_endpoint(ws_missing, project_id, token=None, db=mock_db))
        self.assertTrue(ws_missing.close.called)
        self.assertEqual(ws_missing.close.calls[0][1].get("code"), 1008)
        self.assertFalse(ws_missing.accept.called)

        ws_invalid = SimpleNamespace(close=_SyncAwaitable(), accept=_SyncAwaitable())
        _run_coroutine_sync(
            studio_websocket_endpoint(ws_invalid, project_id, token="invalid.jwt.token", db=mock_db)
        )
        self.assertTrue(ws_invalid.close.called)
        self.assertEqual(ws_invalid.close.calls[0][1].get("code"), 1008)
        self.assertFalse(ws_invalid.accept.called)


if __name__ == "__main__":
    unittest.main(verbosity=2)
