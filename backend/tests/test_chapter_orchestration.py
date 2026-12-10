import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from time import monotonic, sleep
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.knowterra import lesson_generation as generation
from backend.knowterra.chapter_orchestrator import chapter_glossary, chapter_nodes, detect_duplicate_definitions
from backend.knowterra.lesson_queue import LessonJob, LessonQueue
from backend.knowterra.main import create_app
from backend.knowterra.model import ModelError, Settings
from backend.knowterra.schema import Lesson, LessonPage, Node, ProjectDefinition, SourcePage, SourceRef
from backend.knowterra.store import MaterialRecord, Store


REF = SourceRef(material_id="slides", page=1)
DEFINITION = "叶结点是左右都没有子结点的结点。"


def page(index, kind, text=DEFINITION):
    return LessonPage(id=f"{kind}-{index}", title="核对定义", kind=kind, introduction="观察课件中标出的关系。",
                      sources=[REF], blocks=[{"type": "text", "title": "叶结点", "text": text}])


def lesson(text=DEFINITION, *, status="ready"):
    return Lesson(status=status, goal="用课件定义判断叶结点。",
                  pages=[page(1, "hook", "记下已知条件。"), page(2, "formal", text),
                         page(3, "close", "核对结论成立的条件。")])


def node(identifier, *, title="叶结点", level="leaf", parent_id=None, content=None):
    return Node(id=identifier, title=title, summary="核对课件上的结点条件。", level=level,
                parent_id=parent_id, source_refs=[REF], lesson=content)


def project(nodes, edges=()):
    return ProjectDefinition.model_validate({
        "title": "示范课程", "description": "复习路径。",
        "regions": [{"id": "region", "title": "学习区", "summary": "从定义到示例。", "nodes": nodes}],
        "edges": [{"source": left, "target": right, "label": "先修"} for left, right in edges],
    })


class ChapterPlanningTests(TestCase):
    def test_topology_is_stable_and_has_cycle_or_no_edge_fallback(self):
        nodes = [node("c"), node("b"), node("a"), node("independent")]
        for edges, order in (
            ([("a", "b"), ("b", "c")], ["a", "b", "c", "independent"]),
            ([], ["c", "b", "a", "independent"]),
            ([("b", "c"), ("c", "b")], ["c", "b", "a", "independent"]),
        ):
            with self.subTest(edges=edges):
                self.assertEqual([item.id for item in chapter_nodes(project(nodes, edges), "region")], order)

    def test_chapter_target_selects_descendants_without_other_region_members(self):
        data = project([node("chapter", level="chapter"), node("section", level="section", parent_id="chapter"),
                        node("unrelated")]).model_dump()
        data["regions"].append({"id": "other", "title": "另一组", "summary": "补充节点。",
                                "nodes": [node("leaf", parent_id="section").model_dump()]})
        definition = ProjectDefinition.model_validate(data)
        self.assertEqual([item.id for item in chapter_nodes(definition, "chapter")], ["section", "leaf"])
        self.assertEqual([item.id for item in chapter_nodes(definition, "other")], ["leaf"])

    def test_distinct_definitions_are_not_reported_and_partial_lesson_is_not_in_glossary(self):
        nodes = [node("first", content=lesson()), node("second", title="队列", content=lesson(
            "队列是一种先进入的数据先移出的结构。")), node("partial", content=lesson(status="partial"))]
        self.assertEqual(detect_duplicate_definitions(nodes), [])
        glossary = chapter_glossary(nodes)
        self.assertEqual([entry["node_id"] for entry in glossary], ["first", "second"])
        self.assertEqual(glossary[0]["defined_terms"], ["叶结点"])
        self.assertEqual(glossary[1]["defined_terms"], ["队列"])

    def test_audit_reports_repeated_prose_and_normalized_formula_fingerprints(self):
        first = lesson()
        second = lesson("叶结点是左右都没有子结点的结点！")
        formula = {"type": "formula", "title": "左孩子下标", "latex": "2 i = j",
                   "text": "这个关系给出左孩子的编号。"}
        for item, latex in ((first, "2 i = j"), (second, "2i=j")):
            candidate = item.pages[1].model_dump()
            candidate["blocks"].append({**formula, "latex": latex})
            item.pages[1] = LessonPage.model_validate(candidate)
        conflicts = detect_duplicate_definitions([node("earlier", content=first), node("later", content=second)])
        self.assertEqual([item["term"] for item in conflicts], ["叶结点", "左孩子下标"])
        for conflict in conflicts:
            self.assertEqual((conflict["first_node_id"], conflict["duplicate_node_id"]), ("earlier", "later"))
            self.assertEqual(conflict["overlap_score"], 1.0)
            self.assertIn("引用前节", conflict["suggestion"])


