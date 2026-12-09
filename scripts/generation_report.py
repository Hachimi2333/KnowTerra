"""Render generation and scoring measurements from saved JSON."""

import argparse
import json
import sqlite3
import sys
from collections import Counter
from contextlib import closing
from pathlib import Path
from statistics import quantiles

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.knowterra.model import Settings
from backend.knowterra.schema import GenerationStats, LessonQuality, QUALITY_DIMENSIONS


def _percentiles(values: list[int]) -> tuple[float, float] | None:
    if not values:
        return None
    if len(values) == 1:
        return values[0], values[0]
    cuts = quantiles(values, n=100, method="inclusive")
    return cuts[49], cuts[94]


def generation_report(
    path: Path | None, quality_dir: Path | None = None, *, lesson_dir: Path | None = None,
) -> str:
    lessons = {
        file.stem: json.loads(file.read_text(encoding="utf-8"))
        for file in sorted(lesson_dir.glob("*.json"))
    } if lesson_dir else {}
    if lesson_dir:
        rows = [(name, lesson.get("status", "ready"), GenerationStats.model_validate(lesson.get("generation_stats", {})))
                for name, lesson in lessons.items()]
    else:
        if path is None or not path.is_file():
            raise FileNotFoundError(f"找不到统计数据库：{path}")
        with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
            present = db.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_generation_runs'"
            ).fetchone()
            raw_rows = db.execute("SELECT node_id, status, stats FROM lesson_generation_runs ORDER BY id").fetchall() if present else []
        rows = [(node, status, GenerationStats.model_validate_json(raw)) for node, status, raw in raw_rows]

    statuses = Counter()
    times = []
    first_pass = 0
    markdown_rows = []
    missing_telemetry = 0
    for node, old_status, stats in rows:
        node = node.replace("|", "｜")
        if stats.status is None:
            missing_telemetry += 1
            markdown_rows.append(f"| {node} | {old_status}（旧口径） | — | — | — | — | — | — | — | — |")
            continue
        statuses[stats.status.value] += 1
        times.append(stats.elapsed_ms)
        script_retries = max(0, stats.script_attempts - 1)
        first_pass += (
            stats.status.value == "ready" and stats.script_attempts == 1
            and not (stats.page_retries or stats.assembly_retries or stats.degraded_pages or stats.blocked_reasons)
        )
        reasons = "、".join(f"{name} ×{count}" for name, count in sorted(stats.blocked_reasons.items())) or "—"
        markdown_rows.append(
            f"| {node} | {stats.status.value} | {stats.script_attempts} | {script_retries} | "
            f"{stats.page_retries} | {stats.assembly_retries} | {stats.degraded_pages} | {stats.partial_lessons} | "
            f"{stats.elapsed_ms} | {reasons.replace('|', '｜')} |"
        )

    total = sum(statuses.values())
    rates = {"first_pass_rate": first_pass, "final_ready_rate": statuses["ready"],
             "partial_rate": statuses["partial"], "failed_rate": statuses["failed"]}
    output = [
        f"生成记录 n={total}，旧口径排除 {missing_telemetry} 条。n=1 时比例不具统计意义，只作趋势记录。",
        "首次通过要求 ready、脚本仅请求一次、没有重试、没有硬拦截或二级降级。",
        "", "| 指标 | 分子 | 分母（ready + partial + failed） | 比例 |",
        "|---|---:|---:|---:|",
    ]
    for name, count in rates.items():
        rate = f"{count / total:.1%}" if total else "—"
        output.append(f"| {name} | {count} | {total} | {rate} |")
    latency = _percentiles(times)
    values = [f"{value:.6f}".rstrip("0").rstrip(".") for value in latency] if latency else ["—", "—"]
    output.extend(["", "| 生成耗时 ms（不含评分，包含端点的线性插值） | p50 | p95 |",
                   "|---|---:|---:|", f"| 全部可核算记录 | {values[0]} | {values[1]} |",
                   "", "| 节点 | status | 脚本请求 | 脚本重试 | 单页重试 | 组装重试 | 二级降级页 | 部分节 | 生成耗时 ms | 命中闸门 |",
                   "|---|---|---:|---:|---:|---:|---:|---:|---:|---|", *markdown_rows])
    if lessons:
        output.extend(["", "| 样本 | 页数 | 页 ID | 标题 | 引言字符（含空白） | 内容块数 |",
                       "|---|---:|---|---|---:|---:|"])
        for name, lesson in lessons.items():
            pages = lesson["pages"]
            for page in pages:
                # Use the raw stored string. Model parsing may strip leading/trailing whitespace.
                title = page["title"].replace("|", "｜").replace("\n", " ")
                output.append(f"| {name} | {len(pages)} | {page['id']} | {title} | "
                              f"{len(page['introduction'])} | {len(page.get('blocks', []))} |")
    if quality_dir is not None:
        scores = {"scripted": [], "legacy": [], "builtin": []}
        unverified = 0
        for file in sorted(quality_dir.glob("*-quality.json")):
            data = json.loads(file.read_text(encoding="utf-8"))
            if "source" not in data or "evidence" not in data:
                unverified += 1
                continue
            score = LessonQuality.model_validate(data)
            scores[score.source].append((file.stem.removesuffix("-quality"), score))
        n = sum(map(len, scores.values()))
        output.extend(["", f"当前有依据的评分 n={n} 节，旧评分排除 {unverified} 条。本报告无人工基准，分数不可用于对外结论。",
                       "", "| 来源 | 节数 | 完整总分节数 | 平均总分 / 25 |", "|---|---:|---:|---:|"])
        for source, group in scores.items():
            totals = [score.total for _, score in group if score.total is not None]
            average = f"{sum(totals) / len(totals):.2f}" if totals else "—"
            output.append(f"| {source} | {len(group)} | {len(totals)} | {average} |")
        output.extend(["", "| 样本 | 来源 | 复述 | 举例 | 辨析 | 预测 | 迁移 | 总分 | 薄弱页 |",
                       "|---|---|---:|---:|---:|---:|---:|---:|---|"])
        for source, group in scores.items():
            for name, score in group:
                values = [str(value) if value is not None else "—" for value in
                          [*(getattr(score, key) for key in QUALITY_DIMENSIONS), score.total]]
                output.append(f"| {name} | {source} | {' | '.join(values)} | {'、'.join(score.weak_pages) or '—'} |")
        output.extend(["", "| 来源 | 维度 | 1 | 2 | 3 | 4 | 5 | 缺证未计分 |",
                       "|---|---|---:|---:|---:|---:|---:|---:|"])
        for source, group in scores.items():
            for key in QUALITY_DIMENSIONS:
                counts = Counter(getattr(score, key) for _, score in group)
                output.append(f"| {source} | {key} | {' | '.join(str(counts[point]) for point in range(1, 6))} | {counts[None]} |")
    return "\n".join(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="输出知洲微课生成统计")
    parser.add_argument("--db", type=Path, default=None, help="SQLite 历史记录，未传课节目录时使用")
    parser.add_argument("--lesson-dir", type=Path, help="按每次运行保存的 lesson JSON，优先作为统计来源")
    parser.add_argument("--quality-dir", type=Path, help="包含 source 与逐维依据的评分 JSON")
    args = parser.parse_args()
    try:
        print(generation_report(args.db if args.lesson_dir else args.db or Settings.from_environment().database,
                                args.quality_dir, lesson_dir=args.lesson_dir))
    except FileNotFoundError as error:
        parser.exit(1, f"{error}\n")

