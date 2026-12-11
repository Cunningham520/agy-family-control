<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Slate Instrument Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>Antigravity 家庭组配额实时监控、防撞车协作治理与多端可视化控制套件</strong></p>
  <p><em>v0.7.0 · Windows / macOS / Linux 全平台 · 严格区分家庭号与个人号 · 0-Token <code>/fc</code> 快捷查额 · 绝不擅自降档模型 · 离线可用 / 支持自建云端同步</em></p>

  <p>
    <a href="./README.en.md"><img src="https://img.shields.io/badge/Docs-English%20README-2563EB?style=flat-square" alt="English README" /></a>
    <a href="https://github.com/Cunningham520/agy-family-control/releases/tag/v0.7.0"><img src="https://img.shields.io/badge/Release-v0.7.0-10B981?style=flat-square" alt="Release v0.7.0" /></a>
    <a href="#4-快速安装windows--macos--linux与自托管部署"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat-square" alt="Platform Windows macOS Linux" /></a>
    <a href="#2-功能全景与实拍截图"><img src="https://img.shields.io/badge/Antigravity-Native%20Plugin%20%2B%20MCP%20App%20%2B%20CLI-0EA5E9?style=flat-square" alt="Antigravity Plugin" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#44-云端与本地自托管部署cloudflare-workers--workersdev--docker--node-22"><img src="https://img.shields.io/badge/Self--Host-Cloudflare%20%7C%20Docker%20%7C%20Node%2022-F38020?style=flat-square" alt="Cloudflare or Docker Self-Hosting" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p><strong>简体中文（默认）</strong> · <a href="./README.en.md">English</a> · <a href="./docs/04-操作手册-功能介绍与已知限制.md">操作手册与已知限制</a> · <a href="https://github.com/Cunningham520/agy-family-control/releases/tag/v0.7.0">下载 v0.7.0</a> · <a href="./CHANGELOG.md">更新日志</a> · <a href="./PRIVACY.md">隐私白皮书</a> · <a href="./SECURITY.md">安全策略</a></p>
</div>

> **一句话定位**：`agy-family-control` 是一款支持 **Windows / macOS / Linux** 的 **Antigravity 零知识家庭组配额治理插件**。未加入家庭或切回个人账号时**完全不限流、不拦截、零数据上传**；绑定家庭后可实现实时双周期预警、重任务防撞车排麦、民主临时提额投票、6 人加密群聊、成员冷却期与续费分摊账本。**仅统计 Antigravity 模型配额与付费 Prompt Credits（不含 Flow 积分），且绝不擅自降档你选择的模型。**

---

## 1. 为什么需要 `agy-family-control`？

Google One AI Pro / Ultra 家庭组在 Antigravity 中共享**同一套 5 小时短窗池 + 7 天周限额池**，日常多人合用常遇到五大痛点：

1. **黑盒合池，一人跑爆全组停摆**：缺乏单人预算与实时余量占比，错峰工作的家人随时撞上 5 小时耗尽或突跳数日周锁。
2. **`/swarm` 与长程 `/goal` 撞车烧额**：多人同时发起多代理并发或过夜任务，短时间内抽干共享池并频繁触发 429 限流。
3. **付费额度误扣风险**：基础免费池见底后，若账号开启了超额扣费，长循环可能在不知情下刷扣付费 Prompt Credits。
4. **公私边界与隐私顾虑**：不希望把个人号作息、邮箱、代码路径或提示词上传给服务器或其他人，也不想在微信群里反复点名催额。
5. **12 个月跨家庭组冷却期与分摊记账**：移除成员前容易忽略 Google Play 12 个月换组冷却期，月/年续费分摊也全靠手工记录。

---

## 2. 功能全景与实拍截图

> 以下全部为 **`v0.7.0` 真实界面中文实拍**（零 PII 脱敏演示数据，`agy.example.com` 占位域名）；全端支持 `中文 / English` 一键切换与暗色 / 亮色高对比双主题。查看英文版说明与全套英文界面截图请切换至 **[English README](./README.en.md)**。

### 2.1 配额实时监控与智能预警

