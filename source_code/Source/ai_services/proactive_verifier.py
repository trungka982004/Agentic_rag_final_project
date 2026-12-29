"""
2-Tier Proactive Verifier AI (Spec §3.4 & §4.1) for SciStudio v2.0.

- Tier 1 (<0.5s, zero LLM): Splits modified manuscript prose into verifiable claims,
  matches each claim against indexed `DocumentSpan` rows (with PyMuPDF fallback over
  project reference PDFs), and scores via `FastReranker.verify_claim_against_span()`.
  Returns localized badges:
    * `verified`       (`✓ Đã xác thực`)
    * `needs_citation` (`! Cần nguồn`)
    * `weak_support`   (`⚠ Hỗ trợ yếu`)
    * `contradicted`   (`✕ Mâu thuẫn`)
  along with `{domain, doc_name, page, bbox, snippet, span_id}` for 1-click PDF highlight.

- Tier 2 (Deep LLM): Runs ONLY when `tier="tier2"` (or explicitly requested deep check),
  using `HybridDualEngine` (always Local Qwen when `strict_offline=True` or private draft)
  to refine uncertain/contradicted claims with deep semantic justification.
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple, Union
from uuid import UUID

import pymupdf as fitz
from sqlalchemy.orm import Session

from ai_services.dual_engine import get_dual_engine
from ai_services.reranker import BADGE_LABELS_VI, get_reranker
from backend.models import DocumentSpan, Project, ProjectReference

logger = logging.getLogger(__name__)

MAX_CLAIMS_PER_VERIFY = 25
MAX_DB_SPANS_SCAN = 400
MAX_TIER2_LLM_CLAIMS = 5

# Abbreviations that should not trigger sentence splits
_ABBREV_RE = re.compile(
    r"\b(?:e\.g|i\.e|et al|Fig|Figs|Eq|Eqs|Tab|Sec|Dr|Prof|Mr|Mrs|Ms|vs|cf|approx|No|Vol)\.",
    re.IGNORECASE,
)
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\u00C0-\u024F\u1E00-\u1EFF\"'(\[])")
_CODE_FENCE_RE = re.compile(r"```[\s\S]*?```")
_DISPLAY_MATH_RE = re.compile(r"\$\$[\s\S]*?\$\$|\\begin\{(?:equation|align)\*?\}[\s\S]*?\\end\{(?:equation|align)\*?\}")
_HEADING_RE = re.compile(r"^\s*#{1,6}\s+.*$", re.MULTILINE)
_TABLE_SEP_RE = re.compile(r"^\s*\|?[\s:|-]+\|[\s:|-]*$")


def _coerce_uuid(value: Optional[Union[UUID, str]]) -> Optional[UUID]:
    if value is None:
        return None
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except (ValueError, TypeError):
        return None


def split_claims(text: str, max_claims: int = MAX_CLAIMS_PER_VERIFY) -> List[str]:
    """Split academic prose into clean, verifiable claim sentences (ignoring headings/code/math blocks)."""
    if not text or not text.strip():
        return []

    cleaned = _CODE_FENCE_RE.sub("\n", text)
    cleaned = _DISPLAY_MATH_RE.sub("\n", cleaned)
    cleaned = _HEADING_RE.sub("\n", cleaned)

    claims: List[str] = []
    seen_lower: set = set()

    for raw_para in re.split(r"\n+", cleaned):
        para = raw_para.strip()
        if not para or _TABLE_SEP_RE.match(para):
            continue
        # Strip leading markdown list bullets/numbers
        para = re.sub(r"^\s*(?:[-*+]|\d+[.)])\s+", "", para).strip()
        if not para:
            continue

        # Protect abbreviations from sentence splitting
        masked = _ABBREV_RE.sub(lambda m: m.group(0).replace(".", "§DOT§"), para)
        parts = _SENTENCE_SPLIT_RE.split(masked)

        for part in parts:
            sent = part.replace("§DOT§", ".").strip()
            sent = re.sub(r"\s+", " ", sent)
            # Filter out trivial fragments / labels
            words = [w for w in re.findall(r"[^\W_]+", sent, flags=re.UNICODE) if len(w) > 1]
            if len(sent) < 18 or len(words) < 4:
                continue
            key = sent.lower()
            if key in seen_lower:
                continue
            seen_lower.add(key)
            claims.append(sent)
            if len(claims) >= max_claims:
                return claims

    return claims


def _extract_pdf_fallback_spans(
    pdf_paths: List[Tuple[str, str, str]],
    max_pages_per_pdf: int = 4,
    max_total_spans: int = 80,
) -> List[Dict[str, Any]]:
    """Lightweight PyMuPDF fallback when DocumentSpan rows are not yet populated in DB."""
    spans: List[Dict[str, Any]] = []
    for domain, doc_name, full_path in pdf_paths:
        if len(spans) >= max_total_spans:
            break
        if not full_path or not os.path.exists(full_path):
            continue
        doc = None
        try:
            doc = fitz.open(full_path)
            pages_to_scan = min(len(doc), max_pages_per_pdf)
            for p_idx in range(pages_to_scan):
                page = doc[p_idx]
                pw, ph = float(page.rect.width or 1.0), float(page.rect.height or 1.0)
                blocks = page.get_text("blocks") or []
                for blk in blocks:
                    if len(blk) < 5:
                        continue
                    x0, y0, x1, y1, raw_txt = blk[0], blk[1], blk[2], blk[3], blk[4]
                    txt = re.sub(r"\s+", " ", str(raw_txt or "")).strip()
                    if len(txt) < 25:
                        continue
                    spans.append({
                        "span_id": None,
                        "domain": domain,
                        "doc_name": doc_name,
                        "page": p_idx + 1,
                        "bbox": [
                            round(max(0.0, min(1.0, float(x0) / pw)), 4),
                            round(max(0.0, min(1.0, float(y0) / ph)), 4),
                            round(max(0.0, min(1.0, float(x1) / pw)), 4),
                            round(max(0.0, min(1.0, float(y1) / ph)), 4),
                        ],
                        "text": txt[:600],
                    })
                    if len(spans) >= max_total_spans:
                        break
                if len(spans) >= max_total_spans:
                    break
        except Exception as exc:
            logger.debug("PyMuPDF fallback span read skipped for %s: %s", full_path, exc)
        finally:
            if doc is not None:
                doc.close()
    return spans


def _collect_candidate_spans(
    db: Optional[Session],
    project_uuid: Optional[UUID],
    explicit_domain: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Collect candidate `DocumentSpan` dicts prioritized by project references and domain."""
    target_domain = (explicit_domain or "").strip().lower() or None
    ref_doc_names: List[str] = []
    ref_pdf_paths: List[Tuple[str, str, str]] = []

    if db is not None and project_uuid is not None:
        try:
            project = db.query(Project).filter(Project.id == project_uuid).first()
            if project is not None and not target_domain:
                target_domain = (project.primary_domain or "").strip().lower() or None

            refs = db.query(ProjectReference).filter(ProjectReference.project_id == project_uuid).all()
            for ref in refs:
                raw_path = (ref.pdf_source_path or "").strip()
                if raw_path:
                    norm = raw_path.replace("\\", "/")
                    base = os.path.basename(norm)
                    if base:
                        ref_doc_names.append(base.lower())
                    ref_domain = target_domain or "it"
                    parts = [p for p in norm.split("/") if p]
                    if len(parts) >= 2 and parts[-2].lower() not in ("raw", "data", "."):
                        ref_domain = parts[-2].lower()
                    if os.path.exists(raw_path):
                        ref_pdf_paths.append((ref_domain, base, raw_path))
        except Exception as exc:
            logger.debug("Project metadata lookup skipped during verification: %s", exc)

    rows: List[DocumentSpan] = []
    if db is not None:
        try:
            # 1. Prioritize spans from project references or project domain
            if target_domain:
                rows = (
                    db.query(DocumentSpan)
                    .filter(DocumentSpan.domain == target_domain)
                    .limit(MAX_DB_SPANS_SCAN)
                    .all()
                )
            # 2. Broaden to all indexed spans if domain had none (e.g. interdisciplinary paper)
            if not rows:
                rows = db.query(DocumentSpan).limit(MAX_DB_SPANS_SCAN).all()
        except Exception as exc:
            logger.warning("DocumentSpan query failed: %s", exc)
            rows = []

    candidates: List[Dict[str, Any]] = []
    for s in rows:
        txt = (s.text_content or "").strip()
        if not txt:
            continue
        candidates.append({
            "span_id": s.id,
            "domain": s.domain,
            "doc_name": s.document_name,
            "page": int(s.page_number),
            "bbox": [
                round(float(s.bbox_x0), 4),
                round(float(s.bbox_y0), 4),
                round(float(s.bbox_x1), 4),
                round(float(s.bbox_y1), 4),
            ],
            "text": txt,
            "is_ref": (s.document_name or "").lower() in ref_doc_names,
        })

    # Prioritize project-referenced PDFs first
    if candidates and ref_doc_names:
        candidates.sort(key=lambda item: (0 if item.get("is_ref") else 1))

    # PyMuPDF fallback when DB has no spans yet
    if not candidates:
        if not ref_pdf_paths and target_domain:
            source_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            domain_dir = os.path.join(source_dir, "data", "raw", target_domain)
            if os.path.isdir(domain_dir):
                for fname in sorted(os.listdir(domain_dir)):
                    if fname.lower().endswith(".pdf"):
                        ref_pdf_paths.append((target_domain, fname, os.path.join(domain_dir, fname)))
                        if len(ref_pdf_paths) >= 3:
                            break
        if ref_pdf_paths:
            candidates = _extract_pdf_fallback_spans(ref_pdf_paths)

    return candidates


