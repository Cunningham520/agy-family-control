<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Slate Instrument Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>跨平台（Windows / macOS / Linux）Antigravity 零知识家庭组配额控制、公平防篡改护栏与零隐私取证协同套件</strong></p>
  <p><em>v0.7.0 · 跨平台原生插件 · 0-Token <code>/fc</code> 指令与统一 CLI · 零隐私服务端反作弊取证与纪元前向保密 · 支持 Cloudflare Workers / workers.dev / Docker Node 22 自托管</em></p>

  <p>
    <a href="./README.md"><img src="https://img.shields.io/badge/Docs-English%20README-2563EB?style=flat-square" alt="English README" /></a>
    <a href="./CHANGELOG.md"><img src="https://img.shields.io/badge/Version-v0.7.0-10B981?style=flat-square" alt="Version v0.7.0" /></a>
    <a href="#6-快速安装windows--macos--linux与自托管部署"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat-square" alt="Platform Windows macOS Linux" /></a>
    <a href="#4-核心架构与原生交互表面"><img src="https://img.shields.io/badge/Antigravity-Native%20Plugin%20%2B%20MCP%20App%20%2B%20CLI-0EA5E9?style=flat-square" alt="Antigravity Plugin" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#64-云端与本地自托管部署cloudflare-workers--workersdev--docker--node-22"><img src="https://img.shields.io/badge/Self--Host-Cloudflare%20%7C%20Docker%20%7C%20Node%2022-F38020?style=flat-square" alt="Cloudflare or Docker Self-Hosting" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p><a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./docs/04-操作手册-功能介绍与已知限制.md">操作手册与已知限制</a> · <a href="./CHANGELOG.md">更新日志</a> · <a href="./PRIVACY.md">零知识隐私白皮书</a> · <a href="./SECURITY.md">安全策略</a> · <a href="./CONTRIBUTING.md">贡献指南</a></p>
</div>

**v0.7.0 旗舰升级** · 全面扩展至 **Windows / macOS / Linux** 跨平台并统一状态目录，新增零依赖 `agy-family-control` 统一 CLI、0-Token `/fc` 聊天快捷指令、可选 `workers.dev` 与 **Docker / Node 22 SQLite 自托管**、零隐私服务端统计取证（`0006_v7_hardening_forensics.sql`）、纪元前向保密（Epoch Forward Secrecy）、登录后下发密钥信封、WS CSWSH 与 CDP 严格白名单加固、6 通道零 PII Webhook 及 Web 成员详情下钻面板。

---

## 为什么需要 `agy-family-control`？

Google One AI Pro / Ultra 家庭组在 Antigravity 中共享**同一套 5 小时滚动池 + 7 天周限额池**，官方目前缺乏细粒度的家庭治理工具，实际共享中高频出现五大痛点：

1. **黑盒合池，一人跑爆全组停摆**：没有官方单人子预算与实时占比，新入组或错峰工作的成员随时撞上 5h 耗尽或突跳 3–6 天周锁。
2. **`/swarm` 与缓存失效断崖烧额**：多代理并发扇出、无人值守 `/goal` 或定时任务在几分钟内抽干共享池，且难以事前预判剩余续航（Runway ETA）。
3. **付费 AI Credits（Overages）静默扣费风险**：基础免费池见底时，如果账号开启了超额扣点，长循环可能在不知情下高倍率烧毁管理员的付费 Prompt Credits。
4. **“合租不合房”的隐私与人情难题**：既不想把自己的邮箱、代码路径、提示词或个人号作息暴露给服务器或其他人，又不好意思在群里天天点名催促额度与续费。
5. **Google Play 12 个月跨家庭组冷却期踩坑**：家庭成员移除前若未核对入组日期，可能直接触发官方 12 个月冷却限制导致一年内无法加入其他家庭组；月/年续费分摊也全靠手工记账。

> **定位声明**：`agy-family-control` 是一款支持 **Windows 10/11、macOS 与 Linux** 的 **Antigravity 零知识插件**（默认离线单机可用且支持离线 Swarm 成本树；可选自托管 Cloudflare Workers + D1/DO 免费层、`workers.dev` 单域名模式，或 Docker / Node 22 SQLite 零 Cloudflare 自托管）。仅统计 Antigravity 官方模型配额与付费 Prompt Credits（**不含 Flow 积分**），且**永久移除自动降档模型逻辑**（绝不在未经同意时篡改你选择的模型）。

---

## 1. 视觉预览

> 截图均来自零 PII 脱敏演示数据，全端支持 `中文 / EN` 一键切换与暗色 / 高对比亮色双主题（Slate Instrument 精密刻度仪体系）。

### 双密钥零知识 Web 控制台（Dark / Light）

