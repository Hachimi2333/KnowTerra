from .example_lessons import teaching_blocks
from .icons import resolve_node_icon
from .ponder import resolve_node_ponder
from .schema import ProjectDefinition, SourcePage

EXAMPLE_ID = "data-structures"
EXAMPLE_MATERIAL_ID = "data-structures-doc"
EXAMPLE_TITLE = "[演示]数据结构"
EXAMPLE_FILENAME = "[演示]数据结构"

EXAMPLE_PAGES = [
    SourcePage(number=1, text="数组用连续地址保存一系列元素。已知起始地址、单元长度和下标，可以直接计算元素位置，因此按下标访问为 O(1)。在数组中部插入通常需要移动后续元素。"),
    SourcePage(number=2, text="链表通过节点中的引用建立相邻关系。要访问第 k 个节点，通常从头依次遍历。已知前驱节点时，可以通过改写指针完成插入。栈是后进先出（LIFO），队列是先进先出（FIFO）。"),
    SourcePage(number=3, text="树由根和各级子节点组成。二叉树的每个节点最多有两个孩子，并区分左孩子和右孩子。二叉搜索树中，左子树键值小于当前节点，右子树键值大于当前节点，此处假设键值不重复。"),
    SourcePage(number=4, text="二叉树的中序遍历顺序是左子树、根、右子树。对根为 4、左孩子为 2、右孩子为 6 的二叉搜索树做中序遍历，输出 2、4、6。对键值互异的二叉搜索树，中序遍历会按升序输出所有键。"),
    SourcePage(number=5, text="图由顶点和边组成，有向图的边有方向。邻接表可以记录每个顶点可达的邻居，通常适合稀疏图。邻接矩阵可以直接查询两个顶点之间是否有边。"),
    SourcePage(number=6, text="广度优先搜索使用队列逐层访问。无权图中，它可以求起点到其他顶点的最少边数。深度优先搜索沿路径深入，无法继续时回退，可用递归或显式栈实现。两种搜索都要记录已访问顶点。"),
    SourcePage(number=7, text="插入排序维护一个已排序的前缀，把下一个元素插入合适位置。数据接近有序时移动较少。归并排序将序列拆成子序列，分别排序后再合并。通常有 O(n log n) 的时间复杂度。"),
    SourcePage(number=8, text="快速排序用枢轴将序列划分，再递归排序各部分。枢轴选取影响划分均衡程度。稳定排序会保持键值相同的元素之间的原有相对顺序。时间复杂度描述输入规模增长时操作数的增长趋势。"),
]


def node(identifier, title, page, text, *, icon=None, quiz=None, extra=()):
    icon_key, icon_svg = resolve_node_icon(identifier, title, text, icon=icon)
    blocks = [*teaching_blocks(identifier), *extra]
    ponder = resolve_node_ponder(identifier, title, text, blocks=blocks)
    result = {
        "id": identifier,
        "title": title,
        "summary": text,
        "icon": icon_key,
        "icon_svg": icon_svg,
        "ponder": ponder.model_dump(mode="json"),
        "source_pages": [page],
        "source_refs": [{"material_id": EXAMPLE_MATERIAL_ID, "page": page}],
        "blocks": blocks,
    }
    if quiz:
        question, options, answer, explanation = quiz
        result["quiz"] = {"question": question, "options": options, "answer_index": answer, "explanation": explanation}
    return result


TRAVERSAL_STEPS = {
    "type": "steps",
    "title": "跟随中序遍历",
    "steps": [
        {"title": "访问左子树", "text": "从根节点 4 走到左孩子 2。它没有左孩子，记录 2。"},
        {"title": "访问根节点", "text": "回到根节点，记录 4。此时输出序列为 2、4。"},
        {"title": "访问右子树", "text": "走到右孩子 6，记录 6。遍历结束，得到 2、4、6。"},
    ],
}

CHAIN_LAB = {
    "type": "lab", "title": "断开之前，先接好新节点",
    "spec": {"version": 1, "program": {
        "kind": "chain-insert",
        "nodes": [{"id": key, "label": key.upper()} for key in ("a", "b", "c")],
        "head": "a", "links": [{"source": "a", "target": "b"}, {"source": "b", "target": "c"}],
        "after": "a", "inserted": {"id": "x", "label": "X"}, "options": ["b", "x", None],
    }},
}

BFS_LAB = {
    "type": "lab", "title": "预测下一轮的队首",
    "spec": {"version": 1, "program": {
        "kind": "bfs",
        "nodes": [{"id": key, "label": key.upper()} for key in ("s", "a", "b", "c")],
        "links": [{"source": a, "target": b} for a, b in (("s", "a"), ("s", "b"), ("a", "c"), ("b", "c"))],
        "directed": True, "start": "s", "predict_after": "s", "options": [["b", "a"], ["a", "b"], ["a", "c"]],
    }},
}


