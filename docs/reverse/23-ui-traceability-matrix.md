# 23 - UI Traceability Matrix

## 1. Screen-to-Code Traceability [CONFIRMED]
| Conceptual Screen | Route(s) | User Stories | Data Entities | API / WS Endpoints | Key States | Feature Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Home / Auth** | `/`, `/login`, `/register` | `US-01` | `User`, `Profile` | `POST /api/auth/register`, `/login`, `GET /api/auth/me` | Empty, Loading, Error, Disabled | Exists |
| **Project Overview / Studio** | `/studio` | `US-05`, `US-08` | `Project`, `PaperSection`, `ProjectReference` | `GET/POST /api/projects`, `GET/PUT/DELETE /api/projects/{id}` | Loading, Mock fallback, Auto-save | Exists |
| **Discover / Research Chat** | `/chat`, `/chat/[session_id]` | `US-04`, `US-09` | `ChatSession`, `Message` | `GET/POST/DELETE /api/sessions*`, `WS /api/ws/chat/{id}` | Empty (`SUGGESTIONS`), Thinking, Stream, Error | Exists |
| **Library (Corpus)** | `/settings/library` | `US-03` | Local PDFs + ChromaDB (`DocumentSpan`) | `GET /api/documents`, `POST /upload`, `DELETE /bulk`, `POST /reassign` | Loading, Analyzing, Error, Disabled | Exists |
| **Write (Canvas)** | `/studio` (`Zone1_Outline`, `Zone2_Canvas`) | `US-05`, `US-06` | `PaperSection` | `POST/PUT/DELETE /api/projects/{id}/sections*`, `WS /api/ws/studio/{id}` (`polish`, `citation`, `matrix`) | Saving, Saved, SaveError, AI Loading | Exists |
| **Review (PDF Verifier & Audit)** | `/studio` (`Zone3Pane`, `SplitPDFViewer`) | `US-06`, `US-07` | `DocumentSpan`, `InlineCitation`, `ProjectReference` | `GET /api/documents/{d}/{n}/pdf`, `.../spans`, `WS /api/ws/studio/{id}` (`audit`) | Verifier/Copilot/BibTeX tabs, Error (`500` on `/spans`) | Exists (spans broken by ORM mismatch) |
| **Submit (Export & Compile)** | `/studio` (`ExportModal`) | `US-08` | `Project`, `PaperSection`, `ProjectReference` | `POST /compile`, `GET /export/overleaf`, `/latex`, `/bibtex` | Compiling, Alert error | Exists (`window.open` auth issue) |
| **Settings & Integrations** | `/settings`, `/settings/profile`, `/settings/{academic,snippets,citations,config,support}` | `US-02`, `US-09` | `Profile`, `Message` (`export_links`) | `PUT /api/profile`, `POST /avatar`, `GET /api/chat-exports` (others: None) | Empty, Fake timers | Exists (`profile`, `general`); **Partial/Mock** (5 subpages) |
| **Analysis (Experiments)** | *No route* | *None* | *None* | *None* | *None* | Not in app (CLI `evaluate.py` & `baselines/` only) |

## 2. Orphan UI Elements (UI with No Backing Backend Entity or API) [CONFIRMED]
1. `/settings/academic` (`Zotero`, `Mendeley`, `Google Scholar`, `ORCID ID` cards) — `setTimeout` mock only; no API or DB entity.
2. `/settings/snippets` (`SAMPLE_SNIPPETS` cards, filter chips, "Add new snippet") — hardcoded local array; no `Snippet` entity or API.
3. `/settings/citations` (`CITATIONS` table with citation counts & style exporter) — hardcoded 5-row array; not wired to `ProjectReference`.
4. `/settings/config` (LLM selector `Llama 3.1 70B`, `GPT-4o Mini`, `Gemini 1.5 Flash`, temperature/max tokens/GPU toggles, Clear Cache/Reset) — local React state only; backend hardcodes `qwen2.5:7b` in `local_rag.py`.
5. `/settings/support` (Support ticket submission form & downloadable PDF docs) — `setTimeout` fake submission; no backend ticket endpoint.

## 3. Orphan Backend Capabilities (Backend Endpoints/Entities with No UI Screen) [CONFIRMED]
1. `GET /api/projects/{project_id}/export/latex` (`projects.py` lines 311–326) — `ExportModal.tsx` only exposes PDF, Overleaf ZIP, and BibTeX; raw LaTeX endpoint is never called by frontend.
2. `InlineCitation` SQLAlchemy model (`models.py` lines 142–157) — exists in DB schema with `similarity_score` and `verification_status`, but no REST endpoint creates/updates/lists `InlineCitation` rows.
3. `POST /api/projects/{project_id}/references` (`projects.py` lines 235–261) — no frontend service function in `api.ts` calls this endpoint to attach references.
4. `PUT /api/projects/{project_id}` & `DELETE /api/projects/{project_id}` (`projects.py` lines 96–130) — `api.ts` has no project update/delete UI wiring in `studio/page.tsx`.
5. CLI Evaluation & 5 Baselines (`evaluate.py`, `baselines/*.py`) — backend benchmarking capability with no `/analysis` UI screen.

