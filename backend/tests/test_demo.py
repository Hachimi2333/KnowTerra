import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread

from fastapi.testclient import TestClient
from pptx import Presentation
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from backend.knowterra.main import create_app
from backend.knowterra.model import Settings


def pdf_fixture(with_text=True):
    writer = PdfWriter()
    writer.add_blank_page(400, 300)
    page = writer.add_blank_page(400, 300)
    if with_text:
        font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})})
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 180 Td (A binary tree can have two children.) Tj ET")
        page[NameObject("/Contents")] = stream
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def pptx_fixture():
    presentation = Presentation()
    presentation.slides.add_slide(presentation.slide_layouts[6])
    slide = presentation.slides.add_slide(presentation.slide_layouts[0])
    slide.shapes.title.text = "A binary tree can have two children."
    output = BytesIO()
    presentation.save(output)
    return output.getvalue()


def make_world(source_pages):
    return {
        "title": "二叉树工程",
        "description": "关于树和遍历的知识图谱。",
        "regions": [{"id": "trees", "title": "树", "summary": "认识树。", "nodes": [{
            "id": "binary-tree", "title": "二叉树", "summary": "每个节点最多两个孩子。",
            "source_pages": source_pages, "blocks": [
                {"type": "text", "title": "定义", "text": "二叉树的子节点数量有上限。"},
                {"type": "diagram", "title": "子节点的位置", "layout": "compare", "items": [
                    {"title": "左孩子", "text": "占用左侧位置。"},
                    {"title": "右孩子", "text": "占用右侧位置。"},
                ]},
            ],
            "quiz": {"question": "最多有几个孩子？", "options": ["1 个", "2 个"], "answer_index": 1, "explanation": "每个节点最多两个孩子。"},
        }]}],
    }


