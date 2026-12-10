<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Slate Instrument Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>Windows-native zero-knowledge family quota control, real-time account switch isolation, fair governance &amp; 6-layer anti-tamper integrity for Antigravity</strong></p>
  <p><em>v0.5.1 · Windows 10/11 x64 Native Plugin · Zero-Friction Switch Isolation · Pre-Enrolled E2EE Roster (3-Char Masked Emails, Permissions &amp; Tags) · Fair Restricted-Admin Enforcement · 6-Layer Anti-Tamper</em></p>

  <p>
    <a href="./README.zh-CN.md"><img src="https://img.shields.io/badge/文档-简体中文%20README-2563EB?style=flat-square" alt="Chinese README" /></a>
    <a href="./CHANGELOG.md"><img src="https://img.shields.io/badge/Version-v0.5.1-10B981?style=flat-square" alt="Version v0.5.1" /></a>
    <a href="#6-windows-quickstart--cloudflare-self-hosting"><img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0078D4?style=flat-square" alt="Platform Windows x64" /></a>
    <a href="#4-architecture--native-surfaces"><img src="https://img.shields.io/badge/Antigravity-Native%20Plugin%20%2B%20MCP%20App-0EA5E9?style=flat-square" alt="Antigravity Plugin" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#63-self-hosted-cloudflare-hub-workers--d1--do"><img src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1%20%2F%20DO%20(%3C1%25%20Free)-F38020?style=flat-square" alt="Cloudflare Workers + D1/DO" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./CHANGELOG.md">Changelog</a> · <a href="./PRIVACY.md">Privacy Whitepaper</a> · <a href="./SECURITY.md">Security Policy</a></p>
</div>

**v0.5.1 security update** · Dashboard credential rotation preserves account identifiers, encrypted records and enrolled devices. Private rooms use per-member keys. Use **Refresh room keys** in the members panel for existing rooms or after changing devices.

---

## Why `agy-family-control`?

Google One AI Pro / Ultra family groups share a **single combined 5-hour rolling pool + 7-day weekly quota pool** inside Antigravity—with zero official per-member governance. Real family groups repeatedly hit five structural pain points:

1. **All-or-Nothing Shared Pool**: Official settings expose no per-member limits or usage breakdown. One heavy run can exhaust the 5-hour window or trigger an unexpected multi-day weekly lockout for the entire family.
2. **Runaway `/swarm` & Cache-Regression Spikes**: Multi-agent fan-out, unattended `/goal` loops, or scheduled cron jobs can drain the shared pool in minutes without burn-rate visibility or runway ETA.
3. **Silent Paid AI Credit Overages**: When free pool capacity hits zero and overages are enabled, long agent loops can silently burn paid Prompt Credits at high multipliers.
4. **Privacy vs. Transparency Tension**: Family members want fair pool coordination without exposing personal emails, repository paths, prompts, code, or off-hours personal-account coding—and without awkward group-chat callouts.
5. **Google Play 12-Month Cross-Family Cooldown & Renewal Bookkeeping**: Removing a member without checking their join date can lock them out of joining another Google family group for 12 months, while renewal dates and cost splits live in ad-hoc spreadsheets.

> **Platform & Scope**: `agy-family-control` is a **Windows-native Antigravity plugin** (Windows 10 21H2+ / Windows 11 x64). It works **100% offline out of the box** and optionally syncs via a self-hosted **Cloudflare Workers + Durable Objects + D1** hub running well within the Cloudflare Free Tier (`< 1%` daily usage). It tracks Antigravity model quotas and paid Prompt Credits only (**Flow Credits excluded**) and **never auto-downgrades** your selected model.

---

## 1. Visual Preview

> All screenshots use zero-PII synthetic demo data. Every UI surface supports instant `中文 / EN` toggling and Dark / High-Contrast Light themes ("Slate Instrument").

### Zero-Knowledge Dual-Key Web Console (Dark / Light)

