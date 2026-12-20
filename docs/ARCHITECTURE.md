# AnyD for GfK v4.15.1 · 架构与二次开发地图

> 依据拆解后的真实源码整理（行号为各文件内行号，随改动会漂移，以函数名为准）。
> 产物形态：**单个离线 HTML**（约 3.1 MB），无服务端、无模型 API；与 AI 通过「共享文件夹 + JSON 队列」联动。

## 1. 总体分层

```mermaid
flowchart TD
  subgraph HTML["anyd_app.html（单文件）"]
    T["template: head / body / layout"] --> CSS["styles/main.css"]
    V["vendor: ECharts + SheetJS"]
    subgraph CORE["core/*  经典 script，共享全局"]
      B[binning] --> E[engine]
      E --> C[classify]
      E --> CH[chart]
      S[sample]
      VER[versioning]
      RT[browser-runtime]
      LU[lineup]
      PP[ppt]
    end
    subgraph APP["app/*  同一 IIFE"]
      A1[01-core: DOM/存储/STATE] --> A2[02-config-chart]
      A2 --> A3[03-table-filter]
      A3 --> A4[04-board-rules]
      A4 --> A5[05-data-export]
      A5 --> A6[06-bridge-actions]
      A6 --> A7[07-report-topic]
      A7 --> A8[08-lineup]
      A8 --> A9[09-workspace-boot]
    end
  end
  CORE --> APP
  A6 <-->|AnyD联动/ 文件队列| AI["AI 智能体 + scripts/html_bridge.*"]
```

加载顺序（即 `tools/build.py` 中列表顺序）：`head → CSS → body(含 gfk-shell) → echarts → xlsx → layout → core×9 → app IIFE`。
`core` 里 `binning/versioning/browser-runtime/lineup/ppt` 是 IIFE 并挂到 `globalThis`（`AnyDBinning / AnyDVersion / AnyDBrowserRuntime / AnyDLineup / AnyDPPT`，同时兼容 `module.exports`，可在 Node 里单测）；`classify.js` 前半是 IIFE 挂 `AnyDFormula`，末尾另有顶层 `classifyRows`；`engine/chart/sample` 是**顶层全局函数**，被 app 层直接调用。

## 2. 模块总览

| 模块 | 行数 | 职责 | 关键符号 |
|---|---:|---|---|
| `core/binning.js` | 33 | 数值分段（左闭右开，最后段含上限） | `AnyDBinning.normalize/intervals/labels/code` |
| `core/engine.js` | 984 | 计算引擎：数据集列存、筛选、分组聚合、同比/环比、型号榜、KPI | `buildDataset` 等；列存含 `raw` 原始类型 |
| `core/classify.js` | 293 | 分类规则引擎（5 字段现算分类、Excel 公式 AST） | `AnyDFormula`、`classifyRows` |
| `core/chart.js` | 480 | 图表选型与 ECharts option 生成 | `resolveChart`、`chartSpec`、`chartSpecCore`、`tokens`、`seriesColors` |
| `core/sample.js` | 105 | 固定种子示例数据（虚构，两市场） | `genSampleRows`、`sampleDataset` |
| `core/versioning.js` | 24 | **软件版本唯一出处** `const APP` + 内容哈希 | `AnyDVersion.{app,stable,sha256,data}` |
| `core/browser-runtime.js` | 208 | 浏览器文件系统项目 + 任务队列 + 写锁 | `FolderFS/Project/Queue/WriterLease/gzip/validate` |
| `core/lineup.js` | 1043 | **对阵纯引擎**（零 DOM）：价位段、矩阵、卡片字段、线框图、PK 表 | `buildMatrix`、`buildPkTable`、`autoPickTopPerCell`、`CARD_FIELDS/PRESETS`、`PRICE_LADDERS` |
| `core/ppt.js` | 1532 | **零依赖原生 PPTX 引擎**（手写 OOXML + ZIP） | `buildReportPptxBytes/Blob`、`buildLineupPptxBytes/Blob`、`planLineupSlides` |
| `app/01-core.js` | 274 | DOM 工具 `h/$/$$`、存储 `ls/idb`、全局 `STATE/DEFAULT`、`normCfg`、口径校验 | `STATE`、`LSP`（localStorage 前缀）、`COMMON/DRILL_DIMS` |
| `app/02-config-chart.js` | 714 | 配置面板、图表类型表、图表渲染与工具栏 | `CHART_TYPES`、`render` |
| `app/03-table-filter.js` | 766 | 数据表/型号榜、筛选面板、数值滑条 | |
| `app/04-board-rules.js` | 624 | 看板页、分类口径规则编辑 | |
| `app/05-data-export.js` | 398 | 导入（多表累积、列映射、检查）、`encodeDataset`、导出带数据的工作台 | `handleFiles`、`buildDataHtml`、`exportWithData`、`operationView`（任务进度） |
| `app/06-bridge-actions.js` | 469 | **联动指令分发表** `ACTIONS` + 队列轮询入口 | `const ACTIONS={…}` |
| `app/07-report-topic.js` | 1143 | PNG 图卡 / 文件夹批量导出 / hitlist 导出 / **报告（HTML·Word）** / 主题·回收站 | `chartCardCanvas`、`exportOut`、`makeReport`、`reportHtml`、`anydWordDoc`、`saveReport`、`indexMd`、`bridgeSyncInfo` |
| `app/08-lineup.js` | 2369 | 对阵页渲染（矩阵图/参数 PK/全屏）、系列合并、卡片详情、PPTX/PNG/Excel 导出、对阵指令 | `ACTIONS.buildLineup/listLineups/exportLineup`；报告嵌入渲染器 |
| `app/09-workspace-boot.js` | 703 | 导入列映射、欢迎页、`webConnect`（工作文件夹/心跳/轮询/备份）、公式编辑器、`init()` | `init`、`webConnect*`、`webTick/webPulse` |

