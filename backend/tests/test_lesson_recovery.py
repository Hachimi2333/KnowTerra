import json
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.knowterra import lesson_generation as generation, quality
from backend.knowterra.main import create_app
from backend.knowterra.model import ModelError, Settings
from backend.knowterra.schema import LessonQuality, Node, ProjectDefinition, SourcePage
from backend.knowterra.store import MaterialRecord, Store
from scripts.generation_report import generation_report


def text(title, body="看清当前的位置。"):
    return {"type": "text", "title": title, "text": body}


FORMULA = {"type": "formula", "title": "算式", "latex": "2i", "text": "序号的计算。"}
STEPS = {"type": "steps", "title": "跟着编号走", "steps": [
    {"title": "找到位置", "text": "定位结点 B。"},
    {"title": "找孩子", "text": "读取 B 的左引用。"},
]}
PREDICTION = {"type": "prediction", "title": "预测", "question": "会走向哪边？",
              "options": ["左", "右"], "answer_index": 0, "explanation": "私有预测解析"}
REF = {"material_id": "course", "page": 6}
QUIZ = {"question": "编号 2 的左孩子是哪个编号？", "options": ["3", "4", "5"], "answer_index": 1,
        "explanation": "私有练习解析", "review_page": "demo-3",
        "feedback": ["先定位当前编号", None, "这是右孩子"]}
CLAIMS = {
    "hook": "看不到箭头时找孩子会卡住。",
    "formal": "每个位置都对应一个结点编号。",
    "demo": "从 B 出发能顺着左侧找到 C。",
    "close": "你能自己核对算出的目标位置。",
}
OPTIONS = [{"correct": True, "basis": "也是符合题意的结果。"},
           {"correct": True, "basis": "目标位置。"}, {"correct": False, "basis": "这是右孩子。"}]