| 暗色精密仪器（1440×900） | 高对比亮色主题（1440×900） |
| :---: | :---: |
| ![Web 控制台暗色主题预览](./assets/preview-web-dark.png) | ![Web 控制台亮色主题预览](./assets/preview-web-light.png) |
| *28 格分段刻度仪、瓶颈桶与双重置时刻、180s 协同租约、6 席权限与插件矩阵、成员生命周期及一键 `agy-join://` 加入串* | *一键切换日间高对比界面，全链路零外部 CDN 与锁死级 CSP（`default-src 'none'`）* |

### 原生 MCP App 三面一体控制舱 & 可选被动 CDP 输入框行内 HUD

| MCP App 三面一体控制舱（100% 纯原生零 CDP） | 可选输入框行内 HUD 与左下角合规切号器（被动 loopback CDP 增强） |
| :---: | :---: |
| ![MCP App 三面一体实时配额控制舱](./assets/preview-mcp-app.png) | ![Antigravity 宿主行内 HUD 与左下角账号切换器](./assets/preview-host-hud.png) |
| *单文件零 CDN Bundle，同时适配左侧全屏（`global`）、右侧栏（`aux_pane` ·「家庭配额控制」）与对话内联卡片* | *仅在宿主本地回环 `DevToolsActivePort` 已开启时被动附着提供行内读数与 16 格浮层；可随时在侧栏关闭* |

---

## 2. v0.7.0 核心新特性与全栈能力全景

### 2.0 v0.7.0 全面升级亮点
- **跨平台（Windows / macOS / Linux）、统一状态目录与零依赖 CLI**：全面统一 Desktop / IDE / CLI 的状态目录（消除分脑），提供 macOS Keychain / Linux 密钥库适配器、跨系统原生通知（WinRT Toast / `osascript` / `notify-send`）、`scripts/install.sh` 及零依赖 Node 22 统一命令行工具 `agy-family-control`（`status` / `doctor` / `join` / `deploy` / `open` / `host` / `install`）。
- **0-Token `/fc` 快捷指令与多端 SQLite 全量扫描**：对话中直接输入 `/fc`（`/fc status`、`/fc 7d`、`/fc open`、`/fc audit`、`/fc sync`、`/fc join`）即可 **0 LLM Token** 即时返回配额与审计摘要（同时清除 Hook `systemMessage.metadata` 规避新版 Antigravity protobuf panic）。为每个宿主目录（Desktop / CLI / IDE / Orca / T3 Code / ACP）精准配对各自的 `conversations/*.db`，保留压缩计费步（`status = 5`），并以三态归属（`personal_bypass` / `local_only` / 已绑定家庭席位）同时保障离线 Swarm 成本树与历史个人数据零泄露。
- **零隐私服务端反作弊取证与纪元前向保密（`0006_v7_hardening_forensics.sql`）**：新增单调 `MAX()` 水位防回退（`bucket.rollback`）、`K_blind` 加盐匿名会话水位（`session.wipe`）、`payload.anomaly`、`lock.bypassed`、14 天多次掉额交集定位、30 天单人窗口 `$/1%` 同伴基线校准、`minClientVersion` HTTP `426` 最低版本门禁、按池独立锁（`lockedBuckets`）、3 层 ETag 自动更新价目表、纪元前向保密轮换（`/keys/rotate-epoch`）及私群 `rekey` 恢复。
- **全链路安全深度加固（云端 / Web / 被动 CDP）**：仅在鉴权后下发 `wrappedDataKeyBlob`（彻底消除未认证口令离线爆破预言机）；强制 HTTPS + HSTS + `/dashboard/ws` 精确 `Origin` 校验防 CSWSH；被动 CDP 仅允许附着经校验的 Antigravity Workbench 页面（彻底移除 `localhost`/`127.0.0.1` 与标题通配）、强制前 3 位脱敏邮箱，并以每会话闭包令牌替代全局 `window.__agyFcSend`；修复 CSV DDE 公式注入与全部 14 个 Web CSS 变量。
- **Web 成员详情下钻、触屏交互图表与 5 栏交互统一**：Web 端侧栏区分「日常监测」与「管理设置」并支持聚焦分栏 + `IntersectionObserver` 滚动高亮、点击行展开 3 列成员详情下钻与 `24h/7d/30d` 触屏交互曲线、弹窗焦点陷阱；MCP App 修复离线死胡同与重绘焦点/输入法/滚动条丢失，统一 5 栏命名（`配额` · `家庭成员` · `账号` · `群聊投票` · **`绑定与安全`**）。
- **预录入 E2EE 家庭名册、结合用量的未装插件警醒与绝对公平原则（`0004`–`0006`）**：支持前 3 位脱敏邮箱（`ale***@example.com`）与 5 项服务权限、自定义标签全端实时同步；管理员设为 `restricted` 时同样执行 0-Token 硬锁并记入全组公开的 `policy_violation_alerts`；当官方池出现未归因掉额时量化定位有权限未装插件成员。

