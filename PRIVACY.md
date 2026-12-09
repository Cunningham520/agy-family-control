# Zero-Knowledge Privacy Whitepaper (`PRIVACY.md`)

`agy-family-control` (`v0.4.0`) is engineered from first principles around **Zero-PII**, **Client-Side Dual-Key End-to-End Encryption (E2EE)**, and **Verifiable User Sovereignty**. Even if your self-hosted Cloudflare D1 database were dumped in full, neither an external attacker nor the server operator can recover member emails, workspace paths, prompts, code, family renewal finances, chat messages, or personal-account activity.

---

## 1. Zero Telemetry to Maintainers Guarantee

- **100% Offline Air-Gapped Default**: Immediately after installing on Windows, the plugin operates in **Local-Only Mode**. It makes **zero** external network requests—all `<15ms` quota ring monitoring, EWMA burn-rate ETA calculations, Paid Prompt Credits hard-locks, 429/safety-classifier local attribution, and Tier-1 pre-switch safety checks run strictly on `127.0.0.1` against your local Antigravity Language Server and `${PLUGIN_DATA}`.
- **Zero Maintainer Beacons**: This codebase contains **no analytics, no crash telemetry, no remote feature flags, and no automatic update pings** to the project authors or any third-party CDN. Network synchronization activates **only** if you explicitly enroll the device against your own self-hosted Cloudflare Worker URL.
- **Transparent Local Architecture**: The core plugin (MCP App, Monitor Sidecar, Lifecycle Hooks, LS RPC) is 100% native zero-CDP. The optional Composer HUD enhancement (`sidecars/monitor/composer-hud-bridge.mjs`) passively attaches only to an already-open local loopback `DevToolsActivePort` solely for inline UI overlay when available, transmits zero network data, never modifies `.lnk` shortcuts, and never reads credentials or cookies.

---

## 2. The 12-Category Zero-Exfiltration Denylist

Both the client outbound validator (`packages/core/src/schemas.ts`) and the server ingress validator enforce closed `z.strictObject()` schemas. The following **12 categories of sensitive data are physically excluded** from ever leaving your Windows machine (and equally excluded from LLM-visible MCP tool results and external webhooks):

| # | Forbidden Category | Concrete Examples Blocked by Design | Technical Enforcement Layer |
| :---: | :--- | :--- | :--- |
| **1** | **Prompts & User Inputs** | `USER_INPUT` chat messages, slash command arguments, editor selections | Zero-retention line parser extracts only numeric token counters & step metadata; text nodes are discarded immediately. |
| **2** | **AI Responses & Reasoning** | `PLANNER_RESPONSE` text, `thinking` chains, tool call arguments & outputs | Never parsed into state objects or queued records. |
| **3** | **Source Code, Diffs & Raw Errors** | Workspace code snippets, terminal logs, raw exception messages / stack traces | Only fixed status enums are permitted; free-text error strings are banned to prevent path/token leakage in stack traces. |
| **4** | **Workspace Names & File Paths** | `cwd`, `projectName`, `workspacePaths`, `brain/<uuid>` filesystem paths | No path or project fields exist in any outbound schema. |
| **5** | **Git Identity & Repository Metadata** | `.git/config` remote URLs, branch names, commit SHAs/messages, `user.email` | The plugin never reads workspace directories or `.git` folders. |
| **6** | **Plaintext or Masked Google Emails** | `alice@example.com` or partially masked `al***@example.com` | Normalized in local RAM, hashed via `HMAC-SHA256(K_blind, email)` into a 64-hex blind ID, then zeroed in memory. Local `accountProfiles` are stripped from LLM-visible MCP responses. |
| **7** | **OAuth Credentials & Session Tokens** | `gemini:antigravity` refresh/access/ID tokens, `jetski` tokens, LS CSRF tokens | Credentials are never read, transmitted, backed up to cloud storage, or shared across machines. |
| **8** | **Browser / WebView Cookies** | Electron `Network\Cookies`, `Local Storage`, `CF_Authorization` cookies | Sync uses standalone `Ed25519` request signatures, completely isolated from browser cookie jars. |
| **9** | **OS Username, Hostname & Hardware IDs** | `%USERNAME%`, `C:\Users\<user>`, `COMPUTERNAME`, MAC addresses, `MachineGuid` | Devices use a random per-enrollment `UUIDv4` and `Ed25519` keypair; custom device nicknames are E2EE encrypted. |
| **10** | **Client Public IP & Geolocation Logs** | `CF-Connecting-IP` D1 columns, Cloudflare Workers `invocation_logs` | `wrangler.jsonc.example` sets `"invocation_logs": false`; D1 contains zero IP or region columns. |
| **11** | **Raw Local Session UUIDs** | Raw `conversationId` directory UUIDs under `.gemini/antigravity/brain/` | Transformed locally via `HMAC-SHA256(device_pseudonym_key, "agy-event-v2\0" \|\| ...)` before local queueing. |
| **12** | **Personal Non-Family Account Activity** | Token usage, active hours, switch frequency, or `non_family_bypass` status flags | Zero-telemetry `identity-probe` followed by true physical disconnect when a non-family Google account is active. |

---

## 3. Data Visibility Matrix: Local vs. Envelope vs. E2EE Ciphertext

