"""Shared static content checks for generation and archived lesson audits."""

from collections import Counter
from itertools import combinations
import re
import unicodedata

from .lesson_quality import claim_similarity, normalized_text

MINIMUMS = {"hook": 90, "formal": 260, "demo": 320, "counter": 260, "close": 90}
GENERIC = re.compile(r"^(?:①|②|③)?(?:这是)?(?:是什么|为什么(?:需要(?:它)?)?|怎么(?:做)?|定义|概念|背景|作用|(?:边界|适用|成立)?条件|总结|注意(?:事项)?|补充|说明|其他)(?:[：:·].*|[？?]?)$")
META_ONLY = re.compile(r"^(?:(?:边界|适用|成立|常见)?(?:条件|误区|错误|注意事项|说明|补充)|与|和|及)+$")
FORMAL = (
    ("定义", r"是(?:指|把|一种|由|用|按)?|指向|表示|称为|存入|依次|编号"),
    ("动机", r"为了|避免|便于|从而|因此|就能|使得|用来|这样|只需|解决|无需|省去|可以直接"),
    ("成立条件", r"若|如果|只有|仅当|当.+时|否则|必须|限于|前提|不适用|不能|适用条件"),
)
BOUNDARY = re.compile(FORMAL[2][1])
TEMPLATE = re.compile(r"补充[：:]|修正动作[：:]\s*补充|(?:^|[。！？；;\n])\s*[（(]若[^）)\n]*[）)]")
DEGRADED_TEXT = re.compile(r"这一节部分内容待完善|可以先对照课件|按下面的顺序复习")
OCR = re.compile(r"(?:^|[。！？\n])\s*\d+\.\d+\s+[^\n]{0,120}课件")
RAW_MATH = re.compile(r"<=|>=|[⌊⌈]")
RAW_SPACE = re.compile(r"(?<=\d)[ \t]+(?=[a-zA-Z])")
LATEX_SPAN = re.compile(r"\$\$[\s\S]*?\$\$|(?<!\\)\$[^$\n]+\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]")
PAGE_REFERENCE = re.compile(r"(?:课件\s*)?第\s*\d+\s*页")
HOOK_CONDITION = re.compile(r"\d|[<>=≤≥≠]|若[^。！？；]+(?:则|就|便)|如果[^。！？；]+(?:那么|则|就|便)")
BROKEN_QUESTION = re.compile(r"改为\s*\d+\s*不变")


def count_chars(text):
    return len(re.sub(r"\s+", "", text))


def prose_fields(page):
    yield page.get("introduction", "")
    yield page.get("claim") or ""
    for block in page.get("blocks", []):
        if block.get("text"):
            yield block["text"]
        if block.get("question"):
            yield block["question"]
        for item in block.get("steps", []) + block.get("items", []):
            yield item.get("text", "")
        if block.get("prediction"):
            yield block["prediction"].get("question", "")
    for image in page.get("images", []):
        yield image.get("caption", "")
        for note in image.get("notes", []):
            yield note.get("detail", "")
    if page.get("code"):
        for note in page["code"].get("notes", []):
            yield note.get("detail", "")


def is_generic_title(title, node_title=None):
    title = title.strip().strip("「」【】")
    normalized = normalized_text(title)
    generic = GENERIC.fullmatch(title)
    if not generic:
        return bool(META_ONLY.fullmatch(normalized))
    if not re.search(r"[：:·]", title):
        return True
    key = normalized_text(node_title or "")
    width = min(len(key), 2)
    return not width or not any(key[index:index + width] in normalized for index in range(len(key) - width + 1))


def prose_advisories(page):
    for field in dict.fromkeys(prose_fields(page)):
        if match := RAW_MATH.search(LATEX_SPAN.sub("", field)):
            yield "R5", f"正文含数学符号「{match.group()}」，请移入 formula 块"
        if RAW_SPACE.search(field):
            yield "R5", "数字与变量之间有多余空格"
        if match := PAGE_REFERENCE.search(field):
            yield "R6", f"正文引用「{match.group()}」，请描述实际内容"


def normalize_math_text(text: str) -> str:
    return RAW_SPACE.sub("", text).replace("<=", "≤").replace(">=", "≥")


def normalize_page_math(draft: dict) -> None:
    for key in ("introduction", "claim"):
        if isinstance(draft.get(key), str):
            draft[key] = normalize_math_text(draft[key])

    def walk(value):
        if isinstance(value, dict):
            for key, item in value.items():
                if isinstance(item, str) and key in {"text", "question", "caption", "detail", "latex"}:
                    value[key] = normalize_math_text(item)
                elif isinstance(item, (list, dict)):
                    walk(item)
        elif isinstance(value, list):
            for item in value:
                walk(item)

    walk(draft.get("blocks", []))
    walk(draft.get("images", []))
    if isinstance(draft.get("code"), dict):
        walk(draft["code"].get("notes", []))


def answer_key(answer: str) -> str:
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", answer)).casefold()


def answer_type(answer):
    compact = answer_key(answer)
    if re.fullmatch(r"[-+]?\d+(?:\.\d+)?", compact):
        return "数字"
    if compact in {"是", "否", "对", "错", "正确", "错误", "true", "false"}:
        return "布尔"
    return "文本"


