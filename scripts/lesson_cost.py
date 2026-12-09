"""Cost metrics derived from captured attempts and terminal generation stats."""

from collections import Counter
import json
import re

COST_COLUMNS = "单节总耗时（秒） | 平均每页尝试次数 | 触发最多的规则 Top 3"


def rule_label(message):
    schema = re.match(r"\d+ validation errors? for ([\w.]+)", message)
    if schema:
        types = sorted(set(re.findall(r"\[type=([\w_]+)", message)))
        return f"{schema[1]}：{'、'.join(types)}" if types else f"{schema[1]} 结构校验"
    if "必须恰好一个" in message:
        return "独立核题：唯一解"
    if "Expecting " in message or "Extra data:" in message:
        return "模型 JSON 解析"
    if "流式读取" in message or "流式生成超时" in message:
        return "模型流式读取时限"
    return re.sub(r"\bfact-[\w-]+\b", "fact-ID", message.splitlines()[0]).strip()


def lesson_cost(run, records):
    page_attempts = Counter(record["page"] for record in records if "page" in record)
    failures = Counter()
    for record in records:
        # Follow the first recorded rejection per response, avoiding double-counting exception wrappers.
        reason = next(iter(record.get("rules", [])), None) or record.get("transport_error")
        if reason:
            failures[rule_label(reason)] += 1
    ranked = sorted(failures.items(), key=lambda item: (-item[1], item[0]))
    elapsed = run["stats"].get("elapsed_ms")
    return {
        "lesson_duration_s": elapsed / 1000 if elapsed is not None else run.get("seconds"),
        "page_attempt_count": sum(page_attempts.values()),
        "attempted_page_count": len(page_attempts),
        "mean_attempts_per_page": sum(page_attempts.values()) / len(page_attempts) if page_attempts else None,
        "top_rules": [{"rule": rule, "count": count} for rule, count in ranked[:3]],
    }


def recorded_attempts(root, node_id):
    return [json.loads(path.read_text(encoding="utf-8-sig"))
            for path in sorted((root / "drafts" / node_id).glob("*.meta.json"))]


def cost_cells(cost):
    top = "；".join(f"{item['rule']} ×{item['count']}" for item in cost["top_rules"]).replace("|", "｜")
    seconds, mean = cost["lesson_duration_s"], cost["mean_attempts_per_page"]
    return [f"{seconds:.3f}" if seconds is not None else "—",
            f"{mean:.2f}" if mean is not None else "—", top or "—"]
