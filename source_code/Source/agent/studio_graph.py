import logging
from typing import Dict, Any
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import MemorySaver

from agent.state import GraphState
from agent.studio_nodes import (
    literature_matrix_node,
    citation_suggest_node,
    tone_polish_node,
    expand_node,
    condense_node,
    reviewer2_audit_node,
)

logger = logging.getLogger(__name__)

_EXPLICIT_MODE_MAP: Dict[str, str] = {
    "matrix": "literature_matrix",
    "literature_matrix": "literature_matrix",
    "citation": "citation_suggest",
    "citation_suggest": "citation_suggest",
    "cite": "citation_suggest",
    "polish": "tone_polish",
    "tone_polish": "tone_polish",
    "audit": "reviewer2_audit",
    "reviewer2_audit": "reviewer2_audit",
    "expand": "expand",
    "condense": "condense",
}


def route_studio_task(state: GraphState) -> str:
    """Routes execution prioritizing explicit task_mode / selected_doc over keyword guessing (H-18 fix)."""
    explicit_raw = state.get("task_mode") or state.get("selected_doc")
    if isinstance(explicit_raw, str):
        explicit_key = explicit_raw.strip().lower()
        if explicit_key in _EXPLICIT_MODE_MAP:
            return _EXPLICIT_MODE_MAP[explicit_key]

    # Fallback keyword routing ONLY when no explicit mode is provided
    query = str(state.get("question", "")).lower()
    if "audit" in query or "reviewer" in query:
        return "reviewer2_audit"
    if "expand" in query or "elaborate" in query:
        return "expand"
    if "condense" in query or "shorten" in query:
        return "condense"
    if "polish" in query or "tone" in query or "grammar" in query:
        return "tone_polish"
    if "cite" in query or "citation" in query or "bibtex" in query:
        return "citation_suggest"
    return "literature_matrix"


def create_studio_agent_graph():
    """Builds and compiles the specialized Academic Studio LangGraph agent."""
    workflow = StateGraph(GraphState)

    workflow.add_node("literature_matrix", literature_matrix_node)
    workflow.add_node("citation_suggest", citation_suggest_node)
    workflow.add_node("tone_polish", tone_polish_node)
    workflow.add_node("expand", expand_node)
    workflow.add_node("condense", condense_node)
    workflow.add_node("reviewer2_audit", reviewer2_audit_node)

    # Route at entrypoint
    workflow.add_conditional_edges(
        START,
        route_studio_task,
        {
            "literature_matrix": "literature_matrix",
            "citation_suggest": "citation_suggest",
            "tone_polish": "tone_polish",
            "expand": "expand",
            "condense": "condense",
            "reviewer2_audit": "reviewer2_audit",
        }
    )

    workflow.add_edge("literature_matrix", END)
    workflow.add_edge("citation_suggest", END)
    workflow.add_edge("tone_polish", END)
    workflow.add_edge("expand", END)
    workflow.add_edge("condense", END)
    workflow.add_edge("reviewer2_audit", END)

    memory = MemorySaver()
    app = workflow.compile(checkpointer=memory)
    return app