class ModelStub(BaseHTTPRequestHandler):
    def do_POST(self):
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.server.requests.append((self.path, self.headers.get("Authorization"), request))
        messages = request["messages"]
        context = messages[-1]["content"]
        if "教育内容编辑" in messages[0]["content"]:
            if "[来源 1｜" in context and "[来源 2｜" in context:
                content = make_world([1, 2])
            elif "[来源 2]" in context:
                content = make_world([2])
            else:
                content = {"unexpected": True}
        elif "太阳" in context:
            content = {"text": "当前资料没有足够信息回答这个问题。", "citations": []}
        elif "[来源 1｜" in context:
            content = {"text": "二叉树的每个节点最多有两个孩子。", "citations": [1, 2, 99]}
        else:
            content = {"text": "二叉树的每个节点最多有两个孩子。", "citations": [2, 99, 2]}
        reply = json.dumps({"choices": [{"message": {"content": json.dumps(content, ensure_ascii=False)}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(reply)))
        self.end_headers()
        self.wfile.write(reply)

    def log_message(self, *_):
        pass


class DemoTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.database = Path(temp.name) / "local.sqlite3"

    def test_projects_multi_materials_sessions_and_restored_state(self):
        with ThreadingHTTPServer(("127.0.0.1", 0), ModelStub) as provider:
            provider.requests = []
            worker = Thread(target=provider.serve_forever, daemon=True)
            worker.start()
            try:
                settings = Settings(url=f"http://127.0.0.1:{provider.server_port}/v1/", model="qa-model", key="qa-fixture", database=self.database)
                ids = []
                with TestClient(create_app(settings)) as client:
                    for filename, data in [("course.pdf", pdf_fixture()), ("course.pptx", pptx_fixture())]:
                        response = client.post("/api/projects", files=[("files", (filename, data))])
                        self.assertEqual(response.status_code, 201, response.text)
                        project = response.json()
                        project_id = project["id"]
                        ids.append(project_id)
                        base = f"/api/projects/{project_id}"
                        mat_id = project["materials"][0]["id"]
                        node = project["regions"][0]["nodes"][0]
                        self.assertEqual(node["source_refs"], [{"material_id": mat_id, "page": 2}])
                        self.assertEqual(node["blocks"][1]["items"][1]["title"], "右孩子")
                        self.assertNotIn("answer_index", node["quiz"])
                        self.assertIn("two children", client.get(f"{base}/materials/{mat_id}/pages/2").json()["text"])
                        self.assertEqual(client.get(f"{base}/materials/{mat_id}/pages/1").status_code, 404)
                        self.assertEqual(len(client.get(f"{base}/materials/{mat_id}").json()["pages"]), 1)

                        session = client.post(f"{base}/sessions").json()
                        session_id = session["id"]
                        chat = client.post(
                            f"{base}/sessions/{session_id}/messages",
                            json={"question": "什么是二叉树？", "node_id": node["id"]},
                        ).json()
                        self.assertEqual(chat["assistant_message"]["citations"][0]["page"], 2)
                        self.assertEqual(chat["session"]["title"], "什么是二叉树？")

                        outside = client.post(
                            f"{base}/sessions/{session_id}/messages",
                            json={"question": "太阳有多重？", "node_id": None},
                        ).json()
                        self.assertEqual(outside["assistant_message"]["citations"], [])
                        self.assertIsNone(outside["user_message"]["node_id"])

                        progress_path = f"{base}/nodes/{node['id']}/progress"
                        self.assertEqual(client.post(progress_path, json={"action": "mark"}).status_code, 422)
                        wrong = client.post(progress_path, json={"action": "answer", "option": 0}).json()
                        self.assertFalse(wrong["progress"]["explored"])
                        right = client.post(progress_path, json={"action": "answer", "option": 1}).json()
                        self.assertTrue(right["progress"]["mastered"])
                        self.assertEqual(right["progress"]["attempts"], 2)

                    stream_res = client.post(
                        "/api/projects/stream",
                        data={"title": "多资料联合工程"},
                        files=[
                            ("files", ("part1.pdf", pdf_fixture())),
                            ("files", ("part2.pptx", pptx_fixture())),
                        ],
                    )
                    self.assertEqual(stream_res.status_code, 200)
                    events = [
                        json.loads(line[6:])
                        for line in stream_res.text.splitlines()
                        if line.startswith("data: ")
                    ]
                    self.assertEqual([evt["stage"] for evt in events[:3]], ["extracting", "extracting", "generating"])
                    self.assertEqual(events[-1]["stage"], "done")
                    multi_project = events[-1]["project"]
                    self.assertEqual(multi_project["title"], "多资料联合工程")
                    self.assertEqual(len(multi_project["materials"]), 2)
                    ids.append(multi_project["id"])

                for path, authorization, request in provider.requests:
                    self.assertEqual(path, "/v1/chat/completions")
                    self.assertEqual(authorization, "Bearer qa-fixture")
                    self.assertEqual(request["model"], "qa-model")

                with TestClient(create_app(settings)) as restarted:
                    for project_id in ids[:2]:
                        loaded = restarted.get(f"/api/projects/{project_id}").json()
                        progress = loaded["progress"]["binary-tree"]
                        self.assertTrue(progress["explored"])
                        self.assertEqual(progress["selected_option"], 1)
                        sessions = restarted.get(f"/api/projects/{project_id}/sessions").json()
                        self.assertEqual(len(sessions), 1)
                        detail = restarted.get(f"/api/projects/{project_id}/sessions/{sessions[0]['id']}").json()
                        self.assertEqual(len(detail["messages"]), 4)
            finally:
                provider.shutdown()
                worker.join()

    def test_tree_exploration_covers_source_and_persists_leaf_progress(self):
        base = "/api/projects/tree-representation"
        with TestClient(create_app(Settings(database=self.database))) as client:
            project = client.get(base).json()
            root = project["exploration_map"]
            self.assertEqual(root["children"][1]["children"][0]["node_ids"],
                             ["sentinel", "binary-search", "decision-tree"])
            covered = {
                ref["page"]
                for region in project["regions"]
                for node in region["nodes"]
                for ref in node["source_refs"]
            }
            self.assertEqual(covered, set(range(1, 18)))
            material_id = project["materials"][0]["id"]
            for page in covered:
                self.assertEqual(client.get(f"{base}/materials/{material_id}/pages/{page}").status_code, 200)
            progress_url = f"{base}/nodes/child-sibling/progress"
            self.assertFalse(client.post(progress_url, json={"action": "open"}).json()["progress"]["explored"])
            self.assertFalse(client.post(progress_url, json={"action": "answer", "option": 1}).json()["progress"]["explored"])
            self.assertTrue(client.post(progress_url, json={"action": "answer", "option": 0}).json()["progress"]["mastered"])

        with TestClient(create_app(Settings(database=self.database))) as client:
            self.assertTrue(client.get(base).json()["progress"]["child-sibling"]["explored"])

    def test_lesson_practice_returns_feedback_and_preserves_sets(self):
        base = "/api/projects/tree-representation"
        practice = f"{base}/nodes/binary-search/practice"
        with TestClient(create_app(Settings(database=self.database))) as client:
            project = client.get(base).json()
            node = next(node for region in project["regions"] for node in region["nodes"]
                        if node["id"] == "binary-search")
            self.assertEqual(len(node["lesson"]["pages"]), 4)
            self.assertNotIn("practice", node["lesson"])
            first = client.get(f"{practice}/0").json()
            self.assertEqual(len(first["questions"]), 3)
            self.assertNotIn("answer_index", first["questions"][0])
            self.assertNotIn("option_feedback", first["questions"][1])
            self.assertEqual(client.post(f"{practice}/0", json={"options": [0]}).status_code, 422)
            result = client.post(f"{practice}/0", json={"options": [0, 0, 0]}).json()
            self.assertEqual(result["result"][0]["review_page"], "condition")
            self.assertIn("mid+1", result["result"][1]["diagnosis"])
            self.assertEqual(result["result"][1]["review_page"], "success")
            self.assertFalse(result["progress"]["explored"])
            next_set = client.get(f"{practice}/1").json()
            self.assertNotEqual(first["questions"], next_set["questions"])
            self.assertTrue(client.post(f"{practice}/1", json={"options": [1, 2, 0]}).json()["progress"]["mastered"])
            self.assertEqual(client.get(f"{practice}/2").status_code, 404)

        with TestClient(create_app(Settings(database=self.database))) as client:
            self.assertEqual(client.get(f"{practice}/0").json()["result"][0]["selected_option"], 0)
            self.assertTrue(client.get(f"{practice}/1").json()["result"][0]["correct"])

    def test_offline_example_errors_and_legacy_migration(self):
        with TestClient(create_app(Settings(database=self.database))) as client:
            status = client.get("/api/status").json()
            self.assertFalse(status["model_configured"])
            base = f"/api/projects/{status['example_id']}"
            project = client.get(base).json()
            self.assertEqual(project["format"], "example")
            self.assertEqual(project["title"], "[演示]数据结构")
            self.assertEqual(project["materials"][0]["filename"], "[演示]数据结构")
            self.assertEqual(client.delete(base).status_code, 422)

            mark = client.post(f"{base}/nodes/merge/progress", json={"action": "mark"}).json()["progress"]
            self.assertTrue(mark["explored"])
            self.assertFalse(mark["mastered"])

            session = client.post(f"{base}/sessions").json()
            self.assertEqual(
                client.post(f"{base}/sessions/{session['id']}/messages", json={"question": "你好"}).status_code,
                503,
            )
            self.assertTrue(client.delete(f"{base}/sessions/{session['id']}").json()["deleted"])

            no_text = client.post("/api/projects", files=[("files", ("blank.pdf", pdf_fixture(with_text=False)))])
            self.assertEqual(no_text.status_code, 422)
            self.assertIn("未找到可提取的文字", no_text.json()["detail"])

            no_model = client.post("/api/projects", files=[("files", ("course.pptx", pptx_fixture()))])
            self.assertEqual(no_model.status_code, 503)
            self.assertEqual(
                {item["id"] for item in client.get("/api/projects").json()},
                {status["example_id"], "tree-representation"},
            )

        legacy_db = self.database.parent / "legacy.sqlite3"
        with closing(sqlite3.connect(legacy_db)) as db, db:
            db.executescript("""
                CREATE TABLE worlds (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    filename TEXT NOT NULL,
                    format TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    definition TEXT NOT NULL,
                    source_pages TEXT NOT NULL
                );
                CREATE TABLE progress (
                    world_id TEXT NOT NULL,
                    node_id TEXT NOT NULL,
                    explored INTEGER NOT NULL DEFAULT 0,
                    mastered INTEGER NOT NULL DEFAULT 0,
                    attempts INTEGER NOT NULL DEFAULT 0,
                    selected_option INTEGER,
                    PRIMARY KEY (world_id, node_id)
                );
            """)
            db.execute(
                "INSERT INTO worlds (id, title, filename, format, definition, source_pages) VALUES (?, ?, ?, ?, ?, ?)",
                (
                    "custom-old",
                    "二叉树工程",
                    "legacy.pdf",
                    "pdf",
                    json.dumps(make_world([2]), ensure_ascii=False),
                    json.dumps([{"number": 2, "text": "Legacy page text"}], ensure_ascii=False),
                ),
            )
            db.execute("INSERT INTO progress VALUES ('custom-old', 'binary-tree', 1, 1, 3, 1)")

        with TestClient(create_app(Settings(database=legacy_db))) as migrated:
            loaded = migrated.get("/api/projects/custom-old").json()
            self.assertEqual(loaded["title"], "二叉树工程")
            self.assertEqual(loaded["materials"][0]["filename"], "legacy.pdf")
            self.assertTrue(loaded["progress"]["binary-tree"]["mastered"])
            self.assertEqual(loaded["progress"]["binary-tree"]["attempts"], 3)


if __name__ == "__main__":
    unittest.main()
