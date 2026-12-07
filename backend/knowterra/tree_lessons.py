"""Reviewed lesson pages and practice for the tree course sample."""

MATERIAL_ID = "tree-representation-slides"
ARRAY = [5, 16, 39, 45, 51, 98, 100, 202, 226, 321, 368, 444, 501]

BINARY_CODE = """int BinarySearch ( StaticTable * Tbl, ElementType K)
{   /*在表Tbl中查找关键字为K的数据元素*/
    int left, right, mid, NoFound=-1;

    left = 1;                           /*初始左边界*/
    right = Tbl->Length;                /*初始右边界*/
    while ( left <= right )
    {
        mid = (left+right)/2;           /*计算中间元素坐标*/
        if( K < Tbl->Element[mid])      right = mid-1;   /*调整右边界*/
        else if( K > Tbl->Element[mid]) left = mid+1;    /*调整左边界*/
        else return mid;                /*查找成功，返回数据元素的下标*/
    }
    return NotFound;                    /*查找不成功，返回-1*/
}"""

SENTINEL_CODE = """int SequentialSearch (StaticTable *Tbl,
                      ElementType K)
{ /*在表Tbl[1]~Tbl[n]中查找关键字为K的数据元素*/
    int i;
    Tbl->Element[0] = K;   /*建立哨兵*/
    for(i = Tbl->Length; Tbl->Element[i]!= K; i--);
    return i; /*查找成功返回所在单元下标；不成功返回0*/
}"""


def source(page):
    return dict(material_id=MATERIAL_ID, page=page)


def image(page, caption, *notes):
    return dict(source=source(page), caption=caption, notes=[
        dict(label=label, x=x, y=y, detail=detail) for label, x, y, detail in notes
    ])


def code(page, text, *notes):
    return dict(source=source(page), text=text, notes=[
        dict(line=line, detail=detail) for line, detail in notes
    ])


def question(page, prompt, options, answer, explanation, feedback=()):
    return dict(review_page=page, question=prompt, options=options, answer_index=answer,
                explanation=explanation, option_feedback=list(feedback))


