# 任务：把「知洲」的节点讲解，从「复述课件」改成「重建推理」

> 这份文件整体就是给你的任务书。请先完整读完，再动第一行代码。
> 你必须按第九节的 6 个 phase 顺序推进，**每个 phase 结束必须停下来等我确认**。

---

## 一、你的角色与项目背景

你是 KnowTerra（知洲）项目的主程。这是一个把学生课件（PDF/PPTX）变成可探索知识地图、再按需生成微课的 Web 应用。

必读代码（按顺序）：

| 文件 | 你要理解什么 |
|---|---|
| `backend/knowterra/schema.py` | 唯一数据契约：`Block` 判别联合、`Lesson`/`LessonPage`/`Node`/`ProjectDefinition` 及其全部 validator |
| `backend/knowterra/lesson_generation.py` | 现有两阶段生成：`EXTRACTION` 抽事实 → `INSTRUCTIONS` 写页 → 一串硬校验 |
| `backend/knowterra/model.py` | `generate_project`（建图）、`tutor_answer`（导师）、`complete()`（流式调用） |
| `backend/knowterra/main.py` | 16 个路由，`lesson-job` 队列与 `prepare_lesson` 的 CAS 写回 |
| `backend/knowterra/traversal_course.py` | 75KB 手写课程，是**已知正确的回归基线**，禁止改坏 |
| `backend/tests/` | 5 个文件 16 个测试，用 mock 模型端点 |

---

## 二、要解决的真实问题（先想清楚，再写代码）

现在的讲解是 `why → what → how → interact → warning` 五个阶段，本质是**文档结构**，不是**认知结构**。它导致三个具体病症：

1. **每页都想讲全**：`BodyText` 上限 1800 字 + 单节 12 页，模型会把"覆盖"当成目标，写成平铺直叙的名词解释。
2. **coverage 校验逼它覆盖事实**：每条 fact 必须落到某页，于是"悬念页"也要塞定义，结构退化。
3. **每个节点独立生成**：节点之间没有承接，学生从"章"进"节"时上下文断裂。

**核心判断：PPT 是「省略了推导的结论集合」。只把结论讲得更细，学生仍然不懂"当时为什么这么想"。好的讲解必须把被删掉的推理补回来——补的是「为什么这么设计」，不是「它是什么」。**

由此推出本任务的三条设计原则：

- **P1 一页一个认知动作**：不是"一页一个知识点"。知识点有大有小，动作有固定类型。
- **P2 动作有硬约束**：约束要能被代码校验，不能只靠 prompt 请求模型"注意"。
- **P3 分层只说本层的话**：域讲地图、章讲矛盾、节讲机制、叶讲细节。越界即失败。

---

## 三、教学目标：好的讲解的七种能力

按重要性排序。**前三条是及格线**，你写的每一页都要至少服务其中一条：

| # | 能力 | 具体表现 | 反面（不允许出现） |
|---|---|---|---|
| 1 | 锚定 | 每句话能回到课件某页/某行/某个图 | 自由发挥、编造课件没有的例子当事实 |
| 2 | 补推导 | 说出"为什么这么定义/这么设计" | 只给定义、只给结论、只给步骤 |
| 3 | 给直觉 | 先给可想象的画面，再上符号 | 一上来就是术语和公式 |
| 4 | 预见错误 | 主动说"这里会错成 X，因为 Y" | "注意""小心"这类空话 |
| 5 | 换表征 | 同一机制用文字/图/代码/实验各说一遍 | 四种混在一页里说完 |
| 6 | 可检验 | 检验迁移，不是检验记忆 | "以下哪个是定义"这类题 |
| 7 | 连续性 | 承接上一节点出口，给下一节点埋钩子 | 每节都从"本节将介绍……"开始 |

---

## 四、讲解结构：七种认知动作（这是本任务的核心）

新增 `LessonPageKind`，每种页型**只做一件事**，并配一段写作指令（下面的"写作指令"你可以直接作为 `PAGE_PLAYBOOKS` 的内容，用中文，逐字使用，不要改写）。

