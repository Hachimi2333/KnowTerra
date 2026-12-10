import unittest
from pathlib import Path
from unittest.mock import patch

from backend.knowterra.example import example_project
from backend.knowterra.model import Settings, generate_project
from backend.knowterra.ponder import BUILTIN_PONDER_SCENES, resolve_node_ponder, sanitize_ponder_scene
from backend.knowterra.schema import Node, SourcePage
from backend.knowterra.store import MaterialRecord


class PonderSceneTest(unittest.TestCase):
    def test_all_example_nodes_have_builtin_ponder_scenes(self):
        project = example_project()
        nodes = [node for region in project.regions for node in region.nodes]
        self.assertEqual(len(nodes), 16)
        for node in nodes:
            self.assertIn(node.id, BUILTIN_PONDER_SCENES)
            self.assertIsNotNone(node.ponder)
            self.assertGreaterEqual(len(node.ponder.steps), 2)
            for step in node.ponder.steps:
                ids = {item.id for item in step.items}
                if step.point_at:
                    self.assertIn(step.point_at, ids)
                for link in step.links:
                    self.assertIn(link.source, ids)
                    self.assertIn(link.target, ids)

    def test_sanitize_drops_invalid_links_and_fixes_point_at(self):
        scene = sanitize_ponder_scene({
            "title": "测试分镜",
            "steps": [
                {
                    "title": "步骤一",
                    "callout": "起点高亮",
                    "point_at": "missing-id",
                    "items": [{"id": "n1", "label": "A", "x": 30, "y": 50}],
                    "links": [{"source": "n1", "target": "ghost"}],
                },
                {
                    "title": "步骤二",
                    "callout": "连接到 B",
                    "point_at": "n2",
                    "items": [
                        {"id": "n1", "label": "A", "x": 30, "y": 50},
                        {"id": "n2", "label": "B", "x": 70, "y": 50},
                    ],
                    "links": [{"source": "n1", "target": "n2"}],
                },
            ],
        })
        self.assertIsNotNone(scene)
        self.assertEqual(scene.steps[0].point_at, "n1")
        self.assertEqual(scene.steps[0].links, [])
        self.assertEqual(len(scene.steps[1].links), 1)

    def test_node_gracefully_handles_invalid_ponder_and_falls_back(self):
        node = Node.model_validate({
            "id": "custom-concept",
            "title": "虚拟内存",
            "summary": "通过页表将虚拟地址映射到物理页框。",
            "ponder": {"title": "坏分镜", "steps": []},
            "source_pages": [1],
        })
        self.assertIsNone(node.ponder)
        resolved = resolve_node_ponder(node.id, node.title, node.summary, node.ponder)
        self.assertGreaterEqual(len(resolved.steps), 2)

    def test_generate_project_preserves_model_ponder_and_synthesizes_missing(self):
        mock_json = """{
          "title": "操作系统导论",
          "description": "进程与内存管理",
          "regions": [{
            "id": "os",
            "title": "核心机制",
            "summary": "进程与分页",
            "nodes": [
              {
                "id": "paging",
                "title": "分页映射",
                "summary": "虚拟页号查页表得到物理页框。",
                "ponder": {
                  "title": "页表地址转换",
                  "steps": [
                    {
                      "title": "查页表",
                      "callout": "虚拟页号 2 查表定位到物理框 5。",
                      "point_at": "pt",
                      "items": [
                        {"id": "va", "label": "VP#2", "shape": "box", "x": 22, "y": 50, "state": "active"},
                        {"id": "pt", "label": "页表", "shape": "pill", "x": 50, "y": 50, "state": "accent"},
                        {"id": "pa", "label": "PF#5", "shape": "box", "x": 78, "y": 50, "state": "default"}
                      ],
                      "links": [{"source": "va", "target": "pt", "state": "accent"}]
                    },
                    {
                      "title": "命中物理框",
                      "callout": "拼接页内偏移得到真实物理地址。",
                      "point_at": "pa",
                      "items": [
                        {"id": "va", "label": "VP#2", "shape": "box", "x": 22, "y": 50, "state": "done"},
                        {"id": "pt", "label": "页表", "shape": "pill", "x": 50, "y": 50, "state": "done"},
                        {"id": "pa", "label": "PF#5", "shape": "box", "x": 78, "y": 50, "state": "done"}
                      ],
                      "links": [
                        {"source": "va", "target": "pt", "state": "done"},
                        {"source": "pt", "target": "pa", "state": "done"}
                      ]
                    }
                  ]
                },
                "source_pages": [1]
              },
              {
                "id": "deadlock",
                "title": "死锁条件",
                "summary": "互斥、占有并等待、不可剥夺与循环等待。",
                "source_pages": [1]
              }
            ]
          }],
          "edges": [{"source": "paging", "target": "deadlock", "label": "关联"}]
        }"""
        settings = Settings(url="http://127.0.0.1:9999/v1", model="mock", key="", database=Path("test.db"))
        materials = [MaterialRecord(id="mat1", filename="os.pdf", format="pdf", pages=[SourcePage(number=1, text="分页与死锁")])]
        with patch("backend.knowterra.model.complete", return_value=mock_json):
            definition = generate_project(settings, materials)
        nodes = definition.regions[0].nodes
        self.assertEqual(nodes[0].ponder.title, "页表地址转换")
        self.assertEqual(len(nodes[0].ponder.steps), 2)
        self.assertIsNotNone(nodes[1].ponder)
        self.assertGreaterEqual(len(nodes[1].ponder.steps), 2)


if __name__ == "__main__":
    unittest.main()