### 2.1 零知识双密钥 E2EE & 加固信任模型（`B-01`–`B-04`）
- **双密钥权限分层**：
  - **家庭共享密钥（`Family Passkey`）**：经 `PBKDF2-HMAC-SHA256`（600k）+ `HKDF-SHA256` 在本机派生 `K_blind` / `K_e2ee` / `K_sess`，永不出境，通过 Windows CurrentUser DPAPI（纯 `stdin` 传密 + 进程内不可导出 `CryptoKey` 缓存）封存于 `agy-family-control:vault:<familyId>`。普通成员可透明查看总池水位、反拼车账实对账、投票、排麦与加密群聊，但看不到他人模型明细与工作时段。
  - **管理员主密钥（ECDH P-256 `s1.*` Sealed-Box）**：仅主号在本地非对称解密各成员多设备模型汇总（`owner_sealed_model_usage_v2`，双机并用不互盖）。
- **成员独立 ECDH 加密群聊**：私有子群改用随机房间密钥经各成员独立 ECDH 公钥封装（`chat_room_key_wraps`），踢人自动递增 `key_version` 并限制仅管理员/建群人修改成员；DO WebSocket 按 `acct:<blindId>` 与 `policy:` 定向投递，彻底杜绝越权收帧。
- **设备↔席位主体强绑定**：`device_bound_accounts` 在服务端强制校验 `Ed25519` 设备身份与 `accountBlindId` 归属（跨席位冒充直接返回 `403 device_account_mismatch`）；6 位 Member PIN 升级为 `PBKDF2-SHA256 (100k)` + 5 次失败 15 分钟锁定（`pin_lockouts`）；全量补齐 `RL_DASHBOARD`、`AGENT_RATE_LIMITER` 与 `ENROLL_RATE_LIMITER` 限流；支持可选 `REQUIRE_CLOUDFLARE_ACCESS_EDGE=true` 企业双层零信任模式。
- **私人号真物理断连静默直通**：切换至个人/公司/学校账号前先走零遥测盲化身份探针（`POST /api/v1/agent/identity-probe`），命中非家庭账号即刻物理断连，**0 采集、0 心跳、0 字节外发**；切回家庭号自动恢复同步与护栏。

### 2.2 统一 6 档警醒、EWMA 燃速预测、付费 AI Credits 硬锁与 6 事件原生 Hooks
- **全端单一事实源 6 档警醒（`50 / 70 / 85 / 95 / 100%`）**：

  | 告警档位 | 已用比例 | 色标 | 行为说明 |
  | :---: | :---: | :---: | :--- |
  | **`L1 充裕`** | `0% – 49%` | 翠绿 (`#10B981`) | 正常使用，展示 7 天日均配速与缓存省钱估算 |
  | **`L2 正常`** | `50% – 69%` | 天蓝 (`#0EA5E9`) | 平稳消耗 |
  | **`L3 注意`** | `70% – 84%` | 琥珀 (`#EAB308`) | 标出瓶颈桶（5h vs 7d）与 EWMA 耗尽 ETA |
  | **`L4 预警`** | `85% – 94%` | 橙色 (`#F97316`) | 零上下文 `user_markdown` 内联提醒，支持非抢占 Windows Toast 与 Gemini 充裕切桶提示 |
  | **`L5 危急`** | `95% – 99%` | 警示红 (`#EF4444`) | 临近见底（`<=1%` 激活「防扣硬锁就绪」徽章），`PreToolUse` 升级为绕过 Always Allow 的 `force_ask` |
  | **`L6 已锁定`** | `100%` | 玫红 (`#BE123C`) | Turn 起点 0-Token 原位温和拦截，提供切个人号 / 民主提额 / 等待重置三大出路 |

- **付费 Prompt Credits 防偷烧硬锁（`B-14c` / `B-22`）**：实时采集 `availablePromptCredits` / `monthlyPromptCredits`（严格排除 Flow 积分）；一旦免费池 `<=1%` 或监测到付费点数非预期下跌，在**任意 `invocationNum >= 0`** 立即触发 `ZERO_CREDIT_BURN_HARD_LOCK`（普通个人软预算继续在 Turn 中段 `1..9` 放行收尾以保护代码不被写残）。
- **完整 6 事件 Antigravity 原生 Hooks**：挂载 `SessionStart`、`PreInvocation`、`PreToolUse`（覆盖 `swarm|invoke_subagent|run_workflow|schedule` 并支持 `force_ask`）、**`PostToolUse`**（自动驱动 180 秒防撞车租约 `acquire`/`renew`）、`PostInvocation`（长循环硬保险丝）与 `Stop`（`fullyIdle` 零轮询增量同步 + `release`），配套 `< 500 bytes` 极简 `rules/AGENTS.md` 让 Agent 在重型 `/swarm` 前主动预检。
- **高精度双桶计费与动态校准**：修复 Protobuf `tag 5`（`cacheReadTokens` 不再误作 thinking 计费），单步同步记入 5h 与 7d 双桶；引入 6–30 样本滚动中位数动态整池容量校准（剔除 `>20%` 离群样本、跨设备差 `>10%` 自动暂停）；内置 2026-12 最新官方模型价目表并打通服务端 `price_catalog` 版本下发与本地 `provisional_priced` 自动重算平账；重置时间 5 分钟归一化防抖 + 10 分钟 / 2 轮对账补传宽限期 + `<=52 KiB` 分片队列防死锁。

