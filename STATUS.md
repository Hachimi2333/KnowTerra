# 项目状态（前端交接版）

更新时间：2026-12-08 · 对应后端 4.5 稳定点 `2107b4e`

## 这是什么

知洲（KnowTerra）：把课程课件（PDF / PPTX）变成「探索地图 → 认知页微课 → 交互实验 → 练习」的学习工作区。
后端 Python/FastAPI + SQLite，前端 Vite 7 + React 19 + TS(strict) + Tailwind v4 + Shadcn。

## 分支说明

| 分支 | 内容 | 能否作为前端基线 |
|---|---|---|
| `feat/frontend-base` | 后端 4.5 完成态（74 个 unittest 全过，生成链路已验证） | ✅ 用这个 |
| `wip/phase4.6` | 4.6 半成品：质量评分 rubric、降级页可读性 | ❌ 7 个测试未同步，勿作基线 |

## 已完成（后端）

1. **建图**：PDF/PPTX 解析 → 区域/节点/边 + 来源页；`OverviewAtlas` 数据齐备。
2. **微课新链路**（`KNOWTERRA_SCRIPTED_LESSONS=1` 启用）：脚本 → 逐页生成 → 结构/证据校验 → 页级重试 → 降级（用已核对课件事实拼装，不再出空页）→ 异步质量评分 → 单页重写。
3. **练习**：按节点异步生成，2 组题，逐选项反馈。
4. **导师**：关键词召回课件页 + 引用回答。
5. **实验**：排序/线性/图树/二叉树遍历 4 个内置 lab + `GenericLab` 渲染器。
6. **进度**：探索/掌握/答题记录持久化。

## 未完成（4.6 及之后，别指望）

- 评分器**未做人工校准**：同一课件不同版本得分 15/17，`weak_pages` 完全相同，区分度不可信。
- 缺 `first_pass_rate`、p95 耗时等可靠性指标（现在只报最终成功率，且 n=1）。
- 降级页可读性改了一半（`wip/phase4.6`，7 个测试失败）。
- 内容下限未落地：形式页三要素仍偏短（20–58 字）、close 结论 45 字、练习**只有 3 个选项且全是数值计算题**。

## 本地启动

```powershell
python scripts/setup.py          # 建 .venv、装后端/前端依赖
python scripts/configure_env.py  # 写 .env（模型地址/密钥）
python scripts/start_dev.py      # 后端 8765 + 前端 5173
```

后端单测：`.\.venv\Scripts\python -m unittest discover -s backend/tests`（注意是 unittest，不是 pytest）。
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
