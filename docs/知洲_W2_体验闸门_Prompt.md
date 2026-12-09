# 知洲 W2「体验闸门」任务书

> 依据`知洲_后续项目书.md`W2，合并我在 W1 复核里提出的遗留项。本轮只做后端生成链路，前端三向导航不在本轮（已在`知洲_前端对接报告.md` P0-5 交给前端同学）。
> 仓库：`C:\Users\火山\Desktop\knowterra`，基线提交 `2e0ea01`。

## 0. 一句话目标

**让"超预算的页"和"没有错因反馈的题"不再能发到学生手里**，并且证明这一点在真实模型抽风时也成立。

## 1. 前置项（W1 复核遗留，先做完再动 W2 本体）

### P1 故障注入验收（零在线成本，先做）

W1 的 L1/L2/L3 兜底在 6 次真跑里触发 0 次，仅靠单测（`complete` 被 patch 成 `[]`）不算证明。

- 用**本地 stub**替代模型端点（`Settings` 的 base_url 指向一个只返回固定内容的本地 HTTP 服务，或直接 monkeypatch `knowterra.model.complete` 按脚本返回）：分别返回 `[]`、非法 JSON、`StreamDeadlineError` 三种。
- 每种跑**完整一节**（含脚本、写页、整节校验、练习），断言：
  1. 最终 lesson 仍为 3–5 页；
  2. 页内 `blocks` 无空数组、无空 text；
  3. 每页带 `W1 L3`（或对应层级）标记，`status=partial`；
  4. 不抛未捕获异常（`generate_page` → `placeholder_page` 路径不得把整节带崩）。
- 三个用例写进 `backend/tests/test_lesson_generation.py` 或新建 `test_lesson_degradation.py`。

### P2 `placeholder_page` 不许抛异常

`backend/knowterra/lesson_recovery.py` 的 `placeholder_page` 在"无原文且 `summary` 为空"时 `raise ValueError`。它被 `generate_page` 直接调用且调用点无 try，一旦抛出会升级成整节失败。`Node.summary` 是 `BodyText(min_length=1)` 目前不可达，但兜底函数不该有这个形状。

- 改为：无原文时用 `node.summary`；`summary` 也没有时用 `node.goal`/`node.title` 拼一句可读的过渡文案 + 一句"本节内容待核对"提示，返回带 `placeholder=True` 的页，**不 raise**。

### P3 L1 结构修复前移到 attempt 之间

W1 在线 34.8% 的拒绝几乎全是模型输出的**拼装级错误**，却整页重生成（≈30s/次）。在第一次 `generate_page` 失败后、第 2 次重试**之前**，先跑一遍确定性规范化：

- `prediction` 缺 `title`/`question`/`answer_index`/`explanation` → 能补则补（`title` 取"先想一想"，`explanation` 用选项文案）；
- 块 `type: "code"` → 映射为 `lesson.code` + 一个 text 块（schema 里 code 是页级字段，不是块类型，见 `schema.py:218`）；
- `SourceRef` 写成字符串 → 按 `material_id:page` 解析；
- `steps` 超过 8 项 → 截断前 8 并记录 advisory。
规范化后**重跑完整校验**，通过就采用，不再花一次模型调用。

### P4 `blocked_reasons` 分三类

目前写页、练习、脚本三类拒绝混在一个列表（`GenerationStats.blocked_reasons`）。W6 评测会把练习拒绝算成写页质量。

- 写入时加固定前缀：`写页：` / `练习：` / `脚本：`，前端与评测按下标分桶；保留原文案。
- 同步更新已有的聚合脚本/验收脚本里的匹配逻辑。

## 2. W2.1 字数预算升 BLOCK

现状：`backend/knowterra/lesson_quality.py:18` `PAGE_BODY_LIMITS = {"hook":150,"formal":500,"demo":680,"counter":540,"close":220}`，只在 `:130-133` 追加 advisory（规则 `Q05`，`scripts/lesson_rules.json` 里 `grade: advisory`，`recommended_chars: {}`）。

要求：

1. **补齐页型**：`intuition: 300`、`transfer: 360`（这两个页型现在完全没预算）。
2. `Q05` 升级为 `BLOCK`：超预算即 `raise ValueError(f"{page.kind} 页正文 {size} 字，超过预算 {limit} 字。")`。
3. **但必须先降超预算，不能直接拒**——否则拒绝率会从 34.8% 暴涨。在 `lesson_recovery.py` 加 `shrink_page(page, limit)` 确定性压缩，按顺序尝试：
   - 删除套话块（"补充：""注意："开头的纯过渡 text）；
   - 合并语义重复的 text 块（`claim_similarity > .75`）；
   - 演示页的步骤解释超过 2 句时截到 2 句；
   - 仍超限 → 才允许模型重写该页一次。
