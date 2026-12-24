# AnyD 多维数据分析工作台 · GfK（v5.6.0）

**AnyD for GfK** 是一套面向家电 GfK 零售监测数据的**零安装、纯离线、全链路多维数据分析工作台**（支持浏览器单文件 HTML 版与 Windows / macOS Electron 桌面端，并可与智小能 AI 技能及 `agent-browser` 双向联动）。

> 维护人：**陈贇豪**（工号：`20022510`） · 当前版本：**v5.6.0** · 架构详解见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## 一、完整更新日志（Changelog）

### v5.6.0（最新）— 结合对阵的新品规划地图、按品牌/集团三源选品与交互导出全量修复

#### 1. 双层规划地图 + 一键导入已有对阵（`.lu-card` 零改动）
- **集团 / 品牌双轴自由泳道**（[src/core/plan.js](src/core/plan.js)、[src/app/12-plan.js](src/app/12-plan.js)、[src/styles/08-plan.css](src/styles/08-plan.css)）：
  - 支持 `entityAxis: 'group' | 'brand'` 自由切换，自定义我方与任意数量对手品牌/集团（移除 3 个硬上限），泳道头静息清晰显示品牌名、悬停显露 `‹ + › ×` 快捷排序/加品/删列，支持拖拽列分隔条调宽与超窄列（`.is-narrow`）紧凑适配。
  - 顶栏新增 **`↙ 导入对阵 ▾`**：直接将「对阵 (`lineup`)」已有品牌/集团阵容导入为规划底图（兼容真实 `AnyDLineup` 的 `lo/hi` 价位段、3D `group × segg` 复合列、虚拟卡 `badge` 与 `image`），支持「↻ 同步对阵更新」；`reconcileAutoGapCallouts` 自动避让 `+` 按钮并在补齐产品或切口径后清理过期空档提示。

#### 2. 按品牌 / 集团毫秒级三源选品器
- 点击泳道头或价位格 `+` 弹出带防抖的三源选品面板，默认按「当前市场 × 品类 × 目标品牌/集团 × 价位段」预筛，支持 **GfK 在售 / EPREL 未上盘 / 新品立项草案** 切换与批量勾选（确认才落位，零幽灵卡）。
- 新增基于 `WeakMap` 按口径缓存的轻量化型号索引 `buildPlanModelIndex`（消除 28.6 万行每键全表扫描卡顿），并准确基于 `NPD_CACHE.diff.records` 与 `modelSet` 排除已在 GfK 上市的型号。

#### 3. 三页数据闭环打通与「新品 (`npd`)」修复
- 统一 `NPD.concepts` 扁平字段（`vol/eec/noise/notes/seg/targetAsp`）与 `AnyDPlan` 读取（兼容旧 `c.target.*`），打通新品立项草案「加入规划地图」直达入口；修复 `future_lane` 检查器同步按钮与 `buildHydratedDeckForExport` 对 `byBand` 补图。
- 修复 [src/app/08c-lineup-render.js](src/app/08c-lineup-render.js) `loadLineups()` 持久化保留 `it.virtual` 与 `it.image`（[src/styles/05-lineup.css](src/styles/05-lineup.css) 0 行改动）。
- 修复 [src/app/11-npd.js](src/app/11-npd.js) `<textarea>` 备注永远显示为空（补齐 `oninput`）与推对阵硬编码 `segg: 'BM'`；补齐新品池与定义器完整品牌筛选（移除 120 品牌截断）。

#### 4. 拖拽 / 缩放 / 多品牌排版 / 导出全量修复
- 禁止全量 `<img>` 原生拖拽，补齐 `preventDefault`、过阈值懒捕获 `setPointerCapture`、`pointercancel` 清理与拖后屏蔽 `click`；支持 6–8px 边框热区缩放，修复左/上边越界反向撑大、箭头缩放 SVG/`<marker>` 实时更新与撤销还原、删框即时清 DOM（零僵尸框）、`⌘+滚轮` 阻止整页双缩放、`openPlanPop` 适配全局缩放与边界钳制。
- 修复顶栏三段布局居中与防重叠（1440/1280/1024px）；优化 6 品牌（8 列）份额表动态列宽、防串格与数字完整显示；修复份额表双击按 `Esc`/失焦/非法输入丢失 `%` 与 `▲/▼` 标签。
- 修复 [src/core/ppt.js](src/core/ppt.js) 泳道价位虚线未扣 22px 子表头偏移、支持 `widthRatio` 列宽比例与 `future_lane.byBand` 实拍图嵌入；补全 `exportPlanSlidePng` 绘制全部 8 栏（仍严格排除 `data-no-export="true"` 口径胶囊）。

