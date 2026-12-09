---
name: family-control
description: >-
  查询家庭组与小团队 Antigravity 实时配额余量（6 档多色告警、不自动降档、不统计 Flow 额度、防拼车账实对账）、配置输入框配额与仅本地上下文/速率显示、发起或参与过半民主临时提额表决、使用 6 人端到端加密家庭群聊、执行 Windows 合规切号预检及审阅本机零知识外发隐私审计日志。支持中英双语（默认简体中文，可一键自由切换中文 / EN）。Use when the user asks in Chinese or English about Antigravity quota, 6-tier usage alerts, composer HUD settings, majority-vote quota overrides, E2EE family chat, safe account switching, or outbound privacy audits.
---

# 家庭配额与护栏控制 (`family-control` · 默认中文 / Bilingual `zh-CN` & `EN`)

Use this skill to answer natural-language family or team quota questions (defaulting to Simplified Chinese unless the user asks in English), run Windows pre-switch safety checks, surface the native bilingual UI dashboard or sidecar pill, inspect local outbound privacy logs, and configure recurring weekly efficiency summaries.

## 1. 查询家庭实时配额、7 天匀速领航与群智租约 (Querying Quota, Pace & Swarm Leases)

When the user asks about remaining 5-hour or 7-day quota, daily burn pace, AI Credits protection, or whether another family member is running a heavy workload:

1. Call the `agy-family-control` MCP server tools (`mcp_agy-family-control_fc_quota_status` or `mcp_agy-family-control_fc_panel` exposed by server key `fc`).
2. Summarize the key operational signals concisely in the user's language (defaulting to Simplified Chinese):
   - **5 小时与 7 天滚动窗口** (use human-readable bilingual labels such as Gemini 模型 / Claude & GPT 第三方模型 — never display raw internal bucket keys to users): remaining / used percentage, allocated vs. burst sub-budget, relative reset countdown, and exact local reset clock/date.
   - **7 天周配额匀速领航** (`weeklyPaceSummary`): current pace status (`untouched`, `early`, `steady`, `fast`, or `surplus`), safe daily budget fraction, and projected days left before reset.
   - **6 档多色用量告警（绝不自动降档模型）**：严格按 `L1 充裕 (0-49% 绿) → L2 正常 (50-69% 蓝) → L3 注意 (70-84% 黄) → L4 预警 (85-94% 橙) → L5 告警 (95-99% 红) → L6 已锁定 (100% 玫红)` 提醒，**仅统计 Antigravity 配额，不展示 Flow 额度**，并支持防拼车账实差额对账告警。
   - **输入框底栏行内读数与左下角合规账号切换器**：默认在输入框底栏模型选择器旁以无厚框线行内读数显示当前池余量与**按 `conversationId` 映射、仅留存本机绝不上传**的上下文窗口及 `tok/s` 速率（与 `agy-powertools` 共存时自动紧凑模式隐藏重复上下文/速率）；左下角悬浮双栏账号切换器基于仅本地零凭据 `account-profiles.json` 快照，支持 `5小时 / 周限额` 切换、仅看 Gemini、防窥打码与 4 项实时切号安全预检。
   - **双秘钥零知识网页与过半表决 / 6 人群聊**：家庭共享秘钥可查看当前时刻整体用量、6 席权限与插件装载矩阵及防拼车对账（严格隐藏模型与时段）；主号管理员秘钥额外使用非对称密钥解密各账号模型用量汇总；临时提额申请仅限有 Antigravity 权限成员在网页与本地弹窗同步表决（过半同意即开放），且支持最多 6 人的独立端到端加密家庭群聊。

## 2. 打开三面一体原生面板与中英一键切换 (Surfacing Bilingual Native UI Views)

