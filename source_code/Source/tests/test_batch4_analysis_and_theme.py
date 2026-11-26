"""
Unit tests for Batch 4 remediation:
- GET /api/analysis/benchmarks requires authentication (get_current_user)
- Parses evaluation_results.json cleanly and returns summary + 6 SOTA baselines + samples

Pure in-process tests (no live PostgreSQL or local loopback sockets required).
"""

import os
import sys
import unittest
import uuid
from types import SimpleNamespace
from unittest.mock import patch

SOURCE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SOURCE_ROOT not in sys.path:
    sys.path.insert(0, SOURCE_ROOT)

from backend.database import Base
from backend.auth import get_current_user

with patch.object(Base.metadata, "create_all", return_value=None):
    from backend.main import app, get_analysis_benchmarks


class TestBatch4AnalysisBenchmarks(unittest.TestCase):
    def test_benchmarks_route_requires_auth(self):
        deps = None
        for route in app.routes:
            if getattr(route, "path", None) == "/api/analysis/benchmarks":
                deps = [d.call for d in route.dependant.dependencies]
                break
        self.assertIsNotNone(deps, "/api/analysis/benchmarks route must exist")
        self.assertIn(get_current_user, deps)

    def test_benchmarks_returns_valid_aggregates_and_baselines(self):
        mock_user = SimpleNamespace(id=uuid.uuid4(), email="researcher@test.local")
        result = get_analysis_benchmarks(limit=10, current_user=mock_user)

        self.assertIn("summary", result)
        self.assertIn("baselines", result)
        self.assertIn("samples", result)
        self.assertEqual(len(result["baselines"]), 6)

        summary = result["summary"]
        self.assertGreaterEqual(summary["total_cases"], 1)
        self.assertLessEqual(len(result["samples"]), 10)
        for key in ("avg_context_precision", "avg_context_recall", "avg_faithfulness", "avg_answer_relevance"):
            self.assertGreaterEqual(summary[key], 0.0)
            self.assertLessEqual(summary[key], 1.0)


if __name__ == "__main__":
    unittest.main(verbosity=2)

