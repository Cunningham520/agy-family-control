---
name: family-control
description: >-
  查询家庭组与小团队 Antigravity v0.4.0 实时配额余量（6 档统一告警、绝不自动降档、仅统计 Antigravity 配额与 Prompt Credits 防扣硬锁、不统计 Flow 额度、防拼车账实对账）、执行重型 `/swarm`/`/goal` 事前预检与 180s 排麦租约管理、发起或参与过半民主临时提额表决、使用 6 人端到端加密家庭群聊与软治理模板、查看家庭生命周期台账与 12 个月冷却期提示、配置零 PII Telegram/Webhook 异步通知、运行一键 Health Doctor 健康体检及 Windows 合规切号预检。支持中英双语（默认简体中文，可一键自由切换中文 / EN）。Use when the user asks in Chinese or English about Antigravity quota, 6-tier alerts, Prompt Credits protection, preflight checks, swarm costs, slot queue, majority-vote overrides, E2EE family chat, family lifecycle ledger & 12-month cooldown, Telegram/Webhook notifications, Health Doctor diagnostics, safe account switching, or outbound privacy audits.
---

# 家庭配额与护栏控制 (`family-control` · `v0.4.0` · 默认中文 / Bilingual `zh-CN` & `EN`)

Use this skill to answer natural-language family or team quota questions (defaulting to Simplified Chinese unless the user asks in English), run preflight checks before heavy `/swarm`/`/goal` work, route users to the right MCP App panel tab, run Windows pre-switch safety checks & Health Doctor diagnostics, inspect local outbound privacy logs, and guide reviewable weekly report automations.

## 1. 查询实时配额、事前预检、燃速预测与排麦租约 (Quota, Preflight, Burn Rate & Slot Queue)

When the user asks about remaining 5-hour or 7-day quota, burn pace, Prompt Credits protection, Swarm cost rollups, or whether another family member is running a heavy workload:

1. Use the appropriate read-only or controlled model-visible MCP tools exposed by server `fc` (`agy-family-control`):
   - `mcp_agy-family-control_fc_quota_status` (or read-only resource `family-control://quota/current`): fast snapshot of 5h & 7d buckets, binding bottleneck bucket, EWMA burn-rate ETA, weekly pace, Prompt Credits status, peer heavy leases, and sync health.
   - `mcp_agy-family-control_fc_budget_preflight`: evaluate `{ model?, workerCount?, estimatedDurationMin? }` before launching heavy `/swarm` (`n >= 3`), `run_workflow`, or `/goal` runs (returns `proceed | caution | defer`, binding bucket, ETA, peer leases, and advisory-only Gemini fallback hint — **never auto-downgrades models**).
   - `mcp_agy-family-control_fc_swarm_cost_summary`: inspect local Swarm tree token/cost rollups & cache savings (zero prompts or file paths).
   - `mcp_agy-family-control_fc_lease_manage`: check or coordinate 180s collision leases (`status | acquire | renew | release`) and the family **Slot Queue (排麦 / 预约)** (`reserve | request_grace` with polite `graceSeconds` handoff).
