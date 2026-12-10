import io
import json
from contextlib import redirect_stderr, redirect_stdout
from copy import deepcopy
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest.mock import patch
import unittest

from pydantic import ValidationError

from backend.knowterra.example import example_project
from backend.knowterra.model import ModelError, Settings, generate_project
from backend.knowterra.schema import NODE_LEVEL_ORDER, ProjectDefinition, SourcePage
from backend.knowterra.store import MaterialRecord, Store
from backend.knowterra.traversal_course import traversal_project
from backend.knowterra.tree_course import tree_project
from scripts.migrate_hierarchy import main, plan_definition


def node(identifier, level=None, parent=None):
    data = {"id": identifier, "title": identifier, "summary": "课件对应内容。", "source_pages": [1]}
    if level is not None:
        data["level"] = level
    if parent is not None:
        data["parent_id"] = parent
    return data


def project(nodes):
    return {"title": "四级层级", "description": "复习路径。",
            "regions": [{"id": "study", "title": "学习区域", "summary": "课件节点。", "nodes": nodes}]}


def branch(identifier, nodes, *children):
    return {"id": identifier, "title": identifier, "route": "依次学习。", "node_ids": nodes, "children": list(children)}


class HierarchyTests(unittest.TestCase):
    def test_four_levels_and_queries_across_regions(self):
        data = project([node("world", "domain"), node("chapter", "chapter", "world")])
        data["regions"].append({"id": "other", "title": "另一地区", "summary": "子节点。",
                                "nodes": [node("section", "section", "chapter"), node("topic", "leaf", "section")]})
        result = ProjectDefinition.model_validate(data)
        self.assertEqual(NODE_LEVEL_ORDER, ("domain", "chapter", "section", "leaf"))
        self.assertEqual([item.id for item in result.ancestors("topic")], ["world", "chapter", "section"])
        self.assertEqual([item.id for item in result.direct_children("chapter")], ["section"])
        self.assertEqual(result.direct_children("topic"), [])
        self.assertEqual(result.ancestors("world"), [])
        self.assertEqual(result.node_counts_by_level(), dict.fromkeys(NODE_LEVEL_ORDER, 1))

    def test_skipped_level_is_valid_and_children_keep_project_order(self):
        result = ProjectDefinition.model_validate(project([
            node("world", "domain"), node("second", "section", "world"), node("first", None, "world"),
        ]))
        self.assertEqual([item.id for item in result.ancestors("first")], ["world"])
        self.assertEqual([item.id for item in result.direct_children("world")], ["second", "first"])
        self.assertEqual(result.node_counts_by_level()["chapter"], 0)

    def test_old_flat_json_and_builtin_projects_load_with_default_parent(self):
        old = ProjectDefinition.model_validate(project([node("topic"), node("old-chapter", "chapter")]))
        self.assertEqual(old.ancestors("topic"), [])
        for make in (example_project, tree_project, traversal_project):
            with self.subTest(project=make.__name__):
                original = make().model_dump_json(exclude_none=True)
                loaded = ProjectDefinition.model_validate_json(original)
                self.assertEqual(loaded.model_dump_json(exclude_none=True), original)
                self.assertTrue(all(item.parent_id is None for region in loaded.regions for item in region.nodes))

    def test_rejects_bad_references_and_level_order(self):
        cases = [
            ("missing", [node("topic", "leaf", "missing")], "does not exist"),
            ("self", [node("topic", "leaf", "topic")], "own parent"),
            ("same rank", [node("a", "section"), node("b", "section", "a")], "higher level"),
            ("inverted rank", [node("topic"), node("section", "section", "topic")], "higher level"),
            ("domain parent", [node("world", "domain"), node("b", "domain", "world")], "Domain node"),
        ]
        for label, nodes, message in cases:
            with self.subTest(case=label), self.assertRaisesRegex(ValidationError, message):
                ProjectDefinition.model_validate(project(nodes))

    def test_rejects_two_and_three_node_cycles(self):
        cycles = [
            [node("a", "section", "b"), node("b", "section", "a")],
            [node("a", "chapter", "c"), node("b", "section", "a"), node("c", "leaf", "b")],
        ]
        for nodes in cycles:
            with self.subTest(length=len(nodes)), self.assertRaisesRegex(ValidationError, "contains a cycle"):
                ProjectDefinition.model_validate(project(nodes))