def practice_issues(groups):
    for index, group in enumerate(groups, 1):
        answers = [question["options"][question["answer_index"]].strip() for question in group]
        counts = Counter(answer_key(answer) for answer in answers)
        if len(group) >= 2 and counts and max(counts.values()) * 5 >= len(group) * 3:
            common, frequency = counts.most_common(1)[0]
            display = next(answer for answer in answers if answer_key(answer) == common)
            yield "P1", "R8", f"practice-{index}", f"正确答案 {frequency}/{len(group)} 为「{display}」"
        if group and len({answer_type(answer) for answer in answers}) < 2:
            yield "P1", "R8", f"practice-{index}", "正确答案的取值类型少于两种"
        for number, question in enumerate(group, 1):
            if BROKEN_QUESTION.search(question["question"]):
                yield "P0", "R8", f"practice-{index}/{number}", "题干含「改为数字不变」病句"
            feedback = question.get("feedback") or []
            if len(feedback) != len(question["options"]) or any(not isinstance(item, str) or not item.strip() for i, item in enumerate(feedback)
                                                                if i != question["answer_index"]):
                yield "P0", "R8", f"practice-{index}/{number}", "错项反馈缺失"


def page_issues(page, prior=(), *, node_title=None, next_title=None, next_claim=None):
    pid = page["id"]
    if page.get("degraded") or page.get("placeholder"):
        yield "DEGRADED", "—", pid, f"降级页「{page['title']}」"
        return
    kind = page.get("kind")
    blocks = page.get("blocks", [])
    texts = [block for block in blocks if block["type"] == "text"]
    body = "\n".join(prose_fields(page))
    if kind == "formal":
        for label, pattern in FORMAL:
            if not re.search(pattern, body):
                yield "ADVISORY", "R1", pid, f"正文缺少{label}"
        for block in blocks:
            if is_generic_title(block["title"], node_title):
                yield "ADVISORY", "R1", pid, f"「{block['title']}」标题为栏目名，正文 {count_chars(block.get('text', ''))} 字"
    if kind in MINIMUMS:
        size = count_chars(body) - count_chars(page.get("claim") or "")
        if size < MINIMUMS[kind]:
            yield "ADVISORY", "R2", pid, f"正文 {size} 字，少于 {MINIMUMS[kind]} 字"
        for block in texts:
            if kind == "hook":
                if not HOOK_CONDITION.search(block["text"]):
                    yield "ADVISORY", "题面条件", pid, f"「{block['title']}」题面需要具体数值、比较符或可判定的条件"
            elif count_chars(block["text"]) < 40:
                yield "ADVISORY", "R2", pid, f"「{block['title']}」请把定义写完整，而不是只写短语（{count_chars(block['text'])} 字）"
    for one, two in combinations(texts, 2):
        if claim_similarity(one["text"], two["text"]) > .75:
            yield "ADVISORY", "R3", pid, f"「{one['title']}」和「{two['title']}」正文重复"
    if kind == "close" and page.get("claim") and texts:
        conclusion = texts[0]["text"]
        if claim_similarity(conclusion, page["claim"]) >= .6:
            yield "ADVISORY", "R3", pid, "结论过于接近 claim，请改写并补充适用边界"
        if not BOUNDARY.search(conclusion):
            yield "ADVISORY", "R3", pid, "结论缺少条件或适用边界"
    for field in dict.fromkeys(prose_fields(page)):
        if match := TEMPLATE.search(field) or DEGRADED_TEXT.search(field) or OCR.search(field):
            excerpt = field[match.start():].strip().splitlines()[0][:100]
            yield "ADVISORY", "R4", pid, f"残句或模板「{excerpt}」"
    for rule, reason in prose_advisories(page):
        yield "ADVISORY", rule, pid, reason
    if kind == "close" and page.get("next_node_id"):
        guide = texts[-1]["text"] if len(texts) >= 2 else ""
        quoted = re.search(r"[「《](.{2,80})[」》]", guide)
        title = next_title or (quoted[1] if quoted else re.split(r"[。！？：:]", guide, maxsplit=1)[0])
        for earlier in prior:
            if earlier.get("kind") == "formal" and any(
                value and claim_similarity(value, earlier["title"]) > .8 for value in (title, next_claim)
            ):
                yield "ADVISORY", "R6", pid, "探索指引指向了本节已解决的内容"
                break


def audit(lesson, *, node_title=None, neighbors=None):
    pages = lesson.get("pages", [])
    findings = []
    for index, page in enumerate(pages):
        destination = (neighbors or {}).get(page.get("next_node_id"), {})
        findings.extend(page_issues(page, pages[:index], node_title=node_title,
                                    next_title=destination.get("title"), next_claim=destination.get("claim")))
    findings.extend(practice_issues(lesson.get("practice", [])))
    return findings


def metrics(lesson):
    pages = [page for page in lesson.get("pages", []) if not page.get("degraded") and not page.get("placeholder")]
    body = "\n".join(text for page in pages for text in prose_fields(page))
    answers = Counter(answer_key(question["options"][question["answer_index"]])
                      for group in lesson.get("practice", []) for question in group)
    return {
        "元标签块": sum(is_generic_title(block["title"]) for page in pages if page.get("kind") == "formal"
                       for block in page["blocks"]),
        "补充拼接词": len(re.findall(r"补充[：:]", body)),
        "待完善文案": len(DEGRADED_TEXT.findall(body)),
        "页码引用": len(PAGE_REFERENCE.findall(body)),
        "结论逐字复制": sum(bool(page.get("claim")) and any(block.get("text") == page["claim"] for block in page["blocks"])
                            for page in pages if page.get("kind") == "close"),
        "最高答案频次": max(answers.values(), default=0),
        "题数": sum(answers.values()),
    }
