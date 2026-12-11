<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Slate Instrument Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>Cross-platform zero-knowledge family quota control, real-time account switch isolation, Zero-PII forensics &amp; fair governance for Antigravity</strong></p>
  <p><em>v0.7.0 · Windows / macOS / Linux · 0-Token <code>/fc</code> Command &amp; Unified CLI · Hardened Zero-Knowledge E2EE &amp; Epoch Forward Secrecy · Zero-PII Server Forensics · Cloudflare Workers or Docker/Node 22 Self-Hosting</em></p>

  <p>
    <a href="./README.zh-CN.md"><img src="https://img.shields.io/badge/文档-简体中文%20README-2563EB?style=flat-square" alt="Chinese README" /></a>
    <a href="./CHANGELOG.md"><img src="https://img.shields.io/badge/Version-v0.7.0-10B981?style=flat-square" alt="Version v0.7.0" /></a>
    <a href="#6-quickstart-windows--macos--linux--self-hosting"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat-square" alt="Platform Windows macOS Linux" /></a>
    <a href="#4-architecture--native-surfaces"><img src="https://img.shields.io/badge/Antigravity-Native%20Plugin%20%2B%20MCP%20App%20%2B%20CLI-0EA5E9?style=flat-square" alt="Antigravity Plugin" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#64-self-hosted-hub-cloudflare-workers--workersdev--docker--node-22"><img src="https://img.shields.io/badge/Self--Host-Cloudflare%20%7C%20Docker%20%7C%20Node%2022-F38020?style=flat-square" alt="Cloudflare or Docker Self-Hosting" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p><strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./docs/04-操作手册-功能介绍与已知限制.md">操作手册 (ZH)</a> · <a href="./CHANGELOG.md">Changelog</a> · <a href="./PRIVACY.md">Privacy Whitepaper</a> · <a href="./SECURITY.md">Security Policy</a> · <a href="./CONTRIBUTING.md">Contributing</a></p>
</div>

**v0.7.0 release highlights** · Cross-OS support (`Windows / macOS / Linux`) with unified state dir & zero-dependency `agy-family-control` CLI, 0-token `/fc` chat command, optional `workers.dev` & Docker/Node 22 SQLite self-hosting, Zero-PII server forensics (`0006_v7_hardening_forensics.sql`), Epoch forward secrecy, auth-gated key envelopes, WebSocket CSWSH & CDP bridge hardening, 6-channel Zero-PII webhooks, and Member Detail Drill-Down in the Web Console.

---

## Why `agy-family-control`?

Google One AI Pro / Ultra family groups share a **single combined 5-hour rolling pool + 7-day weekly quota pool** inside Antigravity—with zero official per-member governance. Real family groups repeatedly hit five structural pain points:

1. **All-or-Nothing Shared Pool**: Official settings expose no per-member limits or usage breakdown. One heavy run can exhaust the 5-hour window or trigger an unexpected multi-day weekly lockout for the entire family.
2. **Runaway `/swarm` & Cache-Regression Spikes**: Multi-agent fan-out, unattended `/goal` loops, or scheduled cron jobs can drain the shared pool in minutes without burn-rate visibility or runway ETA.
3. **Silent Paid AI Credit Overages**: When free pool capacity hits zero and overages are enabled, long agent loops can silently burn paid Prompt Credits at high multipliers.
4. **Privacy vs. Transparency Tension**: Family members want fair pool coordination without exposing personal emails, repository paths, prompts, code, or off-hours personal-account coding—and without awkward group-chat callouts.
5. **Google Play 12-Month Cross-Family Cooldown & Renewal Bookkeeping**: Removing a member without checking their join date can lock them out of joining another Google family group for 12 months, while renewal dates and cost splits live in ad-hoc spreadsheets.

