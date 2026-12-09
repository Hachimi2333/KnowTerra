import unittest

from backend.knowterra.lesson_content import audit, metrics, normalize_math_text, normalize_page_math, page_issues
from backend.tests.content_fixtures import CLOSE_BLOCKS, FORMAL_BLOCKS, FORMAL_INTRO


class ContentAuditTests(unittest.TestCase):
    def test_complete_formal_has_concrete_titles_and_prose_for_each_concept(self):
        page = {"id": "formal-2", "kind": "formal", "title": "沿树枝找到孩子",
                "introduction": FORMAL_INTRO, "blocks": FORMAL_BLOCKS}
        self.assertEqual(list(page_issues(page)), [])
        bad = {**page, "blocks": [{**FORMAL_BLOCKS[0], "title": "是什么"}, *FORMAL_BLOCKS[1:]]}
        self.assertTrue(any(issue[1] == "R1" for issue in page_issues(bad)))
        contextual = {**page, "blocks": [{**FORMAL_BLOCKS[0], "title": "定义：沿树枝找到孩子"}, *FORMAL_BLOCKS[1:]]}
        self.assertEqual(list(page_issues(contextual, node_title="沿树枝找到孩子")), [])
        repeated = {**page, "blocks": [*FORMAL_BLOCKS, {**FORMAL_BLOCKS[1], "title": "重复的解释"}]}
        self.assertTrue(any(issue[1] == "R3" for issue in page_issues(repeated)))

    def test_templates_ocr_raw_math_and_page_references_are_flagged(self):
        page = {"id": "demo-3", "kind": "demo", "title": "场景", "blocks": [],
                "introduction": "3.3 二叉树的遍历。课件第 2 页这样写。\n（若2 i <= n，否则没有左孩子）。补充：这一节部分内容待完善。"}
        rules = {rule for _, rule, *_ in page_issues(page)}
        self.assertTrue({"R2", "R4", "R5", "R6"} <= rules)
        page["degraded"] = True
        self.assertEqual([finding[0] for finding in page_issues(page)], ["DEGRADED"])

    def test_normalization_preserves_original_code_and_formula_classification(self):
        draft = {"introduction": "使用 2 i 写下编号。", "blocks": [{"type": "formula", "latex": "2 i <= n",
                  "title": "下标范围", "text": "原式里有 2 i"}], "code": {"text": "if (i <= n) return;" }}
        normalize_page_math(draft)
        self.assertEqual(draft["blocks"][0]["latex"], "2i ≤ n")
        self.assertEqual(draft["code"]["text"], "if (i <= n) return;")
        self.assertEqual(normalize_math_text("i >= 2"), "i ≥ 2")

    def test_close_checks_exact_next_title_and_existing_claim(self):
        prior = {"id": "formal-2", "kind": "formal", "title": "二叉链式结构表示一般树"}
        close = {"id": "close-5", "kind": "close", "title": "检查孩子的方向",
                 "introduction": "回到图中核对方向。", "claim": "先看实际朝向。",
                 "next_node_id": "next", "blocks": CLOSE_BLOCKS}
        self.assertEqual(list(page_issues(close)), [])
        self.assertTrue(any(issue[1] == "R6" for issue in page_issues(close, [prior],
                        next_title="从线性关系开始", next_claim=prior["title"])))

    def test_group_reports_concentration_answer_types_and_feedback(self):
        question = {"question": "把序号改为 5 不变会怎样？", "options": ["4", "不存在"],
                    "answer_index": 1, "feedback": ["", None]}
        lesson = {"practice": [[question, question]]}
        findings = audit(lesson)
        self.assertTrue(any("2/2" in issue[-1] for issue in findings))
        self.assertTrue(any("类型" in issue[-1] for issue in findings))
        self.assertTrue(any("病句" in issue[-1] for issue in findings))
        self.assertTrue(any("反馈" in issue[-1] for issue in findings))
        self.assertEqual(metrics(lesson)["最高答案频次"], 2)

    def test_a_short_hook_question_must_have_a_concrete_condition(self):
        premise = "桌上有三张卡片，若相邻两张的编号都被擦掉，则你该按什么条件找回原来位置？"
        self.assertEqual(len(premise), 36)
        page = {"id": "hook-1", "kind": "hook", "introduction": FORMAL_INTRO,
                "blocks": [{"type": "text", "title": "先选一张卡", "text": premise}]}
        self.assertEqual(list(page_issues(page)), [])
        page["blocks"][0]["text"] = "请思考下面的问题"
        self.assertIn("题面条件", {rule for level, rule, *_ in page_issues(page) if level == "ADVISORY"})
