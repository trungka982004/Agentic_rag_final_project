"""
Priority Async Job Queue (Spec §4.3) for SciStudio AI Services v2.0.

Prevents heavy AI, Smart Ingestion, Workflow Orchestrator, and LaTeX Compile jobs
from blocking FastAPI's event loop while prioritizing interactive Studio/Chat requests
(`Priority.INTERACTIVE = 1`) ahead of background jobs (`Priority.BACKGROUND = 5`).

Supports:
- Native `asyncio.PriorityQueue` + `ThreadPoolExecutor` execution when used inside an
  active asyncio event loop (FastAPI async routes, WebSockets, asyncio tests).
- Automatic fallback to a prioritized daemon thread queue when `submit()` is invoked
  from synchronous endpoints with no running event loop.
"""

from __future__ import annotations

import asyncio
import concurrent.futures
import inspect
import itertools
import logging
import queue
import threading
import uuid
from collections import OrderedDict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import IntEnum
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Priority(IntEnum):
    """Lower integer value = higher scheduling priority."""

    INTERACTIVE = 1
    NORMAL = 3
    BACKGROUND = 5


@dataclass
class JobRecord:
    """Tracks lifecycle state and result of a queued AI/ingestion job."""

    job_id: str
    name: str
    priority: int
    status: str = "queued"  # queued | running | completed | failed | cancelled
    created_at: datetime = field(default_factory=_utc_now)
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    result: Any = None
    error: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self, include_result: bool = False) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "job_id": self.job_id,
            "name": self.name,
            "priority": int(self.priority),
            "status": self.status,
            "created_at": self.created_at,
            "started_at": self.started_at,
            "completed_at": self.completed_at,
            "error": self.error,
            "metadata": dict(self.metadata),
        }
        if include_result:
            payload["result"] = self.result
        return payload


