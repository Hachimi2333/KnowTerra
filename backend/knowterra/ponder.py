"""Create-style 'Ponder' (按W思索) storyboard models, sanitization, and built-in scenes."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, StringConstraints

PonderShape = Literal["box", "circle", "bar", "pill"]
PonderState = Literal["default", "active", "accent", "done", "muted", "warn"]


class PonderItem(BaseModel):
    id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)]
    sublabel: Annotated[str, StringConstraints(strip_whitespace=True, max_length=20)] | None = None
    role: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)] | None = None
    shape: PonderShape = "box"
    x: Annotated[float, Field(ge=0, le=100)]
    y: Annotated[float, Field(ge=0, le=100)]
    w: Annotated[float, Field(ge=4, le=45)] | None = None
    h: Annotated[float, Field(ge=4, le=65)] | None = None
    state: PonderState = "default"


class PonderLink(BaseModel):
    source: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
    target: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=32)]
    directed: bool = True
    dashed: bool = False
    label: Annotated[str, StringConstraints(strip_whitespace=True, max_length=16)] | None = None
    state: PonderState = "default"


class PonderStep(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)]
    callout: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=72)]
    point_at: Annotated[str, StringConstraints(strip_whitespace=True, max_length=32)] | None = None
    duration_ms: Annotated[int, Field(ge=1000, le=6000)] = 2400
    items: Annotated[list[PonderItem], Field(min_length=1, max_length=14)]
    links: Annotated[list[PonderLink], Field(max_length=18)] = Field(default_factory=list)


class PonderScene(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
    steps: Annotated[list[PonderStep], Field(min_length=2, max_length=8)]


def _item(
    id: str,
    label: str,
    x: float,
    y: float,
    *,
    shape: PonderShape = "box",
    state: PonderState = "default",
    sublabel: str | None = None,
    role: str | None = None,
    w: float | None = None,
    h: float | None = None,
) -> dict[str, Any]:
    data: dict[str, Any] = {"id": id, "label": label, "x": x, "y": y, "shape": shape, "state": state}
    if sublabel:
        data["sublabel"] = sublabel
    if role:
        data["role"] = role
    if w is not None:
        data["w"] = w
    if h is not None:
        data["h"] = h
    return data


def _link(
    source: str,
    target: str,
    *,
    directed: bool = True,
    dashed: bool = False,
    label: str | None = None,
    state: PonderState = "default",
) -> dict[str, Any]:
    data: dict[str, Any] = {"source": source, "target": target, "directed": directed, "dashed": dashed, "state": state}
    if label:
        data["label"] = label
    return data


def _build_builtin_scenes() -> dict[str, PonderScene]:
    raw: dict[str, dict[str, Any]] = {
        "array": {
            "title": "数组：连续地址与移位代价",
            "steps": [
                {
                    "title": "连续存放",
                    "callout": "元素紧挨着存在连续内存格中，每个格都有固定下标。",
                    "point_at": "c0",
                    "duration_ms": 2300,
                    "items": [
                        _item("c0", "12", 18, 56, sublabel="[0]", role="首元素，起始地址 Base", state="active"),
                        _item("c1", "27", 34, 56, sublabel="[1]", role="偏移 1 格：Base + 1×size"),
                        _item("c2", "35", 50, 56, sublabel="[2]", role="偏移 2 格：Base + 2×size"),
                        _item("c3", "49", 66, 56, sublabel="[3]", role="偏移 3 格：Base + 3×size"),
                        _item("c4", "64", 82, 56, sublabel="[4]", role="末尾元素"),
                    ],
                },
                {
                    "title": "下标直达",
                    "callout": "读取 [2] 直接按 Base + 2×size 算地址，一次命中 O(1)。",
                    "point_at": "c2",
                    "duration_ms": 2500,
                    "items": [
                        _item("c0", "12", 18, 56, sublabel="[0]", state="muted"),
                        _item("c1", "27", 34, 56, sublabel="[1]", state="muted"),
                        _item("c2", "35", 50, 56, sublabel="[2]", role="一次算址直达，无需遍历", state="done"),
                        _item("c3", "49", 66, 56, sublabel="[3]", state="muted"),
                        _item("c4", "64", 82, 56, sublabel="[4]", state="muted"),
                        _item("ptr", "Base+2×s", 50, 26, shape="pill", state="accent", role="地址计算公式"),
                    ],
                    "links": [_link("ptr", "c2", state="accent")],
                },
                {
                    "title": "中部腾位",
                    "callout": "要在 [2] 插入 30，必须先把 [2..4] 整体向右挪一格。",
                    "point_at": "c3",
                    "duration_ms": 2600,
                    "items": [
                        _item("c0", "12", 16, 56, sublabel="[0]", state="muted"),
                        _item("c1", "27", 30, 56, sublabel="[1]", state="muted"),
                        _item("new", "30", 44, 26, shape="box", state="accent", role="待插入的新元素"),
                        _item("c2", "35", 58, 56, sublabel="[3]", role="被右移 1 格", state="warn"),
                        _item("c3", "49", 72, 56, sublabel="[4]", role="被右移 1 格", state="warn"),
                        _item("c4", "64", 86, 56, sublabel="[5]", role="被右移 1 格", state="warn"),
                    ],
                    "links": [_link("new", "c2", dashed=True, state="warn")],
                },
                {
                    "title": "落位完成",
                    "callout": "新元素落入空位，中部插入因搬移元素耗时 O(n)。",
                    "point_at": "new",
                    "duration_ms": 2400,
                    "items": [
                        _item("c0", "12", 16, 56, sublabel="[0]"),
                        _item("c1", "27", 30, 56, sublabel="[1]"),
                        _item("new", "30", 44, 56, sublabel="[2]", role="已插入的新元素", state="done"),
                        _item("c2", "35", 58, 56, sublabel="[3]"),
                        _item("c3", "49", 72, 56, sublabel="[4]"),
                        _item("c4", "64", 86, 56, sublabel="[5]"),
                    ],
                },
            ],
        },
        "list": {
            "title": "链表：先接后断改写指针",
            "steps": [
                {
                    "title": "链式连接",
                    "callout": "节点不必连续存放，靠 next 引用串成一条链。",
                    "point_at": "a",
                    "duration_ms": 2200,
                    "items": [
                        _item("a", "A", 20, 58, sublabel="head", role="前驱节点 A", state="active"),
                        _item("b", "B", 52, 58, role="后继节点 B"),
                        _item("c", "C", 82, 58, sublabel="null", role="尾节点 C"),
                    ],
                    "links": [_link("a", "b", label="next"), _link("b", "c", label="next")],
                },
                {
                    "title": "准备新节点",
                    "callout": "在 A 后插入 X：切忌先改 A.next，否则 B 整段丢失。",
                    "point_at": "x",
                    "duration_ms": 2500,
                    "items": [
                        _item("a", "A", 20, 58, sublabel="前驱", state="active"),
                        _item("x", "X", 36, 28, role="待插入的新节点 X", state="accent"),
                        _item("b", "B", 58, 58, sublabel="原后继"),
                        _item("c", "C", 84, 58),
                    ],
                    "links": [_link("a", "b", label="原链"), _link("b", "c")],
                },
                {
                    "title": "先接后继",
                    "callout": "第一步先让 X.next 指向 B，把后半条链牢牢接住。",
                    "point_at": "x",
                    "duration_ms": 2500,
                    "items": [
                        _item("a", "A", 20, 58, sublabel="前驱"),
                        _item("x", "X", 36, 28, role="X.next = A.next", state="done"),
                        _item("b", "B", 58, 58, state="active"),
                        _item("c", "C", 84, 58),
                    ],
                    "links": [
                        _link("a", "b", dashed=True, state="muted"),
                        _link("x", "b", label="1.先接", state="done"),
                        _link("b", "c"),
                    ],
                },
                {
                    "title": "再改前驱",
                    "callout": "第二步改写 A.next 指向 X，全程无需搬移任何节点 O(1)。",
                    "point_at": "a",
                    "duration_ms": 2600,
                    "items": [
                        _item("a", "A", 16, 56, state="done"),
                        _item("x", "X", 39, 56, role="已无缝接入链表", state="done"),
                        _item("b", "B", 62, 56),
                        _item("c", "C", 85, 56),
                    ],
                    "links": [
                        _link("a", "x", label="2.再改", state="done"),
                        _link("x", "b", state="done"),
                        _link("b", "c"),
                    ],
                },
            ],
        },
        "stack": {
            "title": "栈：后进先出（LIFO）",
            "steps": [
                {
                    "title": "压入 A",
                    "callout": "栈只允许在顶部操作，A 最先压入并落在栈底。",
                    "point_at": "a",
                    "duration_ms": 2000,
                    "items": [
                        _item("a", "A", 50, 74, w=26, sublabel="栈底", role="最先入栈的元素", state="active"),
                    ],
                },
                {
                    "title": "压入 B、C",
                    "callout": "依次压入 B 与 C，C 成为最新栈顶（top）。",
                    "point_at": "c",
                    "duration_ms": 2300,
                    "items": [
                        _item("a", "A", 50, 76, w=26, state="muted"),
                        _item("b", "B", 50, 56, w=26),
                        _item("c", "C", 50, 36, w=26, sublabel="top", role="当前栈顶元素", state="accent"),
                    ],
                },
                {
                    "title": "弹出栈顶",
                    "callout": "执行 pop：最后进入的 C 最先弹出，B 接任栈顶。",
                    "point_at": "c",
                    "duration_ms": 2500,
                    "items": [
                        _item("a", "A", 50, 76, w=26, state="muted"),
                        _item("b", "B", 50, 56, w=26, sublabel="新 top", state="active"),
                        _item("c", "C", 76, 22, w=22, sublabel="出栈", role="后进先出（LIFO）", state="done"),
                    ],
                    "links": [_link("b", "c", dashed=True, label="pop", state="done")],
                },
            ],
        },
        "queue": {
            "title": "队列：先进先出（FIFO）",
            "steps": [
                {
                    "title": "队尾入队",
                    "callout": "A、B 从队尾（rear）依次排入队列。",
                    "point_at": "b",
                    "duration_ms": 2200,
                    "items": [
                        _item("a", "A", 32, 54, sublabel="front", role="最早入队的队首元素", state="active"),
                        _item("b", "B", 54, 54, sublabel="rear", role="队尾新加入元素", state="accent"),
                    ],
                    "links": [_link("b", "a", dashed=True, state="muted")],
                },
                {
                    "title": "继续入队",
                    "callout": "C 从队尾加入，排队顺序严格保持 A → B → C。",
                    "point_at": "c",
                    "duration_ms": 2200,
                    "items": [
                        _item("a", "A", 26, 54, sublabel="front", state="active"),
                        _item("b", "B", 50, 54),
                        _item("c", "C", 74, 54, sublabel="rear", role="新队尾元素", state="accent"),
                    ],
                },
                {
                    "title": "队首出队",
                    "callout": "执行 dequeue：最早排队的 A 先离开，B 成为新队首。",
                    "point_at": "a",
                    "duration_ms": 2500,
                    "items": [
                        _item("a", "A", 14, 26, sublabel="出队", role="先到先服务（FIFO）", state="done"),
                        _item("b", "B", 36, 54, sublabel="新 front", state="active"),
                        _item("c", "C", 60, 54, sublabel="rear"),
                    ],
                    "links": [_link("b", "a", dashed=True, label="out", state="done")],
                },
            ],
        },
        "binary-tree": {
            "title": "二叉树：分清左右子树",
            "steps": [
                {
                    "title": "根节点出发",
                    "callout": "二叉树从唯一根节点向下分叉，每节点最多两个孩子。",
                    "point_at": "r",
                    "duration_ms": 2200,
                    "items": [
                        _item("r", "A", 50, 22, shape="circle", sublabel="根", role="二叉树根节点", state="accent"),
                        _item("l", "B", 30, 52, shape="circle"),
                        _item("ri", "C", 70, 52, shape="circle"),
                        _item("ll", "D", 18, 80, shape="circle"),
                        _item("lr", "E", 42, 80, shape="circle"),
                    ],
                    "links": [
                        _link("r", "l"), _link("r", "ri"),
                        _link("l", "ll"), _link("l", "lr"),
                    ],
                },
                {
                    "title": "严格区分左右",
                    "callout": "即使只有 1 个孩子，也要明确它是左孩子还是右孩子。",
                    "point_at": "l",
                    "duration_ms": 2500,
                    "items": [
                        _item("r", "A", 50, 22, shape="circle"),
                        _item("l", "B", 30, 52, shape="circle", sublabel="左孩子", role="A 的左子树根", state="active"),
                        _item("ri", "C", 70, 52, shape="circle", sublabel="右孩子", role="A 的右子树根", state="done"),
                        _item("ll", "D", 18, 80, shape="circle", sublabel="叶", state="muted"),
                        _item("lr", "E", 42, 80, shape="circle", sublabel="叶", state="muted"),
                    ],
                    "links": [
                        _link("r", "l", label="左", state="active"),
                        _link("r", "ri", label="右", state="done"),
                        _link("l", "ll", state="muted"),
                        _link("l", "lr", state="muted"),
                    ],
                },
            ],
        },
        "bst": {
            "title": "二叉搜索树：按大小剪枝查找",
            "steps": [
                {
                    "title": "有序界定",
                    "callout": "左子树全小于当前键，右子树全大于当前键。",
                    "point_at": "n10",
                    "duration_ms": 2300,
                    "items": [
                        _item("n10", "10", 50, 22, shape="circle", role="当前比较界值 10", state="accent"),
                        _item("n5", "5", 28, 52, shape="circle", sublabel="<10"),
                        _item("n15", "15", 72, 52, shape="circle", sublabel=">10"),
                        _item("n2", "2", 16, 80, shape="circle"),
                        _item("n8", "8", 40, 80, shape="circle"),
                    ],
                    "links": [
                        _link("n10", "n5"), _link("n10", "n15"),
                        _link("n5", "n2"), _link("n5", "n8"),
                    ],
                },
                {
                    "title": "查找 8：向左走",
                    "callout": "8 < 10，直接排除整个右子树，转入左分支 5。",
                    "point_at": "n5",
                    "duration_ms": 2400,
                    "items": [
                        _item("n10", "10", 50, 22, shape="circle", state="active"),
                        _item("n5", "5", 28, 52, shape="circle", role="8 < 10 进入左子树", state="accent"),
                        _item("n15", "15", 72, 52, shape="circle", state="muted"),
                        _item("n2", "2", 16, 80, shape="circle"),
                        _item("n8", "8", 40, 80, shape="circle"),
                    ],
                    "links": [
                        _link("n10", "n5", label="8<10", state="accent"),
                        _link("n10", "n15", dashed=True, state="muted"),
                        _link("n5", "n2"), _link("n5", "n8"),
                    ],
                },
                {
                    "title": "向右命中 8",
                    "callout": "8 > 5，进入右孩子并命中目标 8！",
                    "point_at": "n8",
                    "duration_ms": 2500,
                    "items": [
                        _item("n10", "10", 50, 22, shape="circle", state="done"),
                        _item("n5", "5", 28, 52, shape="circle", state="done"),
                        _item("n15", "15", 72, 52, shape="circle", state="muted"),
                        _item("n2", "2", 16, 80, shape="circle", state="muted"),
                        _item("n8", "8", 40, 80, shape="circle", sublabel="命中", role="查找目标 8", state="done"),
                    ],
                    "links": [
                        _link("n10", "n5", state="done"),
                        _link("n10", "n15", dashed=True, state="muted"),
                        _link("n5", "n2", dashed=True, state="muted"),
                        _link("n5", "n8", label="8>5", state="done"),
                    ],
                },
            ],
        },
        "inorder": {
            "title": "中序遍历：左 → 根 → 右",
            "steps": [
                {
                    "title": "1. 先访问左子树",
                    "callout": "跳过根 4，先深入左孩子 2 并记录输出 2。",
                    "point_at": "n2",
                    "duration_ms": 2300,
                    "items": [
                        _item("n4", "4", 50, 24, shape="circle"),
                        _item("n2", "2", 30, 50, shape="circle", role="第 1 个输出：左孩子", state="accent"),
                        _item("n6", "6", 70, 50, shape="circle"),
                        _item("o1", "2", 32, 82, shape="pill", state="done", role="已输出序列"),
                    ],
                    "links": [_link("n4", "n2", state="accent"), _link("n4", "n6")],
                },
                {
                    "title": "2. 再访问根节点",
                    "callout": "左子树完毕后回到根 4，把 4 写入输出序列。",
                    "point_at": "n4",
                    "duration_ms": 2300,
                    "items": [
                        _item("n4", "4", 50, 24, shape="circle", role="第 2 个输出：根节点", state="accent"),
                        _item("n2", "2", 30, 50, shape="circle", state="done"),
                        _item("n6", "6", 70, 50, shape="circle"),
                        _item("o1", "2", 32, 82, shape="pill", state="done"),
                        _item("o2", "4", 50, 82, shape="pill", state="done"),
                    ],
                    "links": [_link("n4", "n2", state="done"), _link("n4", "n6")],
                },
                {
                    "title": "3. 最后右子树",
                    "callout": "走向右孩子 6 并记录，得到升序序列 2、4、6。",
                    "point_at": "n6",
                    "duration_ms": 2500,
                    "items": [
                        _item("n4", "4", 50, 24, shape="circle", state="done"),
                        _item("n2", "2", 30, 50, shape="circle", state="done"),
                        _item("n6", "6", 70, 50, shape="circle", role="第 3 个输出：右孩子", state="done"),
                        _item("o1", "2", 32, 82, shape="pill", state="done"),
                        _item("o2", "4", 50, 82, shape="pill", state="done"),
                        _item("o3", "6", 68, 82, shape="pill", state="done"),
                    ],
                    "links": [_link("n4", "n2", state="done"), _link("n4", "n6", state="done")],
                },
            ],
        },
        "ordered-keys": {
            "title": "有序输出：中序投影成升序",
            "steps": [
                {
                    "title": "树内局部有序",
                    "callout": "BST 每一层都保证「左 < 根 < 右」。",
                    "point_at": "n4",
                    "duration_ms": 2200,
                    "items": [
                        _item("n4", "4", 50, 24, shape="circle", state="active"),
                        _item("n2", "2", 30, 48, shape="circle"),
                        _item("n6", "6", 70, 48, shape="circle"),
                        _item("n1", "1", 18, 72, shape="circle"),
                        _item("n3", "3", 40, 72, shape="circle"),
                    ],
                    "links": [
                        _link("n4", "n2"), _link("n4", "n6"),
                        _link("n2", "n1"), _link("n2", "n3"),
                    ],
                },
                {
                    "title": "垂直投影排序",
                    "callout": "按中序依次落地，所有键自动排成 1 < 2 < 3 < 4 < 6。",
                    "point_at": "n3",
                    "duration_ms": 2600,
                    "items": [
                        _item("n1", "1", 18, 66, shape="bar", h=18, state="done"),
                        _item("n2", "2", 34, 60, shape="bar", h=28, state="done"),
                        _item("n3", "3", 50, 54, shape="bar", h=38, state="done", role="自然升序"),
                        _item("n4", "4", 66, 48, shape="bar", h=48, state="done"),
                        _item("n6", "6", 82, 40, shape="bar", h=60, state="done"),
                    ],
                },
            ],
        },
        "graph": {
            "title": "图：顶点与有向边",
            "steps": [
                {
                    "title": "顶点与边",
                    "callout": "图由顶点集合 V 和边集合 E 构成，可表示任意网状关系。",
                    "point_at": "a",
                    "duration_ms": 2200,
                    "items": [
                        _item("a", "A", 24, 34, shape="circle", role="顶点 A", state="active"),
                        _item("b", "B", 74, 30, shape="circle", role="顶点 B"),
                        _item("c", "C", 70, 74, shape="circle", role="顶点 C"),
                        _item("d", "D", 28, 72, shape="circle", role="顶点 D"),
                    ],
                    "links": [
                        _link("a", "b", directed=False),
                        _link("b", "c", directed=False),
                        _link("a", "d", directed=False),
                        _link("d", "c", directed=False),
                    ],
                },
                {
                    "title": "有向边不可逆",
                    "callout": "有向边 A → B 表示单向可达，不代表能从 B 回到 A。",
                    "point_at": "b",
                    "duration_ms": 2500,
                    "items": [
                        _item("a", "A", 24, 34, shape="circle", state="active"),
                        _item("b", "B", 74, 30, shape="circle", role="仅由 A 单向指向 B", state="accent"),
                        _item("c", "C", 70, 74, shape="circle"),
                        _item("d", "D", 28, 72, shape="circle"),
                    ],
                    "links": [
                        _link("a", "b", directed=True, label="单向", state="accent"),
                        _link("b", "c", directed=True),
                        _link("d", "a", directed=True),
                        _link("c", "d", directed=True),
                    ],
                },
            ],
        },
        "adjacency": {
            "title": "邻接表：只记录真实邻居",
            "steps": [
                {
                    "title": "稀疏图结构",
                    "callout": "左侧列出每个顶点，右侧只挂接它真正相连的邻居。",
                    "point_at": "va",
                    "duration_ms": 2300,
                    "items": [
                        _item("va", "A", 20, 28, state="active", role="顶点 A 的表头"),
                        _item("vb", "B", 20, 54, role="顶点 B 的表头"),
                        _item("vc", "C", 20, 80, role="顶点 C 的表头"),
                        _item("a1", "B", 48, 28, shape="pill", state="accent"),
                        _item("a2", "C", 74, 28, shape="pill", state="accent"),
                        _item("b1", "C", 48, 54, shape="pill"),
                        _item("c1", "A", 48, 80, shape="pill"),
                    ],
                    "links": [
                        _link("va", "a1", state="accent"),
                        _link("a1", "a2", state="accent"),
                        _link("vb", "b1"),
                        _link("vc", "c1"),
                    ],
                },
                {
                    "title": "按邻边快速遍历",
                    "callout": "查询 A 的所有邻居只需顺表扫描，节省稀疏图存储空间。",
                    "point_at": "a2",
                    "duration_ms": 2400,
                    "items": [
                        _item("va", "A", 20, 28, state="done"),
                        _item("vb", "B", 20, 54, state="muted"),
                        _item("vc", "C", 20, 80, state="muted"),
                        _item("a1", "B", 48, 28, shape="pill", state="done"),
                        _item("a2", "C", 74, 28, shape="pill", role="A 的全部出边 O(deg(A))", state="done"),
                        _item("b1", "C", 48, 54, shape="pill", state="muted"),
                        _item("c1", "A", 48, 80, shape="pill", state="muted"),
                    ],
                    "links": [
                        _link("va", "a1", state="done"),
                        _link("a1", "a2", state="done"),
                        _link("vb", "b1", state="muted"),
                        _link("vc", "c1", state="muted"),
                    ],
                },
            ],
        },
        "bfs": {
            "title": "广度优先搜索：按层向外波纹扩散",
            "steps": [
                {
                    "title": "第 0 层：起点入队",
                    "callout": "起点 S 入队，距离 0。",
                    "point_at": "s",
                    "duration_ms": 2100,
                    "items": [
                        _item("s", "S", 20, 50, shape="circle", sublabel="d=0", role="搜索起点", state="accent"),
                        _item("a", "A", 48, 28, shape="circle"),
                        _item("b", "B", 48, 72, shape="circle"),
                        _item("c", "C", 78, 50, shape="circle"),
                    ],
                    "links": [_link("s", "a"), _link("s", "b"), _link("a", "c"), _link("b", "c")],
                },
                {
                    "title": "第 1 层：A、B 入队",
                    "callout": "S 出队，先访问所有相距 1 条边的邻居 A 和 B。",
                    "point_at": "a",
                    "duration_ms": 2400,
                    "items": [
                        _item("s", "S", 20, 50, shape="circle", sublabel="d=0", state="done"),
                        _item("a", "A", 48, 28, shape="circle", sublabel="d=1", role="第 1 层前沿", state="accent"),
                        _item("b", "B", 48, 72, shape="circle", sublabel="d=1", role="第 1 层前沿", state="accent"),
                        _item("c", "C", 78, 50, shape="circle"),
                    ],
                    "links": [
                        _link("s", "a", state="accent"), _link("s", "b", state="accent"),
                        _link("a", "c"), _link("b", "c"),
                    ],
                },
                {
                    "title": "第 2 层：触达 C",
                    "callout": "按层扩展，首次到达 C 即得到无权图最少边数 2。",
                    "point_at": "c",
                    "duration_ms": 2500,
                    "items": [
                        _item("s", "S", 20, 50, shape="circle", sublabel="d=0", state="done"),
                        _item("a", "A", 48, 28, shape="circle", sublabel="d=1", state="done"),
                        _item("b", "B", 48, 72, shape="circle", sublabel="d=1", state="done"),
                        _item("c", "C", 78, 50, shape="circle", sublabel="d=2", role="最短边数 2", state="done"),
                    ],
                    "links": [
                        _link("s", "a", state="done"), _link("s", "b", state="done"),
                        _link("a", "c", state="done"), _link("b", "c", dashed=True, state="muted"),
                    ],
                },
            ],
        },
        "dfs": {
            "title": "深度优先搜索：一条路走到底再回溯",
            "steps": [
                {
                    "title": "沿左支深入",
                    "callout": "从 S 出发一路向下深入 A → D，不急着看同层 B。",
                    "point_at": "d",
                    "duration_ms": 2300,
                    "items": [
                        _item("s", "S", 50, 20, shape="circle", state="done"),
                        _item("a", "A", 30, 48, shape="circle", state="active"),
                        _item("b", "B", 70, 48, shape="circle"),
                        _item("d", "D", 22, 78, shape="circle", role="当前深入到死胡同", state="accent"),
                        _item("e", "E", 78, 78, shape="circle"),
                    ],
                    "links": [
                        _link("s", "a", state="accent"), _link("a", "d", state="accent"),
                        _link("s", "b"), _link("b", "e"),
                    ],
                },
                {
                    "title": "碰壁回溯",
                    "callout": "D 无未访邻居，沿栈回退到 S 再探索右分支 B → E。",
                    "point_at": "b",
                    "duration_ms": 2500,
                    "items": [
                        _item("s", "S", 50, 20, shape="circle", state="done"),
                        _item("a", "A", 30, 48, shape="circle", state="done"),
                        _item("b", "B", 70, 48, shape="circle", role="回溯后探索新支路", state="accent"),
                        _item("d", "D", 22, 78, shape="circle", state="done"),
                        _item("e", "E", 78, 78, shape="circle", state="active"),
                    ],
                    "links": [
                        _link("s", "a", dashed=True, state="muted"),
                        _link("a", "d", dashed=True, state="muted"),
                        _link("s", "b", state="accent"),
                        _link("b", "e", state="accent"),
                    ],
                },
            ],
        },
        "insertion": {
            "title": "插入排序：维护左侧有序前缀",
            "steps": [
                {
                    "title": "取出待排元素",
                    "callout": "左侧 [2, 5, 7] 已有序，取出下一个元素 4。",
                    "point_at": "b4",
                    "duration_ms": 2200,
                    "items": [
                        _item("b2", "2", 22, 68, shape="bar", h=24, state="done"),
                        _item("b5", "5", 38, 56, shape="bar", h=44, state="done"),
                        _item("b7", "7", 54, 48, shape="bar", h=58, state="done"),
                        _item("b4", "4", 72, 34, shape="bar", h=36, role="待插入元素 4", state="accent"),
                    ],
                },
                {
                    "title": "比它大的右移",
                    "callout": "7 和 5 都大于 4，依次向右腾出空位。",
                    "point_at": "b5",
                    "duration_ms": 2300,
                    "items": [
                        _item("b2", "2", 22, 68, shape="bar", h=24, state="done"),
                        _item("b4", "4", 38, 28, shape="bar", h=36, state="accent"),
                        _item("b5", "5", 54, 56, shape="bar", h=44, role="右移让位", state="warn"),
                        _item("b7", "7", 72, 48, shape="bar", h=58, role="右移让位", state="warn"),
                    ],
                },
                {
                    "title": "插入有序位",
                    "callout": "4 落入 2 与 5 之间，有序前缀扩展到 4 个元素。",
                    "point_at": "b4",
                    "duration_ms": 2400,
                    "items": [
                        _item("b2", "2", 22, 68, shape="bar", h=24, state="done"),
                        _item("b4", "4", 38, 62, shape="bar", h=36, role="已归位", state="done"),
                        _item("b5", "5", 54, 56, shape="bar", h=44, state="done"),
                        _item("b7", "7", 72, 48, shape="bar", h=58, state="done"),
                    ],
                },
            ],
        },
        "merge": {
            "title": "归并排序：先分治拆半，再双指针合并",
            "steps": [
                {
                    "title": "1. 对半拆分",
                    "callout": "把 [6, 2, 8, 4] 拆成左右两半，各自递归排序。",
                    "point_at": "l1",
                    "duration_ms": 2200,
                    "items": [
                        _item("l1", "6", 22, 34, state="active"),
                        _item("l2", "2", 38, 34, state="active"),
                        _item("r1", "8", 62, 34, state="accent"),
                        _item("r2", "4", 78, 34, state="accent"),
                    ],
                },
                {
                    "title": "2. 子段各自有序",
                    "callout": "左半排成 [2, 6]，右半排成 [4, 8]。",
                    "point_at": "l2",
                    "duration_ms": 2200,
                    "items": [
                        _item("l2", "2", 22, 42, state="done"),
                        _item("l1", "6", 38, 42, state="done"),
                        _item("r2", "4", 62, 42, state="done"),
                        _item("r1", "8", 78, 42, state="done"),
                    ],
                },
                {
                    "title": "3. 线性合并",
                    "callout": "每次取两段队首较小者合并，总复杂度 O(n log n)。",
                    "point_at": "r2",
                    "duration_ms": 2500,
                    "items": [
                        _item("l2", "2", 20, 68, state="done"),
                        _item("r2", "4", 40, 68, role="双指针归并结果", state="done"),
                        _item("l1", "6", 60, 68, state="done"),
                        _item("r1", "8", 80, 68, state="done"),
                    ],
                },
            ],
        },
        "quick": {
            "title": "快速排序：以枢轴一分为二",
            "steps": [
                {
                    "title": "选定枢轴",
                    "callout": "选取枢轴 5，准备把其余元素按大小分到两侧。",
                    "point_at": "p5",
                    "duration_ms": 2200,
                    "items": [
                        _item("p5", "5", 20, 56, sublabel="pivot", role="划分基准枢轴", state="accent"),
                        _item("v8", "8", 40, 56),
                        _item("v2", "2", 60, 56),
                        _item("v7", "7", 80, 56),
                    ],
                },
                {
                    "title": "小于放左，大于放右",
                    "callout": "2 移到枢轴左侧，8 和 7 留在右侧；枢轴 5 永久归位！",
                    "point_at": "p5",
                    "duration_ms": 2600,
                    "items": [
                        _item("v2", "2", 20, 56, sublabel="<5", state="active"),
                        _item("p5", "5", 42, 50, sublabel="已归位", role="枢轴最终位置确定", state="done"),
                        _item("v8", "8", 66, 56, sublabel=">5", state="warn"),
                        _item("v7", "7", 84, 56, sublabel=">5", state="warn"),
                    ],
                },
            ],
        },
        "stability": {
            "title": "稳定性：等值元素保持原相对次序",
            "steps": [
                {
                    "title": "排序前：同分双元素",
                    "callout": "8(甲) 排在 8(乙) 前面，两者键值相同。",
                    "point_at": "e1",
                    "duration_ms": 2300,
                    "items": [
                        _item("e1", "8甲", 26, 56, shape="bar", h=44, role="原序第 1 个 8", state="active"),
                        _item("v3", "3", 50, 68, shape="bar", h=24),
                        _item("e2", "8乙", 74, 56, shape="bar", h=44, role="原序第 2 个 8", state="accent"),
                    ],
                },
                {
                    "title": "稳定排序后",
                    "callout": "排序后 8(甲) 依然在 8(乙) 之前，原有相对顺序不变。",
                    "point_at": "e1",
                    "duration_ms": 2600,
                    "items": [
                        _item("v3", "3", 26, 68, shape="bar", h=24, state="done"),
                        _item("e1", "8甲", 52, 56, shape="bar", h=44, sublabel="仍在前面", role="稳定排序保留次序", state="done"),
                        _item("e2", "8乙", 76, 56, shape="bar", h=44, sublabel="仍在后面", state="done"),
                    ],
                    "links": [_link("e1", "e2", label="次序不变", state="done")],
                },
            ],
        },
    }
    return {key: PonderScene.model_validate(scene) for key, scene in raw.items()}


BUILTIN_PONDER_SCENES: dict[str, PonderScene] = _build_builtin_scenes()


def sanitize_ponder_scene(raw: object) -> PonderScene | None:
    if raw is None:
        return None
    if isinstance(raw, PonderScene):
        return raw
    try:
        scene = PonderScene.model_validate(raw)
    except Exception:
        return None
    # Strip any links referencing unknown item IDs within each step.
    for step in scene.steps:
        valid_ids = {item.id for item in step.items}
        step.links = [link for link in step.links if link.source in valid_ids and link.target in valid_ids]
        if step.point_at and step.point_at not in valid_ids:
            step.point_at = step.items[0].id
    return scene


def synthesize_fallback_ponder(node_id: str, title: str, summary: str, blocks: list[Any] | None = None) -> PonderScene:
    """Guarantee every node has a clean Ponder storyboard, even for arbitrary custom courses."""
    if node_id in BUILTIN_PONDER_SCENES:
        return BUILTIN_PONDER_SCENES[node_id]

    block_titles: list[str] = []
    for block in blocks or []:
        block_title = getattr(block, "title", None) or (block.get("title") if isinstance(block, dict) else None)
        if isinstance(block_title, str) and block_title.strip():
            block_titles.append(block_title.strip()[:18])

    short_title = title.strip()[:18] or "核心概念"
    short_summary = summary.strip()[:66] or f"围绕「{short_title}」梳理关键结构与推导过程。"

    if len(block_titles) >= 2:
        t1, t2 = block_titles[0], block_titles[1]
        t3 = block_titles[2] if len(block_titles) >= 3 else "核心结论"
        return PonderScene.model_validate({
            "title": f"{short_title} · 脉络推演",
            "steps": [
                {
                    "title": "核心切入",
                    "callout": short_summary,
                    "point_at": "core",
                    "duration_ms": 2400,
                    "items": [
                        _item("core", short_title[:12], 50, 30, shape="pill", state="accent", role=short_title),
                        _item("s1", t1[:10], 24, 68, state="active", role=t1),
                        _item("s2", t2[:10], 50, 68, state="muted", role=t2),
                        _item("s3", t3[:10], 76, 68, state="muted", role=t3),
                    ],
                    "links": [_link("core", "s1", state="active"), _link("s1", "s2", dashed=True, state="muted"), _link("s2", "s3", dashed=True, state="muted")],
                },
                {
                    "title": "关键展开",
                    "callout": f"顺着「{t1}」进入「{t2}」，建立完整机制。",
                    "point_at": "s2",
                    "duration_ms": 2400,
                    "items": [
                        _item("core", short_title[:12], 50, 30, shape="pill", state="done"),
                        _item("s1", t1[:10], 24, 68, state="done", role=t1),
                        _item("s2", t2[:10], 50, 68, state="accent", role=t2),
                        _item("s3", t3[:10], 76, 68, state="active", role=t3),
                    ],
                    "links": [_link("core", "s1", state="done"), _link("s1", "s2", state="accent"), _link("s2", "s3", state="active")],
                },
                {
                    "title": "收束掌握",
                    "callout": f"串联「{t3}」，右侧便签可展开查看详细说明。",
                    "point_at": "s3",
                    "duration_ms": 2400,
                    "items": [
                        _item("core", short_title[:12], 50, 30, shape="pill", state="done"),
                        _item("s1", t1[:10], 24, 68, state="done", role=t1),
                        _item("s2", t2[:10], 50, 68, state="done", role=t2),
                        _item("s3", t3[:10], 76, 68, state="done", role=t3),
                    ],
                    "links": [_link("core", "s1", state="done"), _link("s1", "s2", state="done"), _link("s2", "s3", state="done")],
                },
            ],
        })

    return PonderScene.model_validate({
        "title": f"{short_title} · 概念思索",
        "steps": [
            {
                "title": "概念定位",
                "callout": short_summary,
                "point_at": "core",
                "duration_ms": 2400,
                "items": [
                    _item("core", short_title[:12], 50, 50, shape="circle", state="accent", role=short_title),
                ],
            },
            {
                "title": "展开学习",
                "callout": "点击右侧便签查看完整讲解、公式与测验。",
                "point_at": "notes",
                "duration_ms": 2400,
                "items": [
                    _item("core", short_title[:12], 32, 50, shape="circle", state="done", role=short_title),
                    _item("notes", "右侧便签", 72, 50, shape="pill", state="active", role="展开详细内容"),
                ],
                "links": [_link("core", "notes", state="active")],
            },
        ],
    })


def resolve_node_ponder(
    node_id: str,
    title: str,
    summary: str,
    ponder: object = None,
    blocks: list[Any] | None = None,
) -> PonderScene:
    parsed = sanitize_ponder_scene(ponder)
    if parsed is not None:
        return parsed
    return synthesize_fallback_ponder(node_id, title, summary, blocks)