| Dark Slate Instrument (1440×900) | High-Contrast Light Theme (1440×900) |
| :---: | :---: |
| ![Web Console Dark Preview](./assets/preview-web-dark.png) | ![Web Console Light Preview](./assets/preview-web-light.png) |
| *28-segment precision gauges, binding bucket & dual reset timestamps, 180s cooperative leases, 6-seat permissions matrix, member lifecycle & one-click `agy-join://` onboarding* | *One-click high-contrast light dashboard with zero external CDNs and strict `default-src 'none'` CSP* |

### Native Three-Mode MCP App & Optional Passive-CDP Composer HUD

| Native Three-Mode MCP App (100% Zero-CDP) | Optional Inline Composer HUD & Account Switcher (Passive Loopback CDP) |
| :---: | :---: |
| ![MCP App Three-Mode Cockpit](./assets/preview-mcp-app.png) | ![Antigravity Inline Composer HUD & Account Switcher](./assets/preview-host-hud.png) |
| *Self-contained zero-CDN bundle powering the left `global` full-screen view, right `aux_pane` ("Family Quota Control"), and inline chat cards* | *Passively attaches only when local loopback `DevToolsActivePort` is already open; live `isAttached` visibility and explicit disable toggle* |

---

## 2. What's New & Flagship Capabilities in `v0.5.0`

### 2.0 Six Major Upgrades in `v0.5.0`
- **Zero-Friction Account Switching & `<2s` Real-Time Switch Isolation**: Aligned with Antigravity's native mid-conversation account switching—removed active-conversation switch blockers, `120s` cooldown locks, the 24-hour `presence/*.lock` false-positive bug, and false `lsReachable` offline reports. A dual-probe watcher (`fs.watch` on `app_storage.json` + local loopback `GetUserStatus` with 0 outbound traffic) flushes prior family steps on switch, writes an immediate pessimistic `local_bypass` boundary at `min(appStorageMtimeMs, nowMs)`, drops family WebSocket sync on non-family accounts, and fixes mid-conversation compaction misattribution.
- **Pre-Enrolled E2EE Family Roster (3-Char Masked Emails + Multi-Service Permissions + Custom Tags on Web & Plugin)**: Admins can enroll family seats before members install the plugin with `maskEmailPrefix3` (`ale***@example.com`, short-local-part safe), explicit `✅ Yes / ⛔ No` permissions (`Antigravity AI`, `Google One`, `YouTube Premium`, `Gemini Pro / Ultra`, `Play Family`), and up to 8 custom tags—all encrypted inside `e2ee_profile_blob` v2 with Family Shared Key (**0 plaintext email and 0 plaintext masked email in D1**). Synced in real time to both Web Console and the MCP App **Family** view via `GET /api/v1/agent/roster` and `ROSTER_UPDATED` WebSocket frames with live install/online/integrity badges.
- **Usage-Linked "Authorized Yet Uninstalled" Reconciliation Alerts**: Combines official pool drops, reported usage totals, Antigravity permissions, and live plugin status—showing a calm pending-install hint when the pool is untouched, and a quantitative breakdown (`officialUsed% / reported% / unattributed%`) explicitly listing **Antigravity-authorized members without the plugin installed** (plus offline/tampered suspects) whenever unattributed drain occurs.
- **Absolute Fairness — Restricted Admin Decoupling & Public Violation Ledger (`0004`)**: Decouples `role = 'admin'` from `access_policy` so admins can set themselves to `restricted` (0% quota, excluded from override-vote denominators) without losing Web Console admin login or `access_login_hash`. Any restricted usage attempt or recorded consumption by a restricted admin triggers identical 0-token blocking and append-only `policy_violation_alerts` visible across Web & Plugin to all family members.
- **Streamlined Button-First Plugin UI (MCP App & Sidecar HUD)**: Removed switch-preflight essays, Tier 1/2/3 cards, Tier 3 unlock button, Sidecar 4-check blocking modal, and member-side `reportingPaused` bypass toggle. Organized into 5 crisp tabs (`Quota` · `Family` · `Account` · `Chat & Votes` · `Setup & Security`) with concise verb+object buttons and a collapsible low-frequency tools drawer.
- **6-Layer Anti-Tamper & Integrity Hardening (`<0.3ms` Hook Overhead)**: (L1) build-time `integrity-manifest.json` (`clientBuildHash` + per-file SHA-256, minified zero-sourcemap bundles); (L2) DPAPI-derived `K_seal` HMAC-SHA256 seals on `quota-state.json` & `config.json` verified in `<0.3ms` by `hook-runner.mjs`; (L3) strict family-roster precedence over `personalAccountBlindIds`; (L4) `attestNonce` + monotonic signed `hookSeq` liveness proofs; (L5) honest-peer cross-reconciliation; and (L6) admin-managed `expectedClientHashes` whitelist distinguishing outdated versions from modified plugin builds.

