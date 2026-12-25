"""
Literature & Gap AI Service (Spec §3.2) for SciStudio v2.0.

Consumes compressed **Paper Card JSON** (~150-250 tokens/paper instead of raw PDF
chunks so even Local Qwen 7B `num_ctx=3072` handles multi-paper synthesis cleanly)
to generate:
1. Multi-paper `literature_matrix` (structured comparative rows)
2. `research_gaps` by cross-comparing paper `limitations`
3. `blueprint` (structured section outline ready to push to `/studio`)

Includes a rich deterministic fallback when LLM engines are offline or busy.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional, Sequence
from uuid import UUID

from sqlalchemy.orm import Session

from ai_services.dual_engine import get_dual_engine
from ai_services.smart_ingestion import ingest_paper
from backend.models import PaperCard

logger = logging.getLogger(__name__)

_GAP_THEMES: List[Dict[str, Any]] = [
    {
        "id": "gap-scalability-latency",
        "title": "Scalability, Latency, and Local Resource Efficiency",
        "keywords": ("latency", "slow", "memory", "vram", "gpu", "compute", "cost", "scalab", "overhead", "chậm", "tài nguyên"),
        "severity": "high",
        "suggested_direction": (
            "Introduce hybrid lightweight reranking and bounded context compression "
            "(Paper Card JSON) to reduce GPU contention and latency."
        ),
    },
    {
        "id": "gap-generalization-domain",
        "title": "Cross-Domain Generalization and Dataset Diversity",
        "keywords": ("dataset", "domain", "generaliz", "small sample", "single", "benchmark", "corpus", "language", "vietnamese", "dữ liệu", "đa ngành"),
        "severity": "high",
        "suggested_direction": (
            "Evaluate across multi-domain and bilingual (English/Vietnamese) corpora "
            "with standardized evaluation benchmarks."
        ),
    },
    {
        "id": "gap-grounding-verification",
        "title": "Factual Grounding, Citation Accuracy, and Numerical Consistency",
        "keywords": ("hallucinat", "grounding", "citation", "verif", "consistency", "factual", "error", "mismatch", "ảo giác", "kiểm chứng", "trích dẫn"),
        "severity": "high",
        "suggested_direction": (
            "Integrate 2-tier proactive claim verification against PDF bounding-box spans "
            "and sandboxed statistical validation for zero hallucinated numbers."
        ),
    },
    {
        "id": "gap-workflow-reproducibility",
        "title": "End-to-End Human-in-the-Loop Reproducibility",
        "keywords": ("manual", "workflow", "reproduc", "interactive", "pipeline", "human", "usability", "quy trình", "tái lập"),
        "severity": "medium",
        "suggested_direction": (
            "Adopt persistent multi-step workflow orchestration with explicit human approval "
            "checkpoints and section version rollback."
        ),
    },
]


def _truncate(text: Optional[str], max_chars: int = 240) -> str:
    cleaned = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max_chars - 3].rstrip() + "..."


def _extract_bibtex_key(bibtex: Optional[str], fallback: str = "ref") -> str:
    if bibtex:
        m = re.search(r"@\w+\s*\{\s*([^,\s]+)", bibtex)
        if m:
            return m.group(1).strip()
    slug = re.sub(r"[^a-zA-Z0-9]+", "", fallback or "ref").lower()[:20]
    return slug or "ref"


def compress_paper_card(card: Any) -> Dict[str, Any]:
    """
    Compresses a `PaperCard` ORM object or dict into a ~150-250 token dictionary
    safe to pass across multi-agent / Qwen 7B (`num_ctx=3072`) synthesis steps.
    """
    if isinstance(card, dict):
        cid = str(card.get("id") or card.get("card_id") or "")
        domain = str(card.get("domain") or "it")
        doc_name = str(card.get("doc_name") or "")
        title = str(card.get("title") or doc_name)
        authors = str(card.get("authors") or "Unknown Authors")
        year = card.get("year")
        objective = str(card.get("objective") or "")
        method = str(card.get("method") or "")
        dataset = str(card.get("dataset") or "")
        limitations = str(card.get("limitations") or "")
        bibtex = str(card.get("bibtex") or "")
    else:
        cid = str(getattr(card, "id", "") or "")
        domain = str(getattr(card, "domain", "it") or "it")
        doc_name = str(getattr(card, "doc_name", "") or "")
        title = str(getattr(card, "title", "") or doc_name)
        authors = str(getattr(card, "authors", "") or "Unknown Authors")
        year = getattr(card, "year", None)
        objective = str(getattr(card, "objective", "") or "")
        method = str(getattr(card, "method", "") or "")
        dataset = str(getattr(card, "dataset", "") or "")
        limitations = str(getattr(card, "limitations", "") or "")
        bibtex = str(getattr(card, "bibtex", "") or "")

    return {
        "card_id": cid,
        "domain": domain,
        "doc_name": doc_name,
        "title": _truncate(title, 180),
        "authors": _truncate(authors, 120),
        "year": year,
        "objective": _truncate(objective, 220),
        "method": _truncate(method, 220),
        "dataset": _truncate(dataset, 180),
        "limitations": _truncate(limitations, 240),
        "bibtex_key": _extract_bibtex_key(bibtex, doc_name or title),
        "bibtex": bibtex,
    }


def _build_literature_matrix(cards: Sequence[Dict[str, Any]]) -> List[Dict[str, Any]]:
    matrix: List[Dict[str, Any]] = []
    for c in cards:
        matrix.append({
            "card_id": c.get("card_id", ""),
            "domain": c.get("domain", "it"),
            "doc_name": c.get("doc_name", ""),
            "title": c.get("title", ""),
            "authors": c.get("authors", "Unknown Authors"),
            "year": c.get("year"),
            "objective": c.get("objective", ""),
            "method": c.get("method", ""),
            "dataset": c.get("dataset", ""),
            "limitations": c.get("limitations", ""),
            "bibtex_key": c.get("bibtex_key", ""),
        })
    return matrix


def _extract_research_gaps_deterministic(
    cards: Sequence[Dict[str, Any]],
    research_goal: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Cross-compares Paper Card `limitations` & `dataset` fields to synthesize Research Gaps."""
    gaps: List[Dict[str, Any]] = []

    for theme in _GAP_THEMES:
        supporting: List[str] = []
        snippets: List[str] = []
        for c in cards:
            haystack = f"{c.get('limitations', '')} {c.get('dataset', '')} {c.get('method', '')}".lower()
            if any(kw in haystack for kw in theme["keywords"]):
                supporting.append(c.get("title") or c.get("doc_name") or "Untitled")
                if c.get("limitations"):
                    snippets.append(f"{c.get('title', 'Paper')}: {c['limitations']}")
        if supporting:
            evidence_note = f" Observed across {len(supporting)}/{len(cards)} reviewed paper(s)."
            if snippets:
                evidence_note += f" Key note: {_truncate(snippets[0], 180)}"
            gaps.append({
                "id": theme["id"],
                "title": theme["title"],
                "description": f"Cross-paper limitation comparison highlights gaps in {theme['title'].lower()}.{evidence_note}",
                "supporting_papers": supporting[:6],
                "severity": theme["severity"],
                "suggested_direction": theme["suggested_direction"],
            })

    # Always derive at least one concrete gap from the cards' actual limitations
    if not gaps and cards:
        lim_papers = [c.get("title") or c.get("doc_name") for c in cards if c.get("limitations")]
        lim_summary = "; ".join(
            f"{c.get('title', 'Paper')} ({_truncate(c.get('limitations', ''), 120)})"
            for c in cards[:3]
        )
        gaps.append({
            "id": "gap-comparative-limitations",
            "title": "Unaddressed Methodological & Empirical Limitations Across Prior Studies",
            "description": (
                f"Direct comparison of {len(cards)} paper cards reveals recurring limitations: {lim_summary}."
            ),
            "supporting_papers": lim_papers[:6] or [c.get("title", "") for c in cards[:3]],
            "severity": "high",
            "suggested_direction": (
                f"Design a unified evaluation addressing '{research_goal}'"
                if research_goal
                else "Combine complementary methods from the reviewed studies under a unified benchmark."
            ),
        })

    # Add cross-domain integration gap when papers span multiple domains or datasets
    domains = sorted({str(c.get("domain") or "it") for c in cards if c.get("domain")})
    if len(cards) >= 2 and len(gaps) < 3:
        gaps.append({
            "id": "gap-unified-comparison",
            "title": "Lack of Standardized Head-to-Head Baseline Comparison",
            "description": (
                f"Reviewed papers across {', '.join(domains) or 'target'} domain(s) report heterogeneous "
                "experimental protocols and datasets, making direct performance comparison difficult."
            ),
            "supporting_papers": [c.get("title") or c.get("doc_name") for c in cards[:5]],
            "severity": "medium",
            "suggested_direction": (
                "Establish a reproducible multi-configuration ablation study with identical metrics and datasets."
            ),
        })

    return gaps[:5]


