"""Compute and verify the exercises for binary-search-tree operations."""

import json
import re
from dataclasses import dataclass, replace
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StrictInt, TypeAdapter, model_validator

from .model import ModelError, Settings, complete, decode_object, supports_maas_lesson_streaming
from .schema import LessonQuestion, PredictionBlock, Step, StepsBlock, TextBlock

Operation = Literal["find", "insert", "delete"]
Strategy = Literal["successor", "predecessor"]
Key = Annotated[StrictInt, Field(ge=-999, le=999)]


class BstCase(BaseModel):
    keys: Annotated[list[Key], Field(min_length=3, max_length=10)]
    target: Key
    strategy: Strategy = "successor"

    @model_validator(mode="after")
    def distinct_keys(self):
        if len(set(self.keys)) != len(self.keys):
            raise ValueError("The initial keys must be distinct")
        return self


class BstDraft(BstCase):
    options: Annotated[list[Key | None], Field(min_length=3, max_length=5)]
    answer_index: Annotated[StrictInt, Field(ge=0, le=4)]


@dataclass
class BstResult:
    answer: int | None
    path: list[int]
    replacement_path: list[int]
    root: int | None
    ordered: list[int]
    children: dict[int, list[int | None]]


def operation_for(title: str, region: str) -> Operation | None:
    if not re.search(r"二叉搜索树|二叉查找树|\bBST\b", f"{title} {region}", re.IGNORECASE):
        return None
    if "删除" in title:
        return "delete"
    if "插入" in title:
        return "insert"
    operation_title = re.sub("二叉搜索树|二叉查找树|BST", "", title, flags=re.IGNORECASE)
    if re.search("查找|搜索|find", operation_title, re.IGNORECASE) and not re.search("静态|动态|最大|最小|接口", title):
        return "find"
    return None


def evaluate(operation: Operation, case: BstCase) -> BstResult:
    root = case.keys[0]
    children: dict[int, list[int | None]] = {root: [None, None]}

    def search(target: int) -> list[int]:
        path = []
        current = root
        while current is not None:
            path.append(current)
            if target == current:
                break
            current = children[current][int(target > current)]
        return path

    for key in case.keys[1:]:
        parent = search(key)[-1]
        children[parent][int(key > parent)] = key
        children[key] = [None, None]

    path = search(case.target)
    answer = path[-1]
    replacement_path = []
    expected = set(case.keys)
    if operation == "insert":
        if case.target in expected:
            raise ValueError("An insertion exercise must use a new key")
        children[answer][int(case.target > answer)] = case.target
        children[case.target] = [None, None]
        expected.add(case.target)
    elif operation == "delete":
        target = case.target
        if target not in expected:
            raise ValueError("A deletion exercise must use an existing key")
        parent = path[-2] if len(path) > 1 else None
        left, right = children[target]
        if left is not None and right is not None:
            successor = case.strategy == "successor"
            candidate = right if successor else left
            side = 0 if successor else 1
            replacement_path.append(candidate)
            while children[candidate][side] is not None:
                candidate = children[candidate][side]
                replacement_path.append(candidate)
            replacement_parent = replacement_path[-2] if len(replacement_path) > 1 else target
            slot = int(candidate > replacement_parent)
            children[replacement_parent][slot] = children[candidate][1 - side]
            children[candidate] = children[target].copy()
            answer = candidate
        else:
            answer = left if left is not None else right
        if parent is None:
            root = answer
        else:
            children[parent][int(target > parent)] = answer
        del children[target]
        expected.remove(target)

    ordered = []
    seen = set()

    def inorder(key: int | None, lower: float, upper: float):
        if key is None:
            return
        if key in seen or not lower < key < upper:
            raise ValueError("The result must remain a binary search tree")
        seen.add(key)
        left, right = children[key]
        inorder(left, lower, key)
        ordered.append(key)
        inorder(right, key, upper)

    inorder(root, float("-inf"), float("inf"))
    if seen != expected:
        raise ValueError("The result must contain exactly the expected keys")
    return BstResult(answer, path, replacement_path, root, ordered, children)


def _numbers(values: list[int]) -> str:
    return " → ".join(map(str, values))


def _question(operation: Operation, case: BstCase) -> str:
    start = f"依次插入这些键，得到一棵二叉搜索树：{_numbers(case.keys)}。"
    if operation == "find":
        return f"{start}查找 {case.target} 时，最后访问哪个结点？"
    if operation == "insert":
        return f"{start}插入 {case.target} 时，新结点挂在哪个父结点下？"
    rule = "右子树最小键" if case.strategy == "successor" else "左子树最大键"
    return f"{start}删除 {case.target}。若它有两个孩子，选{rule}。哪个键会接到 {case.target} 原来的位置？"


def _steps(operation: Operation, case: BstCase, result: BstResult) -> list[Step]:
    steps = [Step(title="从根开始比较", text=f"检查的结点依次是 {_numbers(result.path)}。")]
    if operation == "find":
        conclusion = f"最后访问 {result.answer}。"
        conclusion += "这个键与目标相等，查找成功。" if result.answer == case.target else "下一条分支为空，目标键不存在。"
    elif operation == "insert":
        side = "左" if case.target < result.answer else "右"
        conclusion = f"从 {result.answer} 往{side}走时遇到空位置，把 {case.target} 接到它的{side}孩子位置。"
    elif result.replacement_path:
        side = "右子树并一路往左" if case.strategy == "successor" else "左子树并一路往右"
        conclusion = (f"进入{side}，依次检查 {_numbers(result.replacement_path)}。用 {result.answer} 替代 {case.target}，"
                      f"再把 {result.answer} 从原位置摘下；它若还有一个孩子，就把那个孩子接回原位置。")
    elif result.answer is None:
        conclusion = f"{case.target} 是叶结点，清空它原来占据的孩子位置。"
    else:
        conclusion = f"{case.target} 只有一个孩子 {result.answer}，用这个孩子接回原位置。"
    steps.append(Step(title="执行当前操作", text=conclusion))
    steps.append(Step(title="核对操作后的中序顺序", text=_numbers(result.ordered)))
    return steps


