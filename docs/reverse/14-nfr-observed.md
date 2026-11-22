# 14 - Non-Functional Requirements (Observed in Code)

| Category | Observed Mechanism / Value | Evidence | Confidence |
| :--- | :--- | :--- | :--- |
| **Caching** | In-memory `_db_cache` (Chroma), `_bm25_cache` (BM25), `_domains_cache` (`_DOMAINS_TTL = 30.0s`); disk BM25 pickle caches | `local_rag.py` (lines 43, 79–83) | `[CONFIRMED]` |
| **Background Queues** | FastAPI `BackgroundTasks` for PDF ingestion/re-indexing (`run_ingestion_background`); no Celery/Redis queue | `backend/main.py` (lines 368–376, 447, 495, 547–548) | `[CONFIRMED]` |
| **Compile Time Limit** | `subprocess.run(..., timeout=60)` on Tectonic LaTeX compilation | `backend/export_service.py` (line 142) | `[CONFIRMED]` |
| **Frontend Polling & Auto-Save** | `ChatExportsPanel` polls `GET /api/chat-exports` every `30_000ms`; `AcademicEditor` auto-saves via `useAutoSave` with `2000ms` debounce | `settings/page.tsx` (line 85), `AcademicEditor.tsx` (line 62) | `[CONFIRMED]` |
| **Retry Logic** | LangGraph post-generation self-correction bounded by `max_retries = 2` | `agent/edges.py` (line 104) | `[CONFIRMED]` |
| **LLM Keep-Alive & Context** | Ollama `keep_alive = "5m"`, `CONTEXT_WINDOW = 3072`, `MAX_TOKENS = 1024`, `TEMPERATURE = 0.0` | `local_rag.py` (lines 47–50) | `[CONFIRMED]` |
| **Docker Resource Limits** | `postgres`: 512M/1 CPU; `backend`: 2048M/2 CPU; `frontend`: 1024M/1 CPU | `docker-compose.yml` (lines 34–98) | `[CONFIRMED]` |
| **Healthcheck** | Docker `postgres` (`pg_isready` every 10s, 5 retries); `backend` (`/api/health` every 30s, 5s timeout, 3 retries) | `docker-compose.yml` (lines 27–32), `Dockerfile` (lines 39–40) | `[CONFIRMED]` |
| **Upload File Size Limit** | Not enforced in backend (`UploadFile` streamed directly to disk); FAQ copy claims `50MB` | `backend/main.py` (lines 213–240, 422–451), `settings/support/page.tsx` (line 12) | `[CONFIRMED]` |
| **Throughput / SLA / Availability Targets** | Not measurable from source code | - | `[UNKNOWN]` |

