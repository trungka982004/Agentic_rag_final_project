"""
Smart Ingestion AI Service (Spec §3.1) for SciStudio v2.0.

Handles:
1. Safe PDF path resolution & PyMuPDF (`fitz.open`) validation (case-insensitive `.pdf`/`.PDF`).
2. Idempotent extraction of normalized bounding-box `DocumentSpan` rows for Click-to-Verify.
3. Automatic 8-domain scientific classification with 1-click user domain override.
4. Structured Paper Card JSON (`title`, `authors`, `year`, `objective`, `method`,
   `dataset`, `limitations`, `bibtex`) via `HybridDualEngine` with deterministic
   PyMuPDF section-heading/regex fallback so it works reliably even without Ollama/Gemini.
"""

from __future__ import annotations

import json
import logging
import os
import re
import shutil
import unicodedata
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

import pymupdf as fitz
from sqlalchemy.orm import Session

from ai_services.dual_engine import get_dual_engine
from backend.models import DocumentSpan, PaperCard

logger = logging.getLogger(__name__)

SOURCE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
DEFAULT_RAW_DATA_PATH = os.getenv("RAW_DATA_PATH", os.path.join(SOURCE_ROOT, "data", "raw"))

SUPPORTED_DOMAINS: Tuple[str, ...] = (
    "it",
    "physics",
    "math",
    "electronics",
    "medicine",
    "law",
    "economics",
    "agriculture",
)

_DOMAIN_PATTERN = re.compile(r"^[a-z0-9_-]+$")

_DOMAIN_KEYWORDS: Dict[str, List[str]] = {
    "it": [
        "computer science", "information technology", "software", "algorithm",
        "machine learning", "deep learning", "neural network", "transformer",
        "attention mechanism", "large language model", "llm", "nlp", "rag",
        "retrieval augmented", "computer vision", "database", "distributed system",
        "cybersecurity", "kubernetes", "compiler", "programming", "python",
        "trí tuệ nhân tạo", "học sâu", "học máy", "thuật toán", "cơ sở dữ liệu",
        "công nghệ thông tin", "phần mềm", "mạng máy tính",
    ],
    "physics": [
        "physics", "quantum", "gravity", "gravitational", "relativity", "black hole",
        "cosmology", "thermodynamics", "electromagnetism", "photon", "boson",
        "fermion", "spacetime", "wavefunction", "schrodinger", "superconductor",
        "optics", "particle", "mechanics", "kinetic energy", "nuclear",
        "vật lý", "lượng tử", "hấp dẫn", "tương đối", "nhiệt động lực", "điện từ",
        "quang học", "cơ học",
    ],
    "math": [
        "mathematics", "theorem", "proof", "lemma", "corollary", "algebra",
        "linear algebra", "calculus", "differential equation", "integral",
        "eigenvalue", "topology", "geometry", "manifold", "stochastic",
        "probability", "polynomial", "fourier", "laplace", "riemann", "prime number",
        "toán học", "định lý", "chứng minh", "đại số", "tích phân", "đạo hàm",
        "phương trình", "xác suất", "hình học",
    ],
    "electronics": [
        "electronics", "circuit", "cmos", "transistor", "mosfet", "fpga", "asic",
        "vlsi", "microcontroller", "semiconductor", "pcb", "diode", "capacitor",
        "resistor", "inductor", "voltage", "amplifier", "antenna", "rf",
        "signal processing", "neuromorphic", "sensor", "sram", "dram",
        "điện tử", "mạch điện", "bán dẫn", "vi mạch", "cảm biến", "điện áp",
    ],
    "medicine": [
        "medicine", "medical", "clinical", "patient", "disease", "diagnosis",
        "therapy", "treatment", "pharmacology", "oncology", "cancer", "tumor",
        "cardiology", "neurology", "immunology", "genome", "genomics", "dna",
        "rna", "mrna", "protein", "antibiotic", "vaccine", "pathology",
        "epidemiology", "hospital", "surgery", "biomarker",
        "y học", "lâm sàng", "bệnh nhân", "chẩn đoán", "điều trị", "ung thư",
        "kháng sinh", "vắc xin", "tế bào",
    ],
    "law": [
        "law", "legal", "litigation", "arbitration", "statute", "legislation",
        "jurisdiction", "court", "judge", "verdict", "contract", "tort",
        "constitution", "constitutional", "criminal", "civil law", "patent",
        "copyright", "trademark", "intellectual property", "compliance",
        "regulation", "treaty", "plaintiff", "defendant",
        "pháp luật", "luật", "tòa án", "hợp đồng", "hiến pháp", "sở hữu trí tuệ",
        "tranh tụng", "trọng tài",
    ],
    "economics": [
        "economics", "economic", "economy", "macroeconomics", "microeconomics",
        "inflation", "deflation", "monetary policy", "fiscal policy", "gdp",
        "interest rate", "central bank", "market", "supply and demand", "trade",
        "tariff", "finance", "financial", "investment", "banking", "recession",
        "unemployment", "taxation", "equilibrium", "portfolio", "credit",
        "kinh tế", "lạm phát", "tài chính", "ngân hàng", "lãi suất", "thị trường",
        "tiền tệ", "đầu tư", "thuế",
    ],
    "agriculture": [
        "agriculture", "agricultural", "farming", "crop", "crop yield", "yield",
        "irrigation", "drip irrigation", "soil", "fertilizer", "pesticide",
        "herbicide", "harvest", "livestock", "agronomy", "horticulture",
        "forestry", "aquaculture", "greenhouse", "seed", "drought", "compost",
        "photosynthesis",
        "nông nghiệp", "cây trồng", "năng suất", "tưới tiêu", "đất trồng",
        "phân bón", "thu hoạch", "chăn nuôi",
    ],
}

