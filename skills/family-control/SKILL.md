---
name: family-control
description: >-
  查询家庭组与小团队 Antigravity v0.8.4 实时配额余量（支持 0-Token `/fc` 快捷指令、6 档统一告警、绝不自动降档、仅统计 Antigravity 配额与 Prompt Credits 防扣硬锁、不统计 Flow 额度、结合用量的有权限未装插件精准警醒）、查看管理员预录入家庭成员脱敏邮箱（前 3 位+后缀）/多服务权限与自定义标签及实时插件在线/防篡改完整性与零隐私服务端反作弊取证状态、执行重型 `/swarm`/`/goal` 事前预检与 180s 排麦租约管理、发起或参与过半民主临时提额表决、使用 6 人端到端加密家庭群聊与公平违规台账（管理员无权限同样拦截公示）、零阻塞自由切号与 <2s 实时防串账隔离、运行一键 Health Doctor 健康体检及外发隐私审计。支持跨平台（Windows/macOS/Linux）与中英双语（默认简体中文，可一键自由切换中文 / EN）。Use when the user asks in Chinese or English about Antigravity quota, `/fc` command, 6-tier alerts, Prompt Credits protection, pre-enrolled family roster & permissions/tags, uninstalled-plugin usage alerts, restricted-admin fairness, anti-tamper integrity & forensics, preflight checks, swarm costs, slot queue, majority-vote overrides, E2EE family chat, Health Doctor diagnostics, seamless account switching isolation, or outbound privacy audits.
---

# 家庭配额与护栏控制 (`family-control` · `v0.8.4` · 默认中文 / Bilingual `zh-CN` & `EN`)

Use this skill to answer natural-language family or team quota questions (defaulting to Simplified Chinese unless the user asks in English), explain the 0-token `/fc` chat command & unified `agy-family-control` CLI, inspect real-time family roster permissions/tags & uninstalled-plugin usage alerts, run preflight checks before heavy `/swarm`/`/goal` work, route users to the streamlined 5-tab MCP App (`配额` · `家庭成员` · `账号` · `群聊投票` · `绑定与安全`), verify seamless real-time account switch isolation & anti-tamper integrity, run Health Doctor diagnostics, inspect local outbound privacy logs, and guide reviewable weekly report automations.

## 0. 零 Token `/fc` 快捷指令与跨平台统一 CLI (0-Token `/fc` & Unified CLI)

Users can inspect status, audit logs, or join a Family Hub **without spending a single LLM token** by typing `/fc` directly in chat (intercepted natively by `PreInvocation`):

- `/fc` 或 `/fc status`: 实时输出 5h/7d 双窗口余量、瓶颈池、6 档警醒、防扣硬锁与同伴重型租约（**0 Token**）。
- `/fc 7d` / `/fc audit` / `/fc open` / `/fc sync` / `/fc join <agy-join://v1/...>` / `/fc help`: 快捷查看 7 天趋势、外发隐私摘要、中枢地址、手动触发同步或指引绑定。
- **跨平台命令行工具 (`agy-family-control`)**: 支持 `status`、`doctor`、`join <agy-join://v1/...>`、`deploy`（Cloudflare Workers / Docker SQLite / Node 22）、`open`、`host [ls|use|rm]` 与 `install`（覆盖 Windows / macOS / Linux，共享统一状态目录）。

## 1. 查询实时配额、家庭成员名册、事前预检与排麦租约 (Quota, Roster, Preflight & Slot Queue)

When the user asks about remaining 5-hour or 7-day quota, burn pace, Prompt Credits protection, family members/permissions, uninstalled-plugin alerts, Swarm cost rollups, or peer heavy workloads:

1. Use the appropriate read-only or controlled model-visible MCP tools exposed by server `fc` (`agy-family-control`):
   - `mcp_agy-family-control_fc_quota_status` (or read-only resource `family-control://quota/current`): fast snapshot of 5h & 7d buckets, binding bottleneck bucket, EWMA burn-rate ETA, weekly pace, Prompt Credits status, peer heavy leases, usage-linked reconciliation, and sync/integrity health.
   - `mcp_agy-family-control_fc_budget_preflight`: evaluate `{ model?, workerCount?, estimatedDurationMin? }` before launching heavy `/swarm` (`n >= 3`), `run_workflow`, or `/goal` runs (returns `proceed | caution | defer`, binding bucket, ETA, peer leases, offline peer-visibility warning when unenrolled, and advisory-only Gemini fallback hint — **never auto-downgrades models**).
   - `mcp_agy-family-control_fc_swarm_cost_summary`: inspect local Swarm tree token/cost rollups & cache savings (works both enrolled AND in offline `local_only` mode via 3-way attribution, with zero prompts or file paths).
   - `mcp_agy-family-control_fc_lease_manage`: check or coordinate 180s collision leases (`status | acquire | renew | release`) and the family **Slot Queue (排麦 / 预约)** (`reserve | request_grace` with polite `graceSeconds` handoff; clearly reports offline status when unenrolled).
2. Summarize operational signals concisely in the user's language (defaulting to Simplified Chinese):
   - **双轨窗口与瓶颈桶 (5h & 7d + Binding Constraint)**: Always use human-readable bilingual labels (`Gemini 模型`、`Claude / GPT 第三方模型`、`前沿实验模型` — never display raw internal bucket IDs). Highlight whichever window (5h vs. 7d) is the true binding bottleneck, plus relative countdown and exact local reset time.
   - **动态三段式弹性份额与 4 态单步提额**：个人份额按网页管理员实时下发的 `保底 / 常规弹性 / 尾盘放宽` 动态计算；5 小时自助提额明确区分 `可以继续`、`周额度也耗尽`（优先引导周提额）、`已接受，待回读` 与 `样本过旧`（不扣次数）；面板支持零隐私 4 因子「核对这次变化」（`ui_explain_usage_change`），输入框 1 行直答当前模型可用性（区分精确满额 `本轮份额已用完` 与 `<100%` 的 `接近用完`）。
   - **6 档统一告警刻度（绝不自动降档模型）**：严格遵循核心单一事实源 `L1 充裕 (0–49% 绿) → L2 正常 (50–69% 蓝) → L3 注意 (70–84% 黄) → L4 预警 (85–94% 橙) → L5 危急 (95–99% 红，免费池 ≤1% 时附「防扣硬锁激活」徽章) → L6 已锁定 (100% 玫红)`；个人阈值按 `80% -> 95% -> 100%` 单调提醒（提额不重弹，恢复自动消条）；支持按池精准锁（`lockedBuckets`），仅在备选池新鲜且有余量时给出双向切换建议。
   - **付费 AI Credits (Prompt Credits) 硬锁与绝对公平原则**：仅统计 Antigravity 配额与共享 `availablePromptCredits`（**绝不统计或展示 Flow 积分**）。免费池 `≤1%`、检测到 Prompt Credits 非预期下跌、或任意无 Antigravity 权限账号（**含将自己设为 `restricted` 的管理员，绝无特权豁免**）会在**任意 `invocationNum >= 0`** 立即触发 0-Token 硬锁拦截并向全组公开记录公平告警。
   - **家庭成员名册与结合用量的未装插件警醒**：管理员可在成员装插件前预录入邮箱，端到端加密存储前 3 位脱敏邮箱（`ale***@example.com`）、多服务权限（Antigravity AI / Google One / YouTube Premium / Gemini Pro / Play 家庭）与自定义标签，全员均可在网页端与插件「家庭成员」页实时查看在线/安装/防篡改完整性状态；当官方共享池出现未归因下跌时，自动量化对比并精准高亮**有 Antigravity 权限却未装插件的脱敏成员**。
   - **6 层防篡改完整性 + 零隐私服务端取证 & 输入框 HUD 诚实说明**：结合构建期 `integrity-manifest.json`、本地状态印章（诚实定位防误改，服务端通过 `attestReplyNonce` / `hooksConfigHash` / 单调 `MAX()` 水位 / `session.wipe` / `solo.underreport` / 14 天掉额交集与 `minClientVersion` HTTP `426` 兜底反作弊）。原生 Hooks、MCP App（`家庭配额控制`）、Sidecar（`配额简栏`）与网页控制台 100% 零 CDP；可选输入框 HUD 仅严格附着经校验的 Antigravity Workbench 页面（拒绝 `localhost` 与标题通配）、强制前 3 位脱敏邮箱，并使用每会话闭包令牌鉴权。

