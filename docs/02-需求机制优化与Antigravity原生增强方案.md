# `agy-family-control` 需求机制优化与 Antigravity 原生增强方案（PRD v2.1）

- **文档编号**：`docs/02-需求机制优化与Antigravity原生增强方案`
- **产品版本定位**：PRD v2.1 基线（Windows 10/11 专属 · 100% 用户态 Antigravity 原生插件版 · 已演进至 **`v0.4.0`** 生产实现）
- **演进关系**：全面吸收 `agy-family-monitor` 1.0 的精确解析计价基线与 2.0 草案的账号级预算协同模型，彻底剔除 `SYSTEM` 服务、WFP 防火墙断网与凭据覆写风险，并深度融合 Antigravity 2.x 原生扩展能力。

> [!IMPORTANT]
> **v0.4.0 生产实现对齐说明（防止误导后续贡献者）**
> 本文件最初作为 v2.1 产品需求基线编写，以下 6 项在 `v0.3.0`–`v0.4.0` 生产代码中已发生明确演进或产品策略变更（文中对应章节已同步标注）：
> 1. **排除 Flow 积分**：生产版仅统计 Antigravity 模型配额与付费 Prompt Credits（`availablePromptCredits` / `monthlyPromptCredits`），**已排除 `availableFlowCredits`**。
> 2. **永久移除 `overwrite.model` 自动降档**：`PreToolUse` 坚持纯提醒/强确认原则，**绝不自动改写用户所选模型**；低余量 / 同伴租约冲突 / `fanOut >= 4` / `schedule` 场景升级为绕过 Always Allow 的 `decision: "force_ask"`，并新增第 6 个事件 `PostToolUse` 闭环 180s 租约。
> 3. **`<15%` 自动省流注入默认关闭**：`PreInvocation` 自动注入省流指令在生产代码硬关闭（`shouldInjectEconomySteering = false`），避免静默干扰模型提示词；保留 MCP App 用户手动点击 `app.updateModelContext()` 省流胶囊与动态 `family-control://quota/current` 资源。
> 4. **统一 6 档警醒与 `Stop` 显式回包**：3 档提醒演进为全端统一 6 档（`50/70/85/95/100%`：`充裕/正常/注意/预警/危急/已锁定`）；`PreToolUse` / `Stop` 放行路径固定输出 `{"decision":"allow"}`（而非空对象 `{}`）。
> 5. **诚实披露被动 CDP 增强层**：核心插件（MCP App「家庭配额控制」· Sidecar「配额简栏」· 6 事件 Hooks · 本机 LS RPC）**100% 纯原生零 CDP**；可选的输入框行内 HUD（`composer-hud-bridge.mjs`）仅在宿主本机回环 `DevToolsActivePort` 已开启时被动附着，提供实时 `isAttached` 状态与关闭开关，不改 `.lnk`、不碰凭据。
> 6. **v0.4.0 现行 MCP 清单与新增模块**：MCP Server 现暴露 **37 个工具**（`7` 个模型可见 + `30` 个 `visibility: ["app"]` 私有工具）及 **2 个 Resource**（`ui://family-control/app.html` 与只读 `family-control://quota/current`）；新增双密钥零知识 Web 控制台、过半民主提额、成员独立 ECDH 群聊、E2EE 家庭生命周期台账（12 个月冷却期 + 续费分摊 + 家庭公约）、零 PII Generic/Telegram Webhook 通知与排麦队列。

---

## 目录

