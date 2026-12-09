"""Run one Step 2 MaaS acceptance batch and retain every completion locally."""

import argparse
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from functools import wraps
import json
import logging
from pathlib import Path
import subprocess
import sys
import traceback
from time import monotonic
from threading import Lock, local, settrace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.knowterra import lesson_generation as generation, lesson_script, model
from backend.knowterra.schema import ProjectDefinition
from backend.knowterra.store import Store

CASES = {
    "seq_order": ("1e74335b1c1448359b64f1d210260ed7", "seq_order"),
    "child_sibling": ("tree-representation", "child-sibling"),
    "traversal_leaves": ("binary-tree-traversal", "traversal-leaves"),
}


def save(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def assert_frozen(commit):
    actual = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    clean = subprocess.run(["git", "diff", "--quiet", "HEAD", "--"], check=False).returncode == 0
    if actual != commit or not clean:
        raise SystemExit(f"Online acceptance requires a clean frozen commit {commit}, found {actual}.")


def capture(name, output, commit):
    settings = replace(model.Settings.from_environment(), scripted_lessons=True)
    project_id, node_id = CASES[name]
    store = Store(settings.database)
    definition = ProjectDefinition.model_validate_json(store.get_project(project_id)["definition"])
    nodes = {node.id: node for region in definition.regions for node in region.nodes}
    node = nodes[node_id].model_copy(update={"lesson": None})
    related = sorted({edge.target if edge.source == node_id else edge.source for edge in definition.edges
                      if node_id in {edge.source, edge.target}})
    neighbors = {item: nodes[item].title for item in related}
    claims = {item: nodes[item].lesson.goal for item in related if nodes[item].lesson and nodes[item].lesson.goal}
    materials = store.list_material_records(project_id)
    assert_frozen(commit)
    directory = output / "drafts" / node_id
    directory.mkdir(parents=True)
    cache = []

    class CacheHandler(logging.Handler):
        def emit(self, record):
            message = record.getMessage()
            if message.startswith("lesson_evidence "):
                cache.append(message)

    handler = CacheHandler()
    generation.logger.addHandler(handler)
    generation.logger.setLevel(logging.INFO)
    attempt_counts = Counter()
    records = []
    entered_writing = False
    context = {}
    active = local()
    lock = Lock()

    def capture_complete(original, script=False):
        @wraps(original)
        def call(config, messages):
            prompt = messages[0]["content"]
            phase = "script-0" if script else (
                "evidence-0" if prompt.startswith(generation.EXTRACTION) else context.get("page", "practice-0")
            )
            with lock:
                attempt_counts[phase] += 1
                number = attempt_counts[phase]
            path = directory / f"{phase}-attempt{number}.json"
            metadata = {"stage": phase, "model": config.model, "commit": commit, "rules": [],
                        **(context if not script and "page" in context else {})}
            if phase == "practice-0":
                metadata["request"] = {"system": prompt, "input": messages[1]["content"]}
            active.draft = (path.with_suffix(".meta.json"), metadata)
            start = monotonic()
            try:
                content = original(config, messages)
                save(path, {"response": content})
                return content
            except Exception as error:
                metadata["transport_error"] = str(error)
                save(path, {"response": None, "transport_error": str(error)})
                raise
            finally:
                metadata["elapsed_ms"] = round((monotonic() - start) * 1000)
                save(*active.draft)
                records.append(metadata)
        return call

    def capture_page(original):
        @wraps(original)
        def page(settings, node, script, beat, previous, **kwargs):
            nonlocal entered_writing
            entered_writing = True
            context.update(
                page=f"{beat.action}-{kwargs['number']}", beat=beat.model_dump(mode="json"), number=kwargs["number"],
                node=node.model_dump(mode="json", exclude={"lesson"}), goal=script.claim, next_node_id=script.next_node_id,
                snippets=[[material, page, text] for (material, page), text in kwargs["snippets"].items()],
                images=[list(ref) for ref in kwargs["images"]], neighbors=kwargs["neighbors"],
                claims=kwargs.get("neighbor_claims") or {}, prior=[p.model_dump(mode="json") for p in kwargs["prior"]],
            )
            try:
                return original(settings, node, script, beat, previous, **kwargs)
            finally:
                context.clear()
        return page

    def trace(frame, event, arg):
        if event == "call":
            if frame.f_code.co_name not in {"generate_script", "generate_page", "extract_plan",
                                           "_repair_practice_question", "_generate_scripted_practice"}:
                return None
            return trace
        if event == "exception" and getattr(active, "draft", None) is not None:
            error = arg[1]
            if isinstance(error, (ValueError, model.ModelError)):
                path, info = active.draft
                reason = str(error)
                if reason not in info["rules"]:
                    info["rules"].append(reason)
                    if frame.f_code.co_name == "_generate_scripted_practice":
                        info["traceback"] = "".join(traceback.format_exception(*arg))
                    save(path, info)
        return trace

    start = monotonic()
    try:
        with (
            patch.object(generation, "complete", capture_complete(generation.complete)),
            patch.object(lesson_script, "complete", capture_complete(lesson_script.complete, script=True)),
            patch.object(generation, "generate_page", capture_page(generation.generate_page)),
        ):
            sys.settrace(trace)
            settrace(trace)
            try:
                lesson = generation.generate_lesson(settings, project_id, node, materials, neighbors,
                                                     evidence_store=store, neighbor_claims=claims)
            finally:
                settrace(None)
                sys.settrace(None)
        save(output / f"{name}-lesson.json", lesson.model_dump(mode="json"))
        initial_cache = cache.copy()
        writes = sum("lesson_evidence write " in line for line in cache)
        # Check the real cache lookup a second time locally. No second MaaS run.
        cache.clear()
        with (
            patch.object(generation, "complete", side_effect=AssertionError("evidence cache miss on offline probe")),
            patch.object(generation, "_generate_scripted_lesson", return_value=lesson.model_copy(deep=True)),
        ):
            try:
                generation.generate_lesson(settings, project_id, node, materials, neighbors, evidence_store=store)
            except AssertionError:
                cache.append("offline probe missed; no model request sent")
        pages = [record for record in records if "page" in record and "transport_error" not in record]
        terminal_stage = (None if entered_writing else
                          ("script" if lesson.generation_stats.script_attempts else "evidence"))
        assert_frozen(commit)
        result = {"node": node_id, "title": node.title, "seconds": round(monotonic() - start, 3),
                  "status": lesson.status.value, "entered_writing": entered_writing, "terminal_stage": terminal_stage,
                  "page_requests": len(pages),
                  "page_rejections": sum(bool(record["rules"]) for record in pages),
                  "cache": initial_cache, "offline_probe": cache, "cache_writes": writes,
                  "stats": lesson.generation_stats.model_dump(mode="json"),
                  "draft_count": len(records), "commit": commit}
        save(output / f"{name}.json", result)
        print(name, result["status"], result["page_rejections"], "/", result["page_requests"], flush=True)
    finally:
        generation.logger.removeHandler(handler)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--commit", required=True, help="Full SHA of the frozen acceptance commit")
    args = parser.parse_args()
    assert_frozen(args.commit)
    args.output.mkdir(parents=True, exist_ok=False)
    with ProcessPoolExecutor(max_workers=2) as pool:
        jobs = [pool.submit(capture, node, args.output, args.commit) for node in CASES]
        for job in jobs:
            job.result()
    assert_frozen(args.commit)


if __name__ == "__main__":
    main()
