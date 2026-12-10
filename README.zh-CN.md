<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Slate Instrument Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>面向 Windows 平台的 Antigravity 零知识家庭组配额控制、公平防篡改护栏与实时透明协同套件</strong></p>
  <p><em>v0.5.1 · Windows 原生插件 · 无阻塞实时切号隔离 · 预录入家庭名册（前 3 位脱敏邮箱/权限/标签）· 管理员无权限公平告警 · 6 层防篡改完整性保护</em></p>

  <p>
    <a href="./README.md"><img src="https://img.shields.io/badge/Docs-English%20README-2563EB?style=flat-square" alt="English README" /></a>
    <a href="./CHANGELOG.md"><img src="https://img.shields.io/badge/Version-v0.5.1-10B981?style=flat-square" alt="Version v0.5.1" /></a>
    <a href="#6-windows-快速安装与-cloudflare-自托管"><img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D4?style=flat-square" alt="Platform Windows x64" /></a>
    <a href="#4-核心架构与原生交互表面"><img src="https://img.shields.io/badge/Antigravity-Native%20Plugin%20%2B%20MCP%20App-0EA5E9?style=flat-square" alt="Antigravity Plugin" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#63-云端自托管部署cloudflare-workers--d1--do"><img src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1%20%2F%20DO%20(%3C1%25%20Free)-F38020?style=flat-square" alt="Cloudflare Workers + D1/DO" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p><a href="./README.md">English</a> · <strong>简体中文</strong> · <a href="./CHANGELOG.md">更新日志</a> · <a href="./PRIVACY.md">零知识隐私白皮书</a> · <a href="./SECURITY.md">安全策略</a></p>
</div>

**v0.5.1 安全更新** · 网页登录密钥轮换保留原有名册、台账与已绑定设备。私有群按成员分发房间密钥，更新成员后按版本读取历史消息。已有私群可在成员面板点击「更新房间密钥」。切换聊天设备时需重新分发密钥。

---

## 为什么需要 `agy-family-control`？

Google One AI Pro / Ultra 家庭组在 Antigravity 中共享**同一套 5 小时滚动池 + 7 天周限额池**，官方目前缺乏细粒度的家庭治理工具，实际共享中高频出现五大痛点：

1. **黑盒合池，一人跑爆全组停摆**：没有官方单人子预算与实时占比，新入组或错峰工作的成员随时撞上 5h 耗尽或突跳 3–6 天周锁。
2. **`/swarm` 与缓存失效断崖烧额**：多代理并发扇出、无人值守 `/goal` 或定时任务在几分钟内抽干共享池，且难以事前预判剩余续航（Runway ETA）。
3. **付费 AI Credits（Overages）静默扣费风险**：基础免费池见底时，如果账号开启了超额扣点，长循环可能在不知情下高倍率烧毁管理员的付费 Prompt Credits。
4. **“合租不合房”的隐私与人情难题**：既不想把自己的邮箱、代码路径、提示词或个人号作息暴露给服务器或其他人，又不好意思在群里天天点名催促额度与续费。
5. **Google Play 12 个月跨家庭组冷却期踩坑**：家庭成员移除前若未核对入组日期，可能直接触发官方 12 个月冷却限制导致一年内无法加入其他家庭组；月/年续费分摊也全靠手工记账。

> **定位声明**：`agy-family-control` 是一款专为 **Windows 10/11 (x64)** 打造的 **Antigravity 原生插件**（默认离线单机可用，可选自托管 Cloudflare Workers + D1/DO 免费层零知识同步）。仅统计 Antigravity 官方模型配额与付费 Prompt Credits（**不含 Flow 积分**），且**永久移除自动降档模型逻辑**（绝不在未经同意时篡改你选择的模型）。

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

## 2. v0.5.0 核心新特性与全栈能力全景

