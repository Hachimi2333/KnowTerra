"""Deterministic recovery for scripted pages that exhausted their model attempts."""

import re
import unicodedata
from collections import defaultdict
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


def _clean_excerpt(value: str) -> str:
    value = value.translate(str.maketrans({"\uf070": "", "\uf0eb": "⌊", "\uf0fb": "⌋", "\ufffd": ""}))
    lines = []
    for line in value.splitlines():
        line = "".join(char for char in line if unicodedata.category(char) != "Co").strip()
        line = re.sub(r"^[■□◆●•]+\s*|^是(?=非根结点[（(])", "", line)
        if line:
            lines.append(line)
    return "\n".join(lines)


def _fact_blocks(summary: str, excerpts: Iterable[str]) -> list[dict]:
    groups = defaultdict(list)
    labels = ("概念与存储规则", "计算关系与成立条件", "例子与图中对应关系", "代码与执行步骤")
    groups[labels[0]].append(summary.strip())
    for excerpt in dict.fromkeys(_clean_excerpt(raw) for raw in excerpts):
        if not excerpt:
            continue
        if re.search(r"\b(?:typedef|struct|return)\b|[{};]\s*(?://|$)", excerpt) and not re.search(r"[\u4e00-\u9fff]", excerpt):
            label = labels[3]
        elif re.search(r"图中|例如|举例|示例|^结点\s+[A-Z]", excerpt):
            label = labels[2]
        elif re.search(r"父子关系|父结点|左右孩子|(?:左|右)孩子|若|条件|≤|>=|<=", excerpt):
            label = labels[1]
        else:
            label = labels[0]
        if excerpt not in groups[label]:
            groups[label].append(excerpt)
    blocks = []
    for label in labels:
        body = "\n".join(groups[label])
        if not body:
            continue
        if len(body) <= 1800:
            blocks.append(dict(type="text", title=label, text=body))
            continue
        # An unusually large source stays accessible through its original reference.
        chunks = [body[i:i + 1700].strip() for i in range(0, min(len(body), 13600), 1700)]
        if len(body) > 13600:
            chunks[-1] += "\n其余原文见本页的课件出处。"
        blocks.append(dict(type="steps", title=label, steps=[
            {"title": label, "text": item} for item in chunks
        ]))
    return blocks


def grounded_opening(node: Node, refs: list[SourceRef], excerpts: Iterable[str]) -> dict:
    lines = [line.strip() for excerpt in excerpts for line in excerpt.splitlines() if line.strip()]
    if node.id == "traversal-leaves" and any("左右子树" in line and "同时为空" in line for line in lines):
        return dict(type="prediction", title="先判断一个结点",
                    question="结点 B 没有左孩子，右孩子是 C。只打印叶结点时，B 会被打印吗？",
                    options=["会", "不会"], answer_index=1, explanation="B 还有右孩子 C，左右子树没有同时为空。")
    if lines and refs:
        excerpt = lines[0][:46]
        return dict(type="prediction", title="先核对一个课件条件",
                    question=f"核对课件出处（含第 {refs[0].page} 页），哪项是本节可核对的摘录？",
                    options=[excerpt, "没有可核对的摘录"], answer_index=0,
                    explanation="第一项可在提供的课件摘录中直接核对。")
    return dict(type="prediction", title="检查课件出处",
                question="这节课未读取到可核对的原句或图示。现在能确认课件给出的结论吗？",
                options=["能", "不能"], answer_index=1, explanation="需要先打开可核对的课件出处。")


