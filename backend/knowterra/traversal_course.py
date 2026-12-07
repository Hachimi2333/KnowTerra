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


def guided_path(item, *, anchor, rule, steps, warning, next_id, lab_text, checkpoint, transfer,
                order=None, code_lines=None):
    lesson = item["lesson"]
    pages = lesson["pages"]
    refs = item["source_pages"]
    for existing in pages:
        if existing["stage"] == "why":
            existing["stage"] = "how"
        existing.pop("next_node_id", None)
    experiment = next(existing for existing in pages if existing["stage"] == "interact")
    existing_warning = next((existing for existing in pages if existing["stage"] == "warning"), None)
    if existing_warning:
        pages.remove(existing_warning)
    block = next(block for block in experiment["blocks"] if block["type"] == "binary-traversal")
    active, phase, prompt, options, answer, explanation = checkpoint
    block["prediction"] = dict(node=active, phase=phase, question=prompt, options=options,
                               answer_index=answer, explanation=explanation)
    if order:
        block["default_order"] = order
    if code_lines:
        block["code_lines"] = code_lines
        experiment["code"] = next(existing["code"] for existing in pages if "code" in existing)
    experiment["introduction"] = lab_text
    entry = page("entry", "why", anchor[0], anchor[1], refs[:1])
    plain_rule = page("rule", "what", rule[0], rule[1], refs)
    walk = page("walk", "how", "手把手推演", "先按这个输入在纸上走一次。每一步都核对当前状态和下一步动作。",
                refs, blocks=[dict(type="steps", title=steps[0], steps=[
                    dict(title=title, text=detail) for title, detail in steps[1:]
                ])])
    pages[0:0] = [entry, plain_rule]
    pages.insert(pages.index(experiment), walk)
    warning_text = warning[1]
    if existing_warning:
        warning_text += "\n\n" + existing_warning["introduction"]
    pages.append(page("warning", "warning", warning[0], warning_text, refs, next_node_id=next_id))
    lesson["practice"][0].insert(0, question("walk", *transfer))
    lesson["first_practice_revision"] = 1


