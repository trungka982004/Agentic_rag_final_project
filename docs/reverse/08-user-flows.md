# 08 - User Flows

## 1. Flow A: Upload PDF -> Ingest -> Research Chat -> Grounded Answer [CONFIRMED]
1. User navigates to `/settings/library` (or drags PDF into `ChatWindow.tsx` lines 72–85).
2. Frontend calls `POST /api/documents/upload` with `file` (`.pdf`) and `domain` (`backend/main.py` lines 422–451).
   - **Failure Path**: Non-`.pdf` returns `400 Only PDF files are supported`; empty sanitized domain returns `400 Invalid domain name`.
3. Backend writes PDF to `data/raw/{domain}/{filename}` and schedules `run_ingestion_background(domain)`, clearing RAG caches and running `ingest_docs` (`PyPDFLoader` + `chunk_size=512` + `bge-m3` into ChromaDB).
4. User opens `/chat/[session_id]` (`SessionPage`) and sends a query over `WS /api/ws/chat/{session_id}?token={jwt}` (`backend/routers/chat.py` lines 80–150).
   - **Failure Path**: Invalid JWT or non-owned session closes WebSocket with code `1008`; invalid JSON returns `{"type": "error", "message": "Invalid JSON format"}`.
5. `agent_app` (LangGraph) executes `route_question` -> `retrieve_local` (or `expert_consult` / `python_repl`) -> `grade_documents` -> `web_search` fallback if `web_fallback` -> `generate` -> `grade_generation_v_documents_and_question` (`max_retries=2`) (`agent/graph.py`, `edges.py`).

```mermaid
flowchart LR
    A["/settings/library or Chat Drop"] -->|POST /api/documents/upload| B{"Valid .pdf & domain?"}
    B -- No --> B1["400 Error"]
    B -- Yes --> C["Save data/raw + Background Chroma/BM25 Ingest"]
    C --> D["/chat/[session_id] WS Send"]
    D --> E{"Valid JWT & Session?"}
    E -- No --> E1["WS Close 1008"]
    E -- Yes --> F["LangGraph: Router -> Tier 1/3/REPL -> Grader -> Generator"]
    F --> G["Stream Answer + Optional Google Docs/Sheets Export"]
```

## 2. Flow B: Studio Drafting -> AI Copilot -> Click-to-Verify PDF Span [CONFIRMED]
1. User opens `/studio` (`studio/page.tsx` lines 66–89). Frontend calls `GET /api/projects` (creates starter project if empty, or falls back to local mock `demo-proj-001` if backend/auth fails).
2. User selects a section in `Zone1_Outline` and edits Markdown/LaTeX in `AcademicEditor.tsx` (`Zone2_Canvas`). `useAutoSave` debounces `2000ms` and sends `PUT /api/projects/{id}/sections/{sid}` (`backend/routers/projects.py` lines 175–202).
3. User highlights text or types `/` (`SlashMenu` / `FloatingAIToolbar`) to invoke `WS /api/ws/studio/{project_id}` (`matrix`, `citation`, `polish`, `audit`) (`backend/routers/studio_ws.py` lines 36–112).
   - **Failure Path**: Empty text returns `{"type": "error", "message": "Text payload cannot be empty"}`.
4. User clicks a citation in `Zone2_Canvas` -> `studioStore.setActiveCitation(...)` & `setZone3View('verifier')` -> `Zone3Pane` / `SplitPDFViewer` fetches `GET /api/documents/{domain}/{name}/pdf` and `GET /api/documents/{domain}/{name}/spans` to jump to page and highlight `[x0, y0, x1, y1]` (`backend/main.py` lines 386–420).

## 3. Flow C: Compile Preprint PDF & Export Overleaf ZIP [CONFIRMED]
1. User opens `ExportModal.tsx` from `/studio`.
2. Clicking PDF compile triggers `POST /api/projects/{id}/compile` (`ExportModal.tsx` lines 31–56, `projects.py` lines 265–286).
   - **Backend Execution**: `build_project_latex_source` -> `compile_pdf_in_app` (runs Tectonic subprocess; falls back to PyMuPDF PDF rendering if Tectonic unavailable).
   - **Failure Path**: `!response.ok` triggers `alert('Could not compile PDF preprint. Check backend connection.')`.
3. Clicking Overleaf ZIP or BibTeX opens `GET /api/projects/{id}/export/overleaf` or `/export/bibtex` in new tab (`ExportModal.tsx` lines 58–65).
   - **Note**: `handleDownloadOverleaf` and `handleDownloadBibtex` use `window.open(...)` without passing the `Authorization: Bearer` header, which will fail `401` on authenticated endpoints unless token handling is changed (`ExportModal.tsx` lines 58–65) `[CONFIRMED]`.

