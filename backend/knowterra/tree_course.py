"""Reviewed learning content for the 17-slide tree representation sample."""

from .schema import ProjectDefinition, SourcePage
from .tree_lessons import MATERIAL_ID, binary_lesson, sentinel_lesson, sibling_lesson

TREE_ID = "tree-representation"
TREE_MATERIAL_ID = MATERIAL_ID
TREE_TITLE = "3.1 树与树的表示"

# Page-level reading notes. The supplied PDF itself is not bundled.
TREE_PAGES = [
    SourcePage(number=number, text=text)
    for number, text in enumerate((
        "本节标题：3.1 树与树的表示。",
        "家谱图引入层次关系。同类应用还有组织结构与图书分类。",
        "从分层组织引出问题：怎样减少查找时的比较？",
        "给定关键字 K，从记录集中寻找同关键字的记录。静态集合固定，动态集合还需插入和删除。",
        "顺序查找从下标 n 向前扫描。下标 0 放哨兵 K，返回 0 表示失败，最坏 O(n)。",
        "二分查找的课件实现使用按关键字升序存放且可按下标访问的数组。",
        "13 个元素中查找 444，依次比较下标 7、10、12，成功返回 12。",
        "同一数组查找 43，比较下标 7、3、5、4，候选区间变成 [4,3]，查找失败。",
        "闭区间二分查找：left <= right 时比较中点，更新到 mid±1，失败返回 -1。",
        "11 个元素的判定树以 6 为根，四层各有 1、2、4、4 个结点。等概率成功查找的 ASL 为 3。",
        "根 A 的四棵子树分别以 B、C、D、E 为根。E 单独也是一棵树，故孩子数可以为 0。",
        "三幅反例图检查横边形成的环、共享孩子和重复父结点。非空树的 N 个结点有 N−1 条边。",
        "度、叶结点、父子和兄弟。术语图中 A 的孩子是 B、C、D，D 的孩子为 I、J、K。",
        "路径长度数边，层次从根的第 1 层算起。例图 A → D → I → M 有 3 条边，M 在第 4 层。",
        "孩子列表图：A→B,C,D；B→E,F；C→G；D→H,I,J；E→K,L；H→M。",
        "FirstChild 指第一个孩子，NextSibling 指下一个兄弟，N 表示空。D 的孩子沿 H→I→J 枚举。",
        "同一组指针画成二叉形式。Left 对应 FirstChild，Right 对应 NextSibling。",
    ), start=1)
]


def lesson(identifier, title, pages, summary, sections, quiz=None, steps=(), diagram=None):
    question = None
    if quiz:
        prompt, options, answer, explanation = quiz
        question = dict(question=prompt, options=options, answer_index=answer, explanation=explanation)
    blocks = [dict(type="text", title=heading, text=body) for heading, body in sections]
    if steps:
        blocks.append(dict(type="steps", title="逐步读图", steps=[
            dict(title=heading, text=body) for heading, body in steps
        ]))
    if diagram:
        blocks.append(diagram)
    return dict(
        id=identifier, title=title, summary=summary, blocks=blocks, quiz=question,
        source_pages=pages,
        source_refs=[dict(material_id=TREE_MATERIAL_ID, page=page) for page in pages],
    )


