# Zero-Knowledge Privacy Whitepaper (`PRIVACY.md`)

This document describes `agy-family-control` v0.8.2. The family hub stores usage counters, dynamic quota policy thresholds, and pseudonymous identifiers. Personal account usage stays completely out of the family usage queue (0 outbound usage bytes, even when displaying live local quota readings, refreshing stale `>10m` local snapshots, and rendering local profile avatars). The sections below distinguish shared encrypted content, operational metadata and local records.

---

## 1. Zero Telemetry to Maintainers Guarantee

The hub determines online status from the timestamps of conversation steps it already receives. A member with a reported step in the last 30 minutes appears online. Opening the plugin or refreshing quota alone does not count. No additional heartbeat, prompt text or model request is needed. The visible member list checks for updates every 30 minutes.

- **Local mode.** Before enrollment, the plugin can calculate local usage without sending usage events to a family hub. Release checks are separate network requests.
- **Update checks**. Standard installations check the public GitHub Releases redirect on startup and at six-hour intervals with a shared local cache. A release hint in an authenticated sync response can trigger an earlier check. Failed checks can retry after 30 minutes. A click downloads SHA256SUMS.txt and the selected ZIP from GitHub. These requests expose normal network metadata including IP address and user agent to GitHub. They carry no family, account, conversation, or device identifiers. No analytics or crash telemetry is sent.
- **Transparent Local Architecture**: The core plugin (MCP App, Monitor Sidecar, 6 Lifecycle Hooks, Unified CLI, LS RPC) is 100% native zero-CDP. The optional Composer HUD enhancement (`sidecars/monitor/composer-hud-bridge.mjs`) passively attaches **only** to verified Antigravity workbench targets on an already-open local loopback `DevToolsActivePort`, masks all account emails (`maskEmailPrefix3`), allows only validated local `data:image/*;base64` avatars from local `GetUserStatus` (stripping any remote `http(s)://` avatar URLs and internal `credHash` / `refreshHash` fields before CDP push, and hiding avatars/emails under one-click privacy blur), transmits zero network data, never modifies `.lnk` shortcuts, and never reads browser cookies.

---

## 2. The 12-Category Zero-Exfiltration Denylist

Both the client outbound validator (`packages/core/src/schemas.ts`) and the server ingress validator enforce closed `z.strictObject()` schemas. The following **12 categories of sensitive data are physically excluded** from ever leaving your machine (and equally excluded from LLM-visible MCP tool results and external webhooks):