---

### v5.5.0 — 全新 16:9「规划」工作台、量/额双口径胶囊、对阵视口最大化与 EPREL 防卡死熔断

#### 1. 全新 16:9「规划」（`plan`）汇报工作台
- **Apple Keynote 极简交互与双标准母版**（[src/core/plan.js](src/core/plan.js)、[src/app/12-plan.js](src/app/12-plan.js)、[src/styles/08-plan.css](src/styles/08-plan.css)）：
  - 单行 `44px` 毛玻璃顶栏 + 左侧可收起缩略图栏 + 默认收起的右侧「格式」检查器 + 悬浮上下文快捷条（零 `window.prompt()`）。
  - 内置 `目标和规划`（8 栏全链路对齐）与 `盈利能力分析`（18 列公式联动 P&L，支持 Excel 粘贴与 GfK 骨架带出）双标准母版，并支持自由拖拉建框、8 手柄缩放、网格磁吸、原地双击直编、产品卡实时检索替换（GfK + 新品草案）及 `2× PNG` / 原生可编辑 16:9 `.pptx` 导出（[src/core/ppt.js](src/core/ppt.js)）。

#### 2. 可调份额、量/额双口径胶囊与全栏价位段严格对齐
- **统一口径中枢**：支持切换市场、品类、基准年份、统计周期（`YTD` / `Full` / `MAT`）、自定义价位段切分点与 1–3 个对标对手品牌；`年累份额`、`对手`、`Haier 现状`、`对标结论`、`27 年阵容` 5 栏共用 `22px` 副表头实现横向价位线像素级齐平，`用户` 栏按 `bandSpan` 比例对齐。
- **量份额（`units`） / 额份额（`eur`）一键切换 + 口径由来悬浮胶囊**：
  - 份额栏底部新增紧凑磨砂悬浮胶囊（`data-no-export="true"`），集成 `[量 | 额]` 分段开关与可点击 `GfK·YTD ...` 来源标签（支持展开详情气泡查看精确起止年月同比窗、价位切分、基数汇总与手动微调状态），并同步至口径弹层、悬浮快捷条与右侧检查器；支持双击份额单元格原地微调与 `↻ 恢复 GfK`。
  - 导出 `.pptx` / `2× PNG` 时**自动排除**悬浮胶囊与口径标签，仅在份额栏蓝底列头体现 `·量 / ·额` 与分档基数（`K` / `€M`）。
- **修复**：清理 `对标结论` 与 `27 年阵容` 非智小能态下原生 `wrap.append(..., null)` 渲染出字面量 `null` 的问题。

#### 3. 智小能全链路规划联动
- **官方桥接与离线双模**（[src/app/06-bridge-actions.js](src/app/06-bridge-actions.js)、[src/app/09-workspace-boot.js](src/app/09-workspace-boot.js)、[skill/SKILL.md](skill/SKILL.md)）：
  - 新增 `getPlanContext` 与 `applyPlanInsights` 官方桥接动作，支持全链路（`用户 → 对标结论 → 27年目标 → 27年阵容 → 问题和需求`）与单栏指令派发（工作空间直写 `AnyD联动/plan-request.json` + 自动复制提示词）。
  - 离线模式内置 **本地 GfK + EPREL 自动初判**（`generateLocalPlanDraft`）与 **JSON 粘贴回填弹窗**。

#### 4. 对阵视口最大化与 EPREL 5 分钟防卡死熔断
- **对阵页下边界与屏幕最大化贴合**（[src/styles/05-lineup.css](src/styles/05-lineup.css)、[src/app/08c-lineup-render.js](src/app/08c-lineup-render.js)）：消除多余外层滚动与底部留白，**严格保持 `.lu-card` 卡片格式零改动**。
- **EPREL 全流程防卡死 + 5 分钟看门狗自动退出**（[src/core/npd.js](src/core/npd.js)、[src/app/11-npd.js](src/app/11-npd.js)、[src/app/05-data-export.js](src/app/05-data-export.js)）：全链路异步分片与 `AbortSignal` 支持，单次导入超过 5 分钟自动触发看门狗熔断退出后续步骤并释放界面。

---

### v5.4.0 — EPREL 极速导入、展示遮挡清零与三大交互体验跃升

