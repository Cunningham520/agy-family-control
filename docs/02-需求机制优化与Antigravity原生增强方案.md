# `agy-family-control` 需求机制优化与 Antigravity 原生增强方案（PRD v2.2）

> 历史资料。本文保留当时的设计、版本和验收结果。当前操作、故障处理及下载入口请查阅[维护中的文档](../docs/README.md)。

- **文档编号**：`docs/02-需求机制优化与Antigravity原生增强方案`
- **产品版本定位**：PRD v2.2（Windows 10/11 专属 · 100% 用户态 Antigravity 原生插件版 · 从 `v0.4.0` 生产基线演进至 **`v0.5.0` 目标规格**）
- **演进关系**：全面吸收 `agy-family-monitor` 1.0 的精确解析计价基线与 2.0 草案的账号级预算协同模型，彻底剔除 `SYSTEM` 服务、WFP 防火墙断网与凭据覆写风险，并在 `v0.5.0` 围绕 **「无限制切号 + 实时防串账隔离」「家庭成员预录入与透明权限标签」「全员公平无特权护栏」「极简插件交互」「纵深防篡改反作弊」** 五大方向完成产品重构。

> [!IMPORTANT]
> **v0.5.0 目标演进总览（相较 `v0.4.0` 生产基线的核心需求更新）**
> 1. **彻底取消切号限制与冗余说教，改为极简功能按键 + 实时切换防串账**：遵循 Antigravity 原生机制——**允许在对话进行中随时自由切号**，切号后正在进行的对话会无缝切换为新账号额度继续运行。彻底移除「运行中对话阻塞切号」「`presence/*.lock` 假锁阻断」「Tier 1/2/3 长篇切号文案」与 `120s` 切号阻塞提示；同步修复 `presence/*.lock` 0 字节残留文件被误判 24 小时占用与 LS 在线状态误判；改为 **双探针实时账号监听器（<2s）**，切入非家庭账号瞬间切断归属边界，严防同一对话内非家庭 Token / 压缩增量误记到上一个家庭账号。
> 2. **管理员预录入家庭成员邮箱、多维权限与共享标签，双端（网页端 + 插件端）实时回传全员可见**：支持管理员在成员尚未安装插件前手动录入家庭成员邮箱，本地派生 `account_blind_id` 并以家庭共享密钥 E2EE 加密存储**脱敏邮箱（前 3 字符 + `***` + `@完整后缀`，短本地名防完整暴露）**、昵称、结构化权限清单（如 Antigravity AI、Google One、YouTube Premium、Gemini 等逐项「有 / 无」）及自定义共享标签；管理员与普通家庭成员均可在**网页端和插件端**在线实时查看全部已录入成员、权限明细、自定义标签与**实时插件安装/在线状态**（全员均看不到他人完整邮箱）。
> 3. **结合使用量分析的「有权限未装插件」警醒提示**：不再笼统提示未知差额，而是将「成员 Antigravity 权限」「实时插件安装/在线状态」「官方共享池真实下跌幅度」「已装插件成员上报总和」联合交叉分析——池子未掉额时温和提示待安装；发生真实未归因消耗时精准高亮**有 Antigravity 权限但未安装插件的脱敏成员清单**及离线/异常排查清单。
> 4. **绝对公平原则（管理员账号无特权豁免）**：彻底解耦「管理角色 `role = admin`」与「Antigravity 使用权 `access_policy`」。管理员可将**自己**的账号设为「无 Antigravity 权限（`restricted`）」而继续正常管理家庭组；若无权限管理员在 Antigravity 中违规使用，与普通成员一视同仁触发本地警告/阻断并向全组透明公示违规记录。
> 5. **全插件极简按键与信息降噪**：重构插件面板与侧栏按键布局，每个按键名称直观明确、说明精炼，低频运维与诊断收口至折叠次级区，杜绝长段说教文案与重复入口。
> 6. **纵深防篡改与反作弊机制（零性能损耗 · 零隐私破坏）**：在不影响主体功能与 `<20ms` Hook 性能红线的前提下，建立 **构建期文件完整性清单 + DPAPI-HMAC 本地状态印章 + 家庭名单最高优先级防伪装 + Hook 活性挑战证明 + 服务端诚实同伴交叉对账** 六层反作弊防线，防范修改插件脚本、删改 `hooks.json`、篡改 `config.json`/`quota-state.json` 或静默禁用插件逃避用量检测。

