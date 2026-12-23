> **4.x / 5.x 兼容边界**：连接 `protocolMajor: 4`（版本 `4.x` / `5.x`）的浏览器与本地 Electron 桌面工作台（兼容项目 schema 2/3/4/5，不迁移 2.x 旧项目）。心跳含 `protocolMajor:4`、`desktop:true/false`、`client:"desktop"|"browser"`、`rulePolicy:pending/locked`、`ruleVersion` / `ruleName`。任务 `status` 为 `succeeded` / `failed` 等结束状态时，`brief` 与完整结果文件已经写好。
>
> **5.1+ 本地桌面端双模增强**：桌面端额外提供原生 `fs.watch`（约 45ms 毫秒级唤醒队列）、本机 `127.0.0.1` 随机端口 Bearer 令牌直连（运行态写于 `~/.anyd/desktop-runtime.json`，权限 `0600`，不进共享文件夹）、CLI `--workspace <目录>` 自动拉起与空闲安全切文件夹，以及原生静默 `formats:["pdf"]` 报告导出。云端或浏览器环境自动无感回落到文件队列。

# HTML 联动协议（4.x）


## 文件

| 路径（相对工作空间） | 用途 |
|---|---|
| `AnyD联动/html-commands/<名字>.json` | 新任务，一个任务一个文件，UTF-8 编码。页面读到后会把文件移到 `html-commands/done/`；**文件还在 html-commands 里 = 页面还没读到** |
| `AnyD联动/anyd_heartbeat.json` | version（如 4.2.0）、runtime=html、status、at、dataSig、revision、任务进度，以及队列状态（见下） |
| `AnyD联动/anyd_status.json` | 最新的小状态：task.id / status / progress / progressAt / brief，lastFinished 仅含 id / status / brief，不重复携带 facts。轮询优先读这里；目标任务不匹配时按 id 查任务列表 |
| `AnyD联动/anyd_tasks.json` | 最近 50 个任务的状态和步骤（不含每步结果）、最近结束任务的精简结果 `lastFinished`，加最近 20 条拒收记录 `rejected` |
| `AnyD联动/results/<sha256(id)>.json` | 完整结果，批次在 steps 中返回各步结果（含整张表，较大） |
| `AnyD联动/results/<sha256(id)>.brief.json` | 精简结果：各步状态、分析名称、报告 sourceToken、各节 facts / kpis，不含整张表。**写解读读这个** |
| `AnyD联动/rejected/<原文件名>` | 拒收原因 `error`、页面时间 `pageTime`，附原指令内容 |
| `AnyD联动/html-tasks/<sha256(id)>.json` | 完整任务定义和状态 |
| `AnyD数据/html-project.json` | 项目主记录、配置、数据引用、执行回执；勿手改 |
| `AnyD数据/html-project.backup.json` | 上一份完整项目，必要时用于恢复 |
| `AnyD数据/html-datasets/` | 分列压缩数据，只有数据变化时更新 |
| `AnyD索引.md` | 字段、市场、月份、分析和报告清单 |

2.1.0 起不再读取旧的单文件通道 `anyd_command.json`。

## 有效期（2.1.0 起）

- 有效期从**文件写入时间**算起，用的是这台电脑自己的时钟，**不需要也不要手写 createdAt**。写了也只做参考，时区写错不影响。
- 默认 30 分钟内开始有效；需要别的时长写 `"ttlMinutes": 60`（1–1440）。已开始的任务不受时限影响。
- 仍兼容 `expiresAt`，但它早于文件写入时间或晚 24 小时以上时（常见原因：时区写错）会被忽略，按 30 分钟计算，并在任务的 `note` 里说明。
- 过期的任务也有记录：`anyd_tasks.json` 里 status 为 expired，`results/` 里有结果说明。

## 心跳里的队列状态

| 字段 | 含义 |
|---|---|
| `status` | ready / busy / error / offline。error 时看 `error` 字段 |
| `lastScanAt` | 页面最近一次扫描队列的时间，约每秒一次 |
| `queued` | 已收下、排队等待执行的任务数 |
| `etaSeconds` | 正在执行的任务预计还要多少秒（按已完成步骤平均耗时估算） |
| `rejected` / `lastRejected` | 拒收条数和最近一条（文件名、原因、时间） |
| `visibility` / `note` | 页面在后台且有任务时，`note` 说明任务照常执行、可能稍慢 |

## 任务没被执行时的检查顺序