#### 1. EPREL 官方数据导入全链路深度提速
- **SIMD `indexOf` 列跳跃 + 两阶段懒物化索引**（[src/core/npd.js](src/core/npd.js)）：
  - 预筛阶段（`indexEprelCsv` / `indexEprelCsvAsync`）只扫描官方 196 列中的前 7 个必要列（仅至第 10 列，跳过 **94.4%** 字节），以 `TypedArray` 存储行偏移与年份/标志位掩码（`yearMasks`）；预筛弹窗切换品牌、酒柜或年份改为 **`O(年份数)`** 瞬时计数。
  - 确认导入后才按勾选集合物化字段（`materializeEprelCsvAsync`），主字段仅扫至第 31 列（跳过 **84%** 字节）；遇到跨行引号自动回退 RFC 4180 续接；跳过前导 BOM 并移除 `45 MB` CSV 整串 `trim()` 拷贝。
- **EPREL `.xlsx` 接入流式原生 OOXML Worker + 列式直读**（[src/app/05-data-export.js](src/app/05-data-export.js)、[src/core/npd.js](src/core/npd.js)）：
  - `parseTableFileAsync` 对 `eprel-xlsx` 启用 `xlsx-fast`（`firstSheetOnly: true`），仅流式解压首表并通过 `Transferable ArrayBuffer` 零拷贝回传；新增 `indexEprelColSheet` / `materializeEprelColSheet` 绕过 `sheet_to_json` 对象膨胀；对 JSON / SheetJS 降级对象数组预解析键名映射，消除逐行 `Object.entries`。
- **缓存、零正则清洗与单遍聚合**：
  - `buildGroupMapper` 预编译短词正则并加入单槽热点 + `Map` 缓存；`normModelKey` / `parseDateTriple` / `normEec` / `normFb` / `boolVal` 改用字符码快路径，预编译 `inferSegment` 全部正则。
  - `mergeEprelRecords` 支持替换空库且无忽略名单的零拷贝快路径；`buildGfkModelIndex` 与 `buildOpportunityMatrix` 增加 `WeakMap` 缓存；修复 `importEprelFiles` 在提交 `prevStatuses` 前重复写盘的问题；`renderGroupEecChart` 与 `renderNpdPulseChart` 改为单遍 $O(N)$ 聚合。

**EPREL 实测基准**（本机真实 **45.30 MB / 57,548 行 × 196 列** 官方 CSV 与 [desktop/test/perf-load.test.mjs](desktop/test/perf-load.test.mjs)）：

| 环节 | 优化前 | 优化后 | 提升 |
| :--- | :---: | :---: | :--- |
| 打开预筛弹窗前解析（CSV） | `677.4 ms` | **`46.3 ms`**（仅索引） | **14.6× 提速** |
| 预筛弹窗勾选计数 | 全量遍历 | **`0.097 ms`** | 毫秒级瞬时响应 |
| 合并入库（替换空库快路径） | `402.0 ms` | **`0.16 ms`** | **~2,500× 提速** |
| 默认勾选（5,689 款）对撞 + 聚类 + 预警 | `790.9 ms` | **`26.8 ms`** | **29.5× 提速** |
| **默认 CSV 导入全链路合计** | **`1,874.5 ms`** | **`~85.9 ms`** | **~22× 提速** |
| 全量 57,548 行 CSV 解析 | `677.4 ms` | **`132.2 ms`** | **5.1× 提速** |
| 5k×196 列对象数组（JSON / SheetJS 回落） | `~871 ms` | **`22.2 ms`** | **~39× 提速** |
| 10k×40 列 `.xlsx`（14.4 MB）至预筛 | `312.6 ms`（未计归一化） | **`177.2 ms`** | 跳过对象膨胀 |
| GfK 索引 / 机会矩阵二次命中 | `~28 ms / ~30 ms` | **`0.009 ms / 0.022 ms`** | **>1,200× 提速** |

#### 2. 新品页全部展示遮挡与 1280px 顶栏修复
- **帕累托前沿图**：图例改为 `type: 'plain'` 自然排版 + `containLabel: true` + `top: 74`，彻底解决 `kWh / dB` 纵轴名与图例重叠及 `Electrolux` 被分页按钮截断。
- **EPREL 备案脉冲趋势图**：`grid.top: 64`、纵轴预留顶部 18% 空间、缩小波峰标注至 `32`，解决「款数」和波峰标点遮挡图例。
- **前置周期图**：`grid.top: 38` + `containLabel: true` + 顶部 20% 余量，解决「月」字被画布边缘裁切。
- **集团 × 能效堆叠柱状图**：横轴 `interval: 0` 并在超过 7 个集团时微倾 `24°`，全部 9 大集团完整展示不漏标。
- **机会白点矩阵 & 5 维雷达图**：`.npd-mcell` 改为垂直 flex 堆叠，`.npd-mcell-ep`（`⚡N`）移入文档流排在 `我X%` 下方（51 格 **`overlapCount: 0`**）；优化 `.npd-def-grid` 列宽比，1440px 与 1280px 下全部价位带列 **0px 横向溢出**；雷达图居中留足 `axisNameGap: 10`。
- **顶栏 1280px 窄屏修复**：收紧 `≤1360px` 间距并在 `≤1290px` 隐藏副标题，确保 `v5.4.0` 版本徽章完整显示不截断。