def binary_lesson():
    annotated_code = code(9, BINARY_CODE,
        (3, "第 3 行的变量写作 NoFound，第 14 行却使用 NotFound。原页存在命名不一致。编译时请把两处统一为 NotFound。"),
        (5, "本课件按 1 开始编号，所以初始区间为 [1,n]。换成 0 基数组时，这两条初始化语句要一起调整。"),
        (7, "等号表示 [left,left] 还有一个候选。只有左边界超过右边界，才可以退出循环。"),
        (9, "这里使用整数除法，奇数和除以 2 时去掉小数部分。实际工程可写成 left + (right-left)/2，避免直接求边界之和。"),
        (10, "若目标小于中点，因为数组升序，中点以及中点右边都不可能匹配。上界要变成 mid−1。"),
        (11, "目标大于中点时，下界变为 mid+1，保证这次已经比较过的元素不会再进入候选区间。"),
        (12, "相等立即返回中点的下标。返回的是位置，例如找到 444 返回 12。"),
        (14, "只有没有候选时才走到这里。按课件说明，失败值为 −1。"))
    return dict(pages=[
        dict(id="condition", title="第一眼看哪一格？",
             introduction="你要在下面这张升序表里找 43。如果从头找，可能得一格一格比。如果第一眼就看中间的 100，你敢立刻划掉哪些格？先选一次，再看它们为什么能被排除。",
             trace=dict(values=ARRAY, target=43),
             images=[image(6, "原课件第 6 页：二分查找的两个前提。",
                           ("为什么可以排除", 46, 32, "如果中点是 100，右侧每个值都至少是 100，43 不可能在那里。"),
                           ("为什么能直接看中点", 32, 47, "在数组中知道下标就能访问对应元素。链表通常还得沿指针走到中间。"))],
             takeaway="用一句话记住二分查找：在仍可能包含目标的区间里，每次用中点排除一段。试想把表换成 [2,9,4]。查找 4 时，如果仍因为中点 9 大于 4 而排掉右边，就会漏掉答案。"),
        dict(id="success", title="别让比较过的格子再进候选区",
             introduction="课件给了一个一定能找到的目标 444。你已经知道该留大的一侧，下一步请观察区间是从中点开始，还是从中点右边一格开始。",
             images=[image(7, "原课件第 7 页：对照你的查找路线。",
                           ("起始中点", 56, 34, "最初中点是下标 7，那里放的是 100。"),
                           ("查找结束", 82, 29, "与目标相等时返回位置，关键字 444 的下标为 12。"))],
             code=annotated_code, trace=dict(values=ARRAY, target=444),
             takeaway="程序保留的是还可能命中的下标。已经和目标比过且不相等的 mid 要移出区间，所以左右界更新为 mid+1 或 mid−1。"),
        dict(id="failure", title="只剩最后一格，能宣布找不到吗？",
             introduction="现在查 43。一路做下去，留意什么时候候选区间只剩一格。到了那一步先做选择，再去看第 7 行的等号为什么不能删。",
             images=[image(8, "原课件第 8 页：四次比较与退出条件。",
                           ("只剩一个候选", 38, 62, "left=right=4 时还有 A[4]=45 可查。"),
                           ("区间真的空了", 55, 68, "更新为 [4,3] 后停止。第 5 步只检查循环条件，没有第 5 次元素比较。"))],
             code=annotated_code, trace=dict(values=ARRAY, target=43),
             takeaway="left=right 表示还有一格。left>right 表示候选区间为空。想记牢这个区别，就把 while 条件想成「区间里还有没有位置」。"),
        dict(id="transfer", title="换个目标，自己走完一条路线",
             introduction="先找 368，再试一个课件没用过的目标 46。每一步先决定保留哪边。走完后想想：目标存在与不存在时，哪几步的判断规则是共用的？",
             trace=dict(values=ARRAY, target=368),
             takeaway="不管最后成功还是失败，每轮更新都遵守同一条规则：只排除已经证明不可能命中的位置。候选区间持续缩小，直到找到或变空。"),
    ], practice=[
        [
            question("condition", "为什么给定的升序数组能在比较中点后排除一整侧？",
                     ["因为中点一定比目标大", "因为一侧的元素大小关系都受到中点约束", "因为数组中间位置可以直接返回"], 1,
                     "升序保证中点右边不会比中点更小，左边也不会比中点更大。比较结果才能排除整段。"),
            question("success", "查找 444，第一次比较下标 7 的 100 后，新区间是什么？",
                     ["[7,13]", "[1,6]", "[8,13]"], 2,  "下标 7 已比较，444 大于 100，所以只可能在下标 8 到 13。",
                     feedback=("你选对了方向，仍把已经比较过的下标 7 留在区间里。回去看第 11 行的 mid+1。", "你排除了右半边，但目标 444 比中点 100 大。先找出图中哪些值至多为 100。", None)),
            question("failure", "查找 43，到 [4,4] 时接下来怎么做？",
                     ["先检查 A[4]=45，更新为 [4,3] 后失败", "此时立即失败", "只更新到 [4,4] 再试一次"], 0,
                      "闭区间仍有一个候选。检查过 45 后才能令 right=3 并退出。",
                     feedback=(None, "你把只有一格和区间为空当成同一种状态了。回到 [4,4]，先指一指第 4 格还在不在。", "你检查了下标 4，但更新时没有移除它。试着跟代码把 right 改为 mid−1。")),
        ],
        [
            question("transfer", "改找 368，依次检查哪些下标？",
                     ["7、10、11", "7、10、12、11", "7、10、12、13"], 1,
                     "368 大于 321、小于 444。第三次比较后只剩下标 11，它正好是 368。"),
            question("failure", "把循环条件误写成 left < right，会漏掉哪一种情况？",
                     ["第一次比较中点", "left > right 的退出检查", "最后只剩一个位置且恰好命中"], 2,
                     "严格小于会在 left=right 时提前退出，没有检查最后一个候选。"),
            question("success", "目标比中点值小，为什么上界是 mid−1？",
                     ["因为 mid 已比过，且它和右侧都可以排除", "因为 mid 永远是第一个位置", "因为目标一定在上一格"], 0,
                     "mid 不匹配，右侧因有序也不会匹配。留下 left 至 mid−1，同时保证区间收缩。"),
        ],
    ])