### 2.0 v0.5.0 六大关键升级（实机体验与安全公平重构）
- **零阻塞自由切号 + `<2s` 实时防串账隔离**：完全遵循 Antigravity 原生支持「对话进行中自由切号」机制，彻底移除运行中对话阻塞、`120s` 冷却、`presence/*.lock` 24 小时假锁误判与 LS 离线误判。通过 `app_storage.json` `fs.watch` + 本机回环 `GetUserStatus` 双探针（`<5ms`，0 外网流量）实时监测换号，切入非家庭号 `<100ms` 先结清旧家庭号已完成步骤、立即写入 `local_bypass` 防回溯时间轴边界并断开家庭 WS，同时修复后台 Compaction 压缩增量跨账号错账 Bug。
- **管理员预录入家庭名册（前 3 位脱敏邮箱 + 多服务权限 + 自定义标签，网页与插件全员实时可见）**：管理员可在成员装插件前提前录入家庭邮箱、昵称、结构化共享服务权限（`Antigravity AI`、`Google One 云盘`、`YouTube Premium`、`Gemini Pro / Ultra`、`Play 家庭媒体库` 逐项「✅ 有 / ⛔ 无」）与最多 8 个自定义标签；本地按 `maskEmailPrefix3` 脱敏（`ale***@example.com`，短本地名防完整泄露）并以家庭共享密钥 E2EE 加密写入 `e2ee_profile_blob` v2（**Cloudflare D1 仍保持 0 明文邮箱、0 明文脱敏邮箱**），通过 `GET /api/v1/agent/roster` 与 `ROSTER_UPDATED` WS 实时回传至网页端与插件「家庭成员」视图（实时显示 `🟢 在线` / `🟡 空闲` / `⚪ 离线` / `🔴 未装插件` 与完整性灯）。
- **结合使用量分析的「有权限未装插件」精准警醒**：`FamilyHubDO` 联合「官方池真实跌幅 × 已装插件成员上报总和 × Antigravity 权限 × 插件实时在线与完整性状态」输出结构化对账结论——池子无未归因消耗时温和标注「待装插件」；发生真实未归因掉额时量化展示 `官方已用 X% / 上报 Y% / 未归因 Z%` 并精准列出**有权限但未安装插件的脱敏成员**及离线/异常排查清单。
- **绝对公平原则（管理员无权限解耦 & 公开违规台账 `0004`）**：彻底解耦 `role = 'admin'` 与 `access_policy`，管理员可将**自己**设为「无 Antigravity 权限（`restricted`）」（`0%` 保底配额、不占提额投票分母）而完整保留 Web 后台管理权与登录态；若无权限管理员在 Antigravity 中违规使用，与普通成员 100% 一视同仁执行 0-Token 原位阻断并写入不可静默隐藏的公开台账 `policy_violation_alerts`，全组双端实时公示。
- **全插件极简按键重构**：删除账号页全部切号安全预检长卡片、阻塞提示与 Tier 1/2/3 说明及「申请解锁 Tier 3」按钮，同步精简 Sidecar 悬浮切号器；收敛为清晰 5 栏（`配额` · `家庭成员` · `账号` · `群聊投票` · `绑定与安全`），按钮统一「动词+对象」命名，低频运维收入折叠区，并移除普通成员可单方面停报的「暂停上报」按钮。
- **6 层零性能损耗防篡改反作弊防线（`<0.3ms` Hook 增量）**：① `pnpm build` 生成 `integrity-manifest.json`（核心文件 SHA-256 + `clientBuildHash`，压缩去 SourceMap）；② Win32 DPAPI 派生 $K_{\text{seal}}$ 对 `quota-state.json` / `config.json` 关键安全字段签发 HMAC-SHA256 印章，Hook `<0.3ms` 验签；③ 家庭名册 `knownFamilyAccountBlindIds` 优先级严格高于 `personalAccountBlindIds` 防伪装；④ 服务端 `attestNonce` 挑战 + 单调签名 `hookSeq` 活性证明；⑤ 多同伴诚实观测交叉对账兜底；⑥ 管理员可在 Web 端登记自编译 `expectedClientHashes` 白名单，精准区分旧版本与被篡改文件并全组标红公示。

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

