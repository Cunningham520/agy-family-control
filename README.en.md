<div align="center">
  <img src="./assets/logo.svg" alt="agy-family-control Slate Instrument Emblem" width="76" height="76" />
  <h1>agy-family-control</h1>
  <p><strong>Real-time quota control, collision-free collaboration &amp; zero-knowledge governance for Antigravity family groups</strong></p>
  <p><em>v0.7.0 · Windows / macOS / Linux · Strict Family-Only Isolation · 0-Token <code>/fc</code> Commands · Never Auto-Downgrades · Offline-Ready or Self-Hosted Sync</em></p>

  <p>
    <a href="./README.md"><img src="https://img.shields.io/badge/文档-简体中文（默认）-2563EB?style=flat-square" alt="Chinese README (Default)" /></a>
    <a href="https://github.com/Cunningham520/agy-family-control/releases/tag/v0.7.0"><img src="https://img.shields.io/badge/Release-v0.7.0-10B981?style=flat-square" alt="Release v0.7.0" /></a>
    <a href="#4-quickstart-windows--macos--linux--self-hosting"><img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-0078D4?style=flat-square" alt="Platform Windows macOS Linux" /></a>
    <a href="#2-features--live-screenshots"><img src="https://img.shields.io/badge/Antigravity-Native%20Plugin%20%2B%20MCP%20App%20%2B%20CLI-0EA5E9?style=flat-square" alt="Antigravity Plugin" /></a>
    <a href="./PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Zero--Knowledge%20E2EE-6366F1?style=flat-square" alt="Zero-Knowledge E2EE" /></a>
    <a href="#44-self-hosted-hub-cloudflare-workers--workersdev--docker--node-22"><img src="https://img.shields.io/badge/Self--Host-Cloudflare%20%7C%20Docker%20%7C%20Node%2022-F38020?style=flat-square" alt="Cloudflare or Docker Self-Hosting" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=flat-square" alt="License MIT" /></a>
  </p>

  <p><a href="./README.md">简体中文（默认）</a> · <strong>English</strong> · <a href="./docs/04-操作手册-功能介绍与已知限制.md">Operations Manual (ZH)</a> · <a href="https://github.com/Cunningham520/agy-family-control/releases/tag/v0.7.0">Download v0.7.0</a> · <a href="./CHANGELOG.md">Changelog</a> · <a href="./PRIVACY.md">Privacy Whitepaper</a> · <a href="./SECURITY.md">Security Policy</a></p>
</div>

> **Overview**: `agy-family-control` is a cross-platform (**Windows / macOS / Linux**) zero-knowledge family quota plugin for Antigravity. Unenrolled standalone setups and personal accounts are **never throttled, never blocked, and upload zero bytes**. Once enrolled in a family hub, members share dual-window alerts, collision-free `/swarm` & `/goal` slot queues, democratic override votes, 6-member encrypted chat, Google Play 12-month cooldown tracking, and renewal splitting. **Tracks Antigravity model quotas and paid Prompt Credits only (Flow Credits excluded) and never auto-downgrades your selected model.**

---

## 1. Why `agy-family-control`?

Google One AI Pro / Ultra family groups share a **single combined 5-hour rolling pool + 7-day weekly quota pool** inside Antigravity, causing five common friction points:

1. **Opaque Shared Pools**: Without per-member budgets or live shares, one heavy session can exhaust the 5-hour pool or push the entire group into a multi-day weekly lock.
2. **`/swarm` & `/goal` Collisions**: Parallel multi-agent runs and unattended tasks collide, burning through shared capacity quickly and triggering 429 rate limits.
3. **Accidental Paid Credit Burn**: Once the free base pool hits zero, long agent loops can silently drain paid Prompt Credits if overages are enabled.
4. **Personal Privacy Boundaries**: Members want fair coordination without exposing personal emails, paths, prompts, or off-hours personal coding—and without awkward group-chat callouts.
5. **12-Month Cross-Family Cooldown & Renewal Bookkeeping**: Removing a seat without checking join dates risks triggering Google Play's 12-month family-switching cooldown, while shared renewals live in ad-hoc notes.

---

## 2. Features & Live Screenshots

> All screenshots below are **real `v0.7.0` captures in English** using zero-PII synthetic demo data (`agy.example.com`). Every UI supports instant `中文 / English` toggling and Dark / High-Contrast Light themes. For the default Chinese documentation and Chinese UI gallery, see **[简体中文 README](./README.md)**.