## 3. 专题一：前端工作台二次开发地图

### 3.1 状态与渲染链路
- 全局 `STATE`（`01-core.js`，初值 `DEFAULT`）= 当前分析设置：`measure / show / x / s / chart / filters / pick / labels / overlay / extras / chgBase …`；`normCfg`/`normFilter` 负责校正与兼容旧设置。
- 设置码（`encodeState/decodeState`，base64 JSON）就是 `STATE` 的序列化——AI 联动里的「设置码」与 UI 同源，见 `skill/references/设置码协议.md`。
- 渲染：`render()`（02）→ 引擎出 `res`（含 `cfg/M/A/cmp/prev/ext/bub/bm/extras…`）→ `core/chart.js::chartSpec` 出 ECharts option → 同时更新 KPI、数据表、型号榜（`lastRes/lastTable/lastKpi`）。
- 持久化：已连接工作文件夹时写 `AnyD数据/html-project.json`（压缩+哈希+备份，`browser-runtime.js` 的 `Project`）；未连接为示例模式，设置只在内存。UI 偏好（主题等，`UI_KEYS`）走 localStorage。

### 3.2 新增一种图表
1. `app/02-config-chart.js` 的 `CHART_TYPES` 增加条目（名称、说明、可用条件）。
2. `core/chart.js::resolveChart` 加**降级规则**（条件不满足时回退到 `fallback()`，现有写法见 `pie/treemap/heatmap/mekko/bubble/...`）。需要额外计算的图（waterfall/slope/dumbbell/pareto/boxplot/ladder 等）数据来自 `res.ext[type]`，在引擎侧补算并带 `ok` 标志；不需分组即可画的图加入 `NOX_TYPES`。
3. `chartSpecCore` 中实现 option 生成；颜色用 `tokens()`/`seriesColors()`，不要写死色值（深浅主题自动适配）。
4. 报告/PPT 使用图表快照（图片），新图自动随 `snapView` 进入；若要在 SKILL.md 的「按问题选图」里被 AI 选用，同步改 `skill/SKILL.md` 第 4 节。

