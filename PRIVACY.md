# Zero-Knowledge Privacy Whitepaper (`PRIVACY.md`)

`agy-family-control` is engineered from first principles around **Zero-PII**, **Client-Side End-to-End Encryption (E2EE)**, and **Verifiable User Sovereignty**. Even if your self-hosted Cloudflare D1 database were dumped in full, neither an external attacker nor the server operator can recover member emails, workspace paths, prompts, code, or personal-account activity.

---

## 1. Zero Telemetry to Maintainers Guarantee

- **100% Offline Air-Gapped Default**: Immediately after running `install.ps1`, the plugin operates in **Local-Only Mode**. It makes **zero** external network requests—all `<15ms` quota ring monitoring, 7-day pace calculations, AI Credits hard-locks, and Tier-1 pre-switch safety checks run strictly on `127.0.0.1` against your local Antigravity Language Server and `${PLUGIN_DATA}`.
- **Zero Maintainer Beacons**: This codebase contains **no analytics, no crash telemetry, no remote feature flags, and no automatic update pings** to the project authors or any third-party CDN. Network synchronization activates **only** if you explicitly enroll the device against your own self-hosted Cloudflare Worker URL.

---

## 2. The 12-Category Zero-Exfiltration Denylist

Both the client outbound validator (`packages/core/src/schemas.ts`) and the server ingress validator enforce closed `z.strictObject()` schemas. The following **12 categories of sensitive data are physically excluded** from ever leaving your Windows machine:

| # | Forbidden Category | Concrete Examples Blocked by Design | Technical Enforcement Layer |
| :---: | :--- | :--- | :--- |
| **1** | **Prompts & User Inputs** | `USER_INPUT` chat messages, slash command arguments, editor selections | Zero-retention line parser extracts only numeric token counters & step metadata; text nodes are discarded immediately. |
| **2** | **AI Responses & Reasoning** | `PLANNER_RESPONSE` text, `thinking` chains, tool call arguments & outputs | Never parsed into state objects or queued records. |
| **3** | **Source Code, Diffs & Raw Errors** | Workspace code snippets, terminal logs, raw exception messages / stack traces | Only fixed status enums are permitted; free-text error strings are banned to prevent path/token leakage in stack traces. |
| **4** | **Workspace Names & File Paths** | `cwd`, `projectName`, `workspacePaths`, `brain/<uuid>` filesystem paths | No path or project fields exist in any outbound schema. |
| **5** | **Git Identity & Repository Metadata** | `.git/config` remote URLs, branch names, commit SHAs/messages, `user.email` | The plugin never reads workspace directories or `.git` folders. |
| **6** | **Plaintext or Masked Google Emails** | `alice@example.com` or partially masked `al***@example.com` | Normalized in local RAM, hashed via `HMAC-SHA256(K_blind, email)` into a 64-hex blind ID, then zeroed in memory. |
| **7** | **OAuth Credentials & Session Tokens** | `gemini:antigravity` refresh/access/ID tokens, `jetski` tokens, LS CSRF tokens | Credentials are never transmitted, backed up to cloud storage, or shared across machines. |
| **8** | **Browser / WebView Cookies** | Electron `Network\Cookies`, `Local Storage`, `CF_Authorization` cookies | Sync uses standalone `Ed25519` request signatures, completely isolated from browser cookie jars. |
| **9** | **OS Username, Hostname & Hardware IDs** | `%USERNAME%`, `C:\Users\<user>`, `COMPUTERNAME`, MAC addresses, `MachineGuid` | Devices use a random per-enrollment `UUIDv4` and `Ed25519` keypair; custom device nicknames are E2EE encrypted. |
| **10** | **Client Public IP & Geolocation Logs** | `CF-Connecting-IP` D1 columns, Cloudflare Workers `invocation_logs` | `wrangler.jsonc.example` sets `"invocation_logs": false`; D1 contains zero IP or region columns. |
| **11** | **Raw Local Session UUIDs** | Raw `conversationId` directory UUIDs under `.gemini/antigravity/brain/` | Transformed locally via `HMAC-SHA256(device_pseudonym_key, "agy-event-v2\0" || ...)` before local queueing. |
| **12** | **Personal Non-Family Account Activity** | Token usage, active hours, switch frequency, or `non_family_bypass` status flags | True physical disconnect when a non-family Google account is active (zero packets, zero heartbeats). |

