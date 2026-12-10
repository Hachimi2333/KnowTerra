"""Summarize or compare existing KnowTerra acceptance artifacts without calling a model."""

import argparse
from collections import Counter
from dataclasses import dataclass
import json
from pathlib import Path
from statistics import mean, median
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.knowterra.lesson_quality import page_body_size
from scripts.lesson_cost import recorded_attempts, rule_label


ENGINEERING = (
    ("samples", "样本数", "count"),
    ("ready_rate", "Ready 成功率", "rate"),
    ("placeholder_rate", "占位页占比", "rate"),
    ("degraded_pages", "标记 degraded 的页数", "count"),
    ("mean_seconds", "单节平均耗时（秒）", "number"),
    ("median_seconds", "单节中位耗时（秒）", "number"),
    ("mean_model_calls", "单节平均模型调用数", "number"),
    ("attempts_per_page", "每个写页目标平均尝试数", "number"),
    ("mean_practice_retries", "单节平均练习重试数", "number"),
    ("mean_script_attempts", "单节平均脚本尝试数", "number"),
    ("page_rejection_rate", "写页拒绝率", "rate"),
)
STUDENT = (
    ("mean_body_chars", "单页平均正文字符数", "number"),
    ("oversized_rate", "超预算放行页占比", "rate"),
    ("split_pass_rate", "拆屏达标率（有守恒埋点的微课）", "rate"),
    ("mean_split_increase", "拆屏微课平均正文增量（字）", "number"),
    ("mean_split_growth", "拆屏微课平均正文增量（%）", "rate"),
    ("visual_coverage", "视觉块覆盖率（按微课）", "rate"),
    ("visual_blocks", "视觉块总数", "count"),
    ("prediction_coverage", "页内预测覆盖率（按微课）", "rate"),
    ("feedback_coverage", "练习选项反馈覆盖率", "rate"),
    ("review_coverage", "练习回跳有效覆盖率（页 ID 存在）", "rate"),
)
VISUAL_TYPES = ("diagram", "tree-representation", "binary-traversal")
OUTCOMES = {"ready", "partial", "failed", "timeout"}


@dataclass(frozen=True)
class Sample:
    directory: Path
    case: str
    snapshot: dict
    run: dict
    lesson: dict
    has_lesson: bool
    has_run: bool

    @property
    def stats(self):
        return {**(self.lesson.get("generation_stats") or {}), **(self.run.get("stats") or {})}

    @property
    def status(self):
        return self.run.get("status") or self.lesson.get("status") or self.stats.get("status")

    def provenance(self):
        output = {
            "directory": self.directory.as_posix(),
            "case": self.case,
            "node": self.run.get("node") or self.case,
            "status": self.status,
            "lesson": (self.directory / f"{self.case}-lesson.json").as_posix() if self.has_lesson else None,
            "run": (self.directory / f"{self.case}.json").as_posix() if self.has_run else None,
            "snapshot": (self.directory / "config-snapshot.json").as_posix() if self.snapshot else None,
        }
        for key in ("commit", "rule_table_sha256"):
            versions = {source[key] for source in (self.run, self.snapshot) if source.get(key)}
            if len(versions) > 1:
                raise ValueError(f"{self.directory}/{self.case} 的 {key} 与配置快照不一致")
            output[key] = next(iter(versions), None)
        return output


@dataclass(frozen=True)
class ArchivedPage:
    """Present raw archived fields to the shared character counter."""

    data: dict

    @property
    def introduction(self):
        return self.data.get("introduction", "")

    def model_dump(self):
        return self.data


def read_object(path: Path) -> dict:
    result = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(result, dict):
        raise ValueError(f"预期 JSON 对象：{path}")
    return result