> **Platform & Scope**: `agy-family-control` is a **cross-platform Antigravity plugin** (**Windows 10/11**, **macOS**, and **Linux**). It works **100% offline out of the box** (including offline Swarm cost trees via 3-way attribution) and optionally syncs via your choice of a self-hosted **Cloudflare Workers + Durable Objects + D1** hub (`< 1%` Free Tier; dual-subdomain or optional `workers.dev`) OR a self-hosted **Docker / Node 22 SQLite** server (`packages/server-node`, zero Cloudflare account needed). It tracks Antigravity model quotas and paid Prompt Credits only (**Flow Credits excluded**) and **never auto-downgrades** your selected model.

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

## 2. What's New & Flagship Capabilities in `v0.7.0`

### 2.0 Key Upgrades in `v0.7.0`
- **Cross-Platform (`Windows / macOS / Linux`), Unified State & Zero-Dep CLI**: Unifies state across Antigravity Desktop, IDE, and `agy` CLI (`%LOCALAPPDATA%\agy-family-control\state` on Windows, Application Support on macOS, XDG state on Linux); ships macOS Keychain / Linux secret vault adapters, native cross-OS notifications (`WinRT Toast` / `osascript` / `notify-send`), `scripts/install.sh`, and the zero-dependency Node 22 CLI (`agy-family-control status | doctor | join | deploy | open | host | install`).
- **0-Token `/fc` Chat Command & Multi-Surface SQLite Scanning**: Type `/fc` (`/fc status`, `/fc 7d`, `/fc open`, `/fc audit`, `/fc sync`, `/fc join`) directly in chat for instant quota/status output at **0 LLM tokens** (`PreInvocation` without `systemMessage.metadata` panic risk). Pairs every Antigravity surface (`antigravity`, `antigravity-cli`, `antigravity-ide`, Orca, T3 Code, ACP) with its own `conversations/*.db`, retains compacted `status = 5` billed steps, and separates 3-way attribution (`personal_bypass` vs `local_only` vs enrolled family seat).
- **Zero-PII Server Forensics & Forward-Secret Epochs (`0006_v7_hardening_forensics.sql`)**: Adds monotonic `MAX()` high-water marks (`bucket.rollback`), `K_blind`-salted `session.wipe`, `payload.anomaly`, `lock.bypassed`, 14-day drop-intersection scoring, 30-day solo-rate `$/1%` peer calibration, `minClientVersion` HTTP `426` gate, per-pool `lockedBuckets`, live 3-tier ETag pricing sync, Epoch forward secrecy (`POST /api/v1/dashboard/keys/rotate-epoch`), and private chat room `rekey` recovery.
- **Security Hardening Across Cloud, Web & Passive-CDP**: Auth-gates `wrappedDataKeyBlob` post-login (eliminating offline `FamilyPasskey` oracles); enforces HTTPS + HSTS + exact `Origin` WS CSWSH checks; locks passive-CDP strictly to verified Antigravity workbench URLs (`vscode-file://vscode-app/...`), masks emails (`maskEmailPrefix3`) before DOM push, and replaces `window.__agyFcSend` with a per-session non-enumerable closure token + closed schema validation; neutralizes CSV DDE formulas and fixes all 14 Web CSS tokens.
- **Member Detail Drill-Down, Touch Charts & Streamlined 5-Tab Cockpit**: Web Console groups Daily Telemetry vs Admin & Settings with Focused Tabs / All Views + `IntersectionObserver` scroll-spy, click-to-expand 3-column Member Detail Drill-Down (`24h/7d/30d` touch charts), and modal focus traps. MCP App fixes offline dead-ends and focus/IME/scroll stability across its 5 unified tabs (`Quota` · `Family` · `Account` · `Chat & Votes` · **`Sync & Safety`**).
- **Pre-Enrolled E2EE Family Roster, Usage-Linked Uninstalled Alerts & Absolute Fairness (`0004`–`0006`)**: Pre-enroll family seats with E2EE `maskEmailPrefix3`, 5-service permissions, and custom tags; decouple `role = 'admin'` from `access_policy` so restricted admins receive identical 0-token blocking and public `policy_violation_alerts`; detect authorized-yet-uninstalled members quantitatively whenever unattributed pool drain occurs.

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

