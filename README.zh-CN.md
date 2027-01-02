<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>零知识 Antigravity 家庭配额管理插件与自托管看板</strong></p>
  <p><em>分开查看动态三段式弹性份额与家庭整池余量，支持三端原生系统凭据库一键切号，跟踪 5 小时与每周用量并按需提额，对话、代码与登录令牌零外泄。</em></p>

  <p>
    <a href="./README.md"><img src="https://img.shields.io/badge/Docs-English%20(Default)-2563EB?style=flat-square" alt="English README (Default)" /></a>
    <a href="https://github.com/Cunningham520/agy-family-control/releases/latest"><img src="https://img.shields.io/github/v/release/Cunningham520/agy-family-control?style=flat-square&amp;label=Release&amp;color=10B981" alt="最新正式版" /></a>
    <a href="#1-所需设备软件环境与托管方案"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat-square" alt="Platform Windows macOS Linux" /></a>
    <a href="#2-功能全景与-v084-最新界面实拍"><img src="https://img.shields.io/badge/Antigravity-2.38%2B%20%7C%202.42%20Ready-0EA5E9?style=flat-square" alt="Antigravity 2.38+ and 2.42 Ready" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#3-管理员操作步骤从零部署到日常维护"><img src="https://img.shields.io/badge/Self--Host-Cloudflare%20%7C%20Docker%20%7C%20Node%2022-F38020?style=flat-square" alt="Cloudflare or Docker Self-Hosting" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p>
    <a href="./README.md">English (Default Homepage)</a> ·
    <strong>简体中文</strong> ·
    <a href="#1-所需设备软件环境与托管方案">所需设备</a> ·
    <a href="#2-功能全景与-v084-最新界面实拍">功能与最新截图</a> ·
    <a href="#3-管理员操作步骤从零部署到日常维护">管理员步骤</a> ·
    <a href="#4-普通成员用户操作步骤">用户步骤</a> ·
    <a href="#5-常见问题答疑与排查">问题答疑</a> ·
    <a href="https://github.com/Cunningham520/agy-family-control/releases/latest">下载 v0.9.4</a>
  </p>
</div>

---

### [v0.9.4](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.4) 核心更新

