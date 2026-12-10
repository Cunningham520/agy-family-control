---
name: family-control
description: >-
  查询家庭组与小团队 Antigravity v0.5.0 实时配额余量（6 档统一告警、绝不自动降档、仅统计 Antigravity 配额与 Prompt Credits 防扣硬锁、不统计 Flow 额度、结合用量的有权限未装插件精准警醒）、查看管理员预录入家庭成员脱敏邮箱（前 3 位+后缀）/多服务权限与自定义标签及实时插件在线/防篡改完整性状态、执行重型 `/swarm`/`/goal` 事前预检与 180s 排麦租约管理、发起或参与过半民主临时提额表决、使用 6 人端到端加密家庭群聊与公平违规台账（管理员无权限同样拦截公示）、零阻塞自由切号与 <2s 实时防串账隔离、运行一键 Health Doctor 健康体检及外发隐私审计。支持中英双语（默认简体中文，可一键自由切换中文 / EN）。Use when the user asks in Chinese or English about Antigravity quota, 6-tier alerts, Prompt Credits protection, pre-enrolled family roster & permissions/tags, uninstalled-plugin usage alerts, restricted-admin fairness, anti-tamper integrity checks, preflight checks, swarm costs, slot queue, majority-vote overrides, E2EE family chat, Health Doctor diagnostics, seamless account switching isolation, or outbound privacy audits.
---

# 家庭配额与护栏控制 (`family-control` · `v0.5.0` · 默认中文 / Bilingual `zh-CN` & `EN`)

Use this skill to answer natural-language family or team quota questions (defaulting to Simplified Chinese unless the user asks in English), inspect real-time family roster permissions/tags & uninstalled-plugin usage alerts, run preflight checks before heavy `/swarm`/`/goal` work, route users to the streamlined 5-tab MCP App, verify seamless real-time account switch isolation & anti-tamper integrity, run Health Doctor diagnostics, inspect local outbound privacy logs, and guide reviewable weekly report automations.

## 1. 查询实时配额、家庭成员名册、事前预检与排麦租约 (Quota, Roster, Preflight & Slot Queue)

When the user asks about remaining 5-hour or 7-day quota, burn pace, Prompt Credits protection, family members/permissions, uninstalled-plugin alerts, Swarm cost rollups, or peer heavy workloads:

1. Use the appropriate read-only or controlled model-visible MCP tools exposed by server `fc` (`agy-family-control`):
   - `mcp_agy-family-control_fc_quota_status` (or read-only resource `family-control://quota/current`): fast snapshot of 5h & 7d buckets, binding bottleneck bucket, EWMA burn-rate ETA, weekly pace, Prompt Credits status, peer heavy leases, usage-linked reconciliation, and sync/integrity health.
   - `mcp_agy-family-control_fc_budget_preflight`: evaluate `{ model?, workerCount?, estimatedDurationMin? }` before launching heavy `/swarm` (`n >= 3`), `run_workflow`, or `/goal` runs (returns `proceed | caution | defer`, binding bucket, ETA, peer leases, and advisory-only Gemini fallback hint — **never auto-downgrades models**).
   - `mcp_agy-family-control_fc_swarm_cost_summary`: inspect local Swarm tree token/cost rollups & cache savings (zero prompts or file paths).
   - `mcp_agy-family-control_fc_lease_manage`: check or coordinate 180s collision leases (`status | acquire | renew | release`) and the family **Slot Queue (排麦 / 预约)** (`reserve | request_grace` with polite `graceSeconds` handoff).