### 2.4 Zero-PII External Notifications (6 Channels) & Cross-OS Desktop Alerts
- **6 Zero-PII Channels (`generic`, `telegram`, `feishu`, `dingtalk`, `wecom`, `discord`)**: Dispatched asynchronously by your self-hosted Hub with strict **HTTPS-only SSRF protection** (blocks loopback/RFC1918/link-local/NAT64/6to4/metadata/self-host IPs), JSON response error-code verification, 8 KiB response cap, and per-event cooldown deduplication.
- **Guaranteed Zero-PII Payloads**: Emits event enums, rounded percentages, reset timestamps, anonymous counts, and dashboard root URL only—**never emails, plaintext nicknames, prompts, paths, IPs, or chat messages**.
- **Actionable Event Feeds + Renewals**: New override vote, vote decided, pool threshold crossed, reconciliation / forensics / burn-rate alert, **Quota Window Reset ("Back Online")**, and renewal reminders (`T-7/T-3/T-1`).
- **Non-Intrusive Cross-OS Desktop Alerts**: Prefers non-focus-stealing **Windows WinRT Toast** (absolute `%SystemRoot%` PowerShell) + HiDPI & Light/Dark-aware Win32 fallback vote popup, **`osascript` notifications on macOS**, and **`notify-send` on Linux** — all honoring Quiet Hours, 1-hour focus mute, and per-bucket/lease reminder bells.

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
| **Optional Composer HUD** (`sidecars/monitor/composer-hud-bridge.mjs`) | Passively attaches **only** to verified Antigravity workbench URLs (`vscode-file://vscode-app/...`) on an already-open loopback `DevToolsActivePort`; masks emails (`maskEmailPrefix3`) & authenticates callbacks via a per-session closure token | **Yes (passive loopback workbench only)** | **No (zero `.lnk` edits, zero V8 debuggers, zero `localhost` attach, zero OAuth/cookies)** | Live `isAttached` badge visible in Sidecar & Health Doctor with explicit disable toggle; silently degrades with zero feature loss |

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
        D1[("Cloudflare D1 (0001..0006) or Node 22 SQLite · Zero Plaintext Email · Zero IP · Forensics & Epochs")]
        Notify["Zero-PII Async Alerts · 6 Channels (Generic/Telegram/Feishu/DingTalk/WeCom/Discord · SSRF Guard)"]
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
| `packages/cf-hub` | Self-hosted Cloudflare zero-knowledge hub: HTTPS/HSTS-enforced Worker, `FamilyHubDO`, D1 migrations (`0001`–`0006`, adding Zero-PII forensics, Epoch forward secrecy, `minClientVersion` HTTP `426`, live pricing sync, and 6-channel webhooks), Member Detail Drill-Down API, and zero-`innerHTML` dark/light Web Console. |
| `packages/server-node` | Self-hosted Node 22 `node:sqlite` + Docker hub server (`Dockerfile` / `docker-compose.yml`) for families running on a home NAS or VPS without Cloudflare. |
| `packages/cli` | Zero-dependency Node 22 ESM unified cross-OS CLI (`@agy-family-control/cli`: `status`, `doctor`, `join`, `deploy`, `open`, `host`, `install`). |
| `sidecars/monitor` | Lightweight cross-OS monitor sidecar: `sidecar.json` ("Quota Strip"), `main.mjs` (retried batched settings writes, header-only token & loopback CSRF guard, unified state dir), cross-OS `win32-toast.mjs` (`WinRT` / `osascript` / `notify-send`), HiDPI + Light/Dark `win32-vote-popup.mjs`, and hardened passive-CDP `composer-hud-bridge.mjs` / `composer-hud-client.js` (strict workbench allowlist, masked emails, closure token, adaptive idle backoff, WCAG AA light contrast, `prefers-reduced-motion`). |
| `rules/` & `skills/` | `< 500 bytes` plugin rule `rules/AGENTS.md`, bilingual skill `skills/family-control/SKILL.md` (covering `/fc` 0-token command & unified `Sync & Safety` tab), and reviewable `automation-weekly-report.template.json`. |
| `scripts/` | `generate-integrity-manifest.mjs`, `sync-version.mjs`, `install-from-release.ps1`, `install.sh` (macOS/Linux), `setup-cloudflare.ps1` (dynamic `0001..latest` migrations), `backup-d1.ps1` & `verify-backup.mjs`, `check-oss-clean.mjs` (6-rule OSS privacy gate), and `test-ops.test.mjs`. |