## 2. 按意图精准路由精简 5 栏 MCP App 与 Sidecar 胶囊 (Tab Routing & Liveness-Gated Pill)

Use `mcp_agy-family-control_fc_panel({ tab })` to open the streamlined, button-first native three-surface MCP App (`家庭配额控制`, defaulting to `zh-CN` with one-click `中文 | EN` toggle) directly on the matching tab:

| 用户意图 (User Intent) | 调用参数 (`mcp_agy-family-control_fc_panel`) | 覆盖核心能力 |
| :--- | :--- | :--- |
| 实时配额、燃速、Prompt Credits、Swarm 成本、排麦预约 | `{ tab: "quota" }` | 双窗口水位、瓶颈桶、EWMA ETA、付费点数、缓存省钱、Swarm 成本树与排麦队列（离线时提供一键绑定引导） |
| 家庭成员名册、权限标签、未装插件用量警醒、公平违规动态 | `{ tab: "family" }` | 全组脱敏邮箱（`前3位***@后缀`）、多服务「有/无」权限、自定义标签、实时安装/在线/完整性灯、结合用量的未装插件警醒及全组公开违规记录 |
| 当前账号状态、即时刷新、别名管理与自由切号入口 | `{ tab: "switch" }` | 1 行当前账号状态条（脱敏邮箱 + 归属徽标 + 实时隔离指示）与极简功能按键（无运行中对话阻塞） |
| 家庭加密群聊、临时提额民主投票、护栏参数 | `{ tab: "chat" }`（兼容 `{ tab: "guardrails" }`） | 最多 6 人独立 E2EE 群聊（支持密钥重分发）、发起/赞成/反对/撤回临时提额投票、长任务水位与夜间配额帽 |
| 家庭绑定、防篡改完整性体检、隐私审计与折叠运维工具 | `{ tab: "privacy" }`（`绑定与安全` / `Sync & Safety`） | 未绑定时置顶一键加入串（`agy-join://v1/...`）与家庭口令绑定卡、免 PIN 网页认领链接、本地防篡改自检状态、Health Doctor 健康体检，以及折叠区内的外发审计日志、30 天旧会话归档与退出抹除 |

- **Sidecar 实时简栏胶囊门控 (`sidecar://` Liveness Rule)**: Only emit the clickable aux-pane pill when the `agy-family-control/monitor` sidecar (`配额简栏`) is confirmed enabled and running (fresh `sidecar-heartbeat.json` within 90s). Never emit a dead `sidecar://` link when the sidecar is stopped — invoke `mcp_agy-family-control_fc_panel` instead:

  ```markdown
  [家庭配额面板](sidecar://agy-family-control/monitor/)
  ```

## 3. 跨平台一键切号、2.x IDE 共存与实时防串账隔离 (OS-Keyring Switching, 2.x IDE & Isolation)

Desktop platforms (`Windows` Credential Manager / `macOS` Keychain / `Linux` Secret Service) support **one-click account switching and `+ Add Account`** (draining `Antigravity` and `language_server` processes cleanly before swapping credentials locally, with zero plaintext emails or tokens written to disk), and headless Linux / Remote-SSH environments degrade cleanly to native host account-menu sign-in. Antigravity 2.x standalone IDE (`state.vscdb`) coexists read-only alongside Desktop & CLI (`agy >= 1.5.28`), and switching immediately purges stale previous-account alerts, boost cards, and drafts.

