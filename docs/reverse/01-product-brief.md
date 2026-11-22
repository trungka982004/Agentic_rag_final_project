# 01 - Product Brief

## 1. System Purpose & Core Capabilities [CONFIRMED]
The repository implements an end-to-end, local-first academic research and paper-writing platform consisting of two integrated workspaces:
1. **Multi-Domain Agentic RAG Research Chat (`/chat`)**:
   - Answers scientific queries over 8 domain-isolated local PDF collections (618 PDFs / 144,318 chunks stated in `README.md`) using hybrid `bge-m3` dense vectors + BM25 sparse retrieval via Weighted RRF (`source_code/Source/local_rag.py`, `README.md`).
   - Orchestrates a stateful LangGraph agent with intent routing, lexical relevance grading, DuckDuckGo web search fallback, Tavily expert search, isolated Python REPL execution, post-generation hallucination self-correction, and Google Docs/Sheets export (`source_code/Source/agent/graph.py`, `nodes.py`, `edges.py`).
2. **Academic Writing Studio IDE (`/studio`)**:
   - A 3-zone split-screen editor (`Zone1_Outline`, `Zone2_Canvas`, `Zone3_Verifier`) allowing researchers to draft structured LaTeX/Markdown manuscripts, manage BibTeX references, invoke AI writing copilots (literature matrix, citation suggestion, tone polish, Reviewer-2 audit), verify claims against PDF bounding-box spans, compile PDFs in-app via Tectonic/PyMuPDF, and export Overleaf-ready ZIP bundles (`source_code/Source/frontend/src/app/studio/page.tsx`, `backend/routers/projects.py`, `backend/routers/studio_ws.py`, `backend/export_service.py`).
3. **Document Library & Configuration Dashboard (`/settings/*`)**:
   - Manages user profiles/avatars, PDF corpus uploads/deletions/domain reassignments, citation formats, saved snippets, academic domain config, and Google Workspace export history (`source_code/Source/frontend/src/app/settings/*/page.tsx`, `backend/main.py`).

## 2. Target Users & Vision
| Aspect | Finding | Confidence | Evidence / Notes |
| :--- | :--- | :--- | :--- |
| **Stated Domain Focus** | Academic and scientific inquiry, peer-reviewed paper writing, laboratory/pre-publication privacy | `[CONFIRMED]` | `README.md` (lines 14, 70), `studio/page.tsx` (line 117) |
| **Product Vision & Long-term Strategy** | Cannot be fully derived from source code alone | `[UNKNOWN]` | Requires human product owner input (`22-needs-human-input.md`) |
| **Target User Demographics & Personas** | No user research or demographic profiles exist in code; implied roles are single-owner researchers/authors | `[UNKNOWN]` | Auth/DB models only have a single `User` entity with no team/role column (`backend/models.py` lines 8–20) |
| **Monetization / Pricing / Business Model** | Apache 2.0 open-source license; no billing, subscription, or quota enforcement exists in code | `[CONFIRMED]` | `LICENSE`, `backend/models.py` (no billing tables) |

## 3. Open Questions
1. Is the primary product identity a standalone Academic IDE (`/studio`) with Chat as a research companion, or a RAG Research Chat (`/chat`) with Studio as an export/drafting surface?
2. Are multi-user collaboration, shared projects, or peer-reviewer roles planned for the workspace?
3. What are the target success metrics (e.g., DAU, papers compiled, citation verification rate)?