### 2.1 Zero-Knowledge Dual-Key E2EE & Hardened Trust Model (`B-01`–`B-04`)
- **Dual-Key Separation of Privilege**:
  - **Family Passkey (`PBKDF2-HMAC-SHA256` 600k + `HKDF-SHA256`)**: Derives domain-separated `K_blind`, `K_e2ee`, and `K_sess` locally; never leaves the Windows machine. Sealed via **CurrentUser DPAPI** (`stdin`-only secret transfer + in-process non-extractable `CryptoKey` cache) in Win32 Credential Manager (`agy-family-control:vault:<familyId>`). Members see total pool health, anti-pooling reconciliation, votes, slot queue, and encrypted chat—without spying on peers' model choices or schedules.
  - **Owner Admin Key (ECDH P-256 `s1.*` Sealed-Box)**: Only the family manager locally decrypts per-account model breakdowns (`owner_sealed_model_usage_v2`, multi-device safe without cross-machine overwrites).
- **Per-Member ECDH Room Keys & Filtered WebSockets**: Private chat rooms wrap random AES-256-GCM room keys individually per member (`chat_room_key_wraps`) and rotate `key_version` on member removal; `FamilyHubDO` tags WebSocket connections by `acct:<blindId>` and `policy:` so restricted/non-member clients never receive unauthorized frames.
- **Device↔Seat Principal Binding & Rate Limiting**: `device_bound_accounts` enforces Ed25519 device-to-seat ownership on every Agent API call (`403 device_account_mismatch` on spoofing). Six-digit Member PINs use `PBKDF2-SHA256` (100k iterations) with 5-attempt 15-minute lockouts (`pin_lockouts`). All dashboard and agent endpoints enforce edge rate limits (`RL_DASHBOARD`, `AGENT_RATE_LIMITER`, `ENROLL_RATE_LIMITER`) plus optional `REQUIRE_CLOUDFLARE_ACCESS_EDGE=true` dual-layer Zero Trust.
- **True Physical Silence on Personal Accounts**: Switching to a personal, school, or work Google account runs a zero-telemetry blinded probe (`POST /api/v1/agent/identity-probe`) and immediately air-gaps sync—**0 collection, 0 heartbeats, 0 outbound bytes**—then automatically recovers when switching back to a family account.

### 2.2 Unified 6-Tier Alerts, EWMA Burn-Rate ETA, Paid Prompt Credits Hard-Lock & 6-Event Native Hooks
- **Single Source of Truth 6-Tier Spec (`50 / 70 / 85 / 95 / 100%`)**:

  | Tier | Used % | Color | Behavior |
  | :---: | :---: | :---: | :--- |
  | **`L1 Plenty`** | `0% – 49%` | Emerald (`#10B981`) | Normal operation, 7-day pace guidance & prompt cache savings badge |
  | **`L2 Normal`** | `50% – 69%` | Sky (`#0EA5E9`) | Steady consumption |
  | **`L3 Notice`** | `70% – 84%` | Amber (`#EAB308`) | Highlights binding bucket (5h vs 7d) & EWMA runway ETA |
  | **`L4 Warning`** | `85% – 94%` | Orange (`#F97316`) | Zero-context `user_markdown` banner, non-focus-stealing Windows Toast & Gemini fallback hint |
  | **`L5 Critical`** | `95% – 99%` | Red (`#EF4444`) | Near exhaustion (`<=1%` arms Zero-Credit-Burn lock); `PreToolUse` escalates to `force_ask` (bypasses Always Allow) |
  | **`L6 Locked`** | `100%` | Crimson (`#BE123C`) | 0-Token gentle intercept at turn start with instant exits: switch personal / request grant / wait for reset |