### 2.1 Real-Time Quota Monitoring & Smart Alerts

- **Live Dual-Window Balances**: View remaining **5-hour rolling** and **7-day weekly** quotas plus reset countdowns for both Claude / GPT and Gemini simultaneously.
- **6-Tier Color Alerts & Burn-Rate Runway**: Six unified alert tiers (`L1 Plenty` → `L6 Locked`) with automatic time-to-exhaustion estimates and daily pacing guidance.
- **Paid Credit Burn Protection**: Automatically intercepts at `<= 1%` free pool remaining or unexpected Prompt Credits drops so long runs never burn paid credits by mistake.
- **Never Auto-Downgrades Models**: Surfaces clear alerts and recommendations only—never silently alters your selected model.

![Web Console Dark Overview: Dual-Window Gauges, 6-Tier Alerts & Paid Credit Guard](./assets/preview-en-web-dark.png)
*Web Console (Dark Theme): 28-segment precision gauges for Gemini and Claude / GPT (5h & 7d), binding bucket badge, runway ETA, daily pacing, 180s cooperative lease & slot queue, Paid AI Credits lock status, and one-click join codes*

| Native MCP App Cockpit — `Quota` Tab | Optional Inline Popover Detail Card |
| :---: | :---: |
| ![MCP App Quota Tab](./assets/preview-en-mcp-app.png) | ![Composer Popover Detail](./assets/preview-host-popover.png) |
| *Live burn rate, estimated minutes to exhaust, 7-day pace status, personal sub-budget & reset reminder bells* | *Click-to-expand multi-bucket countdowns, active family lease & quick Do-Not-Disturb toggles* |

---

### 2.2 Strict Family vs. Personal Account Isolation

- **Enrolled Family Accounts Only**: Standalone unenrolled accounts and switched personal accounts are **100% exempt**—never throttled, never blocking `/goal` or `/swarm`, with zero outbound data.
- **Once-Per-Conversation Anti-Spam**: Low-quota preflight banners fire **at most once per conversation**, avoiding repeated banners or context bloat.
- **Quiet, Zero-Polling Operation**: Continuous background polling timers are completely removed in favor of event-driven updates (conversation start/end, account switch, or manual refresh), plus customizable Quiet Hours.

| MCP App `Account` Tab — Personal Bypass Active | Inline Composer Strip & Account Switcher |
| :---: | :---: |
| ![MCP App Personal Bypass](./assets/preview-en-mcp-personal.png) | ![Inline Composer HUD & Switcher](./assets/preview-host-hud.png) |
| *Clear separation between Family Shared and Personal Bypass accounts—instant air-gap (0 blocks, 0 uploads)* | *Passive inline composer quota indicator and quick multi-account switcher state* |

<details>
<summary>Expand: MCP App <code>Sync &amp; Safety</code> Guardrail Toggles &amp; 12/12 Zero-PII Boundary</summary>

![MCP App Sync and Safety Tab](./assets/preview-en-mcp-safety.png)
*Toggle Paid Credit hard-lock, `/goal` & `/swarm` low-quota reminders, optional inline HUD, and vote popups alongside live integrity status and the 12-category zero-exfiltration boundary*

</details>

---

### 2.3 Family Collaboration & Collision-Free Governance

