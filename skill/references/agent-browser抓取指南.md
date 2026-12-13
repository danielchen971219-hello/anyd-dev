# AnyD 新品布局 × `agent-browser` 信息抓取指南

本指南用于指导智小能与本地 AnyD 桌面端结合 **Vercel Labs `agent-browser`** CLI 技能，合规采集关注竞品官网/零售电商中的冰箱新品，并自动剔除 GfK 数据库中已存在的同款型号。

## 1. 本机安装（桌面端直调所需）

```bash
npm install -g agent-browser && agent-browser install
```

安装完成后，打开 AnyD 桌面版「新品 → 关注网站」，状态条将自动识别为 **`🤖 agent-browser 就绪`**；点击顶部 **`↻ 刷新`** 或单站 **`立即抓取`** 即自动优先使用 `agent-browser` 真浏览器引擎抓站，未安装时自动平滑回退内置双模（HTTP + 隐藏窗口）。

## 2. 智小能协同抓取标准流水线

当用户要求「用 `agent-browser` 抓取关注竞品网站并更新新品池」时，按以下 4 步执行：

1. **隔离会话打开与等待首屏**：
   ```bash
   agent-browser --session anyd-npd open "<目标产品列表URL>"
   agent-browser --session anyd-npd wait --load networkidle
   ```
2. **合规门控检查（严禁绕过）**：
   - 执行 `agent-browser --session anyd-npd snapshot -c` 查看紧凑无障碍树；
   - 若出现人机验证（CAPTCHA / Cloudflare Turnstile / 登录门控），**立即执行 `agent-browser --session anyd-npd close` 并停止该站点**，如实告知用户改用「粘贴源码/快照」或手动查看，绝不尝试破解或绕过。
3. **提取商品信息并关闭会话**：
   - 直接保留 `snapshot -c` 输出，或结合 `agent-browser --session anyd-npd eval "document.documentElement.outerHTML"` 采集 `application/ld+json`；
   - 结束后务必释放会话：
     ```bash
     agent-browser --session anyd-npd close
     ```
4. **写回 AnyD 自动去重入池**：
   - 将提取到的结构化数组或 `snapshot -c` 原文写入 AnyD 联动队列指令 `ingestWebModels`：
     ```json
     {
       "id": "npd-ab-001",
       "action": "ingestWebModels",
       "siteName": "Bosch 德国官网 · 冰箱目录",
       "siteUrl": "https://www.bosch-home.com/de/produkte/kuehlen-gefrieren/kuehl-gefrierkombinationen",
       "siteType": "brand_site",
       "groupHint": "BSH",
       "text": "<直接粘贴 agent-browser snapshot -c 输出，或改传 models 数组>"
     }
     ```
   - AnyD 收到后会自动：① 识别型号、标价与能效/容积/噪音；② 过滤滤芯/配件等噪声；③ 与当前 GfK 数据库做三级型号对撞，**仅保留库中无相同型号的新品**；④ 与 EPREL 备案库跨源合并；⑤ 自动触发 `web_first_seen` 主动预警并更新顶栏角标。