class ChapterQueueTests(IsolatedAsyncioTestCase):
    async def test_chapter_order_survives_foreground_promotion_and_clears_preview(self):
        started = asyncio.Queue()
        release = asyncio.Event()
        calls = []

        async def prepare(_project, key):
            calls.append(key)
            job = queue.jobs["course", key]
            job.preview({"id": key}, 1, 4)
            await started.put(key)
            if key == "first":
                await release.wait()
                raise HTTPException(422, "首节失败")

        queue = LessonQueue(prepare)
        self.addAsyncCleanup(queue.close)
        queue.enqueue_chapter([("course", "first"), ("course", "second")], "chapter")
        self.assertEqual(await asyncio.wait_for(started.get(), 2), "first")
        first = queue.jobs["course", "first"]
        self.assertEqual(first.payload()["preview_pages"], [{"id": "first"}])
        second = queue.request(("course", "second"), retry=False)
        self.assertEqual(second.state, "queued")
        release.set()
        await asyncio.wait_for(second.done.wait(), 2)
        self.assertEqual(calls, ["first", "second"])
        self.assertEqual(first.payload(), {"state": "failed", "error": "首节失败"})
        self.assertEqual(first.preview_pages, [])
        self.assertEqual(second.ready_pages, 0)
        self.assertEqual(second.payload(), {"state": "ready", "error": None})

    def test_preview_payload_keeps_old_queued_shape(self):
        job = LessonJob()
        job.preview({"id": "ignored"}, 1, 5)
        self.assertEqual(job.payload(), {"state": "queued", "error": None})


class ChapterGenerationTests(TestCase):
    def test_scripted_lesson_publishes_first_validated_page_before_next_model_request(self):
        position = node("topic")
        settings = Settings(url="http://mock.invalid/v1", model="mock", scripted_lessons=True)
        material = MaterialRecord("slides", "树.pdf", "pdf", [SourcePage(number=1, text=DEFINITION)])
        kinds = ("hook", "formal", "demo", "close")
        script = {"claim": "定位叶结点。", "prereq": [], "exit_hook": "用新输入验证。",
                  "beats": [{"action": kind, "purpose": kind, "source_refs": [REF.model_dump()],
                             "fact_ids": [] if kind in {"hook", "close"} else ["rule"]} for kind in kinds]}
        glossary = chapter_glossary([node("earlier", content=lesson())])
        preview = []
        written = []

        def model(_settings, messages):
            prompt = messages[0]["content"]
            payload = json.loads(messages[1]["content"])
            if prompt == generation.EXTRACTION:
                return json.dumps({"facts": [{"id": "rule", "kind": "concept", "detail": DEFINITION,
                                             "source": REF.model_dump(), "text_lines": [1]}]})
            kind = payload["本拍目标"]
            self.assertEqual(len(preview), len(written))
            written.append(kind)
            if kind == "formal":
                self.assertIn("本章前节已定义以下概念", prompt)
                self.assertEqual(payload["chapter_glossary"], glossary)
            else:
                self.assertNotIn("chapter_glossary", payload)
            return json.dumps({"title": kind, "introduction": "先观察并记录具体条件。", "claim": "核对具体条件。",
                               "fact_ids": [item["id"] for item in payload["本拍核对事实"]],
                               "blocks": [{"type": "text", "title": "叶结点", "text": DEFINITION}]})

        with (patch.object(generation, "complete", side_effect=model),
              patch("backend.knowterra.lesson_script.complete", return_value=json.dumps(script))):
            result = generation.generate_lesson(
                settings, "course", position, [material], {}, separate_practice=True,
                chapter_context={"chapter_glossary": glossary},
                on_page_ready=lambda validated, finished, total: preview.append((validated.id, finished, total)),
            )
        self.assertEqual(result.status.value, "ready")
        self.assertEqual(preview, [(f"{kind}-{i}", i, 4) for i, kind in enumerate(kinds, 1)])


