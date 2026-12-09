# `agy-family-control`

> **面向 Windows 平台的开源原生 Antigravity 家庭与小团队配额协同、零知识加密记账、预算熔断护栏与合规账号管理插件**  
> *Windows-Only · Zero-CDP `<15ms` Native Probe · 0-Token Lifecycle Hook Guardrails · Zero-Knowledge E2EE · `<1%` Cloudflare Free Tier*

[![Platform: Windows 10/11](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D4)](#)
[![Architecture: Antigravity Native Plugin](https://img.shields.io/badge/Antigravity-Plugin%20v1%20%2B%20MCP%20App-10B981)](#)
[![Privacy: Zero-Knowledge E2EE](https://img.shields.io/badge/Privacy-Zero--Knowledge%20AES--256--GCM-6366F1)](#)
[![Backend: Cloudflare Free Tier](https://img.shields.io/badge/Cloudflare-Free%20Tier%20%3C1%25-F38020)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue)](#)

---

## 1. 项目定位与解决的核心痛点

当一个 **Google 家庭组（最多 6 人）** 或 **互信开发小团队** 共享或协同管理 Antigravity 订阅配额（`gemini-5h`、`gemini-weekly`、`3p-5h`、`3p-weekly` 等多窗口配额桶与付费 AI Credits）时，往往面临四大核心矛盾：

1. **盲用撞车与瞬间打穿**：一人启动 `/swarm`（多代理并发）或 `/goal`（长循环任务），15 分钟内烧穿整池 5 小时配额，导致其他成员工作中断甚至误触发 `429 RESOURCE_EXHAUSTED`。
2. **公私账号混记与隐私顾虑**：成员在同一台 Windows 电脑上切换自己的非家庭个人号、公司号或学校号写代码时，传统“按设备死绑”的监控器不仅串账，还会暴露私人作息、项目路径或邮箱。
3. **付费 AI Credits 暗中扣费**：当 5h / 7d 免费配额跌至 `0%` 后，若账号存有 `Prompt Credits` / `Flow Credits`，长循环代理会在后台不知不觉消耗真金白银的付费积分。
4. **切号串号与侵入式黑科技隐患**：篡改桌面 `.lnk` 快捷方式挂载 CDP 远程调试器、运行 `NT AUTHORITY\SYSTEM` 服务读取用户态 SQLite WAL 数据库、用 WFP 防火墙强行断网，或在同一 Windows 系统用户下热覆盖凭据 / 双开 `--user-data-dir`，极易引发 **IDE 锁库崩溃、杀毒软件报毒** 乃至 **Chimera Credential（嵌合体凭据）风控锁号**。

**`agy-family-control`** 是基于对既有 `agy-family-monitor`（1.0 现网代码库与 2.0 需求草案）以及 `agy-powertools`（v2.20.0）全量交叉审计后重构设计的**新一代 100% 用户态 Antigravity 原生插件**：

- **零外部重客户端、零驱动、零 CDP 破壳**：完全依托 Antigravity 官方 `plugin.json`、`hooks.json`、本机 Language Server Connect RPC 与 `@modelcontextprotocol/ext-apps` 原生内嵌三面一体 UI。
- **开箱即用纯本地模式 + 可选自托管 Cloudflare 协同中心**：未绑定云端服务器前默认运行于 **100% 物理离线的单机配额领航模式（Air-Gapped Local Mode）**；绑定自建 Cloudflare 实例后，支持端到端加密（E2EE）的多成员「6 选 N 保底 + 弹性共享池」与防撞车租约协同。

---

## 2. 生态演进与核心代际定位对比

下表清晰界定了 `agy-family-control` 与前代监控方案（`agy-family-monitor` 1.0 / 2.0 草案）及通用增强工具集（`agy-powertools`）的技术边界与架构取舍：

| 对比维度 | `agy-family-monitor` 1.0 (v0.4.0) | `agy-family-monitor` 2.0 (草案 FRD) | `agy-powertools` (v2.20.0) | **`agy-family-control` (本项目 v2.1 架构)** |
| :--- | :--- | :--- | :--- | :--- |
| **目标平台** | 伪跨平台桩（实为 Windows EXE） | Windows 双进程客户端 | 跨平台混合重型插件 | **100% 专注 Windows 10/11 原生体验** |
| **宿主形态与权限** | 外部独立 `AgyFamilyMonitor.exe`（任务计划自启） | ❌ `SYSTEM` 系统服务 + 用户托盘 + Fail-Closed 锁机 | 插件壳 + Sidecar + **篡改 `.lnk` 开启 CDP 调试端口** | ✅ **100% 标准用户态 Antigravity 原生插件**（零提权、零服务、零 `.lnk` 篡改） |
| **官方配额与积分探测** | 强依赖外部 `agy.exe` CLI（常报 `not_installed`），死锁 4 桶 | 沿用 CLI 轮询，缺乏 AI Credits 感知 | ❌ CDP 挂载 V8 `Debugger` 断点破壳窃取 Closure 闭包 | ✅ **零 CDP 直连本机 LS Connect RPC（`<15ms`）** 拿动态多桶余量与 **AI Credits**，`agy usage --json` 离线兜底 |
| **Token 账单与群智归因** | 冷启动全盘重扫 JSONL；无 `/swarm` 树归因 | 盲目 `byte_offset`（丢模型继承、吞流式半截行） | 直扫 SQLite Protobuf（保留项目名/路径，单机大文件同步） | ✅ **带模型继承快照的安全 `\n` 边界增量 JSONL 主轨 + `%TEMP%`/`immutable=1` 无锁只读 SQLite 校准轨 + `/swarm` 全树归因** |
| **预算护栏与拦截机制** | 纯事后 Toast 观察（系统通知关闭时游标死循环） | ❌ **WFP 内核防火墙粗暴掐断 `language_server` 网络** | 无家庭共享池子预算熔断 | ✅ **`PreInvocation` Hook 0-Token 原位温和熔断** + `user_markdown` 零上下文软预警 + `PreToolUse` `overwrite` 自动降档 |
| **账号识别与私人号保护** | 设备死绑单一成员（公私账号严重串账） | 上报 `non_family_bypass` 心跳（暴露私人作息） | 明文邮箱落盘同步 | ✅ **账号时间轴精准分账 + 私人非家庭号真物理断连静默直通（零 `non_family_bypass` 遥测！）** |
| **Windows 多账号切换** | 无切号能力 | ❌ 私自备份并覆写 `gemini:antigravity` 内部缓存 | 进程强杀 + 凭据热/冷替换（有 Chimera 串号风险） | ✅ **三级合规切号模型**：默认 Tier 1 零凭据触碰 + 空闲/家庭租约预检 + 原生登出向导；Tier 2 独立 OS 账户并发双开；Tier 3 纯本地冷切默认关闭 |
| **隐私安全与加密等级** | ❌ D1 明文存全员邮箱，无盐 IP SHA-256，硬编码私有域名 | ❌ 服务端持盐 + 全组下发 6 人哈希名册（组内秒破） | `privacyMode` 仍暴露明文邮箱 | ✅ **4 层零知识 E2EE 架构**（本机 DPAPI `Family Passkey` 派生 $K_{\text{blind}}$ 与 `AES-256-GCM` $K_{\text{e2ee}}$，D1 零明文邮箱/IP，本地 `outbound-audit.jsonl` 可自查） |
| **Cloudflare 免费额度消耗** | 每次刷新全表扫 D1 `usage_events`（读放大严重） | 高频轮询 + 常驻非休眠 DO（6 人日读 D1 达 492 万行濒临熔断） | WebDAV / 网盘全量 JSON 导出 | ✅ **`Stop` 事件驱动无状态 HTTP 脉冲基线 + 按需休眠态 WebSocket (`FamilyHubDO`) + 5m `alarm()` D1 日预聚合表（6 人仅占免费额度 `0.065%~0.66%`！）** |
| **与 `agy-powertools` 关系** | 独立外部进程，无联动 | WFP 断网会直接打崩 `powertools` | 本体 | ✅ **100% 零冲突和平伴生共存**（独立 `${PLUGIN_DATA}`、标准链式 Hook、无锁只读快照） |

---

## 3. 全局技术架构拓扑图

```mermaid
flowchart TB
    subgraph WinUser["Windows 10/11 当前登录标准用户态 (LeastPrivilege · 零 SYSTEM 服务 · 零 WFP 驱动)"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI 宿主"]
            LS["本机 Language Server (Go) · Connect HTTP+JSON (15ms 内) · RetrieveUserQuotaSummary / GetUserStatus / ConversationService"]
            Logs["会话日志与状态层 · brain/{id}/.../transcript.jsonl · swarm/members.json + 只读无锁 SQLite 快照"]
            UIHost["原生三面一体 UI 容器 · 左侧 Global 全屏舱 / 右侧 Aux Pane / 对话内联卡片 (+ 可选 Sidecar 动态电量标签页)"]
        end

        subgraph Plugin["agy-family-control 原生插件 (%USERPROFILE%\\.gemini\\config\\plugins\\agy-family-control)"]
            Hooks["Lifecycle Hooks (hooks.json · Fail-Open exit 0 · 20ms 内热路径) · SessionStart / PreInvocation / PreToolUse / Stop"]
            Core["核心引擎 (packages/core) · 双轨增量扫描器 · 三层模型继承 · 微美元+旗舰兜底计价 · 7d 匀速领航 · AI Credits 硬锁 · Tier 1-3 切号预检"]
            Crypto["4 层零知识隐私网关 & 本地透明审计 · Win32 CredMan/DPAPI -> HKDF (K_blind + K_e2ee AES-256-GCM+AAD) · 12 类禁传白名单 -> outbound-audit.jsonl"]
            MCP["本地 stdio MCP Server (fc) & MCP App Bundle · ui://family-control/app.html · visibility:app 零 Token 工具 + updateModelContext 省流胶囊"]
        end

        LS <-->|"127.0.0.1 CSRF 直连"| Core
        Logs -->|"安全换行边界 + 快照只读"| Core
        Hooks <-->|"读写 PLUGIN_DATA 缓存"| Core
        Core <--> MCP
        MCP <--> UIHost
        Core --> Crypto
    end

    subgraph BypassGate["公私物理边界"]
        Check{"命中受管家庭账号 account_blind_id ?"}
        Silent["非家庭私人账号 (Bypass) · 物理断开云连接 · 0 采集 · 0 心跳 · 与关机完全不可区分"]
    end

    Crypto --> Check
    Check -->|"未命中"| Silent

    subgraph CFCloud["自托管 Cloudflare 零知识协同后端 (100% Free Tier · 域名中立模板 example.com)"]
        SubUI["Web 仪表盘子域 (agy.example.com) · Cloudflare Access 边缘零信任登录 · __Host- Cookie + 零外部源锁死级 CSP"]
        SubAPI["设备同步 API 子域 (agy-api.example.com) · Host 路由强隔离 + 原生 Rate Limiting · Ed25519 验签 + Timestamp/Nonce 防重放"]
        DO["FamilyHubDO (SQLite Durable Object) · 基线 HTTP /api/v1/sync/pulse + 按需 WebSocket Hibernation · 180s 自愈防撞车锁 + 5m alarm 合并刷盘"]
        D1[("Cloudflare D1 数据库 · 零明文邮箱 · 零公网 IP · usage_rollups_daily 日预聚合卷表 · AES-256-GCM 密文载荷存储")]
    end

    Check -->|"命中已授权家庭号 · 基线 HTTP Pulse / 按需休眠 WS"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <-->|"5 分钟合并 UPSERT / 预聚合读取"| D1
```

---

## 4. 六大核心技术亮点

### 4.1 零 CDP 直连 `<15ms` 官方配额与付费 AI Credits 护栏
彻底摒弃篡改桌面快捷方式与 V8 调试器闭包破壳。直接通过 `ANTIGRAVITY_LS_ADDRESS` 或 `%USERPROFILE%\.gemini\antigravity\daemon\hub_<pid>.json` 调用本机 Language Server 标准 Connect 接口（`RetrieveUserQuotaSummary` 与 `GetUserStatus`），**15 毫秒内**无损读取动态多桶剩余比例、`resetTime`、订阅档位及 **`availablePromptCredits` / `availableFlowCredits`** 实时积分；支持开启 **「严禁消耗付费积分（Zero-Credit-Burn）」硬锁**，在免费桶触底前自动拦截扣费调用。

### 4.2 原生 Lifecycle Hooks 驱动的「0-Token 温和熔断」与 `/swarm` 双层护航
遵循 Antigravity Hook **Fail-Open（`exit 0` + camelCase ProtoJSON）** 规范，全链路热路径仅读本地 `${PLUGIN_DATA}` 缓存（`<20ms`，绝不阻塞 IDE）：
- **80% / 95% 零上下文污染提醒**：利用 `PreInvocation` 的 `systemMessage.metadata.user_markdown`（`lsVersion >= 2.38`）在聊天框内联渲染精美配额进度条与 `>150k` 上下文省流建议，**消耗 0 模型上下文 Token**。
- **100% Turn 边界优雅熔断**：新提问起点（`invocationNum === 0`）触及配额上限时返回 `terminationBehavior: "terminate"` 实现 **0-Token 原位阻断**（正在执行中的工具修改允许安全收尾，绝不留半截破碎代码，绝不断网杀进程），原位提供「合规切个人号 / 一键申请临时加额 / 查看重置倒计时」三大即时出路。
- **`/goal` 与 `/swarm` 扇出管控**：通过 `PreToolUse`（`matcher: "swarm|invoke_subagent|run_workflow"`）拦截超额并发扩编，支持通过原生 `overwrite` 字段无感将辅助 Worker 自动降档至充裕模型池，并按 `rootConversationId` + `swarm/members.json` 生成**群智全树穿透账单**。

### 4.3 四层零知识 E2EE 隐私架构与私人账号「真物理静默」
- **口令本机封存，D1 零明文 PII**：家庭共享口令 `Family Passkey` 仅存于各成员本机 Windows Credential Manager / CurrentUser DPAPI（永不出境），经 `PBKDF2-HMAC-SHA256 + HKDF-SHA256` 派生盲化子密钥 $K_{\text{blind}}$ 与加密子密钥 $K_{\text{e2ee}}$。云端 D1 仅存匿名盲化 `account_blind_id`、粗粒度配额整数与 `AES-256-GCM`（绑定 AAD）密文载荷，**零原始邮箱、零半掩码邮箱、零公网 IP、零对话正文、零项目路径与 Git 信息**。
- **组内防横向枚举 + 私人号物理断连**：服务端绝不下发全组 6 人的哈希名册；成员切换到个人非家庭账号后，插件立即物理断开云端同步连接，**绝不上报 `non_family_bypass` 状态位**，使其在服务端视角与“电脑关机”100% 不可区分。
- **外发载荷 100% 本地可自查**：所有出境字节强制经单一出口记录至 `%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl`，可在 MCP App「隐私透明审计」页随时查验，并支持 `Ed25519` 签名一键远端抹除与密码学粉碎。

### 4.4 Windows 三级合规账号隔离与切换模型（根除 Chimera 串号）
针对 Windows 下 Antigravity 主账号凭据固定存储在当前 OS 用户级 Win32 Credential Manager `TargetName = "gemini:antigravity"`（导致不仅运行态热写会串号，**同一 Windows 用户下多开 `--user-data-dir` 同样争抢同一系统凭据槽位与 `~/.gemini/` 锁导致嵌合体凭据损坏**）的实测事实，确立三级合规模型：
- **Tier 1（默认开启 · 100% 官方安全）**：零凭据库读写 + 本机 `RUN_STATE_RUNNING === 0` 空闲检查 + 远端 `FamilyHubDO` 活跃租约防撞车检查 + 官方原生 Sign-Out / Sign-In 引导 + `canRecordQuota` 过渡期防串账守卫。
- **Tier 2（真并发双开正道）**：引导使用独立 Windows 本地系统账户（快速用户切换 / `runas`）或独立 WSL2 实例运行 CLI，实现操作系统内核与 Win32 CredMan 级 100% 物理隔离。
- **Tier 3（纯本地冷切实验开关 · 默认严格关闭）**：仅限本机 CurrentUser DPAPI 保护且通过 `tasklist === 0` 全进程排空 Fail-Closed 校验与 120s 冷却后执行，严禁任何 Token 离机或上云。

### 4.5 双挡位零轮询云同步（稳居 Cloudflare Free Tier `<1%`）
融合无状态事件驱动与按需休眠长连接优势：
- **日常基线挡（无状态 HTTP `POST /api/v1/sync/pulse`）**：仅由 `Stop`（`fullyIdle: true`）等生命周期事件异步触发，收发合一捎带增量聚合与策略快照，**平时零后台常驻守护进程、零空转轮询、零空闲 DO 墙钟计费**。
- **实时加速挡（按需休眠 WebSocket Hibernation）**：**仅当**用户主动打开家庭实时控制面板或持有 `/swarm` / `/goal` 180 秒高并发防撞车租约时，由 MCP Server 建立休眠态 WebSocket（上行 20:1 计费折算、边缘自动 Ping/Pong 0 计费），实现 `<100ms` 占用广播与临时提额秒级解封。
- **5 分钟 `alarm()` 合并刷盘与 D1 日预聚合卷表（`usage_rollups_daily`）**：6 人高频家庭组每日仅耗 Worker ~138 次、DO ~656 次、D1 读 ~3,260 行 / 写 ~660 行，占 Cloudflare 免费套餐配额的 **`0.065% ~ 0.66%`**（50 人团队亦仅占 `0.55% ~ 5.50%`）。

### 4.6 三面一体原生主题自适应 UI 与 `agy-powertools` 零冲突伴生
单个 `<10 MiB` 内聚 MCP App HTML Bundle 同时驱动**左侧栏全屏控制舱（`global`）**、**右侧常驻辅助栏（`aux_pane`）**与**对话流内联交互卡片**，原生同步 Antigravity 亮/暗主题 CSS 变量，内置一键 `app.updateModelContext` 省流上下文胶囊；严格隔离 `${PLUGIN_DATA}` 与无锁只读快照，与 `agy-powertools` 100% 和平共存。

---

## 5. 生产工程包拓扑与全量文档索引（v0.1.0 Monorepo & Audit Index）

本仓库已完成 **`v0.1.0` 全栈生产代码实现、独立打包隔离验收与零知识端到端验证**（纯 TypeScript / Node.js 22+ 内置 `node:sqlite` + `crypto.subtle` 零原生 C++ 编译依赖）：

| Monorepo 模块 / 目录 | 产物与工程职责 |
| :--- | :--- |
| **`packages/core`** | 核心运行时底座：`<15ms` LS Connect 直连探针、安全 `\n` 边界增量 JSONL + 无锁只读 SQLite 双轨扫描器、`BigInt` 微美元+旗舰兜底计价、7d 匀速领航、`Zero-Credit-Burn` 硬锁、Win32 DPAPI/CredMan 保险箱、6 类 AAD `AES-256-GCM` E2EE、`Ed25519` 签名、`outbound-audit.jsonl` 单一出口网关与 `FamilyControlRuntime`。 |
| **`packages/hooks` -> `dist/hooks/`** | 极速单文件 Lifecycle Hooks 执行器（`hook-runner.mjs` `<20ms` 热路径 / `<150ms` Fail-Open `exit 0` + `sync-detached.mjs` 自包含脱离同步进程），覆盖 `SessionStart`、`PreInvocation`、`PreToolUse`、`PostInvocation`、`Stop`。 |
| **`packages/mcp-app` -> `dist/mcp-app/`** | 本地 stdio MCP Server（`server.mjs`，短键名 `"fc"`）与零外部 CDN 单文件三面一体主题自适应前端（`app.html`，`<0.4 MiB`，同时驱动左侧 `global` 全屏舱、右侧 `aux_pane` 常驻栏与对话流内联卡片）。 |
| **`packages/cf-hub`** | 自托管 Cloudflare 零知识协同后端：物理 `Host` 路由隔离 Worker、`FamilyHubDO`（SQLite + WebSocket Hibernation + 180s 自愈租约 + `ingested_events` 跨刷盘幂等差值账本 + 5m `alarm()`）、D1 `0001_init.sql`（`usage_rollups_daily` 日预聚合卷表）及零内联严格 CSP 的浏览器本地 WebCrypto E2EE 解密管理面板。 |
| **`sidecars/monitor` & `skills/`** | 可选 Desktop 动态电量标签页轻量守护模块（`setTabTitle`）与 `/family-control` 自然语言配额查询、切号预检及 `/automation` 周报技能。 |

### 核心架构与规格设计文档（`./docs/`）

| 序号 | 文档路径 | 核心内容涵盖 |
| :---: | :--- | :--- |
| **01** | [docs/01-整体可行性与风险合规审核报告.md](./docs/01-整体可行性与风险合规审核报告.md) | 1.0 代码与 2.0 草案全机制逐项可行性裁决矩阵（✅/⚠️/❌）；**五大致命工程与安全风险根除论证**（Session 0 SQLite WAL 锁死、WFP 断网报毒与重连风暴、同用户 `--user-data-dir` CredMan 嵌合体串号、盲目 `byte_offset` 模型继承断裂、5 大历史 PII 漏洞）；纯用户态原生插件技术栈选型论证；Cloudflare 双域名实测裁定与 Free Tier 容量数学精算证明；Google/Antigravity ToS 合规红绿灯矩阵与开源法务防线。 |
| **02** | [docs/02-需求机制优化与Antigravity原生增强方案.md](./docs/02-需求机制优化与Antigravity原生增强方案.md) | **`agy-family-control` 优化版产品需求规格书（PRD v2.1 · Windows Only）**：账号时间轴分账、私人非家庭号**真物理断连静默直通**、动态多桶「6 选 N 保底 + 弹性池」、未知模型旗舰兜底预扣、Turn 边界 80%/95%/100% 三级温和护栏与三大即时恢复出路；完整定义 **9 大 Antigravity 原生杀手级增强特性**（零 CDP `<15ms` 直连、`/swarm` & `/goal` 双层预检与 `overwrite` 自动降档、群智全树穿透账单、三面一体 MCP App + 电量标签页、180s 自愈防撞车租约锁、7d 匀速领航 + AI Credits 防扣硬锁、`updateModelContext` 省流胶囊、`Stop` 零轮询同步、`/automation` 周报与无损瘦身 + `agy-powertools` 伴生共存）。 |
| **03** | [docs/03-功能构建蓝图与技术架构规格书.md](./docs/03-功能构建蓝图与技术架构规格书.md) | **可直接交付开发的工程架构规格书（Tech Spec v2.1）**：Monorepo 目录拓扑与通过 `agy plugin validate --strict` 实测校验的 `plugin.json`/`hooks.json`/`mcp_config.json` 标准清单（及 `auth.json` 边界甄别）；6 大 Lifecycle Hooks 精确 ProtoJSON 输入输出契约与 `<150ms` 超时预算；增量 JSONL + 无锁只读 SQLite 双轨扫描状态机；4 层零知识 E2EE 密码学规格（`Family Passkey` -> DPAPI -> PBKDF2/HKDF -> `AES-256-GCM`+6 类 AAD、`Ed25519` 注册验签与防重放、12 类禁传闭合 Schema、`outbound-audit.jsonl` 检视器与密码学抹除）；Cloudflare `FamilyHubDO`（含 `ingested_events` 跨刷盘幂等差值账本）+ D1 `usage_rollups_daily` 完整 DDL 与混合传输协议；负责人自有 Cloudflare 双子域零冲突生产部署拓扑指南（附录 A）；Windows M1–M4 里程碑路线图与自动化验收测试矩阵。 |

### 底层专项技术审计与独立验收证书（`./audit/`）

| 序号 | 审计底稿路径 | 专项审计领域 |
| :---: | :--- | :--- |
| **A-01** | [audit/01-existing-docs-and-monitor-audit.md](./audit/01-existing-docs-and-monitor-audit.md) | 既有需求文档谱系（`SPEC.md` / `需求文档.pdf` / `2.0 功能需求文档.docx`）与 `agy-family-monitor` v0.4.0 全量 Rust + Worker + Web 源码级脆弱点审计。 |
| **A-02** | [audit/02-antigravity-mechanisms-and-powertools-audit.md](./audit/02-antigravity-mechanisms-and-powertools-audit.md) | `agy-powertools` v2.20.0 全量源码拆解与 Windows 11 本机 Antigravity 原生扩展机制（LS Connect RPC、Hooks ProtoJSON、MCP App、SQLite/`transcript.jsonl`、Win32 CredMan 边界）实测审计。 |
| **A-03** | [audit/03-cloudflare-domain-privacy-and-oss-audit.md](./audit/03-cloudflare-domain-privacy-and-oss-audit.md) | Cloudflare 双域名线上占用核查、Free Tier 极限压力容量数学建模、4 层零知识 E2EE 隐私密码学设计及 GitHub 开源解耦与 ToS 合规审计。 |
| **A-04** | [audit/04-independent-verification-report.md](./audit/04-independent-verification-report.md) | 架构设计阶段独立技术、密码学、SQL 仿真、`agy plugin validate --strict` 与 Zero-PII 开源清洁度终审证书。 |
| **A-05** | [audit/05-full-build-e2e-verification-report.md](./audit/05-full-build-e2e-verification-report.md) | `v0.1.0` 全量生产代码构建、无 `node_modules` 独立安装隔离实测、Windows 11 本机 LS 零 CDP 探针及 `core <-> cf-hub` 端到端联调终审报告。 |

> **交叉核验说明**：在阅读专项底稿时请注意，底稿 `A-01` 初审曾设想用同用户 `--user-data-dir` 快捷方式隔离双账号，经底稿 `A-02` 在 Windows 11 实测证实 Win32 CredMan `gemini:antigravity` 为当前 OS 用户全局单槽位后，已在总控文档 **`docs/01`、`docs/02`、`docs/03`** 及 `v0.1.0` 生产代码中统一落地为 **Windows 三级合规切号模型（Tier 1–3）**；云端传输层亦已统一实现为 **「`Stop` 无状态 HTTP 脉冲基线 + 面板活跃/重型租约期按需休眠 WebSocket」** 双挡位混合架构。

---

## 6. Windows 快速构建、安装与自托管指南（开源域名中立设计）

> **环境前置要求**：Windows 10 (21H2+) / Windows 11 (x64)，Node.js `>= 22.5.0`（推荐 Node.js 24 LTS，内置 `node:sqlite` 无需安装任何 C++ Build Tools），`pnpm >= 10`。

### 6.1 源码构建、全量测试与开源清洁度校验
```powershell
# 1. 安装依赖、构建全部自包含产物、严格类型检查与运行全套测试
pnpm install && pnpm build && pnpm typecheck && pnpm test

# 2. 运行 GitHub 开源 6 规则零 PII / 零密钥 / agy plugin validate --strict 门禁
node ./scripts/check-oss-clean.mjs
```

### 6.2 模式 A：Windows 本机零提权安装与卸载（默认纯本地离线模式开箱即用）
```powershell
# 零管理员权限安装至 %USERPROFILE%\.gemini\config\plugins\agy-family-control（零 .lnk 篡改、零系统服务）
.\install.ps1

# 安全卸载（可选附加 -PurgeData 清理本地统计缓存，或 -PurgeCredentials 粉碎本机 Win32 CredMan 槽位）
.\uninstall.ps1
```
- 安装后在 Antigravity `Plugins Manager` 启用插件即可立即使用**纯本地离线单机模式（默认零外网连接）**：本机 `<15ms` 配额双环监控、付费 AI Credits 防扣硬锁、7 天匀速领航、`/swarm` 启动预检、上下文省流胶囊与 Tier-1 合规切号安全预检立即可用。

### 6.3 模式 B：家庭 / 小团队自托管 Cloudflare 零知识协同部署
`agy-family-control` 严格执行 **「公开源码与私有部署实例 100% 物理剥离」**：
```powershell
# 启动交互式 Cloudflare D1 / FamilyHubDO / 高熵 Secrets 初始化与部署向导（支持 -DryRun 预演）
.\scripts\setup-cloudflare.ps1
```
- 向导将 `packages/cf-hub/wrangler.jsonc.example` 复制为本机 `.gitignore` 忽略的私有 `wrangler.jsonc`，引导您将示例域名 `agy.example.com`（Web 面板，挂 Cloudflare Access）与 `agy-api.example.com`（设备同步信道）替换为自有 Cloudflare 子域名（项目负责人的自有域名部署拓扑详见 [docs/03-功能构建蓝图与技术架构规格书.md §5.5 附录 A](./docs/03-功能构建蓝图与技术架构规格书.md)）。
- 管理员在浏览器本地生成永不出境的 `Family Passkey` 与 15 分钟一次性设备绑定码，家庭成员在 Antigravity 侧边栏录入后即刻开启端到端加密配额协同。

---

## 7. 法律免责、非官方关联与合规使用声明（Disclaimer & Acceptable Use）

1. **非官方关联声明（Non-Affiliation）**：`agy-family-control` 是由社区独立构建的开源项目，与 Google LLC 或 Cloudflare, Inc. 不存在任何隶属、背书或赞助关系。Antigravity 与 Google 均为 Google LLC 的注册商标。
2. **经验估算非官方账单声明（Estimation Notice）**：本插件展示的 API 等效微美元金额及共享池容量反推比例，均基于公开模型目录单价与本机官方只读配额接口读数的经验性预算辅助参考，**不代表 Google 官方计费账单**。
3. **合理使用与服务条款合规红线（Acceptable Use & ToS Compliance）**：
   - 本项目专为 **Google 官方允许的家庭组（最多 6 名真实家庭成员）** 或 **全员知情同意的开发小团队** 提供自愿预算护栏，所有受管/直通状态均在客户端 UI 显著透明展示，严禁用于未经设备使用者知情同意的隐蔽监控。
   - 本项目**永不提取上传、跨机分发或云端托管任何 Google OAuth 凭据/Cookie**，不篡改宿主二进制或劫持 TLS 流量，不支持任何商业共享号拼车转售或无人值守多账号自动轮换刷额度行为。使用者须严格遵守 Google 服务条款与所在地数据隐私法律法规。
