# AnyD 多维数据分析工作台 · GfK（v5.3.2）

**AnyD for GfK** 是一套面向家电 GfK 零售监测数据的**零安装、纯离线、全链路多维数据分析工作台**（支持浏览器单文件 HTML 版与 Windows / macOS Electron 桌面端，并可与智小能 AI 技能及 `agent-browser` 双向联动）。

> 维护人：**陈贇豪**（工号：`20022510`） · 当前版本：**v5.3.2** · 架构详解见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## 一、v5.3.2 更新记录（最新）

### 1. 超大表导入与初始启动架构重构（消除导入卡死 / 无响应）

- **轻量零依赖流式原生 OOXML Worker**：`.xlsx` 导入优先走零 SheetJS 依赖的轻量 Worker（启动 `0.3 ms`），调用浏览器 C++ 原生 `DecompressionStream('deflate-raw')` 流式解压 XML，每 `120 ms` 推送实时百分比进度，并通过 `Transferable ArrayBuffer` **零拷贝**回传列式 TypedArray（`.xls` / ZIP64 / 加密文件自动无感回落至 SheetJS Worker）；修复流式切块恰好落在 `<row` / `<c` 末尾时的边界漏行问题。
- **列式直建引擎（`colSheet`）与异步分片 `buildDatasetAsync`**：跳过二维 JS 行数组物化，直接按列映射字典与数值写入 `Int32Array` / `Float64Array`，每 `16 ms` 分片让帧（以 `setTimeout(r, 0)` 取代原先人工 `20 ms` 睡眠）；消除 `AnyDRaw.push` 逐格 `JSON.stringify` 并缓存 `parseYM`；`gfkRawTable` 官网原表转换改用预计算下标与预分配数组（1 万行原表仅 **`5.9 ms`**）。
- **启动与存储全链路提速**：
  - `AnyDVersion.digest` 接入 Web Crypto 硬件加速异步 SHA-256（2 MB 哈希 `32.9 ms → 1.28 ms`，**25.7× 提速**）。
  - `Project.loadData` 缓存 `.gz` 解压结果避免启动期二次读盘/解压，`Project.settings` 与 `Queue.init` 改为 `Promise.all` 并发读取。
  - `ds.quality` 改为自缓存懒计算 getter，并使用 32 位年份位掩码与整数复合键加速冲突检测；`legacyClassifyRows` 预编译数值精度，`ruleCoverage()` 调用 `diagnoseRules(ds, rs, {light: true})` 跳过未展示的边界与 3D 空档分析。
  - 移除启动期 `warmupDuringIntro()` 对 1 MB `xlsx.full.min.js` 的同步 `eval`，非首屏预热改走 `requestIdleCallback`，`loadModelPhotos()` 延后到首屏后按需加载；`webRestore` 先切换目标 Tab DOM 再 `afterDataChange()` 消除双倍渲染。
  - **重要卡死隐患修复**：新增 `npdPersistState()`，大体积 EPREL 库连同 `prevStatuses`（全量 5.75 万行约 48 MB JSON）一并剥离至 IndexedDB，项目 JSON 仅留 **127 字节**元数据；修复 `evaluateAlerts` 循环内重复 `percentile()` 排序的 $O(P \cdot R \log R)$ 卡顿，新增 `indexOf('\n')` 原地扫描与异步分片 `parseEprelCsvFastAsync`；修复单文件版点击「下载标准模板」时 `XLSX.write(await templateWorkbook(), ...)` 求值顺序导致的 `"XLSX is not defined"` 报错。

**实测基准**（[desktop/test/perf-load.test.mjs](desktop/test/perf-load.test.mjs) 与真实 `24-26四国数据 (1~9).xlsx`）：

| 场景 / 指标 | 优化前 | 优化后 | 提升 / 校验 |
| :--- | :---: | :---: | :--- |
| 真实 **91.24 MB** `.xlsx` 解析（3 表 / 286,529 行 × 47 列） | `36.75 s`（零进度） | **`5.27 s`**（45 次进度推送） | **7.0× 提速**；**13,467,004 格 0 差异** |
| 91.24 MB 文件建索引 `buildDatasetAsync` | `2.64 s` | **`1.04 s`**（17 帧，最大单帧 `44 ms`） | **2.5× 提速** |
| 导入 JS 堆内存峰值 / RSS 峰值 | `715 MB` / `3.49 GB` | **`22 MB`** / **`1.06 GB`** | 堆内存 **↓ 32×**，RSS **↓ 3.3×** |
| 已落盘工作文件夹下次重开（13 MB `.gz`） | — | **`~0.25 s`**（`gunzip 207 ms + decode 42 ms`） | 近似秒开 |
| 真实 **57,548 行**官方 EPREL CSV 解析 / 预警 | 多秒卡顿 | 异步 **`684 ms`**（36 帧）/ 预警 **`13.3 ms`** | 全量对撞 5 万行 GfK：`diff 420 ms` |
| SHA-256 校验（2 MB） | `32.9 ms` | **`1.28 ms`** | **25.7× 提速** |