def _label(key: int | None) -> str:
    return "无替代键" if key is None else str(key)


def _tree_text(result: BstResult) -> str:
    positions = {key: index * 5 + 2 for index, key in enumerate(result.ordered)}
    level = [result.root] if result.root is not None else []
    lines = []
    width = len(positions) * 5
    while level:
        labels = [" "] * width
        edges = [" "] * width
        following = []
        for key in level:
            label = str(key)
            center = positions[key]
            start = center - len(label) // 2
            labels[start:start + len(label)] = label
            for child, slash in zip(result.children[key], ("/", chr(92)), strict=True):
                if child is not None:
                    edges[(center + positions[child]) // 2] = slash
                    following.append(child)
        lines.append("".join(labels).rstrip())
        if following:
            lines.append("".join(edges).rstrip())
        level = following
    return "\n```tree\n" + ("\n".join(lines) or "（空树）") + "\n```"


def verified_question(operation: Operation, draft: BstDraft, review_page: str) -> LessonQuestion:
    result = evaluate(operation, draft)
    if len(set(draft.options)) != len(draft.options) or draft.answer_index >= len(draft.options):
        raise ValueError("Use distinct answer options and a valid answer index")
    if draft.options[draft.answer_index] != result.answer:
        raise ValueError(f"The proposed answer does not match the computed answer ({_label(result.answer)})")
    explanation = " ".join(step.text for step in _steps(operation, draft, result))
    return LessonQuestion(
        question=_question(operation, draft), options=[_label(key) for key in draft.options],
        answer_index=draft.answer_index, explanation=explanation, review_page=review_page,
        feedback=[None if index == draft.answer_index else "从根重新比较，再按题目指定的规则检查最后一步。"
                  for index in range(len(draft.options))],
    )


def generate_practice(settings: Settings, operation: Operation, title: str, review_page: str) -> list[LessonQuestion]:
    rules = {
        "find": "答案是查找 target 时最后访问的键，目标可以存在，也可以不存在。",
        "insert": "target 必须是新键，答案是插入后这个新结点的父结点。",
        "delete": "target 必须已存在，答案是接到 target 原来位置的键。删叶结点时答案为 null。"
                  "有两个孩子时，successor 取右子树最小键，predecessor 取左子树最大键。",
    }
    prompt = (
        f"为二叉搜索树微课「{title}」设计三道使用不同输入的练习。{rules[operation]}"
        "keys 为依次插入的 3 至 10 个不同整数，值在 -999 至 999，target 是操作键。"
        "删除题应符合标题指定的孩子数。options 给 3 至 5 个不同整数或 null，填从零开始的正确选项下标。"
        '只返回 JSON 对象 {"cases":[{"keys":[...],"target":整数,"strategy":"successor",'
        '"options":[...],"answer_index":整数}]}。不要返回解释。'
    )
    config = replace(settings, stream=True, disable_thinking=True) if supports_maas_lesson_streaming(settings) else settings
    messages = [
        {"role": "system", "content": "生成可执行的二叉搜索树测验。每道题的答案会由程序复算。"},
        {"role": "user", "content": prompt},
    ]
    for attempt in range(2):
        try:
            payload = decode_object(complete(config, messages))
            cases = TypeAdapter(list[BstDraft]).validate_python(payload.get("cases"))
            if len(cases) != 3 or len({(tuple(case.keys), case.target, case.strategy) for case in cases}) != 3:
                raise ValueError("Provide exactly three exercises with different inputs")
            if operation == "delete":
                for case in cases:
                    result = evaluate(operation, case)
                    actual = 2 if result.replacement_path else int(result.answer is not None)
                    expected = 0 if "叶" in title else 1 if "一个孩子" in title else 2 if "两个" in title else actual
                    if actual != expected:
                        raise ValueError(f"Case deleting {case.target} must have {expected} children")
            return [verified_question(operation, case, review_page) for case in cases]
        except ValueError as error:
            if attempt:
                raise ModelError("测验答案没有通过程序复算，已保留讲解。请重试测验。") from error
            messages.append({"role": "user", "content": f"上次未通过校验，请修正并返回三题：{str(error)[:1200]}"})
    raise AssertionError("Practice validation exhausted its attempts")


def walkthrough(operation: Operation, title: str):
    keys = [41, 30, 50, 15, 35, 34, 45, 55]
    if operation == "delete":
        target = 15 if "叶" in title else 35 if "一个孩子" in title else 41
    else:
        target = 34 if operation == "find" else 33
    case = BstCase(keys=keys, target=target)
    result = evaluate(operation, case)
    distractors = [key for key in keys if key != result.answer][:2]
    options = [distractors[0], result.answer, distractors[1]]
    blocks = _steps(operation, case, result)
    original = result if operation == "find" else evaluate("find", case)
    if operation != "find":
        blocks[-1].text += _tree_text(result)
    return [
        TextBlock(type="text", title="程序推演 · 补充例子",
                  text="从根开始比较。先看操作前的树，提交预测后再核对程序推演。" + _tree_text(original)),
        PredictionBlock(type="prediction", title="预测操作结果", question=_question(operation, case),
                        options=[_label(key) for key in options], answer_index=1, explanation=blocks[1].text),
        StepsBlock(type="steps", title="逐步核对", steps=blocks),
    ]