| # | Forbidden Category | Concrete Examples Blocked by Design | Technical Enforcement Layer |
| :---: | :--- | :--- | :--- |
| **1** | **Prompts & User Inputs** | `USER_INPUT` chat messages, slash command arguments, editor selections | Zero-retention line parser extracts only numeric token counters & step metadata; text nodes are discarded immediately. |
| **2** | **AI Responses & Reasoning** | `PLANNER_RESPONSE` text, `thinking` chains, tool call arguments & outputs | Never parsed into state objects or queued records. |
| **3** | **Source Code, Diffs & Raw Errors** | Workspace code snippets, terminal logs, raw exception messages / stack traces | Only fixed status enums are permitted; free-text error strings are banned to prevent path/token leakage in stack traces. |
| **4** | **Workspace Names & File Paths** | `cwd`, `projectName`, `workspacePaths`, `brain/<uuid>` filesystem paths | No path or project fields exist in any outbound schema. |
| **5** | **Git Identity & Repository Metadata** | `.git/config` remote URLs, branch names, commit SHAs/messages, `user.email` | The plugin never reads workspace directories or `.git` folders. |
| **6** | **Plaintext Google Emails (Cloud, Disk & DOM)** | Raw `alice@example.com` in cloud D1, disk state JSON, webhooks, LLM responses, or CDP DOM | Emails are hashed locally via `HMAC-SHA256(K_blind, email)` into a 64-hex `accountBlindId`. Local `account-profiles.json` (including one-way local metadata imported from co-installed `agy-powertools`), `relaunch-job.json`, `pending-add-account.json`, and CDP payloads store **zero raw emails**—at most **prefix-3 masked emails** (`ali***@example.com`, short-local-part safe); family roster display emails are **E2EE-encrypted** inside `e2ee_profile_blob` v2 with `Family Passkey` (0 plaintext and 0 plaintext-masked email in D1). Model-visible MCP tools strip `accountProfiles` completely. |
| **7** | **OAuth Credentials & Session Tokens** | `gemini:antigravity` refresh/access/ID tokens, `jetski` tokens, LS CSRF tokens | Credentials are never transmitted over the network, written to plaintext disk files, backed up to cloud storage, or shared across machines. Local multi-account switching stores per-account backups strictly inside the native OS Keyring (`agy-family-control:account:<profileKey>` in Windows Credential Manager, or service `agy-family-control-account` in macOS Keychain / Linux Secret Service) with deterministic profile-key ownership and `refreshHash` anti-chimera collision verification in transient zeroed memory. |
| **8** | **Browser / WebView Cookies** | Electron `Network\Cookies`, `Local Storage`, `CF_Authorization` cookies | Sync uses standalone `Ed25519` request signatures, completely isolated from browser cookie jars. |
| **9** | **OS Username, Hostname & Hardware IDs** | `%USERNAME%`, `C:\Users\<user>`, `/Users/<user>`, hostname, MAC addresses, `MachineGuid` | Devices use a random per-enrollment `UUIDv4` and `Ed25519` keypair; custom device nicknames are E2EE encrypted. |
| **10** | **Client Public IP & Geolocation Logs** | `CF-Connecting-IP` D1 columns, city/country columns, Cloudflare `invocation_logs` | `wrangler.jsonc.example` sets `"invocation_logs": false`; D1 contains zero IP, city, or region columns. |
| **11** | **Raw Local Session UUIDs** | Raw `conversationId` directory UUIDs under `.gemini/antigravity/brain/` | Transformed locally via `HMAC-SHA256(K_blind / device_pseudonym_key, ...)` into opaque digests (`sessionDigest`) before queueing or watermark checks. |
| **12** | **Personal Non-Family Account Activity** | Token usage, active hours, switch frequency, or `non_family_bypass` status flags | Zero-telemetry `identity-probe` followed by true physical disconnect when a non-family Google account is active. |

---

## 3. Three-Way Local Attribution & Pre-Enrollment Isolation

To keep offline analytics functional without ever leaking personal or pre-enrollment history to a Family Hub, the local scanner (`packages/core/src/transcript-scanner.ts` + `runtime.ts`) enforces strict **3-way attribution**:

| Attribution State | Writes Local `local_hourly_rollups` (Swarm Cost Tree)? | Writes `outbound_events_queue` (Cloud Sync)? | Behavior |
| :--- | :---: | :---: | :--- |
| **`personal_bypass`** (non-family personal/work/school account) | **No** | **No usage reporting (0 bytes)** | Live local LS quota readings, circular `data:image/*` avatars, and `Ultra 20x` / `Ultra 5x` / `Pro` badges render purely locally. Previous family steps can finish syncing during a switch; the account boundary prevents delayed steps from being attributed to another account. |
| **`local_only`** (unenrolled offline mode) | **Yes** | **No (0 bytes)** | Enables local Swarm cost trees and cache savings fully offline while guaranteeing zero queued outbound packets. |
| **`<64-hex accountBlindId>`** (enrolled family seat) | **Yes** | **Yes** | Attributes only steps occurring *after* enrollment and within the active quota window; pre-enrollment personal history is NEVER back-attributed to a newly enrolled family seat. |

---

## 4. Data Visibility Matrix: Local vs. Envelope vs. E2EE Ciphertext vs. Zero-PII Forensics

