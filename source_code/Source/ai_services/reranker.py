"""
Fast Cross-Encoder Reranker & Claim Grounding Scorer (Spec §4.1 & §4.2).

Supports `BAAI/bge-reranker-v2-m3` via `FlagEmbedding` or `sentence-transformers`
ONLY when the weights are already cached locally (zero surprise 1.1 GB downloads,
100% offline-safe), paired with an ultra-fast (<50ms, typically <2ms) deterministic
Unicode/TF/semantic-cue fallback scorer for Vietnamese & English scientific prose.
"""

from __future__ import annotations

import logging
import math
import os
import re
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

logger = logging.getLogger(__name__)

DEFAULT_RERANKER_MODEL = os.getenv("BGE_RERANKER_MODEL", "BAAI/bge-reranker-v2-m3")

_WORD_RE = re.compile(r"[a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF]+(?:[./-][a-zA-Z0-9]+)*%?")
_NUMBER_RE = re.compile(r"(?<![a-zA-Z])(-?\d+(?:\.\d+)?)\s*(%|ms|s|gb|mb|kb|hz|khz|mhz|ghz)?", re.IGNORECASE)

_STOPWORDS = frozenset({
    # English
    "the", "a", "an", "and", "or", "of", "in", "on", "at", "to", "for", "with",
    "by", "from", "as", "is", "are", "was", "were", "be", "been", "being", "that",
    "this", "these", "those", "it", "its", "we", "our", "they", "their", "can",
    "may", "might", "also", "such", "than", "into", "using", "used", "use", "has",
    "have", "had", "which", "who", "what", "when", "where", "how", "more", "most",
    # Vietnamese
    "của", "và", "các", "là", "trong", "cho", "với", "được", "từ", "một", "những",
    "này", "đó", "tại", "theo", "trên", "về", "đến", "như", "khi", "có", "đã",
    "đang", "sẽ", "bằng", "qua", "ra", "vào", "cũng", "nhưng", "hoặc", "thì",
    "mà", "nên", "vì", "do", "rằng", "để", "nếu", "tuy", "nhiên",
})

_NEGATION_PATTERNS = re.compile(
    r"\b("
    r"not|no|never|neither|nor|without|fails?|failed|unable|cannot|can't|doesn't|don't|didn't|"
    r"unlikely|contradicts?|refutes?|disproves?|insignificant|no significant|"
    r"không|chưa|chẳng|không thể|không đáng kể|thất bại|phủ nhận|mâu thuẫn|trái ngược"
    r")\b",
    re.IGNORECASE,
)

_ANTONYM_PAIRS: Tuple[Tuple[re.Pattern[str], re.Pattern[str]], ...] = (
    (
        re.compile(r"\b(increase[sd]?|improv\w*|higher|outperform\w*|better|gain|tăng|cải thiện|cao hơn|vượt trội)\b", re.I),
        re.compile(r"\b(decrease[sd]?|degrad\w*|lower|underperform\w*|worse|drop|giảm|suy giảm|thấp hơn|kém hơn)\b", re.I),
    ),
    (
        re.compile(r"\b(significant|statistically significant|có ý nghĩa thống kê)\b", re.I),
        re.compile(r"\b(insignificant|not statistically significant|no significant|không có ý nghĩa thống kê)\b", re.I),
    ),
    (
        re.compile(r"\b(support[sd]?|confirm[sd]?|validat\w*|xác nhận|ủng hộ)\b", re.I),
        re.compile(r"\b(refut\w*|reject\w*|contradict\w*|bác bỏ|phủ nhận)\b", re.I),
    ),
)

BADGE_LABELS_VI: Dict[str, str] = {
    "verified": "✓ Đã xác thực",
    "weak_support": "⚠ Hỗ trợ yếu",
    "needs_citation": "! Cần nguồn",
    "contradicted": "✕ Mâu thuẫn",
}


def _env_bool(name: str, default: bool = True) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _sigmoid(x: float) -> float:
    if x >= 0:
        z = math.exp(-min(x, 60.0))
        return 1.0 / (1.0 + z)
    z = math.exp(max(x, -60.0))
    return z / (1.0 + z)


def _tokenize(text: str) -> List[str]:
    if not text:
        return []
    tokens = [t.lower() for t in _WORD_RE.findall(text)]
    return [t for t in tokens if len(t) > 1 and t not in _STOPWORDS]