_DOMAIN_PATTERNS: Dict[str, List[Tuple[re.Pattern[str], int]]] = {
    dom: [
        (re.compile(rf"(?<!\w){re.escape(kw)}(?!\w)", re.IGNORECASE | re.UNICODE), 2 if " " in kw else 1)
        for kw in kws
    ]
    for dom, kws in _DOMAIN_KEYWORDS.items()
}

_YEAR_RE = re.compile(r"\b(19[5-9]\d|20[0-3]\d)\b")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")

_SECTION_HEADERS = {
    "abstract": re.compile(r"^\s*(?:abstract|tóm\s+tắt)\b[:.\-\s]*", re.IGNORECASE | re.MULTILINE),
    "introduction": re.compile(r"^\s*(?:\d+\.?\s*)?(?:introduction|giới\s+thiệu|đặt\s+vấn\s+đề)\b[:.\-\s]*", re.IGNORECASE | re.MULTILINE),
    "method": re.compile(r"^\s*(?:\d+\.?\s*)?(?:method(?:ology|s)?|proposed\s+(?:method|approach|framework|architecture)|approach|architecture|phương\s+pháp)\b[:.\-\s]*", re.IGNORECASE | re.MULTILINE),
    "dataset": re.compile(r"^\s*(?:\d+\.?\s*)?(?:dataset(?:s)?|data\s+collection|experimental\s+setup|experiments?|evaluation|dữ\s+liệu|thực\s+nghiệm)\b[:.\-\s]*", re.IGNORECASE | re.MULTILINE),
    "limitations": re.compile(r"^\s*(?:\d+\.?\s*)?(?:limitations?|threats?\s+to\s+validity|future\s+work|discussion|conclusion(?:s)?|hạn\s+chế|kết\s+luận)\b[:.\-\s]*", re.IGNORECASE | re.MULTILINE),
}

_DATASET_CUE_RE = re.compile(
    r"\b(?:dataset|corpus|benchmark|evaluate[sd]?\s+on|trained\s+on|tested\s+on|"
    r"imagenet|cifar|mnist|squad|glue|mmlu|pubmed|arxiv|ms\s*marco|hotpotqa|"
    r"kitti|coco|wikitext|penn\s+treebank|bộ\s+dữ\s+liệu|tập\s+dữ\s+liệu)\b",
    re.IGNORECASE,
)

_METHOD_CUE_RE = re.compile(
    r"\b(?:we\s+propose|proposes?|proposed|framework|architecture|algorithm|"
    r"model|pipeline|mechanism|approach|method|formulate|transformer|neural|"
    r"chúng\s+tôi\s+đề\s+xuất|phương\s+pháp|mô\s+hình|kiến\s+trúc)\b",
    re.IGNORECASE,
)