#### 3. 三大交互体验跃升（对阵卡片 `.lu-card` 零改动）
- **全局型号全息侧抽屉 + 升级版 `⌘/Ctrl+K` 全库瞬搜**（[src/app/05-data-export.js](src/app/05-data-export.js)、[src/styles/01-shell.css](src/styles/01-shell.css)）：
  - 新增 `openModelDrawer` / `closeModelDrawer`（已挂至 `window.AnyD`）：一屏联动展示 **实物图 + 4 格核心 KPI + GfK 月度销量/均价双轴 ECharts 与国家份额 + EU EPREL 官方规格档案 + 同平台衍生型号一键切换**，底部直达「加入对阵 / 虚拟卡入对阵 / 设为立项对标 / 分析页查看 / 复制型号」，支持 `Esc` 与遮罩关闭。
  - 接入点覆盖：新品预警卡「全息」按钮、新品池型号名、分析页型号卡「全息 ↗」按钮、型号榜双击行。
  - `⌘/Ctrl+K` 输入 `≥2` 字符同时模糊检索 **GfK 在售型号** 与 **EPREL 备案型号 / 编号**（自动去重合并标注 `GfK + EPREL`），并收录新品立项草案，回车直接弹出全息侧抽屉。
- **虚拟滚动 + 局部原地无闪烁刷新**（[src/app/11-npd.js](src/app/11-npd.js)、[src/app/03-table-filter.js](src/app/03-table-filter.js)）：
  - **新品池**：移除 `catLimit: 200` 分页墙，改为固定行高虚拟窗口直滑全量平台族/明细型号；支持点击 `型号` / `耗电 kWh` / `容积 L` / `噪音 dB` / `备案日` 表头排序；筛选与搜索改为原地重绘，**搜索框不丢焦点**。
  - **新品雷达**：预警流「星标 / 标已读 / 忽略 / 全部已读 / 筛选胶囊」改为原地局部更新，不再销毁 ECharts；帕累托图与脉冲图切换维度复用实例 `setOption(..., true)` 平滑过渡。
  - **分析页型号榜**：移除「再显示 100 个」分页，接入虚拟窗口滚动全量型号，保留全选、批量进对阵与键盘上下键自动定位滚动。
- **GfK / EPREL 导入后「本期增量快报」**（[src/app/05-data-export.js](src/app/05-data-export.js)、[src/app/09-workspace-boot.js](src/app/09-workspace-boot.js)、[src/app/11-npd.js](src/app/11-npd.js)）：
  - GfK 导入后在「导入检查」顶部自动展示新增月份/市场、最新月销量与环比、涨跌领跑集团、以及从 EPREL 首次登陆 GfK 的转化型号数与一键下钻按钮。
  - EPREL 导入后在新品页顶部展示可关闭增量快报卡（新增/更新、未上盘款数、A/B 级竞品平台数、最密集集团、高危预警数）与快捷筛选按钮。

---

### v5.3.2 — 超大表流式 OOXML 零拷贝导入与前端可视化升级

