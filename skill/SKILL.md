---
name: anyd-gfk-html
description: AnyD for GfK 多维数据分析工作台技能（版本 5.5.0）。通过浏览器离线 HTML 工作台与本地文件队列联动，完成 4 国 GfK 原表累积导入、口径版本管理与公式核对、国家/区域大盘分析、多维分析、产品阵容对阵与参数 PK、主题看板、报告解读及 HTML/Word/PPT 原生导出。GfK 报告一律用本技能生成，不转交其他报告技能；零安装、免模型 API。
---

# AnyD for GfK · 技能规范（5.5.0）

> 本文件为 **5.5.0 当前态唯一运行规范**。工作台负责确定性计算与出图，AI 负责理解业务意图与基于结果深度解读。协议细节按需查阅 [HTML 联动协议](references/HTML联动协议.md)、[设置码协议](references/设置码协议.md) 和 [新手引导](references/新手引导.md)。

## 1. 连接与启动（页面联动）

1. **确认读写权限**：确认能读写用户选定的本地工作文件夹；无权限按平台错误引导，不猜磁盘路径、不把沙箱路径当本机路径。
2. **智能检测工作台状态并按需询问是否下载 HTML 版**：
   - 先做两项轻检：① 读 `AnyD联动/anyd_heartbeat.json`，看是否已有 30 秒内的活跃连接（`runtime:html` 且同版 `5.5.0` 桌面端或浏览器）；② 检查工作文件夹内是否已有同版 `AnyD工作台_v5.5.0.html`（可运行 `python scripts/get_app.py --check --out <目录>`）。
   - **已在线且同版**：直接复用当前连接，无需询问下载。
   - **未连接、版本偏低或缺少同版 HTML**：先主动询问用户是否下载内置的 `v5.5.0` HTML 版本使用，给出清晰选项：
     - **下载 `AnyD工作台_v5.5.0.html`（约 4.5 MB）到工作目录**：免安装、浏览器直接打开使用；
     - **使用本地已安装的 AnyD 桌面版自动连接**；
     - **我已有工作台 / 暂不下载，直接继续**。
   - 按用户选择执行：
     - 选「下载 HTML 版」：本机可执行 `python scripts/get_app.py --out <工作文件夹>` 直接写出；云端/智小能沙箱执行 `python scripts/get_app.py` 输出 `file` 路径，再用「从沙箱下载文件」保存到工作文件夹并命名为 `AnyD工作台_v5.5.0.html`（**禁止读 `scripts/anyd_app.html` 进对话**）。随后提示用户在 Edge/Chrome 打开该 HTML 并选择同一工作文件夹允许编辑（未选为示例模式，不保存也不联动）。
     - 选「本地桌面版」：执行 `python scripts/html_bridge.py ensure --workspace <目录>`（或直接 `submit`）自动拉起本地桌面版并直连目标工作文件夹（若桌面端正打开其他文件夹且空闲无未保存改动则自动切换，原项目忙或未保存时安全拒绝并提示用户）。
     - 选「暂不下载」：不导出 HTML，引导用户打开已有工作台或继续下一步。
3. **核对心跳**：读 `AnyD联动/anyd_heartbeat.json`，要求 **`runtime:html` 且 `protocolMajor:4`**（兼容 `4.x` / `5.x`，桌面端标注 `desktop:true, client:"desktop"`）；次版本按数字比较（低版本提醒可下载替换为同版 `v5.5.0` HTML 或更新桌面版）；`rulePolicy:pending` 稍等重读；超 30 秒未更新优先 `ensure` 拉起桌面端或提示检查浏览器页面连接。
4. **读取索引**：读根目录 `AnyD索引.md`（会话首读，`dataSig` 变化时重读），首次就绪原样展示「可以这样问」三条示例。

## 2. 执行、进度、等待与中断续接