### 2.3 E2EE 家庭生命周期台账 & “软治理”管家套件（v0.4.0 差异化旗舰）
- **成员全生命周期管理**：支持 `active | paused | expired` 软停用与到期自动暂停（释放 6 席上限并原子吊销设备/会话/绑定码/未决投票，同时保留历史统计）、最后管理员防误降级保护、两步移交管理员与 `family_key_versions` 双密钥安全轮换向导。
- **12 个月 Google Play 跨家庭组冷却期追踪**：全端到端加密记录每位成员的入组日期，自动推算 **12 个月跨组冷却解锁参考日**，并在管理员点击移除成员前弹出强制冷却规则警示（避免退组后 12 个月内无法加入新家庭组）。
- **续费周期与费用分摊台账**：E2EE 加密记录月/年续费日、自定义分摊份额与已缴费状态，支持到期前 `T-7 / T-3 / T-1` 发出温和中性提醒。
- **共享家庭公约卡 & “先私后群”软外交模板**：内置可编辑 E2EE **家庭共享公约卡**（预算规则、Overages 建议设为 `Never`、双独立 Pro 不叠加避坑提示），并提供中英文去情绪化「先私后群」提醒话术与**一键复制零 PII 配额状态卡**（适配微信 / Telegram / Discord 粘贴）。

### 2.4 零 PII 外部异步通知（6 通道 Webhook）& 跨平台非抢占桌面提醒
- **支持 6 大通道（`generic`、`telegram`、`feishu` 飞书、`dingtalk` 钉钉、`wecom` 企业微信、`discord`）**：由自托管中枢异步发送，强制 HTTPS + 拦截内网/回环/NAT64/6to4/元数据/自托管域名 SSRF 防护 + JSON 业务错误码核验 + 8 KiB 响应上限 + 冷却去重抑制风暴。
- **严格零 PII 载荷**：仅发送事件枚举、脱敏剩余百分比、重置时间戳、匿名计数与 Dashboard 根链接——**绝不包含邮箱、明文昵称、Prompt、代码、路径、IP 或聊天原文**。
- **覆盖高频离线场景**：新提额投票发起、表决结果、共享池触及阈值、连续对账/取证/燃速异常、**配额窗口重置“回血可用”提醒**，以及续费 `T-7/T-3/T-1` 提醒。
- **跨平台非抢占通知**：Windows 优先使用绝对路径 `%SystemRoot%` PowerShell 触发非抢占 **WinRT Toast** 与高 DPI / 明暗自适应 Win32 兜底弹窗，macOS 自动使用 `osascript` 通知，Linux 自动使用 `notify-send`，全平台统一遵守免打扰时段（DND）、「专注 1h 静音」与重置/租约释放提醒铃铛。

### 2.5 排麦预约、一键加入串、健康体检与原生 MCP 能力
- **重任务排麦 / 预约队列（Slot Queue）**：跑重型 `/swarm` 或过夜 `/goal` 前可预约时段或排队，支持礼貌的 `gracePeriodSec` 交接宽限请求（绝不远程强杀对方任务）。
- **非技术家人零门槛上手**：GitHub Release 预构建压缩包 + `SHA256SUMS.txt` + `scripts/install-from-release.ps1` 免编译安装；Web 后台一键生成 **`agy-join://v1/...` 加入串与二维码**（单框粘贴自动拆分）及 **免 PIN 认领直达链接**；安装完毕自动尝试 `LanguageServerService/RefreshMcpServers` 热重载。
- **自助「Health Doctor 健康体检」**：单页检测 Node 版本、本机 LS 延迟、Protobuf Schema 漂移、Hooks/Sidecar 心跳、HUD 被动 CDP 附着态、代理与云端连通、时钟偏移及待传队列积压，支持一键导出**零敏感信息诊断 JSON**。
- **深度 Antigravity 原生增强**：暴露 **2 个 MCP Resource**（只读快照 `family-control://quota/current` 与三面 UI 资源 `ui://family-control/app.html`）与 **37 个 MCP 工具**（`7` 个模型可见工具 `panel` / `quota_status` / `switch_check` / `privacy_audit` / `budget_preflight` / `swarm_cost_summary` / `lease_manage` + `30` 个 `visibility: ["app"]` 私有工具）；支持 `app.sendMessage()` 一键 `/compact` 与后台独立会话生成周报（`target: "new"`）、纯 SVG Swarm 任务树成本拆解、本机 429 / 安全分类器只读归因、缓存省钱（`¥` CNY / `$` USD）显示、可逆 `>30d` 旧会话归档（`UpdateConversation`）以及可审查的 `/automation` 周报定时模板。

