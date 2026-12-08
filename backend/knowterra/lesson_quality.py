"""Quality checks for individually generated lesson pages."""

import logging
import re
import unicodedata
from collections import defaultdict
from decimal import Decimal
from hashlib import sha256

from pydantic import BaseModel, ConfigDict, StrictBool, TypeAdapter

from .schema import FormulaBlock, LessonPage, LessonQuestion, ShortText, TextBlock

logger = logging.getLogger(__name__)

# BLOCK = ValueError. WARN = persisted flag. ADVISORY = log only.
FORMAL_FIELDS = (
    ("definition", "是什么", r"是什么|指的是|定义"),
    ("reason", "为什么需要", r"为什么|动机|需要|解决了"),
    ("boundary", "边界条件", r"不成立|边界|前提|限制"),
)
PAGE_BODY_LIMITS = {"hook": 150, "formal": 500, "demo": 680, "counter": 540, "close": 220}
EMPTY_SLOT = "为缺失位置保留空槽，使编号连续"
EMPTY_SLOT_LIMIT = "空结点不是真实结点，原树结构不变，只是为了让下标连续"
POSITIONAL_STORAGE = re.compile(r"完全二叉树.{0,28}顺序存储")
FILL_COMPLETE_TREE = re.compile(r"补(?:成|齐成|全成|足成|空[结节]点.{0,5}补成)(?:一棵)?完全二叉树")
LATEX_MARKUP = re.compile(r"\\[A-Za-z]+|\\[()[\]]|(?<!\\)\$[^$]+\$")
MATH_NOTATION = re.compile(
    LATEX_MARKUP.pattern + r"|[⌊⌋⌈⌉]|"
    r"(?<![a-zA-Z])(?:\d\s*[a-zA-Z]|[a-zA-Z])\s*(?:<=|>=|[≤≥=])\s*(?:[a-zA-Z]|\d+\s*[a-zA-Z])|"
    r"(?<![a-zA-Z])(?:\d\s*[a-zA-Z]|[a-zA-Z])\s*\+\s*\d+"
)


def normalized_text(text: str) -> str:
    return "".join(char for char in unicodedata.normalize("NFKC", text).casefold() if char.isalnum())


def normalized_title(title: str) -> str:
    title = unicodedata.normalize("NFKC", title).strip("「」【】[] ")
    title = re.sub(r"^(?:(?:第\s*)?[0-9一二三四五六七八九十]+(?:步[、.)：:\s]*|[、.)：:\s]+)|[①②③④⑤][-、.:\s]*|(?:步骤|要素|小节)\s*\d*\s*[-、.:\s]+)+", "", title)
    return normalized_text(re.split(r"[:·]", title, maxsplit=1)[0])


def claim_similarity(first: str, second: str) -> float:
    def bigrams(text: str) -> set[str]:
        normalized = normalized_text(text)
        return {normalized[index:index + 2] for index in range(len(normalized) - 1)}

    left, right = bigrams(first), bigrams(second)
    return len(left & right) / len(left | right) if left or right else float(normalized_text(first) == normalized_text(second))


def _normalized_latex(latex: str) -> str:
    latex = unicodedata.normalize("NFKC", latex)
    return re.sub(r"\\(?:left|right)\b|\\[,;! ]|\s+", "", latex).strip("$")


def latex_fingerprint(latex: str) -> str:
    return sha256(_normalized_latex(latex).encode("utf-8")).hexdigest()[:16]


def latex_equations(latex: str) -> set[str]:
    equations = set()
    for part in re.split(r"\\q?quad|\\\\|[;,]", _normalized_latex(latex)):
        name, equals, value = part.partition("=")
        if equals and value:
            # Conditions in trailing parentheses do not make the repeated equation new.
            value = re.sub(r"\((?=[^()]*(?:[<>]|\\(?:le|ge|text)))[^()]*\)$", "", value)
            equations.add(name + equals + value)
    return equations


def page_material(page: LessonPage) -> list[dict[str, str]]:
    return [
        {"标题": block.title, **({"latex 指纹": latex_fingerprint(block.latex)} if isinstance(block, FormulaBlock) else {})}
        for block in page.blocks
    ]


def page_body_size(page: LessonPage) -> int:
    texts = [page.introduction]
    for block in page.model_dump()["blocks"]:
        texts.extend(block[key] for key in ("title", "text", "question") if isinstance(block.get(key), str))
        for step in (*block.get("steps", []), *block.get("items", [])):
            texts.extend(step[key] for key in ("title", "text") if isinstance(step.get(key), str))
        texts.extend(block.get("options", []))
        if prediction := block.get("prediction"):
            texts.extend([prediction["question"], *prediction["options"]])
    return sum(len(re.sub(r"\s+", "", text)) for text in texts)


def validate_formal_blocks(page: LessonPage) -> None:
    if len(page.blocks) > 5:
        raise ValueError("形式页最多 5 个块。")
    titles = [normalized_title(block.title) for block in page.blocks]
    if len(set(titles)) != len(titles):
        raise ValueError("形式页块标题归一化后重复。")
    for _, label, pattern in FORMAL_FIELDS:
        if sum(bool(re.search(pattern, normalized_text(block.title))) for block in page.blocks) != 1:
            raise ValueError(f"形式页「{label}」要素必须恰好出现一次。")