- **开跑前必给续接提示**（说完立即执行）：「开始处理；如果对话中断或没有回复，请输入『继续』；只想查询状态可输入『查看进度』。也可以在工作台右上角『智小能 → 查看任务进度』查看。」
- **不承诺主动推送**：无法等待或报错时交代已完成项、任务编号与剩余步骤并附续接用语。
- **只读查进度**（「查看进度 / 好了吗」）：只读 `AnyD联动/anyd_status.json`（不匹配查 `anyd_tasks.json`），**不重跑也不恢复已取消任务**。
- **续接执行**（「继续」）：核对原任务及 `-r` 后续任务；`succeeded` 不重跑（仅补解读与导出）；`running`/`queued` 等待；`interrupted` 调 `resumeTask`；`cancelled` 仅用户明确要求时恢复。
- **等待轮询**：只读 `anyd_status.json` 核对 `task.id`，可 `time.sleep(min(max(etaSeconds+2,3),20))`（空值 5s），轮询间不长篇推理，连续两次无变化停止并提示续接。
- **完成验收硬门槛**：必须 `status:succeeded` 且核对 `brief`；含解读确认 `hasText:true` / `hasSummary:true`；含导出确认 `files` 为真实路径。

## 3. 核心业务工作流

### 3.1 多维分析与报告（标准两步法）
优先用 `analyzeMarket`，不手工拼一堆 `setView` / `saveAnalysis`：

1. **第一步（分析 → 主题看板 → 报告初稿）**：
```json
{"id":"uk-bi-202611241030","action":"analyzeMarket","market":"英国","scope":[{"field":"F/B","values":["BI"]}],"focus":{"field":"集团","value":"Haier"},"folder":"英国嵌入式多维分析","title":"英国嵌入式多维分析报告"}
```
   - 常用参数（均可省）：`market`、`period`（默认用索引「默认期间」）、`scope`（分母条件）、`tier`（`"exec"` 高管简报 / `"full"` 完整报告 / `"deep"` 深度全量）、`modules`（从「概况、竞争、结构、价格、规格、能效与配置、外观、新品、铺货、重点、型号」挑选）、`add`、`drop`、`preset`（用户模板）、`folder`、`title`、`report:false`。
2. **第二步（基于 `brief` 补解读并导出）**：待第一步成功，读其 `brief` 中的 `sourceToken`、真实 `title`、`facts`/`kpis`，立刻写第二条指令（不限字数与条数，按数据深度充分写透每节解读与核心结论；可附 `lineups:["阵容名"]` 与 `includePk:true` 将对阵页与参数 PK 页并入同一份报告）：
```json
{"id":"uk-bi-202611241030-r","action":"buildReport","type":"folder","folder":"英国嵌入式多维分析","title":"英国嵌入式多维分析报告","sourceToken":"<上一步的 sourceToken>","summary":"- 结论一\n- 结论二","texts":{"集团份额与同比":"……"},"formats":["html","doc","pptx"],"show":false}
```
   - **报告自动导出格式**：支持 `html`（图表可悬停）、`doc`（Word）、`pptx`（原生 16:9 可编辑 PPT，含封面、2×2 核心结论页、章节要点、图表页、型号表、收尾机会风险行动页及内嵌对阵/参数 PK 页）、`onepager`（策略报告一页纸 HTML）以及 **`pdf`（仅本地 AnyD 桌面版支持静默原生 `printToPDF` 导出；浏览器版请用户在报告页点「导出 ▾ → 存为 PDF」）**；均内置 3 层确定性自动总结，报告页支持删除任意单节或整章并从顶栏一键撤销/重做。
   - **完成后回复（不限篇幅与字数）**：完整给出状态、产出文件路径、核心结论、关键发现与数据拆解、风险/关注点、下一步方向及模板/微调提示（`savePreset` 或页面「查看/修改」）；有未覆盖型号如实说明。

### 3.1b 市场引领策略报告（两步法）
当用户要求出某个国家/区域的「市场引领策略报告」、根因病灶诊断、可得性目标测算或一页纸高管总结时，优先用 `buildStrategyReport`（详见 [策略报告规范](references/策略报告规范.md)）：
1. **第一步**：不带 `narrative` 调用 `buildStrategyReport`，工作台直接从 GfK 明细现算三对阵、VC、五类病灶初筛、迁移上限、配额与倒排，并返回 `sourceToken`、`metrics` 与 `audit`。
2. **第二步**：结合 `metrics` 与联网外部事实（人口/户数/能效法规）完善 `narrative`，带同 `title` 与 `sourceToken` 二次调用并导出 `formats:["html","onepager","pptx"]`（交付前确认四道验算通过、`▲/○` 标注完整）。

