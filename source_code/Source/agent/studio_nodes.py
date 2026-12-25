import re
import os
import json
import logging
from typing import Dict, Any, List, Optional, Tuple
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser
from langchain_core.runnables import RunnableConfig

from agent.state import GraphState
from local_rag import llm, get_llm, retrieve_context, get_vector_db, get_bm25_retriever, logger

_EMPTY_CONTEXT_MARKERS = (
    "No database found",
    "No relevant information",
    "Error occurred",
)


def _resolve_studio_llm(config: Optional[RunnableConfig] = None):
    """Resolves per-request LLM for Studio Copilot nodes honoring user settings (H-13)."""
    configurable = (config or {}).get("configurable") or {}
    model = configurable.get("llm_model")
    temperature = configurable.get("temperature")
    max_tokens = configurable.get("max_tokens")
    if model is not None or temperature is not None or max_tokens is not None:
        return get_llm(model=model, temperature=temperature, max_tokens=max_tokens) or llm
    return llm


def _fetch_studio_context(
    query: str,
    domain: str,
    existing_docs: Any,
    k: int,
    empty_fallback: str,
) -> Tuple[List[str], str]:
    """Fetches and normalizes RAG context as (List[str], context_str) (C-11 fix).

    `retrieve_context(query, domain=..., k=...)` returns a formatted `str`, NOT a list.
    """
    if existing_docs:
        if isinstance(existing_docs, str):
            cleaned = existing_docs.strip()
            if cleaned and not any(m in cleaned for m in _EMPTY_CONTEXT_MARKERS):
                return [cleaned], cleaned
        elif isinstance(existing_docs, list):
            valid_list = [
                str(d).strip()
                for d in existing_docs
                if isinstance(d, str) and d.strip() and not any(m in d for m in _EMPTY_CONTEXT_MARKERS)
            ]
            if valid_list:
                return valid_list, "\n\n---\n\n".join(valid_list[:k])

    retrieved = retrieve_context(query, domain=domain, k=k)
    if isinstance(retrieved, str):
        cleaned = retrieved.strip()
        if cleaned and not any(m in cleaned for m in _EMPTY_CONTEXT_MARKERS):
            return [cleaned], cleaned
    elif isinstance(retrieved, list):
        valid_list = [str(d).strip() for d in retrieved if str(d).strip()]
        if valid_list:
            return valid_list, "\n\n---\n\n".join(valid_list[:k])

    return [], empty_fallback


# Prompt 1: Literature Review Matrix Synthesizer
LITERATURE_MATRIX_PROMPT = """You are an expert Academic Literature Review Assistant for high-impact computer science, science, and engineering papers.
The user wants a comparative literature review matrix synthesizing the most relevant findings.

Research Query / Topic: {question}

Retrieved Corpus Context:
{documents}

Construct a comprehensive Markdown Literature Review Matrix table.
Format requirements:
1. Provide an executive summary paragraph contextualizing the research landscape.
2. Present a structured Markdown table with columns:
   | Paper Reference | Primary Methodology | Key Quantitative Results | Notable Limitations / Research Gaps |
3. Follow with a synthesis paragraph outlining the primary open challenge that motivates new contributions.
4. Ensure all paper citations are formatted as \\cite{{bibtex_key}} using standard author-year keys.
"""


def literature_matrix_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Synthesizes a multi-paper comparative literature review matrix table."""
    logger.info("Executing studio node: literature_matrix_node")
    query = state.get("question", "")
    domain = state.get("domain", "it")
    docs_list, context_str = _fetch_studio_context(
        query=query,
        domain=domain,
        existing_docs=state.get("documents"),
        k=6,
        empty_fallback="No direct local documents found.",
    )

    prompt = ChatPromptTemplate.from_template(LITERATURE_MATRIX_PROMPT)
    chain = prompt | _resolve_studio_llm(config) | StrOutputParser()

    try:
        generation = chain.invoke({
            "question": query,
            "documents": context_str,
        })
    except Exception as e:
        logger.error(f"Error in literature_matrix_node: {e}")
        generation = f"Failed to synthesize literature matrix: {str(e)}"

    return {
        "documents": docs_list,
        "generation": generation,
    }


# Prompt 2: Smart Citation Suggester & BibTeX Extractor
CITATION_SUGGEST_PROMPT = """You are a grounded Academic Citation and Bibliographical Indexer.
Analyze the provided draft paragraph, ground its factual claims in the retrieved literature, and insert accurate in-text \\cite{{key}} citations.

