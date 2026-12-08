import json
import unittest
from copy import deepcopy
from unittest.mock import patch

from backend.knowterra.lesson_generation import EvidenceFact, EvidencePlan, _attach_evidence_code, _resolve_code_lines, generate_lesson
from backend.knowterra.model import ModelError, Settings
from backend.knowterra.schema import LessonCode, LessonPage, Node, PredictionBlock, SourcePage, SourceRef
from backend.knowterra.store import MaterialRecord


class LessonSourceCodeTests(unittest.TestCase):
    def test_uses_cited_original_lines_and_preserves_original_punctuation(self):
        code = {
            "source": {"material_id": "slides", "page": 8},
            "source_lines": [2, 4],
            "text": "struct TreeNode { BinTree Left; };",
            "notes": [{"line": 2, "detail": "Left points to the left child."}],
        }
        snippets = {("slides", 8): "链表存储\nstruct TreeNode{\n    BinTree Left;\n}\nLeft Data Right"}

        _resolve_code_lines({"pages": [{"code": code}]}, snippets)

        lesson_code = LessonCode.model_validate(code)
        self.assertEqual(lesson_code.text, "struct TreeNode{\n    BinTree Left;\n}")
        self.assertEqual(lesson_code.notes[0].line, 2)

    def test_rejects_a_code_span_outside_the_cited_page(self):
        code = {"source": {"material_id": "slides", "page": 8}, "source_lines": [1, 2]}
        with self.assertRaisesRegex(ValueError, "code.source_lines"):
            _resolve_code_lines({"pages": [{"code": code}]}, {("slides", 8): "typedef BinTree Position;"})

    def test_restores_omitted_code_and_annotations_from_extracted_evidence(self):
        source = SourceRef(material_id="slides", page=8)
        plan = EvidencePlan(facts=[
            EvidenceFact(id="type", kind="code", source=source, detail="BinTree points to a node.", text_lines=[2]),
            EvidenceFact(id="alias", kind="code", source=source, detail="Position is an alias.", text_lines=[3]),
        ])
        page = LessonPage(id="rule", title="Pointer types", introduction="Follow two lines.", sources=[source])
        original = "课件标题\ntypedef struct TreeNode *BinTree;\ntypedef BinTree Position;\n下一节"

        _attach_evidence_code({"rule": page}, {"type": "rule", "alias": "rule"}, plan, {("slides", 8): original})

        self.assertIsNotNone(page.code)
        self.assertEqual(page.code.text, "typedef struct TreeNode *BinTree;\ntypedef BinTree Position;")
        self.assertEqual([note.line for note in page.code.notes], [1, 2])

    def test_prediction_keeps_three_options_and_the_correct_index(self):
        prediction = PredictionBlock(
            type="prediction", title="Next step", question="Which node replaces the root?",
            options=["the left child", "the right child", "the minimum of the right subtree"],
            answer_index=2, explanation="Choose the in-order successor.",
        )
        self.assertEqual(prediction.model_dump()["answer_index"], 2)
        self.assertEqual(len(prediction.options), 3)