#### 1. 超大表导入与初始启动架构重构（消除导入卡死 / 无响应）
- **轻量零依赖流式原生 OOXML Worker**：`.xlsx` 导入优先走零 SheetJS 依赖的轻量 Worker（启动 `0.3 ms`），调用浏览器 C++ 原生 `DecompressionStream('deflate-raw')` 流式解压 XML，每 `120 ms` 推送实时百分比进度，并通过 `Transferable ArrayBuffer` **零拷贝**回传列式 TypedArray（`.xls` / ZIP64 / 加密文件自动无感回落至 SheetJS Worker）；修复流式切块恰好落在 `<row` / `<c` 末尾时的边界漏行问题。
- **列式直建引擎（`colSheet`）与异步分片 `buildDatasetAsync`**：跳过二维 JS 行数组物化，直接按列映射字典与数值写入 `Int32Array` / `Float64Array`，每 `16 ms` 分片让帧（以 `setTimeout(r, 0)` 取代原先人工 `20 ms` 睡眠）；消除 `AnyDRaw.push` 逐格 `JSON.stringify` 并缓存 `parseYM`；`gfkRawTable` 官网原表转换改用预计算下标与预分配数组（1 万行原表仅 **`5.6 ms`**）。
- **启动与存储全链路提速**：
  - `AnyDVersion.digest` 接入 Web Crypto 硬件加速异步 SHA-256（2 MB 哈希 `32.7 ms → 1.33 ms`，**24.5× 提速**）。
  - `Project.loadData` 缓存 `.gz` 解压结果避免启动期二次读盘/解压，`Project.settings` 与 `Queue.init` 改为 `Promise.all` 并发读取。
  - `ds.quality` 改为自缓存懒计算 getter，并使用 32 位年份位掩码与整数复合键加速冲突检测；`legacyClassifyRows` 预编译数值精度，`ruleCoverage()` 调用 `diagnoseRules(ds, rs, {light: true})`。
  - 移除启动期 `warmupDuringIntro()` 对 1 MB `xlsx.full.min.js` 的同步 `eval`，非首屏预热改走 `requestIdleCallback`，`loadModelPhotos()` 延后到首屏后按需加载；`webRestore` 先切换目标 Tab DOM 再 `afterDataChange()` 消除双倍渲染。
  - 新增 `npdPersistState()` 将大体积 EPREL 库连同 `prevStatuses`（约 48 MB JSON）剥离至 IndexedDB，项目 JSON 仅留 **127 字节**元数据；修复单文件版点击「下载标准模板」时 `"XLSX is not defined"` 报错。

**GfK 实测基准**（真实 `24-26四国数据 (1~9).xlsx`）：

| 场景 / 指标 | 优化前 | 优化后 | 提升 / 校验 |
| :--- | :---: | :---: | :--- |
| 真实 **91.24 MB** `.xlsx` 解析（3 表 / 286,529 行 × 47 列） | `36.75 s`（零进度） | **`5.27 s`**（45 次进度推送） | **7.0× 提速**；**13,467,004 格 0 差异** |
| 91.24 MB 文件建索引 `buildDatasetAsync` | `2.64 s` | **`1.04 s`**（17 帧，最大单帧 `44 ms`） | **2.5× 提速** |
| 导入 JS 堆内存峰值 / RSS 峰值 | `715 MB` / `3.49 GB` | **`22 MB`** / **`1.06 GB`** | 堆内存 **↓ 32×**，RSS **↓ 3.3×** |
| 已落盘工作文件夹下次重开（13 MB `.gz`） | — | **`~0.25 s`** | 近似秒开 |

#### 2. 前端可视化四项升级
- **大盘**：各国核心指标对比表新增 **近 12 月走势微折线**（Sparkline）与行内 **关注集团份额微型进度条**；新增 **集团竞争格局四象限气泡图**（均值/大盘同比参考线、防重叠标签布局、点击下钻）。
- **新品雷达**：新增 **容积 × 耗电 / 噪音帕累托前沿散点图** 与 **月度 / 季度 EPREL 备案脉冲趋势图**，均支持联动全局「上市年份」筛选与一键下钻。
- **工程与质量**：新增 [desktop/test/perf-load.test.mjs](desktop/test/perf-load.test.mjs) 全链路基准与一致性测试，同步更新 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

---

### v5.3.1 — 官方 EPREL 匹配、年份筛选与技能包内置 HTML
- 修复分析页部分表格显示不全与冻结列错位问题。
- 适配欧盟 EPREL 官方 196 列导出 CSV（双年耗电列、`D/M/YYYY` 日期、酒柜标识、防 `BELGIUM` 误判 `LG`），新增全局 **上市年份筛选** 与导入前预筛弹窗。
- 将离线单文件 HTML 内置进技能包 `scripts/` 目录；未连接工作台时支持提示下载使用；GitHub Actions 自动打包并上传 `anyd-gfk-skill_html_v<VERSION>.zip` 至 Artifacts 与 Release（CI 专注构建 Windows 与技能包，macOS `.dmg` 按需本地构建）。

---