- **实时查看余量**：同时查看 Claude / GPT 与 Gemini 的 **5 小时短窗** 与 **7 天周窗** 剩余额度、下次重置倒计时。
- **6 档状态提醒与耗尽预测**：按余量分 6 档颜色预警（`L1 充裕` → `L6 已锁定`），自动估算剩余可用时间与每日匀速消耗进度。
- **付费额度防误扣保护**：免费额度快用完（`<= 1%`）或付费点数异常减少时自动拦停，防止跑长任务不小心刷扣付费额度。
- **绝不擅自降档模型**：任何情况下只给提醒或建议，绝不偷偷把你选的模型降级。

![网页后台实时总览：双周期配额仪、6档预警与付费防误扣就绪](./assets/preview-web-dark.png)
*网页管理后台（暗色模式）：Gemini 与 Claude / GPT 5 小时 / 7 天 28 格精密刻度仪、当前瓶颈池、燃速触底预测、日均建议配速、180 秒防撞车租约排麦队列、付费 AI Credits 防扣硬锁就绪与一次性加入串*

| Antigravity 右侧独立控制面板「配额」页 | 输入框点击展开详情浮层（可选增强） |
| :---: | :---: |
| ![右侧插件面板配额实时监控](./assets/preview-mcp-app.png) | ![输入框展开详情浮层](./assets/preview-host-popover.png) |
| *实时燃速（`0.52%/分`）、预计耗尽分钟数、7 天配速、个人子预算与重置提醒铃铛* | *一键展开多桶倒计时、家庭占用与免打扰快捷开关* |

---

### 2.2 严格区分家庭号与个人号

- **仅限已绑定家庭号受控**：没加入家庭（单机离线）或切回个人账号时，**完全不限流、不拦截 `/goal` 或 `/swarm`**，个人使用零打扰、零数据上传。
- **同对话防刷屏**：低余量预警在同一个对话里**最多提醒一次**，不反复弹提示占用上下文。
- **安静无打扰**：全面移除后台反复轮询，改为纯事件驱动（仅在开始/结束对话、切号或手动刷新时更新）；支持免打扰时段设置。

| 右侧面板「账号」页 · 个人直通实景 | 输入框行内余量条 & 左下角切号器 |
| :---: | :---: |
| ![右侧插件账号隔离与个人直通模式](./assets/preview-mcp-personal.png) | ![输入框行内余量条与左下角切号器](./assets/preview-host-hud.png) |
| *明确区分「家庭协作号」与「个人直通号」，切入个人号 0 秒物理断连（0 拦截、0 上传）* | *宿主输入框行内状态条与左下角多号快速切换状态* |

<details>
<summary>点击展开：右侧面板「绑定与安全」护栏开关与 12/12 零隐私边界实拍</summary>

![右侧插件绑定与安全开关及隐私边界](./assets/preview-mcp-safety.png)
*集中管理付费防误扣硬锁、`/goal` 与 `/swarm` 低配额提醒、输入框 HUD、投票轻提醒开关，并实时校验插件完整性与 12 类零隐私外泄边界*

</details>

---

### 2.3 家庭协作与防撞车治理

- **重任务排麦与防撞车**：成员跑大型 `/swarm` 或 `/goal` 时自动向其他家人展示 180 秒占用状态与排麦队列（支持礼貌接力，绝不远程强杀他人会话），避免多人同时猛跑触发官方限流。
- **民主临时提额投票**：个人额度不够用时，可一键发起单窗口临时提额申请，半数以上有权限家人同意后立即放行，到期自动回收。
- **家庭私密群聊**：内置 6 人以内端到端加密群聊（支持家庭大厅群与自定义小组私密群），一键发送脱敏配额状态卡。
- **分池独立限流**：Claude 用超只锁 Claude，**不影响正常使用 Gemini**。

| 单窗口临时提额民主表决（网页端） | 家庭 6 人端到端加密群聊（网页端） |
| :---: | :---: |
| ![网页端单窗口临时提额民主表决](./assets/preview-web-votes.png) | ![网页端家庭 6 人加密群聊](./assets/preview-web-chat.png) |
| *过半票数进度条、用途说明本地加密，支持同意 / 拒绝 / 主号直批 / 撤回* | *大厅群与小分队私密群隔离加密，网页端与插件侧栏实时互通* |

