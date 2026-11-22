# 00 - Repository Map

## 1. Top-Level Structure [CONFIRMED]
| Path | Role / Contents | Confidence | Evidence |
| :--- | :--- | :--- | :--- |
| `/` | Root workspace containing docs, manuscripts, source code, and env examples | `[CONFIRMED]` | `README.md`, `.env.example`, `LICENSE` |
| `/source_code/Source/` | Main fullstack application (backend, frontend, AI agent, baselines, tests, data, db) | `[CONFIRMED]` | `source_code/Source/docker-compose.yml` |
| `/docs/` | Project documentation, `paper_roadmap/`, `software_upgrade_plan/`, audit logs | `[CONFIRMED]` | `docs/README.md`, `docs/REVISION_EXECUTION_AND_AUDIT_LOG.md` |
| `/feedback/` | Advisor feedback and review audit documents (gitignored) | `[CONFIRMED]` | `.gitignore` (line 101) |
| `/manuscripts/` | Scientific manuscripts and figures (gitignored) | `[CONFIRMED]` | `.gitignore` (line 95) |
| `/science_paper_assets/` | Legacy paper drafts, experiment scripts, and charts (gitignored) | `[CONFIRMED]` | `.gitignore` (line 94) |
| `/KLTN_OVERLEAF_AND_UPGRADE_PACKAGE/` | Generated Overleaf submission packages and manuscript copies (gitignored) | `[CONFIRMED]` | `.gitignore` (line 93) |

---

## 2. Tech Stack, Languages & Frameworks [CONFIRMED]
| Layer | Technology | Version / Details | Evidence |
| :--- | :--- | :--- | :--- |
| **Backend Language** | Python | 3.11 in Docker; 3.10+ stated in README | `source_code/Source/Dockerfile` (line 4), `README.md` (line 5) |
| **Backend Framework** | FastAPI + Uvicorn | ASGI gateway, REST & WebSockets | `source_code/Source/requirements.txt` (lines 18–19), `source_code/Source/backend/main.py` |
| **AI / Agent Orchestration** | LangGraph + LangChain | Stateful directed graph (`StateGraph`) | `source_code/Source/requirements.txt` (lines 1–8), `source_code/Source/agent/graph.py` |
| **Local LLM & Embeddings** | Ollama (`Qwen2.5 7B`, `bge-m3`) | Local inference via `langchain-ollama` | `source_code/Source/requirements.txt` (line 4), `README.md` (lines 21, 70) |
| **Vector & Sparse Search** | ChromaDB + `rank_bm25` | 8 domain-isolated Chroma collections + disk-cached BM25 | `source_code/Source/requirements.txt` (lines 5, 7, 13), `source_code/Source/local_rag.py` |
| **PDF Processing & Compile** | PyMuPDF (`fitz`), `pypdf`, Tectonic | Bounding-box extraction + LaTeX-to-PDF compilation | `source_code/Source/requirements.txt` (lines 6, 27), `source_code/Source/Dockerfile` (lines 21–24) |
| **Relational ORM & DB** | SQLAlchemy + PostgreSQL 16 (or SQLite) | `psycopg2-binary`, `postgres:16-alpine` | `source_code/Source/requirements.txt` (lines 20–21), `source_code/Source/docker-compose.yml` (line 15) |
| **Frontend Framework** | Next.js + React + TypeScript | Next.js `16.2.9` (Docker/README label says Next.js 14), React `19.2.4`, TS `^5` | `source_code/Source/frontend/package.json` (lines 24–26, 43) |
| **UI & Styling** | Tailwind CSS v4, Lucide React | `@tailwindcss/postcss ^4`, `lucide-react ^1.22.0` | `source_code/Source/frontend/package.json` (lines 22, 35, 42) |
| **Rich Text & Math/PDF UI** | Tiptap v3, KaTeX, Mermaid, `react-pdf`, Zustand | `@tiptap/react ^3.32.2`, `katex ^0.19.1`, `react-pdf ^11.0.0`, `zustand ^5.0.16` | `source_code/Source/frontend/package.json` (lines 12–32) |

---