---

## 6. Quickstart (Windows / macOS / Linux) & Self-Hosting

> **Requirements**: Windows 10/11, macOS, or Linux; **Node.js `>= 22.5.0`** (Node 24 LTS recommended: `winget install OpenJS.NodeJS.LTS` / `brew install node`); Antigravity `2.38+`.

### 6.1 End-Users (Zero Git, Zero `pnpm`): Verified GitHub Release Install (Recommended)

Standalone installer scripts (`install-from-release.ps1` and `install.sh`) are published directly as **GitHub Release assets** alongside `agy-family-control-win-x64.zip`, `SHA256SUMS.txt`, and SLSA provenance attestations.

**Windows (PowerShell — download, verify SHA-256, then install):**

```powershell
$base = "https://github.com/Cunningham520/agy-family-control/releases/latest/download"
Invoke-WebRequest -Uri "$base/install-from-release.ps1" -OutFile .\install-from-release.ps1
Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile .\SHA256SUMS.txt

# Verify script SHA-256 against SHA256SUMS.txt before executing:
(Get-FileHash -LiteralPath .\install-from-release.ps1 -Algorithm SHA256).Hash.ToLowerInvariant()
Select-String -Pattern "install-from-release\.ps1" -Path .\SHA256SUMS.txt

# Install latest verified release (downloads zip, verifies SHA-256, runs agy plugin validate --strict)
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Force

# Optional: pin a specific release tag (e.g. v0.7.0) or stage a join URI hint:
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Version v0.7.0 -JoinPackage "agy-join://v1/..." -Force
```

**macOS & Linux (Bash — download, verify SHA-256, then install):**

```bash
BASE="https://github.com/Cunningham520/agy-family-control/releases/latest/download"
curl -fsSLO "$BASE/install.sh" && curl -fsSLO "$BASE/SHA256SUMS.txt"

# Verify script SHA-256 against SHA256SUMS.txt before executing:
grep "install.sh" SHA256SUMS.txt && (sha256sum install.sh 2>/dev/null || shasum -a 256 install.sh)

# Install latest verified release (supports --version v0.7.0 and --join "agy-join://v1/...")
bash ./install.sh --from-release --force
```

> Offline installation from pre-downloaded release files is also supported:
> ```powershell
> powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -AssetZipPath .\agy-family-control-win-x64.zip -ChecksumsPath .\SHA256SUMS.txt -Force
> ```

### 6.2 Unified CLI & 0-Token `/fc` Chat Command

After installing, use the **0-token `/fc` command** directly inside Antigravity chat (`/fc`, `/fc status`, `/fc 7d`, `/fc open`, `/fc audit`, `/fc sync`, `/fc help`) — or run the cross-OS CLI (`packages/cli`):

```bash
# Inspect live quota mode, buckets, hard-lock & sidecar status
node ./packages/cli/bin/agy-family-control.mjs status

# Run local health & integrity-manifest.json diagnostics
node ./packages/cli/bin/agy-family-control.mjs doctor

# Stage a Family Hub join URI (Family Passkey always stays out-of-band!)
node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."

# Manage multiple Family Hubs or open the active Web Console
node ./packages/cli/bin/agy-family-control.mjs host ls
node ./packages/cli/bin/agy-family-control.mjs open

# Guided deployment for Cloudflare Workers, Docker SQLite, or Node 22
node ./packages/cli/bin/agy-family-control.mjs deploy --target cloudflare
node ./packages/cli/bin/agy-family-control.mjs deploy --target docker
```

To connect your device to a Family Hub in the GUI, open the Antigravity MCP App **"Family Quota Control"** (`家庭配额控制`) -> **`Sync & Safety`** (`绑定与安全`) tab, paste your `agy-join://v1/...` join string + out-of-band **Family Passkey**, and click Enroll.