1. **心跳**：`at` 超过 30 秒没更新 → 页面没开、被冻结或已断开，请用户切回工作台页面查看；`status:error` → 告诉用户 `error` 内容，请用户点右上角「工作文件夹 → 重新保存」。
2. **html-commands**：文件还在 → 页面还没读到（看 `lastScanAt` 是否在更新）。文件已经不在 → 页面读过了，继续看 3、4。
3. **anyd_tasks.json**：按 id 找任务，看 status / message / note；`rejected` 里看有没有这个文件。
4. **rejected/<原文件名>**：看拒收原因，按原因改正后**换新文件名**重写。
5. **results/<sha256(id)>.json**：最终结果。

不要做的事：不移动、不删除 html-commands 里的文件；写完不再修改同一个文件；不靠换新 id 重发「结果不明」的任务（先按上面查清楚）；不在没查记录的情况下猜测原因。

## 批量例子

```json
{"id":"html-brand-001","action":"batch","label":"品牌销量分析","steps":[{"id":"view","action":"setView","spec":{"x":"BRAND","measure":"units","show":"value"},"png":false},{"id":"save","action":"saveAnalysis","name":"品牌销量","folder":"竞争分析","onBoard":true,"png":false},{"id":"report","action":"buildReport","type":"folder","folder":"竞争分析","title":"竞争分析报告","formats":["html","doc"],"show":false,"png":false}]}
```

每步 id 唯一，最多 64 步，不嵌套 batch。导入数据 / 分析、换分类口径单独执行，之后按新 dataSig 提交分析批次。整批预检查失败不执行真实步骤；执行中失败则保留已完成步骤，不做整体回滚。

页面联动执行时工作台页面不能关闭；切到后台也会继续执行（2.2.0 起不再被浏览器后台限速明显拖慢）。

## 管理

```json
{"id":"html-resume-001","action":"resumeTask","taskId":"html-brand-001"}
```

cancelTask / taskStatus 带 taskId，listTasks 不带；查询通常直接读 anyd_tasks.json 更快。`retrySave` 重试保存（等同用户点「重试保存」）。状态 queued / running / succeeded / failed / interrupted / cancelled / expired。

中断后显式 resume 原任务，成功的步骤不重复；修改需求或数据口径后创建新任务。保存失败时，已执行但没存上的那一步会在重试保存时连同执行回执一起补存，不会重跑。exportFile 的同名文件可能在中断恢复时被重写，不能保证所有文件写入严格仅一次。

## 报告解读

第一次 buildReport 不带解读，返回 sourceToken。第二次同 title、同设置、传 sourceToken 和 texts / summary。令牌与数据 / 分类口径及各节结果绑定；不匹配会拒绝。生成报告后数据改变，原报告保留历史快照；生成新版时重新取数解读。

HTML 自动导出 `html` / `doc` / `pptx` / `onepager`；本地 Electron 桌面端额外支持静默原生 **`pdf`**（`formats:["pdf"]`，策略报告同传 `onepager` 时一并输出横向一页纸 PDF）；浏览器版 PDF 由用户在报告页点击「导出 ▾ → 存为 PDF」保存。含 dataSig / sourceToken 的结果用于核对，不用文件名或行数代替内容版本。

## 工具辅助

有 Python 并能直接访问工作目录时：

```sh
python scripts/html_bridge.py ensure --workspace <目录>                                    # 检测连接，必要时自动拉起桌面版或安全空闲切换
python scripts/html_bridge.py submit --workspace <目录> --command <指令JSON文件>
python scripts/html_bridge.py status --workspace <目录> --task <任务id>
python scripts/html_bridge.py check --workspace <目录>
python scripts/html_bridge.py submit --workspace <目录> --command <指令JSON文件> --wait   # 提交并立刻唤醒桌面端等待结束
python scripts/html_bridge.py wait --workspace <目录> --task <任务id>                    # 单次最多 90 秒，未结束就再调用
```

Node 版 `scripts/html_bridge.mjs` 命令完全相同（加 `--no-launch` 可关闭自动拉起）。本机桌面端就绪时自动走 `127.0.0.1` 令牌通道毫秒唤醒与 0.25s 高频等待；无本地桌面端（如云端沙箱）自动回落至文件队列。

`check` 按上面的顺序汇总心跳、排队文件、任务和拒收记录。脚本只是读写协议文件，不启动浏览器、不直接分析数据、不绕过工作空间权限。否则用智小能提供的文件写入 / 下载工具完成同样操作。

## 2.8.0 续接提示与完成校验