---

## 3. 架构透明度声明（诚实披露被动 CDP 增强层）

我们坚持对所有运行机制保持 100% 透明，明确区分**核心原生插件**与**可选输入框 HUD 增强层**：

| 运行层级 | 技术机制 | 是否使用 CDP | 是否改 `.lnk` / 碰凭据 | 离线/禁用行为 |
| :--- | :--- | :---: | :---: | :--- |
| **核心插件层**（MCP App「家庭配额控制」· Sidecar「配额简栏」· 6 事件 Hooks · 本机 LS Connect RPC） | 100% Windows 标准用户态，通过 `127.0.0.1` CSRF Connect HTTP+JSON 读取配额，DPAPI 封存本地密钥 | **否（100% 零 CDP）** | **否** | 全部核心功能（配额、硬锁、投票、群聊、台账、切号预检、健康体检、Webhook）100% 原生可用 |
| **可选输入框 HUD 增强层**（`sidecars/monitor/composer-hud-bridge.mjs`） | 仅严格附着经校验的 Antigravity Workbench 页面（`vscode-file://vscode-app/...`）本机回环 `DevToolsActivePort`；推送前强制前 3 位脱敏邮箱，并以每会话不可枚举闭包令牌校验回调 | **是（仅本机回环 Workbench）** | **否（拒绝 `localhost` / 标题通配、绝不改 `.lnk`、不挂 V8 断点、不碰 OAuth/Cookie）** | 侧栏与 Health Doctor 实时显示 `isAttached` 附着状态，提供显式关闭开关；未开启调试端口或关闭开关时自动静默降级，零功能损失 |

---

## 4. 核心架构与原生交互表面

```mermaid
flowchart TB
    subgraph WinUser["Windows 10/11 标准用户态 (零管理员权限 · 零 SYSTEM 服务 · 零 WFP 驱动)"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI 宿主"]
            LS["本机 Language Server · 127.0.0.1 Connect RPC (15ms 内读配额与 Prompt Credits)"]
            Logs["本地日志与只读库 · transcript.jsonl · swarm 元数据 · 无锁只读 SQLite 快照"]
            NativeUI["原生交互表面 · MCP App 三面控制舱 (家庭配额控制) · Sidecar (配额简栏)"]
            OptHUD["可选增强层 · 被动 loopback CDP 输入框行内 HUD (可显式关闭 · 实时 isAttached)"]
        end

        subgraph Plugin["agy-family-control 原生插件 (%USERPROFILE%/.gemini/config/plugins/agy-family-control)"]
            Hooks["6 事件 Lifecycle Hooks + rules/AGENTS.md (DPAPI-HMAC 印章 · hookSeq 活性 · Fail-Open exit 0)"]
            Core["核心引擎 (packages/core) · <2s 双探针换号隔离 · 6 档警醒 · EWMA 燃速 · 完整性清单自检 · E2EE 台账"]
            Sidecar["Monitor Sidecar · 心跳门控 · WinRT 非抢占 Toast · 加固 Win32 兜底弹窗 · 提醒铃铛"]
            Crypto["零知识网关 · DPAPI stdin 封存 · PBKDF2/HKDF · AES-256-GCM+AAD · ECDH · outbound-audit.jsonl"]
            MCP["本地 stdio MCP Server (fc) · family-control://quota/current · 预算预检与三面 App"]
        end

        LS <-->|"127.0.0.1 固定直连"| Core
        Logs -->|"安全换行边界 + 只读快照"| Core
        Hooks <-->|"PLUGIN_DATA 状态与心跳"| Core
        Core <--> Sidecar
        Core <--> MCP
        MCP <--> NativeUI
        Sidecar <--> NativeUI
        Sidecar -.->|"仅当本地调试端口存在且开关开启"| OptHUD
        Core --> Crypto
    end

    subgraph BypassGate["公私账号物理隔离边界"]
        Probe{"零遥测身份探针: 是否命中家庭盲化 ID ?"}
        Silent["非家庭私人账号 · 真物理断连静默直通 (0 采集 · 0 心跳 · 0 字节外发)"]
    end

    Crypto --> Probe
    Probe -->|"未命中"| Silent

    subgraph CFCloud["自托管 Cloudflare 零知识中枢 (Workers + DO + D1 · Free Tier <1%)"]
        SubUI["Web 控制台 (agy.example.com) · 双模鉴权 · RL_DASHBOARD · 严格 CSP · 本地 WebCrypto 解密"]
        SubAPI["设备 API (agy-api.example.com) · Ed25519 + 名册同步/违规上报 · Nonce 防重放 · 按设备限流"]
        DO["FamilyHubDO (SQLite DO) · ROSTER/VIOLATION 休眠 WS · 用量关联未装插件警醒 · 180s 租约 · 5m alarm"]
        D1[("Cloudflare D1 (0001..0006) 或 Node 22 SQLite · 零明文邮箱 · 零 IP · 零隐私取证与纪元轮换")]
        Notify["零 PII 异步推送 · 6 通道 Webhook (通用/Telegram/飞书/钉钉/企微/Discord · SSRF 校验)"]
    end

    Probe -->|"命中家庭号 · 经可选代理出网"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <-->|"5 分钟幂等合并刷盘"| D1
    DO --> Notify
```