![右侧插件群聊与临时提额投票](./assets/preview-mcp-votes-chat.png)
*无需切换浏览器，在 Antigravity 右侧「群聊投票」面板内直接发起提额申请、参与投票与加密沟通*

---

### 2.4 家庭成员与账本管理

- **成员权限与个人配额分配**：管理员可预设成员名单、5 项家庭服务权限、自定义标签与各自 5 小时 / 周预算比例；支持管理员只管后台、自己设 `0` 配额同样受规则约束。
- **12 个月冷却期提醒 & 续费分摊账本**：记录成员入组时间并自动倒数 **Google Play 12 个月跨组冷却解锁日**，记录每月 / 每年续费分摊金额与结清状态。
- **家庭公约与防偷跑排查**：内置可编辑家庭共享公约卡与「先私后群」温和话术生成器；出现大额不明掉额时，结合账实差额与取证信号辅助定位未装插件成员、异常消耗与旧版本客户端。
- **多渠道离线告警**：支持对接 **Telegram、飞书、钉钉、企业微信、Discord** 与通用 Webhook，零 PII 推送预警、投票、续费与额度重置回血通知。

![家庭 6 席权限矩阵与成员详情下钻](./assets/preview-web-seats-drilldown.png)
*点击任意成员行展开 3 列详情下钻：4 窗口配额明细、24h / 7 天活跃柱状图、绑定设备版本健康度、30 天校准与主号解密模型分布*

| 12 个月冷却期提醒、续费分摊账本与家庭共享公约 | 右侧面板「家庭成员」与未装插件排查警醒 |
| :---: | :---: |
| ![12 个月冷却期提醒、续费分摊账本与家庭共享公约](./assets/preview-web-governance.png) | ![右侧插件家庭成员与未装插件关联警醒](./assets/preview-mcp-family.png) |
| *自动计算冷却解锁日、月费分摊与结清标记、家庭公约卡及温和提醒话术* | *全员权限与插件在线态透明同步，发生未归因掉额时量化提示未装插件成员* |

| 多渠道离线告警与本地免打扰时段 | 主号洞察：各席位模型分布与 30 天趋势曲线 |
| :---: | :---: |
| ![多渠道离线告警与本地免打扰时段](./assets/preview-web-notify.png) | ![主号洞察与 30 天趋势曲线](./assets/preview-web-owner.png) |
| *支持 Telegram / 飞书 / 钉钉 / 企业微信 / Discord，内置免打扰时段与专注 1 小时静音* | *仅主号密钥可本地解密各成员模型分布、24h / 7 天 / 30 天交互式趋势图与对账导出* |

---

### 2.5 多端入口与易用工具

- **聊天框快捷查额**：直接发 `/fc`（支持 `/fc status`、`/fc leases`、`/fc doctor`、`/fc open`、`/fc help`）秒查余量、家人占用和体检结果，**不消耗任何对话额度（0 Token）**。
- **右侧独立控制面板 & 网页管理后台**：支持 **中文 / English 双语**、**暗色 / 亮色高对比双主题**、聚焦视图 / 全页视图切换与成员下钻。
- **一键邀请与免编译安装**：管理员生成一次性 `agy-join://` 加入串发给家人即可绑定；首次部署网页自动展示 3 步开启引导；支持 **Windows、macOS、Linux 免编译直接安装**，支持离线单机使用与自建云端同步。

![聊天框 0-Token /fc 快捷指令与分池独立硬锁实测](./assets/preview-chat-fc-lock.png)
*聊天框真实输出：`/fc`、`/fc leases`、`/fc doctor` 均 0-Token 本地直出；当仅 Claude 5 小时池锁定时原位温和拦截并提示切至未锁定的 Gemini 池继续工作*

| 网页管理后台 · 亮色高对比日间主题 | 首次部署 · 3 步零知识引导解锁页 |
| :---: | :---: |
| ![网页管理后台亮色高对比主题](./assets/preview-web-light.png) | ![首次部署 3 步引导解锁页](./assets/preview-web-bootstrap.png) |
| *一键切换日间高对比界面，零外部 CDN 与严格同源 CSP* | *未初始化云端时自动选中「部署管理员令牌」并引导 3 步启用* |