def validate_page_quality(
    page: LessonPage, prior: list[LessonPage], goal: str, next_title: str | None,
) -> list[str]:
    """Raise for BLOCK checks and return WARN findings for an otherwise usable page."""
    warnings = []
    if page.placeholder:
        if not page.degraded or not page.blocks or not page.review_flags:
            raise ValueError("降级页必须明确标记并保留可阅读内容。")
        return warnings
    if page.kind == "hook":
        if len("".join(page.introduction.split())) < 80:
            raise ValueError("悬念页引言至少需要 80 字。")
    elif page.kind is not None and not page.blocks:
        raise ValueError("讲解页至少需要一个有内容的块。")
    fallback_claim = page.degraded and page.claim == goal[:40]
    if not fallback_claim and (not page.claim or re.search(r"[？?][」”）)]*$", page.claim.rstrip())):
        raise ValueError("本页 claim 必须是一句陈述，不能是问句。")
    if not fallback_claim and normalized_text(page.claim) == normalized_text(goal):
        raise ValueError("本页 claim 必须是当前页的判断，不能照抄全节主张。")
    if prior and not fallback_claim and not prior[-1].degraded:
        similarity = claim_similarity(prior[-1].claim or "", page.claim)
        if similarity > 0.9:
            raise ValueError("本页 claim 与上一页过于相似，请写出本页独有的判断。")
        if similarity >= 0.8:
            warnings.append(f"本页 claim 与上一页相似度为 {similarity:.3f}，请核对两页的判断是否各有侧重。")
    seen = {
        latex_fingerprint(block.latex)
        for earlier in prior for block in earlier.blocks if isinstance(block, FormulaBlock)
    }
    current = defaultdict(list)
    for block in page.blocks:
        if isinstance(block, FormulaBlock):
            current[latex_fingerprint(block.latex)].append(block.title)
    for fingerprint, titles in current.items():
        boundary_reuse = (
            page.kind == "formal" and len(titles) == 2
            and sum(bool(re.search(FORMAL_FIELDS[2][2], normalized_text(title))) for title in titles) == 1
        )
        if fingerprint in seen or (len(titles) > 1 and not boundary_reuse):
            raise ValueError(f"公式指纹 {fingerprint} 已经使用过。")
    if page.kind == "formal":
        validate_formal_blocks(page)
        if any(re.search(r"例题|例子|代入|验一遍|跟做", normalized_title(block.title)) for block in page.blocks):
            warnings.append("形式页疑似提前演示了例子，请核对分工。")
    elif page.kind == "demo":
        previous_equations = {
            equation for earlier in prior for block in earlier.blocks if isinstance(block, FormulaBlock)
            for equation in latex_equations(block.latex)
        }
        if any(isinstance(block, FormulaBlock) and latex_equations(block.latex) & previous_equations
               for block in page.blocks):
            warnings.append("演示页疑似复述之前的通用等式，请核对公式所带的条件。")
        if LATEX_MARKUP.search(page.introduction):
            raise ValueError("演示页引言不要列公式。")
        first = page.blocks[0] if page.blocks else None
        if (not isinstance(first, TextBlock) or not re.search(r"例子|例题|实例|案例|场景|输入", first.title)
                or MATH_NOTATION.search(first.text)
                or re.search(r"定义为|公式(?:是|为)|是什么|指的是|称为", first.text)):
            warnings.append("演示页第一块疑似没有定位例子，或在复述定义、公式。")
    elif page.kind == "close":
        if len(page.blocks) < 2:
            raise ValueError("收束页至少需要学习结论与探索指引两个块。")
        takeaways = [block for block in page.blocks if isinstance(block, TextBlock)
                     and normalized_text(page.claim) in normalized_text(block.text)]
        if not takeaways:
            raise ValueError("收束页需要复述本页 claim 的结论块。")
        if next_title and not any(isinstance(block, TextBlock) and block not in takeaways
                                  and next_title in block.text for block in page.blocks):
            raise ValueError("探索指引必须写出下一节点的完整标题。")
    return warnings


def log_page_advisories(pages: list[LessonPage]) -> None:
    average = sum(page_body_size(page) for page in pages) / len(pages)
    logger.info("微课页均正文字符数 %.1f，超过 520：%s。", average, "是" if average > 520 else "否")
    for page in pages:
        if page.kind == "intuition" and any(
            MATH_NOTATION.search(text)
            for text in [page.introduction, *(block.text for block in page.blocks if isinstance(block, TextBlock))]
        ):
            logger.info("直觉页 %s 疑似含数学符号。", page.id)


class OptionVerdict(BaseModel):
    model_config = ConfigDict(extra="forbid")
    correct: StrictBool
    basis: ShortText


_OPTION_VERDICTS = TypeAdapter(list[OptionVerdict])
_NUMERIC_VALUE = re.compile(r"[-+]?\d+(?:\.\d+)?")


def validate_quiz_verdicts(question: LessonQuestion, raw_verdicts: object) -> None:
    verdicts = _OPTION_VERDICTS.validate_python(raw_verdicts)
    if len(verdicts) != len(question.options):
        raise ValueError("独立核题必须逐项返回真假和依据。")
    correct = [index for index, verdict in enumerate(verdicts) if verdict.correct]
    if len(correct) != 1:
        raise ValueError(f"独立核题判定有 {len(correct)} 个正确选项，必须恰好一个。")
    if correct[0] != question.answer_index:
        raise ValueError("独立核题结果和出题答案不一致。")
    seen_text = set()
    seen_values = set()
    for option, verdict in zip(question.options, verdicts, strict=True):
        text = normalized_text(option)
        values = {
            Decimal(value) for value in _NUMERIC_VALUE.findall(unicodedata.normalize("NFKC", option))
        }
        signature = verdict.correct, frozenset(values)
        if text in seen_text or (values and signature in seen_values):
            raise ValueError("题目有重复或等价选项。")
        seen_text.add(text)
        if values:
            seen_values.add(signature)