### v5.3.0 — 专业 BI 四大核心能力与多维数据中台提效
- **看板跨图交叉联动 + 层级下钻**（`集团→品牌→型号` / `大类→分类→价位带` / `年→季→月`）。
- **PVM「量 · 价 · 结构」自动归因瀑布**（双瀑布 ECharts + 一键导出归因 Excel）。
- **折线图高级能力**（DataZoom、目标参考线、3/6 月趋势预测虚线与 MAD 突变月标红）。
- **气泡图框选直进对阵（Brush）+ 派生/自定义安全公式指标**（零 `eval`）。
- **导入导出零摩擦**：修复全品类导出目录映射、桌面端无头高清 PDF 导出、工作文件夹防覆盖直存 + 「定位文件」、一键导出汇报大礼包、智能全窗口拖拽分流、全站市场·期间同步与 `Alt+1~6` 切页、策略报告 6 项质检与三口径声明条、对阵批量粘贴入阵与双 Sheet Excel。

---

### v5.2.0 — 新品布局雷达与精密仪控科技风
- 新增第 6 核心板块 **「新品布局（NPD Radar）」**：EU EPREL API / 文件免密钥导入 + 关注竞品网站（14 个预置 + 自定义 URL）+ 原生 `agent-browser` CLI 抓取 + 6 类主动预警 + 8×8 机会白点矩阵 + 虚拟卡送对阵。
- 精密仪控科技风（航空冷白 / 深空黑曜双主题）、`127.0.0.1` 本地安全回环桥接、2.0 秒开屏预热与 16:9 原生 PPTX 引擎。

---

## 二、快速开始（三种使用方式）

### 方式 1：Windows / macOS 桌面版（推荐高频使用）

无需配置浏览器权限，适合日常本地分析与多文件夹管理：

1. **Windows 安装或解压运行**
   - **安装版**（`AnyD-Setup-5.4.0-x64.exe`）：免管理员权限安装至当前用户目录，自动创建桌面快捷方式。
   - **绿色便携版**（`AnyD-Portable-5.4.0-win-x64.zip`）：解压后直接双击 `AnyD.exe` 运行；如需把配置存在程序目录而非 `%APPDATA%`，在 `AnyD.exe` 同级目录新建空文件 `portable.flag` 或空文件夹 `data` 即可。
   - 若首次启动触发 Windows SmartScreen 提示「Windows 已保护你的电脑」，点击 **更多信息 → 仍要运行**。
2. **macOS 安装与运行（Apple Silicon / Intel）**
   - 打开对应的镜像文件（Apple Silicon M 芯片选 `AnyD-5.4.0-mac-arm64.dmg`，Intel 芯片选 `AnyD-5.4.0-mac-x64.dmg`），将 `AnyD.app` 拖入「应用程序（Applications）」。
   - 若因未配置 Apple Developer 公证证书首次打开弹出「无法验证开发者 / 已损坏」提示：可在访达右键点击 `AnyD.app` 选择 **打开**，或在终端执行 `xattr -cr /Applications/AnyD.app` 后正常双击启动。
   - 本地源码运行/自打包（需 Node.js 20+ 与 Python 3）：进入 `desktop/` 执行 `npm install && npm start` 即可直接以原生 Mac 应用启动测试，或运行 `bash desktop/scripts/build-mac.sh` 打出 `.dmg`。
3. **自动恢复工作文件夹**
   - 桌面版通过原生桥接持久记忆上次打开的工作文件夹，下次启动静默重连，免去每次重新点击目录授权，并支持原生导出 PDF。

### 方式 2：浏览器离线单文件 HTML 版

1. 使用新版 **Microsoft Edge** 或 **Google Chrome** 直接双击打开单文件产物 `AnyD工作台_v5.4.0.html`（或构建包内的 `scripts/anyd_app.html`）。
2. **工作文件夹模式 vs 示例模式**
   - 点击 **「选择工作文件夹…」**：绑定本地工作目录，所有数据、分类口径、看板、报告与产品图库均自动落盘保存；并开启 **智小能 AI 联动**。
   - 点击 **「先看示例数据」**：进入内置虚构数据集直接预览全部图表与功能（改动仅留存内存，关闭页面不保存）。
3. **累积导入 GfK 原表 / Hitlist**
   - 点击顶栏 **「导入新数据」**，支持多选 `.xlsx` / `.xls` / `.csv` / `.txt` 文件：按「同国家同月份整批覆盖、其余月份增量累积」方式自动合表，原始自定义列自动保留。

### 方式 3：配合智小能 AI 技能联动

1. 保持浏览器/桌面端已绑定工作文件夹，右上角显示 **`智小能 · 联动就绪`**。
2. 工作台会自动维护工作文件夹根目录下的 `AnyD索引.md`（数据签名、月份、市场、口径版本及分析模板目录），AI 会先读索引再向 `AnyD联动/html-commands/` 投递确定性指令。
3. 常用联动场景：
   - *“帮我导入这两个月法国与英国 GfK 原表并检查数据质量。”*
   - *“按当前口径分析英国嵌入式市场，重点看 Haier 表现并导出 PPT 报告。”*
   - *“基于欧洲 Combi60 生成竞品价格矩阵对阵图并附参数 PK。”*
   - *“为法国市场输出一份市场引领策略一页纸与完整报告。”*