def scan(paths: list[Path]) -> tuple[list[Path], list[Sample]]:
    roots = list(dict.fromkeys(path.resolve() for path in paths))
    found = set()
    for root in roots:
        if not root.is_dir():
            raise ValueError(f"输入不是目录：{root}")
        found.update(path for path in root.rglob("*.json") if "drafts" not in path.relative_to(root).parts)
    cases = {}
    snapshots = {}
    for path in sorted(found):
        if path.name == "config-snapshot.json":
            snapshots[path.parent] = read_object(path)
        elif path.name.endswith("-lesson.json"):
            cases.setdefault((path.parent, path.stem.removesuffix("-lesson")), {})["lesson"] = read_object(path)
        elif not path.name.endswith(".meta.json"):
            raw = json.loads(path.read_text(encoding="utf-8-sig"))
            if isinstance(raw, dict) and isinstance(raw.get("node"), str) and raw.get("status") in OUTCOMES:
                cases.setdefault((path.parent, path.stem), {})["run"] = raw
    if not cases:
        raise ValueError("输入目录未找到微课或运行结果")
    samples = [
        Sample(directory, case, snapshots.get(directory, {}), payload.get("run", {}),
               payload.get("lesson", {}), "lesson" in payload, "run" in payload)
        for (directory, case), payload in sorted(cases.items())
    ]
    return roots, samples


def ratio(numerator, denominator):
    return {"value": numerator / denominator if denominator else None,
            "numerator": numerator, "denominator": denominator}


def numeric(value):
    return {"value": value}


def aggregate(values, compute=mean):
    known = [value for value in values if value is not None]
    return {"value": compute(known) if known else None, "observations": len(known)}


def sample_seconds(sample):
    cost = sample.run.get("cost") or {}
    if cost.get("lesson_duration_s") is not None:
        return cost["lesson_duration_s"]
    elapsed = sample.stats.get("elapsed_ms")
    return elapsed / 1000 if elapsed is not None else sample.run.get("seconds")


def attempts_and_rules(samples):
    totals = Counter()
    rule_sources = Counter()
    attempted, targets = 0, 0
    for sample in samples:
        cost = sample.run.get("cost") or {}
        records = recorded_attempts(sample.directory, sample.run.get("node") or sample.case)
        count, size = cost.get("page_attempt_count"), cost.get("attempted_page_count")
        if count is None or size is None:
            pages = [record["page"] for record in records if "page" in record]
            count, size = len(pages), len(set(pages))
        attempted += count
        targets += size
        if records:
            rule_sources["drafts"] += 1
            for record in records:
                reason = next(iter(record.get("rules") or []), None) or record.get("transport_error")
                if reason:
                    totals[rule_label(reason)] += 1
        elif "top_rules" in cost:
            rule_sources["archived_top3"] += 1
            for item in cost["top_rules"]:
                totals[item["rule"]] += item["count"]
        else:
            rule_sources["missing"] += 1
    ranked = sorted(totals.items(), key=lambda item: (-item[1], item[0]))
    return ratio(attempted, targets), [{"rule": rule, "count": n} for rule, n in ranked[:3]], dict(rule_sources)


def split_metrics(samples):
    changes = []
    split_samples = 0
    for sample in samples:
        stats = sample.stats
        if not (stats.get("split_pages") or 0) > 0:
            continue
        split_samples += 1
        before, after = stats.get("body_chars_before"), stats.get("body_chars_after")
        if before is not None and after is not None and before > 0:
            changes.append((after - before, before))
    return {
        "split_pass_rate": ratio(sum(0 <= difference * 20 < before for difference, before in changes), len(changes)),
        "mean_split_increase": aggregate(difference for difference, _ in changes),
        "mean_split_growth": aggregate(difference / before for difference, before in changes),
    }, split_samples


