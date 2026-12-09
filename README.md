<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Slate Instrument Emblem" width="72" height="72" />
  <h1>agy-family-control</h1>
  <p><strong>面向 Windows 平台的 Antigravity 原生家庭配额协同监控、无框行内读数 HUD、合规账号切换器与双密钥零知识控制台</strong></p>
  <p><em>v0.3.0 "Slate Instrument" · 精密光学仪器界面 · 仅统计 Antigravity 配额（不含 Flow 积分）· 绝不自动降档模型</em></p>

  <p>
    <a href="#2-v030-核心升级亮点slate-instrument--精密光学仪器"><img src="https://img.shields.io/badge/Release-v0.3.0%20Slate%20Instrument-10B981?style=flat-square" alt="v0.3.0 Slate Instrument" /></a>
    <a href="#6-windows-构建本机安装与-cloudflare-自托管指南"><img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D4?style=flat-square" alt="Windows 10/11 x64" /></a>
    <a href="#4-monorepo-包结构"><img src="https://img.shields.io/badge/Antigravity-Plugin%20%2B%20MCP%20App-0EA5E9?style=flat-square" alt="Antigravity Plugin + MCP App" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20Dual--Key%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge Dual-Key E2EE" /></a>
    <a href="#63-模式-bcloudflare-零知识自托管部署"><img src="https://img.shields.io/badge/Cloudflare-Free%20Tier%20%3C1%25-F38020?style=flat-square" alt="Cloudflare Free Tier <1%" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="MIT License" /></a>
  </p>
</div>

---

## 1. 视觉预览

> 以下截图均来自真实构建产物与零 PII 脱敏演示数据，支持 `中文 / EN` 一键切换与暗色 / 高对比亮色双主题。

### 双密钥零知识网页控制台（Dark / Light）

| 暗色默认 · 精密光学仪器（1440×900） | 高对比亮色主题（1440×900） |
| :---: | :---: |
| ![Web 控制台暗色主题预览](./assets/preview-web-dark.png) | ![Web 控制台亮色主题预览](./assets/preview-web-light.png) |
| *固定侧导航、28 格分段刻度仪、剩余/已用与双重置时刻、180s 防撞车租约及 15 分钟设备绑定码* | *一键切换高对比度日间仪表盘，保持零外部 CDN 严格 CSP 与全部功能对等* |

### Antigravity 宿主行内 HUD 与左下角合规账号切换器

| 输入框底栏行内读数 + 向上展开双栏账号切换器 | 点击行内读数展开 16 格分段配额浮层 |
| :---: | :---: |
| ![Antigravity 宿主行内 HUD 与左下角账号切换器](./assets/preview-host-hud.png) | ![Antigravity 宿主 16 格分段配额浮层](./assets/preview-host-popover.png) |
| *单条无厚框线锚定模型选择器旁；左下角切号器支持 5 小时/周限额切换、仅看 Gemini、防窥打码与实时预检* | *四窗口清晰双语标题、16 格刻度尺、精确重置时刻与底部固定快捷操作栏（刷新 / 隐藏读数）* |

### 原生 MCP App 三面一体控制舱

<p align="center">
  <img src="./assets/preview-mcp-app.png" alt="MCP App 三面一体实时配额控制舱" width="900" />
  <br />
  <em>单文件零外部 CDN 产物（&lt;0.5 MiB），同时适配左侧栏全屏舱（global）、右侧辅助栏（aux_pane）与对话内联卡片：展示 20 格刻度仪、清晰 <code>剩余 / 已用 %</code>、7 天匀速领航、6 选 N 子预算与仅本地会话摘要。</em>
</p>

---

## 2. v0.3.0 核心升级亮点（Slate Instrument · 精密光学仪器）

