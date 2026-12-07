"""Reviewed micro-lessons for the supplied binary-tree traversal chapter."""

from .schema import ProjectDefinition, SourcePage
from .tree_lessons import question

TRAVERSAL_ID = "binary-tree-traversal"
TRAVERSAL_MATERIAL_ID = "binary-tree-traversal-slides"
TITLE = "3.3 二叉树的遍历"
FILENAME = f"{TITLE}（原页与逐页导读）"
TREE = {"A": ("B", "C"), "B": ("D", "F"), "C": ("G", "I"), "D": (None, None),
        "F": ("E", None), "G": (None, "H"), "I": (None, None), "E": (None, None), "H": (None, None)}
EXPRESSION = {"r": ("l", "m"), "l": ("a", "n"), "n": ("b", "c"), "m": ("s", "g"),
              "s": ("p", "f"), "p": ("d", "e"), **{label: (None, None) for label in "abcdefg"}}
REBUILT = {"a": ("b", "f"), "b": ("c", "d"), "c": (None, None), "d": ("e", None), "e": (None, None),
           "f": ("g", None), "g": ("h", "i"), "h": (None, None), "i": (None, "j"), "j": (None, None)}

PAGES = [
    SourcePage(number=i, text=text) for i, text in enumerate((
        "3.3 二叉树的遍历。课件从递归遍历开始，再讲非递归遍历和层序，最后介绍四类应用。",
        "先序根、左、右；课件树输出 A B D F E C G H I。打印语句在两次递归之前。",
        "中序左、根、右；课件树输出 D B E F A G H C I。打印语句在两次递归之间。",
        "后序左、右、根；课件树输出 D E F B H G I C A。打印语句在两次递归之后。",
        "三种深度优先遍历沿同一轮廓线经过各节点，以叉圈、星形、三角标记访问时机。",
        "中序非递归用堆栈保存尚未访问的结点和需要回到的位置。",
        "中序非递归完整代码：沿左链压栈；在左边为空时弹栈访问；再转向右子树。",
        "课件追问怎样做非递归先序与后序。红色打印语句移入内层循环可改成先序。后序仍需要记录右子树是否处理。",
        "层序的动机：二维结构线性化，保存暂时还没访问的孩子。堆栈与队列决定待访问结点的优先顺序。",
        "层序访问 A B C D F G I E H。根先入队，每次访问队首，再按左、右次序将非空孩子加入队尾。",
        "层序遍历完整代码：空树直接返回，AddQ 入队，DeleteQ 出队；左右孩子非空时才入队。",
        "输出叶结点：左右子树必须同时为空。课件 C 代码的 BT-Left 漏了 >。",
        "二叉树高度：空树为 0，非空树高度为 max(HL, HR)+1，需先求左右子树高度。",
        "表达式树：先序产生前缀，后序产生后缀；中序得到中缀的符号顺序，须用括号保留树的结合关系。",
        "仅凭先序 A B 和后序 B A，无法判断 B 在 A 的左边还是右边。一般情况下有中序才能区分；唯一性还要求结点身份可区分。",
        "先序首项确定根，用根在中序中的位置切开左右两侧，再按各侧长度切分先序并递归。",
        "先序 a b c d e f g h i j，中序 c b e d a h g i j f。序列区段不配套表示输入无效；后序+中序用后序末项取根。",
    ), 1)
]


def src(number):
    return {"material_id": TRAVERSAL_MATERIAL_ID, "page": number}


def picture(number, caption, *notes):
    return dict(source=src(number), caption=caption, notes=[
        dict(label=label, x=x, y=y, detail=detail) for label, x, y, detail in notes
    ])


def original_code(number, text, *notes):
    return dict(source=src(number), text=text.strip(), notes=[
        dict(line=line, detail=detail) for line, detail in notes
    ])


def lab(mode, title, root="A", tree=TREE, **options):
    return dict(type="binary-traversal", mode=mode, title=title, root=root, children=tree, **options)


def page(identifier, stage, title, introduction, refs, **content):
    return dict(id=identifier, stage=stage, title=title, introduction=introduction,
                sources=[src(n) for n in refs], **content)


def node(identifier, title, summary, pages, goal, questions):
    numbers = sorted({r["page"] for item in pages for r in item["sources"]})
    return dict(id=identifier, title=title, summary=summary, source_pages=numbers, source_refs=[src(n) for n in numbers],
                blocks=[dict(type="text", title=title, text=summary)], lesson=dict(goal=goal, pages=pages, practice=questions))