### 1. `hook` 悬念页
- 只做：抛一个"用已有知识解决不了"的冲突。
- 写作指令：
  ```
  用一个具体场景制造认知冲突：读者用已学的东西试一下，会卡住。
  只描述卡住的瞬间，不给答案，不出现本节要教的概念名。
  不超过 150 字。结尾可以是一个问句，但不能是"让我们来看看"。
  ```
- 硬约束：不得出现本节点的标题词；不得出现"定义""概念""本节"。

### 2. `intuition` 直觉页
- 只做：用一个生活场景/画面建立心理模型。
- 写作指令：
  ```
  用一个课件之外的生活场景，让读者对"为什么需要这个东西"产生直觉。
  禁止出现公式、符号、代码、以及本节点的专业术语；用日常词替换它们。
  场景要具体到能想象出画面（谁、在哪、做什么、卡在哪）。
  ```
- 硬约束：出现公式块或 `latex` → 记 warning（不要 raise）。

### 3. `formal` 形式页
- 只做：给定义、符号、成立条件。
- 写作指令：
  ```
  必须写全三要素：
  ① 是什么：一句话定义，不超过 40 字；
  ② 为什么需要它：它解决了上一页那个冲突的哪一步；
  ③ 什么时候不成立：边界条件，至少一条。
  符号第一次出现必须当场解释。
  ```
- 硬约束：三要素缺一即失败（用结构校验：`blocks` 里必须有 `steps` 或三段 `text`，且标题含"边界/不成立/前提"之一）。

### 4. `demo` 演示页
- 只做：拿一个具体例子单步走一遍。
- 写作指令：
  ```
  给一个最小但非平凡的具体例子，逐步走完。
  每一步写"做了什么 + 为什么这一步可以这么做"。
  必须可单步：用 steps 块或 binary-traversal/trace 块，不要用一段散文。
  例子里的数据要小到能在一屏内看完。
  ```
- 硬约束：必须含可交互块（`binary-traversal` / `trace` / `prediction`）之一。

### 5. `counter` 反例页
- 只做：展示一个错法，指出错在哪一步。
- 写作指令：
  ```
  给出一个具体的错误做法（不是"有人可能会……"，要写出错误过程）。
  指出错在第几步、为什么会错、正确的做法差在哪里。
  禁止只写"注意""小心""容易混淆"。
  ```
- 硬约束：正文必须包含错误路径的具体步骤（`steps` 块 ≥2 步）。

### 6. `transfer` 迁移页
- 只做：换一个课件里没有的场景，问"还能用吗"。
- 写作指令：
  ```
  换一个课件里没有出现过的场景（不是换数字、不是换变量名），
  问：这个机制在新场景里还成立吗？成立/不成立的关键条件是什么？
  必须给出答案与理由，不要只提问。
  ```
- 硬约束：新场景词不得与该节点 `source_refs` 页里的例子重合（软校验：人工抽查即可）。

### 7. `close` 收束页
- 只做：一句话总结 + 指向下一节点。
- 写作指令：
  ```
  用一句话复述本节的主张（不是目录式罗列）。
  再用一句话说明：接下来要解决的问题是什么，为什么它是自然的下一步。
  必须出现下一节点的名字。
  ```
- 硬约束：必须是最后一页；必须含 `next_node_id` 指向的节点标题。

### 顺序与数量
- 顺序：`hook → intuition → formal → demo → counter → transfer → close`
- `formal` / `demo` 可各出现最多 2 次，其余每种最多 1 次；`close` 必须最后。
- 页数按层级限（见第五节）。

---

## 五、分层契约

给 `Node` 增加 `level: Literal["domain","chapter","section","leaf"] = "leaf"`，并在生成时注入对应契约：