def _parse_tier2_json(raw_text: str) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return None
    try:
        data = json.loads(cleaned[start : end + 1])
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def _run_tier2_llm_refinement(
    badge: Dict[str, Any],
    candidate_snippets: List[str],
    strict_offline: bool = True,
) -> Dict[str, Any]:
    """Deep LLM verification pass via HybridDualEngine (strictly respecting strict_offline)."""
    engine = get_dual_engine()
    evidence_block = "\n".join(
        f"[{idx + 1}] {snip[:360]}" for idx, snip in enumerate(candidate_snippets[:3])
    ) or "(No indexed source passages available)"

    prompt = (
        "Verify whether the academic manuscript CLAIM below is supported or contradicted by the SOURCE PASSAGES.\n"
        f"CLAIM: {badge['claim_text']}\n\n"
        f"SOURCE PASSAGES:\n{evidence_block}\n\n"
        "Respond ONLY in compact JSON:\n"
        '{"status": "verified|weak_support|needs_citation|contradicted", "score": 0.0-1.0, "reason": "short explanation"}'
    )

    resp = engine.generate(
        prompt=prompt,
        system_prompt="You are a strict scientific fact-checking verifier. Output JSON only.",
        task_type="verify_deep",
        strict_offline=strict_offline,
        is_private=True,
        temperature=0.0,
        max_tokens=220,
        timeout=20.0,
    )
    if not resp.ok:
        return badge

    parsed = _parse_tier2_json(resp.text)
    if not parsed:
        return badge

    valid_statuses = {"verified", "weak_support", "needs_citation", "contradicted"}
    new_status = str(parsed.get("status", "")).strip().lower()
    if new_status not in valid_statuses:
        return badge

    try:
        new_score = float(parsed.get("score", badge["score"]))
        new_score = round(max(0.0, min(1.0, new_score)), 4)
    except (TypeError, ValueError):
        new_score = badge["score"]

    updated = dict(badge)
    updated["status"] = new_status
    updated["label_vi"] = BADGE_LABELS_VI[new_status]
    updated["score"] = new_score
    updated["tier_used"] = "tier2"
    if parsed.get("reason"):
        updated["reason"] = str(parsed["reason"]).strip()[:300]
    return updated