1. **全新暗色精密光学仪器 UI**  
   受 Dieter Rams 精密仪器美学启发，全面重构 Web 控制台、MCP App 与宿主浮层视觉语言：兼顾高对比亮色主题与 **`中文 / EN` 一键切换**，按容器密度分别装配 **28 格（Web）/ 20 格（MCP App）/ 16 格（宿主浮层）分段刻度仪**，全链路零外部 CDN 与锁死级 CSP（`default-src 'none'`），并换装全新 **CNC 钛金双环矢量徽标**（[`assets/logo.svg`](./assets/logo.svg)）。
2. **Antigravity 输入框内部底栏原生行内读数**  
   单条轻量化读数直接锚定在输入框底栏模型选择器旁、**无厚重边框干扰**；通过 `conversationId` 精准映射当前活跃会话的本地上下文窗口占用与实时吞吐速率（`tok/s`），**100% 留存本机、绝不上传云端**。默认与 `agy-powertools` 和平共存，检测到共存环境时自动进入紧凑模式，隐藏重复的上下文与速率读数，避免界面重叠。
3. **左下角悬浮双栏账号切换器（零凭据触碰合规模型）**  
   - 支持 **`5小时 / 周限额` 一键切换**、**仅看 Gemini 并排双窗口**、**防窥隐匿打码**、**即时刷新**与**自定义别名**。
   - 仅在本机维护零凭据快照缓存（`account-profiles.json`，绝不存储 OAuth Token 或 Cookie），离线账号超过重置时刻自动给出 **`≈100%` 重置估算**。
   - 点击切号前自动执行**四项实时安全预检**（含主/子代理与 `/swarm` 空闲状态、本机活跃文件锁、共享号远端租约及安全引导确认），随后引导用户通过 Antigravity 官方原生流程登出/重登；切入非家庭私人账号后**立即 0 字节物理静默直通**，不上报任何旁路心跳。
4. **彻底淘汰晦涩配额代号，统一双语标签与 6 档多色警醒**  
   全面移除内部晦涩短码作为界面文案，统一采用清晰中英文模型池与窗口说明（覆盖 **Gemini 4 Neon / Pro / Flash** 等 Google 模型，以及 **Claude Opus / Sonnet、GPT-5** 等第三方模型），所有卡片同步呈现 **「剩余 / 已用 %」** 与 **「相对倒计时 + 精确本地重置时刻/日期」**。  
   > **原则声明**：本插件**仅统计 Antigravity 官方配额（不含 Flow 积分）**；按已用比例提供 6 档多色视觉警醒，**绝不自动降档用户所选模型**。

   | 告警档位 | 已用比例 | 色标语义 | 行为说明 |
   | :---: | :---: | :--- | :--- |
   | **`L1 充裕`** | `0% – 49%` | 翠绿 (`#10B981`) | 正常使用 |
   | **`L2 正常`** | `50% – 69%` | 天蓝 (`#0EA5E9`) | 平稳消耗 |
   | **`L3 注意`** | `70% – 84%` | 琥珀 (`#EAB308`) | 提示留意余量与 7 天日均节奏 |
   | **`L4 预警`** | `85% – 94%` | 橙色 (`#F97316`) | 零上下文内联提醒，建议错峰并发 |
   | **`L5 告警`** | `95% – 99%` | 警示红 (`#EF4444`) | 临近窗口上限，提示申请临时提额或等候重置 |
   | **`L6 已锁定`** | `100%` | 玫红 (`#BE123C`) | Turn 起点温和拦截，提供切个人号 / 民主提额 / 等待重置出路，不改动所选模型 |

5. **双密钥零知识网页看板、反拼车对账、过半民主表决与 6 人 E2EE 群聊**  
   - **双密钥零知识架构**（占位示例域名 `https://agy.example.com`）：全体成员凭浏览器本地解密的家庭共享密钥查看实时整体用量、**反拼车账实对账光学标尺**与 **6 席权限 × 插件装载矩阵**（严格屏蔽成员模型偏好与活跃时段）；仅家庭主号持有管理员密钥，额外以非对称加密在本地解密各账号模型分布与用量汇总。
   - **单窗口临时提额过半民主表决**：发起申请时提供中文模型窗口下拉框并自动填充精确重置时刻；仅限拥有 Antigravity 权限的席位参与投票，支持网页端、本地居中弹窗与 **Win32 原生兜底弹窗**同步触达，过半数同意即时放行。
   - **双端互通 6 人 E2EE 加密群聊**：插件端与网页端实时同步独立加密房间（最多 6 位家庭成员），支持一键发送脱敏配额状态卡片。