| level | 只讲什么 | 禁止讲什么 | 页数 |
|---|---|---|---|
| `domain` | 这片领域要解决的核心问题、有哪几个方向、彼此依赖、推荐探索路线 | 任何具体算法/公式 | 3–5 |
| `chapter` | 问题域、核心矛盾（为什么上一层的结构不够用）、本章要建立的 3 个能力 | 代码细节、完整证明 | 4–6 |
| `section` | 机制、表征切换（文字/图/代码/实验各一遍）、边界条件 | 完整证明、历史八卦 | 6–8 |
| `leaf` | 细节、为什么这么设计、逐行代码、反例、一个微迁移 | 重讲父节点的定义 | 3–5 |

**越界检测（软）**：`leaf` 节点正文若出现"父节点标题 + 是一种/指的是/属于"的定义句式，记 warning 并写进报告，不要 raise。

`domain` 节点必须有一页 `hook` 充当"地图页"：列出本节要探索的几个子区域和推荐顺序（用 `steps` 块表达）。

---

## 六、生成流程：从两段改成四段

```
extract_facts（保留现有 EXTRACTION）
   ↓
generate_script（新增，轻量，只出骨架）
   ↓
generate_page × N（逐拍写页，每次只喂这一拍的素材）
   ↓
self_check + regenerate_page（只重写弱页）
```

### 脚本层（新增 `backend/knowterra/lesson_script.py`）

```python
class Beat(BaseModel):
    action: LessonPageKind
    purpose: str        # ≤200 字，这一拍要建立什么认知
    source_pages: list[int]   # 必须非空，这一拍用课件哪几页
    misconception: str | None # ≤200 字，预计错成什么

class LessonScript(BaseModel):
    claim: str          # ≤160 字，全节的一句话主张，所有页都服务于它
    prereq: list[str]   # ≤4 个前置概念，可为空
    beats: list[Beat]   # 3–7 个
    exit_hook: str      # ≤120 字，指向下一节点的一句话
```

`generate_script()` 只喂：节点标题/摘要、source_refs 对应页的原文、邻居节点标题。一次调用，严格 JSON，失败重试 1 次。

### 逐拍写页（改 `lesson_generation.py`）

**每次调用只给**：`claim` + 这一拍的 `purpose`/`misconception` + 这一拍 `source_pages` 的原文 + 上一拍最后一页的**一句话摘要**。

不要把全部 12 页塞进上下文——这既是质量要求，也是时延要求。

### coverage 语义调整（重要）

- `hook` 和 `close` 页：**只要求 `sources` 非空，不承载 fact**。
- 其余页：必须承载至少一条 fact，且 fact 的 source 必须出现在该页 `sources` 里。
- 原规则"每条 fact 必须出现在某页"保留，但计数时忽略 `hook`/`close`。

不改这条，模型就会被逼着在悬念页塞定义，结构必然退化。

---

## 七、现有不变量（绝对不能被破坏）

改完后以下行为必须和现在完全一致：

1. `Node.valid_sources`：`lesson` 里所有页的 `sources`、`images[].source`、`code.source` 必须是该节点 `source_refs` 的子集。
2. `BinaryTraversalBlock` 的全部校验：唯一父、全部可达、`phase` 与 `mode` 匹配、`code_lines` 不超过代码行数。
3. `Lesson.practice` 的 `review_page` 必须指向存在的页；每组题每个错项必须有 `feedback`。
4. `page.code.text` 必须能在原课件页文本里逐字找到（归一化空白后子串）。
5. `interact` 页必须含可点预测（`PredictionBlock` 或 `BinaryTraversalBlock.prediction`）——新体系里改由 `demo` 页承担，但旧 `stage` 路径的检查必须保留。
6. `main.py` 返回前剥离 `answer_index` / `explanation`。
7. `traversal_course.py` 的三门内置课程能正常加载、能打开、练习能提交。

**任何一条不满足，视为本任务失败。**

---

## 八、硬性约束

