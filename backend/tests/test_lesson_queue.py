import asyncio
from io import BytesIO
from unittest import IsolatedAsyncioTestCase, TestCase

from fastapi import HTTPException
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject

from backend.knowterra.documents import extract_document
from backend.knowterra.lesson_queue import LessonQueue


class LessonQueueTests(IsolatedAsyncioTestCase):
    async def test_priority_shares_existing_tasks_and_advances_background(self):
        started = asyncio.Queue()
        releases = {node: asyncio.Event() for node in ("a", "b", "c", "d")}

        async def prepare(_project, node):
            await started.put(node)
            await releases[node].wait()

        queue = LessonQueue(prepare)
        self.addAsyncCleanup(queue.close)
        queue.enqueue([("course", item) for item in releases])
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "a")

        priority = queue.request(("course", "c"), retry=False)
        self.assertIs(queue.request(("course", "c"), retry=True), priority)
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "c")
        self.assertEqual(queue.jobs["course", "b"].state, "queued")
        later = queue.request(("course", "d"), retry=False)
        self.assertEqual(later.state, "queued")

        releases["c"].set()
        await asyncio.wait_for(priority.done.wait(), 2)
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "d")
        releases["d"].set()
        await asyncio.wait_for(later.done.wait(), 2)
        self.assertEqual(queue.jobs["course", "b"].state, "queued")
        releases["a"].set()
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "b")
        self.assertEqual(queue.request(("course", "c"), retry=False).state, "ready")

    async def test_failed_job_restarts_only_explicitly(self):
        attempts = 0

        async def prepare(_project, _node):
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise HTTPException(504, "模拟超时")

        queue = LessonQueue(prepare)
        self.addAsyncCleanup(queue.close)
        failed = queue.request(("course", "x"), retry=False)
        await asyncio.wait_for(failed.done.wait(), 2)
        self.assertEqual(failed.payload(), {"state": "failed", "error": "模拟超时"})
        self.assertIs(queue.request(("course", "x"), retry=False), failed)
        retried = queue.request(("course", "x"), retry=True)
        await asyncio.wait_for(retried.done.wait(), 2)
        self.assertEqual(retried.state, "ready")
        self.assertEqual(attempts, 2)

    async def test_background_keeps_advancing_while_foreground_runs(self):
        started = asyncio.Queue()
        releases = {node: asyncio.Event() for node in ("clicked", "first", "second")}

        async def prepare(_project, node):
            await started.put(node)
            await releases[node].wait()

        queue = LessonQueue(prepare)
        self.addAsyncCleanup(queue.close)
        foreground = queue.request(("course", "clicked"), retry=False)
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "clicked")
        queue.enqueue([("course", "first"), ("course", "second")])
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "first")
        releases["first"].set()
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "second")
        self.assertEqual(foreground.state, "running")


class VisualSourceTests(TestCase):
    def test_vector_only_pdf_page_is_indexed_without_the_blank_page(self):
        writer = PdfWriter()
        writer.add_blank_page(300, 300)
        page = writer.add_blank_page(300, 300)
        stream = DecodedStreamObject()
        stream.set_data(b"10 10 m 120 150 l S")
        page[NameObject("/Contents")] = stream
        source = BytesIO()
        writer.write(source)

        _, pages = extract_document("visual.pdf", source.getvalue())
        self.assertEqual([page.number for page in pages], [2])
        self.assertTrue(pages[0].visual_only)