---

## 3. 架构拓扑

100% 运行于 Windows 10/11 当前登录标准用户态（零 `SYSTEM` 服务、零 WFP 驱动、零 `.lnk` 快捷方式篡改、零 CDP 调试注入）。

```mermaid
flowchart TB
    subgraph WinUser["Windows 10/11 标准用户态 (零提权 · 零驱动 · 零 CDP)"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI 宿主"]
            LS["本机 Language Server · Connect HTTP+JSON (15ms 内读取配额与状态)"]
            Logs["本地会话日志与状态 · transcript.jsonl · swarm 元数据 · 只读无锁 SQLite 快照"]
            HUD["宿主界面层 · 输入框底栏无框行内读数 · 左下角双栏账号切换器 · MCP App 三面舱"]
        end

        subgraph Plugin["agy-family-control 原生插件 (%USERPROFILE%/.gemini/config/plugins/agy-family-control)"]
            Hooks["Lifecycle Hooks (hooks.json · Fail-Open exit 0 · 20ms 内热路径)"]
            Core["核心引擎 (packages/core) · 双轨增量扫描 · 双语标签 · 6 档警醒 · 7d 领航 · 本地零凭据快照"]
            Sidecar["Monitor Sidecar (sidecars/monitor) · 桥接实时会话遥测 · 行内 HUD · Win32 投票兜底弹窗"]
            Crypto["零知识隐私网关 · DPAPI/CredMan -> HKDF -> AES-256-GCM+AAD · Ed25519 · outbound-audit.jsonl"]
            MCP["本地 stdio MCP Server (fc) · 单文件 MCP App Bundle (app.html)"]
        end

        LS <-->|"127.0.0.1 CSRF 直连"| Core
        Logs -->|"安全换行边界 + 只读快照"| Core
        Hooks <-->|"PLUGIN_DATA 缓存"| Core
        Core <--> Sidecar
        Core <--> MCP
        Sidecar <--> HUD
        MCP <--> HUD
        Core --> Crypto
    end

    subgraph BypassGate["公私账号物理边界"]
        Check{"命中受管家庭盲化账号 ID ?"}
        Silent["非家庭私人账号 · 物理断连静默直通 (0 采集 · 0 心跳 · 0 字节外发)"]
    end

    Crypto --> Check
    Check -->|"未命中"| Silent

    subgraph CFCloud["自托管 Cloudflare 零知识后端 (Free Tier <1% · 示例域名 example.com)"]
        SubUI["Web 控制台子域 (agy.example.com) · 严格 CSP default-src 'none' · 双密钥本地 WebCrypto 解密"]
        SubAPI["设备同步 API 子域 (agy-api.example.com) · Host 路由隔离 · Ed25519 验签 · 防重放"]
        DO["FamilyHubDO (SQLite Durable Object) · HTTP Pulse 基线 + 按需休眠 WS · 180s 防撞车租约 · 5m alarm"]
        D1[("Cloudflare D1 数据库 · 零明文邮箱 · 零公网 IP · 日预聚合卷表 · E2EE 密文载荷")]
    end

    Check -->|"命中受管家庭号 · HTTP Pulse / 按需休眠 WS"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <-->|"5 分钟合并刷盘 / 预聚合读取"| D1
```

---

## 4. Monorepo 包结构

基于纯 TypeScript 与 Node.js 22+ 内置 `node:sqlite` / `crypto.subtle` 构建，**零原生 C++ 编译依赖**：

