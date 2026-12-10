import json
import re
import unittest
from unittest.mock import patch

from pydantic import ValidationError

from backend.knowterra.icons import normalize_icon_key, sanitize_icon_svg
from backend.knowterra.model import (
    MAP_OUTLINE_INSTRUCTIONS,
    REDUCE_OUTLINE_INSTRUCTIONS,
    WORLD_INSTRUCTIONS,
    ModelError,
    Settings,
    generate_project,
)
from backend.knowterra.schema import ProjectDefinition, SourcePage
from backend.knowterra.store import MaterialRecord


def material(number, size=31):
    return MaterialRecord(
        f"slides-{number}", f"算法课程第{number}章.pptx", "pptx",
        [SourcePage(number=page, text=f"章节标记{number}页码{page}。" + "课件正文与图注。" * 180)
         for page in range(1, size + 1)],
    )


def outline(chapter_page, section_page, leaf_page):
    return {
        "title": "单章", "description": "本章学习路线。",
        "regions": [{"id": "one", "title": "树与算法", "summary": "先学结构再学方法。", "nodes": [
            {"id": "chapter", "title": "树算法", "summary": "学习路线。", "level": "chapter",
             "source_pages": [chapter_page], "icon": "concept"},
            {"id": "section", "title": "树结构", "summary": "明确结构与边界。", "level": "section",
             "parent_id": "chapter", "source_pages": [section_page], "icon": "tree"},
            {"id": "leaf", "title": "具体操作", "summary": "验证一个具体步骤。",
             "parent_id": "section", "source_pages": [leaf_page], "icon": "unsupported"},
        ]}],
        "edges": [{"source": "section", "target": "leaf", "label": "先修"}],
    }