### 6.3 Developers: Build & Install from Source

```bash
# Requires Node.js >= 22.5.0 and pnpm >= 10
pnpm install
pnpm build
pnpm typecheck
pnpm version:check
pnpm test
pnpm check:oss
```

Install or upgrade locally (excludes `assets/preview-*.png`, prunes stale files safely even when locked):

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Force

# Standard uninstall (keeps unified state & keys)
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"

# Full purge (cleans unified %LOCALAPPDATA%\agy-family-control\state, legacy antigravity* plugin_data, audit logs & agy-family-control:vault:* slots)
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1" -PurgeData -PurgeCredentials
```

```bash
# macOS / Linux local install & uninstall
bash ./scripts/install.sh --force
bash ./scripts/install.sh --uninstall --purge-data
```

### 6.4 Self-Hosted Hub (Cloudflare Workers / `workers.dev` / Docker / Node 22)

Local-only offline mode works immediately after install with zero outbound traffic (including offline Swarm cost trees). To enable 2–6 member family sync, choose any of three zero-knowledge self-hosting options:

1. **Cloudflare Workers + D1 + FamilyHubDO (Dual-Subdomain Recommended, `<1%` Free Tier)**:
   ```powershell
   # Interactive wizard: supports (A) lightweight Dual-Key E2EE and (B) enterprise Cloudflare Access Edge
   # Dynamically discovers & applies ALL migrations (0001..0006+), deploys before secret upload, pipes 256-bit secrets from RAM
   powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
   ```
2. **Cloudflare Zero-Domain Lightweight Option (`*.workers.dev`)**:
   - Don't own a custom domain? Copy `packages/cf-hub/wrangler.workers-dev.jsonc.example` to git-ignored `packages/cf-hub/wrangler.jsonc` for single-origin lightweight E2EE + `DASHBOARD_ADMIN_TOKEN` deployment with strict `/api/v1/agent/*` vs `/` path separation.
3. **Self-Hosted Docker / Node 22 SQLite (Zero Cloudflare Account Needed)**:
   ```bash
   # Runs packages/server-node with built-in node:sqlite WAL persistence
   docker compose up -d --build
   ```

D1 backup & automated `:memory:` SQLite integrity verification (dynamically covering `0001`–`0006`+):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\backup-d1.ps1
```

---

## 7. Documentation Index

| Document | Description |
| :--- | :--- |
| [README.zh-CN.md](./README.zh-CN.md) | 简体中文旗舰说明文档与快速上手指南 (Simplified Chinese README & Quickstart) |
| [CHANGELOG.md](./CHANGELOG.md) | Full release history (`v0.7.0`, `v0.5.1`, `v0.5.0`, `v0.4.0`, `v0.3.0`, `v0.2.0`, `v0.1.0`) |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Contributor setup, quality gates (`pnpm version:check`, `pnpm check:oss`) & compliance invariants |
| [PRIVACY.md](./PRIVACY.md) | 12-category zero-exfiltration denylist, 3-way attribution, masked local profiles, Zero-PII forensics & `0001`–`0006` self-erase |
| [SECURITY.md](./SECURITY.md) | Private vulnerability disclosure, 6-layer anti-tamper & honest L2 local seal scope, auth-gated key envelopes, WS CSWSH & CDP hardening, Epoch forward secrecy & SLSA provenance |
| [docs/01-整体可行性与风险合规审核报告.md](./docs/01-整体可行性与风险合规审核报告.md) | User-space architecture feasibility, Win32 CredMan boundary analysis, Cloudflare Free Tier math & ToS compliance |
| [docs/02-需求机制优化与Antigravity原生增强方案.md](./docs/02-需求机制优化与Antigravity原生增强方案.md) | Baseline PRD & native Antigravity enhancement spec |
| [docs/03-功能构建蓝图与技术架构规格书.md](./docs/03-功能构建蓝图与技术架构规格书.md) | Engineering spec: plugin manifests, Hooks ProtoJSON contracts, dual-track scanner & Cloudflare topology |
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
