# 11 - Data Model

## 1. Relational Schema (SQLAlchemy ORM) [CONFIRMED]
Defined in `source_code/Source/backend/models.py` (lines 8–157). Database engine configured in `backend/database.py` (PostgreSQL 16 default; auto-created via `Base.metadata.create_all` in `backend/main.py` line 44). No Alembic migration directory was found.

```mermaid
erDiagram
    User ||--o| Profile : has
    User ||--o{ ChatSession : owns
    User ||--o{ Project : owns
    ChatSession ||--o{ Message : contains
    Project ||--o{ PaperSection : contains
    Project ||--o{ ProjectReference : has
    PaperSection ||--o{ InlineCitation : contains
    ProjectReference ||--o{ InlineCitation : cited_by
    DocumentSpan ||--o{ InlineCitation : grounds
```

| Entity | Table | Key Fields & Types | Constraints & Relations | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| **User** | `users` | `id` (UUID PK), `email` (String 255, unique, indexed), `hashed_password` (String 255), `created_at` (DateTime) | 1:N `ChatSession`, 1:1 `Profile`, 1:N `Project` (cascade delete) | `models.py` (lines 8–20) |
| **Profile** | `profiles` | `id` (UUID PK), `user_id` (UUID FK unique), `name`, `title`, `email`, `org` (String 255), `avatar_url` (String 500) | FK `users.id` ON DELETE CASCADE | `models.py` (lines 50–62) |
| **ChatSession** | `chat_sessions` | `id` (UUID PK), `user_id` (UUID FK), `title` (String 255, default `"New Conversation"`), `updated_at` | FK `users.id` ON DELETE CASCADE; 1:N `Message` | `models.py` (lines 22–33) |
| **Message** | `messages` | `id` (UUID PK), `session_id` (UUID FK), `role` (String 50: `user`/`agent`), `content` (Text), `export_links` (JSON), `flags` (JSON), `created_at` | FK `chat_sessions.id` ON DELETE CASCADE | `models.py` (lines 35–48) |
| **Project** | `projects` | `id` (UUID PK), `user_id` (UUID FK, indexed), `title` (String 500), `template_type` (String 50, default `"ieee_conference"`), `target_venue` (String 255), `primary_domain` (String 50, default `"it"`), `abstract_text` (Text), `keywords` (JSON list), `created_at`, `updated_at` | FK `users.id` ON DELETE CASCADE; 1:N `PaperSection`, 1:N `ProjectReference` | `models.py` (lines 65–83) |
| **PaperSection** | `paper_sections` | `id` (UUID PK), `project_id` (UUID FK, indexed), `title` (String 255), `slug` (String 100), `order_index` (Integer), `content_markdown` (Text), `content_latex` (Text), `word_count` (Integer), `created_at`, `updated_at` | FK `projects.id` ON DELETE CASCADE; 1:N `InlineCitation` | `models.py` (lines 85–101) |
| **ProjectReference** | `project_references` | `id` (UUID PK), `project_id` (UUID FK, indexed), `bibtex_key` (String 100, indexed), `title` (String 500), `authors` (Text), `year` (Integer), `venue` (String 255), `doi` (String 100), `pdf_source_path` (String 500), `bibtex_raw` (Text), `created_at` | FK `projects.id` ON DELETE CASCADE; 1:N `InlineCitation` | `models.py` (lines 104–121) |
| **DocumentSpan** | `document_spans` | `id` (UUID PK), `domain` (String 50, indexed), `document_name` (String 255, indexed), `page_number` (Integer), `bbox_x0/y0/x1/y1` (Float), `text_content` (Text), `chunk_id` (String 500, indexed) | 1:N `InlineCitation` *(Note: `main.py` lines 405–417 query `doc_name`, `span_index`, `raw_text`, which mismatch `models.py`)* | `models.py` (lines 124–140), `main.py` (lines 403–418) |
| **InlineCitation** | `inline_citations` | `id` (UUID PK), `section_id` (UUID FK), `reference_id` (UUID FK), `span_id` (UUID FK nullable), `claim_text` (Text), `similarity_score` (Float), `verification_status` (String 50, default `"unverified"`), `created_at` | FKs to `paper_sections.id`, `project_references.id`, `document_spans.id` (SET NULL) | `models.py` (lines 142–157) |

## 2. Non-Relational Stores & Missing Entities [CONFIRMED]
- **Vector & Sparse Stores**: ChromaDB collections (`{domain}_collection` in `db/vector_stores/{domain}_index`) + pickled BM25 retrievers (`db/bm25_caches/`) (`local_rag.py` lines 42–43, `ingestion.py` lines 10, 29, 55).
- **Entities NOT Present in Code**: `Highlight` (separate from `DocumentSpan`), `Snippet` (only hardcoded in frontend), `Experiment`, `Table`, `Figure`, `Comment`, `WorkspaceMember`.

