# `agy-family-control` 技术与产品深度审计报告（01）：既有需求文档与 `agy-family-monitor` 1.0 代码库全景核查

> 历史资料。本文保留当时的设计、版本和验收结果。当前操作、故障处理及下载入口请查阅[维护中的文档](../docs/README.md)。

> **审计范围**：
> 1. `agy-family-monitor` 仓库源码与工程文档（v0.1.0 → v0.4.0，含 `SPEC.md`、`SECURITY.md`、`AGENTS.md`、`CHANGELOG.md`、`docs/*`、`crates/agy-usage-core`、`agent`、`apps/worker`、`apps/web`、`scripts`）。
> 2. `需求文档.pdf`（共 11 页）与 `Agy Family Monitor 2.0 功能需求文档（账号级绑定、实时配额管控与合规切号方案）.docx`（全量章节与策略矩阵表）。
>
> **目标定位**：面向全新 **仅适配 Windows（Windows-only）**、**GitHub 开源就绪（Zero-PII / Zero-Hardcode）**、**Cloudflare 自托管同步** 的 Antigravity 原生插件 `agy-family-control`，全面摸清 1.0 已实现基线与脆弱点，拆解 2.0 核心诉求，严格审查 Windows 进程/文件锁/OAuth/隐私合规风险，并给出工程架构取舍与原生化升级清单。

---

## 目录

