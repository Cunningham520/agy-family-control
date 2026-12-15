# Antigravity Windows 原生扩展机制与 `agy-powertools` 深度技术审计报告

> 历史资料。本文保留当时的设计、版本和验收结果。当前操作、故障处理及下载入口请查阅[维护中的文档](../docs/README.md)。

> **文档编号**：`02-antigravity-mechanisms-and-powertools-audit`
> **审计范围**：`agy-powertools`（v2.20.0 全量源码）、Antigravity 2.x 官方内置规范（Builtin Skills / Official Docs / Builtin Plugins / `sidecar_sdk`）以及 Windows 11 本机运行时实测（CLI / Language Server Connect RPC / SQLite Schema / `transcript.jsonl` / Win32 凭据与目录边界）。
> **目标产品**：`agy-family-control` —— 面向 Windows 平台、准备在 GitHub 开源的原生 Antigravity 家庭配额监控、增量用量上报、预算熔断控制与合规账号管理插件。
> **隐私与开源合规声明**：本报告在审计本机运行时采用严格的 **Zero-PII（零个人敏感信息）** 准则，所有路径均归一化为 `%USERPROFILE%`、`%APPDATA%`、`%LOCALAPPDATA%` 与占位符（如 `<conv-uuid>`、`<pid>`、`<sha256>`），不包含任何真实邮箱、令牌、Cookie、密钥或私人对话内容。

---

## 执行摘要（Executive Summary）：五大颠覆性实测结论

在对 `agy-powertools` 全量模块与 Antigravity Windows 本机运行时做完逐行源码与实测交叉核对后，得出以下直接决定 `agy-family-control` 架构走向的五大核心结论：

1. **彻底告别 CDP 注入！Windows 本机可零侵入、`<15ms` 直连 Language Server 获取官方配额与 AI Credits**：
   `agy-powertools` 为了拿配额，采用了篡改 Windows `.lnk` 快捷方式开启 `--remote-debugging-port=0`、通过 CDP 连接渲染进程、再用 V8 `Debugger.setBreakpoint` 劫持 Closure 闭包读取 React Fiber 内部对象的极高危黑科技。**Windows 本机实测证实**：直接向本机 Language Server 发起 Connect HTTP+JSON 请求（`LanguageServerService/RetrieveUserQuotaSummary` 与 `LanguageServerService/GetUserStatus`，通过环境变量 `ANTIGRAVITY_LS_ADDRESS` 或 `~/.gemini/antigravity/daemon/hub_<pid>.json` 自动发现端口与 CSRF Token），即可在 **15 毫秒内**无损拿到 `gemini-5h`、`gemini-weekly`、`3p-5h`、`3p-weekly` 四大池精确 `remainingFraction`、`resetTime`、订阅档位（`userTier`）以及 `availablePromptCredits` / `availableFlowCredits`（AI Credits 余额）；离线无守护进程时还有官方 CLI `agy.exe usage --json` 兜底。**`agy-family-control` 完全不需要任何 CDP、快捷方式篡改或前端 DOM 注入。**
2. **`auth.json` / `list_plugin_accounts` / `AGY_ACCOUNT` 仅管理插件自身第三方凭证，绝不能管理 Antigravity 主账号**：
   经核对官方内置插件（如 `gdrive` 的 `auth.json` 与包装脚本）及 `plugin.json` v1 Schema，插件账户系统是为插件自带 CLI 访问外部服务（如 Google Drive、Linear、Notion）提供 OAuth2/API Key 托管与多账号前缀选择（`AGY_ACCOUNT=<name>`），与 Antigravity IDE/App 主登录态完全隔离。在需求与架构设计中必须实事求是，不可将主账号切换寄托在 `list_plugin_accounts` 上。
3. **`hooks.json` 原生支持零侵入「0-Token 硬熔断」「零上下文污染 UI 软预警」与「工具参数动态降档」**：
   Antigravity 原生支持 **6 个**生命周期事件（`SessionStart`、`PreInvocation`、`PostInvocation`、`PreToolUse`、`PostToolUse`、`Stop`；注意：**不存在** Claude Code 风格的 `UserPromptSubmit`，对应拦截点为 `PreInvocation`）。且所有 Hook 遵循 **Fail-Open（非零退出码或未知 JSON 字段一律放行）** 铁律——必须以 **`exit 0` + 严格 ProtoJSON（camelCase）** 返回控制指令：`PreInvocation` 可用 `terminationBehavior: "terminate"` 实现大任务/超支前 **0 Token 硬拦截**，或用 `metadata.user_markdown` 注入仅用户可见的 Markdown 软预警；`PreToolUse` 可匹配 `swarm|invoke_subagent|run_workflow` 并通过 `overwrite` 字段将高消耗模型动态降档；`Stop` 可驱动零轮询的增量记账与家庭云端同步。
4. **MCP App UI（`@modelcontextprotocol/ext-apps`）+ 可选 Sidecar 可 100% 替代繁重的独立桌面客户端**：
   利用 Antigravity 原生支持的 MCP App（`text/html;profile=mcp-app`）并在工具 `_meta["com.google.antigravity/ui"].entrypoints` 同时声明 `global`（左侧主导航栏全屏页）与 `aux_pane`（右侧常驻辅助面板），仅凭单个内聚 HTML Bundle 即可在客户端内直接渲染**原生亮/暗主题自适应**的家庭配额大盘、成员在线态与切号向导，且插件启用即生效（无需像 Sidecar 那样首次手动去面板开启）；可选搭配轻量 `sidecar_sdk` 后台守护进程实现 Tab 标题实时电量显示（`setTabTitle`）与后台心跳。
5. **Windows 主账号凭据存储在系统级 Win32 Credential Manager 单槽位（`gemini:antigravity`），文件热替换与同系统用户多 `--user-data-dir` 并发均会导致致命串号（Chimera Credential）**：
   Windows 下 Go `language_server` 将 OAuth Refresh Token 存储在当前 Windows 登录用户的系统凭据管理器固定键 `TargetName = "gemini:antigravity"` 中，并在内存常驻 `oauth2.TokenSource` 刷新器。**不仅运行时热替换文件会被内存刷新器瞬间覆写，即便在同一 Windows 用户下用两个 `--user-data-dir` 同时开两个实例，它们也会在后台互相覆盖同一个系统级 `gemini:antigravity` 凭据槽位！** 开源项目应默认采用「只读身份指纹绑定 + 任务空闲预检 + 官方原生登出/重登向导」（Tier 1），并发双开推荐「Windows 独立本地系统账户 / 独立 WSL2 实例」（Tier 2），仅将「全进程排空后的本地 CredMan 保险箱冷切换」（Tier 3）作为默认关闭的高级本地实验项（严禁任何凭据上云）。

---

## 第一章：`agy-powertools`（v2.20.0）核心实现拆解与经验教训

本章对 `agy-powertools-main` 的顶层配置（`plugin.json`、`hooks.json`、`mcp_config.json`、`install.ps1`）、核心库（`lib/`）、侧边栏守护进程（`sidecars/inspector/`）及测试集（`tests/`）进行逐模块拆解，提炼可复用的工程资产与必须规避的技术债务。

### 1.1 整体形态与安装挂接链路拆解

`agy-powertools` 并非纯粹的受限沙箱插件，而是采用了**「原生插件壳 + Sidecar 守护进程 + CDP 渲染层注入脚本 + Windows 快捷方式补丁」**的混合重型架构：

