import csv
import json
import tempfile
import unittest
from pathlib import Path

from backend.knowterra.lesson_recovery import unavailable_lesson, validate_recovery_page
from backend.knowterra.schema import QUALITY_DIMENSIONS, Node
from scripts.generation_report import generation_report
from scripts.quality_baseline import baseline, spearman


class QualityMeasurementTests(unittest.TestCase):
    def test_report_uses_raw_json_lengths_and_three_retry_counters(self):
        introduction = "  在纸上写下 A  B，再核对。\n "
        page = {"id": "hook-1", "kind": "hook", "title": "开场", "introduction": introduction,
                "blocks": [{"type": "text", "title": "场景", "text": "说明。"}]}
        stats = {"status": "ready", "script_attempts": 1, "page_retries": 2, "assembly_retries": 3,
                 "elapsed_ms": 1000, "page_count": 1}
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            (root / "one.json").write_text(json.dumps({"pages": [page], "generation_stats": stats}), encoding="utf-8")
            (root / "two.json").write_text(json.dumps({
                "pages": [page], "generation_stats": {**stats, "elapsed_ms": 2000},
            }), encoding="utf-8")
            report = generation_report(None, lesson_dir=root)
        self.assertIn(f"| one | 1 | hook-1 | 开场 | {len(introduction)} | 1 |", report)
        self.assertIn("| first_pass_rate | 0 | 2 | 0.0% |", report)
        self.assertIn("| final_ready_rate | 2 | 2 | 100.0% |", report)
        self.assertIn("| 全部可核算记录 | 1500 | 1950 |", report)
        self.assertIn("| one | ready | 1 | 0 | 2 | 3 | 0 | 0 | 1000 |", report)

    def test_degraded_notes_group_facts_and_reject_repeated_hook(self):
        source = {"material_id": "notes", "page": 6}
        node = Node(id="tree", title="树", summary="理解按层编号。", source_refs=[source])
        lesson = unavailable_lesson(node, "脚本失败", from_facts=True, excerpts=[
            "  完全二叉树：按从上至下、从左到右顺序存储 ",
            "\uf070是非根结点（序号 i > 1）的父结点的序号是 \uf0ebi/2\uf0fb;  ",
            "图中 A 的编号为 1。",
        ])
        hook, formal, close = lesson.pages
        self.assertTrue(80 <= len(hook.introduction) <= 120)
        self.assertNotIn("学习目标", hook.introduction)
        self.assertEqual(len(formal.blocks), 3)
        self.assertTrue(all("核对材料" not in block.title for block in formal.blocks))
        text = "\n".join(block.text for block in formal.blocks)
        self.assertIn("⌊i/2⌋", text)
        self.assertNotIn("是非根结点", text)
        self.assertTrue(all(ord(char) < 0xE000 or ord(char) > 0xF8FF for char in text))
        self.assertGreaterEqual(len(close.blocks[0].text), 60)
        broken = close.model_copy(deep=True)
        broken.blocks[0].text = "结论：" + hook.introduction
        with self.assertRaisesRegex(ValueError, "不能复用开场"):
            validate_recovery_page(broken, [hook])

    def test_blind_report_leaves_real_scores_pending_and_toggles_rules_on_low_correlation(self):
        self.assertAlmostEqual(spearman([1, 2, 3], [3, 2, 1]), -1.0)
        self.assertAlmostEqual(spearman([1, 1, 2], [4, 4, 5]), 1.0)
        self.assertIsNone(spearman([1, 1, 1], [1, 2, 3]))
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            (root / "lessons").mkdir()
            (root / "scores").mkdir()
            for index, name in enumerate(("alpha", "beta", "gamma"), 1):
                (root / "lessons" / f"{name}.json").write_text(json.dumps({
                    "source": "scripted", "pages": [{"id": "hook-1", "title": "样本",
                                                   "introduction": "这里是一段独立的题面。"}],
                }), encoding="utf-8")
                (root / "scores" / f"{name}-quality.json").write_text(json.dumps({
                    "source": "scripted", "reason": "样本分数。", "weak_pages": [], "total": 5 * index,
                    **{key: index for key in QUALITY_DIMENSIONS},
                    "evidence": {key: [{"page_id": "hook-1", "quote": "这里是一段独立的题面。"}]
                                 for key in QUALITY_DIMENSIONS},
                }), encoding="utf-8")
            output = root / "report.md"
            baseline(root, output)
            self.assertIn("当前没有人工基准", output.read_text(encoding="utf-8"))
            mapping = json.loads((root / "manifest.json").read_text(encoding="utf-8"))["mapping"]
            paths = [root / "blind" / f"rater-{i}.csv" for i in (1, 2)]
            for path in paths:
                with path.open("w", newline="", encoding="utf-8") as stream:
                    writer = csv.writer(stream)
                    writer.writerow(["sample", *QUALITY_DIMENSIONS])
                    for key, name in mapping.items():
                        writer.writerow([key, *([{"alpha": 3, "beta": 2, "gamma": 1}[name]] * 5)])
            baseline(root, output, paths)
            text = output.read_text(encoding="utf-8")
            self.assertIn("Spearman ρ = -1.000", text)
            self.assertIn("评分器不可用，本报告采用规则分兜底", text)
