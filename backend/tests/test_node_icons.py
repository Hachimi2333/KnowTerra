import unittest
from pathlib import Path
from unittest.mock import patch

from backend.knowterra.example import example_project
from backend.knowterra.icons import PRESET_ICONS, resolve_node_icon, sanitize_icon_svg
from backend.knowterra.model import Settings, generate_project
from backend.knowterra.schema import Node, SourcePage
from backend.knowterra.store import MaterialRecord


class NodeIconsTest(unittest.TestCase):
    def test_example_project_nodes_have_unique_preset_icons(self):
        project = example_project()
        nodes = [node for region in project.regions for node in region.nodes]
        self.assertEqual(len(nodes), 16)
        icons = [node.icon for node in nodes]
        self.assertEqual(len(set(icons)), 16)
        for node in nodes:
            self.assertIn(node.icon, PRESET_ICONS)
            self.assertIsNotNone(node.icon_svg)
            self.assertIn("<svg", node.icon_svg)

    def test_sanitize_accepts_clean_svg_and_normalizes_colors(self):
        raw = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" stroke="#ff0000" fill="none"/><path d="M8 12h8"/></svg>'
        cleaned = sanitize_icon_svg(raw)
        self.assertIsNotNone(cleaned)
        self.assertIn('stroke="currentColor"', cleaned)
        self.assertNotIn("#ff0000", cleaned)

    def test_sanitize_rejects_unsafe_svg_fragments(self):
        unsafe_cases = [
            '<svg viewBox="0 0 24 24"><script>alert(1)</script><circle cx="12" cy="12" r="5"/></svg>',
            '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" onload="alert(1)"/></svg>',
            '<svg viewBox="0 0 24 24"><foreignObject width="24" height="24"><div>x</div></foreignObject></svg>',
            '<svg viewBox="0 0 24 24"><path d="M0 0 L10 10" fill="url(#evil)"/></svg>',
            '<!DOCTYPE svg><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/></svg>',
        ]
        for raw in unsafe_cases:
            cleaned = sanitize_icon_svg(raw)
            if cleaned is not None:
                self.assertNotIn("script", cleaned.lower())
                self.assertNotIn("onload", cleaned.lower())
                self.assertNotIn("foreignobject", cleaned.lower())
                self.assertNotIn("url(", cleaned.lower())

    def test_node_schema_gracefully_drops_invalid_svg(self):
        node = Node.model_validate({
            "id": "custom-topic",
            "title": "堆排序",
            "summary": "利用二叉堆维护最大值并逐步归位。",
            "icon": "unknown-icon",
            "icon_svg": "<svg><script>alert(1)</script></svg>",
            "source_pages": [1],
        })
        self.assertIsNone(node.icon)
        self.assertIsNone(node.icon_svg)
        preset, svg = resolve_node_icon(node.id, node.title, node.summary, node.icon, node.icon_svg)
        self.assertIn(preset, PRESET_ICONS)
        self.assertIn("<svg", svg)

    def test_generate_project_preserves_custom_svg_and_falls_back_for_missing(self):
        mock_json = """{
          "title": "自定义测试课",
          "description": "测试节点图标生成。",
          "regions": [{
            "id": "ch1",
            "title": "第一章",
            "summary": "基础概念",
            "nodes": [
              {
                "id": "hash-table",
                "title": "哈希表",
                "summary": "通过散列函数将键映射到桶位置。",
                "icon": "search",
                "icon_svg": "<svg viewBox=\\"0 0 24 24\\"><rect x=\\"4\\" y=\\"4\\" width=\\"16\\" height=\\"16\\" rx=\\"2\\"/><line x1=\\"4\\" y1=\\"12\\" x2=\\"20\\" y2=\\"12\\"/></svg>",
                "source_pages": [1]
              },
              {
                "id": "stack-frame",
                "title": "调用栈",
                "summary": "函数调用按后进先出压入栈帧。",
                "source_pages": [1]
              }
            ]
          }],
          "edges": [{"source": "hash-table", "target": "stack-frame", "label": "关联"}]
        }"""
        settings = Settings(url="http://127.0.0.1:9999/v1", model="mock", key="", database=Path("test.db"))
        materials = [MaterialRecord(id="mat1", filename="demo.pdf", format="pdf", pages=[SourcePage(number=1, text="哈希表与调用栈")])]
        with patch("backend.knowterra.model.complete", return_value=mock_json):
            definition = generate_project(settings, materials)
        nodes = definition.regions[0].nodes
        self.assertEqual(nodes[0].icon, "search")
        self.assertIn('<rect x="4" y="4"', nodes[0].icon_svg)
        self.assertEqual(nodes[1].icon, "stack")
        self.assertEqual(nodes[1].icon_svg, PRESET_ICONS["stack"])


if __name__ == "__main__":
    unittest.main()