---

## 三、核心板块功能说明

| 板块 | 核心定位 | 关键能力 |
| :--- | :--- | :--- |
| **大盘**（国家大盘） | 区域宏观巡检 | 离线欧洲 45 国 / 全球 160+ 国矢量地图着重展示、区域/国家胶囊一键下钻、月度走势、集团竞争格局四象限气泡图、近 12 月微折线对比表与分析图钉板（`pin`） |
| **分析**（多维分析） | 灵活切片与图表探索 | 句式 / 拖拽双布局切换、统计范围与关注对象双区筛选、动态计算份额/均价/YoY/MoM/PVM 归因、40+ 商业图表、虚拟滚动型号榜与一键全息侧抽屉 |
| **看板**（主题看板） | 专题仪表盘 | 按主题文件夹归类管理常用分析视图，支持跨图交叉联动筛选、主题级统一期间与市场口径、一键刷新与沉浸式侧栏浏览 |
| **报告**（报告中心） | 成果汇编与策略报告 | 常规主题报告 + **市场引领策略报告**，内置 3 层确定性自动解读与 6 项质检，原生导出 **HTML / Word (.doc) / 16:9 PPTX / PDF** |
| **对阵**（产品对阵） | 价格矩阵与竞品 PK | **完全独立于分析页**：8 维度自由切换横纵轴 + 3D 嵌套列头、自由价格分档、拖拽合系列、多视角产品实物图库、参数 PK 与极简无外框 16:9 PPTX / PNG / XLSX 导出 |
| **新品**（新品布局） | EU EPREL 雷达与立项 | 极速两阶段导入官方 CSV/XLSX、关注竞品网站抓取、6 类主动预警、帕累托前沿与脉冲趋势、虚拟滚动新品池、全局年份筛选、8×8 机会白点矩阵与虚拟卡送对阵 |

### 关键通用能力

- **分类口径版本引擎**：点击顶栏 **「口径 ▾」**，支持规则表（门数、宽高深 cm 开闭区间、冷冻位置、F/B）与 Excel 公式转换/来源核对双模式；所有「分类」字段由原始字段现算并受版本锁保护。
- **产品实物图库与多视角**：在工作文件夹 `AnyD数据/产品图库/<品牌>/` 下放入图片即可自动递归匹配；支持单卡 `⌘/Ctrl+V` 直接粘贴截图、同系型号零冗余共享、缺图品牌帕累托补齐与关门/开门大图灯箱切换。
- **活口径透明核对**：对阵页列头、行头及右下角「`?` 口径」按钮可随时打开当前屏幕数字的实时真实算式与分母覆盖率校验。

---

## 四、常用快捷键与高效手势

| 操作 | 快捷键 / 手势 | 说明 |
| :--- | :--- | :--- |
| 打开全局命令面板 | `⌘ + K` / `Ctrl + K` | 瞬搜 GfK 在售型号 / EPREL 编号直开全息抽屉，或跳转六大板块/报告/立项草案 |
| 全局撤销 / 重做 | `⌘ + Z` / `⌘ + Shift + Z` | 统一覆盖分析页、对阵矩阵调整、大盘笔记、新品预警与报告删改 |
| 双区智能缩放 | 滚轮 + ctrl / 快捷键 `+/- / 0` | 指针在主画板外缩放整页；在对阵区内等比例缩放卡片而工具栏保持 100% |
| 快捷贴图配图 | 选中卡片/弹窗后 `⌘ + V` | 直接将剪贴板产品图压缩并写入本地图库 |
| 演示模式退出 / 关闭抽屉 | `Esc` | 退出全屏演示、关闭全息侧抽屉/弹窗或跳过开场动画 |

---

## 五、工作文件夹目录结构

```text
你的工作文件夹/
├─ AnyD数据/                  # 累积合表数据、产品实物图库（产品图库/<品牌>/）、离线附件（禁止手动篡改内部库文件）
├─ AnyD联动/                  # AI 指令与心跳目录（anyd_heartbeat.json / html-commands / anyd_status.json / results）
├─ AnyD导出/                  # 自动生成的 HTML / Word / PPTX / PNG / XLSX 成果文件
└─ AnyD索引.md                # 工作台自动维护的数据快照、口径版本与分析清单索引
```

---