| Data Tier | Exact Fields | Visible Locally on Your PC | Visible to Cloudflare Worker / D1 | Visible to Family Members Holding `Family Passkey` | Visible to Owner Admin Key Only |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Local-Only State** | `${PLUGIN_DATA}/local-state.db` checkpoints, `quota-state.json`, `account-profiles.json`, local 429/safety-classifier enum counts, `outbound-audit.jsonl` | Yes | **Never Sent** | **Never Sent** | **Never Sent** |
| **Minimal Quota Envelope** | `familyId`, random `deviceId`, 64-hex `accountBlindId`, `bucketId` (`3p-5h`, `3p-weekly`, etc.), minute-floored `occurredMinuteMs`, `windowResetAtMs`, `totalTokens`, `costMicroUsd`, `remainingPpm`, `promptCredits` deltas | Yes | Anonymous IDs & integers only (enables 180s leases, slot queue & dynamic calibration) | Aggregated pool health & budgets | Yes |
| **Family Shared E2EE (`AES-256-GCM`)** | Member display nickname, device label, lease workload note, override request reason, **E2EE Family Lifecycle Ledger** (join date / 12-month cooldown / renewal & cost-split ledger), **Family Covenant Card** (`e2eeCovenantBlob`), family name | Yes | **Opaque Ciphertext Only** (`v1.<iv>.<ct_tag>` + strict AAD) | Decrypted locally in WebCrypto / MCP App | Yes |
| **Per-Member ECDH Room E2EE** | Private chat room keys (`chat_room_key_wraps`) & encrypted chat messages (`chat_messages`) | Room Members | **Opaque Ciphertext Only** | **Only authorized members of that room** | Only if room member |
| **Owner Sealed-Box (`ECDH P-256 s1.*`)** | Multi-device per-account model breakdown summaries (`owner_sealed_model_usage_v2`) | Own PC | **Opaque Ciphertext Only** | **Not Decodable** | Decrypted locally by Owner Admin Key |

---

## 4. Personal Account Bypass Guarantee (Zero-Telemetry Probe & Physical Silence)

When a family member signs out of a shared family Google account and signs into a personal, school, or work Google account on the same Windows PC:

1. If the personal account hash is pre-registered locally, `PersonalBypass` triggers offline with **0 network packets**.
2. Otherwise, the client sends only a minimal zero-telemetry identity probe (`POST /api/v1/agent/identity-probe` carrying only the blinded `accountBlindId`—no quota sample and no usage events).
3. On `accountMatched: false`, synchronization **physically stops immediately**—any open WebSocket closes, `Stop` hooks enqueue zero usage events, and **zero `"non_family_bypass"` heartbeat packets are transmitted**. From the server's perspective, a member working on a personal account is **100% indistinguishable from a powered-off computer**.
4. When the user later switches back to their enrolled family Google account, `SessionStart` / local storage fingerprint change detection triggers a lightweight identity probe and automatically restores family sync and guardrails without leaking any prior personal activity.

---

## 5. Zero-PII External Notifications (Generic Webhook & Telegram Bot)

When a family administrator opts into external notifications via `Generic Webhook` (`generic`) or `Telegram Bot` (`telegram`):

- Payloads contain **strictly** event enums (e.g., `vote_requested`, `vote_decided`, `pool_threshold`, `reconciliation_alert`, `quota_reset`, `renewal_reminder`), rounded percentages, reset timestamps, anonymous counts, and the Dashboard root URL.
- **Zero PII ever leaves the Worker**: no emails, no plaintext nicknames, no prompt snippets, no repository paths, no IP addresses, and no encrypted or decrypted chat content.

---

## 6. Local Transparency Audit (`outbound-audit.jsonl`) & Right to Erasure

### 6.1 Verify Every Outbound Byte Yourself
Every payload sent by the client passes through a single choke-point (`packages/core/src/outbound-auditor.ts`) that logs the exact serialized JSON, byte length, destination URL, HTTP status, and local timestamp to:

```text
%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl
```

- Automatically rotates at `5 MiB × 2` files under your local Windows user profile.
- Supports **Dry-Run Preview Mode** (`dryRun: true`) and **One-Click Pause Reporting** (keeping transparent heartbeat visibility without uploading usage events).
- **Health Doctor** exports strictly **redacted diagnostics JSON** verified to contain zero emails, paths, keys, or secrets.

### 6.2 Complete Remote Self-Erase & Cryptographic Shredding
1. **Signed Atomic Cloud Deletion**: At any time, a member can invoke `DELETE /api/v1/agent/self-erase` signed by their local `Ed25519` device key. The Worker atomically purges the device's contributions across all `0001`–`0003` tables (`usage_events`, `usage_rollups_daily`, `devices`, `device_bound_accounts`, `enrollment_codes`, `owner_sealed_model_usage`, `owner_sealed_model_usage_v2`, `chat_messages`, `quota_grant_votes`, `family_member_identities`, and `FamilyHubDO` live state). If the remote call fails, the local vault is preserved so you can retry (unless you explicitly confirm `forceLocalOnly`).
2. **Cryptographic Shredding**: Running `uninstall.ps1 -PurgeData -PurgeCredentials` permanently deletes `${PLUGIN_DATA}`, local audit logs, and all `agy-family-control:vault:*` entries in Win32 Credential Manager (never touching Antigravity's own `gemini:antigravity` credential). Destroying the `Family Passkey` and `Owner Admin Key` renders any historical `AES-256-GCM` / `ECDH` ciphertext in cloud backups permanently unrecoverable.
