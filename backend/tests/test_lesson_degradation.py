"""Exercise the actual lesson orchestrator with faults injected at the model boundary."""

import json
import unittest
from unittest.mock import patch

from backend.knowterra import lesson_generation as generation, lesson_script
from backend.knowterra.model import Settings, StreamDeadlineError
from backend.knowterra.schema import Node, SourcePage
from backend.knowterra.store import MaterialRecord


class FullLessonFaultInjectionTests(unittest.TestCase):
    def run_fault(self, fail):
        ref = {"material_id": "ppt", "page": 3}
        node = Node(id="fault-injection", title="按层编号", summary="按层给树的结点编号。", source_refs=[ref])
        material = MaterialRecord("ppt", "课件.pdf", "pdf", [SourcePage(number=3, text="规则是从根结点开始按层编号。")])
        script = {"claim": "用层次确定编号。", "prereq": [], "exit_hook": "对照原图复习。", "beats": [
            {"action": kind, "purpose": "核对树的编号。", "source_refs": [ref],
             "fact_ids": ["fact-1"] if kind in {"formal", "demo"} else []}
            for kind in ("hook", "formal", "demo", "close")
        ]}
        calls = []

        def provider(_settings, messages):
            prompt = messages[0]["content"]
            if prompt.startswith(generation.EXTRACTION):
                calls.append("evidence")
                return json.dumps({"facts": [{"id": "fact-1", "detail": material.pages[0].text,
                                               "source": ref, "text_lines": [1]}]})
            self.assertTrue(prompt.startswith(generation._PAGE_FORMAT), "partial 微课不应调用练习模型")
            calls.append("page")
            if isinstance(fail, Exception):
                raise fail
            return fail

        with (patch.object(generation, "complete", side_effect=provider),
              patch.object(lesson_script, "complete", return_value=json.dumps(script)) as script_request):
            lesson = generation.generate_lesson(Settings(scripted_lessons=True), "stub", node, [material], {})
        script_request.assert_called_once()
        self.assertEqual(calls.count("page"), 4 if isinstance(fail, Exception) else 12)
        self.assertTrue(3 <= len(lesson.pages) <= 5)
        self.assertEqual(lesson.status.value, "partial")
        self.assertFalse(lesson.practice)
        for page in lesson.pages:
            self.assertTrue(page.blocks)
            self.assertTrue(all(block.text.strip() for block in page.blocks if block.type == "text"))
            self.assertTrue(any(flag.startswith("W1 L3") for flag in page.review_flags))
        self.assertEqual(len(lesson.pages[0].blocks[0].options), 2)

    def test_empty_array_returns_readable_partial(self):
        self.run_fault("[]")

    def test_invalid_json_returns_readable_partial(self):
        self.run_fault("{broken")

    def test_stream_deadline_returns_readable_partial(self):
        self.run_fault(StreamDeadlineError())

    def test_w2_missing_summary_does_not_break_last_resort_page(self):
        node = Node.model_construct(id="old", title="旧课件", summary="", source_refs=[])
        page = generation.placeholder_page("hook", 1, [], "缺少原文", node)
        self.assertTrue(page.placeholder and page.degraded)
        self.assertIn("旧课件", page.blocks[0].options[0])
        self.assertEqual(len(page.blocks[0].options), 2)

    def test_w2_review_page_reassigns_only_to_matching_content(self):
        draft = {"question": "完全二叉树如何编号？", "options": ["按层", "随机"], "answer_index": 0,
                 "explanation": "按层编号。", "feedback": ["按层定位。", "随机会改变位置。"], "review_page": "wrong"}
        pages = {"wrong": "兄弟表示需要两个指针。", "formal": "完全二叉树按从上到下编号。"}
        question = generation._read_practice_question(draft, pages)
        self.assertEqual(question.review_page, "formal")
        with self.assertRaisesRegex(ValueError, "三字实词"):
            generation._read_practice_question(draft, {"wrong": pages["wrong"]})
        with self.assertRaisesRegex(ValueError, "含正确项"):
            generation._read_practice_question({**draft, "feedback": [None, "随机会改变位置。"]}, pages)

    def test_w2_normalizes_auditable_code_and_prediction_without_guessing(self):
        raw = {"blocks": [
            {"type": "code", "source": "ppt:3", "source_lines": [1, 2]},
            {"type": "prediction", "prompt": "编号从几开始？", "options": ["1", "2"], "answer": "1"},
            {"type": "steps", "steps": [{"title": str(i), "text": "核对"} for i in range(9)]},
        ]}
        fixed, flags = generation.normalize_failed_draft(raw)
        self.assertEqual(fixed["code"]["source"], {"material_id": "ppt", "page": 3})
        self.assertEqual(fixed["blocks"][0]["type"], "text")
        self.assertEqual(fixed["blocks"][1]["answer_index"], 0)
        self.assertEqual(len(fixed["blocks"][2]["steps"]), 8)
        self.assertTrue(flags)
        unfixed, _ = generation.normalize_failed_draft({"blocks": [
            {"type": "prediction", "question": "开始编号？", "options": ["1", "2"]}
        ]})
        self.assertNotIn("answer_index", unfixed["blocks"][0])

    def test_w2_split_preserves_claims_and_order_and_rejects_unsplittable_kind(self):
        from backend.knowterra.lesson_quality import page_body_size, validate_page_quality
        from backend.knowterra.schema import LessonPage
        original = LessonPage.model_validate({
            "id": "formal-2", "kind": "formal", "title": "小说明", "introduction": "给定一棵树。",
            "claim": "记录两个关系。", "next_node_id": "next", "blocks": [
                {"type": "text", "title": "第一部分", "text": "甲" * 260},
                {"type": "text", "title": "第二部分", "text": "乙" * 260},
            ],
        })
        with self.assertRaisesRegex(ValueError, "超过预算"):
            validate_page_quality(original, [], "总目标", None)
        first, second = generation.split_page(original, 500)
        self.assertEqual(first.blocks + second.blocks, original.blocks)
        self.assertEqual(first.claim, second.claim)
        self.assertIsNone(first.next_node_id)
        self.assertEqual(second.next_node_id, "next")
        self.assertLessEqual(max(page_body_size(first), page_body_size(second)), 500)
        self.assertIsNone(generation.split_page(original.model_copy(update={"kind": "counter"}), 500))

    def test_w2_full_page_count_only_rewrites_oversize_once(self):
        from backend.knowterra.lesson_quality import page_body_size
        ref = {"material_id": "ppt", "page": 3}
        node = Node(id="max-pages", title="编号", summary="按层编号。", source_refs=[ref])
        beat = lesson_script.Beat(action="formal", purpose="编号说明。", source_refs=[ref])
        script = lesson_script.LessonScript.model_construct(claim="学习编号。")
        raw = {"title": "编号说明", "introduction": "核对课件。", "fact_ids": [],
               "blocks": [{"type": "text", "title": "编号", "text": "甲" * 510}]}
        with patch.object(generation, "complete", return_value=json.dumps(raw)) as provider:
            page = generation.generate_page(Settings(), node, script, beat, None, number=2,
                sources=[], facts=[], snippets={("ppt", 3): "按层编号。"}, images={}, neighbors={},
                prior=[], review_flags=[], stats=generation.LessonGenerationStats(), split_pages=None)
        self.assertEqual(provider.call_count, 2)
        self.assertTrue(page.placeholder and page.blocks)
        self.assertLessEqual(page_body_size(page), 500)
