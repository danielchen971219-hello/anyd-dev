# anyd-dev · AnyD for GfK 二次开发工程

由官方发布包 `anyd-gfk-skill_html_v4.15.1.zip` **无损拆解**而来的模块化源码工程。
纯 Python 3 标准库构建，无需 Node / npm；未改动源码时，构建产物与原发布包 **8/8 文件字节一致**。

> 架构与扩展点见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 目录

```
anyd-dev/
├─ VERSION                    唯一版本源（X.Y.Z），用 bump 命令同步到其他 3 处
├─ src/
│  ├─ template/               head.html（到 <style> 为止）· body.html（</style> 起到 gfk-shell）· layout.html
│  ├─ styles/main.css         全部 CSS（1686 行，含 :root 设计令牌与深色主题）
│  ├─ vendor/                 echarts.min.js · xlsx.full.min.js（第三方，勿改）
│  ├─ core/                   9 个纯逻辑/引擎模块，各自内联为一个 <script>，共享全局作用域
│  │    binning · engine · classify · chart · sample · versioning
│  │    browser-runtime · lineup · ppt
│  └─ app/                    9 个 UI/应用切片，拼成同一个 IIFE（共享闭包）
│       01-core … 09-workspace-boot，以及 _prologue.js / _epilogue.js（IIFE 首尾）
├─ skill/                     技能文件原样：SKILL.md · references/*.md · scripts/{get_app.py,html_bridge.py,html_bridge.mjs}
├─ baseline/v4.15.1.sha256.json   原发布包各文件的 SHA-256（verify --strict-baseline 用）
├─ tools/
│  ├─ build.py                构建 / 校验 / 监听 / 开发服 / 打包 / 部署 / 升版
│  └─ unpack.py               一次性：把发布 zip 拆成本工程（已执行，通常不再需要）
├─ dist/                      构建输出（gitignore）
└─ .backup/                   部署时自动备份的旧版技能包（gitignore，如 4.9.2/）
```

## 命令

```bash
cd /Users/chenyunhao/Documents/ANYD/anyd-dev

python3 tools/build.py build                      # 生成 dist/anyd-gfk-html/（技能目录）
python3 tools/build.py build --out-html ~/t.html  # 同时另存一份工作台 HTML 便于直接打开
python3 tools/build.py verify                     # 构建 + 结构/版本一致性检查
python3 tools/build.py verify --strict-baseline   # 另与 baseline 逐字节比对（仅未改动源码时应全过）
python3 tools/build.py watch [--deploy]           # 监听 src/ skill/ VERSION 自动重编，可同步到技能目录
python3 tools/build.py serve [--port 4151]        # 开发服：源码分文件加载，DevTools 断点对应真实文件
python3 tools/build.py pack                       # dist/anyd-gfk-skill_html_v<VERSION>.zip（与官方包同结构）
python3 tools/build.py deploy [--target DIR]      # 备份旧版 → 替换 ../.agents/skills/anyd-gfk-html
python3 tools/build.py bump 4.16.0                # 同步 VERSION / versioning.js / get_app.py / SKILL.md / desktop
python3 tools/build.py desktop-sync               # 生成 desktop/app/anyd_app.html 并校验版本一致
```

## Windows 桌面版封装（`desktop/`）

`desktop/` 目录是基于 Electron 的 Windows 桌面壳工程，通过自定义安全协议 `anyd://app/index.html` 加载单文件工作台，并经由 `src/core/desktop-bridge.js` + `desktop/src/fs-bridge.js` 提供原生文件系统桥接（启动自动恢复上次工作文件夹、免反复浏览器授权弹窗、原子写防杀毒锁冲突、原生 PDF 导出），与 `AnyD数据/`、`AnyD联动/`、`AnyD导出/` 及智小能 Skill 100% 互通。

- **云端自动构建（推荐）**：将本仓库推送至 GitHub，在 Actions 中手动触发 `Build Windows Desktop App` 或推送 `vX.Y.Z` 标签，自动在 `windows-latest` 上跑完校验、单测、Electron 冒烟测试并产出：
  - 安装版：`AnyD-Setup-<VERSION>-x64.exe`（免管理员权限，简体中文引导）
  - 绿色便携版：`AnyD-Portable-<VERSION>-win-x64.zip`（解压即用；同目录建 `portable.flag` 可将配置存在 `./data/`）
- **Windows 本地构建**：在装有 Node.js 20+ 与 Python 3 的 Windows 电脑上双击或运行 `desktop\scripts\build-win.bat`。

`serve` 路由：`/` 分文件版（CSS 与 core 脚本独立加载，app 层合并为 `/__dev/app.bundle.js`，带 sourceURL）；
`/__dev/singlefile.html` 与正式构建产物一致（测试「导出带数据的工作台」依赖单文件形态，因其读取 `window.__GFK_SHELL`）。

## 日常二次开发流程

1. `python3 tools/build.py serve`，浏览器打开 `http://127.0.0.1:4151/` 改源码、刷新即生效。
   （File System Access API 需 Edge/Chrome；`127.0.0.1` 属安全上下文，可选工作文件夹联动。）
2. 改完 `verify`（不带 `--strict-baseline`；基线只对应原版 4.15.1）。
3. 功能涉及 AI 联动指令 / 设置码 / 口径时，同步改 `skill/SKILL.md` 与 `skill/references/*.md`。
4. `bump` 升版 → `pack` 出包 → `deploy` 部署到工作区技能目录。
5. 可为新版本补一份 `baseline/vX.Y.Z.sha256.json`（把 `unpack.py` 的基线生成逻辑对新 zip 跑一遍，或手工生成）。

## 红线

- **绝不触碰** `../AnyD数据/`、`../AnyD导出/`、`../AnyD联动/`、`../AnyD索引.md`（用户业务数据与联动队列）。构建/部署脚本只写 `dist/`、`.backup/` 与目标技能目录。
- GfK 为付费版权数据：严禁把业务数据（含 `sample.js` 以外的真实数据、报告、截图）放进 `src/`、`skill/` 或提交到仓库。
- `src/core/*.js` 为经典 `<script>`，**共享全局词法作用域**：新增顶层 `const/let/function` 要避免重名；`app/*.js` 在同一 IIFE 内，同样不能重名。
- 构建按 `tools/build.py` 里 `VENDOR / CORE / APP` 列表的顺序拼装；新增模块需同时登记到该列表。
- 所有源文件为 UTF-8 + LF；`vendor/` 文件含特殊换行字符，编辑器请勿自动改行尾/格式化。