def tree_project() -> ProjectDefinition:
    regions = [
        dict(id="motivation", title="什么是树", summary="从层次关系到查找动机", nodes=[
            lesson("hierarchy", "层次关系与查找动机", [1, 2, 3], "家谱、组织和分类体系可以用层次关系描述。",
                   [("怎么看家谱图", "顶端代表层次的起点，往下的每条边表示直接关系。同一父结点可以有多个孩子。判断结构时要读连线，不能只看人物排在哪一行。"),
                    ("分层何时减少查找", "如果每次比较都能确定某些分支不可能含有目标，就可以跳过这些分支。接下来用有序表的二分查找观察这个过程。")]),
        ]),
        dict(id="search", title="查找", summary="从扫描到判定树", nodes=[
            lesson("search-types", "静态查找与动态查找", [4], "给定关键字 K，找出集合中关键字相同的记录。",
                   [("区分依据", "静态查找的记录集合固定。动态查找还要支持记录的插入与删除，需要考虑更新后如何维护结构。"),
                    ("例子", "搜索已发布且本学期固定的课程表，可视为静态查找。随借阅不断更新的馆藏登记，则要支持动态操作。")]),
            lesson("sentinel", "顺序查找与哨兵", [5], "从表尾向前比较，在预留的第 0 格放一个保证相等的值。",
                   [("读代码", "下标 1 到 n 保存有效记录。先写 Element[0] = K，然后从 n 开始递减。若有效数据都不相等，扫描到 0 必然停止，调用者用返回值 0 判定失败。"),
                    ("复杂度与限制", "哨兵省去循环里的显式边界判断，最坏仍要比较全部有效记录，时间复杂度为 O(n)。第 0 格必须可写。从表尾扫描时，重复键会先命中较大的下标。")],
                   ("有效位置没有 K，为什么仍能停止？", ["下标 0 放了 K", "数组一定有序", "扫描到下标 1 自动结束"], 0, "第 0 格是哨兵，停止时返回 0 表示有效位置没有命中。")),
            lesson("binary-search", "二分查找：闭区间与终止", [6, 7, 8, 9], "在有序数组里保留仍可能包含目标的闭区间。",
                   [("区间规则", "若 K 小于中点值，保留 [left, mid−1]；若较大，保留 [mid+1, right]。等于时返回 mid。left 与 right 相等时仍有一个候选，只有 left > right 才判定失败。每轮候选规模约减半，最坏 O(log n)。"),
                    ("课件原数组", "下标从 1 开始，依次为 5、16、39、45、51、98、100、202、226、321、368、444、501。")],
                   ("在课件原数组查 368，依次比较哪些下标？", ["7、10、11", "7、10、12、11", "7、10、12，查找失败"], 1, "比较 444 后保留 [11,11]，仍要比较第 11 个元素。"),
                   steps=[("找 444", "中点依次为 7、10、12，前两轮保留右半边，第 3 次比较相等。"),
                          ("找 43", "中点依次为 7、3、5、4。检查下标 4 后区间为 [4,3]，没有第 5 次元素比较，返回 −1。")]),
            lesson("decision-tree", "判定树：层次与平均查找长度", [10], "比较过程可以画成树，成功比较次数等于命中结点的层次。",
                   [("读判定树", "11 个有序位置第一次比较位置 6。目标较小转向 3，较大转向 9。找位置 8 的路径为 6→9→7→8，共 4 次。"),
                    ("计算平均值", "四层各有 1、2、4、4 个结点。等概率成功查找的 ASL 为 (1×1+2×2+4×3+4×4)/11 = 3。按中点二分的非空判定树深度为 floor(log₂n)+1。失败查找需另行计算。")],
                   ("找第 5 个位置，比较几次？", ["2 次", "3 次", "4 次"], 2, "路径是 6→3→4→5。根所在第 1 层也算一次比较。")),
        ]),
        dict(id="definition", title="树的定义", summary="递归结构、树的判定与术语", nodes=[
            lesson("root-subtrees", "空树、根和递归子树", [11], "从根向下拆出互不相交的子树，每棵子树仍是一棵树。",
                   [("按图拆分", "去掉根 A 后，B 分支有 B、F、G、L；C 分支有 C、H；D 分支有 D、I、J、K、M；E 分支只含 E。每个结点只属于其中一支。"),
                    ("单结点边界", "课件写 m>0，但图中的 E 本身就是只有根的单结点树。完整定义允许根有零棵子树，零个结点则称空树。")],
                   ("一棵仅含根 E 的树有几棵直接子树？", ["零棵", "一棵", "定义不允许"], 0, "E 没有孩子，直接子树数为 0。")),
            lesson("non-trees", "树与非树：环和唯一父结点", [12], "从根检查可达性，并检查每个非根结点的父结点是否唯一。",
                   [("读三张反例", "左图加 C–D 后形成 A–C–D–A 的环。中图由 B 和 C 同时连到 E，子树共享结点。右图由 A 和 D 同时连到 G，G 有两个父结点。"),
                    ("边数怎么用", "每个非根结点贡献一条父子边，所以 N 个结点的非空树有 N−1 条边。仅满足边数不足以判定为树，例如三角环加一个孤立结点。")],
                   ("4 个结点、3 条边就可以断定是树吗？", ["可以", "不可以，还要检查结构"], 1, "三角环加孤立结点也满足 4 个结点、3 条边。")),
            lesson("degree-family", "度、叶结点与亲属关系", [13], "度数直接孩子，兄弟结点有同一个父结点。",
                   [("以术语图为准", "A 的孩子是 B、C、D，D 的孩子是 I、J、K。D 的度为 3，整棵树的最大度也是 3。叶结点是 F、H、J、K、L、M。"),
                    ("读图时问两次", "先查直接连边，再查父结点。I、J、K 是兄弟，因为它们同属 D。两个结点处在同一层，仍需查父结点才知道是否为兄弟。")],
                   ("I 的兄弟结点是？", ["A、D", "J、K", "L、M"], 1, "I、J、K 的直接父结点都是 D。")),
            lesson("path-depth", "路径、祖先、层次与深度", [14], "路径长度数边。按课件约定，根在第 1 层。",
                   [("沿图跟一遍", "A→D→I→M 经过 4 个结点、3 条边。M 的层次为 4，根到 M 的路径长度为 3。这张图最深到第 4 层。"),
                    ("祖先和子孙", "按严格祖先的约定，M 的祖先是 A、D、I。D 的子孙是 I、J、K、M，其中 M 通过 I 才能到达。")],
                   ("D 到 M 的路径长度与 M 的层次分别是？", ["2、4", "3、4", "2、3"], 0, "D→I→M 有两条边，M 的层次要从根 A 开始计算。")),
        ]),
        dict(id="representation", title="树的表示", summary="从孩子列表到二叉链式表示", nodes=[
            lesson("child-lists", "读图：每个结点的孩子列表", [15], "先按直接连线写出孩子列表，再转换成固定两个指针的结构。",
                   [("原图关系", "A→B,C,D；B→E,F；C→G；D→H,I,J；E→K,L；H→M。其余结点没有孩子。这里的 A–M 和前两页术语图有不同的连线。"),
                    ("为什么要换一种表示", "各结点的孩子数不同。可以把第一个孩子保存在结点里，再通过兄弟链枚举同一组孩子。")],
                   ("按第 15 页原图，H 的直接孩子是谁？", ["I", "J", "M"], 2, "M 由 H 向下一条边到达，I 和 J 是 H 的兄弟。")),
            lesson("child-sibling", "儿子–兄弟表示法", [15, 16, 17], "FirstChild 找第一个孩子，NextSibling 找同一父结点下的下一个兄弟。",
                   [("看清指针含义", "N 是空指针。A.FirstChild=B，B.NextSibling=C，C.NextSibling=D。B、C、D 都是 A 的孩子。I 的 FirstChild 为空，NextSibling 为 J，因此 I 在原树里仍是叶结点。"),
                    ("还原一组孩子", "从 D 的第一个孩子 H 出发，沿兄弟链得 H、I、J。M 由 H 的孩子指针到达，属于再下一层。")],
                   ("D 的直接孩子有哪些？", ["H、I、J", "H、M", "H、I、J、M"], 0, "H、I、J 构成兄弟链，M 是 H 的孩子。"),
                   steps=[("找到起点", "读 D.FirstChild 得到 H。"), ("沿兄弟链", "依次从 H 到 I、J；J.NextSibling 为空。"), ("区分下一代", "H.FirstChild=M，因此 M 不在 D 的直接孩子列表里。")],
                   diagram=dict(type="tree-representation", title="在孩子列表和指针之间切换", root="A",
                                children={"A": ["B", "C", "D"], "B": ["E", "F"], "C": ["G"],
                                          "D": ["H", "I", "J"], "E": ["K", "L"], "F": [], "G": [],
                                          "H": ["M"], "I": [], "J": [], "K": [], "L": [], "M": []})),
            lesson("binary-encoding", "用二叉链式结构表示一般树", [16, 17], "把 FirstChild 记作 Left，把 NextSibling 记作 Right。",
                   [("理解旋转图", "第 17 页的旋转只改变图的摆放。编码后 B.Left=E、B.Right=C。在原树中，E 是 B 的第一个孩子，C 是 B 的下一个兄弟。"),
                    ("如何逆向还原", "想找 A 的全部孩子，从 A.Left 到 B，然后连续沿 Right 读出 C、D。第 10 页判定树的两条分支表示比较结果，本页则编码孩子和兄弟关系。")],
                   ("沿 B.Right 到 C，原树里 B 和 C 是什么关系？", ["B 是 C 的父结点", "B 和 C 是兄弟", "C 是 B 的祖先"], 1, "Right 编码 NextSibling，B 和 C 都是 A 的孩子。")),
        ]),
    ]
    for region in regions:
        for node in region["nodes"]:
            if node["id"] == "binary-search":
                node["lesson"] = binary_lesson()
            elif node["id"] == "sentinel":
                node["lesson"] = sentinel_lesson()
            elif node["id"] == "child-sibling":
                node["lesson"] = sibling_lesson(node["blocks"][-1])

    maps = dict(id="course", title=TREE_TITLE,
                route="推荐先做顺序和二分查找，再从判定树进入树的定义，最后把原树转换为两个指针。复习时可以直接进入任一区域。",
                children=[
                    dict(id="start", title="什么是树", route="先从家谱图读出层次关系，再思考怎样减少查找比较。", node_ids=["hierarchy"]),
                    dict(id="search-map", title="查找", route="先分清集合是否会更新，再比较静态查找的两种算法。",
                         node_ids=["search-types"], children=[
                             dict(id="static-search", title="静态查找", route="先理解哨兵，再手算二分成功和失败，最后从判定树计算平均比较次数。",
                                  node_ids=["sentinel", "binary-search", "decision-tree"]),
                         ]),
                    dict(id="definition-map", title="树的定义", route="先按根拆分子树，再判别反例，最后沿真实连线计算度、路径和层次。",
                         node_ids=["root-subtrees", "non-trees", "degree-family", "path-depth"]),
                    dict(id="representation-map", title="树的表示", route="先写出原树的孩子列表，再读两个指针，最后从二叉形式还原原树。",
                         node_ids=["child-lists", "child-sibling", "binary-encoding"]),
                ])
    return ProjectDefinition.model_validate(dict(
        title=TREE_TITLE, description="从查找引入树，再理解一般树的定义、度与层次，以及儿子–兄弟表示法。",
        regions=regions, exploration_map=maps,
        edges=[dict(source=source, target=target, label="先修") for source, target in (
            ("hierarchy", "search-types"), ("search-types", "sentinel"),
            ("sentinel", "binary-search"), ("binary-search", "decision-tree"),
            ("decision-tree", "root-subtrees"), ("root-subtrees", "non-trees"),
            ("root-subtrees", "degree-family"), ("degree-family", "path-depth"),
            ("degree-family", "child-lists"), ("child-lists", "child-sibling"),
            ("child-sibling", "binary-encoding"),
        )],
    ))
