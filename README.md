# AnyD 多维数据分析工作台 · GfK（v5.2.0）

**AnyD for GfK** 是一套面向家电 GfK 零售监测数据的**零安装、纯离线、全链路多维数据分析工作台**（支持浏览器单文件 HTML 版与 Windows / macOS Electron 桌面端，并可与智小能 AI 技能及 `agent-browser` 双向联动）。

> 维护人：**陈贇豪**（工号：`20022510`） · 当前版本：**v5.2.0** · 架构详解见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## 一、v5.2.0 核心特性

- **新增第 6 核心板块「新品布局（NPD Radar）」：EU EPREL 雷达 · 关注竞品网站 · 辅助新品定义**
  - **多源新品采集与自动对撞**：支持欧盟 EPREL 官方 Public API 增量同步（桌面端免 CORS、密钥仅落盘本机 `userData` `0600`）、免密钥拖拽导入官网 CSV/JSON/XLSX，以及**「关注网站」竞品通道**（预置 14 个欧洲品牌官网与主流零售电商 + 自定义任意 URL），桌面端原生接入 **`agent-browser` CLI 技能**与双模合规抓取（HTTP+JSON-LD 优先，SPA 降级隐藏窗口，遇人机验证自动中止），自动与当前 GfK 数据库做三级型号对撞，仅将库中无相同型号的新品跨源合并入池。
  - **6 类主动盯盘预警**：自动监控竞品高能效/超静音突袭、同宽段 P90/P10 标杆突破、单集团密集换代潮、我方防御空白、盯盘款正式登陆 GfK 以及官网/电商首发上新，联动顶栏未读角标、24h 自动巡检与桌面端系统原生通知。
  - **机会白点矩阵 & 辅助定义新品**：8×8 透明评分热力矩阵联动「守底线 / 主力对标 / 引领标杆」三档参数建议与实时 5 维竞争力雷达，支持多方案草案保存、16:9 新品立项卡原生 PPTX 导出、以及将未上盘竞品/草案以虚拟卡形式送入「对阵」模拟卡位（不污染真实 GfK 销量）。
- **精密仪控科技风（Precision Telemetry）& 全链路流畅度升级**
  - 航空冷白 / 深空黑曜双主题与 Electron 零闪烁主题启动，高频检索输入防抖、`content-visibility: auto` 离屏渲染跳过、rAF 合批 ResizeObserver 与 ECharts 渐进渲染优化。
- **智小能 × 本地桌面端双模联动增强**
  - 新增本地回环安全桥接（`127.0.0.1` + Bearer Token + 45ms `fs.watch` 瞬时唤醒）、CLI `--workspace` 静默切区、原生无头 PDF 导出（`formats:["pdf"]`），并新增 `importEprel` / `addWatchSite` / `ingestWebModels` / `listNpdRadar` / `saveNpdConcept` 联动指令。
- **开屏预热、产品对阵与市场引领策略报告**
  - 保留 2.0 秒「艺术 × 科技」交互开屏与后台静默预热、对阵双向真冻结与极简透明 16:9 PPTX 导出、以及确定性四道验算的市场引领策略报告。

---

## 二、快速开始（三种使用方式）

### 方式 1：Windows / macOS 桌面版（推荐高频使用）

无需配置浏览器权限，适合日常本地分析与多文件夹管理：

1. **Windows 安装或解压运行**
   - **安装版**（`AnyD-Setup-5.2.0-x64.exe`）：免管理员权限安装至当前用户目录，自动创建桌面快捷方式。
   - **绿色便携版**（`AnyD-Portable-5.2.0-win-x64.zip`）：解压后直接双击 `AnyD.exe` 运行；如需把配置存在程序目录而非 `%APPDATA%`，在 `AnyD.exe` 同级目录新建空文件 `portable.flag` 或空文件夹 `data` 即可。
   - 若首次启动触发 Windows SmartScreen 提示「Windows 已保护你的电脑」，点击 **更多信息 → 仍要运行**。
2. **macOS 安装与运行（Apple Silicon / Intel）**
   - 打开对应的镜像文件（Apple Silicon M 芯片选 `AnyD-5.2.0-mac-arm64.dmg`，Intel 芯片选 `AnyD-5.2.0-mac-x64.dmg`），将 `AnyD.app` 拖入「应用程序（Applications）」。
   - 若因未配置 Apple Developer 公证证书首次打开弹出「无法验证开发者 / 已损坏」提示：可在访达右键点击 `AnyD.app` 选择 **打开**，或在终端执行 `xattr -cr /Applications/AnyD.app` 后正常双击启动。
   - 本地源码运行/自打包（需 Node.js 20+ 与 Python 3）：进入 `desktop/` 执行 `npm install && npm start` 即可直接以原生 Mac 应用启动测试，或运行 `bash desktop/scripts/build-mac.sh` 打出 `.dmg`。
