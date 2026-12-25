import ast
import re
import os
import sys
import json
import logging
import subprocess
import concurrent.futures
from typing import List, Dict, Any, Optional, Tuple

from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.runnables import RunnableConfig

from agent.state import GraphState
from tools.web_search import duckduckgo_search
from tools.expert_search import get_expert_answer
from tools.google_workspace import export_to_google_docs, export_to_google_sheets, upload_image_to_drive
from tools.mermaid_renderer import render_mermaid_to_image
from tools.formatter import format_agent_output, parse_markdown_table
from tools.query_normalizer import normalize_query
from langchain_ollama import ChatOllama
from local_rag import classify_domain, retrieve_context, llm, get_llm, logger, Config

# Hard self-correction / retry loop cap per Spec §4.2
MAX_ITERATIONS: int = 2


def enforce_max_iterations(count: int, maximum: int = MAX_ITERATIONS) -> int:
    """Clamp retry/iteration counter strictly to `MAX_ITERATIONS <= 2` (Spec §4.2)."""
    hard_cap = min(max(1, int(maximum)), MAX_ITERATIONS)
    return max(0, min(int(count), hard_cap))


def _resolve_node_llm(config: Optional[RunnableConfig] = None):
    """Resolves per-request ChatOllama from LangGraph configurable preferences (H-13)."""
    configurable = (config or {}).get("configurable") or {}
    model = configurable.get("llm_model")
    temperature = configurable.get("temperature")
    max_tokens = configurable.get("max_tokens")
    if model is not None or temperature is not None or max_tokens is not None:
        return get_llm(model=model, temperature=temperature, max_tokens=max_tokens) or llm
    return llm


def extract_citations_from_documents(documents: List[str], domain: str = "") -> List[Dict[str, Any]]:
    """Extracts structured source citations from retrieved local PDF and web context chunks (H-11)."""
    citations: List[Dict[str, Any]] = []
    seen: set = set()
    default_domain = (domain or "it").strip().lower()

    source_block_re = re.compile(
        r"---\s*Source:\s*(.+?)\s*\(Page\s*([^)]+)\)\s*---\s*\n([\s\S]*?)(?=(?:---\s*(?:Source:|Web Search|Expert Search|Python|Offline))|\Z)",
        re.IGNORECASE,
    )

    for doc_str in documents or []:
        if not isinstance(doc_str, str):
            continue
        for m in source_block_re.finditer(doc_str):
            raw_source = m.group(1).strip()
            raw_page = m.group(2).strip()
            chunk_body = re.sub(r"\s+", " ", m.group(3)).strip()

            normalized_path = raw_source.replace("\\", "/")
            doc_name = os.path.basename(normalized_path)
            doc_domain = default_domain
            # Infer domain from paths like data/raw/<domain>/<file>.pdf
            path_parts = [p for p in normalized_path.split("/") if p]
            if len(path_parts) >= 2:
                parent_dir = path_parts[-2].lower()
                if parent_dir not in ("raw", "data", "documents", "."):
                    doc_domain = parent_dir

            try:
                page_val: Any = int(raw_page)
            except ValueError:
                page_val = raw_page

            dedup_key = (doc_domain, doc_name.lower(), str(page_val))
            if dedup_key in seen:
                continue
            seen.add(dedup_key)

            clean_title = os.path.splitext(doc_name)[0].replace("_", " ").replace("-", " ").strip()
            citations.append({
                "title": clean_title or doc_name,
                "doc_name": doc_name,
                "domain": doc_domain,
                "page": page_val,
                "snippet": chunk_body[:260] + ("..." if len(chunk_body) > 260 else ""),
                "url": f"/api/documents/{doc_domain}/{doc_name}/pdf",
            })

        # Extract web URLs from Web/Expert search results if present
        if "--- Web Search Results ---" in doc_str or "--- Expert Search Results ---" in doc_str:
            for url_match in re.finditer(r"https?://[^\s\])>\"']+", doc_str):
                url = url_match.group(0).rstrip(".,;:")
                if ("web", url) in seen:
                    continue
                seen.add(("web", url))
                citations.append({
                    "title": url.split("/")[2] if len(url.split("/")) > 2 else url,
                    "doc_name": None,
                    "domain": "web",
                    "page": None,
                    "snippet": "",
                    "url": url,
                })

    return citations

