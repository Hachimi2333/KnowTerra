"""Report statically verifiable content defects and record a reproducible baseline."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.knowterra.lesson_content import audit, metrics


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lessons", type=Path, nargs="+")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--context", type=Path, help="节点名与邻居元数据，按样本文件名 stem 索引")
    args = parser.parse_args()
    contexts = json.loads(args.context.read_text(encoding="utf-8-sig")) if args.context else {}
    results = {}
    for path in args.lessons:
        lesson = json.loads(path.read_text(encoding="utf-8-sig"))
        context = contexts.get(path.stem, {})
        results[str(path)] = {
            "findings": audit(lesson, node_title=context.get("title"), neighbors=context.get("neighbors")),
            "metrics": metrics(lesson),
        }
    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
    else:
        for path, result in results.items():
            print(path)
            for level, rule, location, reason in result["findings"]:
                print(f"[{level}] {rule} {location} {reason}")
            print("指标", json.dumps(result["metrics"], ensure_ascii=False))
    return int(any(level == "P0" for result in results.values() for level, *_ in result["findings"]))


if __name__ == "__main__":
    raise SystemExit(main())