class GeneratedLessonCharacterizationTests(unittest.TestCase):
    def setUp(self):
        first = SourceRef(material_id="storage", page=3)
        second = SourceRef(material_id="comparison", page=3)
        self.node = Node(id="array-index", title="数组下标映射", summary="由父下标确定孩子下标。",
                         source_refs=[first, second])
        self.materials = [
            MaterialRecord(first.material_id, "顺序存储.pdf", "pdf", [
                SourcePage(number=3, text="下标从 1 开始。父节点 i 的左孩子下标为 2i。"),
            ]),
            MaterialRecord(second.material_id, "存储比较.pdf", "pdf", [
                SourcePage(number=3, text="一般二叉树按完全二叉树编号存储时，可能留下空位置。"),
            ]),
        ]
        self.plan = {"facts": [
            {"id": "left-index", "detail": "父节点的左孩子下标为 2i。", "source": first.model_dump(), "text_lines": [1]},
            {"id": "empty-slots", "detail": "稀疏的树可能留下空位置。", "source": second.model_dump(), "text_lines": [1]},
        ]}
        self.response = {
            "goal": "能从父下标推导左孩子下标，并判断这种存储何时留下空位置。",
            "pages": [
                self.page("start", "why", "怎么找到左孩子？", first),
                self.page("rule", "what", "从 1 开始的编号", first),
                self.page("derive", "how", "空位置从哪里来", second),
                {
                    **self.page("predict", "interact", "动手算一次", first),
                    "blocks": [{
                        "type": "prediction", "title": "算出左孩子的位置",
                        "question": "父下标为 3，左孩子下标是什么？",
                        "options": ["5", "6"], "answer_index": 1, "explanation": "把父下标 3 乘以 2。",
                    }],
                },
                self.page("boundary", "warning", "每个位置都用到了吗？", second),
            ],
            "coverage": {"left-index": "rule", "empty-slots": "derive"},
            "practice": [[{
                "question": "从 1 开始存储一棵树，父节点在位置 5。左孩子应放在哪个位置？",
                "options": ["9", "10", "11"], "answer_index": 1,
                "explanation": "左孩子位置是 2 × 5，位置 11 留给右孩子。",
                "review_page": "rule", "feedback": ["把编号起点弄混了。", None, "这个下标属于右孩子。"],
            }]],
        }

    @staticmethod
    def page(page_id, stage, title, source):
        return {"id": page_id, "stage": stage, "title": title, "introduction": title,
                "sources": [source.model_dump()]}

    def generate(self, *responses):
        settings = Settings(url="http://model.invalid/v1", model="mock")
        outputs = [json.dumps(item, ensure_ascii=False) for item in (self.plan, *responses)]
        with patch("backend.knowterra.lesson_generation.complete", side_effect=outputs) as request:
            result = generate_lesson(settings, "mock-course", self.node, self.materials, {})
        return result.model_dump(mode="json"), request.call_count

    def test_generated_pages_have_bounded_size_and_canonical_stage_order(self):
        self.response["pages"].reverse()
        lesson, calls = self.generate(self.response)
        self.assertEqual(calls, 2)
        self.assertTrue(1 <= len(lesson["pages"]) <= 12)
        self.assertEqual([page["stage"] for page in lesson["pages"]], ["why", "what", "how", "interact", "warning"])

        oversized = deepcopy(self.response)
        oversized["pages"].extend(
            self.page(f"extra-{i}", "how", "分步核对", self.node.source_refs[0]) for i in range(8)
        )
        with self.assertRaises(ModelError) as error:
            self.generate(oversized, oversized)
        self.assertEqual(error.exception.__cause__.errors()[0]["loc"], ("pages",))
        self.assertEqual(error.exception.__cause__.errors()[0]["type"], "too_long")

    def test_coverage_uses_material_and_page_together_and_requires_page_sources(self):
        wrong = deepcopy(self.response)
        wrong["pages"][1]["sources"] = [self.node.source_refs[1].model_dump()]
        with self.assertRaises(ModelError) as error:
            self.generate(wrong, wrong)
        self.assertIn("Fact left-index needs a lesson page citing its source", str(error.exception.__cause__))

        missing = deepcopy(self.response)
        missing["pages"][0]["sources"] = []
        with self.assertRaises(ModelError) as error:
            self.generate(missing, missing)
        self.assertIn("Goal, stage and page sources are required", str(error.exception.__cause__))

        lesson, calls = self.generate(wrong, self.response)
        self.assertEqual(calls, 3)
        self.assertTrue(all(page["sources"] for page in lesson["pages"]))
        pages = {page["id"]: page for page in lesson["pages"]}
        self.assertEqual(pages["rule"]["sources"], [{"material_id": "storage", "page": 3}])
        self.assertEqual(pages["derive"]["sources"], [{"material_id": "comparison", "page": 3}])

    def test_practice_retains_review_page_and_requires_feedback_for_every_wrong_option(self):
        wrong = deepcopy(self.response)
        wrong["practice"][0][0]["feedback"][2] = None
        with self.assertRaises(ModelError) as error:
            self.generate(wrong, wrong)
        self.assertIn("Every incorrect option requires its own feedback", str(error.exception.__cause__))

        lesson, calls = self.generate(wrong, self.response)
        question = lesson["practice"][0][0]
        self.assertEqual(calls, 3)
        self.assertIn(question["review_page"], {page["id"] for page in lesson["pages"]})
        self.assertEqual(question["review_page"], "rule")
        self.assertEqual(question["feedback"], ["把编号起点弄混了。", None, "这个下标属于右孩子。"])
