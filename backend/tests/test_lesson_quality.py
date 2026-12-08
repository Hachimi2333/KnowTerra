import json
import unittest
from unittest.mock import patch

from backend.knowterra import lesson_generation
from backend.knowterra.lesson_quality import (
    EMPTY_SLOT, EMPTY_SLOT_LIMIT, claim_similarity, latex_fingerprint, log_page_advisories,
    validate_page_quality, validate_quiz_verdicts,
)
from backend.knowterra.model import Settings
from backend.knowterra.schema import Lesson, LessonPage, LessonQuestion, Node


def text(title, content="示例正文。"):
    return {"type": "text", "title": title, "text": content}


def page(kind, blocks, claim="按编号找到目标结点。", **kwargs):
    return LessonPage.model_validate({
        "id": kind, "kind": kind, "title": "讲解示例",
        "introduction": "下课后你在自习室拿出老师发的图，准备把几张写着字母的纸条放进一排空格。你把纸条依次填好，再回头找其中一张的后续位置。纸条在桌面上挨得很近，却没有一个记号告诉你下一步该看哪一格。你试着从头再读一遍，依然找不到可靠的线索。" if kind == "hook" else "从三个格子开始。",
        "claim": claim, "blocks": blocks, **kwargs,
    })


def verdicts(*values):
    return [{"correct": value, "basis": "根据结点的位置判断。"} for value in values]