- **插件清单（`plugin.json`）与目录自动发现**：安装至 `%USERPROFILE%\.gemini\config\plugins\powertools\`。其 `plugin.json` 仅包含元数据字段（`name`、`displayName`、`version`、`description`、`logo`、`suggestedPrompts`），并不在 `plugin.json` 内声明 `hooks` 或 `mcpServers`；根目录下的 `hooks.json`、`mcp_config.json`、`skills/`、`commands/` 由 Antigravity 按约定目录结构自动发现加载，同时在插件目录 / `%USERPROFILE%\.gemini\antigravity\plugins\powertools\`（App Sidecar 发现目录）放置 `sidecars/inspector/sidecar.json`。
- **Windows 安装侵入性（`install.ps1` + `scripts/install.mjs`）**：
  - 安装脚本除了拷贝插件目录、合并 `~/.gemini/antigravity/mcp_config.json` 外，在 Windows 上会主动调用 PowerShell `WScript.Shell` COM 对象扫描并修改用户的桌面与开始菜单 `Antigravity.lnk` 快捷方式，强行追加 `--remote-debugging-port=0` 启动参数，目的是让 Electron 在 `%APPDATA%\Antigravity\DevToolsActivePort` 暴露出 Chromium 远程调试端口。
  - **经验教训**：篡改用户系统 `.lnk` 快捷方式并开启全局 Chromium 调试端口在开源安全审计中属于高敏感行为（极易触发 Windows Defender / 企业 EDR 告警，且随客户端自更新覆盖快捷方式而静默失效）。`agy-family-control` 必须做到 **100% 遵循标准 `agy plugin` 目录规范安装，零快捷方式修改、零启动参数注入**。

### 1.2 配额采集（5h / 7d / AI Credits）与容量反推引擎拆解

`agy-powertools` 的配额子系统分为**「前端采集层（高危黑科技）」**与**「后端纯算法状态机（高价值资产）」**两层，二者价值截然相反：

#### （1）采集层（`lib/native-host.mjs`、`lib/native-scope-bridge.mjs`、`lib/native-client.js`）—— 应彻底规避的黑科技
- **工作机理**：`sidecars/inspector/main.mjs` 读取 `%APPDATA%\Antigravity\DevToolsActivePort`，通过 WebSocket 连接渲染页面的 CDP 接口注入 `native-bindings.js` / `native-client.js` / `native-ui.js`。
- **V8 调试器破壳（`lib/native-scope-bridge.mjs`）**：由于 Antigravity 2.39.0+ 将渲染层前端打包进了 Closure Compiler 匿名 IIFE 闭包中，全局变量不再暴露 React 状态。`powertools` 竟然通过 CDP 发送 `Debugger.enable` 与 `Debugger.setBreakpointByUrl` / `globalThis.createFileRoute` 一次性断点，在调用栈暂停瞬间执行 `Debugger.evaluateOnCallFrame` 窃取闭包内部的模块引用，进而挂载到 `cloudCodeService.retrieveUserQuotaSummary(forceRefresh)`、Redux `modelQuotaApi.queries.all.data` 与 `userStatus` 上。
- **致命脆弱性**：Closure 编译产物函数签名、路由初始化时机或客户端 CSP 一旦微调，整套断点破壳立即崩溃（源码中充斥着针对 2.31、2.37、2.39 各小版本的修补分支），且挂接 V8 `Debugger` 会带来渲染卡顿风险。**由于我们已实测打通本机 Language Server 直连 Connect RPC（详见 §2.3），此采集层应 100% 废弃。**

#### （2）算法层（`lib/quota.mjs`、`lib/account-helpers.mjs`、`tests/wave3-quota-ui.test.mjs`）—— 极具借鉴价值的纯逻辑设计
剥离 CDP 采集后，`lib/quota.mjs` 对配额数据的建模与边界防御非常成熟，强烈建议在 `agy-family-control` 中吸收其思想：

1. **三池归一化模型（Pool Mapping）**：
   - `gemini` 池：映射官方 `gemini-5h`（5 小时滚动窗口）、`gemini-weekly`（7 天周窗口）及 `Orchestrator` 模型桶。
   - `claude` 池（第三方前沿模型池）：映射官方 `3p-5h` 与 `3p-weekly`（涵盖 Claude Sonnet/Opus 与 GPT 系列）。
   - `argon` 池：预留专项实验模型桶。
2. **增量分段容量反推与「远端消耗缺口隔离（`hasRemoteGap`）」**：
   - 官方接口只返回剩余比例 `remainingFraction`（`0.0 ~ 1.0`），不直接公布每个池对应的美元或绝对 Token 上限。`lib/quota.mjs` 在每次采集点写入增量 Checkpoint `(timestamp, remainingFraction, cumulativeCostUsd, cumulativeTokens, cumulativeRequests)`。
   - 当相邻采样点满足有效跌落阈值（`segDelta >= 0.01` 即消耗至少 1%，且本机同期请求数 `segReqs >= 3`）时，用 `estimateUsd = segCost / segDelta`、`estimateTokens = segTokens / segDelta` 反推该账号满配额对应的等效美元/Token 容量。
   - **家庭共享场景的关键防线**：当检测到配额比例大幅下降（`delta >= 1%`），但本机 SQLite 同期记录的请求数为 `0` 时，标记 `hasUnmeasuredDrop = true` / `hasRemoteGap = true`（代表**另一台设备上的家庭成员消耗了配额**），将该段从本机单价校准样本中剔除，防止把别人的远端消耗算成本机单次请求单价暴涨！这一机制对 `agy-family-control` 的多成员共享号容量估算至关重要。
3. **离线快照不可变原则（`likelyReset`）**：
   - 持久化在 `quota-snapshots.json` 中的历史快照，即使当前系统时间已跨过 `resetTime`，**绝不在磁盘上把旧的 `remainingFraction` 伪造改写为 `1.0`**，而是保留最后一次真实观测值并在派生视图标记 `likelyReset: true`，直到下一次在线 RPC 真正返回重置后的新周期数据。
4. **7 天周配额匀速领航模型（`weeklyPaceSummary`）与燃烧曲线（`buildBurnCurveSparkline`）**：
   - 根据 `resetTime` 倒推 168 小时周期起点，计算当前已过时间占比与剩余配额占比的差值，输出五档节奏状态（`untouched` 未动用 / `early` 周期初段观察期 / `steady` 匀速健康 / `fast` 消耗过快预警 / `surplus` 结余充裕）、每日安全可用配额比例（`dailyBudgetFraction`）与预计耗尽剩余天数（`projectedDaysLeft`）。
   - 燃烧曲线对采样点做单调三次贝塞尔插值，并在检测到 `>= +15%` 的正向跳变（窗口重置）时自动分段切片，避免跨重置周期画出失真折线。
5. **切号瞬态防串账守卫（`accounts.canRecordQuota`）**：
   - 在将配额快照写入某账号名下前，强制校验「当前系统凭据邮箱 === 当前守护进程回报邮箱（`confirmedQuotaEmail`）」且 `pendingSwitch === false`，彻底杜绝切号过渡期把 A 账号的残余配额记到 B 账号头上。

### 1.3 会话 Token / Turn 用量统计与 SQLite 只读安全模式拆解

`agy-powertools` 的本地离线记账核心位于 `lib/protobuf.mjs`、`lib/database.mjs`、`lib/session-parser.mjs`、`lib/safety-monitor.mjs` 与 `lib/analytics.mjs`：

- **41 行零依赖 Protobuf 解码器（`lib/protobuf.mjs`）+ 会话库解析（`lib/database.mjs`）**：
  - 扫描 `%USERPROFILE%\.gemini\antigravity\conversations\*.db`（以及 CLI 的 `antigravity-cli\conversations\*.db`）。
  - 从 `gen_metadata` 表的 `data` Blob（`CortexStepGeneratorMetadata`）精确解码每次模型调用的：`inputTokens`、`cacheReadTokens`、`outputTokens`、`thinkingTokens`、`responseTokens`、`modelEnum` / `modelName` / `responseModel`、`role`（`planner` 主推理或 `execution` 工具/子步骤）、`apiProvider`、`serviceTier`、`requestId`、`retries`（重试次数）、`retryErrors`、`ttftMs`（首字延迟）、`streamingMs` 以及 `context.categories`（上下文占用分类，被 `tests/session-context-limit.test.mjs` 用于监控 1M 上下文窗口水位）。
  - **隐藏的上下文压缩（Compaction）Token 捕获**：当长对话触发自动压缩（`/compact` 或自动截断）时，Language Server **不会**向 `gen_metadata` 写入记录，而是写入 `steps` 表中 `step_type = 23`（`CHECKPOINT`）的 `metadata` Blob（字段 `9` / `28.2`）。`database.mjs` 专门补齐了 `step_type = 23` 的 Token 提取，避免长会话漏算 10%~25% 的后台压缩消耗。
  - **隐私剥离警示**：`database.mjs` 同时解析了 `trajectory_metadata_blob`（`id = 'main'`）中的工作区路径、Git 仓库名与分支名用于本地按项目统计。**在 `agy-family-control` 中，此类工作区/Git 元数据必须严格限制在本机展示，严禁进入任何家庭同步上报载荷！**
- **教科书级 Windows SQLite 无锁只读打开方案（`openReadOnlyDatabase`）**：
  - 在 Windows 上，Go `language_server` 正以 WAL 模式高频写入活跃会话的 `.db` 文件。如果插件直接用默认只读模式打开 SQLite，SQLite 仍会尝试在同目录创建/映射 `-shm` 共享内存锁文件，极易与主进程产生 `SQLITE_BUSY` 甚至文件句柄死锁。
  - `lib/database.mjs` 的做法堪称典范：
    1. 若目标 `.db` 没有活跃 `-journal` 且 `-wal` 不存在或为 `0` 字节（历史冷会话），使用 `file:<path>?mode=ro&immutable=1` 零拷贝打开，并在读取前后校验文件的 `dev:ino:size:mtime:ctime` 指纹未变（若期间刚好被唤醒写入则丢弃重读）。
    2. 若目标 `.db` 存在非空 `-wal`（正在进行中的活跃会话），**绝不直接挂接原路径锁**，而是先将 `.db` 与 `-wal` 快速拷贝至 `%TEMP%\agy-ro-db-<random>\` 临时快照目录（设单库 `64 MiB`、单轮扫描 `128 MiB` 熔断上限）再在快照上合并读取，读毕立即清理临时文件。
  - **结论**：这一只读快照策略在 Windows 下 100% 消除了对 Antigravity 主进程的锁干扰，值得 `agy-family-control` 原样吸收（并配合 §2.5 实测发现的纯文本 `transcript.jsonl` 组成双轨引擎）。
- **后台安全审查（Safety Monitor）隐藏调用与 429 归因（`lib/safety-monitor.mjs`）**：
  - 通过增量读取 `%APPDATA%\Antigravity\logs\language_server.log`（及 CLI 日志），识别后台安全分类器模型（Stage 2 `sir_flash_lite`、Stage 3 `severe_internal_risks_agy`）的静默调用以及 `RESOURCE_EXHAUSTED (429)` 限流错误码。这解释了“为什么用户没发几句话但请求计数或 429 触发了”的疑难问题，可作为本地诊断参考（严禁读取或上传日志中的路径与文本）。
- **防删库丢账双层缓存（`lib/analytics.mjs`）**：
  - 维护按文件 `mtime/size` 索引的 `db-events-cache.json`，以及保留 90 天 / 20,000 条聚合账单记录的 `usage-history-cache.json`。即使用户执行了 `agy conversations clean` 清理旧 `.db` 释放磁盘，历史累计消耗也不会归零。

### 1.4 跨设备用量同步（`usage-sync` 与 `webdav-sync`）拆解与缺陷评估

- **`lib/usage-sync.mjs`（共享文件夹同步）**：
  - 采用**每设备独立单文件（`device-<deviceId>.json`）+ 临时文件原子重命名**的无锁架构，天然避免了多台电脑通过网盘（OneDrive / Google Drive / Syncthing）同步同一文件时的写入冲突；内置 `contentSig` 内容签名去重、`assertNoSymlinkAncestors` 祖先目录符号链接穿透防御，以及 `privacyMode`（将会话 ID 转为 `anon-<sha256>`，剔除项目名与错误详情）。
  - **为何不适合直接照搬到 `agy-family-control` 云端架构**：① 它即便开启 `privacyMode` 仍明文输出 `accountEmail`；② 每次全量导出最多 20,000 条逐请求明细 JSON（单设备可达数 MB），若高频上传至 Cloudflare Workers + D1 会迅速耗尽免费写入行配额；`agy-family-control` 应改为**「本地保留明细 + 云端仅增量上报匿名邮箱哈希（`HMAC-SHA256`）的时间窗聚合桶（Rollup Delta）与最新配额快照」**。
- **`lib/webdav-sync.mjs`（WebDAV 元数据同步）**：
  - 亮点在于使用 `SHA-256(email)` 作为账号主键同步备注/标签/分组，云端不落明文邮箱，且设计了「预览 Diff Token -> 确认执行 -> 本地回滚日志（Rollback Journal）」的安全状态机，这一 `HMAC/SHA-256` 盲化主键思想非常适合家庭服务端。

### 1.5 UI 挂接、运行时控制与 Windows 避坑实战经验

- **UI 挂接（`sidecars/inspector/` + `lib/sidecar-ui.mjs` + `lib/native-ui.js`）**：
  - `powertools` 一方面注册了官方标准的 `sidecar.json`（`has_web_ui: true`，在右侧辅助栏渲染 Web 仪表盘），另一方面又用 CDP 往 Antigravity 主窗口顶栏/状态栏强行插入自定义 DOM 节点（`native-ui.js`）。后者属于随时会因主程序 React 重绘或 DOM 结构调整而破碎的侵入式补丁，`agy-family-control` 应只走官方原生 UI 容器（MCP App + 标准 Sidecar Pane）。
- **运行时控制与进程唤醒（`lib/runtime-control.mjs`、`lib/external-wakeup.mjs`、`scripts/telemetry-hook.mjs`）**：
  - `telemetry-hook.mjs` 挂在 `hooks.json` 的全部 6 个事件上，证明利用 `Stop` / `PostInvocation` 做事件驱动采集延迟极低。
  - `external-wakeup.mjs` 利用环境变量 `$ANTIGRAVITY_AGENTAPI_EXE` 直接以 `shell: false` 调用官方内置 `agentapi send-message --title <title> <conversationId> <content>` 唤醒会话，规避了 Windows `.bat`/`.cmd` 参数注入漏洞。
- **Windows 非 ASCII 用户名路径（中文用户名等）重大避坑经验（`lib/lifecycle.mjs`）**：
  - 源码与 `tests/windows-launcher.test.mjs` 记录了两个极易踩坑的 Windows 真实 Bug：
    1. **Node.js 24 在含非 ASCII 字符的 `%USERPROFILE%` 下执行递归 `fs.rmSync(..., {recursive: true})` / `fs.cpSync` 存在底层路径编码崩溃问题**：`lifecycle.mjs` 专门封装了基于基础原语 `unlinkSync` / `rmdirSync` / `copyFileSync` 的递归替代函数，并附带针对 Windows 杀毒软件/索引器句柄占用的 `EPERM` / `EBUSY` / `EACCES` 指数退避重试。
    2. **`%APPDATA%\Antigravity\bin\agy-node.cmd` 在特殊字符用户路径下批处理转义失败**：执行 Hook 或 MCP 脚本时，优先探测纯 ASCII 系统路径下的 `node.exe`（如 `C:\Program Files\nodejs\node.exe`）或直接调用二进制可执行文件，避免嵌套多层 `.cmd` 包装器。

### 1.6 `agy-powertools` 技术资产分类裁决总表

| 模块 / 技术手段 | `agy-powertools` 实现位置 | 稳定性定性 | `agy-family-control` 架构裁决 |
| :--- | :--- | :--- | :--- |
| **CDP 远程调试 + `.lnk` 快捷方式改写 + V8 断点破壳** | `install.ps1`, `native-host.mjs`, `native-scope-bridge.mjs`, `native-client.js` | 🔴 **极度脆弱 / 高危黑科技**（每次客户端小版本升级易断、触发杀软告警） | **彻底废弃**。改用 §2.3 实测验证的本机 Language Server Connect HTTP+JSON 直连 RPC + `agy usage --json` CLI 兜底。 |
| **主界面 DOM 强行注入状态条** | `lib/native-ui.js` | 🔴 **极易断裂补丁** | **彻底废弃**。改用原生 **MCP App**（`global` + `aux_pane` + 内联卡片）与可选 Sidecar `setTabTitle`。 |
| **同 Windows 用户下热切/覆盖系统凭据并强杀进程树** | `lib/accounts.mjs`, `lib/credential-vault.mjs`, `lib/relaunch-worker.mjs` | 🟠 **高风险操作**（存在后台进程未排空导致 Chimera 串号风险） | **默认禁用**。主推 Tier 1（零凭据修改 + 空闲预检 + 官方登出向导）与 Tier 2（独立 Windows 用户隔离）；Tier 3 冷切换仅作默认关闭的纯本地高级实验开关。 |
| **三池配额映射 + `hasRemoteGap` 远端消耗隔离 + `weeklyPaceSummary` 7d 匀速领航** | `lib/quota.mjs`, `lib/account-helpers.mjs` | 🟢 **高价值纯算法资产**（无外部耦合，完美契合家庭共享号场景） | **直接借鉴并升级**。融入家庭多成员预算配额、AI Credits 监控与 `canRecordQuota` 防串账守卫。 |
| **Windows SQLite `immutable=1` / `%TEMP%` WAL 快照无锁只读模式** | `lib/database.mjs` (`openReadOnlyDatabase`) | 🟢 **平台级最佳实践**（彻底消除 Windows 文件锁冲突） | **核心采纳**。与纯 JSON 的 `transcript.jsonl` 组成双轨用量采集器（优先读 JSONL，按需无锁读 SQLite 补齐 Thinking/压缩 Token）。 |
| **90 天滚动聚合历史缓存（防清理会话丢账）** | `lib/analytics.mjs` | 🟢 **高价值工程设计** | **采纳并轻量化**。按小时/模型/匿名账号哈希本地归档，向 Cloudflare 仅发增量聚合桶。 |
| **Windows 非 ASCII 路径原语重试封装** | `lib/lifecycle.mjs` | 🟢 **Windows 必备防坑实践** | **全量采纳**。确保中文/特殊字符 Windows 用户名下 100% 稳定运行。 |

---

## 第二章：Antigravity 原生扩展机制全景矩阵（Windows 实测核对）

本章所有结论均对照官方内置技能文档（`agy-customizations`、`plugin`、`mcp-app-development`、`antigravity_guide`、`conversations`、`ui-plugin-navigation`、`automation`）、在线规范文档（`antigravity.google/docs/*.md`）以及当前 Windows 11 机器上的真实运行态进行了实测验证。

### 2.1 Plugin Manifest & Packaging (`plugin.json`) 与账号 Provider 真实适用边界

#### （1）标准插件目录结构、生命周期与数据持久化
- **官方 Schema 与校验工具**：
  - `plugin.json` 遵循 `$schema: "https://antigravity.google/schemas/v1/plugin.json"`。
  - Windows 本机实测 `agy.exe plugin validate --strict <path>` 可对清单格式、组件引用路径做离线静态校验（可纳入 GitHub Actions CI 门禁！）。
- **安装位置与持久化变量**：
  - 用户级插件标准安装目录：`%USERPROFILE%\.gemini\config\plugins\agy-family-control\`（工作区级为 `<workspace>\.antigravity\plugins\`，家庭配额插件应始终采用**用户级全局安装**以跨所有项目生效）。
  - 插件状态管理：在客户端 `Plugins Manager` 中支持一键启用（Enable）、禁用（Disable）、卸载（Uninstall），配置记录于 `%USERPROFILE%\.gemini\config\config.json`（**注意**：严禁插件自行暴力覆写 `config.json`）。
  - **官方跨版本持久化目录 `${PLUGIN_DATA}`**：实测解析路径为 `%USERPROFILE%\.gemini\antigravity\plugin_data\agy-family-control\`。**插件升级或重装时插件代码目录会被替换，但 `${PLUGIN_DATA}` 会被完整保留！** 因此本地配额快照、增量同步游标（Watermark）、家庭服务器绑定配置与本地账单归档必须 100% 存放在 `${PLUGIN_DATA}` 下，绝不能写在插件源码目录内。
- **`plugin.json` 合法字段与根目录约定自动发现（`agy plugin validate --strict` 实测红线）**：
  - `plugin.json` **仅用于声明插件元数据**（如 `name`、`displayName`、`version`、`description`、`logo`、`suggestedPrompts` 等）。**严禁在 `plugin.json` 中写入 `"hooks"`、`"mcpServers"`、`"skills"`、`"commands"` 或 `"auth"` 等顶层字段**——实测执行 `agy.exe plugin validate --strict` 会直接将这些字段判定为未知字段报错拒绝（`exit 1`，`unknown field ... is ignored`）！
  - Antigravity 采用**根目录约定自动发现（Auto-Discovery by Convention）**挂载原生组件：
    - `<plugin_root>/hooks.json`（必须位于插件根目录，原生加载器不会暂存子目录 `hooks/hooks.json`）
    - `<plugin_root>/mcp_config.json`（插件启用后**立即自动随会话/面板拉起**，支持 `${PLUGIN_ROOT}` 与 `${PLUGIN_DATA}` 变量替换；注意 MCP Server 键名应使用短名如 `"fc"`，避免拼接后的 `mcp_<plugin>_<server>_<tool>` 前缀过长触发 `--strict` 26 字符工具名告警）
    - `<plugin_root>/skills/`、`<plugin_root>/rules/`、`<plugin_root>/agents/`、`<plugin_root>/sidecars/`
    - `<plugin_root>/auth.json`（第三方 CLI 服务凭证托管映射表 `{"providers": {"<id>": {...}}}`，见下条甄别）

#### （2）实事求是甄别：`auth.json`、`list_plugin_accounts` 与 `AGY_ACCOUNT` 到底管什么？
为了彻底厘清“能否用官方 `list_plugin_accounts` / `AGY_ACCOUNT` 管理 Antigravity 主账号”，我们直接核查了官方已安装插件 `%USERPROFILE%\.gemini\config\plugins\gdrive\` 的 `plugin.json`、`auth.json` 与 CLI 包装脚本（零敏感信息读取配置结构）：

1. **真实机制还原**：
   - `auth.json` 定义的是**该插件自身访问外部第三方 API 所需的认证提供方（Auth Providers）**（例如 Google Drive 插件声明 `google` OAuth Scopes 并绑定 `clis: ["gdrive"]`；或自定义插件声明访问某外部 SaaS 的 OAuth2 / API Token）。
   - 用户在 Plugins Manager 卡片上点击“Sign in / Add account”时，连接的是该插件声明的外部 Provider 账号；Agent 调用 `list_plugin_accounts` 看到的是这些第三方插件账号的登录状态与标签（如 `personal`、`work`），并在沙箱执行该插件关联 CLI 时通过环境变量前缀 `AGY_ACCOUNT=<account_name>` 切换注入给该 CLI 的凭据。
2. **硬性技术边界裁决**：
   - **`list_plugin_accounts` / `AGY_ACCOUNT` 绝对无法读取、托管或切换 Antigravity IDE / Desktop 主程序的 Google 登录主账号（`gemini:antigravity`）！** 主账号由底层 Go `language_server` 与 Electron 宿主在系统级管理，不在任何插件的 `auth.json` 作用域内。
   - **但它对 `agy-family-control` 另有一个妙用**：`agy-family-control` 连接**自建 Cloudflare 家庭配额中心（Family Control Server）**所需的 `Family Join Token / Member API Key`，既可以存在 `${PLUGIN_DATA}/config.json`（通过 MCP App 设置界面录入），也可以利用插件 `auth.json` 托管家庭中心凭证，从而避免明文散落在工作区！

---

### 2.2 Lifecycle Hooks (`hooks.json`) 全景协议与零侵入预算熔断/预检验证

经交叉核查 `agy-customizations/docs/hooks.md`、在线文档 `https://antigravity.google/docs/hooks.md` 以及 `agy-powertools/scripts/telemetry-hook.mjs`，Antigravity 的 Hook 协议与 Claude Code 有本质差异，**任何照搬 Claude Code `exit 2` 阻断或 `UserPromptSubmit` 事件名的实现都会在 Antigravity 上静默失效！**

#### （1）Windows 下 Hook 执行环境与「Fail-Open 铁律」
- **触发覆盖面**：同时覆盖 **Antigravity Desktop App**、**Antigravity CLI (`agy`)** 与 **Antigravity IDE** 三端。
- **执行方式与 `hooks.json` 结构规范**：
  - `hooks.json` 顶层键必须是**具名 Hook ID**（如 `{"agy-family-control": { ... }}`，而非 Claude Code 的 `{"hooks": { ... }}`）。其中 `SessionStart`、`PreInvocation`、`PostInvocation`、`Stop` 采用 **Flat（扁平 Handler 数组）** `[{"type": "command", "command": "node ./dist/hooks/hook-runner.mjs", "timeout": 5}]`；仅 `PreToolUse` 与 `PostToolUse` 采用 **Grouped（带 `matcher` 与 `hooks` 包装）** `[{"matcher": "swarm|invoke_subagent|run_workflow", "hooks": [...]}]`。
  - Windows 下由 Language Server 通过 `cmd /c <command>` 同步拉起子进程，工作目录（CWD）固定为 `<plugin_root>`，环境变量自动注入 `PLUGIN_ROOT` 与 `PLUGIN_DATA`（注意：`${PLUGIN_ROOT}` **不会**在 `command` 字符串内做模板展开，因此脚本路径必须写成相对 `<plugin_root>` 的 `./...`），通过 `stdin` 传入单行 JSON，读取 `stdout` JSON。
- **⚠️ 铁律一（Fail-Open 失败放行）**：如果 Hook 进程返回**任何非零退出码（例如 `exit 1` 或 `exit 2`）**、超时、或输出的 JSON 含有 ProtoJSON Schema 未定义的未知字段（例如误写 Claude Code 的 `additionalContext`，见官方 `hooks.md` 明确警示），Language Server 会将其视为反序列化故障，记录错误日志并**直接放行原操作（Fail-Open）**！所有拦截、阻断、改写指令**必须以退出码 `0` 正常退出**，并输出严格符合 camelCase ProtoJSON 规范的 JSON。
- **⚠️ 铁律二（不存在 `UserPromptSubmit`）**：Antigravity 仅支持以下 **6 个精确事件名**。用户提交 Prompt 后的首轮拦截必须挂载在 **`PreInvocation`** 上（通过输入字段 `invocationNum === 0` 识别用户输入后的首轮模型调用，并可读取公共输入字段 `lastUserInput` 识别是否包含 `/goal`、`/swarm` 等高消耗指令意图）。

#### （2）6 大原生 Hook 事件输入 / 输出 Schema 与配额控制能力全景表

所有事件输入均包含公共基础字段（严格 camelCase）：`conversationId`（当前会话 UUID，子代理/Swarm Worker 为各自独立 `conversationId`；注意**不是** `sessionId`）、`workspacePaths`、`transcriptPath`（当前会话 `transcript.jsonl` 绝对路径）、`artifactDirectoryPath`（`~/.gemini/antigravity/brain/<conversationId>`）、`modelName`、`lastUserInput`、`hookEventName`、`cwd`。

| Hook 事件名 | 触发时机 | 关键专属输入字段 (camelCase) | 合法输出 JSON Schema (`exit 0`) | 在 `agy-family-control` 中的核心用途 |
| :--- | :--- | :--- | :--- | :--- |
| **`SessionStart`** | 新会话初始化时触发一次 | 公共系统元数据字段（`conversationId`, `workspacePaths`, `transcriptPath`, `artifactDirectoryPath`, `modelName` 等） | `{"injectSteps": [...]}` 或 `{}`（严禁输出未知键 `additionalContext`） | **会话级家庭状态预热**：后台刷新一次本机 `<15ms` 配额快照；若当前家庭共享号处于「红线枯竭」或「其他家庭成员正在跑重型 Swarm 独占租约」，可通过 `injectSteps` 注入启动提示或点亮面板告警。 |
| **`PreInvocation`** | **每次调用大模型推理前**（`invocationNum: 0` 即用户刚提交消息尚未消耗任何模型 Token 时！） | `invocationNum`, `initialNumSteps`（配合公共字段 `lastUserInput`） | `{"injectSteps": [...], "terminationBehavior": "" \| "terminate"}`（严禁输出 `additionalContext`） | **★ 核心熔断与软预警咽喉**：<br>1. **0-Token 硬熔断**：当家庭日/周配额触及硬上限、账号被锁定时，返回 `injectSteps: [{"errorMessage": {"userMessage": "..."}}]` + `"terminationBehavior": "terminate"`，**在发出 API 请求前直接终止本轮推理，消耗 0 Token**！<br>2. **长任务（`/goal`、`/swarm`）启动前额度预检**：当 `invocationNum === 0` 且检测到 `lastUserInput` 发起长任务而 5h 窗口剩余 `< 20%`（或 AI Credits 即将扣费）时，立即拦截或弹出预警。<br>3. **零上下文污染 UI 软预警**：注入 `systemMessage: {"systemMessage": "", "metadata": {"user_markdown": "⚠️ 家庭 5h 配额仅剩 15%..."}}`，用户聊天界面显示醒目 Markdown 横幅，而 `systemMessage` 为空字符串，**不消耗也不污染大模型上下文 Token**！（注：需读取 `hub_<pid>.json` 校验 `lsVersion >= 2.38` 后启用 `metadata`，`< 2.38` 时降级为 `{}` 仅侧栏提示或不含 `metadata` 的 `systemMessage`，并用 `artifactDirectoryPath/scratch/` 记录防抖标记避免每轮重复刷屏）。 |
| **`PreToolUse`** | 模型决定调用工具、实际执行该工具前（Grouped 结构，支持 `matcher` 正则过滤） | `toolCall: { id, name, args }`, `stepIdx`（注意**不是** `toolName`/`toolInput`） | `{"decision": "allow" \| "deny" \| "ask" \| "force_ask", "reason": "...", "permissionOverrides": [...], "overwrite": {...}}` | **★ `/swarm` 与子代理扇出精确护栏**：<br>配置 `"matcher": "swarm\|invoke_subagent\|run_workflow"`（零日常文件读写性能损耗！）：<br>1. **拦截高并发扇出**：当 `toolCall.name === "swarm"` 且 `toolCall.args.action === "add"`（例如一次试图派生 `n: 5` 个 Opus Worker），若家庭剩余配额低于安全阈值，返回 `"decision": "ask"`（弹窗请用户确认）或 `"deny"`（阻止扩编并说明剩余配额）。<br>2. **无感自动降档（`overwrite`）**：`overwrite` 支持对 `toolCall.args` 顶层字段做浅合并！在家庭「省流模式」下，若子代理/Swarm 未指定低成本模型或请求了高消耗模型，可自动覆盖 `overwrite: {"model": "..."}` 或限制并发数。 |
| **`PostToolUse`** | 工具执行完毕返回后（Grouped 结构） | `toolCall: { id, name, args }`, `stepIdx`, `error`（失败时存在；无原始结果输入） | `{}` 或 `{"overwriteResult": "..."}`（严禁输出 `additionalContext`） | 可选监控 `swarm` Worker 增减调用（`toolCall.args.action === "add" \| "kill"` 且无 `error`），实时更新家庭面板上的「当前活跃并行代理数」。 |
| **`PostInvocation`** | 工具调用轮次完成后、下一轮推理前 | `invocationNum`, `initialNumSteps`（与 `PreInvocation` 相同） | `{"injectSteps": [...], "terminationBehavior": "" \| "force_continue" \| "terminate"}` | 长循环任务（如 `/goal` 连续数十轮 `invocationNum > 15`）中途配额跌破红线时的**中途紧急刹车（`"terminate"`）**。 |
| **`Stop`** | 本轮 Agent 执行流结束准备停机进入空闲（Idle）时 | `executionNum`, `terminationReason` (`NO_TOOL_CALL`, `MAX_INVOCATIONS`, `MAX_TOKEN_BUDGET_EXCEEDED`, `ERROR`, `USER_CANCELED`, `TERMINAL_CUSTOM_HOOK` 等), `error`, `fullyIdle`, `continuationActive` | `{}`（放行停机）或 `{"decision": "continue", "reason": "..."}`（阻止停机继续循环；注意**不是** `"block"`） | **★ 事件驱动增量上报最佳锚点**：每次对话回合自然结束（`fullyIdle === true`）时输出 `{}` 立即放行 UI，同时以 detached/异步非阻塞方式触发一次：读取本轮新增 Token + `<15ms` 刷新最新配额余量 + 向 Cloudflare 家庭中心推送增量 Delta + 释放家庭共享号忙碌租约！ |

> **实测可行性结论**：问题单中询问的「能否利用 Lifecycle Hooks 实现零侵入配额熔断 / 软预警 / 增量用量上报 / `/goal` & `/swarm` 启动前额度预检」——**答案是 100% 可以，且比轮询架构响应更快、开销更低、零 Token 浪费！** 唯一需要注意的性能红线是：`PreInvocation` 在同步路径上，脚本应只读取 `${PLUGIN_DATA}/quota-state.json` 本地内存/磁盘缓存（耗时 `< 20ms`），绝不在 `PreInvocation` 同步阻塞等待外网 Cloudflare HTTP 请求。

---

### 2.3 Windows 本机配额与账户状态直连协议实测（零 CDP 重大突破）

在本次 Windows 本机实测中，我们彻底验证了一条**无需 CDP、无需破解前端闭包、完全基于 Antigravity 本地 Language Server 标准 Connect HTTP+JSON 协议**的配额与 AI Credits 采集链路：

#### （1）本地 Language Server 服务自动发现机制（双通道）
1. **通道 A（MCP Server / Sidecar 环境变量直注 —— 零配置首选）**：
   Antigravity 启动插件的 MCP Server 或 Sidecar 进程时，会自动在环境变量注入：
   - `ANTIGRAVITY_LS_ADDRESS`（或 `http://127.0.0.1:<httpPort>`）
   - `ANTIGRAVITY_CSRF_TOKEN`
2. **通道 B（Hook 脚本 / 独立诊断进程守护文件发现）**：
   扫描 `%USERPROFILE%\.gemini\antigravity\daemon\hub_<pid>.json`。Windows 实测该 JSON 结构固定包含以下 5 个字段（已脱敏）：
   ```json
   {
     "pid": 12345,
     "httpsPort": 51000,
     "httpPort": 51001,
     "lsVersion": "2.39.0",
     "csrfToken": "<uuid-csrf-token>"
   }
   ```
   只需校验 `pid` 进程存活且 `GET http://127.0.0.1:<httpPort>/healthz` 返回 `200 OK`，即可定位当前活跃 Language Server。

#### （2）实测接口 1：`RetrieveUserQuotaSummary`（4 大核心配额桶 + 精确重置时间）
- **端点**：`POST http://127.0.0.1:<httpPort>/exa.language_server_pb.LanguageServerService/RetrieveUserQuotaSummary`
- **请求头**：`Content-Type: application/json`、`Connect-Protocol-Version: 1`、`x-codeium-csrf-token: <csrfToken>`
- **请求体**：`{}`
- **Windows 本机实测响应耗时与脱敏结构**（`200 OK`，耗时 **`< 15ms`**）：
  ```json
  {
    "response": {
      "groups": [
        {
          "groupName": "Gemini Models",
          "buckets": [
            {
              "bucketId": "gemini-weekly",
              "displayName": "Gemini Weekly",
              "window": "7d",
              "remainingFraction": 0.85,
              "resetTime": "2026-12-14T08:00:00Z"
            },
            {
              "bucketId": "gemini-5h",
              "displayName": "Gemini 5-Hour",
              "window": "5h",
              "remainingFraction": 0.92,
              "resetTime": "2026-12-09T11:30:00Z"
            }
          ]
        },
        {
          "groupName": "Claude and GPT models",
          "buckets": [
            {
              "bucketId": "3p-weekly",
              "displayName": "Claude & GPT Weekly",
              "window": "7d",
              "remainingFraction": 0.74,
              "resetTime": "2026-12-14T08:00:00Z"
            },
            {
              "bucketId": "3p-5h",
              "displayName": "Claude & GPT 5-Hour",
              "window": "5h",
              "remainingFraction": 0.68,
              "resetTime": "2026-12-09T10:15:00Z"
            }
          ]
        }
      ]
    }
  }
  ```
  > **注**：当某个 5h 滚动窗口尚未激活（100% 满额未触发首次倒计时）时，`remainingFraction` 为 `1` 且可能省略 `resetTime` 字段，解析器需将缺省 `resetTime` 视为「满额待激活（Untouched）」状态。

#### （3）实测接口 2：`GetUserStatus`（当前登录身份指纹、订阅档位、AI Credits 积分余额与单模型细粒度配额）
- **端点**：`POST http://127.0.0.1:<httpPort>/exa.language_server_pb.LanguageServerService/GetUserStatus`
- **请求头与请求体**：同上，`{}`
- **Windows 本机实测脱敏字段结构**（`200 OK`，耗时 **`< 15ms`**）：
  - `userStatus.email`：当前登录主账号邮箱（**仅在本地内存中立即计算 `accountId = HMAC-SHA256(familySalt, normalize(email))`，绝不落明文日志或原样上传云端**，同时用于校验当前活跃账号是否发生切换！）。
  - `userStatus.userTier`：`{ id, name, availableCredits: [{ creditType, minimumCreditAmountForUsage }] }`（识别 Pro / Ultra / Free / Team 订阅档位）。
  - `userStatus.planStatus`：
    - `planInfo`：`{ teamsTier, planName, monthlyPromptCredits, monthlyFlowCredits, monthlyFlexCreditPurchaseAmount, canBuyMoreCredits }`
    - **`availablePromptCredits`** 与 **`availableFlowCredits`**：**精确的实时 AI Credits 可用积分余额！**（当 5h/7d 免费窗口耗尽且用户开启超额积分消费时，此数值开始扣减——监控它即可实现「防烧穿付费 AI Credits 护栏」）。
  - `userStatus.cascadeModelConfigData.clientModelConfigs[]`：列出当前账号下每一个具体可选模型（如各版本 Gemini / Claude / GPT）的 `label`、`modelOrAlias` 以及细粒度 `quotaInfo: { remainingFraction, resetTime }`。

#### （4）离线 / 无客户端运行时的官方 CLI 降级兜底：`agy.exe usage --json`
- **本机路径探测顺序**：优先检索 `PATH` 中的 `agy.exe` -> Windows 11 标准安装路径 `%LOCALAPPDATA%\agy\bin\agy.exe` -> 旧版兼容兜底路径 `%USERPROFILE%\.gemini\antigravity-cli\agy.exe`（注：`%USERPROFILE%\.gemini\antigravity-cli\` 主要作为 CLI 的 `settings.json` 状态配置与日志目录）。
- **Windows 实测表现**：执行 `agy.exe usage --json` 返回退出码 `0`，输出标准 JSON（结构为 `command.data.groups[].buckets[]`，字段为 snake_case 的 `bucket_id`、`remaining_fraction`、`reset_time`）。
- **性能权衡**：由于 `agy.exe usage` 在无附着实例时会冷启动临时服务查询远端，实测单次耗时约 **5 ~ 11 秒**。因此架构上应定为**二级降级兜底**——日常客户端运行期 100% 走 `<15ms` 的本地 `hub_<pid>.json` Connect RPC；仅当未检测到任何运行中的 `hub_<pid>.json` 且用户通过外部脚本手动查询时，才回退调用 `agy.exe usage --json`。

---

### 2.4 MCP Server + MCP App UI (`mcp-app-development`) 与 Sidecar UI (`ui-plugin-navigation`) 原生界面架构

原需求若考虑开发独立的 Windows 桌面托盘程序（如 Electron / Tauri / WPF 客户端），不仅会让安装包体积暴增数十至上百 MB、带来签名与自启动权限难题，还会割裂用户在 Antigravity 内的编码心流。核对官方内置技能 `mcp-app-development`、`ui-plugin-navigation` 及 `lib/node_modules/sidecar_sdk` 后，确认 **Antigravity 原生支持两套可深度协同的内嵌 Web UI 容器**，足以 100% 替代独立桌面端：

#### （1）主力 UI 引擎：MCP App（`@modelcontextprotocol/ext-apps`，SEP-1865 标准）
MCP App 允许插件自带的本地 stdio MCP Server（`mcp_config.json`）通过 `ui://` 资源协议直接向 Antigravity 提供交互式前端应用：

1. **三面一体挂载能力（Left Sidebar 全屏页 + Right Aux Pane 常驻侧栏 + Chat 内联卡片）**：
   只需在 MCP Tool 定义的 `_meta` 中同时声明标准 `ui.resourceUri` 与 Antigravity 扩展入口 `entrypoints`：
   ```json
   {
     "name": "open_family_dashboard",
     "description": "打开家庭配额大盘、成员在线态与账号切换安全向导",
     "_meta": {
       "ui": {
         "resourceUri": "ui://family-control/app.html"
       },
       "com.google.antigravity/ui": {
         "entrypoints": [
           { "type": "global", "title": "Family Control" },
           { "type": "aux_pane", "title": "家庭配额" }
         ]
       }
     }
   }
   ```
   - **`global` 入口**：自动在 Antigravity **左侧主导航栏**生成独立图标入口，点击展开全屏「家庭配额控制中心」（适合查看 7 天燃烧曲线、多成员分摊账单、家庭服务器绑定设置、执行切号前安全检查向导）。
   - **`aux_pane` 入口**：自动在工作区**右侧辅助面板（Auxiliary Pane）**挂载常驻窄栏（适合边写代码边盯紧 5h 窗口百分比、当前共享号占用状态与快速省流开关）。
   - **对话内联卡片（Inline View）**：当用户在聊天框询问配额或触发预警时，直接在对话流内渲染高度自适应（`150px ~ 800px`）的交互卡片。
   - **最大优势 —— 插件启用即刻生效**：不同于 Sidecar 需要用户去面板手动开启后台开关，MCP Server 与 MCP App 在插件启用后即处于就绪态，同时兼容 Desktop App 与 IDE！

2. **原生亮/暗主题无缝自适应规范**：
   - 使用 `@modelcontextprotocol/ext-apps` SDK 初始化 `const app = new App(...)`。
   - 在 `app.connect()` 完成后读取 `app.getHostContext()`，调用官方辅助函数 `applyDocumentTheme(ctx.theme)`、`applyHostStyleVariables(ctx.styles.variables)` 与 `applyHostFonts(ctx.styles.css?.fonts)`，并监听 `app.onhostcontextchanged` 动态响应用户切换主题。
   - 样式表直接消费宿主注入的语义化 CSS 变量（如 `--color-background-primary`、`--color-background-secondary`、`--color-text-primary`、`--color-text-secondary`、`--color-border-primary`、`--font-sans`、`--font-mono`、`--border-radius-md`），视觉质感与 Antigravity 原生设置页完全融为一体。

3. **沙箱限制与架构避坑要点（必须遵守）**：
   - **单文件自包含打包（`< 10 MiB`）**：MCP App 运行在 `default-src 'none'`（仅放行内联脚本样式）的隔离沙箱 iframe 中，无外网 CDN 访问权限（正好符合零第三方请求隐私铁律），需通过 Vite + `vite-plugin-singlefile` 构建为单个 `ui://family-control/app.html`（上限 `10 MiB`）。
   - **无持久化 `localStorage`**：沙箱 iframe 没有独立持久源（Origin），一切前端交互状态与用户设置必须通过 `app.callServerTool({ name: "family_save_settings", arguments: {...} })` 交由本地 MCP Server 持久化写入 `${PLUGIN_DATA}/`。
   - **模型上下文隔离（`visibility: ["app"]` 与 `< 1 MiB` 限制）**：单次 `CallToolResult` 上限为 `1 MiB`。供前端高频轮询实时配额、拉取 30 天图表历史、保存家庭 Token 或执行切号检查的工具，**必须标记 `_meta.ui.visibility: ["app"]`**——这样只有前端 UI 能调用它们，**不会暴露在 Agent 的工具列表里浪费大模型上下文 Token**！
   - **反向赋能大模型（`app.updateModelContext` & `app.sendMessage`）**：用户在会话关联视图（`aux_pane` / Inline Card；注：`global` 全屏独立页无绑定会话，前端需通过 `app.getHostCapabilities()` 动态显隐此类按钮）点击「开启本轮省流模式」按钮时，前端可调用 `app.updateModelContext({ content: [{ type: "text", text: "[家庭配额提示] 当前 5h 窗口仅剩 12%，请优先单步精确修改，避免派生多子代理。" }] })`，该上下文会像原生胶囊一样自动附着在用户的下一条消息上！

#### （2）可选伴生守护层：Sidecar（`sidecar.json` + `sidecar_sdk` + `ui-plugin-navigation`）
核查官方内置 `builtin/plugins/swarm/sidecars/swarm_board/` 与 `lib/node_modules/sidecar_sdk/index.mjs` 后，对比出 Sidecar 的独特补充价值与边界：
- **Sidecar 能做而 MCP App 做不到的事**：
  1. **无人值守常驻后台心跳**：开启后由客户端托管独立长生命周期 Node 进程（传入 `--port` 与 `--data-dir`），即便当前没有打开任何对话或面板，也能每 3~5 分钟静默同步一次家庭共享号租约心跳。
  2. **动态修改右侧面板 Tab 标题电量（`window.sidecar.ui.setTabTitle`）**：`sidecar_sdk` 注入的 preload API 支持实时将面板标签页标题动态改为 `"🟢 82% · 家庭空闲"` 或 `"🔴 11% · 父亲占用中"`，用户无需切出代码标签一眼就能看到余量！
  3. **对话内一键跳转胶囊（`ui-plugin-navigation`）**：Agent 或 Hook 注入的 Markdown 提示中可包含 `[打开家庭配额面板](sidecar://agy-family-control/monitor/)`，Antigravity 会自动将其渲染为原生一键开关侧边栏的交互胶囊（Pill）。
  4. **原生触发凭证刷新请求**：`sidecar_sdk` 暴露了 `window.sidecar.auth.requestCredentialRefresh()` 接口。
- **架构组合建议**：**以 MCP App 作为 100% 开箱即用的核心 UI（零配置即显），以轻量 Sidecar 作为可选增强常驻守护模块**（二者共享同一套 `${PLUGIN_DATA}` 本地存储模块，互不冲突）。

---

### 2.5 Conversations API、SQLite Schema 与 `transcript.jsonl` 双轨解析矩阵

为了回答「本地接口与日志究竟能拿到多细粒度的模型、子代理、群智 `/swarm`、耗时与精确 Token 数据」，我们在 Windows 本机同时对 **Connect HTTP+JSON 会话接口**、**SQLite 表结构（`sqlite_master`）** 与 **`transcript.jsonl` 真实字段** 做了逐项核验：

#### （1）本地 Conversations Connect HTTP+JSON API（`conversations` 内置技能实测）
- **服务路径**：`POST http://127.0.0.1:<httpPort>/product.v1.ConversationService/<Method>`
- **请求头**：`Content-Type: application/json`、`Connect-Protocol-Version: 1`、`x-antigravity-csrf-token: <csrfToken>`
- **核心只读方法与关键返回字段**：
  - `ListConversations` / `GetConversation`：无需碰任何磁盘文件，即可毫秒级返回会话状态（注：默认无参 `ListConversations` 仅列出顶层用户会话，排查子代理与 Swarm Worker 需传入 `parentConversationId` 或结合 `swarm/members.json` / `conversation_summaries.db` 的 `not_fully_idle` 调用 `GetConversation`）：
    - **`state.runState`**：精确枚举 `RUN_STATE_IDLE`（空闲）、`RUN_STATE_RUNNING`（运行中）、`RUN_STATE_CANCELLING`（取消中）！**这是判断“当前电脑是否有任务在跑、能否安全切号、是否应向家庭广播忙碌锁”的最权威官方实时信号！**
    - **`metadata`**：`projectId`、`createTime`、`lastUserViewTime`、`tags`、**`parentConversationId`**（直接父会话 ID）与 **`rootConversationId`**（顶层根会话 ID —— 一键把所有嵌套子代理和 Swarm Worker 归拢到同一次用户任务下！）。

#### （2）Windows 本机 SQLite 数据库真实 DDL 结构核验（只读 Schema 提取）
1. **全局索引库 `%USERPROFILE%\.gemini\antigravity\conversation_summaries.db`**：
   - `conversation_summaries` 表：包含 `conversation_id`、`title`、`step_count`、`created_time`、`last_modified_time`、`status`、`source`、`project_id`、**`agent_name`**（子代理或 Swarm Worker 角色名，如 `agy-auditor`）、**`parent_conversation_id`**、**`nesting_depth`**（代理嵌套深度）、**`not_fully_idle`**（是否仍有后台任务未收尾）、`killed`、`workspace_uris_json`。
   - `conversation_parents (conversation_id, parent_id)` 表：完整记录父子代理派生拓扑图！
2. **单会话明细库 `%USERPROFILE%\.gemini\antigravity\conversations\<conv-uuid>.db`**：
   - 包含 `trajectory_meta`、`steps (idx, step_type, data, metadata, ...)`、**`gen_metadata (idx, data, size)`**、`executor_metadata`、`parent_references`、`trajectory_metadata_blob`、`battle_mode_infos`。

#### （3）重大实测发现：`transcript.jsonl` 原生包含明文精确 Token 与模型名！
核查 `%USERPROFILE%\.gemini\antigravity\brain\<conv-uuid>\.system_generated\logs\transcript.jsonl` 的行级键名结构发现，它**绝非只有粗略文本**，每条记录均为纯标准 JSON：
- `USER_INPUT` 行：`{ type: "USER_INPUT", step_index, created_at, content }`
- **`PLANNER_RESPONSE` 行（核心计费锚点）**：原生明文携带：
  - **`model`**（精确模型标识字符串）
  - **`input_tokens`**（精确输入 Token 数，**非估算值！**）
  - **`cache_read_tokens`**（精确上下文缓存命中 Token 数，**非估算值！**）
  - **`output_tokens`**（精确输出 Token 数，**非估算值！**）
  - `created_at`（ISO 时间戳，与下一步/工具返回作差可得单轮耗时）
  - `tool_calls`（`[{ name, args }]`，可统计 `invoke_subagent` / `swarm` 调用次数；注意只读 `name` 不上传 `args` 以保护隐私）
- **`/swarm` 群智专属元数据目录**：在 Coordinator 会话的 `brain/<root-conv-uuid>/.system_generated/swarm/` 下，原生存有纯 JSON 的 **`members.json`**（列出所有 Worker 名称、绑定模型、会话 ID 与状态）和 `board.jsonl`！

#### （4）各数据源采集粒度对比与「双轨解析」工程决策表

| 指标维度 | `transcript.jsonl` + `swarm/members.json` (纯明文 JSON) | `conversations/<id>.db` (`gen_metadata` + `steps` Protobuf) | `ConversationService` RPC + `conversation_summaries.db` | `agy-family-control` 推荐采集策略 |
| :--- | :--- | :--- | :--- | :--- |
| **模型名称 (`model`)** | ✅ **精确明文** | ✅ 精确（含 `responseModelFull`） | ❌ 无 | **主走 `transcript.jsonl`**（零 Protobuf 升级断裂风险） |
| **Input / CacheRead / Output Tokens** | ✅ **API 返回精确整数** | ✅ API 返回精确整数 | ❌ 无 | **主走 `transcript.jsonl`**（按 `step_index` 游标增量追加读取，毫秒级零锁开销） |
| **Thinking（推理思考）Tokens** | ⚠️ 部分合并或未单列 | ✅ `gen_metadata` 独立 `thinkingTokens` 字段 | ❌ 无 | **可选增强轨**：`Stop` 后通过 `openReadOnlyDatabase` 无锁补齐 `thinkingTokens` |
| **自动压缩（Compaction）后台 Tokens** | ❌ 不写入 JSONL | ✅ `steps` 表 `step_type = 23` 独有 | ❌ 无 | **可选增强轨**：从 SQLite `step_type = 23` 补充校准；若未来 Protobuf 变更则自动优雅降级回 JSONL |
| **网络重试 (`retries`) / 首字延迟 (`ttftMs`)** | ❌ 无（仅有步骤时间戳差） | ✅ `gen_metadata` 精确毫秒级记录 | ❌ 无 | 本地诊断可选读 SQLite，不上报云端 |
| **子代理 & `/swarm` 群智全树归属** | ✅ `swarm/members.json` 含全员清单 | ✅ `parent_references` | ✅ **`rootConversationId` + `conversation_parents` + `agent_name`** | 用 `rootConversationId` 将主代理、所有 Subagent 与全部 Swarm Worker 的 Token 聚合为同一笔「群智任务总账单」！ |
| **会话实时运行态（防切号撞车）** | ❌ 仅静态文件修改时间 | ❌ 仅静态落盘 | ✅ **`RUN_STATE_RUNNING` + `not_fully_idle` + `presence/*.lock`** | **100% 走 `ConversationService` RPC** |

> **双轨架构巨大优势**：以**纯 JSON 的 `transcript.jsonl` + 官方 Connect RPC 为主轨（Tier-A）**，以**无锁只读 SQLite Protobuf 为增强校准轨（Tier-B，带 `try/catch` 自动降级）**。即便某次 Antigravity 大版本重构了内部 SQLite Protobuf 字段编号，`agy-family-control` 的核心 Token 记账、配额监控与家庭上报依然 **100% 不断裂**！

---

### 2.6 Windows 下账号隔离与合规切号的真实技术边界

这是决定 `agy-family-control` 作为 GitHub 开源项目能否长期安全存活、不踩用户数据损坏红线与 Google ToS 红线的最关键一节。

#### （1）Windows 上 Antigravity 主账号登录态与进程锁的 4 大物理落点（实测还原）

经审计 `agy-powertools/lib/{credential-vault.mjs, accounts.mjs, paths.mjs, launcher.mjs}` 并核对 Windows 本机目录结构（仅查键名与文件存在性，不读任何密钥内容），Windows 下主账号状态分散在以下 **4 个强耦合位置**：

1. **系统级凭据主槽位 —— Windows Credential Manager（`advapi32.dll` / Win32 CredMan）**：
   - Go `language_server` 使用 `go-keyring` 将核心 OAuth 令牌写入当前 Windows 登录用户的系统凭据管理器：
     - `Type`: `CRED_TYPE_GENERIC (1)`
     - **`TargetName`**: 固定硬编码常量 **`"gemini:antigravity"`**（无 Profile 后缀！）
     - `UserName`: `"antigravity"`
     - `CredentialBlob`: `go-keyring-base64:<base64>` 编码的 JSON，内含 `id_token_email`、`id_token` (JWT) 与 OAuth `token.refresh_token`。
2. **Electron 宿主用户数据目录（`%APPDATA%\Antigravity\`）**：
   - `lockfile`：Chromium 单实例进程锁。
   - `app_storage.json`：记录前端 UI 账号缓存态（`agy.onboarding.lastLoginUsername`、`agy.onboarding.lastLoginIsGcpTos` 等）。
   - `credential-user-scope`：桌面端附加用户作用域标记文件。
   - `Network\Cookies`、`Local Storage\leveldb`：WebView 会话缓存。
3. **Agent 核心数据与守护目录（`%USERPROFILE%\.gemini\antigravity\`）**：
   - `daemon\hub_<pid>.json`：当前运行中的 `language_server_windows_x64.exe` 实例锁与端口注册表。
   - `presence\<conv-uuid>.lock`：活跃会话占用锁。
   - `conversation_summaries.db`（含 `-wal` / `-shm`）与 `conversations\*.db`：全部本地历史对话库。
4. **独立语音听写附属令牌文件**：
   - `%USERPROFILE%\.gemini\jetski-standalone-oauth-token`（若切号时遗漏清理，会导致听写组件与主服务身份不一致）。

#### （2）两大高危禁区：为什么「运行时热替换」与「同 Windows 用户多 `--user-data-dir` 并发」全都危险？

1. **禁区一：运行时直接热替换文件 / 覆盖 CredMan 为什么必败？**
   - `language_server_windows_x64.exe` 在启动时已将 Refresh Token 读入 Go 进程内存中的 `oauth2.TokenSource`。只要进程未退出，每隔约 50 分钟 Access Token 刷新或状态同步时，**内存中的旧账号 TokenSource 就会反向写回系统凭据管理器覆盖新凭据**；或者前端 `app_storage.json` 显示账号 B，后台 RPC 仍在刷账号 A 的配额，产生严重的**嵌合体串号故障（`powertools` 源码中专门命名为 `desktop-chimera-credential`）**，直接污染配额归属并可能触发异常 OAuth 刷新风控！
2. **禁区二：为什么不能照搬浏览器思路，在同一 Windows 用户下用 `--user-data-dir` 开两个独立 Profile 并发跑两个账号？**
   - **这是 Windows 平台最隐蔽的陷阱！** 在 macOS 或 Linux 自定义 keyring 环境下有人尝试多 `--user-data-dir`，但在 Windows 上，命令行参数 `--user-data-dir <dir>` **只能隔离 Electron 的 `%APPDATA%\Antigravity` 渲染缓存，却完全无法隔离硬编码写死在当前 Windows OS 用户会话下的 Win32 CredMan 槽位 `"gemini:antigravity"` 和 `%USERPROFILE%\.gemini\`！**
   - 一旦在同一 Windows 用户下同时运行两个实例并分别登录账号 A 与账号 B，两个后台 `language_server` 进程会**共享并轮番覆写同一个 `"gemini:antigravity"` 系统凭据槽位**，同时争抢 `%USERPROFILE%\.gemini\antigravity\conversation_summaries.db` 的 WAL 写锁！

#### （3）`agy-family-control` 推荐的 Windows 三级安全合规账号架构

基于上述物理真相，面向 GitHub 开源与家庭合规共享场景，应当采用清晰的**三级分层策略**：

| 级别 | 方案名称 | 技术实现机制 | 安全性 / 合规性 | 适用场景与默认开关 |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1**<br>*(默认开启 · 开源主推)* | **零凭据触碰 + 切号前安全预检 + 官方原生登出/重登向导** | 1. **完全不读写 Win32 CredMan 密钥**，仅通过 `GetUserStatus` RPC 读取当前邮箱并计算 `HMAC-SHA256` 匿名绑定家庭账号池。<br>2. 用户准备切往家庭空闲号时，点击面板「准备切换账号」：<br>   - **本机检查**：调 `ConversationService/ListConversations` 确认 `RUN_STATE_RUNNING === 0`，扫描 `presence/*.lock` 无锁、Swarm 全员空闲。<br>   - **家庭防撞车检查**：向家庭中心确认目标共享号当前无其他家庭成员持有活跃任务租约，并展示各备选号实时 5h/7d 剩余百分比。<br>3. 预检全绿后，引导用户在 Antigravity 原生界面点击 Sign Out -> Sign In，并在后台监测旧 `language_server*.exe` 是否干净退出（若偶发僵尸残留则提示一键优雅清理），检测到新账号上线后自动恢复配额同步并锁定切号过渡期账单（`canRecordQuota`）。 | 🟢 **100% 官方合规、零杀软误报、零凭据泄露风险、零版本升级断裂** | 绝大多数家庭日常低频切号（当主力号 5h 耗尽切备用号时）。**作为 v1.0 默认唯一开启模式**。 |
| **Tier 2**<br>*(并发双开官方正道)* | **Windows 独立本地系统账户（OS User）或独立 WSL2 实例隔离** | 在插件文档与向导中提供一键检测/配置指引：若同一台 Windows 电脑需要**同时并发运行**个人号与家庭共享号（或两个家庭成员共用一台家庭电脑），利用 Windows 原生「快速用户切换 / 独立本地账户」或独立 WSL2 发行版运行 `agy` CLI。因为每个 Windows OS 用户拥有物理隔离的 Win32 CredMan、独立的 `%APPDATA%` 与独立的 `%USERPROFILE%\.gemini`。 | 🟢 **操作系统内核级 100% 物理隔离，彻底根除 Chimera 串号与 SQLite 锁竞争** | 同一台电脑需多账号同时在线并发跑任务，或多人共用一台主机。 |
| **Tier 3**<br>*(默认关闭 · 纯本地高级实验开关)* | **全进程排空冷切换（Local CredMan Cold Vault Swap）** | 仅在用户显式开启本地高级模式时可用（**严禁任何 Token 离开本机或上传 Cloudflare/网盘**）：<br>1. 必须先通过 Tier 1 空闲检查（存在任何 `RUN_STATE_RUNNING` 会话时硬性拒绝执行）。<br>2. 由双重脱离（Double-Detached）外部脚本引导客户端优雅关闭，循环执行 `tasklist.exe /FO CSV` 实行 **Fail-Closed 排空校验**：确认 `Antigravity.exe`、`language_server*.exe`、`agy.exe` 存活进程数严格等于 **`0`**（若 `tasklist` 失败或超时未归零则立即中止，绝不写凭据！）。<br>3. 校验本地备份槽位的 `refreshHash` 与邮箱一致性后替换本机 Win32 CredMan `gemini:antigravity`，同步清理 `credential-user-scope` 与 `jetski-standalone-oauth-token`，更新 `app_storage.json` 的 `lastLoginUsername`，清洗环境变量（剔除 `ELECTRON_RUN_AS_NODE` 与旧 `ANTIGRAVITY_*`）后冷启动客户端，并在上线后用 `GetUserStatus` 二次核验身份一致才解除 `pendingSwitch` 写账锁。 | 🟡 **纯本机闭环可控，但涉及本地 CredMan FFI 调用与进程重启** | 重度多号单人开发者在完全理解边界后本机手动开启。 |

---

## 第三章：基于 Antigravity 原生机制可新增的 9 大杀手级需求建议

结合第二章挖掘出的 Antigravity 原生独特能力（`PreInvocation` 0-Token 阻断、`PreToolUse.overwrite` 参数热改写、`/swarm` 群智拓扑文件、MCP App `updateModelContext` 与三面一体入口、`GetUserStatus` AI Credits 积分字段、`sidecar_sdk` 动态标题等），提出以下 **9 项原需求未充分挖掘、极易原生落地且体验降维打击的新功能建议**：

### 3.1 杀手级需求 1：`/swarm` 与 `/goal` 长任务启动前「双层配额预检 + 自动降档护栏」
- **痛点**：Antigravity 的 `/swarm`（多代理并发群智）与 `/goal`（通宵自主循环）威力巨大，但一次 4-Worker Opus Swarm 在 15 分钟内就能烧光整个家庭共享号 40%~60% 的 5h 配额甚至直接触发 429 导致半途而废。
- **原生实现路径**：
  1. **第一层（`PreInvocation` 启动前预检）**：当 `invocationNum === 0` 且识别到用户意图启动 `/swarm` 或 `/goal`，立即核对本地缓存的 `3p-5h` / `gemini-5h` 余量与该账号今日家庭剩余预算。若 5h 余量 `< 20%` 或距离 `resetTime` 超过 3 小时且余量紧张，直接用 `terminationBehavior: "terminate"` + `errorMessage` 做 **0-Token 拦截提醒**（或提示先重置/换空闲号再开跑）。
  2. **第二层（`PreToolUse` `matcher: "swarm|invoke_subagent|run_workflow"` 扇出护栏）**：当 Coordinator 调用 `swarm{action: "add", n: ...}` 派生 Worker 时，根据剩余配额动态计算可承受并发数；在「家庭省流护航模式」下，利用原生 `overwrite` 返回字段自动将非核心辅助 Worker 降档到充裕的 Gemini 池模型，或返回 `decision: "ask"` 弹窗显示：`“当前家庭 3p-5h 剩余 24%，派生 4 个同模 Worker 预计消耗 ~18%，是否批准？”`。

### 3.2 杀手级需求 2：群智（Swarm）与子代理「全树穿透账单（Swarm Tree Billing Rollup）」
- **痛点**：普通统计工具按单会话文件统计时，用户只看到主对话花了 3 万 Token，却不知道它派生的 5 个子代理和 Swarm Worker 在各自独立的 `<worker-conv-uuid>` 里暗中消耗了 180 万 Token，导致“账单对不上配额跌落”。
- **原生实现路径**：利用 `ConversationService` / `conversation_summaries.db` 原生的 `rootConversationId`、`conversation_parents` 与 `brain/<root-id>/.system_generated/swarm/members.json`，自动把整棵代理派生树聚合成一条**「群智任务组账单」**，在 MCP App 面板直观展示：`主控 (Coordinator) 8% + Worker-1..4 92% = 本次任务共耗 3p-5h 配额 14.2%`，让家庭成员对高消耗操作一目了然。

### 3.3 杀手级需求 3：零独立客户端「三面一体」原生主题自适应家庭控制舱
- **痛点**：独立 Windows 悬浮窗/托盘软件不仅开发维护成本高、占内存、易被全屏 IDE 遮挡，而且暗色/亮色风格与编辑器割裂。
- **原生实现路径**：基于 **MCP App (`global` + `aux_pane` + Inline Card) + 可选轻量 Sidecar `setTabTitle`** 构建：
  - **平时写代码（零打扰）**：右侧面板标签页标题直接显示 `🟢 3p:72% | G:91% · 空闲`；
  - **随手瞥一眼（右侧 Aux Pane）**：展示 5h 倒计时环、家庭共享号当前谁在使用、一键「省流胶囊」开关；
  - **深度管理（左侧栏 Global 全屏页）**：展示家庭 7 天匀速领航仪表盘（`weeklyPaceSummary`）、各成员匿名化贡献占比、家庭预算阈值滑块与 Tier-1 合规切号安全向导。

### 3.4 杀手级需求 4：家庭共享号「防撞车协同租约锁与忙碌广播（Cooperative Lease & Busy Broadcast）」
- **痛点**：家庭成员 A 和成员 B 在不同房间使用同一个家庭 Pro/Ultra 账号时，最怕两人同时开跑大任务瞬间撞上并发速率限制（429 `RESOURCE_EXHAUSTED`），或者一人毫不知情地切入另一人正在激烈使用的账号。
- **原生实现路径**：将本机 `ConversationService` 的 `RUN_STATE_RUNNING` 状态 + 活跃 Swarm Worker 数与 Cloudflare 家庭中心轻量租约（TTL 3 分钟，随 `PreInvocation` 续期、随 `Stop` `fullyIdle: true` 立即释放！）联动：
  - 当成员 A 正在该共享号上运行任务（尤其是 `/swarm`）时，成员 B 的右侧面板实时显示 `🟠 共享号 #1：成员 A 正在运行群智任务（预计高负载）`；
  - 若成员 B 此时在同一共享号提交大任务，`PreInvocation` 自动注入一条 `metadata.user_markdown` 零 Token 黄色提醒条，建议稍候或切往空闲的共享号 #2，彻底消灭家庭内部撞车！

### 3.5 杀手级需求 5：7 天周限额「家庭匀速预算自动驾驶」+「付费 AI Credits 防烧穿护栏」
- **痛点**：很多用户在周二就把一整周的 `3p-weekly`（7d 窗口）刷空，接下来 5 天彻底瘫痪；更危险的是，当 5h/7d 免费配额见底后，若账号绑定了付费 AI Credits（`availablePromptCredits` / `availableFlowCredits`），Agent 长循环可能在后台不知不觉烧掉真金白银的付费积分！
- **原生实现路径**：
  1. 升级 `weeklyPaceSummary` 为**家庭多成员周预算配速器**：将 7d 窗口按天拆分为每日建议水位线，当某成员单日超速消耗导致全家庭预计提前 2 天断粮（`projectedDaysLeft < daysUntilReset`）时，自动为该成员触发软预警或要求确认。
  2. **AI Credits 硬锁开关（Killer Safety Switch！）**：实时比对 `GetUserStatus` 返回的 `availablePromptCredits` / `availableFlowCredits` 与 `remainingFraction === 0`。一旦开启「严禁消耗付费积分（Zero-Credit-Burn）」开关，当任意模型桶 `remainingFraction <= 0.01`（即将开始扣减付费 AI Credits）时，`PreInvocation` **自动硬熔断该模型池调用**，为您守住钱包底线！

### 3.6 杀手级需求 6：模型自感知「一键省流配额上下文胶囊（Quota-Aware Agent Steering）」
- **痛点**：传统配额工具只能“让人看到快没额度了”，但大模型本身并不知道当前额度只剩 8%（除非用户每次手动打字叮嘱“省着点用别开子代理”）。
- **原生实现路径**：在 MCP App 右侧栏提供「省流自动驾驶（自动在 `< 15%` 激活）」开关，利用 MCP App 原生 `app.updateModelContext()`（或 `SessionStart` / `PreInvocation` 条件注入极简 30-Token 指令）：当 5h 配额低于 15% 时，自动告知当前 Agent：`"[Quota Guard: 11% remaining] Prefer targeted rg/read_file line ranges, concise answers, and zero subagents unless explicitly requested."` 让 Agent 自己学会“看菜吃饭、精打细算”！

### 3.7 杀手级需求 7：事件驱动「零轮询增量同步引擎」（Cloudflare Free Tier 占用 `< 1%`）
- **痛点**：如果家庭内 4 台电脑每 10 秒轮询一次云端并全量上传历史记录，一天就会产生 3.4 万次请求与数百万行 D1 读写，极易把 Cloudflare 免费套餐打穿。
- **原生实现路径**：依托 `Stop` Hook（`fullyIdle: true`）做**纯事件驱动上报**：平时不写代码时 **0 网络请求**；仅在每轮对话结束（`Stop`）时，本机花 `<15ms` 调一次 `RetrieveUserQuotaSummary` + 读取 `transcript.jsonl` 新增偏移量，合并为 `< 2 KB` 的匿名增量包（`{ deviceId, accountHmac, window5h, window7d, creditsLeft, deltaTokensByModel, activeLease: false }`）单次 POST 到 Cloudflare Worker，结合 Worker 内存/DO 或 D1 单行 Upsert，4 人家庭重度使用一整天也只需数百次请求，不到 Cloudflare 免费额度的 **1%**！

### 3.8 杀手级需求 8：原生 `/automation` 定时家庭效率周报与本地过期对话无损瘦身助手
- **痛点**：长期使用后 `~/.gemini/antigravity/conversations/*.db` 动辄占用数 GB 磁盘，用户不敢随便删怕丢了历史用量统计；同时家庭缺乏每周各模型池利用率复盘。
- **原生实现路径**：
  1. 附带一个遵循官方 `automation` 规范的本地定时报告技能模板（利用内置 `builtin: "schedule"`），每周日晚在本地生成一份零隐私外泄的《家庭配额效率周报》（分析哪类任务消耗最多、本周是否有重置前浪费的未用完 `surplus` 配额、缓存命中率 `cache_read_tokens / input_tokens` 健康度）。
  2. 由于插件已将聚合账单持久化在 `${PLUGIN_DATA}/usage-rollup.json` 中，可在 MCP App 内提供「安全瘦身建议」，引导用户安心调用官方 `agy conversations compact` / `agy conversations clean --older-than 30d` 回收数 GB 磁盘空间而**历史账单分毫不丢**。

### 3.9 杀手级需求 9：与 `agy-powertools` 100% 和平共存的「零冲突伴生插件架构」
- **痛点**：许多 Antigravity 深度玩家已经安装了 `agy-powertools`（用它的 WebDAV 标签或远程 SSH 功能）。如果两个插件争抢端口、覆写同一份 `mcp_config.json` 或锁死同一个 SQLite 库，会导致双双崩溃。
- **原生实现路径**：严格遵循标准插件隔离边界（也是 `agy-powertools/docs/COMPANION_PLUGINS.md` 倡导的伴生准则）：
  - 独立命名空间 `agy-family-control` 与独立数据目录 `${PLUGIN_DATA}`（`~/.gemini/antigravity/plugin_data/agy-family-control/`）；
  - 零 CDP 占用、零 `.lnk` 修改、零全局 `~/.gemini/config/config.json` 覆写；
  - `hooks.json` 全部快速返回合法 JSON（Antigravity 原生支持多插件 Hook 链式顺序执行，只要每个插件严格遵守 `exit 0` + 标准 Schema 即可完美叠加）；
  - SQLite 全部走 `%TEMP%` 快照或 `immutable=1` 无锁只读。实现与 `agy-powertools` 及所有官方插件 **100% 零冲突共存**！

---

## 第四章：`agy-family-control` Windows 原生插件推荐目录与数据流蓝图

综合全文审计结论，建议 `agy-family-control` 客户端侧彻底摒弃任何外部桌面壳与黑科技注入，收敛为一个**纯正、干净、可通过 `agy plugin validate --strict` 校验的标准 Antigravity Windows 原生插件**：

### 4.1 推荐标准插件目录结构（客户端侧）

```text
agy-family-control/                        # 安装至 %USERPROFILE%\.gemini\config\plugins\agy-family-control\
├── plugin.json                            # 官方 v1 Manifest (仅声明 name, displayName, version, description, logo, suggestedPrompts；禁写 hooks/mcpServers/auth 未知字段)
├── assets/
│   └── logo.svg                           # 插件图标 (消除 agy plugin validate --strict 告警)
├── hooks.json                             # 具名顶层键 "agy-family-control"，Flat 挂载 SessionStart/PreInvocation/Stop + Grouped 挂载 PreToolUse(swarm|invoke_subagent|run_workflow)，使用相对路径 ./
├── mcp_config.json                        # 声明短键名 "fc" 本地 stdio MCP Server (规避 >26 字符工具名前缀截断告警；注入 ${PLUGIN_ROOT}, ${PLUGIN_DATA})
├── src/
│   ├── core/
│   │   ├── ls-client.mjs                  # 零 CDP 直连 hub_<pid>.json / ANTIGRAVITY_LS_ADDRESS (RetrieveUserQuotaSummary, GetUserStatus, ConversationService) + agy.exe usage 兜底
│   │   ├── transcript-reader.mjs          # 主轨：纯 JSON 增量游标解析 transcript.jsonl + swarm/members.json 全树归因
│   │   ├── sqlite-calibrator.mjs          # 增强轨：openReadOnlyDatabase (immutable=1 / %TEMP% WAL 快照) 补齐 thinking/compaction tokens，异常自动降级
│   │   ├── quota-engine.mjs               # 吸收升级：5h/7d 池归一化、hasRemoteGap 远端消耗隔离、weeklyPaceSummary、AI Credits 守卫、canRecordQuota 防串号
│   │   ├── identity-blind.mjs             # Zero-PII 隐私网关：本地 HMAC-SHA256(familySalt, email) 盲化，严格剥离路径/Git/Prompt 文本
│   │   ├── account-guard-win32.mjs        # Windows 切号安全预检器 (RUN_STATE_RUNNING===0 + presence 锁 + 家庭租约检查 + 官方登出向导；Tier-3 冷切默认关闭)
│   │   └── family-sync-client.mjs         # 事件驱动增量包上报、协同租约续期/释放、家庭预算策略拉取与离线重放队列
│   ├── hooks/
│   │   └── hook-runner.mjs                # 严格 Fail-Open 防御、始终 exit 0 + 标准 camelCase ProtoJSON 输出 (<20ms 读本地状态实现熔断/软预警/overwrite 降档)
│   ├── mcp/
│   │   └── server.mjs                     # MCP Tools + ui://family-control/app.html 资源宿主 (区分模型可见工具与 visibility:["app"] 前端私有工具)
│   └── ui/                                # Vite + vite-plugin-singlefile 构建为单文件 (<10 MiB)，消费宿主原生主题 CSS 变量
│       └── dist/app.html                  # 同时服务 global 左侧栏全屏控制舱、aux_pane 右侧常驻栏与对话内联卡片
├── sidecars/                              # [可选增强] 供 Desktop App 开启常驻心跳与动态电量 Tab 标题 (setTabTitle)
│   └── monitor/
│       ├── sidecar.json
│       └── main.mjs
└── skills/
    └── family-control/
        └── SKILL.md                       # 支持对话内自然语言查家庭配额、生成 sidecar:// 快捷打开胶囊与周报自动化配置
```

### 4.2 端到端原生零侵入工作流闭环

1. **会话启动（`SessionStart`）**：读取 `${PLUGIN_DATA}/quota-state.json` 本地缓存（若距上次刷新 `> 60s`，异步触发 `<15ms` 本机 `RetrieveUserQuotaSummary` + `GetUserStatus`），校验当前 `HMAC(email)` 身份一致性。
2. **提交消息 / 启动长任务（`PreInvocation`）**：`<20ms` 核对本地家庭策略缓存——
   - 若触及家庭硬限额或「零付费积分保护线」：返回 `terminationBehavior: "terminate"` + `errorMessage`（**0 Token 硬阻断**）；
   - 若共享号正被其他家庭成员重度占用或 5h 余量跌入 `< 15%` 软阈值：注入 `metadata.user_markdown` 零上下文污染提示条，并在该共享号上续期本机忙碌租约。
3. **派生群智或子代理（`PreToolUse` `matcher: "swarm|invoke_subagent|run_workflow"`）**：评估扇出规模与当前配额水位，超标时弹窗确认（`decision: "ask"`）或省流自动降档（`overwrite`）。
4. **回合结束停机（`Stop` `fullyIdle: true`）**：立即输出 `{}` 放行客户端，后台异步读取 `transcript.jsonl`（按 `rootConversationId` 聚合全部子代理/Swarm Worker 新增 Token）+ `<15ms` 刷新配额快照 -> 更新本地 90 天防删库滚动归档 -> 向 Cloudflare 家庭中心单次推送 `< 2 KB` 的 Zero-PII 增量包并释放忙碌租约 -> 实时刷新右侧 MCP App / Sidecar 面板电量。
5. **准备切号**：在 MCP App 点击「切换至空闲家庭号」-> 自动校验本机 `RUN_STATE_RUNNING === 0` 且目标家庭号无他人租约 -> 指引通过官方原生 Sign Out / Sign In 安全切换，彻底远离 CDP 破壳与 Chimera 凭据串号风险。