RECURSIVE = {
    "pre": r"""
void PreOrderTraversal( BinTree BT )
{
    if( BT ) {
        printf(“%d”, BT->Data);
        PreOrderTraversal( BT->Left );
        PreOrderTraversal( BT->Right );
    }
}""",
    "in": r"""
void InOrderTraversal( BinTree BT )
{
    if( BT ) {
        InOrderTraversal( BT->Left );
        printf(“%d”, BT->Data);
        InOrderTraversal( BT->Right );
    }
}""",
    "post": r"""
void PostOrderTraversal( BinTree BT )
{
    if( BT ) {
        PostOrderTraversal( BT->Left );
        PostOrderTraversal( BT->Right);
        printf(“%d”, BT->Data);
    }
}""",
}
STACK_CODE = r"""
void InOrderTraversal( BinTree BT )
{   BinTree T=BT;
    Stack S = CreatStack( MaxSize ); /*创建并初始化堆栈S*/
    while( T || !IsEmpty(S) ){
        while(T){   /*一直向左并将沿途结点压入堆栈*/
            Push(S,T);
            T = T->Left;
        }
        if(!IsEmpty(S)){
            T = Pop(S); /*结点弹出堆栈*/
            printf(“%5d”, T->Data); /*（访问）打印结点*/
            T = T->Right; /*转向右子树*/
        }
    }
}"""
QUEUE_CODE = r"""
void LevelOrderTraversal ( BinTree BT )
{   Queue Q;  BinTree T;
    if ( !BT ) return; /* 若是空树则直接返回 */
    Q = CreatQueue( MaxSize ); /*创建并初始化队列Q*/
    AddQ( Q, BT );
    while ( !IsEmptyQ( Q ) ) {
        T = DeleteQ( Q );
        printf(“%d\n”, T->Data); /*访问取出队列的结点*/
        if ( T->Left )  AddQ( Q, T->Left );
        if ( T->Right ) AddQ( Q, T->Right );
    }
}"""
LEAVES_CODE = r"""
void PreOrderPrintLeaves( BinTree BT )
{
    if( BT ) {
        if ( !BT-Left && !BT->Right )
            printf(“%d”, BT->Data );
        PreOrderPrintLeaves ( BT->Left );
        PreOrderPrintLeaves ( BT->Right );
    }
}"""
HEIGHT_CODE = r"""
int PostOrderGetHeight( BinTree BT )
{   int HL, HR, MaxH;
    if( BT ) {
        HL = PostOrderGetHeight(BT->Left);  /*求左子树的深度*/
        HR = PostOrderGetHeight(BT->Right); /*求右子树的深度*/
        MaxH = （HL > HR）? HL : HR; /*取左右子树较大的深度*/
        return ( MaxH + 1 ); /*返回树的深度*/
    }
    else  return 0; /* 空树深度为0 */
}"""


def recursive_node(order, number, title, rule, worked, reason, visited, print_line, practice):
    source_trace = {
        "pre": "先写 A，进入左侧 B 就写 B，再走到 D 写 D。D 没有孩子，返回 B 时不要重复写 B。接着转向 B 的右孩子 F，先写 F，才写 F 的左孩子 E。此时输出是 A B D F E，然后才去 C。",
        "in": "从 A 到 B，再到 D，一路经过 A、B 都先不写。D 没有左孩子，先写 D。回到 B 后写 B，再到 F 的左孩子 E。写完 E、F 后回到 A，才把 A 写进去。",
        "post": "走到 D，发现它两边都空，先写 D。回到 B 时不能马上写 B，因为 F 还没处理。先到 F 的左孩子 E，写完 E 后写 F，最后写 B。这时输出 D E F B。",
    }
    return node(f"traversal-{order}", title, f"{title}按「{rule}」记录结点。", [
        page("why", "why", "从三个结点开始", "先看一棵只有三个结点的树：A 在最上方，是根。B 是 A 的左孩子，C 是 A 的右孩子。遍历就是按一条规则，把这棵树上的结点依次写成一行。", [number],
             blocks=[
                 dict(type="text", title="三个结点的树", text="```tree\n  A\n / \\\nB   C\n```"),
                 dict(type="text", title=f"{title}的规则", text=f"{rule}。这里的「左」「右」指整棵左、右子树。走到一个孩子后，把它当成手头这棵小树的根，重复同一规则。"),
                 dict(type="steps", title="亲手写出前三个字母", steps=[
                     dict(title=heading, text=detail) for heading, detail in worked
                 ]),
             ]),
        page("source", "how", "读原图：从 A 走到 B 后做什么？",
             f"课件换了一棵九结点的树。先在图上找到 A 和它的左孩子 B。{reason} 在 B 这棵小树中也要遵循「{rule}」。只有 B 整棵子树处理完，才轮到 A 的右子树。代码中的两次递归对应这两棵子树。\n\n{source_trace[order]}",
             [number],
             images=[picture(number, f"第 {number} 页：{title}原图与访问编号。")],
             code=original_code(number, RECURSIVE[order],
                                (3, "如果孩子不存在，传入的 BT 为空，函数直接返回。空位置没有字母可记录。"),
                                (print_line, f"printf 才会记录当前结点。对照它与两次递归调用的相对位置，这个版本依次完成「{rule}」。编译时将课件排版引号改为普通双引号。"))),
        page("lab", "interact", "跟着程序走一遍，再自己试",
             f"先保留「{title[:2]}」，从第一步开始。每次只做一件事：看高亮结点，读当前动作，再检查输出是否新增了字母。走完后对照参考结果：{visited}。最后交换根 A 的两棵子树，先在纸上预测左右两段会怎样变化，再重放验证。",
             [number], blocks=[lab("orders", "沿课件原树逐步执行", default_order=order)]),
    ], f"给一棵小树，能写出{title}结果，并用代码解释根为什么在那个位置。", [practice])