### 3.3 UI 样式
- 设计令牌在 `styles/main.css` 顶部 `:root`：`--page/--surface/--ink/--accent/--s1…--s8`（系列色）、`--seq-*/--div-*`（连续/发散色）、`--r/--r-sm`（圆角）；深色主题有 **两份** 重复定义（`prefers-color-scheme` 与 `[data-theme=dark]`），改色要同步两处。
- 分区注释：顶栏 → 分析页骨架 → 口径条 → KPI → 图表卡 → 数据表/型号榜 → 筛选面板 → 看板页 → 浮层 → v5 说明/详情/型号卡（最长段）→ V35 顶栏菜单 → V36 引导/工具栏/看板卡片。
- DOM 一律用 `h(tag, attrs, ...kids)` 创建（`01-core.js`），无框架；`[hidden]` 全局 `display:none!important`。

### 3.4 对阵 / 参数 PK
- **纯逻辑在 `core/lineup.js`**（可单测）：`buildMatrix(items, allScopeRows, opt)` 产出 2D 价格矩阵；`buildPkTable(matrix, opt)` 产出 PK 行；`autoPickTopPerCell` 自动初选；`CARD_FIELDS/CARD_PRESETS/DEFAULT_CARD_PREFS/normCardPrefs/buildCardLines` 决定卡片显示字段；`buildWireframeSpec/computeWireframeBox` 画冰箱线框；价位段 `PRICE_LADDERS`（标准 11 档、入门加密 10 档、沿用口径）。
- **渲染在 `app/08-lineup.js`**：视图 1 二维对阵图、视图 2 参数 PK（可拖列、吸顶表头、下方多机月度走势）、全屏演示、系列合并/拆分/改名、卡片详情弹窗；以及 `buildLineup/listLineups/exportLineup` 联动指令。
- 改动约定：数据与版式规则放 `core/lineup.js`；**同一份矩阵要同时被网页、PNG、Excel、PPTX 消费**（所见即所得），所以新增字段先进 `buildCardLines`/`CARD_FIELDS`，再让 08 渲染与 `ppt.js::buildLineupSlideRenderers` 各自展示。

## 4. 专题二：报告与多格式导出扩展地图

### 4.1 导出出口一览（`app/05` + `app/07`）
| 产物 | 入口 | 说明 |
|---|---|---|
| 单图 PNG 图卡 | `chartCardCanvas`（标题+期间市场+图+口径+来源）、`imageExportPrefs/openImageExportPrefs` | 图卡要素可在设置里勾选 |
| 单表 Excel | `exportOut('xlsx'…)`（SheetJS） | |
| 文件夹/整页主题 | `exportFolderAll` → `AnyD导出/<文件夹>/图片+表格`，`zipBlob`、`zipDeflated` | |
| hitlist 原表 | `exportHitlist(format)`、`hitlistBlob/hitlistCsvBlob` | 4.0 起 |
| 带数据的工作台 | `exportWithData`、`buildDataHtml`、`encodeDataset` | 依赖 `window.__GFK_SHELL`（`<script id=gfk-shell>`），**不要删除该脚本或改变其位置** |
| **分析报告** | `makeReport(o)` 生成 `rp` → `reportHtml(rp)`（交互 HTML）/ `anydWordDoc`（Word `.doc`，HTML 转 `application/msword`）/ `buildReportPptxBytes(rp)`（PPTX）| `saveReport(rp, formats)` 写 `AnyD导出/<文件夹>/报告/` |
| 对阵导出 | `08-lineup.js` 内 PPTX/PNG/Excel/剪贴板 | PPTX 走 `buildLineupPptxBytes` |

统一安全导出（4.12.0）：`exportOut/exportOutInner`——原生「另存为」、批量选目录、`uniqueNameInDir` 全局防覆盖自动编号、`stampExportName` 时间戳；新增导出格式应复用它，不要直接 `download()`。

### 4.2 报告数据结构 `rp`
`makeReport`（`07-report-topic.js`）产出 `rp`，已核实的字段：`title / period / market / summary / points / sections[] / provenance / sourceType / sourceToken / html`（`live` 模式不生成 `html`）；每个 `section` 含 `chapter, title, why, name, img, hot, live, itemId, cardView, tableMain, cfg, mkt, facts, isTime…`。PPTX 额外读取 `rp.kpis`、`rp.lineup/pk` 等字段（见 `ppt.js::buildSlides`，未在此逐项展开）。
HTML、Word、PPTX 三种格式**共用同一个 `rp`**；要新增报告内容块，先在 `makeReport`/`fullSections`/`folderSections` 里把数据放进 `rp`，再分别在 `reportHtml`、`anydWordDoc`、`ppt.js::buildSlides` 中消费。`reportToken(rp)` 是 AI 第二步 `buildReport` 的 `sourceToken` 校验来源，改动 `rp` 的关键字段会影响它。

