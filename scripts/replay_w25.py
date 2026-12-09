"""Recheck the frozen W2 page drafts with W2.5 deterministic preparation only."""

import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.knowterra.lesson_generation import prepare_page_draft, prepare_page_screens, repair_page_shape
from backend.knowterra.lesson_quality import PAGE_BODY_LIMITS, body_chars, page_body_size, validate_page_quality
from backend.knowterra.lesson_script import Beat
from backend.knowterra.model import decode_object
from backend.knowterra.schema import Lesson, LessonPage, Node


def load(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def recheck(path, meta):
    response = load(path)["response"]
    result = {"node": meta["node"]["id"], "page": meta["page"], "attempt": path.stem,
              "before": None, "after": None, "screens": 0, "split": False,
              "raw_over_split_threshold": False, "character_difference": None}
    beat = Beat.model_validate(meta["beat"])
    snippets = {(mat, page): content for mat, page, content in meta["snippets"]}
    args = (beat, meta["number"], meta["next_node_id"], snippets)
    try:
        draft, fixes = repair_page_shape(decode_object(response), snippets)
        original, _ = prepare_page_draft(draft.copy(), *args)
        result["before"] = page_body_size(original)
        result["raw_over_split_threshold"] = 5 * result["before"] > 8 * PAGE_BODY_LIMITS[beat.action]
        screens, before, after, _ = prepare_page_screens(
            draft, *args, {tuple(ref): "" for ref in meta["images"]},
            node=Node.model_validate(meta["node"]), goal=meta["goal"],
            prior=[LessonPage.model_validate(page) for page in meta["prior"]],
            neighbors=meta["neighbors"], neighbor_claims=meta["claims"],
            can_split=True, fixes=fixes,
        )
    except (ValueError, TypeError) as error:
        return dict(result, error=str(error))
    return dict(result, before=before, after=after, screens=len(screens), split=len(screens) == 2,
                character_difference=abs(after - before) / before if before else 0,
                placeholders=sum(page.placeholder for page in screens),
                oversized_blocks=sum(block.type == "text" and body_chars(block.text) > 240
                                     for page in screens for block in page.blocks),
                fixes=fixes)


def existing_lesson(path):
    """Read historical ready lessons intact and check the new BLOCK rules."""
    lesson = Lesson.model_validate(load(path))
    errors = []
    for index, page in enumerate(lesson.pages):
        try:
            validate_page_quality(page, lesson.pages[:index], lesson.goal or "", None)
        except ValueError as error:
            errors.append(f"{page.id} {error}")
    return {"lesson": str(path), "status": lesson.status.value, "errors": errors}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("drafts", type=Path)
    parser.add_argument("baseline", type=Path, help="W1 directory with the three ready run2 snapshots")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    rows = []
    for sidecar in sorted(args.drafts.glob("**/*.meta.json")):
        meta = load(sidecar)
        if "beat" in meta and meta.get("rules") and not meta.get("resolved_locally") and not meta.get("transport_error"):
            response = sidecar.with_name(sidecar.name.replace(".meta.json", ".json"))
            rows.append(recheck(response, meta))
    history = [existing_lesson(path) for path in sorted(args.baseline.glob("*/run2/*-lesson.json"))]
    args.output.write_text(json.dumps({"drafts": rows, "history": history}, ensure_ascii=False, indent=2) + "\n",
                           encoding="utf-8")
    failed = not rows or any(
        row.get("error") or row["placeholders"] or row["oversized_blocks"]
        or (row["raw_over_split_threshold"] and not row["split"])
        or (row["split"] and row["character_difference"] >= .05)
        for row in rows
    )
    failed |= len(history) != 3 or any(row["errors"] or row["status"] != "ready" for row in history)
    if failed:
        raise SystemExit("W2.5 离线回放有未通过项，详见输出。")


if __name__ == "__main__":
    main()
