"""Prepare three blinded lessons and calculate a calibration once two ratings arrive."""
import argparse
import csv
import hashlib
import json
import random
import re
import shutil
import sys
from pathlib import Path
from statistics import StatisticsError, correlation, mean

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.knowterra.lesson_quality import normalized_text
from backend.knowterra.model import Settings
from backend.knowterra.quality import RUBRIC, review_pages
from backend.knowterra.schema import QUALITY_DIMENSIONS as DIMENSIONS, Lesson, LessonQuality


def spearman(left, right):
    def ranks(values):
        order = sorted(range(len(values)), key=values.__getitem__)
        result = [0.0] * len(values)
        start = 0
        while start < len(order):
            end = start + 1
            while end < len(order) and values[order[end]] == values[order[start]]:
                end += 1
            for index in order[start:end]:
                result[index] = (start + 1 + end) / 2
            start = end
        return result

    if len(left) != len(right) or len(left) < 2:
        return None
    try:
        return correlation(ranks(left), ranks(right))
    except StatisticsError:
        return None


def _strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for item in value:
            yield from _strings(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            if key not in {"id", "kind", "type", "source", "claim", "latex", "next_node_id"}:
                yield from _strings(item)


def rule_scores(lesson):
    pages = review_pages(lesson)
    texts = {p["id"]: "\n".join(_strings(p)) for p in pages}
    claims = [p for p in pages if p.get("claim")]
    recalled = sum(normalized_text(p["claim"]) in normalized_text(texts[p["id"]]) for p in claims)
    examples = any(p.get("kind") == "demo" and (
        p.get("trace") or any(b["type"] == "binary-traversal" for b in p["blocks"])
        or (any(b["type"] == "steps" for b in p["blocks"]) and re.search(r"\d|[A-Z]\b|例如", texts[p["id"]]))
    ) for p in pages)
    contrast = any(p.get("kind") == "counter" and re.search(r"错|误", texts[p["id"]])
                   and re.search(r"正确|修正|改为|应当", texts[p["id"]]) for p in pages)
    prediction = any(b["type"] == "prediction" or b.get("prediction") for p in pages for b in p["blocks"])
    transfer = any(p.get("kind") == "close" and re.search(r"新题|新场景|换一|另一个|如果|假如", texts[p["id"]])
                   and re.search(r"能否|适用|是否|该不该|能不能", texts[p["id"]]) for p in pages)
    return dict(restate=1 + round(4 * recalled / len(claims)) if claims else 1,
                exemplify=5 if examples else 1, distinguish=5 if contrast else 1,
                predict=5 if prediction else 1, transfer=5 if transfer else 1)


def rubric():
    return ["| 维度 | 1 分 | 3 分 | 5 分 |", "|---|---|---|---|",
            *(f"| {name} | {low} | {mid} | {high} |" for name, low, mid, high in RUBRIC.values())]


def blind_page(page, item, blind, assets):
    yield f"### {page['title']}"
    yield ""
    yield page["introduction"]
    if page.get("claim"):
        yield f"\n本页判断 · {page['claim']}"
    for block in page["blocks"]:
        yield f"\n**{block['title']}**"
        if block.get("latex"):
            yield f"\n$$ {block['latex']} $$"
        if block.get("text"):
            yield f"\n{block['text']}"
        for step in block.get("steps", []) + block.get("items", []):
            yield f"\n- {step['title']} · {step['text']}"
        for prompt in (block, block.get("prediction") or {}):
            if prompt.get("question"):
                yield f"\n{prompt['question']}"
                yield from (f"\n- {option}" for option in prompt.get("options", []))
        if block.get("children"):
            yield "\n树结构（左右孩子）"
            for node, children in block["children"].items():
                yield f"\n- {node} · {', '.join(str(child) if child is not None else '空' for child in children)}"
    if page.get("code"):
        fence = chr(96) * 3
        yield f"\n{fence}\n{page['code']['text']}\n{fence}"
    for index, image in enumerate(page.get("images", []), 1):
        ref = image["source"]
        originals = sorted(assets.glob(f"*/{ref['material_id']}/{ref['page']}.png"))
        if originals:
            destination = blind / "images" / f"{item}-{page['id']}-{index}.png"
            destination.parent.mkdir(exist_ok=True)
            shutil.copyfile(originals[0], destination)
            yield f"\n![课件原图](images/{destination.name})"
        yield f"\n图注 · {image['caption']}"
        for note in image.get("notes", []):
            yield "\n- " + " · ".join(str(note[key]) for key in ("label", "detail") if note.get(key))


def prepare_blind(root, samples):
    blind = root / "blind"
    blind.mkdir(parents=True, exist_ok=True)
    order = sorted(samples)
    random.Random(36).shuffle(order)
    mapping = dict(zip(("A", "B", "C"), order, strict=True))
    snapshot = {"mapping": mapping, "sha256": {
        item: hashlib.sha256((root / "lessons" / f"{name}.json").read_bytes()).hexdigest()
        for item, name in mapping.items()
    }}
    manifest = root / "manifest.json"
    if manifest.exists() and json.loads(manifest.read_text(encoding="utf-8")) != snapshot:
        raise ValueError("盲评样本已锁定。更换样本须使用新的评审目录。")
    manifest.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    assets = Settings.from_environment().database.parent / "course-assets"
    packet = ["# 知洲微课盲评材料", "", "独立阅读 A、B、C，五维各给 1–5 分，2 和 4 分表示介于相邻锚点之间。",
              "只按材料里实际可见的内容评分。练习与预测只展示题面和选项。有原图时附图，交互以静态形式展示。",
              "请两位评委分别填写自己的 CSV，提交前不要交换分数。", "", *rubric()]
    for item, name in mapping.items():
        packet.extend(["", f"## 样本 {item}", ""])
        lesson = samples[name]
        for page in review_pages(lesson):
            packet.extend([*blind_page(page, item, blind, assets), ""])
        if lesson.practice:
            packet.extend(["### 练习", ""])
        for group in lesson.practice:
            for question in group:
                packet.extend([question.question, "", *(f"- {option}" for option in question.options), ""])
    (blind / "packet.md").write_text("\n".join(packet) + "\n", encoding="utf-8")
    for rater in ("1", "2"):
        path = blind / f"rater-{rater}.csv"
        if not path.exists():
            with path.open("w", encoding="utf-8", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(["sample", *DIMENSIONS])
                writer.writerows([[item, *("" for _ in DIMENSIONS)] for item in mapping])
    return mapping


def load_ratings(path, samples):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = list(csv.DictReader(stream))
    result = {}
    for row in rows:
        item = row.get("sample")
        if item not in samples or item in result:
            raise ValueError(f"{path.name} 含无效或重复的样本编号。")
        try:
            scores = {key: int(row[key]) for key in DIMENSIONS}
        except (ValueError, KeyError, TypeError) as error:
            raise ValueError(f"{path.name} 的 {item} 需填写全部五维。") from error
        if not all(1 <= value <= 5 for value in scores.values()):
            raise ValueError(f"{path.name} 的分数须为 1–5。")
        result[item] = scores
    if set(result) != set(samples):
        raise ValueError(f"{path.name} 必须覆盖全部三节。")
    return result


def _five(scores):
    return " / ".join(str(scores.get(key)) if scores.get(key) is not None else "—" for key in DIMENSIONS)


def baseline(root, destination, ratings=None):
    samples = {path.stem: Lesson.model_validate_json(path.read_text(encoding="utf-8"))
               for path in sorted((root / "lessons").glob("*.json"))}
    if len(samples) != 3 or any(lesson.source != "scripted" for lesson in samples.values()):
        raise ValueError("需三节带 scripted 来源标记的微课。")
    mapping = prepare_blind(root, samples)
    scores = {}
    for name in samples:
        path = root / "scores" / f"{name}-quality.json"
        if path.is_file():
            raw = json.loads(path.read_text(encoding="utf-8"))
            if "evidence" in raw and raw.get("source") == "scripted":
                scores[name] = LessonQuality.model_validate(raw)
    if ratings and ratings[0].resolve() == ratings[1].resolve():
        raise ValueError("请提供两位独立评委各自的文件。")
    human = [load_ratings(path, mapping) for path in ratings] if ratings else None
    output = ["# 知洲评分校准基线", "", f"当前 n={len(mapping)} 节，维度顺序为复述 / 举例 / 辨析 / 预测 / 迁移。",
              "三节静态材料的秩相关容易受单个样本或同分影响，分数不可用于对外结论。",
              "两位评委请只查看 calibration/blind 下的材料和各自的 CSV。", "",
              "| 编号 | 节点 | 状态 | 人工评委 1 | 人工评委 2 | MaaS 五维 | MaaS 总分 |",
              "|---|---|---|---|---|---|---:|"]
    for item, name in mapping.items():
        score = scores.get(name)
        output.append(f"| {item} | {name} | {samples[name].status.value} | "
                      f"{_five(human[0][item]) if human else '待填'} | {_five(human[1][item]) if human else '待填'} | "
                      f"{_five(score.model_dump()) if score else '待评分'} | "
                      f"{score.total if score and score.total is not None else '—'} |")
    output.extend(["", *rubric(), "", "Spearman 使用各节两位评委总分的均值与 MaaS 总分配对，并列取平均秩。"])
    if human and all(name in scores and scores[name].total is not None for name in mapping.values()):
        names = list(mapping.values())
        consensus = [mean(sum(rating[item].values()) for rating in human) for item in mapping]
        rho = spearman(consensus, [scores[name].total for name in names])
        if rho is None:
            output.append("Spearman ρ 未定义（至少一组总分恒定），暂不能判定评分器可用性。")
        else:
            output.append(f"Spearman ρ = {rho:.3f}。本轮判定：{'评分器不可用，本报告采用规则分兜底' if rho < .6 else '在这组三节上达到阈值'}。")
            if rho < .6:
                output.extend(["", "| 节点 | 规则五维分 |", "|---|---|"])
                output.extend(f"| {name} | {_five(rule_scores(samples[name]))} |" for name in names)
    else:
        output.append(
            "Spearman ρ 待计算。需两位独立评委的完整评分及各节有完整证据的 MaaS 总分。"
            + ("当前没有人工基准。" if not human else "") + "评分器可用性尚未确定。"
        )
    destination.write_text("\n".join(output) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="生成三节课的盲评材料与校准报告")
    parser.add_argument("directory", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--ratings", type=Path, nargs=2, metavar=("RATER1", "RATER2"))
    args = parser.parse_args()
    try:
        baseline(args.directory, args.output, args.ratings)
    except (OSError, ValueError) as error:
        parser.exit(1, f"{error}\n")
