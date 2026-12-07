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
                explanation=explanation, feedback=list(feedback))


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
        dict(id="condition", title="有序数组为什么能折半",
             introduction="把 [left,right] 想成所有仍可能命中的位置。假设中点是 100，目标是 43。由于已按升序排列，中点右边也至少是 100，所以一次就能排除中点及其右半边。反过来，若数组是 [2,9,4]，中点 9 大于目标 4，但排掉右边就会漏掉 4。数组还能按下标直接定位中点，两个条件共同支撑本课件的算法。",
             images=[image(6, "原课件第 6 页：二分查找的两个前提。",
                           ("关键字有序", 46, 32, "顺序提供排除整段候选项的依据。"),
                           ("按下标定位", 32, 47, "使用数组可以直接读中点，无需先从头沿链表走到中间。"))]),
        dict(id="success", title="跟着原代码找到 444",
             introduction="先把候选区间写在纸上。第一次比较下标 7 的 100，候选只剩 [8,13]。第二次比较 10 的 321，留下 [11,13]。第三次在下标 12 发现 444，于是返回下标。阅读右侧批注时，比较的是关键字，移动的是位置边界。",
             images=[image(7, "原课件第 7 页：查找 444 的三个候选区间。",
                           ("起始中点", 56, 34, "最初的闭区间长度为 13，中点是下标 7。"),
                           ("找到目标", 82, 29, "第 12 格的关键字为 444，返回 12。"))],
             code=annotated_code, trace=dict(values=ARRAY, target=444)),
        dict(id="failure", title="走完单元素区间，确认找不到 43",
             introduction="有序表里 39 与 45 相邻。查找 43 时，先比到 39，再比到 51，最后候选只剩下标 4。此时必须检查 45。由于 43 < 45，上界改成 3，区间 [4,3] 才为空。课件的第 5 步是退出条件检查，实际只比较了四个元素。",
             images=[image(8, "原课件第 8 页：四次比较与空区间。",
                           ("只剩一个候选", 38, 62, "left=right=4 时仍要检查 A[4]。"),
                           ("空区间", 55, 68, "更新为 [4,3] 后停止。失配时不会访问不存在的中点。"))],
             code=annotated_code, trace=dict(values=ARRAY, target=43)),
        dict(id="transfer", title="换一个目标，预测下一步",
             introduction="先预测找 368 时中点怎么走，随后逐步检查。再换一个不存在的数，例如 46，观察目标夹在两个相邻关键字之间时，候选区间最后怎样变空。复习时用一句话描述代码的不变量：如果目标还存在，它一定在当前闭区间内。",
             trace=dict(values=ARRAY, target=368)),
    ], practice=[
        [
            question("condition", "为什么给定的升序数组能在比较中点后排除一整侧？",
                     ["因为中点一定比目标大", "因为一侧的元素大小关系都受到中点约束", "因为数组中间位置可以直接返回"], 1,
                     "升序保证中点右边不会比中点更小，左边也不会比中点更大。比较结果才能排除整段。"),
            question("success", "查找 444，第一次比较下标 7 的 100 后，新区间是什么？",
                     ["[7,13]", "[1,6]", "[8,13]"], 2, "下标 7 已比较，444 大于 100，所以只可能在下标 8 到 13。"),
            question("failure", "查找 43，到 [4,4] 时接下来怎么做？",
                     ["先检查 A[4]=45，更新为 [4,3] 后失败", "此时立即失败", "只更新到 [4,4] 再试一次"], 0,
                     "闭区间仍有一个候选。检查过 45 后才能令 right=3 并退出。"),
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
    return dict(goal="能用两个指针还原任意结点的直接孩子，并区分孩子和兄弟。", pages=[
        dict(id="why", stage="why", title="孩子有多少个，记录就要做多大吗？", sources=[source(15)],
             introduction="看课件左边的树：C 只有一个孩子，D 有三个。假如每个结点只能留两个地址，D 怎样记下三个人？先试着想：能不能只保存队伍的第一个人，再让每个人告诉你下一位是谁？",
             images=[image(15, "原课件第 15 页：先比较 C、D 各有几个直接孩子。")]),
        dict(id="original", stage="what", title="把一组孩子串成一列", sources=[source(15), source(16)],
             introduction="想成点名：父结点只知道排在最前面的孩子，每个孩子只知道紧跟自己的人。课件把这两个地址叫 FirstChild 和 NextSibling。第一个地址进入下一层，第二个地址让你在同一组兄弟间继续往后找。",
             images=[image(16, "原课件第 16 页：记录的两个字段。",
                           ("第一个孩子", 18, 29, "父结点指向这一组孩子的第一个成员。"),
                           ("下一个兄弟", 34, 29, "同组的每个成员指向下一个兄弟，最后一个指向 N。"))]),
        dict(id="pointers", stage="how", title="沿原图找出 D 的全部孩子", sources=[source(16)],
             introduction="看右边的记录图，先圈出 D。你的目标是做一张点名表，表里只写 D 的直接孩子。用分步条逐条核对指针。",
             blocks=[dict(type="steps", title="一步一步沿着指针走", steps=[
                 dict(title="先从 D 换到下一层", text="D.FirstChild 指向 H，所以先记 H。这里走的是下一层，只走一次。"),
                 dict(title="接着留在同一层", text="H.NextSibling 指向 I，I.NextSibling 指向 J。按原顺序记下 I 和 J。"),
                 dict(title="看到空指针就收尾", text="J.NextSibling 为 N。H 的另一个指针指向 M，那会再向下一层，M 归 H。"),
             ])],
             images=[image(16, "原课件第 16 页：D 的直接孩子和 H 的子树。",
                           ("D 的孩子链从 H 开始", 78, 57, "D.FirstChild 把我们带到 H。"),
                           ("横向点名 I 和 J", 84, 68, "沿 NextSibling 读出 H、I、J。"),
                           ("M 在下一代", 76, 76, "向下走 H.FirstChild 才能到达 M。"))]),
        dict(id="lab", stage="interact", title="现在换你还原 B 的孩子", sources=[source(15), source(16)],
             introduction="把同一条规则迁移到 B。先在实验里按顺序选出 B 的直接孩子，再切换视图，核对这组名字分别是从哪条指针得到的。",
             blocks=[{**diagram, "challenge_node": "B"}]),
        dict(id="decode", stage="warning", title="二叉图上的 Right，为什么会走到兄弟？", sources=[source(16), source(17)],
             introduction="旋转后，Left 读作第一个孩子，Right 读作下一个兄弟。B.Left=E，B.Right=C。回到原树，E 属于 B 的下一代，C 和 B 都归 A。如果在原树里把 C 放到 B 下面，就把两种关系读混了。",
             next_node_id="binary-encoding",
             images=[image(17, "原课件第 17 页：同一组指针画成二叉形状。",
                           ("Left", 48, 70, "Left 是原树里的第一个孩子。"),
                           ("Right", 68, 77, "Right 是原树里的下一个兄弟。"))]),
    ], practice=[
        [
            question("original", "在第 15 页的原树里，D 的直接孩子有哪些？",
                     ["H、I、J", "H、I、J、M", "只有 H"], 0, "M 要经过 H 到达，所以 D 的直接孩子只有 H、I、J。",
                     feedback=(None, "你把孙辈 M 算进了直接孩子。回到指针图，区分 H 的横箭头和向下箭头。", "你找到了第一个孩子。接下来沿 H 的 NextSibling 读完这一列。")),
            question("pointers", "从 D.FirstChild 到 H 后，怎样接着找 D 的其他孩子？",
                     ["走 H.FirstChild", "沿 NextSibling 到 I，再到 J", "退回 D，再从 D.NextSibling 开始"], 1,
                     "同一父结点的孩子串在兄弟链上。H.FirstChild 会进入下一代。",
                     feedback=("你又走了一次孩子指针。这会数到 H 的孩子，不能继续点名 D 的其他孩子。", None, "D.NextSibling 会找到 D 自己的兄弟。现在已经到了 H，从 H 的 NextSibling 继续点名。")),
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
