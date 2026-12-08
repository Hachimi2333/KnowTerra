"""Schedule lesson preparation with one reserved lane for a learner's request."""

import asyncio
import logging
from dataclasses import dataclass, field
from collections.abc import Awaitable, Callable

from fastapi import HTTPException

logger = logging.getLogger(__name__)
LessonKey = tuple[str, str]


@dataclass
class LessonJob:
    state: str = "queued"
    foreground: bool = False
    error: str | None = None
    error_status: int = 502
    done: asyncio.Event = field(default_factory=asyncio.Event)

    def payload(self):
        return {"state": self.state, "error": self.error}


class LessonQueue:
    def __init__(self, prepare: Callable[[str, str], Awaitable[None]]):
        self.prepare = prepare
        self.jobs: dict[LessonKey, LessonJob] = {}
        self.active: dict[LessonKey, tuple[bool, asyncio.Task]] = {}
        self.closed = False

    def enqueue(self, keys: list[LessonKey]):
        for key in keys:
            self.jobs.setdefault(key, LessonJob())
        self._dispatch()

    def request(self, key: LessonKey, *, retry: bool) -> LessonJob:
        job = self.jobs.get(key)
        if job is None or (retry and job.state == "failed"):
            job = self.jobs[key] = LessonJob()
        if job.state == "queued":
            job.foreground = True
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
        foreground_active = any(foreground for foreground, _ in self.active.values())
        pending = [(key, job) for key, job in self.jobs.items() if job.state == "queued"]
        if not foreground_active:
            next_foreground = next(((key, job) for key, job in reversed(pending) if job.foreground), None)
            if next_foreground:
                self._start(*next_foreground)
        if not any(not foreground for foreground, _ in self.active.values()):
            next_background = next(((key, job) for key, job in pending if not job.foreground), None)
            if next_background:
                self._start(*next_background)

    def _start(self, key: LessonKey, job: LessonJob):
        job.state = "running"
        self.active[key] = (job.foreground, asyncio.create_task(self._run(key, job)))

    async def _run(self, key: LessonKey, job: LessonJob):
        try:
            await self.prepare(*key)
            job.state = "ready"
        except HTTPException as error:
            job.state, job.error, job.error_status = "failed", error.detail, error.status_code
        except Exception:
            logger.exception("Could not prepare lesson %s/%s", *key)
            job.state, job.error = "failed", "微课生成失败，请重试。"
        finally:
            self.active.pop(key, None)
            job.done.set()
            self._dispatch()

    async def close(self):
        self.closed = True
        tasks = [task for _, task in self.active.values()]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