_LIMITATION_CUE_RE = re.compile(
    r"\b(?:limitation|limited|however|drawback|challenge|constraint|future\s+work|"
    r"fails?\s+to|struggles?\s+with|costly|computational\s+overhead|bias|small\s+sample|"
    r"generaliz\w*|hạn\s+chế|tuy\s+nhiên|hướng\s+phát\s+triển|nhược\s+điểm)\b",
    re.IGNORECASE,
)


def validate_domain_name(domain: str) -> str:
    """Validates and normalizes a domain identifier."""
    clean = (domain or "").strip().lower()
    if not clean or not _DOMAIN_PATTERN.fullmatch(clean):
        raise ValueError(f"Invalid domain name: '{domain}'")
    return clean


def resolve_safe_pdf_path(
    domain: str,
    doc_name: str,
    raw_data_path: Optional[str] = None,
) -> Tuple[str, str, str]:
    """Resolves a PDF file path under RAW_DATA_PATH with strict path-traversal guards."""
    clean_domain = validate_domain_name(domain)
    raw_name = (doc_name or "").strip()
    if not raw_name or "/" in raw_name or "\\" in raw_name or ".." in raw_name:
        raise ValueError("Invalid document filename")

    safe_name = os.path.basename(raw_name)
    if not safe_name or safe_name in (".", ".."):
        raise ValueError("Invalid document filename")
    if not safe_name.lower().endswith(".pdf"):
        raise ValueError("Only .pdf / .PDF files are supported by Smart Ingestion")

    base_root = os.path.realpath(raw_data_path or DEFAULT_RAW_DATA_PATH)
    domain_dir = os.path.realpath(os.path.join(base_root, clean_domain))
    if not domain_dir.startswith(base_root + os.sep):
        raise ValueError("Invalid domain directory path")

    target_path = os.path.realpath(os.path.join(domain_dir, safe_name))
    if not target_path.startswith(domain_dir + os.sep):
        raise ValueError("Document path escapes domain directory")

    return clean_domain, safe_name, target_path


def validate_pdf_file(pdf_path: str) -> Tuple[bool, str, int]:
    """Validates that a PDF file exists and can be opened cleanly via PyMuPDF."""
    if not pdf_path or not os.path.isfile(pdf_path):
        return False, f"PDF file not found: {pdf_path}", 0
    if not pdf_path.lower().endswith(".pdf"):
        return False, "File does not have a .pdf/.PDF extension", 0
    if os.path.getsize(pdf_path) == 0:
        return False, "PDF file is empty", 0

    try:
        doc = fitz.open(pdf_path)
    except Exception as exc:
        return False, f"PyMuPDF failed to open PDF: {exc}", 0

    try:
        page_count = len(doc)
        if page_count < 1:
            return False, "PDF contains zero pages", 0
        return True, "ok", page_count
    finally:
        doc.close()


def extract_and_persist_spans(
    db: Session,
    pdf_path: str,
    domain: str,
    doc_name: str,
    *,
    force: bool = False,
) -> int:
    """
    Idempotently extracts normalized bounding-box text spans from a PDF into `document_spans`.

    Returns the number of spans stored for `(domain, doc_name)`.
    """
    existing_count = (
        db.query(DocumentSpan)
        .filter(
            DocumentSpan.domain == domain,
            DocumentSpan.document_name == doc_name,
        )
        .count()
    )
    if existing_count > 0 and not force:
        return existing_count

    if force and existing_count > 0:
        db.query(DocumentSpan).filter(
            DocumentSpan.domain == domain,
            DocumentSpan.document_name == doc_name,
        ).delete(synchronize_session=False)
        db.flush()

    doc = fitz.open(pdf_path)
    spans_to_insert: List[Dict[str, Any]] = []
    try:
        for page_idx in range(len(doc)):
            page = doc[page_idx]
            rect = page.rect
            if rect.width <= 0 or rect.height <= 0:
                continue

            blocks = page.get_text("blocks")
            page_spans: List[Dict[str, Any]] = []
            for block_idx, b in enumerate(blocks):
                if len(b) > 6 and b[6] != 0:
                    continue
                text = re.sub(r"\s+", " ", str(b[4] or "")).strip()
                if len(text) < 20:
                    continue
                page_spans.append({
                    "domain": domain,
                    "document_name": doc_name,
                    "page_number": page_idx + 1,
                    "bbox_x0": round(max(0.0, min(1.0, float(b[0]) / rect.width)), 4),
                    "bbox_y0": round(max(0.0, min(1.0, float(b[1]) / rect.height)), 4),
                    "bbox_x1": round(max(0.0, min(1.0, float(b[2]) / rect.width)), 4),
                    "bbox_y1": round(max(0.0, min(1.0, float(b[3]) / rect.height)), 4),
                    "text_content": text[:4000],
                    "chunk_id": f"{domain}::{doc_name}::p{page_idx + 1}::b{b[5] if len(b) > 5 else block_idx}",
                })

            # Fallback for very short synthetic/test PDFs with short text blocks
            if not page_spans:
                full_text = re.sub(r"\s+", " ", page.get_text("text") or "").strip()
                if full_text:
                    page_spans.append({
                        "domain": domain,
                        "document_name": doc_name,
                        "page_number": page_idx + 1,
                        "bbox_x0": 0.05,
                        "bbox_y0": 0.05,
                        "bbox_x1": 0.95,
                        "bbox_y1": 0.95,
                        "text_content": full_text[:4000],
                        "chunk_id": f"{domain}::{doc_name}::p{page_idx + 1}::b0",
                    })

            spans_to_insert.extend(page_spans)
    finally:
        doc.close()

    if spans_to_insert:
        db.bulk_insert_mappings(DocumentSpan, spans_to_insert)
        db.flush()

    return len(spans_to_insert)