## 3. Package Managers, Build & Deployment Files [CONFIRMED]
| Category | File / Tool | Purpose | Evidence |
| :--- | :--- | :--- | :--- |
| **Python Packages** | `pip` + `requirements.txt` | Installs backend, LangGraph, RAG, and PDF dependencies | `source_code/Source/requirements.txt`, `source_code/Source/Dockerfile` (line 30) |
| **Node Packages** | `npm` + `package-lock.json` | Installs Next.js frontend dependencies (`npm ci`) | `source_code/Source/frontend/package.json`, `source_code/Source/frontend/Dockerfile` (lines 11–12) |
| **Container Orchestration** | Docker Compose (`docker-compose.yml`) | Runs `postgres` (5433:5432), `backend` (8000:8000), `frontend` (3000:3000) | `source_code/Source/docker-compose.yml` (lines 11–99) |
| **Backend Container** | `Dockerfile` | Python 3.11-slim + Tectonic binary + Uvicorn server | `source_code/Source/Dockerfile` (lines 4–43) |
| **Frontend Container** | `frontend/Dockerfile` | Multi-stage Node 20-alpine `npm run build` -> `npm start` | `source_code/Source/frontend/Dockerfile` (lines 4–38) |
| **CI/CD Pipelines** | None present | No `.github/workflows` or CI config found in repo | Checked `.github` existence (`False`) `[CONFIRMED]` |

---

## 4. Environment & Configuration Files (Names Only) [CONFIRMED]
| File Path | Purpose | Evidence |
| :--- | :--- | :--- |
| `.env.example` (root) | Template for `JWT_SECRET`, `DATABASE_URL`, `ACADEMIC_STUDIO_ENABLED`, `TECTONIC_BIN_PATH`, `TAVILY_API_KEY`, `OLLAMA_NUM_GPU`, `CONTEXT_WINDOW` | `.env.example` (lines 1–24) |
| `source_code/Source/.env.example` | Template for `TAVILY_API_KEY`, `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `JWT_SECRET`, `TECTONIC_BIN_PATH` | `source_code/Source/.env.example` (lines 1–19) |
| `source_code/Source/.env` | Local runtime environment variables (gitignored) | `.gitignore` (line 64) |
| `source_code/Source/frontend/.env.local` | Local Next.js environment variables (gitignored) | `.gitignore` (line 65) |
| `source_code/Source/credentials.json`, `token.json` | Google Workspace OAuth credentials/token files (gitignored) | `.gitignore` (lines 71–72) |
| `source_code/Source/frontend/next.config.mjs` | Empty Next.js config (`const nextConfig = {};`) | `source_code/Source/frontend/next.config.mjs` (lines 1–4) |
| `source_code/Source/frontend/tsconfig.json` | TypeScript strict config with `@/*` path alias | `source_code/Source/frontend/tsconfig.json` (lines 1–34) |

---

## 5. Identified Modules & Services [CONFIRMED]
| Module / Service | Directory / File | Responsibilities | Evidence |
| :--- | :--- | :--- | :--- |
| **Frontend Web Client** | `source_code/Source/frontend/src/` | Auth UI, Chat UI (`/chat`), Academic Studio IDE (`/studio`), Settings (`/settings/*`) | `source_code/Source/frontend/src/app/` |
| **Backend API Gateway** | `source_code/Source/backend/` | FastAPI REST endpoints, JWT Auth, SQLAlchemy models, Export service, WebSocket endpoints | `source_code/Source/backend/main.py`, `routers/*.py` |
| **AI / RAG Pipeline** | `source_code/Source/agent/`, `local_rag.py`, `tools/` | LangGraph research graph (`graph.py`) & studio copilot graph (`studio_graph.py`), hybrid RRF retrieval, DuckDuckGo/Tavily/Python REPL/Google Workspace tools | `source_code/Source/agent/graph.py`, `studio_graph.py`, `local_rag.py` |
| **Compile & Export Service** | `source_code/Source/backend/export_service.py` | Overleaf ZIP export, IEEE/ACM/LNCS LaTeX generation, Tectonic / PyMuPDF PDF compilation | `source_code/Source/backend/export_service.py` |
| **Database & Vector Store** | `source_code/Source/backend/database.py`, `db/` | PostgreSQL/SQLite relational persistence + 8 ChromaDB vector stores + BM25 pickle caches | `source_code/Source/backend/database.py`, `docker-compose.yml` (line 63) |
| **Storage (PDFs & Avatars)** | `source_code/Source/data/`, `static/avatars/`, `temp_assets/` | 618 domain-partitioned PDFs, uploaded user avatars, compiled PDFs | `source_code/Source/backend/main.py` (lines 41, 52), `docker-compose.yml` (lines 64–65) |
| **Baselines & Evaluation** | `source_code/Source/baselines/`, `evaluate.py`, `tests/` | 5 RAG baselines, evaluation harness, unit/benchmark suites | `source_code/Source/baselines/`, `tests/` |
| **Automation Scripts** | `source_code/Source/scripts/` | PDF bounding-box extraction, figure generation, test-case cleaning, packaging | `source_code/Source/scripts/` |