- 工作台在存在任务时显示提示和「复制继续用语 / 复制进度用语」，可点「收起 ↗」动画收进右上角智小能；点击智小能打开联动面板，再点「展开任务提示」。收起选择在本标签页按项目记忆，任务进度和完成不会反复弹出，新任务或新错误会自动展开。只能提示用户如何续接，不能检测智小能对话是否被平台截断。
- 「查看进度」只查状态；「继续」先查原任务和后续任务，再补剩余步骤。分析初稿完成不等于解读和导出完成。
- 补报告会显示更新内容、生成 HTML、写 HTML、写 Word、保存项目与执行回执等阶段；progressAt 是最近阶段更新时间，不是独立心跳。
- 最终 brief 各节 hasText 和顶层步骤 hasSummary 用于解读完成校验，files 来自已关闭写入的导出文件；succeeded 在项目和执行回执提交后产生。
- 新小状态文件是增量功能；没有该文件的旧工作台仍可使用 anyd_tasks.json。ETA 为空不是错误，等待 5 秒后再查。

## 4.0 原表与 hitlist 导出

`importData` 接受工作文件夹里的原始 GfK Excel（只读第一个 sheet）、历史 hitlist 或 CSV。默认 `mode:"accumulate"`：同国家同月份由新文件替换，其余保留；`mode:"replace"` 清空原数据后导入。

`{"id":"hitlist-export","action":"exportHitlist","format":"xlsx","png":false}` 导出整个工作文件夹全部国家、全部月份，按年分 sheet；原 47 列后追加额外列。`format:"csv"` 返回 ZIP，每年一个带 UTF-8 BOM 的 CSV。结果 `files` 给出生成文件路径，写在 `AnyD导出/hitlist/`。与当前图表筛选范围无关。

集团、价位段和分类规则共同按口径版本管理。智小能可以查看，并通过 previewClassification / applyClassification 更新分类。3.x 项目第一次打开时补齐默认集团和价位段为下一版，分类规则、历史和常用分析保留。

## 4.2 协同分类

三个动作仅支持 4.2.0 及以上页面，分别单独提交，不能放在 batch 中。仅识别不会修改生效口径。

预览来源文件：

```json
{"id":"rules-preview-1","action":"previewClassification","file":"来源.xlsx","sheet":"QV Data","name":"法国分类口径","png":false}
```

按表头自动识别品类与大品类结果列，读取公式并归一同一行引用。如需指定，outputs 为 `{ "SEG":"AR", "SEGG":"AQ" }`，mapping 为列字母到工作台字段键的对应。表头或字段含义不清楚时先确认，不能猜测 AQ、E 等列的意义。

也可提供公式与对应：

```json
{"id":"rules-preview-2","action":"previewClassification","name":"示例","formulas":{"SEG":{"source":"=IF(AND(F2>=3,J2>87,J2<94),\"90MD\",\"OTH\")","mapping":{"F":"DOORS","J":"WIDTH"}}},"png":false}
```

返回 draftId、base（项目/数据/口径签名）、summary、可选 sourceAudit 与差异 CSV 路径 files。sourceAudit 包含可核对行数、same/different、缺缓存数量、行一致率与差异明细。使用来源表自己的原始输入重算分类，对比该表保存值，不把不同数据集强按行号对齐；没有缓存就不能证明一致。字段类型丢失的历史输入必须说明。

用户明确要求应用后：

```json
{"id":"rules-apply-1","action":"applyClassification","draftId":"使用预览返回的完整 draftId","confirmed":true,"png":false}
```

未确认、找不到草稿或预览后数据/口径有变化时失败且不修改生效口径。相同已应用草稿重复应用不会增加版本。旧 setRuleset 仍不能直接代替此流程。口径历史可以回退；分类改变不重置集团和价位段。

解释记录：`{"id":"rules-why-1","action":"explainClassification","row":1,"png":false}`。row 是当前数据中 1 起的记录位置，返回型号、结果、原始输入及状态、判断轨迹。来源差异也包含来源工作表行号，请勿把来源行号误作当前库记录索引。

## 5.4+ 规划页全链路联动（getPlanContext / applyPlanInsights）

用户在「规划」页点击 `✦ 智小能` 后，工作台会在 `AnyD联动/plan-request.json` 写出结构化规划事实包（市场、品类、统计周期、自定义价位段、选中对手品牌与各方在售/EPREL 机型）。智小能也可直接发指令读取或写回：

- 读取规划事实：`{"id":"plan-ctx-1","action":"getPlanContext","png":false}`（可选传 `market`、`seg`、`periodMode: "ytd"|"full"|"mat"`、`priceEdges: [800,1000,1200,1400]`、`rivalGroups: ["BSH","SS"]`）。
- 写回全链路结论：`{"id":"plan-apply-1","action":"applyPlanInsights","persona":[...],"conclusions":[{"bandLabel":"1400+","text":"...","tone":"high"}],"targetBar":"...","target27":"...","futureLineup":[{"bandLabel":"1400+","model":"...","price":"1499€","specs":"...","hrDate":"27.Q2"}],"issues":"...","show":true,"png":false}`。
