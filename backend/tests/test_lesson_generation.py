import unittest

from backend.knowterra.lesson_generation import EvidenceFact, EvidencePlan, _attach_evidence_code, _resolve_code_lines
from backend.knowterra.schema import LessonCode, LessonPage, PredictionBlock, SourceRef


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
