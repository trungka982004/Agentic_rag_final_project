"""
Whole-Paper Consistency & 3-Perspective Multi-Reviewer AI (Spec §3.5 & §4.1).

Features:
1. Reads ALL sections of a project simultaneously + linked `DataAnalysisArtifact` records.
2. Deterministic cross-section consistency detector:
   - Cross-section metric & percentage mismatches (e.g. Abstract vs Experiments).
   - DataAnalysisArtifact numerical verification (e.g. manuscript states mean/std/p-value
     that conflicts with verified Python Sandbox stats).
   - Mathematical symbol / hyperparameter assignment mismatches across sections.
3. 3-Perspective Academic Review (*Phương pháp / Methodology*, *Số liệu / Statistics*,
   *Văn phong / Style*) + **Parallel Dual-Review** (`Local Qwen` + `Gemini Pro` via
   `HybridDualEngine.parallel_dual_review` when Hybrid + API key available, else Local Qwen
   + deterministic checks).
4. Actionable `inline_diffs` (`section_id`, `section_title`, `original`, `suggested`,
   `reason`, `perspective`) ready for 1-click Accept + SectionVersion snapshot in Studio.
"""

from __future__ import annotations

import json
import logging
import re
import time
from typing import Any, Dict, List, Optional, Tuple, Union
from uuid import UUID

from sqlalchemy.orm import Session

from ai_services.dual_engine import get_dual_engine
from backend.models import DataAnalysisArtifact, PaperSection, Project, ProjectReference

logger = logging.getLogger(__name__)

# Named quantitative metrics commonly repeated across Abstract / Experiments / Conclusion
_METRIC_PATTERN = re.compile(
    r"\b("
    r"accuracy|precision|recall|f1(?:[\s-]?score)?|auc|roc[\s-]?auc|map|mrr|ndcg|"
    r"bleu|rouge(?:-[12l])?|rmse|mae|mse|r2|perplexity|latency|throughput|speedup|"
    r"sensitivity|specificity|p[\s-]?value|mean|average|std|standard deviation|"
    r"độ chính xác|độ phủ|độ trễ|trung bình"
    r")\b\s*(?:of|is|was|reached|achieved|at|=|:|≈|~|đạt|là)?\s*"
    r"(-?\d+(?:\.\d+)?)\s*(%|ms|s|x)?",
    re.IGNORECASE,
)

# Mathematical symbol assignment pattern, e.g., $N = 1000$, $\alpha = 0.05$, $k = 5$
_SYMBOL_ASSIGN_PATTERN = re.compile(
    r"(?:\\(alpha|beta|gamma|lambda|tau|eta|sigma|theta|epsilon|delta)\b|\$([A-Za-z])(?:\s*=\s*))?"
    r"(?:(?:\\(?:alpha|beta|gamma|lambda|tau|eta|sigma|theta|epsilon|delta))|\b([NKMk])\b)"
    r"\s*=\s*(-?\d+(?:\.\d+)?)"
)

_EXPLICIT_SYMBOL_RE = re.compile(
    r"(\\(?:alpha|beta|gamma|lambda|tau|eta|sigma|theta|epsilon|delta)\b|\$[NKMkd]\$|\b(?:batch size|learning rate|epochs|top-k|k)\b)"
    r"\s*(?:=|:|is|was)?\s*(-?\d+(?:\.\d+)?(?:e-?\d+)?)",
    re.IGNORECASE,
)

_COLLOQUIAL_REPLACEMENTS: Tuple[Tuple[re.Pattern[str], str, str], ...] = (
    (
        re.compile(r"\bwe tested a lot\b", re.IGNORECASE),
        "we conducted extensive empirical evaluations",
        "Replace colloquial phrasing with formal academic English.",
    ),
    (
        re.compile(r"\ba lot of\b", re.IGNORECASE),
        "a substantial number of",
        "Avoid informal quantifiers ('a lot of') in academic prose.",
    ),
    (
        re.compile(r"\bvery good\b", re.IGNORECASE),
        "strong empirical",
        "Use precise scientific qualifiers instead of 'very good'.",
    ),
    (
        re.compile(r"\bbasically\b", re.IGNORECASE),
        "fundamentally",
        "Replace conversational filler ('basically') with formal phrasing.",
    ),
    (
        re.compile(r"\bkind of\b", re.IGNORECASE),
        "partially",
        "Avoid informal hedging ('kind of') in scientific writing.",
    ),
    (
        re.compile(r"\bget better\b", re.IGNORECASE),
        "achieve superior performance",
        "Use formal academic verb construction.",
    ),
)