---

### 2.6 全端统一 6 档预警刻度

| 告警档位 | 已用比例 | 色标 | 行为说明 |
| :---: | :---: | :---: | :--- |
| **`L1 充裕`** | `0% – 49%` | 翠绿 (`#10B981`) | 正常使用，展示 7 天日均配速与缓存省钱估算 |
| **`L2 正常`** | `50% – 69%` | 天蓝 (`#0EA5E9`) | 平稳消耗 |
| **`L3 注意`** | `70% – 84%` | 琥珀 (`#EAB308`) | 标出当前瓶颈桶（5h vs 7d）与预计耗尽时间 |
| **`L4 预警`** | `85% – 94%` | 橙色 (`#F97316`) | 同对话单次温和提醒，支持非抢占系统通知与 Gemini 充裕提示 |
| **`L5 危急`** | `95% – 99%` | 警示红 (`#EF4444`) | 临近见底（`<= 1%` 激活付费防扣硬锁），重型工具调用二次确认 |
| **`L6 已锁定`** | `100%` | 玫红 (`#BE123C`) | 仅对已绑定家庭号的对应锁定池执行 0-Token 原位温和拦截，提供切个人号 / 发起提额 / 等待重置三条出路 |

---

## 3. 架构透明度与隐私边界

| 运行层级 | 技术机制 | 是否使用 CDP | 是否改快捷方式 / 碰凭据 | 离线 / 禁用行为 |
| :--- | :--- | :---: | :---: | :--- |
| **核心插件层**（MCP App「家庭配额控制」· Sidecar「配额简栏」· 6 事件 Hooks · 本机只读配额接口） | 标准用户态零提权，系统密钥库本地封存，纯事件驱动零后台轮询 | **否（100% 零 CDP）** | **否** | 全部核心功能（配额、硬锁、投票、群聊、台账、个人号直通、体检、告警）100% 原生可用 |
| **可选输入框 HUD 增强层**（`sidecars/monitor/composer-hud-bridge.mjs`） | 仅被动附着已开启的本机回环 Antigravity Workbench 页面，邮箱强制前 3 位脱敏，回调经每会话闭包令牌校验 | **是（仅本机回环 Workbench）** | **否（绝不改 `.lnk`、不碰 OAuth / Cookie）** | 侧栏提供显式开关；未开启或关闭时静默降级，零功能损失 |

<details>
<summary>点击展开：系统架构图与 Monorepo 目录结构</summary>

```mermaid
flowchart TB
    subgraph LocalUser["Windows / macOS / Linux 标准用户态（零管理员权限 · 纯事件驱动零轮询）"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI / Orca / T3 / ACP"]
            LS["本机 Language Server · 127.0.0.1 RPC (<15ms 读配额与 Prompt Credits)"]
            Logs["各端本地日志与无锁只读会话库快照"]
            NativeUI["原生交互 · MCP App 5 栏控制舱 · Sidecar 配额简栏"]
            OptHUD["可选增强 · 被动 loopback CDP 输入框 HUD（可随时关闭）"]
        end

        subgraph Plugin["agy-family-control 原生插件"]
            Hooks["6 事件 Lifecycle Hooks + /fc 0-Token 指令 + 单对话去重"]
            Core["核心引擎 (packages/core) · 3 态归属 · 6 档预警 · EWMA · 完整性自检 · E2EE 台账"]
            Sidecar["Monitor Sidecar · WinRT / osascript / notify-send 非抢占通知"]
            Crypto["零知识网关 · 系统密钥库 · PBKDF2/HKDF · AES-256-GCM · ECDH · outbound-audit.jsonl"]
            MCP["本地 stdio MCP Server (fc) · 7 模型可见工具 + 30 UI 私有工具"]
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

    subgraph BypassGate["公私账号物理隔离边界"]
        Probe{"零遥测盲化身份探针：是否命中已绑定家庭席位？"}
        Silent["个人号 / 未绑定单机 · 物理断连静默直通（0 限流 · 0 拦截 · 0 字节外发）"]
    end

    Crypto --> Probe
    Probe -->|"未命中"| Silent

    subgraph CloudHub["可选自托管零知识中枢（Cloudflare Workers Free Tier 或 Docker / Node 22）"]
        SubUI["Web 控制台 (agy.example.com) · 双密钥本地 WebCrypto 解密 · 严格 CSP"]
        SubAPI["设备 API (agy-api.example.com) · Ed25519 签名 + 防重放 + 限流"]
        DO["实时协同层 · 休眠 WS 广播 · 180s 并发租约 · 未装插件警醒"]
        DB[("Cloudflare D1 (0001..0006) 或 Node 22 SQLite · 零明文邮箱 · 零 IP · 取证与纪元轮换")]
        Notify["零 PII 异步告警 · 6 通道 Webhook（Generic / Telegram / 飞书 / 钉钉 / 企微 / Discord）"]
    end

    Probe -->|"命中家庭号"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <--> DB
    DO --> Notify
```