def guide_traversal_lessons(ino, post, contour, stack, variants, level, leaves, height, expression, ambiguity, rebuild):
    guided_path(ino,
        anchor=("什么时候才轮到 A？", "先序一进入 A 就写 A。现在换个要求：每一棵树的根要夹在两份子树清单之间。"
                "在遍历地图上，这节紧跟先序。先猜一猜，A 会排在课件九个字母的第几个？"),
        rule=("左边整段写完，才写根", "补充类比：把照片排成三栏，左栏全部排完，才能在中间放标题，最后排右栏。"
              "左、右栏可以各有一份子目录。对应到课件，每棵子树都是左树 → 根 → 右树；空栏直接略过。"),
        steps=("用课件原树跟踪 A 的左边",
               ("第一笔写 D", "从 A 到 B 再到 D 时只是向下调用，输出为空。D 没有左孩子，空调用返回后才轮到 D 的打印。"),
               ("回到 B 写 B", "D 处理结束时，B 的第 4 行左递归返回。接着第 5 行打印 B，此时输出 D B。"),
               ("在 F 之前先写 E", "B 的右孩子是 F，F 的左孩子 E 要先完成。所以 B 整棵子树的输出是 D B E F。"),
               ("此时才写 A", "A 左侧结束，才打印 A。接着 C 的左侧先输出 G H，再输出 C、I，完整结果是 D B E F A G H C I。")),
        warning=("走过根和打印根是两个时刻", "中序只在左递归已经返回、右递归还未开始时打印当前根。"
                 "两边都走完才打印的情况，下一站后序会遇到。"), next_id="traversal-post",
        lab_text="保留中序，跳到 D 刚进入的预测点。看输出栏还是空的，想想 D 左边为空后该打印谁。选完继续一步，再比较 D 和 B 的输出次序。",
        checkpoint=("D", "enter", "刚走到 D，输出栏还空着。D 没有左孩子，接下来第一个写下的是谁？",
                    ["D", "B"], 0, "先执行 D 的空左调用，回来才打印 D；B 仍在等自己的左递归结束。"),
        code_lines=dict(enter=3, after_left=5, finish=8),
        transfer=("补充例子。根 P 的左孩子是 Q，Q 的右孩子是 R，其余为空。中序是什么？",
                  ["Q R P", "P Q R", "R Q P"], 0, "Q 左边为空，先写 Q，再写它的右孩子 R；最后回到 P 才写 P。",
                  (None, "根 P 要等左侧 Q、R 都处理完。", "R 在 Q 的右侧，必须等 Q 先写完。")))
    guided_path(post,
        anchor=("要先知道两边的结果，根得等到什么时候？", "想象每个父结点要汇总左右孩子的结果。左边交上来了，右边还没做完，你会在这时就给父结点结账吗？"
                "在刚学的中序里，左边回来就可以打印；这节把打印再往后移。"),
        rule=("孩子先收尾，父结点最后写", "补充类比：老师收齐两组作业，才写本班的汇总。左组先交，右组接着交；"
              "空组没有作业，按完成处理。课件规则是左树 → 右树 → 根，每个结点都按自己的两侧判断。"),
        steps=("用 B 左边的 D 和右边的 F 验证",
               ("D 两边为空", "D 的左右调用都立即返回，先打印 D。回到 B 后，B 的右边尚有 F，不能写 B。"),
               ("把 F 这块交完", "F 左边的 E 先打印，F 的空右树返回后才打印 F。到这时输出是 D E F。"),
               ("回到 B，再回到 A", "B 的两侧齐了，写 B。A 还要等右侧 C G H I 完成；右侧实际输出 H G I C，最后才写 A。")),
        warning=("左树结束时先看右树", "把打印留在右递归之后。只等左侧结束会变成中序。"
                 "下一站沿同一条轮廓线比较三个打印时刻。"), next_id="traversal-contour",
        lab_text="保留后序，跳到 D 返回 B 的预测点。当前输出只有 D。选完以后继续走完 B 的右边，核对 E、F、B 的顺序。",
        checkpoint=("B", "after_left", "D 已打印，程序回到 B。现在优先做什么？",
                    ["打印 B", "先处理以 F 为根的右子树"], 1, "左边刚结束，下一条是右递归。等 E、F 输出后，B 才执行打印。"),
        code_lines=dict(enter=3, after_left=5, finish=6),
        transfer=("补充例子。根 P 只有右孩子 Q，Q 只有左孩子 R。后序是什么？",
                  ["R Q P", "P Q R", "Q R P"], 0, "R 两侧为空先完成。Q 收齐左右结果后打印，最后回到 P 打印。",
                  (None, "P 是根，右子树还没交完结果。", "R 属于 Q 的左子树，必须先于 Q 完成。")))
    guided_path(contour,
        anchor=("同一条路线，怎么能记出三种顺序？", "绕着课件的树走一圈，你会从不同方向碰到同一个结点。先序、中序和后序都可以按从左到右绕行。"
                "这一站把前三节放到同一张原图上，找出到底是哪一个瞬间发生了变化。"),
        rule=("把行走路线和盖章位置分开", "补充类比：在同一条走廊巡查，可以在进门时、办完左边回来时或离开时打卡。"
              "课件上的叉圈、星形、三角分别标出这三个位置。走过一个结点几次，仍只按当前规则记录一次。"),
        steps=("在 A 的三个停靠点作记号",
               ("第一次来到 A", "A 的两边还没开始。先序在叉圈处记 A，中序和后序此时保持空白。"),
               ("从左边绕回 A", "B 这一侧已经走完，C 还没开始。中序在星形处记 A；后序继续走向 C。"),
               ("两边都绕完", "从 C 回来后准备离开 A，后序才在三角形处记 A。用原图的三个标记复查。")),
        warning=("改规则时只换记录位置", "切换成后序仍然先走左边。下一站用显式栈记下这些返回点，比较它和递归调用如何对应。"),
        next_id="inorder-stack",
        lab_text="默认先序，跳到 A 左边完成的预测点。先看 A 已经在输出中。然后切换中序，从头找到 A 第一次进入输出的位置，对照原图的星形。",
        checkpoint=("A", "after_left", "刚绕完 A 的左边。先序在此前已经写了 A；哪种规则会在此刻第一次写下 A？",
                    ["中序", "后序"], 0, "星形就是左侧结束、右侧尚未开始的时刻；后序要等右侧也结束。"),
        transfer=("补充例子。K 的左右孩子都是叶结点。你刚走完 K 的右边，即将离开 K。哪个记录员现在应该写 K？",
                  ["先序记录员", "中序记录员", "后序记录员"], 2, "进入 K 已经过了先序时刻，左边回来已经过了中序时刻，现在两边都结束。",
                  ("先序在还没走任何孩子时记录。", "中序在开始右边之前记录。", None)))
    guided_path(stack,
        anchor=("拿掉递归后，谁替你记住要回到 B？", "从 A 一直走到 D，B 和 A 还没输出。你如果只记住当前指针，一旦再向左走到空位置，就找不到应该先回哪一层。"
                "中序递归是这站的前置。这里改用一份待办，把返回位置自己保存起来。"),
        rule=("左下探时压栈，回到根时才弹栈输出", "补充类比：一叠书签，最近夹进去的那张最先抽出。"
              "栈从底到顶记录等待的根。当前指针走不到左边时，抽栈顶并打印，然后将指针移到它的右子树。"),
        steps=("拿课件代码跟踪栈、指针和输出",
               ("压入 A、B、D", "第 6 行先保存当前结点，第 7 行再往左。依次存下 A、B、D，栈顶为 D；输出还空着。"),
               ("左指针为空，先弹 D", "内层 while 停下，外层仍有待办。第 10 行弹 D，第 11 行才打印；栈变成 A B。"),
               ("从 B 的右边重新走左链", "D 的右侧为空，就继续弹 B。打印 B 后，第 12 行把指针指到 F，下一轮把 F、E 依次压栈。"),
               ("两个来源都没工作才结束", "第 4 行的条件是当前指针非空或栈非空。一边空了，另一边仍可推进。")),
        warning=("压栈是记返回点，弹栈才输出", "第一遍经过 A 时，A 在栈中等。下一站比较先序什么时候就可以写，以及后序为什么还要再等一次。"),
        next_id="iterative-variants",
        lab_text="保留中序。跳到 D 刚压入的预测点，核对栈底到栈顶是 A B D，输出为空。预测后点下一步，对照弹栈与打印。",
        checkpoint=("D", "pushed", "D 刚入栈，栈顶为 D。它的左孩子为空。下一次新增到输出栏的字母是谁？",
                    ["A", "D"], 1, "此刻应该从栈顶弹 D，随后执行打印。A 在栈底，仍要等 B 这一侧完成。"),
        code_lines=dict(pushed=6, processed=11),
        transfer=("补充例子。中序循环中 T 已为空，栈底到栈顶为 P Q，Q 的右孩子是 R。下一轮做什么？",
                  ["弹出并输出 Q，再把 T 指向 R", "弹出并输出 P", "立即结束"],
                  0, "Q 在栈顶。打印 Q 后，T 走到右孩子 R；P 仍留在栈中。",
                  (None, "P 在栈底，最近等待的是 Q。", "外层条件是或，非空栈还有待办。")))
    guided_path(variants,
        anchor=("同一叠栈，为什么后序要回来看一眼？", "刚做完非递归中序。现在想改成后序：你第一次拿到父结点，却还没处理它的孩子。"
                "要是立即打印，孩子就排到父结点后面。程序得用什么方式提醒自己稍后回来？"),
        rule=("先序立即记录，后序保存一个回访任务", "补充类比：待办卡可写「安排孩子」或「回来签字」。先序拿到卡片就签字，后序先放回一张待签卡，再把孩子卡压在它上面。"
              "栈从右端取，安排孩子要先压右、后压左。课件展示了移动打印语句的先序写法，实验用的是显式任务栈。"),
        steps=("对照先序和后序处理同一个 A",
               ("先序先输出 A", "A 弹出时直接记录。把 C 先压入，再压 B，下一轮从右端取到 B。"),
               ("后序先登记 A（回访）", "第一次拿到 A 时输出为空。依次压 A（回访）、C、B，栈顶的 B 要先做。"),
               ("回访时才输出 A", "B 和 C 的任务完成后，A（回访）露在栈顶，此时才可打印 A。带回访标记的任务不再压入孩子。")),
        warning=("先看打印的位置，再看函数名", "第 8 页箭头比保留下来的函数名更能说明行为。栈里的「回访」也不代表已经输出。"
                 "下一站把待办容器换成队列，看看打开顺序有什么不同。"), next_id="level-order",
        lab_text="默认后序，跳到 A 已经安排孩子的预测点。先看 A（回访）、C、B 和空输出，再判断下一步从栈顶拿谁。之后切换先序看 A 的输出何时出现。",
        checkpoint=("A", "processed", "A 的三项待办已排好，栈底到顶是 A（回访）、C、B。下一步拿谁的任务？",
                    ["B", "A（回访）"], 0, "B 是栈顶。A 的回访在栈底，等 B、C 的任务完成才轮到。拿到 B 的首次任务也不会立即打印 B。"),
        order="post",
        transfer=("补充例子。结点 P 有左右孩子 Q、R。显式后序第一次处理 P 后，栈底到顶是哪一组？",
                  ["P（回访）、R、Q", "Q、R、P（回访）", "P（回访）、Q、R"], 0,
                  "先压回访，再压右、最后压左。Q 先从栈顶取出，等两侧结束才回来输出 P。",
                  (None, "把回访放栈顶会在孩子之前输出 P。", "Q 要先处理，应放在最容易弹出的栈顶。")))
    guided_path(level,
        anchor=("想按楼层点名，怎么避免先钻进 B 的孩子？", "你从根开始，想把同一层都点完才去下一层。轮到 B 时，你已经发现 D、F；"
                "可同层的 C 还在等。刚学过的栈容易先拿最新任务，这站用队列保住原来的等待顺序。"),
        rule=("从队首叫号，把新发现的孩子排到队尾", "补充类比：窗口先服务排在前面的人，新来的人在后面等。"
              "对应课件，根先入队，每轮取队首并打印，再按左、右把存在的孩子入队。空树直接返回，队列空了就结束。"),
        steps=("用 A、B、C 走完两轮",
               ("队列从 A 开始", "A 入队还没打印。取出 A 后打印，接着 B、C 按顺序入队，队首是 B。"),
               ("B 出队，新人排到 C 后面", "B 打印后，原队列剩 C。把 B 的左孩子 D 和右孩子 F 依次排到队尾，就得到 C D F。"),
               ("C 先于 D 和 F", "从队首取 C，打印并追加 G、I。之后依次输出 D、F、G、I、E、H，得到课件的 A B C D F G I E H。")),
        warning=("入队保存的是将来要做的工作", "把右孩子先入队会改同层顺序；把新孩子放到队首会抢过已经在等的结点。"
                 "接下来回到遍历的应用，试试从所有经过的结点里只挑叶子。"), next_id="traversal-leaves",
        lab_text="跳到 B 处理完的预测点。左侧文字从队首写到队尾，先找排第一的字母再选，下一步验证 C 是否先于 D、F 输出。",
        checkpoint=("B", "processed", "B 刚输出，队列为 C D F。下一步先输出哪个字母？", ["D", "C"], 1,
                    "从左端队首取 C。D 和 F 是后来发现的，留在它后面。"),
        code_lines=dict(pushed=5, processed=8),
        transfer=("补充例子。队首到队尾为 P Q。取出 P 后，它只有右孩子 R。下一轮前的队列是什么？",
                  ["R Q", "Q R", "P Q R"], 1, "P 已离队，Q 继续在队首，新发现的 R 入队尾。",
                  ("R 新入队，不能越过已经排队的 Q。", None, "P 已取出并输出，不会保留在队列里。")))
    guided_path(leaves,
        anchor=("只找走到头的位置，碰到 F 要写吗？", "你想给每条走到尽头的路线列一个终点。课件原树里的 F 只有左孩子 E。"
                "它右边空了，看着很像终点，但左边还能走。用已经学过的先序路线，试着只记下真正的终点。"),
        rule=("左右两个位置都空才是叶子", "补充类比：走到一间房，左右两扇出口都没有，才是这条路线的尽头。"
              "一边有门就要继续走。课件用 && 同时检查两个空指针；空树本身也没有可以输出的叶子。"),
        steps=("沿课件原树区分判断和继续走",
               ("在 D 判断两次空", "走到 D，左为空、右也为空，叶子条件通过。第一次输出的是 D。"),
               ("到 F 时先别写", "F 的右侧为空，左边还有 E。两个条件只满足一个，跳过打印，但继续进入 E。"),
               ("从 E 走完右半边", "E 两边都空，输出变成 D E。G 还有右孩子 H，跳过 G，继续到 H；I 也满足条件，最终得到 D E H I。")),
        warning=("条件写 &&，孩子递归留在条件外", "把 && 写成 || 会把单侧孩子误判为叶子。"
                 "把递归也包进叶子条件，会让程序从有孩子的根直接停下。下一站从真正的叶子开始一层层回传高度。"),
        next_id="traversal-height",
        lab_text="跳到 F 刚进入的预测点。先看图上 F 的左孩子 E，以及输出里只有 D。选完点下一步，核对 F 是否进入输出，再继续观察 E。",
        checkpoint=("F", "enter", "F 右边为空，左边有 E。现在应该怎样处理 F？",
                    ["输出 F", "跳过 F，继续检查 E"], 1, "两个空指针条件都成立才输出。F 有左孩子，仍要进入 E 检查它。"),
        code_lines=dict(enter=3, check=4, after_left=7, finish=9),
        transfer=("补充例子。P 只有右孩子 Q，Q 左右都空。从 P 开始按课件方法找叶子，输出是什么？",
                  ["P Q", "Q", "什么都没有"], 1, "P 还有孩子，继续进入 Q。Q 两侧都空，所以只输出 Q。",
                  ("P 的左侧空了，右边还有 Q。", None, "P 未通过条件时，右子树仍需处理。")))
    guided_path(height,
        anchor=("两条向下的路，怎么量最长的那条？", "假设你要数从根出发最长的一条向下路线。到分叉处，不能先走完左边再把右边也加上。"
                "先回想后序怎样等两个孩子结束。本节把等待变成两个可以带回来的数。"),
        rule=("较高的一边加当前结点的一层", "补充类比：站在岔路口，比两条下楼路线各经过几个平台。选能走得更深的那条，再把起点算进去。"
              "按课件数结点层数，空树 0，非空树 max(HL, HR) + 1。这里数的是结点层数，和按边数定义的口径不同。"),
        steps=("从 D 和 E 往上交高度",
               ("空树先交 0", "D 的两个孩子都是空树，左、右各返回 0，所以 D 这一层算出 max(0, 0) + 1 = 1。"),
               ("F 拿到 E 的 1", "F 的左递归返回 E 的高度 1，右边为空返回 0。F 把较大的 1 加上自己，向上回传 2。"),
               ("A 等到两个 3", "B 的两边分别是 D 的 1 和 F 的 2，B 返回 3。C 的两边为 G 的 2 和 I 的 1，也返回 3。A 的结果是 max(3, 3) + 1 = 4。")),
        warning=("高度取最大值，结点总数才会加两边", "先判断题目按结点还是按边计数，再读空树初始值。这里保留课件的 0/1 口径。"
                 "下一站的表达式树也要先处理两侧，再让父结点接手。"), next_id="expression-traversal",
        lab_text="跳到 F 的左递归返回处。看 E 已显示高 1，F 还没有结果。先选 F 将回传几层，再看右边为空以及后续计算式。",
        checkpoint=("F", "after_left", "E 已回传 1，F 的右边没有孩子。算完右边以后 F 回传多少？", ["1", "2"], 1,
                    "右边回传 0，取 max(1, 0) 得 1，再数上 F 自己的一层，得到 2。"),
        code_lines=dict(enter=3, after_left=5, finish=7),
        transfer=("补充例子。U 的左树有三层，右树有两层。按这页课件的口径，U 的高度是？",
                  ["3", "4", "6"], 1, "最长的是左侧的三层，再加 U 为四层。",
                  ("三层只数了左子树，还要加 U。", None, "六层把两条走不在一起的路径都加了进来。")))
    guided_path(expression,
        anchor=("同一串符号，为什么算出来会不同？", "课件右侧想表达「先算 d×e，再加 f，最后整体乘 g」。如果只写 d×e+f×g，"
                "计算器会怎样分组？用前三种遍历，从同一棵树读出三种可核对的写法。"),
        rule=("运算符在左右操作数的前、中、后", "补充类比：读一张二元运算任务单，先念指令是前缀，两份材料之间念指令是中缀，"
              "材料都准备好才念指令是后缀。每一层按同样规则读。用中缀时，括号把一整张子任务单围起来。"),
        steps=("先推小块 b×c，再回到课件整树",
               ("先给 b×c 排后缀", "乘号根先等两个孩子，先写 b，再写 c，最后写 *，得到 b c *。"),
               ("读完整左块 a+(b×c)", "后序先写左侧 a，再写右块 b c *，最后写根 +，左块就成 a b c * +。"),
               ("右侧括号锁住 d×e+f", "右侧的乘号有两个操作数，一侧是 d×e+f，另一侧是 g。写成 ((d*e)+f)*g 可保留分组。"),
               ("对照三种成品", "前缀是 + + a * b c * + * d e f g；后缀是 a b c * + d e * f + g * +。中缀可写 (a+(b*c))+(((d*e)+f)*g)。")),
        warning=("裸中序可以保留符号次序，括号保留计算分组", "检查每个运算符的左右操作数分别是哪棵子树。"
                 "下一站反过来问，拿到几个读出结果后，能不能画回原树。"), next_id="reconstruction-ambiguity",
        lab_text="默认后序。跳到左侧 b×c 这棵子树刚进入的位置，先预测该小块输出，再观察 b、c 和 * 何时出现。完成后切换中序，核对右侧括号。",
        checkpoint=("n", "enter", "高亮的乘号以 b 和 c 为左右孩子。后序会把这小块写成什么？", ["b c *", "* b c"], 0,
                    "先走左 b，再走右 c，两个操作数都写好以后，才输出乘号。进入乘号时尚未打印它。"),
        order="post",
        transfer=("补充例子。根是 *，左边是 x+y，右边是 z。哪串后缀保留这棵树？",
                  ["x y z * +", "x y + z *", "* + x y z"], 1, "左边先成为 x y +，接着写右边 z，最后才写根 *。",
                  ("这个写法先乘 y 和 z，算的是 x+(y*z)。", None, "根在开头是前缀写法。")))
    ambiguity["lesson"]["pages"].insert(1, page(
        "lab", "interact", "只改孩子的方向，比较两次输出",
        "先用左孩子版本回答预测。点完后把先序和后序都走到最后。再交换根的左右子树，重复两次。最后比较两种树的中序。",
        [15], blocks=[lab("orders", "两棵树，一对先序与后序", "A", {"A": ("B", None), "B": (None, None)})]))
    guided_path(ambiguity,
        anchor=("写着 A 在前、B 在后，就能画回树吗？", "同学只交给你两行：先序 A B，后序 B A。你认得根是 A。"
                "拿笔先把 B 画到一侧，再问自己：移到另一侧，原来两行真的会变吗？这是重建地图的第一站。"),
        rule=("只知道根和孩子的相对先后，还缺边的方向", "补充类比：快递单上写「先到大厅，再到一间办公室」。如果同一层只登记了一间房，"
              "到达先后没有交代门在左走廊还是右走廊。课件两棵单孩子树也是这样。中序在根的前后划分两侧，所以能区分。"),
        steps=("把两个候选各遍历一遍",
               ("把 B 画到 A 左边", "先序写 A B，后序写 B A。中序先写左边的 B 再写 A，得到 B A。"),
               ("把 B 画到 A 右边", "先序和后序仍分别是 A B、B A。中序的左边为空，先写 A 再写 B，得到 A B。"),
               ("找到缺的证据", "两行相同的记录对应两个不同的结构。给出其中一种中序，就能确认 B 相对 A 的方向。")),
        warning=("唯一确定有前提", "先确定每个结点的身份可区分，再检查给出的序列是否一致。下一站练习怎样靠中序逐层分出两侧。"),
        next_id="rebuild-tree",
        lab_text="跳到 A 刚进入的预测点，先猜交换唯一孩子的方向会改变什么。选完按上面的提示分别比较两种树的先序、后序和中序。",
        checkpoint=("A", "enter", "把唯一孩子 B 从左侧挪到右侧，哪组结果会改变？", ["先序和后序", "中序"], 1,
                    "先序始终先根后孩子，后序始终先孩子后根；中序把左孩子写在根前，右孩子写在根后。"),
        transfer=("补充例子。先序 P Q R、后序 R Q P；P 只有一个孩子，Q 也只有一个孩子。这两行能确定各孩子的方向吗？",
                  ["只能确定 P 到 Q 的方向", "两个方向都无法从这两行确定", "两个方向都可以确定"], 1,
                  "这两行能看出调用的祖先顺序，但在每个单孩子结点上，把孩子换边仍会保留两行。",
                  ("P 到 Q 的单孩子边同样可以换边。", None, "试把 Q 的唯一孩子 R 换到另一侧，两行保持不变。")))
    guided_path(rebuild,
        anchor=("知道根是 a，怎么知道谁住在左边？", "上一站看过两行记录怎样漏掉方向。这次你拿到课件第 17 页的先序和中序。"
                "先序一眼能认出 a；要把其他九个结点分给两边，还需要从中序拿到哪条信息？"),
        rule=("从先序或后序取根，用中序定左右人数", "补充类比：一份名单把负责人放最前，另一份名单把负责人夹在左组和右组之间。"
              "前一份告诉你认谁作根，后一份告诉你左组人数。后序版把负责人放在名单末尾；两边的分法仍相同。"),
        steps=("跟着课件十结点例子切第一刀、再切第二刀",
               ("在中序找 a 的下标", "先序首项 a 是根。中序是 c b e d / a / h g i j f，所以左边 4 个，右边 5 个。"),
               ("按人数在先序切出左段", "先去掉 a，再从剩余先序取前 4 个 b c d e 给左边。左段下一棵树的根就是 b，不是中序左段开头的 c。"),
               ("把方法重复用在 b 上", "b 的中序片段是 c b e d，左侧只有 c，右侧是 e d。从 b 的先序片段去掉 b 后，先分 1 个给左边，再分 2 个给右边。"),
               ("换成后序时从末尾取根", "后序末项 a 是根，先去掉末项，再依中序左段长度分出左、右两组。区段根不在对应中序里就停下报错。")),
        warning=("每一轮都核对区段的成员", "长度刚好只能说明人数对得上。成员也必须对应，重复标签还需要不同身份。"
                 "完成重建后，可以回到轮廓线节点给你画出来的树手算一遍，和两条输入相互验证。"),
        next_id="traversal-contour",
        lab_text="保留课件例子，跳到根 a 的分区。中序显示左边有四个结点。先预测左子树的根，再走一步核对 b。随后可以试后序或输入一组不配套的序列。",
        checkpoint=("a", "split", "a 的中序左边是 c b e d。分出的左子树，根应是哪个结点？",
                    ["c，因为它在左侧中序的第一项", "b，因为它在左侧先序的第一项"], 1,
                    "中序用于分边。拿到左子树的先序 b c d e 后，从首项认出左根 b。"),
        transfer=("补充例子。先序 M P Q R，中序 Q P M R。根 M 的左孩子是谁？",
                  ["Q", "P", "R"], 1, "按中序，左边有 Q、P 两个；去掉 M 后取先序前两项 P Q，其中 P 是左子树的根。",
                  ("Q 是左侧中序首项，根由先序首项确定。", None, "R 在 M 的右边，属于右子树。")))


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

    guide_traversal_lessons(ino, post, contour, stack, variants, level, leaves, height, expression, ambiguity, rebuild)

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
