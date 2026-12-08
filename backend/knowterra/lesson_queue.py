"""Schedule lesson preparation with one reserved lane for a learner's request."""

import asyncio
import logging
from dataclasses import dataclass, field
from collections.abc import Awaitable, Callable
from time import time

from fastapi import HTTPException

from .store import Store

logger = logging.getLogger(__name__)
LessonKey = tuple[str, str]
RETRY_DELAYS = {408: 10, 429: 45, 503: 10, 504: 10}


@dataclass
class LessonJob:
    state: str = "queued"
    foreground: bool = False
    error: str | None = None
    error_status: int = 502
    retries: int = 0
    retry_at: float = 0
    phase: str | None = None
    done: asyncio.Event = field(default_factory=asyncio.Event)

    def payload(self):
        payload = {"state": self.state, "error": self.error}
        if self.state == "queued" and self.retry_at > time():
            payload["retrying"] = True
        if self.state == "running" and self.phase:
            payload["phase"] = self.phase
        return payload


class LessonQueue:
    def __init__(self, prepare: Callable[[str, str], Awaitable[None]], store: Store | None = None):
        self.prepare = prepare
        self.store = store
        self.jobs: dict[LessonKey, LessonJob] = {}
        self.active: dict[LessonKey, tuple[bool, asyncio.Task]] = {}
        self.closed = False
        self.wake: asyncio.TimerHandle | None = None

    def restore(self):
        if self.store:
            for row in self.store.load_lesson_jobs():
                job = LessonJob(
                    state="failed" if row["error"] else "queued",
                    foreground=bool(row["foreground"]),
                    error=row["error"],
                    error_status=row["error_status"],
                    retries=row["retries"],
                    retry_at=row["retry_at"],
                )
                if job.state == "failed":
                    job.done.set()
                self.jobs[row["project_id"], row["node_id"]] = job
        self._dispatch()

    def _save(self, key: LessonKey, job: LessonJob):
        if self.store:
            self.store.save_lesson_job(*key, job.foreground, job.error, job.error_status, job.retries, job.retry_at)

    def enqueue(self, keys: list[LessonKey]):
        for key in keys:
            if key not in self.jobs:
                job = LessonJob()
                self._save(key, job)
                self.jobs[key] = job
        self._dispatch()

    def request(self, key: LessonKey, *, retry: bool, partial: bool = False) -> LessonJob:
        job = self.jobs.get(key)
        if job is None or (retry and (job.state == "failed" or (partial and job.state == "ready"))):
            job = self.jobs[key] = LessonJob()
        if job.state == "queued":
            job.foreground = True
            self._save(key, job)
            # The city the learner opened most recently takes the next foreground slot.
            self.jobs[key] = self.jobs.pop(key)
        self._dispatch()
        return job

    def discard(self, project_id: str):
        for key in list(self.jobs):
            if key[0] == project_id and key not in self.active:
                job = self.jobs.pop(key)
                job.state, job.error, job.error_status = "failed", "找不到这个学习工程。", 404
                job.done.set()

    def _dispatch(self):
        if self.closed:
            return
        if self.wake:
            self.wake.cancel()
            self.wake = None
        now = time()
        queued = [(key, job) for key, job in self.jobs.items() if job.state == "queued"]
        future = min((job.retry_at for _, job in queued if job.retry_at > now), default=None)
        if future is not None:
            self.wake = asyncio.get_running_loop().call_later(future - now, self._dispatch)
        foreground_active = any(foreground for foreground, _ in self.active.values())
        pending = [(key, job) for key, job in queued if job.retry_at <= now]
        if not foreground_active:
            next_foreground = next(((key, job) for key, job in reversed(pending) if job.foreground), None)
            if next_foreground:
                self._start(*next_foreground)
        if not any(not foreground for foreground, _ in self.active.values()):
            next_background = next(((key, job) for key, job in pending if not job.foreground), None)
            if next_background:
                self._start(*next_background)

    def _start(self, key: LessonKey, job: LessonJob):
        job.phase = "sources"
        job.state = "running"
        self.active[key] = (job.foreground, asyncio.create_task(self._run(key, job)))

    async def _run(self, key: LessonKey, job: LessonJob):
        try:
            await self.prepare(*key)
            if self.store:
                self.store.complete_lesson_job(*key)
            job.state = "ready"
        except HTTPException as error:
            if error.status_code in RETRY_DELAYS and not job.retries:
                job.state = "queued"
                job.retries += 1
                job.retry_at = time() + RETRY_DELAYS[error.status_code]
            else:
                job.state, job.error, job.error_status = "failed", error.detail, error.status_code
            self._save(key, job)
        except Exception:
            logger.exception("Could not prepare lesson %s/%s", *key)
            job.state, job.error = "failed", "微课生成失败，请重试。"
            self._save(key, job)
        finally:
            self.active.pop(key, None)
            if job.state != "queued":
                job.done.set()
            self._dispatch()

    async def close(self):
        self.closed = True
        if self.wake:
            self.wake.cancel()
        tasks = [task for _, task in self.active.values()]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
