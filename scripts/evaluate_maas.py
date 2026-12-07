"""Evaluate the production MaaS lesson generator against independent, versioned cases."""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import sys
import tempfile
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts._common import reexec_in_venv

if __name__ == "__main__":
    reexec_in_venv(__file__)

from backend.knowterra.course_images import prepare_course_images
from backend.knowterra.documents import MAX_UPLOAD_BYTES, DocumentError, extract_document
from backend.knowterra.lesson_generation import EXTRACTION, INSTRUCTIONS, generate_lesson
from backend.knowterra.model import ModelError, Settings
from backend.knowterra.schema import BinaryTraversalBlock, Lesson, Node, PredictionBlock, ProjectDefinition, SourcePage
from backend.knowterra.store import MaterialRecord


CASES_FILE = ROOT / "scripts" / "lesson_benchmark" / "cases.json"
REVIEW_ITEMS = ("facts_correct_and_complete", "course_and_supplement_distinct",
                "prediction_does_not_reveal_answer", "student_can_follow_and_transfer")


def prompt_fingerprint():
    return hashlib.sha256((EXTRACTION + "\0" + INSTRUCTIONS).encode()).hexdigest()


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def load_cases(path):
    source = path.read_bytes()
    cases = json.loads(source)
    digest = hashlib.sha256(source)
    for case in cases:
        for key in ("source_file", "image"):
            if case.get(key):
                digest.update((path.parent / case[key]).read_bytes())
    return {case["id"]: case for case in cases}, digest.hexdigest()


def check_lesson(case, lesson):
    expected_pages = set(case["source_pages"] if "source_file" in case else range(1, len(case["pages"]) + 1))
    cited = {source.page for page in lesson.pages for source in page.sources if source.material_id == "probe"}
    checks = [
        {"id": "source-pages", "passed": cited == expected_pages, "detail": f"cited={sorted(cited)}"},
        {"id": "transfer-with-review", "passed": bool(lesson.practice) and all(
            question.feedback and all(
                hint for index, hint in enumerate(question.feedback) if index != question.answer_index
            ) for group in lesson.practice for question in group
        )},
        {"id": "clickable-prediction", "passed": any(
            isinstance(block, PredictionBlock) or isinstance(block, BinaryTraversalBlock) and block.prediction is not None
            for page in lesson.pages if page.stage == "interact" for block in page.blocks
        )},
    ]
    required_images = set(case.get("required_images", [1] if case.get("image") else []))
    if required_images:
        actual_images = {image.source.page for page in lesson.pages for image in page.images
                         if image.source.material_id == "probe"}
        checks.append({"id": "source-image", "passed": required_images <= actual_images,
                       "detail": f"missing={sorted(required_images - actual_images)}"})
    for fact in case["facts"]:
        matches = []
        for page in lesson.pages:
            if not any(source.material_id == "probe" and source.page == fact["page"] for source in page.sources):
                continue
            # Review visible teaching prose under the cited source, excluding quiz answers and source metadata.
            teaching_text = " ".join([page.title, page.introduction, *(
                value for block in page.blocks
                for value in _teaching_prose(block.model_dump())
            )])
            if re.search(fact["pattern"], " ".join(teaching_text.split()), re.IGNORECASE):
                matches.append(page.id)
        checks.append({"id": fact["id"], "passed": bool(matches), "expected": fact["expected"], "pages": matches})
    return checks


def _teaching_prose(value):
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [part for item in value for part in _teaching_prose(item)]
    if isinstance(value, dict):
        return [part for key, item in value.items()
                if key in {"title", "text", "items", "steps"} for part in _teaching_prose(item)]
    return []


def run_case(case, cases_file, settings):
    source = case.get("source_file")
    if source:
        file = cases_file.parent / source
        if file.stat().st_size > MAX_UPLOAD_BYTES:
            raise DocumentError("评测课件超过应用上传大小限制。")
        upload = (file.name, file.read_bytes())
        kind, pages = extract_document(*upload)
        selected = set(case["source_pages"])
        pages = [page for page in pages if page.number in selected]
        missing = selected - {page.number for page in pages}
        if missing:
            raise DocumentError(f"应用未从这些评测原页提取到文字 {sorted(missing)}。")
        material = MaterialRecord("probe", file.name, kind, pages)
    else:
        upload = None
        material = MaterialRecord("probe", "独立评测课件", "pdf", [
            SourcePage(number=number, text=text) for number, text in enumerate(case["pages"], 1)
        ])
    node = Node.model_validate({
        "id": case["id"], "title": case["title"], "summary": case["summary"],
        "source_pages": [page.number for page in material.pages],
        "source_refs": [{"material_id": "probe", "page": page.number} for page in material.pages],
        "blocks": [{"type": "text", "title": "主题", "text": case["summary"]}],
    })
    with tempfile.TemporaryDirectory(prefix="knowterra-maas-eval-") as root:
        root = Path(root)
        database = root / "eval.sqlite3"
        if upload and settings.vision:
            definition = ProjectDefinition.model_validate({
                "title": node.title, "description": node.summary,
                "regions": [{"id": "evaluation", "title": node.title, "summary": node.summary,
                             "nodes": [node.model_dump()]}],
            })
            prepare_course_images(database, "evaluation", definition, [material], [upload])
        if case.get("image"):
            if not settings.vision:
                raise ModelError("图片评测需要在本地开启模型识图配置。", 422)
            target = root / "course-assets" / "evaluation" / "probe" / "1.png"
            target.parent.mkdir(parents=True)
            shutil.copyfile(cases_file.parent / case["image"], target)
        return generate_lesson(replace(settings, database=database), "evaluation", node,
                               [material], case.get("neighbors", {}))