<details>
<summary>历史基线记录（v0.3.0–v0.4.0 已落地生产契约）</summary>
1. **排除 Flow 积分**：仅统计 Antigravity 模型配额与付费 Prompt Credits（`availablePromptCredits` / `monthlyPromptCredits`），排除 `availableFlowCredits`。
2. **永久移除 `overwrite.model` 自动降档**：`PreToolUse` 坚持纯提醒/强确认原则，绝不自动改写用户所选模型；低余量 / 同伴租约冲突 / `fanOut >= 4` / `schedule` 场景使用 `decision: "force_ask"`，并挂载 `PostToolUse` 闭环 180s 租约。
3. **`<15%` 自动省流注入默认关闭**：`shouldInjectEconomySteering = false`，保留用户显式点击 `app.updateModelContext()` 省流胶囊与只读 `family-control://quota/current` 资源。
4. **统一 6 档警醒与 `Stop` 显式回包**：全端统一 6 档（`50/70/85/95/100%`：`充裕/正常/注意/预警/危急/已锁定`）；`PreToolUse` / `Stop` 放行路径固定输出 `{"decision":"allow"}`。
5. **诚实披露被动 CDP 增强层**：核心插件 100% 零 CDP；可选 `composer-hud-bridge.mjs` 仅在宿主本机回环 `DevToolsActivePort` 已开启时被动附着并提供关闭开关。
6. **双密钥协同基线**：支持双密钥零知识 Web 控制台、过半民主提额、成员独立 ECDH 群聊、E2EE 家庭生命周期台账、零 PII Webhook 通知与排麦队列。
</details>

---

## 目录