# Constants for query routing heuristics
EXPERT_KEYWORDS = ["compare", "latest", "news", "trend", "so sánh", "mới nhất", "xu hướng", "tin tức"]
PYTHON_KEYWORDS = ["python code", "chạy python", "tính toán python", "vẽ biểu đồ python", "run python"]
EXPORT_KEYWORDS = ["export to google", "xuất sang google", "xuất google docs", "xuất google sheets", "xuất file docs", "xuất file sheets", "lưu vào google docs", "lưu vào google sheets", "export docs", "export sheets"]


def parse_json_from_llm(raw_output: str) -> Dict[str, Any]:
    """Parses a raw LLM output string to extract a valid JSON object.

    Args:
        raw_output: Raw text output from the language model.

    Returns:
        A dictionary containing parsed JSON data.
    """
    cleaned = raw_output.strip()
    if cleaned.startswith("```"):
        lines = cleaned.split("\n")
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()
    
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1:
        cleaned = cleaned[start:end+1]
        
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as e:
        logger.error(f"Failed to parse JSON content from LLM response: {e}")
        return {}


def condense_question(question: str, chat_history: List[Dict[str, Any]], active_llm=None) -> str:
    """Condenses a follow-up question by resolving context references using chat history.

    Args:
        question: The current follow-up question.
        chat_history: List of previous conversation turns.
        active_llm: Optional per-request LLM instance.

    Returns:
        A standalone search-friendly question.
    """
    if not chat_history:
        return question
        
    logger.info("Chat history detected. Condensing follow-up question...")
    
    # Form chat history string for context injection
    history_str = ""
    for turn in chat_history:
        usr = turn.get("user", "")
        agt = turn.get("agent", "")
        clean_agt = re.sub(r"```mermaid\s*(.*?)\s*```", "[Diagram]", agt, flags=re.DOTALL)
        if len(clean_agt) > 200:
            clean_agt = clean_agt[:200] + "..."
        history_str += f"User: {usr}\nAgent: {clean_agt}\n\n"
        
    prompt = ChatPromptTemplate.from_template(
        "Read the following chat history and the latest user question.\n"
        "If the latest user question references the previous conversation (e.g. using 'it', 'above', 'that', 'them', 'nó', 'đó', 'trên', 'này' or implicit references), "
        "write a fully standalone, search-friendly version of the question in the same language.\n"
        "If it is already standalone, keep it exactly as-is.\n\n"
        "Rules:\n"
        "1. Do NOT answer the question.\n"
        "2. Output ONLY the raw condensed question, no commentary, no quotes, no markdown wrappers.\n\n"
        "[CHAT HISTORY]:\n"
        "{history_str}\n"
        "[LATEST USER QUESTION]: {question}\n\n"
        "[STANDALONE QUESTION]:"
    )
    
    chain = prompt | (active_llm or llm) | StrOutputParser()
    try:
        condensed = chain.invoke({"history_str": history_str, "question": question}).strip().strip('"').strip("'")
        logger.info(f"Original Question: '{question}' -> Standalone Question: '{condensed}'")
        return condensed
    except Exception as e:
        logger.error(f"Failed to condense question: {e}")
        return question


