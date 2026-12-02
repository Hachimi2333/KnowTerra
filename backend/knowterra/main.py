from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from .documents import MAX_UPLOAD_BYTES, DocumentError, extract_document
from .example import EXAMPLE_ID
from .model import ROOT, ModelError, Settings, generate_world, tutor_answer, tutor_context
from .schema import ChatRequest, ProgressRequest, WorldDefinition
from .store import Store


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_environment()
    store = Store(settings.database)

    @asynccontextmanager
    async def lifespan(_app):
        await run_in_threadpool(store.initialize)
        yield

    app = FastAPI(title="KnowTerra API", lifespan=lifespan)

    def get_world(world_id):
        row = store.get(world_id)
        if row is None:
            raise HTTPException(404, "找不到这个知识世界。")
        return row

    def definition_of(row):
        return WorldDefinition.model_validate_json(row["definition"])

    def get_node(definition, node_id):
        for region in definition.regions:
            for node in region.nodes:
                if node.id == node_id:
                    return node, region
        raise HTTPException(404, "找不到这个知识节点。")

    def world_payload(row):
        definition = definition_of(row)
        data = definition.model_dump(mode="json")
        for region in data["regions"]:
            for node in region["nodes"]:
                if node["quiz"]:
                    node["quiz"].pop("answer_index")
                    node["quiz"].pop("explanation")
        return {
            **data, "id": row["id"], "filename": row["filename"], "format": row["format"],
            "created_at": row["created_at"], "progress": store.progress(row["id"]),
        }

    @app.get("/api/status")
    def status():
        return {"model_configured": settings.configured, "example_id": EXAMPLE_ID}

    @app.get("/api/worlds")
    def worlds():
        return [dict(row) for row in store.list()]

    @app.get("/api/worlds/{world_id}")
    def world(world_id: str):
        return world_payload(get_world(world_id))

    @app.post("/api/worlds", status_code=201)
    async def upload(file: UploadFile = File(...)):
        filename = Path((file.filename or "").replace("\\", "/")).name[:250]
        try:
            contents = await file.read(MAX_UPLOAD_BYTES + 1)
        finally:
            await file.close()
        if len(contents) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "课件超过 12 MB，请缩减文件或分段上传。")
        try:
            kind, pages = await run_in_threadpool(extract_document, filename, contents)
            definition = await run_in_threadpool(generate_world, settings, filename, pages)
        except DocumentError as error:
            raise HTTPException(422, str(error)) from error
        except ModelError as error:
            raise HTTPException(error.status, str(error)) from error
        world_id = await run_in_threadpool(store.create, definition, filename, kind, pages)
        return await run_in_threadpool(lambda: world_payload(get_world(world_id)))

    @app.get("/api/worlds/{world_id}/sources/{number}")
    def source(world_id: str, number: int):
        row = get_world(world_id)
        for page in store.pages(row):
            if page.number == number:
                return {**page.model_dump(), "filename": row["filename"], "format": row["format"]}
        raise HTTPException(404, "这个来源没有可阅读的文字。")

    @app.post("/api/worlds/{world_id}/nodes/{node_id}/progress")
    def progress(world_id: str, node_id: str, request: ProgressRequest):
        node, _ = get_node(definition_of(get_world(world_id)), node_id)
        if request.action == "mark" and node.quiz:
            raise HTTPException(422, "完成这个节点的测验后即可点亮。")
        if request.action != "answer":
            return {"progress": store.update_progress(world_id, node_id, request.action)}
        quiz = node.quiz
        if quiz is None or request.option is None or request.option >= len(quiz.options):
            raise HTTPException(422, "请选择有效的测验选项。")
        correct = quiz.answer_index == request.option
        state = store.update_progress(world_id, node_id, request.action, correct, request.option)
        return {"progress": state, "correct": correct, "explanation": quiz.explanation if correct else ""}

    @app.post("/api/worlds/{world_id}/chat")
    def chat(world_id: str, request: ChatRequest):
        row = get_world(world_id)
        definition = definition_of(row)
        region = None
        node = None
        if request.node_id:
            node, region = get_node(definition, request.node_id)
        elif request.region_id:
            region = next((item for item in definition.regions if item.id == request.region_id), None)
            if not region:
                raise HTTPException(404, "找不到这个知识区域。")
        preferred = set(node.source_pages) if node else set()
        if region and not preferred:
            preferred = {number for item in region.nodes for number in item.source_pages}
        pages = tutor_context(store.pages(row), request.question, preferred)
        try:
            return tutor_answer(settings, definition.title, region.title if region else "世界总览", node, pages, request)
        except ModelError as error:
            raise HTTPException(error.status, str(error)) from error

    frontend = ROOT / "frontend" / "dist"
    if frontend.is_dir():
        app.mount("/", StaticFiles(directory=frontend, html=True), name="frontend")
    return app


app = create_app()