def classify_pdf_domain(
    text: str,
    filename: str = "",
    fallback_domain: str = "it",
) -> Tuple[str, float, Dict[str, int]]:
    """Classifies PDF content into 1 of the 8 scientific domains via Unicode word-boundary scoring."""
    combined = f"{filename.replace('_', ' ').replace('-', ' ')}\n{text[:12000]}".lower()
    scores: Dict[str, int] = {}
    for dom, patterns in _DOMAIN_PATTERNS.items():
        score = 0
        for pat, weight in patterns:
            matches = pat.findall(combined)
            if matches:
                # Cap per-keyword contribution so one repeated word does not dominate
                score += weight * min(len(matches), 4)
        if score > 0:
            scores[dom] = score

    if not scores:
        safe_fallback = fallback_domain if fallback_domain in SUPPORTED_DOMAINS else "it"
        return safe_fallback, 0.25, {}

    best_domain, best_score = max(scores.items(), key=lambda kv: kv[1])
    total_score = sum(scores.values())
    confidence = round(min(0.99, max(0.35, best_score / max(total_score, 1))), 3)
    return best_domain, confidence, scores


def _clean_whitespace(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def _truncate(text: str, max_chars: int = 320) -> str:
    cleaned = _clean_whitespace(text)
    if len(cleaned) <= max_chars:
        return cleaned
    return cleaned[: max_chars - 3].rstrip() + "..."


def _extract_section_snippet(full_text: str, header_re: re.Pattern[str], max_chars: int = 900) -> str:
    m = header_re.search(full_text)
    if not m:
        return ""
    start = m.end()
    window = full_text[start : start + max_chars * 2]
    # Stop at the next numbered/titled section heading if found
    next_heading = re.search(
        r"\n\s*(?:\d+\.?\s+[A-Z][A-Za-z\s]{2,40}|(?:References|Bibliography|Acknowledgments|Tài liệu tham khảo))\s*\n",
        window,
    )
    if next_heading and next_heading.start() > 60:
        window = window[: next_heading.start()]
    return _clean_whitespace(window)[:max_chars]


def _pick_cue_sentences(text: str, cue_re: re.Pattern[str], max_sentences: int = 2, max_chars: int = 340) -> str:
    sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(_clean_whitespace(text)) if len(s.strip()) >= 20]
    matched = [s for s in sentences if cue_re.search(s)]
    if not matched:
        return ""
    return _truncate(" ".join(matched[:max_sentences]), max_chars=max_chars)