def validate_recovery_page(page: LessonPage, prior: Iterable[LessonPage] = ()) -> None:
    if not page.placeholder or not page.degraded or not page.review_flags:
        raise ValueError("降级页必须明确标记。")
    if page.kind == "hook":
        if not any(block.type == "prediction" and len(block.options) >= 2 for block in page.blocks):
            raise ValueError("降级开场必须有可作答的问题和至少两个选项。")
    elif not page.blocks:
        raise ValueError("降级讲解页必须保留可阅读内容。")
    if page.kind == "formal" and (len(page.blocks) > 4 or any(re.fullmatch(r"核对材料\s*\d+", block.title) for block in page.blocks)):
        if "降级形式页建议按含义归组，不超过四块。" not in page.review_flags:
            page.review_flags.append("降级形式页建议按含义归组，不超过四块。")
    if page.kind == "close":
        conclusion = next((block.text for block in page.blocks
                           if block.type == "text" and block.title == "这一节的结论"), "")
        if (len(conclusion) < 60 or not conclusion.startswith("结论")) and "降级收束宜给出明确结论。" not in page.review_flags:
            page.review_flags.append("降级收束宜给出明确结论。")
        ending = re.sub(r"\W+", "", conclusion.removeprefix("结论").strip("：:"))
        intro = re.sub(r"\W+", "", page.introduction)
        for earlier in prior:
            if earlier.kind != "hook":
                continue
            opening = re.sub(r"\W+", "", earlier.introduction)
            if opening and (opening in ending or intro == opening):
                if "降级收束复用了开场。" not in page.review_flags:
                    page.review_flags.append("降级收束复用了开场。")
                break


def placeholder_page(
    kind: LessonPageKind, number: int, refs: list[SourceRef], reason: str, node: Node,
    excerpts: Iterable[str] = (), *, from_facts: bool = False,
) -> LessonPage:
    labels = {"hook": "从一个具体卡点开始", "intuition": "理解课件中的直观关系", "formal": "核对规则、条件与例子",
              "demo": "对照原课件走一遍", "counter": "检查哪些条件容易漏掉", "transfer": "换一个输入核对",
              "close": "收束结论与适用范围"}
    if kind == "hook":
        lines = list(excerpts)
        introduction = "先试一个可以核对的问题。" if lines else "当前课件出处暂不可核对。"
        blocks = [grounded_opening(node, refs, lines)]
    elif kind == "close":
        introduction = "这一节部分内容待完善。收束时，核对课件给出的规则在什么条件下适用。"
        statements = [
            line.strip("；;。") for raw in excerpts for line in _clean_excerpt(raw).splitlines()
            if re.search(r"按.+(?:存储|编号|访问|遍历)|指向|仅当|当且仅当", line) and len(line) <= 100
        ]
        main = statements[0].replace("：按", "按", 1) if statements else node.summary.strip().rstrip("。")
        conclusion = (
            f"结论：{main}。应用到新题时，先把题目的已知条件与课件逐项对照，"
            "再决定能用哪条规则；必要条件缺失时，先解释缺了什么，别直接沿用原例题的结果。"
        )
        blocks = [dict(type="text", title="这一节的结论", text=conclusion[:1800])]
    else:
        introduction = "这一节部分内容待完善。可以先对照课件，按下面的顺序复习。"
        blocks = _fact_blocks(node.summary, excerpts)
    page = LessonPage(
        id=f"{kind}-{number}", stage=PAGE_STAGES[kind], kind=kind, title=labels[kind],
        introduction=introduction, sources=refs, blocks=blocks, degraded=True, placeholder=True,
        review_flags=[("由事实直接拼装" if from_facts else "使用可核对的原文或节点摘要"), f"{_PENDING}：{reason}"],
    )
    validate_recovery_page(page)
    return page


def unavailable_lesson(
    node: Node, reason: str, *, excerpts: Iterable[str] = (), from_facts: bool = False,
) -> Lesson:
    facts = list(excerpts)
    pages = [placeholder_page(kind, index, node.source_refs, reason, node,
                              facts if kind in {"hook", "formal", "close"} else (), from_facts=from_facts)
             for index, kind in enumerate(("hook", "formal", "close"), 1)]
    for index, page in enumerate(pages):
        validate_recovery_page(page, pages[:index])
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
