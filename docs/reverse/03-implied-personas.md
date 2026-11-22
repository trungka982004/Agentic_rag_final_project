# 03 - Implied Personas

## 1. Roles Visible in Code [CONFIRMED]
| Role / Actor | Capabilities Implied by Code | Evidence | Confidence |
| :--- | :--- | :--- | :--- |
| **Authenticated User (Single-Tenant Owner)** | Registers/logs in, owns `ChatSession`, `Profile`, `Project`, uploads/deletes/reassigns PDFs, runs AI chat & studio copilots, compiles & exports manuscripts. | `backend/models.py` (`User` owns `sessions`, `profile`, `projects`), `backend/auth.py` (`get_current_user`), `backend/routers/projects.py` | `[CONFIRMED]` |
| **Unauthenticated Visitor / Demo User** | Can view `/login` and `/register`; in `/studio`, if backend/auth fails, falls back to a local mock project (`demo-proj-001`) in browser state; `/api/documents` and `/api/documents/{domain}/{name}/pdf` lack `get_current_user` dependency. | `frontend/src/app/studio/page.tsx` (lines 87–102), `backend/main.py` (lines 378–420) | `[CONFIRMED]` |
| **AI Copilot / Virtual Reviewer-2** | Automated LangGraph persona that audits claims against retrieved ground-truth chunks (`reviewer2_audit`), polishes tone (`tone_polish`), suggests citations (`citation_suggest`), and builds literature matrices (`literature_matrix`). | `backend/routers/studio_ws.py` (lines 64–70), `agent/studio_nodes.py` | `[CONFIRMED]` |

## 2. Missing Role Concepts [CONFIRMED]
- **No RBAC / Multi-User Roles**: There is no `role`, `is_admin`, `collaborator`, `editor`, or `commenter` field on `User` or `Project` (`backend/models.py` lines 8–83).
- **No Sharing / Peer Commenting**: There are no `Comment`, `ShareLink`, or `ProjectMember` entities in `backend/models.py`.

## 3. Open Questions
1. Is the system intended strictly for individual researchers, or should future wireframes include team workspaces (Advisor / Co-author / Reviewer roles)?
2. Should `GET /api/documents` and `GET /api/documents/{domain}/{name}/pdf` remain unauthenticated or require `get_current_user`?

