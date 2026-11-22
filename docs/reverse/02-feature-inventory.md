# 02 - Feature Inventory

| Feature | Lifecycle Stage | Status | Evidence | Confidence |
| :--- | :--- | :--- | :--- | :--- |
| **User Registration, Login & JWT Auth** | Scope | Exists | `backend/main.py` (lines 151–193), `frontend/src/app/login/page.tsx`, `register/page.tsx` | `[CONFIRMED]` |
| **Profile & Avatar Management** | Scope | Exists | `backend/main.py` (lines 194–240), `frontend/src/app/settings/profile/page.tsx` | `[CONFIRMED]` |
| **Multi-Domain PDF Library & Upload** | Discover | Exists | `backend/main.py` (lines 378–452), `frontend/src/app/settings/library/page.tsx` | `[CONFIRMED]` |
| **Bulk Delete & Domain Reassignment of PDFs** | Discover | Exists | `backend/main.py` (lines 457–555), `settings/library/page.tsx` | `[CONFIRMED]` |
| **Domain-Isolated Hybrid RAG Chat (BM25 + bge-m3 RRF)** | Discover / Read | Exists | `local_rag.py`, `agent/graph.py`, `backend/routers/chat.py`, `frontend/src/app/chat/[session_id]/page.tsx` | `[CONFIRMED]` |
| **DuckDuckGo Web Search Fallback (Tier 2)** | Discover | Exists | `tools/web_search.py`, `agent/nodes.py`, `agent/edges.py` | `[CONFIRMED]` |
| **Tavily Expert Search (Tier 3)** | Discover | Exists | `tools/expert_search.py`, `agent/nodes.py`, `agent/edges.py` | `[CONFIRMED]` |
| **Python REPL Sandbox Execution** | Analyze | Exists | `agent/nodes.py`, `agent/edges.py` | `[CONFIRMED]` |
| **Two-Phase Verification (Lexical Overlap + LLM Grader)** | Analyze / Review | Exists | `agent/nodes.py` (`grade_documents_node`, hallucination grader) | `[CONFIRMED]` |
| **PDF Streaming & Bounding-Box Span Viewer** | Read | Exists | `backend/main.py` (lines 386–420), `scripts/extract_pdf_spans.py`, `components/studio/Zone3_Verifier/` | `[CONFIRMED]` |
| **Click-to-Verify Citation Jumping** | Read / Review | Exists | `frontend/src/lib/studioStore.ts`, `components/studio/Zone2_Canvas/`, `Zone3_Verifier/` | `[CONFIRMED]` |
| **Academic Project & Outline Section Management** | Plan / Write | Exists | `backend/routers/projects.py` (lines 37–221), `components/studio/Zone1_Outline/` | `[CONFIRMED]` |
| **Tiptap WYSIWYG + KaTeX + Citation Editor with Auto-Save** | Write | Exists | `components/studio/Zone2_Canvas/AcademicEditor.tsx`, `hooks/useAutoSave.ts` | `[CONFIRMED]` |
| **Studio AI Copilot (Literature Matrix, Citation Suggest, Tone Polish, Reviewer-2 Audit)** | Plan / Write / Review | Exists | `backend/routers/studio_ws.py`, `agent/studio_graph.py`, `agent/studio_nodes.py` | `[CONFIRMED]` |
| **BibTeX Reference Management** | Write | Exists | `backend/routers/projects.py` (lines 225–261), `frontend/src/app/settings/citations/page.tsx` | `[CONFIRMED]` |
| **Saved Snippets & Citations Settings** | Plan / Write | Partial | `frontend/src/app/settings/snippets/page.tsx`, `citations/page.tsx` (need to verify if backed by API or localStorage) | `[INFERRED]` |
| **Academic Domain & Model Config Settings** | Scope | Partial | `frontend/src/app/settings/academic/page.tsx`, `config/page.tsx` (need to check backend persistence) | `[INFERRED]` |
| **In-App LaTeX-to-PDF Compilation (Tectonic / PyMuPDF Fallback)** | Submit | Exists | `backend/routers/projects.py` (lines 265–286), `backend/export_service.py` | `[CONFIRMED]` |
| **Overleaf ZIP / Raw LaTeX / BibTeX Export** | Submit | Exists | `backend/routers/projects.py` (lines 288–337), `components/studio/ExportModal.tsx` | `[CONFIRMED]` |
| **Google Docs & Sheets Report Export** | Submit | Exists | `tools/google_workspace.py`, `backend/main.py` (`GET /api/chat-exports`) | `[CONFIRMED]` |
| **Mermaid Diagram Rendering in Chat** | Analyze / Read | Exists | `tools/mermaid_renderer.py`, `frontend/src/components/MermaidRenderer.tsx` | `[CONFIRMED]` |
| **Offline / Demo Mock Project Fallback in Studio** | Write | Exists | `frontend/src/app/studio/page.tsx` (lines 87–150+ fallback when backend unavailable) | `[CONFIRMED]` |
| **Real-Time Multi-User Collaborative Editing (CRDT)** | Write | Planned | Mentioned only in `docs/REVISION_EXECUTION_AND_AUDIT_LOG.md` (line 127) | `[CONFIRMED]` |