def summarize(paths: list[Path]) -> dict:
    roots, samples = scan(paths)
    provenance = [sample.provenance() for sample in samples]
    status = Counter(sample.status or "unknown" for sample in samples)
    delivered = [sample for sample in samples if sample.has_lesson]
    pages = [page for sample in delivered for page in sample.lesson.get("pages", [])]
    questions, review_ok = [], 0
    visual_courses, predictions = 0, 0
    visuals = Counter()
    for sample in delivered:
        course_pages = sample.lesson.get("pages", [])
        page_ids = {page["id"] for page in course_pages}
        blocks = [block for page in course_pages for block in page.get("blocks", [])]
        course_visuals = Counter(block["type"] for block in blocks if block.get("type") in VISUAL_TYPES)
        visuals.update(course_visuals)
        visual_courses += bool(course_visuals)
        predictions += any(block.get("type") == "prediction"
                           or (block.get("type") == "binary-traversal" and block.get("prediction"))
                           for block in blocks)
        practice = [question for group in sample.lesson.get("practice", []) for question in group]
        questions.extend(practice)
        review_ok += sum(question.get("review_page") in page_ids for question in practice)

    options, feedback_ok = 0, 0
    for question in questions:
        count = len(question.get("options", []))
        options += count
        feedback_ok += sum(bool(value.strip()) for value in (question.get("feedback") or [])[:count]
                           if isinstance(value, str))
    oversized = [(sample.stats["oversized_pages"], len(sample.lesson.get("pages", [])))
                 for sample in delivered if sample.stats.get("oversized_pages") is not None]
    rejections = [(sample.run["page_rejections"], sample.run["page_requests"])
                  for sample in samples if sample.run.get("page_requests") is not None
                  and sample.run.get("page_rejections") is not None]
    attempts, top, rule_sources = attempts_and_rules(samples)
    splitting, split_samples = split_metrics(samples)
    seconds = [sample_seconds(sample) for sample in samples]
    return {
        "inputs": [path.as_posix() for path in roots],
        "commits": sorted({item["commit"] for item in provenance if item["commit"]}),
        "rule_table_hashes": sorted({item["rule_table_sha256"] for item in provenance if item["rule_table_sha256"]}),
        "samples": provenance,
        "counts": {"status": dict(status), "delivered": len(delivered), "pages": len(pages), "split_samples": split_samples},
        "metrics": {
            "samples": numeric(len(samples)),
            "ready_rate": ratio(status["ready"], sum(status[outcome] for outcome in OUTCOMES)),
            "placeholder_rate": ratio(sum(bool(page.get("placeholder")) for page in pages), len(pages)),
            "degraded_pages": numeric(sum(bool(page.get("degraded")) for page in pages)),
            "mean_seconds": aggregate(seconds),
            "median_seconds": aggregate(seconds, median),
            "mean_model_calls": aggregate(sample.run.get("draft_count") for sample in samples),
            "attempts_per_page": attempts,
            "mean_practice_retries": aggregate(sample.stats.get("assembly_retries") for sample in samples),
            "mean_script_attempts": aggregate(sample.stats.get("script_attempts") for sample in samples),
            "page_rejection_rate": ratio(sum(count for count, _ in rejections), sum(total for _, total in rejections)),
            "mean_body_chars": aggregate(page_body_size(ArchivedPage(page)) for page in pages),
            "oversized_rate": ratio(sum(count for count, _ in oversized), sum(total for _, total in oversized)),
            **splitting,
            "visual_coverage": ratio(visual_courses, len(delivered)),
            "visual_blocks": numeric(sum(visuals.values())),
            "prediction_coverage": ratio(predictions, len(delivered)),
            "feedback_coverage": ratio(feedback_ok, options),
            "review_coverage": ratio(review_ok, len(questions)),
        },
        "visual_types": {kind: visuals[kind] for kind in VISUAL_TYPES},
        "top_rules": top,
        "rule_sources": rule_sources,
    }


def display(metric, unit, *, delta=False):
    value = metric["value"]
    if value is None:
        return "—"
    if unit == "rate":
        if delta:
            return f"{value * 100:+.2f} pp"
        detail = f" ({metric['numerator']}/{metric['denominator']})" if "denominator" in metric else ""
        return f"{value:.2%}{detail}"
    if unit == "count":
        return f"{value:+d}" if delta else str(value)
    return f"{value:+.2f}" if delta else f"{value:.2f}"


def describe_rules(batch):
    return "、".join(f"{item['rule']} ×{item['count']}" for item in batch["top_rules"]).replace("|", "｜") or "—"