| 模块 / 路径 | 职责与主要产物 |
| :--- | :--- |
| `packages/core` | 核心运行时底座：`<15ms` 本机 LS Connect 探针、安全 `\n` 边界增量 JSONL 与无锁只读 SQLite 双轨扫描器、`bucket-labels.ts` 统一双语模型/窗口与双重置时刻格式化、`account-profiles.ts` 仅本地零凭据多账号快照与离线重置估算、`local-session-telemetry.ts` 按 `conversationId` 映射上下文与 `tok/s`、6 档警醒（不含 Flow、不自动降档）、7 天匀速领航、Paid Prompt Credits 护栏、Win32 DPAPI/CredMan 封装、`AES-256-GCM` + AAD 双密钥 E2EE、`Ed25519` 签名与 `outbound-audit.jsonl` 单一出口网关。 |
| `packages/hooks` → `dist/hooks/` | 单文件 Lifecycle Hooks 执行器（`hook-runner.mjs` 热路径 Fail-Open `exit 0`、`sync-detached.mjs` 异步脱离同步进程），覆盖 `SessionStart`、`PreInvocation`、`PreToolUse`、`PostInvocation`、`Stop`。 |
| `packages/mcp-app` → `dist/mcp-app/` | 本地 stdio MCP Server（`server.mjs`，短键名 `fc`）与零外部 CDN 单文件 Slate Instrument 前端（`app.html`，`<0.5 MiB`，内置 `emblem.ts` 双环徽标与 100% 对等中英字典），同时驱动 `global`、`aux_pane` 与对话内联卡片。 |
| `packages/cf-hub` | 自托管 Cloudflare 零知识协同后端：物理 `Host` 路由隔离 Worker、`FamilyHubDO`（SQLite + WebSocket Hibernation + 180s 自愈租约 + 跨刷盘幂等差值账本 + 5m `alarm()`）、D1 迁移脚本（`0001_init.sql`、`0002_v2_family_upgrade.sql`）与零外部源严格 CSP 的暗/亮双主题 Web 控制台（`web/index.html` 与 `src/web-assets.ts`）。 |
| `sidecars/monitor` | 宿主原生界面与桌面协同轻量模块：`main.mjs`（本地桥接与状态服务）、`composer-hud-bridge.mjs`（会话遥测桥接）、`composer-hud-client.js`（输入框底栏无框行内读数、16 格刻度浮层、左下角双栏切号器、居中投票弹窗与 `agy-powertools` 紧凑共存）、`win32-vote-popup.mjs`（Win32 原生兜底投票弹窗）。 |
| `skills/family-control` | `/family-control` 自然语言双语技能说明，支持配额查询、唤起面板、合规格切号预检、外发隐私审计与 `/automation` 周报配置。 |
| `scripts/` | `setup-cloudflare.ps1`（交互式 Cloudflare 部署向导）、`check-oss-clean.mjs`（6 规则零 PII / 零密钥 / `agy plugin validate --strict` 门禁）与 `test-ops.test.mjs`（运维与桥接回归测试）。 |
| `assets/` | CNC 钛金双环矢量徽标 `logo.svg` 与本页展示的 5 张公开零 PII 预览截图 `preview-*.png`。 |

---

## 5. 核心文档索引

