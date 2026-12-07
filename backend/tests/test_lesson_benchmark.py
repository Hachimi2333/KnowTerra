from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from pptx import Presentation
from pptx.util import Inches

from backend.knowterra.documents import DocumentError
from backend.knowterra.model import Settings

from backend.knowterra.schema import Lesson
from scripts.evaluate_maas import CASES_FILE, REVIEW_ITEMS, check_lesson, load_cases, prompt_fingerprint, run_case, verify_report


class MaasBenchmarkTests(TestCase):
    def setUp(self):
        self.cases, self.fingerprint = load_cases(CASES_FILE)
        self.case = self.cases["stable-merge"]
        one, two = ({"material_id": "probe", "page": page} for page in (1, 2))
        self.lesson = Lesson.model_validate({
            "pages": [
                {"id": "rule", "title": "规则", "introduction": "相等要先取左项，只移动左指针。",
                 "stage": "what", "sources": [one]},
                {"id": "worked", "title": "跟着做", "introduction": "一边耗尽，余下元素依原顺序追加剩余项，得到 2,2,3,5,8。耗时 O(m+n)。",
                 "stage": "how", "sources": [two]},
                {"id": "prediction", "title": "先想一下", "introduction": "当前左右分别是 2 和 2。",
                 "stage": "interact", "sources": [one], "blocks": [
                    {"type": "prediction", "title": "选一边", "question": "应该先取哪边？",
                     "options": ["左", "右"], "answer_index": 0, "explanation": "先取左项。"}
                 ]},
            ],
            "practice": [[{"question": "两个候选值都是 3 时先取谁？", "options": ["左", "右"], "answer_index": 0,
                           "explanation": "取左侧。", "review_page": "rule", "feedback": [None, "回看相等规则。"]}]],
        })

    def test_requires_source_alignment_instead_of_matching_quiz_answers(self):
        self.assertTrue(all(check["passed"] for check in check_lesson(self.case, self.lesson)))
        wrong_source = self.lesson.model_copy(deep=True)
        wrong_source.pages[1].sources = self.lesson.pages[0].sources
        checks = {check["id"]: check["passed"] for check in check_lesson(self.case, wrong_source)}
        self.assertFalse(checks["source-pages"])
        self.assertFalse(checks["complexity"])
        self.assertTrue(checks["clickable-prediction"])

    def test_automatic_result_cannot_replace_independent_review_or_other_cases(self):
        report = {"prompt_sha256": prompt_fingerprint(), "cases_sha256": self.fingerprint, "results": [
            {"case": self.case["id"], "attempt": 1, "lesson": self.lesson.model_dump(mode="json")}
        ]}
        review = {"runs": [{"case": self.case["id"], "attempt": 1, **dict.fromkeys(REVIEW_ITEMS)}]}
        self.assertEqual(len(verify_report(report, review, {self.case["id"]: self.case}, self.fingerprint, 1)), 1)
        accepted = deepcopy(review)
        accepted["runs"][0].update(dict.fromkeys(REVIEW_ITEMS, True))
        self.assertFalse(verify_report(report, accepted, {self.case["id"]: self.case}, self.fingerprint, 1))
        self.assertTrue(verify_report(report, accepted, self.cases, self.fingerprint, 1))
        self.assertTrue(verify_report(report, accepted, {self.case["id"]: self.case}, self.fingerprint, 3))

    def test_held_out_pptx_uses_real_extraction_and_selected_original_pages(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            slides = Presentation()
            slides.slides.add_slide(slides.slide_layouts[6])
            slide = slides.slides.add_slide(slides.slide_layouts[6])
            slide.shapes.add_textbox(0, 0, Inches(4), Inches(1)).text = "Only material page two"
            slides.save(root / "held-out.pptx")
            case = {**self.case, "source_file": "held-out.pptx", "source_pages": [2]}
            with patch("scripts.evaluate_maas.generate_lesson", return_value=self.lesson) as generate:
                run_case(case, root / "cases.json", Settings())
                _, _, node, materials, _ = generate.call_args.args
                self.assertEqual([ref.page for ref in node.source_refs], [2])
                self.assertEqual(materials[0].pages[0].text, "Only material page two")
                with self.assertRaisesRegex(DocumentError, r"\[1\]"):
                    run_case({**case, "source_pages": [1, 2]}, root / "cases.json", Settings())
