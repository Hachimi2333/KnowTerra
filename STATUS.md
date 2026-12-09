# 项目状态（前端交接版）

更新时间：2026-12-09 · 对应 `main` 稳定点 `44d2ee4`（标签 `v0.4.7-content-gate`）；`b318be6` 为文档归档提交

## 这是什么

知洲（KnowTerra）：把课程课件（PDF / PPTX）变成「探索地图 → 认知页微课 → 交互实验 → 练习」的学习工作区。
后端 Python/FastAPI + SQLite，前端 Vite 7 + React 19 + TS(strict) + Tailwind v4 + Shadcn。

## 分支与标签

只保留一条分支 `main`（已合并的分支全部清理），前端以 `main` 为唯一基线。

| 标签 | 指向 | 内容 |
|---|---|---|
| `v0.4.6-acceptance` | `d266e65` | 4.6 验收：脚本骨架降级、页级重试、内容质量闸门 |
| `v0.4.7-content-gate` | `44d2ee4` | W1–W2.6：写页兜底、页字数预算、练习反馈、拆屏不删字、边界收口（130 个 unittest 全过） |

历史文档（任务书、Prompt、前端对接报告）在仓库 `docs/`。

## 已完成（后端）

1. **建图**：PDF/PPTX 解析 → 区域/节点/边 + 来源页；`OverviewAtlas` 数据齐备。
2. **微课新链路**（`KNOWTERRA_SCRIPTED_LESSONS=1` 启用）：脚本 → 逐页生成 → 结构/证据校验 → 页级重试 → 降级（用已核对课件事实拼装，不再出空页）→ 异步质量评分 → 单页重写。
3. **练习**：按节点异步生成，2 组题，逐选项反馈。
4. **导师**：关键词召回课件页 + 引用回答。
5. **实验**：排序/线性/图树/二叉树遍历 4 个内置 lab + `GenericLab` 渲染器。
6. **进度**：探索/掌握/答题记录持久化。
7. **写页兜底（W1）**：草稿非法/漏套外壳/标题缺失 → 保留可读正文重排页面，再不行用课件事实页兜底；三节写页率 0/9 → 9/9，整节 6/6 `ready`、30 页 0 占位。
8. **体验闸门（W2）**：页字数预算（hook 120–150 / formal 400–500 / demo 560–680 / counter 440–540 / close 200–220 / intuition·transfer 400–500）由提示词建议升为阻断规则，越界按预算重写；练习逐题 `feedback` + `review_page` 100% 覆盖、每题 ≥2 种答案取值。
9. **拆屏不删字（W2.5）**：超预算页沿正文块/段落边界拆成相邻两屏，正文长度守恒（<5%），不再截断、不再丢弃。
10. **边界收口（W2.6）**：页数上限（≤6）用尽时保留超预算页并加「本节内容较长，可在本屏内滚动阅读。」，不再 502；>8 步的步骤块按 5/4、8/8 均分并加「（续）」。
11. **规则台账**：`scripts/lesson_rules.json` 89 条规则（BLOCK 45 / advisory 44），每条带注册点与观察点行号，`scripts/verify_rule_sites.py` 校验、`scripts/render_rule_table.py` 与验收时渲染表 sha256 对齐。

## 未完成（别指望）

- **人工校准没跑**：盲评包已生成（`.data/ab/content-quality/blind/`），但 n=3、三个样本是不同知识点，Spearman 在这规模下永远不显著；要证明评分器可用，需扩成「同知识点多版本 × 3 位评委（含 1 位非作者）」。
- **四级层级没做**：课程只有「区域 → 节点」两层，`NodeLevel` / `level_hint` 存在但运行时不使用；章节级、洲级地图页都没有。
- **视觉页/图题页要人工转写**：模型读不了图，只接收我们生成的图片坐标注记；这几页属于已知限制，盲评稿是人工核对后修订的。
- **整节自动生成的稳定性仍是概率性的**：三节实测 77–191 s，脚本/写页阶段仍有偶发降级（child_sibling 一次 3 次脚本尝试），没有缓存复用。
- **练习题型仍偏数值计算**：唯一解、2 种取值类型已强制，但代码阅读/性质判别类题仍靠重写碰运气。

## 本地启动

```powershell
python scripts/setup.py          # 建 .venv、装后端/前端依赖
python scripts/configure_env.py  # 写 .env（模型地址/密钥）
python scripts/start_dev.py      # 后端 8765 + 前端 5173
```

后端单测：`.\.venv\Scripts\python -m unittest discover -s backend/tests -t backend/tests -p "test_*.py"`（130 项；必须是 unittest，`-t` 参数不能省，否则 `backend/tests` 不可导入）。
生产构建：`npm --prefix frontend run build`，产物由 FastAPI 在 `/` 直接托管。

## 前端需要的核心契约

**LessonPage.kind**：`hook | intuition | formal | demo | counter | transfer | close`
**Block.type**：`text | steps | formula | diagram | code | tree-representation | binary-traversal | prediction`
**Lesson**：`pages[]`、`goal`、`practice[][]`、`status: ready|partial|failed`、`review_flags[]`
**LessonPage**：`id`、`kind`、`title`、`introduction`、`blocks[]`、`sources[]`、`degraded`、`placeholder`、`review_flags[]`
**质量**：`GET /nodes/{id}/lesson-quality` → `{source, restate, exemplify, distinguish, predict, transfer, total, weak_pages[], reason}`

## 主要 API

```
GET    /api/status
GET    /api/projects
POST   /api/projects                      # 新建/导入课件
POST   /api/projects/stream               # SSE 建图进度
GET    /api/projects/{pid}/materials/{mid}/pages/{n}
POST   /api/projects/{pid}/nodes/{nid}/lesson-job      # 202 异步
GET    /api/projects/{pid}/nodes/{nid}/lesson-job
GET    /api/projects/{pid}/nodes/{nid}/lesson
GET    /api/projects/{pid}/nodes/{nid}/lesson-quality
POST   /api/projects/{pid}/nodes/{nid}/lesson/pages/{page_id}/regenerate
POST   /api/projects/{pid}/nodes/{nid}/practice-job
GET    /api/projects/{pid}/nodes/{nid}/practice/{set_index}
POST   /api/projects/{pid}/nodes/{nid}/progress
POST   /api/projects/{pid}/sessions/{sid}/messages      # 导师
```

## 假数据

`.data/ab/phase4/` 下有真实产出的 lesson/quality JSON，可直接当 fixture：
`seq_order-phase4.json`（ready 样例）、`seq_order-facts-fallback.json`（partial 降级样例）、`phase45-final-quality/seq_order-quality.json`。

## 注意

- `.env` 不入库；没有 `KNOWTERRA_MODEL_URL` 时生成接口会失败。
- 数据库默认 `.data/knowterra.sqlite3`，删掉即重置。