1. **不新增依赖**。需要新库先在报告里申请。
2. **不放宽任何现有 validator** 来让新代码通过。测试挂了就改实现，不要改闸门。
3. **前 5 个 phase 不动前端**（`frontend/` 一行都不改）。
4. **不删除、不重命名** `stage` / `source_refs` / `coverage` 相关字段与逻辑；`stage` 保留并标注 deprecated。
5. **一次只喂一拍的素材**，不许图省事把全课塞进一次调用。
6. **中文输出**。代码注释可英文，但生成的内容、错误信息、日志必须是中文（与现有风格一致）。
7. **每个 phase 一个独立 commit**，commit message 用 `feat:` / `fix:` / `test:` 前缀。

---

## 九、执行方式：6 个 phase

### Phase 0 · 摸底与特征测试（不改生产代码）

1. 读第七节列出的文件，输出一份**现状摘要**：现有生成链路的 5 个关键校验分别在哪一行、作用是什么。
2. 为现有 `generate_lesson` 补 **3 个特征测试**（characterization tests），用固定 mock 响应，断言输出 JSON 的关键结构（页数范围、`stage` 取值、每页 `sources` 非空、`practice` 有 `feedback`）。
3. 跑 `pytest backend/tests -q`，确认 19 个测试全过。

**> 停下来报告：现状摘要 + 3 个测试 + 测试输出。**

### Phase 1 · 数据契约

只改 `backend/knowterra/schema.py`：

1. `LessonPageKind = Literal["hook","intuition","formal","demo","counter","transfer","close"]`
2. `LessonPage` 增加 `kind: LessonPageKind | None = None`、`claim: ShortText | None = None`；`stage` 保留并注释 `# deprecated`。
3. `Node` 增加 `level: Literal["domain","chapter","section","leaf"] = "leaf"`。
4. 新增 validator（**仅在 `kind is not None` 时生效，`kind is None` 的旧数据完全不受影响**）：
   - 顺序：`hook < intuition < formal < demo < counter < transfer < close`；
   - `formal`/`demo` 最多各 2 次，其余最多 1 次；
   - `close` 若存在必须在最后；
   - 页数：domain 3–5 / chapter 4–6 / section 6–8 / leaf 3–5。
5. `intuition` 页含 `formula` 块或 `latex` → `logger.warning`，**不要 raise**。

新增 3 个测试：顺序错 → 报错；`close` 不在最后 → 报错；leaf 页数超限 → 报错。

**> 停下来报告：diff stat + 测试输出 + 旧课程能加载的证据（贴出 example/tree/binary-traversal 三个 id 的 GET 结果摘要）。**

### Phase 2 · 脚本层

新增 `backend/knowterra/lesson_script.py`（结构见第六节），实现 `generate_script(settings, node, materials, neighbors)`。

要求：
- 输出严格 JSON，`LessonScript` 校验失败重试 1 次，再失败抛 `ModelError`。
- prompt 里必须包含 `claim` 的定义方式（"一句话主张 = 学完这一节，学生能说出的那一句判断"）和 `beats` 的约束（动作顺序、每拍必须挂 `source_pages`）。
- 不改 `generate_lesson`，只新增函数 + 3 个 mock 测试。

**> 停下来报告：对 `traversal_course.py` 里 3 个真实节点（顺序存储 / 链式存储 / 先序遍历）各生成一份脚本，把 JSON 原样贴出来，不要自己评价。**

### Phase 3 · 逐拍写页

改 `backend/knowterra/lesson_generation.py`：

1. 新增 `PAGE_PLAYBOOKS: dict[LessonPageKind, str]`，内容逐字用第四节的"写作指令"。
2. 新增 `generate_page(settings, node, script, beat, previous_summary)`：单拍生成一页。
3. `generate_lesson` 改为 `facts → script → 逐拍 → 组装`，并保留第七节全部不变量。
4. coverage 规则按第六节调整。
5. 组装后跑一次整体校验（顺序、页数、`sources` 白名单、practice），失败则抛出带**具体哪一页**的错误。

