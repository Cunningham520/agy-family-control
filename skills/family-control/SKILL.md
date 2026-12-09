---
name: family-control
description: >-
  Query family and small-team Antigravity quota budgets (5h rolling and 7d weekly pace windows, AI Credits lock, and active Swarm leases), run compliant Windows pre-switch account safety checks, inspect the local zero-knowledge outbound privacy audit log, and schedule weekly family quota summaries. Use when the user asks about remaining quota, daily burn pace, switching accounts safely, outbound privacy audit, or weekly family usage reports.
---

# Family Quota & Guardrail Control (`family-control`)

Use this skill to answer natural-language family or team quota questions, run pre-switch safety checks on Windows, surface the native UI dashboard or sidecar pill, inspect local outbound privacy logs, and configure recurring weekly efficiency summaries.

## 1. Querying Family Quota, Weekly Pace, and Swarm Leases

When the user asks about remaining 5-hour or 7-day quota, daily burn pace, AI Credits protection, or whether another family member is running a heavy workload:

1. Call the `agy-family-control` MCP server tools (prefixed `mcp_agy-family-control_fc_*`, such as opening or querying the family quota dashboard/status tool exposed by server key `fc`).
2. Summarize the key operational signals concisely:
   - **5-Hour Rolling Windows** (`3p-5h`, `gemini-5h`, etc.): remaining percentage, allocated vs. burst sub-budget, and exact reset countdown.
   - **7-Day Weekly Pace Autopilot** (`weeklyPaceSummary`): current pace status (`untouched`, `early`, `steady`, `fast`, or `surplus`), safe daily budget fraction, and projected days left before reset.
   - **AI Credits Protection (`Zero-Credit-Burn`)**: confirm whether paid `availablePromptCredits` / `availableFlowCredits` anti-deduction lock is active before any bucket hits `0%`.
   - **Cooperative Leases**: highlight any active peer `heavy_goal` or `heavy_swarm` leases on the shared account so the user avoids `429 RESOURCE_EXHAUSTED` collisions.

## 2. Surfacing the Native UI Views

- **MCP App View (Primary UI — Desktop & IDE)**: Invoking the dashboard MCP tool (`mcp_agy-family-control_fc_*`) renders the interactive theme-adaptive MCP App view inline in chat, while the `Family Control` global full-page view (left sidebar) and `aux_pane` right sidebar remain available automatically when the plugin is enabled.
- **Desktop Sidecar Battery Pill (Optional Aux Pane)**: When the `agy-family-control/monitor` UI plugin sidecar is enabled in Antigravity Desktop and opening the live auxiliary battery panel helps the user, emit a single clickable pill on its own line:

  ```markdown
  [Family Quota Panel](sidecar://agy-family-control/monitor/)
  ```

## 3. Running Compliant Windows Pre-Switch Account Safety Checks

Never attempt runtime credential hot-swapping, `.lnk` shortcut tampering, or same-OS-user `--user-data-dir` concurrent logins (which collide on the single Windows Credential Manager `gemini:antigravity` slot and cause Chimera credential corruption).

Before the user switches Antigravity accounts:

1. Run the `mcp_agy-family-control_fc_*` pre-switch safety check tool (or verify local state) across all three readiness gates:
   - **Local Conversation Idle Check**: `RUN_STATE_RUNNING === 0` across top-level sessions AND child subagent / Swarm worker sessions (`parentConversationId`, `.system_generated/swarm/members.json`, and `conversation_summaries.db` `not_fully_idle`).
   - **Local Presence Lock Check**: zero active lock files under `%USERPROFILE%\.gemini\antigravity\presence\*.lock`.
   - **Shared Account Lease Check**: zero active peer `heavy_goal` / `heavy_swarm` leases on the target family account.
2. Recommend the appropriate compliant tier:
   - **Tier 1 (Default — Official Sign-Out / Sign-In)**: Once all pre-flight checks are green, instruct the user to sign out and sign back in through the official Antigravity account menu. Confirm `canRecordQuota` identity verification after login. Note that switching to a non-family personal Google account immediately enters **Air-Gapped Personal Bypass Mode** (zero collection, zero heartbeats).
   - **Tier 2 (Concurrent Dual-Account Isolation)**: If the user needs two accounts running simultaneously on one Windows PC, guide them to use a separate Windows local OS user account or an isolated WSL2 instance for `agy` CLI.
   - **Tier 3 (Opt-In Local Cold Vault Swap)**: Disabled by default; only runs locally when explicitly opted in and `tasklist` confirms zero running `Antigravity.exe`, `language_server*.exe`, and `agy.exe` processes.

## 4. Inspecting the Local Outbound Privacy Audit Log

When the user asks what data leaves their machine or wants to verify zero-knowledge privacy:

1. Direct them to the MCP App **Privacy Audit** tab or inspect `%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl` (when requested by the user).
2. Confirm that every outbound payload contains only irreversible `HMAC-SHA256` blind identifiers, coarse integer quota counters, and `AES-256-GCM` (`v1.<iv>.<ciphertext_tag>`) E2EE blobs—never prompts, responses, code diffs, file paths, Git URLs, plaintext/masked emails, OAuth tokens, hostnames, raw session UUIDs, or personal-account bypass status.

## 5. Scheduling Weekly Family Quota Summaries (`/automation`)

When the user asks for recurring weekly efficiency reports or local disk cleanup guidance:

1. Activate or recommend `/automation` (following the built-in `automation` skill) to schedule a local weekly Sunday evening check that summarizes:
   - 7-day pool utilization and unused `surplus` before weekly reset;
   - Context cache efficiency (`cache_read_tokens / input_tokens`);
   - High-burn `/swarm` or `/goal` tree rollups stored in `${PLUGIN_DATA}`.
2. Remind the user that because aggregated usage rollups persist safely inside `${PLUGIN_DATA}` (`%USERPROFILE%\.gemini\antigravity\plugin_data\agy-family-control\`), they can reclaim disk space safely anytime using official `agy conversations compact` or `agy conversations clean --older-than 30d` without losing historical quota accounting.