Draft Paragraph:
{draft_text}

Available Academic Corpus Context:
{documents}

Instructions:
1. Rewrite the draft paragraph inserting \\cite{{bibtex_key}} immediately after any claim, empirical metric, or architectural formulation supported by the context.
2. Underneath the paragraph, output a ```bibtex code block containing clean BibTeX entries for all cited papers.
3. If an assertion is not grounded in the corpus, flag it with [Citation Needed].
"""


def citation_suggest_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Scans draft text, queries literature corpus, and injects grounded \\cite{} tags and BibTeX entries."""
    logger.info("Executing studio node: citation_suggest_node")
    draft_text = state.get("question", "")
    domain = state.get("domain", "it")
    docs_list, context_str = _fetch_studio_context(
        query=draft_text,
        domain=domain,
        existing_docs=state.get("documents"),
        k=5,
        empty_fallback="No local documents available.",
    )

    prompt = ChatPromptTemplate.from_template(CITATION_SUGGEST_PROMPT)
    chain = prompt | _resolve_studio_llm(config) | StrOutputParser()

    try:
        generation = chain.invoke({
            "draft_text": draft_text,
            "documents": context_str,
        })
    except Exception as e:
        logger.error(f"Error in citation_suggest_node: {e}")
        generation = f"Failed to suggest citations: {str(e)}"

    return {
        "documents": docs_list,
        "generation": generation,
    }


# Prompt 3: Scientific Tone & Grammar Polish
TONE_POLISH_PROMPT = """You are a senior academic editor for top-tier IEEE/ACM transactions and Springer Nature journals.
Refine the following paragraph into formal, rigorous scientific prose.

Input Text:
{draft_text}

Rules:
1. Transform colloquial phrasing into formal academic English (e.g. "we tested a lot" -> "we conducted extensive empirical evaluation").
2. Maintain objective third-person or precise first-person plural active voice.
3. Keep EVERY placeholder token such as [[KATEX_0]], [[KATEX_1]], ... completely unchanged in place — NEVER drop, merge, summarize, or abbreviate any [[KATEX_i]] token.
4. Retain all existing \\cite{{...}} references exactly in place.
5. Output the refined text directly, preserving all original content and meaning.
"""

# Prompt 3b: Academic Expansion
EXPAND_PROMPT = """You are a senior academic editor for IEEE/ACM and Springer Nature publications.
Expand the following scientific draft excerpt with rigorous methodological clarity, precise transitions, and formal academic elaboration while staying strictly faithful to its claims.

Input Text:
{draft_text}

Rules:
1. Elaborate on the reasoning, implications, and technical phrasing without inventing fabricated numbers or fake citations.
2. Keep EVERY placeholder token such as [[KATEX_0]], [[KATEX_1]], ... completely unchanged in place — NEVER drop, merge, or alter them.
3. Retain all existing \\cite{{...}} references exactly in place.
4. Output only the expanded academic prose.
"""

# Prompt 3c: Academic Condensation
CONDENSE_PROMPT = """You are a senior academic editor for IEEE/ACM and Springer Nature publications.
Condense the following scientific text to be tighter, clearer, and more concise (~30-50% shorter) without losing any technical meaning, quantitative metrics, or mathematical formulas.

Input Text:
{draft_text}

Rules:
1. Eliminate wordiness, redundancy, and filler while preserving every core technical claim and metric.
2. Keep EVERY placeholder token such as [[KATEX_0]], [[KATEX_1]], ... completely unchanged in place — NEVER drop, merge, or alter them.
3. Retain all existing \\cite{{...}} references exactly in place.
4. Output only the condensed academic prose.
"""

_KATEX_PATTERN = re.compile(
    r"\\begin\{(?:equation|align)\*?\}[\s\S]+?\\end\{(?:equation|align)\*?\}"
    r"|\$\$[\s\S]+?\$\$"
    r"|\$[^$\n]+?\$"
    r"|\\\[[\s\S]+?\\\]"
    r"|\\\([\s\S]+?\\\)"
)
_KATEX_PLACEHOLDER_RE = re.compile(r"\[\[KATEX_(\d+)\]\]")


def _mask_katex_formulas(text: str) -> Tuple[str, List[str]]:
    """Replace LaTeX/KaTeX delimiters with deterministic [[KATEX_i]] placeholders."""
    formulas: List[str] = []

    def _repl(match: re.Match) -> str:
        idx = len(formulas)
        formulas.append(match.group(0))
        return f"[[KATEX_{idx}]]"

    return _KATEX_PATTERN.sub(_repl, text), formulas


def _restore_katex_formulas(text: str, formulas: List[str]) -> str:
    """Restore [[KATEX_i]] placeholders back to their exact original math strings safely."""
    if not formulas:
        return text

    def _repl(match: re.Match) -> str:
        idx = int(match.group(1))
        if 0 <= idx < len(formulas):
            return formulas[idx]
        return match.group(0)

    return _KATEX_PLACEHOLDER_RE.sub(_repl, text)


def _split_into_safe_chunks(text: str, max_chars: int = 2400) -> List[str]:
    """Splits long text into paragraph/sentence chunks so KaTeX placeholders are never truncated (M-13)."""
    if len(text) <= max_chars:
        return [text]

    paragraphs = re.split(r"(\n\s*\n)", text)
    chunks: List[str] = []
    current = ""
    for part in paragraphs:
        if len(current) + len(part) <= max_chars:
            current += part
        else:
            if current.strip():
                chunks.append(current)
            if len(part) <= max_chars:
                current = part
            else:
                # Hard-split very long single paragraph on sentence or space boundaries
                remaining = part
                while len(remaining) > max_chars:
                    cut = remaining.rfind(". ", 0, max_chars)
                    if cut == -1:
                        cut = remaining.rfind(" ", 0, max_chars)
                    if cut <= 0:
                        cut = max_chars
                    else:
                        cut += 1
                    chunks.append(remaining[:cut].strip())
                    remaining = remaining[cut:].strip()
                current = remaining
    if current.strip():
        chunks.append(current)
    return chunks or [text]


def _run_katex_safe_edit(draft_text: str, prompt_template: str, active_llm, action_label: str) -> str:
    """Runs an LLM text-transform safely across chunks, guaranteeing KaTeX placeholder preservation (M-13)."""
    chunks = _split_into_safe_chunks(draft_text, max_chars=2400)
    prompt = ChatPromptTemplate.from_template(prompt_template)
    chain = prompt | active_llm | StrOutputParser()

    processed_chunks: List[str] = []
    for chunk in chunks:
        masked_chunk, formulas = _mask_katex_formulas(chunk)
        # If a chunk contains too many formulas (>25) for a single LLM pass to preserve reliably,
        # avoid risking placeholder loss by keeping formulas anchored safely.
        if len(formulas) > 25:
            logger.warning(
                f"[{action_label}] Chunk contains {len(formulas)} KaTeX expressions; "
                "falling back to sub-chunking to prevent placeholder loss."
            )
            sub_chunks = _split_into_safe_chunks(chunk, max_chars=900)
            if len(sub_chunks) > 1:
                sub_results = [
                    _run_katex_safe_edit(sc, prompt_template, active_llm, action_label)
                    for sc in sub_chunks
                ]
                processed_chunks.append(" ".join(sub_results))
                continue

        generated = chain.invoke({"draft_text": masked_chunk})

        # Verify that no KaTeX placeholders were silently dropped or collapsed by the LLM
        if formulas:
            present_indices = {int(m) for m in _KATEX_PLACEHOLDER_RE.findall(generated)}
            missing_indices = [i for i in range(len(formulas)) if i not in present_indices]
            if missing_indices:
                logger.warning(
                    f"[{action_label}] LLM dropped {len(missing_indices)}/{len(formulas)} KaTeX placeholders; "
                    "preserving original chunk to guarantee formula integrity."
                )
                processed_chunks.append(chunk)
                continue

        restored = _restore_katex_formulas(generated, formulas)
        processed_chunks.append(restored)

    return "\n\n".join(processed_chunks)


def tone_polish_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Refines rough draft sections into publication-grade IEEE/ACM scientific English."""
    logger.info("Executing studio node: tone_polish_node")
    draft_text = state.get("question", "")
    active_llm = _resolve_studio_llm(config)

    # Support expand/condense if routed here directly via task_mode
    mode = (state.get("task_mode") or state.get("selected_doc") or "polish").strip().lower()
    if mode == "expand":
        return expand_node(state, config=config)
    if mode == "condense":
        return condense_node(state, config=config)

    try:
        generation = _run_katex_safe_edit(draft_text, TONE_POLISH_PROMPT, active_llm, "tone_polish")
    except Exception as e:
        logger.error(f"Error in tone_polish_node: {e}")
        generation = f"Failed to polish academic tone: {str(e)}"

    return {
        "generation": generation,
    }


def expand_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Expands draft prose into richer formal academic explanation while preserving KaTeX & citations."""
    logger.info("Executing studio node: expand_node")
    draft_text = state.get("question", "")
    active_llm = _resolve_studio_llm(config)

    try:
        generation = _run_katex_safe_edit(draft_text, EXPAND_PROMPT, active_llm, "expand")
    except Exception as e:
        logger.error(f"Error in expand_node: {e}")
        generation = f"Failed to expand draft text: {str(e)}"

    return {
        "generation": generation,
    }


def condense_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Condenses verbose draft prose into tight scientific English while preserving KaTeX & citations."""
    logger.info("Executing studio node: condense_node")
    draft_text = state.get("question", "")
    active_llm = _resolve_studio_llm(config)

    try:
        generation = _run_katex_safe_edit(draft_text, CONDENSE_PROMPT, active_llm, "condense")
    except Exception as e:
        logger.error(f"Error in condense_node: {e}")
        generation = f"Failed to condense draft text: {str(e)}"

    return {
        "generation": generation,
    }


# Prompt 4: Reviewer-2 Grounding Auditor (Anti-Hallucination)
REVIEWER2_AUDIT_PROMPT = """You are "Reviewer #2" - an exceptionally rigorous peer-reviewer assessing factual grounding and hallucination prevention.

Paper Draft Excerpt:
{draft_text}

Retrieved Ground-Truth Literature Evidence:
{documents}

Perform a sentence-by-sentence verification audit:
1. Categorize each major factual assertion into:
   - [VERIFIED GROUNDED]: Explicitly supported by the literature.
   - [PARTIALLY SUPPORTED]: Plausible but lacks direct quantitative backing in the cited text.
   - [POTENTIAL HALLUCINATION]: Unsupported or directly contradicted by the retrieved text.
2. Calculate an overall "Grounding Confidence Score" from 0% to 100%.
3. Give concrete actionable recommendations to ensure 100% camera-ready verifiability.
"""


def reviewer2_audit_node(state: GraphState, config: Optional[RunnableConfig] = None) -> Dict[str, Any]:
    """Simulates an uncompromising Reviewer-2 auditor checking factual grounding and hallucination."""
    logger.info("Executing studio node: reviewer2_audit_node")
    draft_text = state.get("question", "")
    domain = state.get("domain", "it")
    docs_list, context_str = _fetch_studio_context(
        query=draft_text,
        domain=domain,
        existing_docs=state.get("documents"),
        k=5,
        empty_fallback="No local ground-truth documents available.",
    )

    prompt = ChatPromptTemplate.from_template(REVIEWER2_AUDIT_PROMPT)
    chain = prompt | _resolve_studio_llm(config) | StrOutputParser()

    try:
        generation = chain.invoke({
            "draft_text": draft_text,
            "documents": context_str,
        })
    except Exception as e:
        logger.error(f"Error in reviewer2_audit_node: {e}")
        generation = f"Failed to execute Reviewer-2 grounding audit: {str(e)}"

    return {
        "documents": docs_list,
        "generation": generation,
    }
