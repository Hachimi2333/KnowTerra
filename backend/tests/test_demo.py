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


WORLD = {
    "title": "二叉树课件",
    "description": "关于树和遍历的知识地图。",
    "regions": [{"id": "trees", "title": "树", "summary": "认识树。", "nodes": [{
        "id": "binary-tree", "title": "二叉树", "summary": "每个节点最多两个孩子。",
        "source_pages": [2], "blocks": [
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
            content = WORLD if "[来源 2]" in context else {"unexpected": True}
        elif "太阳" in context:
            content = {"text": "当前课件没有足够信息回答这个问题。", "citations": []}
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

    def test_real_documents_model_protocol_and_restored_progress(self):
        with ThreadingHTTPServer(("127.0.0.1", 0), ModelStub) as provider:
            provider.requests = []
            worker = Thread(target=provider.serve_forever, daemon=True)
            worker.start()
            try:
                settings = Settings(url=f"http://127.0.0.1:{provider.server_port}/v1/", model="qa-model", key="qa-fixture", database=self.database)
                ids = []
                with TestClient(create_app(settings)) as client:
                    for filename, data in [("course.pdf", pdf_fixture()), ("course.pptx", pptx_fixture())]:
                        response = client.post("/api/worlds", files={"file": (filename, data)})
                        self.assertEqual(response.status_code, 201, response.text)
                        world = response.json()
                        world_id = world["id"]
                        ids.append(world_id)
                        base = f"/api/worlds/{world_id}"
                        node = world["regions"][0]["nodes"][0]
                        self.assertEqual(node["source_pages"], [2])
                        self.assertEqual(node["blocks"][1]["items"][1]["title"], "右孩子")
                        self.assertNotIn("answer_index", node["quiz"])
                        self.assertIn("two children", client.get(f"{base}/sources/2").json()["text"])
                        self.assertEqual(client.get(f"{base}/sources/1").status_code, 404)
                        chat = client.post(f"{base}/chat", json={"question": "什么是二叉树？", "node_id": node["id"]})
                        self.assertEqual(chat.json()["citations"], [2])
                        outside = client.post(f"{base}/chat", json={"question": "太阳有多重？", "node_id": node["id"]})
                        self.assertEqual(outside.json()["citations"], [])
                        progress_path = f"{base}/nodes/{node['id']}/progress"
                        self.assertEqual(client.post(progress_path, json={"action": "mark"}).status_code, 422)
                        wrong = client.post(progress_path, json={"action": "answer", "option": 0}).json()
                        self.assertFalse(wrong["progress"]["explored"])
                        right = client.post(progress_path, json={"action": "answer", "option": 1}).json()
                        self.assertTrue(right["progress"]["mastered"])
                        self.assertEqual(right["progress"]["attempts"], 2)
                for path, authorization, request in provider.requests:
                    self.assertEqual(path, "/v1/chat/completions")
                    self.assertEqual(authorization, "Bearer qa-fixture")
                    self.assertEqual(request["model"], "qa-model")
                with TestClient(create_app(settings)) as restarted:
                    for world_id in ids:
                        progress = restarted.get(f"/api/worlds/{world_id}").json()["progress"]["binary-tree"]
                        self.assertTrue(progress["explored"])
                        self.assertEqual(progress["selected_option"], 1)
            finally:
                provider.shutdown()
                worker.join()

    def test_offline_example_and_useful_errors(self):
        with TestClient(create_app(Settings(database=self.database))) as client:
            status = client.get("/api/status").json()
            self.assertFalse(status["model_configured"])
            base = f"/api/worlds/{status['example_id']}"
            world = client.get(base).json()
            self.assertEqual(world["format"], "example")
            mark = client.post(f"{base}/nodes/merge/progress", json={"action": "mark"}).json()["progress"]
            self.assertTrue(mark["explored"])
            self.assertFalse(mark["mastered"])
            self.assertEqual(client.post(f"{base}/chat", json={"question": "你好"}).status_code, 503)
            no_text = client.post("/api/worlds", files={"file": ("blank.pdf", pdf_fixture(with_text=False))})
            self.assertEqual(no_text.status_code, 422)
            self.assertIn("未找到可提取的文字", no_text.json()["detail"])
            no_model = client.post("/api/worlds", files={"file": ("course.pptx", pptx_fixture())})
            self.assertEqual(no_model.status_code, 503)
            self.assertEqual(len(client.get("/api/worlds").json()), 1)

        with closing(sqlite3.connect(self.database)) as db, db:
            row = db.execute("SELECT definition FROM worlds WHERE format = 'example'").fetchone()
            legacy = json.loads(row[0])
            legacy["regions"][0]["nodes"][0]["blocks"] = [{"type": "text", "title": "概念导读", "text": "旧示例。"}]
            db.execute("UPDATE worlds SET definition = ? WHERE format = 'example'", (json.dumps(legacy),))

        with TestClient(create_app(Settings(database=self.database))) as restarted:
            refreshed = restarted.get(base).json()
            self.assertEqual(refreshed["regions"][0]["nodes"][0]["blocks"][0]["title"], "原理与方法")
            self.assertTrue(refreshed["progress"]["merge"]["explored"])


if __name__ == "__main__":
    unittest.main()