class LessonQualityTests(unittest.TestCase):
    def check_page(self, target, previous=None, next_title=None):
        return validate_page_quality(target, previous or [], "一整节的主张。", next_title)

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

    def test_demo_warns_about_same_equation_with_added_condition(self):
        first = page("formal", [{
            "type": "formula", "title": "下标规则", "latex": r"\text{left}(i)=2i",
            "text": "符号含义。",
        }], claim="按层划分数组。")
        demo = page("demo", [text("例子定位"), {
            "type": "formula", "title": "例题规则", "latex": r"\text{left}(i)=2i \ (2i\le n)",
            "text": "如果越界就停止。",
        }])
        self.assertIn("通用等式", self.check_page(demo, [first])[0])

    def test_demo_requires_example_first_and_formula_free_introduction(self):
        self.assertIn("没有定位例子", self.check_page(page("demo", [text("旧定义")]))[0])
        with self.assertRaisesRegex(ValueError, "引言不要列公式"):
            self.check_page(page("demo", [text("例子定位")], introduction=r"用 \lfloor i/2\rfloor。"))

    def test_claim_must_be_a_different_declarative_judgment(self):
        with self.assertRaisesRegex(ValueError, "不能是问句"):
            self.check_page(page("hook", [], "怎么定位？"))
        first = page("formal", [text("规则")], "位置编号即结点序号，父子关系由下标算出。")
        claim = "位置编号即结点序号，父子关系由下标算出！"
        self.assertEqual(claim_similarity(first.claim, claim), 1.0)
        with self.assertRaisesRegex(ValueError, "与上一页过于相似"):
            self.check_page(page("demo", [text("例子定位")], claim), [first])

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

    def test_counter_fixes_source_wording_without_blocking(self):
        ref = ("ppt", 6)
        draft = {"blocks": [text("修正", "补空结点把它补成完全二叉树再编号存储。")]}
        flags = lesson_generation._prepare_counter(draft, {ref: "完全二叉树：按从上至下存储。"})
        self.assertIn("保留空槽", flags[0])
        self.assertIn(EMPTY_SLOT, draft["blocks"][0]["text"])
        quote = {"blocks": [text("修正", "补成完全二叉树。")], "source_quotes": ["逐字片段"]}
        flags = lesson_generation._prepare_counter(quote, {ref: "逐字片段\n补成完全二叉树。"})
        self.assertIn("已保留", flags[0])
        self.assertIn(EMPTY_SLOT_LIMIT, quote["blocks"][0]["text"])
        self.assertEqual(quote["blocks"][-1], text("课件原文", "逐字片段"))

    def test_valid_formal_accepts_v2_title_synonyms_and_a_normal_paraphrase(self):
        formal = page("formal", [
            text("指的是", "位置顺序决定数组编号。"), text("解决了什么"), text("限制"),
            text("指针关系图"),
        ])
        self.assertEqual(self.check_page(formal), [])
        renamed = formal.model_copy(deep=True)
        renamed.blocks[-1].title = "限制·补充"
        with self.assertRaisesRegex(ValueError, "归一化后重复"):
            self.check_page(renamed)

    def test_formal_boundary_can_refer_to_the_same_formula(self):
        formula = {"type": "formula", "title": "左孩子序号", "latex": r"2i", "text": "按位置求左孩子。"}
        formal = page("formal", [
            text("是什么"), text("为什么需要"), formula,
            {**formula, "title": "不成立的情形", "text": "越界时这个位置没有孩子。"},
        ])
        self.assertEqual(self.check_page(formal), [])

    def test_distinct_formulas_and_same_source_page_can_coexist(self):
        src = {"material_id": "ppt", "page": 6}
        def formula(latex):
            return {"type": "formula", "title": "编号", "latex": latex, "text": "位置编号。"}
        first = page("formal", [text("是什么"), text("为什么需要"), text("边界"), formula("2i")],
                     "用层次位置表示左侧孩子。", sources=[src], stage="what")
        demo = page("demo", [text("例题输入", "把编号为 2 的结点放入这棵树。"), formula("2i+1")],
                    sources=[src], stage="interact")
        self.assertEqual(self.check_page(demo, [first]), [])
        self.assertNotEqual(latex_fingerprint("2i"), latex_fingerprint("2i+1"))
        node = Node(id="positions", title="树的位置", summary="沿数组找孩子。", source_refs=[src],
                    lesson=Lesson(pages=[page("hook", [], sources=[src], stage="why"), first, demo]))
        self.assertEqual([p.sources[0].page for p in node.lesson.pages], [6, 6, 6])

    def test_demo_accepts_concrete_plain_text_numbers(self):
        demo = page("demo", [text("案例输入", "从编号 2 的结点开始。")],
                    introduction="例子用 n=9 和结点 B。")
        self.assertEqual(self.check_page(demo), [])

    def test_similarity_warning_range_and_block_boundary(self):
        first = page("hook", [], "甲乙丙丁戊己庚辛壬癸")
        for claim, expected in [("甲乙丙丁戊己庚辛壬子", 0.8), ("甲乙丙丁戊己庚辛壬癸子", 0.9)]:
            self.assertEqual(claim_similarity(first.claim, claim), expected)
            flags = self.check_page(page("close", [text("结论", claim), text("下一站")], claim), [first])
            self.assertIn("相似度", flags[0])

    def test_long_lesson_and_intuition_symbols_are_advisory_only(self):
        intuition = page("intuition", [text("场景", r"用 k=2 继续。 $2i$")], introduction="从一组具体输入开始。")
        long_page = page("demo", [text("例子定位", "甲" * 800)], introduction="乙" * 850)
        self.assertEqual(self.check_page(long_page), [])
        with self.assertLogs("backend.knowterra.lesson_quality", level="INFO") as logs:
            log_page_advisories([intuition, long_page])
        self.assertIn("超过 520：是", logs.output[0])
        self.assertIn("疑似含数学符号", logs.output[1])

    def test_counter_paraphrase_and_unverified_quote_do_not_block(self):
        draft = {"blocks": [text("规则", "适用条件是序号从一开始。")],
                 "source_quotes": ["这段并非原文。"]}
        flags = lesson_generation._prepare_counter(draft, {("ppt", 6): "按编号，从 1 起算。"})
        self.assertEqual(len(flags), 2)
        self.assertEqual(draft["blocks"], [text("规则", "适用条件是序号从一开始。")])

    def test_valid_quiz_allows_distinct_numeric_options(self):
        question = LessonQuestion.model_validate({
            "question": "编号 4 的左孩子编号是多少？", "options": ["7", "8", "9"],
            "answer_index": 1, "explanation": "代入 4 得 8。", "review_page": "formal-2",
            "feedback": ["检查起始位置。", None, "这是右侧的位置。"],
        })
        validate_quiz_verdicts(question, verdicts(False, True, False))

    def test_page_content_lower_bounds_accept_long_valid_material(self):
        hook = page("hook", [], introduction=(
            "在自习室里，小林把几张写着字母的纸条依次放进盒子，试图从其中一张找到它旁边对应的那一张。"
            "他做了一个编号表，又回头对照老师画的连线：表格只能告诉他纸条在哪个格子，还是不能告诉他应该往哪边走。"
            "现在，请先找到在表格与连线之间，缺少的究竟是哪一步。"
        ))
        self.assertGreaterEqual(len(hook.introduction), 80)
        self.assertEqual(self.check_page(hook), [])
        demo = page("demo", [text("例子定位", "先把结点的编号写在纸上，每次定位时保留图的原顺序。" * 20)])
        self.assertEqual(self.check_page(demo), [])
        with self.assertRaisesRegex(ValueError, "至少需要 80 字"):
            self.check_page(page("hook", [text("情境补充")], introduction="你在找什么？"))
        with self.assertRaisesRegex(ValueError, "至少需要一个"):
            self.check_page(page("demo", []))