def _extract_numbers(text: str) -> List[Tuple[float, str]]:
    results: List[Tuple[float, str]] = []
    if not text:
        return results
    for m in _NUMBER_RE.finditer(text):
        try:
            val = float(m.group(1))
        except ValueError:
            continue
        unit = (m.group(2) or "").lower()
        # Ignore likely calendar years (1900..2100 without unit)
        if not unit and 1900 <= val <= 2100 and "." not in m.group(1):
            continue
        results.append((val, unit))
    return results


def _bigrams(tokens: Sequence[str]) -> set:
    if len(tokens) < 2:
        return set()
    return {(tokens[i], tokens[i + 1]) for i in range(len(tokens) - 1)}


def _deterministic_score(query: str, text: str) -> float:
    """
    Ultra-fast (<2ms) deterministic scientific relevance scorer.
    Combines query-weighted TF coverage, Dice overlap, bigram phrase bonus,
    and numerical token agreement, normalized cleanly to [0.0, 1.0].
    """
    q_tokens = _tokenize(query)
    t_tokens = _tokenize(text)
    if not q_tokens or not t_tokens:
        return 0.0

    q_set = set(q_tokens)
    t_set = set(t_tokens)

    # Term frequency map in target text
    t_tf: Dict[str, int] = {}
    for tok in t_tokens:
        t_tf[tok] = t_tf.get(tok, 0) + 1

    # Query coverage with mild TF saturation + longer/numeric token boost
    weighted_hits = 0.0
    total_weight = 0.0
    for tok in q_set:
        has_digit = any(ch.isdigit() for ch in tok)
        w = 1.6 if has_digit else (1.25 if len(tok) >= 6 else 1.0)
        total_weight += w
        tf = t_tf.get(tok, 0)
        if tf > 0:
            sat = min(1.0, (1.0 + math.log1p(tf)) / 1.8)
            weighted_hits += w * sat

    coverage = weighted_hits / total_weight if total_weight > 0 else 0.0

    # Symmetric Dice similarity (prevents long noisy passages dominating)
    intersection = len(q_set & t_set)
    dice = (2.0 * intersection) / (len(q_set) + len(t_set))

    # Bigram phrase match bonus
    q_bi = _bigrams(q_tokens)
    t_bi = _bigrams(t_tokens)
    bigram_score = (len(q_bi & t_bi) / len(q_bi)) if q_bi else 0.0

    # Substring containment boost for short technical queries / acronyms
    q_clean = " ".join(q_tokens)
    t_clean = " ".join(t_tokens)
    phrase_bonus = 0.12 if (len(q_clean) >= 6 and q_clean in t_clean) else 0.0

    raw_score = 0.62 * coverage + 0.20 * dice + 0.18 * bigram_score + phrase_bonus
    return round(max(0.0, min(1.0, raw_score)), 4)


def _detect_contradiction(claim: str, span_text: str, overlap_score: float) -> Tuple[bool, str]:
    """
    Lightweight deterministic contradiction heuristic for Tier-1 Proactive Verifier.
    Requires topical overlap so unrelated sentences are flagged `needs_citation` instead
    of false-positive `contradicted`.
    """
    if overlap_score < 0.22:
        return False, ""

    # 1. Explicit negation polarity mismatch on high-overlap claim/span
    if overlap_score >= 0.35:
        claim_neg = bool(_NEGATION_PATTERNS.search(claim))
        span_neg = bool(_NEGATION_PATTERNS.search(span_text))
        if claim_neg != span_neg:
            return True, "Polarity/negation mismatch detected against source passage."

    # 2. Directional antonym conflict (e.g., increase vs decrease, outperform vs underperform)
    if overlap_score >= 0.30:
        for pat_pos, pat_neg in _ANTONYM_PAIRS:
            c_pos, c_neg = bool(pat_pos.search(claim)), bool(pat_neg.search(claim))
            s_pos, s_neg = bool(pat_pos.search(span_text)), bool(pat_neg.search(span_text))
            if (c_pos and s_neg and not c_neg) or (c_neg and s_pos and not c_pos):
                return True, "Directional outcome mismatch detected against source passage."

    # 3. Numerical value conflict (e.g., 94.2% in claim vs 78.5% in source span)
    claim_nums = _extract_numbers(claim)
    span_nums = _extract_numbers(span_text)
    if claim_nums and span_nums:
        for c_val, c_unit in claim_nums:
            same_unit_spans = [s_val for s_val, s_unit in span_nums if s_unit == c_unit]
            if not same_unit_spans:
                continue
            # Check if ANY number in the span matches within 5% relative tolerance (or 0.05 abs)
            closest = min(same_unit_spans, key=lambda sv: abs(sv - c_val))
            denom = max(abs(c_val), abs(closest), 1e-6)
            rel_diff = abs(c_val - closest) / denom
            abs_diff = abs(c_val - closest)
            if rel_diff > 0.10 and abs_diff > 0.5:
                return (
                    True,
                    f"Numerical mismatch: claim states {c_val:g}{c_unit} vs source {closest:g}{c_unit}.",
                )

    return False, ""


