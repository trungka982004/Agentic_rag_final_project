# 06 - Business Rules

| Category | Rule / Constraint | Exact Value | Where Defined | Confidence |
| :--- | :--- | :--- | :--- | :--- |
| **Password Policy** | Minimum password length | `min_length=6` | `backend/schemas.py` (line 17) | `[CONFIRMED]` |
| **JWT Expiration** | Access token TTL | `1440` minutes (24h) default (`ACCESS_TOKEN_EXPIRE_MINUTES`) | `backend/auth.py` (line 31), `.env.example` (line 8) | `[CONFIRMED]` |
| **JWT Secret** | Mandatory env var (`JWT_SECRET`) | Must be non-empty; raises `RuntimeError` if missing | `backend/auth.py` (lines 24–29) | `[CONFIRMED]` |
| **Avatar Upload** | Allowed MIME type | `content_type.startswith("image/")`; no max file size enforced in backend | `backend/main.py` (line 220) | `[CONFIRMED]` |
| **Document Upload** | Allowed file extension | `.pdf` only (`not file.filename.endswith(".pdf")`); no max file size enforced | `backend/main.py` (line 434) | `[CONFIRMED]` |
| **Domain Sanitization** | Allowed domain characters | Alphanumeric, `-`, `_` only (`c.isalnum() or c in ["-", "_"]`) | `backend/main.py` (lines 389, 430) | `[CONFIRMED]` |
| **Project Title Limit** | Max title length | `500` chars (`String(500)`, `Field(..., max_length=500)`) | `backend/models.py` (line 70), `schemas.py` (line 88) | `[CONFIRMED]` |
| **Default Paper Sections** | Auto-seeded sections on project creation | 6 sections: `Abstract`, `Introduction`, `Related Work`, `Methodology`, `Experiments and Results`, `Conclusion` | `backend/routers/projects.py` (lines 28–35) | `[CONFIRMED]` |
| **Default Template** | Default `template_type` on Project | `"ieee_conference"` | `backend/models.py` (line 71), `schemas.py` (line 89) | `[CONFIRMED]` |
| **Chunking Rules** | PDF text splitter parameters | `chunk_size=512`, `chunk_overlap=50`, `batch_size=50` | `ingestion.py` (lines 84–88, 117) | `[CONFIRMED]` |
| **Self-Correction Limit** | Max retry loops in LangGraph | `max_retries = 2`; skips LLM grader when `selected_doc` is set or `retry_count > 2` | `agent/edges.py` (lines 104–113) | `[CONFIRMED]` |
| **Query Limits** | Max chat exports returned | `100` messages | `backend/main.py` (line 107) | `[CONFIRMED]` |
| **Span Query Limit** | Max bounding-box spans returned per request | `200` spans | `backend/main.py` (line 409) | `[CONFIRMED]` |
| **Rate Limiting & AI Quotas** | API rate limits / token quotas per user | None implemented in backend | Checked `backend/main.py`, `routers/*.py` | `[CONFIRMED]` |
| **Session Title Length** | Auto-summarized title bounds | `3 < len(summary) < 60`, else truncated to `40` chars + `"..."` | `backend/routers/chat.py` (lines 72, 77) | `[CONFIRMED]` |