- **Heavy-Run Leases & Slot Queue**: Running large `/swarm` or `/goal` jobs broadcasts a 180-second occupancy lease and polite handoff queue (never remotely kills a peer's session) to prevent simultaneous 429 spikes.
- **Democratic Temporary Override Votes**: Need extra headroom for a release push? Request a single-window boost and unlock automatically once a majority of eligible family members approve.
- **Private Encrypted Family Chat**: Built-in end-to-end encrypted chat for up to 6 members (shared lobby plus private sub-rooms) with one-click status cards.
- **Per-Pool Independent Locking**: Hitting your Claude pool cap locks Claude only—**Gemini remains completely open**.

| Single-Window Override Votes (Web Console) | 6-Member Encrypted Family Chat (Web Console) |
| :---: | :---: |
| ![Web Console Override Votes](./assets/preview-en-web-votes.png) | ![Web Console Encrypted Chat](./assets/preview-en-web-chat.png) |
| *Majority tally bar with locally encrypted reason; approve, reject, owner-approve, or withdraw* | *Lobby and custom private rooms with end-to-end encryption synced live with the plugin panel* |

![MCP App Chat and Votes Tab](./assets/preview-en-mcp-votes-chat.png)
*Request quota boosts, vote on pending proposals, and chat directly inside the Antigravity right-side pane*

---

### 2.4 Member Seats, Ledger & Alerts

- **Per-Seat Permissions & Budgets**: Pre-enroll member seats with 5 service permission flags, custom tags, and individual 5-hour / weekly budget caps; restricted admins (`0` quota) stay subject to the exact same blocking rules while retaining dashboard governance.
- **12-Month Cooldown Tracker & Renewal Ledger**: Track member join dates with live **Google Play 12-month cross-family cooldown** countdowns alongside monthly/annual cost splits and paid flags.
- **Family Covenant & Anomaly Detection**: Editable shared Family Covenant card and neutral "private-first" reminder templates; surfaces unattributed pool drain, authorized-yet-uninstalled members, forensic anomalies, and outdated clients.
- **Multi-Channel Offline Notifications**: Zero-PII asynchronous alerts for **Telegram, Feishu, DingTalk, WeCom, Discord**, and generic webhooks—covering votes, thresholds, pool resets, and renewal reminders.

![6-Seat Permissions Matrix & Click-to-Expand Member Detail Drill-Down](./assets/preview-en-web-seats-drilldown.png)
*Click any member row to expand the 3-column drill-down: 4-window budget bars, 24h / 7d activity chart, bound device health, 30-day calibration & owner-decrypted model mix*

| 12-Month Cooldown, Renewal Ledger & Covenant | MCP App `Family` Tab & Uninstalled-Plugin Alert |
| :---: | :---: |
| ![Web Console Governance Ledger](./assets/preview-en-web-governance.png) | ![MCP App Family Roster](./assets/preview-en-mcp-family.png) |
| *Cooldown unlock countdowns, split-billing flags, Family Covenant card & gentle diplomacy templates* | *Real-time member permissions, plugin online status & usage-linked alerts for uninstalled seats* |

| Multi-Channel Alerts & Quiet Hours (DND) | Owner Insights & 30-Day Interactive Trend Chart |
| :---: | :---: |
| ![Web Console Notifications and DND](./assets/preview-en-web-notify.png) | ![Web Console Owner Insights](./assets/preview-en-web-owner.png) |
| *Telegram, Feishu, DingTalk, WeCom, Discord webhooks plus local Quiet Hours and 1-hour focus mute* | *Owner-only decrypted per-seat model breakdowns, 24h / 7d / 30d trend charts & ledger export* |

---

### 2.5 Multi-Surface Access & Zero-Friction Setup

- **0-Token `/fc` Chat Command**: Send `/fc` (`/fc status`, `/fc leases`, `/fc doctor`, `/fc open`, `/fc help`) straight in chat for instant balances, peer leases, and health checks at **0 LLM tokens**.
- **Native Side Panel & Web Console**: Full `中文 / English` localization, Dark / High-Contrast Light themes, Focused / All Views switcher, and touch-friendly trend charts.
- **One-Click Join & Prebuilt Installers**: Generate one-time `agy-join://` join strings for family onboarding; first-time deployments automatically open a 3-step guided setup screen; prebuilt zero-compile installers cover **Windows, macOS, and Linux**, working offline or with self-hosted sync.

![0-Token /fc Slash Commands & Per-Pool Independent Lock Output](./assets/preview-en-chat-fc-lock.png)
*Real hook execution output: `/fc`, `/fc leases`, and `/fc doctor` respond locally at 0 tokens; locking only the Claude 5h pool blocks Claude gently while leaving Gemini open*

| Web Console — High-Contrast Light Theme | First-Time Deploy — 3-Step Guided Setup |
| :---: | :---: |
| ![Web Console Light Theme](./assets/preview-en-web-light.png) | ![Web Console Bootstrap Guide](./assets/preview-en-web-bootstrap.png) |
| *One-click daylight high-contrast UI with zero external CDNs and strict CSP* | *Automatically selects Admin Token mode with a 3-step wizard on fresh hubs* |

---

### 2.6 Unified 6-Tier Alert Scale

| Tier | Used % | Color | Behavior |
| :---: | :---: | :---: | :--- |
| **`L1 Plenty`** | `0% – 49%` | Emerald (`#10B981`) | Normal usage, 7-day pace guidance & prompt cache savings estimate |
| **`L2 Normal`** | `50% – 69%` | Sky (`#0EA5E9`) | Steady consumption |
| **`L3 Notice`** | `70% – 84%` | Amber (`#EAB308`) | Highlights binding bucket (5h vs. 7d) & projected runway ETA |
| **`L4 Warning`** | `85% – 94%` | Orange (`#F97316`) | Once-per-conversation gentle alert, OS notification & Gemini headroom hint |
| **`L5 Critical`** | `95% – 99%` | Red (`#EF4444`) | Near exhaustion (`<= 1%` arms Paid Credit hard-lock); confirms heavy tool calls |
| **`L6 Locked`** | `100%` | Crimson (`#BE123C`) | 0-token gentle intercept on the locked pool for enrolled family seats only (switch personal / request override vote / wait for reset) |

---

## 3. Architecture Transparency (Passive-CDP Disclosure)

| Layer | Mechanism | Uses CDP? | Modifies Shortcuts / Touches Credentials? | When Unavailable / Disabled |
| :--- | :--- | :---: | :---: | :--- |
| **Core Plugin** (MCP App "Family Quota Control" · Sidecar "Quota Strip" · 6 Hooks · Local Read-Only Quota RPC) | Standard unprivileged user-space, OS credential vault, event-driven zero background polling | **No (100% Zero-CDP)** | **No** | All core features (monitoring, hard-locks, voting, chat, ledger, personal bypass, doctor, webhooks) work natively |
| **Optional Inline Composer HUD** (`sidecars/monitor/composer-hud-bridge.mjs`) | Passively attaches only to verified Antigravity workbench targets on an already-open loopback port; masks emails & validates callbacks via a per-session closure token | **Yes (loopback workbench only)** | **No (zero `.lnk` edits, zero OAuth / cookies)** | Explicit toggle in panel; silently degrades with zero feature loss |

<details>
<summary>Expand: System Topology &amp; Monorepo Layout</summary>

```mermaid
flowchart TB
    subgraph LocalUser["Windows / macOS / Linux User-Space (Unprivileged · Event-Driven Zero Polling)"]
        subgraph AgyHost["Antigravity Desktop / IDE / CLI / Orca / T3 / ACP"]
            LS["Local Language Server · 127.0.0.1 RPC (<15ms Quota & Prompt Credits)"]
            Logs["Per-Surface Local Logs & Lock-Free Read-Only DB Snapshots"]
            NativeUI["Native UI · 5-Tab MCP App Cockpit · Sidecar Quota Strip"]
            OptHUD["Optional Layer · Passive Loopback CDP Composer HUD (toggleable)"]
        end

        subgraph Plugin["agy-family-control Native Plugin"]
            Hooks["6 Lifecycle Hooks + 0-Token /fc Commands + Per-Conversation Dedup"]
            Core["Core Engine (packages/core) · 3-Way Attribution · 6-Tier Alerts · EWMA · Integrity · E2EE Ledger"]
            Sidecar["Monitor Sidecar · WinRT / osascript / notify-send Alerts"]
            Crypto["Zero-Knowledge Gateway · OS Vault · PBKDF2/HKDF · AES-256-GCM · ECDH · outbound-audit.jsonl"]
            MCP["Local stdio MCP Server (fc) · 7 Model Tools + 30 UI-Private Tools"]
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

    subgraph BypassGate["Personal vs. Family Air-Gap"]
        Probe{"Zero-Telemetry Blinded Probe: Enrolled Family Seat?"}
        Silent["Personal / Standalone Account · Physical Silence (0 Blocks · 0 Throttling · 0 Outbound Bytes)"]
    end

    Crypto --> Probe
    Probe -->|"No"| Silent

    subgraph CloudHub["Optional Self-Hosted Zero-Knowledge Hub (Cloudflare Workers Free Tier or Docker / Node 22)"]
        SubUI["Web Console (agy.example.com) · Local Dual-Key WebCrypto · Strict CSP"]
        SubAPI["Agent API (agy-api.example.com) · Ed25519 + Replay Defense + Rate Limits"]
        DO["Realtime Coordinator · Hibernating WS · 180s Leases · Uninstalled-Plugin Alerts"]
        DB[("Cloudflare D1 (0001..0006) or Node 22 SQLite · Zero Plaintext Email · Zero IP · Forensics & Epochs")]
        Notify["Zero-PII Webhooks · 6 Channels (Generic / Telegram / Feishu / DingTalk / WeCom / Discord)"]
    end

    Probe -->|"Yes"| SubAPI
    SubUI --> DO
    SubAPI --> DO
    DO <--> DB
    DO --> Notify
```

| Path | Responsibility |
| :--- | :--- |
| `packages/core` | Core runtime & zero-knowledge crypto, 6-surface read-only SQLite calibration, 3-way attribution, 6-tier alerts & EWMA ETA, Paid Credit hard-lock, E2EE ledger, cross-OS vaults & Health Doctor |
| `packages/hooks` → `dist/hooks/` | 6-event Lifecycle Hooks (`hook-runner.mjs`, `sync-detached.mjs`), strict family-only blocking, persistent once-per-conversation dedup & 0-token `/fc` commands |
| `packages/mcp-app` → `dist/mcp-app/` | Local stdio MCP Server (`fc`) and zero-CDN single-file 5-tab MCP App (`app.html`, `242.7 KiB`) |
| `packages/cf-hub` | Self-hosted Cloudflare Workers + Durable Objects + D1 hub (`0001`–`0006` migrations, Zero-PII forensics, 6h ETag pricing sync, 6-channel webhooks & bilingual Web Console) |
| `packages/server-node` | Zero-dependency Node 22 `node:sqlite` + Docker self-hosted server (no Cloudflare account required) |
| `packages/cli` | Zero-dependency cross-OS unified CLI (`status` / `doctor` / `join` / `deploy` / `open` / `host` / `install`) |
| `sidecars/monitor` | Cross-OS monitor sidecar, native OS notifications (`WinRT` / `osascript` / `notify-send`), HiDPI vote popup & hardened optional passive-CDP inline HUD |
| `rules/` & `skills/` | Minimal `<500 B` `rules/AGENTS.md`, bilingual `skills/family-control/SKILL.md` & weekly report automation template |
| `scripts/` | Integrity manifest generator, version sync, release installers (`install-from-release.ps1` / `install.sh`), Cloudflare wizard, D1 backup/verify, 6-rule OSS privacy gate & ops test suite |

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

# Optional: pin version or pre-stage a family join URI
powershell -ExecutionPolicy Bypass -File .\install-from-release.ps1 -Version v0.7.0 -JoinPackage "agy-join://v1/..." -Force
```

**macOS / Linux (Bash):**

```bash
BASE="https://github.com/Cunningham520/agy-family-control/releases/latest/download"
curl -fsSLO "$BASE/install.sh" && curl -fsSLO "$BASE/SHA256SUMS.txt"

grep "install.sh" SHA256SUMS.txt && (sha256sum install.sh 2>/dev/null || shasum -a 256 install.sh)
bash ./install.sh --from-release --force
```

### 4.2 0-Token `/fc` Chat Command & Unified CLI

Use `/fc`, `/fc status`, `/fc leases`, `/fc doctor`, `/fc open`, or `/fc help` directly inside Antigravity chat at **0 LLM tokens**. To enroll with a family hub, open **"Family Quota Control"** → **`Sync & Safety`** and paste your `agy-join://v1/...` URI plus the out-of-band **Family Passkey**.

```bash
node ./packages/cli/bin/agy-family-control.mjs status    # Live quota mode, pools & sidecar health
node ./packages/cli/bin/agy-family-control.mjs doctor    # Environment checks & SHA-256 manifest audit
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
powershell -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\agy-family-control\uninstall.ps1"
```

```bash
# macOS / Linux local install / uninstall
bash ./scripts/install.sh --force
bash ./scripts/install.sh --uninstall --purge-data
```

### 4.4 Self-Hosted Hub (Cloudflare Workers / `workers.dev` / Docker / Node 22)

Offline standalone mode works immediately with zero outbound requests. For 2–6 member zero-knowledge sync, pick any of three options:

1. **Cloudflare Workers + D1 + Durable Objects (Dual-Subdomain Recommended, `<1%` Free Tier)**:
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
| [README.md](./README.md) | 简体中文说明文档与全套中文 `v0.7.0` 实拍截图（默认首页） |
| [docs/04-操作手册-功能介绍与已知限制.md](./docs/04-操作手册-功能介绍与已知限制.md) | Complete Chinese operations manual, onboarding guide & known limitations |
| [CHANGELOG.md](./CHANGELOG.md) | Full release history (`v0.1.0` – `v0.7.0`) |
| [PRIVACY.md](./PRIVACY.md) | 12-category zero-exfiltration denylist, 3-way attribution, Zero-PII forensics & self-erase |
| [SECURITY.md](./SECURITY.md) | Security architecture, vulnerability disclosure, Epoch forward secrecy & SLSA verification |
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