| 文档 | 说明 |
| :--- | :--- |
| [docs/01-整体可行性与风险合规审核报告.md](./docs/01-整体可行性与风险合规审核报告.md) | 前代方案逐项可行性裁决、纯用户态插件架构论证、Windows CredMan 边界分析、Cloudflare Free Tier 容量精算与 ToS 合规红绿灯矩阵。 |
| [docs/02-需求机制优化与Antigravity原生增强方案.md](./docs/02-需求机制优化与Antigravity原生增强方案.md) | 产品需求基线规格（账号时间轴分账、私人号物理断连静默、6 选 N 子预算、Turn 边界温和护栏与原生增强设计；*注：现行 v0.3.0 生产实现已明确移除 Flow 积分统计并坚持绝不自动降档模型*）。 |
| [docs/03-功能构建蓝图与技术架构规格书.md](./docs/03-功能构建蓝图与技术架构规格书.md) | 工程架构蓝图：插件清单与 Hooks ProtoJSON 契约、双轨扫描状态机、零知识 E2EE 密码学规范、Cloudflare `FamilyHubDO` / D1 Schema 与双子域隔离部署拓扑。 |
| [audit/01-existing-docs-and-monitor-audit.md](./audit/01-existing-docs-and-monitor-audit.md) | 历史需求谱系与前代客户端源码安全/脆弱点审计底稿。 |
| [audit/02-antigravity-mechanisms-and-powertools-audit.md](./audit/02-antigravity-mechanisms-and-powertools-audit.md) | Windows 本机 Antigravity 原生扩展机制与 Win32 CredMan 槽位行为实测审计。 |
| [audit/03-cloudflare-domain-privacy-and-oss-audit.md](./audit/03-cloudflare-domain-privacy-and-oss-audit.md) | Cloudflare Free Tier 压力建模、零知识隐私密码学及开源解耦审计。 |
| [audit/04-independent-verification-report.md](./audit/04-independent-verification-report.md) | 设计阶段密码学、SQL 仿真与开源清洁度独立终审记录。 |
| [audit/05-full-build-e2e-verification-report.md](./audit/05-full-build-e2e-verification-report.md) | 首个完整版本独立安装隔离与端到端联调验收报告。 |
| [PRIVACY.md](./PRIVACY.md) · [SECURITY.md](./SECURITY.md) · [LICENSE](./LICENSE) | 零知识隐私承诺、漏洞披露与安全策略、MIT 开源协议。 |

---

## 6. Windows 构建、本机安装与 Cloudflare 自托管指南

> **前置环境**：Windows 10 (21H2+) 或 Windows 11 (x64)，Node.js `>= 22.5.0`（推荐 24 LTS），`pnpm >= 10`。

### 6.1 源码构建、测试与严格开源门禁

```powershell
# 安装依赖、构建全部自包含产物、严格类型检查并执行全部测试
pnpm install
pnpm build
pnpm typecheck
pnpm test

# 运行 6 规则零 PII / 零密钥 / 域名中立 / agy plugin validate --strict 门禁
node ./scripts/check-oss-clean.mjs
```

### 6.2 模式 A：Windows 本机零提权安装（默认离线单机可用）

```powershell
# 安装或升级至 %USERPROFILE%\.gemini\config\plugins\agy-family-control（零管理员权限、零 .lnk 篡改）
.\install.ps1 -Force

# 卸载（可选：-PurgeData 清理本地统计缓存；-PurgeCredentials 清除本机 Win32 CredMan 槽位）
.\uninstall.ps1
```