def verify_claims(
    db: Optional[Session],
    project_id: Union[UUID, str],
    section_id: Optional[Union[UUID, str]] = None,
    text: str = "",
    tier: str = "tier1",
    strict_offline: bool = True,
    domain: Optional[str] = None,
) -> Dict[str, Any]:
    """
    2-Tier Proactive Verifier AI (Spec §3.4).

    - Tier 1 (<0.5s, zero LLM): Scores every claim sentence against `DocumentSpan` rows
      (or PyMuPDF reference PDF fallback) using `FastReranker.verify_claim_against_span()`.
    - Tier 2 (Deep LLM): Optionally refines flagged/uncertain claims via `HybridDualEngine`
      when `tier="tier2"`.
    """
    t0 = time.perf_counter()
    project_uuid = _coerce_uuid(project_id)
    section_uuid = _coerce_uuid(section_id)
    normalized_tier = "tier2" if str(tier or "tier1").strip().lower() == "tier2" else "tier1"

    claims = split_claims(text)
    if not claims:
        return {
            "project_id": project_uuid or project_id,
            "section_id": section_uuid,
            "tier": normalized_tier,
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
            "total_claims": 0,
            "verified_count": 0,
            "needs_citation_count": 0,
            "weak_support_count": 0,
            "contradicted_count": 0,
            "badges": [],
        }

    reranker = get_reranker()
    candidates = _collect_candidate_spans(db, project_uuid, explicit_domain=domain)

    badges: List[Dict[str, Any]] = []
    tier2_candidates: List[Tuple[int, List[str]]] = []

    for claim in claims:
        if not candidates:
            badge: Dict[str, Any] = {
                "claim_text": claim,
                "status": "needs_citation",
                "label_vi": BADGE_LABELS_VI["needs_citation"],
                "score": 0.0,
                "tier_used": "tier1",
                "reason": "Chưa có dữ liệu nguồn PDF (document_spans) phù hợp cho dự án.",
                "domain": domain,
                "doc_name": None,
                "page": None,
                "bbox": None,
                "snippet": None,
                "span_id": None,
            }
            badges.append(badge)
            if normalized_tier == "tier2":
                tier2_candidates.append((len(badges) - 1, []))
            continue

        # Pre-shortlist top 12 lexical matches when corpus spans are large so CPU reranker stays fast
        active_candidates = candidates
        if len(candidates) > 12:
            claim_tokens = {w for w in re.findall(r"[^\W_]+", claim.lower()) if len(w) > 2}
            scored_cands = []
            for cand in candidates:
                ctext = cand["text"].lower()
                overlap = sum(1 for tok in claim_tokens if tok in ctext)
                scored_cands.append((overlap, cand))
            scored_cands.sort(key=lambda x: x[0], reverse=True)
            active_candidates = [item[1] for item in scored_cands[:12]]

        span_texts = [c["text"] for c in active_candidates]

        # Fast top-k candidate selection using FastReranker (<50ms)
        ranked = reranker.rerank(claim, span_texts, top_k=3)
        best_eval: Optional[Dict[str, Any]] = None
        best_span: Optional[Dict[str, Any]] = None
        top_snippets: List[str] = []

        for idx, _pair_score in ranked:
            cand = active_candidates[idx]
            top_snippets.append(cand["text"])
            ev = reranker.verify_claim_against_span(claim, cand["text"])

            if best_eval is None:
                best_eval = ev
                best_span = cand
                continue

            # Prefer explicit contradiction on high overlap, or higher verification rank/score
            priority_rank = {"contradicted": 3, "verified": 2, "weak_support": 1, "needs_citation": 0}
            cur_rank = (priority_rank.get(ev["status"], 0), float(ev["score"]))
            best_rank = (priority_rank.get(best_eval["status"], 0), float(best_eval["score"]))
            if cur_rank > best_rank:
                best_eval = ev
                best_span = cand

        assert best_eval is not None and best_span is not None
        status = best_eval["status"]
        score = round(max(0.0, min(1.0, float(best_eval["score"]))), 4)
        attach_source = status in ("verified", "weak_support", "contradicted") or score >= 0.15

        badge = {
            "claim_text": claim,
            "status": status,
            "label_vi": best_eval.get("label_vi") or BADGE_LABELS_VI.get(status, ""),
            "score": score,
            "tier_used": "tier1",
            "reason": best_eval.get("reason") or "",
            "domain": best_span["domain"] if attach_source else None,
            "doc_name": best_span["doc_name"] if attach_source else None,
            "page": best_span["page"] if attach_source else None,
            "bbox": best_span["bbox"] if attach_source else None,
            "snippet": best_span["text"][:280] if attach_source else None,
            "span_id": best_span.get("span_id") if attach_source else None,
        }
        badges.append(badge)

        if normalized_tier == "tier2" and status in ("contradicted", "weak_support", "needs_citation"):
            tier2_candidates.append((len(badges) - 1, top_snippets))

    # Tier 2 Deep LLM refinement (only when explicitly requested, bounded to MAX_TIER2_LLM_CLAIMS)
    if normalized_tier == "tier2" and tier2_candidates:
        for badge_idx, snippets in tier2_candidates[:MAX_TIER2_LLM_CLAIMS]:
            try:
                badges[badge_idx] = _run_tier2_llm_refinement(
                    badges[badge_idx],
                    snippets,
                    strict_offline=strict_offline,
                )
            except Exception as exc:
                logger.warning("Tier-2 LLM claim verification fallback to Tier-1: %s", exc)

    verified_count = sum(1 for b in badges if b["status"] == "verified")
    needs_citation_count = sum(1 for b in badges if b["status"] == "needs_citation")
    weak_support_count = sum(1 for b in badges if b["status"] == "weak_support")
    contradicted_count = sum(1 for b in badges if b["status"] == "contradicted")

    return {
        "project_id": project_uuid or project_id,
        "section_id": section_uuid,
        "tier": normalized_tier,
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
        "total_claims": len(badges),
        "verified_count": verified_count,
        "needs_citation_count": needs_citation_count,
        "weak_support_count": weak_support_count,
        "contradicted_count": contradicted_count,
        "badges": badges,
    }