| 路径 | 职责与产出 |
| :--- | :--- |
| `packages/core` | 核心运行时与零知识密码学引擎、6 端只读会话校准、3 态隐私归因、6 档预警与 EWMA 燃速、付费额度硬锁、E2EE 台账、跨系统密钥库与 Health Doctor |
| `packages/hooks` → `dist/hooks/` | 6 事件原生 Hooks（`hook-runner.mjs`、`sync-detached.mjs`）、严格家庭号限定拦截、同对话持久化去重与 0-Token `/fc` 快捷指令 |
| `packages/mcp-app` → `dist/mcp-app/` | 本地 stdio MCP Server（`fc`）与零 CDN 单文件 5 栏交互面板（`app.html`，`242.7 KiB`） |
| `packages/cf-hub` | 自托管 Cloudflare Workers + Durable Objects + D1 中枢（迁移 `0001`–`0006`、零 PII 取证、6 小时 ETag 定价同步、6 通道 Webhook 与双主题 Web 控制台） |
| `packages/server-node` | 零依赖 Node 22 `node:sqlite` + Docker 私有化服务端（无需 Cloudflare 账号） |
| `packages/cli` | 零依赖跨平台统一 CLI（`status` / `doctor` / `join` / `deploy` / `open` / `host` / `install`） |
| `sidecars/monitor` | 跨平台侧栏、原生系统通知（WinRT Toast / `osascript` / `notify-send`）、高 DPI 投票窗与加固版可选被动 CDP 行内 HUD |
| `rules/` & `skills/` | 极简原生插件规则 `rules/AGENTS.md`、双语技能 `skills/family-control/SKILL.md` 与定时周报模板 |
| `scripts/` | `generate-integrity-manifest.mjs`、`sync-version.mjs`、`install-from-release.ps1`、`install.sh`、`setup-cloudflare.ps1`、`backup-d1.ps1`、`verify-backup.mjs`、`check-oss-clean.mjs` 与 `test-ops.test.mjs` |

</details>

---

## 4. 快速安装（Windows / macOS / Linux）与自托管部署

> **系统要求**：Windows 10/11、macOS 或 Linux；**Node.js `>= 22.5.0`**（推荐 Node 24 LTS：`winget install OpenJS.NodeJS.LTS` 或 `brew install node`）；Antigravity `2.38+`。

### 4.1 方式一：免 Git / 免编译一键安装（推荐，已附 SHA-256 与 SLSA 证明）

**Windows（PowerShell）：**

```powershell
$base = "https://github.com/Cunningham520/agy-family-control/releases/latest/download"
Invoke-WebRequest -Uri "$base/install-from-release.ps1" -OutFile .\install-from-release.ps1
Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile .\SHA256SUMS.txt

# 核对脚本哈希后自动下载校验并安装：
(Get-FileHash -LiteralPath .\install-from-release.ps1 -Algorithm SHA256).Hash.ToLowerInvariant()
Select-String -Pattern "install-from-release\.ps1" -Path .\SHA256SUMS.txt
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Force

# 可选：指定版本或顺带暂存一键加入串
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Version v0.7.0 -JoinPackage "agy-join://v1/..." -Force
```

**macOS / Linux（Bash）：**

```bash
BASE="https://github.com/Cunningham520/agy-family-control/releases/latest/download"
curl -fsSLO "$BASE/install.sh" && curl -fsSLO "$BASE/SHA256SUMS.txt"

grep "install.sh" SHA256SUMS.txt && (sha256sum install.sh 2>/dev/null || shasum -a 256 install.sh)
bash ./install.sh --from-release --force
```

