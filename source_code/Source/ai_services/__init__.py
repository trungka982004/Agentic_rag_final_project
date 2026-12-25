"""
SciStudio AI Services v2.0 Core Infrastructure Package.

Provides shared foundation primitives used across all AI services:
- HybridDualEngine (Adaptive Privacy-Aware Router: Local Qwen + Gemini Flash/Pro)
- FastReranker (Local bge-reranker-v2-m3 with ultra-fast offline deterministic fallback)
- PriorityJobQueue (INTERACTIVE > BACKGROUND non-blocking async/threadpool queue)
"""

from ai_services.dual_engine import (
    DualReviewResult,
    EngineResponse,
    HybridDualEngine,
    MAX_ITERATIONS,
    clamp_iterations,
    get_dual_engine,
    reset_dual_engine,
)
from ai_services.job_queue import (
    JobRecord,
    Priority,
    PriorityJobQueue,
    get_job_queue,
    reset_job_queue,
)
from ai_services.reranker import (
    BADGE_LABELS_VI,
    FastReranker,
    get_reranker,
    reset_reranker,
)

__all__ = [
    "BADGE_LABELS_VI",
    "DualReviewResult",
    "EngineResponse",
    "FastReranker",
    "HybridDualEngine",
    "JobRecord",
    "MAX_ITERATIONS",
    "Priority",
    "PriorityJobQueue",
    "clamp_iterations",
    "get_dual_engine",
    "get_job_queue",
    "get_reranker",
    "reset_dual_engine",
    "reset_job_queue",
    "reset_reranker",
]