def preorder_lesson():
    code = original_code(
        2, RECURSIVE["pre"],
        (3, "用 if( BT ) 先问眼前这棵树有没有根。孩子指针为空时，整个括号里的代码都跳过。"),
        (4, "有根就先打印它。代码中的 %d 对应结点的数据，课件例图用 A、B 等字母表示结点。"),
        (5, "暂停当前这层调用，完整处理左子树。以 B 为当前结点时，这行把 D 交给下一层调用。"),
        (6, "左边返回后接着执行这行。以 B 为当前结点时，这行把 F 交给下一层调用。"),
        (8, "到达函数末尾就把控制权交回调用它的那一层。"),
    )
    return node("traversal-pre", "先序遍历", "第一次进入结点时先记下它，再依次处理左右子树。", [
        page("why", "why", "从三个结点开始",
             "你要把一棵树写成一份给同学读的清单。希望同学每读到一棵子树，先看到它的根，再看到它下面的内容。"
             "假设 A 是根，B 在左、C 在右。你会先写谁？先在纸上写一遍。",
             [2], blocks=[
                 dict(type="text", title="补充例子 · 三个结点", text="```tree\n  A\n / \\\nB   C\n```"),
                 dict(type="text", title="这站从哪里开始",
                      text="在「二叉树的遍历」子地图里，先序是第一条记录规则。先确认你能从图上找出根、左右孩子。"
                           "接下来要学的是，程序走到它们时，什么时候把字母写进输出。"),
             ]),
        page("rule", "what", "每到一棵小树，先写它的根",
             "简单来说，先序就是每走进一棵子树，先写它的根，再走完左子树，最后走完右子树。",
             [2], blocks=[
                 dict(type="text", title="补充类比 · 抄一份分级目录",
                      text="翻到一节，先抄这一节的标题，再抄下面的内容。碰到更小的一节，从它自己的标题开始。"
                           "标题对应树的根；进入子节对应递归。具体先抄哪一边，按二叉树的「左边先于右边」执行。"),
                 dict(type="steps", title="课件的三条规则", steps=[
                     dict(title="先写当前的根", text="走进 A 的这一次调用，先把 A 写到输出栏。"),
                     dict(title="走完左子树", text="把 B 当作手头这棵小树的根。刚才的三条规则在 B 那里再做一次，直到 B 整棵树处理完。"),
                     dict(title="最后走右子树", text="等左边返回到 A，才走到 C。C 也先写自己的根，再处理自己的两个孩子。"),
                 ]),
             ]),
        page("source", "how", "读原图：从 A 走到 B 后做什么？",
             "先找右下角带黑色 ① 的 A。沿 A 的左边下去是 B，再沿 B 的左边下去是 D。"
             "对照左侧代码，第 4 行每执行一次，才在输出栏写一个字母。所以前面三次打印是 A、B、D。"
             "\n\n看课件上方括起来的两组。左组是 B D F E，右组是 C G H I。"
             "两组之间的分界表示 B 的整棵子树已经结束，此时程序才能去 C。",
             [2], images=[picture(2, "第 2 页原图。左侧是规则与代码，右下角是树和输出编号。",
                                  ("第一次输出 A", 80, 47, "黑色 ① 对应第 4 行第一次打印，输出栏只有 A。"),
                                  ("D 和返回箭头", 70, 64, "D 的黑色 ③ 对应第三次打印。完成 D 后沿灰箭头回到 B，这一段没有新增输出。"),
                                  ("左右两段输出", 65, 25, "A 后面的两个括号分别圈出左子树和右子树的完整输出。"))],
             code=code),
        page("return", "how", "回到 B 的这一刻，会再写 B 吗？",
             "想象你在代码第 5 行给自己夹了一枚书签。你要把 D 处理完，再回到书签的下一行。"
             "现在只追这一小段。输出栏已有 A B D，看看什么时候它才会变化。",
             [2], blocks=[dict(type="steps", title="跟着两层调用走", steps=[
                 dict(title="在 D 处理两个空孩子", text="D 已经打印。它先把空的左指针传给函数，再把空的右指针传给函数；这两次 if( BT ) 都为假，直接返回。输出仍是 A B D。"),
                 dict(title="回到 B 的第 5 行之后", text="D 的调用结束了。B 当时正在等第 5 行返回，所以接下来执行第 6 行。第 4 行的打印已经执行过，输出仍是 A B D。"),
                 dict(title="现在才进入 F", text="第 6 行调用 B 的右子树 F。进入 F 的新调用后才执行它的第 4 行，输出变成 A B D F。F 随后先处理自己的左孩子 E。"),
             ])]),
        page("lab", "interact", "在 D 返回时先猜一步",
             "想从头核对就点「下一步」。想专看回到 B 的瞬间，点「跳到预测点」。"
             "先记住输出栏里的 A B D，再选下一步会做什么。选完后看原代码第 6 行，继续点到 F 真正进入输出。",
             [2], code=code,
             blocks=[lab("orders", "沿课件原树逐步执行", code_lines=dict(enter=3, visit=4, after_left=6, finish=8),
                         prediction=dict(node="B", question="D 已处理完，程序回到了 B。接下来会做什么？",
                                         options=["重新打印 B", "调用 F，输出暂时不变"], answer_index=1,
                                         explanation="B 的左递归刚返回，下一步执行第 6 行。调用 F 时输出还是 A B D，直到 F 执行第 4 行才追加 F。"))]),
        page("warning", "warning", "用一棵新树检验，再去对照中序",
             "最容易混在一起的是「程序回到结点」和「把结点写进输出」。"
             "判断输出有没有变化时，先找有没有执行打印。打开测验，把这条判断用在 R、S、T 的新例子里。"
             "做完以后去看中序遍历，比较 A 要等到哪一次返回才会被写进输出。",
             [2], next_node_id="traversal-in"),
    ], "能写出先序结果，并指出子树返回后从哪一行继续。", [[
        question("return", "补充例子。R 的左右孩子是 S、T。程序刚从 S 返回到 R，输出是 R S。下一步是什么？"
                 "\n```tree\n  R\n / \\\nS   T\n```",
                 ["重新打印 R", "输出保持 R S，开始调用 T", "直接结束"], 1,
                 "S 返回后从 R 的左递归后面继续，下一步是调用右孩子 T。T 执行自己的打印时，输出才变成 R S T。",
                 ("你把返回 R 当成进入一次新的调用。看 B 的第 5 行结束后会跳到哪一行。",
                  None, "左子树已经结束，右孩子仍在等着处理。对照 B 返回后执行的第 6 行。")),
        question("source", "课件原树里，第一次输出 C 前，已经写下了哪些字母？",
                 ["A B", "A B D F E", "A B D F E C"], 1,
                 "A 先输出，然后完整处理左子树 B D F E。到达右子树根 C 后才轮到打印 C。",
                 ("还漏了 B 的后代，沿原图把 B 的整棵子树走完。", None, "题目问的是打印 C 之前，当前输出还不含 C。")),
        question("return", "当前结点有右孩子但没有左孩子。左递归收到空指针时，会发生什么？",
                 ["输出 0 再返回", "整趟遍历立即结束", "这一层空调用直接返回，父调用继续处理右边"], 2,
                 "空调用跳过 if 块，父调用继续执行右递归。返回的是这一层调用。",
                 ("if( BT ) 为假时，打印语句也不会执行。", "空调用结束后，调用它的那一层仍有下一行。", None)),
    ]])