def _guess_title_and_authors(
    first_page_text: str,
    doc_name: str,
    pdf_meta: Dict[str, Any],
) -> Tuple[str, str]:
    meta_title = _clean_whitespace(str(pdf_meta.get("title") or ""))
    meta_author = _clean_whitespace(str(pdf_meta.get("author") or ""))

    lines = [
        _clean_whitespace(ln)
        for ln in (first_page_text or "").splitlines()
        if _clean_whitespace(ln)
    ]

    # Filter obvious publisher/arxiv headers
    body_lines = [
        ln for ln in lines[:20]
        if not re.match(r"^(?:arXiv:|preprint|proceedings|ieee|acm|journal|doi:|http|page\s+\d+)", ln, re.I)
        and len(ln) >= 6
    ]

    title = meta_title if len(meta_title) >= 8 and not meta_title.lower().endswith(".pdf") else ""
    if not title:
        if body_lines:
            title = body_lines[0]
            if len(title) < 35 and len(body_lines) > 1 and not re.match(r"^(?:abstract|by\b)", body_lines[1], re.I):
                title = f"{title} {body_lines[1]}"
        else:
            stem = re.sub(r"\.pdf$", "", doc_name, flags=re.I)
            title = re.sub(r"[_-]+", " ", stem).strip() or doc_name

    authors = meta_author if len(meta_author) >= 3 else ""
    if not authors and len(body_lines) > 1:
        for ln in body_lines[1:6]:
            if re.match(r"^(?:abstract|1\.?\s+introduction|keywords)", ln, re.I):
                break
            if any(ch in ln for ch in (",", " and ", ";")) or re.search(r"[A-Z][a-z]+\s+[A-Z][a-z]+", ln):
                if len(ln) <= 180:
                    authors = ln
                    break
    if not authors:
        authors = "Unknown Authors"

    return _truncate(title, 300), _truncate(authors, 240)


def _guess_year(first_page_text: str, doc_name: str, pdf_meta: Dict[str, Any]) -> Optional[int]:
    for candidate in (
        str(pdf_meta.get("creationDate") or ""),
        str(pdf_meta.get("modDate") or ""),
        doc_name,
        (first_page_text or "")[:1500],
    ):
        matches = _YEAR_RE.findall(candidate)
        if matches:
            years = [int(y) for y in matches if 1950 <= int(y) <= 2030]
            if years:
                return years[0]
    return None


def _ascii_slug(text: str) -> str:
    norm = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode("ascii")
    return re.sub(r"[^a-zA-Z0-9]+", "", norm).lower()


def build_bibtex(
    *,
    title: str,
    authors: str,
    year: Optional[int],
    domain: str,
    doc_name: str,
) -> str:
    """Generates a clean BibTeX entry suitable for silent Studio citation insertion."""
    first_author = (authors or "unknown").split(",")[0].split(" and ")[0].strip()
    surname = first_author.split()[-1] if first_author else "paper"
    surname_slug = _ascii_slug(surname)[:18] or "paper"
    title_words = [w for w in re.findall(r"[A-Za-z0-9]+", title or "") if len(w) > 3]
    kw_slug = _ascii_slug(title_words[0])[:14] if title_words else _ascii_slug(doc_name)[:14]
    year_str = str(year) if year else str(datetime.now(timezone.utc).year)
    cite_key = f"{surname_slug}{year_str}{kw_slug}"

    safe_title = (title or doc_name).replace("{", "").replace("}", "")
    safe_authors = (authors or "Unknown Authors").replace("{", "").replace("}", "")
    return (
        f"@article{{{cite_key},\n"
        f"  title = {{{safe_title}}},\n"
        f"  author = {{{safe_authors}}},\n"
        f"  year = {{{year_str}}},\n"
        f"  note = {{Domain: {domain}; Source: {doc_name}}}\n"
        f"}}"
    )