class PriorityJobQueue:
    """
    Two-tier Priority Job Queue (`INTERACTIVE = 1` > `BACKGROUND = 5`).

    Offloads synchronous callables to a `ThreadPoolExecutor` so heavy CPU/GPU/I/O work
    never stalls FastAPI's event loop, while strictly preserving priority ordering.
    """

    def __init__(self, max_workers: int = 1, max_history: int = 200) -> None:
        self.max_workers: int = max(1, int(max_workers))
        self.max_history: int = max(10, int(max_history))

        self._lock = threading.Lock()
        self._seq = itertools.count(1)
        self._jobs: "OrderedDict[str, JobRecord]" = OrderedDict()
        self._total_submitted: int = 0

        # Asyncio queue state (bound lazily per running event loop)
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._async_queue: Optional[asyncio.PriorityQueue] = None
        self._worker_tasks: List[asyncio.Task] = []
        self._futures: Dict[str, asyncio.Future] = {}
        self._executor: concurrent.futures.ThreadPoolExecutor = (
            concurrent.futures.ThreadPoolExecutor(
                max_workers=max(2, self.max_workers * 2),
                thread_name_prefix="scistudio-ai-worker",
            )
        )

        # Fallback thread queue for sync callers with no active event loop
        self._sync_queue: "queue.PriorityQueue[Tuple[int, int, str, Callable[..., Any], tuple, dict, threading.Event]]" = (
            queue.PriorityQueue()
        )
        self._sync_events: Dict[str, threading.Event] = {}
        self._sync_workers_started: bool = False

    def _record_job(self, record: JobRecord) -> None:
        with self._lock:
            self._jobs[record.job_id] = record
            self._total_submitted += 1
            while len(self._jobs) > self.max_history:
                oldest_id, oldest_rec = next(iter(self._jobs.items()))
                if oldest_rec.status in ("queued", "running"):
                    break
                self._jobs.pop(oldest_id, None)
                self._futures.pop(oldest_id, None)
                self._sync_events.pop(oldest_id, None)

    def _ensure_async_workers(self, loop: asyncio.AbstractEventLoop) -> None:
        """Binds `asyncio.PriorityQueue` and worker tasks to the current event loop."""
        if (
            self._loop is not loop
            or self._async_queue is None
            or not self._worker_tasks
            or all(t.done() for t in self._worker_tasks)
        ):
            self._loop = loop
            self._async_queue = asyncio.PriorityQueue()
            self._worker_tasks = [
                loop.create_task(self._async_worker_loop(idx), name=f"ai-queue-worker-{idx}")
                for idx in range(self.max_workers)
            ]

    def _ensure_sync_workers(self) -> None:
        with self._lock:
            if self._sync_workers_started:
                return
            self._sync_workers_started = True
            for idx in range(self.max_workers):
                t = threading.Thread(
                    target=self._sync_worker_loop,
                    name=f"scistudio-sync-worker-{idx}",
                    daemon=True,
                )
                t.start()

    async def start(self) -> None:
        """Explicitly initializes async worker tasks on the current event loop."""
        loop = asyncio.get_running_loop()
        self._ensure_async_workers(loop)

    async def stop(self) -> None:
        """Gracefully cancels async worker tasks."""
        tasks = list(self._worker_tasks)
        self._worker_tasks = []
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)
        self._async_queue = None
        self._loop = None

    async def _async_worker_loop(self, worker_idx: int) -> None:
        assert self._async_queue is not None
        q = self._async_queue
        loop = asyncio.get_running_loop()

        while True:
            priority, _seq, job_id, func, args, kwargs = await q.get()
            record = self._jobs.get(job_id)
            fut = self._futures.get(job_id)
            if record is None or record.status == "cancelled":
                q.task_done()
                continue

            record.status = "running"
            record.started_at = _utc_now()
            try:
                if inspect.iscoroutinefunction(func):
                    result = await func(*args, **kwargs)
                else:
                    result = await loop.run_in_executor(
                        self._executor,
                        lambda: func(*args, **kwargs),
                    )
                    if inspect.isawaitable(result):
                        result = await result

                record.result = result
                record.status = "completed"
                record.completed_at = _utc_now()
                if fut is not None and not fut.done():
                    fut.set_result(result)
            except Exception as exc:
                logger.exception("PriorityJobQueue worker %d failed job %s (%s)", worker_idx, job_id, record.name)
                record.error = str(exc)
                record.status = "failed"
                record.completed_at = _utc_now()
                if fut is not None and not fut.done():
                    fut.set_exception(exc)
            finally:
                q.task_done()

    def _sync_worker_loop(self) -> None:
        while True:
            _priority, _seq, job_id, func, args, kwargs, done_event = self._sync_queue.get()
            record = self._jobs.get(job_id)
            if record is None or record.status == "cancelled":
                done_event.set()
                self._sync_queue.task_done()
                continue

            record.status = "running"
            record.started_at = _utc_now()
            try:
                if inspect.iscoroutinefunction(func):
                    result = asyncio.run(func(*args, **kwargs))
                else:
                    result = func(*args, **kwargs)
                    if inspect.isawaitable(result):
                        result = asyncio.run(result)
                record.result = result
                record.status = "completed"
                record.completed_at = _utc_now()
            except Exception as exc:
                logger.exception("PriorityJobQueue sync worker failed job %s (%s)", job_id, record.name)
                record.error = str(exc)
                record.status = "failed"
                record.completed_at = _utc_now()
            finally:
                done_event.set()
                self._sync_queue.task_done()

    def submit(
        self,
        func: Callable[..., Any],
        *args: Any,
        priority: int = Priority.BACKGROUND,
        name: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        **kwargs: Any,
    ) -> JobRecord:
        """
        Enqueues a sync or async callable with the requested priority.

        Uses `asyncio.PriorityQueue` when called within a running event loop,
        or the background prioritized thread queue when called synchronously.
        """
        job_id = str(uuid.uuid4())
        job_name = name or getattr(func, "__name__", "ai_job")
        prio_val = int(priority)
        record = JobRecord(
            job_id=job_id,
            name=job_name,
            priority=prio_val,
            status="queued",
            metadata=dict(metadata or {}),
        )
        self._record_job(record)
        seq = next(self._seq)

        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = None

        if loop is not None and loop.is_running():
            self._ensure_async_workers(loop)
            assert self._async_queue is not None
            fut = loop.create_future()
            self._futures[job_id] = fut
            self._async_queue.put_nowait((prio_val, seq, job_id, func, args, kwargs))
        else:
            self._ensure_sync_workers()
            done_event = threading.Event()
            self._sync_events[job_id] = done_event
            self._sync_queue.put((prio_val, seq, job_id, func, args, kwargs, done_event))

        return record

    async def wait_for_job(self, job_id: str, timeout: Optional[float] = None) -> JobRecord:
        """Awaits completion of `job_id` without blocking the event loop."""
        record = self._jobs.get(job_id)
        if record is None:
            raise KeyError(f"Unknown job_id: {job_id}")
        if record.status in ("completed", "failed", "cancelled"):
            return record

        fut = self._futures.get(job_id)
        if fut is not None:
            try:
                await asyncio.wait_for(asyncio.shield(fut), timeout=timeout)
            except Exception:
                # Exception is recorded on `record.error`; re-check below
                if record.status not in ("completed", "failed", "cancelled"):
                    raise
            return record

        ev = self._sync_events.get(job_id)
        if ev is not None:
            finished = await asyncio.to_thread(ev.wait, timeout)
            if not finished:
                raise asyncio.TimeoutError(f"Job {job_id} timed out")
        return record

    async def submit_and_wait(
        self,
        func: Callable[..., Any],
        *args: Any,
        priority: int = Priority.INTERACTIVE,
        name: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
        timeout: Optional[float] = None,
        **kwargs: Any,
    ) -> Any:
        """Submits a job and awaits its result (re-raising any job exception)."""
        record = self.submit(
            func,
            *args,
            priority=priority,
            name=name,
            metadata=metadata,
            **kwargs,
        )
        done_record = await self.wait_for_job(record.job_id, timeout=timeout)
        if done_record.status == "failed":
            raise RuntimeError(done_record.error or f"Job {done_record.name} failed")
        return done_record.result

    def get_job_record(self, job_id: str) -> Optional[JobRecord]:
        with self._lock:
            return self._jobs.get(job_id)

    def get_job(self, job_id: str, include_result: bool = False) -> Optional[Dict[str, Any]]:
        record = self.get_job_record(job_id)
        if record is None:
            return None
        return record.to_dict(include_result=include_result)

    def list_jobs(
        self,
        *,
        status: Optional[str] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        with self._lock:
            items = list(self._jobs.values())
        items.reverse()  # newest first
        if status:
            clean = status.strip().lower()
            items = [j for j in items if j.status == clean]
        return [j.to_dict(include_result=False) for j in items[: max(1, int(limit))]]

    def get_stats(self) -> Dict[str, Any]:
        with self._lock:
            items = list(self._jobs.values())
            total = self._total_submitted

        counts = {"queued": 0, "running": 0, "completed": 0, "failed": 0, "cancelled": 0}
        interactive_active = 0
        background_active = 0
        for rec in items:
            if rec.status in counts:
                counts[rec.status] += 1
            if rec.status in ("queued", "running"):
                if rec.priority <= int(Priority.INTERACTIVE):
                    interactive_active += 1
                else:
                    background_active += 1

        return {
            **counts,
            "total_submitted": total,
            "max_workers": self.max_workers,
            "interactive_active": interactive_active,
            "background_active": background_active,
        }


_queue_lock = threading.Lock()
_default_queue: Optional[PriorityJobQueue] = None


def get_job_queue() -> PriorityJobQueue:
    """Returns process-wide singleton `PriorityJobQueue`."""
    global _default_queue
    with _queue_lock:
        if _default_queue is None:
            _default_queue = PriorityJobQueue(max_workers=1)
        return _default_queue


def reset_job_queue() -> None:
    """Resets singleton instance (useful for tests)."""
    global _default_queue
    with _queue_lock:
        _default_queue = None