---

## 3. Data Visibility Matrix: Local vs. Envelope vs. E2EE Ciphertext

| Data Tier | Exact Fields | Visible Locally on Your PC | Visible to Cloudflare Worker / D1 | Visible to Family Members Holding `Family Passkey` |
| :--- | :--- | :---: | :---: | :---: |
| **Local-Only State** | `${PLUGIN_DATA}/local-state.db` checkpoints, `quota-state.json`, outbound audit log | Yes | **Never Sent** | **Never Sent** |
| **Minimal Quota Envelope** | `familyId`, random `deviceId`, 64-hex `accountBlindId`, `bucketId` (`3p-5h`, etc.), minute-floored `occurredMinuteMs`, `windowResetAtMs`, `totalTokens`, `costMicroUsd`, `remainingPpm` | Yes | Anonymous IDs & integers only (enables 180s lease locks & budget math) | Yes |
| **E2EE Ciphertext (`AES-256-GCM`)** | Member display nickname, device label, per-model 4-token breakdown (`in`, `out`, `cacheRead`, `cacheWrite`), lease workload note, override request reason | Yes | **Opaque Ciphertext Only** (`v1.<iv>.<ct_tag>` bound with strict AAD) | Decrypted locally in browser WebCrypto / MCP App |

---

## 4. Personal Account Bypass Guarantee (True Physical Silence)

When a family member signs out of a shared family Google account and signs into a personal, school, or work Google account on the same Windows PC:

1. The local probe computes `HMAC-SHA256(K_blind, email)` in memory and detects that the hash does not match an enrolled family account.
2. Synchronization **physically stops immediately**—any open WebSocket closes, `Stop` hooks enqueue zero usage events, and **zero `"non_family_bypass"` heartbeat packets are transmitted**.
3. From the Cloudflare server's perspective, a member coding on their personal account is **100% indistinguishable from a powered-off computer**, protecting personal work schedules and side projects from intra-family observation.

---

## 5. Local Transparency Audit (`outbound-audit.jsonl`) & Right to Erasure

### 5.1 Verify Every Outbound Byte Yourself
Every payload sent by the client passes through a single choke-point (`packages/core/src/outbound-auditor.ts`) that records the exact serialized JSON, byte length, destination URL, and timestamp to:

```text
%LOCALAPPDATA%\agy-family-control\audit\outbound-audit.jsonl
```

- Automatically rotates at `5 MiB × 2` files under your local Windows user profile.
- Supports **Dry-Run Preview Mode** (`dryRun: true`) so you can inspect real generated envelopes in the MCP App **Privacy Audit** tab before ever binding a server.

### 5.2 One-Click Remote Self-Erase & Cryptographic Shredding
1. **Signed Atomic Cloud Deletion**: At any time, a user can trigger `DELETE /api/v1/agent/self-erase` signed by their local `Ed25519` device private key. The Worker atomically purges the device's `usage_events`, `usage_rollups_daily` contributions, `FamilyHubDO` live state, and revokes the device public key.
2. **Cryptographic Shredding**: Running `.\uninstall.ps1 -PurgeData -PurgeCredentials` permanently deletes `${PLUGIN_DATA}`, local audit logs, and all `agy-family-control:vault:*` entries in Win32 Credential Manager. Destroying the `Family Passkey` renders any historical `AES-256-GCM` ciphertext in cloud backups permanently unrecoverable.