def _extract_paper_card_deterministic(
    *,
    domain: str,
    doc_name: str,
    pages_text: List[str],
    pdf_meta: Dict[str, Any],
) -> Dict[str, Any]:
    """Deterministic PyMuPDF heuristic Paper Card extraction (zero LLM dependency)."""
    first_page = pages_text[0] if pages_text else ""
    full_text = "\n\n".join(pages_text)
    tail_text = "\n\n".join(pages_text[-3:]) if len(pages_text) > 3 else full_text

    title, authors = _guess_title_and_authors(first_page, doc_name, pdf_meta)
    year = _guess_year(first_page, doc_name, pdf_meta)

    abstract_txt = _extract_section_snippet(full_text, _SECTION_HEADERS["abstract"], max_chars=700)
    intro_txt = _extract_section_snippet(full_text, _SECTION_HEADERS["introduction"], max_chars=700)
    method_txt = _extract_section_snippet(full_text, _SECTION_HEADERS["method"], max_chars=700)
    dataset_txt = _extract_section_snippet(full_text, _SECTION_HEADERS["dataset"], max_chars=700)
    limit_txt = _extract_section_snippet(tail_text, _SECTION_HEADERS["limitations"], max_chars=700)

    # Objective
    objective = ""
    if abstract_txt:
        abs_sents = [s.strip() for s in _SENTENCE_SPLIT_RE.split(abstract_txt) if len(s.strip()) >= 15]
        objective = _truncate(" ".join(abs_sents[:2]), 320)
    elif intro_txt:
        intro_sents = [s.strip() for s in _SENTENCE_SPLIT_RE.split(intro_txt) if len(s.strip()) >= 15]
        objective = _truncate(" ".join(intro_sents[:2]), 320)
    else:
        objective = _truncate(first_page, 280) or f"Scientific study presented in {doc_name}."

    # Method
    method = _pick_cue_sentences(method_txt or abstract_txt or full_text[:5000], _METHOD_CUE_RE, max_sentences=2, max_chars=320)
    if not method:
        method = _truncate(method_txt or abstract_txt or full_text[:600], 260) or "Analytical and empirical methodology described in manuscript."

    # Dataset
    dataset = _pick_cue_sentences(dataset_txt or full_text[:8000], _DATASET_CUE_RE, max_sentences=2, max_chars=280)
    if not dataset:
        dataset = _truncate(dataset_txt, 240) if dataset_txt else "Not explicitly specified in extracted text."

    # Limitations
    limitations = _pick_cue_sentences(limit_txt or tail_text, _LIMITATION_CUE_RE, max_sentences=2, max_chars=320)
    if not limitations:
        limitations = _truncate(limit_txt, 260) if limit_txt else "Limitations not explicitly itemized; further cross-domain validation needed."

    suggested_domain, domain_confidence, domain_scores = classify_pdf_domain(
        full_text, filename=doc_name, fallback_domain=domain
    )

    bibtex = build_bibtex(
        title=title,
        authors=authors,
        year=year,
        domain=domain,
        doc_name=doc_name,
    )

    return {
        "title": title,
        "authors": authors,
        "year": year,
        "objective": objective,
        "method": method,
        "dataset": dataset,
        "limitations": limitations,
        "bibtex": bibtex,
        "suggested_domain": suggested_domain,
        "domain_confidence": domain_confidence,
        "domain_scores": domain_scores,
        "engine_used": "deterministic_pymupdf",
    }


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

    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(cleaned[start : end + 1])
            return parsed if isinstance(parsed, dict) else None
        except Exception:
            return None
    return None


def _refine_paper_card_with_llm(
    baseline: Dict[str, Any],
    pages_text: List[str],
    *,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
) -> Dict[str, Any]:
    """Optionally refines Paper Card fields using `HybridDualEngine` (Gemini Flash / Qwen Local)."""
    front_excerpt = "\n".join(pages_text[:3])[:3200]
    tail_excerpt = "\n".join(pages_text[-2:])[:1400] if len(pages_text) > 3 else ""

    system_prompt = (
        "You are a scientific paper metadata extractor. Return ONLY a valid JSON object "
        "with keys: title, authors, year, objective, method, dataset, limitations, suggested_domain. "
        "Keep each value concise (1-2 sentences, <=240 chars) and grounded strictly in the provided text. "
        f"suggested_domain must be one of: {', '.join(SUPPORTED_DOMAINS)}."
    )
    prompt = (
        f"Extract a compact Paper Card JSON from this paper excerpt:\n\n"
        f"[FRONT PAGES]\n{front_excerpt}\n\n"
        f"[CONCLUSION / LIMITATIONS EXCERPT]\n{tail_excerpt}\n\n"
        "Respond with JSON only."
    )

    engine = get_dual_engine()
    res = engine.generate(
        prompt,
        system_prompt,
        task_type="paper_card",
        mode=engine_mode,
        strict_offline=strict_offline,
        is_private=bool(strict_offline),
        temperature=0.1,
        max_tokens=700,
        timeout=25.0,
    )
    if not res.ok:
        return baseline

    parsed = _parse_json_object(res.text)
    if not parsed:
        return baseline

    merged = dict(baseline)
    for field in ("title", "authors", "objective", "method", "dataset", "limitations"):
        val = parsed.get(field)
        if isinstance(val, str) and len(val.strip()) >= 4:
            merged[field] = _truncate(val, 340)
        elif isinstance(val, list) and val:
            merged[field] = _truncate(", ".join(str(x).strip() for x in val if str(x).strip()), 340)

    raw_year = parsed.get("year")
    if isinstance(raw_year, int) and 1950 <= raw_year <= 2030:
        merged["year"] = raw_year
    elif isinstance(raw_year, str) and raw_year.strip().isdigit():
        y_val = int(raw_year.strip())
        if 1950 <= y_val <= 2030:
            merged["year"] = y_val

    llm_domain = str(parsed.get("suggested_domain") or "").strip().lower()
    if llm_domain in SUPPORTED_DOMAINS:
        merged["suggested_domain"] = llm_domain

    merged["engine_used"] = res.engine
    return merged