Security red lines that still apply: never attempt mid-process runtime OAuth hot-swapping, external token export, `.lnk` shortcut tampering, or same-OS-user `--user-data-dir` concurrent logins (which collide on the OS-user-scoped `gemini:antigravity` credential slot).

When the user asks to switch accounts or check current isolation status:

1. Call `mcp_agy-family-control_fc_switch_check` to inspect live Language Server reachability (`lsReachable`), current masked account identity, mode (`authorized` / `restricted` / `personal_bypass`), and peer active leases.
2. Guide them concisely:
   - **桌面一键切号或原生账户菜单**：在左下角切号浮窗或插件「账号」页点击已保存账号一键切换（或点击「+ 添加账号」录入新账号），也可直接通过 Antigravity 官方账户菜单手动切号。
   - **实时 `<2s` 防串账隔离与瞬态清场**：插件通过 `app_storage.json` / 2.x IDE `state.vscdb` 监听 + 本机回环 `GetUserStatus` 双探针在切换瞬间结清旧家庭账号已完成 Step、清空旧提示与草稿，并立即为非家庭个人号写入 `personal_bypass` 时间轴边界并断开家庭 WS（**0 字节外发、零跨号串账、压缩增量不回灌**，陈旧 `>10m` 仅做本机离线刷新）；受限账号需经认证的 LS 身份探针核验后才解除拦截。
   - **同机真并发双开**：如需同时运行两个不同账号，使用独立的本地系统用户或独立容器/WSL2 实例。

## 4. 隐私审计、防篡改自检与一键 Health Doctor (Privacy Audit, Anti-Tamper & Health Doctor)

When the user asks what data leaves their machine, sees a tamper/integrity warning, reports sync/HUD/429 issues, or wants to troubleshoot:

1. Call `mcp_agy-family-control_fc_privacy_audit` or open `mcp_agy-family-control_fc_panel({ tab: "privacy" })` (`绑定与安全` / `Sync & Safety`) — or run `agy-family-control doctor` — to inspect `outbound-audit.jsonl`, check local `integrity-manifest.json` & state seal health, and run **Health Doctor** (checks Node `>= 22.5.0`, LS latency, Protobuf schema health, Hook & Sidecar heartbeats, optional passive-CDP HUD attachment, proxy/cloud reachability, clock offset, sync queue backlog, and local 429/safety classifier enum counts).
2. Confirm every outbound payload and exported Health Doctor diagnostics JSON contains zero raw emails, prompts, code diffs, file paths, Git URLs, OAuth tokens, private domains, or raw session UUIDs.

## 5. 可审查的每周家庭配额效率汇总模板 (`/automation`)

When the user wants a recurring weekly family quota & Swarm efficiency digest:

1. Reference the ready-to-review schedule template bundled with this skill at `skills/family-control/automation-weekly-report.template.json` (uses `"builtin": "schedule"`, `CRON_TZ`, `--reuse-conversation`, and minimal read-only `agent_permissions.access_grants`: `mcp(agy-family-control_fc/quota_status)`, `mcp(agy-family-control_fc/swarm_cost_summary)`, `mcp(agy-family-control_fc/privacy_audit)`).
2. Follow the built-in `/automation` workflow to customize timezone/schedule and save under `~/.gemini/config/sidecars/<sidecar-id>/sidecar.json` ONLY when requested.
3. **NEVER** write `"enabled": true` into `user_config.json` or auto-enable the automation yourself! Always let the user review permissions and enable it manually via:

   [Open Automations Dashboard](sidecar://dashboard)

4. Remind the user that aggregated usage rollups persist safely inside the unified state directory (`%LOCALAPPDATA%\agy-family-control\state\` on Windows, `~/Library/Application Support/agy-family-control/state/` on macOS, or `~/.local/state/agy-family-control/` on Linux), shared cleanly across Antigravity Desktop, IDE, and `agy` CLI. Old `>30d` conversations can be archived reversibly (`archived: true` via MCP App `绑定与安全` / `Sync & Safety` tab collapsible tools) or cleaned via official `agy conversations compact` without losing quota history.