- **Paid Prompt Credits Hard-Lock (`B-14c` / `B-22`)**: Tracks `availablePromptCredits` & `monthlyPromptCredits` (Flow Credits excluded). On `<=1%` free pool or unexpected Prompt Credits drop, blocks immediately on **any `invocationNum >= 0`** (`ZERO_CREDIT_BURN_HARD_LOCK`), while normal soft personal budgets still allow mid-turn completion (`1..9`) to prevent half-edited code.
- **All 6 Native Antigravity Lifecycle Hooks**: `SessionStart`, `PreInvocation`, `PreToolUse` (covers `swarm|invoke_subagent|run_workflow|schedule` with `force_ask`), **`PostToolUse`** (real 180s cooperative lease `acquire`/`renew`), `PostInvocation` (runaway loop fuse), and `Stop` (`fullyIdle` zero-polling delta sync + `release`)—paired with a `< 500 bytes` `rules/AGENTS.md` rule so agents pre-check quota before heavy `/swarm` fan-outs.
- **Accurate Dual-Bucket Accounting & Dynamic Calibration**: Fixes Protobuf `tag 5` (`cacheReadTokens` never misbilled as thinking), reports both 5h and weekly buckets per step, computes rolling-median dynamic `pool_calibrations` (6–30 samples, `>20%` outlier rejection, `>10%` cross-device conflict pause), syncs the 2026-12 official `price_catalog` with local `provisional_priced` repricing, normalizes 5-minute reset jitter with a 10-min / 2-round reconciliation grace period, and chunks offline batches strictly under `52 KiB`.

### 2.3 E2EE Family Lifecycle Ledger & Soft-Governance Suite (`v0.4.0` Flagship)
- **Complete Member Lifecycle**: `active | paused | expired` soft-removal frees the 6-seat cap and atomically revokes devices, sessions, enrollment codes, and pending votes while preserving historical rollups—backed by last-admin protection, two-step owner transfer, and `family_key_versions` key rotation.
- **12-Month Google Play Cooldown Tracker**: Stores member join dates inside an E2EE ledger blob, calculates the **12-month cross-family cooldown unlock date**, and displays a mandatory pre-removal warning referencing Google Play's 12-month family-switching rule.
- **Renewal & Cost-Splitting Ledger**: E2EE tracking for monthly/annual renewal cycles, custom split weights/amounts, paid flags, and automatic `T-7 / T-3 / T-1` neutral reminders.
- **Family Covenant Card & Soft-Diplomacy Templates**: Shared E2EE **Family Covenant** visible on onboarding (including Google One pitfall tips such as two individual AI Pro plans not stacking in one family group), plus `"private-first, group-second"` non-shaming bilingual templates and a **One-Click Copy Zero-PII Status Card** for chat apps.

### 2.4 Zero-PII External Notifications (Generic Webhook + Telegram Bot) & Windows Toast
- **Strictly Generic Webhook (`generic`) + Telegram Bot (`telegram`)**: Dispatched asynchronously by your self-hosted Cloudflare Worker/DO with strict **HTTPS-only SSRF protection** (blocks loopback/RFC1918/link-local/metadata IPs) and per-event cooldown deduplication.
- **Guaranteed Zero-PII Payloads**: Emits event enums, rounded percentages, reset timestamps, anonymous counts, and dashboard root URL only—**never emails, plaintext nicknames, prompts, paths, IPs, or chat messages**.
- **5 Actionable Event Feeds + Renewals**: New override vote, vote decided, pool threshold crossed, reconciliation / burn-rate alert, **Quota Window Reset ("Back Online")**, and renewal reminders (`T-7/T-3/T-1`).
- **Non-Intrusive Windows Desktop Alerts**: Prefers non-focus-stealing **Windows WinRT Toast**, with a hardened DPI-aware Win32 fallback popup (default focus on `Later` / `CancelButton`, auto-closes on external decision), DND quiet hours, 1-hour focus mute, and a per-bucket/lease reminder bell.