1. [第一章：产品愿景重构、核心原则与四大运行场景](#第一章产品愿景重构核心原则与四大运行场景)
2. [第二章：核心业务机制优化规格（F1–F5 v2.1 重构版）](#第二章核心业务机制优化规格f1f5-v21-重构版)
3. [第三章：九大 Antigravity 原生杀手级增强特性详述（N1–N9）](#第三章九大-antigravity-原生杀手级增强特性详述n1n9)
4. [第四章：端到端交互界面矩阵与非功能性验收指标](#第四章端到端交互界面矩阵与非功能性验收指标)

---

## 第一章：产品愿景重构、核心原则与四大运行场景

### 1.1 产品核心范式跃迁

`agy-family-control` 的本质不是“对抗家人的企业终端监控软件（Bossware）”，而是 **「面向互信家庭与开发小团队的零侵入、零知识配额自动驾驶仪与防撞车护栏」**。

| 核心设计信条 | 产品体验承诺 |
| :--- | :--- |
| **1. 原生无感融入（Native First）** | 无独立悬浮窗、无后台系统服务、无管理员提权弹窗。插件启用即在 Antigravity 左右侧栏与对话流内原生呈现，亮/暗主题 100% 同步宿主。 |
| **2. 公私物理隔离（True Private Space）** | 只管家庭共享账号的配额协同；成员切回个人号、学校号或公司号瞬间，插件与家庭云端**物理断连静默**，不发一条心跳，不记半个字节。 |
| **3. 护代码不断网（Code-Safe Guardrail）** | 绝不用防火墙掐网，绝不腰斩正在改文件的半截工具调用。在 Turn 起点以 **0-Token 原位温和熔断**，并提供秒级切个人号或一键申请临时加额的顺畅出路。 |
| **4. 零知识透明自治（Zero-Knowledge Trust）** | 云端无明文邮箱、无公网 IP、无项目路径、无对话文本；家庭口令仅存本机 DPAPI，每一字节出境数据均可在本地面板实时审阅并支持一键密码学粉碎。 |

---

### 1.2 四大目标运行模式（支持 1~50 人弹性伸缩）

1. **场景 0：纯本地离线单机领航模式（Air-Gapped Local Mode · 默认开箱状态）**
   - 无需部署 Cloudflare，无需配置任何域名。单人开发者安装后即刻获得 `<15ms` 多桶配额双环监控、**付费 AI Credits 防扣费硬锁**、7 天周配额匀速领航、`/swarm` 启动前余量预检、群智全树穿透账单与一键省流上下文胶囊。
2. **场景 1：Google 家庭组“6 选 N”精细共享模式（核心主力场景）**
   - 6 人 Google 家庭组中，管理员在自托管 Web 后台通过本地派生的盲化 ID 将其中 $N$ 人（如 3 名写代码的家庭成员）设为 `authorized` 并配置 **「保底额度 + 公共弹性池」**，其余 $6-N$ 人设为 `restricted`（`0 PPM`）；**无需全员安装绑定，第 1 台设备上线即刻开始保护**。
3. **场景 2：公用书房电脑 / 单人多号高频切换模式**
   - 同一台电脑先后登录家庭共享号与个人备用号，或家人通过 Windows 多账户共用主机：依靠 `account_timeline` 时间轴精准分账，依靠 **三级合规切号向导** 彻底避免 Win32 CredMan 嵌合体串号。
4. **场景 3：10~50 人知情同意制开源小团队协同模式**
   - 团队每人使用各自授权账号或团队池，管理员可选择默认 **`E2EE Strict`（端到端加密）** 或 **`Pseudonymous Standard`（标准脱敏模式，仅放开模型名与四类 Token 整数供服务端 SQL 报表统计，12 类 PII 黑名单依然强制锁死）**，全量运行于 Cloudflare Free Tier 之内。

---

## 第二章：核心业务机制优化规格（F1–F5 v2.1 重构版）

### 2.1 【F1 v2.1】零凭据解包身份识别、账号时间轴归属与「私人号真物理断连直通」

#### （1）零 OAuth Token 接触的身份探针
废除 2.0 草案每 3 秒解包 Win32 Credential Manager 明文 `refresh_token` JSON 的高敏轮询，改用双层只读无密探针：
1. **主探针（`<15ms` 本机 LS Connect RPC）**：在 `SessionStart`、`PreInvocation`（距上次校验 `> 30s` 时）、`Stop` 及切号向导期间，直接调用本机 Language Server `GetUserStatus` 接口读取 `userStatus.email`（全程不接触任何 OAuth `refresh_token` / `access_token`！）。
2. **辅助变更感知**：轻量校验 `%APPDATA%\Antigravity\app_storage.json` 的文件 `mtime` 与 `agy.onboarding.lastLoginUsername`（兼容 `jetski.onboarding.lastLoginUsername`），仅在文件时间戳变化时触发一次 `GetUserStatus` 二次确认。
3. **内存即焚盲化**：拿到邮箱字符串后，立即在本地内存执行 `normalized = email.trim().toLowerCase()`，使用本机 DPAPI 解封的盲化子密钥 $K_{\text{blind}}$ 计算 `account_blind_id = HMAC-SHA256(K_blind, normalized)`，随即清零原始邮箱缓冲区。

#### （2）单盲化 ID 点查与四态运行机（彻底阻断组内横向枚举与私人作息窥探）

```mermaid
stateDiagram-v2
    [*] --> SignedOut: GetUserStatus 未登录
    SignedOut --> IdentityCheck: 检测到登录态更新

    state IdentityCheck <<choice>>
    IdentityCheck --> PersonalBypass: 命中本机预登记私人号哈希或云端单 ID 查询返回 non_member
    IdentityCheck --> AuthorizedFamily: 云端单 ID 查询命中 policy == authorized
    IdentityCheck --> RestrictedFamily: 云端单 ID 查询命中 policy == restricted (0 PPM)

    state "Authorized Family (已授权家庭共享号)" as AuthorizedFamily {
        [*] --> NormalGuard: 已用低于 80% (正常同步 + 7d 匀速领航)
        NormalGuard --> SoftAlert80: 已用 80% ~ 94.9% (侧栏琥珀灯 + 省流建议)
        SoftAlert80 --> SprintGuard95: 已用 95% ~ 99.9% (PreInvocation user_markdown 预警 + 扇出降档)
        SprintGuard95 --> CircuitBreak100: 已用达到 100% 或触及 AI Credits 硬锁 (0-Token 原位温和熔断)
    }

    state "Restricted Family (未开放共享权限家庭号)" as RestrictedFamily {
        [*] --> ZeroQuotaBlock: PreInvocation 0-Token 原位阻断 + 零对话采集 + 引导切个人号
    }

    state "Personal Bypass (非家庭私人号 · 真物理断连静默直通)" as PersonalBypass {
        [*] --> AirGappedPass: 立即关闭家庭 WS 与一切云端脉冲 (0 non_family_bypass 遥测) · 推进游标丢弃家庭入队 · 100% 直通
    }

    AuthorizedFamily --> IdentityCheck: 账号切换变更
    RestrictedFamily --> IdentityCheck: 账号切换变更
    PersonalBypass --> IdentityCheck: 账号切换变更
```

- **组内防横向枚举铁律**：服务端**绝不向客户端下发全组 6 人的 `account_blind_id` 列表**！客户端支持在本地预登记“我的私人免查邮箱哈希”（命中后连单次云端查询都不发，直接离线进入 `PersonalBypass`）；未预登记时仅携带当前单个 `account_blind_id` 请求自身策略，未命中仅返回无状态 `{ matched: false }`。
- **私人号真物理断连（Zero `non_family_bypass` Telemetry）**：一旦进入 `PersonalBypass`，插件**立即断开家庭休眠 WebSocket、停止发送任何 HTTP 脉冲**，绝不像 2.0 草案那样上报 `active_account_mode = 'non_family_bypass'`。在家庭管理员后台看来，切到私人号工作的成员与“关闭了电脑”100% 等价，彻底捍卫个人空间与作息隐私；同时本机右侧栏依然贴心保留灰绿色徽标 `🟢 个人账号直通 · 家庭云已物理断开` 及可选纯本地单机配额环。
- **账号时间轴精准分账（`account_timeline`）与 `canRecordQuota` 守卫**：
  - 本地 `${PLUGIN_DATA}` 维护环形账号切换时间轴 `[{ accountBlindId: string | 'local_bypass', confirmedAtMs: number }]`。
  - 增量扫描某条 `PLANNER_RESPONSE`（`created_at`）时，严格按时间戳落入的区间判定归属：落入 `'local_bypass'` 区间的步骤直接推进安全行游标且**绝不写入家庭待传队列**；同机先后登录成员 A 与成员 B 时按各自 `account_blind_id` 独立入队。
  - 配额快照写入前强制通过 `canRecordQuota` 校验：`app_storage` 用户名与 `GetUserStatus.email` 一致且 `pendingSwitch === false`，杜绝切号瞬态串账。

---

### 2.2 【F2 v2.1】Windows 三级合规账号隔离与安全切换体系

基于 `docs/01 §2.3` 对 Windows 系统级单槽位 Win32 CredMan `gemini:antigravity` 的实测裁定，提供清晰分层的三级合规切号产品流：

#### Tier 1（默认唯一开启 · 100% 官方合规零风险）：智能预检 + 原生登出/重登向导
当成员因家庭配额耗尽准备切回个人号，或单人开发者准备切往空闲家庭备用号时，在 MCP App 点击 **「安全切换账号向导」**：
1. **Step 1 — 本机任务零损空闲预检**：自动调用本机 `ConversationService/ListConversations` 核验顶层会话 `state.runState !== 'RUN_STATE_RUNNING'`，同时针对 `ListConversations` 默认省略子代理/Swarm Worker 会话的特性，结合 `.system_generated/swarm/members.json`、只读 `conversation_summaries.db`（`conversation_parents` 与 `not_fully_idle`）调用带 `parentConversationId` 的 `ListConversations` / `GetConversation`，并检查 `presence/*.lock` 为空（若有主会话、子代理或 `/swarm` Worker 仍在跑，精确列出活跃会话标题并阻止误切）。
2. **Step 2 — 家庭远端防撞车预检**（若切往另一家庭共享号）：查询 `FamilyHubDO` 确认目标共享号当前无其他家人持有 `heavy_goal` / `heavy_swarm` 活跃租约，并展示备选共享号最新 5h / 7d 剩余百分比。
3. **Step 3 — 原生重登引导与僵尸进程守护**：置位本地 `pendingSwitch = true`（冻结过渡期记账），引导用户在 Antigravity 原生账户菜单点击 `Sign Out` 并通过系统默认浏览器完成新账号 OAuth 登录；插件后台自动监测旧 `language_server*.exe` 是否残留（若退出卡死则提示用户一键优雅重启宿主），待新 `GetUserStatus` 身份稳定后自动解锁 `pendingSwitch` 并切入对应模式（若切入个人号则 0 秒进入物理断连直通态！）。

#### Tier 2（真并发双开官方正道）：Windows 独立本地系统账户 / 独立 WSL2 隔离向导
在 MCP App「多账号并发指南」页内置环境检测与配置指引：
- 明确提示用户：**在 Windows 下切勿用同一系统账户多开 `--user-data-dir` 并发登录不同 Google 账号**（会争抢覆盖系统级 `gemini:antigravity` 凭据槽位导致串号）。
- 给出两条 100% 物理隔离的官方并发路径：① 创建独立的 Windows 本地标准系统用户（配合 Windows 快速用户切换或开发测试环境隔离，拥有完全独立的 Win32 CredMan、`%APPDATA%` 与 `%USERPROFILE%\.gemini\`）；② 在独立 WSL2 Linux 发行版内运行 `agy` CLI 承载个人号/后台任务，与宿主机 Windows IDE 家庭号互不干扰。

#### Tier 3（纯本地全进程排空冷切 · 默认严格关闭的高级实验项）
- 默认配置 `experimentalLocalColdVaultSwap: false`，不在常规家庭成员界面展示。
- 仅当重度多号单人开发者在本地高级配置中显式签署风险知情确认后开启：所有备份凭据仅以当前 Windows 用户 `CurrentUser DPAPI` 加密存于本机（**代码级硬锁严禁任何凭据字段进入网络同步或网盘目录**）；执行切换前强制要求 `RUN_STATE_RUNNING === 0`、距上次切换 `>= 120 秒冷却期`、槽位 `id_token_email` 与 JWT 声明一致无哈希重复，且由外部双重脱离脚本循环执行 `tasklist.exe /FO CSV` **Fail-Closed 确认当前用户下 `Antigravity.exe`、`language_server*.exe`、`agy.exe` 进程数严格等于 `0`** 后才允许原子更新本地槽位并净室重拉客户端。

---

### 2.3 【F3 & F4 v2.1】动态多桶配额账本、“6 选 N”保底+弹性池与旗舰兜底预扣

#### （1）动态多桶发现架构（告别 4 桶硬编码死锁）
- 直接消费 `RetrieveUserQuotaSummary` 返回的 `groups[].buckets[]` 动态列表，原生兼容 `gemini-5h`、`gemini-weekly`、`3p-5h`、`3p-weekly`、独立实验桶（如 `argon-5h`）以及未来官方新增的任何配额桶。
- **边界容错**：① 当某 5h 滚动桶满额尚未首次触发（`remainingFraction === 1` 且缺省 `resetTime`）时，识别为 `Untouched（满额待激活）`；② 当单个桶刚跨过 `resetTime` 尚未刷新时，仅将该单桶标记为 `likelyReset: true`，**绝不作废同批次其余正常桶的读数**（彻底修复 1.0 `quota.rs` 一桶到期全盘作废的 Bug）。

#### （2）零门槛启动与“6 选 N”双分配策略引擎
移除 1.0“必须 6 人全员绑定才开启监控”的死锁门槛，只要家庭内有 **1 台** 已授权设备上线即可正常记账与校准。管理员可按每个 `bucket_id` 为各盲化账号选择两种分配策略之一：

| 策略模式 | 参数配置示例（以 6 人组授权 3 人共享 `3p-5h` 为例） | 动态调度与防挤兑保护规则 |
| :--- | :--- | :--- |
| **模式 A：定额硬白名单** | 授权成员 1~3 各 `allocated_ppm = 333,333`（33.3%），`burst_max_ppm = 0`；受限成员 4~6 设为 `restricted`（`0 PPM`）。 | 每位授权成员严格在自己的 33.3% 独立窗口预算内使用，互不挤占。 |
| **模式 B：保底额度 + 公共弹性共享池（推荐默认）** | 授权成员 1~3 各保底 `allocated_ppm = 250,000`（25%），公共弹性池 `250,000`（25%），个人含弹性上限 `burst_max_ppm = 500,000`（50%）。 | 平时重度任务在用完个人 25% 保底后，可自动无感借用公共 25% 弹性池（最高用到整池 50%）；**防挤兑硬规则**：一旦官方整池总剩余比例 `official_remaining_ppm < 200,000`（`< 20%`），系统**立即自动冻结公共弹性借用**，确保尚未开始用额度的家庭成员其名下剩余保底配额不被他人提前吃光！ |

#### （3）未知模型旗舰兜底预扣（`provisional_priced`）
当 Antigravity 上线全新模型代号（尚未录入本地/云端 `price_catalog`）时，绝不按 `$0` 放行：
- 自动按该模型归属的配额池（通过 `GetUserStatus` 模型组映射或模型前缀识别），套用**该池当前最高档旗舰单价**（例如 `3p` 池按 Claude Opus 旗舰档、`gemini` 池按 Gemini Pro/Argon 旗舰档）实时计算等效微美元与预扣 PPM，并标记 `pricing_status = 'provisional_priced'`。
- 待价格目录更新后，自动按 `effective_from` 批量重算校准并消除临时预扣标记。

#### （4）带 `hasRemoteGap` 隔离的动态容量校准与中性「未归因差额提醒」
- **单机/全组容量校准**：本机计算单桶等效美元容量时，若相邻采样点官方余额下跌 `>= 1%` 但本机同期请求数为 `0`，标记 `hasRemoteGap = true`（系其他家人设备消耗）并剔除出本机单价样本；云端 `FamilyHubDO` 汇总**全组所有已授权设备**同期消耗与主读数设备官方 `remaining_ppm` 跌幅（取最近 30 个有效窗口中位数）动态校准整池微美元容量。
- **温和客观的「共享池未归因差额提醒（Unattributed Pool Drift）」**：取代 2.0 草案激进易误报的“2 分钟抓鬼定性指控”。仅当**存在至少 1 台在线授权设备持续提供有效官方配额采样**，且**连续 2 个 5 分钟对账窗口**均观测到“官方共享池累计下跌 `>= 3.0%`（`30,000 PPM`）而全组已绑定设备上报总消耗占跌幅不足 `25%`”时，才向管理员仪表盘发送客观中性的运维排查提示：`“检测到共享池存在未归因消耗差额，请核查是否有家庭成员新购电脑漏装插件，或官方结算存在延迟。”`

---

### 2.4 【F5 v2.1】Turn 边界三级温情预算护栏与三大即时恢复出路

彻底摒弃 WFP 防火墙断网，依托 Antigravity 原生 `hooks.json` 实现 **零崩溃、零代码损坏、零额外 Token 消耗** 的三级渐进式管控（阈值按「个人当前桶子预算已用百分比」与「整池安全红线」取较严者）：

```mermaid
flowchart LR
    Turn["用户提交新消息或代理继续循环"] --> Gate0{"当前账号类型?"}
    Gate0 -->|"非家庭私人号"| Pass0["物理断连静默 · 100% 直通"]
    Gate0 -->|"Restricted 0额家庭号"| BlockR["PreInvocation 0-Token 原位阻断 · 提示未开放共享权限 + 引导切个人号"]
    Gate0 -->|"Authorized 已授权家庭号"| CheckUsage{"个人子预算已用比例或 AI Credits 硬锁?"}

    CheckUsage -->|"低于 80%"| Green["🟢 正常放行"]
    CheckUsage -->|"80% ~ 94.9%"| Stage1["🟡 一级温和提醒 (80%) · 右侧栏琥珀色 + 零死循环静默通知 · 单步超 150k Token 提示 /compact"]
    CheckUsage -->|"95% ~ 99.9%"| Stage2["🟠 二级冲刺保护 (95%) · invocationNum==0 注入 user_markdown 横幅 (0 Token) · PreToolUse 扇出降档 · 允许当前任务收尾"]
    CheckUsage -->|"达到 100% 或触碰积分硬锁"| CheckTurn{"当前处于新提问起点 invocationNum == 0 ?"}

    CheckTurn -->|"是 (新 Turn 起点)"| Stage3Soft["🔴 三级原位温和熔断 (0 Token) · PreInvocation 返回 terminate + errorMessage · 编辑器/终端/Git 100% 可用"]
    CheckTurn -->|"否 (正在改文件/跑测试途中)"| CheckFuse{"是否穿透硬保险丝 (105% 或耗尽 burst)?"}
    CheckFuse -->|"未穿透"| LetFinish["⏳ 放行当前 Turn 收尾闭环 · 绝不留半截编译破碎代码"]
    CheckFuse -->|"已穿透 (失控 /goal 循环)"| Stage3Hard["🛑 PostInvocation 安全停机刹车 · 提示长循环已达硬缓冲上限并保存进度"]

    Stage3Soft --> Exits["原位呈现三大即时恢复出路 · A: Tier-1 合规切个人号 (0秒直通) / B: 一键发 E2EE 临时提额申请 (100ms 内解封) / C: 查看官方精确重置倒计时"]
```

- **修复 1.0 系统通知禁用死循环 Bug**：所有预警状态主显于 Antigravity 内嵌 MCP App 面板与聊天内联 `user_markdown` 横幅；若用户开启了可选 Windows Toast 且当前处于系统“专注助手/勿扰模式（`NotificationSetting != Enabled`）”，本地立即将其记为“已在面板收纳展示”并**正常推进游标**，绝不重复死循环拉取。

---

## 第三章：九大 Antigravity 原生杀手级增强特性详述（N1–N9）

以下 9 项特性深度利用了 Antigravity 2.x Windows 客户端的原生扩展架构，使 `agy-family-control` 在响应速度、功能深度与零侵入安全性上形成代际领先：

---

### 3.1 【增强 N1】核心零 CDP 本机 Language Server Connect `<15ms` 直连探针（配额 + Paid Prompt Credits）
- **机制设计**：优先读取 MCP/Sidecar 自动注入的 `ANTIGRAVITY_LS_ADDRESS` + `ANTIGRAVITY_CSRF_TOKEN`，或在 Hook 中扫描 `%USERPROFILE%\.gemini\antigravity\daemon\hub_<pid>.json`（经 `/healthz` 存活校验），直接向 `127.0.0.1:<httpPort>` 发送标准 Connect HTTP+JSON 请求：
  1. `RetrieveUserQuotaSummary`：`<15ms` 获取全部模型组与配额桶的精确 `remainingFraction` 与 `resetTime`；
  2. `GetUserStatus`：`<15ms` 获取当前登录身份、订阅档位（`userTier`）、单模型细粒度 `quotaInfo`，以及 **`planStatus.availablePromptCredits` / `monthlyPromptCredits`（付费 Prompt Credits 余额；注：v0.3.0+ 生产版已明确排除 Flow 积分 `availableFlowCredits`）**！
- **二级离线兜底**：仅当本机无任何运行中的 `hub_<pid>.json` 且用户从外部终端执行诊断脚本时，按 Windows 11 标准安装顺序探测官方 CLI（`PATH` 中的 `agy.exe` → `%LOCALAPPDATA%\agy\bin\agy.exe` → 兼容路径 `%USERPROFILE%\.gemini\antigravity-cli\agy.exe`）并调用 `agy.exe usage --json`。
- **核心收益与诚实边界**：全部核心功能（配额采样、护栏、MCP App、Sidecar）100% 零 CDP、零 `.lnk` 快捷方式篡改、零 V8 断点与零杀软告警；另行提供的可选输入框行内 HUD（`composer-hud-bridge.mjs`）仅在宿主已开启本机回环 `DevToolsActivePort` 时被动附着且支持显式关闭。

---

### 3.2 【增强 N2】`/goal` 与 `/swarm` 启动预检、`PreToolUse` `force_ask` 门禁与 `PostToolUse` 租约闭环
*(v0.4.0 策略演进：原草案中的 `PreToolUse` `overwrite: { model }` 自动降档模型已**永久移除**，坚持纯提醒/强确认原则，绝不擅自改写用户所选模型！)*

针对多代理并发 `/swarm`、长程 `/goal` 与定时任务 `schedule` 极易瞬间打穿家庭共享池的高频痛点，建立三层原生护栏：
1. **第一层（`PreInvocation` 意图预检）**：当 `invocationNum === 0` 且检测到 `lastUserInput` 触发 `/goal` 或 `/swarm` 时，核对 5h 与 7d 双桶剩余额度与个人子预算；若不足则以 **0-Token `terminate`** 温和拦截并给出切换账号、提额投票或等待重置的建议。同时对 `ZERO_CREDIT_BURN_HARD_LOCK` 与 `RESTRICTED_ZERO_QUOTA_ACCOUNT` 在**任意 `invocationNum >= 0`** 立即阻断。
2. **第二层（`PreToolUse` 扇出与定时门禁）**：在 `hooks.json` 配置 `"matcher": "swarm|invoke_subagent|run_workflow|schedule"`（日常普通读写工具 **0 Hook 开销**）：
   - 同步评估 **5h 与 7d 双桶**；命中受限账号、付费 Prompt Credits 异常下跌或个人额度归零时直接 `deny`；
   - 在 `L5`（`>=95%` / `<=15%` 剩余）、同伴持有重型租约（`!isOwnOtherDevice`）、`fanOutCount >= 4` 或共享池 `<50%` 时调用 `schedule` 时，升级为 **`decision: "force_ask"`**（绕过 Always Allow 缓存强制人工确认），否则放行并显式返回 `{"decision":"allow"}`。
3. **第三层（`PostToolUse` 180s 租约自动上锁）**：挂载第 6 个原生事件 `PostToolUse`（`matcher: "swarm|invoke_subagent|run_workflow"`），在工具成功派生重负载时异步脱离调用 `sync-detached.mjs --lease-op acquire`，长循环中由 `PostInvocation` 定期 `--lease-op renew`，`Stop(fullyIdle)` 释放 `--lease-op release`。

---

### 3.3 【增强 N3】群智（Swarm）与子代理全树穿透总账单（双轨校准引擎）
- **痛点根除**：传统统计器只看用户当前打开的主对话 JSONL（可能仅消耗 3 万 Token），却漏掉了它派生的 4 个 Swarm Worker 与多个 Subagent 在各自独立 `<conv-uuid>` 中消耗的 180 万 Token，导致“面板统计与官方配额跌幅严重不符”。
- **全树归因实现**：
  1. 结合 `ConversationService`（顶层 `ListConversations` + 按 `parentConversationId` 递归/点查 `GetConversation` 获取子会话 `rootConversationId`）、`conversation_summaries.db` 的 `conversation_parents` / `agent_name`，以及主控会话目录下 `.system_generated/swarm/members.json`，将 `Coordinator + 全部 Swarm Workers + 嵌套 Subagents` 自动聚合为同一棵 **「群智任务树账单」**。
  2. **双轨精度保障**：Tier-A 主轨实时流式增量解析 `transcript.jsonl`（获取精确 `model`、`input_tokens`、`cache_read_tokens`、`output_tokens`）；Tier-B 增强校准轨在 `Stop` 空闲后通过 `openReadOnlyDatabase`（`immutable=1` / `%TEMP%` WAL 快照）无锁补齐 SQLite `gen_metadata` 中的独立 `thinkingTokens` 与 `steps (step_type=23)` 后台自动压缩（Compaction）Token，使长对话与群智任务账单误差收敛至最低。

---

### 3.4 【增强 N4】零独立客户端「三面一体」原生主题自适应控制舱 + 动态电量标签页
利用 `@modelcontextprotocol/ext-apps` 单文件 HTML Bundle（`< 10 MiB`）消费宿主语义化 CSS 变量（`applyDocumentTheme` / `applyHostStyleVariables`），一次构建同时覆盖三大原生界面入口，并搭配可选轻量 `sidecar_sdk`：
1. **右侧常驻辅助栏（`aux_pane` · 编码伴飞视图）**：紧凑展示当前账号模式徽标（家庭授权 / 个人直通）、5h & 7d 双环剩余百分比与重置倒计时、AI Credits 硬锁开关、家庭共享号实时占用状态条，以及一键「省流胶囊」按钮。
2. **左侧主导航全屏控制舱（`global` · 深度管理视图）**：展示 7 天燃烧曲线与匀速领航状态、本机群智任务树明细、家庭成员配额分配进度（E2EE 本地解密昵称）、Tier-1 合规切号安全预检向导，以及 **「隐私透明审计（`outbound-audit.jsonl` 实时检视器）」**。
3. **对话流内联交互卡片（Inline View）**：当用户在聊天框询问配额或触发超额提醒时，原位嵌入 `150px ~ 420px` 自适应交互卡片，支持一键点击发起临时提额申请。
4. **模型上下文零浪费隔离与 v0.4.0 面板消歧**：MCP Server（短键名 `fc`）现共注册 **37 个工具**（`7` 个模型可见：`panel` / `quota_status` / `switch_check` / `privacy_audit` / `budget_preflight` / `swarm_cost_summary` / `lease_manage`；`30` 个 `_meta.ui.visibility: ["app"]` 私有工具对模型 100% 隐藏）与 **2 个 MCP Resource**（`ui://family-control/app.html` 与只读快照 `family-control://quota/current`）。右侧 `aux_pane` 标题已消歧为 MCP App **「家庭配额控制」** 与 Sidecar **「配额简栏」**，`sidecar://` 跳转胶囊受 `${PLUGIN_DATA}/sidecar-heartbeat.json` 存活门控。

---

### 3.5 【增强 N5】180 秒自愈型 `/swarm` & `/goal` 防撞车协同租约锁（Cooperative Lease）
- **痛点根除**：避免两位家庭成员在不知情下对同一共享账号或同一 5h 共享池并发启动重型 `/swarm` 瞬间触发 429 限流，或一人切号打断另一人正在运行的长任务。
- **机制设计**：
  - 当检测到本机进入重负载（`/goal`、`/swarm` 或多会话 `RUN_STATE_RUNNING`）时，自动向 `FamilyHubDO` 申请 `TTL = 180 秒` 的短效活动租约（`active_leases`，含可选 E2EE 加密备注如 `"正在跑前端重构 Swarm，预计 15 分钟"`），并通过休眠 WebSocket 毫秒级广播给在线家人。
  - 其他成员右侧面板立即亮起琥珀色防撞车提醒条；若此时他人仍试图在同一共享池启动重任务，`PreInvocation` 自动弹出错峰/切号建议。
  - 任务结束触发 `Stop`（`fullyIdle: true`）时 **0 秒主动释放租约**；若遇到断网、蓝屏或宿主强退，180 秒到期后由 `FamilyHubDO` `alarm()` 自动回收解封，**100% 免疫永久死锁**。

---

### 3.6 【增强 N6】7 天周限额「匀速预算自动驾驶」+「付费 AI Credits 防扣费硬锁」
1. **家庭 7d 周配额匀速领航（Multi-Member Weekly Pace Autopilot）**：基于官方 `*-weekly` 桶的 `resetTime` 倒推 168 小时周期起点，实时对比“时间流逝进度”与“全组/个人消耗进度”，输出五档状态（`untouched` / `early` / `steady` / `fast` / `surplus`）、每日建议安全水位线与预计可支撑剩余天数（`projectedDaysLeft`）。当周二就超速消耗可能导致周末全组断粮时，提前对超速成员发出温和配速提醒；反之若临近重置前一天仍有大量 `surplus` 富余，则提示全家可放心开启高阶模型跑深度重构任务！
2. **付费 AI Credits（Prompt Credits）防烧穿硬锁（`Zero-Credit-Burn` Safety Switch · 默认开启）**：实时监控 `GetUserStatus` 中的 `availablePromptCredits` 与 `monthlyPromptCredits`（**排除 Flow 积分**）。只要用户开启「严禁消耗付费积分」开关，一旦检测到当前调用模型所属免费配额桶 `remainingFraction <= 0.01` 或 `availablePromptCredits` 出现非预期下跌，`PreInvocation` / `PostInvocation` 在**任意 `invocationNum >= 0`** 立即执行 0-Token 硬熔断，彻底杜绝后台长循环误烧付费点数！

---

### 3.7 【增强 N7】模型自感知「一键省流上下文胶囊」（`app.updateModelContext` + `family-control://quota/current`）
- 传统工具只提醒人类，大模型却在剩余 10% 配额时照样全盘扫文件、开多路子代理。
- `agy-family-control` 在右侧栏提供 **用户显式点击版**「一键省流胶囊」（在通过 `app.getHostCapabilities()?.updateModelContext` 校验后调用 `app.updateModelContext()`），同时通过只读 MCP Resource `family-control://quota/current` 与 `< 500 bytes` 插件规则 `rules/AGENTS.md` 让 Agent 在发起重型 `/swarm` 前主动自检配额：
  > `[Quota Guard: 12% 5h-quota left] Use targeted search/line-range reads, concise replies, and avoid spawning subagents unless explicitly asked.`
- **v0.4.0 生产策略说明**：原草案中的 `<15%` Hook 自动隐式注入省流指令在生产实现中已**默认硬关闭（`shouldInjectEconomySteering = false`）**，避免未经用户点击就在后台修改对话系统指令；由用户按需显式点击省流胶囊或通过 `app.sendMessage()` 一键触发 `/compact` 瘦身。

---

### 3.8 【增强 N8】`Stop`（`fullyIdle: true`）零轮询增量同步与按需休眠 WebSocket
- 平时不对话时 **0 轮询、0 网络请求**；仅在对话自然停机 `Stop`（`fullyIdle: true`）时立即返回显式 **`{"decision":"allow"}`** 并 `exit 0` 放行宿主 UI，随后在脱离热路径的异步进程中完成「JSONL/SQLite 增量提取 + `<15ms` 配额采样 + 本地 90 天防删库卷表归档 + `<= 52 KiB` 分片 HTTP `/api/v1/sync/pulse` 同步 + 租约释放」。
- 仅在用户主动打开实时大盘或持有 `/swarm` / `/goal` 重型租约期间按需激活 `FamilyHubDO` 休眠态 WebSocket，将 6 人家庭组的 Cloudflare 免费套餐日均占用牢牢压制在 **`< 0.7%`**。

---

### 3.9 【增强 N9】`/automation` 家庭效率周报、会话无损瘦身助手与 `agy-powertools` 零冲突伴生
1. **原生 `/automation` 周报模板**：内置遵循 Antigravity `automation` 规范的本地定时任务模板（`builtin: "schedule"`），每周日晚在本地汇总生成零隐私外泄的《配额效率与缓存健康周报》（统计各模型池利用率、重置前未用完 `surplus` 浪费率、长会话 `cache_read_tokens` 命中率优化建议）。
2. **过期对话无损瘦身助手**：由于插件已将历史按小时/按模型聚合账单独立持久化于 `${PLUGIN_DATA}/local-rollups.db`，MCP App 可实时扫描 `%USERPROFILE%\.gemini\antigravity\conversations\` 磁盘占用，当体积超过阈值（如 `> 2 GiB`）时引导用户放心执行官方 `agy conversations compact` 或清理 30 天前旧会话库，**释放数 GB 空间且历史家庭账单分毫不丢**！
3. **与 `agy-powertools` 100% 和平伴生共存**：严格遵守独立插件命名空间、独立 `${PLUGIN_DATA}` 目录、标准链式 `exit 0` Hook 输出、零 CDP 端口争抢与 `%TEMP%`/`immutable=1` 无锁只读原则，已安装 `agy-powertools` 的重度用户可同时启用两款插件，零冲突协同工作。

---

## 第四章：端到端交互界面矩阵与非功能性验收指标

### 4.1 双端四视图职责分工矩阵

| 界面载体 | 目标受众 | 核心功能视图清单 | 鉴权与隐私边界 |
| :--- | :--- | :--- | :--- |
| **MCP App 右侧栏 (`aux_pane`)** | 正在编码的家庭成员 / 开发者 | ① 当前账号模式徽标（家庭授权 / 个人直通 / 本地离线）；② 5h & 7d 双环电量 + 重置倒计时；③ AI Credits 防扣硬锁 & 省流胶囊一键开关；④ 共享池他人高负载防撞车提示条；⑤ 一键申请临时加额快捷入口。 | 本地 stdio MCP 通信，`visibility: ["app"]` 零模型上下文消耗 |
| **MCP App 左侧全屏舱 (`global`)** | 家庭成员 / 单机深度用户 | ① 7 天周配额匀速领航图与单会话/Swarm 全树穿透账单；② Tier 1~3 合规切号安全预检向导；③ 家庭服务器一键绑定（录入绑定码 + 本机封存 `Family Passkey`）；④ **隐私透明审计器（`outbound-audit.jsonl` 实时预览 + Dry-Run + 一键远端数据抹除）**；⑤ 会话磁盘无损瘦身向导。 | 所有设置写 `${PLUGIN_DATA}`，密钥写 Win32 CredMan / DPAPI |
| **聊天框内联区 (Hook + Inline Card)** | 触发阈值或长任务预检的当前用户 | ① 80%/95% `metadata.user_markdown` 零 Token 提醒横幅；② `/swarm` & `/goal` 启动前预检与 `PreToolUse` 扇出确认弹窗；③ 100% 0-Token 温和熔断说明卡片与三大即时恢复出口按钮。 | 严格校验 `lsVersion >= 2.38` 与每会话阈值防抖，拒绝重复刷屏 |
| **Cloudflare 自托管 Web 仪表盘** | 家庭管理员 & 手机端随时查看的成员 | ① 家庭多桶总览、动态校准容量与未归因差额提示；② “6 选 N”盲化成员授权、保底+弹性池滑块配置与 15 分钟一次性设备绑定码签发；③ 临时提额申请 1 键审批（毫秒级下推解封）；④ 30 天趋势与模型结构 ECharts 报表（浏览器本地 WebCrypto 输入 `Family Passkey` 解密 E2EE 密文渲染，支持 `?demo=1` 纯前端合成演示）。 | Cloudflare Access 边缘登录 + Worker JWT 二次验签 + `__Host-` Cookie + 锁死级同源 CSP |

---

### 4.2 非功能性硬性验收指标（NFR Targets）

1. **宿主零卡顿性能红线**：
   - `PreInvocation` 与 `PreToolUse` 同步热路径**纯本地缓存读取耗时 P99 `< 20ms`**，本地硬超时熔断上限 **`< 150ms`**（超时立即 Fail-Open `exit 0` 输出 `{}`，绝不拖慢用户打字与提问响应，且同步热路径严禁发起任何阻塞式公网 HTTP 请求）。
   - 本机 Language Server Connect RPC（`RetrieveUserQuotaSummary` / `GetUserStatus`）单次采样耗时 **`< 15ms`**（超时上限 `500ms`）。
   - 冷启动增量扫描：1,000 个未变更历史会话通过持久化检查点在 **`< 50ms`** 内 `O(1)` 跳过。
2. **Windows 环境兼容性红线**：
   - 100% 支持 Windows 10 (21H2+) 与 Windows 11 (x64)，完整兼容**含中文、空格及特殊字符的 `%USERPROFILE%` Windows 用户名路径**，零管理员（UAC）权限要求。
   - 在高频并发写入下对 Antigravity 主进程 `.db` / `-wal` / `-shm` 产生 **`0` 次 `SQLITE_BUSY` 或 `ERROR_ACCESS_DENIED` 锁干扰**。
3. **隐私与安全合规红线**：
   - 12 类禁传数据（Prompt、回复、代码、报错原文、路径、Git、明文/半掩码邮箱、OAuth Token、Cookie、主机名/硬件号、公网 IP、私人号 `non_family_bypass` 状态）出境泄漏率严格等于 **`0.00%`**（通过 Canary 金丝雀回归测试强制校验）。
   - 仓库通过 `agy plugin validate --strict` 与 `scripts/check-oss-clean.mjs` 6 规则零告警门禁。
4. **Cloudflare 免费额度红线**：
   - 6 人高频家庭组（日产 900 Steps、刷新面板 60 次）在 Cloudflare Free Tier 下的 Worker 请求、DO 请求、DO GB-s、D1 读行与 D1 写行日均消耗占比全部 **`< 1.0%`**。