---

## 5. Monorepo 目录结构

基于纯 TypeScript 与 Node.js `>= 22.5.0` 内置 `node:sqlite` / WebCrypto 构建，**零原生 C++ 编译依赖**：

| 路径 | 职责与产出 |
| :--- | :--- |
| `packages/core` | 核心运行时与密码学引擎：`<15ms` LS Connect 探针（含 `lsReachable` 精准判定）、`<2s` 实时换号监听器与防回溯 `local_bypass` 边界、Compaction 归属修复、`maskEmailPrefix3` 与 E2EE Profile v2、DPAPI-HMAC (`K_seal`) 状态印章与 `integrity-manifest.json` 自检、6 档统一 `QUOTA_TIER_SPEC`、EWMA 燃速 ETA、Prompt Credits 硬锁、E2EE 台账、ECDH 群密钥、代理分流与 Health Doctor。 |
| `packages/hooks` → `dist/hooks/` | 6 事件 Lifecycle Hooks 执行器（`hook-runner.mjs`、`sync-detached.mjs`，压缩无 SourceMap）：`<0.3ms` 本地状态 HMAC 验签、实时 `active-identity.json` 换号识别、单调 `hookSeq` 活性心跳、无权限账号（含管理员）0-Token 阻断与公平违规上报、`PreToolUse` `force_ask` 及 `PostToolUse` 180s 租约闭环。 |
| `packages/mcp-app` → `dist/mcp-app/` | 本地 stdio MCP Server（`server.mjs`，短键名 `fc`）与极简 5 栏零 CDN 三面控制舱（`app.html`，`aux_pane` 标题「家庭配额控制」）：内置实时「家庭成员与权限」视图（`ui_get_roster`）、极简无阻塞账号页、结合用量的未装插件警醒、公平违规动态、防篡改自检与折叠运维工具。 |
| `packages/cf-hub` | 自托管 Cloudflare 零知识中枢：强制 HTTPS/HSTS Worker、`FamilyHubDO`、D1 迁移（`0001`–`0006`，含零隐私取证、纪元前向保密、`minClientVersion` HTTP `426`、自动价目同步与 6 通道 Webhook）、成员详情下钻 API 与零 `innerHTML` 双主题 Web 控制台。 |
| `packages/server-node` | 自托管 Node 22 `node:sqlite` + Docker 服务端（`Dockerfile` / `docker-compose.yml`），无需 Cloudflare 账号即可在 NAS 或 VPS 自建中枢。 |
| `packages/cli` | 零依赖 Node 22 ESM 跨平台统一 CLI（`@agy-family-control/cli`：`status` / `doctor` / `join` / `deploy` / `open` / `host` / `install`）。 |
| `sidecars/monitor` | 跨平台轻量侧栏与提醒层：`sidecar.json`（标题「配额简栏」）、`main.mjs`（带重试的单次原子配置写入、纯请求头 Token 与回环 CSRF 防护、统一状态目录）、跨系统 `win32-toast.mjs`（`WinRT` / `osascript` / `notify-send`）、高 DPI 明暗自适应 `win32-vote-popup.mjs` 及加固版被动 CDP `composer-hud-bridge.mjs` / `composer-hud-client.js`（严格 Workbench 白名单、脱敏邮箱、闭包令牌、自适应空闲退避、亮色 WCAG AA 对比度与 `prefers-reduced-motion`）。 |
| `rules/` & `skills/` | `< 500 bytes` 原生插件规则 `rules/AGENTS.md`、双语技能 `skills/family-control/SKILL.md`（涵盖 0-Token `/fc` 指令与「绑定与安全」标签页）及可审查定时周报模板 `automation-weekly-report.template.json`。 |
| `scripts/` | `generate-integrity-manifest.mjs`、`sync-version.mjs`、`install-from-release.ps1`、`install.sh`（macOS/Linux）、`setup-cloudflare.ps1`（动态发现 `0001..latest` 迁移）、`backup-d1.ps1` & `verify-backup.mjs`、`check-oss-clean.mjs`（6 规则零 PII 门禁）与 `test-ops.test.mjs`。 |

