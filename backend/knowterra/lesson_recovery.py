"""Deterministic recovery for scripted pages that exhausted their model attempts."""

from collections.abc import Callable, Iterable
from threading import Lock

from .schema import GenerationStats, Lesson, LessonPage, LessonPageKind, LessonStatus, Node, SourceRef

PAGE_STAGES = {
    "hook": "why", "intuition": "what", "formal": "what", "demo": "interact",
    "counter": "warning", "transfer": "warning", "close": "warning",
}
_PENDING = "生成未完成"
_STATS_LOCK = Lock()


def record_block(stats: GenerationStats, reason: str) -> None:
    with _STATS_LOCK:
        stats.blocked_reasons[reason] = stats.blocked_reasons.get(reason, 0) + 1


def record_assembly_retry(stats: GenerationStats) -> None:
    with _STATS_LOCK:
        stats.assembly_retries += 1


def page_block_reason(error: Exception) -> str:
    message = str(error)
    groups = (
        ("公式指纹", "公式指纹重复"), ("claim", "页面判断不合规"), ("块标题", "块标题重复"),
        ("形式页", "形式页三要素或块数"), ("收束页", "收束结构"), ("预测关卡", "缺少演示互动"),
        ("单步跟做", "缺少演示步骤"), ("出处", "课件出处"), ("代码", "代码出处"),
        ("事实", "事实覆盖"), ("引言", "演示页引言格式"),
    )
    return next((label for token, label in groups if token in message), "讲解页结构")


def placeholder_page(
    kind: LessonPageKind, number: int, refs: list[SourceRef], reason: str, node: Node,
    excerpts: Iterable[str] = (), *, from_facts: bool = False,
) -> LessonPage:
    labels = {"hook": "学习动机", "intuition": "建立直觉", "formal": "定义与条件", "demo": "逐步演示",
              "counter": "反例", "transfer": "迁移", "close": "学习结论"}
    blocks = [dict(type="text", title="学习目标", text=node.summary)]
    blocks.extend(dict(type="text", title=f"核对材料 {index}", text=excerpt)
                  for index, excerpt in enumerate(dict.fromkeys(excerpts), 1) if excerpt.strip())
    introduction = (
        "复习时，先想一个你可能遇到的场景：你拿到了老师给的示意图、定义或例题，却暂时说不清"
        "该从哪一条规则开始。先看下面的学习目标，回到课件找出给定条件、要回答的问题，以及自己卡住的那一步，再继续核对。"
        if kind == "hook" else "这一节部分内容待完善。先用本页的学习目标和课件材料复习。"
    )
    return LessonPage(
        id=f"{kind}-{number}", stage=PAGE_STAGES[kind], kind=kind, title=f"{labels[kind]}复习提纲",
        introduction=introduction, sources=refs, blocks=blocks, degraded=True, placeholder=True,
        review_flags=[("由事实直接拼装" if from_facts else "使用可核对的原文或节点摘要"), f"{_PENDING}：{reason}"],
    )


def unavailable_lesson(
    node: Node, reason: str, *, excerpts: Iterable[str] = (), from_facts: bool = False,
) -> Lesson:
    pages = [placeholder_page(kind, index, node.source_refs, reason, node,
                              excerpts if kind == "formal" else (), from_facts=from_facts)
             for index, kind in enumerate(("hook", "formal", "close"), 1)]
    return Lesson(pages=pages, goal=node.summary[:160], status=LessonStatus.partial,
                  review_flags=[f"这一节部分内容待完善：{reason}"])


def recover_page(
    drafts: Iterable[LessonPage], goal: str,
    validate: Callable[[LessonPage], None],
) -> LessonPage | None:
    for draft in drafts:
        page = draft.model_copy(deep=True)
        flags = []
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