### 2.5 Slot Queue, One-Click Onboarding, Health Doctor & Native MCP Power-Ups
- **Slot Queue**: Reserve heavy `/swarm` or overnight `/goal` slots and send polite `gracePeriodSec` handoff requests without killing peers' runs.
- **Zero-Build Family Onboarding**: Pre-built GitHub Release zip + `SHA256SUMS.txt` + SLSA attestation + `scripts/install-from-release.ps1`, one-click **`agy-join://v1/...` join string & QR code**, PIN-less Web seat-claim handoff links via `app.openLink()`, and best-effort `RefreshMcpServers` hot-reload.
- **One-Click Health Doctor**: Audits Node runtime, local LS latency, Protobuf schema health, Hook & Sidecar heartbeats, optional HUD passive-CDP `isAttached` status, proxy & cloud sync health, clock offset, and outbound queue depth—with **one-click Redacted Diagnostics JSON export**.
- **Deep Native Antigravity Extensions**: Read-only MCP Resource `family-control://quota/current` (+ UI resource `ui://family-control/app.html`), **7 model-visible tools** (`panel`, `quota_status`, `switch_check`, `privacy_audit`, `budget_preflight`, `swarm_cost_summary`, `lease_manage`) + **30 `visibility: ["app"]` UI-private tools** (`37` tools total), `app.sendMessage()` one-click `/compact` & background weekly report (`target: "new"`), pure-SVG Swarm tree cost breakdown, local-only 429 / safety-classifier attribution, prompt cache savings (`$` USD / `¥` CNY), reversible `>30d` conversation archiving (`UpdateConversation`), and a reviewable `/automation` weekly report schedule template.

---

## 3. Architecture Transparency (Honest Passive-CDP Disclosure)

We maintain strict transparency between the **native core plugin** and the **optional inline HUD layer**:

| Layer | Mechanism | Uses CDP? | Modifies `.lnk` / Touches Credentials? | Behavior When Unavailable / Disabled |
| :--- | :--- | :---: | :---: | :--- |
| **Core Plugin** (MCP App "Family Quota Control" · Sidecar "Quota Strip" · 6 Hooks · LS Connect RPC) | 100% native Windows user-space; `127.0.0.1` CSRF Connect HTTP+JSON; Win32 DPAPI vault | **No (100% Zero-CDP)** | **No** | Every core capability (monitoring, guardrails, voting, chat, ledger, switch preflight, Health Doctor, webhooks) runs natively |
| **Optional Composer HUD** (`sidecars/monitor/composer-hud-bridge.mjs`) | Passively attaches only to an already-open local loopback `DevToolsActivePort` to render the inline composer meter & switcher popover | **Yes (passive loopback only)** | **No (zero `.lnk` edits, zero V8 debuggers, zero OAuth/cookies)** | Live `isAttached` badge visible in Sidecar & Health Doctor with explicit disable toggle; silently degrades with zero feature loss |

---

## 4. Architecture & Native Surfaces