### 4.2 聊天框 0-Token `/fc` 指令与统一 CLI

安装后可直接在 Antigravity 对话框输入 `/fc`、`/fc status`、`/fc leases`、`/fc doctor`、`/fc open`、`/fc help`（消耗 **0 LLM Token**）；如需绑定家庭组，打开右侧 **「家庭配额控制」** → **「绑定与安全」** 粘贴 `agy-join://v1/...` 与管理员另行发送的 **家庭共享密钥（Family Passkey）** 即可。

```bash
node ./packages/cli/bin/agy-family-control.mjs status    # 查看配额模式、分池余量与 Sidecar 状态
node ./packages/cli/bin/agy-family-control.mjs doctor    # 环境体检与 13 项构建哈希 SHA-256 校验
node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."
node ./packages/cli/bin/agy-family-control.mjs open      # 打开当前家庭 Web 管理后台
```

### 4.3 方式二：开发者源码构建与卸载

```bash
pnpm install && pnpm build && pnpm typecheck && pnpm version:check && pnpm test && pnpm check:oss
```

```powershell
# Windows 本机安装 / 卸载（加 -PurgeData -PurgeCredentials 彻底清理状态与密钥）
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Force
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"
```

```bash
# macOS / Linux 本机安装 / 卸载
bash ./scripts/install.sh --force
bash ./scripts/install.sh --uninstall --purge-data
```

### 4.4 云端与本地自托管部署（Cloudflare Workers / `workers.dev` / Docker / Node 22）

默认安装即可**离线单机免费使用（零外网请求）**；如需 2–6 人家庭组协同，支持三种零知识自托管方式：

1. **Cloudflare Workers + D1 + Durable Objects（双子域推荐，免费层用量 `<1%`）**：
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
   ```
2. **Cloudflare 免域名轻量版（`*.workers.dev`）**：复制 `packages/cf-hub/wrangler.workers-dev.jsonc.example` 为本地 `packages/cf-hub/wrangler.jsonc` 部署即可。
3. **Docker / Node 22 SQLite 自托管（无需 Cloudflare 账号）**：
   ```bash
   docker compose up -d --build
   ```

---

## 5. 文档索引

| 文档 | 内容说明 |
| :--- | :--- |
| [README.en.md](./README.en.md) | English README & full English `v0.7.0` screenshot showcase（英文版文档与截图） |
| [docs/04-操作手册-功能介绍与已知限制.md](./docs/04-操作手册-功能介绍与已知限制.md) | 完整用户操作手册、分步上手指南、排障速查与已知限制说明 |
| [CHANGELOG.md](./CHANGELOG.md) | 完整版本演进日志（`v0.1.0` – `v0.7.0`） |
| [PRIVACY.md](./PRIVACY.md) | 12 类禁传黑名单、3 态归属隔离、零隐私取证与一键自擦除说明 |
| [SECURITY.md](./SECURITY.md) | 安全架构、漏洞披露、双密钥前向保密与 SLSA 构建溯源验签 |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | 开发者贡献指南与质量门禁 |

---

## 6. 合规红线与免责声明

> **代码级零触碰合规红线**
> 1. 永不提取、导出、跨机分发或云端托管 Google OAuth Token、Refresh Token 或浏览器 Cookie。
> 2. 绝不搭建反代网关、商业拼车号池或无人值守多号轮换调度。
> 3. 绝不改写 Antigravity 内部 SQLite 会话数据库。
> 4. 绝不实现定时发空消息抢跑 5 小时重置窗（`auto wakeup`）。
> 5. 绝不远程强杀他人正在运行的会话，绝不擅自自动降档用户选择的模型。

- 本项目为社区独立开源作品（MIT 协议），与 Google LLC 或 Cloudflare, Inc. 无隶属或背书关系。
- 适用于 Google 官方允许的家庭组（最多 6 名成员，各自使用独立家庭邮箱；不支持多人共用同一邮箱）。
- 面板中的等效费用、缓存节省、耗尽预测与重置估算仅供参考，不代表官方计费账单。
