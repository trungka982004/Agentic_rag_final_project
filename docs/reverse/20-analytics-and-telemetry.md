# 20 - Analytics and Telemetry

| Mechanism | Observed Implementation | Evidence | Confidence |
| :--- | :--- | :--- | :--- |
| **Product / User Analytics** | None implemented (no PostHog, Mixpanel, GA, or custom `/analytics` event endpoint). | Scanned `frontend/package.json`, `backend/main.py` | `[CONFIRMED]` |
| **Telemetry Disabled in Next.js** | `NEXT_TELEMETRY_DISABLED=1` set in frontend Dockerfile. | `frontend/Dockerfile` (lines 19, 26) | `[CONFIRMED]` |
| **Backend Logging** | Python `logging` (`logging.INFO`, `%(asctime)s - %(levelname)s - %(message)s`) across `local_rag.py`, `main.py`, `routers/*.py`, `tools/*.py`. | `local_rag.py` (line 54), `main.py` (line 19) | `[CONFIRMED]` |
| **WebSocket Agent Telemetry** | Real-time node execution events (`status`, `node_update`, `running`/`done`) streamed to client UI (`AgentThoughtBar.tsx`). Not persisted as structured analytics metrics. | `routers/chat.py`, `routers/studio_ws.py` (lines 73–112) | `[CONFIRMED]` |
| **Benchmark Logging (Offline)** | Evaluation harness writes benchmark outputs to CSV/JSON files (`evaluation_results.csv`/`.json`) when run via CLI. | `source_code/Source/evaluate.py`, `tests/benchmark_logger.py` | `[CONFIRMED]` |