def sibling_lesson(diagram):
    return dict(pages=[
        dict(id="original", title="先从原图写出孩子列表",
             introduction="阅读第 15 页时只沿直接连线往下数一层。从 D 出发向下只有 H、I、J 三条线。M 虽然也在 D 的分支里，但要经过 H 才能到达。这个区别会决定编码时哪条边是孩子指针，哪条边是兄弟指针。",
             images=[image(15, "原课件第 15 页：同一棵树的两种画法。",
                           ("D 的直接孩子", 33, 31, "D 下一层直接相连的是 H、I、J。"),
                           ("M 再往下一层", 31, 49, "M 的直接父结点是 H，不能加到 D 的直接孩子列表。"))]),
        dict(id="pointers", title="逐条读原图中两个指针",
             introduction="从 D 找到第一个孩子 H，只走一次 FirstChild。随后沿 NextSibling 按顺序走过 I、J，遇到 N 停止。注意 H 自己还有一个 FirstChild 指向 M。枚举 D 的直接孩子时，要一直走兄弟链，不能在 H 处跳到 M。",
             images=[image(16, "原课件第 16 页：FirstChild 与 NextSibling 的字段和箭头。",
                           ("D 指向 H", 76, 58, "斜向下的边是 D.FirstChild。它表示孩子链从 H 开始。"),
                           ("H 指向 I", 84, 67, "横向箭头是 H.NextSibling。I 与 H 的原树父结点都是 D。"),
                           ("H 指向 M", 76, 74, "H 的向下箭头属于另一组孩子链，M 是 D 的孙辈。"))],
             blocks=[diagram]),
        dict(id="decode", title="从 Left 和 Right 还原一般树",
             introduction="第 17 页旋转了同一组关系。Left 仍表示第一个孩子，Right 仍表示下一个兄弟。B.Left=E，说明 E 是 B 的第一个孩子。B.Right=C，说明 C 与 B 同属 A。要还原 A 的直接孩子，先找 A.Left=B，再反复读 Right 得到 C、D。",
             images=[image(17, "原课件第 17 页：一般树的二叉链式表示。",
                           ("Left 指针", 48, 70, "在原树里表示第一个孩子。"),
                           ("Right 指针", 68, 77, "在原树里表示下一个兄弟，不能理解成一般树中的右孩子。"))]),
    ], practice=[
        [
            question("original", "在第 15 页的原树里，D 的直接孩子有哪些？",
                     ["H、I、J", "H、I、J、M", "只有 H"], 0, "M 要经过 H 到达，所以 D 的直接孩子只有 H、I、J。"),
            question("pointers", "从 D.FirstChild 到 H 后，怎样接着找 D 的其他孩子？",
                     ["走 H.FirstChild", "沿 NextSibling 到 I，再到 J", "退回 D，再从 D.NextSibling 开始"], 1,
                     "同一父结点的孩子串在兄弟链上。H.FirstChild 会进入下一代。"),
            question("decode", "B.Right=C 在原树里表示什么？",
                     ["C 是 B 的第一个孩子", "C 是 B 的父结点", "C 是 B 的下一个兄弟"], 2,
                     "Right 对应 NextSibling。B 与 C 同属 A。"),
        ],
        [
            question("pointers", "I 没有 FirstChild，但 NextSibling 指向 J。I 在原树中是什么？",
                     ["叶结点", "J 的父结点", "内部结点，因为有一个非空指针"], 0,
                     "判断原树中的叶结点要看是否有孩子。NextSibling 非空不影响这一点。"),
            question("decode", "从 A 开始怎样枚举 A 的三个孩子？",
                     ["连续走三次 Left", "先走 Left 到 B，再跟 Right 到 C、D", "先走 Right 到 C，再走 Left"], 1,
                     "先找到第一个孩子，其他孩子都沿这一条兄弟链到达。"),
            question("original", "把 M 加进 D 的直接孩子列表，具体错在什么地方？",
                     ["M 与 D 在同一层", "D 没有孩子", "漏看了 D 到 M 的路径经过 H"], 2,
                     "从 D 到 M 需要两条父子边，经过 H，所以 M 不是直接孩子。"),
        ],
    ])


def sentinel_lesson():
    return dict(pages=[
        dict(id="source", title="读原图和完整哨兵代码",
             introduction="先在图中找到下标 0：它留给算法临时放入 K；真实记录从 1 开始。循环从 Length 往前扫。若没有命中有效记录，到下标 0 时比较一定相等，所以循环停止并返回 0。循环末尾的分号是空循环体，扫描由 i-- 推进。",
             images=[image(5, "原课件第 5 页：顺序查找、表结构与哨兵。",
                          ("哨兵格", 89, 19, "下标 0 专门用来写入 K。有效下标是 1 到 n。"),
                          ("空循环体", 34, 49, "循环体为空，i-- 是每轮失配后的动作。"))],
             code=code(5, SENTINEL_CODE,
                       (5, "先把目标值 K 写入预留的第 0 格。"),
                       (6, "由表尾向前扫描，停止时 i 正好是真实下标或 0。"),
                       (7, "0 表示有效区间查找失败。使用哨兵以后，最坏时间复杂度仍是 O(n)。"))),
    ], practice=[[question("source", "有效位置没有 K，为什么循环仍能停止？",
                         ["下标 0 放了 K", "表一定有序", "扫描到 1 自动结束"], 0,
                         "下标 0 是预置的哨兵，命中它只代表没有找到真实记录。")]])