### 3.2 原表累积导入与 Hitlist DB 导出
- **累积导入**：`{"id":"...","action":"importData","files":["GfK-Report 202610 France.xlsx"],"mode":"accumulate"}`（支持 4 国 GfK 原表首 sheet、历史 hitlist 或 CSV；默认 `accumulate` 同国家同月份整批替换、其他月份保留；`mode:"replace"` 全量替换；额外字段自动保留）。
- **导出全量 Hitlist DB 表**：`{"id":"...","action":"exportHitlist","format":"xlsx","png":false}`（导出全部月份按年分 sheet，47 标准列 + 额外列，分类2 留空；`format:"csv"` 输出按年分表的 ZIP）。

### 3.3 分类口径、集团、价位段与协同核对
- 口径按版本管理（分类规则 + 集团对照 + 价位段），默认内置「hitlist 2026 标准分类」第 1 版；「分类」一律按原始字段现算，不读导入表里的分类1/2。
- 手动口径默认用规则表（门数/高度/宽度上下限可分别切换开闭端点）；Excel 公式与来源核对在「口径 → Excel 公式与核对」独立入口操作。
- **智小能协同更新分类（禁止用旧 `setRuleset`）**：
  1. 预览草稿：`previewClassification`（传工作文件夹内来源 Excel 相对路径 `file` 与 `sheet`），返回识别规则、影响和 `sourceAudit` 与 `draftId`。任何字段不明、AQ 引用不确定或不支持函数必须如实说明，**不得猜测边界**；仅上传/查看不等于应用。
  2. 确认应用：仅在用户明确要求「应用 / 按这份更新」时，提交 `applyClassification`（带 `draftId` 与 `confirmed:true`），保留集团与价位段；数据或口径变化后须重新预览。
  3. 逐行解释：`explainClassification`（`row` 从 1 起）解释单条记录的原值与命中轨迹。来源核对仅比对 Excel 已保存缓存值，不宣称重新计算 Excel。

