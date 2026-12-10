import contextlib
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.score_lessons import main, summarize


def write(directory, name, data):
    directory.mkdir(parents=True, exist_ok=True)
    (directory / name).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def snapshot(directory, commit="base", rule_hash="rules"):
    write(directory, "config-snapshot.json", {"commit": commit, "rule_table_sha256": rule_hash})


def sample(directory, case, *, lesson=None, status="ready", run=None):
    write(directory, f"{case}.json", {"node": case, "status": status, **(run or {})})
    if lesson is not None:
        write(directory, f"{case}-lesson.json", {"status": status, **lesson})


def page(identifier, body="A B", **fields):
    return {"id": identifier, "introduction": "引 言", "blocks": [{"type": "text", "title": "题", "text": body}],
            **fields}


class ScoreLessonsTests(unittest.TestCase):
    def setUp(self):
        store = TemporaryDirectory()
        self.addCleanup(store.cleanup)
        self.root = Path(store.name)

    def test_summarize_engineering_and_student_metrics_from_paired_artifacts(self):
        first, second = self.root / "batch" / "run1", self.root / "batch" / "run2"
        snapshot(first)
        snapshot(second)
        two_pages = [
            page("p1", blocks=[
                {"type": "text", "title": "题", "text": "A B"},
                {"type": "diagram", "title": "对照", "items": [{"title": "甲", "text": "一"}, {"title": "乙", "text": "二"}]},
                {"type": "prediction", "title": "预测", "question": "何处", "options": ["左", "右"]},
            ]),
            page("p2", placeholder=True, degraded=True),
        ]
        sample(first, "n1", lesson={
            "pages": two_pages,
            "practice": [[{"options": ["a", "b"], "feedback": ["正确", None], "review_page": "p1"},
                          {"options": ["c", "d"], "feedback": ["解释", "  "], "review_page": "unknown"}]],
        }, run={"draft_count": 8, "page_requests": 3, "page_rejections": 1, "stats": {
            "elapsed_ms": 5000, "assembly_retries": 2, "script_attempts": 1, "oversized_pages": 1,
        }})
        write(first / "drafts" / "n1", "1.meta.json", {"page": "p1", "rules": ["Rule A", "wrapper"]})
        write(first / "drafts" / "n1", "2.meta.json", {"page": "p1", "rules": ["Rule A"]})
        write(first / "drafts" / "n1", "3.meta.json", {"page": "p2", "rules": []})
        sample(second, "n2", status="failed", run={"seconds": 9, "draft_count": 12,
               "page_requests": 2, "page_rejections": 2,
               "cost": {"page_attempt_count": 2, "attempted_page_count": 1,
                        "top_rules": [{"rule": "Rule B", "count": 1}]},
               "stats": {"assembly_retries": 0, "script_attempts": 3}})

        # Recursing from the parent and also naming run1 must not count it twice.
        result = summarize([first.parent, first])
        values = result["metrics"]
        self.assertEqual(result["commits"], ["base"])
        self.assertEqual(result["rule_table_hashes"], ["rules"])
        self.assertIsNone(result["samples"][1]["lesson"])
        self.assertEqual(values["samples"]["value"], 2)
        self.assertEqual(values["ready_rate"]["value"], .5)
        self.assertEqual(values["placeholder_rate"]["value"], .5)
        self.assertEqual(values["degraded_pages"]["value"], 1)
        self.assertEqual(values["mean_seconds"]["value"], 7)
        self.assertEqual(values["median_seconds"]["value"], 7)
        self.assertEqual(values["mean_model_calls"]["value"], 10)
        self.assertAlmostEqual(values["attempts_per_page"]["value"], 5 / 3)
        self.assertEqual(values["mean_practice_retries"]["value"], 1)
        self.assertEqual(values["mean_script_attempts"]["value"], 2)
        self.assertEqual(values["page_rejection_rate"]["value"], .6)
        self.assertEqual(result["top_rules"], [{"rule": "Rule A", "count": 2}, {"rule": "Rule B", "count": 1}])
        self.assertEqual(result["rule_sources"], {"drafts": 1, "archived_top3": 1})
        self.assertEqual(values["mean_body_chars"]["value"], 11)
        self.assertEqual(values["oversized_rate"]["value"], .5)
        self.assertEqual(values["visual_coverage"]["value"], 1)
        self.assertEqual(values["visual_blocks"]["value"], 1)
        self.assertEqual(values["prediction_coverage"]["value"], 1)
        self.assertEqual(values["feedback_coverage"]["value"], .5)
        self.assertEqual(values["review_coverage"]["value"], .5)

    def test_split_nulls_and_missing_oversized_telemetry_are_excluded(self):
        path = self.root / "split"
        for idx, (split, before, after) in enumerate([
            (1, 100, 102), (1, 100, 105), (1, 50, 49), (1, 20, None), (1, None, 20), (0, 0, 0),
        ]):
            sample(path, f"case-{idx}", lesson={"pages": [page("only")], "generation_stats": {
                "split_pages": split, "body_chars_before": before, "body_chars_after": after,
                "oversized_pages": 0 if idx == 0 else None,
            }})
        output = self.root / "out" / "summary.md"
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(main(["summarize", str(path), "--out", str(output)]), 0)
        text = output.read_text(encoding="utf-8")
        report = json.loads(output.with_suffix(".json").read_text(encoding="utf-8"))["summary"]
        values = report["metrics"]
        self.assertEqual(report["counts"]["split_samples"], 5)
        self.assertEqual(values["split_pass_rate"]["denominator"], 3)
        self.assertAlmostEqual(values["split_pass_rate"]["value"], 1 / 3)
        self.assertEqual(values["mean_split_increase"], {"value": 2, "observations": 3})
        self.assertAlmostEqual(values["mean_split_growth"]["value"], 1 / 60)
        self.assertEqual(values["oversized_rate"]["denominator"], 1)
        self.assertIn("缺失字段不参与均值", text)

    def test_compare_writes_json_and_markdown_with_head_minus_base_deltas(self):
        base, head = self.root / "base", self.root / "head"
        snapshot(base, "commit-base", "rules-base")
        snapshot(head, "commit-head", "rules-head")
        sample(base, "n1", lesson={"pages": [page("only")]}, run={"seconds": 3})
        sample(base, "n2", status="failed")
        sample(head, "n1", lesson={"pages": [page("only")]}, run={"seconds": 2, "draft_count": 12})
        sample(head, "n2", lesson={"pages": [page("only")]}, run={"seconds": 2})
        output = self.root / "out" / "compare.md"
        stdout = io.StringIO()
        with contextlib.redirect_stdout(stdout):
            self.assertEqual(main(["compare", "--base", str(base), "--head", str(head), "--out", str(output)]), 0)
        data_path = output.with_suffix(".json")
        report = json.loads(data_path.read_text(encoding="utf-8"))
        text = output.read_text(encoding="utf-8")
        self.assertEqual(report["mode"], "compare")
        self.assertEqual(report["base"]["commits"], ["commit-base"])
        self.assertEqual(report["head"]["rule_table_hashes"], ["rules-head"])
        self.assertEqual(report["delta"]["ready_rate"], .5)
        self.assertEqual(report["delta"]["mean_seconds"], -1)
        self.assertIsNone(report["delta"]["mean_model_calls"])
        self.assertIn("+50.00 pp", text)
        self.assertIn("-1.00", text)
        self.assertIn(str(data_path), stdout.getvalue())