### 4.3 PPTX 引擎（`core/ppt.js`，1532 行，零依赖）
- 分层：`xmlEsc/fontXml/fillXml/lineXml/paragraphXml` → 形状 `rectShape/picShape/tableShape` → **`makeSlideBuilder(mediaList)`**（`addRect/addTable/addImage/addGroup/render`，自动分配 id 与 rels）→ 版式函数 → `packagePptxSlides` → `buildZipBytes`（自带 CRC32 + ZIP，无压缩库）。
- 画布 13.333×7.5in，单位 EMU（`IN=914400`，`inEmu(in)`），16:9。视觉令牌 `PALETTE`（`gradDark 004C93 → gradMid 3D8AD0`、`titleBlue 015AAA`、`softBlue E9F1FB` …），字体 `Microsoft YaHei`。
- 通用页面外框：`addChrome(sb,{title,subtitle,footerLeft,footerRight})`（顶部渐变标题条 + 页脚「AnyD v版本 · 页码」）；`addKpiRow` KPI 卡行。
- 报告页型（`buildSlides`）：封面/总览（`CoverBanner`+KPI）→ 目录大纲（`buildSectionOutline`）→ 各节图表页（图片+`buildInsightParagraphs` 解读）→ 型号表页（`modelRowsFromSection/calcTableColWidths`）。
- 对阵页型：`planLineupSlides`（分页规划）→ `buildLineupSlideRenderers`（矩阵页，含 `drawWireframePpt` 线框、`computeWeightedColWidths`）→ `buildPkSlideRenderers`（PK 表，每页 12 行自动分页）。页码在渲染阶段以 `(pageNo,totalPages)=>` 回调注入。
- **新增一种页型**：写一个 `(pageNo,totalPages)=>{const sb=makeSlideBuilder(mediaList); addChrome(sb,…); sb.addRect/addTable/addImage…; return sb.render();}` 渲染器，并加入 `buildSlides` 的 `rawSlides`（报告）或 lineup 渲染器数组；文字溢出用 `truncateText/truncateVisual/fitSingleLineSize` 控制。
- **换视觉模板**：集中改 `PALETTE`、`addChrome`、`CoverBanner`；`THEME_XML/SLIDE_MASTER_XML/SLIDE_LAYOUT_XML` 是 OOXML 母版常量。海尔品牌色表 `BRAND_COLORS/brandHex` 用于对阵卡片。
- 校验方法：生成后用 PowerPoint/Keynote 打开；OOXML 结构错误通常表现为「文件需要修复」，先检查 `[Content_Types]`、rels 与 id 重复。

### 4.4 HTML / Word 报告
- `reportHtml(rp)` 内联完整样式与图表悬停脚本（`bakeHot/hotSvg`：把图表热区烘焙成 SVG，导出 HTML 后悬停仍可看数）与 `reportNavigation`（侧栏目录，函数以 `.toString()` 注入导出 HTML）。
- Word 版是 `anydWordDoc(document)` 对 HTML 的转换（去掉折线、数字按行排等，见注释 3.6.3），本质是 MIME `application/msword` 的 HTML；新增模块要考虑 Word 不支持的 CSS。

## 5. 专题三：AI 联动队列与 Skill 扩展点