def traversal_project():
    pre = preorder_lesson()
    ino = recursive_node("in", 3, "中序遍历", "左 → 根 → 右",
        [('先去左边写 B', '到了 A 先等一等。走到 B，B 没有左孩子，所以先写 B。'), ('回到 A，写 A', '左边已经处理完，现在才把 A 放进列表。'), ('最后处理右边 C', 'C 没有左孩子，直接写 C，得到 B A C。')],
        "A 编号是 5。它左边的四个结点都已输出，右边还未输出。", "D B E F A G H C I", 5,
        [question("lab", "课件里的中序第一个输出是？", ["A", "D", "F"], 1, "从 A 沿左链到 B 再到 D，D 左空，最先输出 D。"),
         question("source", "输出 A 之前，哪一组已经全部输出？", ["G H C I", "B D F E", "D B E F"], 2, "中序左段为 D B E F。", ("这是 A 的右子树，A 输出后才处理。", "这是该子树的先序。请注意打印在左递归之后。", None)),
         question("lab", "R 只有左孩子 S，中序是什么？\n```tree\n  R\n /\nS\n```", ["S R", "R S", "R"], 0, "S 所在的左树要最先完成。")])
    post = recursive_node("post", 4, "后序遍历", "左 → 右 → 根",
        [('先做完左边 B', 'B 没有孩子，马上可以写下 B。回到 A 时，右边还没完成。'), ('再做完右边 C', 'C 没有孩子，写下 C，此时纸上是 B C。'), ('最后写 A', 'A 的两个子树都处理完了，现在写 A，得到 B C A。')],
        "A 编号是 9。两侧都处理完后，根才出现在清单中。", "D E F B H G I C A", 6,
        [question("source", "后序为什么把 A 放到最后？", ["A 没有孩子", "先完成两棵子树，再输出根", "A 位于最深一层"], 1, "后序把当前结点的访问放在两次递归之后。"),
         question("lab", "G 有右孩子 H，后序先输出谁？", ["G", "都不输出", "H"], 2, "右子树 H 处理完才输出 G。"),
         question("lab", "课件里右子树最后输出哪个结点？", ["C", "I", "H"], 0, "右子树的根 C 在自己的子树末尾输出。")])
    contour = node("traversal-contour", "同一条轮廓线，三个记号", "同样从左向右绕树走，记录结点的时刻不同。", [
        page("why", "why", "走到 A，为什么还不用念 A？", "把走过一个结点和把它写进输出看成两件事。绕树从入口到出口，首次来到 A、左树结束回到 A、右树结束离开 A，是三个不同的时刻。", [5],
             images=[picture(5, "第 5 页：同一条轮廓线上标了三种访问时机。",
                            ("入口侧的叉圈", 45, 43, "先序在第一次到结点时记下它。"),
                            ("两棵子树之间的星", 46, 49, "中序等左树走完、右树尚未开始才记。"),
                            ("入口另一侧的三角", 51, 46, "后序在两棵子树都走完后记。"))]),
        page("lab", "interact", "跟着轮廓线切换笔记规则", "先选先序，点到 A 第一次出现在输出里。换成中序，从头走到 A 出现在输出里，看看这时 B 的子树是否已经完成。最后换成后序，验证 A 是否排在整串末尾。", [5],
             blocks=[lab("orders", "同一路线的三种输出")], next_node_id="inorder-stack"),
    ], "能根据轮廓图说出经过、回到和离开分别对应哪种遍历。", [[
        question("why", "课件中的星形对应哪个时机？", ["刚到结点", "左树结束、右树开始前", "两侧都结束"], 1, "星形标记的是中序访问时机。"),
        question("lab", "换成后序，递归仍会先进入哪边？", ["右边", "先跳到最深处", "左边"], 2, "三个递归版本都先遍历左子树，输出时机才随规则改变。")
    ]])
    stack = node("inorder-stack", "非递归中序：用栈记住返回点", "沿左链压栈，左边走完再弹栈输出，然后转右。", [
        page("why", "why", "不用递归，怎么记得回来找 A？", "从 A 走到 B，再走到 D。D 结束后先回来找 B，最后才是 A。最近离开的待处理结点最先回来，这就是栈在这段算法里的用途。", [6],
             images=[picture(6, "第 6 页：从递归轮廓线引出堆栈。")]),
        page("code", "how", "在代码里区分压栈和访问", "压栈是在留书签。中序这里的打印紧跟 Pop：左子树已走完，正轮到这个根。转向右子树后，还得重新沿左链推进。", [7],
             images=[picture(7, "第 7 页：非递归中序代码。")],
             code=original_code(7, STACK_CODE, (4, "当前指针或栈还有工作，两者满足其一即可继续。"), (6, "把当前结点留作返回点。"),
                                (10, "弹出最近保存的结点。"), (11, "此刻才访问它。"), (12, "右树内仍要等待其左侧完成。"))),
        page("lab", "interact", "跟踪当前指针、栈顶和输出", "选中序，点「下一步」直到 A、B、D 都进栈。这时输出仍为空，说明压栈只记住了返回位置。再点一步，D 从栈顶消失并进入输出。栈里仍有 A、B，所以还不能停止。", [7],
             blocks=[lab("stack", "非递归中序栈实验", default_order="in")], next_node_id="iterative-variants"),
    ], "能手推栈和输出变化，知道什么时候结束。", [[
        question("lab", "首次到达左空时，栈顶是谁？", ["A", "B", "D"], 2, "A、B、D 按顺序压栈，D 最后进入。"),
        question("code", "T 已为空，但栈内还有 B，怎么办？", ["继续弹栈处理", "退出", "重新从根开始"], 0, "外层 while 使用或。栈里可能还有未访问的节点。", (None, "你只检查了 T，没有检查栈里已经记住的返回点。", "栈已保存返回点，重来会重复访问。")),
        question("code", "中序什么时候输出压过栈的结点？", ["刚入栈时", "弹栈时", "全部处理完再统一输出"], 1, "入栈说明左侧还没走完。弹栈时已回到本结点。"),
    ]])
    variants = node("iterative-variants", "非递归先序与后序", "先序在下探前访问，后序需要记住右子树是否完成。", [
        page("source", "how", "第 8 页的两道追问", "课件用箭头提示把打印语句移到沿左下探的循环，当前结点便会在它的左、右子树前输出。图中保留了中序函数名，而且 T 的初始化行漏写等号，作为读图时的课件笔误。", [8],
             images=[picture(8, "第 8 页：红色打印语句和迁移箭头。",
                            ("先序的改动", 18, 46, "移到内层循环后，输出在左树之前。"),
                            ("后序的追问", 34, 79, "后序不能直接在第一次弹到根时输出，因为右树可能还没完成。"))]),
        page("lab", "interact", "运行两种栈策略", "先选先序，点一步处理 A。查看栈里是否是 C 在左、B 在右。栈从右端拿，所以 B 先出。再选后序，点一步处理 A。此时输出还是空，栈里留下 A（回访），等 B、C 两边处理完才输出 A。", [8],
             blocks=[lab("stack", "显式栈与回访标记")]),
    ], "能解释先序压栈顺序，以及后序为什么需要额外状态。", [[
        question("source", "第 8 页把打印移到沿左下探的循环后，得到哪种遍历？", ["先序", "层序", "后序"], 0, "遇到根即打印，再进入孩子。"),
        question("lab", "要先处理左孩子，用 LIFO 栈时应该先压谁？", ["左孩子", "右孩子", "顺序无影响"], 1, "后压入的左孩子会成为栈顶。"),
        question("lab", "后序第一次遇到根，应该输出吗？", ["不应，两个孩子还没完成", "应该", "只要左孩子为空就输出"], 0, "右孩子也需要先完成。"),
    ]])
    level = node("level-order", "层序：用队列按层点名", "按先进先出的顺序处理已经排队的结点。", [
        page("why", "why", "读完 B，为什么先去 C？", "A 的两个孩子 B、C 都排好了队。B 被访问时发现 D、F，但它们排到队尾，已经等着的 C 应该先被叫到。二维的树靠等待顺序变成了一条清单。", [9, 10],
             images=[picture(9, "第 9 页：待访问结点需要临时存储。"), picture(10, "第 10 页：树上编号与队列顺序。",
                        ("先处理第二层", 78, 47, "B、C 在 D、F、G、I 之前出队。"))]),
        page("code", "how", "读出队、访问、入队的边界", "根为空直接返回。每轮先拿队首，输出该结点，再把非空的左、右孩子按顺序放入队尾。孩子入队的时刻和它最终被输出的时刻通常不同。", [11],
             images=[picture(11, "第 11 页：层序遍历完整代码。")],
             code=original_code(11, QUEUE_CODE, (3, "空树无需分配队列。"), (7, "出队后访问当前结点。"),
                                (9, "先左后右，以保留同层的从左到右顺序。"))),
        page("lab", "interact", "看 C 如何排在 D、F 之前", "初始队列只有 A。点一步，A 被输出，B、C 排到队列。再点一步，B 被输出，队列变成 C、D、F。先猜下一步输出谁，再点一步验证。C 排在最左，因为它比 D、F 更早入队。", [10, 11],
             blocks=[lab("queue", "可逐步查看队首和候选队列")]),
    ], "能用队列解释层序遍历，并手算下一次出队。", [[
        question("lab", "已访问 A，处理完 B 的入队动作后，队列是？", ["D F C", "C D F", "B C D F"], 1, "B 已出队，C 先到，D、F 后到。", ("你把新发现的孩子放到了队首，回看队列的入队位置。", None, "B 已经出队并完成访问。")),
        question("code", "哪一刻访问一个结点？", ["入队立即访问", "出队后访问", "队列满时访问"], 1, "课件代码在 DeleteQ 后打印。"),
        question("why", "同一个父结点的两位孩子怎样保持从左到右？", ["先左后右入队", "先右后左入队", "靠结点值排序"], 0, "FIFO 会保留入队次序。"),
    ]])
    leaves = node("traversal-leaves", "遍历应用：输出所有叶结点", "访问时增加一个判断，只有左右都为空才输出。", [
        page("why", "why", "只有一个孩子，算叶子吗？", "F 的右侧为空，左边还有 E，所以 F 仍能向下延伸。叶结点左右两边都必须为空。", [12],
             images=[picture(12, "第 12 页：先序框架里的叶结点判断。")],
             code=original_code(12, LEAVES_CODE, (4, "原课件漏写 >，应为 !BT->Left && !BT->Right。&& 要检查两边都为空。"),
                                (6, "即使当前结点没被输出，仍要遍历它的孩子。"))),
        page("lab", "interact", "沿树逐个判断，不满足条件就跳过输出", "这次先问高亮结点有几个孩子，再点一步看它是否进入输出。试在 D 和 F 处停一下：D 的两边都空，写入输出；F 还有左孩子 E，要继续下探。走完用 D、E、H、I 对照。", [2, 12],
             blocks=[lab("leaves", "检查左右孩子是否都为空")]),
    ], "能写出叶结点的判定条件并说明为何要继续遍历。", [[
        question("why", "一个结点只有左孩子，它是不是叶结点？", ["不是", "是"], 0, "右边空了还不够，左边也要空。"),
        question("lab", "课件中示例树最先输出哪个叶结点？", ["B", "D", "F"], 1, "先序走入 B 左边，最先检测到左右都为空的 D。"),
    ]])
    height = node("traversal-height", "遍历应用：从孩子向上计算高度", "空树高 0，非空树取两侧较大的高度再加 1。", [
        page("why", "why", "孩子高度还没算，能先回答根的高度吗？", "要量最长的向下路线，得先知道左右两边各能走多深。两边只取较大的一边，再数上当前根本身。课件以结点层数计高，所以空树高 0，叶结点高 1。", [13],
             images=[picture(13, "第 13 页：HL、HR 与当前结点的高度。")]),
        page("code", "how", "读懂 MaxH 的计算时机", "先完成两次递归，再计算 MaxH + 1。在纸上从 E、H 等叶子开始填高度，会看出为什么这个计算适合后序。", [13],
             code=original_code(13, HEIGHT_CODE, (4, "先取得左树结果。"), (5, "再取得右树结果。"), (6, "两侧取较大值。原稿的全角括号用于编译时应改成普通括号。"),
                                (9, "空子树提供递归的初始值 0。"))),
        page("lab", "interact", "看每个结点的高度怎样往上回传", "点到 D 显示高 1，核对下面的 max(0,0)+1。继续找 E 与它的父结点 F，看看 F 如何从高 1 的左树与高 0 的空右树得到高 2。最后检查 A 何时变成高 4。", [2, 13],
             blocks=[lab("height", "后序计算并显示已求出的结点高度")]),
    ], "能说明高度递归为什么在回来的时候计算。", [[
        question("why", "按课件约定，叶子高多少？", ["0", "1", "2"], 1, "两棵空子树都是 0，再加 1。"),
        question("code", "左右子树分别高 2 和 4，当前根的树高是？", ["4", "7", "5"], 2, "取较高一边 4，然后加当前根的一层。"),
        question("lab", "输入空树时直接返回多少？", ["0", "1", "由根决定"], 0, "空树没有结点，按本页约定高度为 0。"),
    ]])
    expression = node("expression-traversal", "表达式树：同一结构，三种读法", "根的运算符可以写在两个操作数之前、之间或之后。", [
        page("why", "why", "为什么删掉括号可能改变计算结果？", "把根 + 看作最后要把左右两块相加的运算。中序输出的符号顺序本身不能保证读者按原树结合。例如右侧的 * 是把整个 (d*e+f) 与 g 相乘。", [14],
             images=[picture(14, "第 14 页：二元运算表达式树和三个遍历结果。",
                            ("最外层加法", 31, 20, "图上的根 + 将左边 a+b*c 与右边 (d*e+f)*g 相加。"),
                            ("括号的必要性", 83, 53, "仅拼接中序符号时，右侧的加法与乘法可能被重新分组。"))]),
        page("lab", "interact", "切换根的输出位置", "先选后序，用步进观察左侧的 b、c 都进入输出后，乘号才跟上。接着选中序并拖到末尾，找到右侧 ((d*e)+f)*g 的括号。试想去掉括号后，哪部分会先乘 g。", [14],
             blocks=[lab("expression", "表达式树前缀、中缀、后缀", "r", EXPRESSION,
                         labels={"r": "+", "l": "+", "n": "*", "m": "*", "s": "+", "p": "*"})]),
    ], "能从表达式树得到三种表示，并解释中缀为什么需要括号。", [[
        question("lab", "后缀表达式里，整棵树的根运算符在哪里？", ["最后", "最前", "总在中点"], 0, "后序最后输出根。"),
        question("why", "哪一段必须先合在一起再乘 g？", ["d*e", "f", "d*e+f"], 2, "根右侧乘法的左操作数是一个加法子树。"),
        question("lab", "先序输出的第一项是什么？", ["a", "+", "g"], 1, "先序先输出根运算符 +。"),
    ]])
    ambiguity = node("reconstruction-ambiguity", "重建先判断：哪些遍历序列能唯一确定？", "先序 A B、后序 B A 没有给出 B 在根的哪一侧。", [
        page("why", "why", "B 在左边还是右边？", "试画两棵只含 A、B 的树。把 B 分别放左与放右，两棵树的先序都是 A B，后序都是 B A。中序在两种情况下不同，能提供方向信息。左图中 B 在 A 的左下，右图中 B 在 A 的右下。\n```tree\n  A       A\n /         \\\nB           B\n```", [15],
             images=[picture(15, "第 15 页：两棵不一样的树共享同一对先序和后序结果。",
                            ("单左孩子", 37, 59, "A 的左孩子是 B，中序 B A。"),
                            ("单右孩子", 62, 59, "A 的右孩子是 B，中序 A B。"))]),
        page("warning", "warning", "唯一性有哪些前提", "对一般二叉树，先序+中序或后序+中序在结点身份互异且序列一致时可以唯一确定。遇到重复标签，要用唯一身份区分各结点。先序+后序在有额外树形约束时另当别论。", [15, 16],
             next_node_id="rebuild-tree"),
    ], "能用两结点反例解释先序和后序一般不足以唯一确定结构。", [[
        question("why", "先序 A B、后序 B A 能确定 B 在哪边吗？", ["只能在左", "只能在右", "不能"], 2, "B 放任一边都能产生相同的先序和后序。"),
        question("warning", "先序和中序要支持唯一切分，还需要什么？", ["不同结点可用标签区分，序列彼此一致", "根总在中序中点", "必须是完全二叉树"], 0, "根在中序中只能有一个候选位置，左右区间还必须能够配对。"),
    ]])
    rebuild = node("rebuild-tree", "重建：先取根，再切开中序", "先序首项或后序末项给出根，中序给出左右子树的范围。", [
        page("why", "why", "知道谁是根，下一步怎么分家？", "只知道 a 是根还不知道 b、f 分别在哪一侧。看中序：a 左边都在左树，a 右边都在右树。左段有几个结点，就从先序根之后取几个给左树。", [16],
             images=[picture(16, "第 16 页：先序和中序在根两侧的分区。",
                            ("先序首项", 14, 48, "本轮待重建子树的根。"),
                            ("中序中的根", 68, 48, "根左右两侧分别是左、右子树成员。"))]),
        page("lab", "interact", "复现课件十结点例子", "先看已填好的两条序列。先序首项 a 是根。找到中序里的 a，它左边有四个字母 c b e d，右边有五个 h g i j f。于是先序去掉 a 后，前四个 b c d e 要分给左树。点一次「下一步」，验证左树的根是不是 b。换成「后序」时，从末尾取根，中序仍负责确定左右。", [17],
             images=[picture(17, "第 17 页：原序列与还原后的树。")],
             blocks=[lab("reconstruct", "逐次切分两条序列", "a", REBUILT)]),
        page("warning", "warning", "区段不配套时停下来", "先序段的首项必须能在当前中序段找到。切出的左右段不仅长度要一致，结点集合也要匹配。假如左段中序是 c b e d，分到左段的先序却有 f，应该报告序列不配套。用后序时，从末尾取根，再按中序左段长度切开根之前的后序。", [16, 17]),
    ], "能按两个区段重建二叉树，并说明输入不一致时应判错。", [[
        question("lab", "第 17 页第一次切分时，左子树的先序是什么？", ["c b e d", "b c d e", "f g h i j"], 1, "中序左段有四个结点，截取先序 a 之后的前四个。", ("你写的是中序左段。先用它确定长度，再从先序取对应区段。", None, "这是根 a 的右侧范围，左侧长度由 a 在中序的位置决定。")),
        question("warning", "如果用后序+中序，当前根从哪里取？", ["后序首项", "中序中点", "后序末项"], 2, "后序在左右子树完成后访问根。"),
        question("warning", "切出的左右区段长度吻合，但某结点不在对应中序区段，怎么办？", ["报告序列不配套", "照样递归", "把根移到中间"], 0, "两种遍历描述的是同一子树，结点集合也应当一样。"),
    ], [
        question("lab", "例图的 j 是 i 的哪一侧孩子？", ["左", "右"], 1, "在 i 所在的中序区段中，j 在 i 之后。"),
        question("lab", "例图根 a 的右子树根是？", ["f", "h", "j"], 0, "第一次切出右段后，先序右段第一项为 f。"),
        question("warning", "先序与中序出现无法区分的重复标签时，能总是唯一还原吗？", ["能", "不能"], 1, "相同标签可对应不同结点，根位置可能有多个候选。"),
    ]])

    for item, extra in (
        (pre, [
            question("lab", "交换 A 的左右子树后，先序前三项会变成什么？", ["A C G", "A I C", "C G H"], 0, "A 仍先输出，然后访问原来的右树 C 和它的左孩子 G。"),
            question("source", "把 printf 从两次递归前挪到中间，得到什么？", ["仍是先序", "中序", "层序"], 1, "输出时机移到了左树结束之后、右树开始之前。"),
            question("lab", "某次调用 BT 为空，会输出什么？", ["空格", "0", "什么都不输出"], 2, "if(BT) 为假，直接从调用返回。"),
        ]),
        (ino, [
            question("source", "中序输出根的必要前置条件是什么？", ["左树处理完", "右树处理完", "两侧都处理完"], 0, "左树优先，右树仍等在根之后。"),
            question("lab", "G 左边为空，右孩子为 H。中序先输出谁？", ["H", "G", "两个一起"], 1, "先处理空左树，再访问 G，最后到右树 H。"),
            question("lab", "交换 A 的左右子树后，哪组结点移到 A 之前？", ["D B E F", "只有 C", "G H C I"], 2, "原右树成为新左树，它内部的中序没有改变。"),
        ]),
        (post, [
            question("lab", "F 的左孩子 E 在 F 之前还是之后出现？", ["E 在 F 之前", "F 在 E 之前"], 0, "先处理 E 所在的子树，再输出 F。"),
            question("lab", "交换 A 的左右子树后，后序首项是什么？", ["D", "H", "C"], 1, "先走新的左树 C。该子树内部的后序第一个仍是 H。"),
            question("source", "把后序里的打印移到两次递归之前，就成了？", ["层序", "中序", "先序"], 2, "访问当前根发生在进入任何孩子之前。"),
        ]),
        (stack, [
            question("lab", "第一次弹出 D 后，栈底到栈顶是什么？", ["A B", "B A", "A B D"], 0, "D 已弹出，A、B 仍是返回点。"),
            question("code", "弹出 B 输出后，哪个指针决定接下来处理 F？", ["B.Left", "B.Right", "A.Left"], 1, "弹栈访问后令 T = T->Right。"),
            question("code", "什么条件才表示整个非递归中序完成？", ["T 为空", "栈为空", "T 为空且栈为空"], 2, "当前无树可处理，栈也无返回点时才完成。"),
        ]),
        (variants, [
            question("lab", "压入右孩子后再压左孩子，下一次弹出谁？", ["左孩子", "右孩子"], 0, "栈是后进先出。"),
            question("lab", "后序栈中出现 A（回访）表示什么？", ["A 已输出", "等两个孩子结束后再输出 A", "交换 A 的孩子"], 1, "回访标记保留了父结点要执行的输出动作。"),
            question("source", "第 8 页先序改法保留了中序函数名。算法是哪一种应看什么？", ["函数名", "注释颜色", "输出语句和递归次序"], 2, "决定访问顺序的是代码行为。"),
        ]),
        (level, [
            question("lab", "A 刚访问完，队首与队尾分别是谁？", ["B 和 C", "C 和 B", "A 和 C"], 0, "从队首取出 A，再入队左孩子 B 和右孩子 C。"),
            question("code", "孩子为空时应怎样处理？", ["也入队", "跳过它", "立即停止"], 1, "空指针不是可访问结点；跳过后继续处理其他队列项。"),
            question("lab", "交换根的左右子树后，A 后面的两个输出是什么？", ["仍是 B C", "D F", "C B"], 2, "新左孩子 C 先入队，新右孩子 B 随后。"),
        ]),
        (height, [
            question("lab", "同一层的叶结点都返回 1，父结点是把两侧高度相加吗？", ["不相加，取较大值加 1", "相加后再加 1"], 0, "高度沿一条最长路径计算，路径只能选一侧。"),
            question("code", "当前根只有高为 3 的左树，右树为空。当前树高几？", ["3", "4", "0"], 1, "max(3, 0) + 1 = 4。"),
            question("lab", "交换根的左右子树会改变整树高度吗？", ["必然会", "只有根值较大才会", "不会"], 2, "max 对两侧交换不敏感。"),
        ]),
        (expression, [
            question("why", "能否直接把未加括号的中序结果放进计算器复现原树？", ["不一定，运算优先级可能改变结合", "一定能"], 0, "中序保留符号顺序，括号才保留该树的分组。"),
            question("lab", "前缀里左侧子树的根运算符排在其两个操作数的哪里？", ["后面", "前面", "两者之间"], 1, "每个子树内部都遵循先根，再两侧。"),
            question("lab", "子树 (d*e)+f 的后缀排列是？", ["+ * d e f", "d e f + *", "d e * f +"], 2, "先输出 d e *，然后 f，最后 +。"),
        ]),
    ):
        item["lesson"]["practice"].append(extra)

    regions = [
        dict(id="recursive", title="二叉树的遍历", summary="三种递归规则与访问时机", nodes=[pre, ino, post, contour]),
        dict(id="iterative", title="二叉树的非递归遍历", summary="显式栈替代递归返回点", nodes=[stack, variants]),
        dict(id="breadth", title="层序遍历", summary="从二维结构到按层输出", nodes=[level]),
        dict(id="uses", title="遍历的应用", summary="用遍历解决四类问题", nodes=[leaves, height, expression, ambiguity, rebuild]),
    ]
    def atlas(identifier, title, route, *ids, children=()):
        return dict(id=identifier, title=title, route=route, node_ids=list(ids), children=list(children))
    maps = atlas("traversal-map", TITLE, "先看递归的三种访问时机，再用栈和队列手推，最后选择一个应用独立完成。", children=(
        atlas("recursive-map", "二叉树的遍历", "依次试三种规则，再用轮廓图统一它们。", pre["id"], ino["id"], post["id"], contour["id"]),
        atlas("iterative-map", "二叉树的非递归遍历", "先模拟中序的栈，再拿先序和后序对照。", stack["id"], variants["id"]),
        atlas("level-map", "层序遍历", "先判断谁应该先出队，再逐步查看队列。", level["id"]),
        atlas("applications-map", "遍历的应用", "从输出与计算入手，再探索表达式和树的逆向重建。", children=(
            atlas("compute-map", "遍历中输出与计算", "先筛叶子，再尝试从子树回传高度。", leaves["id"], height["id"]),
            atlas("expression-map", "二元运算表达式树", "对照原树比较前缀、中缀、后缀，并找需要的括号。", expression["id"]),
            atlas("rebuild-map", "由两种遍历序列确定二叉树", "先判断是否唯一，再用真实序列逐层切分。", ambiguity["id"], rebuild["id"]),
        )),
    ))
    connections = [(pre["id"], ino["id"]), (ino["id"], post["id"]), (post["id"], contour["id"]),
                   (contour["id"], stack["id"]), (stack["id"], variants["id"]), (stack["id"], level["id"]),
                   (pre["id"], leaves["id"]), (post["id"], height["id"]), (contour["id"], expression["id"]),
                   (contour["id"], ambiguity["id"]), (ambiguity["id"], rebuild["id"])]
    # The cover is reachable as part of the first node's evidence.
    pre["source_pages"].insert(0, 1)
    pre["source_refs"].insert(0, src(1))
    pre["lesson"]["pages"][0]["sources"].insert(0, src(1))
    return ProjectDefinition.model_validate(dict(
        title=TITLE, description="在同一棵课件原树上比较遍历，再把遍历用到高度、表达式和重建。",
        regions=regions, exploration_map=maps,
        edges=[dict(source=a, target=b, label="先修") for a, b in connections],
    ))