def ingest_paper(
    db: Session,
    domain: str,
    doc_name: str,
    *,
    pdf_path: Optional[str] = None,
    raw_data_path: Optional[str] = None,
    force_refresh: bool = False,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
    auto_classify: bool = False,
    use_llm: bool = True,
    extract_spans: bool = True,
) -> PaperCard:
    """
    Runs Smart Ingestion for a PDF document:
    - Validates PDF readability via PyMuPDF
    - Idempotently extracts `DocumentSpan` rows
    - Auto-classifies across 8 domains
    - Extracts & persists structured `PaperCard` JSON + BibTeX
    """
    clean_domain = validate_domain_name(domain)
    if pdf_path is None:
        clean_domain, safe_name, resolved_path = resolve_safe_pdf_path(
            clean_domain, doc_name, raw_data_path=raw_data_path
        )
    else:
        safe_name = os.path.basename((doc_name or pdf_path).replace("\\", "/")).strip()
        if not safe_name.lower().endswith(".pdf"):
            raise ValueError("Only .pdf / .PDF files are supported")
        resolved_path = os.path.abspath(pdf_path)

    existing = (
        db.query(PaperCard)
        .filter(PaperCard.domain == clean_domain, PaperCard.doc_name == safe_name)
        .first()
    )
    if existing and existing.status == "ready" and not force_refresh:
        if extract_spans and os.path.isfile(resolved_path):
            extract_and_persist_spans(db, resolved_path, clean_domain, safe_name, force=False)
            db.commit()
        return existing

    ok, err_msg, page_count = validate_pdf_file(resolved_path)
    if not ok:
        raise ValueError(err_msg)

    spans_count = 0
    if extract_spans:
        spans_count = extract_and_persist_spans(
            db, resolved_path, clean_domain, safe_name, force=force_refresh
        )

    pages_text: List[str] = []
    pdf_meta: Dict[str, Any] = {}
    doc = fitz.open(resolved_path)
    try:
        pdf_meta = dict(doc.metadata or {})
        # Extract first 6 pages + last 3 pages for fast, memory-safe extraction
        total = len(doc)
        indices = list(range(min(6, total)))
        if total > 6:
            tail_start = max(6, total - 3)
            indices.extend(range(tail_start, total))
        for idx in indices:
            pages_text.append(doc[idx].get_text("text") or "")
    finally:
        doc.close()

    extracted = _extract_paper_card_deterministic(
        domain=clean_domain,
        doc_name=safe_name,
        pages_text=pages_text,
        pdf_meta=pdf_meta,
    )

    if use_llm:
        try:
            extracted = _refine_paper_card_with_llm(
                extracted,
                pages_text,
                strict_offline=strict_offline,
                engine_mode=engine_mode,
            )
        except Exception as exc:
            logger.warning("SmartIngestion LLM refinement skipped (%s); using deterministic card.", exc)

    final_domain = (
        extracted["suggested_domain"]
        if auto_classify and extracted.get("suggested_domain") in SUPPORTED_DOMAINS
        else clean_domain
    )

    bibtex = build_bibtex(
        title=extracted["title"],
        authors=extracted["authors"],
        year=extracted.get("year"),
        domain=final_domain,
        doc_name=safe_name,
    )

    card_json: Dict[str, Any] = {
        "domain": final_domain,
        "doc_name": safe_name,
        "title": extracted["title"],
        "authors": extracted["authors"],
        "year": extracted.get("year"),
        "objective": extracted["objective"],
        "method": extracted["method"],
        "dataset": extracted["dataset"],
        "limitations": extracted["limitations"],
        "bibtex": bibtex,
        "suggested_domain": extracted.get("suggested_domain", final_domain),
        "domain_confidence": extracted.get("domain_confidence", 0.5),
        "page_count": page_count,
        "spans_count": spans_count,
        "engine_used": extracted.get("engine_used", "deterministic_pymupdf"),
    }

    now = datetime.now(timezone.utc)
    card = (
        db.query(PaperCard)
        .filter(PaperCard.domain == final_domain, PaperCard.doc_name == safe_name)
        .first()
    )
    if card is None and existing is not None:
        card = existing

    if card is None:
        card = PaperCard(
            domain=final_domain,
            doc_name=safe_name,
            title=extracted["title"],
            authors=extracted["authors"],
            year=extracted.get("year"),
            objective=extracted["objective"],
            method=extracted["method"],
            dataset=extracted["dataset"],
            limitations=extracted["limitations"],
            bibtex=bibtex,
            card_json=card_json,
            status="ready",
            created_at=now,
            updated_at=now,
        )
        db.add(card)
    else:
        card.domain = final_domain
        card.title = extracted["title"]
        card.authors = extracted["authors"]
        card.year = extracted.get("year")
        card.objective = extracted["objective"]
        card.method = extracted["method"]
        card.dataset = extracted["dataset"]
        card.limitations = extracted["limitations"]
        card.bibtex = bibtex
        card.card_json = card_json
        card.status = "ready"
        card.updated_at = now

    db.commit()
    db.refresh(card)
    return card