### 2. 前端可视化四项升级（保持原 `#0150ff` 风格，对阵卡片 `.lu-card` 零改动）

- **大盘 — 各国核心指标一览对比表**：新增 **近 12 月走势微折线**（Sparkline）与行内 **关注集团份额微型进度条**。
- **大盘 — 集团竞争格局四象限气泡图**：核心诊断看板顶部新增宽卡（X 份额 × Y 同比增速 × 气泡体量），内置均值/大盘同比参考线、四象限标签、防重叠标签偏移布局（`labelLayout: { moveOverlap: 'shiftY' }`），支持点击气泡下钻分析页。
- **新品雷达 — 容积 × 耗电 / 噪音帕累托前沿散点图**：支持 Y 轴指标切换、宽度段筛选与范围切换（仅未上盘 / 全量备案），绘制帕累托前沿虚线、我方集团菱形高亮，点击点位跳转新品定义，联动全局「上市年份」筛选。
- **新品雷达 — 月度 / 季度 EPREL 备案脉冲趋势图**：支持按月/按季与按集团/按能效堆叠切换、总量趋势线与峰值标注，点击柱子联动筛选未上盘新品池，同步响应全局「上市年份」筛选。

### 3. 工程与质量

- 新增全链路性能与一致性基准测试 [desktop/test/perf-load.test.mjs](desktop/test/perf-load.test.mjs)（`fs-bridge`、`local-rpc`、`npd-eprel-official` 与 `perf-load` 全绿）。
- 同步更新 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) 样式规范与避坑要点；保留 **对阵卡片 `.lu-card` 版式零改动**。

---

## 二、v5.3.0 核心特性（既有底座）

- **专业 BI 四大核心能力（纯 GfK 零外部数据依赖）**
  - **看板跨图交叉联动 + 层级下钻**：看板任一 ECharts 卡片点击柱子/扇区即可对同页其余卡片交叉筛选并弹出顶部「🔗 跨图联动筛选」胶囊条；分析页支持 `集团→品牌→型号` / `大类→分类→价位带` / `年→季→月` 一键下钻与面包屑上卷。
  - **PVM「量 · 价 · 结构」自动归因瀑布**：数学精确闭合拆解均价变化（同档调价 / 结构迁移 / 交互）与销售额变化（销量规模 / 同档调价 / 结构迁移），支持 6 维切换、双瀑布 ECharts 与一键导出归因 Excel。
  - **折线图高级能力（DataZoom + 目标参考线 + 趋势预测 + 异动标红）**：长周期时间轴拖拽缩放、自定义水平/垂直目标红线、未来 3/6 月季节性外推虚线（`<24` 月自动降级线性）及 MAD 稳健 Z-score 突变月自动标点。
  - **气泡图框选直进对阵（Brush）+ 派生/自定义公式指标**：气泡图鼠标拉框批量筛项或送型号进对阵；新增 5 项纯 GfK 派生指标（单型号销额、高能效占比 A/B 级、大容积占比 ≥400L、新品销量占比 ≤12 月、铺货单点产出）与零 `eval` 安全公式自定义指标。
- **多维数据中台提效与导入导出极速闭环（P0–P2）**
  - **导入导出零摩擦**：修复全品类导出目录映射；桌面端手动导出报告直连无头高清 PDF（含策略一页纸横向 PDF）；已连工作文件夹默认防覆盖直存并带 Toast「定位文件」；新增「一键导出汇报大礼包（大盘 + 报告 + 看板 + 对阵）」、智能全窗口拖拽分流（GfK / EPREL / 口径与分析 JSON / 备份 / 实拍图）、大表 Worker 异步解析与去重、分析/大盘剪贴板拷图、分析表一键 Excel 及「导出带数据工作台」按国家裁剪。
  - **跨板块协同与六板块深度升级**：新增全站市场·期间一键同步与自动联动、`Alt+1~6` 切页、增强 `⌘K`（直搜在库型号/报告/导出命令/最近导出）；看板补齐 16:9 PPTX 与 `⌘Z` 撤销/临时聚焦；分析页支持筛选预设与型号榜自由多选；策略报告对齐 v2 病灶阈值并升级 6 项质检 + 三口径声明条；对阵支持批量粘贴型号入阵、拖图自动配图与双 Sheet（含参数 PK）Excel；新品布局支持失败站点重试、多方案组合立项 PPT 与反向深链。