class HierarchyMigrationTests(unittest.TestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.database = Path(temporary.name) / "知洲 study.sqlite3"
        self.backups = Path(temporary.name) / "迁移备份"
        self.store = Store(self.database)
        self.store.initialize()

    def insert(self, project_id, data):
        original = json.dumps(data, ensure_ascii=False, indent=3) + "\r\n  "
        with self.store.connection() as db:
            db.execute("INSERT INTO projects (id,title,format,definition) VALUES (?,?,?,?)",
                       (project_id, data["title"], "pdf", original))
        return original

    def stored(self, project_id):
        with self.store.connection() as db:
            return db.execute("SELECT CAST(definition AS BLOB) FROM projects WHERE id = ?", (project_id,)).fetchone()[0]

    def invoke(self, *args):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = main(["--db", str(self.database), *map(str, args)])
        return code, out.getvalue(), err.getvalue()

    def test_dry_run_migration_backup_and_exact_rollback(self):
        data = project([node("world", "domain"), node("chapter", "chapter"),
                        node("section", "section"), node("topic")])
        data["exploration_map"] = branch("route", ["world"], branch("part", ["chapter"],
                                        branch("section-route", ["section"], branch("end", ["topic"]))))
        data["extra"] = {"future_field": "原有扩展字段。"}
        untouched = self.insert("untouched", deepcopy(data))
        original = self.insert("target", data)
        options = ("--project-id", "target", "--backup-dir", self.backups)

        code, out, err = self.invoke(*options, "--dry-run")
        self.assertEqual((code, err), (0, ""))
        self.assertIn("target: topic → section", out)
        self.assertEqual(self.stored("target"), original.encode("utf-8"))
        self.assertFalse(self.backups.exists())

        code, out, err = self.invoke(*options)
        self.assertEqual((code, err), (0, ""))
        self.assertIn("迁移前备份", out)
        raw = json.loads(self.stored("target"))
        migrated = ProjectDefinition.model_validate(raw)
        self.assertEqual([n.id for n in migrated.ancestors("topic")], ["world", "chapter", "section"])
        self.assertEqual(raw["extra"], data["extra"])
        self.assertEqual(raw["exploration_map"], data["exploration_map"])
        self.assertEqual(self.stored("untouched"), untouched.encode("utf-8"))
        backup, = self.backups.glob("*.json")
        snapshot = json.loads(backup.read_text(encoding="utf-8"))
        self.assertEqual(snapshot["projects"][0]["definition_before"], original)
        self.assertEqual(self.invoke(*options)[0], 0)
        self.assertEqual(list(self.backups.glob("*.json")), [backup])

        code, out, err = self.invoke("--rollback", backup)
        self.assertEqual((code, err), (0, ""))
        self.assertIn("已恢复 1 个项目", out)
        self.assertEqual(self.stored("target"), original.encode("utf-8"))
        self.assertEqual(self.stored("untouched"), untouched.encode("utf-8"))
        self.assertEqual(self.invoke("--rollback", backup)[0], 0)

    def test_region_inference_preserves_explicit_links_and_ambiguous_or_flat_nodes(self):
        raw = project([node("world", "domain"), node("part-a", "chapter"), node("part-b", "chapter"),
                       node("explicit", "section", "world"), node("missing", "section")])
        flat = json.dumps(project([node("a"), node("b")]), ensure_ascii=False, indent=2)
        migrated, links = plan_definition(json.dumps(raw))
        self.assertEqual(links, {"part-a": "world", "part-b": "world"})
        result = ProjectDefinition.model_validate_json(migrated)
        self.assertEqual([n.id for n in result.ancestors("explicit")], ["world"])
        self.assertEqual(result.ancestors("missing"), [])
        self.assertEqual(plan_definition(flat), (flat, {}))

    def test_invalid_batch_does_not_write_other_projects_or_create_backup(self):
        original = self.insert("a", project([node("world", "domain"), node("topic")]))
        self.insert("b", project([node("topic", "leaf", "unknown")]))
        code, _, err = self.invoke("--project-id", "a", "--project-id", "b", "--backup-dir", self.backups)
        self.assertEqual(code, 1)
        self.assertIn("does not exist", err)
        self.assertFalse(self.backups.exists())
        self.assertEqual(self.stored("a"), original.encode("utf-8"))

    def test_rollback_preserves_subsequent_edits_and_leaves_batch_atomic(self):
        data = project([node("world", "domain"), node("topic")])
        self.insert("a", data)
        self.insert("b", data)
        self.assertEqual(self.invoke("--project-id", "a", "--project-id", "b", "--backup-dir", self.backups)[0], 0)
        backup, = self.backups.glob("*.json")
        first_migrated = self.stored("a")
        edited = json.loads(self.stored("b"))
        edited["description"] = "迁移后编辑。"
        with self.store.connection() as db:
            db.execute("UPDATE projects SET definition = ? WHERE id = 'b'", (json.dumps(edited, ensure_ascii=False),))
        second_edited = self.stored("b")
        code, _, err = self.invoke("--rollback", backup)
        self.assertEqual(code, 1)
        self.assertIn("在迁移后已更改", err)
        self.assertEqual(self.stored("a"), first_migrated)
        self.assertEqual(self.stored("b"), second_edited)


class HierarchyOutlineTests(unittest.TestCase):
    def setUp(self):
        self.materials = [MaterialRecord("slides", "树.pdf", "pdf", [SourcePage(number=1, text="树的分类。")])]

    def outline(self, nodes):
        return project(nodes)

    def test_accepts_generated_levels_and_backward_compatible_flat_outline(self):
        raw = self.outline([node("root", "domain"), node("chapter", "chapter", "root"),
                            node("section", "section", "chapter"), node("leaf", None, "section"), node("flat")])
        with patch("backend.knowterra.model.complete", return_value=json.dumps(raw)) as request:
            result = generate_project(Settings(), self.materials)
        request.assert_called_once()
        self.assertEqual([item.id for item in result.ancestors("leaf")], ["root", "chapter", "section"])
        self.assertEqual(result.ancestors("flat"), [])
        prompt = request.call_args.args[1][0]["content"]
        self.assertIn("parent_id", prompt)
        self.assertIn("domain 洲、chapter 章、section 节、leaf 知识点", prompt)

    def test_clears_invalid_links_without_retrying_or_erasing_legal_links(self):
        raw = self.outline([node("world", "domain", "chapter"), node("chapter", "chapter", "world"),
                            node("a", "section", "b"), node("b", "section", "a"),
                            node("loop", "leaf", "loop"), node("missing", "leaf", "unknown")])
        raw["regions"].append({"id": "next", "title": "局部结构", "summary": "另一展示组。",
                               "nodes": [node("inverted", "chapter", "a"), node("legal", "leaf", "chapter"),
                                         node("bad-type", "leaf", {"id": "chapter"}), node("bad-level", ["leaf"])]})
        with (patch("backend.knowterra.model.complete", return_value=json.dumps(raw)) as request,
              self.assertLogs("backend.knowterra.model", level="WARNING") as logs):
            result = generate_project(Settings(), self.materials)
        request.assert_called_once()
        self.assertEqual([item.id for item in result.ancestors("legal")], ["world", "chapter"])
        for key in ("world", "a", "b", "loop", "missing", "inverted", "bad-type", "bad-level"):
            self.assertEqual(result.ancestors(key), [])
        self.assertEqual(len(logs.output), 8)

    def test_keeps_strict_rejection_of_unknown_sources_and_invalid_edges(self):
        data = self.outline([node("topic", "leaf", "missing")])
        cases = [
            {**data, "edges": [{"source": "topic", "target": "missing", "label": "先修"}]},
            project([{**data["regions"][0]["nodes"][0], "source_pages": [33]}]),
        ]
        for draft in cases:
            with self.subTest(draft=draft), patch("backend.knowterra.model.complete", return_value=json.dumps(draft)) as request:
                with self.assertRaises(ModelError):
                    generate_project(Settings(), self.materials)
                self.assertEqual(request.call_count, 2)