```mermaid
flowchart TB
    subgraph WinUser["Windows 10/11 Standard User-Space (Zero UAC · Zero SYSTEM Services · Zero WFP Drivers)"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI Host"]
            LS["Local Language Server · 127.0.0.1 Connect RPC (<15ms Quota & Prompt Credits)"]
            Logs["Local Logs & Read-Only DB · transcript.jsonl · swarm metadata · lock-free SQLite snapshot"]
            NativeUI["Native Surfaces · Three-Mode MCP App (Family Quota Control) · Sidecar (Quota Strip)"]
            OptHUD["Optional Enhancement · Passive Loopback CDP Composer HUD (toggleable · live isAttached)"]
        end

        subgraph Plugin["agy-family-control Native Plugin (%USERPROFILE%/.gemini/config/plugins/agy-family-control)"]
            Hooks["6 Lifecycle Hooks + rules/AGENTS.md (DPAPI-HMAC seals · hookSeq liveness · Fail-Open exit 0)"]
            Core["Core Engine (packages/core) · <2s Switch Watcher · 6-Tier Spec · Integrity Manifest · E2EE Ledger"]
            Sidecar["Monitor Sidecar · Heartbeat Gate · WinRT Toast · Hardened Win32 Fallback · Reminder Bell"]
            Crypto["Zero-Knowledge Gateway · DPAPI stdin · PBKDF2/HKDF · AES-256-GCM+AAD · ECDH · outbound-audit.jsonl"]
            MCP["Local stdio MCP Server (fc) · family-control://quota/current · Preflight Tools & MCP App"]
        end

        LS <-->|"Direct 127.0.0.1"| Core
        Logs -->|"Safe newline boundary + RO snapshot"| Core
        Hooks <-->|"PLUGIN_DATA state & heartbeats"| Core
        Core <--> Sidecar
        Core <--> MCP
        MCP <--> NativeUI
        Sidecar <--> NativeUI
        Sidecar -.->|"Only if local debug port open & enabled"| OptHUD
        Core --> Crypto
    end

    subgraph BypassGate["Personal vs. Family Air-Gap"]
        Probe{"Zero-Telemetry Probe: Matched Enrolled Family Blind ID?"}
        Silent["Non-Family Personal Account · True Physical Silence (0 Collection · 0 Heartbeats · 0 Outbound Bytes)"]
    end

    Crypto --> Probe
    Probe -->|"No"| Silent

    subgraph CFCloud["Self-Hosted Cloudflare Zero-Knowledge Hub (Workers + DO + D1 · Free Tier <1%)"]
        SubUI["Web Console (agy.example.com) · Dual-Mode Auth · RL_DASHBOARD · Strict CSP · Local WebCrypto"]
        SubAPI["Agent API (agy-api.example.com) · Ed25519 + Roster & Violation APIs · Nonce Defense · Per-Device RL"]
        DO["FamilyHubDO (SQLite DO) · ROSTER/VIOLATION WS · Usage-Linked Uninstalled Alerts · 180s Leases · 5m alarm"]
        D1[("Cloudflare D1 (0001..0005) · Zero Plaintext Email · Zero IP · Fair Violation Ledger · Key Continuity")]
        Notify["Zero-PII Async Alerts · Generic Webhook & Telegram Bot (HTTPS SSRF Guard · Cooldown Dedupe)"]
    end

    Probe -->|"Yes · Optional HTTP CONNECT Proxy"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <-->|"5-min Idempotent Batch Flush"| D1
    DO --> Notify
```

---

## 5. Monorepo Layout

Built with pure TypeScript and Node.js `>= 22.5.0` built-in `node:sqlite` + WebCrypto (**zero native C++ build dependencies**):