### 3.4 常用指令速查
| 意图 | 指令 |
|---|---|
| 切换分析视图 | `{"id":"...","action":"setView","spec":<设置码>}` |
| 保存分析到主题/看板 | `{"id":"...","action":"saveAnalysis","name":"...","folder":"...","onBoard":true}` |
| 导出单图 / 单表 | `{"id":"...","action":"exportFile","kind":"png"}`（或 `"xlsx"`） |
| 导出整页主题 | `{"id":"...","action":"exportFolder","folder":"..."}` |
| 复制主题到另一市场 | `{"id":"...","action":"copyTopic","name":"<原主题>","market":"法国"}` |
| 导出已有报告 | `{"id":"...","action":"exportReport","name":"...","formats":["pptx","pdf"]}`（支持 `html`/`onepager`/`doc`/`pptx`/`pdf`，其中 `pdf` 需本地桌面端） |
| 生成市场引领策略报告 | `{"id":"...","action":"buildStrategyReport","market":"法国","selfName":"Haier","mode":"full12","minUnits":300,"targetShare":0.15,"years":3,"formats":["html","onepager","pptx","pdf"]}` |
| 生成并导出对阵图 | `{"id":"...","action":"buildLineup","name":"...","market":"英国","scope":[{"field":"分类","values":["Combi60"]}],"colAxis":"brand","subColAxis":"","rowAxis":"price","pickCols":["Haier","Beko"],"pickDenomMode":"market","perCell":2,"rankBy":"units","fitMode":"single","cardPreset":"standard","emptyRowsMode":"trim","includePk":true,"formats":["pptx"]}`（完全独立于分析页；支持 `preset3d` 三维预设、`pickCols`/`pickSubCols`/`pickRows` 轴限选、`perCell:1..4`、`bandInfo` 行头指标及 `fitMode:"single"` 自适应单页） |
| 查询 / 导出已有对阵 | `listLineups` / `exportLineup`（`name`、`formats:["pptx","png","xlsx"]`、`cardPreset`/`cardPrefs`、`includePk:true`） |
| 对阵产品实物图库 | `listMissingPhotos`（支持默认当前对阵或 `scope:"all"` 按全库集团/品牌帕累托覆盖率/每品牌 TopN 导出缺关门/开门图清单与建议子目录路径）/ `importLineupPhotos`（递归扫描工作文件夹 `AnyD数据/产品图库/<品牌>/` 懒加载匹配多视角实物图） |
| 切换国家大盘故事板 | `{"id":"...","action":"showOverview","market":"法国","period":{"preset":"mat"},"shareMode":"eur","metric":"eur","focus":"Haier"}`（`shareMode` 支持 `"units"` 量份额 / `"eur"` 额份额） |
| 插入分析图到大盘 | `{"id":"...","action":"pinToOverview","market":"法国","name":"法国各品牌份额","spec":{设置码}}` |
| 新品布局（EU EPREL 雷达 & `agent-browser` 抓站） | `importEprel`（导入 EPREL CSV/JSON/XLSX）/ `addWatchSite`（添加关注竞品官网或零售电商 URL）/ `ingestWebModels`（接入 `agent-browser snapshot -c` 无障碍快照、HTML 或型号数组，自动过滤 GfK 已有型号并将未上盘新品跨源入池；协同流程见 `references/agent-browser抓取指南.md`）/ `listNpdRadar` / `saveNpdConcept` |
| 16:9 规划页全链路联动（用户→对标→27目标→27阵容→问题需求） | `getPlanContext`（读取市场/品类/周期/价位段/所选对手与双方机型事实包）/ `applyPlanInsights`（将联网分析后的用户洞察、分档对标结论、27目标、分档27阵容与问题需求直接写回规划画布；协议见 `references/HTML联动协议.md`） |
| 模板管理 | `savePreset` / `listPresets` / `deletePreset` |
| 任务控制 | `resumeTask`（带 `taskId`）/ `cancelTask` / `retrySave` |

> 队列约定：指令写入 `AnyD联动/html-commands/<唯一名>.json`（UTF-8，不手写 `createdAt`，有效期按写入时间默认 30 分钟）；写完不改也不自行移动队列文件；多步用 `action:"batch"`（最多 64 步）。任务停滞按「心跳 → html-commands → anyd_tasks → rejected → results」顺序排障。

## 4. 关键业务指标与出图口径

