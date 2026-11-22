# 12 - Architecture

## 1. System Topology [CONFIRMED]
```mermaid
flowchart TB
    subgraph Client ["Next.js 16.2 / React 19 Frontend (:3000)"]
        ChatUI["/chat + ChatWindow"]
        StudioUI["/studio (Zone1 Outline, Zone2 Canvas, Zone3 Verifier)"]
        SettingsUI["/settings/*"]
    end

    subgraph Gateway ["FastAPI Gateway (:8000)"]
        REST["REST Routers (/api/auth, /sessions, /documents, /projects)"]
        WSChat["WS /api/ws/chat/{session_id}"]
        WSStudio["WS /api/ws/studio/{project_id}"]
        ExportSvc["export_service.py (Tectonic / PyMuPDF / ZIP)"]
    end

    subgraph AI ["LangGraph Orchestration"]
        ResearchGraph["agent/graph.py (Router -> RRF/Tavily/REPL -> Grader -> Generate -> Export)"]
        StudioGraph["agent/studio_graph.py (Matrix, Citation, Polish, Reviewer-2)"]
    end

    subgraph Storage ["Persistence & External Services"]
        PG["PostgreSQL 16 (:5432)"]
        Chroma["ChromaDB (8 domain_index) + BM25 Pickle Cache"]
        Disk["Local Disk (data/raw/*.pdf, static/avatars, temp_assets)"]
        Ollama["Local Ollama (qwen2.5:7b, bge-m3)"]
        Ext["DuckDuckGo, Tavily API, Google Docs/Sheets API"]
    end

    ChatUI <-->|REST + WS| Gateway
    StudioUI <-->|REST + WS| Gateway
    SettingsUI <-->|REST| REST
    WSChat --> ResearchGraph
    WSStudio --> StudioGraph
    REST --> PG
    REST --> Disk
    REST --> ExportSvc
    ResearchGraph --> Chroma
    ResearchGraph --> Ollama
    ResearchGraph --> Ext
    StudioGraph --> Ollama
```

## 2. Subsystems [CONFIRMED]
- **RAG / AI Pipeline**:
  - **Chunking**: `RecursiveCharacterTextSplitter(chunk_size=512, chunk_overlap=50)` (`ingestion.py` lines 84–88).
  - **Embeddings & LLM**: `OllamaEmbeddings(model="bge-m3")` and `ChatOllama(model="qwen2.5:7b", temperature=0.0, num_ctx=3072, num_predict=1024)` (`local_rag.py` lines 45–50, 71–72).
  - **Hybrid Retrieval**: `compute_weighted_rrf(..., k=60)` / `EnsembleRetriever` over domain-isolated ChromaDB + BM25 (`local_rag.py` lines 27–37).
  - **Citation Linking**: `DocumentSpan` stores normalized PDF coordinates `[bbox_x0, bbox_y0, bbox_x1, bbox_y1]`, linked via `InlineCitation` (`models.py` lines 124–157).
- **LaTeX Compile Service**: `export_service.py` checks `shutil.which("tectonic")` (60s timeout) and falls back to PyMuPDF 2-column letter PDF generation if Tectonic is absent (`export_service.py` lines 122–235).
- **Auth**: OAuth2 Bearer JWT (`HS256`), `bcrypt` password hashing via `passlib`, mandatory `JWT_SECRET` env var (`auth.py` lines 24–72).
- **File Storage**: Local filesystem only (`data/raw/{domain}/`, `static/avatars/`, `temp_assets/compiled_pdfs/`). No S3/object storage (`main.py`, `export_service.py`).