2. Summarize operational signals concisely in the user's language (defaulting to Simplified Chinese):
   - **双轨窗口与瓶颈桶 (5h & 7d + Binding Constraint)**: Always use human-readable bilingual labels (`Gemini 模型`、`Claude / GPT 第三方模型`、`前沿实验模型` — never display raw internal bucket IDs). Highlight whichever window (5h vs. 7d) is the true binding bottleneck, plus relative countdown and exact local reset time.
   - **6 档统一告警刻度（绝不自动降档模型）**：严格遵循核心单一事实源 `L1 充裕 (0–49% 绿) → L2 正常 (50–69% 蓝) → L3 注意 (70–84% 黄) → L4 预警 (85–94% 橙) → L5 危急 (95–99% 红，免费池 ≤1% 时附「防扣硬锁激活」徽章) → L6 已锁定 (100% 玫红)`。
   - **付费 AI Credits (Prompt Credits) 硬锁**：仅统计 Antigravity 配额与共享 `availablePromptCredits`（**绝不统计或展示 Flow 积分**）。免费池 `≤1%`、检测到 Prompt Credits 非预期下跌、或受限 0 配额账号会在**任意 `invocationNum >= 0`** 立即触发 0-Token 硬锁拦截。
   - **双密钥零知识治理、生命周期台账与外部零 PII 通知**：
     - **家庭共享密钥**可查看当前整体水位、6 席权限与插件矩阵、防拼车账实对账、过半民主临时提额表决（支持撤回与法定人数模式）、6 人独立 E2EE 群聊、**E2EE 家庭生命周期台账与共享公约**（记录入组日期、Google Play **12 个月跨组冷却期**解锁参考日与移出强警示、续费日 `T-7 / T-3 / T-1` 提醒及先私后群软治理中性话术）。
     - **主号管理员密钥**额外通过非对称 ECDH 密封信封解密各账号模型用量汇总，并可配置严格零 PII、带 HTTPS SSRF 防护与冷却抑制的 **Generic Webhook / Telegram** 异步通知（覆盖新投票、表决结果、水位告警、对账异常与窗口重置回血提醒）。
   - **输入框 HUD 诚实说明**：原生生命周期 Hooks、MCP App（`家庭配额控制`）、Sidecar（`配额简栏`）与网页控制台均完全原生运行；可选的输入框底栏行内读数与左下角账号切换器通过**被动回环 `DevToolsActivePort`（可选增强层，绝不修改 `.lnk`、不设 V8 断点、不碰凭据）**附着，并在健康体检与侧栏如实显示附着状态。

## 2. 按意图精准路由 MCP App 标签页与 Sidecar 胶囊 (Tab Routing & Liveness-Gated Pill)

Use `mcp_agy-family-control_fc_panel({ tab })` to open the native theme-adaptive three-surface MCP App (`家庭配额控制`, defaulting to `zh-CN` with one-click `中文 | EN` toggle) directly on the matching tab:

| 用户意图 (User Intent) | 调用参数 (`mcp_agy-family-control_fc_panel`) | 覆盖核心能力 |
| :--- | :--- | :--- |
| 实时配额、燃速、Prompt Credits、Swarm 成本、排麦预约 | `{ tab: "quota" }` | 双窗口水位、瓶颈桶、EWMA ETA、付费点数分栏、缓存省钱、Swarm 成本树与排麦队列 |
| 提额民主投票、告警阈值、夜间静默帽、暂停上报 | `{ tab: "guardrails" }` | 发起/赞成/反对/撤回临时提额投票、长任务水位线、夜间配额帽、一键暂停上报 |
| 家庭群聊、协商错峰、软治理话术 | `{ tab: "chat" }` | 最多 6 人独立 E2EE 群聊（1,000 字上限）与先私后群中性提醒模板 |
| 本地账号列表、合规切号预检、三级切号向导 | `{ tab: "switch" }` | 仅本地零凭据 `account-profiles.json`、4 项切号安全预检与合规切号指引 |
| 隐私审计、云同步绑定、台账/公约摘要、健康体检、旧会话归档 | `{ tab: "privacy" }` | 一键加入串（`agy-join://v1/...`）、免 PIN 网页认领链接、生命周期台账与公约摘要、**Health Doctor 健康体检**（导出零 PII 诊断 JSON）、外发审计日志及 30 天以上旧会话可逆归档 |

- **Sidecar 实时简栏胶囊门控 (`sidecar://` Liveness Rule)**: Only emit the clickable aux-pane pill when the `agy-family-control/monitor` sidecar (`配额简栏`) is confirmed enabled and running (fresh `${PLUGIN_DATA}/sidecar-heartbeat.json` within 90s). Never emit a dead `sidecar://` link when the sidecar is stopped — invoke `mcp_agy-family-control_fc_panel` instead:

  ```markdown
  [家庭配额面板](sidecar://agy-family-control/monitor/)
  ```