- **分子与分母**：统计范围 = 分母，关注对象 = 分子；所有份额解读必须写清「占谁的份额」。
- **数值筛选与分段**：筛选严格受全量数据真实极值（`anyd_info.json` 的 `fields[].range`）硬约束，越界拒绝不截断；尺寸精度 0.1 cm；`min`/`max` 为 `null` 表示随数据更新，显式数值则固定。`bins` 分段边界允许整齐超出数据极值（如每 €150 一段或自定义不重叠区间，最多 500 段）。
- **型号榜、型号 PI 与「对阵」工作区**：型号榜默认精简 7 列 + 右侧宽详情卡（可切换全部 13 列），支持一键加入顶部「对阵」页；**型号 PI** = 型号均价 ÷ 统计范围均价 × 100（不同于 GfK 原始 `PRICE INDEX%`，解读须写明）；**汇总型号**（如 `TRADE MODEL`）已自动排除出型号榜/型号数/单型号产出（照常计入总量），解读集中度须注明。「对阵」页与分析页完全解耦（独立市场、期间、多级分类筛选与关注对象），支持 8 维度自由横纵切换与三维嵌套列对比（`列1 × 列2 × 纵轴`）、全轴旁「限选」定向对象 + 每格 Top 1–4 + 双口径分母（真实大盘 / 所选合计）、可自由更换价格档行头信息、拖拽合系列、参数 PK、全屏演示，以及自适应单页优先、无外框极简（最小 3pt）16:9 PPTX / 高清 PNG / Excel 导出、维度/分类切换智能刷新（含手工合并保护）、列头占盘/覆盖防歧义与实时「活口径卡」弹窗、全站顶栏统一撤销/重做（分析/对阵/大盘/报告）、双区智能等比例缩放（鼠标在内容外缩放整页、在内容/对阵区内仅等比例缩放内容且工具栏/底部横移条保持 100%）、多列吸底横移条，以及全局全品牌型号实物图库（`AnyD数据/产品图库/<品牌>/` 递归子目录懒加载同步、同系型号 0 冗余别名共享、三页签图库弹窗「当前画板 / 全库按品牌补齐 / ⚡ 连续贴图流水线」、满高原比例图槽与无图回退线框、点击大图缩放与关门/开门/侧面/细节多视角双层懒加载切换，全链路同步 Web/PNG/PPTX/报告/PK）。
- **首位度**：首位度 = 第一名 ÷ 第二名（按统计范围算、不计自有品牌合计及 other/空）。解读须写明「集团/品牌 + 销量/销额 + 谁 > 谁」及同期写法 `（同期 x.x，±z）`（1 位小数，差值照抄显示数相减）；不跨市场/品类取均值；关注对象非第一名时用「对最强对手倍数」回答。
- **「同时看」与选图**：
  - 一张图同时给水平与变化：份额图加 `"extras":["sharechg"]`（竞争加 `"asp"`），量/额加 `"extras":["yoy"]`，均价加 `"extras":["share"]`（最多 4 个；2 个以上自动画指标并列图，不加第三根轴）。
  - 首位度叠加：`"extras":["primg"]`（集团）或 `["primb"]`（品牌）。
  - 按问题选图：涨跌/份额变化用 `dumbbell`/`slope`；异常波动监控用 `control`；增长归因用 `waterfall`；集中度用 `pareto`；多维竞争力画像用 `radar`；长尾精细排行与同轴多系列对标用 `lollipop`/`dotplot`；达标对比用 `bullet`；均值离散度用 `errorbar`；两组/同期结构镜像用 `pyramid`；流向与层级拆解用 `sankey`/`parcats`/`icicle`；多配置组合交集用 `upset`；百格构成用 `waffle`；国家地理对比用 `map`（分级设色）/`bubblemap`（气泡地图，`x:"国家"` 且不含 `s`）；排名变化用 `bump`；月度潮汐更替用 `stream`；旺淡季与周期分层用 `season`/`polar`/`windrose`；价格带分布与重叠用 `boxplot`/`density`/`ridgeline`/`violin`/`ladder`/`ecdf`；规模+构成用 `mekko`；二维交叉用 `heatmap`/`bmatrix`；份额×增长×规模用 `bubble`；型号量价与多规格探索用 `scatter`/`hexbin`/`splom`/`parallel`；多分组拆分用 `multiples`。报告中在条件满足时优先用上 2–3 种上述专用图。

## 5. 解读模板与硬红线

**每次出结果按 4 段结构输出（不限字数与篇幅，平实客观、不用比喻）：**
1. **核心结论**：最重要的业务发现与总体判断。
2. **关键发现与数据拆解**：数字**仅引用** `facts`/`kpis`/`table`，写清期间与口径，按分析需要充分展开。
3. **值得关注**：异常、反差、风险（出现「样本小」须提醒；原因判断必须标注「推断」）。
4. **下一步可以看**：给具体下钻方向并附设置码。

**硬红线：**
- 绝不编造结果中没有的数字，不把「推断」写成事实。
- **用户质疑结果时不编规则**：先逐项核对结果文件；本规范未写的逻辑绝不编成「有意设计」，核对仍对不上就如实判断并区分「工作台问题（反馈负责人）」与「数据问题（核对数据源，如 `zeroSize`/缺失值）」。
- 解压临时文件统一放 `_anyd_tmp/`，分析完提醒用户删除（写明大小）；绝不改动 `AnyD数据/`。
- GfK 为付费版权数据，仅限内部使用，严禁将业务数据写入技能包或外传。
