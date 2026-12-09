# 知洲：生成稳定性收口任务书（Phase 5 前置，可直接交给 GPT）

## 0. 先纠正一个前提（重要）

我们之前说"整节生成超时，于是退化成逐页生成"——**代码里没有这个运行时 fallback**。真实情况是：

- `backend/knowterra/lesson_generation.py:699-701`：`settings.scripted_lessons` 为真走逐拍，为假走整节单次。**这是配置开关，不是运行时降级。**
- `:740-742`：MaaS 环境下 `stream=True`，写作阶段再 `disable_thinking=True`。
- `:637-650`：逐拍模式本来就是**串行 for 循环**，一拍一次调用，只把上一页 `claim` 的第一句当 `previous_summary` 传给下一页。
- `:875-886`：整节单次路径上**唯一**的超时降级——只有当抛 `ModelError` 且 `status == 504` 且带图时，才去掉图片重试一次。
- `:624-633`：脚本阶段失败 → `unavailable_lesson(...)`，**整节变成一张摘录占位页**。这才是我们看到的"降级"。
- `:717-723`：`degraded_pages`、`partial_lessons`、`status`、`page_count`、`elapsed_ms` 落进 `generation_stats`。
- `backend/knowterra/model.py:141`：`httpx.Timeout(120, connect=12)`——单次调用 120 秒硬上限，MaaS 网关侧 504 的阈值不在我们代码里。
- `backend/knowterra/schema.py:273`：`degraded_pages`；`:320`：`lesson.generation_stats`。
- `backend/knowterra/store.py:389`：`generation_stats` 以 JSON 落 SQLite。
- `scripts/generation_report.py`：从 SQLite 或目录出成功率表。

所以这一轮**不是"加 fallback"，而是三件事**：把已有降级变成显式可追溯、给整节加时间预算、把"逐拍是常态"这件事的一致性护栏补上。

## 1. 目标

让任何一次生成都能回答三个问题：
1. 这次走的是哪条路径（整节 / 逐拍）？
2. 时间花在哪一步（证据 / 脚本 / 每拍 / 练习）？
3. 如果降级了，降在哪一步、为什么、影响了几页？

不改 API 形状、不改前端、不新增依赖、不放宽任何校验。

## 2. 任务

### S0 先给数据（不改代码）

跑 5 个节点（`seq_order`、`child_sibling`、`preorder` + 2 个新节点），逐节记录：

| 节点 | 总耗时 | 证据 | 脚本 | 各拍耗时 | 练习 | status | degraded_pages | blocked_reasons |
|---|---|---|---|---|---|---|---|---|

同时回答：

- 5 节里有几节走到 `unavailable_lesson`？触发它的是哪一行？
- `ModelError.status` 分布（502 / 504 / 其他）各几次？
- 单次调用是否触到 `model.py:141` 的 120 秒？还是网关先 504？
- 逐拍里最慢的一拍是第几拍、什么页型、多少秒？

**这一步只允许加日志和统计，不许改逻辑。** 数据必须来自真实 MaaS 调用，不许用 mock 代替。

### S1 埋点补齐

`GenerationStats` 增加：

```python
mode: Literal["scripted", "whole"] = "scripted"   # 由 settings.scripted_lessons 决定，实际走的路径
fallback_reason: str = ""                          # 空=无；"504_drop_images" / "script_failed" / "budget_exceeded"
timings_ms: dict[str, int] = {}                    # evidence / script / pages[N] / practice
```

规则：

- `mode` 必须反映**实际执行路径**，不是配置值。整节路径下若发生 504 去图重试，`fallback_reason` 写 `504_drop_images`。
- 走 `unavailable_lesson` 时 `fallback_reason` 写 `script_failed` 或 `evidence_failed`，并把根因（异常类型 + 前 200 字）写进 `review_flags`。
- `timings_ms` 每段单独计时，`elapsed_ms` 必须是各段之和 ± 5%（加断言）。
- 所有字段随 `store.py:389` 一起落库，`scripts/generation_report.py` 能读出来。

### S2 时间预算