```mermaid
sequenceDiagram
  participant AI as AI(技能)
  participant FS as 工作文件夹/AnyD联动
  participant W as 工作台(浏览器)
  W->>FS: anyd_heartbeat.json（runtime:html, protocolMajor:4）
  AI->>FS: html-commands/<id>.json
  W->>FS: 处理后指令移到 html-commands/done/；任务记录写 html-tasks/；结果写 results/、anyd_status.json
  AI->>FS: 读 status / results/<sha>.brief.json
```
- 指令分发：`app/06-bridge-actions.js` 的 `const ACTIONS={…}`；`08-lineup.js` 与 `09-workspace-boot.js` 以 `ACTIONS.xxx=` 追加（`buildLineup/listLineups/exportLineup`、`previewClassification/applyClassification/explainClassification`）。**新增指令 = 在 ACTIONS 加一项 + 校验参数 + 在 `skill/references/设置码协议.md`「联动指令清单」登记 + 在 `SKILL.md` 第 3 节指令表按需列出**。
- 队列：`core/browser-runtime.js`（`Queue`、`WriterLease` 单写者租约、有效期按文件写入时间 30 分钟、坏 JSON 留记录、占用重试）；`09` 的 `webConnect/webTick/webPulse` 负责心跳与轮询。协议主版本变化（`protocolMajor`）需同步改 `SKILL.md` 第 1 节与 `HTML联动协议.md`。
- AI 侧工具：`skill/scripts/html_bridge.py|.mjs`（`submit/wait/status/check`）；`get_app.py` 复制工作台到工作目录并命名 `AnyD工作台_v<版本>.html`。
- 索引输出：`indexMd()/bridgeSyncInfo()`（07）写 `AnyD索引.md` 与 `anyd_info.json`，AI 据此得知市场、期间、字段范围、`dataSig`。
- 版本联动点（`bump` 自动处理）：`VERSION`、`core/versioning.js` 的 `APP`、`get_app.py` 的 `NAME`、`SKILL.md` 4 处。如协议有变，还需手改 `references/*.md` 标题里的版本说明。

## 6. 已知约束与注意事项
- `core/engine.js`、`chart.js`、`sample.js` 为非 IIFE 全局代码，且文件首行 `'use strict'` 是**脚本级**严格模式；拼装时它们各自是独立 `<script>`，不要合并成一个文件。
- `vendor/xlsx.full.min.js` 在 HTML 中是 `<script>` 紧贴内容（无换行），`echarts.min.js` 是换行起头——`build.py` 已按此还原，改动构建逻辑需保持字节等价（用 `verify --strict-baseline` 回归）。
- `07-report-topic.js` 的报告 HTML 模板里含字符串 `<script>`/`</style>`，是在 JS 模板字符串里，不影响拼装；但**不要**在 `core`/`app` 源码里写出独立成行的 `</script>`（会截断内联脚本）。
- 工作台依赖 File System Access API（`showDirectoryPicker`），需 Edge/Chrome；Safari/Firefox 只能示例模式。
- 本机无 `node`：`verify` 的 `node --check` 语法检查自动跳过；建议用浏览器 `serve` 模式运行控制台报错作为首道检查。
- **这是依据源码阅读与结构抽取的地图，未做浏览器端运行回归**——改动前后请在 `serve` 模式手动走一遍：导入示例 → 出图 → 看板 → 生成报告 → 导出 HTML/Word/PPTX → 对阵页。

## 7. v5.3.1 样式规范与避坑要点
1. **令牌优先与双主题同步**：沿用 `v5.3.1` `#0150ff` 精密仪控风格与 `src/styles/00-tokens.css` 语义令牌（图表色走 `tokens()`/`seriesColors()`，避免硬编码色值）；改动深色变量须同步 `prefers-color-scheme:dark` 与 `[data-theme="dark"]` 两处。
2. **对阵卡片版式强锁定**：任何视觉或交互改版严禁改动 `src/styles/05-lineup.css` 与 `src/app/08c-lineup-render.js` 中的 `.lu-card` 卡片格式，确保网页与 PNG/Excel/PPTX 导出一致。
3. **构建校验与图表作用域避坑**：`src/styles/*.css` 禁用 `transition: all` 与 `body:has(`（`tools/build.py verify` 直接报错）；新增大盘/新品 ECharts 图表勿跨函数引用局部 `ttBase`/`ttRow` 等 tooltip 辅助项（须就地定义或抽共用），散点/气泡图建议加 `labelLayout: { moveOverlap: 'shiftY' }` 防标签重叠，验证时确保 `PATH` 包含 `node` 以执行 `node --check`。
