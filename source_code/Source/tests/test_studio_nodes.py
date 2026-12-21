import os
import unittest
import os
import sys

# Ensure backend and agent modules can be imported
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from agent.studio_nodes import (
    literature_matrix_node,
    citation_suggest_node,
    tone_polish_node,
    reviewer2_audit_node,
    _mask_katex_formulas,
    _restore_katex_formulas,
)
from agent.studio_graph import create_studio_agent_graph, route_studio_task

class TestAcademicStudioNodes(unittest.TestCase):
    def test_routing_logic(self):
        """Verify dynamic routing selects appropriate studio state nodes."""
        self.assertEqual(route_studio_task({"question": "audit this paragraph"}), "reviewer2_audit")
        self.assertEqual(route_studio_task({"question": "polish my tone"}), "tone_polish")
        self.assertEqual(route_studio_task({"question": "suggest citations for ResNet"}), "citation_suggest")
        self.assertEqual(route_studio_task({"question": "compare transformers in CV"}), "literature_matrix")

    @unittest.skipUnless(os.getenv("OLLAMA_LIVE") == "1", "Integration test requiring live Ollama server")
    def test_tone_polish_execution(self):
        """Verify tone polish node elevates draft text into formal scientific prose."""
        state = {
            "question": "we tested a lot of models and our rag is way better than normal chat.",
            "chat_history": []
        }
        res = tone_polish_node(state)
        self.assertIn("generation", res)
        self.assertTrue(len(res["generation"]) > 20)
        # Verify formal academic terms were generated
        gen_lower = res["generation"].lower()
        self.assertTrue("empirical" in gen_lower or "outperformed" in gen_lower or "evaluation" in gen_lower)

    def test_graph_compilation(self):
        """Verify LangGraph Academic Studio compiles with memory saver checkpoints."""
        graph = create_studio_agent_graph()
        self.assertIsNotNone(graph)
        self.assertTrue(hasattr(graph, "invoke"))

    def test_katex_placeholder_masking_and_restoration(self):
        """Verify deterministic KaTeX masking preserves inline, display, and equation/align environments."""
        sample = (
            "Using $S_{0}(q,d) = \\alpha \\cdot \\text{RRF}(d)$, $$E = mc^2$$, "
            "\\(a+b\\), \\[c=d\\], \\begin{equation}x=1\\end{equation}, and \\begin{align}y&=2\\end{align}."
        )
        masked, formulas = _mask_katex_formulas(sample)
        self.assertEqual(len(formulas), 6)
        for idx in range(6):
            self.assertIn(f"[[KATEX_{idx}]]", masked)
        self.assertNotIn("$S_{0}", masked)
        restored = _restore_katex_formulas(masked, formulas)
        self.assertEqual(restored, sample)

if __name__ == "__main__":
    unittest.main()
