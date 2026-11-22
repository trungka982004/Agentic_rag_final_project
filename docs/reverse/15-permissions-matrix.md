# 15 - Permissions Matrix

Authorization is implemented via `Depends(get_current_user)` (`backend/auth.py` lines 55–72) and row-level `user_id == current_user.id` ownership checks. There is no role-based access control (Admin / Editor / Viewer).

| Action / Endpoint | Unauthenticated | Authenticated Owner | Authenticated Non-Owner | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| Register / Login (`/api/auth/register`, `/login`) | Allowed | Allowed | Allowed | `main.py` (151–182) `[CONFIRMED]` |
| View/Update Profile & Avatar (`/api/auth/me`, `/api/profile*`) | Denied (`401`) | Allowed | N/A (scoped to `current_user.id`) | `main.py` (184–240) `[CONFIRMED]` |
| CRUD `ChatSession` (`/api/sessions*`) | Denied (`401`) | Allowed | Denied (`404`) | `main.py` (245–292) `[CONFIRMED]` |
| List Chat Exports (`/api/chat-exports`) | Denied (`401`) | Allowed | N/A (filtered by `current_user.id`) | `main.py` (81–93) `[CONFIRMED]` |
| List Documents, Stream PDF, Get Spans (`/api/documents`, `.../pdf`, `.../spans`) | **Allowed** (No auth guard) | Allowed | Allowed | `main.py` (378–420) `[CONFIRMED]` |
| Upload / Bulk Delete / Reassign PDF (`/api/documents/upload`, `/bulk`, `/reassign`) | Denied (`401`) | Allowed (shared global `data/raw` corpus) | Allowed (no per-user PDF ownership) | `main.py` (422–555) `[CONFIRMED]` |
| CRUD `Project` & Compile/Export (`/api/projects*`) | Denied (`401`) | Allowed | Denied (`404`) | `projects.py` (37–130, 265–326) `[CONFIRMED]` |
| Update/Delete `PaperSection` (`PUT/DELETE /sections/{sid}`) | Denied (`401`) | Allowed | **Allowed if `project_id` + `section_id` known** (checks `project_id` only, not `Project.user_id`) | `projects.py` (175–221) `[CONFIRMED]` |
| List References / Export BibTeX (`GET /references`, `/export/bibtex`) | Denied (`401`) | Allowed | **Allowed if `project_id` known** (does not check `Project.user_id`) | `projects.py` (225–233, 328–337) `[CONFIRMED]` |
| Connect Chat WebSocket (`/api/ws/chat/{session_id}`) | Closed (`1008`) | Allowed | Closed (`1008`) | `routers/chat.py` (90–101) `[CONFIRMED]` |
| Connect Studio WebSocket (`/api/ws/studio/{project_id}`) | **Allowed** (`token` optional & unused) | Allowed | **Allowed** | `routers/studio_ws.py` (36–45) `[CONFIRMED]` |

