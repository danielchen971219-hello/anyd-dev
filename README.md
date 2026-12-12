# AnyD 多维数据分析工作台 · GfK（v5.1.0）

**AnyD for GfK** 是一套面向家电 GfK 零售监测数据的**零安装、纯离线、全链路多维数据分析工作台**（支持浏览器单文件 HTML 版与 Windows / macOS Electron 桌面端，并可与智小能 AI 技能双向联动）。

> 维护人：**陈贇豪**（工号：`20022510`） · 当前版本：**v5.1.0** · 架构详解见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## 一、v5.1.0 核心特性

- **2.0 秒「艺术 × 科技」交互开屏 + 后台静默预热**
  - 开场融合流体极光绸带、三环雷达、激光扫描、四角锁角准星与 `HAIER` 科技描边背景，支持鼠标 3D 景深视差与点击能量涟漪，退场后自动释放监听，零残留开销。
  - 在 2.0 秒开屏窗口内分帧后台预热数据签名、主力型号排名缓存、欧洲/全球地理轮廓、国家大盘汇总及 861 KB 离线 Excel 解析引擎，进入工作台即刻丝滑响应。
- **全工程极速流畅度与精工 GPU 动效**
  - 消除根级 `body:has(...)` 重排陷阱与首屏双倍计算；5 大板块启用脏标记缓存（未改数据时切页零重建）与多图表分帧懒挂载；滚轮缩放走单帧 `requestAnimationFrame` 合批。
  - 五大板块前 8 张核心卡片启用 24ms 精工微错峰进场（`460ms` 自动回收类名，同页筛选与微调绝不重弹），搭配浅色冷石灰 / 深海军暗色双主题及顶栏 GPU 滑动切换胶囊。
- **产品对阵页全面升级**
  - 画板内独立双向真冻结（列头不透明贴顶、价位带贴左、左上角「价格档」表头永不遮挡），紧凑双层工具栏，网页端精致微浮雕纸卡，支持 8 维度自由切换、3D 嵌套表头与跨板块深链互通。
  - 导出 PPT 与 16:9 PNG 预览彻底极简透明化，仅保留产品实物图/线框与纯文字框，单页自适应最低压至 `3pt` 可编辑原生 PowerPoint 对象。
- **市场引领策略报告**
  - 内置确定性算法与四道验算闭环，支持输出高管一页纸、完整 HTML 交互报告与 16:9 原生 PPTX。

---

## 二、快速开始（三种使用方式）

### 方式 1：Windows / macOS 桌面版（推荐高频使用）

无需配置浏览器权限，适合日常本地分析与多文件夹管理：

1. **Windows 安装或解压运行**
   - **安装版**（`AnyD-Setup-5.1.0-x64.exe`）：免管理员权限安装至当前用户目录，自动创建桌面快捷方式。
   - **绿色便携版**（`AnyD-Portable-5.1.0-win-x64.zip`）：解压后直接双击 `AnyD.exe` 运行；如需把配置存在程序目录而非 `%APPDATA%`，在 `AnyD.exe` 同级目录新建空文件 `portable.flag` 或空文件夹 `data` 即可。
   - 若首次启动触发 Windows SmartScreen 提示「Windows 已保护你的电脑」，点击 **更多信息 → 仍要运行**。
2. **macOS 安装与运行（Apple Silicon / Intel）**
   - 打开对应的镜像文件（Apple Silicon M 芯片选 `AnyD-5.1.0-mac-arm64.dmg`，Intel 芯片选 `AnyD-5.1.0-mac-x64.dmg`），将 `AnyD.app` 拖入「应用程序（Applications）」。
   - 若因未配置 Apple Developer 公证证书首次打开弹出「无法验证开发者 / 已损坏」提示：可在访达右键点击 `AnyD.app` 选择 **打开**，或在终端执行 `xattr -cr /Applications/AnyD.app` 后正常双击启动。
   - 本地源码运行/自打包（需 Node.js 20+ 与 Python 3）：进入 `desktop/` 执行 `npm install && npm start` 即可直接以原生 Mac 应用启动测试，或运行 `bash desktop/scripts/build-mac.sh` 打出 `.dmg`。
3. **自动恢复工作文件夹**
   - 桌面版通过原生桥接持久记忆上次打开的工作文件夹，下次启动静默重连，免去每次重新点击目录授权，并支持原生导出 PDF。

### 方式 2：浏览器离线单文件 HTML 版

1. 使用新版 **Microsoft Edge** 或 **Google Chrome** 直接双击打开单文件产物 `AnyD工作台_v5.1.0.html`（或构建包内的 `scripts/anyd_app.html`）。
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
├─ VERSION                     唯一版本源（当前 5.1.0），通过 bump 同步全仓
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
python3 tools/build.py bump 5.1.0                # 同步版本号到 VERSION / versioning.js / get_app.py / SKILL.md / desktop
```

### Windows & macOS 桌面端自动构建

- **GitHub Actions 云端构建（推荐）**：向仓库推送 `vX.Y.Z` 标签或在 Actions 手动触发 `Build Desktop App (Windows & macOS)`，自动并在 Windows 与 macOS 上并行执行校验、单测、Electron 冒烟测试，并产出 `AnyD-Setup-<VERSION>-x64.exe`、`AnyD-Portable-<VERSION>-win-x64.zip`、`AnyD-<VERSION>-mac-arm64.dmg` 与 `AnyD-<VERSION>-mac-x64.dmg`。
- **本地 Windows 构建**：在安装有 Node.js 20+ 与 Python 3 的环境中运行 `desktop\scripts\build-win.bat`。
- **本地 macOS 构建 / 运行**：在安装有 Node.js 20+ 与 Python 3 的 Mac 上运行 `bash desktop/scripts/build-mac.sh`（支持传参 `arm64` / `x64`），或 `cd desktop && npm install && npm start` 直接启动开发测试。

### 开发与数据安全红线

1. **严禁触碰真实业务数据目录**：绝不将 `../AnyD数据/`、`../AnyD导出/`、`../AnyD联动/`、真实报告或截图放进 `src/`、`skill/` 或提交至 Git 仓库（GfK 为付费版权数据，仅限本地内部分析）。
2. **禁止全页重排样式与未逃逸结束标签**：`build.py verify` 会强制拦截 `body:has(`、`transition: all` 与未转义 `</script>`。
3. **作用域与编码约束**：`src/core/*.js` 共享全局词法作用域，`src/app/*.js` 共享同一 IIFE 闭包，新增顶层符号须防重名；新增源码模块需同步登记至 `tools/build.py` 的 `VENDOR / CORE / STYLES / APP` 列表，所有文件保持 UTF-8 + LF。
