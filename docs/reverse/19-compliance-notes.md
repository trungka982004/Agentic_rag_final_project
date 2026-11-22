# 19 - Compliance Notes (Data Storage & Third-Party Transmission)

*Factual inventory of data storage and external transmission observed in code (not legal advice).*

| Data Asset / Flow | Storage / Transmission Behavior | Evidence | Confidence |
| :--- | :--- | :--- | :--- |
| **Local PDF Corpus & Vectors** | Uploaded PDFs stored on local disk (`data/raw/{domain}/`); embedded locally via Ollama `bge-m3` into local ChromaDB (`db/vector_stores/`) and BM25 pickle caches (`db/bm25_caches/`). | `backend/main.py` (437–444), `ingestion.py` (14, 52–56), `local_rag.py` (42–45) | `[CONFIRMED]` |
| **User Accounts & Profiles** | `email`, `bcrypt`-hashed passwords, `Profile` metadata, `ChatSession`, `Message`, `Project`, `PaperSection`, `ProjectReference` stored in PostgreSQL (or SQLite fallback). Avatars stored on local disk (`static/avatars/`). | `backend/models.py`, `auth.py` (34), `main.py` (225–228) | `[CONFIRMED]` |
| **Local LLM Inference** | Queries, retrieved chunks, and Studio draft text are sent to local Ollama (`http://host.docker.internal:11434` in Docker or localhost). Zero cloud LLM transmission in default config. | `docker-compose.yml` (57), `local_rag.py` (71–72) | `[CONFIRMED]` |
| **DuckDuckGo Web Search (Tier 2)** | Triggered when `web_fallback` is set; sends condensed user query externally to DuckDuckGo (`max_results=3`, 10-min in-memory cache). | `tools/web_search.py` (26–55), `agent/edges.py` (42–44) | `[CONFIRMED]` |
| **Tavily Expert Search (Tier 3)** | Triggered when query matches `EXPERT_KEYWORDS`; sends query externally to Tavily API using `TAVILY_API_KEY` (10-min in-memory cache). | `tools/expert_search.py` (23–56), `agent/nodes.py` (23, 139) | `[CONFIRMED]` |
| **Google Workspace Export** | When `EXPORT_KEYWORDS` match, sends generated report/table content via OAuth2 (`credentials.json`, `token.json`) to Google Docs / Sheets / Drive APIs. | `tools/google_workspace.py`, `agent/nodes.py` (15, 25) | `[CONFIRMED]` |
| **Python REPL Sandbox** | Executes LLM-generated Python snippets in-process via `langchain_experimental.utilities.PythonREPL`. | `agent/nodes.py` (line 10) | `[CONFIRMED]` |

