"""Replay finalized lessons or captured page drafts without calling the model."""

import argparse
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.knowterra.lesson_content import page_issues
from backend.knowterra.lesson_generation import (
    _validate_page_action, _validate_page_media, prepare_page_draft,
)
from backend.knowterra.lesson_quality import validate_page_quality
from backend.knowterra.lesson_script import Beat
from backend.knowterra.model import decode_object
from backend.knowterra.schema import LessonPage, Node


def page_findings(page, prior, node, goal, neighbors, claims):
    raw = page.model_dump()
    findings = [(level, rule, message) for level, rule, _, message in page_issues(
        raw, [item.model_dump() for item in prior], node_title=node.title,
        next_title=neighbors.get(page.next_node_id), next_claim=claims.get(page.next_node_id),
    ) if level in {"P0", "ADVISORY", "DEGRADED"}]
    for check in (
        lambda: _validate_page_action(page, node),
        lambda: validate_page_quality(page, prior, goal, neighbors.get(page.next_node_id),
                                      node_title=node.title, next_claim=claims.get(page.next_node_id)),
    ):
        try:
            for message in check():
                if not any(message in {reason, f"{rule} {reason}"} for _, rule, reason in findings):
                    findings.append(("ADVISORY", "页型建议", message))
        except ValueError as error:
            for message in str(error).split("；"):
                if not any(message in {reason, f"{rule} {reason}"} for _, rule, reason in findings):
                    rule = "claim" if "claim" in message else "页型结构"
                    findings.append(("P0", rule, message))
    return findings


def location(lines, page_id, reason):
    excerpts = re.findall(r"「([^」]+)」", reason)
    for excerpt in excerpts:
        for index, line in enumerate(lines, 1):
            if excerpt in line:
                return index, excerpt
    for index, line in enumerate(lines, 1):
        if re.search(r'"id"\s*:\s*"' + re.escape(page_id) + '"', line):
            return index, line.strip()[:120]
    return 1, next((line.strip()[:120] for line in lines if line.strip()), "")


def replay(path, context):
    source = path.read_text(encoding="utf-8-sig")
    data = json.loads(source)
    sidecar = path.with_suffix(".meta.json")
    meta = json.loads(sidecar.read_text(encoding="utf-8")) if sidecar.is_file() else {}
    if isinstance(data, dict) and "pages" in data:
        pages = []
        for raw in data["pages"]:
            try:
                pages.append(LessonPage.model_validate(raw))
            except ValueError as error:
                yield raw.get("id", path.stem), [("P0", "页结构", str(error))], source
        refs = {(ref.material_id, ref.page): ref for page in pages for ref in page.sources}
        if not pages:
            return
        node = Node(id="replay", title=meta.get("node_title", context.get("title", "未提供知识点标题")), summary="复验微课",
                    source_refs=list(refs.values()) or [{"material_id": "replay", "page": 1}])
        for index, page in enumerate(pages):
            yield page.id, page_findings(page, pages[:index], node, data.get("goal") or "复验微课",
                                        meta.get("neighbors", context.get("neighbors", {})), meta.get("claims", context.get("claims", {}))), source
    elif "beat" in meta:
        raw = data["response"]
        raw = raw if isinstance(raw, str) else json.dumps(raw, ensure_ascii=False)
        beat = Beat.model_validate(meta["beat"])
        node = Node.model_validate(meta["node"])
        prior = [LessonPage.model_validate(page) for page in meta["prior"]]
        snippets = {(mat, page): text for mat, page, text in meta["snippets"]}
        images = {tuple(ref): "" for ref in meta["images"]}
        try:
            page, advisories = prepare_page_draft(decode_object(raw), beat, meta["number"], meta["next_node_id"], snippets)
        except (ValueError, TypeError) as error:
            message = str(error)
            rule = "事实覆盖" if "事实 ID" in message else ("课件出处" if "source" in message else "草稿结构")
            findings = [("P0", rule, message)]
        else:
            findings = page_findings(page, prior, node, meta["goal"], meta["neighbors"], meta["claims"])
            for advisory in advisories:
                rule, _, message = advisory.partition(" ")
                if ("ADVISORY", rule, message) not in findings:
                    findings.append(("ADVISORY", rule, message))
            try:
                _validate_page_media(page, snippets, images, meta["neighbors"], lock_to_page=True)
            except ValueError as error:
                findings.append(("P0", "课件出处", str(error)))
        yield path.stem, findings, raw


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("drafts", type=Path)
    parser.add_argument("--context", type=Path, help="按定稿文件名索引的节点标题和邻居")
    parser.add_argument("--rules", action="store_true", help="附带原文片段和行号")
    args = parser.parse_args()
    paths = sorted(args.drafts.rglob("*.json")) if args.drafts.is_dir() else [args.drafts]
    context = json.loads(args.context.read_text(encoding="utf-8-sig")) if args.context else {}
    total = blocked = 0
    correctness = False
    for path in (path for path in paths if not path.name.endswith(".meta.json")):
        for page, findings, raw in replay(path, context.get(path.stem, {})):
            total += 1
            hard = [(rule, message) for level, rule, message in findings if level == "P0"]
            blocked += bool(hard)
            correctness |= any(rule in {"claim", "事实覆盖", "课件出处"} or
                               "缺少成立条件" in message or "缺少条件或适用边界" in message
                               for rule, message in hard)
            print(f"{path.stem}/{page} {'BLOCK' if hard else 'PASS'}")
            for level, rule, message in findings:
                line, excerpt = location(raw.splitlines(), page, message)
                suffix = f" [行 {line} · {excerpt}]" if args.rules else ""
                print(f"  {level} {rule} {message}{suffix}")
    if not total:
        parser.error("未找到可重放的页面")
    print(f"共 {total} 页，BLOCK {blocked} 页")
    return int(correctness)


if __name__ == "__main__":
    raise SystemExit(main())