---

## 6. 快速安装（Windows / macOS / Linux）与自托管部署

> **系统要求**：Windows 10/11、macOS 或 Linux；**Node.js `>= 22.5.0`**（推荐 Node 24 LTS：`winget install OpenJS.NodeJS.LTS` 或 `brew install node`）；Antigravity `2.38+`。

### 6.1 方式一：非技术家庭成员 · 零 Git / 免编译一键安装（推荐）

独立安装脚本（`install-from-release.ps1` 与 `install.sh`）已随 `agy-family-control-win-x64.zip`、`SHA256SUMS.txt` 与 SLSA 溯源证明一并发布到 **GitHub Releases**，无需克隆仓库或安装 `pnpm`。

**Windows（PowerShell — 下载、核验 SHA-256 后安装）：**

```powershell
$base = "https://github.com/Cunningham520/agy-family-control/releases/latest/download"
Invoke-WebRequest -Uri "$base/install-from-release.ps1" -OutFile .\install-from-release.ps1
Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile .\SHA256SUMS.txt

# 执行前核对安装脚本 SHA-256 与 SHA256SUMS.txt 一致：
(Get-FileHash -LiteralPath .\install-from-release.ps1 -Algorithm SHA256).Hash.ToLowerInvariant()
Select-String -Pattern "install-from-release\.ps1" -Path .\SHA256SUMS.txt

# 下载最新发行包、严格校验 SHA-256、通过 agy plugin validate --strict 并安装
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Force

# 可选：指定版本标签（如 v0.7.0）或同时暂存加入串指引：
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Version v0.7.0 -JoinPackage "agy-join://v1/..." -Force
```

**macOS & Linux（Bash — 下载、核验 SHA-256 后安装）：**

```bash
BASE="https://github.com/Cunningham520/agy-family-control/releases/latest/download"
curl -fsSLO "$BASE/install.sh" && curl -fsSLO "$BASE/SHA256SUMS.txt"

# 执行前核对脚本 SHA-256 与 SHA256SUMS.txt 一致：
grep "install.sh" SHA256SUMS.txt && (sha256sum install.sh 2>/dev/null || shasum -a 256 install.sh)

# 下载校验并安装（支持 --version v0.7.0 与 --join "agy-join://v1/..."）
bash ./install.sh --from-release --force
```

> 若已提前下载本地压缩包，也支持纯离线安装：
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -AssetZipPath .\agy-family-control-win-x64.zip -ChecksumsPath .\SHA256SUMS.txt -Force
> ```

### 6.2 统一跨平台 CLI & 0-Token `/fc` 聊天快捷指令

安装后可直接在 Antigravity 对话中输入 **0-Token `/fc` 指令**（`/fc`、`/fc status`、`/fc 7d`、`/fc open`、`/fc audit`、`/fc sync`、`/fc help`），或在终端运行零依赖统一 CLI：

```bash
# 查看实时配额模式、分池余量、防扣硬锁与 Sidecar 状态
node ./packages/cli/bin/agy-family-control.mjs status

# 一键健康体检与 integrity-manifest.json SHA-256 自检
node ./packages/cli/bin/agy-family-control.mjs doctor

# 校验并暂存家庭中枢加入串（家庭口令永不落盘或进入命令历史）
node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."

# 管理多家庭组中枢配置并直接打开 Web 控制台
node ./packages/cli/bin/agy-family-control.mjs host ls
node ./packages/cli/bin/agy-family-control.mjs open

# 查看或执行 Cloudflare Workers / Docker SQLite / Node 22 自托管部署
node ./packages/cli/bin/agy-family-control.mjs deploy --target cloudflare
node ./packages/cli/bin/agy-family-control.mjs deploy --target docker
```

如需在图形界面完成家庭组绑定，打开 Antigravity MCP App **「家庭配额控制」**（`Family Quota Control`）-> **`绑定与安全`**（`Sync & Safety`）标签页，粘贴 `agy-join://v1/...` 加入串与管理员单独发送的**家庭口令（Family Passkey）**即可。

### 6.3 方式二：开发者 · 源码构建与本机安装

```bash
# 需要 Node.js >= 22.5.0 与 pnpm >= 10
pnpm install
pnpm build
pnpm typecheck
pnpm version:check
pnpm test
pnpm check:oss
```

本地零提权安装或原位升级（自动排除 README 预览图，即便宿主锁定目录也能安全清理残留旧文件）：

```powershell
# Windows 本地安装/升级
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Force

# 常规卸载（保留统一状态目录与本机密钥）
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"

# 彻底卸载并粉碎统一状态目录、历史 antigravity* plugin_data、外发审计日志及 Win32 CredMan 槽位（仅限 agy-family-control:vault:*）
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1" -PurgeData -PurgeCredentials
```

