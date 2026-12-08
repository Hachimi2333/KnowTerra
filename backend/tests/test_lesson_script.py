import json
import unittest
from copy import deepcopy
from unittest.mock import patch

from backend.knowterra.lesson_script import generate_script
from backend.knowterra.model import ModelError, Settings
from backend.knowterra.schema import Node, SourcePage
from backend.knowterra.store import MaterialRecord


class LessonScriptTests(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(url="http://model.invalid/v1", model="mock")
        self.first = {"material_id": "storage", "page": 3}
        self.second = {"material_id": "comparison", "page": 3}
        self.node = Node(id="storage", title="顺序存储", summary="从父下标推到孩子下标。",
                         source_refs=[self.first, self.second])
        self.materials = [
            MaterialRecord("storage", "存储.pdf", "pdf", [
                SourcePage(number=3, text="编号从 1 开始。"),
                SourcePage(number=4, text="本节点未引用的课件页。"),
            ]),
            MaterialRecord("comparison", "对比.pdf", "pdf", [SourcePage(number=3, text="稀疏的树会占用空位。")]),
            MaterialRecord("foreign", "其他教材.pdf", "pdf", [SourcePage(number=3, text="无关课件的同号页。")]),
        ]
        self.neighbors = {"sparse": "稀疏二叉树"}
        self.fixture = {
            "claim": "连续编号能用父位置推算孩子位置。",
            "prereq": ["按层编号"],
            "beats": [
                {"action": "hook", "purpose": "提出从父位置找到孩子的问题。", "source_refs": [self.first]},
                {"action": "formal", "purpose": "用从 1 开始的编号推导下标。", "source_refs": [self.first]},
                {"action": "demo", "purpose": "比较连续编号与带空位的编号。", "source_refs": [self.second],
                 "misconception": "以为所有树的编号都没有空位。"},
            ],
            "exit_hook": "下一步看稀疏二叉树如何留下空位。",
        }

    def generate(self):
        return generate_script(self.settings, self.node, self.materials, self.neighbors)

    def test_generates_ordered_script_with_only_the_nodes_cited_pages(self):
        with patch("backend.knowterra.lesson_script.complete", return_value=json.dumps(self.fixture)) as request:
            script = self.generate()
        request.assert_called_once()
        messages = request.call_args.args[1]
        supplied = json.loads(messages[1]["content"])
        self.assertEqual(supplied["相邻节点"], self.neighbors)
        self.assertEqual([(item["material_id"], item["page"]) for item in supplied["课件出处"]],
                         [("storage", 3), ("comparison", 3)])
        self.assertEqual(script.beats[2].source_refs[0].model_dump(), self.second)
        self.assertEqual([beat.action for beat in script.beats], ["hook", "formal", "demo"])

    def test_retries_invalid_json_or_out_of_order_beats_once(self):
        reversed_fixture = {**self.fixture, "beats": list(reversed(self.fixture["beats"]))}
        for first in ("未返回 JSON", json.dumps(reversed_fixture)):
            with self.subTest(first=first):
                with patch("backend.knowterra.lesson_script.complete",
                           side_effect=[first, json.dumps(self.fixture)]) as request:
                    script = self.generate()
                self.assertEqual(request.call_count, 2)
                self.assertIn("上一版脚本未通过校验", request.call_args.args[1][-1]["content"])
                self.assertEqual(script.claim, self.fixture["claim"])

    def test_rejects_an_uncited_document_with_the_same_page_number_after_two_attempts(self):
        invalid = deepcopy(self.fixture)
        invalid["beats"][0]["source_refs"] = [{"material_id": "foreign", "page": 3}]
        with patch("backend.knowterra.lesson_script.complete", return_value=json.dumps(invalid)) as request:
            with self.assertRaisesRegex(ModelError, "未通过结构或出处校验") as error:
                self.generate()
        self.assertEqual(request.call_count, 2)
        self.assertIn("第 1 拍引用了未提供的出处 foreign 第 3 页", str(error.exception.__cause__))