| Path | Responsibility & Outputs |
| :--- | :--- |
| `packages/core` | Core runtime & crypto engine: `<15ms` LS Connect client (accurate `lsReachable`), `<2s` real-time switch watcher & pessimistic `local_bypass` timeline isolation, fixed compaction attribution, `maskEmailPrefix3` & E2EE Profile v2, DPAPI-HMAC (`K_seal`) state seals & `integrity-manifest.json` checker, 6-tier `QUOTA_TIER_SPEC`, EWMA ETA, Prompt Credits hard-lock, E2EE ledger, ECDH room keys, proxy & Health Doctor. |
| `packages/hooks` → `dist/hooks/` | 6-event Lifecycle Hooks runner (`hook-runner.mjs`, `sync-detached.mjs`, minified zero-sourcemap): `<0.3ms` state HMAC verification, `active-identity.json` switch awareness, monotonic `hookSeq` liveness, role-agnostic restricted blocking + violation reporting, `PreToolUse` `force_ask`, and `PostToolUse` 180s leases. |
| `packages/mcp-app` → `dist/mcp-app/` | Local stdio MCP Server (`server.mjs`, short key `fc`) & streamlined 5-tab zero-CDN MCP App (`app.html`, `aux_pane` title "Family Quota Control"): real-time Family roster & permissions (`ui_get_roster`), uncluttered account view, usage-linked uninstalled-plugin alerts, fair violation feed, integrity status & collapsible maintenance drawer. |
| `packages/cf-hub` | Self-hosted Cloudflare zero-knowledge hub: dual-subdomain `Host`-isolated Worker, `FamilyHubDO`, D1 migrations (`0001`–`0005`, adding `policy_violation_alerts`, device integrity columns & credential-rotation key continuity), `GET /api/v1/agent/roster` & `POST /api/v1/agent/violation`, restricted-admin decoupling, `expectedClientHashes` whitelist, zero-PII Generic/Telegram webhooks, and dark/light responsive Web Console. |
| `sidecars/monitor` | Lightweight Windows desktop sidecar: `sidecar.json` ("Quota Strip"), `main.mjs` (`app_storage.json` live switch probe, 30s heartbeat, reminders, DND), `win32-toast.mjs`, `win32-vote-popup.mjs`, and streamlined optional passive-CDP `composer-hud-bridge.mjs` / `composer-hud-client.js` (no blocking switch modal). |
| `rules/` & `skills/` | `< 500 bytes` plugin rule `rules/AGENTS.md`, bilingual skill `skills/family-control/SKILL.md`, and reviewable `automation-weekly-report.template.json`. |
| `scripts/` | `generate-integrity-manifest.mjs` (`integrity-manifest.json` & `clientBuildHash` generator), `install-from-release.ps1`, `setup-cloudflare.ps1`, `backup-d1.ps1` & `verify-backup.mjs`, `check-oss-clean.mjs` (6-rule OSS privacy gate), and `test-ops.test.mjs`. |

---

## 6. Windows Quickstart & Cloudflare Self-Hosting

> **Requirements**: Windows 10 (21H2+) or Windows 11 (x64), Node.js `>= 22.5.0` (Node 24 LTS recommended: `winget install OpenJS.NodeJS.LTS`), Antigravity `2.38+`.

### 6.1 End-Users (Family Members): Zero-Build Release Install (Recommended)

No Git or `pnpm` needed. Downloads `agy-family-control-win-x64.zip` + `SHA256SUMS.txt` from GitHub Releases, verifies SHA-256 strictly, validates via `agy.exe plugin validate --strict`, and attempts best-effort MCP hot-reload:

```powershell
# Install latest verified Windows release bundle
powershell -ExecutionPolicy Bypass -File .\scripts\install-from-release.ps1 -Force

# Or pin a specific release tag (e.g. v0.5.1)
powershell -ExecutionPolicy Bypass -File .\scripts\install-from-release.ps1 -Version v0.5.1 -Force
```

> Offline installation from pre-downloaded release files is also supported:
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\scripts\install-from-release.ps1 -AssetZipPath .\agy-family-control-win-x64.zip -ChecksumsPath .\SHA256SUMS.txt -Force
> ```

### 6.2 Developers: Build & Install from Source

```powershell
# Requires pnpm >= 10
pnpm install
pnpm build
pnpm typecheck
pnpm test
node ./scripts/check-oss-clean.mjs

# Zero-privilege install/upgrade (excludes preview-*.png, bundles uninstall.ps1, attempts MCP hot-reload)
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Force
```

Uninstall cleanly (preserves `${PLUGIN_DATA}` and local audit logs by default):

```powershell
# Standard uninstall (keeps local state & keys)
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"