- **既有核心底座（v5.2.0 延续）**
  - **第 6 核心板块「新品布局（NPD Radar）」**：EU EPREL API/文件免密钥导入 + 关注竞品网站（14 个预置 + 自定义 URL）+ 原生 `agent-browser` CLI 抓取 + 6 类主动预警 + 8×8 机会白点矩阵 + 虚拟卡送对阵。
  - **精密仪控科技风 & 智小能双模联动**：航空冷白/深空黑曜双主题、`127.0.0.1` 本地安全回环桥接、2.0 秒艺术×科技开屏预热、双向冻结对阵与 16:9 原生 PPTX 引擎。

---

## 三、快速开始（三种使用方式）

### 方式 1：Windows / macOS 桌面版（推荐高频使用）

无需配置浏览器权限，适合日常本地分析与多文件夹管理：

1. **Windows 安装或解压运行**
   - **安装版**（`AnyD-Setup-5.3.2-x64.exe`）：免管理员权限安装至当前用户目录，自动创建桌面快捷方式。
   - **绿色便携版**（`AnyD-Portable-5.3.2-win-x64.zip`）：解压后直接双击 `AnyD.exe` 运行；如需把配置存在程序目录而非 `%APPDATA%`，在 `AnyD.exe` 同级目录新建空文件 `portable.flag` 或空文件夹 `data` 即可。
   - 若首次启动触发 Windows SmartScreen 提示「Windows 已保护你的电脑」，点击 **更多信息 → 仍要运行**。
2. **macOS 安装与运行（Apple Silicon / Intel）**
   - 打开对应的镜像文件（Apple Silicon M 芯片选 `AnyD-5.3.2-mac-arm64.dmg`，Intel 芯片选 `AnyD-5.3.2-mac-x64.dmg`），将 `AnyD.app` 拖入「应用程序（Applications）」。
   - 若因未配置 Apple Developer 公证证书首次打开弹出「无法验证开发者 / 已损坏」提示：可在访达右键点击 `AnyD.app` 选择 **打开**，或在终端执行 `xattr -cr /Applications/AnyD.app` 后正常双击启动。
   - 本地源码运行/自打包（需 Node.js 20+ 与 Python 3）：进入 `desktop/` 执行 `npm install && npm start` 即可直接以原生 Mac 应用启动测试，或运行 `bash desktop/scripts/build-mac.sh` 打出 `.dmg`。
3. **自动恢复工作文件夹**
   - 桌面版通过原生桥接持久记忆上次打开的工作文件夹，下次启动静默重连，免去每次重新点击目录授权，并支持原生导出 PDF。

### 方式 2：浏览器离线单文件 HTML 版

1. 使用新版 **Microsoft Edge** 或 **Google Chrome** 直接双击打开单文件产物 `AnyD工作台_v5.3.2.html`（或构建包内的 `scripts/anyd_app.html`）。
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

## 四、核心板块功能说明

| 板块 | 核心定位 | 关键能力 |
| :--- | :--- | :--- |
| **大盘**（国家大盘） | 区域宏观巡检 | 离线欧洲 45 国 / 全球 160+ 国矢量地图着重展示、区域/国家胶囊一键下钻、月度走势、集团竞争格局、核心诊断图表与分析图钉板（`pin`） |
| **分析**（多维分析） | 灵活切片与图表探索 | 句式 / 拖拽双布局切换、统计范围（分母）与关注对象（分子）双区筛选、动态计算份额/均价/YoY/MoM/首位度、40+ 商业图表（含地图/帕累托/瀑布/雷达/箱线/散点/气泡/小多图）、型号榜与 PI 指数 |
| **看板**（主题看板） | 专题仪表盘 | 按主题文件夹归类管理常用分析视图，支持主题级统一期间与市场口径、一键刷新与沉浸式侧栏浏览 |
| **报告**（报告中心） | 成果汇编与策略报告 | 常规主题报告 + **市场引领策略报告**，内置 3 层确定性自动解读、章节增删撤销，原生导出 **HTML / Word (.doc) / 16:9 PPTX / PDF** |
| **对阵**（产品对阵） | 价格矩阵与竞品 PK | **完全独立于分析页**：8 维度自由切换横纵轴 + 3D 嵌套列头（`列1 × 列2 × 纵轴`）、自由价格分档、轴限选与双口径分母、拖拽合系列、多视角产品实物图库、参数 PK 与极简无外框 16:9 PPTX / PNG / XLSX 导出 |

### 关键通用能力