def update_paper_card_domain(
    db: Session,
    card_id: UUID,
    new_domain: str,
    *,
    move_file: bool = False,
    raw_data_path: Optional[str] = None,
) -> PaperCard:
    """1-click user domain override for an existing PaperCard (and its DocumentSpans)."""
    target_domain = validate_domain_name(new_domain)
    card = db.query(PaperCard).filter(PaperCard.id == card_id).first()
    if card is None:
        raise LookupError(f"PaperCard {card_id} not found")

    old_domain = card.domain
    if old_domain == target_domain:
        return card

    conflict = (
        db.query(PaperCard)
        .filter(
            PaperCard.domain == target_domain,
            PaperCard.doc_name == card.doc_name,
            PaperCard.id != card.id,
        )
        .first()
    )
    if conflict is not None:
        raise ValueError(
            f"A paper card for '{card.doc_name}' already exists in domain '{target_domain}'"
        )

    if move_file:
        _, safe_name, src_path = resolve_safe_pdf_path(old_domain, card.doc_name, raw_data_path=raw_data_path)
        _, _, dst_path = resolve_safe_pdf_path(target_domain, safe_name, raw_data_path=raw_data_path)
        if os.path.isfile(src_path):
            os.makedirs(os.path.dirname(dst_path), exist_ok=True)
            if os.path.exists(dst_path):
                raise ValueError(f"Destination PDF already exists in domain '{target_domain}'")
            shutil.move(src_path, dst_path)

    # Keep DocumentSpan domain synchronized for Click-to-Verify
    db.query(DocumentSpan).filter(
        DocumentSpan.domain == old_domain,
        DocumentSpan.document_name == card.doc_name,
    ).update({DocumentSpan.domain: target_domain}, synchronize_session=False)

    card.domain = target_domain
    card.bibtex = build_bibtex(
        title=card.title or card.doc_name,
        authors=card.authors or "Unknown Authors",
        year=card.year,
        domain=target_domain,
        doc_name=card.doc_name,
    )
    updated_json = dict(card.card_json or {})
    updated_json["domain"] = target_domain
    updated_json["previous_domain"] = old_domain
    updated_json["user_overridden_domain"] = True
    updated_json["bibtex"] = card.bibtex
    card.card_json = updated_json
    card.updated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(card)
    return card


class SmartIngestionService:
    """Convenience facade around Smart Ingestion functions."""

    @staticmethod
    def ingest(db: Session, domain: str, doc_name: str, **kwargs: Any) -> PaperCard:
        return ingest_paper(db, domain, doc_name, **kwargs)

    @staticmethod
    def override_domain(db: Session, card_id: UUID, new_domain: str, **kwargs: Any) -> PaperCard:
        return update_paper_card_domain(db, card_id, new_domain, **kwargs)
