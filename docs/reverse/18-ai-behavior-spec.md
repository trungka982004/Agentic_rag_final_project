# 18 - AI Behavior Specification

## 1. Prompts & Agent Nodes [CONFIRMED]
| Component / Mode | Purpose | System / Prompt Location | Fallback / Edge Behavior |
| :--- | :--- | :--- | :--- |
| **Query Normalization & Condensing** | Spell-check + resolve follow-up pronouns from `chat_history` | `tools/query_normalizer.py`, `agent/nodes.py` (lines 58–104) | On exception, returns original `question` |
| **Router Node** | Domain selection (`preferred_domain` or `classify_domain`) + keyword flags (`EXPERT_KEYWORDS`, `PYTHON_KEYWORDS`, `EXPORT_KEYWORDS`) | `agent/nodes.py` (lines 23–25, 107–140), `agent/edges.py` (lines 11–30) | Defaults to `retrieve_local` |
| **Phase 1 Relevance Grader** | Lexical Token Set Intersection (`overlap >= 0.25`) | `agent/nodes.py` (`grade_documents_node`) | Triggers `web_fallback` (DuckDuckGo) if `< 0.25` |
| **Phase 2 Joint Hallucination Grader** | Evaluates `grounded` and `useful` via JSON prompt | `agent/edges.py` (lines 86–150+) | Skips LLM grading when `selected_doc` is set or `retry_count > 2` (loops max 2 retries) |
| **Studio: `literature_matrix`** | Synthesizes comparative Markdown table + `\cite{bibtex_key}` | `agent/studio_nodes.py` (`LITERATURE_MATRIX_PROMPT`, lines 13–28) | Returns `"Failed to synthesize literature matrix: ..."` on error |
| **Studio: `citation_suggest`** | Injects `\cite{bibtex_key}` and outputs `bibtex` block; flags ungrounded claims `[Citation Needed]` | `agent/studio_nodes.py` (`CITATION_SUGGEST_PROMPT`, lines 61–74) | Returns error string on exception |
| **Studio: `tone_polish`** | Refines draft into IEEE/ACM/Springer prose + LaTeX math | `agent/studio_nodes.py` (`TONE_POLISH_PROMPT`, lines 106–118) | Returns error string on exception |
| **Studio: `reviewer2_audit`** | Audits claims against retrieved context | `agent/studio_nodes.py` (lines 141–185), `studio_graph.py` (lines 21–22) | Defaults to `literature_matrix` if mode unrecognized |
| **Chat Title Summarizer** | Summarizes first turn into `<= 6` words | `backend/routers/chat.py` (lines 49–77) | Falls back to truncated `question[:40] + "..."` |

## 2. Model & Inference Parameters [CONFIRMED]
- **LLM**: Local Ollama `qwen2.5:7b`, `temperature=0.0`, `num_ctx=3072`, `num_predict=1024`, `keep_alive="5m"` (`local_rag.py` lines 46–50).
- **Embeddings**: Local Ollama `bge-m3` (`local_rag.py` line 45, `ingestion.py` line 14).