## 六、二次开发与工程结构（`anyd-dev/`）

本工程纯依赖 **Python 3 标准库** 完成模块化源码拼装、校验与打包（开发前端源码零 Node/npm 依赖；仅打包 Windows / macOS Electron 安装包时需 Node 20+）。

### 目录结构

```text
anyd-dev/
├─ VERSION                     唯一版本源（当前 5.4.0），通过 bump 同步全仓
├─ README.md                   使用说明与开发手册（本文件）
├─ docs/ARCHITECTURE.md        核心引擎与数据流架构说明
├─ src/
│  ├─ template/                head.html · body.html · layout.html
│  ├─ styles/                  8 个模块化样式分片（00-tokens .. 07-npd）
│  ├─ vendor/                  echarts.min.js · xlsx.full.min.js（第三方库，按需延迟激活）
│  ├─ core/                    12 个纯逻辑引擎（内联独立 <script>）
│  │    binning · engine · classify · geo-map · chart · sample
│  │    versioning · desktop-bridge · browser-runtime · lineup · npd · ppt
│  └─ app/                     16 个 UI 与交互切片（IIFE 闭包组装）
│       01-core .. 07b-strategy-report · 08a..08e(对阵/图库/导出) · 09-workspace-boot · 10-overview · 11-npd
├─ desktop/                    Electron 跨平台桌面壳（Windows / macOS · anyd:// 安全协议 + 原生文件桥）
│  └─ test/                    fs-bridge · local-rpc · npd-eprel-official · perf-load · smoke
├─ skill/                      AI 联动技能包（SKILL.md · references/*.md · scripts/）
├─ tools/build.py              构建 / 校验 / 监听 / 本地开发服 / 打包 / 部署 / 升版 / 桌面端同步
└─ dist/                       构建输出目录（已 gitignore）
```

### 构建与发布命令

```bash
cd anyd-dev

python3 tools/build.py serve --port 4156         # 本地开发服（/ 分文件加载便于断点；/__dev/singlefile.html 为单文件形态）
python3 tools/build.py build                     # 拼装生成 dist/anyd-gfk-html/scripts/anyd_app.html
python3 tools/build.py verify                    # 构建 + CSS 规范（禁 body:has / transition:all）与版本一致性校验
python3 tools/build.py desktop-sync              # 同步构建单文件 HTML 到 desktop/app/anyd_app.html
python3 tools/build.py deploy                    # 备份并部署到 ../.agents/skills/anyd-gfk-html
python3 tools/build.py pack                      # 生成发布压缩包 dist/anyd-gfk-skill_html_v<VERSION>.zip
python3 tools/build.py bump 5.4.0                # 同步版本号到 VERSION / versioning.js / get_app.py / SKILL.md / desktop
```

### Windows 桌面端与技能包自动构建

- **GitHub Actions 云端构建（推荐）**：向仓库推送 `vX.Y.Z` 标签或在 Actions 手动触发 `Build Desktop App (Windows) & Skill`，自动在 Windows runner 上执行校验、单测、Electron 冒烟测试，产出 `AnyD-Setup-<VERSION>-x64.exe`、`AnyD-Portable-<VERSION>-win-x64.zip` 与 `anyd-gfk-skill_html_v<VERSION>.zip` 并发布至 Release（带 `SHA256SUMS.txt`）。
- **本地 Windows 构建**：在安装有 Node.js 20+ 与 Python 3 的环境中运行 `desktop\scripts\build-win.bat`。
- **本地 macOS 构建 / 运行**：在安装有 Node.js 20+ 与 Python 3 的 Mac 上运行 `bash desktop/scripts/build-mac.sh`（支持传参 `arm64` / `x64`），或 `cd desktop && npm install && npm start` 直接启动开发测试。

### 开发与数据安全红线

1. **严禁触碰真实业务数据目录**：绝不将 `../AnyD数据/`、`../AnyD导出/`、`../AnyD联动/`、真实报告或截图放进 `src/`、`skill/` 或提交至 Git 仓库（GfK 为付费版权数据，仅限本地内部分析）。
2. **禁止全页重排样式与未逃逸结束标签**：`build.py verify` 会强制拦截 `body:has(`、`transition: all` 与未转义 `</script>`。
3. **作用域与编码约束**：`src/core/*.js` 共享全局词法作用域，`src/app/*.js` 共享同一 IIFE 闭包，新增顶层符号须防重名；新增源码模块需同步登记至 `tools/build.py` 的 `VENDOR / CORE / STYLES / APP` 列表，所有文件保持 UTF-8 + LF。