安装后在 Antigravity `Plugins Manager` 中启用（升级版本时重新启用/重载插件以激活最新 Sidecar）即可在**默认纯本地离线模式（零外网连接）**下使用：本机 `<15ms` 配额读取、输入框底栏无框行内读数、左下角双栏账号切换器与四项实时切号预检、7 天匀速领航、`/swarm` 并发预检以及 `outbound-audit.jsonl` 本地审计日志（位于 `%LOCALAPPDATA%\agy-family-control\audit\`）。

### 6.3 模式 B：Cloudflare 零知识自托管部署

公开源码与私有部署配置完全物理隔离，所有真实 `wrangler.jsonc`、`.dev.vars*` 与本地运维目录均已被 `.gitignore` 严格忽略：

```powershell
# 交互式初始化 Cloudflare D1、FamilyHubDO 与高熵 Secrets（支持 -DryRun 预演）
.\scripts\setup-cloudflare.ps1
```

向导会基于 `packages/cf-hub/wrangler.jsonc.example` 生成仅留存本机的 `packages/cf-hub/wrangler.jsonc`，将示例占位域名 `agy.example.com`（Web 控制台，建议前置 Cloudflare Access）与 `agy-api.example.com`（设备同步 API）替换为自有子域名。部署完成后，在浏览器本地生成永不出境的家庭共享密钥、主号管理员密钥与 15 分钟一次性设备绑定码，成员在插件端完成绑定即可启用 E2EE 家庭协同。

后续升级线上 Worker：

```powershell
Set-Location .\packages\cf-hub
npx wrangler deploy
```

---

## 7. 已实现与路线图对照

| 能力域 | 状态 | 说明 |
| :--- | :---: | :--- |
| Slate Instrument 暗/亮双主题 & `中文 / EN` 一键切换 | ✅ 已实现 | 28 / 20 / 16 格分段刻度仪、CNC 钛金双环 SVG/内嵌徽标、严格无 CDN CSP |
| 统一双语配额标签与双重置时刻 | ✅ 已实现 | 覆盖 Gemini / Claude / GPT 等模型池，同步显示剩余/已用 % 与倒计时 + 本地精确时刻 |
| 仅统计 Antigravity 配额 · 6 档多色警醒 · 绝不自动降档 | ✅ 已实现 | 排除 Flow 积分，保留 `L1 充裕` 至 `L6 已锁定` 梯度提示与 Turn 起点温和拦截 |
| 输入框底栏原生行内读数 & `conversationId` 本地遥测 | ✅ 已实现 | 上下文窗口与 `tok/s` 仅留存本机；与 `agy-powertools` 自动紧凑共存 |
| 左下角悬浮双栏账号切换器（Tier 1 合规预检） | ✅ 已实现 | `account-profiles.json` 零凭据快照、离线 `≈100%` 估算、4 项实时预检、私人号 0 字节直通 |
| 双密钥零知识 Web 控制台 & 反拼车账实对账 | ✅ 已实现 | 家庭共享密钥视图（屏蔽模型与时段）+ 主号非对称洞察视图 + 6 席权限/插件矩阵 |
| 单窗口临时提额过半民主表决（含本地与 Win32 弹窗） | ✅ 已实现 | 中文下拉自动带出重置时刻，网页端与本地双向投票同步 |
| 双端互通 6 人 E2EE 加密群聊 | ✅ 已实现 | 独立加密群聊房间，支持分享脱敏配额状态卡片 |
| 180s 防撞车协同租约 & 双挡位零轮询云同步 | ✅ 已实现 | `Stop` 驱动 HTTP Pulse + 按需休眠 WS + 5m `alarm()` 日预聚合（Free Tier `<1%`） |
| 自动模型目录同步与自定义警醒阈值微调 | 🗺️ 规划中 | 允许家庭主号在安全范围内通过策略版本号平滑调整各档预警门槛 |
| 更多周期效率复盘模板（联动 `/automation`） | 🗺️ 规划中 | 汇总 7 天余量利用率、前缀缓存命中率与 `/swarm` 成本分布周报 |

---

## 8. 法律免责、非官方关联与合规使用声明

1. **非官方关联声明**：`agy-family-control` 是社区独立开发的开源项目，与 Google LLC 或 Cloudflare, Inc. 无任何隶属、背书或赞助关系。Antigravity 与 Google 均为 Google LLC 的注册商标。
2. **经验估算声明**：本插件展示的 API 等效参考值、离线重置估算（`≈100%`）及共享池分摊比例，均基于公开模型目录与本机官方只读接口读数计算，**不代表 Google 官方计费账单**。
3. **合规使用红线**：
   - 本项目面向 **Google 官方允许的家庭组（最多 6 名真实家庭成员）** 或 **全员知情同意的开发小团队**，受管/直通状态在界面中显著透明展示，严禁用于未经使用者知情同意的隐蔽监控。
   - 本项目**永不提取、上传、跨机分发或云端托管任何 Google OAuth 凭据或 Cookie**，不篡改宿主二进制或劫持 TLS 流量，不支持任何商业共享号拼车转售或无人值守自动轮换切号。请严格遵守 Google 服务条款及适用数据隐私法规。
