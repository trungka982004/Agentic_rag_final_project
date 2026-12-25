"""
Hybrid Dual-Engine Router (Spec §4.1 & §4.2) for SciStudio AI Services v2.0.

Implements an Adaptive Privacy-Aware Router coordinating:
- Local GPU LLM: Ollama (default `qwen2.5:7b`, `num_ctx=3072`) for confidential drafts,
  Strict Offline Mode, Tier-2 verification, and cloud rate-limit fallback.
- Cloud LLM: Google AI Studio (`gemini-2.5-flash` / `gemini-2.5-pro`) for public PDF
  ingestion, multi-paper synthesis, and Parallel Dual-Review alongside local Qwen.

Safety & Infrastructure Guarantees:
1. `strict_offline=True` ALWAYS routes to Local Qwen with ZERO outbound network calls.
2. Bidirectional Auto-Fallback:
   - Gemini 429 / timeout / missing key / error -> Local Qwen.
   - Local GPU busy or unreachable (for non-private Hybrid/Cloud tasks) -> Gemini Flash.
3. Parallel Dual-Review: concurrently runs Local Qwen + Gemini Pro when Hybrid + API key
   are available, gracefully degrading to Local Qwen when offline or Cloud fails.
4. Hard iteration cap: `MAX_ITERATIONS = 2` (`clamp_iterations`).
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import logging
import os
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

MAX_ITERATIONS: int = 2

_PLACEHOLDER_KEYS = {
    "",
    "your_google_ai_studio_key",
    "your_gemini_api_key",
    "your_gemini_api_key_here",
    "changeme",
    "none",
    "null",
}

_DEEP_TASK_TYPES = frozenset({
    "literature_gap",
    "synthesis",
    "review",
    "consistency",
    "deep",
    "dual_review",
    "orchestrator_synthesis",
})

_FAST_CLOUD_TASK_TYPES = frozenset({
    "ingestion",
    "paper_card",
    "extract",
    "fast",
    "summarize",
})

_VALID_MODES = frozenset({"local", "hybrid", "cloud"})


def clamp_iterations(requested: int, maximum: int = MAX_ITERATIONS) -> int:
    """Enforces the hard Spec §4.2 self-correction / orchestration loop cap (<= 2)."""
    hard_cap = min(max(1, int(maximum)), MAX_ITERATIONS)
    try:
        val = int(requested)
    except (TypeError, ValueError):
        return 1
    return max(1, min(val, hard_cap))


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _clean_api_key(raw: Optional[str]) -> str:
    if not raw or not isinstance(raw, str):
        return ""
    cleaned = raw.strip()
    if cleaned.lower() in _PLACEHOLDER_KEYS:
        return ""
    return cleaned


@dataclass
class EngineResponse:
    """Normalized output from a Dual-Engine generation call."""

    text: str
    engine: str  # "local_qwen" | "gemini_flash" | "gemini_pro" | "none"
    model: str
    latency_ms: float = 0.0
    fallback_used: bool = False
    fallback_reason: Optional[str] = None
    error: Optional[str] = None
    iterations_used: int = 1

    @property
    def ok(self) -> bool:
        return bool(self.text) and self.error is None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "text": self.text,
            "engine": self.engine,
            "model": self.model,
            "latency_ms": round(self.latency_ms, 2),
            "fallback_used": self.fallback_used,
            "fallback_reason": self.fallback_reason,
            "error": self.error,
            "iterations_used": self.iterations_used,
        }


@dataclass
class DualReviewResult:
    """Combined output of Parallel Dual-Review (Local Qwen + Gemini Pro)."""

    local_review: Optional[EngineResponse] = None
    cloud_review: Optional[EngineResponse] = None
    parallel_used: bool = False
    engines_used: List[str] = field(default_factory=list)
    merged_text: str = ""
    latency_ms: float = 0.0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "local_review": self.local_review.to_dict() if self.local_review else None,
            "cloud_review": self.cloud_review.to_dict() if self.cloud_review else None,
            "parallel_used": self.parallel_used,
            "engines_used": list(self.engines_used),
            "merged_text": self.merged_text,
            "latency_ms": round(self.latency_ms, 2),
        }


class HybridDualEngine:
    """Adaptive Privacy-Aware Dual-Engine Router (Local Qwen + Gemini Cloud)."""

    def __init__(
        self,
        *,
        mode: Optional[str] = None,
        strict_offline_mode: Optional[bool] = None,
        ollama_base_url: Optional[str] = None,
        local_model: Optional[str] = None,
        gemini_api_key: Optional[str] = None,
        gemini_fast_model: Optional[str] = None,
        gemini_pro_model: Optional[str] = None,
        num_ctx: Optional[int] = None,
        num_gpu: Optional[int] = None,
        local_busy_threshold: int = 1,
    ) -> None:
        raw_mode = (mode or os.getenv("AI_ENGINE_MODE", "hybrid")).strip().lower()
        self.mode: str = raw_mode if raw_mode in _VALID_MODES else "hybrid"
        self.strict_offline_mode: bool = (
            bool(strict_offline_mode)
            if strict_offline_mode is not None
            else _env_bool("STRICT_OFFLINE_MODE", False)
        )
        self.ollama_base_url: str = (
            ollama_base_url or os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
        ).rstrip("/")
        self.local_model: str = (
            local_model or os.getenv("OLLAMA_LLM_MODEL", "qwen2.5:7b")
        ).strip()
        self.gemini_api_key: str = _clean_api_key(
            gemini_api_key if gemini_api_key is not None else os.getenv("GEMINI_API_KEY")
        )
        self.gemini_fast_model: str = (
            gemini_fast_model or os.getenv("GEMINI_FAST_MODEL", "gemini-3.5-flash-lite")
        ).strip()
        self.gemini_pro_model: str = (
            gemini_pro_model or os.getenv("GEMINI_PRO_MODEL", "gemini-3.5-flash")
        ).strip()
        self.num_ctx: int = int(num_ctx or os.getenv("CONTEXT_WINDOW", "3072"))

        raw_num_gpu = num_gpu if num_gpu is not None else os.getenv("OLLAMA_NUM_GPU")
        self.num_gpu: Optional[int] = int(raw_num_gpu) if raw_num_gpu not in (None, "") else None

        self.max_iterations: int = MAX_ITERATIONS
        self._local_busy_threshold: int = max(1, int(local_busy_threshold))
        self._local_lock = threading.Lock()
        self._local_inflight: int = 0
        self._last_cloud_error: Optional[str] = None

    @property
    def is_cloud_configured(self) -> bool:
        """True if a non-placeholder Gemini API key is configured."""
        return bool(self.gemini_api_key)

    def is_local_busy(self) -> bool:
        """True when Local GPU already has active inference in flight."""
        with self._local_lock:
            return self._local_inflight >= self._local_busy_threshold

    def _resolve_mode(self, mode: Optional[str]) -> str:
        if mode is None:
            return self.mode
        clean = mode.strip().lower()
        return clean if clean in _VALID_MODES else self.mode

    def _resolve_strict_offline(self, strict_offline: Optional[bool]) -> bool:
        if strict_offline is not None:
            return bool(strict_offline)
        return self.strict_offline_mode or _env_bool("STRICT_OFFLINE_MODE", False)

    def select_engine(
        self,
        *,
        task_type: str = "general",
        mode: Optional[str] = None,
        strict_offline: Optional[bool] = None,
        is_private: bool = False,
        local_busy: Optional[bool] = None,
    ) -> str:
        """Selects target engine: `'local'`, `'gemini_flash'`, or `'gemini_pro'`."""
        offline = self._resolve_strict_offline(strict_offline)
        if offline or is_private:
            return "local"

        active_mode = self._resolve_mode(mode)
        if active_mode == "local" or not self.is_cloud_configured:
            return "local"

        task = (task_type or "general").strip().lower()
        busy = self.is_local_busy() if local_busy is None else bool(local_busy)

        if active_mode == "cloud":
            return "gemini_pro" if task in _DEEP_TASK_TYPES else "gemini_flash"

        # Hybrid mode routing per Spec §4.1
        if task in _DEEP_TASK_TYPES:
            return "gemini_pro"
        if task in _FAST_CLOUD_TASK_TYPES:
            return "gemini_flash"
        if busy:
            return "gemini_flash"
        return "local"

    def _call_local_qwen(
        self,
        prompt: str,
        system_prompt: str = "",
        *,
        temperature: float = 0.2,
        max_tokens: int = 1024,
        timeout: float = 45.0,
    ) -> str:
        """Invokes local Ollama chat API with bounded context and clean timeout."""
        messages: List[Dict[str, str]] = []
        if system_prompt and system_prompt.strip():
            messages.append({"role": "system", "content": system_prompt.strip()})
        messages.append({"role": "user", "content": prompt})

        options: Dict[str, Any] = {
            "temperature": float(temperature),
            "num_ctx": self.num_ctx,
            "num_predict": int(max_tokens),
        }
        if self.num_gpu is not None:
            options["num_gpu"] = self.num_gpu

        payload = {
            "model": self.local_model,
            "messages": messages,
            "stream": False,
            "options": options,
            "keep_alive": "5m",
        }

        with self._local_lock:
            self._local_inflight += 1
        try:
            with httpx.Client(timeout=timeout) as client:
                resp = client.post(f"{self.ollama_base_url}/api/chat", json=payload)
                resp.raise_for_status()
                data = resp.json()
            content = (data.get("message") or {}).get("content", "")
            if not content and isinstance(data.get("response"), str):
                content = data["response"]
            return str(content).strip()
        finally:
            with self._local_lock:
                self._local_inflight = max(0, self._local_inflight - 1)

    def _call_gemini(
        self,
        prompt: str,
        system_prompt: str = "",
        *,
        model: Optional[str] = None,
        temperature: float = 0.2,
        max_tokens: int = 2048,
        timeout: float = 45.0,
    ) -> str:
        """Invokes Google Gemini via google-genai, langchain-google-genai, or REST API."""
        if not self.is_cloud_configured:
            raise RuntimeError("GEMINI_API_KEY is not configured")

        target_model = (model or self.gemini_fast_model).strip()

        # 1. Try official `google-genai` SDK if installed
        try:
            from google import genai  # type: ignore
            from google.genai import types as genai_types  # type: ignore

            client = genai.Client(api_key=self.gemini_api_key)
            config_kwargs: Dict[str, Any] = {
                "temperature": float(temperature),
                "max_output_tokens": int(max_tokens),
            }
            if system_prompt and system_prompt.strip():
                config_kwargs["system_instruction"] = system_prompt.strip()
            response = client.models.generate_content(
                model=target_model,
                contents=prompt,
                config=genai_types.GenerateContentConfig(**config_kwargs),
            )
            text = getattr(response, "text", None) or ""
            if text.strip():
                return text.strip()
        except ImportError:
            pass

        # 2. Try `langchain-google-genai` if installed
        try:
            from langchain_google_genai import ChatGoogleGenerativeAI  # type: ignore
            from langchain_core.messages import HumanMessage, SystemMessage

            llm = ChatGoogleGenerativeAI(
                model=target_model,
                google_api_key=self.gemini_api_key,
                temperature=float(temperature),
                max_output_tokens=int(max_tokens),
                timeout=timeout,
                max_retries=0,
            )
            msgs: List[Any] = []
            if system_prompt and system_prompt.strip():
                msgs.append(SystemMessage(content=system_prompt.strip()))
            msgs.append(HumanMessage(content=prompt))
            result = llm.invoke(msgs)
            content = getattr(result, "content", "")
            if isinstance(content, list):
                content = "".join(
                    part.get("text", "") if isinstance(part, dict) else str(part)
                    for part in content
                )
            if str(content).strip():
                return str(content).strip()
        except ImportError:
            pass

        # 3. Built-in Gemini REST API fallback via httpx (zero extra dependencies)
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{target_model}:generateContent"
        )
        body: Dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": float(temperature),
                "maxOutputTokens": int(max_tokens),
            },
        }
        if system_prompt and system_prompt.strip():
            body["systemInstruction"] = {
                "parts": [{"text": system_prompt.strip()}]
            }

        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                url,
                params={"key": self.gemini_api_key},
                json=body,
            )
            if resp.status_code == 429:
                raise RuntimeError("Gemini API 429 Rate Limit exceeded")
            resp.raise_for_status()
            data = resp.json()

        candidates = data.get("candidates") or []
        if not candidates:
            raise RuntimeError("Gemini API returned no candidates")
        parts = ((candidates[0].get("content") or {}).get("parts")) or []
        text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict))
        return text.strip()

    def generate(
        self,
        prompt: str,
        system_prompt: str = "",
        *,
        task_type: str = "general",
        mode: Optional[str] = None,
        strict_offline: Optional[bool] = None,
        is_private: bool = False,
        temperature: float = 0.2,
        max_tokens: int = 1024,
        timeout: float = 45.0,
        max_iterations: int = 1,
    ) -> EngineResponse:
        """
        Generates a response using Adaptive Privacy-Aware routing + Bidirectional Auto-Fallback.

        Never performs outbound network calls when `strict_offline=True` or `is_private=True`.
        """
        t0 = time.perf_counter()
        offline = self._resolve_strict_offline(strict_offline)
        active_mode = self._resolve_mode(mode)
        capped_iters = clamp_iterations(max_iterations)

        selected = self.select_engine(
            task_type=task_type,
            mode=active_mode,
            strict_offline=offline,
            is_private=is_private,
        )

        # Primary: Cloud Gemini (Flash or Pro) -> Auto-fallback to Local Qwen
        if selected in ("gemini_flash", "gemini_pro") and not offline and not is_private:
            target_model = (
                self.gemini_pro_model if selected == "gemini_pro" else self.gemini_fast_model
            )
            try:
                text = self._call_gemini(
                    prompt,
                    system_prompt,
                    model=target_model,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=timeout,
                )
                self._last_cloud_error = None
                return EngineResponse(
                    text=text,
                    engine=selected,
                    model=target_model,
                    latency_ms=(time.perf_counter() - t0) * 1000.0,
                    fallback_used=False,
                    iterations_used=capped_iters,
                )
            except Exception as cloud_exc:
                reason = f"{selected} unavailable ({cloud_exc})"
                self._last_cloud_error = str(cloud_exc)
                logger.warning("DualEngine Cloud->Local fallback triggered: %s", reason)
                try:
                    text = self._call_local_qwen(
                        prompt,
                        system_prompt,
                        temperature=temperature,
                        max_tokens=max_tokens,
                        timeout=timeout,
                    )
                    return EngineResponse(
                        text=text,
                        engine="local_qwen",
                        model=self.local_model,
                        latency_ms=(time.perf_counter() - t0) * 1000.0,
                        fallback_used=True,
                        fallback_reason=reason,
                        iterations_used=capped_iters,
                    )
                except Exception as local_exc:
                    return EngineResponse(
                        text="",
                        engine="none",
                        model=self.local_model,
                        latency_ms=(time.perf_counter() - t0) * 1000.0,
                        fallback_used=True,
                        fallback_reason=reason,
                        error=f"Both cloud ({cloud_exc}) and local ({local_exc}) engines failed",
                        iterations_used=capped_iters,
                    )

        # Primary: Local Qwen -> Optional fallback to Gemini Flash (ONLY if non-private & not offline)
        try:
            text = self._call_local_qwen(
                prompt,
                system_prompt,
                temperature=temperature,
                max_tokens=max_tokens,
                timeout=timeout,
            )
            return EngineResponse(
                text=text,
                engine="local_qwen",
                model=self.local_model,
                latency_ms=(time.perf_counter() - t0) * 1000.0,
                fallback_used=False,
                iterations_used=capped_iters,
            )
        except Exception as local_exc:
            can_cloud_fallback = (
                not offline
                and not is_private
                and active_mode in ("hybrid", "cloud")
                and self.is_cloud_configured
            )
            if can_cloud_fallback:
                reason = f"local_qwen unavailable ({local_exc})"
                logger.warning("DualEngine Local->Cloud fallback triggered: %s", reason)
                try:
                    text = self._call_gemini(
                        prompt,
                        system_prompt,
                        model=self.gemini_fast_model,
                        temperature=temperature,
                        max_tokens=max_tokens,
                        timeout=timeout,
                    )
                    return EngineResponse(
                        text=text,
                        engine="gemini_flash",
                        model=self.gemini_fast_model,
                        latency_ms=(time.perf_counter() - t0) * 1000.0,
                        fallback_used=True,
                        fallback_reason=reason,
                        iterations_used=capped_iters,
                    )
                except Exception as cloud_exc:
                    return EngineResponse(
                        text="",
                        engine="none",
                        model=self.local_model,
                        latency_ms=(time.perf_counter() - t0) * 1000.0,
                        fallback_used=True,
                        fallback_reason=reason,
                        error=f"Local ({local_exc}) and Cloud fallback ({cloud_exc}) both failed",
                        iterations_used=capped_iters,
                    )

            return EngineResponse(
                text="",
                engine="none",
                model=self.local_model,
                latency_ms=(time.perf_counter() - t0) * 1000.0,
                fallback_used=False,
                error=str(local_exc),
                iterations_used=capped_iters,
            )

    async def agenerate(
        self,
        prompt: str,
        system_prompt: str = "",
        **kwargs: Any,
    ) -> EngineResponse:
        """Async non-blocking wrapper around `generate`."""
        return await asyncio.to_thread(self.generate, prompt, system_prompt, **kwargs)

    def parallel_dual_review(
        self,
        prompt: str,
        system_prompt: str = "",
        *,
        strict_offline: Optional[bool] = None,
        mode: Optional[str] = None,
        temperature: float = 0.2,
        max_tokens: int = 1536,
        timeout: float = 60.0,
    ) -> DualReviewResult:
        """
        Runs Local Qwen + Gemini Pro in parallel for comprehensive academic peer review.

        - When `strict_offline=True`, `mode="local"`, or no Gemini API key is configured:
          executes ONLY Local Qwen (zero outbound network calls).
        - Otherwise executes both concurrently and merges their reviews cleanly,
          gracefully falling back if one engine errors or times out.
        """
        t0 = time.perf_counter()
        offline = self._resolve_strict_offline(strict_offline)
        active_mode = self._resolve_mode(mode)
        run_cloud = (not offline) and (active_mode != "local") and self.is_cloud_configured

        def _run_local() -> EngineResponse:
            lt0 = time.perf_counter()
            try:
                text = self._call_local_qwen(
                    prompt,
                    system_prompt,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=timeout,
                )
                return EngineResponse(
                    text=text,
                    engine="local_qwen",
                    model=self.local_model,
                    latency_ms=(time.perf_counter() - lt0) * 1000.0,
                )
            except Exception as exc:
                return EngineResponse(
                    text="",
                    engine="local_qwen",
                    model=self.local_model,
                    latency_ms=(time.perf_counter() - lt0) * 1000.0,
                    error=str(exc),
                )

        def _run_cloud() -> EngineResponse:
            ct0 = time.perf_counter()
            try:
                text = self._call_gemini(
                    prompt,
                    system_prompt,
                    model=self.gemini_pro_model,
                    temperature=temperature,
                    max_tokens=max_tokens,
                    timeout=timeout,
                )
                return EngineResponse(
                    text=text,
                    engine="gemini_pro",
                    model=self.gemini_pro_model,
                    latency_ms=(time.perf_counter() - ct0) * 1000.0,
                )
            except Exception as exc:
                self._last_cloud_error = str(exc)
                return EngineResponse(
                    text="",
                    engine="gemini_pro",
                    model=self.gemini_pro_model,
                    latency_ms=(time.perf_counter() - ct0) * 1000.0,
                    error=str(exc),
                )

        if not run_cloud:
            local_res = _run_local()
            engines = ["local_qwen"] if local_res.ok else []
            return DualReviewResult(
                local_review=local_res,
                cloud_review=None,
                parallel_used=False,
                engines_used=engines,
                merged_text=local_res.text,
                latency_ms=(time.perf_counter() - t0) * 1000.0,
            )

        with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
            f_local = pool.submit(_run_local)
            f_cloud = pool.submit(_run_cloud)
            local_res = f_local.result()
            cloud_res = f_cloud.result()

        engines_used: List[str] = []
        sections: List[str] = []
        if local_res.ok:
            engines_used.append("local_qwen")
            sections.append(f"### Local Corpus Review ({self.local_model})\n{local_res.text}")
        if cloud_res.ok:
            engines_used.append("gemini_pro")
            sections.append(f"### Deep Structural & Methodology Review ({self.gemini_pro_model})\n{cloud_res.text}")

        parallel_used = local_res.ok and cloud_res.ok
        merged_text = "\n\n".join(sections) if sections else ""
        if len(sections) == 1:
            merged_text = local_res.text if local_res.ok else cloud_res.text

        return DualReviewResult(
            local_review=local_res,
            cloud_review=cloud_res,
            parallel_used=parallel_used,
            engines_used=engines_used,
            merged_text=merged_text,
            latency_ms=(time.perf_counter() - t0) * 1000.0,
        )

    async def aparallel_dual_review(
        self,
        prompt: str,
        system_prompt: str = "",
        **kwargs: Any,
    ) -> DualReviewResult:
        """Async non-blocking wrapper around `parallel_dual_review`."""
        return await asyncio.to_thread(self.parallel_dual_review, prompt, system_prompt, **kwargs)

    def check_local_health(self, timeout: float = 1.5) -> bool:
        """Fast non-hanging liveness check against local Ollama server."""
        try:
            with httpx.Client(timeout=timeout) as client:
                resp = client.get(f"{self.ollama_base_url}/api/tags")
                return resp.status_code == 200
        except Exception:
            return False

    def get_status(self, check_live: bool = False) -> Dict[str, Any]:
        """Returns structured Dual-Engine health & configuration status."""
        offline = self._resolve_strict_offline(None)
        local_ok = self.check_local_health() if check_live else False
        cloud_configured = self.is_cloud_configured
        cloud_available = cloud_configured and (not offline) and (self.mode != "local")
        return {
            "mode": self.mode,
            "strict_offline_mode": offline,
            "local_available": local_ok,
            "local_model": self.local_model,
            "ollama_base_url": self.ollama_base_url,
            "local_busy": self.is_local_busy(),
            "cloud_configured": cloud_configured,
            "cloud_available": cloud_available,
            "gemini_fast_model": self.gemini_fast_model,
            "gemini_pro_model": self.gemini_pro_model,
            "max_iterations": self.max_iterations,
            "last_cloud_error": self._last_cloud_error,
        }


_engine_lock = threading.Lock()
_default_engine: Optional[HybridDualEngine] = None


def get_dual_engine() -> HybridDualEngine:
    """Returns process-wide singleton `HybridDualEngine`."""
    global _default_engine
    with _engine_lock:
        if _default_engine is None:
            _default_engine = HybridDualEngine()
        return _default_engine


def reset_dual_engine() -> None:
    """Resets singleton instance (useful for tests or runtime config reloads)."""
    global _default_engine
    with _engine_lock:
        _default_engine = None