3. **自动恢复工作文件夹**
   - 桌面版通过原生桥接持久记忆上次打开的工作文件夹，下次启动静默重连，免去每次重新点击目录授权，并支持原生导出 PDF。

### 方式 2：浏览器离线单文件 HTML 版

1. 使用新版 **Microsoft Edge** 或 **Google Chrome** 直接双击打开单文件产物 `AnyD工作台_v5.2.0.html`（或构建包内的 `scripts/anyd_app.html`）。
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

## 三、五大核心板块功能说明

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

## 四、常用快捷键与高效手势

| 操作 | 快捷键 / 手势 | 说明 |
| :--- | :--- | :--- |
| 打开全局命令面板 | `⌘ + K` / `Ctrl + K` | 快速跳转五大板块、切换主题/市场、触发导入与常用功能 |
| 全局撤销 / 重做 | `⌘ + Z` / `⌘ + Shift + Z` | 统一覆盖分析页、对阵矩阵调整、大盘笔记与报告删改 |
| 双区智能缩放 | 滚轮 + ctrl / 快捷键 `+/- / 0` | 指针在主画板外缩放整页；在对阵区内等比例缩放卡片而工具栏保持 100% |
| 快捷贴图配图 | 选中卡片/弹窗后 `⌘ + V` | 直接将剪贴板产品图压缩并写入本地图库 |
| 演示模式退出 / 跳过开屏 | `Esc` | 退出对阵/大盘全屏演示、关闭弹窗或跳过开场动画 |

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
├─ VERSION                     唯一版本源（当前 5.2.0），通过 bump 同步全仓
├─ README.md                   使用说明与开发手册（本文件）
├─ docs/ARCHITECTURE.md        核心引擎与数据流架构说明
├─ src/
│  ├─ template/                head.html · body.html · layout.html
│  ├─ styles/                  7 个模块化样式分片（00-tokens .. 06-strategy-report）
│  ├─ vendor/                  echarts.min.js · xlsx.full.min.js（第三方库，按需延迟激活）
│  ├─ core/                    11 个纯逻辑引擎（内联独立 <script>）
│  │    binning · engine · classify · geo-map · chart · sample
│  │    versioning · desktop-bridge · browser-runtime · lineup · ppt
│  └─ app/                     15 个 UI 与交互切片（IIFE 闭包组装）
│       01-core .. 07b-strategy-report · 08a..08e(对阵/图库/导出) · 09-workspace-boot · 10-overview
├─ desktop/                    Electron 跨平台桌面壳（Windows / macOS · anyd:// 安全协议 + 原生文件桥）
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
python3 tools/build.py bump 5.2.0                # 同步版本号到 VERSION / versioning.js / get_app.py / SKILL.md / desktop
```

### Windows & macOS 桌面端自动构建

- **GitHub Actions 云端构建（推荐）**：向仓库推送 `vX.Y.Z` 标签或在 Actions 手动触发 `Build Desktop App (Windows & macOS)`，自动并在 Windows 与 macOS 上并行执行校验、单测、Electron 冒烟测试，并产出 `AnyD-Setup-<VERSION>-x64.exe`、`AnyD-Portable-<VERSION>-win-x64.zip`、`AnyD-<VERSION>-mac-arm64.dmg` 与 `AnyD-<VERSION>-mac-x64.dmg`。
- **本地 Windows 构建**：在安装有 Node.js 20+ 与 Python 3 的环境中运行 `desktop\scripts\build-win.bat`。
- **本地 macOS 构建 / 运行**：在安装有 Node.js 20+ 与 Python 3 的 Mac 上运行 `bash desktop/scripts/build-mac.sh`（支持传参 `arm64` / `x64`），或 `cd desktop && npm install && npm start` 直接启动开发测试。

### 开发与数据安全红线

1. **严禁触碰真实业务数据目录**：绝不将 `../AnyD数据/`、`../AnyD导出/`、`../AnyD联动/`、真实报告或截图放进 `src/`、`skill/` 或提交至 Git 仓库（GfK 为付费版权数据，仅限本地内部分析）。
2. **禁止全页重排样式与未逃逸结束标签**：`build.py verify` 会强制拦截 `body:has(`、`transition: all` 与未转义 `</script>`。
3. **作用域与编码约束**：`src/core/*.js` 共享全局词法作用域，`src/app/*.js` 共享同一 IIFE 闭包，新增顶层符号须防重名；新增源码模块需同步登记至 `tools/build.py` 的 `VENDOR / CORE / STYLES / APP` 列表，所有文件保持 UTF-8 + LF。