class LessonRecoveryTests(unittest.TestCase):
    def setUp(self):
        self.node = Node(id="positions", title="树的位置关系", summary="用下标找到孩子。", source_refs=[REF])
        self.materials = [MaterialRecord("course", "树.pdf", "pdf", [SourcePage(number=6, text="结点按层编号。")])]
        self.settings = Settings(url="http://mock.invalid/v1", model="mock", scripted_lessons=True)
        self.script = {"claim": "先定位，再判断位置是否有效。", "prereq": [], "exit_hook": "用另一个输入验证。",
                       "beats": [
                           {"action": action, "purpose": action, "source_refs": [REF],
                            "fact_ids": [] if action in {"hook", "close"} else ["index"]}
                           for action in CLAIMS
                       ]}

    def generate(self, fault):
        def complete(_settings, messages):
            prompt = messages[0]["content"]
            if prompt == generation.EXTRACTION:
                return json.dumps({"facts": [{"id": "index", "kind": "concept",
                                  "detail": "结点按层编号。", "source": REF, "text_lines": [1]}]})
            if prompt == generation._QUIZ_AUDIT:
                verdicts = OPTIONS if fault == "two-correct" else [{**v, "correct": index == 1} for index, v in enumerate(OPTIONS)]
                return json.dumps({"verdicts": verdicts})
            if not prompt.startswith(generation._PAGE_FORMAT):
                return json.dumps({"practice": [[QUIZ]]} if "2 组" in prompt else QUIZ)
            action = json.loads(messages[1]["content"])["本拍目标"]
            draft = {"title": "跟着这棵树", "introduction": "看三格位置。", "claim": CLAIMS[action], "blocks": [],
                     "fact_ids": [] if action in {"hook", "close"} else ["index"]}
            if action == "formal":
                draft["formal"] = {"definition": "按层给结点编号。", "reason": "先有位置才有关系。", "boundary": "缺位保留空槽。"}
                if fault == "duplicate-formula":
                    draft["blocks"] = [FORMULA, {**FORMULA, "title": "另一个算式"}]
            if action == "demo":
                draft["blocks"] = [text("例子定位"), STEPS, PREDICTION]
                if fault == "missing-prediction":
                    draft["blocks"].pop()
            if action == "close" and fault == "thin-close":
                draft.pop("claim")
            if action == "hook" and fault == "question-claim":
                draft["claim"] = "父子从哪里找？"
            return json.dumps(draft)

        with (patch.object(generation, "complete", side_effect=complete),
              patch("backend.knowterra.lesson_script.complete", return_value=json.dumps(self.script))):
            return generation.generate_lesson(self.settings, "course", self.node, self.materials, {})

    def test_five_bad_outputs_keep_a_displayable_lesson(self):
        cases = [
            ("missing-prediction", "demo-3", "ready", "缺少演示互动"),
            ("duplicate-formula", "formal-2", "ready", "公式指纹重复"),
            ("thin-close", "close-4", "partial", "收束结构"),
            ("question-claim", "hook-1", "ready", "页面判断不合规"),
            ("two-correct", None, "partial", "练习唯一解或反馈"),
        ]
        for fault, page_id, status, reason in cases:
            with self.subTest(fault=fault):
                lesson = self.generate(fault)
                self.assertEqual(len(lesson.pages), 4)
                self.assertEqual(lesson.status.value, status)
                self.assertGreaterEqual(lesson.generation_stats.blocked_reasons[reason], 1)
                self.assertTrue(lesson.review_flags)
                self.assertEqual(len(lesson.practice), int(status == "ready"))
                if page_id:
                    target = next(page for page in lesson.pages if page.id == page_id)
                    self.assertTrue(target.degraded)
                    self.assertTrue(target.review_flags)
                    self.assertEqual(lesson.generation_stats.retries, 2)
                    if fault == "missing-prediction":
                        self.assertTrue(any(block.type == "steps" for block in target.blocks))
                    elif fault == "duplicate-formula":
                        self.assertEqual(sum(b.type == "formula" for b in target.blocks), 1)
                    elif fault == "question-claim":
                        self.assertEqual(target.claim, self.script["claim"][:40])
                    else:
                        self.assertTrue(target.placeholder)
                        self.assertEqual(target.blocks, [])

    def test_legal_model_outputs_have_no_degraded_pages(self):
        lesson = self.generate(None)
        self.assertEqual(lesson.status.value, "ready")
        self.assertEqual(lesson.generation_stats.attempts, 4)
        self.assertEqual(lesson.generation_stats.degraded_pages, 0)
        self.assertTrue(lesson.practice)

    def test_unavailable_evidence_keeps_an_entire_placeholder_lesson(self):
        with patch.object(generation, "complete", side_effect=ModelError("请求超时", 504)):
            lesson = generation.generate_lesson(self.settings, "course", self.node, self.materials, {})
        self.assertEqual(lesson.status.value, "partial")
        self.assertGreaterEqual(len(lesson.pages), 2)
        self.assertEqual(lesson.generation_stats.degraded_pages, len(lesson.pages))
        self.assertTrue(all(page.placeholder and not page.blocks and page.sources for page in lesson.pages))
        Node.model_validate({**self.node.model_dump(), "lesson": lesson})

    def test_score_is_strict_and_does_not_include_answer_fields(self):
        lesson = self.generate(None)
        result = {"restate": 3, "exemplify": 3, "distinguish": 3, "predict": 3, "transfer": 3,
                  "total": 15, "weak_pages": ["demo-3"], "reason": "少了一个不同条件的演示。"}
        with patch.object(quality, "complete", return_value=json.dumps(result)) as provider:
            self.assertEqual(quality.score_lesson(self.settings, lesson).total, 15)
        payload = provider.call_args.args[1][1]["content"]
        for answer in ("answer_index", "私有预测解析", "私有练习解析", "先定位当前编号"):
            self.assertNotIn(answer, payload)
        with patch.object(quality, "complete", return_value=json.dumps({**result, "total": 14})):
            with self.assertRaises(ModelError):
                quality.score_lesson(self.settings, lesson)

    def test_single_page_rewrite_is_atomic_and_exact_for_other_pages(self):
        original = self.generate(None)
        before = original.model_dump_json()
        payload = {"title": "把位置用到另一棵树", "introduction": "拿另一组编号自己验证。",
                   "claim": "改变编号顺序会改变位置关系。", "block_texts": {}}
        with patch.object(quality, "complete", return_value=json.dumps(payload)):
            result = quality.regenerate_page(self.settings, original, "close-4", node=self.node, materials=self.materials)
        self.assertEqual(original.model_dump_json(), before)
        self.assertEqual([p.model_dump_json() for p in original.pages[:-1]],
                         [p.model_dump_json() for p in result.pages[:-1]])
        self.assertNotEqual(result.pages[-1].model_dump_json(), original.pages[-1].model_dump_json())
        with patch.object(quality, "complete", return_value=json.dumps({**payload, "claim": "怎么找？"})):
            with self.assertRaisesRegex(ModelError, "原页已保留"):
                quality.regenerate_page(self.settings, original, "close-4")
        self.assertEqual(original.model_dump_json(), before)

    def test_report_reads_saved_attempts_and_does_not_count_partials_as_success(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "data.sqlite3"
            store = Store(path)
            store.initialize()
            store.record_generation("course", "positions", self.generate(None))
            store.record_generation("course", "positions", self.generate("thin-close"))
            report = generation_report(path)
        for expected in ("50.0%", "12.5%（1/8）", "收束结构 | 3", "重试次数（每次生成） | 1.00"):
            self.assertIn(expected, report)


    def test_budgeted_script_fallback_still_allocates_all_verified_facts(self):
        facts = [
            generation.EvidenceFact(id=kind, kind=kind, detail="课件依据。", source=REF, text_lines=[1])
            for kind in ("concept", "code", "boundary", "figure")
        ]
        plan = generation.EvidencePlan(facts=facts)
        node = self.node.model_copy(update={"level": "section"})
        script = generation._script_from_verified_facts(node, plan, {})
        self.assertEqual(len(script.beats), 6)
        self.assertEqual({key for beat in script.beats for key in beat.fact_ids}, {fact.id for fact in facts})
        self.assertEqual([b.action for b in script.beats if not b.fact_ids], ["hook", "close"])

    def test_partial_lesson_is_persisted_and_retry_can_finish_it(self):
        partial = self.generate("thin-close")
        ready = self.generate(None)
        rating = LessonQuality(restate=3, exemplify=3, distinguish=3, predict=3, transfer=3,
                               total=15, weak_pages=[], reason="形式明确。")
        with tempfile.TemporaryDirectory() as directory:
            database = Path(directory) / "course.sqlite3"
            store = Store(database)
            store.initialize()
            definition = ProjectDefinition.model_validate({
                "title": "树", "description": "树的位置与孩子。",
                "regions": [{"id": "r", "title": "树", "summary": "树的位置。", "nodes": [self.node]}],
            })
            pid = store.create_project(definition, self.materials)
            settings = replace(self.settings, database=database)
            base = f"/api/projects/{pid}/nodes/{self.node.id}"
            with (patch("backend.knowterra.main.generate_lesson", side_effect=[partial, ready]) as provider,
                  patch("backend.knowterra.main.score_lesson", return_value=rating),
                  TestClient(create_app(settings)) as client):
                response = client.post(f"{base}/lesson")
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(client.get(f"{base}/lesson-job").json()["lesson_status"], "partial")
                lesson = response.json()["regions"][0]["nodes"][0]["lesson"]
                self.assertTrue(lesson["pages"][-1]["placeholder"])
                self.assertIn("部分内容待完善", lesson["pages"][-1]["introduction"])
                response = client.post(f"{base}/lesson")
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(client.get(f"{base}/lesson-job").json()["lesson_status"], "ready")
                self.assertEqual(provider.call_count, 2)
                self.assertEqual(client.get(f"{base}/lesson-quality").status_code, 200)
            self.assertIn("50.0%", generation_report(database))