def report(data):
    comparing = data["mode"] == "compare"
    batches = [("Base", data["base"]), ("Head", data["head"])] if comparing else [("批次", data["summary"])]
    lines = ["# 知洲微课评测" + ("对比" if comparing else "汇总"), ""]
    for name, batch in batches:
        lines.extend([f"## {name} 来源", "",
                      "- Commit " + ("、".join(batch["commits"]) or "未记录"),
                      "- 规则表 SHA-256 " + ("、".join(batch["rule_table_hashes"]) or "未记录"),
                      "- 输入目录 " + "、".join(f"`{path}`" for path in batch["inputs"]),
                      f"- 有交付的样本 {batch['counts']['delivered']}，拆屏样本 {batch['counts']['split_samples']}。",
                      ""])
        missing_provenance = sum(
            not item["commit"] or not item["rule_table_sha256"] for item in batch["samples"]
        )
        if missing_provenance:
            lines.extend([f"- {missing_provenance} 个样本缺少提交或规则哈希。", ""])
    if comparing:
        base_nodes = Counter(item["node"] for item in data["base"]["samples"])
        head_nodes = Counter(item["node"] for item in data["head"]["samples"])
        if base_nodes != head_nodes:
            lines.extend(["两批节点或重复次数不同，差值为整批描述性统计。", ""])
    for heading, specs in (("工程指标", ENGINEERING), ("学生可读性与交互指标", STUDENT)):
        lines.extend([f"## {heading}", "",
                      "| 指标 | Base | Head | 差值（Head − Base） |" if comparing else "| 指标 | 批次 |",
                      "|---|---:|---:|---:|" if comparing else "|---|---:|"])
        for key, label, unit in specs:
            values = [display(batch["metrics"][key], unit) for _, batch in batches]
            if comparing:
                values.append(display(numeric(data["delta"][key]), unit, delta=True))
            lines.append("| " + " | ".join([label, *values]) + " |")
        if heading == "工程指标":
            values = [describe_rules(batch) for _, batch in batches]
            lines.append("| " + " | ".join(["拦截规则 Top 3", *values, *(["—"] if comparing else [])]) + " |")
        else:
            values = ["、".join(f"{kind} ×{count}" for kind, count in batch["visual_types"].items()) for _, batch in batches]
            lines.append("| " + " | ".join(["视觉块分类型", *values, *(["—"] if comparing else [])]) + " |")
        lines.append("")
    lines.extend([
        "## 计量口径", "",
        "- 比例显示分子和分母。pp 为百分点。无观测值显示 —。Ready 分母包括 ready、partial、failed 和 timeout。",
        "- 写页尝试按写页目标加权，合计写页请求次数除以合计目标数。规则 Top 3 优先按原始响应的首条拦截原因汇总，缺草稿时使用该节存量 Top 3。JSON 记录各来源的样本数。",
        "- 页面正文字符采用当前仓库的正文计数口径。无超预算埋点的样本不参与放行率。degraded 直接按页标记统计，可能与占位重合。",
        "- 拆屏达标要求确实拆屏、前后字数可核算，且字符增量在 [0%, 5%)。多次拆屏的产物按单节汇总埋点评估。缺失字段不参与均值。",
        "- 页内预测包括独立 prediction 和二叉遍历块内预测。反馈按选项统计非空文本。回跳有效指引用同节现有页面。",
    ])
    return "\n".join(lines) + "\n"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    one = commands.add_parser("summarize")
    one.add_argument("directories", nargs="+", type=Path)
    two = commands.add_parser("compare")
    two.add_argument("--base", nargs="+", required=True, type=Path)
    two.add_argument("--head", nargs="+", required=True, type=Path)
    for command in (one, two):
        command.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(argv)
    if args.out.suffix.lower() != ".md":
        parser.error("--out 必须是 .md 文件")
    try:
        data = {"schema_version": 1, "mode": args.command}
        if args.command == "summarize":
            data["summary"] = summarize(args.directories)
        else:
            base, head = summarize(args.base), summarize(args.head)
            data.update(base=base, head=head, delta={
                key: right - left if left is not None and right is not None else None
                for key, item in base["metrics"].items()
                for left, right in [(item["value"], head["metrics"][key]["value"])]
            })
        output = args.out
        data_path = output.with_suffix(".json")
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(report(data), encoding="utf-8")
        data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    except (OSError, ValueError) as error:
        parser.exit(1, f"评测失败：{error}\n")
    print(f"Markdown: {output}")
    print(f"JSON: {data_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