- **分类口径版本引擎**：点击顶栏 **「口径 ▾」**，支持规则表（门数、宽高深 cm 开闭区间、冷冻位置、F/B）与 Excel 公式转换/来源核对双模式；所有「分类」字段由原始字段现算并受版本锁保护。
- **产品实物图库与多视角**：在工作文件夹 `AnyD数据/产品图库/<品牌>/` 下放入图片即可自动递归匹配；支持单卡 `⌘/Ctrl+V` 直接粘贴截图、同系型号零冗余共享、缺图品牌帕累托补齐与关门/开门大图灯箱切换。
- **活口径透明核对**：对阵页列头、行头及右下角「`?` 口径」按钮可随时打开当前屏幕数字的实时真实算式与分母覆盖率校验。

---

## 五、常用快捷键与高效手势

| 操作 | 快捷键 / 手势 | 说明 |
| :--- | :--- | :--- |
| 打开全局命令面板 | `⌘ + K` / `Ctrl + K` | 快速跳转五大板块、切换主题/市场、触发导入与常用功能 |
| 全局撤销 / 重做 | `⌘ + Z` / `⌘ + Shift + Z` | 统一覆盖分析页、对阵矩阵调整、大盘笔记与报告删改 |
| 双区智能缩放 | 滚轮 + ctrl / 快捷键 `+/- / 0` | 指针在主画板外缩放整页；在对阵区内等比例缩放卡片而工具栏保持 100% |
| 快捷贴图配图 | 选中卡片/弹窗后 `⌘ + V` | 直接将剪贴板产品图压缩并写入本地图库 |
| 演示模式退出 / 跳过开屏 | `Esc` | 退出对阵/大盘全屏演示、关闭弹窗或跳过开场动画 |

---

## 六、工作文件夹目录结构

```text
你的工作文件夹/
├─ AnyD数据/                  # 累积合表数据、产品实物图库（产品图库/<品牌>/）、离线附件（禁止手动篡改内部库文件）
├─ AnyD联动/                  # AI 指令与心跳目录（anyd_heartbeat.json / html-commands / anyd_status.json / results）
├─ AnyD导出/                  # 自动生成的 HTML / Word / PPTX / PNG / XLSX 成果文件
└─ AnyD索引.md                # 工作台自动维护的数据快照、口径版本与分析清单索引
```

---

## 七、二次开发与工程结构（`anyd-dev/`）

本工程纯依赖 **Python 3 标准库** 完成模块化源码拼装、校验与打包（开发前端源码零 Node/npm 依赖；仅打包 Windows / macOS Electron 安装包时需 Node 20+）。

### 目录结构

```text
anyd-dev/
├─ VERSION                     唯一版本源（当前 5.3.2），通过 bump 同步全仓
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
python3 tools/build.py bump 5.3.2                # 同步版本号到 VERSION / versioning.js / get_app.py / SKILL.md / desktop
```

### Windows 桌面端与技能包自动构建

- **GitHub Actions 云端构建（推荐）**：向仓库推送 `vX.Y.Z` 标签或在 Actions 手动触发 `Build Desktop App (Windows) & Skill`，自动在 Windows runner 上执行校验、单测、Electron 冒烟测试，产出 `AnyD-Setup-<VERSION>-x64.exe`、`AnyD-Portable-<VERSION>-win-x64.zip` 与 `anyd-gfk-skill_html_v<VERSION>.zip` 并发布至 Release（带 `SHA256SUMS.txt`）。
- **本地 Windows 构建**：在安装有 Node.js 20+ 与 Python 3 的环境中运行 `desktop\scripts\build-win.bat`。
- **本地 macOS 构建 / 运行**：在安装有 Node.js 20+ 与 Python 3 的 Mac 上运行 `bash desktop/scripts/build-mac.sh`（支持传参 `arm64` / `x64`），或 `cd desktop && npm install && npm start` 直接启动开发测试。

### 开发与数据安全红线

1. **严禁触碰真实业务数据目录**：绝不将 `../AnyD数据/`、`../AnyD导出/`、`../AnyD联动/`、真实报告或截图放进 `src/`、`skill/` 或提交至 Git 仓库（GfK 为付费版权数据，仅限本地内部分析）。
2. **禁止全页重排样式与未逃逸结束标签**：`build.py verify` 会强制拦截 `body:has(`、`transition: all` 与未转义 `</script>`。
3. **作用域与编码约束**：`src/core/*.js` 共享全局词法作用域，`src/app/*.js` 共享同一 IIFE 闭包，新增顶层符号须防重名；新增源码模块需同步登记至 `tools/build.py` 的 `VENDOR / CORE / STYLES / APP` 列表，所有文件保持 UTF-8 + LF。