## 3. Windows 三级合规账号切换安全预检 (Compliant Pre-Switch Safety Checks)

Never attempt runtime credential hot-swapping, `.lnk` shortcut tampering, or same-OS-user `--user-data-dir` concurrent logins (which collide on the single Windows Credential Manager `gemini:antigravity` slot and cause Chimera credential corruption).

Before the user switches Antigravity accounts:

1. Call `mcp_agy-family-control_fc_switch_check` across all readiness gates:
   - **本机会话空闲校验**: `RUN_STATE_RUNNING === 0` across top-level sessions AND child subagent / Swarm worker sessions (`parentConversationId`, `.system_generated/swarm/members.json`, and `conversation_summaries.db` `not_fully_idle`).
   - **本机活跃文件锁校验**: zero live-PID lock files under `%USERPROFILE%\.gemini\antigravity\presence\*.lock`.
   - **共享号租约防撞车校验**: zero active non-own peer `heavy_goal` / `heavy_swarm` leases on the target family account (distinguishing `targetMode: "personal" | "family"` and flagging `storageUnverified` honestly).
2. Recommend the compliant tier:
   - **Tier 1 (默认推荐 — 官方原生登出/重登)**: Sign out and back in via the official Antigravity account menu. Switching to a personal non-family account enters **私人号物理断连静默直通模式 (Air-Gapped Personal Bypass Mode)** with zero telemetry; switching back to a family account recovers automatically via zero-telemetry `identity-probe`.
   - **Tier 2 (同机真并发双开)**: Use a separate Windows local OS user account or an isolated WSL2 instance for `agy` CLI.
   - **Tier 3 (默认关闭的纯本地全排空冷切)**: Disabled by default; requires explicit opt-in and `tasklist` confirming zero running `Antigravity.exe`, `language_server*.exe`, and `agy.exe` processes.

## 4. 隐私审计与一键 Health Doctor 健康体检 (Privacy Audit & Health Doctor)

When the user asks what data leaves their machine, reports sync/HUD/429 issues, or wants to troubleshoot:

1. Call `mcp_agy-family-control_fc_privacy_audit` or open `mcp_agy-family-control_fc_panel({ tab: "privacy" })` to inspect `%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl` and run **Health Doctor** (checks Node `>= 22.5.0`, LS latency, Protobuf schema drift health, Hook & Sidecar heartbeats, optional passive-CDP HUD attachment, proxy/cloud reachability, clock offset, sync queue backlog, and local 429/safety classifier enum counts).
2. Confirm every outbound payload and exported Health Doctor diagnostics JSON contains zero raw emails, prompts, code diffs, file paths, Git URLs, OAuth tokens, private domains, or raw session UUIDs.

## 5. 可审查的每周家庭配额效率汇总模板 (`/automation`)

When the user wants a recurring weekly family quota & Swarm efficiency digest:

1. Reference the ready-to-review schedule template bundled with this skill at `skills/family-control/automation-weekly-report.template.json` (uses `"builtin": "schedule"`, `CRON_TZ`, `--reuse-conversation`, and minimal read-only `agent_permissions.access_grants`: `mcp(agy-family-control_fc/quota_status)`, `mcp(agy-family-control_fc/swarm_cost_summary)`, `mcp(agy-family-control_fc/privacy_audit)`).
2. Follow the built-in `/automation` workflow to customize timezone/schedule and save under `~/.gemini/config/sidecars/<sidecar-id>/sidecar.json` ONLY when requested.
3. **NEVER** write `"enabled": true` into `user_config.json` or auto-enable the automation yourself! Always let the user review permissions and enable it manually via:

   [Open Automations Dashboard](sidecar://dashboard)

4. Remind the user that aggregated usage rollups persist safely inside `${PLUGIN_DATA}` (`%USERPROFILE%\.gemini\antigravity\plugin_data\agy-family-control\`), and old `>30d` conversations can be archived reversibly (`archived: true` via MCP App `privacy` tab) or cleaned via official `agy conversations compact` without losing quota history.