- 新增配置：`lesson_total_budget_s`（默认 300）、`lesson_beat_budget_s`（默认 60）、`lesson_script_budget_s`（默认 90）。
- 逐拍循环里**每拍开始前检查剩余预算**：剩余不足一拍时，停止生成，把已完成页保留，`status=partial`，`fallback_reason=budget_exceeded`，`review_flags` 写明"第 N 拍起未生成"。
- 脚本阶段超预算 → 同样走 `partial`（用证据事实拼一页摘录），**不要**再整节 `unavailable`。
- `unavailable_lesson` 只保留给"证据阶段就失败"（无可用课件出处）。
- 预算命中必须打 warning 日志，字段可被 report 统计。

### S3 逐拍模式的一致性护栏

逐拍是常态，所以一致性不能靠"整节一次采样"。在 `_generate_scripted_lesson` 拼装完成后、`validate_page_quality` 之前，新增 `validate_lesson_consistency(draft, script, neighbors)`：

1. **术语一致**：从 `script.beats` 的标题与 `script.claim` 抽取专有名词（结点名、结构名），检查各页正文写法一致（同一实体不许这页叫"根结点 A"、那页叫"A 结点"）。差异 → 记 `review_flags`，不阻断。
2. **claim 链**：第 i 页的 `claim` 与第 i 页 `beat` 的意图必须相关（关键词重合 ≥ 1）；全节 `claim` 不许有两页完全相同。
3. **回指检查**：`next_node_id` 指向的节点，其 `title`/`claim` 与本节 `goal` 相似度 > 0.8 → 报错（这是我们已经踩过的坑：探索指引指回本节）。
4. **图引用可解析**：正文出现"上图/如图/图中"时，本页必须有 `diagram` / `tree` / `images`，否则报错。
5. 违规处理：**只重试违规页**（复用现有页级重试），不整节重跑；重试仍失败则把该页标 `degraded=True` 并写 `review_flags`。

### S4 报告

`scripts/generation_report.py` 增加列：

- `mode` 分布（scripted / whole 各几节）
- `P50 / P95 elapsed_ms`
- 每节 `degraded_pages` 占比、`fallback_reason` 计数
- 分阶段耗时均值（evidence / script / page / practice）

并明确"**整节成功率**"定义：`status == ready` 且 `degraded_pages == 0` 且 `fallback_reason == ""`。这个定义要写进 docstring，后面 Phase 5 的评测表直接引用。

### S5 连跑验证

5 节重跑，输出 S0 同格式的表 + 下面四项：

| 指标 | 目标 |
|---|---|
| 整节成功率（按 S4 定义） | ≥ 4/5 |
| 整节占位（unavailable） | 0 |
| P95 elapsed_ms | < 300000 |
| 有 `fallback_reason` 的节 | 全部能在 report 里按原因码查到 |

## 3. 验收

1. S0 的表（改前基线）+ S5 的表（改后），同格式并列。
2. `python -m unittest discover -s backend/tests`：当前 82 通过，改后不许减少；新增至少 4 个测试：
   - 预算耗尽 → `partial` 且页数正确、`fallback_reason=budget_exceeded`
   - 脚本失败 → 不再整节 `unavailable`，而是 `partial` + 摘录页
   - 单拍失败 → 只该页 `degraded`，其余页不变（字节级比对）
   - 一致性违规 → 只重试违规页，`next_node_id` 回指被拦
3. 给一段真实 `generation_stats` JSON（≥ 20 行）证明字段齐全。
4. 明确列出 `elapsed_ms` 与 `timings_ms` 之和的误差。

## 4. 禁止

- 不许用调大 `httpx.Timeout` 或减少重试次数来"让超时消失"——先把 S0 的数据给我，再决定调什么。
- 不许把 `partial` 写成 `ready`；不许在 report 里把 `mode` 统计成配置值。
- 不许删除 `unavailable_lesson` 路径（证据失败时仍需要它）。
- 不许改 `schema.py` 的字段名（只许新增）、不许改 API 响应形状、不许动 `frontend/`。
- 不许把单元测试 mock 当成 S0/S5 的数据来源。

## 5. 输出顺序

```
一、现状代码地图（哪条路径、哪行降级、超时在哪）——用图或表，不要散文
二、S0 基线数据表
三、改动清单：文件:行号 → 改了什么 → 为什么
四、diff
五、S5 表 + 测试结果
六、未决：需要我拍板的配置默认值（预算秒数、P95 目标）
```

先只做 S0，把数据贴出来，等我确认再动 S1–S5。
