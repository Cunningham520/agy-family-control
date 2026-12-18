<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>Antigravity plugin and self-hosted dashboard for family quotas</strong></p>
  <p><em>Track dynamic elastic shares and the family balance across five-hour and weekly windows, switch accounts in one click via the native OS keyring, and request extra quota when needed.</em></p>

  <p>
    <a href="./README.md"><img src="https://img.shields.io/badge/文档-简体中文（默认）-2563EB?style=flat-square" alt="Chinese README (Default)" /></a>
    <a href="https://github.com/Cunningham520/agy-family-control/releases/latest"><img src="https://img.shields.io/github/v/release/Cunningham520/agy-family-control?style=flat-square&amp;label=Release&amp;color=10B981" alt="Latest stable release" /></a>
    <a href="#4-quickstart-windows--macos--linux--self-hosting"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat-square" alt="Platform Windows macOS Linux" /></a>
    <a href="#2-features--live-screenshots"><img src="https://img.shields.io/badge/Antigravity-Native%20Plugin%20%2B%20MCP%20App%20%2B%20CLI-0EA5E9?style=flat-square" alt="Antigravity Plugin" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#44-self-hosted-hub-cloudflare-workers--workersdev--docker--node-22"><img src="https://img.shields.io/badge/Self--Host-Cloudflare%20%7C%20Docker%20%7C%20Node%2022-F38020?style=flat-square" alt="Cloudflare or Docker Self-Hosting" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p><a href="./README.md">简体中文（默认）</a> · <strong>English</strong> · <a href="./docs/04-操作手册-功能介绍与已知限制.md">Operations Manual (ZH)</a> · <a href="https://github.com/Cunningham520/agy-family-control/releases/latest">Download latest release</a> · <a href="./CHANGELOG.md">Changelog</a> · <a href="./PRIVACY.md">Privacy Whitepaper</a> · <a href="./SECURITY.md">Security Policy</a></p>
</div>