4. **拆页与页数上限的冲突必须显式处理**：`_LESSON_PAGE_LIMITS` 叶子节是 (3,5)，一页拆两页会破 5 页上限。规则：**页数未达上限且有可独立成页的块组时拆页；已达上限时只压缩，不拆。** 拆页后两页 kind 相同、`claim` 不变、`next_node_id` 只留在最后一页。
5. 改规则等级后必须同步三处，否则 `scripts/lesson_rules.py` 的 `verify_rule_sites` 会失败：
   - `scripts/lesson_rules.json` 里 Q05 的 `site`（指向新 raise 行）与 `grade`；
   - 重新渲染规则表 `rules.md`，把新 sha256 写进验收快照；
   - `scripts/accept_step2.py` 里的 `RULE_TABLE_SHA256` 常量。

## 3. W2.2 练习反馈与回跳页 100%

现状已有：`_read_practice_question`（`lesson_generation.py:602-619`）拦"错项无反馈"（G23）和"review_page 不在允许页"（G22）；`practice_issues`（`lesson_content.py:117-133`）出 P0/P1。**缺口是**：

1. **正确项也必须写 feedback**：现在 `any(... if i != question.answer_index)` 跳过了正确项，学生答对后看不到"为什么对"。改为所有选项都必填，正确项写"对在哪"。
2. **`review_page` 要有语义**：不只校验 id 存在，还要检查该页正文与题干共享至少 1 个非停用实词（3 字以上），否则先尝试从 `allowed_pages` 里换页，再不行才重写。
3. **统计**：练习生成后输出 `feedback_coverage`（应 100%）与 `review_page_distribution`，写进 `GenerationStats`，供 W6 用。

## 4. 允许改的文件

- `backend/knowterra/lesson_quality.py`
- `backend/knowterra/lesson_recovery.py`
- `backend/knowterra/lesson_generation.py`
- `backend/knowterra/lesson_content.py`
- `scripts/lesson_rules.json`、`scripts/accept_step2.py`
- `backend/tests/` 下新增/修改测试

不许动：`schema.py` 的字段语义、前端任何文件、`.data/` 下已有产物。

## 5. 验收口径

**离线（必须先全绿）**

- 原 117 项测试全通过 + 新增测试；
- P1 三个故障注入用例通过；
- `scripts/lesson_rules.py` 的 `verify_rule_sites` 通过，规则表重渲染后 sha 与 `accept_step2.py` 一致；
- 用现有 `.data/ab/w1/*/run*/*-lesson.json` 六份样本做**离线回归**：用新校验器复判，记录"新规则会拦掉哪几页"，但不许为通过而改这些历史文件。

**在线（≤6 次运行，每节 ≤4 分钟）**

| 指标 | 门槛 |
|---|---|
| 三节 status | 3/3 `ready` |
| 空块 / 空 text | 0 |
| 超预算页 | 0 |
| 写页拒绝率 | ≤ 上轮 34.8% |
| 其中结构类拒绝 | ≤ 15% |
| 练习 feedback 覆盖（含正确项） | 100% |
| review_page 语义检查 | 全部通过 |

达不到就如实报告卡在哪一节、哪条规则，**不许放宽校验来达标**。

## 6. 提交与报告

- 提交信息：`feat: gate page budget and practice feedback (W2)`
- 报告给三张表：`指标 / 修改前 / 修改后`、规则等级变更表（Q05 及新增页型）、每次在线运行的 `节点 / status / 页数 / 耗时 / 拒绝原因 / 成本`。
- 附：故障注入用例的输出片段、规则表新 sha、`verify_rule_sites` 通过截图或日志行。

## 7. 常见坑

1. 直接给 Q05 加 `recommended_chars` 会让 `budget_rows` 重复计量——保持空对象。
2. 拆页后忘了重算 `coverage`（`coverage.setdefault(fact_id, page.id)` 在 `lesson_generation.py:796-798`）会触发 G09 事实未覆盖。
3. `validate_page_quality` 的"与上一页 claim 相似"会在拆页后误报（两页 claim 相同），需要在拆页路径里跳过该条或给拆出的后一页换 claim 措辞。
4. 练习重写循环上限是 5 次（`_repair_practice_question`），把正确项反馈也纳入校验后，注意别把合法题误判成失败。
5. Windows 下跑测试：`$env:PYTHONPATH="backend"; .\.venv\Scripts\python.exe -m unittest discover -s backend/tests -t backend/tests -p "test_*.py"`。
