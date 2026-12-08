import json
import unittest
from unittest.mock import patch

from backend.knowterra import lesson_generation
from backend.knowterra.lesson_quality import (
    EMPTY_SLOT, EMPTY_SLOT_LIMIT, claim_similarity, latex_fingerprint,
    validate_page_quality, validate_quiz_verdicts,
)
from backend.knowterra.model import Settings
from backend.knowterra.schema import LessonPage, LessonQuestion


def text(title, content="示例正文。"):
    return {"type": "text", "title": title, "text": content}


def page(kind, blocks, claim="按编号找到目标结点。", **kwargs):
    return LessonPage.model_validate({
        "id": kind, "kind": kind, "title": "讲解示例", "introduction": "从三个格子开始。",
        "claim": claim, "blocks": blocks, **kwargs,
    })


def verdicts(*values):
    return [{"correct": value, "basis": "根据结点的位置判断。"} for value in values]


class LessonQualityTests(unittest.TestCase):
    def check_page(self, target, previous=None, next_title=None):
        validate_page_quality(target, previous or [], "一整节的主张。", next_title)

    def test_formal_rejects_numbered_titles_with_different_suffixes(self):
        blocks = [text(title) for title in ("是什么", "为什么需要", "边界条件", "1. 父子关系：父结点", "父子关系：右孩子")]
        with self.assertRaisesRegex(ValueError, "标题归一化后重复"):
            self.check_page(page("formal", blocks))

    def test_formal_requires_exactly_three_distinct_elements_and_limits_block_count(self):
        cases = [
            (["是什么", "为什么需要", "父子关系"], "恰好出现一次"),
            (["是什么", "为什么需要", "边界条件", "采用的动机"], "恰好出现一次"),
            (["是什么", "为什么需要", "边界条件", "公式甲", "公式乙", "公式丙"], "最多 5 个"),
        ]
        for titles, error in cases:
            with self.subTest(titles=titles), self.assertRaisesRegex(ValueError, error):
                self.check_page(page("formal", [text(title) for title in titles]))

    def test_demo_rejects_repeated_latex_with_formatting_changes(self):
        formula = {"type": "formula", "title": "式子", "latex": r"\left( i+1\right)", "text": "用于检查。"}
        first = page("formal", [formula], claim="按层划分数组。")
        formula["latex"] = "(i + 1)"
        self.assertEqual(latex_fingerprint(first.blocks[0].latex), latex_fingerprint(formula["latex"]))
        demo = page("demo", [text("例子定位"), formula])
        with self.assertRaisesRegex(ValueError, "公式指纹"):
            self.check_page(demo, [first])

    def test_demo_rejects_same_equation_with_added_condition(self):
        first = page("formal", [{
            "type": "formula", "title": "下标规则", "latex": r"\text{left}(i)=2i",
            "text": "符号含义。",
        }], claim="按层划分数组。")
        demo = page("demo", [text("例子定位"), {
            "type": "formula", "title": "例题规则", "latex": r"\text{left}(i)=2i \ (2i\le n)",
            "text": "如果越界就停止。",
        }])
        with self.assertRaisesRegex(ValueError, "通用等式"):
            self.check_page(demo, [first])

    def test_demo_requires_example_first_and_formula_free_introduction(self):
        with self.assertRaisesRegex(ValueError, "例子定位"):
            self.check_page(page("demo", [text("旧定义")]))
        with self.assertRaisesRegex(ValueError, "引言不要列公式"):
            self.check_page(page("demo", [text("例子定位")], introduction=r"用 \lfloor i/2\rfloor。"))

    def test_claim_must_be_a_different_declarative_judgment(self):
        with self.assertRaisesRegex(ValueError, "不能是问句"):
            self.check_page(page("hook", [], "怎么定位？"))
        first = page("formal", [], "位置编号即结点序号，父子关系由下标算出。")
        claim = "位置编号即结点序号，父子关系由下标算出！"
        self.assertEqual(claim_similarity(first.claim, claim), 1.0)
        with self.assertRaisesRegex(ValueError, "与上一页过于相似"):
            self.check_page(page("demo", [], claim), [first])

    def test_close_requires_the_claim_and_named_destination_in_separate_blocks(self):
        claim = "位置编号保存了结点位置。"
        close = page("close", [text("学习结论", claim), text("探索指引", "下一站：父子序号。")], claim)
        self.check_page(close, next_title="父子序号")
        with self.assertRaisesRegex(ValueError, "完整标题"):
            self.check_page(close, next_title="左右孩子")
        with self.assertRaisesRegex(ValueError, "复述本页 claim"):
            self.check_page(page("close", [text("学习结论"), close.blocks[1]], claim), next_title="父子序号")

    def test_auditor_rejects_two_correct_choices_and_numeric_duplicates(self):
        raw = {
            "question": "下列哪个结点没有右孩子？", "options": ["结点 3", "结点 4", "结点 5"],
            "answer_index": 1, "explanation": "右孩子超出范围。", "review_page": "formal-2",
            "feedback": ["补充解释。", None, "补充解释。"],
        }
        question = LessonQuestion.model_validate(raw)
        with self.assertRaisesRegex(ValueError, "2 个正确选项"):
            validate_quiz_verdicts(question, verdicts(False, True, True))
        raw["options"] = ["序号是 3", "结点 4", "位于 ３ 号格"]
        with self.assertRaisesRegex(ValueError, "重复或等价"):
            validate_quiz_verdicts(LessonQuestion.model_validate(raw), verdicts(False, True, False))

    def test_quiz_rewrites_twice_then_generates_replacement_and_hides_original_answer(self):
        question = {
            "question": "哪个结点有孩子？", "options": ["根", "叶子"],
            "answer_index": 0, "explanation": "根与孩子相连。", "review_page": "formal-2",
            "feedback": [None, "叶子没有孩子。"],
        }
        actions = []

        def respond(_settings, messages):
            instruction = messages[0]["content"]
            actions.append(instruction)
            if instruction == lesson_generation._QUIZ_AUDIT:
                content = json.loads(messages[1]["content"])
                self.assertEqual(set(content), {"题面", "选项"})
                return json.dumps({"verdicts": verdicts(True, content["题面"] != "下列哪项指向左侧？")})
            if instruction.startswith("丢弃此题"):
                return json.dumps({**question, "question": "下列哪项指向左侧？"})
            return json.dumps(question)

        with patch.object(lesson_generation, "complete", side_effect=respond):
            accepted = lesson_generation._repair_practice_question(Settings(), question, "课节目标", {"formal-2": "定义"})
        self.assertEqual(accepted.question, "下列哪项指向左侧？")
        self.assertEqual(sum(action.startswith("重写此题") for action in actions), 2)
        self.assertEqual(sum(action.startswith("丢弃此题") for action in actions), 1)

    def test_counter_only_keeps_source_wording_with_required_limitation(self):
        ref = ("ppt", 6)
        ungrounded = {"blocks": [text("修正", "补空结点把它补成完全二叉树再编号存储。")]}
        with self.assertRaisesRegex(ValueError, EMPTY_SLOT):
            lesson_generation._prepare_counter(ungrounded, {ref: "完全二叉树：按从上至下存储。"})
        quote = {"blocks": [text("修正", "补成完全二叉树。")], "source_quotes": ["逐字片段"]}
        with self.assertRaisesRegex(ValueError, "紧跟"):
            lesson_generation._prepare_counter(quote, {ref: "逐字片段\n补成完全二叉树。"})
        quote["blocks"][0]["text"] += EMPTY_SLOT_LIMIT
        lesson_generation._prepare_counter(quote, {ref: "逐字片段\n补成完全二叉树。"})
        self.assertEqual(quote["blocks"][-1], text("课件原文", "逐字片段"))