| Data Tier | Exact Fields | Visible Locally on Your PC | Visible to Self-Hosted Hub (D1 / SQLite) | Visible to Family Members Holding `Family Passkey` | Visible to Owner Admin Key Only |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Local-Only State** | Unified state dir (`local-state.db` incl. `step_fingerprint_owners`, `quota-state.json`, masked `account-profiles.json` with local `data:image/*` avatars & plan tier badges, short-lived `relaunch-job.json` without emails/tokens, local 429/safety-classifier enum counts, `outbound-audit.jsonl`, optional per-family `lan-http/<family-uuid>.origin`, read-only Antigravity 2.x IDE `state.vscdb` & CLI keyring metadata inspection) | Yes | **Never Sent** | **Never Sent** | **Never Sent** |
| **Minimal Quota Envelope** | `familyId`, random `deviceId`, 64-hex `accountBlindId`, `bucketId`, minute-floored `occurredMinuteMs`, `windowResetAtMs`, `totalTokens`, `costMicroUsd`, `remainingPpm`, `promptCredits` deltas, dynamic policy thresholds (`allocatedPpm`, `allocationMode`, `burstMaxPpm`, `elasticFreezeFloorPpm`, `tailBurstMaxPpm`, `tailPoolFloorPpm`, `tailWindowMinutes`), `confirmedPolicyRevision`, `syncCoverage` (`usageThroughAtMs`, `batchComplete`) | Yes | Anonymous IDs & integers only (enables 180s leases, slot queue, dynamic elastic quotas, 5–6 seat integer-ppm sync & per-pool verification) | Aggregated pool health, verification state & dynamic member budgets | Yes |
| **Zero-PII Forensics & Reliability (`0006`–`0008`)** | `forensics_events`, `usage_bucket_high_water` (`MAX()` floors), `K_blind`-salted `session_watermarks`, `forensics_solo_samples` (`$/1%`, solo/full-coverage verified), `pool_calibrations` (auto/prior-cycle/manual USD baseline), `unattributed_ppm` gap isolation, `forensics_drop_snapshots`, `device_version_recovery`, `device_refresh_jobs`, `historical_adjustment_batches`, `usage_rollups_hourly` | Own device metrics & zero-PII 4-factor `"Explain this change"` breakdown | Anonymous `accountBlindId`, salted `sessionDigest`, enums & numeric aggregates ONLY (0 emails, 0 IPs, 0 raw paths/sessions) | Family-wide fairness alerts & neutral peer-sync status (no teammate shaming) | Full drill-down, calibration tuning & idempotent adjustments |
| **Family Shared E2EE (`AES-256-GCM`)** | `e2ee_profile_blob` v2 (nickname, **E2EE `maskEmailPrefix3`**, service permissions, custom tags), device label, lease workload note, override reason, **E2EE Family Lifecycle Ledger** (join date / 12-month cooldown / renewal & cost-split ledger), **Family Covenant Card**, family name | Yes | **Opaque Ciphertext Only** (`v1.<iv>.<ct_tag>` + strict AAD; forward-secret across `family_key_epochs`) | Decrypted locally in WebCrypto / MCP App (revoked members evicted on epoch rotation) | Yes |
| **Per-Member ECDH Room E2EE** | Private chat room keys (`chat_room_key_wraps`) & encrypted chat messages (`chat_messages`, versioned by `key_version`) | Room Members | **Opaque Ciphertext Only** | **Only authorized members of that room** | Only if room member |
| **Owner Sealed-Box (`ECDH P-256 s1.*`)** | Multi-device per-account model breakdown summaries (`owner_sealed_model_usage_v2`) | Own PC | **Opaque Ciphertext Only** | **Not Decodable** | Decrypted locally by Owner Admin Key |

---

## 5. Personal accounts, switching and read-only dashboards

1. A locally recognized personal profile outside the known family roster enters `personal_bypass` without contacting the Family Hub. Local Antigravity status and quota queries may continue.
2. For an unknown login on an enrolled device, `POST /api/v1/agent/identity-probe` carries a blinded account ID and device authentication. No quota sample or usage event is included. A rejected or inconclusive probe pauses family synchronization.
3. A negative roster match closes the family WebSocket and disables reporting and automatic collaboration requests. Requests already delivered before a login change cannot be recalled. Late responses are checked against the current identity generation.
4. Returning to a family seat requires separate authorization for that account on this device. One-click OS-keyring account switching (`Windows` CredMan / `macOS` Keychain / `Linux` Secret Service) drains local `Antigravity` and `language_server` processes before swapping `gemini:antigravity` locally and never transmits credentials over any network. On headless Linux / Remote-SSH sessions without a desktop keyring or GUI binary, switching degrades cleanly to host sign-in guidance. Detection depends on host events and local services; the user can refresh manually, and the local switch target expires after 15 minutes without holding any login credential.
5. Opening the plugin Members tab requests previously authorized family rosters with each family's own device signature. Visible lists refresh every 30 minutes, including in personal mode. This reveals the request time and network metadata to that hub. No current personal identity, quota, or events are included. Account-to-family routing uses local fingerprints in sealed configuration and the OS vault. Other people sharing the same OS profile may see authorized member usage.
6. A user can separately open an authorized read-only dashboard. Each code grants access to one family's aggregate usage for up to 15 minutes. Reissuing or revoking it invalidates the old code. The Hub keeps a keyed digest and expiration. The browser holds viewing codes in memory and verifies an open view every minute. CLI queries use interactive hidden input and do not store the code in host profiles.
7. An administrator can request an update from an authorized device (via WebSocket push on Cloudflare or durable `device_refresh_jobs` claimed via `Ed25519`-signed HTTP on Node/Docker hubs). The Hub retains the latest request ID, device and blinded account scope, timestamps, and 5-state completion status (`queued`, `running`, `completed`, `failed`, `expired`) to match a receipt and enforce cooldowns. Returning to a personal login stops new family requests and fails any in-flight job with `account_switched`. Unanswered requests time out cleanly.