def router_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Normalizes the query, domains and routes the pipeline state.

    Args:
        state: The current GraphState.
        config: Optional LangGraph RunnableConfig carrying user LLM settings.

    Returns:
        State updates containing domain and routing flag classifications.
    """
    logger.info("--- ROUTER NODE ---")
    question = state["question"]
    chat_history = state.get("chat_history", [])
    preferred_domain = state.get("preferred_domain")
    active_llm = _resolve_node_llm(config)

    # Spell-check, normalization and intent optimization
    original_question = None
    normalized_q, was_corrected = normalize_query(question, active_llm)
    if was_corrected:
        original_question = question
        question = normalized_q
        logger.info(f"Query corrected: '{original_question}' -> '{question}'")

    question = condense_question(question, chat_history, active_llm=active_llm)
    
    if preferred_domain and preferred_domain != 'all':
        domain = preferred_domain.strip().lower()
        logger.info(f"Bypassing classification. Using user preferred domain: {domain.upper()}")
    else:
        domain = classify_domain(question)
        logger.info(f"Classified Domain: {domain.upper()}")
    
    q_lower = question.lower()
    strict_offline = _is_strict_offline(state)
    expert_required = False if strict_offline else any(kw in q_lower for kw in EXPERT_KEYWORDS)
    python_repl = any(kw in q_lower for kw in PYTHON_KEYWORDS)
    web_fallback = not strict_offline
    export_to_workspace = False if strict_offline else any(kw in q_lower for kw in EXPORT_KEYWORDS)
    
    logger.info(
        f"Routing flags -> strict_offline: {strict_offline}, expert_required: {expert_required}, "
        f"python_repl: {python_repl}, web_fallback: {web_fallback}, export_to_workspace: {export_to_workspace}"
    )
        
    return {
        "question": question,
        "original_question": original_question,
        "domain": domain, 
        "expert_required": expert_required, 
        "python_repl": python_repl,
        "web_fallback": web_fallback,
        "export_to_workspace": export_to_workspace
    }


def retrieve_local_node(state: GraphState) -> Dict[str, Any]:
    """Retrieves document chunks from the local ChromaDB vector store.

    Args:
        state: The current GraphState.

    Returns:
        State updates containing retrieved document contexts.
    """
    logger.info("--- RETRIEVE LOCAL NODE ---")
    question = state["question"]
    domain = state["domain"]
    selected_doc = state.get("selected_doc")
    
    context = retrieve_context(question, domain, target_file=selected_doc)
    
    # Filter out error or missing database responses
    if any(msg in context for msg in ["No database found", "No relevant information", "Error occurred"]):
        docs = []
    else:
        docs = [context]
        
    return {"documents": docs}


def grade_documents_node(state: GraphState) -> Dict[str, Any]:
    """Grades local document relevance using FastReranker (bge-reranker-v2-m3 / deterministic) + Unicode keyword coverage.

    Eliminates redundant LLM grading calls (Spec §4.1/§4.2) while preserving high recall on
    Vietnamese and English scientific queries.

    Args:
        state: The current GraphState.

    Returns:
        State updates containing the updated web_fallback flag.
    """
    logger.info("--- GRADE DOCUMENTS NODE ---")
    question = state["question"]
    documents = state.get("documents", [])
    selected_doc = state.get("selected_doc")

    if not documents:
        logger.info("No local documents found. Triggering Web Search.")
        return {"web_fallback": True}

    if selected_doc:
        logger.info(f"Explicit target PDF specified ('{selected_doc}'). Skipping relevance grader.")
        return {"web_fallback": False}

    context_text = documents[0]
    context_lower = context_text.lower()

    # 1. FastReranker (bge-reranker-v2-m3 local cache or <2ms deterministic scorer, Spec §4.1)
    reranker_enabled = (
        state.get("reranker_enabled", True)
        and os.getenv("RERANKER_ENABLED", "true").strip().lower() not in ("0", "false", "no")
    )
    reranker_relevant = False
    reranker_score = 0.0
    if reranker_enabled:
        try:
            from ai_services.reranker import get_reranker
            reranker = get_reranker()
            grade_res = reranker.grade_relevance(question, context_text[:3000], threshold=0.35)
            reranker_score = float(grade_res.get("score", 0.0))
            reranker_relevant = bool(grade_res.get("relevant", False))
            logger.info(
                f"FastReranker grade_relevance: score={reranker_score:.3f}, "
                f"relevant={reranker_relevant}, backend={grade_res.get('backend')}, "
                f"latency={grade_res.get('latency_ms')}ms"
            )
            if reranker_relevant:
                return {"web_fallback": False}
        except Exception as exc:
            logger.warning(f"FastReranker grade_relevance skipped ({exc}); using Unicode token overlap.")

    # 2. Fast Unicode-aware token set intersection with stopword filtering (H-10 fix)
    STOPWORDS = {
        "what", "which", "where", "when", "why", "how", "this", "that", "these", "those",
        "with", "from", "have", "has", "had", "been", "were", "will", "would", "should",
        "could", "about", "above", "after", "again", "also", "into", "just", "more", "most",
        "other", "some", "such", "than", "then", "their", "there", "them", "they", "does",
        "described", "paper", "article", "study", "analysis", "system", "method", "using",
        "nhung", "cac", "cua", "trong", "tren", "duoc", "bang", "cho", "voi", "nay", "kia",
        "những", "các", "của", "trên", "được", "bằng", "với", "này", "như", "thế", "nào",
        "hay", "hoặc", "một", "nhiều", "hơn", "nhất", "còn", "nhưng", "theo", "khi", "nếu",
        "thì", "tại", "sao", "giải", "thích",
    }
    raw_question_tokens = set(re.findall(r"\b[^\W_]{3,}\b", question.lower(), flags=re.UNICODE))
    question_tokens = {t for t in raw_question_tokens if t not in STOPWORDS}
    if not question_tokens and raw_question_tokens:
        # Preserve single vague stopword queries (e.g. 'why') so 0-overlap triggers web fallback
        question_tokens = raw_question_tokens
    context_tokens = set(re.findall(r"\b[^\W_]{3,}\b", context_lower, flags=re.UNICODE))

    if question_tokens:
        intersection = question_tokens.intersection(context_tokens)
        overlap_ratio = len(intersection) / len(question_tokens)
        is_relevant = overlap_ratio >= 0.25
        logger.info(
            f"Token set intersection: {len(intersection)}/{len(question_tokens)} unique tokens matched "
            f"(ratio={overlap_ratio:.2f}, reranker={reranker_score:.3f}, hits={list(intersection)[:5]}). Relevant={is_relevant}"
        )
        if is_relevant:
            return {"web_fallback": False}
    else:
        logger.info("No meaningful non-stopword tokens in question. Trusting retrieved documents.")
        return {"web_fallback": False}

    logger.info("Low relevance from both FastReranker and keyword overlap. Triggering Web Search.")
    return {"web_fallback": True}


def _is_strict_offline(state: GraphState) -> bool:
    if state.get("strict_offline_mode"):
        return True
    return os.getenv("STRICT_OFFLINE_MODE", "false").strip().lower() in ("1", "true", "yes")


ALLOWED_PYTHON_MODULES = {
    "math", "statistics", "decimal", "fractions", "itertools",
    "functools", "collections", "random", "datetime", "numpy", "scipy", "sympy",
}
FORBIDDEN_PYTHON_CALLS = {
    "eval", "exec", "compile", "__import__", "open", "input",
    "breakpoint", "globals", "locals", "vars", "getattr", "setattr", "delattr",
}


def validate_python_code_ast(code: str) -> None:
    """Validate generated Python code against a strict AST safety policy."""
    tree = ast.parse(code)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod not in ALLOWED_PYTHON_MODULES:
                    raise ValueError(f"Disallowed import module: '{root_mod}'")
        elif isinstance(node, ast.ImportFrom):
            root_mod = (node.module or "").split(".")[0]
            if root_mod not in ALLOWED_PYTHON_MODULES:
                raise ValueError(f"Disallowed import-from module: '{root_mod}'")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_PYTHON_CALLS:
                raise ValueError(f"Disallowed builtin call: '{node.func.id}'")
        elif isinstance(node, ast.Attribute):
            if node.attr.startswith("__") and node.attr.endswith("__"):
                raise ValueError(f"Disallowed dunder attribute access: '{node.attr}'")


def execute_python_safely(code: str, timeout_seconds: int = 5) -> str:
    """Execute validated Python computation in an isolated subprocess with timeout."""
    enabled = os.getenv("ENABLE_PYTHON_REPL", "false").strip().lower() in ("1", "true", "yes")
    if not enabled:
        raise PermissionError(
            "Python REPL execution is disabled by security policy (set ENABLE_PYTHON_REPL=true to enable)."
        )
    validate_python_code_ast(code)
    proc = subprocess.run(
        [sys.executable, "-I", "-c", code],
        capture_output=True,
        text=True,
        timeout=timeout_seconds,
    )
    if proc.returncode != 0:
        raise RuntimeError((proc.stderr or f"Exited with status {proc.returncode}").strip())
    return proc.stdout.strip()


def web_search_node(state: GraphState) -> Dict[str, Any]:
    """Queries DuckDuckGo search to retrieve updated context.

    Args:
        state: The current GraphState.

    Returns:
        State updates containing web search results.
    """
    logger.info("--- WEB SEARCH NODE ---")
    if _is_strict_offline(state):
        logger.info("Strict Offline Mode active: skipping DuckDuckGo web search.")
        documents = state.get("documents", [])
        documents.append("--- Offline Notice ---\nExternal web search is disabled in Strict Offline Mode.")
        return {"documents": documents}

    question = state["question"]
    
    results = duckduckgo_search(question)
    logger.info("Web Search completed.")
    
    documents = state.get("documents", [])
    documents.append(f"--- Web Search Results ---\n{results}")
    
    return {"documents": documents}


def expert_consult_node(state: GraphState) -> Dict[str, Any]:
    """Queries the Tavily Search API for expert synthesis.

    Args:
        state: The current GraphState.

    Returns:
        State updates containing expert search answers.
    """
    logger.info("--- EXPERT CONSULT NODE ---")
    if _is_strict_offline(state):
        logger.info("Strict Offline Mode active: skipping Tavily Expert API.")
        documents = state.get("documents", [])
        documents.append("--- Offline Notice ---\nTavily Expert Search is disabled in Strict Offline Mode.")
        return {"documents": documents}

    question = state["question"]
    
    logger.info("Consulting Tavily API...")
    answer = get_expert_answer(question)
    
    documents = state.get("documents", [])
    documents.append(f"--- Expert Search Results ---\n{answer}")
    
    return {"documents": documents}


def generate_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Synthesizes the final response using the configured LLM based on retrieved contexts.

    Args:
        state: The current GraphState.
        config: Optional LangGraph RunnableConfig carrying user LLM preferences.

    Returns:
        State updates containing the generated text, extracted citations, and structured data tables.
    """
    logger.info("--- GENERATE NODE ---")
    question = state["question"]
    documents = state.get("documents", [])
    retry_count = enforce_max_iterations(state.get("retry_count", 0), maximum=MAX_ITERATIONS)
    chat_history = state.get("chat_history", [])
    domain = state.get("domain", "it")
    active_llm = _resolve_node_llm(config)

    # Hard cap per Spec §4.2: never exceed max_iterations <= 2
    if state.get("retry_count", 0) >= MAX_ITERATIONS and state.get("generation"):
        logger.info(f"Reached MAX_ITERATIONS ({MAX_ITERATIONS}); preserving existing generation.")
        return {
            "generation": state["generation"],
            "retry_count": MAX_ITERATIONS,
        }
    
    context = "\n\n".join(documents)
    citations = extract_citations_from_documents(documents, domain=domain)
    sources_hint = ""
    if citations:
        source_lines = []
        for idx, c in enumerate(citations[:8], start=1):
            if c.get("doc_name"):
                page_suffix = f", p.{c['page']}" if c.get("page") is not None else ""
                source_lines.append(f"[{idx}] {c['doc_name']}{page_suffix}")
            elif c.get("url"):
                source_lines.append(f"[{idx}] {c['url']}")
        if source_lines:
            sources_hint = "--- RETRIEVED SOURCES ---\n" + "\n".join(source_lines) + "\n-------------------------\n\n"
    
    history_str = ""
    if chat_history:
        history_str = "--- CONVERSATION HISTORY ---\n"
        for turn in chat_history:
            usr = turn.get("user", "")
            agt = turn.get("agent", "")
            clean_agt = re.sub(r"```mermaid\s*(.*?)\s*```", "[Diagram]", agt, flags=re.DOTALL)
            history_str += f"User: {usr}\nAgent: {clean_agt}\n\n"
        history_str += "-------------------------\n\n"
        
    template = """
    You are a professional technical assistant. Answer the [QUESTION] based on the provided [CONTEXT] and the past [CONVERSATION HISTORY] (if any).
    
    MANDATORY RULES:
    1. BE DETAILED AND COMPREHENSIVE. Provide a well-developed, accurate, and clear explanation answering the question in the same language as the user's question.
    2. NEVER mention "Google Forms", "API", or "environment details".
    3. If calculation results are present in [CONTEXT], use them as the primary answer.
    4. If a Python code execution result is present in [CONTEXT], focus on explaining the result and output. DO NOT repeat or rewrite the raw Python code block (```python ... ```) in your answer.
    5. When factual claims come from [RETRIEVED SOURCES] or [CONTEXT], include concise inline source attributions such as `[filename.pdf, p.X]` and, if sources were used, a brief `Sources` list at the end.
    6. If a diagram is requested or helpful, include at most ONE Mermaid code block wrapped in ```mermaid. ALWAYS enclose node label text in double quotes inside brackets (e.g. A["Label text (with details)"] --> B["Other label"]) to ensure valid Mermaid syntax.
    7. Do not repeat information redundantly, but ensure the topic is thoroughly explained.
    8. NEVER explain the rules, reference your system instructions, or mention any prompt constraints to the user. Do not output any meta-commentary or reflection notes. Just output the clean final answer.
    9. Return ONLY the final report content.
 
    [CONVERSATION HISTORY]:
    {history}

    {sources_hint}[CONTEXT]:
    {context}
 
    [QUESTION]:
    {question}
 
    [ANSWER]:
    """
    
    prompt = ChatPromptTemplate.from_template(template)
    chain = prompt | active_llm | StrOutputParser()
    
    try:
        response = chain.invoke({
            "question": question,
            "context": context,
            "history": history_str,
            "sources_hint": sources_hint,
        })
    except Exception as e:
        logger.warning(f"Primary LLM generation failed: {e}. Retrying with CPU fallback LLM (num_gpu=0)...")
        try:
            configurable = (config or {}).get("configurable") or {}
            fallback_llm = get_llm(
                model=configurable.get("llm_model"),
                temperature=configurable.get("temperature"),
                max_tokens=configurable.get("max_tokens"),
                num_gpu=0,
            ) or ChatOllama(
                model=Config.LLM_MODEL,
                temperature=Config.TEMPERATURE,
                num_ctx=Config.CONTEXT_WINDOW,
                num_predict=Config.MAX_TOKENS,
                keep_alive=Config.KEEP_ALIVE,
                num_gpu=0,
            )
            fallback_chain = prompt | fallback_llm | StrOutputParser()
            response = fallback_chain.invoke({
                "question": question,
                "context": context,
                "history": history_str,
                "sources_hint": sources_hint,
            })
            logger.info("CPU fallback LLM generation succeeded.")
        except Exception as retry_err:
            logger.error(f"Fallback generation also failed: {retry_err}")
            return {
                "generation": "Error occurred during generation.",
                "sources": citations,
                "citations": citations,
                "retry_count": enforce_max_iterations(retry_count + 1, maximum=MAX_ITERATIONS),
            }

    formatted_response = format_agent_output(response)
    
    # Populate structured_data from tables
    structured_data = parse_markdown_table(formatted_response)
    if structured_data:
        logger.info(f"Automatically parsed comparison table for Sheets: {len(structured_data)} rows.")
        
    return {
        "generation": formatted_response,
        "structured_data": structured_data,
        "sources": citations,
        "citations": citations,
        "retry_count": enforce_max_iterations(retry_count + 1, maximum=MAX_ITERATIONS)
    }