2. Summarize operational signals concisely in the user's language (defaulting to Simplified Chinese):
   - **双轨窗口与瓶颈桶 (5h & 7d + Binding Constraint)**: Always use human-readable bilingual labels (`Gemini 模型`、`Claude / GPT 第三方模型`、`前沿实验模型` — never display raw internal bucket IDs). Highlight whichever window (5h vs. 7d) is the true binding bottleneck, plus relative countdown and exact local reset time.
   - **6 档统一告警刻度（绝不自动降档模型）**：严格遵循核心单一事实源 `L1 充裕 (0–49% 绿) → L2 正常 (50–69% 蓝) → L3 注意 (70–84% 黄) → L4 预警 (85–94% 橙) → L5 危急 (95–99% 红，免费池 ≤1% 时附「防扣硬锁激活」徽章) → L6 已锁定 (100% 玫红)`。
   - **付费 AI Credits (Prompt Credits) 硬锁与绝对公平原则**：仅统计 Antigravity 配额与共享 `availablePromptCredits`（**绝不统计或展示 Flow 积分**）。免费池 `≤1%`、检测到 Prompt Credits 非预期下跌、或任意无 Antigravity 权限账号（**含将自己设为 `restricted` 的管理员，绝无特权豁免**）会在**任意 `invocationNum >= 0`** 立即触发 0-Token 硬锁拦截并向全组公开记录公平告警。
   - **家庭成员名册与结合用量的未装插件警醒**：管理员可在成员装插件前预录入邮箱，端到端加密存储前 3 位脱敏邮箱（`ale***@example.com`）、多服务权限（Antigravity AI / Google One / YouTube Premium / Gemini Pro / Play 家庭）与自定义标签，全员均可在网页端与插件「家庭成员」页实时查看在线/安装/防篡改完整性状态；当官方共享池出现未归因下跌时，自动量化对比并精准高亮**有 Antigravity 权限却未装插件的脱敏成员**。
   - **6 层防篡改完整性保护与输入框 HUD 诚实说明**：插件内置构建期 `integrity-manifest.json` 校验、DPAPI-HMAC (`K_seal`) 本地状态印章、家庭名册覆盖 `personalAccountBlindIds` 防伪装、`attestNonce` + `hookSeq` 活性证明及诚实同伴交叉对账。原生 Hooks、MCP App（`家庭配额控制`）、Sidecar（`配额简栏`）与网页控制台 100% 零 CDP；可选的输入框底栏行内 HUD 通过**被动回环 `DevToolsActivePort`（绝不修改 `.lnk`、不设 V8 断点、不碰凭据）**附着，并在侧栏与健康体检中如实显示附着状态。

## 2. 按意图精准路由精简 5 栏 MCP App 与 Sidecar 胶囊 (Tab Routing & Liveness-Gated Pill)

Use `mcp_agy-family-control_fc_panel({ tab })` to open the streamlined, button-first native three-surface MCP App (`家庭配额控制`, defaulting to `zh-CN` with one-click `中文 | EN` toggle) directly on the matching tab:

| 用户意图 (User Intent) | 调用参数 (`mcp_agy-family-control_fc_panel`) | 覆盖核心能力 |
| :--- | :--- | :--- |
| 实时配额、燃速、Prompt Credits、Swarm 成本、排麦预约 | `{ tab: "quota" }` | 双窗口水位、瓶颈桶、EWMA ETA、付费点数、缓存省钱、Swarm 成本树与排麦队列 |
| 家庭成员名册、权限标签、未装插件用量警醒、公平违规动态 | `{ tab: "family" }` | 全组脱敏邮箱（`前3位***@后缀`）、多服务「有/无」权限、自定义标签、实时安装/在线/完整性灯、结合用量的未装插件警醒及全组公开违规记录 |
| 当前账号状态、即时刷新、别名管理与自由切号入口 | `{ tab: "switch" }` | 1 行当前账号状态条（脱敏邮箱 + 归属徽标 + 实时隔离指示）与极简功能按键（无运行中对话阻塞或 Tier 1/2/3 长文案） |
| 家庭加密群聊、临时提额民主投票、护栏参数 | `{ tab: "chat" }`（兼容 `{ tab: "guardrails" }`） | 最多 6 人独立 E2EE 群聊、发起/赞成/反对/撤回临时提额投票、长任务水位与夜间配额帽（已移除普通成员单方面停报逃逸开关） |
| 家庭绑定、防篡改完整性体检、隐私审计与折叠运维工具 | `{ tab: "privacy" }` | 一键加入串（`agy-join://v1/...`）、免 PIN 网页认领链接、本地防篡改自检状态、Health Doctor 健康体检，以及折叠区内的外发审计日志、30 天旧会话归档与退出抹除 |

- **Sidecar 实时简栏胶囊门控 (`sidecar://` Liveness Rule)**: Only emit the clickable aux-pane pill when the `agy-family-control/monitor` sidecar (`配额简栏`) is confirmed enabled and running (fresh `${PLUGIN_DATA}/sidecar-heartbeat.json` within 90s). Never emit a dead `sidecar://` link when the sidecar is stopped — invoke `mcp_agy-family-control_fc_panel` instead:

  ```markdown
  [家庭配额面板](sidecar://agy-family-control/monitor/)
  ```

