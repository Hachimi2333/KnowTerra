"""Print Markdown statistics for scripted lesson generation runs."""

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


def generation_report(path: Path) -> str:
    if not path.is_file():
        raise FileNotFoundError(f"找不到统计数据库：{path}")
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        present = db.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='lesson_generation_runs'"
        ).fetchone()
        rows = db.execute("SELECT status, page_count, stats FROM lesson_generation_runs").fetchall() if present else []
    statuses = Counter()
    reasons = Counter()
    page_count = degraded_pages = retries = 0
    for status, pages, raw_stats in rows:
        stats = json.loads(raw_stats)
        statuses[status] += 1
        reasons.update(stats["blocked_reasons"])
        page_count += pages
        degraded_pages += stats["degraded_pages"]
        retries += stats["retries"]
    runs = len(rows)
    success_rate = f"{statuses['ready'] / runs:.1%}" if runs else "暂无记录"
    mean_retries = f"{retries / runs:.2f}" if runs else "暂无记录"
    degraded_rate = f"{degraded_pages / page_count:.1%}（{degraded_pages}/{page_count}）" if page_count else "暂无记录"
    markdown = [
        "| 指标 | 数值 |", "|---|---:|",
        f"| 生成次数 | {runs} |",
        f"| 生成成功率（ready / 全部） | {success_rate} |",
        f"| 可展示但未完整（partial） | {statuses['partial']} |",
        f"| 整节失败（failed） | {statuses['failed']} |",
        f"| 平均单页重试次数（每次生成） | {mean_retries} |",
        f"| 降级页占比 | {degraded_rate} |",
        "", "| 硬拦截原因 | 命中次数 |", "|---|---:|",
    ]
    markdown.extend(f"| {reason.replace('|', '｜')} | {count} |" for reason, count in sorted(reasons.items()))
    if not reasons:
        markdown.append("| 暂无命中 | 0 |")
    return "\n".join(markdown)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="输出知洲微课生成统计")
    parser.add_argument("--db", type=Path, default=None, help="SQLite 路径，默认读取本地配置")
    args = parser.parse_args()
    try:
        print(generation_report(args.db or Settings.from_environment().database))
    except FileNotFoundError as error:
        parser.exit(1, f"{error}\n")
