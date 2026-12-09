# 知洲 · W1 任务书：写页层兜底（消除 `blocks=[]` 占位页）

> 你是接手知洲项目的执行者。本轮只做一件事：**任何一页生成失败，都不能产出空白页**。
> 仓库：`C:\Users\火山\Desktop\knowterra`　｜　基线提交：`d266e65`　｜　分支：`main`
> 先读：`AGENTS.md`、`backend/knowterra/lesson_generation.py`（写页主流程）、`backend/knowterra/lesson_recovery.py`（兜底）、`backend/knowterra/lesson_quality.py`（校验）。

---

## 0. 已被证实的事实（直接采信，不要重新论证）

1. 写页失败后的兜底顺序是：模型 3 次尝试 → `recover_page()` 回收历史草稿 → 仍失败则 `placeholder_page()`。
2. **缺陷**：`placeholder_page()` 产出的页面在部分路径上 `blocks=[]`，学生打开是一片空白，只有一句通用提示。
   真实样本：`.data/ab/practice-freeze/online/drafts/traversal-leaves/hook-1-attempt3.json`，以及 `.data/ab/practice-freeze/online/traversal_leaves.json` 中该节开场页。
   已知三次失败原因分别是：使用了不允许的非文本块、引言不足 80 字、把遍历规则和代码解说塞进题面块（触发「题面需要具体数值、比较符或可判定条件」）。
3. 兜底页目前仍被标记为 `degraded=True, placeholder=True`，整节因此进入 `partial`，练习生成被跳过——这是可接受的；**不可接受的是页面没有可读内容**。
4. 后端测试基线：**111 项通过**。

---

## 1. 本轮目标（Definition of Done）

任一页在 3 次模型尝试都失败后，必须按下面的阶梯落成**有正文、可作答**的页面，且 `blocks` 永不为空：

| 级别 | 手段 | 是否再调模型 | 适用 |
|---|---|---|---|
| L1 修复 | 对历史草稿做确定性修复：剥离非法块/图片、把块数压到上限内、题干改写为含具体数值的版本、引言按模板补齐到 80 字 | 否（0 成本） | 错误只是格式类 |
| L2 回收 | 放宽 `recover_page()` 的接受条件：允许修复“块标题重复/图片引用越界/引言过短”这类**可就地修**的错误，修完再校验 | 否 | 有可用草稿 |
| L3 简化 | `placeholder_page()` 保证结构：`hook` 必含 1 个 `prediction`（2+ 选项、答案确定）；其余页型至少有 1 个 `text` 块；正文取课件原文片段 → 节点 `summary` → `claim/goal`，逐级兜底 | 否 | 全部失败 |

**额外硬要求**：
- 简化页的 `introduction` 不许是「这一节部分内容待完善」这类空话开头，必须给出一个可核对的具体问题或具体复习动作（有出处就写清第几页）。
- `hook` 简化页必须是**具体、可作答**的问题，不许是“先试一个可以核对的问题”这种泛化问句。
- 简化页仍然保留 `degraded=True / placeholder=True / review_flags`，整节仍可为 `partial`——**不要伪装成成功**。

---

## 2. 允许改的文件（只这些）

- `backend/knowterra/lesson_recovery.py`（主要）
- `backend/knowterra/lesson_generation.py`（只改 `generate_page()` 的兜底分支，`lesson_generation.py:565-577`）
- `backend/tests/test_lesson_recovery.py`（新增测试，该文件已存在，追加用例）

## 3. 禁止

1. **不许**通过放宽校验规则、删规则、把 BLOCK 降级为 advisory 来让页面通过；
2. **不许**改 `schema.py` 的 `model_validator`（会让历史数据读取失败）——「非空 blocks」这类硬约束加在**生成期**的 `lesson_quality.py` 校验里；
3. **不许**改 `scripts/lesson_rules.json` 的规则语义或验收脚本阈值；
4. **不许**顺手重构无关代码、不许改前端；
5. **不许**在报告里隐去失败样本。

---

## 4. 离线验收（必须全绿才算完成）

跑测试：

```powershell
cd C:\Users\火山\Desktop\knowterra
$env:PYTHONPATH = "backend"
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -t backend/tests -p "test_*.py"
```

要求 `Ran 111+ tests` 且 `OK`，退出码 0。

**新增测试至少覆盖**（每类都要断言：最终 `blocks` 非空、页面可读、标记正确）：

1. 草稿含非文本块（如 `diagram` 出现在不允许的页型）→ 剥离后保留文本块；
2. 草稿引言 < 80 字 → 补齐后通过校验；
3. 题面无具体数值/比较符（如“B 会不会被打印”这种可判定但没量化的偷懒句）→ 改写成含具体结点的版本；
4. 正文超 `PAGE_BODY_LIMITS` → 截断/拆块后仍非空；
5. **全失败路径**：`hook` 页三次尝试全废 → 末态必须是含 `prediction` 的简化页；`formal` 页 → 至少一个 `text` 块；
6. 回归：历史 `child_sibling` 的两份 `accept_step2` 快照仍能通过解析与校验（用 `.data/ab/r12/`、`.data/ab/r13/` 下已有结果做只读断言即可）。

**必须给出“合法样本不误杀”的证据**：上述 5 类坏页构造之外，另跑至少 2 个真实生成页样本（可从 `.data/ab/r13/` 取），断言它们不被新逻辑改动。

---

## 5. 在线验收（成本受控，最多 6 次单节运行）

单节成本约 1.4–1.6 元、耗时 60–200 秒，不要滥跑。

1. 先只跑 `traversal-leaves`（占位页出现过的那个），确认 `placeholder=true` 的页面 `blocks` 非空；
2. 再跑 `child_sibling`、`seq_order` 各 1 次；
3. 若三节均无 `blocks=[]`，再各补 1 次（共 6 次），统计 `placeholder` 计数应为 **0**；
4. 运行前必须提交（`accept_step2.py` 会校验工作树干净与 HEAD），报告里写完整 SHA；
5. 每节结果导出到 `.data/ab/w1/<node>/`，并在报告里贴：`status`、页数、`placeholder` 数、`blocked_reasons` 前三。

---

## 6. 报告格式（只写这三段 + 一个附表）

```
## 改了什么
（文件:行号 + 一句话；新增函数给签名）

## 为什么
（定位到的根因：哪条路径产出了 blocks=[]，用哪份样本复现的）

## 验证
（离线：命令 + "Ran N tests OK"；在线：完整 SHA + 每节 status/placeholder 数/拒绝原因）
```

附表：`降级触发明细`——L1/L2/L3 各触发几次、每次的原因、对应页面 id。

写完停下，等确认再进 W2。若你发现 L3 仍无法保证非空（例如 `summary` 与 `claim` 都为空），**就地报告，不要自行发明内容**。
