import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from time import monotonic, sleep
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.knowterra.example import BFS_LAB, CHAIN_LAB
from backend.knowterra.lab import LabBlock
from backend.knowterra.main import create_app
from backend.knowterra.model import Settings
from backend.knowterra.schema import ProjectDefinition, SourcePage
from backend.knowterra.store import MaterialRecord, Store


class LabTests(unittest.TestCase):
    def test_list_relinks_after_a_preview_without_exposing_the_new_pointer(self):
        lab = LabBlock.model_validate(CHAIN_LAB)
        payload = lab.public_payload()
        initial, checkpoint, result = payload["frames"]
        self.assertEqual([node["id"] for node in initial["nodes"]], ["a", "b", "c"])
        self.assertIn({"source": "a", "target": "b"}, checkpoint["links"])
        self.assertIn({"source": "x", "target": "b"}, checkpoint["links"])
        self.assertEqual(checkpoint["checkpoint"]["answer_index"], 1)
        self.assertEqual([node["id"] for node in result["nodes"]], ["a", "x", "b", "c"])
        self.assertNotIn({"source": "a", "target": "b"}, result["links"])
        self.assertNotIn("frames", lab.model_dump())

    def test_bfs_keeps_the_graph_and_never_enqueues_shared_neighbor_twice(self):
        frames = LabBlock.model_validate(BFS_LAB).public_payload()["frames"]
        self.assertEqual(frames[0]["queue"], ["s"])
        self.assertEqual(frames[1]["queue"], ["a", "b"])
        self.assertEqual(frames[2]["queue"], ["b", "c"])
        self.assertEqual(frames[3]["queue"], ["c"])
        self.assertEqual(frames[-1]["visited"], ["s", "a", "b", "c"])
        self.assertTrue(all(frame["links"] == frames[0]["links"] for frame in frames))

    def test_out_of_contract_candidates_are_rejected_without_dropping_data(self):
        cases = [
            (CHAIN_LAB, {"after": "missing"}),
            (CHAIN_LAB, {"options": ["a", "b"]}),
            (CHAIN_LAB, {"links": [{"source": "a", "target": "b"}, {"source": "b", "target": "a"}]}),
            (CHAIN_LAB, {"answer_index": 1}),
            (BFS_LAB, {"kind": "script"}),
            (BFS_LAB, {"links": [{"source": "s", "target": "missing"}]}),
            (BFS_LAB, {"options": [["b", "a"], ["c"]]}),
            (BFS_LAB, {"links": [{"source": "s", "target": "a"}], "predict_after": "b"}),
        ]
        for original, overrides in cases:
            with self.subTest(overrides=overrides):
                data = deepcopy(original)
                data["spec"]["program"].update(overrides)
                with self.assertRaises(ValidationError):
                    LabBlock.model_validate(data)

    def test_real_lesson_routes_keep_reading_when_experiment_is_invalid(self):
        with tempfile.TemporaryDirectory() as temp:
            settings = Settings(database=Path(temp) / "course.sqlite3", url="http://model.invalid/v1", model="mock")
            store = Store(settings.database)
            ref = {"material_id": "slides", "page": 1}
            project = ProjectDefinition.model_validate({
                "title": "链表", "description": "课程",
                "regions": [{"id": "r", "title": "链表", "summary": "插入", "nodes": [{
                    "id": "insert", "title": "单链表插入", "summary": "先接后断", "source_refs": [ref],
                    "lesson": {"pages": [{"id": "lab", "stage": "interact", "title": "插入",
                                           "introduction": "先看旧后继。", "sources": [ref]}]},
                }]}],
            })
            with TestClient(create_app(settings)) as client:
                pid = store.create_project(project, [MaterialRecord("slides", "sample.pptx", "pptx",
                                                                    [SourcePage(number=1, text="先保存旧后继。")])])
                path = f"/api/projects/{pid}/nodes/insert/lesson-job"
                bad = deepcopy(CHAIN_LAB)
                bad["spec"]["program"]["options"] = ["a", "b"]

                def generate(candidate):
                    with patch("backend.knowterra.lab_generation.complete", return_value=json.dumps(candidate)):
                        accepted = client.post(path, params={"experiment": True, "retry": True})
                        self.assertEqual(accepted.status_code, 202, accepted.text)
                        deadline = monotonic() + 5
                        while monotonic() < deadline:
                            job = client.get(path, params={"experiment": True}).json()
                            if job["state"] in {"failed", "ready"}:
                                return job
                            sleep(0.02)
                        self.fail("Experiment job did not finish")

                self.assertEqual(generate(bad)["state"], "failed")
                after_failure = client.get(path).json()
                self.assertEqual(after_failure["state"], "ready")
                lecture = after_failure["project"]["regions"][0]["nodes"][0]["lesson"]["pages"][0]
                self.assertEqual(lecture["introduction"], "先看旧后继。")
                self.assertEqual(lecture["blocks"], [])
                now = generate(CHAIN_LAB)
                self.assertEqual(now["state"], "ready")
                lab = now["project"]["regions"][0]["nodes"][0]["lesson"]["pages"][0]["blocks"][0]
                self.assertEqual(len(lab["frames"]), 3)
                self.assertNotIn("spec", lab)