**> 停下来报告：同一个节点新旧两版各存 `.data/ab/<node_id>-old.json` 与 `-new.json`；输出页数、平均字数、每拍是否唯一动作的对照表。**

### Phase 4 · 自检与单页重写

新增 `backend/knowterra/quality.py`：

```python
class LessonQuality(BaseModel):
    restate: int; exemplify: int; distinguish: int; predict: int; transfer: int  # 各 1–5
    total: int
    weak_pages: list[str]
    reason: str  # ≤300
```

- `score_lesson()`：一次模型调用，输入整节页文本（**不含答案与解析**），输出严格 JSON。评分 prompt 必须给出 3 分基准（见第十节）。
- `regenerate_page(settings, lesson, page_id)`：只重写该页，其余页字节级不变；重写后重跑 schema 校验，失败保留原页并返回错误。
- `Lesson` 增加 `quality: LessonQuality | None = None`；`main.py` 在 lesson 就绪后**异步**评分，不阻塞返回；新增 `GET /api/projects/{id}/nodes/{node_id}/lesson-quality`。

**> 停下来报告：3 节微课的五维分数 + `weak_pages`；随机一页重写的 diff（证明其余页未变）。**

### Phase 5 · 分层与评测

1. 注入 `LEVEL_CONTRACTS`（第五节表格内容），在 `generate_script` 与 `generate_page` 都生效。
2. `leaf` 越界检测（软 warning + 写进报告）。
3. `scripts/score_lessons.py`：批量跑 `.data/ab/` 下的新旧 JSON，输出 Markdown 表格（节点 × 五维 + 总分 + 页数 + 平均字数）。
4. 新增 3 个回归 case（概念型 / 代码型 / 图型），接入 `tests/test_lesson_benchmark.py` 既有框架。

**> 停下来报告：4 层节点（domain→chapter→section→leaf）各一节；`.data/ab/report.md` 全文。**

---

## 十、判断"讲清楚了"的标准

每节按 1–5 打分，`score_lesson` 的 3 分基准如下（原样写进评分 prompt）：

| 维度 | 3 分标准 |
|---|---|
| 可复述 `restate` | 合上页面，能说出这一节的一句话主张 |
| 可举例 `exemplify` | 能举一个课件里没有的例子 |
| 可辨析 `distinguish` | 能说出它和相邻概念的区别 |
| 可预测 `predict` | 能预测"改一个条件会怎样" |
| 可迁移 `transfer` | 能在新场景判断该不该用它 |

**不合格的三个典型信号（写进 `reason`）**：通篇名词解释、没有反例、每页字数差不多。

---

## 十一、每个 phase 的报告模板

```
## Phase N 完成
### 改了什么
（文件 + 一句话说明，按文件列）
### 为什么这么改
（≤3 句，指向第二节原则）
### 验证
- pytest: X passed / Y failed
- 旧课程加载: example ✓ / tree ✓ / traversal ✓
- 真实样本: （贴关键 JSON 片段，≤60 行）
### 风险与未决
（哪里可能出问题、需要我决定的点）
```

**报告后必须停下，等我说"继续"。**

---

## 十二、禁止清单

- ❌ 一次改多个 phase
- ❌ 为了过测试放宽 validator
- ❌ 删除 `stage` 或改动 `source_refs` 语义
- ❌ 把全部页塞进一次模型调用
- ❌ 动前端
- ❌ 用英文写生成内容
- ❌ 自己评价生成质量（好坏由评分器和人判断，你只贴原始产物）
- ❌ 发明新的字段名而不更新 `schema.py` 与测试

---

## 附：开工第一句

读完这份任务书后，不要写代码。先回我三件事：

1. 你认为这个任务最大的技术风险是什么（一条，具体到文件或校验）。
2. 第六节里 `coverage` 语义调整会影响哪几处现有代码（列出函数名与行号）。
3. 你是否需要我先提供 3 个真实节点的现有微课 JSON 作为对照样本。

然后从 Phase 0 开始。