## 3. 无阻塞自由切号与实时防串账隔离 (Seamless Account Switching & Real-Time Isolation)

Antigravity natively allows switching accounts mid-conversation (active conversations seamlessly continue under the newly signed-in account's quota). **Do NOT tell the user to close running conversations or warn about `presence/*.lock` files.**

Security red lines that still apply: never attempt runtime OAuth credential hot-swapping, `.lnk` shortcut tampering, or same-OS-user `--user-data-dir` concurrent logins (which collide on the OS-user-scoped Win32 CredMan `gemini:antigravity` slot).

When the user asks to switch accounts or check current isolation status:

1. Call `mcp_agy-family-control_fc_switch_check` to inspect live Language Server reachability (`lsReachable`), current masked account identity, mode (`authorized` / `restricted` / `personal_bypass`), and peer active leases.
2. Guide them concisely:
   - **官方原生自由切号**：直接通过 Antigravity 官方右上角账户菜单（或 Sidecar 悬浮切号器的「打开账户菜单」按键）随时切号，无需关闭正在进行的对话。
   - **实时 `<2s` 防串账隔离**：插件通过 `app_storage.json` 文件监听 + 本机回环 `GetUserStatus` 双探针在切换瞬间先结清旧家庭账号已完成 Step，再立即为非家庭个人号写入 `local_bypass` 时间轴边界并断开家庭 WS（**0 字节外发、零跨号串账、压缩增量不回灌**）；切回家庭账号后自动恢复受管同步（受管家庭席位优先级永远高于本地个人白名单）。
   - **同机真并发双开**：如需同时运行两个不同账号，使用独立的 Windows 本地系统用户或独立 WSL2 实例。

## 4. 隐私审计、防篡改自检与一键 Health Doctor (Privacy Audit, Anti-Tamper & Health Doctor)

When the user asks what data leaves their machine, sees a tamper/integrity warning, reports sync/HUD/429 issues, or wants to troubleshoot:

1. Call `mcp_agy-family-control_fc_privacy_audit` or open `mcp_agy-family-control_fc_panel({ tab: "privacy" })` to inspect `%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl`, check local `integrity-manifest.json` & DPAPI-HMAC state seal health, and run **Health Doctor** (checks Node `>= 22.5.0`, LS latency, Protobuf schema drift health, Hook & Sidecar heartbeats, optional passive-CDP HUD attachment, proxy/cloud reachability, clock offset, sync queue backlog, and local 429/safety classifier enum counts).
2. Confirm every outbound payload and exported Health Doctor diagnostics JSON contains zero raw emails, prompts, code diffs, file paths, Git URLs, OAuth tokens, private domains, or raw session UUIDs.

## 5. 可审查的每周家庭配额效率汇总模板 (`/automation`)

When the user wants a recurring weekly family quota & Swarm efficiency digest:

1. Reference the ready-to-review schedule template bundled with this skill at `skills/family-control/automation-weekly-report.template.json` (uses `"builtin": "schedule"`, `CRON_TZ`, `--reuse-conversation`, and minimal read-only `agent_permissions.access_grants`: `mcp(agy-family-control_fc/quota_status)`, `mcp(agy-family-control_fc/swarm_cost_summary)`, `mcp(agy-family-control_fc/privacy_audit)`).
2. Follow the built-in `/automation` workflow to customize timezone/schedule and save under `~/.gemini/config/sidecars/<sidecar-id>/sidecar.json` ONLY when requested.
3. **NEVER** write `"enabled": true` into `user_config.json` or auto-enable the automation yourself! Always let the user review permissions and enable it manually via:

   [Open Automations Dashboard](sidecar://dashboard)

4. Remind the user that aggregated usage rollups persist safely inside `${PLUGIN_DATA}` (`%USERPROFILE%\.gemini\antigravity\plugin_data\agy-family-control\`), and old `>30d` conversations can be archived reversibly (`archived: true` via MCP App `privacy` tab collapsible tools) or cleaned via official `agy conversations compact` without losing quota history.