1. [第一章：产品愿景重构、核心原则与四大运行场景](#第一章产品愿景重构核心原则与四大运行场景)
2. [第二章：核心业务机制优化规格（F1–F8 v2.2 重构版）](#第二章核心业务机制优化规格f1f8-v22-重构版)
3. [第三章：九大 Antigravity 原生杀手级增强特性详述（N1–N9）](#第三章九大-antigravity-原生杀手级增强特性详述n1n9)
4. [第四章：端到端交互界面矩阵、按键极简规范与非功能性验收指标](#第四章端到端交互界面矩阵按键极简规范与非功能性验收指标)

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

## 第二章：核心业务机制优化规格（F1–F8 v2.2 重构版）

### 2.1 【F1 v2.2】零凭据解包实时身份监听、无缝切号防串账与「私人号真物理断连直通」

#### （1）双轨实时账号身份监听器（秒级感知换号，杜绝跨账号串账）
基于 Antigravity 支持**对话中途随时自由切号、且切号后自动改用新账号额度继续执行**的原生机制，废除仅在 `Stop` 才校验身份的滞后模式，升级为双轨低开销实时监听器：
1. **事件驱动监听（`<100ms` 响应）**：在 Sidecar 与 MCP Server 常驻进程中对 `%APPDATA%\Antigravity\app_storage.json` 挂载 `fs.watch` 文件变更监听（捕获 `agy.onboarding.lastLoginUsername` / `jetski.onboarding.lastLoginUsername` 变动）。
2. **轻量 LS 周期探针（`<5ms` 本机回环 · 零公网发包）**：活跃期每 `2s`（空闲 `5s`）向本机 Language Server `GetUserStatus` 核验当前生效 `userStatus.email`（全程不接触任何 OAuth `refresh_token` / `access_token`），同时将最新已核验账号指纹原子写入本地极速缓存 `${PLUGIN_DATA}/active-identity.json` 供 `<20ms` 同步 Hook 直接比对。
3. **内存即焚盲化**：拿到邮箱字符串后，立即在本地内存执行 `normalized = email.trim().toLowerCase()`，使用本机 DPAPI 解封的盲化子密钥 $K_{\text{blind}}$ 计算 `account_blind_id = HMAC-SHA256(K_blind, normalized)`，随即清零原始邮箱缓冲区。

#### （2）家庭席位优先匹配与四态运行机（彻底杜绝家庭号伪装私人号逃逸）

```mermaid
stateDiagram-v2
    [*] --> SignedOut: GetUserStatus 未登录
    SignedOut --> IdentityCheck: 实时监听器 / Hook 检测到登录态更新

    state IdentityCheck <<choice>>
    IdentityCheck --> AuthorizedFamily: 命中家庭席位名册且 antigravityAllowed == true
    IdentityCheck --> RestrictedFamily: 命中家庭席位名册且 antigravityAllowed == false (含无权限管理员)
    IdentityCheck --> PersonalBypass: 确认不在家庭席位名册内 (非家庭私人/工作号)

    state "Authorized Family (已授权家庭共享号)" as AuthorizedFamily {
        [*] --> NormalGuard: 已用低于 80% (正常同步 + 7d 匀速领航)
        NormalGuard --> SoftAlert80: 已用 80% ~ 94.9% (侧栏琥珀灯 + 省流建议)
        SoftAlert80 --> SprintGuard95: 已用 95% ~ 99.9% (PreInvocation user_markdown 预警 + force_ask)
        SprintGuard95 --> CircuitBreak100: 已用达到 100% 或触及 AI Credits 硬锁 (0-Token 原位温和熔断)
    }

    state "Restricted Family (未开放 Antigravity 权限的家庭号 · 含管理员)" as RestrictedFamily {
        [*] --> ZeroQuotaBlock: PreInvocation 0-Token 原位警告/拦截 + 上报无权限使用告警(全组可见) + 零对话正文采集
    }

    state "Personal Bypass (非家庭私人号 · 真物理断连静默直通)" as PersonalBypass {
        [*] --> AirGappedPass: 0 秒断开家庭 WS 与一切云端脉冲 · 立即写入 local_bypass 时间轴边界 · 后续 Token/压缩增量 100% 丢弃不计入旧家庭号
    }

    AuthorizedFamily --> IdentityCheck: 对话中途或空闲时自由换号
    RestrictedFamily --> IdentityCheck: 对话中途或空闲时自由换号
    PersonalBypass --> IdentityCheck: 对话中途或空闲时自由换号
```

- **家庭名册最高优先级原则（封堵本地白名单逃逸漏洞）**：经设备 Ed25519 鉴权同步下发的**受管家庭席位 `account_blind_id` 集合（≤6 席）永远高于本机 `personalAccountBlindIds` 缓存**。任何属于家庭组的 Google 账号即便被手动写入本地 `personalAccountBlindIds`，也**绝不会被放行为 `PersonalBypass`**；非家庭个人账号依然 100% 免查直通。
- **私人号真物理断连（Zero `non_family_bypass` Telemetry）**：一旦实时监听器检测到账号切换为非家庭外部号，插件**立即断开家庭休眠 WebSocket、停止发送任何 HTTP 脉冲**，绝不上报 `non_family_bypass` 状态，充分尊重成员个人空间；同时右侧栏显示极简徽标 `🟢 个人直通 · 已与家庭云断开`。
- **对话中途切号精确时间轴分账（彻底修复跨账号串账与压缩错账）**：
  - 本地 `${PLUGIN_DATA}/local-state.db` 维护精确到毫秒的 `account_timeline` 切换时间轴。
  - **防滞后回溯保护**：一旦检测到当前活跃账号发生变化，先将**旧家庭账号在切换前已完成的最后一条 Step 立即增量结账并推进游标**；若新账号为非家庭号或尚未完成云端确认的未知号，**立即悲观落入 `local_bypass` 隔离区**，且切换生效时间戳取 `min(app_storage.mtimeMs, nowMs)`，保证过渡期产生的任何非家庭 Token **绝对不会倒灌计入上一个家庭账号**！
  - **Compaction（自动压缩）归属修正**：当同一对话前半段用家庭号、后半段切个人号时，后台压缩增量 Token 按压缩发生时刻 `nowMs`（或最新活跃 Step 归属）查 `account_timeline` 归属——若当时为 `local_bypass`，直接丢弃绝不归到旧家庭号。

---

### 2.2 【F2 v2.2】无限制自由切号体验与极简按键设计（彻底移除冗余描述与假锁阻塞）

#### （1）完全对齐 Antigravity 原生切号机制
- **零切号阻塞限制**：Antigravity 允许在存在运行中对话时直接切换账号，切号后对话自动切用新账号额度继续工作。因此插件**永久废除**以下冗余机制：
  1. 废除「运行中主对话 / Swarm 子代理 / `presence/*.lock` 阻塞切号」与「当前切号阻塞提示」警告块；
  2. 废除 `120s` 强制切号冷却阻断；
  3. 废除 MCP App「账号切换」页与 Sidecar 悬浮切号器中的长篇说明文字、步骤说教与 **Tier 1 / Tier 2 / Tier 3 大块说明卡片**；
  4. 同步根除历史假锁与离线误判 Bug：
     - **修复 `presence/*.lock` 假锁**：Antigravity 在 Windows 留存的 0 字节 `<uuid>.lock` 文件关闭对话后不会删除，旧代码按 `mtime < 24h` 误判为活跃锁导致“关光对话仍显示 15 个锁”。全面停止用 `presence/*.lock` 阻塞用户操作；若内部诊断需判断活跃会话，仅以本机 LS 真实状态为准；
     - **修复 LS 在线状态误判**：`lsReachable` 以 `discoverLocalLanguageServer` + `GetUserStatus` / `RetrieveUserQuotaSummary` 真实连通为准（兼容 `httpPort` 与 `httpsPort`），不再因单一 `ListConversations` 路径差异误报「LS 离线」。

#### （2）极简「账号与切换」操作面板（只留有用按键，一眼看懂）
- **当前账号状态条（1 行紧凑显示）**：展示当前账号脱敏邮箱（`ale***@example.com`）、归属徽标（`家庭共享` / `无权限家庭号` / `个人直通`）与实时监测状态（`实时隔离保护中`）。
- **核心功能按键（直接干活，零废话）**：
  - `打开官方账户菜单`（Sidecar HUD 直接触发宿主账户菜单，MCP App 提示原生右上角切号，一键即切）；
  - `立即刷新账号`（立刻触发一次 `<15ms` LS 身份与配额刷新）；
  - `编辑别名` / `移出记录`（仅管理本机只读账号快照，绝不触碰 OAuth 凭据）。

---

### 2.3 【F3 & F4 v2.2】动态多桶配额账本、管理员预录入透明名册与结合用量的未装插件警醒

#### （1）动态多桶发现与“6 选 N”保底+弹性池引擎
- 直接消费 `RetrieveUserQuotaSummary` 返回的 `groups[].buckets[]` 动态列表（自动排除 Flow 积分），原生兼容 `gemini-5h`、`gemini-weekly`、`3p-5h`、`3p-weekly` 及实验桶；保持单桶独立 `likelyReset` 与 1 台设备即刻生效特性。
- 支持 **模式 A：定额硬白名单** 与 **模式 B：保底额度 + 公共弹性池（整池剩余 `< 20%` 自动冻结弹性借用）**，并对未知新模型实施所属池旗舰单价兜底预扣（`provisional_priced`）。

#### （2）管理员预录入邮箱、脱敏前 3 位+后缀展示、多服务权限与自定义标签（双端实时回传）
- **提前手动录入（安装插件前即可配置）**：
  - 管理员在 Web 控制台「家庭成员与权限」中，可在成员**尚未安装插件前**提前录入其家庭 Google 邮箱、昵称、管理角色、是否开放 Antigravity 权限、4 桶配额策略、扩展共享服务权限与自定义标签。
  - 浏览器本地使用家庭共享密钥派生 `account_blind_id = HMAC-SHA256(K_blind, email)`，按统一脱敏规则生成 `emailMasked`，并将 `{ nickname, emailMasked, permissions, tags }` 用 `AES-256-GCM` 加密写入 `e2ee_profile_blob` 后提交云端（**云端 D1 依然 0 明文邮箱、0 明文脱敏邮箱，严格守住零知识安全边界**）。
  - 成员日后安装插件并绑定设备登录同一 Google 邮箱时，自动按 `account_blind_id` 无缝认领管理员预设好的全部权限、标签与配额策略，状态秒级切换为 `已安装 · 在线`。
- **统一邮箱脱敏显示规则（全组可见 · 绝不暴露完整邮箱）**：
  - `@` 前本地名长度 `>= 4`：显示 **前 3 位字符 + `***` + `@完整后缀`**（例：`alex.chen@example.com` → `ale***@example.com`）；
  - `@` 前本地名长度 `== 3`：显示 **前 2 位字符 + `***` + `@完整后缀`**（防 3 字符短邮箱被完整泄露）；
  - `@` 前本地名长度 `<= 2`：显示 **前 1 位字符 + `***` + `@完整后缀`**。
  - **权限隔离**：全组所有成员（包括普通成员）在**插件端和网页端**均只能看到 `emailMasked`，物理上无法从家庭共享密文中解密出他人完整邮箱。
- **精细权限矩阵与自定义共享标签**：
  - 核心受控开关：`Antigravity AI`（✅ 有权限 / ⛔ 无权限 —— 直接控制配额与拦截护栏）；
  - 常用家庭共享服务权限勾选（每项明确展示 ✅ 有 / ⛔ 无）：例如 `Google One 存储`、`YouTube Premium`、`Gemini Pro / Ultra`、`Play 家庭媒体库`；
  - 管理员自定义标签：支持自由添加/编辑任意共享权益或身份标签（如 `主力开发`、`2TB 存储共享`、`仅看视频`、`2026合租` 等，单人最多 8 个短标签）。
- **在线实时回传至网页端与插件端（全员透明实时观看）**：
  - 新增 Agent 签名同步接口 `GET /api/v1/agent/roster` 及 `FamilyHubDO` 实时推送帧 `ROSTER_UPDATED`，同时在 Web 端与 MCP App 新增「家庭成员与权限」实时视图。
  - **管理员与家庭组所有其他成员**均可在线实时观看：全部已录入席位的脱敏邮箱与昵称、每一项权限的「有 / 无」清单、自定义共享标签、当前窗口用量进度，以及**实时插件安装与在线状态**（`🟢 已安装·在线` / `🟡 已安装·离线` / `🔴 未安装插件` / `⚠️ 完整性异常`）。

#### （3）结合使用量具体分析的「有权限未装插件」警醒提示
取代笼统的单行差额横幅，服务端 `FamilyHubDO` 将 **「权限矩阵 × 实时插件安装状态 × 官方共享池实际跌幅 × 已装插件成员上报消耗之和」** 四维联合运算，输出分级分析结论并实时同步至网页端与插件端：
1. **静态合规提醒（当前无未归因消耗时）**：若有 `antigravityAllowed = true` 的成员处于 `not_installed`，席位行温和标注 `待安装插件（未接入用量核算）`，避免在池子未使用时误报红警。
2. **动态用量联合警醒（官方共享池发生真实未归因消耗 `unattributedGap >= 阈值` 或触发 `ghostDrop` 时）**：
   - 自动给出量化对账摘要：`官方已消耗 X.X%，已装插件成员合计上报 Y.Y%，存在 Z.Z% 未归因消耗`；
   - **第一优先级警醒（有 Antigravity 权限但未安装插件）**：明确列出当前有权限却未装插件的成员（脱敏邮箱+昵称），触发醒目警醒提示条，说明极可能为其正在消耗共享池而无法归账，建议尽快安装插件；
   - **第二优先级排查（已装插件但离线 / 心跳失联 / 完整性异常）**：列出当前处于离线或反作弊自检异常的授权成员；
   - **第三优先级警示（越权偷用）**：若全部有权限成员均在线且插件完整性正常、仍有明显未归因跌幅，或某无权限成员（含无权限管理员）本机直接触发拦截，立即触发**无权限越权使用告警**！

---

### 2.4 【F5 & F6 v2.2】绝对公平机制（管理员无特权豁免）与 Turn 边界温情护栏

#### （1）管理员管理权与 Antigravity 使用权彻底解耦（公平铁律）
1. **允许管理员将自己设为「无 Antigravity 权限」**：
   - 后端「最后一名管理员保护」仅校验活跃 `role = 'admin'` 人数 `>= 1`，**不再要求管理员必须为 `access_policy = 'authorized'`**；
   - 管理员把自己设为 `restricted`（无 Antigravity 权限）时，**完整保留 Web 控制台管理权与登录凭据（不清空管理员的 `access_login_hash`）**，初始化向导亦直接提供勾选开关。
2. **零特权一致警告与全组透明公示**：
   - 本地 Hook 与云端 `FamilyHubDO` 判定拦截和警告时**只认 `access_policy`，绝不因 `role = 'admin'` 豁免**；
   - 若设为无权限的管理员账号在 Antigravity 中发起调用或产生未授权消耗：
     - 本机同样立即触发原位警告/拦截；
     - 云端记录一条不可被静默删除的 **无权限使用警报（`restricted_usage_alerts`）**，通过实时推送在**网页端与全体家庭成员插件中公开展示**（显示脱敏邮箱 + `管理员 · 无权限` 徽标 + 发生时间 + 触发动作），确保规则对管理员与普通成员 **100% 公平**！
   - 无权限管理员不占用 Antigravity 个人保底配额（`0%`），且不计入“授权成员临时提额民主投票”的配额分摊分母。

#### （2）Turn 边界温情预算护栏（保持护代码不断网核心优势）
- 依托 Antigravity 原生 `hooks.json` 实现 0-Token 原位温和熔断（`PreInvocation` / `PostInvocation`）与 `PreToolUse` `force_ask` 确认门禁（绝不自动降档模型、绝不强杀编辑器进程）。
- 受限或超额熔断后，成员可**随时自由切至个人非家庭账号**（无需等待对话关闭，实时 0 秒进入物理断连直通），或发起单窗口临时提额投票 / 查看精确重置倒计时。

---

### 2.5 【F7 v2.2】全插件纵深防篡改与反作弊架构（零性能与隐私妥协）

针对「用户可能修改本地插件代码、篡改配置或禁用插件以逃避家庭用量检测」的风险，在不引入高危内核驱动、不牺牲 `<20ms` Hook 性能、不破坏零知识隐私的前提下，建立 **客户端自检加固 + 服务端权威交叉印证** 六层纵深反作弊体系：

| 防线层级 | 防御目标（针对的破解手段） | 核心技术机制 | 性能与隐私开销 |
| :--- | :--- | :--- | :--- |
| **L1 构建期文件完整性清单** | 直接修改 `dist/hooks/hook-runner.mjs`、`sync-detached.mjs`、`hooks.json`、`mcp_config.json`、`server.mjs` 或 `sidecars/monitor/main.mjs` | `pnpm build` 生成 `integrity-manifest.json`（覆盖核心运行文件 SHA-256 及总构建指纹 `clientBuildHash`）；客户端异步按 mtime/size 缓存计算实际 `runtimeIntegrityHash` 随 Ed25519 签名脉冲上报，服务端比对合法构建哈希白名单，不匹配即全组标红 **`⚠️ 插件被修改`**。 | 异步 `<5ms`，热路径 `0ms`；仅传 64-hex 哈希，零 PII |
| **L2 本地状态文件 DPAPI-HMAC 防篡改印章** | 用记事本篡改 `quota-state.json`（把 `restricted` 改成 `personal_bypass` / 把已用量改 0）或改 `config.json` | 使用 Win32 DPAPI 封存根密钥派生的 $K_{\text{seal}}$ 对关键状态字段签发 `HMAC-SHA256` 印章；`hook-runner.mjs` 读取时 `<0.3ms` 校验，验签失败立即触发 **Fail-Safe 纠正**（拉起后台重新同步权威策略并向服务端上报 `stateTamperDetected`）。 | Hook 同步增量 `<0.3ms`（稳居 `<20ms` 红线内） |
| **L3 家庭名单最高优先级 & 移除逃逸开关** | 把家庭号塞进 `personalAccountBlindIds` 伪装私人号；或点击“暂停上报”偷用家庭额度 | 家庭受管席位 `account_blind_id` 集合永远覆盖 `personalAccountBlindIds`；已加入家庭组的普通成员禁止单方面静默暂停家庭用量上报（移除或改为管理员策略受控，且任何暂停状态全组实时可见）。 | `0ms`，内存 `Set` 查表 |
| **L4 服务端挑战与 Hook 活性证明** | 删空 `hooks.json` 或伪造脚本只发空心跳不采事件 | 服务端脉冲下发短效 `attestNonce`；Hook 触发时原子递增带 DPAPI-HMAC 签名的 `hookSeq` 与 `hooksConfigHash`。若官方桶持续下跌而某在线设备 `hookSeq` 停滞或 `eventsBatch` 长期为 0，服务端标记 **`⚠️ Hook 失活/疑似截断`**。 | 复用既有 `sync/pulse` 报文，0 额外请求 |
| **L5 服务端多同伴权威交叉对账（终极兜底）** | 彻底卸载插件、Antigravity 里禁用插件、或修改 `hosts` 断网偷用 | 哪怕单台作弊设备完全失联或被魔改：只要家庭中**任意 1 台正常诚实成员设备在线**，其持续上报的官方总余量 `remaining_ppm` 就会真实反映整池消耗；服务端结合「官方总跌幅 − 诚实在线成员上报总和」与席位在线/完整性矩阵，自动定位并公开警醒「未装插件 / 异常离线 / 完整性异常」席位。 | 100% 服务端计算，客户端无法绕过 |
| **L6 不可抵赖透明审计与发布打包加固** | 隐藏违规记录或随意篡改分发包 | Release 分发包执行 esbuild 压缩并剥离 sourceMap，支持管理员登记自编译 `clientBuildHash`；服务端对篡改告警、受限账号调用（含管理员）写入不可静默隐藏的公开告警记录。 | 兼容开源透明与自托管部署 |

> [!NOTE]
> **工程诚实边界**：在用户拥有本机 Windows 管理员权限的前提下，不存在“纯客户端 JS 绝对不可逆向”的银弹；本架构通过 **L1–L4 大幅抬高本地篡改门槛并秒级显形** + **L5 服务端基于共享池真值与诚实同伴交叉对账兜底**，确保无论本地如何修改、屏蔽甚至卸载插件，都无法悄无声息地白嫖家庭共享额度。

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

## 第四章：端到端交互界面矩阵、按键极简规范与非功能性验收指标

### 4.1 双端四视图职责分工矩阵（v2.2 精简重构）

| 界面载体 | 目标受众 | 核心功能视图清单 | 鉴权与隐私边界 |
| :--- | :--- | :--- | :--- |
| **MCP App 右侧栏 (`aux_pane`)** | 正在编码的家庭成员 | ① 当前账号模式徽标（家庭授权 / 无权限家庭号 / 个人直通）+ 实时隔离状态；② 5h & 7d 刻度电量与精确重置倒计时；③ 防扣硬锁 & 省流胶囊一键开关；④ 家庭成员在线与未装插件/公平违规醒目提醒条；⑤ 一键发起提额投票或打开网页端。 | 本地 stdio MCP 通信，`visibility: ["app"]` 零模型上下文消耗 |
| **MCP App 左侧全屏舱 (`global`)** | 家庭成员 / 管理员 | ① **配额总览**（实时电量、7d 匀速领航、未归因用量分析）；② **家庭成员**（实时同步全组脱敏邮箱 `前3位***@后缀`、逐项权限「有/无」、自定义共享标签、实时插件安装/在线/完整性状态、公平违规动态）；③ **账号管理**（极简按键直切，无冗余说教与假锁阻塞）；④ **协同群聊 & 提额投票**；⑤ **绑定与安全**（家庭一键加入、本地防篡改体检、外发隐私审阅，低频运维折叠收纳）。 | 所有密钥写 Win32 DPAPI；状态文件带 HMAC 防篡改印章 |
| **聊天框内联区 (Hook + Inline Card)** | 触发阈值或无权限使用的当前用户 | ① 80%/95% `metadata.user_markdown` 零 Token 提醒横幅；② `/swarm` & `/goal` 启动前预检与 `PreToolUse` `force_ask` 确认；③ 100% 熔断或无权限使用警告卡片（管理员无权限同样触发）。 | `lsVersion >= 2.38` 门控与防刷屏去抖 |
| **Cloudflare 自托管 Web 仪表盘** | 家庭管理员 & 全组家庭成员 | ① 家庭多桶总览、账实对账与**结合用量的未装插件成员警醒分析**；② **成员预录入与权限标签中心**（提前录入邮箱、勾选 Antigravity 与各共享服务「有/无」、增删自定义标签、允许管理员将自己设为无 Antigravity 权限、实时查看在线/安装/完整性状态）；③ 全组公平告警记录（含管理员无权限使用警告）；④ 单窗口临时提额过半民主表决与 E2EE 群聊；⑤ 30 天趋势与反作弊审计。 | Cloudflare Access / 双密钥零知识登录 + 浏览器本地 WebCrypto 解密 |

### 4.2 插件按键极简与自解释规范（Anti-Clutter UI Standard）
1. **一按钮一动词、一目了然**：插件内所有主操作按钮采用「动词 + 对象」短标签（如 `刷新配额`、`打开账户菜单`、`申请提额`、`发送消息`、`绑定家庭`、`检查插件状态`），禁止在页面堆砌大段原理科普、Tier 1/2/3 说教卡片或重复开关。
2. **明确主次层级**：每页主区只保留高频核心按键（`<= 5` 个），每个关键开关附 1 句 `<= 16` 字的白话作用说明；低频运维项（如磁盘归档、Dry-Run 报文预览、日志复制、退出抹除）统一折叠进「更多工具 / 诊断」手风琴区。
3. **移除危险/迷惑按钮**：永久移除「申请解锁 Tier 3」按钮及家庭成员端可绕过记账的「暂停上报」按钮。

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