### 2.4 零 PII 外部异步通知（Generic Webhook + Telegram Bot）& 非抢占桌面提醒
- **仅支持通用 Webhook (`generic`) 与 Telegram Bot (`telegram`)**：由自托管 Cloudflare Worker/DO 异步发送，强制 HTTPS + 拦截内网/回环/元数据地址 SSRF 防护 + 冷却去重抑制风暴。
- **严格零 PII 载荷**：仅发送事件枚举、脱敏剩余百分比、重置时间戳、匿名计数与 Dashboard 根链接——**绝不包含邮箱、明文昵称、Prompt、代码、路径、IP 或聊天原文**。
- **覆盖高频离线场景**：新提额投票发起、表决结果、共享池触及阈值、连续对账/燃速异常、**配额窗口重置“回血可用”提醒**，以及续费 `T-7/T-3/T-1` 提醒。
- **本机非抢占通知**：优先使用不抢输入焦点的 **Windows WinRT Toast**，搭配安全加固的 Win32 兜底弹窗（默认焦点落在「稍后处理」`CancelButton`、支持高 DPI、外部已决自动关闭），支持免打扰时段（DND）、「专注 1h 静音」与**重置/租约释放提醒铃铛**。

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
| **可选输入框 HUD 增强层**（`sidecars/monitor/composer-hud-bridge.mjs`） | 仅在宿主已开启本机回环 `DevToolsActivePort` 时**被动附着**，用于在输入框底栏渲染行内读数与左下角切号浮层 | **是（仅本机回环被动附着）** | **否（绝不改 `.lnk`、不挂 V8 断点、不碰 OAuth/Cookie）** | 侧栏与 Health Doctor 实时显示 `isAttached` 附着状态，提供显式关闭开关；未开启调试端口或关闭开关时自动静默降级，零功能损失 |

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
        D1[("Cloudflare D1 (0001..0005) · 零明文邮箱 · 零 IP · 公开公平违规台账 · 密钥连续性 · E2EE 名册与群聊")]
        Notify["零 PII 异步推送 · Generic Webhook & Telegram Bot (HTTPS SSRF 校验 · 冷却去重)"]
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
| `packages/cf-hub` | 自托管 Cloudflare 零知识中枢：双子域物理隔离 Worker、`FamilyHubDO`、D1 迁移（`0001`–`0005`，含 `policy_violation_alerts`、设备完整性状态列与密钥轮换连续性）、`GET /api/v1/agent/roster` & `POST /api/v1/agent/violation`、管理员无权限解耦、构建哈希白名单管理、零 PII Generic/Telegram Webhook 与双主题响应式 Web 控制台。 |
| `sidecars/monitor` | Windows 桌面轻量侧栏与提醒层：`sidecar.json`（标题「配额简栏」）、`main.mjs`（实时 `app_storage.json` 换号探针、30s 心跳、提醒铃铛、DND）、`win32-toast.mjs`、`win32-vote-popup.mjs` 及精简版可选被动 CDP `composer-hud-bridge.mjs` / `composer-hud-client.js`（已移除切号阻塞弹窗）。 |
| `rules/` & `skills/` | `< 500 bytes` 原生插件规则 `rules/AGENTS.md`、双语技能 `skills/family-control/SKILL.md` 与可审查定时周报模板 `automation-weekly-report.template.json`。 |
| `scripts/` | `generate-integrity-manifest.mjs`（构建期 `integrity-manifest.json` 与 `clientBuildHash` 生成器）、`install-from-release.ps1`、`setup-cloudflare.ps1`、`backup-d1.ps1` & `verify-backup.mjs`、`check-oss-clean.mjs`（6 规则零 PII 门禁）与 `test-ops.test.mjs`。 |

---

## 6. Windows 快速安装与 Cloudflare 自托管

> **系统要求**：Windows 10 (21H2+) 或 Windows 11 (x64)，Node.js `>= 22.5.0`（推荐 Node 24 LTS，可通过 `winget install OpenJS.NodeJS.LTS` 安装），Antigravity `2.38+`。

### 6.1 方式一：非技术家庭成员 · 零编译一键安装（推荐）

无需安装 Git 或 `pnpm`！直接从 GitHub Releases 下载预构建插件包，自动执行严格 **SHA-256 完整性校验**、官方 `agy.exe plugin validate --strict` 检查及 best-effort MCP 热重载：

```powershell
# 从最新 GitHub Release 自动下载、校验 SHA-256 并安装到 Windows 插件目录
powershell -ExecutionPolicy Bypass -File .\scripts\install-from-release.ps1 -Force

# 或指定特定版本标签（例如 v0.5.1）
powershell -ExecutionPolicy Bypass -File .\scripts\install-from-release.ps1 -Version v0.5.1 -Force
```