Windows 切号时优先由桌面启动隐藏的工作进程，让它在 Antigravity 退出后继续切号和重开窗口。桌面接口不可用时保留原有的隐藏 Node 启动方式。每次操作都核对任务编号，迟到的进程不能接手新任务。切换前请保存工作，重开后核对当前登录。[排查说明](./docs/07-问题记录与排查.md#windows-切号后窗口关闭但没有自动重开)

### [v0.9.3](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.3) 核心更新

- 多家庭站点只有站长可改全站价格。同一家庭重新绑定设备会替换原绑定，跨家庭复用设备标识会被拒绝。
- 等待确认账号时暂停扫描。5 小时和周窗口分别判断休眠设备，官方读数仍可能延迟。
- 更新器可回收失效锁，会话状态不明时延后安装。Node 启动时自动执行迁移 0011，D1 站点升级时请应用待执行迁移。[排查说明](./docs/07-问题记录与排查.md#v093-设备绑定计量与热更新)

### [v0.9.2](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.2) 核心更新

- **个人用量按批次核对（[Q52](./docs/07-问题记录与排查.md#q52-同窗重算与个人限额)）**。Hub 按模型池和窗口，以当前显示的个人已用量为起点。此后谁新增了成本，谁就有对应的待核对用量。官方读数迟到时，新确认的可归因用量只在待核对的批次中分配。其他成员继续使用时，已结算部分不再按全员累计成本重分。官方余额短暂回升至接近满额时，Hub 在核实是否回满期间保留已结算记录。
- **周窗口保护（[Q51](./docs/07-问题记录与排查.md#q51-周用量异常回落)）**。用量事件带有异常远期的周重置点时，避免提前切到下一周并覆盖本周累计量。
- **头像行和切号（[A06](./docs/07-问题记录与排查.md#a06-头像行和切号)）**。侧栏重建后恢复头像行，后台刷新时保留切号确认按钮和焦点。Windows 在后台启动切号进程。切号会重启 Antigravity，请先保存工作。

配额核算需要升级 **Hub**，切号修复需要升级**本机插件**。官方只提供整池余额，个人用量仍是估算。

---

### 上版核心更新（[v0.9.1](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.1)）

- **单站多家庭托管（`0010_multi_family.sql`）**：**一个网站、一个容器、一份数据库即可同时托管多个彼此完全隔离的家庭组**（每家独立的端到端加密密钥与独立 `FamilyHubDO` 实时账本文件）。迁移 `0010` 保留首次初始化并发锁（`WHERE singleton_key = 1`），放开附加家庭并存并补齐 `family_v2_keys` 认证索引；未登录 `/family-info` 仍坚持零目录枚举。
- **新版自包含单串密钥与智能一步直登**：新生成的双密钥（`agy-fam-v2-<22位编码>.<随机熵>` 与 `agy-own-v3-<22位编码>.<随机熵>`）将家庭标识紧凑编入密钥本身——成员或主号打开统一站点**只需粘贴这一串密钥**，浏览器本地自动识别所属家庭与成员/主号角色直接进入（且 100% 兼容未升级的 `v0.9.0` 旧插件）；存量老密钥也可在密钥箱一键导出免轮换便携单串（`agy-fam-s1-…` / `agy-own-s1-…`）。
- **站长多家庭切换、本机备注与存量多站合服兼容**：使用部署管理员令牌（`DASHBOARD_ADMIN_TOKEN`）登录后自动展开顶部 **「站长多家庭管理」** 栏（`GET/POST /api/v1/dashboard/admin/families` + `X-Agy-Family-Id`，单家密钥调用严格返回 `403`），支持一键胶囊切家庭、纯本机浏览器备注（零上传）与在线 **「+ 新建家庭组」**；服务端新增可选环境变量 `LEGACY_SERVER_ACCESS_PEPPERS`，方便将此前分站部署的多套家庭无损合并至单一站点且保留存量双密钥零中断。
- **升级提示**：新增严格追加迁移 `0010_multi_family.sql`（Node 22 / Docker 启动自动幂等应用，Cloudflare D1 执行 `wrangler d1 migrations apply`），与 `v0.8.2`–`v0.9.0` 客户端及旧设备 100% 协议兼容。

---

### 上版核心更新（[v0.9.0](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.9.0)）

- **空闲恢复首步边界精度修复与已计费 `CANCELED` 步骤纳统（`Q50`，[#11](https://github.com/Cunningham520/agy-family-control/issues/11)，感谢 `@Dvanis` · 2026-12-26 同版本修订）**：在 100% 保留 `Q25–Q27` 零个人账号泄露底线的前提下，通过带 HMAC 封签的 `"hook-trigger"` 触发时刻透传、探测前 `probeStartedAtMs` 捕获、`.db` `tag 1` 与严格 `tag 8` 有界同席位恢复及无桌面/非桌面 fail-closed 钳制，消除超过 10 分钟空闲恢复时因延迟与整秒截断导致的冷缓存首步漏计；同时对具备上游真实计费证据的 `CANCELED`/`CANCELLED` 步骤按独立 `#cxN`/`#cpcxN` 槽位精准计费。
- **`FamilyHubDO` 嵌入式 SQLite 索引与 O(1) 存在性查询加固（`P21`，[#12](https://github.com/Cunningham520/agy-family-control/issues/12)，感谢 `@Dvanis` · 2026-12-26 同版本修订）**：新增覆盖索引 `idx_ingested_events_window_cover`（同时覆盖高水位汇总与回满重建 `sumWindowCost`，并移除已被取代的 `events_by_pool_reset` 以保护 Cloudflare DO 免费层 `100K rows_written/day` 限额）、90 天清理索引 `idx_ingested_events_ingested_at`、`idx_seen_nonces_expires_at`（叠加先主键判重防 0 写重放与 60s 时钟安全清理节流）、`idx_calibration_samples_bucket_source_time` 及 `scheduleNextAlarmIfNeeded` 等 O(1) `LIMIT 1` 改造，消除全表扫描导致的 Cloudflare DO 免费层 `5M rows_read/day` 耗尽。
- **T3 Code / Orca / 托管 `antigravity-acp` 与 Remote-SSH 状态统一、合成回环 `SSH_CONNECTION` 防护与表面对齐（`A30`，[#10](https://github.com/Cunningham520/agy-family-control/pull/10)，感谢 `@youngestdriver`）**：四端入口统一将桌面/CLI/IDE/托管 ACP/Remote-SSH、T3 Code（`<T3CODE_HOME|~/.t3>/{userdata|dev}/providers/antigravity/<64-hex>/antigravity-acp`）与 Orca（`agy-sessions/<32-hex>` 及 Windows 跨盘符 `.gemini/sessions/<32-hex>`）的 `plugin_data/agy-family-control` 重定向至规范状态目录，并支持非符号链接旧绑定无损回退/复制迁移；精准忽略 T3 Code `oauth-personal` 合成回环 `SSH_CONNECTION="127.0.0.1 0 127.0.0.1 0"`；经 `AGY_FC_ORIGINAL_PLUGIN_DATA` 保留子进程表面提示并防止已关闭桌面的 `app_storage.json` 误降级活跃 ACP Hook，同时补齐 `T3CODE_HOME` `~` 展开与多跳符号链接/联接点拦截。
- **桌面端 `env` 连接 `safeToSwitch` 隔离与诊断/卸载/HUD/安全日志 ACP 对齐（`U32`，[#10](https://github.com/Cunningham520/agy-family-control/pull/10)）**：限定 `inspectActiveConversationsAndSwarmTree` 仅在活跃 CLI/ACP 表面且无活桌面时扫描 CLI/ACP 与 Orca 对话库（防陈旧 CLI/ACP 记录阻塞桌面端自动更新）；`agy-family-control doctor`、`uninstall.ps1`、`scripts/install.sh`、`composer-hud-bridge.mjs` 与 `safety-logs.ts` 同步补齐 `antigravity-acp`、`antigravity-remote` 与 `GEMINI_HOME` 支持。
- **升级提示**：**无新增 D1 / 主库迁移**，与 `v0.8.2`–`v0.9.0` 自托管 Hub 100% 协议兼容（`FamilyHubDO` 新索引在启动时自动无损创建）。**建议 Cloudflare Workers 免费层及自托管 Hub 管理员重新部署服务端**以获得 `P21`（`#12`）DO `rows_read` 读放大消除；现有客户端可直接通过插件面板「检查更新 → 一键更新」或发行安装脚本升级至本次 `v0.9.0` 同版本修订。

---

### 上版核心更新（[v0.8.9](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.8.9)）

- **JSONL `/compact`（`CHECKPOINT`）压缩计费、Protobuf 思考计数修正与防模型伪造（`Q47`，[#8](https://github.com/Cunningham520/agy-family-control/issues/8)、[#9](https://github.com/Cunningham520/agy-family-control/pull/9)，感谢 `@youngestdriver`）**：以独立 `${stepIdx}#cp${cpRev}` 槽位命名空间计入已定稿 `CHECKPOINT`（`step_type=23`）上下文压缩消耗（避免 `v0.8.8 -> v0.8.9` 升级全扫冲突），拆分 Protobuf `tag 9`（思考）与 `tag 10`（回复）并消除 `!direct && gen` 双倍累计，加固三层模型解析防止提示词伪造低价模型。
- **5 小时边界完成时间归窗、Helium/生图模型价表与临时估价安全迁移（`Q48`，[#8](https://github.com/Cunningham520/agy-family-control/issues/8)、[#9](https://github.com/Cunningham520/agy-family-control/pull/9)）**：解析 `steps.metadata` `tag 8 ?? tag 7` 步骤完成时间并统一以 `billingInstantMs` 推导 `occurredMinuteMs`/`hourKeyMs`/`windowResetAtMs`（服务端 `lateMinutesByBucket` 按 `window_reset_at_ms` 精确隔离）；补齐 `gemini-helium`（`1556`/`1557`）与 `imagen`/`nano-banana`/`image-generator` 归入 `gemini` 池，并支持临时估价跨池重归类（`3p -> gemini`）同步迁移目标池重置点且严格拦截过期/远期窗口洗白。
- **每日 `models.dev` 无变动 ETag 防清缓存、多设备安全小幅回满与 `preserveSamples` 重置（`Q49`，[#8](https://github.com/Cunningham520/agy-family-control/issues/8)、[#9](https://github.com/Cunningham520/agy-family-control/pull/9)）**：`syncPricingCatalogWithD1` 引入行级差异比对，无实质变更时不再递增 `price_catalog_version` 清空 `calibration_samples_buffer`；扩展 `Q43` 支持多设备安全的小幅持续回满切分（`>= +2%` 回至 `>= 995,000 ppm` + 5 分钟跨设备迟滞）；`/api/v1/dashboard/pool-calibration` `op: "reset"` 新增可选 `preserveSamples?: boolean`。
- **自托管 Node 22 DO FIFO 串行化互斥门（`U31`，[#9](https://github.com/Cunningham520/agy-family-control/pull/9)）**：在 `packages/server-node/src/do-sqlite.mjs` 引入按 DO 隔离的 `runExclusive` 互斥队列（外部 `waitUntils` 移至门外排空、支持 `SIGTERM` 关停 `force = true` 刷盘），对齐 Cloudflare Durable Object 串行语义。

---

### 为什么需要 `agy-family-control`？

Google One AI Pro / Ultra 家庭组在 Antigravity 中共享**同一套 5 小时滚动短窗池 + 7 天周限额池**，多人合用常遇到五大痛点：

1. **黑盒合池，一人跑爆全组停摆**：看不到单人占比与实时余量，家人随时可能撞上 5 小时见底或数日周锁。
2. **`/swarm` 与长程 `/goal` 撞车烧额**：多人同时运行多代理并发或长任务，极易短时间抽干共享池并频繁限流。
3. **付费积分误扣风险**：基础池见底后，若账号开启了超额扣费，长循环可能在不知情下误扣付费 Prompt Credits。
4. **公私边界与隐私顾虑**：既想公平协调家庭额度，又绝不希望个人号记录、邮箱、代码或对话内容外泄给服务器或他人。
5. **12 个月冷却期与续费分摊**：移除成员容易忽略 Google Play 12 个月跨组冷却期，月费/年费分摊也缺乏顺手的记录工具。

---

## 1. 所需设备、软件环境与托管方案

插件完全运行在标准用户态（成员电脑**不需要管理员/root 权限**）。所需设备按 **普通家庭成员** 与 **家庭管理员** 划分如下：

### 1.1 设备、系统与账号需求对照表

| 角色 / 组件 | 所需设备与操作系统 | 所需软件与版本 | 账号与网络要求 |
| :--- | :--- | :--- | :--- |
| **普通家庭成员电脑**<br>*（每位成员各自一台或多台）* | **Windows 10 (21H2+) / 11**、**macOS** 或 **Linux**（x64 / arm64 桌面端；Linux Remote-SSH 在宿主提供 LS 认证时可用） | **Antigravity `2.38+`**（完整适配 `2.42.0+` Linux `antigravity-app`、`2.x` 独立 IDE 只读共存及 CLI `agy >= 1.5.28`）+ **Node.js `>= 22.5.0`**（推荐 Node 24 LTS） | 加入同一 Google One AI Pro / Ultra 家庭组的**本人独立 Google 邮箱**（最多 6 席；不支持多人共用同一邮箱）；可 HTTPS (`443`) 访问自托管家庭中枢（支持认证代理） |
| **原生系统凭据库**<br>*（可选 — 一键切号与加密保险箱）* | Windows / macOS / Linux 桌面图形环境 | 系统内置 **Windows 凭据管理器**、**macOS 钥匙串** 或 **Linux Secret Service**（`secret-tool` / Python3 PyGObject 回退） | 无需额外云账号；无桌面密钥环的无头 Linux / Remote-SSH 自动退回宿主登录指引与 `0600` 本地加密密钥文件 |
| **管理员操作设备**<br>*（每组 1 位主管理员）* | 任意电脑或手机（Windows / macOS / Linux / iOS / Android） | 现代浏览器（**Chrome / Edge / Safari / Firefox**，支持 WebCrypto） | 仅在浏览器内存中本地解密数据（`家庭共享口令` 与 `主号管理密钥` 永不上传服务器） |
| **自托管家庭中枢**<br>*（可选 — 一套中枢可托管 1 个或多个家庭组）* | **方案 A：** Cloudflare 免费层*（无需买服务器）*<br>**方案 B：** 任意 VPS / 家用服务器 / NAS / 迷你主机（`1 vCPU`、`512 MB–1 GB 内存`、`~1 GB 硬盘` 即可）<br>**方案 C：** 无需服务器*（纯本地单机模式）* | **方案 A：** Cloudflare 账号 + `wrangler`<br>**方案 B：** Docker / Docker Compose **或** Node.js `>= 22.5.0`（内置 `node:sqlite`，零外部数据库）+ HTTPS 反代（Caddy / Nginx / Cloudflare Tunnel）<br>**方案 C：** 仅安装本机插件 | **一套中枢实例即可托管 1 个或多个彼此完全隔离的家庭组**（`v0.9.1+` 自包含单串密钥 + 按家庭独立 DO 状态库）；默认 HTTPS，[局域网直连 HTTP](./docs/lan-http.md) 仅限隔离测试网 |

### 1.2 三种部署模式怎么选？

| 部署模式 | 硬件与服务器成本 | 实时 WebSocket 推送 | 多人协同、投票与加密群聊 | 适用场景 |
| :--- | :---: | :---: | :---: | :--- |
| **Cloudflare Workers + D1 + DO**<br>*（自定义双域名 或 免费 `*.workers.dev`）* | **¥0 / $0**（免费层即可） | 支持 | 支持 | 绝大多数家庭组推荐：免运维、零服务器成本、秒级实时推送 |
| **Docker / Node 22 SQLite**<br>*（VPS / NAS / 家用主机）* | 复用已有 VPS / NAS | 轻量轮询 + 持久化 5 态远程刷新 | 支持 | 不依赖 Cloudflare，数据 100% 落盘在自己服务器上 |
| **纯本地单机模式**<br>*（不搭任何服务器）* | **¥0 / $0** | 不适用 | 仅本机（**0 字节外发同步**） | 个人用户仅想看本机配额、防付费误扣、一键切号、用 `/fc` 和输入框浮窗 |

> **运行边界说明**
> - **极低资源占用**：事件驱动运行（内存通常 `< 100 MB`，无需显卡，零提权）。
> - **仅跟踪 Antigravity 限额与付费 Prompt Credits**：不包含 Flow 积分，且**绝不擅自切换或降档模型**。
> - **离线表现**：中枢短暂离线时，本机配额查看、一键切号、`/fc` 指令与已确认硬锁照常工作，未上报记录会在本地排队退避补传。

---

## 2. 功能全景与 `v0.8.4` 最新界面实拍

> 以下全部为 **`v0.8.4` 云海星衡（Cloud & Tide）真实界面中文实拍**（使用脱敏演示数据，`agy.example.com` 占位域名）；全端支持 `中文 / EN` 一键切换与 **暗色星空 / 亮色宣纸** 双主题，安静无打扰。英文版默认首页请查看 **[English README](./README.md)**。

### 2.1 配额星盘总览、四窗口综合对比与双口径成员占比

- **四窗口同屏直比**：将 Gemini 与 Claude / GPT 的 **5 小时**、**本周** 四个窗口放进同一张对比标尺，直观显示已用比例、已过时间匀速参照、未归因斜纹差额、6 档状态与预计耗尽时间。满额未用池清晰显示「**未使用（满额）**」而非空白 `—`。
- **v0.8.4 整体限额摘要与显式账实等式**：成员卡片顶部新增「整体分配 · 弹性/尾盘上限 · 核算基数」摘要条，每位成员拆清「**总池 X% / 个人 Y% (限Z%)**」，底部直接给出 `成员回传合计 + 未归因 = 官方整池已用` 对账等式。

| 网页管理后台 · 暗色星空主题（`v0.8.4`） | 网页管理后台 · 亮色宣纸主题（`v0.8.4`） |
| :---: | :---: |
| ![网页端总览暗色星空主题 v0.8.4](./assets/preview-web-dark.png) | ![网页端总览亮色宣纸主题 v0.8.4](./assets/preview-web-light.png) |
| *暗色星空总览：四窗口综合标尺、联动星盘、7 天/30 天趋势、v0.8.4 整体分配摘要条、总池%/个人% 双行成员占比与显式账实等式* | *亮色宣纸主题：一键切换高对比日间风格，信息高密度排布且清晰易读* |

---

### 2.2 精密模型刻度、动态三段式弹性份额、智能校准与差额隔离

- **动态三段式弹性配额（网页可按席位或全员自定义并实时下发）**：
  1. **保底份额**（默认 **`25%`**）：整池余量偏紧时自动收紧回保底（`池紧收紧回保底`）。
  2. **常规弹性上限**（默认 **`35%`**）：非尾盘且整池官方余量 **`>= 60%`** 时自动放宽，日常峰值无需投票。
  3. **尾盘防浪费放宽**（默认 **`40%`**）：临近重置（5 小时末 `45 分钟` / 周末 `24 小时`）且整池余量 **`> 50%`** 时优先激活，避免浪费即将重置的余量。
- **智能满池校准（支持 `Ultra 20x`）与未归因差额隔离**：自动校准支持最高 **`$5,000`** 满池容量（初始基准：周池 `$800` / 5 小时池 `$200`），多端并发时自动防范单机校准腰斩（`Q37`），支持全覆盖核实学习（`full_coverage_verified`）及网页管理员手动锁定/重置美元基准。官方已用量中暂时无法匹配成员估算的部分记入**未归因差额**。
- **付费 AI Credits 分列防误扣**：单独跟踪付费积分余量，免费池临近见底（`<= 1%`）或积分异常减少时自动拦停。

![模型配额刻度、付费防误扣与用量核对 v0.8.4](./assets/preview-web-reconciliation.png)
*左栏：28 格精密刻度与付费 AI Credits 防扣硬锁状态；右栏：满池美元基准、官方总已用 vs 插件回传对比标尺与未归因缺口隔离*

---

### 2.3 Antigravity 原生插件「配额」整体总览与可选 1 行输入框浮窗

- **插件「配额」页（`v0.8.4`）**：集成了云海星盘、180 秒同伴重任务租约提醒、未归因差额卡，以及新增的 **「整体限额总览（四窗口）」** 矩阵，一屏对照官方整池余量与个人所占份额；同时提供零隐私 4 因子 **「核对这次变化」** 与一键复制状态卡。
- **可选 1 行输入框浮窗与点击详情卡片**：在模型选择器旁用 1 行直答当前模型可用状态（区分精确满额「本轮份额已用完」与 `<100%` 舍入的「接近用完」，并附带本机上下文 `%` 与实时 `tok/s`）。点击可展开优先排序的详情浮层，将真正限制当前模型的窗口置顶并支持快捷提额。

| Antigravity 右侧插件「配额」页（`v0.8.4`） | 输入框点击展开详情浮层（`v0.8.4`） |
| :---: | :---: |
| ![插件侧栏配额星盘与整体总览 v0.8.4](./assets/preview-mcp-app.png) | ![输入框展开详情浮层 v0.8.4](./assets/preview-composer-popover.png) |
| *`v0.8.4` 插件侧栏：云海星盘、同伴 180 秒租约提示与四窗口「整体限额总览」矩阵* | *Antigravity 2.42 实测 `v0.8.4` 输入框详情浮层：置顶关键窗口、弹性上限、同伴租约与本机速度/上下文* |

---

### 2.4 三端凭据库一键切号、个人号 0 字节隔离与安全护栏

- **三平台系统凭据库一键切号（Windows / macOS / Linux）**：基于 Windows Credential Manager、macOS Keychain 与 Linux Secret Service（含 PyGObject 回退）安全保存与切换账号，支持 **「+ 添加账号」**；自动等待 `Antigravity` / `antigravity-app` 与 `language_server` 进程退出后再本地替换凭据并重启（磁盘零明文邮箱、零 OAuth 令牌，与 `agy-powertools` 无缝互通，支持本机 Base64 圆形头像、一键防窥模糊及 `Ultra 20x / 5x / Pro` 徽章）。
- **个人号严格本地隔离**：切换到任何非家庭账号瞬间清理旧家庭提示并进入 **`personal_bypass`（个人直通）** —— 本机照常实时显示个人配额，**0 字节向家庭服务外发**。
- **集中护栏与隐私自检**：在「绑定与安全」页一键开关付费防误扣硬锁、重任务低配额提醒、输入框浮窗、本地速度统计、左下角切号器与投票轻提醒，并随时核验核心文件完整性。

| 插件「账号」页 · 家庭/个人实时隔离 | 输入框 1 行状态条 & 左下角切号器（`v0.8.4`） |
| :---: | :---: |
| ![插件账号隔离与一键切号 v0.8.4](./assets/preview-mcp-personal.png) | ![输入框行内状态条与左下角切号器 v0.8.4](./assets/preview-composer-hud.png) |
| *清晰标识「家庭共享」与「个人独享」，支持凭据库一键切号与过期窗口 `≈100%` 提示* | *输入框 1 行直答余量、上下文与速度，左下角切号浮窗清晰展示 `Ultra 20x / 5x` 与个人独享* |

![插件绑定与安全护栏开关及隐私状态 v0.8.4](./assets/preview-mcp-safety.png)
*插件「绑定与安全」页：`v0.8.4` 文件完整性摘要、全部安全/浮窗开关、加密同步状态与「加入其他家庭」入口*

---

### 2.5 聊天框 0-Token `/fc` 指令与分池独立护栏

- **0-Token 秒查状态**：在 Antigravity 对话框直接输入 `/fc`、`/fc status`、`/fc leases`、`/fc doctor`、`/fc open` 或 `/fc help`，本机立即返回余量、排麦与体检结果，**消耗 0 LLM Token**。
- **分池独立限流**：当仅 Claude / GPT 触顶时只温和拦截 Claude / GPT，**Gemini 池仍完全开放**，手动切换模型即可继续工作。

![聊天框 0-Token /fc 快捷指令与分池独立护栏 v0.8.4](./assets/preview-fc-commands.png)
*对话框 0-Token 本地指令回复（`v0.8.4`）：实时汇总整池与个人份额、同伴租约、一键体检及温和分池拦截*

---

### 2.6 4 态单步 5 小时自助提额、周额度投票与 6 人加密群聊

- **5 小时自助提额（4 态清晰回执）**：每个模型池的 5 小时窗口内，每位成员有一次自助提额机会将上限提至 **50%**（兼容 25% / 35% / 40% 弹性席位，多设备共用）。点击后清晰返回 4 态回执：**「可以继续」**（`[返回对话]`）、**「周额度也耗尽」**（优先引导 `[申请周提额]`）、**「已接受，待回读」**（`[重新核对]`）与 **「样本过旧 >15m」**（不扣机会，刷新后重试）。
- **周额度民主投票**：周提额需过半成员同意（投票前展示申请者当前用量，支持主号急事直批），获批额度仅在当期窗口内生效。
- **6 人端到端加密群聊**：支持家庭大厅群与自定义私有 ECDH 加密小组，一键发送脱敏配额卡，网页与插件实时互通。

| 网页端 · 临时提额民主表决 | 网页端 · 6 人家庭加密群聊 |
| :---: | :---: |
| ![网页端临时提额民主表决 v0.8.4](./assets/preview-web-votes.png) | ![网页端家庭加密群聊 v0.8.4](./assets/preview-web-chat.png) |
| *过半票数进度条、申请者当前用量与加密说明，支持同意、拒绝、撤回及主号直批* | *多群聊房间切换，AES-256-GCM / ECDH 端到端加密，与桌面插件实时同步* |

![插件端群聊与临时提额投票 v0.8.4](./assets/preview-mcp-votes-chat.png)
*无需离开 Antigravity，直接在插件「群聊投票」页申请提额、表决、生成 5 分钟免密网页直达链接并与家人加密沟通*

---

### 2.7 180 秒重任务租约、公开异常记录与一键签发设备邀请

- **180 秒租约与排麦队列**：运行 `/swarm` 或 `/goal` 时匿名显示倒计时、燃速、后续预约队列，并支持发送「礼貌接力」与「到期提醒」。
- **全员公开异常记录**：所有成员只读可见（管理员也无法私自删除）；`v0.8.4` 彻底消除 Hook 误报刷屏，并对真实告警提供中文白话原因说明。
- **单设备一次性邀请**：一键生成 `agy-join://v1/...` 设备邀请（默认 24 小时有效），实时预估 5–6 席自动均分比例；家庭共享口令请通过另一渠道发送。

![重任务租约与排麦队列、违规与异常记录及添加设备 v0.8.4](./assets/preview-web-leases.png)
*总览下栏三联工作区：左侧 180 秒重任务租约与排麦队列，中间全员公开异常记录，右侧一次性设备邀请签发与 5–6 席均分预览*

---

### 2.8 6 席位权限矩阵、成员明细下钻、冷却期台账、6 渠道通知与主号洞察

- **5–6 席整数 PPM 策略与明细下钻**：集中管理最多 6 个席位、5 项 Google 家庭权益标记与自定义标签，支持 **`auto / fixed / 0% excluded`** 精确整数 `1,000,000 ppm` 分配、保存前 **「预览份额变化」**、选择 **「下个周期生效 / 立即生效」** 及 **「已同步 X/Y 台设备」** 回执；展开任意成员行查看 3 列明细（4 窗口策略、活跃节律与绑定设备健康度、主号专属模型分布）。
- **插件「家庭成员」页（`v0.8.4`）**：顶部新增活跃家庭及已保存只读家庭的四窗口整池概览卡片，同屏查看各成员在线状态、完整性版本与未装插件提醒。

![家庭 6 席位权限矩阵与成员详情下钻 v0.8.4](./assets/preview-web-seats-drilldown.png)
*网页「成员」页与展开的 3 列明细：左栏 4 窗口配额与保底/弹性状态，中栏 24h/7d 活跃柱图与绑定设备健康度，右栏单人校准与主号专属模型分布*

![插件端家庭成员权限与四窗口整池概览 v0.8.4](./assets/preview-mcp-family.png)
*插件「家庭成员」页（`v0.8.4`）：顶部四窗口整池概览、成员权限与 `v0.8.4` 校验徽标、未装插件提醒及公平记录*

<details>
<summary><strong>点击展开另外 4 张 v0.8.4 管理员实拍：冷却期台账与公约 · 6 渠道离线通知 · 主号洞察 · 本地密钥箱与首次 3 步引导</strong></summary>

#### 12 个月冷却期台账、续费分摊与温和话术
自动倒数 Google Play 12 个月换组冷却期，记录月费/年费结清状态，内置可编辑家庭共享公约与「先私后群」温和提醒模板。

![冷却期台账、家庭共享公约与温和提醒话术 v0.8.4](./assets/preview-web-governance.png)

#### 6 平台零隐私离线通知与浏览器免打扰
支持 **Telegram、Discord、飞书、钉钉、企业微信、通用 HTTPS Webhook**（仅推状态与百分比，零邮箱/昵称/聊天原文），支持浏览器桌面提醒、夜间免打扰与专注静音 1 小时。

![多渠道外部通知与浏览器免打扰设置 v0.8.4](./assets/preview-web-notify.png)

#### 主号专属洞察、30 天趋势与 CSV/JSON 对账导出
仅主号管理密钥可解密（`ECDH P-256 s1.*`）：查看各成员模型占比、24h/7d/30d 趋势曲线、30 天成员对比、筛选事件明细、幂等历史修正与防公式注入的 CSV/JSON 导出。

![主号专属洞察：各成员模型分布、30 天消耗对比与趋势曲线 v0.8.4](./assets/preview-web-owner.png)

#### 本地内存密钥箱、双密钥轮换与首次 3 步开启引导
密钥仅驻留浏览器内存并支持 `15/30/60 分钟` 自动锁定、双密钥轮换、移出成员后前向安全纪元隔离，以及全新站点的 3 步开启引导与离线演示入口。

| 本地密钥箱与双密钥安全设置 | 首次部署 3 步开启引导与解锁 |
| :---: | :---: |
| ![本地密钥箱与双密钥管理 v0.8.4](./assets/preview-web-keyring.png) | ![登录与首次部署 3 步引导 v0.8.4](./assets/preview-web-bootstrap.png) |

</details>

---

### 2.9 全端统一 6 档预警刻度

个人份额向上跨越 **80%、95%、100%** 时，每窗口每个阈值仅提醒一次（提额后不回落重弹）。网页、插件与输入框浮窗共用统一 6 档色标：

| 告警档位 | 已用比例 | 色标 | 行为说明 |
| :---: | :---: | :---: | :--- |
| **`L1 充裕`** | `0% – 49%` | 翠绿 (`#10B981`) | 正常使用，展示 7 天日均配速建议与缓存节省估算 |
| **`L2 正常`** | `50% – 69%` | 天蓝 (`#0EA5E9`) | 平稳消耗 |
| **`L3 注意`** | `70% – 84%` | 琥珀 (`#EAB308`) | 标出瓶颈窗口（5 小时 vs 周限额）与预计耗尽时间 |
| **`L4 预警`** | `85% – 94%` | 橙色 (`#F97316`) | 同对话温和提醒一次，并在另一池充裕时给出切换建议 |
| **`L5 危急`** | `95% – 99%` | 警示红 (`#EF4444`) | 临近见底（`<= 1%` 自动激活付费防误扣硬锁），重任务提示确认 |
| **`L6 已锁定`** | `100%` | 玫红 (`#BE123C`) | 仅对已锁定家庭池 0-Token 原位拦截，提供切可用池 / 申请提额 / 切个人号三条出路 |

---

## 3. 管理员操作步骤（从零部署到日常维护）

> **安全提醒**：只有家庭管理员需要部署服务端并持有 **`主号管理密钥（Owner Admin Key）`** 与 **`部署管理令牌（DASHBOARD_ADMIN_TOKEN）`**。**绝对不要把这两个密钥发给普通家庭成员。**

### 第 1 步：部署自托管家庭中枢（三选一）

> **一库一家**：数据库内置单家庭约束（`idx_families_singleton`）。如需管理多个独立家庭组，请各自使用独立的数据库、密钥与访问域名分别部署。

#### 方案 A：Cloudflare Workers + D1 + Durable Objects（推荐 · 免费层可用）

1. **绑定自有双子域名（最高安全隔离）**
   - 准备：Cloudflare 账号、托管在 Cloudflare 的域名、Node.js `>= 22.5.0`、`pnpm`。
   - 克隆仓库，登录 Wrangler（`npx wrangler login`），运行交互式部署向导：
     ```powershell
     git clone https://github.com/Cunningham520/agy-family-control.git
     cd agy-family-control
     pnpm install
     powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
     ```
   - 脚本会自动创建 D1 数据库、执行 `0001`–`0008` 迁移、配置双子域（如 `agy.example.com` 与 `agy-api.example.com`）、部署 Worker，并通过 `wrangler secret put` 注入 256 位随机密钥（`SERVER_ACCESS_PEPPER`、`EPHEMERAL_RL_SECRET`、`DASHBOARD_ADMIN_TOKEN`）。
   - **务必妥善保存**脚本生成的 `DASHBOARD_ADMIN_TOKEN`（首次初始化时需要使用）。

2. **免域名轻量版（免费 `*.workers.dev` 单域模式）**
   - 复制 `packages/cf-hub/wrangler.workers-dev.jsonc.example` 为本地 `packages/cf-hub/wrangler.jsonc`（已加入 `.gitignore`）。
   - 创建 D1 数据库并把返回的 `database_id` 写入 `wrangler.jsonc`，执行远程迁移、部署并注入密钥：
     ```bash
     cd packages/cf-hub
     npx wrangler d1 create agy-family-control-db
     npx wrangler d1 migrations apply agy-family-control-db --remote
     npx wrangler deploy
     npx wrangler secret put SERVER_ACCESS_PEPPER
     npx wrangler secret put EPHEMERAL_RL_SECRET
     npx wrangler secret put DASHBOARD_ADMIN_TOKEN
     ```

#### 方案 B：Docker / Node.js 22 SQLite 自托管（VPS / NAS / 家用服务器）

- 准备：任意安装 Docker Compose（或 Node.js `>= 22.5.0`）的服务器（`1 vCPU / 512 MB+ 内存`），以及反代至 `127.0.0.1:8787` 的 HTTPS 入口（如 Caddy、Nginx 或 Cloudflare Tunnel）。
- 在仓库根目录新建 `.env` 填入高熵随机密钥（`>= 32` 位，切勿提交到 Git）：
  ```env
  DASHBOARD_ADMIN_TOKEN=<随机48位十六进制密钥>
  SERVER_ACCESS_PEPPER=<随机64位十六进制密钥>
  EPHEMERAL_RL_SECRET=<随机64位十六进制密钥>
  WEBHOOK_ENCRYPTION_KEY=<随机64位十六进制密钥>
  PUBLIC_HOST=agy.example.com
  SINGLE_ORIGIN_MODE=true
  REALTIME_DISABLED=true
  TRUST_PROXY=true
  ```
- 启动安全加固容器（自动应用 `0001`–`0008` SQLite 迁移）：
  ```bash
  docker compose up -d --build
  ```
- 验证公网健康检查（零隐私）：
  ```bash
  curl -fsS https://agy.example.com/healthz
  # 返回 {"ok":true,"status":"ok","version":"0.8.4",...} 即成功
  ```

---

### 第 2 步：首次打开网页控制台完成 3 步初始化

1. 在浏览器打开你的控制台网址（如 `https://agy.example.com`），系统会自动展示 **首次部署 · 3 步引导**（也可先点「打开离线演示」免配置体验）。
2. 切到 **「部署管理令牌」** 标签，粘贴你的 `DASHBOARD_ADMIN_TOKEN`，点击 **「解锁控制台」**。
3. 填写初始化表单：
   - 设置家庭名称，输入管理员本人的 Google 邮箱（在浏览器本地做 `HMAC-SHA256` 哈希后才发送，**服务端永不保存明文邮箱**）。
   - 生成 **`家庭共享口令（Family Passkey）`**（给全组成员共用）与 **`主号管理密钥（Owner Admin Key）`**（仅管理员本人保管）。
4. **立刻离线备份双密钥**：在 **「密钥箱」** 导出离线密钥备份卡或存入密码管理器。因系统零知识架构，密钥丢失后服务端无法找回。
5. 在 **「密钥箱」** 确认网页双密钥已保存，并按需设定内存自动锁定时间（`15 / 30 / 60 分钟`）。

---

### 第 3 步：添加家庭席位与配置动态弹性配额

1. 进入 **「成员」** 页 → 点击 **「+ 添加 / 编辑席位」**，预先录入最多 **6 名家庭成员**：
   - 填写成员昵称、各自的**独立 Google 邮箱**（本机哈希 + E2EE 加密掩码）、角色（`管理员` / `成员`）及权限策略（`已授权` 允许使用 Antigravity；`受限` 用于仅共享 Google One/YouTube 的家人，防止其误用 AI 配额）。
   - 勾选 5 项家庭服务权益与自定义标签。
2. 配置 **动态弹性配额**（可单席编辑，或点 **「批量配置全组弹性配额」**）：
   - 选择各席位分配模式：
     - **`auto`（自动均分）**：按最大余数法精确合计 `1,000,000 ppm`（如 5 席各 `20%`，6 席为 `4×166,667 + 2×166,666 ppm`）。
     - **`fixed`（固定比例）**：指定固定保底份额（如 `30%`）。
     - **`0% excluded`（不占份额）**：排除不使用 Antigravity 的成员或管理员席位。
   - 按需调整三段阈值（默认：保底 `25%` → 池余 `>= 60%` 放宽至 `35%` → 尾盘 `45m`/`24h` 且池余 `> 50%` 放宽至 `40%`）。
3. 点击 **「预览份额变化」** 核对变更前后占比及受限提醒。
4. 选择生效时机（推荐默认 **「下个周期生效」**，避免打断正在工作的成员；紧急情况可选 **「立即生效」**），保存后核对回执 **「策略已保存，已同步 X/Y 台设备」**。

---

### 第 4 步：签发单设备邀请（分两个渠道发送！）

1. 打开 **「总览」** → 右下角 **「添加设备」**。
2. 展开 **「有效期、批量邀请和指定成员」**，选择成员及有效期（`15 分钟`、`1 小时` 或默认 **`24 小时`**）。
3. 点击 **「生成设备邀请」** 并复制 **`agy-join://v1/...`** 字符串。
   - **每台设备使用独立邀请**（每个邀请只能消费一次）。如果成员有台式机和笔记本两台电脑，请生成 **两份** 邀请。
4. **严格分渠道发送给成员**：
   - 渠道 A（如微信/Telegram）：发送 **`agy-join://v1/...`** 设备邀请。
   - 渠道 B（如短信/电话/当面告知）：发送 **`家庭共享口令（Family Passkey）`**。
   - **严禁发送** `主号管理密钥` 或 `部署管理令牌`。

---

### 第 5 步：日常运维、满池校准与安全升级

- **审批周提额投票**：在 **「投票」** 页（或通过 Telegram/飞书/钉钉/企微/Discord 离线提醒）查看申请者当前用量并表决，急需时主号可点「主号直批」。
- **用量核对与满池校准**：在 **「总览 → 用量核对」** 查看官方已用与插件回传差额：
  - 若「未归因差额」持续存在，请先核实各授权设备是否安装插件并已同步。
  - 在 `Ultra 20x` 等高倍率家庭池中，累计 `>= 4` 段干净样本即自动收敛（最高 `$5,000`），也可点击 **「校准满池基准 ($)」** 手动锁定或恢复自动校准。
- **设备管理与远程刷新**：展开 **「成员」** 详情查看各台设备的版本号（`完整性正常 · v0.8.4`）与最近同步时间；可点「刷新」远程请求设备采集（Cloudflare 走 WebSocket，Node/Docker 走 5 态持久化作业），或对长期闲置旧设备点 **「退役设备」**（保留历史账本）。
- **通知、台账与安全加固**：在 **「通知」** 配置 6 平台零隐私推送；在 **「公约」** 登记入组日期追踪 12 个月冷却期与分摊；在 **「密钥箱」** 按需设定最低插件版本、可信构建白名单，并在移除成员后执行 **「轮换新加密纪元」**。
- **安全升级自托管服务端**：
  1. 升级前**必须同时一致备份主库（`agy-family-control.db` 或 D1 导出）与同级 `do-state` 家庭账本**。
  2. 拉取最新代码（`git pull`），Cloudflare 执行远程 D1 迁移后部署，Docker 执行 `docker compose up -d --build`（自动迁移）。
  3. 请求 `GET /healthz` 确认返回新版本号（`0.8.4`）。

---

## 4. 普通成员（用户）操作步骤

> **开始前请先找管理员领取两样东西**：
> 1. 专属于你这台电脑的一次性 **`agy-join://v1/...`** 设备邀请。
> 2. 通过另一渠道告知的 **`家庭共享口令（Family Passkey）`**。
> *（如果只想单机本地看配额/一键切号，跳过第 4 步即可，0 字节云端上传。）*

### 第 1 步：核对本机前置环境

- **系统**：Windows 10/11、macOS 或 Linux。
- **Antigravity**：已安装 `v2.38+` 并登录你的 Google 账号。
- **Node.js `>= 22.5.0`**（推荐 Node 24 LTS）：
  ```bash
  node -v
  # 需 >= v22.5.0。如未安装：
  # Windows: winget install OpenJS.NodeJS.LTS
  # macOS:   brew install node
  ```

---

### 第 2 步：一键安装插件（免 Git / 免编译，附 SHA-256 校验）

**Windows（PowerShell）：**
```powershell
$base = "https://github.com/Cunningham520/agy-family-control/releases/latest/download"
Invoke-WebRequest -Uri "$base/install-from-release.ps1" -OutFile .\install-from-release.ps1
Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile .\SHA256SUMS.txt

# 核对脚本哈希后自动下载校验并安装：
(Get-FileHash -LiteralPath .\install-from-release.ps1 -Algorithm SHA256).Hash.ToLowerInvariant()
Select-String -Pattern "install-from-release\.ps1" -Path .\SHA256SUMS.txt
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Force
```

**macOS / Linux（Bash）：**
```bash
BASE="https://github.com/Cunningham520/agy-family-control/releases/latest/download"
curl -fsSLO "$BASE/install.sh" && curl -fsSLO "$BASE/SHA256SUMS.txt"

grep "install.sh" SHA256SUMS.txt && (sha256sum install.sh 2>/dev/null || shasum -a 256 install.sh)
bash ./install.sh --from-release --force
```

---

### 第 3 步：确认插件已在 Antigravity 中启用

1. 打开（或重启）Antigravity。
2. 在左侧栏打开 **插件 → 已安装**。
3. 找到 **家庭配额与护栏控制（Family Control）**，点击右侧三个点（`⋮`）：
   - 看到 **「禁用」** 说明**已经处于启用状态**，无需再点。
   - 只有看到 **「启用」** 时才需要点击启用。

![Antigravity 已安装插件与启用状态示意图](./docs/guides/antigravity-zh-CN.png)

---

### 第 4 步：绑定本机到家庭组

1. 确认 Antigravity 当前登录的是你的**家庭组 Google 账号**。
2. 点击左侧栏 **「家庭配额控制」**，切到 **「绑定与安全」** 标签页。
3. 在加入表单中：
   - 粘贴管理员发来的完整 **`agy-join://v1/...`** 设备邀请（已内置同步地址、家庭 ID 和一次性码）。
   - 输入另行收到的 **`家庭共享口令（Family Passkey）`**。*（口令只保存在本机系统凭据库，绝不上传。）*
   - 如需先测网络/代理，可展开「设备名称和连接测试」。
4. 点击一次 **「绑定设备」**。
5. 回到 **「配额」** 页点击 **「刷新配额」**，确认顶部显示 **「家庭共享」** 且已出现官方采样时间与个人限额。

*（命令行备用方式：`node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."`）*

---

### 第 5 步：日常高频用法速查

1. **三种方式随时查额度**：
   - **插件「配额」页**：看云海星盘与 **「整体限额总览（四窗口）」**（同屏对照整池余量与个人进度）。
   - **输入框 1 行状态条**：看模型选择器旁的实时可用状态、上下文 `%` 与生成速度 `tok/s`；点击可展开详情浮层或本机会话统计（含子代理与 TTFT）。
   - **0-Token 快捷指令**：在对话框直接发 `/fc`、`/fc leases`、`/fc doctor`、`/fc open` 或 `/fc help`（**消耗 0 LLM Token**）。
2. **家庭号 / 个人号一键安全切换**：
   - 打开插件 **「账号」** 页或左下角浮动切号卡。
   - 点 **「+ 添加账号」** 备份当前凭据并添加新号（仅存于本机系统凭据库，磁盘零明文邮箱与令牌）。
   - 点击任意保存账号卡片的 **「立即切换」**，插件会自动等宿主进程退出后安全换号并重启。切到**个人账号**后立即进入 **`personal_bypass`（0 字节外发）**；切回家庭号自动恢复同步。
   - Windows 上若窗口关闭两分钟后仍未重开，请先保留[本次切号回执](./docs/07-问题记录与排查.md#windows-切号后窗口关闭但没有自动重开)，手动打开 Antigravity 核对账号。必要时用宿主账号菜单登录，再点「重新检测」。
3. **额度不够用怎么办？**
   - **5 小时份额见底**：点「配额」页或浮层上的 **「本轮破限至 50%」**（每池每 5 小时窗一次，多设备共用），按 4 态回执操作（`可以继续` / `周额度也耗尽` / `已接受，待回读` / `样本过旧，不扣次数`）。
   - **周额度见底**：在 **「群聊投票」→「申请临时提额」** 选池与幅度，附一句加密用途说明发起家庭投票。
   - **单池锁定不停工**：Claude / GPT 锁定时，直接把模型切到 Gemini 即可继续工作。
4. **重任务错峰与核对用量**：
   - 跑 `/swarm` 或 `/goal` 前先看 `/fc leases` 或「同伴重任务运行中」提示，必要时用「排麦预约」或「礼貌接力」。
   - 对个人占比变化有疑问时，点配额卡上的 **「核对这次变化」** 查看零隐私 4 因子明细。

---

### 第 6 步：一键安全升级插件

收到面板顶部或系统的新版提醒后：

1. 打开 **「家庭配额控制」** → 点击版本号旁的 **「检查更新」** → 点击 **「一键更新」**。
2. 等待当前对话结束，插件会自动校验 SHA-256 并在空闲时无缝切换，**完整保留绑定关系、设置与系统凭据库中的多账号备份**。
3. 重开面板核对版本号（`v0.8.4`）并点击 **「刷新配额」**。
   - *若宿主未自动热重载*：到 **插件 → 已安装 → Family Control（`⋮`）** 先点「禁用」，等 3 秒再点「启用」即可（无需卸载）。

---

## 5. 常见问题答疑与排查

<details open>
<summary><strong>A. 设备环境、平台兼容与安装</strong></summary>

- **问：需要什么系统、Node 和 Antigravity 版本？**
  - 支持 Windows 10 (21H2+)/11、macOS 与 Linux，要求 **Node.js `>= 22.5.0`** 与 **Antigravity `2.38+`**。`v0.8.3+` 完整适配 Linux Antigravity `2.42.0`（`antigravity-app`）、`2.x` 独立 IDE 只读共存及 CLI `agy >= 1.5.28`。
- **问：不搭服务器也能用吗？**
  - **可以。** 跳过绑定即为**纯本地单机模式（0 字节外发）**，照常使用本机 4 窗口配额监控、付费积分防误扣、一键切号、0-Token `/fc` 与输入框浮窗/速度统计。
- **问：Linux Remote-SSH 远端一直显示待采样或 `remote_ls_auth_missing` 怎么办？**
  - 远端会话需要宿主传入 `ANTIGRAVITY_LS_ADDRESS` 与 `ANTIGRAVITY_CSRF_TOKEN`（或有效本地连接记录）。请从已登录的 Antigravity 窗口重连 SSH 并在远端运行 `/fc doctor`。详见[远端连接与安装校验排查](./docs/07-问题记录与排查.md#linux-remote-ssh-与安装校验)。
- **问：公司/校园网需要认证代理（`HTTP 407`）能用吗？**
  - **支持。** 外发同步支持 Basic HTTP CONNECT 认证代理与多通配符 `NO_PROXY`；同时本机 `127.0.0.1` 的 LS 与被动 CDP 探测改走直连（`agent: false`），彻底免疫泄漏的环境变量代理劫持。
- **问：一个自托管服务端可以管几个家庭组？**
  - **默认一库一家**（数据库强制单家庭隔离）。如需管理多个家庭，在同一 VPS 上起多个独立容器（独立数据目录、密钥与域名）即可完全隔离。

</details>

<details open>
<summary><strong>B. 隐私边界、数据安全与账号合规</strong></summary>

- **问：插件会上传我的提示词、代码、文件路径或明文邮箱吗？**
  - **绝对不会。** 客户端与服务端双向强制封闭 `z.strictObject()` 校验与 **12 类零外泄禁运清单**（提示词、AI 回复、代码/Diff、路径、Git 信息、明文邮箱、OAuth 令牌、Cookie、系统用户名/主机名、IP、原始会话 UUID、个人账号活动）。你可随时在本机 `outbound-audit.jsonl` 逐字节审查全部外发记录，详见 [PRIVACY.md](./PRIVACY.md)。
- **问：会盗取 Google 登录令牌或导致封号吗？**
  - **不会。** 代码级严守 5 条合规红线：永不外发或跨机分发 OAuth Token / Cookie、不搭反代号池、不改 Antigravity 内部 SQLite 会话库、不做定时空消息抢跑重置、不强杀他人会话。本地一键切号仅在你的系统凭据库内隔离备份。
- **问：装了之后会影响我自己的个人 Google 账号吗？**
  - **不会。** 家庭限额与上报仅对已绑定的家庭账号生效；切到个人号立即进入 **`personal_bypass`（个人直通）**，本机实时显示个人配额且 **0 字节外发**。
- **问：插件有没有用 CDP？会不会改我的桌面快捷方式？**
  - 核心插件层（面板、侧栏、6 事件 Hooks、LS 接口、一键切号、CLI）**100% 零 CDP**，绝不修改 `.lnk` / `.desktop` 快捷方式。仅**可选**的输入框浮窗被动附着已开启的本机回环工作台（邮箱前 3 位掩码），可在「绑定与安全」随时关闭，零核心功能损失。

</details>

<details open>
<summary><strong>C. 配额算法、满池校准与界面读数</strong></summary>

- **问：为什么我的「个人进度 %」和「家庭整池 %」数字不一样？**
  - 两者分母不同。例如你的生效个人上限为整池的 **`25%`**，你用掉了整池的 **`7.5%`**，那么你的个人进度是 `7.5% ÷ 25% = 30%`，此时全家整池可能还剩 `80%+`。`v0.8.4` 在网页和插件端均把 **总池 %** 与 **个人 %** 并排拆清。
- **问：为什么某个窗口显示「未使用（满额）」而没有重置倒计时？**
  - 新周期内全家还没人用过该模型池时，官方返回 `100%` 余量且尚无重置时刻（`window_reset_at_ms = 0`）。`v0.8.4` 明确标注「未使用（满额）」，避免旧版空白 `—` 引起误解。
- **问：什么是「未归因差额」？同组有人没装插件会算到我头上吗？**
  - 个人已用量以本人估算为上限，无法分配的官方消耗保留在**未归因差额**中。迟到的官方读数仍可结算你之前的用量，整池余额也会影响所有成员。
- **问：为什么某池提示「部分设备待同步，当前用量为暂估」？**
  - 同池有其他活跃设备尚未同步最新步骤时，系统会自动暂缓临时个人硬锁以防误锁（受限席位、整池见底、已确认耗尽与防付费积分保护仍照常执行）。全员同步后（`v0.8.4` 已彻底修复 `scan_incomplete = 1` 卡死问题）自动恢复「已核实」。
- **问：`Google AI Ultra 20x` 高倍率池怎么校准满池基准？**
  - 系统在累计 `>= 4` 段干净单人或全员核实样本后自动收敛满池美元基准（初始周 `$800` / 5 小时 `$200`，自动校准上限 `$5,000`）；管理员也可在网页「用量核对 → 校准满池基准 ($)」随时手动锁定或恢复自动校准。
- **问：升级到 `v0.8.4` 后为什么趋势图 Token 总数变成原来的一半？**
  - 旧版曾把同池的 `5h` 与 `weekly` 孪生统计行相加导致显示翻倍 2×（`Q40`）；`v0.8.4` 已做去重修正，现在显示的是准确 **1×** 真实总量。

</details>

<details open>
<summary><strong>D. 提额、拦截、切号、浮窗与异常告警</strong></summary>

- **问：5 小时自助提额和周提额有什么区别？**
  - **5 小时自助提额**：无需投票，每池每 5 小时窗一次直接提至 **50%**（多设备共用）。
  - **周提额**：必须经家庭投票过半（或主号直批）才能生效。两者都仅在当期窗口内有效，窗口重置自动失效。
- **问：点 5 小时自助提额提示「样本过旧」或「周额度也耗尽」怎么办？**
  - **样本过旧（>15 分钟）**：本次不会扣除你的自助提额机会，点「刷新配额」后重试即可。
  - **周额度也耗尽**：此时单提 5 小时依然无法发消息，面板会直接引导你去「申请周提额」，避免白白浪费 5 小时机会。
- **问：Claude 锁定了还能用 Gemini 吗？会自动帮我换模型吗？**
  - **可以，Gemini 池完全不受影响。** 护栏按模型池独立执行，插件只给温和切换建议，**绝不自动降档**。
- **问：为什么设置页或刚打开软件没看到输入框浮窗？浮窗里两个百分比有什么区别？**
  - 浮窗只挂载在已验证的对话输入区（绝不污染设置页或下拉框），按 `Ctrl+N` / `Cmd+N` 打开对话后约 3 秒内自动出现。圆环旁的 `%`（如 `34.8%`）是**当前对话的本机上下文空间占用**，与账号配额 `%` 分开展示。
- **问：绑定报 `HTTP 409`、看到「本地状态校验异常」或旧版「Hook 异常」刷屏怎么办？**
  - **绑定 `HTTP 409`**：每个邀请只能消费一次，先刷新看是否其实已绑定成功，否则找管理员重发一份。
  - **本地状态校验异常 / 更新未完成**：装有企业透明文件加密 / DLP 过滤驱动（`+4096` 字节 `statSync` 加密头）的设备已在 **`v0.8.6+`**（`U29`，[#4](https://github.com/Cunningham520/agy-family-control/pull/4)）全面兼容并消除 `local_seal_key_missing` 误警。若 `v0.8.5+` 一键更新因占用中断，面板会显示温和琥珀色「**更新未完成**」（绝不向家庭组误报篡改）并可点「**重试更新**」或重启 Antigravity 后重试。旧版或仍不匹配时，覆盖安装同版本官方包（保留数据）→ 重新启用插件 → 在「绑定与安全」点「核验并清除误报标记」并刷新，切勿删库或手改文件。
  - **切号强制重启后输入框浮窗消失**：已在 **`v0.8.5`**（`U27`，[#3](https://github.com/Cunningham520/agy-family-control/issues/3)）通过跨平台进程身份核验、60 秒锁心跳 TTL 与切号自动清锁彻底修复。
  - **Hook 异常刷屏 / `已同步 0/N 台设备` 卡住**：均已在 **`v0.8.4`** 彻底修复（`A21`、`Q42`），请同步升级服务端与客户端插件至 `v0.8.6`。
- **问：如何彻底卸载插件或清除云端数据？**
  - **清除云端数据**：在「绑定与安全」发起签名的自擦除（`DELETE /api/v1/agent/self-erase`），原子清除该设备在云端的记录。
  - **Windows 卸载**：`powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"`*（加 `-PurgeData -PurgeCredentials` 同步清理本地状态与插件专用凭据，绝不触碰 Antigravity 本身登录）*。
  - **macOS / Linux 卸载**：`bash ./scripts/install.sh --uninstall`*（加 `--purge-data` 清理本地插件状态）*。

</details>

> **同窗回满与自动校准行为（`v0.8.7`）：** 确认同重置回满后按发生分钟重新划分实时成本（`Q43`），恢复错位的 5 小时窗口（`Q44`），周池兼容 `±60 分钟` 跨端重置漂移（`Q45`），并将可能抬高已有用量的自动向下校准推迟到下个窗口生效（`Q37`）。参见 [v0.8.7 处理规则与验证记录](./docs/07-问题记录与排查.md#v087-同窗回满隔离远期重置恢复与校准防漂移加固)。
>
> 头像行消失时先展开侧栏并检查切号入口开关。切号会重启 Antigravity，请先保存工作。其他账号的缓存信息可能在登录后变化。参见 [A06 头像行和切号](./docs/07-问题记录与排查.md#a06-头像行和切号)。
>
> 个人直通标签表示当前模式，实际余额看模型池读数。官方读数迟到时，停手后仍可能结算你先前的待核对用量。参见 [Q52 同窗重算与个人限额](./docs/07-问题记录与排查.md#q52-同窗重算与个人限额)。
>
> 如果官方周池还没重置，成员周用量却在改价后骤降，请核对设备时钟和事件的周重置点。参见 [Q51 周用量异常回落](./docs/07-问题记录与排查.md#q51-周用量异常回落)。
>
> 更多深度排查请查看 **[完整问题记录与排查](./docs/07-问题记录与排查.md)**、**[完整操作手册](./docs/04-操作手册-功能介绍与已知限制.md)** 与 **[中文图解成员指南 PDF](./docs/guides/member-zh-CN.pdf)**。

---

## 6. 架构透明度、CLI 与开发者构建

| 运行层级 | 工作方式 | 是否使用 CDP | 是否改快捷方式 / 碰凭据 | 离线 / 关闭后表现 |
| :--- | :--- | :---: | :---: | :--- |
| **核心插件层**（MCP App · 侧栏 · 6 事件 Hooks · 本机只读接口 · 系统凭据库切号 · CLI） | 标准用户态零提权，事件驱动，按最近 30 分钟对话步数判断在线 | **否（100% 零 CDP）** | **不改快捷方式；切号仅在进程退出后读写本机系统凭据库** | 可看本机数据、用 `/fc` 与一键切号；家庭同步、投票和群聊需联网 |
| **可选输入框浮窗增强层**（`sidecars/monitor/composer-hud-bridge.mjs`） | 仅被动读取已验证的本机回环 Antigravity 工作台，邮箱前 3 位掩码 | **是（仅本机回环）** | **否（绝不改快捷方式、不读 Cookie 与 OAuth）** | 面板内随时开关，关闭后静默退回核心模式，零功能损失 |

<details>
<summary><strong>点击展开：系统架构图、Monorepo 目录与开发者构建命令</strong></summary>

```mermaid
flowchart TB
    subgraph LocalUser["Windows / macOS / Linux 标准用户态（零管理员权限 · 事件驱动）"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI (v2.38+ / v2.42+)"]
            LS["本机 Language Server（只读读取配额与付费积分）"]
            Logs["本机日志与只读会话快照"]
            NativeUI["原生面板 · MCP App 5 栏控制舱 · Sidecar 侧栏"]
            OptHUD["可选增强 · 输入框配额浮窗（可随时关闭）"]
        end

        subgraph Plugin["agy-family-control 原生插件"]
            Hooks["6 事件 Lifecycle Hooks + 0-Token /fc 指令 + 分池护栏"]
            Core["核心引擎 (packages/core) · 账号隔离 · 弹性配额 · 去重 · 体检"]
            Sidecar["Monitor Sidecar · 系统桌面通知与投票轻弹窗"]
            Crypto["端到端加密与 12 类禁运过滤 · 系统凭据库 · outbound-audit.jsonl"]
            MCP["本地 MCP Server (fc) · 模型工具与面板专用工具"]
        end

        LS <--> Core
        Logs --> Core
        Hooks <--> Core
        Core <--> Sidecar
        Core <--> MCP
        MCP <--> NativeUI
        Sidecar <--> NativeUI
        Sidecar -.-> OptHUD
        Core --> Crypto
    end

    subgraph BypassGate["公私账号隔离边界"]
        Probe{"是否命中已绑定家庭席位？"}
        Silent["个人号 / 未绑定单机 · 0 字节家庭同步外发"]
    end

    Crypto --> Probe
    Probe -->|"未命中"| Silent

    subgraph CloudHub["可选自托管中枢（Cloudflare 免费层 / Docker / Node 22）"]
        SubUI["Web 控制台 (agy.example.com) · 浏览器本地解密 · 严格 CSP"]
        SubAPI["设备同步接口 (agy-api.example.com) · Ed25519 签名校验 + 限流"]
        DO["实时协同层 · WebSocket / 刷新作业 · 180s 租约 · 投票与群聊"]
        DB[("Cloudflare D1 或 Node 22 SQLite · 零明文邮箱 · 零 IP")]
        Notify["零隐私外部提醒 · 6 平台（Telegram / Discord / 飞书 / 钉钉 / 企微 / Webhook）"]
    end

    Probe -->|"命中家庭号"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <--> DB
    DO --> Notify
```

```bash
# 统一 CLI
node ./packages/cli/bin/agy-family-control.mjs status    # 查看配额模式、分池余量与同步状态
node ./packages/cli/bin/agy-family-control.mjs doctor    # 环境体检与 13 项核心文件完整性校验
node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."
node ./packages/cli/bin/agy-family-control.mjs open      # 打开当前家庭 Web 管理后台

# 源码构建、类型检查、版本同步检查、测试与开源隐私门禁
pnpm install && pnpm build && pnpm typecheck && pnpm version:check && pnpm test && pnpm check:oss
```

</details>

---

## 7. 文档索引

| 文档 | 内容说明 |
| :--- | :--- |
| [README.md](./README.md) | English README & full English `v0.8.4` screenshot showcase（英文默认首页） |
| [docs/guides/member-zh-CN.pdf](./docs/guides/member-zh-CN.pdf) · [member-en.pdf](./docs/guides/member-en.pdf) | 图解成员上手指南 PDF（中英文；完整管理员手册由管理员登录看板后下载） |
| [docs/04-操作手册-功能介绍与已知限制.md](./docs/04-操作手册-功能介绍与已知限制.md) | 完整操作手册、升级步骤与已知限制说明 |
| [docs/05-切号与多家庭只读查询.md](./docs/05-切号与多家庭只读查询.md) | 跨平台一键切号、多家庭只读查询与 Node 远程刷新说明 |
| [docs/07-问题记录与排查.md](./docs/07-问题记录与排查.md) | 全量问题记录、故障编号与各版本回归证据 |
| [docs/lan-http.md](./docs/lan-http.md) | 可选局域网直连 HTTP 部署与撤销指南（仅限隔离测试网） |
| [docs/06-ui.md](./docs/06-ui.md) | 云海星衡（Cloud & Tide）界面规范与校验说明 |
| [CHANGELOG.md](./CHANGELOG.md) | 完整版本更新日志 |
| [PRIVACY.md](./PRIVACY.md) | 零知识隐私白皮书、12 类零外泄清单与自擦除机制 |
| [SECURITY.md](./SECURITY.md) | 安全架构、6 层防篡改体系、SLSA 证明与漏洞披露 |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | 开发者贡献指南与 CI 质量门禁 |

---

## 8. 合规红线与免责声明

> **代码级零触碰合规红线**
> 1. 永不提取、导出、跨机分发或云端托管 Google OAuth Token、Refresh Token 或浏览器 Cookie。
> 2. 绝不搭建反代网关、商业拼车号池或无人值守多号轮换调度。
> 3. 绝不改写 Antigravity 内部 SQLite 会话数据库。
> 4. 绝不实现定时发空消息抢跑 5 小时重置窗（`auto wakeup`）。
> 5. 绝不远程强杀他人正在运行的会话，绝不擅自自动降档用户选择的模型。

- 本项目为社区独立开源作品（MIT 协议），与 Google LLC 或 Cloudflare, Inc. 无隶属或背书关系。
- 仅适用于 Google 官方允许的家庭组（最多 6 名成员，各自使用独立家庭邮箱；不支持多人共用同一邮箱）。
- 面板中的等效费用、缓存节省、耗尽预测与重置估算仅供参考，不代表官方计费账单。
