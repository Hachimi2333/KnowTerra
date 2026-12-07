# KnowTerra 知洲

把课件整理成一张可缩放的知识白板。放大分区看带摘要和连线的卡片，在学习面板读讲解、操作实验、提交测验，或让 AI 导师结合卡片和来源回答问题。前端通用控件来自 shadcn/ui，组件配置位于 `frontend/components.json`。

## 本地启动

需要 Python 3.11 或更高版本和 Node.js 22.12 或更高版本。在仓库根目录运行初始化脚本创建 `.venv` 并安装前后端依赖：

```powershell
python scripts/setup.py
```

也可以手动安装依赖：

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
npm --prefix frontend ci
```

运行开发启动脚本同时开启前后端开发服务器，浏览器打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。

```powershell
python scripts/start_dev.py
```

也可以分别在两个终端启动后端和前端：

```powershell
.\.venv\Scripts\python -m uvicorn knowterra.main:app --app-dir backend --host 127.0.0.1 --port 8765 --reload --reload-dir backend
```

```powershell
npm --prefix frontend run dev
```

也可以先运行 `npm --prefix frontend run build`，再启动或重启后端，从 [http://127.0.0.1:8765](http://127.0.0.1:8765) 打开构建后的应用。

## 配置模型

无需模型即可打开内置的《数据结构》示例，体验地图、交互步骤和测验。生成新地图和实时问答需要配置模型。可以运行可视化 TUI 配置工具填写 `.env`，也可以把仓库根目录中的 `.env.example` **复制**为 `.env` 手动编辑，完成后重启后端。

```powershell
python scripts/configure_env.py
```

| 配置 | 用途 |
| --- | --- |
| `KNOWTERRA_MODEL_URL` | OpenAI 兼容的基础地址（例如 `http://127.0.0.1:11434/v1`）或完整的 `/chat/completions` 地址。样例已填写华为云 MaaS 的接口地址。 |
| `KNOWTERRA_MODEL_NAME` | 服务中已启用的对话模型名。 |
| `KNOWTERRA_API_KEY` | 模型密钥。本地服务无需鉴权时可留空。 |
| `KNOWTERRA_DB_PATH` | 可选，默认为 `.data/knowterra.sqlite3`。 |

使用远程模型时，生成和问答会把相关课件文字发送给所配置的服务。模型密钥由后端读取。默认 SQLite 文件保存已生成的地图、课件文字和学习状态。

## 演示与验收

1. 在《数据结构》示例中放大「树与二叉树」区域，打开「中序遍历」卡片。在「动手实验」切换遍历顺序并拖动进度条，再对照「讲解」和「测验」。也可以从「卡片目录」搜索「广度优先搜索」「归并排序」或「栈」体验其他实验。
2. 配置模型后，分别上传带可选中文字的 PDF 和含文本框的 PPTX。打开生成的节点，核对卡片和导师回答的来源页码或幻灯片编号。
3. 重启应用，确认已生成的知识世界、测验结果和探索进度仍可读取。

课件只解析文字。单个文件最大 12 MB，最多 120 页或张，文字上限 10 万字符。纯扫描课件会得到明确提示。大课件生成地图时按页截取供模型分析的文字，读取来源时仍可查看已提取的完整内容。

内置课程包含 16 张卡片和可直接操作的实验。新导入课件的卡片由模型按原文生成讲解，也可生成可点选的流程或对照图。

```powershell
.\.venv\Scripts\python -m unittest discover -s backend/tests
npm --prefix frontend run build
```

测试使用真实 PDF 和 PPTX 文件与本地模拟模型端点，覆盖协议调用、来源定位、测验校验和重启后的进度恢复。可用的真实模型另按上面的演示流程验证。

## MaaS 微课回归评测

将手工核对过的课件、必讲点和评审说明作为独立用例。现有两例分别测稳定归并和原图中的单侧孩子方向。评分清单在本地使用，传给 MaaS 的内容只有题材说明和课件资料。

```powershell
python scripts/evaluate_maas.py run --case stable-merge
python scripts/evaluate_maas.py run --repeats 3
python scripts/evaluate_maas.py verify <报告路径>
```

每次调用生成报告和配套的 *.review.json*。默认保存在 *.data/maas-eval/*，不改工程或学习进度。自动检查包括必讲点线索、对应出处、原图、可点击预测和错题回看。文字匹配只用来查漏，答案、类比和解释是否正确仍由评审对照标准判断。

评审阅读报告的微课内容后，在同目录的复核表填写四个判断。分别核对事实与覆盖、原课件与补充材料的区别、题干是否泄露答案、学生能否按现有讲解完成迁移。默认每个用例三次都通过自动检查与人工复核，*verify* 才通过。运行绑定用例、模型、识图配置和提示词版本。更换配置后重新跑。两份合成课件是回归起点，结论只适用于受测用例。可用 *--cases* 指向另存的留出用例清单，图片与清单放在同一目录。

留出用例可以复用现有案例的 *id*、*title*、*summary*、*facts* 和 *review_notes* 格式，用 *source_file* 指向 PDF 或 PPTX，用 *source_pages* 列出要考查的原页。评测复用应用的课件提取和微课生成。要验收原图时，在 *required_images* 中填对应页码。当前原图生成使用应用的 PDF 渲染流程；对 PPTX 的图像覆盖，仍需单独验收上传链路。
