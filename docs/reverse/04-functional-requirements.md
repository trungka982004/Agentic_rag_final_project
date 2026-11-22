# 04 - Functional Requirements

## 1. Authentication & User Profile
- **FR-01**: The system shall allow a user to register with a unique email and password (min 6 chars) (`backend/main.py` lines 151–167, `schemas.py` line 17). `[CONFIRMED]`
- **FR-02**: The system shall authenticate users via OAuth2 password form and issue a Bearer JWT token (`backend/main.py` lines 169–182, `auth.py` lines 45–53). `[CONFIRMED]`
- **FR-03**: The system shall auto-create an empty `Profile` record on `GET /api/auth/me` if none exists (`backend/main.py` lines 184–192). `[CONFIRMED]`
- **FR-04**: The system shall allow authenticated users to update profile metadata (`name`, `title`, `email`, `org`, `avatar_url`) and upload an image avatar (`backend/main.py` lines 194–240). `[CONFIRMED]`

## 2. Document Library & Ingestion
- **FR-05**: The system shall list all PDF documents grouped by domain folder under `data/raw/`, including file size, date, and vector-index status (`done`/`pending`) (`backend/main.py` lines 309–384). `[CONFIRMED]`
- **FR-06**: The system shall allow authenticated users to upload `.pdf` files to a specified domain and trigger background ChromaDB/BM25 re-ingestion (`backend/main.py` lines 422–451). `[CONFIRMED]`
- **FR-07**: The system shall allow authenticated users to bulk-delete PDFs and remove their corresponding vectors from ChromaDB (`backend/main.py` lines 457–500). `[CONFIRMED]`
- **FR-08**: The system shall allow authenticated users to reassign a PDF from one domain to another, deleting old vectors and re-indexing both domains (`backend/main.py` lines 502–555). `[CONFIRMED]`
- **FR-09**: The system shall stream raw PDF binaries and return indexed `DocumentSpan` bounding boxes by domain, document name, and optional page (`backend/main.py` lines 386–420). `[CONFIRMED]`

## 3. Agentic RAG Research Chat
- **FR-10**: The system shall allow authenticated users to create, list, inspect, and delete `ChatSession` records (`backend/main.py` lines 245–292). `[CONFIRMED]`
- **FR-11**: The system shall stream LangGraph execution updates, node milestones, and generated answers over `/api/ws/chat/{session_id}` (`backend/routers/chat.py` lines 80–377). `[CONFIRMED]`
- **FR-12**: The system shall auto-generate a concise session title (<= 6 words) after the first turn (`backend/routers/chat.py` lines 49–77). `[CONFIRMED]`
- **FR-13**: The system shall list all agent messages containing Google Docs/Sheets export links via `GET /api/chat-exports` (`backend/main.py` lines 81–145). `[CONFIRMED]`

## 4. Academic Writing Studio IDE
- **FR-14**: The system shall allow authenticated users to create, list, retrieve, update, and delete `Project` records, seeding 6 default paper sections on creation (`backend/routers/projects.py` lines 28–130). `[CONFIRMED]`
- **FR-15**: The system shall support CRUD operations and auto-save synchronization for `PaperSection` entities with automatic word-count calculation (`backend/routers/projects.py` lines 134–221). `[CONFIRMED]`
- **FR-16**: The system shall allow attaching and listing BibTeX `ProjectReference` records on a project (`backend/routers/projects.py` lines 225–261). `[CONFIRMED]`
- **FR-17**: The system shall provide real-time Studio AI Copilot modes (`matrix`, `citation`, `polish`, `audit`) over `/api/ws/studio/{project_id}` (`backend/routers/studio_ws.py` lines 36–122). `[CONFIRMED]`
- **FR-18**: The system shall compile project sections and references into a PDF preprint via Tectonic (with PyMuPDF fallback) (`backend/routers/projects.py` lines 265–286, `export_service.py`). `[CONFIRMED]`
- **FR-19**: The system shall export Overleaf-compatible ZIP bundles (`main.tex`, `references.bib`), raw LaTeX, and BibTeX (`backend/routers/projects.py` lines 288–337). `[CONFIRMED]`