- **MCP App 三面一体主界面 (Desktop & IDE)**: Invoking `mcp_agy-family-control_fc_panel` renders the interactive theme-adaptive MCP App inline in chat, while the left-sidebar `Family Control` global full-page cabin and right-sidebar `aux_pane` remain available automatically. All views **default to Simplified Chinese (`zh-CN`)** and provide a header **`中文 | EN`** switch that synchronizes across `${PLUGIN_DATA}`.
- **Desktop Sidecar 实时电量栏胶囊 (Optional Aux Pane)**: When the `agy-family-control/monitor` UI plugin sidecar is enabled in Antigravity Desktop and opening the live auxiliary battery panel helps the user, emit a single clickable pill on its own line:

  ```markdown
  [家庭配额面板](sidecar://agy-family-control/monitor/)
  ```

## 3. Windows 三级合规账号切换安全预检 (Compliant Pre-Switch Account Safety Checks)

Never attempt runtime credential hot-swapping, `.lnk` shortcut tampering, or same-OS-user `--user-data-dir` concurrent logins (which collide on the single Windows Credential Manager `gemini:antigravity` slot and cause Chimera credential corruption).

Before the user switches Antigravity accounts:

1. Call `mcp_agy-family-control_fc_switch_check` across all readiness gates:
   - **本机会话空闲校验**: `RUN_STATE_RUNNING === 0` across top-level sessions AND child subagent / Swarm worker sessions (`parentConversationId`, `.system_generated/swarm/members.json`, and `conversation_summaries.db` `not_fully_idle`).
   - **本机活跃文件锁校验**: zero active lock files under `%USERPROFILE%\.gemini\antigravity\presence\*.lock`.
   - **共享号租约防撞车校验**: zero active peer `heavy_goal` / `heavy_swarm` leases on the target family account.
2. Recommend the appropriate compliant tier:
   - **Tier 1 (默认推荐 — 官方原生登出/重登)**: Once pre-flight checks are green, guide the user to sign out and sign back in via the official Antigravity account menu. Switching to a non-family personal Google account immediately enters **私人号物理断连静默直通模式 (Air-Gapped Personal Bypass Mode)** (zero collection, zero heartbeats).
   - **Tier 2 (同机真并发双开)**: Guide the user to use a separate Windows local OS user account or an isolated WSL2 instance for `agy` CLI.
   - **Tier 3 (默认关闭的纯本地全排空冷切)**: Disabled by default; only runs locally when explicitly opted in and `tasklist` confirms zero running `Antigravity.exe`, `language_server*.exe`, and `agy.exe` processes.

## 4. 检查本机零知识外发隐私审计日志 (Local Outbound Privacy Audit)

When the user asks what data leaves their machine or wants to verify zero-knowledge privacy:

1. Call `mcp_agy-family-control_fc_privacy_audit` or direct them to the MCP App **隐私与云同步 (Sync & Privacy)** tab (`%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl`).
2. Confirm that every outbound payload contains only irreversible `HMAC-SHA256` blind identifiers, coarse integer quota counters, and `AES-256-GCM` (`v1.<iv>.<ciphertext_tag>`) E2EE blobs—never prompts, responses, code diffs, file paths, Git URLs, plaintext/masked emails, OAuth tokens, hostnames, raw session UUIDs, or personal-account bypass status.

## 5. 配置每周家庭配额效率汇总 (`/automation`)

When the user asks for recurring weekly efficiency reports or local disk cleanup guidance:

1. Activate or recommend `/automation` (following the built-in `automation` skill) to schedule a local weekly Sunday evening check summarizing 7-day pool utilization, unused `surplus` before weekly reset, context cache hit ratio (`cache_read_tokens / input_tokens`), and high-burn `/swarm` tree rollups stored in `${PLUGIN_DATA}`.
2. Remind the user that because aggregated usage rollups persist safely inside `${PLUGIN_DATA}` (`%USERPROFILE%\.gemini\antigravity\plugin_data\agy-family-control\`), they can reclaim disk space safely anytime using official `agy conversations compact` or `agy conversations clean --older-than 30d` without losing historical quota accounting.