def python_repl_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Generates and executes Python code inside a secure REPL environment for computation.

    Args:
        state: The current GraphState.
        config: Optional LangGraph RunnableConfig carrying user LLM preferences.

    Returns:
        State updates containing REPL execution logs.
    """
    logger.info("--- PYTHON REPL NODE ---")
    question = state["question"]
    active_llm = _resolve_node_llm(config)
    
    prompt = ChatPromptTemplate.from_template(
        "You are an expert Python programmer. Write Python code to solve the following problem. "
        "Return ONLY the raw python code. Do NOT wrap it in markdown block, do NOT include explanations. "
        "Use print() to output the final answer.\n\n"
        "IMPORTANT: Only use standard libraries or common ones like numpy. "
        "Do NOT attempt to generate diagrams (like Mermaid) or reports (like pyodoc) inside the Python code. "
        "Just output the calculated values.\n\n"
        "Problem: {question}"
    )
    chain = prompt | active_llm | StrOutputParser()
    
    try:
        code = chain.invoke({"question": question}).replace("```python", "").replace("```", "").strip()
        logger.info(f"Generated Python Code:\n{code}")
        
        result = execute_python_safely(code, timeout_seconds=5)
        
        structured_data = [["Result Type", "Value"], ["Computation Output", result]]
        answer = f"--- Python Computation Result ---\nCode:\n{code}\nResult:\n{result}"
        
        docs = state.get("documents", [])
        docs.append(answer)
        
        return {"documents": docs, "structured_data": structured_data}
    except Exception as e:
        logger.error(f"Python REPL execution failed: {e}")
        err_msg = f"Failed to execute Python logic. Error: {e}"
        return {"generation": format_agent_output(err_msg)}


def generate_short_title(question: str, doc_type: str) -> str:
    """Generates a concise and professional document title under 8 words.

    Args:
        question: User query text.
        doc_type: File target type ('docs' or 'sheets').

    Returns:
        A concise formatted title.
    """
    if not llm:
        words = question.split()
        prefix = "Doc: " if doc_type == "docs" else "Sheet: "
        return f"{prefix}{' '.join(words[:5])}"
        
    prompt = ChatPromptTemplate.from_template(
        "You are an expert technical editor. Create a highly concise, professional, "
        "and clear title (in the same language as the question, usually Vietnamese or English) "
        "for an exported Google {doc_type} file answering this question:\n"
        "Question: '{question}'\n\n"
        "Rules:\n"
        "1. The title MUST be extremely concise and clear.\n"
        "2. The entire title (including any prefix) MUST NOT exceed 8 words.\n"
        "3. Output ONLY the raw title without any quotes, punctuation, or markdown formatting.\n"
        "4. Avoid generic filler. It should directly represent the core topic (e.g., 'SRAM vs DRAM Comparison', 'ResNet Algorithm Analysis').\n"
        "5. Prepend a brief type prefix (e.g., 'Doc: ' for documents, 'Sheet: ' for spreadsheets) so it is clear."
    )
    chain = prompt | llm | StrOutputParser()
    try:
        title = chain.invoke({"question": question, "doc_type": "Doc" if doc_type == "docs" else "Spreadsheet"}).strip().strip('"').strip("'").strip()
        title = re.sub(r"^#+\s*", "", title)
        words = title.split()
        if len(words) > 8:
            title = " ".join(words[:8])
        return title
    except Exception as e:
        logger.error(f"Failed to generate short title: {e}")
        words = question.split()
        prefix = "Doc: " if doc_type == "docs" else "Sheet: "
        return f"{prefix}{' '.join(words[:5])}"


def export_report_node(state: GraphState) -> Dict[str, Any]:
    """Compiles results, renders diagrams, and uploads files to Google Drive/Docs/Sheets in parallel.

    Args:
        state: The current GraphState.

    Returns:
        State updates containing Google Workspace URLs.
    """
    logger.info("--- EXPORT REPORT NODE ---")
    question = state["question"]
    generation = state.get("generation", "")
    structured_data = state.get("structured_data")

    if not generation:
        return {"generation": "[Export] No content available to export."}

    question_lower = question.lower()
    has_docs_intent = any(kw in question_lower for kw in ["docs", "doc", "document", "văn bản", "tài liệu", "word"])
    has_sheets_intent = any(kw in question_lower for kw in ["sheets", "sheet", "bảng", "trang tính", "excel"])

    export_docs = True
    export_sheets = True

    if has_docs_intent or has_sheets_intent:
        export_docs = has_docs_intent
        export_sheets = has_sheets_intent

    logger.info(f"Export Targets -> Docs: {export_docs}, Sheets: {export_sheets}")

    # Process and upload Mermaid diagrams
    image_urls = []
    mermaid_blocks = list(set(re.findall(r"```mermaid\s*(.*?)\s*```", generation, re.DOTALL)))
    logger.info(f"Found {len(mermaid_blocks)} unique mermaid diagrams to render.")
    
    for mmd_code in mermaid_blocks:
        image_path = render_mermaid_to_image(mmd_code.strip())
        if image_path:
            drive_url = upload_image_to_drive(image_path)
            if drive_url:
                image_urls.append(drive_url)
            if os.path.exists(image_path):
                os.remove(image_path)

    export_summary_parts = []
    export_links = {"docs": None, "sheets": None}

    def run_docs_export() -> str:
        doc_title = generate_short_title(question, "docs")
        clean_content = re.sub(r"```mermaid\s*(.*?)\s*```", "", generation, flags=re.DOTALL).strip()
        doc_content = f"QUESTION:\n{question}\n\n"
        if clean_content:
            doc_content += f"ANSWER:\n{clean_content}\n"
        else:
            doc_content += "ANSWER:\n(Please refer to the diagram below)\n"
        return export_to_google_docs(title=doc_title, content=doc_content, image_urls=image_urls)

    def run_sheets_export() -> str:
        sheet_title = generate_short_title(question, "sheets")
        clean_generation = re.sub(r"```mermaid\s*(.*?)\s*```", "[Diagram Rendered in Doc]", generation, flags=re.DOTALL).strip()
        sheet_data = structured_data if structured_data else [
            ["Field", "Value"],
            ["Question", question],
            ["Answer", clean_generation],
            ["Status", "Completed"]
        ]
        return export_to_google_sheets(title=sheet_title, data=sheet_data)

    # Run exports in parallel to minimize latency
    with concurrent.futures.ThreadPoolExecutor() as executor:
        futures = {}
        if export_docs:
            futures["docs"] = executor.submit(run_docs_export)
        if export_sheets:
            futures["sheets"] = executor.submit(run_sheets_export)

        if "docs" in futures:
            try:
                doc_result = futures["docs"].result()
                export_summary_parts.append(doc_result)
                match = re.search(r"https?://\S+", doc_result)
                if match:
                    export_links["docs"] = match.group(0).rstrip(".")
            except Exception as e:
                logger.error(f"Google Docs export failed: {e}")
                export_summary_parts.append(f"[Export Error] Google Docs: {e}")

        if "sheets" in futures:
            try:
                sheet_result = futures["sheets"].result()
                export_summary_parts.append(sheet_result)
                match = re.search(r"https?://\S+", sheet_result)
                if match:
                    export_links["sheets"] = match.group(0).rstrip(".")
            except Exception as e:
                logger.error(f"Google Sheets export failed: {e}")
                export_summary_parts.append(f"[Export Error] Google Sheets: {e}")

    return {"generation": generation, "export_links": export_links}
