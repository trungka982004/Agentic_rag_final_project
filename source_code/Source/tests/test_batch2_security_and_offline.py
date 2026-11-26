"""
Unit tests for Batch 2 security hardening & Strict Offline Mode:
- PythonREPL disabled by default, AST safety validation, isolated subprocess execution
- PDF upload validation (magic bytes %PDF- and 50MB size limit -> 413)
- CORS ALLOWED_ORIGINS does not default to wildcard '*'
- Strict Offline Mode blocks web_search & expert_consult in edges & nodes
- GET/PUT /api/settings/config persists strict_offline_mode on Profile.preferences

Pure in-process tests (no live PostgreSQL or local loopback sockets required).
"""

import io
import os
import sys
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

SOURCE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SOURCE_ROOT not in sys.path:
    sys.path.insert(0, SOURCE_ROOT)

from fastapi import BackgroundTasks, HTTPException, UploadFile
from backend.database import Base
from backend.schemas import SystemConfigUpdate
from agent.edges import route_question, decide_to_generate
from agent.nodes import (
    validate_python_code_ast,
    execute_python_safely,
    web_search_node,
    expert_consult_node,
)

with patch.object(Base.metadata, "create_all", return_value=None):
    from backend.main import (
        ALLOWED_ORIGINS,
        MAX_UPLOAD_SIZE_BYTES,
        get_system_config,
        update_system_config,
        upload_document,
    )


class TestBatch2SecurityAndOffline(unittest.TestCase):
    def test_cors_origins_not_wildcard(self):
        self.assertNotIn("*", ALLOWED_ORIGINS)
        self.assertGreaterEqual(len(ALLOWED_ORIGINS), 1)

    def test_python_repl_disabled_by_default(self):
        with patch.dict(os.environ, {"ENABLE_PYTHON_REPL": "false"}):
            with self.assertRaises(PermissionError):
                execute_python_safely("print(1 + 1)")

    def test_python_ast_blocks_dangerous_code(self):
        dangerous_samples = [
            "import os\nprint(os.listdir('.'))",
            "import subprocess\nsubprocess.run(['whoami'])",
            "open('/etc/passwd').read()",
            "eval('1+1')",
            "().__class__.__bases__[0].__subclasses__()",
        ]
        for snippet in dangerous_samples:
            with self.assertRaises(ValueError, msg=f"Should reject: {snippet}"):
                validate_python_code_ast(snippet)

    def test_python_safe_math_runs_when_enabled(self):
        with patch.dict(os.environ, {"ENABLE_PYTHON_REPL": "true"}):
            out = execute_python_safely("import math\nprint(int(math.sqrt(144)))", timeout_seconds=5)
            self.assertEqual(out, "12")

    def test_strict_offline_blocks_external_edges_and_nodes(self):
        offline_state = {
            "question": "compare latest AI trends",
            "expert_required": True,
            "python_repl": False,
            "web_fallback": True,
            "documents": [],
            "strict_offline_mode": True,
        }
        self.assertEqual(route_question(offline_state), "retrieve_local")
        self.assertEqual(decide_to_generate(offline_state), "generate")

        web_res = web_search_node(dict(offline_state, documents=[]))
        self.assertTrue(any("Strict Offline Mode" in d for d in web_res["documents"]))

        exp_res = expert_consult_node(dict(offline_state, documents=[]))
        self.assertTrue(any("Strict Offline Mode" in d for d in exp_res["documents"]))

    def test_upload_rejects_invalid_pdf_magic_bytes(self):
        fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.local")
        bad_file = UploadFile(filename="fake.pdf", file=io.BytesIO(b"NOT_A_PDF_CONTENT"))
        with self.assertRaises(HTTPException) as ctx:
            upload_document(
                background_tasks=BackgroundTasks(),
                file=bad_file,
                domain="it",
                current_user=fake_user,
            )
        self.assertEqual(ctx.exception.status_code, 400)

    def test_upload_enforces_size_limit(self):
        fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.local")
        oversized = b"%PDF-1.4\n" + (b"0" * 128)
        big_file = UploadFile(filename="huge.pdf", file=io.BytesIO(oversized))
        with patch("backend.main.MAX_UPLOAD_SIZE_BYTES", 64):
            with self.assertRaises(HTTPException) as ctx:
                upload_document(
                    background_tasks=BackgroundTasks(),
                    file=big_file,
                    domain="it",
                    current_user=fake_user,
                )
        self.assertEqual(ctx.exception.status_code, 413)
        self.assertEqual(MAX_UPLOAD_SIZE_BYTES, 50 * 1024 * 1024)

    def test_system_config_get_and_update(self):
        fake_user = SimpleNamespace(id=uuid.uuid4(), email="u@test.local")
        fake_profile = SimpleNamespace(user_id=fake_user.id, email=fake_user.email, preferences={})

        mock_query = MagicMock()
        mock_query.filter.return_value = mock_query
        mock_query.first.return_value = fake_profile

        mock_db = MagicMock()
        mock_db.query.return_value = mock_query

        updated = update_system_config(
            payload=SystemConfigUpdate(strict_offline_mode=True, temperature=0.35),
            db=mock_db,
            current_user=fake_user,
        )
        self.assertTrue(updated.strict_offline_mode)
        self.assertAlmostEqual(updated.temperature, 0.35)

        fetched = get_system_config(db=mock_db, current_user=fake_user)
        self.assertTrue(fetched.strict_offline_mode)
        self.assertAlmostEqual(fetched.temperature, 0.35)


if __name__ == "__main__":
    unittest.main(verbosity=2)