class ChapterAPITests(TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Store(Path(temp.name) / "db.sqlite3")
        self.store.initialize()
        self.settings = Settings(url="http://mock.invalid/v1", model="mock", scripted_lessons=True,
                                 database=self.store.path)
        self.material = MaterialRecord("slides", "树.pdf", "pdf", [SourcePage(number=1, text=DEFINITION)])

    def wait_for(self, lookup, matches):
        deadline = monotonic() + 3
        while monotonic() < deadline:
            value = lookup()
            if matches(value):
                return value
            sleep(.01)
        self.fail(f"状态未收敛：{value}")

    def test_post_get_preview_and_resume_failed_and_partial_nodes(self):
        nodes = [node("chapter", title="基础", level="chapter"),
                 node("later", parent_id="chapter"), node("first", parent_id="chapter", content=lesson()),
                 node("retry", parent_id="chapter", content=lesson(status="partial"))]
        pid = self.store.create_project(project(nodes, [("first", "retry"), ("retry", "later")]), [self.material])
        chapter_url = f"/api/projects/{pid}/chapters/chapter/orchestrate"
        node_url = f"/api/projects/{pid}/nodes/retry/lesson-job"
        arrived, release = Event(), Event()
        calls = []
        contexts = {}

        def prepare(_settings, _pid, current, _materials, _neighbors, **kwargs):
            identifier = current.id
            calls.append(identifier)
            contexts[identifier] = kwargs["chapter_context"]
            result = lesson()
            kwargs["on_page_ready"](result.pages[0], 1, 3)
            if identifier == "retry" and calls.count("retry") == 1:
                arrived.set()
                if not release.wait(4):
                    raise AssertionError("preview poll did not release the test")
                raise ModelError("本次失败，待重试", 422)
            return result

        with patch("backend.knowterra.main.generate_lesson", side_effect=prepare), TestClient(create_app(self.settings)) as client:
            self.assertEqual(client.get(chapter_url).json()["summary"]["pending"], 2)
            response = client.post(chapter_url)
            self.assertEqual(response.status_code, 202)
            self.assertEqual(response.json()["ordered_nodes"], ["first", "retry", "later"])
            self.assertEqual(response.json()["skipped_ready"], ["first"])
            self.assertEqual(response.json()["queued_nodes"], ["retry", "later"])
            try:
                self.assertTrue(arrived.wait(3))
                running = self.wait_for(lambda: client.get(node_url).json(), lambda item: item.get("ready_pages") == 1)
                self.assertEqual(running["preview_pages"][0]["id"], "hook-1")
                self.assertEqual((running["ready_pages"], running["total_pages"]), (1, 3))
                stored = ProjectDefinition.model_validate_json(self.store.get_project(pid)["definition"])
                self.assertEqual(stored.direct_children("chapter")[-1].lesson.status.value, "partial")
                self.assertEqual(client.get(chapter_url).json()["summary"]["queued"], 1)
            finally:
                release.set()

            self.wait_for(lambda: client.get(chapter_url).json(), lambda data: data["summary"]["failed"] == 1
                          and data["summary"]["ready"] == 2)
            persisted_jobs = {(r["project_id"], r["node_id"]) for r in self.store.load_lesson_jobs()}
            self.assertIn((pid, "retry"), persisted_jobs)
            response = client.post(chapter_url)
            self.assertEqual(response.json()["skipped_ready"], ["first", "later"])
            self.assertEqual(response.json()["queued_nodes"], ["retry"])
            done = self.wait_for(lambda: client.get(chapter_url).json(), lambda data: data["summary"]["ready"] == 3)
            self.assertEqual([entry["node_id"] for entry in done["chapter_glossary"]], ["first", "retry", "later"])
            self.assertTrue(done["duplicate_definitions"])
            self.assertNotIn("preview_pages", client.get(node_url).json())
            self.assertEqual(client.get(f"/api/projects/{pid}/chapters/missing/orchestrate").status_code, 404)
        self.assertEqual(calls, ["retry", "later", "retry"])
        self.assertEqual([entry["node_id"] for entry in contexts["later"]["chapter_glossary"]], ["first"])

    def test_successful_prerequisite_is_in_the_following_nodes_context(self):
        pid = self.store.create_project(project([node("second"), node("first")],
                                               [("first", "second")]), [self.material])
        url = f"/api/projects/{pid}/chapters/region/orchestrate"
        calls = []

        def prepare(_settings, _pid, current, _materials, _neighbors, **kwargs):
            calls.append((current.id, kwargs["chapter_context"]))
            return lesson()

        with patch("backend.knowterra.main.generate_lesson", side_effect=prepare), TestClient(create_app(self.settings)) as client:
            self.assertEqual(client.post(url).json()["queued_nodes"], ["first", "second"])
            self.wait_for(lambda: client.get(url).json(), lambda data: data["summary"]["ready"] == 2)
        self.assertIsNone(calls[0][1])
        self.assertEqual(calls[1][1]["chapter_glossary"][0]["node_id"], "first")


    def test_restart_then_post_reuses_committed_lessons_and_retries_failed_job(self):
        pid = self.store.create_project(project([node("done"), node("left")],
                                               [("done", "left")]), [self.material])
        url = f"/api/projects/{pid}/chapters/region/orchestrate"
        calls = []

        def initial(_settings, _pid, current, _materials, _neighbors, **_kwargs):
            calls.append(current.id)
            if current.id == "left":
                raise ModelError("待重新触发", 422)
            return lesson()

        def resume(_settings, _pid, current, _materials, _neighbors, **kwargs):
            calls.append(current.id)
            self.assertEqual(kwargs["chapter_context"]["chapter_glossary"][0]["node_id"], "done")
            return lesson()

        with patch("backend.knowterra.main.generate_lesson", side_effect=initial), TestClient(create_app(self.settings)) as client:
            self.assertEqual(client.post(url).status_code, 202)
            self.wait_for(lambda: client.get(url).json(), lambda data: data["summary"]["failed"] == 1)
        with patch("backend.knowterra.main.generate_lesson", side_effect=resume), TestClient(create_app(self.settings)) as client:
            self.assertEqual(client.get(url).json()["summary"]["ready"], 1)
            self.assertEqual(client.post(url).json()["skipped_ready"], ["done"])
            self.wait_for(lambda: client.get(url).json(), lambda data: data["summary"]["ready"] == 2)
        self.assertEqual(calls, ["done", "left", "left"])