1. [第一章：文档谱系澄清与 1.0 代码库现状盘点 (`agy-family-monitor`)](#第一章文档谱系澄清与-10-代码库现状盘点-agy-family-monitor)
2. [第二章：1.0 与 2.0 需求全景拆解（从“设备级事后账本”到“账号级实时护栏”）](#第二章10-与-20-需求全景拆解从设备级事后账本到账号级实时护栏)
3. [第三章：逐项可行性、脆弱性与合规性深度初审](#第三章逐项可行性脆弱性与合规性深度初审)
4. [第四章：面向 `agy-family-control` 的四维取舍与架构优化清单](#第四章面向-agy-family-control-的四维取舍与架构优化清单)

---

## 第一章：文档谱系澄清与 1.0 代码库现状盘点 (`agy-family-monitor`)

### 1.1 输入文档谱系核查与版本对齐

在全量解析两份外部需求文件与代码库文档后，首先澄清一个关键的文档谱系事实，避免团队在后续架构设计中混淆基线版本：

| 文档载体 | 实际版本与性质 | 核心边界定义 |
| :--- | :--- | :--- |
| 仓库内 `SPEC.md`（1,833 行） | **1.0 初始工程规格（v1.0）** | 5 人家庭组、按设备绑定、纯本地日志四类 Token 统计 + 中央计价 + 绝对值阈值提醒；明确声明“不查询官方额度百分比、不限制成员模型使用权限”。 |
| 仓库内 `CHANGELOG.md` + `docs/MONITORING.md` + `docs/MEMBERS.md` + `docs/ACCEPTANCE.md` | **1.0 演进后实际落地基线（v0.2.0 → v0.4.0）** | 扩容至 6 人（1 管理员 + 5 普通成员）；新增 `agy --print /usage` 四桶官方余额采样与经验性金额校准、Cloudflare `send_email` 异常告警队列、管理员远程调频（1–60 分钟）/暂停/单次手动采集、成员软停用与平滑覆盖升级。 |
| `需求文档.pdf`（11 页）与 `Agy Family Monitor 2.0 功能需求文档（...）.docx` | **同一份 2.0 草案需求文档（v2.0-draft FRD）的双格式导出** | 经逐段与表格比对，`需求文档.pdf` 系该 2.0 文档的排版打印版，两者正文与表格 100% 同源。提出从 v0.4.0 跃迁至“Google 账号级绑定、6 选 N 授权、秒级强度采集、DO + WFP 断网硬阻断、双模式切号与双进程防篡改”。 |

---

### 1.2 1.0 代码库（v0.4.0）全栈技术栈与模块拓扑

`agy-family-monitor` 是一个结构清晰、测试覆盖率较高（共 104 项自动化测试：57 Rust + 41 Worker + 6 Web）的 Rust + TypeScript Monorepo：

1. **`crates/agy-usage-core`（核心只读解析库，Rust 2021，MSRV `1.98`）**
   - **依赖特征**：仅依赖 `serde`、`serde_json`、`chrono`、`rusqlite (bundled)`、`prost (0.14)`、`hmac`、`sha2`、`hex`；**完全剥离了上游 CC Switch 的 Tauri、网络、代理与 UI 依赖**（固定上游提交 `51fce968bca807aeee93be9420c651afb582c2c8`，MIT 协议归属完整）。
   - **子模块职责**：
     - `discovery.rs`：扫描 `%USERPROFILE%\.gemini\antigravity-cli\brain`（标记为 `antigravity_cli`）、`%USERPROFILE%\.gemini\antigravity\brain`（标记为 `antigravity_ide`）、`%USERPROFILE%\.cc-switch\agy\*\antigravity-cli\brain` 及 `extra_roots`；执行 `canonicalize()` 防止符号链接越界，并按首次发现的 `session_id` 去重。
     - `records.rs` & `parser.rs`：逐行流式读取 `<session_id>/.system_generated/logs/transcript_full.jsonl`，存入 `BTreeMap<u64, Record>`（同一 `step_index` 出现多次时**最后一行覆盖旧值**，并丢弃对话正文只留元数据）。仅提取 `type == "PLANNER_RESPONSE"` 且 `status == "DONE"` 的记录，统计 `input_tokens`、`output_tokens`、`cache_read_tokens`、`cache_write_tokens`（不重复累加 `reasoning_tokens`，总计超 `i64::MAX` 时拒绝以防 D1 溢出）。
     - `model_resolver.rs` & `native_models.rs`：严格按三层优先级恢复模型名且禁止用当前模型猜测历史：① 行内显式 `model` 字段 → ② 同会话前序 `USER_INPUT` 中 `"Model Selection ... to <Model>"` 设置变更继承 → ③ 只读打开兄弟目录 `conversations/<session>.db`（`SQLITE_OPEN_READ_ONLY | SQLITE_OPEN_NO_MUTEX`，`busy_timeout=0`），查询 `steps (step_type=15)` 的 Protobuf `field 20 -> field 3` 拿到生成索引，再查 `gen_metadata` 的 `field 1 -> field 21 (tiered model_id)` 与 `field 19 (base model)` 独立解码 → ④ 兜底标记 `"unknown"`。
     - `normalizer.rs`：定义带 `#[serde(deny_unknown_fields)]` 的 `UploadEvent` 白名单结构（原始 `UsageEvent` 故意不实现 `Serialize`，从类型系统根绝误序列化风险）；用设备专属 32 字节 `pseudonym_key` 计算域分离的 `HMAC-SHA256`（`agy-session-v1\0` 与 `agy-event-v1\0` + 大端长度前缀），生成不可逆的 `session_key` 与 `event_id`。

2. **`agent`（Windows 单文件客户端 `AgyFamilyMonitor.exe`）**
   - **技术栈**：`tokio`（`current_thread` 单线程异步运行时）、`reqwest`（`rustls-tls`，强制 `https_only(true)` 且 `redirect(Policy::none())` 严防重定向泄露 Bearer Token）、`rusqlite`、以及**同时混用了 `windows-sys 0.61` 与 `windows 0.62`**。
   - **本地存储与配置**：默认位于 `%LOCALAPPDATA%\AgyFamilyMonitor\`，包含 `config.json`（内含 Base64 编码的当前用户态 DPAPI 密文 `protected_credentials`）、`data.db`（WAL 模式 SQLite，含 `events_queue`、`scanner_state`、`notifications`、`agent_state` 四张表）、`agent.marker` 归属标记文件与 `logs\agent.log`（1 MiB 滚动）。
   - **后台调度与通信机制**（`background.rs` + `collection.rs` + `uploader.rs`）：
     - `CreateMutexW` 创建 `Local\AgyFamilyMonitor-<sha256(data_dir)>` 保证单数据目录单实例。
     - 3 个 Tokio 定时器：`work`（每 15 秒 tick 一次检查采集是否到期及上传待发队列）、`heartbeats`（每 60 秒上报在线心跳、扫描健康度、待传队列数、官方配额采样并拉取服务端采集策略 `collection` 与手动采集指令 `collection_request`）、`alerts`（每 60 秒按游标拉取预警并弹 WinRT Toast，确认 ACK 后才推进游标）。
     - 批量上传每批最多 100 条，服务端回执 `inserted + updated + unchanged == batch.len()` 时才更新 `synced_hash = payload_hash`；网络失败按 30s → 60s → ... → 1800s 指数退避持久化重试；收到 HTTP 401/403（设备被撤销）立即置 `auth_blocked = true` 停止采集上传。
   - **配额采集方式**（`quota.rs`）：每次采集周期（且距上次查询至少间隔 300 秒，或收到管理员手动采集指令）异步拉起外部官方 CLI 子进程 `agy.exe --print /usage --output-format json`（`CREATE_NO_WINDOW`，剥离 `GEMINI_API_KEY` 与 `GOOGLE_GEMINI_BASE_URL` 环境变量，输出限长 256 KiB，超时 30 秒），仅提取 4 个固定桶的 `remaining_ppm`（百万分比整数）与 `reset_at_ms`。
   - **自启与通知**（`windows/autostart.rs`、`toast.rs`）：通过 COM `IShellLinkW` 在用户开始菜单创建写入了 `System.AppUserModel.ID = "AgyFamilyMonitor.App"` 的 `.lnk` 快捷方式以获取 WinRT Toast 权限；生成 UTF-16LE BOM XML 调用 `schtasks.exe /Create` 注册当前用户 SID `InteractiveToken` + `LeastPrivilege` 登录自启任务（无需管理员权限）。

3. **`apps/worker`（Cloudflare Workers + D1 后端）**
   - **技术栈**：Hono `4.13`、`jose`（校验 Cloudflare Access `Cf-Access-Jwt-Assertion` RS256 签名、issuer、audience 与邮箱声明）、`zod 4.6`（全接口 `z.strictObject` 入参校验）、Cloudflare D1（5 个增量 SQL 迁移，共 13 张业务表）与 Cloudflare Email Routing `send_email` 绑定。
   - **双域名同 Worker 架构**：Dashboard 域名挂载 Cloudflare Access 保护（Worker 二次核验 JWT 邮箱属于 D1 `members.status = 'active'`，防请求头伪造且变更接口校验同源 `Origin` / `Sec-Fetch-Site`）；Agent API 域名绕过交互式 Access，使用 `Authorization: Bearer <64-hex device_token>`（D1 仅存 SHA-256 `token_hash`）。
   - **核心引擎**：
     - `pricing.ts`：中央整数微美元计价（`BigInt` 运算四舍五入，支持 `-high/-medium/-low/-thinking/-tiered` 后缀剥离回退基础模型及按 `effective_from` 匹配历史生效价格；未收录模型标为 `unpriced` 且 `cost_micro_usd = NULL`）。
     - `alerts.ts` & `monitor.ts`：由两条错峰 Cron（`*/5 * * * *` 跑绝对阈值预警，`2-59/5 * * * *` 跑共享池校准对账，规避免费层单次调用 D1 查询数上限）驱动。`monitor.ts` 用 D1 `monitor_lock` 表实现分布式互斥租约，通过“同期全组 API 等效费用 ÷ 主读数设备 `remaining_ppm` 下降值”取最多 30 个有效样本的中位数动态校准 4 个桶的满额美元容量，并对持续两次异常窗口的“在线零用量”、“读数冲突（差 >10%）”、“价格缺失”、“额度缺口（>$5 且 >30%）”写入告警与 `email_outbox`（带 10 分钟发送租约与指数退避重试）。

4. **`apps/web`（Vue 3 + ECharts 管理与成员仪表盘）**
   - 6 个视图（家庭总览、家庭成员、使用记录、模型分析、预警中心、管理员专属设置页），由 Workers Static Assets 托管；内置 `?demo=1` 纯前端合成演示模式（不触发真实 API），已完成桌面与 390px 移动端响应式适配。

---

### 1.3 1.0 代码库未完成项与深层工程脆弱点（源码级审计发现）

对照源码实现与 `docs/ACCEPTANCE.md` 验收记录，1.0（v0.4.0）虽完成了单机对账与线上基础闭环，但存在 **7 处严重制约可用性、扩展性与开源合规的脆弱点**：

1. **官方配额探针在 Windows 真实环境中极易失效且硬编码僵化（`agent/src/quota.rs#L78,#L100-L159`）**
   - 客户端完全依赖成员电脑额外安装并独立登录 `agy.exe` CLI。在 `docs/ACCEPTANCE.md`（第 120、172 行）中，连开发者本机实测 `--check-quota` 都返回 `status = not_installed`——因为绝大多数 Windows 用户仅安装使用 Antigravity IDE，并未单独配置 CLI 二进制路径。
   - `quota.rs#L78` 与服务端 `monitor-config.ts#L2` 将 `bucket_id` 死锁为 4 个常量 `["gemini-5h", "gemini-weekly", "3p-5h", "3p-weekly"]`。一旦官方 `/usage` 返回新增独立桶（如 2.0 提及的 `argon` 独立桶）会被直接忽略；更脆弱的是 `quota.rs#L88` 只要发现任意一个已知桶处于刚到点尚未刷新的 `reset <= now` 状态，整个 `parse()` 直接返回 `None`，导致其余正常桶读数一并作废！
2. **重启冷态全盘重扫的 I/O 退化缺陷（`agent/src/tracker.rs#L27,#L61,#L90` + `queue.rs#L35`）**
   - `SPEC.md` 原计划用 `notify` 做文件监听并用 SQLite `scanner_state` 跳过未变更文件；但 v0.4.0 移除了未完成的 `watcher.rs`，而 `Tracker::collect` 虽然在每次扫描后调用 `queue.scanned(&key, meta.len(), ...)` 写入 SQLite `scanner_state` 表，**却从未在启动时从 `scanner_state` 读回状态**（因为表主键存的是 HMAC 后的 `session_key`，无法反向映射回磁盘 `PathBuf`，去重缓存 `self.files` 仅存于内存 `HashMap`）。
   - **后果**：每次 Windows 开机登录或客户端升级重启，Agent 都会把本机历史累积的数百乃至数千个会话的 `transcript_full.jsonl` 与 `conversations/<session>.db` **从头到尾全量读取解析一遍**，仅靠最后入队时对比 `events_queue.payload_hash` 阻止重复上传。随着使用月份增长，开机冷启动磁盘 I/O 与内存峰值将持续恶化。
3. **设备死绑成员（`device_id -> member_id`），彻底缺乏账号身份感知（`apps/worker/src/agent.ts#L56,#L194`）**
   - 服务端将某台电脑的 `device_token` 静态绑定到单一 `member_id`。成员在自己电脑上切换到个人非家庭 Google 号、公司号，或家人在书房公用电脑上切换各自账号时，所有 Token 消耗被无差别混记入同一家庭成员账下，既侵犯个人非家庭工作隐私，又污染共享池校准基线。
4. **“全员绑定硬门槛”导致共享额度监控在现实家庭中长期瘫痪（`apps/worker/src/monitor.ts#L73-L75,#L520`）**
   - `monitor.ts` 硬性要求 `members.length >= config.expected_members && bound === members.length` 才将 `ready` 置为 `true`。在 6 人 Google 家庭组中，只要有 1 名长辈/亲友从不使用 Antigravity（因而未安装客户端），或者在“6 选 3”部分授权场景下，整个服务端的额度区间构建、动态校准与异常邮件告警就会直接短路退出并清空所有未决状态。
5. **Cloudflare D1 原始表全扫导致的读放大与免费额度击穿隐患（`apps/worker/src/dashboard.ts#L203`、`agent.ts#L240-L246`）**
   - 后端没有设计任何按天/按小时/按配额窗口的预聚合表（Rollup Table）。每次打开网页调用 `GET /api/v1/dashboard/trends`（时间跨度上限竟允许 `3660` 天！），Worker 都执行 `SELECT occurred_at_ms, total_tokens, cost_micro_usd, pricing_status FROM usage_events WHERE ...` **将成千上万条 Step 级原始记录全部读入 Worker 内存用 JS 循环按日聚合**；`/summary`、`/members`、`/models` 同样每次全范围聚合 `usage_events`。
   - 同时 `POST /api/v1/agent/events` 每上传 100 条事件，在单个 `DB.batch` 中派发 **201 条 SQL 语句**（每条事件 1 条 `INSERT ON CONFLICT DO NOTHING` + 1 条 `UPDATE WHERE payload_hash != ?`），紧接着还在请求热路径上同步执行一次全组多周期聚合 `evaluateAlerts()`！高频使用下极易逼近 Cloudflare D1 Free Tier 每日 500 万行读取上限。
6. **Windows 系统通知禁用时的游标死循环 Bug（`agent/src/notifier.rs#L47` + `windows/toast.rs#L103`）**
   - 当 Windows 用户在系统设置或专注助手中关闭了应用通知（`notifier.Setting() != NotificationSetting::Enabled`）时，`toast::show` 返回 `Err("Windows 通知被禁用，通知游标已保留")`，导致 `notifier::poll` 直接中断退出，既不向服务端发送 `POST /alerts/ack` 也不更新本地 `notification_cursor`，致使客户端每 60 秒无限重拉同一批历史预警。
7. **开源仓库硬编码维护者私有生产域名（`agent/src/config.rs#L54`、`apps/worker/src/dashboard.ts#L589`、`monitor.ts#L156`）**
   - 客户端 `Config::default()` 默认将 `api_base_url` 指向 `https://agent-token.lupages.com`，Worker 告警与测试邮件正文硬编码 `https://token.lupages.com/#alerts`。第三方开源用户若漏传 `--server` 参数或直接部署 Worker，会造成请求外泄至维护者域名或邮件跳转错乱。

---

### 1.4 跨平台与上游兼容历史包袱（在 `agy-family-control` 纯 Windows 插件定位下可大幅精简项）

由于 `agy-family-control` 明确收敛为 **仅支持 Windows + Antigravity 原生插件形态**，1.0 代码库中以下历史包袱可彻底移除或重构瘦身：

| 包袱类别 | 1.0 涉及代码位置 | 冗余原因与精简空间 |
| :--- | :--- | :--- |
| **伪跨平台条件编译桩** | `discovery.rs#L32`、`quota.rs#L113,#L127`、`windows/mod.rs#L34,#L75`、`windows/dpapi.rs#L55`、`windows/toast.rs#L76,#L124` | 代码库到处散落 `#[cfg(windows)]` 与返回错误的 `#[cfg(not(windows))]` 占位实现，且 `Cargo.toml` 把 Windows 依赖放在 `[target.'cfg(windows)'.dependencies]` 下。纯 Windows 项目可直接移除所有非 Windows 分支，简化模块层级。 |
| **双套 Windows Rust 绑定混用** | `agent/Cargo.toml#L25-L26` | 同时引入了底层 C ABI 的 `windows-sys = "0.61"` 与庞大 COM/WinRT 封装的 `windows = "0.62"`，显著拉长编译时间并增大二进制体积。 |
| **CC Switch 兼容与对账脚手架** | `discovery.rs#L53-L69`、`cli.rs#L13,#L24`、`config.rs#L44`、`reconcile.rs`（整文件 162 行） | 自动扫描 `.cc-switch/agy/*` 私有目录、`--cc-switch-dir`、`--cc-switch-db` 以及连接 CC Switch SQLite `proxy_request_logs` 表对账的 `--reconcile` 模式，仅在 1.0 P1 阶段用于证明解析一致性，现已固化为单元测试，无需带入新插件运行时。 |
| **外部命令行工具拼接 Win32 操作** | `windows/autostart.rs#L25-L46,#L119-L198` | 用 `whoami.exe /user /fo csv` 子进程拿 SID、写临时 XML 调 `schtasks.exe`、用 `taskkill.exe /F /IM AgyFamilyMonitor.exe` 按映像名盲杀进程。转为 Antigravity 原生插件（由 IDE/CLI 生命周期拉起 Hook 与 MCP Sidecar）后，绝大部分自启任务与双击黑框控制台菜单（`main.rs` `AllocConsole` 交互）均可直接淘汰！ |

---

## 第二章：1.0 与 2.0 需求全景拆解（从“设备级事后账本”到“账号级实时护栏”）

### 2.1 产品核心定位跃迁对比

| 维度 | 1.0（v0.4.0 已实现基线） | 2.0 FRD（v2.0-draft 规划需求） |
| :--- | :--- | :--- |
| **绑定粒度** | **设备级死绑**（1 台电脑 = 1 个固定家庭成员） | **Google 账号级动态识别**（按当前激活邮箱 HMAC 归属，支持同机多号与切私人号直通） |
| **权限模型** | 6 人全员平等共享观察，无配额切分，无未授权拦截 | **“6 选 N”精细授权**（如 6 人家庭组仅授权 3 人独立额度或保底+弹性池，其余 3 人设为 0 额度受限） |
| **采集时效与指标** | 默认 300 秒轮询全扫 JSONL；仅统计四类累计 Token 与等效美元 | **< 2 秒文件事件增量采集**；新增瞬时燃烧率（Burn Rate）、并发度/RPM、150k 上下文膨胀与缓存命中率监控 |
| **管控力度** | **纯事后观察**（超阈值仅弹 Toast 与站内记录，绝不阻断） | **80% / 95% / 100% 三级渐进管控**（耗尽或未授权家庭号立即在本地硬阻断 AI 推理请求，不强杀 IDE） |
| **切号与恢复出路** | 无任何账号感知或切号引导 | **三大即时出路**（双模式合规一键切个人号 1 秒解封、向管理员一键申请临时加额、等待重置倒计时） |
| **云端同步架构** | Workers 无状态 HTTP + D1 + 双 5 分钟 Cron | Workers + **单例 `FamilyQuotaCoordinator` Durable Object（WebSocket 实时推送指令）** + D1 |
| **客户端进程形态** | 用户态单进程 `AgyFamilyMonitor.exe`（`LeastPrivilege`） | **`AgyFamilyService.exe`（`SYSTEM` 服务 + WFP 防火墙）+ `AgyFamilyTray.exe`（用户态托盘）** + Fail-Closed 租约 |

---

### 2.2 2.0 核心功能模块、状态机、数据模型与交互流程逐章拆解

#### （一）账号分类状态机与管控策略矩阵（2.0 第 2 章 & 第 3.1 章 F1）

2.0 将本机当前 Antigravity 登录态划分为 **4 个运行态**（3 类主账号状态 + 未登录态）：

```
                      +-----------------------------------+
                      |         Signed Out (未登录)        |
                      +-----------------+-----------------+
                                        | 检测到活动凭据 / app_storage 变更
                                        v
                   本地计算 email_hmac = HMAC-SHA256(family_salt, email)
                                        |
         +------------------------------+------------------------------+
         | 命中 family_accounts          | 命中 family_accounts          | 未命中家庭名册
         | 且 policy == 'authorized'    | 且 policy == 'restricted'    | (个人号/公司号/学校号)
         v                              v                              v
+------------------------+    +------------------------+    +---------------------------+
|   Authorized Family    |    |   Restricted Family    |    |   Non-Family Bypass       |
|  (已授权家庭共享账号)    |    |  (未开放权限家庭账号/0额) |    |  (非家庭外部账号静默直通)   |
+-----------+------------+    +-----------+------------+    +-------------+-------------+
            |                             |                               |
  [开启秒级增量采集+强度上报]     [零对话采集，仅记拦截心跳]        [零扫描/零入队/零上报/零限流]
  - <80%: 正常放行 + 双环面板     - 立即触发 0 额度熔断阻断         - 1 秒内解除一切阻断策略
  - ≥80%: 一级温和 Toast 提醒    - 弹窗提示未开通共享权限           - 推进游标直接丢弃该时段事件
  - ≥95%: 二级冲刺预警/建议降档   - 引导一键切换至个人账号           - 呈现灰绿色“个人号直通”标识
  - ≥100%: 三级精准硬阻断推理
```

- **F1 身份识别与防串账机制要点**：
  1. **主探针**：只读读取当前 Windows 用户凭据管理器（Credential Manager）中的 `gemini:antigravity` 条目，解包 `go-keyring-base64:` JSON 载荷，提取 `id_token_email` 并校验与 JWT `id_token` 内 `email` 声明一致，计算 `refresh_token` 前 12 位 SHA-256（`refreshHash`）用于变更检测，随后立即将内存缓冲区清零（Zero-fill）。
  2. **辅助探针**：交叉核验 `%APPDATA%\Antigravity\app_storage.json` 中的 `agy.onboarding.lastLoginUsername`（兼容 `jetski.onboarding.lastLoginUsername`）。
  3. **触发频率**：启动时、凭据/存储文件变更时、Antigravity 进程启动时，以及每 3 秒轻量轮询。
  4. **时间轴账本隔离（`account_timeline`）**：本地记录每次账号切换的 `(account_hmac, since_ms)`；解析某条 `PLANNER_RESPONSE`（`occurred_at_ms`）时按时间戳落入的区间判定归属——若属于非家庭号则直接推进偏移游标并丢弃；若同机先后登录家庭成员 A 和 B，则按各自 `account_hmac` 精准分账。

#### （二）Google 合规切号方案与安全红线（2.0 第 3.2 章 F2）

- **四条架构级防封号红线**：
  1. **禁跨机共享或云端下发 Token**：绝不在云端托管 OAuth 凭据，必须在成员本机走官方浏览器登录。
  2. **禁 TLS 中间人劫持与二进制篡改**：不装自签名根证书、不改 `Antigravity.exe` / `language_server.exe`、不伪造请求头，规避触发官方内部安全模块（`sir_flash_lite`、`severe_internal_risks_agy`、`agy_tool_safety`）。
  3. **禁运行态热覆盖系统凭据**：防止存活的 Go 进程 `language_server.exe` 将内存中的旧账号 `TokenSource` 刷新写回凭据库，与新写入凭据杂交成 **“A 账号邮箱 + B 账号 Refresh Token”嵌合体污染凭据（Chimera Credential）** 导致 Google 风控锁号。
  4. **强制 120 秒切号冷却（`SWITCH_COOLDOWN_MS = 120_000`）**：禁止脚本化高频切号。
- **双模式切号交互流程**：
  - **标准模式（零凭据库写操作）**：引导用户在 Antigravity 原生设置页点击 `Sign Out` 并在系统浏览器登录个人号 → 探针检测到变为非家庭号 → 引导干净重启一次客户端清理残留 `language_server` → 放行。
  - **快捷模式（本机已备份槽位 5 步冷态切换）**：仅针对本机已登录并以 DPAPI + Credential Manager 本地隔离槽位备份的“家庭号 ↔ 个人备用号”：① **Pre-check**（校验槽位 `id_token_email` 与 JWT 一致且哈希未跨槽位重复，异常则 `quarantined` 隔离）→ ② **Graceful Shutdown & Fail-Closed Writer Check**（提示保存文件，关闭当前用户 `Antigravity.exe`，轮询确认 `Antigravity.exe`、`language_server*.exe`、`agy.exe` 100% 退出，超时残留则中止替换）→ ③ **Post-Exit Settle**（全退后静置 450ms，原子写入 `gemini:antigravity`，删除 `%APPDATA%\Antigravity\credential-user-scope` 与 `%USERPROFILE%\.gemini\jetski-standalone-oauth-token`，同步更新 `app_storage.json` 的 `lastLoginUsername`）→ ④ **Readback Verification**（回读校验邮箱与指纹哈希）→ ⑤ **Clean Environment Relaunch**（剥离 `ANTIGRAVITY_LS_ADDRESS`、`ANTIGRAVITY_CSRF_TOKEN` 等残留环境变量后重拉 `Antigravity.exe`）。

#### （三）秒级强度采集、多桶配额账本与幽灵抓鬼（2.0 第 3.3 章 F3 & 第 3.4 章 F4）

- **F3 秒级采集与实时强度维度**：
  - 依靠 Windows `ReadDirectoryChangesW` 监听 `brain` 目录，本地 SQLite 记录每个会话的 `last_byte_offset` 与已完成 `step_index` 集合做增量读取，并只读查询 `conversations/<session>.db` 补全最新模型字典（Gemini 4 Argon/Carbon/Hydrogen/Neon、Claude Opus/Sonnet 5.5/4.6、GPT-OSS 120B、Orchestrator）及压缩消耗。
  - 活跃推理期间每 5–10 秒上报强度快照（`intensity_json`）：① **瞬时燃烧率（Burn Rate）**（近 1m/5m 等效美元/分钟与占池 PPM/分钟）；② **并发会话数与每分钟推理步数（Steps/min）**；③ **上下文压力与缓存命中率**（单步 `input_tokens + cache_read_tokens` 持续 > 15 万 Token 且高频掉缓存时自动弹窗建议新建会话或压缩上下文）。
- **F4 个人分桶账本与云端协同**：
  - **周期严格绑定官方桶 `reset_at_ms`**：涵盖 `gemini-5h`、`gemini-weekly`、`3p-5h`、`3p-weekly` 及 `argon-5h`。
  - **两种家庭分配策略**：① **定额白名单模式**（如 3 人各 `333,333 PPM`，另外 3 人设为 `0 PPM` 禁用）；② **保底 + 弹性共享池模式**（如 3 人各保底 25%，留 25% 公共弹性池供重度任务自动借用；当官方整池总剩余 `< 20%` 时自动关闭弹性借用保护未用成员保底额度）。
  - **未知模型旗舰兜底预扣费**：`unpriced` / `unknown` 模型不再按 0 费用放行，按所属桶最高档单价（Gemini 桶按 Argon、第三方桶按 Opus 5.5）实时预扣并标记 `provisional_priced`，管理员补录正式价格后自动重算平账。
  - **官方差额动态校准与“幽灵偷用检测（Shadow Drain Detection）”**：按主读数设备的官方 `remaining_ppm` 实际跌幅动态校准各授权成员消耗 PPM；若所有在线授权客户端上报消耗为 0（或极低），但官方共享池 `remaining_ppm` 在 5 分钟内显著下跌（如 `> 1.5%`），判定存在“未安装插件的受控外设备偷用家庭池”，2 分钟内发高优告警邮件与面板提醒。
  - **Durable Object 协调层**：引入家庭单例 `FamilyQuotaCoordinator` Durable Object，维持客户端轻量 WebSocket（断线退化快心跳），内存级汇总消耗并在耗尽瞬间毫秒级下推 `ENFORCE_BLOCK` 指令，异步批量落盘 D1。

#### （四）三级温情限流、即时出路与双进程防篡改架构（2.0 第 3.5 章 F5 & 第 3.6 章 F6）

- **F5 三级限流与三大出路**：
  - **80% 温和提醒**（右下角非抢焦点 Toast + 琥珀色图标 + 超大上下文省流提示）→ **95% 冲刺预警**（建议保存阶段成果或切 Flash 低耗模型收尾）→ **100% / 未授权家庭号精准硬阻断**（保持 `Antigravity.exe` 编辑器窗口、代码编辑、终端与 Git 正常运行，主张通过 **Windows Filtering Platform (WFP)** 进程级防火墙仅阻断受限家庭账号会话下的 `language_server*.exe` 与 `agy.exe` 外网连接，或本地推理网关返回中文 HTTP 429）。
  - **三大一键出路**：① **出路 A：一键合规切个人号**（探针确认变为非家庭号后 1 秒内自动解封 WFP）；② **出路 B：向管理员申请临时加额**（提交申请写入 `quota_override_grants`，管理员在网页/邮件一键批准后 DO 实时下推秒级解封，仅当前 `window_reset_at_ms` 周期内有效）；③ **出路 C：等待本轮自动重置**（展示精准倒计时，到点自动解封并通知）。
- **F6 双进程权限分离架构**：
  - `AgyFamilyService.exe`（`NT AUTHORITY\SYSTEM` 系统服务，ACL 防普通成员强杀或改库，管日志采集、DO WebSocket 与 WFP 开关）+ `AgyFamilyTray.exe`（用户桌面态托盘，管只读检视当前用户凭据库邮箱哈希、双环 UI、Toast 与用户态安全切号重启）+ **Fail-Closed Lease 租约保护**（曾登录受管家庭号时，若用户态探针失联则系统服务自动收紧放行租约）。

#### （五）2.0 Cloudflare D1 新增与扩展数据模型（2.0 第 4 章）

| 表名 | 类型 | 主键与核心字段设计 |
| :--- | :--- | :--- |
| `family_accounts` | 新增 | `id (PK)`, `member_id (FK)`, `email_masked`（如 `al***@gmail.com`）, `email_hmac (UNIQUE)`, `access_policy ('authorized' \| 'restricted')`, `updated_at_ms` |
| `member_quota_policies` | 新增 | `(member_id, bucket_id) (PK)`, `allocated_ppm (0..1000000)`, `burst_max_ppm (0..1000000)`, `hard_block_enabled (0\|1)` |
| `quota_override_grants` | 新增 | `id (PK)`, `member_id`, `bucket_id`, `extra_ppm`, `window_reset_at_ms`, `status ('pending' \| 'approved' \| 'rejected')`, `approved_by`, `created_at_ms` |
| `usage_events` | 扩展 | 新增 `account_hmac`（按实际激活家庭号精准记账，解耦 `device_id` 死绑）、`provisional_priced`（兜底预扣标识） |
| `devices` | 扩展 | 新增 `active_account_mode ('authorized_family' \| 'restricted_family' \| 'non_family_bypass' \| 'signed_out')`、`intensity_json`（`burn_rate_micro_usd_per_min`, `steps_per_min`, `max_context_tokens`, `active_sessions`） |

---

## 第三章：逐项可行性、脆弱性与合规性深度初审

> **总体判断**：2.0 文档在**产品痛点捕捉**（账号级归属、非家庭个人号 100% 静默直通、6 选 N 配额池化、三级温和预警与临时提额互动）上非常精准；但其**底层客户端实现方案**（`SYSTEM` 系统服务 + `WFP` 内核防火墙断网 + 高频解包系统凭据库 + 快捷模式直接覆写 `gemini:antigravity` 凭据与内部缓存 + 常驻 DO WebSocket）存在严重的**过度工程化、Windows 权限/文件锁冲突、封号风控隐患与开源信任危机**，必须在 `agy-family-control` 中做根本性的“去驱动化、原生插件化”重构。

---

### 3.1 Windows 进程、文件锁、权限边界与机制冲突审查（崩溃与封号风险）

#### 1. 【高危崩溃风险】`NT AUTHORITY\SYSTEM` 服务跨安全上下文读取用户态 SQLite WAL 数据库的 ACL 锁死陷阱（2.0 F6 vs F3）
- **冲突机理**：2.0 F6 规定由运行在 Session 0、`NT AUTHORITY\SYSTEM` 权限下的 `AgyFamilyService.exe` 负责增量日志采集，同时 F3 要求采集器只读打开 `%USERPROFILE%\.gemini\antigravity\conversations\<session>.db`（SQLite WAL 模式）。
- **Windows 真实行为**：
  1. 在 SQLite WAL 模式下，即使传入 `SQLITE_OPEN_READ_ONLY`，读取进程仍需访问/映射共享内存索引文件 `<session>.db-shm` 并检查 `<session>.db-wal`。若恰逢用户进程刚关闭或切换的瞬态窗口，`SYSTEM` 服务触碰或意外创建了带有 `SYSTEM / Administrators` 默认 DACL 的 `-shm` 锁文件，当前普通标准用户权限运行的 `Antigravity.exe` / `language_server.exe` 再次写入该会话数据库时将直接触发 **`ERROR_ACCESS_DENIED` / `SQLITE_READONLY` / `SQLITE_CANTOPEN`**，导致用户正在进行的 AI 会话彻底崩溃或历史记录损坏！
  2. `SYSTEM` 服务运行在隔离的 Session 0，无法直接访问交互登录用户的 `HKEY_CURRENT_USER`、用户态环境变量 `%USERPROFILE%`/`%APPDATA%`（特别是在多用户家庭公用电脑 Fast User Switching 场景下），也无法读取归属用户登录会话保护的 Windows Credential Manager 与 DPAPI 数据，必须依赖复杂的命名管道（Named Pipe）双进程 IPC。一旦用户态托盘升级、卡顿或被杀软拦截失联，2.0 的“Fail-Closed Lease 租约收紧”就会误触发系统级断网，把正常写代码的用户锁死在门外！

#### 2. 【高危体验与生态风险】基于 Windows Filtering Platform（WFP）掐断 `language_server*.exe` 网络引发的重试风暴与杀软拦截（2.0 F5）
- **冲突机理**：2.0 F5 试图通过 WFP 进程级防火墙过滤驱动阻断 `language_server*.exe` 与 `agy.exe` 的外网连接来实现“不杀编辑器的精准阻断”。
- **四大工程缺陷**：
  1. **职责耦合误伤**：Antigravity 的 `language_server`（Go 守护进程）并非纯粹的“对话推理发包器”——它同时承担本地 IDE 状态同步、插件/MCP 工具连接、身份会话保活与后台刷新。在传输层/网络层一刀切断网，会导致 `language_server` 陷入高频连接超时与重连风暴，拖慢 IDE 响应，甚至在 OAuth Token 刚好到期刷新失败时将用户登录态踢掉或损坏！
  2. **错误反馈黑盒化**：WFP 丢包或 RST 连接后，用户在 Antigravity 聊天框看到的只会是冰冷晦涩的 `Network Error / Connection Reset / Deadline Exceeded`，完全无法在聊天上下文中原位呈现“家庭 5H 额度已达上限”的友好中文说明（注：2.0 顺带提到的“若配置了本地推理网关则返回中文 HTTP 429”更直接违背了其自身 F2 红线 2“严禁 TLS 中间人劫持与代理篡改官方通信”！）。
  3. **开源分发信任灾难**：一个开源的 Antigravity 插件如果要求安装 `NT AUTHORITY\SYSTEM` 服务并调用 WFP 内核网络过滤引擎（行为特征与防火墙木马/EDR 驱动高度重合），在未购买昂贵 EV 硬件代码签名证书的情况下，会被 Windows SmartScreen 与主流终端杀毒软件高概率报毒拦截。

#### 3. 【数据失真风险】盲目 `byte_offset` 追加读取与 Antigravity JSONL 重写/模型继承机制冲突（2.0 F3 vs 1.0 已验证事实）
- 2.0 F3 提出“维护 `transcript_full.jsonl` 的 `last_byte_offset` 与已完成 `step_index` 集合，仅解析新增字节行”。这与 1.0 `crates/agy-usage-core` 实测验证过的三条底层日志规律直接冲突：
  1. **历史模型继承断裂**：当某条 `PLANNER_RESPONSE` 未显式携带 `model` 字段时，`parser.rs` 的 `inherited_models()` 依赖从该文件前序的 `USER_INPUT`（`Model Selection ... to <Model>`）继承当前选中模型。若只从 `last_byte_offset` 开始读且未在本地数据库持久化每个会话的 `current_inherited_model` 快照，增量步骤将大面积丢失模型信息而退化为 `unknown`！
  2. **Step 修正与文件重写漏算**：1.0 `AGENTS.md` 与 `records.rs#L103` 明确证实同一 `step_index` 会出现多行写入/后期 Token 修正（`rewritten_steps`），甚至文件被截断重写（新 `file_len < last_byte_offset`）。若简单用“已完成 `step_index` 集合”忽略同序号后续行，会导致修正后的真实 Token 无法更新。
  3. **并发流式写入半截行吞没**：`ReadDirectoryChangesW` 在 `language_server` 刚写出一半 JSON 行（尚未写入末尾 `\n`）时就会触发通知。若此时把 `last_byte_offset` 推进到文件末尾 `EOF`，这半截被判为 `malformed_line` 的步骤将被永久跳过丢失！

#### 4. 【版本脆弱风险】依赖私有 `conversations/<session>.db` 解析“上下文压缩消耗”（2.0 F3）
- 1.0 `native_models.rs` 已实机核验 `conversations/<session>.db` 内部存储的是未公开 Schema 的二进制 Protobuf Blob（`steps.metadata` tag 20 与 `gen_metadata.data` tag 1/19/21）。2.0 F3 进一步要求从该私有二进制库中拆解“上下文压缩（Compaction / Checkpoint）消耗”计入配额——一旦 Antigravity 升级调整内部 Protobuf tag 编号，解析器将静默失效或解码错位。计费账本应以公开稳定的 `transcript_full.jsonl`（及官方 Hook / Conversations 接口元数据）为唯一权威来源，原生 `.db` 仅限只读降级恢复模型名。

#### 5. 【逻辑与数学矛盾】“2 分钟内抓出未装插件偷用（Shadow Drain Detection）”在采样链路上的不可达性（2.0 F4）
- 2.0 一方面说“官方 `/usage` 共享桶在 **5 分钟**内显著下跌（如 >1.5%）”，另一方面承诺“服务端在 **2 分钟**内发送高优抓鬼告警”。
- **现实漏洞**：
  1. **主读数盲区**：服务端自身没有（也严禁持有）家庭 Google 账号的 OAuth Token，官方 `/usage` 读数完全依赖某台“登录了家庭号的在线受控客户端”定期采样上报。如果当前已授权的 3 名成员恰好都关机了、或者**都切到了自己的非家庭个人号（Bypass 模式）**，全世界没有任何一台受控客户端能读到该家庭组的官方 `/usage` 余额！此时未装插件的第 4 人即使把共享池烧光，服务端也拿不到一条新的 `remaining_ppm` 读数。
  2. **误报伤及家庭信任**：即便有授权成员在线空闲提供读数，官方额度百分比并非实时线性微美元计费器（存在服务端异步结算延迟、模型隐藏倍率调整及显示精度阶梯跳变）。授权成员 3 分钟前刚结束一个重型 Agent 循环，官方余额延迟下跌 1.5%–2%，极易被误判为“有人未装插件偷用”，在家庭内部引发无端猜忌。

---

### 3.2 「实时配额管控」本地侧防轮询风暴、防误杀任务与防状态失步审查

1. **如何避免本地与云端轮询风暴？**
   - **2.0 方案的轮询叠加隐患**：每 3 秒查一次 Windows 凭据管理器 + `ReadDirectoryChangesW` 无去抖监听所有 `brain` 子目录（当用户运行 `/swarm` 多子代理并发或高频工具调用时，`transcript_full.jsonl` 每秒产生数十次 `FILE_NOTIFY_CHANGE_SIZE` 事件）+ 每 5–10 秒推一次强度心跳 + 维持常驻 Cloudflare Durable Object WebSocket（注意：Cloudflare DO 按 **WebSocket 连接存活内存墙钟时间 GB-s** 计费，6 台电脑全天挂机连接 DO 极易耗尽免费额度或产生账单！）。
   - **工程化解方案**：
     - **用生命周期事件驱动替代高频盲轮询**：接入 Antigravity 原生 `hooks.json`（`PreInvocation`、`PostInvocation`、`Stop`、`SessionStart`），Hook 触发时 `stdin` 直接给出当前唯一活跃会话的 `transcriptPath`！平时零后台目录轮询；即使保留兜底监听，也必须加 **1.5–2 秒滑动窗口去抖合并（Debounce & Coalesce）**，且仅在 `PLANNER_RESPONSE / DONE` 产生新完整行时才触发增量入队。
     - **自适应心跳与无 DO 批处理**：空闲无推理时完全静默（仅 5 分钟极低频心跳或零请求），有新增推理事件时按 5–15 秒微批合并 HTTP 上报并在同一 HTTP 响应体中捎带返回（Piggyback）家庭池最新配额快照与管控指令，彻底省去常驻 WebSocket DO。

2. **如何避免误杀正在运行的关键 Agent 任务（半截代码修改 / `/goal` / `/swarm`）？**
   - **风险场景**：成员配额在 `99.4%` 时发起了一次代码重构提问，Agent 第 1 步修改了 `a.ts` 的接口定义，正准备第 2 步修改 `b.ts` 的调用方并运行测试时，配额跨过 `100.0%`。若此时立即在底层断网拦截，工程工作区将停留在编译破碎的半成品状态，甚至正在运行的后台任务/子代理变成孤儿进程！
   - **Turn 边界优雅熔断（Soft/Hard Dual-Gate）机制**：
     - **Turn 起点门控（100% 软阻断线，`invocationNum == 0`）**：当用户配额达到 `100%` 时，**允许当前已在执行途中的单个 Turn（`invocationNum > 0`）正常收尾完成当前工具链闭环**，并在下一个新用户提问（`invocationNum == 0`）发起模型请求前精准拦截终止！
     - **失控循环保险丝（例如 105% 或单轮超出预留弹性上限的硬熔断线）**：仅当用户在跑无人值守的超长循环（如 `/goal` 或 `/swarm` 连续数十次 `invocationNum`）且已穿透软阻断线继续消耗超过硬缓冲上限（如额外 5% 或 `burst_max_ppm` 耗尽）时，才在 `invocationNum > 0` 注入优雅终止指令（告知用户进度已安全停机保存）。

3. **如何处理离线与多设备并发下的配额状态不同步？**
   - **本地乐观预扣账本 + 云端权威对账**：客户端本地 SQLite 维护当前 `window_reset_at_ms` 周期内的本机已消耗估算值与上次云端下发的家庭成员配额快照。短时断网期间，本地按“上次同步配额余额 - 本机离线增量预扣”继续执行温和预警（Fail-Safe 软保护，不在网络故障时无故锁死用户 IDE），网络恢复补传后立即与云端权威账本对齐；所有时间窗口重置判断优先以官方桶返回的 UTC `reset_at_ms` 为准，并对本机系统时钟偏差超过 ±5 分钟的情况给出校时提示。

---

### 3.3 「合规切号方案」边界漏洞与 ToS 合规红线深度审查

2.0 F2 虽然意识到了 `Chimera Credential`（嵌合体凭据串号）的危害并提出了“标准模式 + 5 步冷态快捷模式”，但对其**快捷模式（由插件私自备份多账号凭据并直接覆写 `gemini:antigravity` 与内部 JSON 文件）**进行严苛边界推演后，暴露出 **5 个高危漏洞**：

1. **多窗口、独立 CLI、后台守护子进程与多桌面会话残留漏洞**
   - 用户可能同时打开了 2 个不同工作区的 Antigravity 窗口、在外部 PowerShell/Windows Terminal 中运行着 `agy` CLI 会话、或者某插件拉起了持久化的 MCP Sidecar 进程；在家庭公用电脑开启 Windows“快速用户切换（Fast User Switching）”时，后台锁定桌面会话里还跑着另一位家人的 `language_server.exe`。
   - 若切号器未能精确枚举并优雅排空当前用户 SID 下的全部关联句柄进程，哪怕只有 1 个后台 `language_server` 延迟退出并在 `atexit` 时刷写一次 Token，450ms 的固定静置等待（`Post-Exit Settle`）就会被击穿，瞬间制造出嵌合体污染凭据。
2. **官方客户端内部状态存储演进导致的“半截清理”风控漏洞**
   - 2.0 F2 硬编码清理 3 个非公开内部路径：活动凭据 `gemini:antigravity`、`%APPDATA%\Antigravity\credential-user-scope`、`%USERPROFILE%\.gemini\jetski-standalone-oauth-token`，并直接覆写 `%APPDATA%\Antigravity\app_storage.json` 的 `agy.onboarding.lastLoginUsername`。
   - **致命隐患**：Antigravity 作为持续高频迭代的桌面 IDE（含 Chromium/Electron WebView 存储层与 `~/.gemini/config/config.json`——官方 `plugin` 规范明确严禁外部脚本手改 `config.json`！），其内部登录态关联缓存随时可能增加新键名、Chromium Cookies/LocalStorage/IndexedDB 缓存或设备会话绑定指纹。外部插件靠逆向黑盒文件名做“外科手术式局部替换”，只要漏掉官方某次小版本新增的一个缓存字段，就会向 Google 服务器发出“新账号 OAuth Token + 旧账号会话上下文”的异常请求，直接触发风控异常！
3. **私自克隆持久化多账号 `refresh_token` 的令牌轮换失效与被盗风险**
   - 快捷模式要求插件把家庭号与个人号的完整 OAuth 凭据（含高权限 `refresh_token`）复制一份存入插件自己的“本地隔离槽位”。
   - 一方面，Google OAuth 刷新令牌在触发 Token Rotation（轮换）或安全重登后，插件备份槽位里的旧 `refresh_token` 再次写回并发起刷新可能触发 OAuth Token Reuse Detection（重放风控，导致整个会话族被吊销）；另一方面，这直接打破了 1.0 最宝贵的安全基石——**“本工具永不读取、永不落盘保存用户的 Google OAuth 凭据”**。
4. **净室重启（Clean Environment Relaunch）的父进程环境污染与权限降级问题**
   - 若切号操作由 Antigravity 内部子进程或高权限进程触发重启，子进程环境容易残留 `ANTIGRAVITY_LS_ADDRESS`、`ANTIGRAVITY_CSRF_TOKEN`、`PLUGIN_ROOT` 等内部运行时变量（清洗黑名单一旦漏项就会导致新实例连错旧端口或报错），或丢失 Explorer 标准桌面 Shell 环境。
5. **GitHub 开源项目的 Google / Antigravity ToS 合规红线**
   - **合规区**：Google 家庭组（最多 6 名真实家庭成员，每人使用各自独立的个人 Google 账号登录共享家庭订阅）在家庭内部自愿安装用量统计与防超额提醒插件，引导超额成员通过正规方式切换到自己的非家庭 Google 账号，完全符合消费者合理使用与隐私自治原则。
   - **违规高压线**：任何包含**“提取、导出、备份、自动化批量注入/热切换 Google OAuth Refresh Token”**代码的开源仓库，极易被灰产号商改造为“多租户共享号池切号器”，从而违反 Google API / Antigravity 服务条款（ToS）中关于凭据安全与禁止非授权账号池化共享的条款，甚至招致开源仓库被投诉下架。
   - **审计结论**：`agy-family-control` **必须彻底砍掉“私自备份与覆写 `gemini:antigravity` 凭据库”的黑盒快捷切号模式**，仅保留 **100% 零凭据写操作的“官方原生登出/登录引导模式”**，或采用操作系统/浏览器级正规支持的 **“独立 `--user-data-dir` / 独立环境快捷方式双工作台模式”**（家庭工作台 vs 个人工作台物理目录完全隔离，零凭据覆写、零串号可能！）。

---

### 3.4 隐私与安全风险全面排查（1.0 代码与 2.0 文档中的 PII 泄露隐患）

为确保 `agy-family-control` 达到严格的 **Zero-PII（零个人身份信息上云）** 与开源透明标准，以下将 1.0 源码与 2.0 规划中潜藏的隐私风险逐一列出：

| 风险编号 | 来源位置 | 隐患详情描述 | 严重等级 | 整改方向 |
| :--- | :--- | :--- | :---: | :--- |
| **P-01** | **1.0 代码** `migrations/0001_initial.sql#L2`、`dashboard.ts#L154`、`email.ts` | **云端 D1 明文存储全体成员原始 Google 邮箱与昵称**：`members.email`、`settings('monitor_email')` 与 `email_outbox.body` 均为明文落盘。一旦 D1 数据库泄露或备份外流，全套家庭成员真实邮箱直接暴露。 | **高危** | D1 禁止存储原始邮箱明文（及 `al***@gmail.com` 半明文掩码）；身份映射改用高强度随机 `Family Salt` 的不可逆盲化 ID `HMAC-SHA256(family_salt, email)`，昵称备注支持客户端 `AES-256-GCM` E2EE 加密后上云。 |
| **P-02** | **2.0 文档** §3.1.2 & §4.1 `family_accounts` | **向所有客户端下发 `family_salt` + 全组 6 人 `email_hmac` 名单导致彩虹表秒破**：家庭成员之间往往认识彼此的常用邮箱前缀；任一成员拿到下发至本机的 `family_salt` 和 6 条 `email_hmac`，在本地写 5 行脚本即可枚举反推出谁被管理员设为了 `restricted`（0 额度）以及所有人的邮箱！ | **高危** | **颠倒匹配流向或采用单成员作用域令牌**：绝不向客户端下发全组 6 人的哈希名册！客户端用本机持有的 `family_salt` 计算当前登录账号的单一 `account_blind_id` 向云端查询“仅属于该盲化 ID 的策略”（未命中仅返回无状态的 `bypass`，不暴露组内其他任何账号信息）。 |
| **P-03** | **2.0 文档** §2、§3.1 & §4.1 `devices.active_account_mode` | **私人账号直通态（`non_family_bypass`）成为家庭成员作息监视器**：客户端若实时向服务端心跳上报 `active_account_mode = 'non_family_bypass'` 及切换时间戳，管理员后台就能精确看到“某成员在深夜 23:40 打开电脑切到了私人账号用 Antigravity”，违背“个人号 100% 尊重个人空间与隐私”的承诺！ | **中高** | **严格静默离线等价原则**：只要本机未处于 `authorized_family` 激活态（无论是未开 IDE、未登录还是正在使用个人外部账号），对家庭云端而言一律表现为空闲/静默（不发送任何标识“正在用私人号”的状态位或强度指标）。 |
| **P-04** | **1.0 代码** `apps/worker/src/agent.ts#L267`、`dashboard.ts#L181` | **组内个人预警无隔离广播与逐条 Step 时间戳透明窥探**：1.0 中 `/api/v1/agent/alerts` 未过滤 `member_id`，成员 B 达到个人日限额时，全组 6 台电脑全部弹出点名道姓的桌面 Toast；且普通成员在 `/usage` 明细页能翻看其他成员每一条 `step_index` 的精确毫秒发生时间与模型。 | **中** | 个人级配额预警仅推送给本人设备（及可选管理员汇总）；普通成员面板默认仅展示组内聚合进度与脱敏占用态，不提供他人逐 Step 精确行为时间线。 |
| **P-05** | **2.0 文档** §3.1.1 主探针设计 | **每 3 秒高频读取解包 Windows Credential Manager 明文 OAuth Token JSON**：尽管文档要求提取 `id_token_email` 后做内存 Zero-fill，但在高级语言（JS/Rust 字符串分配与 JSON 反序列化）中很难保证堆内存副本 100% 擦除，且每 3 秒访问系统凭据库极易触发安全软件敏感凭据窃取告警。 | **中高** | 废除 3 秒凭据库轮询！优先使用不含 OAuth 密钥的只读应用状态源（如 `app_storage.json` 文件变更监听或本地接口）识别当前登录身份，零接触 `access_token` / `refresh_token`。 |
| **P-06** | **1.0 代码** `agent/src/config.rs#L54`、`dashboard.ts#L589`、`monitor.ts#L156` | **硬编码维护者私有域名 `agent-token.lupages.com` / `token.lupages.com`**：未显式传 `--server` 时默认向维护者实例发起网络请求。 | **中** | 开源客户端默认 `api_base_url` 必须置空（未配置云端地址前默认运行在**纯本地离线配额监控模式**，零外网连接！）。 |
| **P-07** | **1.0 代码** `apps/worker/src/agent.ts#L16` | **服务端读取 `CF-Connecting-IP`**：虽仅用于 `SHA256(ip + minute_bucket)` 注册防爆破限流且未明文落库，但在开源自托管隐私声明中需防止任何业务日志记录客户端真实 IP。 | **低** | 优先使用 Cloudflare WAF 原生边缘 Rate Limiting 规则，Worker 业务代码与数据库零接触、零持久化客户端 IP。 |

> **正面审计确认**：1.0 代码库在**防对话正文/路径泄露**方面做得非常扎实——`crates/agy-usage-core/src/records.rs` 在读取行时立即丢弃 `PLANNER_RESPONSE` 正文且只对 `USER_INPUT` 做内存瞬态 `"Model Selection"` 子串匹配，原始 `UsageEvent` 不可序列化，`UploadEvent` 前后端双重 `strict` 白名单，且配备了 `scripts/check-public.mjs` 自动扫描拦截 `[A-Z]:\Users\...` 本地路径与私钥。这套防线应完整继承到 `agy-family-control` 中。

---

## 第四章：面向 `agy-family-control` 的四维取舍与架构优化清单

结合 **`agy-family-control`（仅 Windows + GitHub 开源 + Cloudflare 自托管同步 + Antigravity 原生插件）** 的明确边界，给出以下四类裁决清单：

---

### 一、【直接复用 / 继承】—— 经实机检验的高价值核心资产

1. **`agy-usage-core` 的会话解析与防重核心算法**
   - 继承 `PLANNER_RESPONSE` + `DONE` 过滤、四类 Token（Input / Output / Cache Read / Cache Write）独立计数、`reasoning_tokens` 零重复累加、`i64::MAX` 溢出保护、以及 `BTreeMap<step_index, Record>` 同序号末行覆盖的修正语义（保留 CC Switch MIT 归属声明）。
2. **三层历史模型恢复与队列防回退机制**
   - 继承“显式 `model` → 会话内 `Model Selection` 变更继承 → 当前用户态只读 `conversations/<session>.db` Protobuf 双字段独立解码 → 本地队列保留已恢复模型防临时锁库退化为 `unknown`”的完整链路。
3. **端到端严格字段白名单与 CI 隐私门禁**
   - 继承本地数据结构 `#[serde(deny_unknown_fields)]`、云端 Zod `z.strictObject`、域分离 `HMAC-SHA256` 事件去重 ID、HTTPS `redirect(Policy::none())` 防凭据劫持，以及 `scripts/check-public.mjs` 的本地路径/密钥入库阻断检查。
4. **本地 SQLite 离线可靠队列与整批回执确认协议**
   - 继承 `events_queue` 的 `payload_hash != synced_hash` 差分同步、`inserted + updated + unchanged == batch.len()` 严格回执校验与 30s–30min 指数退避重试机制。
5. **中央微美元整数计价、版本化价格表与 2.0 旗舰兜底预扣策略**
   - 继承 `BigInt` 微美元精确计价与 `effective_from` 不可变价格目录；采纳 2.0 F4 的 **`unpriced` 模型按桶最高档保守单价预扣（`provisional_priced`）+ 补价后自动重算平账**，彻底消除新模型 0 费用逃逸。
6. **Windows 当前用户态 DPAPI 密钥存储与 2.0 的核心产品规则**
   - 继承 `CryptProtectData`（Current-User Scope，零明文降级）保护本地密钥；完整继承 2.0 提出的 **“按账号归属（`account_timeline`）”、“非家庭外部账号 100% 静默直通（Bypass）”、“6 选 N 保底 + 弹性共享池”与“80% / 95% / 100% 三级温和提醒 + 临时提额申请”** 产品模型。

---

### 二、【必须重构修正】—— 消除崩溃、封号、隐私泄露与 D1 超限风险

1. **进程与拦截架构重构：废除 `SYSTEM` 服务与 WFP 防火墙，全面转向“当前用户态 + Antigravity 原生插件 Hook”**
   - 全组件 100% 运行在当前登录标准用户态（`LeastPrivilege`），**零管理员 UAC 提权、零 Session 0 跨会话读取用户 SQLite WAL 数据库、零内核防火墙过滤驱动**，从根源上消灭 `<session>.db-shm` ACL 锁死崩溃与杀软误报。
2. **增量解析机制重构：从“无状态冷启动全扫 / 盲目 `byte_offset`”升级为“带继承快照的安全行边界检查点”**
   - 在本地 SQLite 为每个会话文件持久化 `(path_hash, file_len, mtime_ms, head_hash, safe_newline_offset, current_inherited_model, max_step_index)`：
     - 仅推进游标至**最后一个以 `\n` 结尾且 JSON 合法**的字节位置（半截流式写入行留待下次读取，绝不吞行）；
     - 跨增量批次携带 `current_inherited_model`，确保跳过前序字节后依然 100% 准确继承历史选中的模型；
     - 一旦检测到 `file_len < safe_newline_offset` 或 `head_hash` 变化（文件被截断重写），自动回退对该单文件的全量重扫并通过同一 `event_id` 幂等更新修正值；冷启动时未变化的历史归档会话直接 O(1) 跳过！
3. **账号身份识别重构：零 OAuth Token 解包、事件驱动核验与单向盲化查询**
   - 废除每 3 秒读取解包 Windows Credential Manager 明文 Token JSON 的做法；改为在会话启动/Turn 边界读取非凭据应用状态（如 `%APPDATA%\Antigravity\app_storage.json` 的 `mtime` 变更缓存或本地运行时状态），绝不触碰 `access_token` / `refresh_token`。
   - 客户端仅用本地 `Family Salt` 计算当前自身账号的 `account_blind_id = HMAC-SHA256(family_salt, email)` 向服务端查询自身单个账号的配额状态；**服务端绝不下发全组 6 人的 `email_hmac` 列表**，杜绝组内成员本地彩虹表枚举他人邮箱。
4. **合规切号机制重构：彻底剔除“凭据库热写/冷写与 Token 备份”，收敛为“双安全零风险模式”**
   - **模式一（官方原生登出/重登向导）**：提供清晰的一键指引，辅助用户在 Antigravity 原生 UI 执行 Sign Out 并在默认浏览器登录个人号，插件检测到切换为非家庭号后立即切入 Bypass 直通态。
   - **模式二（Windows 独立 Profile / `--user-data-dir` 双工作台快捷方式）**：为有高频“家庭号 ↔ 个人号”切换需求的成员一键生成独立的「Antigravity · 个人独立工作台」Windows 快捷方式（指向独立的 `--user-data-dir` 与环境隔离目录）。两套登录态物理隔离在各自官方 Profile 目录内，**零凭据复制、零内部缓存手工删改、零 Chimera Credential 嵌合体风控风险，甚至支持家庭号与个人号双窗口并行办公**！
5. **零知识隐私保护与开源去硬编码重构**
   - D1 数据库移除 `members.email` 与 `family_accounts.email_masked` 明文；支持可选/默认的 **Family Passkey E2EE（客户端 `AES-256-GCM` 加密成员昵称、账号备注与细分模型账单）**。
   - 非家庭个人账号激活期间进入真静默态，不向云端发送任何“当前正在使用私人号”的在线或强度遥测。
   - 移除所有 `lupages.com` 硬编码域名；未配置自托管 Cloudflare URL 时默认作为**纯本地单机配额监控与上下文省流助手**开箱即用；内置本地 `outbound-audit.jsonl` 上传载荷透明预览日志与远端数据一键抹除接口。
6. **Cloudflare D1 存储与同步降本重构（确保 100% 稳居 Free Tier）**
   - 新增按桶重置窗口与按日/小时维度的预聚合账本表（`bucket_window_usage`、`daily_member_rollups`），在事件写入批处理中增量累加聚合计数，使 Dashboard `/summary`、`/trends`、`/members` 查询从“扫描数万行 `usage_events`”降至“读取几十行预聚合表”，D1 读行数下降 **99% 以上**！
   - 将 `usage_events` 写入从“每条事件 2 条 SQL（INSERT + UPDATE）”优化为单条 `INSERT ... ON CONFLICT(device_id, id) DO UPDATE ... WHERE usage_events.payload_hash != excluded.payload_hash`，D1 写入语句数直接减半，并将预警评估与批量聚合解耦。
   - 移除 1.0 `monitor.ts` 的“6 人全员绑定硬门槛”，只要有任意 1 名已授权成员绑定即可正常工作。

---

### 三、【建议砍掉降复杂度】—— 砍除过度设计与高危负资产

| 建议砍掉的设计项 | 来源 | 砍掉理由 |
| :--- | :--- | :--- |
| **1. `AgyFamilyService.exe`（`SYSTEM` Windows 服务）与防强杀 Fail-Closed 锁机租约** | 2.0 F6 | 家庭共享的本质是“防无心超额的透明护栏”，不是对抗黑客的企业终端管控（拥有本机管理员权限的家人随时可停用任何服务）。引入 `SYSTEM` 服务带来的 UAC 提权阻力、Session 0 SQLite WAL 权限锁死崩溃与杀软报毒代价远超收益。 |
| **2. WFP（Windows Filtering Platform）进程级防火墙断网与本地 HTTP 429 网关** | 2.0 F5 | 断网粗暴打断 `language_server` 多重职责、错误提示不可读、触发后台重连风暴；本地网关劫持更触犯反中间人红线。使用 Antigravity 原生 `PreInvocation` Hook 即可实现零副作用的毫秒级优雅拦截。 |
| **3. 常驻 WebSocket 的 `FamilyQuotaCoordinator` Durable Object** | 2.0 F4 | 2–6 人家庭组（乃至 10–50 人小团队）无需维持 24 小时常驻 WebSocket 长连接；常驻连接会持续消耗 Cloudflare DO 墙钟内存计费额度并引入断线重连状态机复杂度。Turn 级 HTTP 增量同步 + 响应捎带配额快照已能做到 1–3 秒级协同。 |
| **4. 私自备份多账号 OAuth Token 并覆写 `gemini:antigravity` 的快捷切号器** | 2.0 F2.2 | 存在多进程残留制造 Chimera Credential 封号、官方内部缓存路径变更失效、OAuth Refresh Token 轮换冲突与开源 ToS 合规风险；独立 `--user-data-dir` 快捷方式更安全稳健。 |
| **5. “2 分钟抓出未装插件偷用”的激进抓鬼定性告警** | 2.0 F4.3 | 受限于主读数设备离线/切个人号盲区与官方扣减延迟，2 分钟激进定性极易误报冤枉家人。建议降级为温和客观的 **“共享池未归因差额提醒（Unattributed Pool Drift）”**（连续多个采样周期存在显著未归因落差时提示管理员核查是否有漏装插件的电脑）。 |
| **6. 非 Windows 条件编译桩代码与 CC Switch 兼容扫描/对账模块** | 1.0 全局 | `agy-family-control` 仅面向 Windows，直接清理 `#[cfg(not(windows))]`、`.cc-switch` 扫描与 `--reconcile`，统一 Windows API 依赖，大幅减小维护面与编译体积。 |

---

### 四、【待结合 Antigravity 原生机制补齐】—— 下一代原生插件架构升级点

> 以下能力是 1.0 独立外部 EXE 与 2.0 传统系统服务方案均未利用、但 **Antigravity 原生插件体系（`plugin.json` + `hooks.json` + `mcp_config.json` + MCP Apps）** 天然提供的一流扩展点（供与 `02` 号 Antigravity 原生机制审计报告深度衔接）：

1. **打包为标准 Antigravity Plugin（`plugin.json`）实现一键安装与启停**
   - 通过 `~/.gemini/config/plugins/agy-family-control/plugin.json` 统一纳管 `hooks.json`、`mcp_config.json`、`skills/` 与辅助脚本，用户可在 Antigravity Customizations 界面原生查看与管理（`customization://agy-family-control`），彻底告别手工敲 PowerShell 命令行与双进程守护安装。
2. **用 `PreInvocation` 与 `SessionStart` Lifecycle Hooks 替代 WFP 断网，实现“Turn 边界无损三级管控”**
   - **80% / 95% 原生内联无感提醒**：在 `PreInvocation` Hook 中（严格门控 `invocationNum == 0`，每个用户提问 Turn 仅评估注入一次），利用官方支持的 `injectSteps` → `systemMessage.metadata.user_markdown`（同时将发给模型的 `systemMessage` 置空 `""`），**直接在用户聊天界面内联渲染精美的 Markdown 配额进度条、预计重置时间与“上下文已超 150k Token，建议新建会话或执行 `/compact`”省流卡片，零额外模型 Token 消耗**！
   - **100% 耗尽 / Restricted 未授权家庭号的零崩溃优雅熔断**：当配额耗尽（在 `invocationNum == 0` 新 Turn 起点，或长循环超出硬缓冲上限时）或检测到受限家庭账号时，`PreInvocation` 直接输出 `{"injectSteps": [{"errorMessage": {"userMessage": "..."}}], "terminationBehavior": "terminate"}`——**在调用大模型前毫秒级原位终止本轮请求**，既不强杀 `Antigravity.exe`，也不切断 `language_server` 网络连接，同时不会腰斩正在写文件的半截工具调用！
   - **`/goal` 与 `/swarm` 重型任务启动前预检（Pre-flight Quota Check）**：在 `SessionStart` 或检测到用户 `lastUserInput` 触发重型多代理编排但个人剩余配额低于安全阈值（如 `< 15%`）时，提前提示预计燃烧风险，防止半途耗尽整池额度。
3. **用 `Stop` / `PostInvocation` Hook 实现“事件驱动、单文件精确定位”的零轮询秒级采集**
   - Antigravity 的每次 Hook 调用都会在 `stdin` JSON 中原生传入当前会话精确的 `conversationId`、`transcriptPath` 与 `modelName`（自动适配 `antigravity/`、`antigravity-cli/`、`antigravity-ide/` 不同产品目录）！
   - 当 Turn 结束触发 `Stop` Hook（或长任务期间通过 `PostInvocation` 节流触发）时，采集器直接对 `stdin.transcriptPath` 这**唯一一个活跃文件**执行安全行边界增量解析与异步批量上报——**平时零目录轮询、零 `ReadDirectoryChangesW` 风暴、延迟天然控制在 1–2 秒以内**。
4. **用 MCP App UI（侧边栏/内嵌交互面板）替代高维护成本的独立 Win32 托盘程序**
   - 借助 Antigravity 原生 MCP App（`mcp-app-development` + `ui-plugin-navigation`），直接在 IDE 侧边栏渲染跟随深浅色主题的「家庭配额双环卡片、实时 Burn Rate、上下文健康度、一键申请临时加额按钮、以及**家庭共享号实时占用防撞车指示器（如“成员 A 正在运行 `/swarm` 高负载任务，建议错峰或切个人工作台”）**」，同时保留 Cloudflare Workers Static Assets 网页仪表盘供家庭管理员在手机浏览器随时审批临时加额与查看全家月度账单。
5. **结合 Antigravity 本地运行时能力补齐稳定、动态扩展的官方配额采样**
   - 解决 1.0 依赖外部独立 `agy.exe` CLI 导致大面积 `not_installed` 的短板，核查并优先采用 Antigravity 本地已运行环境（或插件自带轻量探测适配层）只读获取各额度桶余额与 `reset_at_ms`，并将桶模型从“4 个硬编码枚举”升级为**动态桶发现架构（原生兼容 `gemini-5h`、`gemini-weekly`、`3p-5h`、`3p-weekly`、`argon` 及未来新增官方额度桶）**。
