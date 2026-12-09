"""Export final pages, text and original image paths for human inspection."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import random
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.accept_step2 import CASES
from scripts.lesson_cost import COST_COLUMNS, cost_cells, lesson_cost, recorded_attempts


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def render_page(page, images):
    yield f"# {page['title']}"
    yield page["introduction"]
    if page.get("claim"):
        yield f"本页判断 · {page['claim']}"
    for block in page["blocks"]:
        yield f"## {block['title']}"
        if block.get("latex"):
            yield f"$$\n{block['latex']}\n$$"
        if block.get("text"):
            yield block["text"]
        for step in [*block.get("steps", []), *block.get("items", [])]:
            yield f"- **{step['title']}** — {step['text']}"
        for question in (block, block.get("prediction") or {}):
            if question.get("question"):
                yield question["question"]
                yield "\n".join(f"- {option}" for option in question.get("options", []))
                if question.get("explanation"):
                    yield "答题解析 · " + question["explanation"]
        if block.get("children"):
            yield "\n".join(f"- {node} · {', '.join(str(child) if child is not None else '空' for child in children)}"
                            for node, children in block["children"].items())
    if code := page.get("code"):
        yield "```\n" + code["text"] + "\n```"
        for note in code.get("notes", []):
            yield f"- 第 {note['line']} 行 · {note['detail']}"
    for image in page.get("images", []):
        yield image["caption"]
        for note in image.get("notes", []):
            yield f"- {note['label']} · {note['detail']}"
    if images:
        yield "## 课件原图路径"
    for image in images:
        title = f"{image['material_id']} 第 {image['page']} 页"
        yield f"- [{title}](<{image['path']}>)" if image["exists"] else f"- {title} · 缺少图片文件"


def sources(page, assets, project):
    refs = [*page["sources"], *(image["source"] for image in page.get("images", []))]
    if code := page.get("code"):
        refs.append(code["source"])
    unique = {(ref["material_id"], ref["page"]): ref for ref in refs}
    return [
        {**ref, "path": (path := assets / project / ref["material_id"] / f"{ref['page']}.png").as_posix(),
         "exists": path.is_file()}
        for ref in unique.values()
    ]


def export(output, runs, assets, seed):
    chosen = {}
    for name in CASES:
        matches = [run for run in runs if (run / f"{name}-lesson.json").is_file()]
        if len(matches) != 1:
            raise ValueError(f"{name} 需要恰好一份可追溯的最终成稿")
        chosen[name] = matches[0]
        if len(read(matches[0] / f"{name}-lesson.json")["pages"]) < 4:
            raise ValueError(f"{name} 只有不到四页，无法按指定样本量抽检")
    output.mkdir(parents=True, exist_ok=False)
    rng = random.Random(seed)
    manifest = {"seed": seed, "lessons": {}}
    index = ["# 三节闭合与抽检包", "", "按冻结轮次汇总，每节四页按固定种子抽样。",
             "", "| 节点 | 验收提交 | 进入写页 | 状态 | " + COST_COLUMNS + " |",
             "|---|---|---|---|---:|---:|---|"]
    entries = []
    for name, (project, node_id) in CASES.items():
        run = chosen[name]
        lesson_file = run / f"{name}-lesson.json"
        lesson = read(lesson_file)
        result = read(run / f"{name}.json")
        cost = result.get("cost") or lesson_cost(result, recorded_attempts(run, node_id))
        index.append("| " + " | ".join([
            name, result["commit"][:7], "是" if result["entered_writing"] else "否",
            lesson["status"], *cost_cells(cost),
        ]) + " |")
        directory = output / name
        directory.mkdir()
        indices = sorted(rng.sample(range(len(lesson["pages"])), 4))
        sampled = []
        for i in indices:
            page = lesson["pages"][i]
            key = f"{i + 1:02d}-{page['id']}"
            images = sources(page, assets, project)
            (directory / f"{key}.json").write_text(json.dumps(page, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            (directory / f"{key}.md").write_text("\n\n".join(render_page(page, images)) + "\n", encoding="utf-8")
            json_path, md_path = f"{name}/{key}.json", f"{name}/{key}.md"
            sampled.append({"page_id": page["id"], "json": json_path, "rendered_text": md_path, "images": images})
            entries.append(f"- {name} · {page['id']} · [JSON]({json_path}) · [渲染文本]({md_path})")
        manifest["lessons"][name] = {"commit": result["commit"], "status": lesson["status"],
                                      "source_json": lesson_file.resolve().as_posix(),
                                      "source_sha256": sha256(lesson_file.read_bytes()).hexdigest(),
                                      "cost": cost, "samples": sampled}
    (output / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (output / "index.md").write_text("\n".join(index + ["", "## 抽检页", "", *entries, ""]), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("runs", type=Path, nargs="+")
    parser.add_argument("--assets", type=Path, default=Path(".data/course-assets"))
    parser.add_argument("--seed", type=int, default=11)
    args = parser.parse_args()
    export(args.output, args.runs, args.assets.resolve(), args.seed)


if __name__ == "__main__":
    main()