class MultiPptOutlineTests(unittest.TestCase):
    def test_eight_files_keep_actual_source_pages_and_build_four_levels(self):
        files = [material(number) for number in range(1, 9)]
        stages = []
        size_by_file = []

        def reply(_settings, messages):
            prompt = messages[0]["content"]
            stages.append(prompt)
            body = messages[1]["content"]
            if prompt == MAP_OUTLINE_INSTRUCTIONS:
                number = len(stages)
                self.assertNotIn("ponder", prompt)
                self.assertNotIn("icon_svg", prompt)
                for other in range(1, 9):
                    if other != number:
                        self.assertNotIn(f"章节标记{other}页码", body)
                source_numbers = [int(item) for item in re.findall(r"^\[来源 (\d+)\]", body, re.MULTILINE)]
                start = (number - 1) * 31 + 1
                self.assertEqual(source_numbers, list(range(start, start + 31)))
                size_by_file.append(len(body.split("\n\n", 1)[1]))
                return json.dumps(outline(start, start + 7, source_numbers[-1]), ensure_ascii=False)

            self.assertEqual(prompt, REDUCE_OUTLINE_INSTRUCTIONS)
            self.assertNotIn("章节标记", body)
            catalog = json.loads(body)
            self.assertEqual(len(catalog), 24)
            self.assertTrue(all(set(item) == {"id", "title", "level", "summary", "material_filename"}
                                for item in catalog))
            chapters = [item["id"] for item in catalog if item["level"] == "chapter"]
            link = {"source": "ppt-1-3-leaf", "target": "ppt-8-2-section", "label": "跨章先修"}
            return json.dumps({
                "title": "数据结构课程", "description": "学习顺序。",
                "domains": [{"title": "前置数据结构", "summary": "先学前四个课件。", "chapter_ids": chapters[:4]},
                            {"title": "树与遍历", "summary": "后续四章。", "chapter_ids": chapters[4:] + ["no-id"]}],
                "edges": [link, link, {**link, "source": "unknown"},
                          {"source": "ppt-1-1-chapter", "target": "ppt-1-3-leaf", "label": "误作跨章"},
                          {"source": "ppt-8-2-section", "target": "ppt-8-2-section", "label": "自环"}],
            }, ensure_ascii=False)

        with patch("backend.knowterra.model.complete", side_effect=reply) as provider:
            result = generate_project(Settings(), files)
        self.assertEqual(provider.call_count, 9)
        self.assertTrue(all(28_000 <= size <= 30_000 for size in size_by_file))
        self.assertEqual(result.node_counts_by_level(), {"domain": 2, "chapter": 8, "section": 8, "leaf": 8})
        self.assertEqual(len(result.regions), 9)
        self.assertEqual(len(result.edges), 9)
        self.assertIn(("ppt-1-3-leaf", "ppt-8-2-section"), {(e.source, e.target) for e in result.edges})
        self.assertEqual([parent.level for parent in result.ancestors("ppt-8-3-leaf")],
                         ["domain", "chapter", "section"])
        nodes = {node.id: node for region in result.regions for node in region.nodes}
        self.assertEqual(nodes["ppt-8-3-leaf"].source_pages, [31])
        self.assertEqual(nodes["ppt-8-3-leaf"].source_refs[0].model_dump(), {"material_id": "slides-8", "page": 31})
        self.assertEqual(nodes["ppt-8-2-section"].source_refs[0].page, 8)
        self.assertEqual({ref.material_id for ref in nodes["course-domain-2"].source_refs},
                         {"slides-5", "slides-6", "slides-7", "slides-8"})

        pending = [(1, result.exploration_map)]
        mapped = []
        deepest = 0
        while pending:
            depth, branch = pending.pop()
            deepest = max(deepest, depth)
            mapped.extend(branch.node_ids)
            pending.extend((depth + 1, child) for child in branch.children)
        self.assertGreaterEqual(deepest, 3)  # root -> domain -> chapter/section (leaves sit directly inside parent maps)
        self.assertCountEqual(mapped, nodes.keys())
        checked = ProjectDefinition.model_validate(result.model_dump())
        for node in (node for region in checked.regions for node in region.nodes):
            self.assertEqual(normalize_icon_key(node.icon), node.icon)
            self.assertIsNotNone(node.icon)
            self.assertIsNotNone(sanitize_icon_svg(node.icon_svg))
            self.assertGreaterEqual(len(node.ponder.steps), 2)

    def test_reduce_failure_keeps_chapters_and_uses_grounded_course_group(self):
        first = outline(1, 2, 3)
        # A map response without an overview node can still be turned into one safely.
        first["regions"][0]["nodes"].pop(0)
        responses = [json.dumps(first), json.dumps(outline(32, 33, 34)), "无法返回 JSON"]
        with (patch("backend.knowterra.model.complete", side_effect=responses) as provider,
              self.assertLogs("backend.knowterra.model", level="WARNING") as logs):
            result = generate_project(Settings(), [material(1), material(2)], "回退课程")
        self.assertEqual(provider.call_count, 3)
        self.assertTrue(any("保留章内骨架" in line for line in logs.output))
        self.assertEqual(result.node_counts_by_level()["domain"], 1)
        self.assertEqual(result.node_counts_by_level()["chapter"], 2)
        self.assertEqual(len(result.edges), 2)
        self.assertEqual([node.level for node in result.ancestors("ppt-1-2-leaf")], ["domain", "chapter", "section"])

    def test_citation_of_other_file_is_rejected_within_map_and_retried(self):
        invalid = outline(32, 2, 3)
        responses = [json.dumps(invalid), json.dumps(outline(1, 2, 3)), json.dumps(outline(32, 33, 34)), "{}"]
        with patch("backend.knowterra.model.complete", side_effect=responses) as provider:
            result = generate_project(Settings(), [material(1), material(2)])
        self.assertEqual(provider.call_count, 4)
        self.assertIn("unknown source", provider.call_args_list[1].args[1][-1]["content"])
        self.assertEqual(result.regions[1].nodes[0].source_refs[0].material_id, "slides-1")

    def test_single_file_keeps_one_request_and_explicit_map(self):
        draft = outline(1, 2, 3)
        draft["exploration_map"] = {"id": "own-map", "title": "课件地图", "route": "自带顺序。",
                                    "node_ids": ["chapter", "section", "leaf"]}
        with patch("backend.knowterra.model.complete", return_value=json.dumps(draft)) as provider:
            result = generate_project(Settings(), [material(1)], "用户指定标题")
        provider.assert_called_once()
        self.assertEqual(provider.call_args.args[1][0]["content"], WORLD_INSTRUCTIONS)
        self.assertEqual(result.exploration_map.id, "own-map")
        self.assertEqual(result.title, "用户指定标题")
        self.assertEqual(result.ancestors("leaf")[-1].id, "section")

    def test_actual_page_limit_and_invalid_source_guard_remain_strict(self):
        invalid = outline(1, 2, 3)
        invalid["regions"][0]["nodes"][0]["source_pages"] = [248]
        with self.assertRaises(ValidationError):
            ProjectDefinition.model_validate(invalid)
        with patch("backend.knowterra.model.complete", return_value=json.dumps(invalid)) as provider:
            with self.assertRaises(ModelError):
                generate_project(Settings(), [material(1)])
        self.assertEqual(provider.call_count, 2)

    def test_whole_course_schema_caps_allow_sixteen_regions_and_two_hundred_edges(self):
        regions = []
        for r in range(16):
            regions.append({"id": f"region-{r}", "title": "本章", "summary": "学习路线。", "nodes": [
                {"id": f"r{r}-n{n}", "title": "知识点", "summary": "观察一个条件。", "source_pages": [1]}
                for n in range(24 if r == 0 else 1)
            ]})
        ids = [node["id"] for region in regions for node in region["nodes"]]
        edges = [{"source": src, "target": dest, "label": "先修"}
                 for i, src in enumerate(ids) for dest in ids[i + 1:]][:201]
        raw = {"title": "整门课", "description": "学习路径。", "regions": regions, "edges": edges[:200]}
        result = ProjectDefinition.model_validate(raw)
        self.assertEqual((len(result.regions), len(result.regions[0].nodes), len(result.edges)), (16, 24, 200))
        with self.assertRaises(ValidationError):
            ProjectDefinition.model_validate({**raw, "edges": edges})


    def test_sparse_orig_page_alias_is_local_and_deduplicated(self):
        files = [MaterialRecord(f"slides-{index}", f"文件{index}.pptx", "pptx",
                                [SourcePage(number=2, text="保留真实页号。")]) for index in (1, 2)]
        drafts = [outline(2, 1, 2), outline(2, 2, 2)]
        drafts[0]["regions"][0]["nodes"][0]["source_pages"] = [1, 2]
        with patch("backend.knowterra.model.complete", side_effect=[*map(json.dumps, drafts), "{}"]) as provider:
            result = generate_project(Settings(), files)
        self.assertEqual(provider.call_count, 3)
        first, second = (region.nodes[0] for region in result.regions[1:])
        self.assertEqual([ref.model_dump() for ref in first.source_refs], [{"material_id": "slides-1", "page": 2}])
        self.assertEqual([ref.model_dump() for ref in second.source_refs], [{"material_id": "slides-2", "page": 2}])