# Full purge including local data and Win32 CredMan vault slots (strictly agy-family-control:vault:* only)
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1" -PurgeData -PurgeCredentials
```

### 6.3 Self-Hosted Cloudflare Hub (Workers + D1 + DO)

Local-only offline mode works immediately after install with zero outbound traffic. To enable 2–6 member family sync, run the interactive setup wizard:

```powershell
# Choose between two deployment modes:
#   (A) lightweight — Dual-Key E2EE + high-entropy DASHBOARD_ADMIN_TOKEN (Cloudflare Access optional)
#   (B) enterprise  — Mandatory Cloudflare Access Edge OIDC/OTP (REQUIRE_CLOUDFLARE_ACCESS_EDGE=true)
powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
```

The wizard runs `wrangler whoami` preflight, creates D1, renders your git-ignored `packages/cf-hub/wrangler.jsonc` (with `RL_DASHBOARD` bound), applies migrations `0001`–`0005`, deploys the Worker **before** uploading secrets, and pipes 256-bit CSPRNG secrets directly from RAM (`SERVER_ACCESS_PEPPER`, `EPHEMERAL_RL_SECRET`, `DASHBOARD_ADMIN_TOKEN`).

D1 backup & automated SQLite integrity verification:

```powershell
# Exports remote D1 to .local-ops/backups/, writes .sha256, and verifies PRAGMA integrity_check & foreign_key_check
powershell -ExecutionPolicy Bypass -File .\scripts\backup-d1.ps1
```

---

## 7. Documentation Index

| Document | Description |
| :--- | :--- |
| [README.zh-CN.md](./README.zh-CN.md) | 简体中文旗舰说明文档与快速上手指南 (Simplified Chinese README & Quickstart) |
| [CHANGELOG.md](./CHANGELOG.md) | Full release history (`v0.5.1`, `v0.5.0`, `v0.4.0`, `v0.3.0`, `v0.2.0`, `v0.1.0`) |
| [PRIVACY.md](./PRIVACY.md) | 12-category zero-exfiltration denylist, true personal-account physical silence, local audit log & self-erase |
| [SECURITY.md](./SECURITY.md) | Private vulnerability disclosure, threat model (6-layer anti-tamper integrity, device-seat binding, PIN lockout, ECDH rooms, SSRF guard, honest passive-CDP disclosure) & SLSA provenance |
| [docs/01-整体可行性与风险合规审核报告.md](./docs/01-整体可行性与风险合规审核报告.md) | User-space architecture feasibility, Win32 CredMan boundary analysis, Cloudflare Free Tier math & ToS compliance |
| [docs/02-需求机制优化与Antigravity原生增强方案.md](./docs/02-需求机制优化与Antigravity原生增强方案.md) | Baseline PRD & native Antigravity enhancement spec (PRD v2.2 with v0.5.0 evolution specs) |
| [docs/03-功能构建蓝图与技术架构规格书.md](./docs/03-功能构建蓝图与技术架构规格书.md) | Engineering spec: plugin manifests, Hooks ProtoJSON contracts, dual-track scanner, §5.6 v0.5.0 roster/fairness/integrity & Cloudflare topology |
| [audit/](./audit/) | Independent security, native mechanism, privacy & build verification audit reports (`01`–`06`) |

---

## 8. Compliance Red Lines & Disclaimers

> **Strict Non-Negotiable Compliance Boundaries (Zero Tolerance)**
> 1. **Zero OAuth / Cookie Extraction**: Never extracts, exports, proxies, or cloud-hosts Google OAuth tokens or browser cookies.
> 2. **Zero Proxy / Account Pooling**: No OpenAI/Anthropic reverse proxy gateways, account rotation pools, or commercial resale routing.
> 3. **Zero Internal SQLite Mutation**: Never writes to Antigravity's internal SQLite session databases (prevents `Invalid thought signature` corruption).
> 4. **Zero `auto wakeup` Timer Gaming**: Never sends automated dummy prompts after 5-hour resets to artificially start cooldown windows.
> 5. **Zero Remote Session Killing & Zero Auto-Downgrades**: Never terminates another family member's running session remotely and never silently downgrades your chosen model.

- **Unofficial Community Project**: Independently developed under the MIT License; not affiliated with, endorsed by, or sponsored by Google LLC or Cloudflare, Inc.
- **Intended Scope**: Designed for legitimate Google One family groups (up to 6 family members with distinct Google emails; **sharing a single Google email across multiple people is not supported**) or consenting developer teams with transparent UI state disclosure.
- **Estimation Notice**: API-equivalent cost figures, prompt cache savings, burn-rate ETAs, and offline reset estimates are heuristic approximations and do not represent official Google billing.