**[v0.8.2 release](https://github.com/Cunningham520/agy-family-control/releases/tag/v0.8.2)**
- **4-State Self-Boost Receipts & 1-Line Composer HUD UX** · Clearly separates *"boost accepted"* from *"usable right now"* (`usable_now`, `weekly_exhausted`, `pending_readback`, `sample_stale` with `boostConsumed: false`) across `25% / 35% / 40%` elastic seats with one clear primary CTA; Composer HUD answers current-model availability in 1 plain line (distinguishing exact-limit `"本轮份额已用完"` / `"Share reached"` from `<100%` rounded `"接近用完"` / `"Nearly used"`), enforces monotonic `80 -> 95 -> 100` alerts with post-delivery persistence, auto-clears expired banners on recovery, and purges stale UI state immediately on account switches.
- **5–6 Seat Integer-PPM Preview, Concurrent Calibration Guard & Per-Pool Sync Verification (`0008` Migration)** · Supports `auto / fixed / 0%` exact integer-ppm shares summing to `1,000,000` (e.g., 6 equal seats `4×166,667 + 2×166,666`), a **"Preview Share Changes"** modal, `next_window` vs `immediate` effective timing, and **`Saved · synced X/Y devices`** receipts; blocks concurrent multi-device calibration bias (Q37), retains prior-cycle weekly baselines, defers provisional personal locks while peers lag sync (keeping independent hard locks active), supports manual offline-device retirement, and adds durable 5-state remote refresh jobs for Node/Docker hubs (`REALTIME_DISABLED="true"`).
- **Order-Invariant `7/3/5/5` Fork Dedup, `"Explain This Change"`, Antigravity 2.x IDE Coexistence & Opt-in LAN HTTP** · Adds raw `steps.metadata` SHA-256 step-fingerprinting + bounded streaming JSONL scan, zero-PII 4-factor **"Explain this change"** (`核对这次变化`) in the panel, owner idempotent **"Historical Usage Adjustment"** (`fork_dedup` vs `pricing_revaluation`), `Gemini 3.1 Pro` / `Orchestrator` pricing & source badges, read-only Antigravity 2.x IDE `state.vscdb` coexistence, CLI keyring fallback + `agy >= 1.5.28` guard, and hardened [Direct LAN HTTP](./docs/lan-http.md) (PR #2, blocking TLS-only dashboard routes over HTTP + RFC 5958/5915 PKCS#8 DER support).

**Self-hosting** · Back up your main database and `do-state` family ledger together before upgrading to `v0.8.2`. Non-destructive migration `0008` adds seat allocation modes, next-window policy staging, per-device synced policy revisions, durable Node refresh jobs, and idempotent adjustment batches, while exposing zero-PII `GET /healthz` and `GET /health` across dual-domain and single-origin hubs. [v0.8.2 experience & reliability fixes (Chinese)](./docs/07-问题记录与排查.md#v082-拼车体验优化并发校准与稳定性修复) · [v0.8.1 calibration & gap isolation (Chinese)](./docs/07-问题记录与排查.md#v081-弹性配额满池校准与未归因隔离)

**Already installed?** Open **Family Control → Check → Update now**. The plugin waits for idle conversations and keeps your existing enrollment, settings, and OS-keyring account backups.

**[Troubleshooting and incident history (Chinese)](./docs/07-问题记录与排查.md)**  [v0.8.2 experience & reliability fixes (Chinese)](./docs/07-问题记录与排查.md#v082-拼车体验优化并发校准与稳定性修复)  [v0.8.1 elastic quota, pool calibration & gap isolation (Chinese)](./docs/07-问题记录与排查.md#v081-弹性配额满池校准与未归因隔离)  [v0.7.9 client fixes (Chinese)](./docs/07-问题记录与排查.md#v079-修复与验证)  [Disabled plugins & live conversation stats (Chinese)](./docs/07-问题记录与排查.md#停用与重装问题清单)  [Documentation index](./docs/README.md)

**Illustrated guides**  [中文成员指南 PDF](./docs/guides/member-zh-CN.pdf) · [English member guide PDF](./docs/guides/member-en.pdf)

See page 2 for Antigravity → Plugins → Installed and page 3 for enrollment. Open **User guide** in the plugin or **User guides** on the dashboard. Sign in as an administrator on your dashboard to download the full handbook in either language.

**[Optional direct LAN HTTP](./docs/lan-http.md)** requires a server peer list and per-family client approval. HTTPS remains the default. HTTP exposes metadata and cannot prevent page tampering.

### Configure Antigravity

[Download the plugin](https://github.com/Cunningham520/agy-family-control/releases/latest) and follow the installation steps on page 1. Open **Plugins → Installed**, find **Family Control**, then open its three-dot menu. If it says **Disable**, the plugin is already on. Click **Enable** only if that option appears.

![Offline illustration of the Antigravity Installed tab and plugin menu](./docs/guides/antigravity-en.png)

<details>
<summary>Open Family Control and enroll a device · 2 screenshots</summary>

Choose **家庭配额控制** in the sidebar. The **User guide** button follows your panel language.

![Family Control toolbar with User guide highlighted](./docs/guides/guide-button-en.png)

In **Sync & Safety**, paste the **Device invitation** from your administrator, enter the **Family Passkey** sent separately, and select **Enroll Device**. Use a separate invitation for each device. Open **Device name and connection test** if you need to troubleshoot. The screenshot below shows the older form.

![Demo enrollment form with separate join string and family passkey fields](./docs/guides/enrollment-en.png)

</details>

**Update notifications** — Starting with v0.7.5, your family hub can flag a new release during sync. The plugin checks GitHub before showing a banner in an open panel. Default installations also check every six hours. If your host cannot reload the plugin, re-enable it after installation.

**Switching accounts** — Switch saved accounts in one click or use `+ Add Account` via the native OS keyring on Windows, macOS, and Linux (zero plaintext emails on disk). Enroll new family accounts under **Sync & Safety**; switching back restores the linked family automatically, while personal accounts enter `personal_bypass` with live local quota fusion and 0 outbound bytes. The Members tab shows other authorized families in read-only mode; only the active account reports usage and follows its quota policy.

Family limits apply only to linked family accounts. Switching to a personal account stops usage reports to the family hub. Use `/fc` to check quota locally without a model call. The plugin tracks paid AI Credits separately, excludes Flow credits, and never switches models automatically.

---

## 1. Why `agy-family-control`?

Google One AI Pro / Ultra family groups share a **single 5-hour rolling pool + 7-day weekly pool** inside Antigravity, leading to five everyday frustrations:

1. **Opaque Shared Pools**: Without live shares or per-seat budgets, one heavy run can drain the 5-hour pool or lock the weekly pool for days.
2. **`/swarm` & `/goal` Collisions**: Parallel multi-agent sessions and long runs collide and trigger rate limits.
3. **Accidental Paid Credit Burn**: Once the base pool runs dry, unattended loops can silently burn paid Prompt Credits if overages are enabled.
4. **Personal Privacy Boundaries**: Members want fair coordination without exposing personal accounts, emails, paths, code, or chat content.
5. **12-Month Cooldown & Cost Sharing**: Removing a seat without checking join dates risks Google Play's 12-month family cooldown, while shared billing lives in scattered notes.

---

## 2. Features & Live Screenshots

> All screenshots below are **real `v0.7.1` Cloud & Tide UI captures in English** using synthetic zero-PII demo data (`agy.example.com`). Every screen supports instant `中文 / English` switching and Starry Dark / Warm Light themes with zero audio distractions. For the Chinese guide and Chinese UI gallery, see **[简体中文 README](./README.md)**.

### 2.1 Unified Quota Astrolabe & Comparative Overview (Dark & Light)

- **All 4 Windows Compared at Once**: Displays Gemini and Claude / GPT **5-hour** and **Weekly** usage on one unified scale with elapsed-time pace markers, unattributed-gap stripes, 6-tier status badges, and burn-rate ETA.
- **Linked Astrolabe & Member Policy Bars**: Clicking any window updates the astrolabe dial, KPI strip, 7d / 30d usage trend, and per-member share bars with guaranteed floor and burst-cap markers.

| Web Console · Starry Dark Theme | Web Console · Warm Light Theme |
| :---: | :---: |
| ![Web Console Dark Overview](./assets/preview-en-web-dark.png) | ![Web Console Light Overview](./assets/preview-en-web-light.png) |
| *Starry Dark overview: unified 4-window meter, linked astrolabe, 4-metric KPI strip, 7d usage trend & member floor/cap bars* | *Daylight Light theme: one-click toggle with crisp readability and high information density* |

---

### 2.2 Precision Model Gauges, Paid Credit Guard & Usage Reconciliation

- **Dual-Cycle Precision Gauges**: Tracks all 4 windows with 28-segment bars, 6-tier alerts, daily pace guidance, and reset timestamps—plus a gentle suggestion to switch to Gemini when Claude / GPT runs low (never auto-downgraded).
- **Separate Paid AI Credits Protection**: Monitors paid credits separately and activates a hard-lock when free pools drop to `<= 1%` or credits drop unexpectedly.
- **Personal progress, dynamic 3-stage elastic shares, and family balance** appear separately. Admins can customize **Guaranteed Base Share** (default `25%`), **Normal Elastic Ceiling** (default `35%` when pool remaining `>= 60%`), and **Tail-Window Release** (default `40%` in the last `45m` of `5h` or last `24h` of `weekly` when pool `> 50%`) per seat or in batch on the Web Console, syncing live to plugins. When your active allowance is 25%, 100% on your personal meter means you have used that 25% share (if the entire family has used 7.6124% in that window, your meter shows at most ~30.45%).
- **Smart pool calibration & unattributed gap isolation** compare observed official pool drops against dynamically re-estimated member usage (supporting `Google AI Ultra 20x` up to a `$5,000` ceiling, `$800` weekly / `$200` 5h initial baselines, `0.5%` weekly / `1.5%` 5h calibration segments, and manual Admin USD baseline pin/reset). Unmonitored or offline members' drops are isolated in the unattributed gap—never dumped onto reporting plugin users and never jittered by 7-day rolling window rebounds. Confirmed limits, zero allocations, account restrictions, and credit protection remain active during sampling outages.

![Model Quotas, Paid Credit Guard and Usage Reconciliation](./assets/preview-en-web-reconciliation.png)
*Left: 28-segment precision gauges for Gemini and Claude / GPT plus Paid AI Credits guardrail. Right: official vs. plugin-reported reconciliation ruler and uninstalled-seat alerts*

| Antigravity Native Plugin — `Quota` Tab | Optional Inline Popover Detail Card |
| :---: | :---: |
| ![MCP App Quota Tab](./assets/preview-en-mcp-app.png) | ![Composer Popover Detail](./assets/preview-en-composer-popover.png) |
| *Live Cloud & Tide astrolabe, dual-pool bars, unattributed gap warning, 180s peer heavy-task lease & one-click status card copy* | *Click the composer strip to expand the Cloud & Tide detail popover: active peer leases, 4-window gauges, local stats & quick controls* |

---

### 2.3 Heavy-Task Leases & Slot Queue, Public Integrity Log & Add Device

- **180s Leases & Cooperative Slot Queue**: Anonymously broadcasts active `/swarm` or `/goal` occupancy with countdowns and upcoming reservations—plus polite handover requests to avoid collisions.
- **Public Violations & Integrity Feed**: Read-only for every member and admin (cannot be deleted), logging unauthorized usage attempts and client tamper alerts fairly.
- **Device invitations** are issued separately for each device. Send the family passkey through a separate channel. It is not part of the invitation.

![Task Leases, Violations Feed and Add Device Panel](./assets/preview-en-web-leases.png)
*Overview bottom strip: active 180s heavy-task lease & slot queue (left), public violations & safety feed (center), and one-time enrollment code / join package issuer (right)*

---

### 2.4 Family vs. Personal Account Isolation & Plugin Guardrails

- **Cross-OS One-Click Switching & Personal Account Isolation**: Switch accounts in one click via Windows Credential Manager, macOS Keychain, or Linux Secret Service with `+ Add Account`, local Base64 circular avatars (privacy-blur aware), `Ultra 20x` / `Ultra 5x` badges, and co-installed `agy-powertools` interop. Personal accounts stop reporting usage to the family hub (0 outbound bytes) while still displaying live local quotas, and family limits no longer apply. See [Privacy](./PRIVACY.md) for identity checks and GitHub requests.
- **Safety Guardrails & Checks**: Manage the `<= 1%` Zero-Credit-Burn lock, `/goal` & `/swarm` low-quota reminders, optional Composer HUD, vote popups, join setup, and privacy checks in one clean tab.

| Plugin `Accounts` Tab — Live Isolation | Inline Composer Strip & Account Switcher |
| :---: | :---: |
| ![MCP App Personal Isolation](./assets/preview-en-mcp-personal.png) | ![Inline Composer HUD & Switcher](./assets/preview-en-composer-hud.png) |
| *Clearly separates Family Shared vs. Personal Solo accounts—personal accounts stay strictly local* | *Inline composer bar for live quota, leases & throughput, plus the Cloud & Tide floating account switcher separating Family Shared and Personal Solo accounts* |

![Plugin Sync and Safety Guardrails Tab](./assets/preview-en-mcp-safety.png)
*Plugin `Sync & Safety` tab: toggle Zero-Credit-Burn lock, low-quota reminders, Composer HUD, and vote popups alongside live integrity checks and privacy status*

---

### 2.5 Temporary Boost Votes & 6-Member Encrypted Group Chat

- **Five-hour boosts (4-state receipt UX)** let each member raise their limit to 50% of the pool once per model pool per five-hour window across devices (working cleanly across `25% / 35% / 40%` elastic seats). The UI clearly distinguishes *usable now*, *weekly share also exhausted* (routing directly to weekly vote), *pending readback*, and *stale sample* (`boostConsumed: false`). The provider’s five-hour reset leaves weekly usage and limits unchanged.
- **Weekly increases** require a vote. Review members’ current usage before voting. Approved increases expire when the corresponding window resets.
- **6-Member End-to-End Encrypted Chat**: Supports a shared family lobby and private sub-rooms with one-click anonymized quota status cards, synced live between Web and IDE.

| Web Console · Temporary Quota Votes | Web Console · Family Encrypted Chat |
| :---: | :---: |
| ![Web Console Override Votes](./assets/preview-en-web-votes.png) | ![Web Console Encrypted Chat](./assets/preview-en-web-chat.png) |
| *Majority tally bar with encrypted reason; approve, reject, withdraw, or owner-approve* | *Multi-room encrypted group chat with one-click quota cards, synced live with the plugin* |

![MCP App Chat and Votes Tab](./assets/preview-en-mcp-votes-chat.png)
*Request quota boosts, vote on pending proposals, generate PIN-less dashboard links, and chat directly inside Antigravity*

---

### 2.6 6-Seat Permissions Matrix & Click-to-Expand Drill-Down

- **Family Seats, 5–6 Seat Preview & Rollout Receipts**: Manage all 6 Google One family seats with 5 service permission flags, custom tags, per-window `auto / fixed / 0%` exact integer-ppm shares (`1,000,000 ppm` total), **Preview Share Changes**, `next_window` vs `immediate` effective timing, **`Saved · synced X/Y devices`** receipts, manual offline-device retirement, Node/Docker durable remote refresh jobs, and owner idempotent **Historical Usage Adjustments**.
- **3-Column Member Drill-Down**: Expand any member row for 4-window usage vs. policy bars, 24h / 7d activity chart, bound device health, safety checks, and owner-only model distribution.

![6-Seat Permissions Matrix and Expanded Member Drill-Down](./assets/preview-en-web-seats-drilldown.png)
*Seats matrix with expanded 3-column drill-down: 4-window usage & policy (left), activity cadence & bound devices (center), safety alerts & model mix (right)*

![MCP App Family Roster Tab](./assets/preview-en-mcp-family.png)
*Plugin `Family` tab: live member permissions, plugin online/integrity status, uninstalled-plugin usage alerts, and public fairness log*

---

### 2.7 12-Month Cooldown Ledger, Family Covenant & Gentle Templates

- **Lifecycle & Cost-Share Ledger**: Record join dates to track Google Play's 12-month cross-family cooldown automatically alongside monthly/annual cost splits, settled flags, and T-7 / T-3 / T-1 renewal reminders.
- **Shared Covenant & Message Templates**: Editable family rules card plus 5 blame-free, data-neutral message templates ready to copy or post directly to chat.

![Cooldown Ledger, Family Covenant and Gentle Message Templates](./assets/preview-en-web-governance.png)
*Ledger tab: Google One sharing tips at top, seat lifecycle & renewal ledger on the left, Shared Family Covenant and Gentle Message Templates on the right*

---

### 2.8 Multi-Channel External Alerts & Browser Quiet Hours

- **6 Offline Notification Platforms**: Connect **Telegram, Feishu, DingTalk, WeCom, Discord**, or any HTTPS Webhook to receive votes, threshold alerts, reconciliation drift, quota resets, and renewal reminders (status-only, never private data).
- **Browser Alerts & Quiet Hours**: Enable gentle background desktop alerts, schedule daily Quiet Hours, or trigger a 1-hour Focus Mute.

![External Notifications and Browser Quiet Hours](./assets/preview-en-web-notify.png)
*Alerts tab: 6-platform external notification channels & event toggles (left) plus browser desktop alerts, quiet hours & 1-hour focus mute (right)*

---

### 2.9 Owner Insights, Usage Trends, Export & Version Controls

- **Member and owner access** — Members can review current usage when voting. Owners can also unlock model breakdowns, 30-day member comparisons, historical trends and CSV or JSON exports.
- **Pricing, Activity Log & Version Gate**: Sync or customize model rates, review admin activity logs, and optionally restrict trusted plugin build hashes or set a minimum plugin version.

![Owner Insights: Member Model Breakdown and Usage Trends](./assets/preview-en-web-owner.png)
*Insights tab: unified-scale member model breakdown & 30-day leaderboard (left), interactive smooth trend curve with period-average line (right), plus filterable event log & CSV/JSON export below*

---

### 2.10 Local Keyring, Dual-Key Rotation & 3-Step First-Run Guide

- **Browser-Memory Keyring & Auto-Lock**: Keys decrypt locally in browser memory with configurable 15 / 30 / 60-minute auto-lock; supports dual-key rotation, forward-secret encryption epochs, owner transfer, and emergency session sign-out.
- **Guided First-Run Setup**: Fresh hubs automatically present a clean 3-step onboarding card and a one-click Offline Demo mode to explore everything before deploying.

| Local Keyring & Security Settings | Clean Sign-In & 3-Step Setup Guide |
| :---: | :---: |
| ![Local Keyring and Dual-Key Rotation](./assets/preview-en-web-keyring.png) | ![Sign-In and First-Time Setup Guide](./assets/preview-en-web-bootstrap.png) |
| *Manage auto-lock timeout, private chat device keys, dual-key rotation, new epochs, ownership transfer & global session sign-out* | *Clean sign-in card: detects fresh hubs with a 3-step guide and offers one-click Offline Demo preview* |

---

### 2.11 0-Token `/fc` Chat Commands & Per-Pool Independent Locking

- **Instant 0-Token Status in Chat**: Send `/fc`, `/fc leases`, `/fc doctor`, `/fc open`, or `/fc help` directly in chat to check quotas and peer leases at **0 LLM tokens**.
- **Per-Pool Locking**: Hitting your Claude cap blocks Claude gently while leaving **Gemini completely open**.

![0-Token /fc Chat Commands and Per-Pool Independent Lock](./assets/preview-en-fc-commands.png)
*Local 0-token chat outputs: `/fc`, `/fc leases`, and `/fc doctor` reply instantly; locking only Claude gently guides you to Gemini, an override vote, or a personal account*

---

### 2.12 Unified 6-Tier Alert Scale

Personal alerts fire once per threshold at **80%, 95% and 100%** of your allowance in each window. The table below describes the separate meter colors.

| Tier | Used % | Color | Behavior |
| :---: | :---: | :---: | :--- |
| **`L1 Plenty`** | `0% – 49%` | Emerald (`#10B981`) | Normal usage, 7-day pace guidance & prompt cache savings estimate |
| **`L2 Normal`** | `50% – 69%` | Sky (`#0EA5E9`) | Steady consumption |
| **`L3 Notice`** | `70% – 84%` | Amber (`#EAB308`) | Highlights lowest-balance window (5h vs. 7d) & projected runway ETA |
| **`L4 Warning`** | `85% – 94%` | Orange (`#F97316`) | Once-per-conversation gentle alert, OS notification & Gemini headroom hint |
| **`L5 Critical`** | `95% – 99%` | Red (`#EF4444`) | Near exhaustion (`<= 1%` arms Paid Credit hard-lock); confirms heavy tool calls |
| **`L6 Locked`** | `100%` | Crimson (`#BE123C`) | 0-token gentle intercept on the locked pool for enrolled family seats only (switch pool / request vote / switch personal) |

---

## 3. Architecture Transparency (Passive-CDP Disclosure)

| Layer | Mechanism | Uses CDP? | Modifies Shortcuts / Touches Credentials? | When Unavailable / Disabled |
| :--- | :--- | :---: | :---: | :--- |
| **Core Plugin** (MCP App "Family Quota Control" · Sidecar · 6 Hooks · Local Read-Only Quota RPC · OS-Keyring Switcher) | Standard unprivileged user-space, native OS keyring local credential vault (zero plaintext on disk, zero cloud transfer), event-driven with a 30-minute conversation activity window | **No (100% Zero-CDP)** | **Zero shortcut edits; swaps local OS keyring only after host exit on explicit user switch** | Local data & local switching remain available. Sync, votes and chat need a connection |
| **Optional Inline Composer HUD** (`sidecars/monitor/composer-hud-bridge.mjs`) | Passively attaches only to an already-open local loopback Antigravity workbench page; masks emails | **Yes (loopback page only)** | **No (zero shortcut edits, zero OAuth / cookies)** | Explicit toggle in panel; silently degrades with zero feature loss |

<details>
<summary>Expand: System Topology &amp; Monorepo Layout</summary>

```mermaid
flowchart TB
    subgraph LocalUser["Windows / macOS / Linux User-Space (Unprivileged · Event-Driven)"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI"]
            LS["Local Language Server (Read-Only Quota & Paid Credits)"]
            Logs["Local Logs & Read-Only Session Snapshots"]
            NativeUI["Native UI · 5-Tab MCP App Cockpit · Sidecar Strip"]
            OptHUD["Optional Layer · Inline Composer Quota HUD (toggleable)"]
        end

        subgraph Plugin["agy-family-control Native Plugin"]
            Hooks["6 Lifecycle Hooks + 0-Token /fc Commands + Per-Chat Dedup"]
            Core["Core Engine (packages/core) · Account Isolation · 6-Tier Alerts · Runway ETA · Integrity · Ledger"]
            Sidecar["Monitor Sidecar · Native OS Alerts & Vote Popups"]
            Crypto["End-to-End Encryption & Privacy Filter · OS Vault · Local Sync Log"]
            MCP["Local stdio MCP Server (fc) · Model and app-only tools"]
        end

        LS <--> Core
        Logs --> Core
        Hooks <--> Core
        Core <--> Sidecar
        Core <--> MCP
        MCP <--> NativeUI
        Sidecar <--> NativeUI
        Sidecar -.-> OptHUD
        Core --> Crypto
    end

    subgraph BypassGate["Personal vs. Family Isolation Boundary"]
        Probe{"Matches Enrolled Family Seat?"}
        Silent["Personal / Standalone Account · No family usage reporting or limits"]
    end

    Crypto --> Probe
    Probe -->|"No"| Silent

    subgraph CloudHub["Optional Self-Hosted Hub (Cloudflare Workers Free Tier / Docker / Node 22)"]
        SubUI["Web Console (agy.example.com) · Local Browser Decryption · Strict CSP"]
        SubAPI["Device Sync API (agy-api.example.com) · Device Signatures + Rate Limits"]
        DO["Realtime Coordinator · Live Updates · 180s Leases · Votes & Chat"]
        DB[("Cloudflare D1 or Node 22 SQLite · Zero Plaintext Emails · Zero IPs")]
        Notify["External Alerts · 6 Channels (Webhook / Telegram / Feishu / DingTalk / WeCom / Discord)"]
    end

    Probe -->|"Yes"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <--> DB
    DO --> Notify
```

| Path | Responsibility |
| :--- | :--- |
| `packages/core` | Core runtime, end-to-end encryption, read-only session calibration, account isolation, 6-tier alerts & burn-rate ETA, Paid Credit hard-lock, ledger & Health Check |
| `packages/hooks` → `dist/hooks/` | 6-event Lifecycle Hooks (`hook-runner.mjs`, `sync-detached.mjs`), strict family-only blocking, once-per-conversation dedup & 0-token `/fc` commands |
| `packages/mcp-app` → `dist/mcp-app/` | Local stdio MCP Server (`fc`) and zero-CDN single-file 5-tab MCP App (`app.html`) |
| `packages/cf-hub` | Self-hosted Cloudflare Workers + Durable Objects + D1 hub and bilingual Cloud & Tide Web Console |
| `packages/server-node` | Zero-dependency Node 22 `node:sqlite` + Docker self-hosted server (no Cloudflare account required) |
| `packages/cli` | Zero-dependency cross-OS unified CLI (`status` / `doctor` / `join` / `deploy` / `open` / `host` / `install`) |
| `sidecars/monitor` | Cross-OS monitor sidecar, native OS notifications, HiDPI vote popup & optional inline Composer HUD |
| `rules/` & `skills/` | Minimal `rules/AGENTS.md`, bilingual `skills/family-control/SKILL.md` & weekly report template |
| `scripts/` | Integrity manifest, version sync, release installers, Cloudflare wizard, D1 backup/verify & OSS privacy gate |

</details>

---

## 4. Quickstart (Windows / macOS / Linux) & Self-Hosting

> **Requirements**: Windows 10/11, macOS, or Linux; **Node.js `>= 22.5.0`** (Node 24 LTS recommended: `winget install OpenJS.NodeJS.LTS` or `brew install node`); Antigravity `2.38+`.

### 4.1 Verified GitHub Release Install (Zero Git, Zero Build — Recommended)

Prebuilt archives are published on **GitHub Releases** with `SHA256SUMS.txt` and SLSA build provenance attestations.

**Windows (PowerShell):**

```powershell
$base = "https://github.com/Cunningham520/agy-family-control/releases/latest/download"
Invoke-WebRequest -Uri "$base/install-from-release.ps1" -OutFile .\install-from-release.ps1
Invoke-WebRequest -Uri "$base/SHA256SUMS.txt" -OutFile .\SHA256SUMS.txt

(Get-FileHash -LiteralPath .\install-from-release.ps1 -Algorithm SHA256).Hash.ToLowerInvariant()
Select-String -Pattern "install-from-release\.ps1" -Path .\SHA256SUMS.txt
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Force

# To stage a device invitation during installation, use this command instead with your own invitation.
# powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -JoinPackage "agy-join://v1/..." -Force
```

**macOS / Linux (Bash):**

```bash
BASE="https://github.com/Cunningham520/agy-family-control/releases/latest/download"
curl -fsSLO "$BASE/install.sh" && curl -fsSLO "$BASE/SHA256SUMS.txt"

grep "install.sh" SHA256SUMS.txt && (sha256sum install.sh 2>/dev/null || shasum -a 256 install.sh)
bash ./install.sh --from-release --force
```

**Integrity**  Installation and local signature checks are separate. If a warning appears, check the device and version, then recheck integrity under Sync & Safety and refresh quota. [Troubleshooting (Chinese)](./docs/07-问题记录与排查.md#已安装与本地状态校验).

**Linux Remote-SSH**　Run `/fc doctor` on the remote host. If you see `remote_ls_auth_missing`, reconnect from the signed-in window. The host must provide an authenticated loopback connection. Quota sampling stays pending until identity is verified. If the installer cannot find a SHA-256 entry, use the matching script, archive and manifest. [Remote troubleshooting and installer checks (Chinese)](./docs/07-问题记录与排查.md#linux-remote-ssh-与安装校验).

### 4.2 0-Token `/fc` Chat Command & Unified CLI

Use `/fc`, `/fc status`, `/fc leases`, `/fc doctor`, `/fc open`, or `/fc help` directly inside Antigravity chat at **0 LLM tokens**. To join a family hub, open **"Family Quota Control"** → **`Sync & Safety`** and paste your `agy-join://v1/...` string plus your **Family Passkey**.

```bash
node ./packages/cli/bin/agy-family-control.mjs status    # Live quota mode, pools & sync health
node ./packages/cli/bin/agy-family-control.mjs doctor    # Environment checks & file integrity audit
node ./packages/cli/bin/agy-family-control.mjs join "agy-join://v1/..."
node ./packages/cli/bin/agy-family-control.mjs open      # Open active Web Console
```

### 4.3 Build from Source & Uninstall

```bash
pnpm install && pnpm build && pnpm typecheck && pnpm version:check && pnpm test && pnpm check:oss
```

```powershell
# Windows local install / uninstall (add -PurgeData -PurgeCredentials for a full purge)
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Force
# Uninstall only when needed
# powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"
```

```bash
# macOS / Linux local install / uninstall
bash ./scripts/install.sh --force
# Optional uninstall, keeping local data
# bash ./scripts/install.sh --uninstall
```

### 4.4 Self-Hosted Hub (Cloudflare Workers / `workers.dev` / Docker / Node 22)

Local data is available offline. Standard installations check GitHub for releases. The following options support self-hosted family sync.

1. **Cloudflare Workers + D1 + Durable Objects (dual subdomains)**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\setup-cloudflare.ps1
   ```
2. **Cloudflare Zero-Domain (`*.workers.dev`)**: Copy `packages/cf-hub/wrangler.workers-dev.jsonc.example` to git-ignored `packages/cf-hub/wrangler.jsonc` and deploy.
3. **Docker / Node 22 SQLite (No Cloudflare Account Required)**:
   ```bash
   docker compose up -d --build
   ```

---

## 5. Documentation Index

| Document | Description |
| :--- | :--- |
| [README.md](./README.md) | 简体中文说明文档与全套中文 `v0.7.1` 实拍截图（默认首页） |
| [docs/04-操作手册-功能介绍与已知限制.md](./docs/04-操作手册-功能介绍与已知限制.md) | Complete Chinese operations manual, onboarding guide & known limitations |
| [docs/05-切号与多家庭只读查询.md](./docs/05-切号与多家庭只读查询.md) | Account switching, multi-family read-only viewing & device receipts |
| [docs/06-ui.md](./docs/06-ui.md) | Cloud & Tide visual design system guide & verification |
| [docs/lan-http.md](./docs/lan-http.md) | Optional direct LAN HTTP setup, approval & revocation (isolated test networks only) |
| [CHANGELOG.md](./CHANGELOG.md) | Full release history |
| [PRIVACY.md](./PRIVACY.md) | Privacy boundaries, zero-exfiltration rules & self-erase details |
| [SECURITY.md](./SECURITY.md) | Security architecture, vulnerability disclosure & build verification |
| [Maintenance map](./AI-MAINTENANCE.md) | Source, documentation, verification and issue history (Chinese) |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Contributor guidelines & verification gates |

---

## 6. Compliance Boundaries & Disclaimers

> **Strict Zero-Tolerance Compliance Boundaries**
> 1. Never extracts, exports, proxies, or cloud-hosts Google OAuth tokens, refresh tokens, or browser cookies.
> 2. Never provides reverse proxy gateways, commercial account pools, or unattended multi-account rotation.
> 3. Never writes to Antigravity's internal SQLite conversation databases.
> 4. Never implements automated `auto wakeup` dummy prompts to game 5-hour resets.
> 5. Never remotely kills another member's running session and never silently downgrades your selected model.

- **Unofficial Community Project**: MIT-licensed independent project, not affiliated with or endorsed by Google LLC or Cloudflare, Inc.
- **Intended Scope**: Built for legitimate Google One family groups (up to 6 members, each with their own Google email; sharing one email across multiple people is not supported).
- **Estimation Notice**: Equivalent costs, cache savings, burn-rate ETAs, and reset projections are estimates and do not represent official Google billing.
