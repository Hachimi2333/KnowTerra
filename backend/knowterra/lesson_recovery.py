"""Deterministic recovery for scripted pages that exhausted their model attempts."""

import re
from collections.abc import Callable, Iterable
from threading import Lock

from .lesson_quality import FORMAL_FIELDS, latex_fingerprint, normalized_text, normalized_title
from .schema import FormulaBlock, GenerationStats, Lesson, LessonPage, LessonPageKind, LessonStatus, Node, SourceRef
from .schema import _LESSON_PAGE_LIMITS

PAGE_STAGES = {
    "hook": "why", "intuition": "what", "formal": "what", "demo": "interact",
    "counter": "warning", "transfer": "warning", "close": "warning",
}
_PENDING = "生成未完成"
_STATS_LOCK = Lock()


def record_block(stats: GenerationStats, reason: str) -> None:
    with _STATS_LOCK:
        stats.blocked_reasons[reason] = stats.blocked_reasons.get(reason, 0) + 1


def page_block_reason(error: Exception) -> str:
    message = str(error)
    groups = (
        ("公式指纹", "公式指纹重复"), ("claim", "页面判断不合规"), ("块标题", "块标题重复"),
        ("形式页", "形式页三要素或块数"), ("收束页", "收束结构"), ("预测关卡", "缺少演示互动"),
        ("单步跟做", "缺少演示步骤"), ("出处", "课件出处"), ("代码", "代码出处"),
        ("事实", "事实覆盖"), ("引言", "演示页引言格式"),
    )
    return next((label for token, label in groups if token in message), "讲解页结构")


def placeholder_page(kind: LessonPageKind, number: int, refs: list[SourceRef], reason: str) -> LessonPage:
    labels = {"hook": "学习动机", "intuition": "建立直觉", "formal": "定义与条件", "demo": "逐步演示",
              "counter": "反例", "transfer": "迁移", "close": "学习结论"}
    return LessonPage(
        id=f"{kind}-{number}", stage=PAGE_STAGES[kind], kind=kind, title=f"{labels[kind]}待补充",
        introduction="这一节部分内容待完善。此页生成未完成，可重试生成。",
        sources=refs, degraded=True, placeholder=True, review_flags=[f"{_PENDING}：{reason}"],
    )


def unavailable_lesson(node: Node, reason: str) -> Lesson:
    kinds: list[LessonPageKind] = ["hook", "formal", "demo", "close"]
    if _LESSON_PAGE_LIMITS[node.level][0] >= 6:
        kinds[1:1] = ["intuition"]
        kinds.insert(-1, "counter")
    pages = [placeholder_page(kind, index, node.source_refs, reason) for index, kind in enumerate(kinds, 1)]
    return Lesson(pages=pages, goal=node.summary[:160], status=LessonStatus.partial,
                  review_flags=[f"这一节部分内容待完善：{reason}"])


def recover_page(
    drafts: Iterable[LessonPage], prior: list[LessonPage], goal: str,
    validate: Callable[[LessonPage], None],
) -> LessonPage | None:
    earlier_formulas = {latex_fingerprint(block.latex)
                        for page in prior for block in page.blocks if isinstance(block, FormulaBlock)}
    for draft in drafts:
        page = draft.model_copy(deep=True)
        flags = []
        titles = set()
        formulas = set(earlier_formulas)
        blocks = []
        for block in page.blocks:
            title = normalized_title(block.title)
            digest = latex_fingerprint(block.latex) if isinstance(block, FormulaBlock) else None
            boundary = page.kind == "formal" and bool(re.search(FORMAL_FIELDS[2][2], normalized_text(block.title)))
            if (page.kind == "formal" and title in titles) or (digest and digest in formulas and not boundary):
                flags.append("删除了重复块。")
                continue
            titles.add(title)
            if digest:
                formulas.add(digest)
            blocks.append(block)
        page.blocks = blocks
        page.degraded = True
        try:
            validate(page)
        except ValueError as error:
            if "claim" not in str(error):
                continue
            page.claim = goal[:40]
            flags.append("本页判断未通过校验，暂用全节目标的前 40 字。")
            try:
                validate(page)
            except ValueError:
                continue
        if page.kind == "demo":
            flags.append("请复核演示，本页可能只保留可跟做的步骤。")
        if flags:
            page.review_flags = list(dict.fromkeys(flags))
            return page
    return None