def start_run(args, cases, fingerprint):
    settings = Settings.from_environment()
    selected = list(dict.fromkeys(args.case or list(cases)))
    unknown = sorted(set(selected) - set(cases))
    if unknown:
        raise SystemExit("未知用例 " + ", ".join(unknown))
    if not settings.configured:
        raise SystemExit("本地 MaaS 模型未配置。")
    instant = datetime.now(timezone.utc)
    report_path = args.out or ROOT / ".data" / "maas-eval" / f"{instant:%Y%m%dT%H%M%S%fZ}.json"
    if report_path.exists() or review_path(report_path).exists():
        raise SystemExit("报告路径已存在，请使用新的文件名。")
    report = {
        "started_at": instant.isoformat(), "model": settings.model, "vision": settings.vision,
        "provider_host": urlsplit(settings.url).hostname,
        "cases_sha256": fingerprint, "prompt_sha256": prompt_fingerprint(),
        "planned_cases": selected, "planned_repeats": args.repeats, "results": [],
    }
    write_json(report_path, report)
    for case_id in selected:
        case = cases[case_id]
        for attempt in range(1, args.repeats + 1):
            print(f"{case_id} 第 {attempt}/{args.repeats} 次开始", flush=True)
            started = monotonic()
            result = {"case": case_id, "attempt": attempt, "review_notes": case["review_notes"]}
            try:
                lesson = run_case(case, args.cases, settings)
                result["checks"] = check_lesson(case, lesson)
                result["lesson"] = lesson.model_dump(mode="json")
                result["status"] = "needs_review" if all(check["passed"] for check in result["checks"]) else "check_failed"
            except (ModelError, DocumentError) as error:
                result.update(status="generation_failed", error=str(error))
            result["seconds"] = round(monotonic() - started, 1)
            report["results"].append(result)
            write_json(report_path, report)
            print(f"{case_id} {result['status']} ({result['seconds']} 秒)", flush=True)
    digest = hashlib.sha256(report_path.read_bytes()).hexdigest()
    write_json(review_path(report_path), {"report_sha256": digest, "runs": [
        {"case": result["case"], "attempt": result["attempt"], **dict.fromkeys(REVIEW_ITEMS), "notes": ""}
        for result in report["results"]
    ]})
    print(f"报告 {report_path}\n人工复核表 {review_path(report_path)}")
    return int(any(result["status"] != "needs_review" for result in report["results"]))


def review_path(report_path):
    return report_path.with_suffix(".review.json")


def verify_report(report, review, cases, fingerprint, min_repeats):
    failures = []
    if report["prompt_sha256"] != prompt_fingerprint():
        failures.append("生成提示已变更，需要重新跑评测。")
    if report["cases_sha256"] != fingerprint:
        failures.append("用例或原图已变更，需要重新跑评测。")
    results = {(item["case"], item["attempt"]): item for item in report["results"]}
    decisions = {(item["case"], item["attempt"]): item for item in review["runs"]}
    for case_id, case in cases.items():
        keys = sorted(key for key in results if key[0] == case_id)
        if len(keys) < min_repeats:
            failures.append(f"{case_id} 实测次数不足 {min_repeats}。")
        for key in keys:
            result = results[key]
            if "lesson" not in result or not all(check["passed"] for check in check_lesson(case, Lesson.model_validate(result["lesson"]))):
                failures.append(f"{case_id} 第 {key[1]} 次生成或自动检查未通过。")
            decision = decisions.get(key, {})
            missing = [item for item in REVIEW_ITEMS if decision.get(item) is not True]
            if missing:
                failures.append(f"{case_id} 第 {key[1]} 次尚未通过复核 {', '.join(missing)}。")
    return failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cases", type=Path, default=CASES_FILE, help="评测用例清单")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser("run", help="调用已配置的 MaaS，生成报告")
    run.add_argument("--case", action="append", help="只跑指定用例。可以多次指定")
    run.add_argument("--repeats", type=int, default=1)
    run.add_argument("--out", type=Path)
    verify = commands.add_parser("verify", help="检查报告与人工复核表是否满足评测门槛")
    verify.add_argument("report", type=Path)
    verify.add_argument("--min-repeats", type=int, default=3)
    args = parser.parse_args()
    cases, fingerprint = load_cases(args.cases)
    if args.command == "run":
        if args.repeats < 1:
            parser.error("--repeats 必须至少为 1")
        return start_run(args, cases, fingerprint)
    if args.min_repeats < 1:
        parser.error("--min-repeats 必须至少为 1")
    raw = args.report.read_bytes()
    review_file = review_path(args.report)
    if not review_file.is_file():
        raise SystemExit("缺少人工复核表。")
    review = json.loads(review_file.read_bytes())
    if review["report_sha256"] != hashlib.sha256(raw).hexdigest():
        raise SystemExit("人工复核表与原始报告不匹配。")
    report = json.loads(raw)
    settings = Settings.from_environment()
    failures = verify_report(report, review, cases, fingerprint, args.min_repeats)
    if settings.configured and (report["model"], report.get("provider_host"), report["vision"]) != (
        settings.model, urlsplit(settings.url).hostname, settings.vision
    ):
        failures.append("配置的模型、服务地址或识图开关已变更，需要重新跑评测。")
    print("\n".join(failures) if failures else "本次评测集通过。")
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