```bash
# macOS / Linux 本地安装与卸载
bash ./scripts/install.sh --force
bash ./scripts/install.sh --uninstall --purge-data
```

### 6.4 云端与本地自托管部署（Cloudflare Workers / `workers.dev` / Docker / Node 22）

默认安装即可在**纯本地离线单机模式（零外网请求，且支持离线 Swarm 成本树）**下使用。如需 2–6 人家庭组零知识协同，支持三种自托管路径：

1. **Cloudflare Workers + D1 + FamilyHubDO（双子域隔离推荐，Free Tier `<1%`）**：
   ```powershell
   # 支持 (A) lightweight 双密钥 E2EE 与 (B) enterprise Cloudflare Access 双层零信任
   # 动态发现并应用全部迁移（0001..0006+），先部署 Worker 再在内存中注入 256-bit CSPRNG Secrets
   powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
   ```
2. **Cloudflare 零域名轻量方案（可选 `*.workers.dev`）**：
   - 没有独立域名也可直接复制 `packages/cf-hub/wrangler.workers-dev.jsonc.example` 为 git-ignored `packages/cf-hub/wrangler.jsonc`，以单域名 + 严格路径隔离（`/api/v1/agent/*` vs `/`）零成本运行。
3. **Docker / Node 22 SQLite 私有化自托管（无需 Cloudflare 账号）**：
   ```bash
   # 基于 packages/server-node 内置 node:sqlite WAL 持久化运行
   docker compose up -d --build
   ```

日常 D1 备份与内存 SQLite 完整性校验（动态覆盖 `0001`–`0006`+ 全部数据表）：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup-d1.ps1
```

---

## 7. 核心文档索引

| 文档 | 内容说明 |
| :--- | :--- |
| [README.md](./README.md) | Default English GitHub documentation & quickstart guide（默认英文说明文档） |
| [CHANGELOG.md](./CHANGELOG.md) | 完整版本演进日志（`v0.7.0` / `v0.5.1` / `v0.5.0` / `v0.4.0` / `v0.3.0` / `v0.2.0` / `v0.1.0`） |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | 开发者贡献指南、质量门禁（`pnpm version:check` / `pnpm check:oss`）与合规红线 |
| [PRIVACY.md](./PRIVACY.md) | 12 类禁传黑名单、三态归属与历史隔离、脱敏本地档案、零隐私服务端取证与 `0001`–`0006` 一键自擦除 |
| [SECURITY.md](./SECURITY.md) | 漏洞私密披露、6 层防篡改与 L2 本地印章诚实边界、鉴权密钥信封、WS CSWSH 与 CDP 加固、纪元前向保密与 SLSA 溯源验签 |
| [docs/01-整体可行性与风险合规审核报告.md](./docs/01-整体可行性与风险合规审核报告.md) | 纯用户态插件论证、Win32 CredMan 边界分析、Cloudflare Free Tier 精算与 ToS 合规红绿灯 |
| [docs/02-需求机制优化与Antigravity原生增强方案.md](./docs/02-需求机制优化与Antigravity原生增强方案.md) | 产品需求基线与 Antigravity 原生增强规格 |
| [docs/03-功能构建蓝图与技术架构规格书.md](./docs/03-功能构建蓝图与技术架构规格书.md) | 工程蓝图、Hooks ProtoJSON 契约、双轨扫描状态机、密码学原语与 Cloudflare 架构 |
| [audit/](./audit/) | 独立架构、原生机制、隐私开源合规与构建验收审计报告（`01`–`06`） |

---

## 8. 合规红线与免责声明

> **绝对不碰的合规红线（代码级零触碰）**
> 1. **永不提取、导出、跨机分发或云端托管** Google OAuth Token、Refresh Token 或浏览器 Cookie。
> 2. **绝不搭建** OpenAI/Anthropic 反代网关、商业拼车号池或无人值守多号自动轮换调度。
> 3. **绝不直接改写** Antigravity 内部 SQLite 会话数据库（防止破坏签名链触发 `Invalid thought signature`）。
> 4. **绝不实现 `auto wakeup`**（禁止在 5h 重置后定时发空消息抢跑计时器）。
> 5. **绝不远程强杀**其他家庭成员正在运行的会话，**绝不擅自自动降档**用户选择的模型。

- **非官方关联**：`agy-family-control` 为社区独立开源项目（MIT 协议），与 Google LLC 或 Cloudflare, Inc. 无隶属、赞助或背书关系。
- **使用范围**：适用于 Google 官方允许的家庭组（最多 6 名真实家庭成员，每人使用独立家庭邮箱；**不支持多人违规共用同一个 Google 邮箱**）或全员知情同意的开发团队；受管/直通状态在界面中显著透明展示，严禁用于隐蔽监控。
- **估算说明**：面板中的等效费用、缓存节省金额、燃速 ETA 与离线重置估算仅供参考，不代表 Google 官方计费账单。