def example_project() -> ProjectDefinition:
    regions = [
        {"id": "linear", "title": "线性结构", "summary": "从连续存储到按顺序取出的数据结构。", "nodes": [
            node("array", "数组", 1, "数组把元素放在连续位置。知道下标就能计算地址，但中间插入通常要移动其他元素。", quiz=("按下标读取数组元素的时间复杂度是？", ["O(log n)", "O(1)", "O(n)"], 1, "下标可直接换算成存储偏移，一次定位即可。")),
            node("list", "链表", 2, "链表中的元素由引用连接。已知插入位置的前驱时，修改相邻节点的引用就能插入。", extra=(CHAIN_LAB,)),
            node("stack", "栈", 2, "栈只在一端加入和取出元素。最后进入的元素最先取出。", quiz=("依次压入 A、B、C 后，第一次弹出什么？", ["A", "B", "C"], 2, "栈遵循后进先出。C 最后进入，因此先弹出。")),
            node("queue", "队列", 2, "队列从一端加入、从另一端取出，像日常排队一样先到先服务。"),
        ]},
        {"id": "trees", "title": "树与二叉树", "summary": "理解分支结构，以及如何按顺序访问节点。", "nodes": [
            node("binary-tree", "二叉树", 3, "二叉树的每个节点最多有两个孩子，通常称为左孩子和右孩子。"),
            node("bst", "二叉搜索树", 3, "对键值互异的二叉搜索树，左子树的每个键都小于当前节点，右子树的每个键都大于当前节点。", quiz=("哪些键应该位于键值为 10 的节点的左子树？", ["全部大于 10", "全部小于 10", "只要不重复即可"], 1, "左子树的搜索顺序以较小的键为界，因此所有键都小于 10。")),
            node("inorder", "中序遍历", 4, "中序遍历依次访问左子树、当前节点和右子树。这个顺序能够从二叉搜索树中读出有序的键。", quiz=("对根为 4、左孩子为 2、右孩子为 6 的树做中序遍历，输出是什么？", ["4、2、6", "2、4、6", "6、4、2"], 1, "先记录左边的 2，再记录根 4，最后记录右边的 6。"), extra=(TRAVERSAL_STEPS,)),
            node("ordered-keys", "有序输出", 4, "当树满足二叉搜索树性质时，每一层都能把较小的键放在当前值之前、较大的键放在之后。"),
        ]},
        {"id": "graphs", "title": "图与遍历", "summary": "用顶点和边表示网络，学会在其中寻找路径。", "nodes": [
            node("graph", "图的基本概念", 5, "图由顶点与连接顶点的边组成。如果边带方向，从 A 到 B 的边并不表示也能从 B 到 A。"),
            node("adjacency", "邻接表", 5, "邻接表为每个顶点列出它的邻居。边较少时，只保存存在的边通常更合适。"),
            node("bfs", "广度优先搜索", 6, "广度优先搜索使用队列，先访问离起点最近的一层，再处理下一层。", quiz=("在无权图中求最少经过几条边，适合用什么？", ["广度优先搜索", "插入排序", "依次按顶点名排序"], 0, "广度优先搜索按边数逐层扩展，第一次到达目标时已经得到最少边数。"), extra=(BFS_LAB,)),
            node("dfs", "深度优先搜索", 6, "深度优先搜索沿一条路径尽可能深入，遇到无路可走或已访问的节点再回退。"),
        ]},
        {"id": "sorts", "title": "排序算法", "summary": "比较常见的排序过程，以及它们各自适合的输入。", "nodes": [
            node("insertion", "插入排序", 7, "从左向右维护有序前缀。取出下一个元素，把它插入前缀里的正确位置。"),
            node("merge", "归并排序", 7, "先把序列拆成更小的部分，各自排序后，再合并有序结果。", extra=({"type": "formula", "title": "时间复杂度", "latex": r"T(n)=O(n\log n)", "text": "分治递归有对数级层数，每层合并总工作量与元素数成正比。"},)),
            node("quick", "快速排序", 8, "选取枢轴，把比它小和比它大的元素分到两侧，再分别进行排序。"),
            node("stability", "稳定性", 8, "稳定排序会保留键值相同的元素之间原有的相对次序。", quiz=("在按分数排序时，两位同分同学保持原先的相对顺序，这体现了？", ["稳定性", "递归深度", "图的连通性"], 0, "排序前后相同键之间的相对顺序没有变化，这正是稳定性。")),
        ]},
    ]
    connections = [
        ("array", "list"), ("list", "stack"), ("list", "queue"), ("binary-tree", "bst"),
        ("bst", "inorder"), ("inorder", "ordered-keys"), ("graph", "adjacency"),
        ("adjacency", "bfs"), ("adjacency", "dfs"), ("insertion", "merge"),
        ("merge", "quick"), ("quick", "stability"), ("queue", "bfs"),
        ("stack", "dfs"), ("array", "insertion"), ("binary-tree", "graph"),
    ]
    return ProjectDefinition.model_validate({
        "title": EXAMPLE_TITLE,
        "description": "从线性结构出发，穿过树与图的分岔，抵达排序算法。",
        "regions": regions,
        "edges": [{"source": source, "target": target, "label": "知识关联"} for source, target in connections],
    })


example_world = example_project