---

## 6. Zero-PII External Notifications (6 Supported Channels)

When a family administrator opts into external notifications via **`generic`**, **`telegram`**, **`feishu`**, **`dingtalk`**, **`wecom`**, or **`discord`**:

- Payloads contain **strictly** event enums (e.g., `vote_requested`, `vote_decided`, `pool_threshold`, `reconciliation_alert`, `quota_reset`, `renewal_reminder`, `forensics_alert`), rounded percentages, reset timestamps, anonymous counts, and the Dashboard root URL.
- **Zero PII ever leaves the Hub**: no emails, no plaintext nicknames, no prompt snippets, no repository paths, no IP addresses, and no encrypted or decrypted chat content.

---

## 7. Local Transparency Audit (`outbound-audit.jsonl`) & Right to Erasure

### 7.1 Verify Every Outbound Byte Yourself
Every payload sent by the client passes through a single choke-point (`packages/core/src/outbound-auditor.ts`) that logs the exact serialized JSON, byte length, destination URL, HTTP status, and local timestamp to:

- **Windows**: `%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl`
- **macOS**: `~/Library/Application Support/agy-family-control/audit/outbound-audit.jsonl`
- **Linux**: `${XDG_STATE_HOME:-~/.local/state}/agy-family-control/audit/outbound-audit.jsonl`

- Automatically rotates at `5 MiB × 2` files under your local user profile.
- Supports **Dry-Run Preview Mode** (`dryRun: true`) and **Health Doctor** strictly **redacted diagnostics JSON** export (verified to contain zero emails, paths, keys, or secrets).

### 7.2 Complete Remote Self-Erase & Cryptographic Shredding
1. **Signed Atomic Cloud Deletion**: At any time, a member can invoke `DELETE /api/v1/agent/self-erase` signed by their local `Ed25519` device key. The Hub atomically purges the device's contributions across all `0001`–`0008` tables (`usage_events`, `usage_rollups_daily`, `usage_rollups_hourly`, `usage_bucket_high_water`, `session_watermarks`, `forensics_events`, `forensics_solo_samples`, `device_version_recovery`, `device_refresh_jobs`, `policy_violation_alerts`, `devices`, `device_bound_accounts`, `enrollment_codes`, `owner_sealed_model_usage`, `owner_sealed_model_usage_v2`, `chat_messages`, `chat_room_key_wraps`, `quota_grant_votes`, `family_member_identities`, and `FamilyHubDO` live state). If the remote call fails, the local vault is preserved so you can retry (unless you explicitly confirm `forceLocalOnly`).
2. **Cryptographic Shredding**:
   - **Windows**: Running `uninstall.ps1 -PurgeData -PurgeCredentials` permanently deletes unified `%LOCALAPPDATA%\agy-family-control\state`, legacy surface `plugin_data` dirs (`antigravity`, `antigravity-cli`, `antigravity-ide`), local audit logs, and scoped `agy-family-control:*` entries in Win32 Credential Manager (never touching Antigravity's own `gemini:antigravity` active credential or co-installed `agy-powertools` credentials).
   - **macOS / Linux**: Running `./scripts/install.sh --uninstall --purge-data` permanently removes the plugin bundle, unified state, and legacy surface directories (and never touches Antigravity's active Keychain / Secret Service login).
   - Destroying the `Family Passkey` and `Owner Admin Key` renders any historical `AES-256-GCM` / `ECDH` ciphertext in cloud backups permanently unrecoverable.