def _build_blueprint_deterministic(
    cards: Sequence[Dict[str, Any]],
    gaps: Sequence[Dict[str, Any]],
    research_goal: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Generates a `/studio`-ready structured Paper Blueprint from Paper Cards and Research Gaps."""
    topic = (research_goal or "").strip() or (
        f"Comparative Study and Novel Framework in {cards[0]['domain'].upper()}"
        if cards
        else "Scientific Research Study"
    )
    cite_keys = [c["bibtex_key"] for c in cards if c.get("bibtex_key")][:6]
    cite_inline = ", ".join(f"\\cite{{{k}}}" for k in cite_keys[:4]) if cite_keys else ""

    gap_titles = [g.get("title", "") for g in gaps if g.get("title")][:3]
    methods_preview = [f"{c.get('title', 'Prior work')}: {_truncate(c.get('method', ''), 100)}" for c in cards[:3]]
    datasets_preview = [c.get("dataset", "") for c in cards if c.get("dataset")][:3]

    sections = [
        {
            "title": "Abstract",
            "slug": "abstract",
            "order_index": 0,
            "summary": f"Concise synthesis of the problem, identified research gaps, proposed method, and validated outcomes for: {topic}.",
            "bullets": [
                f"Motivate the research problem: {topic}.",
                f"Summarize key limitations identified across {len(cards)} foundational papers.",
                "State primary methodological contributions and quantitative improvements.",
            ],
            "suggested_citations": cite_keys[:2],
        },
        {
            "title": "1. Introduction",
            "slug": "introduction",
            "order_index": 1,
            "summary": "Problem framing, motivation from literature gaps, and itemized contributions.",
            "bullets": [
                f"Introduce domain context and practical challenges for {topic}.",
                f"Highlight core open research gaps: {'; '.join(gap_titles) or 'scalability and grounding'}.",
                "Enumerate 3 concrete, testable research contributions.",
            ],
            "suggested_citations": cite_keys[:3],
        },
        {
            "title": "2. Related Work",
            "slug": "related-work",
            "order_index": 2,
            "summary": f"Structured comparison of {len(cards)} reviewed papers organized by methodology, datasets, and limitations.",
            "bullets": (
                methods_preview
                if methods_preview
                else ["Compare baseline approaches and highlight methodological trade-offs."]
            ) + [f"Position our work directly against prior limitations ({cite_inline or 'reviewed corpus'})."],
            "suggested_citations": cite_keys,
        },
        {
            "title": "3. Proposed Methodology",
            "slug": "methodology",
            "order_index": 3,
            "summary": "Architectural design addressing each identified research gap with formal definitions.",
            "bullets": [
                g.get("suggested_direction", "Address identified methodological limitations.")
                for g in gaps[:3]
            ] or ["Formulate core architecture, algorithmic pipeline, and safety constraints."],
            "suggested_citations": cite_keys[:2],
        },
        {
            "title": "4. Experiments and Results",
            "slug": "experiments",
            "order_index": 4,
            "summary": "Experimental setup, baselines, ablation studies, and verified statistical tables.",
            "bullets": [
                f"Datasets & benchmarks: {'; '.join(datasets_preview) or 'Multi-domain evaluation suite'}.",
                "Compare against baseline configurations with verified statistical metrics (mean, std, p-value).",
                "Conduct ablation analysis isolating each proposed component.",
            ],
            "suggested_citations": cite_keys[:3],
        },
        {
            "title": "5. Discussion, Limitations, and Conclusion",
            "slug": "conclusion",
            "order_index": 5,
            "summary": "Key takeaways, threats to validity, and future research directions.",
            "bullets": [
                "Synthesize empirical findings back to the original research questions.",
                "Discuss remaining constraints, operational trade-offs, and ethical/privacy safeguards.",
                "Outline next steps for cross-domain deployment.",
            ],
            "suggested_citations": cite_keys[:2],
        },
    ]

    for sec in sections:
        bullet_lines = "\n".join(f"- {b}" for b in sec["bullets"])
        sec["content_markdown"] = f"## {sec['title']}\n\n{sec['summary']}\n\n{bullet_lines}\n"

    return sections


def render_synthesis_markdown(
    matrix: Sequence[Dict[str, Any]],
    gaps: Sequence[Dict[str, Any]],
    blueprint: Sequence[Dict[str, Any]],
    research_goal: Optional[str] = None,
) -> str:
    """Renders a clean researcher-friendly Markdown synthesis combining Matrix, Gaps, and Blueprint."""
    parts: List[str] = []
    if research_goal:
        parts.append(f"# Literature Synthesis & Research Plan\n\n**Research Goal:** {research_goal}\n")
    else:
        parts.append("# Literature Synthesis & Research Plan\n")

    if matrix:
        parts.append("## Literature Comparison Matrix\n")
        parts.append("| Paper | Year | Objective | Method | Dataset | Limitations |")
        parts.append("| :--- | :---: | :--- | :--- | :--- | :--- |")
        for row in matrix:
            def _cell(val: Any) -> str:
                return _truncate(str(val or "—"), 110).replace("|", "\\|")
            parts.append(
                f"| {_cell(row.get('title'))} | {row.get('year') or '—'} | "
                f"{_cell(row.get('objective'))} | {_cell(row.get('method'))} | "
                f"{_cell(row.get('dataset'))} | {_cell(row.get('limitations'))} |"
            )
        parts.append("")

    if gaps:
        parts.append("## Identified Research Gaps\n")
        for idx, g in enumerate(gaps, 1):
            sev = str(g.get("severity") or "medium").upper()
            parts.append(f"### Gap {idx}: {g.get('title', 'Research Gap')} [{sev}]")
            parts.append(str(g.get("description") or ""))
            if g.get("suggested_direction"):
                parts.append(f"- **Suggested Direction:** {g['suggested_direction']}")
            if g.get("supporting_papers"):
                parts.append(f"- **Supporting Papers:** {', '.join(str(p) for p in g['supporting_papers'])}")
            parts.append("")

    if blueprint:
        parts.append("## Proposed Paper Blueprint\n")
        for sec in blueprint:
            parts.append(f"### {sec.get('title', 'Section')}")
            if sec.get("summary"):
                parts.append(str(sec["summary"]))
            for b in sec.get("bullets") or []:
                parts.append(f"- {b}")
            parts.append("")

    return "\n".join(parts).strip()


def _parse_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        pass
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None
    return None


def _enhance_with_llm(
    compressed_cards: Sequence[Dict[str, Any]],
    research_goal: Optional[str],
    *,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
) -> Tuple[Optional[List[Dict[str, Any]]], Optional[List[Dict[str, Any]]], str]:
    """Calls `HybridDualEngine` with compressed Paper Cards to refine Research Gaps & Blueprint."""
    slim_cards = [
        {
            "title": c["title"],
            "year": c["year"],
            "domain": c["domain"],
            "objective": c["objective"],
            "method": c["method"],
            "dataset": c["dataset"],
            "limitations": c["limitations"],
            "bibtex_key": c["bibtex_key"],
        }
        for c in compressed_cards[:12]
    ]

    system_prompt = (
        "You are an expert academic research synthesizer. Given compressed Paper Card JSONs, "
        "return ONLY a valid JSON object with two keys:\n"
        '1. "research_gaps": list of 2-4 objects with keys {id, title, description, supporting_papers, severity, suggested_direction}\n'
        '2. "blueprint": list of 5-6 section objects with keys {title, slug, order_index, summary, bullets, suggested_citations}\n'
        "Cross-compare the papers' limitations strictly without inventing papers or metrics."
    )
    prompt = (
        f"Research Goal: {research_goal or 'Synthesize literature matrix, identify research gaps, and propose paper outline.'}\n\n"
        f"Paper Cards JSON:\n{json.dumps(slim_cards, ensure_ascii=False)}\n\n"
        "Respond with JSON only."
    )

    engine = get_dual_engine()
    res = engine.generate(
        prompt,
        system_prompt,
        task_type="literature_gap",
        mode=engine_mode,
        strict_offline=strict_offline,
        is_private=bool(strict_offline),
        temperature=0.2,
        max_tokens=1536,
        timeout=30.0,
    )
    if not res.ok:
        return None, None, "deterministic_fallback"

    parsed = _parse_json_object(res.text)
    if not parsed:
        return None, None, "deterministic_fallback"

    raw_gaps = parsed.get("research_gaps")
    raw_blueprint = parsed.get("blueprint")

    valid_gaps: Optional[List[Dict[str, Any]]] = None
    if isinstance(raw_gaps, list) and raw_gaps:
        cleaned_gaps: List[Dict[str, Any]] = []
        for idx, g in enumerate(raw_gaps[:5]):
            if not isinstance(g, dict) or not g.get("title"):
                continue
            cleaned_gaps.append({
                "id": str(g.get("id") or f"gap-{idx + 1}"),
                "title": str(g["title"]).strip(),
                "description": str(g.get("description") or "").strip(),
                "supporting_papers": [str(x) for x in (g.get("supporting_papers") or []) if x],
                "severity": str(g.get("severity") or "medium").lower(),
                "suggested_direction": str(g.get("suggested_direction") or "").strip(),
            })
        if cleaned_gaps:
            valid_gaps = cleaned_gaps

    valid_blueprint: Optional[List[Dict[str, Any]]] = None
    if isinstance(raw_blueprint, list) and raw_blueprint:
        cleaned_bp: List[Dict[str, Any]] = []
        for idx, sec in enumerate(raw_blueprint[:8]):
            if not isinstance(sec, dict) or not sec.get("title"):
                continue
            title = str(sec["title"]).strip()
            slug = str(sec.get("slug") or re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-") or f"section-{idx}")
            summary = str(sec.get("summary") or "").strip()
            bullets = [str(b).strip() for b in (sec.get("bullets") or []) if str(b).strip()]
            cites = [str(c).strip() for c in (sec.get("suggested_citations") or []) if str(c).strip()]
            bullet_md = "\n".join(f"- {b}" for b in bullets)
            cleaned_bp.append({
                "title": title,
                "slug": slug[:100],
                "order_index": int(sec.get("order_index", idx)),
                "summary": summary,
                "bullets": bullets,
                "suggested_citations": cites,
                "content_markdown": f"## {title}\n\n{summary}\n\n{bullet_md}\n".strip() + "\n",
            })
        if cleaned_bp:
            valid_blueprint = cleaned_bp

    if valid_gaps or valid_blueprint:
        return valid_gaps, valid_blueprint, res.engine
    return None, None, "deterministic_fallback"


def resolve_paper_cards(
    db: Optional[Session],
    *,
    cards: Optional[Sequence[Any]] = None,
    paper_card_ids: Optional[Sequence[UUID]] = None,
    papers: Optional[Sequence[Dict[str, str]]] = None,
    domain: Optional[str] = None,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
    limit: int = 15,
) -> List[Dict[str, Any]]:
    """Loads and compresses Paper Cards from explicit cards, DB IDs, `(domain, doc_name)` refs, or domain."""
    if cards is not None:
        return [compress_paper_card(c) for c in cards]

    if db is None:
        return []

    collected: List[PaperCard] = []
    seen_ids = set()

    if paper_card_ids:
        rows = db.query(PaperCard).filter(PaperCard.id.in_(list(paper_card_ids))).all()
        for row in rows:
            if row.id not in seen_ids:
                seen_ids.add(row.id)
                collected.append(row)

    if papers:
        for ref in papers:
            dom = str(ref.get("domain") if isinstance(ref, dict) else getattr(ref, "domain", "")).strip().lower()
            doc_name = str(ref.get("doc_name") if isinstance(ref, dict) else getattr(ref, "doc_name", "")).strip()
            if not dom or not doc_name:
                continue
            row = (
                db.query(PaperCard)
                .filter(PaperCard.domain == dom, PaperCard.doc_name == doc_name)
                .first()
            )
            if row is None:
                try:
                    row = ingest_paper(
                        db,
                        dom,
                        doc_name,
                        strict_offline=strict_offline,
                        engine_mode=engine_mode,
                        use_llm=False,
                    )
                except Exception as exc:
                    logger.warning("Skipping paper %s/%s during literature analysis: %s", dom, doc_name, exc)
                    continue
            if row.id not in seen_ids:
                seen_ids.add(row.id)
                collected.append(row)

    if not collected and not paper_card_ids and not papers:
        q = db.query(PaperCard)
        if domain and domain.strip().lower() not in ("all", "auto"):
            q = q.filter(PaperCard.domain == domain.strip().lower())
        collected = q.order_by(PaperCard.updated_at.desc()).limit(max(1, min(limit, 25))).all()

    return [compress_paper_card(c) for c in collected]


def analyze_literature(
    db: Optional[Session] = None,
    *,
    cards: Optional[Sequence[Any]] = None,
    paper_card_ids: Optional[Sequence[UUID]] = None,
    papers: Optional[Sequence[Dict[str, str]]] = None,
    domain: Optional[str] = None,
    research_goal: Optional[str] = None,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
    use_llm: bool = True,
) -> Dict[str, Any]:
    """
    Produces Literature Matrix, Research Gaps, and Studio Blueprint from compressed Paper Cards.
    """
    compressed = resolve_paper_cards(
        db,
        cards=cards,
        paper_card_ids=paper_card_ids,
        papers=papers,
        domain=domain,
        strict_offline=strict_offline,
        engine_mode=engine_mode,
    )

    matrix = _build_literature_matrix(compressed)
    det_gaps = _extract_research_gaps_deterministic(compressed, research_goal=research_goal)
    det_blueprint = _build_blueprint_deterministic(compressed, det_gaps, research_goal=research_goal)

    gaps = det_gaps
    blueprint = det_blueprint
    engine_used = "deterministic_fallback"

    if use_llm and compressed:
        try:
            llm_gaps, llm_bp, eng = _enhance_with_llm(
                compressed,
                research_goal=research_goal,
                strict_offline=strict_offline,
                engine_mode=engine_mode,
            )
            if llm_gaps:
                gaps = llm_gaps
            if llm_bp:
                blueprint = llm_bp
            engine_used = eng
        except Exception as exc:
            logger.warning("LiteratureGap LLM enhancement failed (%s); using deterministic output.", exc)

    synthesis_md = render_synthesis_markdown(
        matrix=matrix,
        gaps=gaps,
        blueprint=blueprint,
        research_goal=research_goal,
    )

    return {
        "paper_count": len(compressed),
        "literature_matrix": matrix,
        "research_gaps": gaps,
        "blueprint": blueprint,
        "synthesis_markdown": synthesis_md,
        "engine_used": engine_used,
    }
