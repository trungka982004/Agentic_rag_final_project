# 13 - API Contract

**OpenAPI Status**: FastAPI auto-generates OpenAPI schema at `/openapi.json` at runtime (`backend/main.py` lines 46–50), though no static `openapi.json` / `openapi.yaml` file is committed in the repo `[CONFIRMED]`.

## 1. REST Endpoints [CONFIRMED]
| Method | Path | Auth | Request | Response | Errors | Source |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/` | None | - | `{"message": "..."}` | - | `main.py` (63–65) |
| `GET` | `/api/health` | None | - | `{"status": "ok"}` | - | `main.py` (67–70) |
| `POST` | `/api/auth/register` | None | `UserCreate` (`email`, `password >= 6`) | `201` `UserResponse` | `400` Email registered, `422` | `main.py` (151–167) |
| `POST` | `/api/auth/login` | None | OAuth2 form (`username`, `password`) | `Token` (`access_token`, `bearer`) | `401` Incorrect email/pw | `main.py` (169–182) |
| `GET` | `/api/auth/me` | Bearer | - | `UserResponse` | `401` | `main.py` (184–192) |
| `PUT` | `/api/profile` | Bearer | `ProfileUpdate` | `ProfileResponse` | `401` | `main.py` (194–211) |
| `POST` | `/api/profile/avatar` | Bearer | Multipart `file` (`image/*`) | `{"avatar_url": ...}` | `400` Not image, `401` | `main.py` (213–240) |
| `POST` | `/api/sessions` | Bearer | `ChatSessionCreate` | `201` `ChatSessionResponse` | `401` | `main.py` (245–254) |
| `GET` | `/api/sessions` | Bearer | - | `List[ChatSessionResponse]` | `401` | `main.py` (256–261) |
| `GET` | `/api/sessions/{session_id}` | Bearer | Path `session_id` | `ChatSessionDetailResponse` | `401`, `404` | `main.py` (263–275) |
| `DELETE` | `/api/sessions/{session_id}` | Bearer | Path `session_id` | `204 No Content` | `401`, `404` | `main.py` (277–292) |
| `GET` | `/api/chat-exports` | Bearer | - | List of `{message_id, question, docs, sheets, created_at}` | `401` | `main.py` (81–145) |
| `GET` | `/api/documents` | **None** | - | List of `{id, name, author, year, date, size, size_bytes, status}` | `500` | `main.py` (378–384) |
| `GET` | `/api/documents/{domain}/{doc_name}/pdf` | **None** | Path `domain`, `doc_name` | `FileResponse` (`application/pdf`) | `404` | `main.py` (386–396) |
| `GET` | `/api/documents/{domain}/{doc_name}/spans` | **None** | Query `page` (opt) | List of `{id, doc_name, page_number, bbox, raw_text, span_index}` | `500` (ORM attr mismatch) | `main.py` (398–420) |
| `POST` | `/api/documents/upload` | Bearer | Multipart `file` (`.pdf`), `domain` | `{"message": ...}` | `400`, `401`, `500` | `main.py` (422–451) |
| `DELETE` | `/api/documents/bulk` | Bearer | `BulkDeleteRequest` (`ids`) | `{"message": ..., "deleted": [...]}` | `401` | `main.py` (457–500) |
| `POST` | `/api/documents/reassign` | Bearer | `ReassignDocumentRequest` (`id`, `target_domain`) | `{"message": ..., "new_id": ...}` | `400`, `401`, `404`, `500` | `main.py` (502–555) |
| `GET` | `/api/projects` | Bearer | - | `List[ProjectResponse]` | `401` | `projects.py` (37–44) |
| `POST` | `/api/projects` | Bearer | `ProjectCreate` | `201` `ProjectDetailResponse` | `401` | `projects.py` (46–79) |
| `GET` | `/api/projects/{project_id}` | Bearer | Path `project_id` | `ProjectDetailResponse` | `401`, `404` | `projects.py` (81–94) |
| `PUT` | `/api/projects/{project_id}` | Bearer | `ProjectUpdate` | `ProjectResponse` | `401`, `404` | `projects.py` (96–115) |
| `DELETE` | `/api/projects/{project_id}` | Bearer | Path `project_id` | `204 No Content` | `401`, `404` | `projects.py` (117–130) |
| `GET/POST` | `/api/projects/{project_id}/sections` | Bearer | `PaperSectionCreate` (POST) | `List[PaperSectionResponse]` / `201` | `401`, `404` | `projects.py` (134–173) |
| `PUT/DELETE` | `/api/projects/{project_id}/sections/{section_id}` | Bearer | `PaperSectionUpdate` (PUT) | `PaperSectionResponse` / `204` | `401`, `404` | `projects.py` (175–221) |
| `GET/POST` | `/api/projects/{project_id}/references` | Bearer | `ProjectReferenceCreate` (POST) | `List[ProjectReferenceResponse]` / `201` | `401`, `404` | `projects.py` (225–261) |
| `POST` | `/api/projects/{project_id}/compile` | Bearer | Path `project_id` | `FileResponse` (`application/pdf`) | `401`, `404` | `projects.py` (265–286) |
| `GET` | `/api/projects/{project_id}/export/overleaf` | Bearer | Path `project_id` | `StreamingResponse` (`application/zip`) | `401`, `404` | `projects.py` (288–309) |
| `GET` | `/api/projects/{project_id}/export/latex` | Bearer | Path `project_id` | `text/plain` LaTeX | `401`, `404` | `projects.py` (311–326) |
| `GET` | `/api/projects/{project_id}/export/bibtex` | Bearer | Path `project_id` | `text/plain` BibTeX | `401` | `projects.py` (328–337) |

## 2. WebSocket Endpoints [CONFIRMED]
| Path | Auth | Inbound Payload | Outbound Events | Source |
| :--- | :--- | :--- | :--- | :--- |
| `WS /api/ws/chat/{session_id}` | Query `token` (closes `1008` on fail/non-owner) | `{"question", "domain", "selected_doc"}` | Status, node updates, streamed answer, `error` | `routers/chat.py` (80–377) |
| `WS /api/ws/studio/{project_id}` | Optional query `token` (**not enforced**; accepts unconditionally) | `{"mode": "matrix|citation|polish|audit", "text", "domain"}` | `status`, `node_update`, `final_answer`, `error` | `routers/studio_ws.py` (36–122) |