_METRIC_ALIASES = {
    "f1-score": "f1",
    "f1 score": "f1",
    "roc-auc": "auc",
    "roc auc": "auc",
    "p-value": "p_value",
    "p value": "p_value",
    "standard deviation": "std",
    "average": "mean",
    "độ chính xác": "accuracy",
    "trung bình": "mean",
    "độ trễ": "latency",
}


def _coerce_uuid(value: Optional[Union[UUID, str]]) -> Optional[UUID]:
    if value is None:
        return None
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except (ValueError, TypeError):
        return None


def _normalize_metric_name(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", (raw or "").strip().lower())
    return _METRIC_ALIASES.get(cleaned, cleaned)


def _extract_sentence_around(text: str, start_idx: int, end_idx: int) -> str:
    """Return the single sentence/line containing `[start_idx:end_idx]`."""
    line_start = text.rfind("\n", 0, start_idx) + 1
    line_end = text.find("\n", end_idx)
    if line_end == -1:
        line_end = len(text)
    line = text[line_start:line_end]
    rel_start = start_idx - line_start
    rel_end = end_idx - line_start

    sent_start = 0
    for m in re.finditer(r"[.!?]\s+", line[:rel_start]):
        sent_start = m.end()
    sent_end_m = re.search(r"[.!?](?:\s|$)", line[rel_end:])
    sent_end = (rel_end + sent_end_m.start() + 1) if sent_end_m else len(line)
    return line[sent_start:sent_end].strip()


def _detect_cross_section_mismatches(
    section_docs: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Detect numerical metric and symbol assignment inconsistencies across sections."""
    issues: List[Dict[str, Any]] = []
    diffs: List[Dict[str, Any]] = []

    # 1. Named metric values across sections
    metric_occurrences: Dict[str, List[Dict[str, Any]]] = {}
    for sec in section_docs:
        content = sec["content"]
        for m in _METRIC_PATTERN.finditer(content):
            metric = _normalize_metric_name(m.group(1))
            raw_num = m.group(2)
            unit = (m.group(3) or "").lower()
            try:
                val = float(raw_num)
            except ValueError:
                continue
            metric_occurrences.setdefault(metric, []).append({
                "section_id": sec["id"],
                "section_title": sec["title"],
                "slug": sec["slug"],
                "value": val,
                "display": f"{raw_num}{unit}",
                "unit": unit,
                "sentence": _extract_sentence_around(content, m.start(), m.end()),
                "raw_span": m.group(0),
            })

    # Prioritize Experiments/Results as authoritative reference over Abstract/Conclusion
    def _authority_rank(slug: str, title: str) -> int:
        s = f"{slug} {title}".lower()
        if any(k in s for k in ("experiment", "result", "evaluation", "thực nghiệm", "kết quả")):
            return 0
        if any(k in s for k in ("method", "phương pháp")):
            return 1
        return 2

    for metric, occs in metric_occurrences.items():
        # Group by distinct sections
        by_section: Dict[str, List[Dict[str, Any]]] = {}
        for o in occs:
            by_section.setdefault(o["section_title"], []).append(o)
        if len(by_section) < 2:
            continue

        # Sort occurrences by section authority
        ordered = sorted(occs, key=lambda o: _authority_rank(o["slug"], o["section_title"]))
        anchor = ordered[0]
        reported_pairs: set = set()

        for other in ordered[1:]:
            if other["section_title"] == anchor["section_title"]:
                continue
            if other["unit"] != anchor["unit"] and not (
                # Allow comparing 0.94 vs 94% only if explicitly same scale; skip cross-unit noise
                anchor["unit"] == "" and other["unit"] == ""
            ):
                continue

            diff = abs(anchor["value"] - other["value"])
            denom = max(abs(anchor["value"]), abs(other["value"]), 1e-6)
            rel_diff = diff / denom
            # Flag significant discrepancy (> 0.15 absolute AND > 1.5% relative)
            if diff > 0.15 and rel_diff > 0.015:
                pair_key = tuple(sorted([anchor["section_title"], other["section_title"]])) + (metric,)
                if pair_key in reported_pairs:
                    continue
                reported_pairs.add(pair_key)

                issues.append({
                    "issue_type": "numerical_mismatch",
                    "severity": "high",
                    "description": (
                        f"Lệch số liệu '{metric}': mục '{other['section_title']}' ghi {other['display']} "
                        f"nhưng mục '{anchor['section_title']}' ghi {anchor['display']}."
                    ),
                    "sections_involved": [anchor["section_title"], other["section_title"]],
                    "expected_value": anchor["display"],
                    "found_value": other["display"],
                    "source_artifact": None,
                })

                if other["sentence"] and other["display"] in other["sentence"]:
                    suggested = other["sentence"].replace(other["display"], anchor["display"], 1)
                    if suggested != other["sentence"]:
                        diffs.append({
                            "section_id": other["section_id"],
                            "section_title": other["section_title"],
                            "original": other["sentence"],
                            "suggested": suggested,
                            "reason": (
                                f"Đồng bộ chỉ số {metric} ({other['display']} → {anchor['display']}) "
                                f"theo mục '{anchor['section_title']}'."
                            ),
                            "perspective": "statistics",
                        })

    # 2. Symbol / hyperparameter assignment mismatches across sections
    symbol_occurrences: Dict[str, List[Dict[str, Any]]] = {}
    for sec in section_docs:
        content = sec["content"]
        for m in _EXPLICIT_SYMBOL_RE.finditer(content):
            sym = m.group(1).strip().lower()
            raw_val = m.group(2).strip()
            try:
                val = float(raw_val)
            except ValueError:
                continue
            symbol_occurrences.setdefault(sym, []).append({
                "section_id": sec["id"],
                "section_title": sec["title"],
                "value": val,
                "display": raw_val,
                "sentence": _extract_sentence_around(content, m.start(), m.end()),
            })

    for sym, occs in symbol_occurrences.items():
        distinct_sections = {o["section_title"] for o in occs}
        if len(distinct_sections) < 2:
            continue
        first = occs[0]
        for other in occs[1:]:
            if other["section_title"] == first["section_title"]:
                continue
            if abs(first["value"] - other["value"]) > 1e-9:
                issues.append({
                    "issue_type": "symbol_mismatch",
                    "severity": "warning",
                    "description": (
                        f"Lệch ký hiệu/tham số '{sym}': mục '{first['section_title']}' dùng {first['display']} "
                        f"nhưng mục '{other['section_title']}' dùng {other['display']}."
                    ),
                    "sections_involved": [first["section_title"], other["section_title"]],
                    "expected_value": first["display"],
                    "found_value": other["display"],
                    "source_artifact": None,
                })
                break

    return issues, diffs


def _detect_artifact_mismatches(
    section_docs: List[Dict[str, Any]],
    artifacts: List[DataAnalysisArtifact],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Cross-check manuscript numbers against verified Python Sandbox `DataAnalysisArtifact` stats."""
    issues: List[Dict[str, Any]] = []
    diffs: List[Dict[str, Any]] = []
    if not artifacts:
        return issues, diffs

    for art in artifacts:
        stats = art.stats_json if isinstance(art.stats_json, dict) else {}
        art_name = art.filename or "data_artifact"

        # Collect verified column stats (supports dict or list formats)
        col_stats_map: Dict[str, Dict[str, Any]] = {}
        raw_desc = stats.get("descriptive_stats") or stats.get("columns_stats") or stats.get("summary") or {}
        if isinstance(raw_desc, dict):
            for col_name, cdata in raw_desc.items():
                if isinstance(cdata, dict):
                    col_stats_map[str(col_name).lower()] = cdata
        elif isinstance(raw_desc, list):
            for item in raw_desc:
                if isinstance(item, dict) and item.get("column"):
                    col_stats_map[str(item["column"]).lower()] = item

        # Also support flat numeric_stats or p_values
        p_values_map = stats.get("p_values") if isinstance(stats.get("p_values"), dict) else {}
        tests_list = stats.get("tests") if isinstance(stats.get("tests"), list) else []

        for sec in section_docs:
            content = sec["content"]
            content_lower = content.lower()

            # Check column mean/std mentions against verified sandbox numbers
            for col_name, cdata in col_stats_map.items():
                if len(col_name) < 2 or col_name not in content_lower:
                    continue
                for stat_key in ("mean", "std", "median"):
                    expected = cdata.get(stat_key)
                    if not isinstance(expected, (int, float)):
                        continue
                    pat = re.compile(
                        rf"{re.escape(col_name)}[^.\n]{{0,45}}\b{stat_key}\b\s*(?:of|is|was|=|:)?\s*(-?\d+(?:\.\d+)?)",
                        re.IGNORECASE,
                    )
                    m = pat.search(content)
                    if not m:
                        pat_rev = re.compile(
                            rf"\b{stat_key}\b\s*(?:of\s+)?{re.escape(col_name)}\s*(?:is|was|=|:)?\s*(-?\d+(?:\.\d+)?)",
                            re.IGNORECASE,
                        )
                        m = pat_rev.search(content)
                    if m:
                        found_str = m.group(1)
                        try:
                            found_val = float(found_str)
                        except ValueError:
                            continue
                        denom = max(abs(expected), abs(found_val), 1e-6)
                        if abs(found_val - expected) > 0.05 and abs(found_val - expected) / denom > 0.02:
                            exp_str = f"{expected:.4g}"
                            issues.append({
                                "issue_type": "data_artifact_mismatch",
                                "severity": "high",
                                "description": (
                                    f"Lệch số liệu so với Python Sandbox ({art_name}): "
                                    f"mục '{sec['title']}' ghi {col_name} {stat_key}={found_str}, "
                                    f"nhưng kết quả tính thật là {exp_str}."
                                ),
                                "sections_involved": [sec["title"]],
                                "expected_value": exp_str,
                                "found_value": found_str,
                                "source_artifact": art_name,
                            })
                            sent = _extract_sentence_around(content, m.start(), m.end())
                            if sent and found_str in sent:
                                diffs.append({
                                    "section_id": sec["id"],
                                    "section_title": sec["title"],
                                    "original": sent,
                                    "suggested": sent.replace(found_str, exp_str, 1),
                                    "reason": f"Cập nhật theo số liệu đã xác thực từ {art_name} ({stat_key}={exp_str}).",
                                    "perspective": "statistics",
                                })

            # Check explicit p-value mentions against artifact statistical tests
            verified_pvals: List[float] = []
            for pv in p_values_map.values():
                if isinstance(pv, (int, float)):
                    verified_pvals.append(float(pv))
            for t_item in tests_list:
                if isinstance(t_item, dict) and isinstance(t_item.get("p_value"), (int, float)):
                    verified_pvals.append(float(t_item["p_value"]))

            if verified_pvals:
                for pm in re.finditer(r"\bp[\s-]*(?:value)?\s*=\s*(0?\.\d+)\b", content, re.IGNORECASE):
                    found_p_str = pm.group(1)
                    try:
                        found_p = float(found_p_str)
                    except ValueError:
                        continue
                    closest_p = min(verified_pvals, key=lambda vp: abs(vp - found_p))
                    if abs(found_p - closest_p) > 0.02:
                        exp_p_str = f"{closest_p:.4f}"
                        issues.append({
                            "issue_type": "data_artifact_mismatch",
                            "severity": "high",
                            "description": (
                                f"Lệch p-value so với {art_name}: mục '{sec['title']}' ghi p={found_p_str}, "
                                f"nhưng sandbox tính được p={exp_p_str}."
                            ),
                            "sections_involved": [sec["title"]],
                            "expected_value": exp_p_str,
                            "found_value": found_p_str,
                            "source_artifact": art_name,
                        })
                        sent = _extract_sentence_around(content, pm.start(), pm.end())
                        if sent and found_p_str in sent:
                            diffs.append({
                                "section_id": sec["id"],
                                "section_title": sec["title"],
                                "original": sent,
                                "suggested": sent.replace(found_p_str, exp_p_str, 1),
                                "reason": f"Chỉnh p-value khớp với kết quả kiểm định trong {art_name}.",
                                "perspective": "statistics",
                            })
                        break

    return issues, diffs


def _detect_style_inline_diffs(section_docs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Detect informal academic phrasing and build deterministic inline diffs."""
    diffs: List[Dict[str, Any]] = []
    for sec in section_docs:
        content = sec["content"]
        for pattern, replacement, reason in _COLLOQUIAL_REPLACEMENTS:
            m = pattern.search(content)
            if m:
                sent = _extract_sentence_around(content, m.start(), m.end())
                suggested = pattern.sub(replacement, sent, count=1)
                if sent and suggested != sent:
                    diffs.append({
                        "section_id": sec["id"],
                        "section_title": sec["title"],
                        "original": sent,
                        "suggested": suggested,
                        "reason": reason,
                        "perspective": "style",
                    })
                    if len(diffs) >= 6:
                        return diffs
    return diffs


def _build_deterministic_perspectives(
    section_docs: List[Dict[str, Any]],
    references_count: int,
    artifacts_count: int,
    consistency_issues: List[Dict[str, Any]],
    style_diffs: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Compute baseline 3-perspective academic review scores (0.0 - 10.0)."""
    total_words = sum(len(s["content"].split()) for s in section_docs)
    all_text = "\n".join(s["content"] for s in section_docs)
    has_methodology = any(
        any(k in (s["slug"] + " " + s["title"]).lower() for k in ("method", "approach", "phương pháp"))
        and len(s["content"].split()) >= 20
        for s in section_docs
    )
    has_experiments = any(
        any(k in (s["slug"] + " " + s["title"]).lower() for k in ("experiment", "result", "evaluation", "thực nghiệm"))
        and len(s["content"].split()) >= 20
        for s in section_docs
    )
    has_citations = bool(re.search(r"\\cite\{[^}]+\}|\([A-Z][a-z]+(?: et al\.)?,\s*\d{4}\)", all_text))
    num_high_issues = sum(1 for i in consistency_issues if i.get("severity") == "high")
    num_symbol_issues = sum(1 for i in consistency_issues if i.get("issue_type") == "symbol_mismatch")

    # 1. Methodology
    meth_score = 6.5
    meth_strengths: List[str] = []
    meth_issues: List[str] = []
    if has_methodology:
        meth_score += 1.2
        meth_strengths.append("Có mục Phương pháp (Methodology) rõ ràng.")
    else:
        meth_score -= 1.0
        meth_issues.append("Mục Phương pháp còn ngắn hoặc chưa nêu rõ quy trình/kiến trúc.")
    if has_citations or references_count > 0:
        meth_score += 0.8
        meth_strengths.append("Có liên kết tài liệu tham khảo nền tảng.")
    else:
        meth_issues.append("Cần bổ sung trích dẫn đối chiếu với các nghiên cứu trước.")
    if num_symbol_issues > 0:
        meth_score -= min(1.5, 0.6 * num_symbol_issues)
        meth_issues.append(f"Phát hiện {num_symbol_issues} ký hiệu/tham số chưa nhất quán giữa các mục.")

    # 2. Statistics
    stat_score = 7.2
    stat_strengths: List[str] = []
    stat_issues: List[str] = []
    if has_experiments:
        stat_score += 1.0
        stat_strengths.append("Có trình bày kết quả định lượng thực nghiệm.")
    else:
        stat_score -= 0.8
        stat_issues.append("Thiếu chi tiết thực nghiệm hoặc bảng so sánh định lượng.")
    if artifacts_count > 0:
        stat_score += 0.8
        stat_strengths.append(f"Đã đối chiếu với {artifacts_count} gói số liệu Python Sandbox.")
    if num_high_issues > 0:
        stat_score -= min(3.5, 1.4 * num_high_issues)
        stat_issues.append(f"Phát hiện {num_high_issues} lỗi lệch số liệu quan trọng giữa các mục/sandbox.")

    # 3. Style
    style_score = 7.4
    style_strengths: List[str] = []
    style_issues: List[str] = []
    if total_words >= 200:
        style_score += 0.8
        style_strengths.append(f"Bản thảo có cấu trúc đầy đủ ({len(section_docs)} mục, ~{total_words} từ).")
    else:
        style_score -= 0.6
        style_issues.append("Nội dung bản thảo còn khá ngắn, cần mở rộng lập luận học thuật.")
    if style_diffs:
        style_score -= min(2.0, 0.5 * len(style_diffs))
        style_issues.append(f"Có {len(style_diffs)} cụm từ văn nói cần chuốt lại sang văn phong học thuật.")
    else:
        style_strengths.append("Văn phong học thuật tương đối nhất quán, ít từ ngữ thông tục.")

    def _clamp(v: float) -> float:
        return round(max(1.0, min(10.0, v)), 1)

    return [
        {
            "perspective": "methodology",
            "label_vi": "Phương pháp (Methodology)",
            "score": _clamp(meth_score),
            "summary": "Đánh giá tính chặt chẽ về kiến trúc, giả thuyết, ký hiệu toán học và đối chiếu tổng quan.",
            "strengths": meth_strengths or ["Cấu trúc các mục bám sát chuẩn bài báo khoa học."],
            "issues": meth_issues,
        },
        {
            "perspective": "statistics",
            "label_vi": "Số liệu (Statistics)",
            "score": _clamp(stat_score),
            "summary": "Đánh giá tính nhất quán định lượng giữa Tóm tắt, Thực nghiệm, Kết luận và gói số liệu Sandbox.",
            "strengths": stat_strengths or ["Chưa phát hiện mâu thuẫn số liệu nghiêm trọng."],
            "issues": stat_issues,
        },
        {
            "perspective": "style",
            "label_vi": "Văn phong (Style)",
            "score": _clamp(style_score),
            "summary": "Đánh giá tính trang trọng, rõ ràng, mạch lạc theo chuẩn IEEE/ACM/Springer.",
            "strengths": style_strengths,
            "issues": style_issues,
        },
    ]


def _parse_llm_review_json(raw_text: str) -> Optional[Dict[str, Any]]:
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
        parsed = json.loads(cleaned[start : end + 1])
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        return None


def _merge_llm_reviews(
    base_perspectives: List[Dict[str, Any]],
    base_diffs: List[Dict[str, Any]],
    section_docs: List[Dict[str, Any]],
    llm_outputs: List[str],
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], Optional[str]]:
    """Merge valid structured JSON from Local Qwen and/or Gemini Pro into perspectives and inline_diffs."""
    parsed_list = [p for p in (_parse_llm_review_json(txt) for txt in llm_outputs) if p]
    if not parsed_list:
        return base_perspectives, base_diffs, None

    by_perspective: Dict[str, Dict[str, Any]] = {p["perspective"]: dict(p) for p in base_perspectives}
    title_to_id = {s["title"].lower(): s["id"] for s in section_docs}
    merged_diffs = list(base_diffs)
    seen_originals = {d["original"].strip().lower() for d in merged_diffs}
    llm_summaries: List[str] = []

    for parsed in parsed_list:
        if isinstance(parsed.get("summary"), str) and parsed["summary"].strip():
            llm_summaries.append(parsed["summary"].strip())

        for p_item in parsed.get("perspectives") or []:
            if not isinstance(p_item, dict):
                continue
            key = str(p_item.get("perspective", "")).strip().lower()
            if key not in by_perspective:
                continue
            target = by_perspective[key]
            try:
                llm_score = float(p_item.get("score"))
                if 0.0 <= llm_score <= 10.0:
                    target["score"] = round((float(target["score"]) + llm_score) / 2.0, 1)
            except (TypeError, ValueError):
                pass
            if isinstance(p_item.get("summary"), str) and p_item["summary"].strip():
                target["summary"] = p_item["summary"].strip()
            for s_item in p_item.get("strengths") or []:
                s_txt = str(s_item).strip()
                if s_txt and s_txt not in target["strengths"]:
                    target["strengths"].append(s_txt)
            for i_item in p_item.get("issues") or []:
                i_txt = str(i_item).strip()
                if i_txt and i_txt not in target["issues"]:
                    target["issues"].append(i_txt)

        for d_item in parsed.get("inline_diffs") or []:
            if not isinstance(d_item, dict):
                continue
            orig = str(d_item.get("original") or "").strip()
            sugg = str(d_item.get("suggested") or "").strip()
            if not orig or not sugg or orig == sugg or orig.lower() in seen_originals:
                continue
            seen_originals.add(orig.lower())
            sec_title = str(d_item.get("section_title") or "").strip()
            sec_id = _coerce_uuid(d_item.get("section_id")) or title_to_id.get(sec_title.lower())
            if sec_id is None and section_docs:
                sec_id = section_docs[0]["id"]
                sec_title = sec_title or section_docs[0]["title"]
            merged_diffs.append({
                "section_id": sec_id,
                "section_title": sec_title,
                "original": orig,
                "suggested": sugg,
                "reason": str(d_item.get("reason") or "AI Reviewer suggestion").strip(),
                "perspective": str(d_item.get("perspective") or "style").strip().lower(),
            })

    ordered_perspectives = [
        by_perspective["methodology"],
        by_perspective["statistics"],
        by_perspective["style"],
    ]
    return ordered_perspectives, merged_diffs[:15], (" ".join(llm_summaries)[:500] if llm_summaries else None)


def run_consistency_and_review_audit(
    db: Session,
    project_id: Union[UUID, str],
    user_id: Union[UUID, str],
    strict_offline: bool = False,
    engine_mode: str = "hybrid",
) -> Dict[str, Any]:
    """
    Whole-paper Consistency & 3-Perspective Multi-Reviewer Audit (Spec §3.5, §4.1).

    Reads all project sections + linked `DataAnalysisArtifact` records, flags cross-section
    numerical/symbol/artifact mismatches, runs Parallel Dual-Review (`Qwen` + `Gemini Pro`)
    when Hybrid + API key are available (else Local Qwen + deterministic checks), and returns
    structured `perspectives`, `consistency_issues`, and `inline_diffs`.
    """
    t0 = time.perf_counter()
    project_uuid = _coerce_uuid(project_id)
    user_uuid = _coerce_uuid(user_id)
    effective_mode = "local" if strict_offline else (engine_mode or "hybrid").strip().lower()

    project = db.query(Project).filter(Project.id == project_uuid).first()
    if project is None:
        raise ValueError(f"Project {project_id} not found")

    sections = (
        db.query(PaperSection)
        .filter(PaperSection.project_id == project.id)
        .order_by(PaperSection.order_index)
        .all()
    )
    references = db.query(ProjectReference).filter(ProjectReference.project_id == project.id).all()

    # Load project-linked DataAnalysisArtifacts (fallback to user's latest 3 artifacts)
    artifacts = (
        db.query(DataAnalysisArtifact)
        .filter(DataAnalysisArtifact.project_id == project.id)
        .order_by(DataAnalysisArtifact.created_at.desc())
        .limit(5)
        .all()
    )
    if not artifacts and user_uuid is not None:
        artifacts = (
            db.query(DataAnalysisArtifact)
            .filter(DataAnalysisArtifact.user_id == user_uuid)
            .order_by(DataAnalysisArtifact.created_at.desc())
            .limit(3)
            .all()
        )

    section_docs: List[Dict[str, Any]] = []
    has_abstract_section = False
    for sec in sections:
        if (sec.slug or "").strip().lower() == "abstract":
            has_abstract_section = True
        section_docs.append({
            "id": sec.id,
            "title": sec.title,
            "slug": sec.slug or "",
            "content": sec.content_markdown or "",
        })

    if (project.abstract_text or "").strip() and not has_abstract_section:
        section_docs.insert(0, {
            "id": sections[0].id if sections else None,
            "title": "Abstract",
            "slug": "abstract",
            "content": project.abstract_text.strip(),
        })

    # 1. Deterministic cross-section, artifact, and style checks (always fast & reliable)
    sec_issues, sec_diffs = _detect_cross_section_mismatches(section_docs)
    art_issues, art_diffs = _detect_artifact_mismatches(section_docs, artifacts)
    style_diffs = _detect_style_inline_diffs(section_docs)

    consistency_issues = sec_issues + art_issues
    inline_diffs = sec_diffs + art_diffs + style_diffs
    base_perspectives = _build_deterministic_perspectives(
        section_docs=section_docs,
        references_count=len(references),
        artifacts_count=len(artifacts),
        consistency_issues=consistency_issues,
        style_diffs=style_diffs,
    )

    # 2. Parallel Dual-Review via HybridDualEngine (Qwen Local + Gemini Pro in Hybrid mode)
    manuscript_digest_parts = [f"TITLE: {project.title}"]
    for sec in section_docs[:8]:
        snippet = sec["content"][:550].strip()
        if snippet:
            manuscript_digest_parts.append(f"[{sec['title']}]\n{snippet}")
    if artifacts:
        art_lines = [f"- {a.filename}: {str(a.stats_json)[:220]}" for a in artifacts[:3]]
        manuscript_digest_parts.append("VERIFIED DATA ARTIFACTS:\n" + "\n".join(art_lines))
    if consistency_issues:
        iss_lines = [f"- {i['description']}" for i in consistency_issues[:6]]
        manuscript_digest_parts.append("PRE-DETECTED ISSUES:\n" + "\n".join(iss_lines))

    review_prompt = (
        "Perform a 3-perspective peer review (methodology, statistics, style) of the manuscript below.\n"
        "Respond ONLY in compact JSON with keys:\n"
        '{"summary": "...", "perspectives": ['
        '{"perspective": "methodology", "score": 0-10, "summary": "...", "strengths": [...], "issues": [...]},'
        '{"perspective": "statistics", "score": 0-10, "summary": "...", "strengths": [...], "issues": [...]},'
        '{"perspective": "style", "score": 0-10, "summary": "...", "strengths": [...], "issues": [...]}'
        '], "inline_diffs": [{"section_title": "...", "original": "...", "suggested": "...", "reason": "...", "perspective": "style|statistics|methodology"}]}\n\n'
        + "\n\n".join(manuscript_digest_parts)
    )

    engine = get_dual_engine()
    parallel_used = False
    engines_used: List[str] = []
    llm_outputs: List[str] = []

    try:
        dual_res = engine.parallel_dual_review(
            prompt=review_prompt,
            system_prompt="You are a rigorous IEEE/ACM/Springer academic peer-review committee. Return JSON only.",
            strict_offline=strict_offline,
            mode=effective_mode,
            temperature=0.2,
            max_tokens=1024,
            timeout=20.0,
        )
        parallel_used = bool(dual_res.parallel_used)
        engines_used = list(dual_res.engines_used)
        if dual_res.local_review and dual_res.local_review.ok:
            llm_outputs.append(dual_res.local_review.text)
        if dual_res.cloud_review and dual_res.cloud_review.ok:
            llm_outputs.append(dual_res.cloud_review.text)
    except Exception as exc:
        logger.warning("Parallel Dual-Review fallback to deterministic auditor: %s", exc)

    perspectives, inline_diffs, llm_summary = _merge_llm_reviews(
        base_perspectives=base_perspectives,
        base_diffs=inline_diffs,
        section_docs=section_docs,
        llm_outputs=llm_outputs,
    )

    if not engines_used:
        engines_used = ["deterministic_auditor"]

    overall_score = round(
        sum(float(p["score"]) for p in perspectives) / max(1, len(perspectives)),
        2,
    )

    if llm_summary:
        summary = llm_summary
    else:
        mode_note = (
            "Phản biện song song (Local Qwen + Gemini Pro)"
            if parallel_used
            else ("Kiểm tra cục bộ (Strict Offline)" if strict_offline else "Kiểm tra nhất quán tự động")
        )
        summary = (
            f"{mode_note}: Điểm tổng thể {overall_score}/10 trên {len(section_docs)} mục. "
            f"Phát hiện {len(consistency_issues)} vấn đề nhất quán và {len(inline_diffs)} đề xuất sửa trực tiếp."
        )

    return {
        "project_id": project.id,
        "engine_mode": effective_mode,
        "parallel_dual_review_used": parallel_used,
        "engines_used": engines_used,
        "overall_score": overall_score,
        "perspectives": perspectives,
        "consistency_issues": consistency_issues,
        "inline_diffs": inline_diffs,
        "summary": summary,
        "latency_ms": round((time.perf_counter() - t0) * 1000.0, 2),
    }