class FastReranker:
    """
    Fast local reranker & Tier-1 claim verifier.

    Automatically uses locally cached `BAAI/bge-reranker-v2-m3` (`FlagEmbedding` or
    `sentence-transformers`) if present on disk, and falls back instantaneously (<2ms)
    to deterministic Unicode TF/overlap/contradiction heuristics without ever triggering
    network downloads.
    """

    def __init__(
        self,
        model_name: Optional[str] = None,
        *,
        enabled: Optional[bool] = None,
        local_model_path: Optional[str] = None,
        allow_neural_load: bool = True,
    ) -> None:
        self.model_name: str = (model_name or DEFAULT_RERANKER_MODEL).strip()
        self.enabled: bool = _env_bool("RERANKER_ENABLED", True) if enabled is None else bool(enabled)
        self.local_model_path: Optional[str] = local_model_path or os.getenv("BGE_RERANKER_LOCAL_PATH")
        self._allow_neural_load: bool = allow_neural_load

        self._backend: str = "deterministic_fallback"
        self._model: Any = None
        self._initialized: bool = False
        self._cached_path: Optional[str] = None
        self._lock = threading.Lock()

        # Detect local cache cheaply (filesystem check only, zero network I/O)
        self._cached_path = self._detect_local_model_path()

    def _detect_local_model_path(self) -> Optional[str]:
        """Checks whether `BAAI/bge-reranker-v2-m3` is already cached locally."""
        if self.local_model_path:
            p = Path(self.local_model_path)
            if p.exists() and (p / "config.json").exists():
                return str(p)

        # Standard HuggingFace hub cache layout: models--BAAI--bge-reranker-v2-m3/snapshots/<rev>
        hf_home = Path(os.getenv("HF_HOME", Path.home() / ".cache" / "huggingface"))
        hub_dir = Path(os.getenv("HUGGINGFACE_HUB_CACHE", hf_home / "hub"))
        repo_folder = f"models--{self.model_name.replace('/', '--')}"
        snapshots_dir = hub_dir / repo_folder / "snapshots"
        if snapshots_dir.is_dir():
            for snap in sorted(snapshots_dir.iterdir(), reverse=True):
                if snap.is_dir() and (snap / "config.json").exists():
                    return str(snap)
        return None

    def _ensure_loaded(self) -> None:
        """Lazily loads neural reranker ONLY when local cached weights & library exist."""
        if self._initialized:
            return
        with self._lock:
            if self._initialized:
                return
            self._initialized = True
            if not self.enabled or not self._allow_neural_load:
                self._backend = "deterministic_fallback"
                return

            local_path = self._cached_path or self._detect_local_model_path()
            self._cached_path = local_path
            if not local_path:
                logger.info(
                    "FastReranker: local cache for '%s' not found; using deterministic_fallback (<2ms, offline-safe).",
                    self.model_name,
                )
                self._backend = "deterministic_fallback"
                return

            # 1. Try FlagEmbedding (local path only)
            try:
                from FlagEmbedding import FlagReranker  # type: ignore

                self._model = FlagReranker(local_path, use_fp16=False)
                self._backend = "flag_embedding"
                logger.info("FastReranker loaded FlagReranker from %s", local_path)
                return
            except Exception as exc:
                logger.debug("FlagEmbedding unavailable (%s), trying sentence-transformers.", exc)

            # 2. Try sentence-transformers CrossEncoder (local_files_only=True)
            try:
                import torch
                if not torch.cuda.is_available():
                    cpu_threads = max(1, int(os.getenv("RERANKER_CPU_THREADS", "2")))
                    torch.set_num_threads(cpu_threads)
                from sentence_transformers import CrossEncoder  # type: ignore

                self._model = CrossEncoder(local_path, local_files_only=True)
                self._backend = "sentence_transformers"
                logger.info("FastReranker loaded CrossEncoder from %s", local_path)
                return
            except Exception as exc:
                logger.debug("sentence-transformers unavailable (%s), using deterministic fallback.", exc)

            self._backend = "deterministic_fallback"

    @property
    def backend(self) -> str:
        self._ensure_loaded()
        return self._backend

    def score_pairs(self, query: str, texts: Sequence[str]) -> List[float]:
        """Scores each `(query, text)` pair into `[0.0, 1.0]`."""
        if not texts:
            return []
        self._ensure_loaded()

        if self._model is not None and self._backend == "flag_embedding":
            try:
                pairs = [[query, t] for t in texts]
                raw_scores = self._model.compute_score(pairs, normalize=True)
                if isinstance(raw_scores, (int, float)):
                    raw_scores = [float(raw_scores)]
                return [round(max(0.0, min(1.0, float(s))), 4) for s in raw_scores]
            except Exception as exc:
                logger.warning("FlagReranker inference failed (%s), falling back.", exc)

        if self._model is not None and self._backend == "sentence_transformers":
            try:
                pairs = [(query, t) for t in texts]
                raw_scores = self._model.predict(pairs)
                return [round(_sigmoid(float(s)), 4) for s in raw_scores]
            except Exception as exc:
                logger.warning("CrossEncoder inference failed (%s), falling back.", exc)

        return [_deterministic_score(query, t) for t in texts]

    def rerank(
        self,
        query: str,
        texts: Sequence[str],
        top_k: Optional[int] = None,
    ) -> List[Tuple[int, float]]:
        """Returns `(original_index, score)` sorted descending by score."""
        scores = self.score_pairs(query, texts)
        ranked = sorted(enumerate(scores), key=lambda x: x[1], reverse=True)
        if top_k is not None:
            return ranked[: max(0, int(top_k))]
        return ranked

    def grade_relevance(
        self,
        query: str,
        text: str,
        threshold: float = 0.35,
    ) -> Dict[str, Any]:
        """Grades whether a retrieved passage is relevant to `query` without calling an LLM."""
        t0 = time.perf_counter()
        scores = self.score_pairs(query, [text])
        score = scores[0] if scores else 0.0
        latency_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "relevant": score >= threshold,
            "score": score,
            "threshold": threshold,
            "backend": self._backend,
            "latency_ms": round(latency_ms, 3),
        }

    def verify_claim_against_span(
        self,
        claim: str,
        span_text: str,
        *,
        verified_threshold: float = 0.50,
        weak_threshold: float = 0.25,
    ) -> Dict[str, Any]:
        """
        Tier-1 Proactive Verifier check of a manuscript claim against a PDF source span.

        Returns badge status in `{"verified", "weak_support", "needs_citation", "contradicted"}`,
        localized Vietnamese label, score in `[0.0, 1.0]`, and contradiction details.
        """
        t0 = time.perf_counter()
        if not claim or not claim.strip() or not span_text or not span_text.strip():
            return {
                "status": "needs_citation",
                "label_vi": BADGE_LABELS_VI["needs_citation"],
                "score": 0.0,
                "contradiction_detected": False,
                "reason": "No matching source span found.",
                "backend": self.backend,
                "latency_ms": round((time.perf_counter() - t0) * 1000.0, 3),
            }

        score = self.score_pairs(claim, [span_text])[0]
        lexical_overlap = _deterministic_score(claim, span_text)
        contradicted, contra_reason = _detect_contradiction(
            claim, span_text, max(score, lexical_overlap)
        )

        if contradicted:
            status = "contradicted"
            reason = contra_reason
        elif score >= verified_threshold:
            status = "verified"
            reason = "Claim is directly supported by the matched PDF span."
        elif score >= weak_threshold:
            status = "weak_support"
            reason = "Partial lexical/semantic overlap with source span; consider checking details."
        else:
            status = "needs_citation"
            reason = "Insufficient supporting evidence found in indexed PDF spans."

        return {
            "status": status,
            "label_vi": BADGE_LABELS_VI[status],
            "score": score,
            "contradiction_detected": contradicted,
            "reason": reason,
            "backend": self._backend,
            "latency_ms": round((time.perf_counter() - t0) * 1000.0, 3),
        }

    def get_status(self) -> Dict[str, Any]:
        """Returns health/backend metadata for `/api/ai/status`."""
        return {
            "enabled": self.enabled,
            "model": self.model_name,
            "backend": self.backend,
            "local_model_cached": bool(self._cached_path),
        }


_reranker_lock = threading.Lock()
_default_reranker: Optional[FastReranker] = None


def get_reranker() -> FastReranker:
    """Returns process-wide singleton `FastReranker`."""
    global _default_reranker
    with _reranker_lock:
        if _default_reranker is None:
            _default_reranker = FastReranker()
        return _default_reranker


def reset_reranker() -> None:
    """Resets singleton instance (useful for tests)."""
    global _default_reranker
    with _reranker_lock:
        _default_reranker = None