> 若从浏览器直接下载了 `agy-family-control-win-x64.zip` 与 `SHA256SUMS.txt`，也可离线安装：
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\scripts\install-from-release.ps1 -AssetZipPath .\agy-family-control-win-x64.zip -ChecksumsPath .\SHA256SUMS.txt -Force
> ```

### 6.2 方式二：开发者 · 源码构建与本机安装

```powershell
# 需要 pnpm >= 10
pnpm install
pnpm build
pnpm typecheck
pnpm test
node ./scripts/check-oss-clean.mjs

# 零提权安装或原位升级（自动排除 README 预览图，附带 uninstall.ps1 并尝试热重载 MCP）
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Force
```

卸载插件（默认保留 `${PLUGIN_DATA}` 配置与本地外发审计日志）：

```powershell
# 常规卸载（保留用户数据与本机密钥）
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"

# 彻底卸载并粉碎本地数据及 Win32 CredMan 槽位（仅限 agy-family-control:vault:*，绝不触碰 Antigravity 主账号凭据）
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1" -PurgeData -PurgeCredentials
```

### 6.3 云端自托管部署（Cloudflare Workers + D1 + DO）

默认安装即可在**纯本地离线单机模式（零外网请求）**下使用。如需 2–6 人家庭组零知识协同，只需运行交互式向导：

```powershell
# 支持两种安全模式：
#   (A) lightweight — 家庭推荐：双密钥 E2EE + 高熵 DASHBOARD_ADMIN_TOKEN（Cloudflare Access 可选）
#   (B) enterprise  — 企业双层零信任：强制 Cloudflare Access OIDC/OTP (REQUIRE_CLOUDFLARE_ACCESS_EDGE=true)
powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
```

向导会自动完成 `wrangler whoami` 预检、D1 建库、生成 `.gitignore` 保护的 `packages/cf-hub/wrangler.jsonc`（含 `RL_DASHBOARD` 限流绑定）、执行 `0001`–`0005` 全部增量迁移、先部署 Worker 再在内存中生成并注入 256-bit CSPRNG Secrets（零临时文件落盘）。

日常 D1 备份与内存 SQLite 完整性校验：

```powershell
# 导出远端 D1 备份至 .local-ops/backups/，生成 .sha256 并自动执行 PRAGMA integrity_check / foreign_key_check
powershell -ExecutionPolicy Bypass -File .\scripts\backup-d1.ps1
```

---

## 7. 核心文档索引

| 文档 | 内容说明 |
| :--- | :--- |
| [README.md](./README.md) | Default English GitHub documentation & quickstart guide（默认英文说明文档） |
| [CHANGELOG.md](./CHANGELOG.md) | 完整版本演进日志（`v0.5.1` / `v0.5.0` / `v0.4.0` / `v0.3.0` / `v0.2.0` / `v0.1.0`） |
| [PRIVACY.md](./PRIVACY.md) | 12 类禁传黑名单、零维护者遥测保证、私人号真物理断连、外发审计日志与一键密码学自擦除 |
| [SECURITY.md](./SECURITY.md) | 漏洞私密披露通道、威胁模型（6 层防篡改完整性保护/设备席位绑定/PIN 锁定/ECDH 群密钥/SSRF 防护/诚实 CDP 披露）与 SLSA 溯源验签 |
| [docs/01-整体可行性与风险合规审核报告.md](./docs/01-整体可行性与风险合规审核报告.md) | 纯用户态插件论证、Win32 CredMan 边界分析、Cloudflare Free Tier 精算与 ToS 合规红绿灯 |
| [docs/02-需求机制优化与Antigravity原生增强方案.md](./docs/02-需求机制优化与Antigravity原生增强方案.md) | 产品需求基线与 Antigravity 原生增强规格（PRD v2.2，涵盖 v0.5.0 目标演进规格） |
| [docs/03-功能构建蓝图与技术架构规格书.md](./docs/03-功能构建蓝图与技术架构规格书.md) | 工程蓝图、Hooks ProtoJSON 契约、双轨扫描状态机、密码学原语、§5.6 v0.5.0 防篡改/名册/公平契约与 Cloudflare 架构 |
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
