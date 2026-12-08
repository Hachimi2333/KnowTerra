"""Report recorded generation attempts and explicitly attributed quality scores."""

import argparse
import json
import sqlite3
import sys
from collections import Counter
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.knowterra.model import Settings
from backend.knowterra.schema import GenerationStats, LessonQuality


def generation_report(path: Path, quality_dir: Path | None = None) -> str:
    if not path.is_file():
        raise FileNotFoundError(f"找不到统计数据库：{path}")
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        present = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_generation_runs'"
        ).fetchone()
        rows = db.execute("SELECT node_id, status, stats FROM lesson_generation_runs ORDER BY id").fetchall() if present else []

    statuses = Counter()
    markdown_rows = []
    missing_telemetry = 0
    for node, old_status, raw_stats in rows:
        stats = GenerationStats.model_validate_json(raw_stats)
        node = node.replace("|", "｜")
        if stats.status is None:
            missing_telemetry += 1
            markdown_rows.append(f"| {node} | {old_status}（旧口径） | — | — | — | — | — | — | — | — |")
            continue
        statuses[stats.status.value] += 1
        reasons = "、".join(f"{name} ×{count}" for name, count in sorted(stats.blocked_reasons.items())) or "—"
        markdown_rows.append(
            f"| {node} | {stats.status.value} | {stats.script_attempts} | {max(0, stats.script_attempts - 1)} | "
            f"{stats.page_retries} | {stats.assembly_retries} | {stats.degraded_pages} | {stats.partial_lessons} | "
            f"{stats.elapsed_ms} | {reasons.replace('|', '｜')} |"
        )

    # Count every attributed generation attempt once, including partial and failed outcomes.
    ready, partial, failed = (statuses[status] for status in ("ready", "partial", "failed"))
    total = ready + partial + failed
    rate = f"{ready / total:.1%}（{ready}/{total}）" if total else "暂无可核算记录"
    markdown = [
        "| 分项 | ready | partial | failed | 成功率 = ready / (ready + partial + failed) |",
        "|---|---:|---:|---:|---:|",
        f"| 可核算生成记录 | {ready} | {partial} | {failed} | {rate} |",
        f"| 旧口径记录（不进入分母） |  |  |  | {missing_telemetry} |",
        "",
        "| 节点 | status | 脚本请求数（含首轮） | 脚本重试（请求数−1，最低 0） | 单页重试（额外请求） | 组装重试（额外测验请求） | 二级降级页 | 部分节 | 生成耗时 ms（不含评分） | 命中闸门 |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---|",
        *markdown_rows,
    ]
    if quality_dir is not None:
        scores = {"scripted": [], "legacy": [], "builtin": []}
        for file in sorted(quality_dir.glob("*-quality.json")):
            data = json.loads(file.read_text(encoding="utf-8"))
            if "source" in data:
                score = LessonQuality.model_validate(data)
                scores[score.source].append(score.total)
        markdown.extend(["", "| 评分来源 | 节数 | 平均总分 / 25 |", "|---|---:|---:|"])
        for source, totals in scores.items():
            average = f"{sum(totals) / len(totals):.2f}" if totals else "—"
            markdown.append(f"| {source} | {len(totals)} | {average} |")
    return "\n".join(markdown)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="输出知洲微课生成统计")
    parser.add_argument("--db", type=Path, default=None, help="SQLite 路径，默认读取本地配置")
    parser.add_argument("--quality-dir", type=Path, help="包含明确 source 标记的评分 JSON 的目录")
    args = parser.parse_args()
    try:
        print(generation_report(args.db or Settings.from_environment().database, args.quality_dir))
    except FileNotFoundError as error:
        parser.exit(1, f"{error}\n")
